import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'crypto';
import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { EnterspeedContextGraph } from '../nodes/EnterspeedContextGraph/EnterspeedContextGraph.node';
import { createContextGraphExecuteMock, defaultContextGraphCreds } from './mocks';

/**
 * Feed › Get reads `GET {deliveryUrl}/feeds/v1/{manifest}/{feed}/summary`, and
 * the file at the feed URL only when the summary's sha256 isn't the one Feed ›
 * Mark Applied last recorded for that URL in the workflow's static data
 * (the feed and push consumer spec, feed-1 and feed-4; the feed-file spec for
 * the format and the summary).
 */

const node = new EnterspeedContextGraph();
const run = (ctx: IExecuteFunctions) => node.execute.call(ctx);

const FEED_URL = 'http://localhost:5200/feeds/v1/1.0.0/products';

// Rows as the feed-file spec writes them: path, args, data (slot-keyed, a null slot kept).
const rowA = {
	path: '/products/p-1001',
	args: { productId: 'p-1001' },
	data: { product: { name: 'Aurora H100' }, stock: null },
};
const rowB = {
	path: '/products/p-1002',
	args: { productId: 'p-1002' },
	data: { product: { name: 'Aurora S200' }, stock: null },
};

const fileOf = (...rows: unknown[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join('');
const sha256Of = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
const summaryOf = (file: string, feed = 'products', itemCount?: number) => ({
	feed,
	manifest: '1.0.0',
	representation: 'ProductPage',
	itemCount: itemCount ?? file.split('\n').length - 1,
	builtAt: '2026-12-03T22:00:00Z',
	sha256: sha256Of(file),
	bytes: Buffer.byteLength(file),
});

/** A failed request as the tests' mock throws it: the HTTP error itself. */
const httpError = (status: number, data?: unknown) =>
	Object.assign(new Error(`Request failed with status code ${status}`), {
		response: { status, data },
	});

/**
 * A Delivery serving feeds by name: each its file's bytes and a summary
 * (by default the one the file has). The file comes back as a Buffer, as n8n's
 * request helper returns an `arraybuffer` body.
 */
function deliveryServing(feeds: Record<string, { file: string; summary?: IDataObject }>) {
	return vi.fn(async (req: IHttpRequestOptions) => {
		const match = /\/feeds\/v1\/[^/]+\/([^/]+)(\/summary)?$/.exec(req.url);
		const feed = match && feeds[decodeURIComponent(match[1])];
		if (!feed)
			throw httpError(404, { error: 'not_found', message: 'No feed declared on this dev server.' });
		if (match[2]) return feed.summary ?? summaryOf(feed.file);
		return Buffer.from(feed.file, 'utf-8');
	});
}

const fileRequests = (httpRequest: ReturnType<typeof vi.fn>) =>
	httpRequest.mock.calls.filter(([req]) => !(req as IHttpRequestOptions).url.endsWith('/summary'));

function getFeed(opts: {
	httpRequest: ReturnType<typeof vi.fn>;
	staticData?: IDataObject;
	feedName?: string;
	output?: string;
	outputUnchanged?: boolean;
	creds?: IDataObject;
	continueOnFail?: boolean;
}) {
	return createContextGraphExecuteMock({
		params: {
			resource: 'feed',
			operation: 'get',
			feedName: opts.feedName ?? 'products',
			output: opts.output ?? 'rows',
			outputUnchanged: opts.outputUnchanged ?? false,
		},
		httpRequest: opts.httpRequest,
		staticData: opts.staticData,
		creds: opts.creds,
		continueOnFail: opts.continueOnFail,
	});
}

function markApplied(opts: {
	staticData: IDataObject;
	sha256: string | ((i: number) => string);
	items?: IDataObject[];
	feedName?: string;
	creds?: IDataObject;
	httpRequest?: ReturnType<typeof vi.fn>;
}) {
	return createContextGraphExecuteMock({
		params: {
			resource: 'feed',
			operation: 'markApplied',
			feedName: opts.feedName ?? 'products',
			sha256: opts.sha256,
		},
		items: opts.items,
		httpRequest: opts.httpRequest ?? vi.fn(),
		staticData: opts.staticData,
		creds: opts.creds,
	});
}

describe('Enterspeed Context Graph — Feed › Get', () => {
	it('outputs every row of a feed never applied, one item each, with the summary', async () => {
		const file = fileOf(rowA, rowB);
		const httpRequest = deliveryServing({ products: { file } });

		const [items] = await run(getFeed({ httpRequest }));

		const summary = summaryOf(file);
		expect(items).toEqual([
			{ json: { summary, row: rowA }, pairedItem: { item: 0 } },
			{ json: { summary, row: rowB }, pairedItem: { item: 0 } },
		]);
		const [[summaryReq], [fileReq]] = httpRequest.mock.calls as [
			[IHttpRequestOptions],
			[IHttpRequestOptions],
		];
		expect(summaryReq).toMatchObject({ method: 'GET', url: `${FEED_URL}/summary`, json: true });
		expect(fileReq).toMatchObject({
			method: 'GET',
			url: FEED_URL,
			encoding: 'arraybuffer',
			json: false,
		});
		// Both under the Delivery URL, so both carry the Delivery API Key.
		expect(summaryReq.headers).toEqual({ 'X-Api-Key': 'cg-key' });
		expect(fileReq.headers).toEqual({ 'X-Api-Key': 'cg-key' });
	});

	it('outputs the whole file as one item with One Item with All Rows', async () => {
		const file = fileOf(rowA, rowB);
		const [items] = await run(
			getFeed({ httpRequest: deliveryServing({ products: { file } }), output: 'file' }),
		);
		expect(items).toEqual([
			{ json: { summary: summaryOf(file), rows: [rowA, rowB] }, pairedItem: { item: 0 } },
		]);
	});

	it('outputs nothing, and downloads nothing, once the same file is marked applied', async () => {
		const file = fileOf(rowA, rowB);
		const staticData: IDataObject = {};
		const httpRequest = deliveryServing({ products: { file } });

		const [first] = await run(getFeed({ httpRequest, staticData }));
		const [marked] = await run(
			markApplied({ staticData, sha256: (first[0].json.summary as IDataObject).sha256 as string }),
		);
		expect(marked).toEqual([
			{ json: { feed: 'products', sha256: sha256Of(file) }, pairedItem: { item: 0 } },
		]);

		httpRequest.mockClear();
		const [second] = await run(getFeed({ httpRequest, staticData }));

		expect(second).toEqual([]);
		expect(httpRequest).toHaveBeenCalledTimes(1);
		expect(fileRequests(httpRequest)).toEqual([]);
	});

	it('outputs { unchanged: true, summary } for an unchanged feed with Output Unchanged Item', async () => {
		const file = fileOf(rowA);
		const staticData: IDataObject = {};
		await run(markApplied({ staticData, sha256: sha256Of(file) }));
		const httpRequest = deliveryServing({ products: { file } });

		const [items] = await run(getFeed({ httpRequest, staticData, outputUnchanged: true }));

		expect(items).toEqual([
			{ json: { unchanged: true, summary: summaryOf(file) }, pairedItem: { item: 0 } },
		]);
		expect(fileRequests(httpRequest)).toEqual([]);
	});

	it('outputs the file again once it changes after the last one applied', async () => {
		const staticData: IDataObject = {};
		const old = fileOf(rowA);
		await run(markApplied({ staticData, sha256: sha256Of(old) }));

		const changed = fileOf(rowA, rowB);
		const [items] = await run(
			getFeed({ httpRequest: deliveryServing({ products: { file: changed } }), staticData }),
		);

		expect(items.map((item) => item.json.row)).toEqual([rowA, rowB]);
		expect((items[0].json.summary as IDataObject).sha256).toBe(sha256Of(changed));
	});

	it('only skips a file once it is marked applied, not once it has been read', async () => {
		const file = fileOf(rowA);
		const staticData: IDataObject = {};
		const httpRequest = deliveryServing({ products: { file } });

		await run(getFeed({ httpRequest, staticData }));
		const [again] = await run(getFeed({ httpRequest, staticData }));

		expect(again).toHaveLength(1);
		expect(staticData).toEqual({});
	});

	it('keeps the applied sha256 per feed URL: another feed, manifest or Delivery URL is not skipped', async () => {
		const file = fileOf(rowA);
		const staticData: IDataObject = {};
		await run(markApplied({ staticData, sha256: sha256Of(file) }));
		expect(staticData).toEqual({ [`enterspeedFeedApplied:${FEED_URL}`]: sha256Of(file) });

		// The same bytes served as another feed.
		const feeds = { products: { file }, categories: { file } };
		const [otherFeed] = await run(
			getFeed({ httpRequest: deliveryServing(feeds), staticData, feedName: 'categories' }),
		);
		expect(otherFeed).toHaveLength(1);

		const [otherManifest] = await run(
			getFeed({
				httpRequest: deliveryServing(feeds),
				staticData,
				creds: { ...defaultContextGraphCreds, manifestVersion: '2.0.0' },
			}),
		);
		expect(otherManifest).toHaveLength(1);

		const [otherHost] = await run(
			getFeed({
				httpRequest: deliveryServing(feeds),
				staticData,
				creds: { ...defaultContextGraphCreds, deliveryUrl: 'http://localhost:5300' },
			}),
		);
		expect(otherHost).toHaveLength(1);

		const [same] = await run(getFeed({ httpRequest: deliveryServing(feeds), staticData }));
		expect(same).toEqual([]);
	});

	it('reads what an earlier run recorded, as after a restart', async () => {
		const file = fileOf(rowA);
		// n8n saves static data with the workflow; a later run starts from the saved copy.
		const saved = JSON.parse(
			JSON.stringify(
				await (async () => {
					const staticData: IDataObject = {};
					await run(markApplied({ staticData, sha256: sha256Of(file) }));
					return staticData;
				})(),
			),
		) as IDataObject;

		const [items] = await run(
			getFeed({ httpRequest: deliveryServing({ products: { file } }), staticData: saved }),
		);
		expect(items).toEqual([]);
	});

	it('encodes the feed name and manifest as path segments', async () => {
		const httpRequest = deliveryServing({ 'a b/c': { file: fileOf(rowA) } });
		await run(
			getFeed({
				httpRequest,
				feedName: 'a b/c',
				creds: { ...defaultContextGraphCreds, manifestVersion: 'x/y' },
			}),
		);
		expect((httpRequest.mock.calls[0][0] as IHttpRequestOptions).url).toBe(
			'http://localhost:5200/feeds/v1/x%2Fy/a%20b%2Fc/summary',
		);
	});

	it('keeps a raw U+2028 inside a row, splitting on \\n only', async () => {
		const row = {
			path: '/products/p-1',
			args: { productId: 'p-1' },
			data: { product: { name: 'a\u2028b\u2029c' } },
		};
		const file = fileOf(row);
		expect(file).toContain('\u2028');
		const [items] = await run(getFeed({ httpRequest: deliveryServing({ products: { file } }) }));
		expect(items.map((item) => item.json.row)).toEqual([row]);
	});

	describe('an empty feed (zero bytes, itemCount 0)', () => {
		const empty = { products: { file: '', summary: summaryOf('', 'products', 0) } };

		it('outputs no rows and is not an error', async () => {
			const [items] = await run(getFeed({ httpRequest: deliveryServing(empty) }));
			expect(items).toEqual([]);
		});

		it('outputs one item with no rows with One Item with All Rows', async () => {
			const [items] = await run(getFeed({ httpRequest: deliveryServing(empty), output: 'file' }));
			expect(items).toEqual([
				{ json: { summary: empty.products.summary, rows: [] }, pairedItem: { item: 0 } },
			]);
			expect(empty.products.summary.sha256).toBe(
				'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
			);
		});
	});

	describe('a file that is not whole outputs no rows and fails', () => {
		const whole = fileOf(rowA, rowB);
		const cases: Array<[string, { file: string; summary: IDataObject }, RegExp]> = [
			[
				'cut off at a line break',
				{ file: fileOf(rowA), summary: summaryOf(whole) },
				/SHA-256 .* isn't its summary's/,
			],
			[
				'from another build than its summary',
				{ file: whole, summary: summaryOf(fileOf(rowB, rowA)) },
				/isn't its summary's/,
			],
			[
				'an empty 200 where items were built',
				{ file: '', summary: summaryOf(whole) },
				/isn't its summary's/,
			],
			[
				'fewer rows than the summary counts',
				{ file: whole, summary: summaryOf(whole, 'products', 3) },
				/has 2 rows, but its summary counts 3/,
			],
			[
				'a line that is not JSON',
				{
					file: `${JSON.stringify(rowA)}\n{oops\n`,
					summary: summaryOf(`${JSON.stringify(rowA)}\n{oops\n`),
				},
				/Line 2 .* isn't JSON/,
			],
			[
				'a line that is not a row',
				{ file: '{"path":"/p/1"}\n', summary: summaryOf('{"path":"/p/1"}\n') },
				/Line 1 .* isn't a row/,
			],
			[
				'a blank line',
				{
					file: `${JSON.stringify(rowA)}\n\n`,
					summary: summaryOf(`${JSON.stringify(rowA)}\n\n`, 'products', 1),
				},
				/Line 2 .* isn't JSON/,
			],
			[
				'no line break after the last row',
				{ file: JSON.stringify(rowA), summary: summaryOf(JSON.stringify(rowA), 'products', 1) },
				/last line doesn't end with a line break/,
			],
			[
				'a byte-order mark',
				{
					file: `\uFEFF${fileOf(rowA)}`,
					summary: summaryOf(`\uFEFF${fileOf(rowA)}`, 'products', 1),
				},
				/starts with a byte-order mark/,
			],
		];

		it.each(cases)('%s', async (_name, feed, reason) => {
			const error = await run(getFeed({ httpRequest: deliveryServing({ products: feed }) })).catch(
				(e: unknown) => e,
			);
			expect(error).toBeInstanceOf(Error);
			expect((error as Error).message).toBe(
				'Feed "products" wasn\'t output: the file isn\'t whole.',
			);
			expect((error as { description?: string }).description).toMatch(reason);
		});

		it('fails on bytes that are not UTF-8', async () => {
			const bytes = Buffer.from([0xff, 0x0a]);
			const httpRequest = vi.fn(async (req: IHttpRequestOptions) =>
				req.url.endsWith('/summary') ? { sha256: sha256Of(bytes), itemCount: 1 } : bytes,
			);
			const error = await run(getFeed({ httpRequest })).catch((e: unknown) => e);
			expect((error as { description?: string }).description).toMatch(/not UTF-8/);
		});

		it('comes out as an error item with Continue On Fail', async () => {
			const [items] = await run(
				getFeed({
					httpRequest: deliveryServing({
						products: { file: fileOf(rowA), summary: summaryOf(whole) },
					}),
					continueOnFail: true,
				}),
			);
			expect(items).toEqual([
				{
					json: {
						feed: 'products',
						error: 'Feed "products" wasn\'t output: the file isn\'t whole.',
						description: expect.stringMatching(/isn't its summary's/),
					},
					pairedItem: { item: 0 },
				},
			]);
		});
	});

	describe('errors', () => {
		const failing = (error: unknown) =>
			vi.fn(async () => {
				throw error;
			});

		it('says the key was rejected on a 401', async () => {
			await expect(run(getFeed({ httpRequest: failing(httpError(401)) }))).rejects.toThrow(
				'The API key was rejected by the Delivery URL.',
			);
		});

		it("passes on the server's reason for a feed it does not serve", async () => {
			await expect(run(getFeed({ httpRequest: deliveryServing({}) }))).rejects.toThrow(
				'No feed declared on this dev server.',
			);
		});

		it('says which feed and manifest on a 404 without a body', async () => {
			await expect(run(getFeed({ httpRequest: failing(httpError(404)) }))).rejects.toThrow(
				'No feed "products" for manifest "1.0.0" at the Delivery URL.',
			);
		});

		it('passes on a failed build (item-read-failed) and outputs no rows', async () => {
			const httpRequest = failing(
				httpError(500, {
					error: 'item-read-failed',
					message:
						'Feed "products" could not be built: the read of /products/p-1 was not a complete 200.',
				}),
			);
			await expect(run(getFeed({ httpRequest }))).rejects.toThrow(
				'Feed "products" could not be built: the read of /products/p-1 was not a complete 200.',
			);
		});

		it("passes on the server's reason when the file request fails, its body read as bytes", async () => {
			const reason =
				'Feed "products" could not be built: the read of /products/p-2 was not a complete 200.';
			const httpRequest = vi.fn(async (req: IHttpRequestOptions) => {
				if (req.url.endsWith('/summary')) return summaryOf(fileOf(rowA));
				throw httpError(
					500,
					Buffer.from(JSON.stringify({ error: 'item-read-failed', message: reason })),
				);
			});
			await expect(run(getFeed({ httpRequest }))).rejects.toThrow(reason);
		});

		it('fails when the file request fails after the summary', async () => {
			const httpRequest = vi.fn(async (req: IHttpRequestOptions) => {
				if (req.url.endsWith('/summary')) return summaryOf(fileOf(rowA));
				throw httpError(503);
			});
			await expect(run(getFeed({ httpRequest }))).rejects.toThrow(
				"The Delivery URL is busy or can't answer right now",
			);
			expect(httpRequest).toHaveBeenCalledTimes(2);
		});

		it('says the Delivery URL could not be reached', async () => {
			const httpRequest = failing(
				Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
			);
			await expect(run(getFeed({ httpRequest }))).rejects.toThrow(
				"Couldn't reach the Delivery URL (http://localhost:5200).",
			);
		});

		it.each([
			['not JSON', 'oops'],
			['no sha256', { itemCount: 1 }],
			['an upper-case sha256', { itemCount: 1, sha256: 'A'.repeat(64) }],
			['no itemCount', { sha256: 'a'.repeat(64) }],
			['a negative itemCount', { sha256: 'a'.repeat(64), itemCount: -1 }],
		])('fails on a summary with %s, before reading the file', async (_name, body) => {
			const httpRequest = vi.fn(async () => body);
			await expect(run(getFeed({ httpRequest }))).rejects.toThrow(
				'The Delivery URL didn\'t answer with a summary for feed "products".',
			);
			expect(httpRequest).toHaveBeenCalledTimes(1);
		});

		it('comes out as an error item with Continue On Fail', async () => {
			const [items] = await run(
				getFeed({ httpRequest: failing(httpError(401)), continueOnFail: true }),
			);
			expect(items).toEqual([
				{
					json: { feed: 'products', error: 'The API key was rejected by the Delivery URL.' },
					pairedItem: { item: 0 },
				},
			]);
		});

		it('fails on an empty Feed Name without a request', async () => {
			const httpRequest = vi.fn();
			await expect(run(getFeed({ httpRequest, feedName: ' ' }))).rejects.toThrow(
				'Feed Name is empty.',
			);
			expect(httpRequest).not.toHaveBeenCalled();
		});
	});
});

describe('Enterspeed Context Graph — Feed › Mark Applied', () => {
	const sha = sha256Of(fileOf(rowA, rowB));

	it('records one sha256 for a run of one item per row, and sends no request', async () => {
		const staticData: IDataObject = {};
		const httpRequest = vi.fn();
		const [items] = await run(
			markApplied({ staticData, sha256: sha, items: [{}, {}, {}], httpRequest }),
		);
		expect(items).toEqual([{ json: { feed: 'products', sha256: sha }, pairedItem: { item: 0 } }]);
		expect(staticData).toEqual({ [`enterspeedFeedApplied:${FEED_URL}`]: sha });
		expect(httpRequest).not.toHaveBeenCalled();
	});

	it('replaces the sha256 recorded before', async () => {
		const staticData: IDataObject = {
			[`enterspeedFeedApplied:${FEED_URL}`]: 'b'.repeat(64),
			other: 1,
		};
		await run(markApplied({ staticData, sha256: sha }));
		expect(staticData).toEqual({ [`enterspeedFeedApplied:${FEED_URL}`]: sha, other: 1 });
	});

	it('refuses items naming different files and records nothing', async () => {
		const staticData: IDataObject = {};
		await expect(
			run(
				markApplied({
					staticData,
					sha256: (i) => (i === 0 ? sha : 'c'.repeat(64)),
					items: [{}, {}],
				}),
			),
		).rejects.toThrow('The items name more than one SHA-256: mark one file applied per run.');
		expect(staticData).toEqual({});
	});

	it.each([[''], ['not-a-sha'], ['A'.repeat(64)]])('refuses %j as a sha256', async (value) => {
		const staticData: IDataObject = {};
		await expect(run(markApplied({ staticData, sha256: value }))).rejects.toThrow(
			"SHA-256 is not a feed summary's sha256 (64 lowercase hex digits).",
		);
		expect(staticData).toEqual({});
	});

	it('fails on an empty Feed Name', async () => {
		await expect(run(markApplied({ staticData: {}, sha256: sha, feedName: '' }))).rejects.toThrow(
			'Feed Name is empty.',
		);
	});
});
