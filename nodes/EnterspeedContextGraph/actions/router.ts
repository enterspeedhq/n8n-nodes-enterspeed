import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import * as artifact from './artifact';
import * as entity from './entity';
import * as feed from './feed';
import * as shape from './shape';
import * as index from './index/index';
import * as representation from './representation';
import * as schema from './schema';
import type { ContextGraphCredentials } from './types';

/**
 * Unlike Core's router, handlers receive every input item at once: Push Many
 * and Get Many output one result per record or key, not per item, so
 * they can't run one item at a time.
 */
interface OperationHandler {
	execute(this: IExecuteFunctions, creds: ContextGraphCredentials): Promise<INodeExecutionData[]>;
}

const resources: Record<string, { operations: Record<string, OperationHandler> }> = {
	artifact,
	entity,
	feed,
	shape,
	index,
	representation,
	schema,
};

const trimSlash = (url: string) => url.replace(/\/+$/, '');

export async function router(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
	const creds = await this.getCredentials('enterspeedContextGraphApi');
	const context: ContextGraphCredentials = {
		ingestUrl: trimSlash(creds.ingestUrl as string),
		deliveryUrl: trimSlash(creds.deliveryUrl as string),
		manifestVersion: creds.manifestVersion as string,
	};

	const resource = this.getNodeParameter('resource', 0) as string;
	const operation = this.getNodeParameter('operation', 0) as string;
	const handler = resources[resource].operations[operation];

	return [await handler.execute.call(this, context)];
}
