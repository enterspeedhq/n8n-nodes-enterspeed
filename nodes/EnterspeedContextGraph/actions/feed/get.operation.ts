import { createHash } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { contextGraphApiRequest, httpFailure } from '../../transport';
import { deliveryError } from '../shape/shared';
import type { ContextGraphCredentials } from '../types';
import { appliedKey, appliedStore, feedNameProperty, feedUrl, isSha256 } from './shared';

const show = { resource: ['feed'], operation: ['get'] };

export const properties: INodeProperties[] = [
	feedNameProperty('get'),
	{
		displayName: 'Output',
		name: 'output',
		type: 'options',
		options: [
			{
				name: 'One Item per Row',
				value: 'rows',
				description: 'Each row of the file as an item: { summary, row }',
			},
			{
				name: 'One Item with All Rows',
				value: 'file',
				description:
					'The whole file as one item: { summary, rows }. An empty feed comes out with no rows.',
			},
		],
		default: 'rows',
		displayOptions: { show },
	},
	{
		displayName: 'Output Unchanged Item',
		name: 'outputUnchanged',
		type: 'boolean',
		default: false,
		description:
			"Whether an unchanged feed outputs one item, { unchanged: true, summary }. Off, an unchanged feed outputs nothing, so the nodes after it don't run.",
		displayOptions: { show },
	},
];

/** A feed summary has the members the node relies on, as the spec writes them. */
function asSummary(response: unknown): IDataObject | undefined {
	let value = response;
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch {
			return undefined;
		}
	}
	if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const summary = value as IDataObject;
	const count = summary.itemCount;
	return isSha256(summary.sha256) &&
		typeof count === 'number' &&
		Number.isInteger(count) &&
		count >= 0
		? summary
		: undefined;
}

function asBytes(body: unknown): Buffer {
	if (Buffer.isBuffer(body)) return body;
	if (body instanceof ArrayBuffer) return Buffer.from(body);
	if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
	if (body === undefined || body === null) return Buffer.alloc(0);
	return Buffer.from(String(body), 'utf-8');
}

const isObject = (value: unknown): value is IDataObject =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The file's rows, or why it isn't whole (the feed and push consumer spec,
 * feed-1): its SHA-256 equals the summary's, every line parses as a row and
 * the rows number the summary's itemCount. UTF-8 without a byte-order mark,
 * split on `\n` only, every line ending with one (feed-file spec, "The format").
 */
export function parseFeedFile(bytes: Buffer, summary: IDataObject): IDataObject[] | string {
	const sha256 = createHash('sha256').update(bytes).digest('hex');
	if (sha256 !== summary.sha256) {
		return `The feed file's SHA-256 (${sha256}) isn't its summary's (${String(summary.sha256)}): it was cut off, or the file and the summary are from different builds.`;
	}
	let text: string;
	try {
		text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		return 'The feed file is not UTF-8.';
	}
	if (text.startsWith('\uFEFF')) return 'The feed file starts with a byte-order mark.';
	if (text !== '' && !text.endsWith('\n'))
		return "The feed file's last line doesn't end with a line break.";
	const lines = text === '' ? [] : text.slice(0, -1).split('\n');
	const rows: IDataObject[] = [];
	for (let i = 0; i < lines.length; i++) {
		let row: unknown;
		try {
			row = JSON.parse(lines[i]);
		} catch {
			return `Line ${i + 1} of the feed file isn't JSON.`;
		}
		if (
			!isObject(row) ||
			typeof row.path !== 'string' ||
			!isObject(row.args) ||
			!isObject(row.data)
		) {
			return `Line ${i + 1} of the feed file isn't a row ({ path, args, data }).`;
		}
		rows.push(row);
	}
	if (rows.length !== summary.itemCount) {
		return `The feed file has ${rows.length} rows, but its summary counts ${String(summary.itemCount)}.`;
	}
	return rows;
}

/**
 * Reads the feed's summary from `GET {deliveryUrl}/feeds/v1/{manifest}/{feed}/summary`.
 * When its `sha256` is the one Mark Applied last recorded for this feed URL, the
 * file isn't downloaded and nothing is output (feed-4: a file already applied is
 * skipped). Otherwise the file is read from the feed URL and output only when it
 * is whole (feed-1); a file that isn't fails the run with no rows. Read once per
 * run, with the first item's parameters.
 */
export async function execute(
	this: IExecuteFunctions,
	creds: ContextGraphCredentials,
): Promise<INodeExecutionData[]> {
	const feedName = this.getNodeParameter('feedName', 0, '');
	if (typeof feedName !== 'string' || !feedName.trim()) {
		throw new NodeOperationError(this.getNode(), 'Feed Name is empty.');
	}
	const output = this.getNodeParameter('output', 0, 'rows') as string;
	const outputUnchanged = this.getNodeParameter('outputUnchanged', 0, false) === true;
	const url = feedUrl(creds, feedName);

	const fail = (error: Error & { description?: string | null }): INodeExecutionData[] => {
		if (!this.continueOnFail()) throw error;
		return [
			{
				json: {
					feed: feedName,
					error: error.message,
					...(error.description && { description: error.description }),
				},
				pairedItem: { item: 0 },
			},
		];
	};
	const notFound = `No feed "${feedName}" for manifest "${creds.manifestVersion}" at the Delivery URL.`;

	let summary: IDataObject | undefined;
	try {
		summary = asSummary(
			await contextGraphApiRequest.call(this, { method: 'GET', url: `${url}/summary`, json: true }),
		);
	} catch (error) {
		return fail(deliveryError.call(this, error, creds, { notFound }));
	}
	if (!summary) {
		return fail(
			new NodeOperationError(
				this.getNode(),
				`The Delivery URL didn't answer with a summary for feed "${feedName}".`,
			),
		);
	}

	if (appliedStore.call(this)[appliedKey(url)] === summary.sha256) {
		return outputUnchanged ? [{ json: { unchanged: true, summary }, pairedItem: { item: 0 } }] : [];
	}

	let body: unknown;
	try {
		body = await contextGraphApiRequest.call(this, {
			method: 'GET',
			url,
			encoding: 'arraybuffer',
			json: false,
		});
	} catch (error) {
		// An error body read as bytes is decoded, so deliveryError finds the server's message.
		const failure = httpFailure(error);
		const readable =
			failure.status !== undefined && Buffer.isBuffer(failure.data)
				? { response: { ...failure, data: failure.data.toString('utf-8') } }
				: error;
		return fail(deliveryError.call(this, readable, creds, { notFound }));
	}
	const rows = parseFeedFile(asBytes(body), summary);
	if (typeof rows === 'string') {
		return fail(
			new NodeOperationError(
				this.getNode(),
				`Feed "${feedName}" wasn't output: the file isn't whole.`,
				{
					description: `${rows} Run it again to read the next build.`,
				},
			),
		);
	}

	if (output === 'file') return [{ json: { summary, rows }, pairedItem: { item: 0 } }];
	return rows.map((row) => ({ json: { summary, row }, pairedItem: { item: 0 } }));
}
