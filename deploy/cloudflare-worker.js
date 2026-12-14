// Cloudflare Worker: serves BottleCo under /opsagent/bottleco/app/ and proxies only the headers the API needs.
// Production requires PROXY_SECRET here and the matching BOTTLECO_PROXY_SECRET on Cloud Run.
const ENGINE = 'https://bottleco-660819960285.asia-southeast1.run.app';
const PREFIX = '/opsagent/bottleco/app';
const MAX_BODY = 64 * 1024;
const PASS_HEADERS = ['accept', 'content-type', 'cf-connecting-ip'];

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function json(text, status) {
  return new Response(JSON.stringify({ detail: text }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function secured(response, path) {
  const out = new Response(response.body, response);
  const h = out.headers;
  h.set('content-security-policy', CSP);
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  h.set('cross-origin-opener-policy', 'same-origin');
  if (path.startsWith('/api/')) h.set('cache-control', 'no-store');
  else if (path.startsWith('/assets/')) h.set('cache-control', 'public, max-age=31536000, immutable');
  else h.set('cache-control', 'no-cache');
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === PREFIX) return Response.redirect(url.origin + PREFIX + '/', 301);
    if (!url.pathname.startsWith(PREFIX + '/')) return fetch(request);

    const path = url.pathname.slice(PREFIX.length) || '/';
    const api = path.startsWith('/api/');
    if (api && !env.PROXY_SECRET) return json('BottleCo proxy protection is not configured.', 503);

    if (api) {
      const declared = Number(request.headers.get('content-length') || 0);
      if (declared > MAX_BODY) return json('Request body is too large (64 KB maximum).', 413);
    }

    // Do not forward noelpaliath.com cookies, authorization headers, or unrelated metadata to Google Cloud.
    const headers = new Headers();
    for (const name of PASS_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set('x-bottleco-proxy-secret', env.PROXY_SECRET || '');

    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') { init.body = request.body; init.duplex = 'half'; }
    const proxied = new Request(ENGINE + path + url.search, init);
    const response = await fetch(proxied);
    return secured(response, path);
  }
};
