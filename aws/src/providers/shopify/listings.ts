import { dollars, listingText, type ActiveListing, type PublicListing } from '../publicListing.js';
import { graphQlRequest, parseShopifyNumericId, toShopifyProductGid } from './client.js';

const PAGE = 250;
const MAX_PAGES = 8;

/** Every active product, newest first. */
export async function listShopifyListings(): Promise<ActiveListing[]> {
  const listings: ActiveListing[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data: { products: { nodes: Array<{ id: string; title: string; vendor: string | null }>; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await graphQlRequest(
      `query ActiveListings($first: Int!, $after: String) {
        products(first: $first, after: $after, query: "status:active", sortKey: CREATED_AT, reverse: true) {
          nodes { id title vendor }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { first: PAGE, after },
    );
    listings.push(...data.products.nodes.map(({ id, title, vendor }) => ({ source: 'shopify' as const, id: String(parseShopifyNumericId(id)), title, brand: vendor || null })));
    if (!data.products.pageInfo.hasNextPage) break;
    after = data.products.pageInfo.endCursor;
  }
  return listings;
}

export async function getShopifyListing(id: string): Promise<PublicListing | null> {
  const { product } = await graphQlRequest<{
    product: {
      title: string; vendor: string | null; productType: string | null; descriptionHtml: string | null; status: string;
      variants: { nodes: Array<{ title: string; price: string; availableForSale: boolean }> };
    } | null;
  }>(
    `query PublicListing($id: ID!) {
      product(id: $id) {
        title vendor productType descriptionHtml status
        variants(first: 20) { nodes { title price availableForSale } }
      }
    }`,
    { id: toShopifyProductGid(Number(id)) },
  );
  if (!product) return null;
  const options = product.variants.nodes;
  return {
    source: 'shopify', id, title: product.title, brand: product.vendor || null,
    active: product.status === 'ACTIVE',
    available: product.status === 'ACTIVE' && options.some((option) => option.availableForSale),
    price: options.map((option) => `${options.length > 1 ? `${option.title}: ` : ''}${dollars(Number(option.price))}`).join('; ') || null,
    details: product.productType ? [`Type: ${product.productType}`] : [],
    description: listingText(product.descriptionHtml ?? ''),
  };
}
