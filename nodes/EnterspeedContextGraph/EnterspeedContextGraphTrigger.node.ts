import type {
	ICredentialsDecrypted,
	ICredentialTestFunctions,
	IHookFunctions,
	INodeCredentialTestResult,
	INodeType,
	INodeTypeBaseDescription,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, VersionedNodeType } from 'n8n-workflow';
import { propertiesFor } from './webhookTrigger/properties';
import { handleWebhook } from './webhookTrigger/handler';
import { checkWebhookCredential } from './webhookTrigger/signature';

/**
 * Enterspeed Context Graph Trigger: starts a workflow when the Context Graph
 * delivers an outbound envelope (content changed, and one delivery may carry
 * several commits; or a feed published a new file).
 *
 * Version 1 has one output that every event type goes to. Version 2 has two:
 * Push (`model-changed`) and Feed (`feed-published`). Workflows saved with
 * version 1 keep it, and their single output, after an upgrade.
 *
 * Registration is manual: the node's production URL is registered as a
 * webhook subscription, whose signing secret goes in the node's own
 * credential. Properties and the handler live under ./webhookTrigger.
 */
export class EnterspeedContextGraphTrigger extends VersionedNodeType {
	constructor() {
		const baseDescription: INodeTypeBaseDescription = {
			displayName: 'Enterspeed Context Graph Trigger',
			name: 'enterspeedContextGraphTrigger',
			icon: { light: 'file:enterspeed.svg', dark: 'file:enterspeed.dark.svg' },
			group: ['trigger'],
			description: 'Starts a workflow when Enterspeed Context Graph content changes',
			defaultVersion: 2,
		};
		super(
			{
				1: new EnterspeedContextGraphTriggerV1(),
				2: new EnterspeedContextGraphTriggerV2(),
			},
			baseDescription,
		);
	}
}

/** Nothing to call: checks the secret's form and the receiver header pair. */
async function enterspeedContextGraphWebhookTest(
	this: ICredentialTestFunctions,
	credential: ICredentialsDecrypted,
): Promise<INodeCredentialTestResult> {
	const problem = checkWebhookCredential(credential.data ?? {});
	return problem
		? { status: 'Error', message: problem }
		: { status: 'OK', message: 'The signing secret is well-formed' };
}

/**
 * Subscriptions are registered by hand in Enterspeed (registering on
 * activation would need an operator token in n8n), so there is nothing to
 * call: these report "already handled" rather than claim a registration.
 */
const manualRegistration = {
	default: {
		async checkExists(this: IHookFunctions): Promise<boolean> {
			return true;
		},
		async create(this: IHookFunctions): Promise<boolean> {
			return true;
		},
		async delete(this: IHookFunctions): Promise<boolean> {
			return true;
		},
	},
};

// The two descriptions are written out in full, not built from one, because
// n8n's lint reads each node class's description literally (icon, testedBy,
// webhooks).

/** Version 1: one output, every event type. */
class EnterspeedContextGraphTriggerV1 implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Enterspeed Context Graph Trigger',
		name: 'enterspeedContextGraphTrigger',
		icon: { light: 'file:enterspeed.svg', dark: 'file:enterspeed.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle:
			'={{$parameter["eventTypes"].length ? "Events: " + $parameter["eventTypes"].join(", ") : "All events"}}',
		description: 'Starts a workflow when Enterspeed Context Graph content changes',
		defaults: { name: 'Enterspeed Context Graph Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'enterspeedContextGraphWebhookApi',
				required: true,
				testedBy: 'enterspeedContextGraphWebhookTest',
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: propertiesFor(1),
	};

	methods = { credentialTest: { enterspeedContextGraphWebhookTest } };

	webhookMethods = manualRegistration;

	/** The handler reads the node's version to pick the outputs. */
	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		return handleWebhook.call(this);
	}
}

/** Version 2: Push (`model-changed`) and Feed (`feed-published`) outputs. */
class EnterspeedContextGraphTriggerV2 implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Enterspeed Context Graph Trigger',
		name: 'enterspeedContextGraphTrigger',
		icon: { light: 'file:enterspeed.svg', dark: 'file:enterspeed.dark.svg' },
		group: ['trigger'],
		version: 2,
		subtitle:
			'={{$parameter["eventTypes"].length ? "Events: " + $parameter["eventTypes"].join(", ") : "All events"}}',
		description: 'Starts a workflow when Enterspeed Context Graph content changes',
		defaults: { name: 'Enterspeed Context Graph Trigger' },
		inputs: [],
		outputs: [
			{ type: NodeConnectionTypes.Main, displayName: 'Push' },
			{ type: NodeConnectionTypes.Main, displayName: 'Feed' },
		],
		credentials: [
			{
				name: 'enterspeedContextGraphWebhookApi',
				required: true,
				testedBy: 'enterspeedContextGraphWebhookTest',
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: propertiesFor(2),
	};

	methods = { credentialTest: { enterspeedContextGraphWebhookTest } };

	webhookMethods = manualRegistration;

	/** The handler reads the node's version to pick the outputs. */
	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		return handleWebhook.call(this);
	}
}
