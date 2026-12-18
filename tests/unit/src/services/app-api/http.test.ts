import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfToken, getJson, postJson } from '@/services/app-api/http';

describe('app-api http csrf handling', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_APP_API_BASE_URL', '');
    vi.stubEnv('VITE_AIRTABLE_API_KEY', '');
    fetchMock.mockReset();
    clearCsrfToken();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    clearCsrfToken();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
  });

  it('stores csrf tokens from successful responses and attaches them to later write requests', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ userId: 'u-1', mustChangePassword: false, csrfToken: 'csrf-123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));

    await getJson('/api/auth/session');
    await postJson('/api/airtable/configured-records/users', { fields: { Name: 'User' } });

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/auth/session', expect.objectContaining({
      cache: 'no-store',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/airtable/configured-records/users', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-csrf-token': 'csrf-123',
      },
      body: JSON.stringify({ fields: { Name: 'User' } }),
    }));
  });

  it('treats the CDN index.html fallback as a missing API route (404)', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }));
    await expect(getJson('/api/dashboard/crm/vendors')).rejects.toMatchObject({ name: 'AppApiHttpError', statusCode: 404, code: 'APP_API_ROUTE_NOT_FOUND' });
  });

  it('clears the cached csrf token when requested', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ userId: 'u-1', mustChangePassword: false, csrfToken: 'csrf-123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));

    await getJson('/api/auth/session');
    clearCsrfToken();
    await postJson('/api/auth/logout', {});

    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/logout', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }));
  });

  it('keeps localhost browser requests on same-origin api paths even when a remote app api base url is configured', async () => {
    vi.stubEnv('VITE_APP_API_BASE_URL', 'https://example.execute-api.us-east-1.amazonaws.com');
    window.__APP_RUNTIME_CONFIG__ = {
      VITE_APP_API_BASE_URL: 'https://example.execute-api.us-east-1.amazonaws.com',
    };

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));

    await getJson('/api/ebay/runtime-config');

    expect(fetchMock).toHaveBeenCalledWith('/api/ebay/runtime-config', expect.objectContaining({
      cache: 'no-store',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }));
  });

  it('blocks absolute remote api urls from localhost browser sessions', async () => {
    vi.stubEnv('VITE_APP_API_BASE_URL', 'https://example.execute-api.us-east-1.amazonaws.com');

    await expect(getJson('https://example.execute-api.us-east-1.amazonaws.com/api/ebay/runtime-config')).rejects.toMatchObject({
      name: 'AppApiHttpError',
      statusCode: 403,
      code: 'LOCAL_REMOTE_API_BLOCKED',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('normalizes aborted requests into timeout errors', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));

    await expect(getJson('/api/airtable/configured-records')).rejects.toMatchObject({
      name: 'AppApiHttpError',
      statusCode: 504,
      code: 'APP_API_TIMEOUT',
      retryable: true,
    });
  });
});