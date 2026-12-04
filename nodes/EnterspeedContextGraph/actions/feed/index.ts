import type { INodeProperties } from 'n8n-workflow';
import * as get from './get.operation';
import * as markApplied from './markApplied.operation';

export const operations = { get, markApplied };

const operationSelector: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['feed'] } },
	options: [
		{
			name: 'Get',
			value: 'get',
			action: 'Get a feed file',
			description:
				"Read a feed's file when it changed since the file last marked applied; an unchanged feed outputs nothing",
		},
		{
			name: 'Mark Applied',
			value: 'markApplied',
			action: 'Mark a feed file applied',
			description: "Record the file's sha256 once its rows are applied, so the next Get skips it",
		},
	],
	default: 'get',
};

export const description: INodeProperties[] = [
	operationSelector,
	...get.properties,
	...markApplied.properties,
];
