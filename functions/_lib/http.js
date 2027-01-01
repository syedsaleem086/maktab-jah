/**
 * Core HTTP, Security, WebCrypto, Date/Hijri, CSV, and CSRF helpers
 * Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
 * Pure ESM WebCrypto (zero external dependencies, Workers + Node 22 compatible)
 */

export const DEFAULT_TENANT_ID = 'mqws-blr-01';
export const SESSION_COOKIE_NAME = 'mqws_session';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const HIJRI_MONTHS_EN = [
  'Muharram',
  'Safar',
  'Rabi al-Awwal',
  'Rabi al-Thani',
  'Jumada al-Awwal',
  'Jumada al-Thani',
  'Rajab',
  'Shaban',
  'Ramadan',
  'Shawwal',
  'Dhul Qadah',
  'Dhul Hijjah'
];

/**
 * Determine whether a request came over HTTPS (for Secure cookie flag).
 */
export function isHttpsRequest(request) {
  if (!request) return true;
  try {
    const xfProto = request.headers && request.headers.get('X-Forwarded-Proto');
    if (xfProto) {
      return xfProto.split(',')[0].trim().toLowerCase() === 'https';
    }
    const url = new URL(request.url);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Constant-time string comparison to avoid timing side channels.
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

/**
 * Return configured CORS allowed origins from env.ALLOWED_ORIGINS or env.ALLOWED_ORIGIN.
 */
export function getAllowedOrigins(env) {
  const raw = (env && (env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN)) || '';
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Build strict same-origin CORS headers.
 */
function buildCorsHeaders(request, env) {
  const headers = new Headers();
  headers.set('Vary', 'Origin');

  if (!request || !request.headers) return headers;
  const origin = request.headers.get('Origin');
  if (!origin) return headers;

  let allowed = false;
  try {
    const reqUrl = new URL(request.url);
    if (origin === reqUrl.origin) {
      allowed = true;
    }
  } catch {
    // ignore malformed request URL
  }

  if (!allowed) {
    const configured = getAllowedOrigins(env);
    if (configured.includes(origin)) {
      allowed = true;
    }
  }

  if (allowed) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-MQWS-CSRF');
  }

  return headers;
}

function setHeaderEntry(targetHeaders, key, value) {
  if (value === undefined || value === null) return;
  const name = String(key);
  if (name.toLowerCase() !== 'set-cookie') {
    targetHeaders.set(name, String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      targetHeaders.append('Set-Cookie', String(value[i]));
    }
    return;
  }
  targetHeaders.append('Set-Cookie', String(value));
}

/**
 * Merge extra headers safely (preserving multiple Set-Cookie entries).
 */
function applyExtraHeaders(targetHeaders, extraHeaders) {
  if (!extraHeaders) return;
  if (extraHeaders instanceof Headers) {
    for (const [k, v] of extraHeaders.entries()) {
      setHeaderEntry(targetHeaders, k, v);
    }
    return;
  }
  if (Array.isArray(extraHeaders)) {
    for (let i = 0; i < extraHeaders.length; i++) {
      const pair = extraHeaders[i];
      if (Array.isArray(pair) && pair.length >= 2) {
        setHeaderEntry(targetHeaders, pair[0], pair[1]);
      }
    }
    return;
  }
  if (typeof extraHeaders === 'object') {
    for (const [k, v] of Object.entries(extraHeaders)) {
      setHeaderEntry(targetHeaders, k, v);
    }
  }
}

/**
 * Create a JSON HTTP response with security and strict same-origin CORS headers.
 */
export function jsonResponse(data, status = 200, extraHeaders = null, request = null, env = null) {
  const headers = buildCorsHeaders(request, env);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  applyExtraHeaders(headers, extraHeaders);

  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}

/**
 * Create a standardized JSON error response.
 */
export function errorResponse(
  message,
  status = 400,
  code = 'BAD_REQUEST',
  details = null,
  request = null,
  env = null
) {
  return jsonResponse(
    {
      ok: false,
      error: String(message || 'Request failed'),
      code: String(code || 'BAD_REQUEST'),
      details: details === undefined ? null : details
    },
    status,
    null,
    request,
    env
  );
}

/**
 * Handle CORS preflight OPTIONS requests.
 */
export function handleOptions(request, env) {
  const headers = buildCorsHeaders(request, env);
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(null, { status: 204, headers });
}

/**
 * Recursively verify parsed JSON contains no prototype-pollution keys.
 */
function hasForbiddenKeys(value, depth = 0) {
  if (depth > 32 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasForbiddenKeys(value[i], depth + 1)) return true;
    }
    return false;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (FORBIDDEN_JSON_KEYS.has(key) || hasForbiddenKeys(value[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Safely read and parse a JSON request body with size limit and prototype-pollution blocking.
 */
export async function readJsonBody(request, maxBytes = 65536) {
  if (!request) {
    return { ok: false, data: null, error: 'Missing request object' };
  }

  const contentLengthHeader = request.headers && request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, data: null, error: 'Request payload exceeds size limit' };
    }
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, data: null, error: 'Unable to read request body' };
  }

  if (new TextEncoder().encode(rawText).length > maxBytes) {
    return { ok: false, data: null, error: 'Request payload exceeds size limit' };
  }

  if (rawText.trim() === '') {
    return { ok: true, data: {}, error: null };
  }

  let forbiddenDetected = false;
  let parsed = null;
  try {
    parsed = JSON.parse(rawText, (key, val) => {
      if (FORBIDDEN_JSON_KEYS.has(key)) forbiddenDetected = true;
      return val;
    });
  } catch {
    return { ok: false, data: null, error: 'Invalid JSON syntax in request body' };
  }

  if (forbiddenDetected || hasForbiddenKeys(parsed)) {
    return { ok: false, data: null, error: 'Forbidden property key in JSON payload' };
  }

  if (parsed === null || typeof parsed !== 'object') {
    return { ok: false, data: null, error: 'JSON body must be an object or array' };
  }

  return { ok: true, data: parsed, error: null };
}

/**
 * Parse Cookie header into a null-prototype key/value map.
 */
export function parseCookies(request) {
  const out = Object.create(null);
  if (!request || !request.headers) return out;
  const header = request.headers.get('Cookie');
  if (!header) return out;

  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    const eqIdx = part.indexOf('=');
    if (!part || eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (!name || FORBIDDEN_JSON_KEYS.has(name)) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      out[name] = decodeURIComponent(rawVal);
    } catch {
      out[name] = rawVal;
    }
  }
  return out;
}

/**
 * Build Set-Cookie header for the session token.
 */
export function buildSessionCookie(token, maxAgeSec = 1209600, isSecure = true) {
  const safeMaxAge = Number.isFinite(Number(maxAgeSec))
    ? Math.max(0, Math.floor(Number(maxAgeSec)))
    : 1209600;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(String(token || ''))}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${safeMaxAge}`
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * Build Set-Cookie header that clears the session cookie immediately.
 */
export function clearSessionCookie(isSecure = true) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT'
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * Compute lowercase hex SHA-256 hash using WebCrypto.
 */
export async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Generate cryptographically strong random hex string.
 */
export function randomHex(byteLen = 16) {
  const len = Math.max(1, Math.min(256, Math.floor(Number(byteLen) || 16)));
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  let hex = '';
  for (let i = 0; i < buf.length; i++) {
    hex += buf[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Generate a sortable, collision-resistant prefixed ID.
 */
export function makeId(prefix = 'id') {
  const cleanPrefix = String(prefix || 'id').replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  return `${cleanPrefix}-${Date.now().toString(36)}-${randomHex(6)}`;
}

/**
 * Sanitize user-provided text: strip control chars, normalize CRLF, trim, clamp length.
 */
export function sanitizeText(val, maxLen = 500) {
  if (val === null || val === undefined) return '';
  const limit = Math.max(0, Math.floor(Number(maxLen) || 500));
  const cleaned = String(val)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return cleaned.length > limit ? cleaned.slice(0, limit).trim() : cleaned;
}

/**
 * Convert Date (or timestamp) to ISO-8601 UTC string.
 */
export function toIsoUtc(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/**
 * Convert Date (or timestamp) to SQLite UTC string 'YYYY-MM-DD HH:MM:SS'
 * so SQLite datetime('now') lexicographical and index comparisons always match.
 */
export function toSqliteUtc(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  return valid.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Validate a real Gregorian calendar date in YYYY-MM-DD format (1900-2100).
 */
export function isValidIsoDate(str) {
  if (typeof str !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Validate an https:// URL or a safe root-relative path (/... without // or control chars).
 * Rejects javascript:, data:, vbscript:, http:, and protocol-relative URLs.
 */
export function isSafeHttpsUrl(str) {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('\\');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Escape a CSV cell according to RFC-4180 while neutralizing spreadsheet formula injection.
 */
export function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Return current Bengaluru (IST, UTC+05:30) calendar date as YYYY-MM-DD.
 */
export function todayIsoDate(date = new Date()) {
  const baseMs = date instanceof Date ? date.getTime() : Date.now();
  const istMs = baseMs + (5 * 60 + 30) * 60 * 1000;
  const ist = new Date(istMs);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Tabular Islamic calendar fallback for environments without islamic-umalqura ICU data.
 */
function fallbackHijriFromUtcDate(utcDate) {
  const y = utcDate.getUTCFullYear();
  const m = utcDate.getUTCMonth() + 1;
  const d = utcDate.getUTCDate();

  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  const jd =
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045;

  let l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const hMonth = Math.floor((24 * l) / 709);
  const hDay = l - Math.floor((709 * hMonth) / 24);
  const hYear = 30 * n + j - 30;
  const monthName = HIJRI_MONTHS_EN[Math.max(0, Math.min(11, hMonth - 1))] || `Month ${hMonth}`;
  return `${hDay} ${monthName} ${hYear} AH`;
}

/**
 * Compute clean Hijri calendar label for Bengaluru (IST +05:30) with optional Hilal offset days.
 */
export function bengaluruHijriLabel(offsetDays = 0) {
  const safeOffset = Number.isFinite(Number(offsetDays)) ? Math.trunc(Number(offsetDays)) : 0;
  const nowIstMs = Date.now() + (5 * 60 + 30) * 60 * 1000 + safeOffset * 86400000;
  const targetDate = new Date(nowIstMs);

  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    });
    const parts = fmt.formatToParts(targetDate);
    const day = parts.find((p) => p.type === 'day')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const yearRaw = parts.find((p) => p.type === 'year')?.value;
    const yearNum = yearRaw ? Number(String(yearRaw).replace(/\D/g, '')) : 0;

    if (day && month && yearNum >= 1400 && yearNum <= 1600) {
      return `${day} ${month} ${yearNum} AH`;
    }
  } catch {
    // Fall through to tabular Islamic calculation
  }

  return fallbackHijriFromUtcDate(targetDate);
}

/**
 * Validate X-MQWS-CSRF header against active session token on mutating HTTP methods.
 */
export function verifyCsrf(request, session) {
  if (!request) return false;
  const method = String(request.method || 'GET').toUpperCase();
  if (!MUTATING_METHODS.has(method)) return true;

  if (!session) return false;
  const expected = session.csrfToken || session.csrf_token || '';
  if (!expected) return false;

  const provided = (request.headers && request.headers.get('X-MQWS-CSRF')) || '';
  if (!provided) return false;

  return constantTimeEqual(String(provided).trim(), String(expected).trim());
}
