import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

describe('Immutable document version client', () => {
  let vite;
  let api;
  let originalFetch;

  before(async () => {
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } });
    ({ api } = await vite.ssrLoadModule('./src/api/client.js'));
    originalFetch = globalThis.fetch;
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await vite?.close();
  });

  it('requests an exact version with browser credentials', async () => {
    let request;
    const saved = { versionNo: 2, contentText: 'Original saved agreement', contentHash: 'a'.repeat(64) };
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => saved };
    };
    assert.deepEqual(await api.version('draft-id', 2), saved);
    assert.match(request.url, /\/drafts\/draft-id\/documents\/2$/);
    assert.equal(request.options.credentials, 'include');
  });

  it('never substitutes mock or live draft content for failed historical reads', async () => {
    for (const status of [401, 404, 409, 503]) {
      globalThis.fetch = async () => ({ ok: false, status, json: async () => ({ error: 'Saved version unavailable' }) });
      await assert.rejects(api.version('draft-id', 1), { status, message: 'Saved version unavailable' });
    }
    globalThis.fetch = async () => { throw new TypeError('Offline'); };
    await assert.rejects(api.version('draft-id', 1), /Offline/);
  });
});
