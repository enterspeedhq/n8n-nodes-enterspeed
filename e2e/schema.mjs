// The graph the end-to-end run serves: one snapshot source (`catalogue`) whose
// export holds products, a model, an index to read them back from and a
// representation with a route, and a push source (`enrichment`) the enrichment
// template writes to, with its own model and shape. A second snapshot source,
// `pim`, takes a PIM's CSV export (the scheduled-export template's), keyed by
// its `sku` column, with an index of its own. It starts empty on every run.
import {
	defineEntity,
	defineSource,
	defineModel,
	defineEntryShape,
	defineIndexShape,
	defineRepresentation,
	defineModule,
	defineSchema,
	entryField,
	field,
	indexField,
	slot,
} from '@enterspeed/core';

const Product = defineEntity('product', {
	fields: {
		id: field.string(),
		name: field.string(),
	},
});

const Catalogue = defineSource('catalogue', { entities: [Product] });

// What the enrichment template writes: one record per product, in a source of
// its own. Its model is separate from ProductModel, so an enrichment changes
// only ProductEnrichment entries and never a ProductCard (the template's loop guard).
const ProductEnrichment = defineEntity('productEnrichment', {
	fields: {
		productId: field.string(),
		description: field.string(),
	},
});

const Enrichment = defineSource('enrichment', { entities: [ProductEnrichment] });

// A PIM product as the CSV export's columns name it; the export's other
// columns land with the record but nothing reads them.
const PimProduct = defineEntity('pimProduct', {
	fields: {
		sku: field.string(),
		name: field.string(),
	},
});

const Pim = defineSource('pim', { entities: [PimProduct] });

const productModel = defineModel('ProductModel', Product, {
	id: [{ field: 'id', key: 'productId' }],
	fields: {
		productId: field.string('id'),
		name: field.string('name'),
	},
});

const productCard = defineEntryShape('ProductCard', {
	of: productModel,
	fields: { productId: entryField.select(), name: entryField.select() },
});

const productEnrichmentModel = defineModel('ProductEnrichmentModel', ProductEnrichment, {
	id: [{ field: 'productId', key: 'productId' }],
	fields: {
		productId: field.string('productId'),
		description: field.string('description'),
	},
});

const productEnrichmentShape = defineEntryShape('ProductEnrichment', {
	of: productEnrichmentModel,
	fields: { productId: entryField.select(), description: entryField.select() },
});

const pimProductModel = defineModel('PimProductModel', PimProduct, {
	id: [{ field: 'sku', key: 'sku' }],
	fields: {
		sku: field.string('sku'),
		name: field.string('name'),
	},
});

const pimProductIndex = defineIndexShape('PimProductIndex', {
	of: pimProductModel,
	description: 'Every product in the PIM export',
	fields: {
		sku: indexField.filterable('keyword', { sortable: true, description: 'SKU' }),
		name: indexField.filterable('keyword', { description: 'Product name' }),
	},
});

const productIndex = defineIndexShape('ProductIndex', {
	of: productModel,
	description: 'Every product in the catalogue',
	fields: {
		productId: indexField.filterable('keyword', { sortable: true, description: 'Product id' }),
		name: indexField.filterable('keyword', { description: 'Product name' }),
	},
});

const productPage = defineRepresentation('ProductPage', {
	routes: ['/products/{productId}'],
	fields: ({ keys }) => ({
		product: slot.entry(productCard, { args: { productId: keys.productId } }),
	}),
});

export const schema = defineSchema({
	sources: [Catalogue, Enrichment, Pim],
	modules: [
		defineModule({ name: 'Catalogue', definitions: [productModel, productCard, productIndex] }),
		defineModule({ name: 'Enrichment', definitions: [productEnrichmentModel, productEnrichmentShape] }),
		defineModule({ name: 'Pim', definitions: [pimProductModel, pimProductIndex] }),
	],
	representations: [productPage],
});

// How the dev-server declares the sources: `catalogue` is a snapshot source, so
// it takes uploads (no cycle, so an upload deletes nothing); `enrichment` takes
// pushed records; `pim` takes CSV uploads, each row keyed by its `sku` column.
export const sources = {
	catalogue: { mode: 'snapshot' },
	enrichment: { mode: 'push' },
	pim: { mode: 'snapshot', fieldMap: { idColumn: 'sku', typeValue: 'pimProduct' } },
};
