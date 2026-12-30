import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findLatestProductByTitleOrHandle,
  deleteWebhookSubscription,
  ensureRequiredWebhookSubscriptions,
  getColorPatternMetaobjectIdsByTaxonomyValueIds,
  getRequiredShopifyWebhookCallbackUrl,
  listWebhookSubscriptions,
  resolveTaxonomyCategory,
  syncProductVariantInventoryLevels,
} from '../../../../../../aws/src/providers/shopify/client.js';

test('syncProductVariantInventoryLevels sets the requested quantity at the only active location', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  const originalInventoryLocationId = process.env.SHOPIFY_INVENTORY_LOCATION_ID;
  const originalLocationId = process.env.SHOPIFY_LOCATION_ID;
  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';
  process.env.SHOPIFY_INVENTORY_LOCATION_ID = '';
  process.env.SHOPIFY_LOCATION_ID = '';
  const requests: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    requests.push({ url, method, body });

    if (url.includes('/products/123.json')) {
      return new Response(JSON.stringify({
        product: {
          variants: [{
            id: 456,
            sku: '11750',
            position: 1,
            inventory_item_id: 789,
          }],
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url.includes('/locations.json')) {
      return new Response(JSON.stringify({
        locations: [{ id: 321, active: true }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url.includes('/inventory_levels/set.json')) {
      return new Response(JSON.stringify({ inventory_level: { available: 1 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected Shopify request: ${url}`);
  };

  try {
    await syncProductVariantInventoryLevels(123, [{ sku: '11750', position: 1, quantity: 1 }]);

    const setRequest = requests.find((request) => request.url.includes('/inventory_levels/set.json'));
    assert.equal(setRequest?.method, 'POST');
    assert.deepEqual(setRequest?.body, {
      location_id: 321,
      inventory_item_id: 789,
      available: 1,
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
    process.env.SHOPIFY_INVENTORY_LOCATION_ID = originalInventoryLocationId;
    process.env.SHOPIFY_LOCATION_ID = originalLocationId;
  }
});

test('getColorPatternMetaobjectIdsByTaxonomyValueIds maps taxonomy references to metaobjects', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: {
      metaobjects: {
        nodes: [{
          id: 'gid://shopify/Metaobject/1',
          fields: [{ key: 'color_taxonomy_reference', value: '["gid://shopify/TaxonomyValue/1"]' }],
        }],
      },
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    assert.deepEqual(await getColorPatternMetaobjectIdsByTaxonomyValueIds([
      'gid://shopify/TaxonomyValue/1',
    ]), {
      'gid://shopify/TaxonomyValue/1': 'gid://shopify/Metaobject/1',
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('getRequiredShopifyWebhookCallbackUrl builds HTTPS callback URLs from env config', () => {
  const originalBaseUrl = process.env.SHOPIFY_WEBHOOK_BASE_URL;

  process.env.SHOPIFY_WEBHOOK_BASE_URL = 'https://example.com/';

  try {
    assert.equal(getRequiredShopifyWebhookCallbackUrl('ORDERS_PAID'), 'https://example.com/api/hooks/shopify/orders-paid');
    assert.equal(getRequiredShopifyWebhookCallbackUrl('ORDERS_CANCELLED'), 'https://example.com/api/hooks/shopify/orders-cancelled');
    assert.equal(getRequiredShopifyWebhookCallbackUrl('REFUNDS_CREATE'), 'https://example.com/api/hooks/shopify/refunds-create');
  } finally {
    process.env.SHOPIFY_WEBHOOK_BASE_URL = originalBaseUrl;
  }
});

test('getRequiredShopifyWebhookCallbackUrl never doubles /api when the base URL already ends in /api', () => {
  const originalBaseUrl = process.env.SHOPIFY_WEBHOOK_BASE_URL;

  try {
    for (const base of ['https://example.com/api', 'https://example.com/api/', ' https://example.com/API ']) {
      process.env.SHOPIFY_WEBHOOK_BASE_URL = base;
      assert.equal(getRequiredShopifyWebhookCallbackUrl('ORDERS_PAID'), 'https://example.com/api/hooks/shopify/orders-paid', base);
    }

    process.env.SHOPIFY_WEBHOOK_BASE_URL = 'https://example.com/api-gateway';
    assert.equal(getRequiredShopifyWebhookCallbackUrl('ORDERS_PAID'), 'https://example.com/api-gateway/api/hooks/shopify/orders-paid');
  } finally {
    process.env.SHOPIFY_WEBHOOK_BASE_URL = originalBaseUrl;
  }
});

test('listWebhookSubscriptions returns normalized HTTP webhook subscriptions', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';

  globalThis.fetch = async () => new Response(JSON.stringify({
    data: {
      webhookSubscriptions: {
        edges: [
          {
            node: {
              id: 'gid://shopify/WebhookSubscription/1',
              topic: 'ORDERS_UPDATED',
              endpoint: {
                __typename: 'WebhookHttpEndpoint',
                callbackUrl: 'https://example.com/api/hooks/shopify/orders-paid',
              },
            },
          },
        ],
      },
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const result = await listWebhookSubscriptions();
    assert.deepEqual(result, [{
      id: 'gid://shopify/WebhookSubscription/1',
      topic: 'ORDERS_UPDATED',
      callbackUrl: 'https://example.com/api/hooks/shopify/orders-paid',
    }]);
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('ensureRequiredWebhookSubscriptions creates only missing required subscriptions', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  const originalBaseUrl = process.env.SHOPIFY_WEBHOOK_BASE_URL;
  const requests: Array<{ query: string; variables?: Record<string, unknown> }> = [];

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';
  process.env.SHOPIFY_WEBHOOK_BASE_URL = 'https://example.com';

  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as { query?: string; variables?: Record<string, unknown> };
    requests.push({ query: payload.query ?? '', variables: payload.variables });

    if (payload.query?.includes('query ListWebhookSubscriptions')) {
      return new Response(JSON.stringify({
        data: {
          webhookSubscriptions: {
            edges: [
              {
                node: {
                  id: 'gid://shopify/WebhookSubscription/1',
                  topic: 'ORDERS_UPDATED',
                  endpoint: {
                    __typename: 'WebhookHttpEndpoint',
                    callbackUrl: 'https://example.com/api/hooks/shopify/orders-paid',
                  },
                },
              },
            ],
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (payload.query?.includes('mutation RegisterWebhookSubscription')) {
      const topic = String(payload.variables?.topic ?? '');
      const callbackUrl = String(payload.variables?.callbackUrl ?? '');
      return new Response(JSON.stringify({
        data: {
          webhookSubscriptionCreate: {
            webhookSubscription: {
              id: `gid://shopify/WebhookSubscription/${topic}`,
              topic,
              endpoint: {
                __typename: 'WebhookHttpEndpoint',
                callbackUrl,
              },
            },
            userErrors: [],
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unexpected fetch call: ${payload.query}`);
  };

  try {
    const result = await ensureRequiredWebhookSubscriptions();
    assert.deepEqual(result.existing, [{
      id: 'gid://shopify/WebhookSubscription/1',
      topic: 'ORDERS_UPDATED',
      callbackUrl: 'https://example.com/api/hooks/shopify/orders-paid',
    }]);
    assert.equal(result.created.length, 5);
    assert.deepEqual(result.created.map((item) => item.topic).sort(), [
      'DISPUTES_CREATE',
      'DISPUTES_UPDATE',
      'ORDERS_UPDATED',
      'REFUNDS_CREATE',
      'RETURNS_APPROVE',
    ]);
    assert.equal(requests.filter((request) => request.query.includes('mutation RegisterWebhookSubscription')).length, 5);
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
    process.env.SHOPIFY_WEBHOOK_BASE_URL = originalBaseUrl;
  }
});

test('deleteWebhookSubscription sends the expected GraphQL mutation', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';

  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as { query?: string; variables?: Record<string, unknown> };

    assert.match(payload.query ?? '', /mutation DeleteWebhookSubscription/);
    assert.equal(payload.variables?.id, 'gid://shopify/WebhookSubscription/1');

    return new Response(JSON.stringify({
      data: {
        webhookSubscriptionDelete: {
          deletedWebhookSubscriptionId: 'gid://shopify/WebhookSubscription/1',
          userErrors: [],
        },
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    await deleteWebhookSubscription('gid://shopify/WebhookSubscription/1');
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('resolveTaxonomyCategory falls back from path lookup to leaf lookup', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';

  const searches: string[] = [];

  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as { variables?: { search?: string } };
    const search = String(payload.variables?.search ?? '');
    searches.push(search);

    if (search === 'Electronics > Audio > Receivers') {
      return new Response(JSON.stringify({
        data: {
          taxonomy: {
            categories: { edges: [] },
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (search === 'Receivers') {
      return new Response(JSON.stringify({
        data: {
          taxonomy: {
            categories: {
              edges: [{
                node: {
                  id: 'gid://shopify/TaxonomyCategory/el-2-3-10',
                  fullName: 'Electronics > Audio > Receivers',
                  name: 'Receivers',
                  isLeaf: true,
                },
              }],
            },
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({
      data: {
        taxonomy: {
          categories: { edges: [] },
        },
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await resolveTaxonomyCategory('Electronics > Audio > Receivers');
    assert.ok(result);
    assert.equal(result?.id, 'gid://shopify/TaxonomyCategory/el-2-3-10');
    assert.ok(searches.includes('Electronics > Audio > Receivers'));
    assert.ok(searches.includes('Receivers'));
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('resolveTaxonomyCategory chooses the best scored match when multiple candidates exist', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';

  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as { variables?: { search?: string } };
    const search = String(payload.variables?.search ?? '');

    if (search === 'Amplifiers') {
      return new Response(JSON.stringify({
        data: {
          taxonomy: {
            categories: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/TaxonomyCategory/el-2-3-10',
                    fullName: 'Electronics > Audio > Amplifiers',
                    name: 'Amplifiers',
                    isLeaf: true,
                  },
                },
                {
                  node: {
                    id: 'gid://shopify/TaxonomyCategory/home-1-2-3',
                    fullName: 'Home > Decor > Amplifiers',
                    name: 'Amplifiers',
                    isLeaf: true,
                  },
                },
              ],
            },
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({
      data: {
        taxonomy: {
          categories: { edges: [] },
        },
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await resolveTaxonomyCategory('Electronics > Audio > Amplifiers');
    assert.ok(result);
    assert.equal(result?.id, 'gid://shopify/TaxonomyCategory/el-2-3-10');
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('resolveTaxonomyCategory prefers Electronics > Audio path when receiver results are ambiguous', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'token';

  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as { variables?: { search?: string } };
    const search = String(payload.variables?.search ?? '');

    if (search === 'Electronics > Audio > Receivers') {
      return new Response(JSON.stringify({
        data: {
          taxonomy: {
            categories: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/TaxonomyCategory/fr-7-1-2',
                    fullName: 'Furniture > Chairs > Armchairs, Recliners & Sleeper Chairs > Recliners',
                    name: 'Recliners',
                    isLeaf: true,
                  },
                },
              ],
            },
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (search === 'Receivers') {
      return new Response(JSON.stringify({
        data: {
          taxonomy: {
            categories: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/TaxonomyCategory/el-11-2',
                    fullName: 'Electronics > Marine Electronics > Marine Audio & Video Receivers',
                    name: 'Marine Audio & Video Receivers',
                    isLeaf: true,
                  },
                },
                {
                  node: {
                    id: 'gid://shopify/TaxonomyCategory/el-2-2-1',
                    fullName: 'Electronics > Audio > Audio Components > Audio & Video Receivers',
                    name: 'Audio & Video Receivers',
                    isLeaf: true,
                  },
                },
              ],
            },
          },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({
      data: {
        taxonomy: {
          categories: { edges: [] },
        },
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await resolveTaxonomyCategory('Electronics > Audio > Receivers');
    assert.ok(result);
    assert.equal(result?.id, 'gid://shopify/TaxonomyCategory/el-2-2-1');
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});

test('findLatestProductByTitleOrHandle never matches another item that shares the title', async () => {
  const originalFetch = globalThis.fetch;
  const originalStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const originalAccessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  process.env.SHOPIFY_STORE_DOMAIN = 'test-shop.myshopify.com';
  process.env.SHOPIFY_ACCESS_TOKEN = 'test-token';
  globalThis.fetch = async (input) => new Response(JSON.stringify({
    products: String(input).includes('since_id') ? [] : [
      { id: 1, title: 'MIT MITerminator 2', variants: [{ sku: '11760' }] },
      { id: 2, title: 'MIT MITerminator 2', variants: [{ sku: '11762' }] },
      { id: 3, title: 'MIT MITerminator 2', variants: [{}] },
    ],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const title = 'MIT MITerminator 2';
    assert.equal((await findLatestProductByTitleOrHandle({ title, sku: '11760' }))?.id, 1);
    assert.equal(await findLatestProductByTitleOrHandle({ title, sku: '11761' }), null);
    assert.equal(await findLatestProductByTitleOrHandle({ title }), null);
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SHOPIFY_STORE_DOMAIN = originalStoreDomain;
    process.env.SHOPIFY_ACCESS_TOKEN = originalAccessToken;
  }
});
