import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { API_VERSION } from '../shape/shared';
import type { ContextGraphCredentials } from '../types';

/** The feed's name, as its declaration names it and its URL carries it. */
export const feedNameProperty = (operation: string): INodeProperties => ({
	displayName: 'Feed Name',
	name: 'feedName',
	type: 'string',
	default: '',
	required: true,
	placeholder: 'e.g. products',
	description: "The feed's declared name, the last segment of its URL",
	displayOptions: { show: { resource: ['feed'], operation: [operation] } },
});

/**
 * `{deliveryUrl}/feeds/v1/{manifest}/{feed}`: the feed file. Its sidecar
 * summary is the same URL plus `/summary` (contracts/spec/feed-file.md,
 * "Sidecar summary"; the dev-server mirrors delivery's route, sc-14923).
 */
export const feedUrl = (creds: ContextGraphCredentials, feedName: string) =>
	`${creds.deliveryUrl}/feeds/${API_VERSION}/${encodeURIComponent(creds.manifestVersion)}/${encodeURIComponent(feedName)}`;

/**
 * The workflow's global static data, where Mark Applied records the sha256
 * of the last file applied, one key per feed URL. Global, not per node, so a
 * Get node and a Mark Applied node in the same workflow share it. Each feed
 * is a flat key of its own: n8n saves static data when a key on it changes.
 */
export function appliedStore(this: IExecuteFunctions): IDataObject {
	return this.getWorkflowStaticData('global');
}

export const appliedKey = (url: string) => `enterspeedFeedApplied:${url}`;

/** A SHA-256 as the summary writes it: 64 lowercase hex digits. */
export const isSha256 = (value: unknown): value is string =>
	typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
