import type { IExecuteFunctions, INodeExecutionData, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { ContextGraphCredentials } from '../types';
import { appliedKey, appliedStore, feedNameProperty, feedUrl, isSha256 } from './shared';

const show = { resource: ['feed'], operation: ['markApplied'] };

export const properties: INodeProperties[] = [
	feedNameProperty('markApplied'),
	{
		displayName: 'SHA-256',
		name: 'sha256',
		type: 'string',
		default: '={{ $json.summary?.sha256 }}',
		required: true,
		description:
			"The applied file's sha256, from the summary Feed › Get output with it. Every item must carry the same one.",
		displayOptions: { show },
	},
];

/**
 * Records the sha256 of the file the workflow has applied, for the feed's URL,
 * in the workflow's static data, so the next Feed › Get skips that file
 * (feed-4). Run it only once every row is applied (feed-2): a file recorded
 * after a failed row would never be applied again. Every input item names the
 * same sha256, so a run of one item per row records it once; one item comes
 * out.
 */
export async function execute(
	this: IExecuteFunctions,
	creds: ContextGraphCredentials,
): Promise<INodeExecutionData[]> {
	const feedName = this.getNodeParameter('feedName', 0, '');
	if (typeof feedName !== 'string' || !feedName.trim()) {
		throw new NodeOperationError(this.getNode(), 'Feed Name is empty.');
	}

	const items = this.getInputData();
	const shas = new Set<unknown>();
	for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
		const sha256 = this.getNodeParameter('sha256', itemIndex, '');
		if (!isSha256(sha256)) {
			throw new NodeOperationError(
				this.getNode(),
				"SHA-256 is not a feed summary's sha256 (64 lowercase hex digits).",
				{
					itemIndex,
				},
			);
		}
		shas.add(sha256);
	}
	if (shas.size === 0)
		throw new NodeOperationError(this.getNode(), 'No item to take the SHA-256 from.');
	if (shas.size > 1) {
		throw new NodeOperationError(
			this.getNode(),
			'The items name more than one SHA-256: mark one file applied per run.',
		);
	}

	const [sha256] = [...shas] as string[];
	appliedStore.call(this)[appliedKey(feedUrl(creds, feedName))] = sha256;
	return [{ json: { feed: feedName, sha256 }, pairedItem: { item: 0 } }];
}
