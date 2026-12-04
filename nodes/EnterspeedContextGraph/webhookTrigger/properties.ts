import type { INodeProperties } from 'n8n-workflow';

/** The event types the trigger knows, and the output each goes to in version 2. */
export const MODEL_CHANGED = 'model-changed';
export const FEED_PUBLISHED = 'feed-published';

const v1: INodeProperties[] = [
	{
		displayName:
			"The webhook carries the event, never the data: one item per changed entry with its key, hash and action. Read the content with the Enterspeed Context Graph node. Register this node's production URL as the webhook subscription's URL.",
		name: 'eventNotice',
		type: 'notice',
		default: '',
	},
	{
		displayName: 'Event Types',
		name: 'eventTypes',
		type: 'multiOptions',
		options: [{ name: 'Model Changed', value: MODEL_CHANGED }],
		default: [],
		description:
			'Which event types start the workflow. Leave empty to start on every type, including types added later. Other types are acknowledged and start nothing.',
	},
];

const v2: INodeProperties[] = [
	{
		displayName:
			"The webhook carries the event, never the data. Push gets one item per changed entry with its key, hash and action; Feed gets one item per new feed file with the feed's name and the file's SHA-256. Read the content with the Enterspeed Context Graph node. Register this node's production URL as the webhook subscription's URL.",
		name: 'eventNotice',
		type: 'notice',
		default: '',
	},
	{
		displayName: 'Event Types',
		name: 'eventTypes',
		type: 'multiOptions',
		options: [
			{ name: 'Feed Published', value: FEED_PUBLISHED },
			{ name: 'Model Changed', value: MODEL_CHANGED },
		],
		default: [],
		description:
			'Which event types start the workflow: Model Changed goes to the Push output, Feed Published to the Feed output. Leave empty to start on both. Other types are acknowledged and start nothing.',
	},
];

export const propertiesFor = (version: 1 | 2): INodeProperties[] => (version === 1 ? v1 : v2);
