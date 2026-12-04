import type { IDataObject, IWebhookFunctions, IWebhookResponseData } from 'n8n-workflow';
import { FEED_PUBLISHED, MODEL_CHANGED } from './properties';
import { headerValueMatches, verifySignature } from './signature';

const FEED_KEY_PREFIX = 'feed:';

/**
 * Receives one outbound envelope delivery (semantic-graph
 * `contracts/spec/outbound-envelope.md`):
 *
 *   { type, environmentId, deliveryId, tags: [{ key, hash, action }] }
 *
 * signed with Standard Webhooks headers over the exact body bytes. The
 * signature is checked over n8n's `rawBody`, never a re-serialised body. A
 * delivery that doesn't verify is answered 401 and starts nothing. A verified
 * one starts one run with one item per entry; the node is
 * `responseMode: 'onReceived'`, so the sender gets its 2xx straight away.
 * Unknown properties are accepted.
 *
 * Version 1 has one output and passes every type through, unknown ones too.
 * Version 2 routes by the envelope's `type`: `model-changed` to Push (output
 * 0), `feed-published` to Feed (output 1), each entry of the latter gaining
 * `feed`, its key without the `feed:` prefix. An envelope has one `type`, so
 * a delivery never splits across both outputs. Any other type is acknowledged
 * and starts nothing.
 */
export async function handleWebhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
	const credentials = await this.getCredentials('enterspeedContextGraphWebhookApi');
	const headers = this.getHeaderData() as IDataObject;
	const header = (name: string): string | undefined => {
		const value = headers[name.toLowerCase()];
		return typeof value === 'string' ? value : undefined;
	};

	const receiverHeaderName = String(credentials.receiverHeaderName ?? '').trim();
	if (receiverHeaderName !== '') {
		const expected = String(credentials.receiverHeaderSecret ?? '');
		const received = header(receiverHeaderName);
		if (expected === '' || received === undefined || !headerValueMatches(received, expected)) {
			return reject.call(this, 401, 'Missing or wrong receiver header');
		}
	}

	const request = this.getRequestObject();
	if (request.rawBody === undefined && typeof request.readRawBody === 'function') {
		await request.readRawBody();
	}
	const rawBody = request.rawBody as Buffer | undefined;
	if (!rawBody) return reject.call(this, 401, 'No request body to verify');

	const failure = verifySignature(
		String(credentials.signingSecret ?? ''),
		{
			id: header('webhook-id'),
			timestamp: header('webhook-timestamp'),
			signature: header('webhook-signature'),
		},
		rawBody,
		Math.floor(Date.now() / 1000),
	);
	if (failure) return reject.call(this, 401, `Webhook signature rejected (${failure})`);

	let envelope: IDataObject;
	try {
		envelope = JSON.parse(rawBody.toString('utf-8')) as IDataObject;
	} catch {
		return reject.call(this, 400, 'The body is not JSON');
	}
	if (envelope === null || typeof envelope !== 'object' || !Array.isArray(envelope.tags)) {
		return reject.call(this, 400, 'The body is not an outbound envelope');
	}

	const eventTypes = this.getNodeParameter('eventTypes', []) as string[];
	if (eventTypes.length > 0 && !eventTypes.includes(envelope.type as string)) {
		return {};
	}

	// Each entry as it came, plus every envelope field but `tags` (so `type`,
	// `environmentId`, `deliveryId` and any added later); the envelope's win.
	const { tags, ...envelopeFields } = envelope;
	const entries = tags as IDataObject[];
	if (entries.length === 0) return {};

	if (this.getNode().typeVersion < 2) {
		const items = entries.map((tag) => ({ ...tag, ...envelopeFields }));
		return { workflowData: [this.helpers.returnJsonArray(items)] };
	}

	if (envelope.type === MODEL_CHANGED) {
		const items = entries.map((tag) => ({ ...tag, ...envelopeFields }));
		return { workflowData: [this.helpers.returnJsonArray(items), []] };
	}
	if (envelope.type === FEED_PUBLISHED) {
		const items = entries.map((tag) => ({ ...tag, ...feedOf(tag), ...envelopeFields }));
		return { workflowData: [[], this.helpers.returnJsonArray(items)] };
	}
	return {};
}

/** The feed's name from a `feed:{feedName}` key; nothing for another key. */
function feedOf(tag: IDataObject): IDataObject {
	const key = tag.key;
	return typeof key === 'string' && key.startsWith(FEED_KEY_PREFIX)
		? { feed: key.slice(FEED_KEY_PREFIX.length) }
		: {};
}

function reject(this: IWebhookFunctions, status: number, message: string): IWebhookResponseData {
	this.getResponseObject().status(status).send(message);
	return { noWebhookResponse: true };
}
