import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './cloudflare-worker.js';

const URL = 'https://noelpaliath.com/opsagent/bottleco/app/api/ask/stream';

function upstream(response = new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })) {
  const calls = [];
  globalThis.fetch = async request => {
    calls.push(request);
    return response;
  };
  return calls;
}

test('API fails closed when the proxy secret is missing', async () => {
  upstream();
  const r = await worker.fetch(new Request(URL), {});
  assert.equal(r.status, 503);
});

test('oversized declared bodies are rejected before reaching Cloud Run', async () => {
  const calls = upstream();
  const r = await worker.fetch(new Request(URL, {
    method: 'POST', headers: { 'content-length': String(64 * 1024 + 1) }
  }), { PROXY_SECRET: 'test-secret' });
  assert.equal(r.status, 413);
  assert.equal(calls.length, 0);
});

test('only required headers and the proxy secret reach Cloud Run', async () => {
  const calls = upstream();
  const r = await worker.fetch(new Request(URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.10',
      cookie: 'private=do-not-forward',
      authorization: 'Bearer do-not-forward'
    },
    body: '{}'
  }), { PROXY_SECRET: 'test-secret' });
  assert.equal(r.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.get('content-type'), 'application/json');
  assert.equal(calls[0].headers.get('cf-connecting-ip'), '203.0.113.10');
  assert.equal(calls[0].headers.get('cookie'), null);
  assert.equal(calls[0].headers.get('authorization'), null);
  assert.equal(calls[0].headers.get('x-bottleco-proxy-secret'), 'test-secret');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});
