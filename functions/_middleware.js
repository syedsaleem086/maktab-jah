/**
 * Global Cloudflare Pages Functions Middleware
 * - Sanitizes uncaught exceptions into safe HTTP 500 JSON (never leaks SQL or stack traces)
 * - Enforces defense-in-depth security headers on all /api/* responses
 * Pure ESM (zero external dependencies, Workers + Node 22 compatible)
 */

const API_SECURITY_HEADERS = [
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'],
  ['Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"],
  ['Cache-Control', 'no-store']
];

function isApiPath(request) {
  try {
    const { pathname } = new URL(request.url);
    return pathname === '/api' || pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

function getSafePath(request) {
  try {
    return new URL(request.url).pathname;
  } catch {
    return 'unknown';
  }
}

function applyApiSecurityHeaders(headers) {
  for (let i = 0; i < API_SECURITY_HEADERS.length; i++) {
    const [name, value] = API_SECURITY_HEADERS[i];
    headers.set(name, value);
  }
}

function buildInternalErrorResponse() {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(headers);

  return new Response(
    JSON.stringify({
      ok: false,
      code: 'INTERNAL_ERROR',
      error: 'An unexpected server error occurred.'
    }),
    { status: 500, headers }
  );
}

export async function onRequest(context) {
  const { request } = context;
  const apiRoute = isApiPath(request);

  try {
    const response = await context.next();
    if (!apiRoute || !response) {
      return response;
    }

    const nextHeaders = new Headers(response.headers);
    applyApiSecurityHeaders(nextHeaders);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: nextHeaders
    });
  } catch (err) {
    const method = String(request?.method || 'GET').toUpperCase();
    const path = getSafePath(request);
    const errName = err && err.name ? String(err.name) : 'Error';
    console.error('[mqws-middleware-error]', method, path, errName);
    return buildInternalErrorResponse();
  }
}
