/**
 * Authentication, PBKDF2 PIN Hashing, Lockout, Session, RBAC, Purdah Redaction, and Audit Helpers
 * Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
 * Pure ESM WebCrypto (zero external dependencies, Workers + Node 22 compatible)
 */

import {
  DEFAULT_TENANT_ID,
  SESSION_COOKIE_NAME,
  constantTimeEqual,
  errorResponse,
  makeId,
  parseCookies,
  randomHex,
  sanitizeText,
  sha256Hex,
  toSqliteUtc,
  verifyCsrf
} from './http.js';

export const SESSION_COOKIE = SESSION_COOKIE_NAME;
export const PIN_SALT_PREFIX = 'mqws-pin-v1:';
export const PBKDF2_ITERATIONS = 100000;
export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCKOUT_MINUTES = 15;

export const ROLE_GROUPS = {
  ADMIN: ['shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory'],
  ADMIN_WRITE: ['shariah_lead', 'finance_admin', 'campus_needs_lead'],
  LEADERSHIP_FINANCE: ['shariah_lead', 'finance_admin'],
  HOSTEL_OPS: [
    'shariah_lead',
    'finance_admin',
    'campus_needs_lead',
    'caretaker',
    'watchman_24x7',
    'medical_duty_ustad'
  ],
  USTAD: [
    'shariah_lead',
    'ustad_hifz',
    'ustad_nazirah_tajweed',
    'ustad_nios',
    'senior_reviewing_ustad',
    'medical_duty_ustad'
  ],
  PARENT: ['parent', 'shariah_lead']
};

const LEADERSHIP_FINANCE_SET = new Set(ROLE_GROUPS.LEADERSHIP_FINANCE);

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePbkdf2Hex(pin, saltHex, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(pin ?? '').trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

/**
 * Legacy SHA-256 PIN hash helper (retained for verifying pre-migration hashes).
 */
export async function hashPin(pin) {
  return sha256Hex(PIN_SALT_PREFIX + String(pin ?? '').trim());
}

/**
 * Hash a PIN with WebCrypto PBKDF2-SHA256 (100,000 iterations, 16-byte random salt).
 * Format: pbkdf2_sha256$100000$<32hexSalt>$<64hexHash>
 */
export async function hashPinPbkdf2(pin) {
  const saltHex = randomHex(16);
  const derivedHex = await derivePbkdf2Hex(pin, saltHex, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltHex}$${derivedHex}`;
}

/**
 * Verify a PIN against either PBKDF2-SHA256 or legacy SHA-256 stored hashes.
 * Returns { valid, needsUpgrade }.
 */
export async function verifyPinHash(pin, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') {
    return { valid: false, needsUpgrade: false };
  }
  const stored = storedHash.trim();
  if (!stored) return { valid: false, needsUpgrade: false };

  if (stored.startsWith('pbkdf2_sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return { valid: false, needsUpgrade: false };
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    const validFormat =
      Number.isInteger(iterations) &&
      iterations >= 10000 &&
      iterations <= 100000 &&
      /^[0-9a-f]{16,64}$/i.test(saltHex) &&
      /^[0-9a-f]{64}$/i.test(expectedHex);
    if (!validFormat) return { valid: false, needsUpgrade: false };

    const derivedHex = await derivePbkdf2Hex(pin, saltHex, iterations);
    const valid = constantTimeEqual(derivedHex.toLowerCase(), expectedHex.toLowerCase());
    return { valid, needsUpgrade: valid && iterations < PBKDF2_ITERATIONS };
  }

  const legacyHex = await hashPin(pin);
  const valid = constantTimeEqual(legacyHex.toLowerCase(), stored.toLowerCase());
  return { valid, needsUpgrade: valid };
}

/**
 * Determine whether Demo Quick-Login mode is enabled. Fails CLOSED when unset.
 */
export function isDemoModeEnabled(env) {
  return String(env?.DEMO_MODE ?? 'false').toLowerCase() === 'true';
}

/**
 * Extract best-effort client IP from Cloudflare/proxy headers.
 */
export function getClientIp(request) {
  if (!request || !request.headers) return '';
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return '';
}

/**
 * Return Cloudflare D1 database binding from env, or null if absent.
 */
export function getDb(env) {
  return env && env.DB ? env.DB : null;
}

/**
 * Check if a login attempt key is currently locked out in auth_login_attempts.
 * Gracefully returns unlocked if the table is absent in isolated test DBs.
 */
export async function checkLoginLockout(db, key) {
  const unlocked = { locked: false, failedCount: 0, retryAfterSec: 0, lockedUntil: null };
  if (!db || !key) return unlocked;

  try {
    const row = await db
      .prepare(
        `SELECT
           failed_count,
           locked_until,
           CASE
             WHEN locked_until IS NOT NULL AND datetime(locked_until) > datetime('now')
             THEN 1 ELSE 0
           END AS is_locked
         FROM auth_login_attempts
         WHERE attempt_key = ?
         LIMIT 1`
      )
      .bind(String(key))
      .first();

    if (!row || !row.is_locked) {
      return {
        locked: false,
        failedCount: Number(row?.failed_count || 0),
        retryAfterSec: 0,
        lockedUntil: null
      };
    }

    const lockedMs = Date.parse(`${String(row.locked_until).trim().replace(' ', 'T')}Z`);
    const retryAfterSec = Number.isFinite(lockedMs)
      ? Math.max(1, Math.min(LOGIN_LOCKOUT_MINUTES * 60, Math.ceil((lockedMs - Date.now()) / 1000)))
      : LOGIN_LOCKOUT_MINUTES * 60;

    return {
      locked: true,
      failedCount: Number(row.failed_count || LOGIN_MAX_FAILURES),
      retryAfterSec,
      lockedUntil: row.locked_until
    };
  } catch {
    return unlocked;
  }
}

/**
 * Record a failed PIN login attempt; locks the key for 15 minutes after 5 consecutive failures.
 * Gracefully no-ops if auth_login_attempts is absent in isolated test DBs.
 */
export async function recordLoginFailure(db, key) {
  const fallback = { failedCount: 0, locked: false, lockedUntil: null };
  if (!db || !key) return fallback;

  try {
    const existing = await db
      .prepare(
        `SELECT
           failed_count,
           CASE
             WHEN locked_until IS NOT NULL AND datetime(locked_until) <= datetime('now')
             THEN 1 ELSE 0
           END AS lockout_expired
         FROM auth_login_attempts
         WHERE attempt_key = ?
         LIMIT 1`
      )
      .bind(String(key))
      .first();

    const baseCount = existing && !existing.lockout_expired ? Number(existing.failed_count || 0) : 0;
    const nextCount = baseCount + 1;
    const lockedUntil =
      nextCount >= LOGIN_MAX_FAILURES
        ? toSqliteUtc(new Date(Date.now() + LOGIN_LOCKOUT_MINUTES * 60 * 1000))
        : null;

    await db
      .prepare(
        `INSERT INTO auth_login_attempts (attempt_key, failed_count, locked_until, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(attempt_key) DO UPDATE SET
           failed_count = excluded.failed_count,
           locked_until = excluded.locked_until,
           updated_at = datetime('now')`
      )
      .bind(String(key), nextCount, lockedUntil)
      .run();

    return { failedCount: nextCount, locked: Boolean(lockedUntil), lockedUntil };
  } catch {
    return fallback;
  }
}

/**
 * Clear recorded failed login attempts after a successful authentication.
 * Gracefully no-ops if auth_login_attempts is absent in isolated test DBs.
 */
export async function clearLoginFailures(db, key) {
  if (!db || !key) return;
  try {
    await db
      .prepare('DELETE FROM auth_login_attempts WHERE attempt_key = ?')
      .bind(String(key))
      .run();
  } catch {
    // ignore when table is absent in isolated tests
  }
}

/**
 * Opportunistically purge expired sessions from auth_sessions.
 */
export async function purgeExpiredSessions(db) {
  if (!db) return 0;
  try {
    const res = await db
      .prepare("DELETE FROM auth_sessions WHERE datetime(expires_at) <= datetime('now')")
      .run();
    return Number(res?.meta?.changes || 0);
  } catch {
    return 0;
  }
}

/**
 * Build gender-wing isolation scope for baneen/banaat/shared_admin enforcement.
 */
export function buildWingScope(session) {
  const raw = sanitizeText(session?.genderWing || session?.gender_wing || 'baneen', 24).toLowerCase();
  const wing = raw === 'banaat' || raw === 'shared_admin' ? raw : 'baneen';
  return {
    wing,
    isSharedAdmin: wing === 'shared_admin'
  };
}

/**
 * Sanitize internal session object for API JSON responses.
 */
export function sanitizeSessionForClient(session) {
  if (!session) return null;
  return {
    userId: session.userId,
    tenantId: session.tenantId,
    staffCode: session.staffCode,
    fullNameEn: session.fullNameEn,
    fullNameUr: session.fullNameUr,
    titleEn: session.titleEn,
    baseRole: session.baseRole,
    activeRole: session.activeRole,
    allowedRoles: session.allowedRoles,
    genderWing: session.genderWing,
    phoneE164: session.phoneE164,
    csrfToken: session.csrfToken
  };
}

/**
 * Safely parse allowed_roles_json ensuring the user's base role is always included.
 */
export function parseAllowedRoles(allowedRolesJson, baseRole) {
  const roles = new Set();
  if (baseRole) roles.add(String(baseRole));

  let list = [];
  if (Array.isArray(allowedRolesJson)) {
    list = allowedRolesJson;
  } else if (typeof allowedRolesJson === 'string' && allowedRolesJson.trim()) {
    try {
      const parsed = JSON.parse(allowedRolesJson);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (typeof r === 'string' && r.trim()) roles.add(r.trim());
  }
  return Array.from(roles);
}

/**
 * Extract raw session token from Cookie header or Authorization: Bearer header.
 */
export function extractSessionToken(request) {
  if (!request) return null;
  const cookies = parseCookies(request);
  if (cookies[SESSION_COOKIE] && String(cookies[SESSION_COOKIE]).trim()) {
    return String(cookies[SESSION_COOKIE]).trim();
  }
  const authHeader = request.headers && request.headers.get('Authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }
  return null;
}

/**
 * Look up an active, non-expired session joined with users_staff_profiles.
 */
export async function getSession(request, env) {
  const db = getDb(env);
  if (!db) return null;

  const rawToken = extractSessionToken(request);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT
         s.token_hash, s.tenant_id, s.user_id, s.active_role, s.csrf_token, s.expires_at,
         u.staff_code, u.full_name_en, u.full_name_ur, u.title_en,
         u.role_code AS base_role, u.allowed_roles_json, u.gender_wing, u.phone_e164
       FROM auth_sessions s
       INNER JOIN users_staff_profiles u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND datetime(s.expires_at) > datetime('now')
         AND u.is_active = 1
       LIMIT 1`
    )
    .bind(tokenHash)
    .first();

  if (!row) return null;

  const allowedRoles = parseAllowedRoles(row.allowed_roles_json, row.base_role);
  const activeRole = allowedRoles.includes(row.active_role) ? row.active_role : row.base_role;

  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    tenantId: row.tenant_id || DEFAULT_TENANT_ID,
    staffCode: row.staff_code,
    fullNameEn: row.full_name_en,
    fullNameUr: row.full_name_ur,
    titleEn: row.title_en || '',
    baseRole: row.base_role,
    activeRole,
    allowedRoles,
    genderWing: row.gender_wing || 'baneen',
    phoneE164: row.phone_e164 || '',
    csrfToken: row.csrf_token
  };
}

/**
 * Create a new 14-day session in auth_sessions for an authenticated user record.
 */
export async function createSession(db, user, request = null, overrideActiveRole = null) {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const csrfToken = randomHex(16);

  const clientIp = getClientIp(request);
  const ipHash = clientIp ? await sha256Hex(clientIp) : '';

  const tenantId = user.tenant_id || user.tenantId || DEFAULT_TENANT_ID;
  const userId = user.id || user.userId;
  const baseRole = user.role_code || user.baseRole;
  const allowedRoles = parseAllowedRoles(user.allowed_roles_json || user.allowedRoles, baseRole);
  const activeRole =
    overrideActiveRole && allowedRoles.includes(overrideActiveRole) ? overrideActiveRole : baseRole;

  await db
    .prepare(
      `INSERT INTO auth_sessions
         (token_hash, tenant_id, user_id, active_role, csrf_token, ip_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now', '+14 days'))`
    )
    .bind(tokenHash, tenantId, userId, activeRole, csrfToken, ipHash)
    .run();

  const session = {
    tokenHash,
    userId,
    tenantId,
    staffCode: user.staff_code || user.staffCode || '',
    fullNameEn: user.full_name_en || user.fullNameEn || '',
    fullNameUr: user.full_name_ur || user.fullNameUr || '',
    titleEn: user.title_en || user.titleEn || '',
    baseRole,
    activeRole,
    allowedRoles,
    genderWing: user.gender_wing || user.genderWing || 'baneen',
    phoneE164: user.phone_e164 || user.phoneE164 || '',
    csrfToken
  };

  return { token, csrfToken, session };
}

/**
 * Enforce authentication, optional role whitelist, and CSRF header on mutating methods.
 */
export async function requireAuth(request, env, allowedRoles = null, requireCsrfOnWrite = true) {
  const db = getDb(env);
  if (!db) {
    return {
      ok: false,
      response: errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env)
    };
  }

  const session = await getSession(request, env);
  if (!session) {
    return {
      ok: false,
      response: errorResponse('Authentication required', 401, 'UNAUTHORIZED', null, request, env)
    };
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(session.activeRole)) {
    return {
      ok: false,
      response: errorResponse(
        'Your active role does not have permission for this resource',
        403,
        'FORBIDDEN_ROLE',
        { activeRole: session.activeRole, allowedRoles },
        request,
        env
      )
    };
  }

  if (requireCsrfOnWrite && !verifyCsrf(request, session)) {
    return {
      ok: false,
      response: errorResponse(
        'Missing or invalid X-MQWS-CSRF token',
        403,
        'CSRF_MISMATCH',
        null,
        request,
        env
      )
    };
  }

  return { ok: true, session, db };
}

/**
 * Enforce strict Purdah and family dignity redaction on student or guardian records by active role.
 * - ALWAYS strips pin_sha256 and mother_phone_masked (per purdah_access_views prv-07/prv-08)
 * - Strips home_address, zakat_hardship_note, reason_private, and is_sayyid_hashimi
 *   for ALL roles outside ROLE_GROUPS.LEADERSHIP_FINANCE (shariah_lead, finance_admin).
 */
export function redactStudentForRole(studentRow, activeRole) {
  if (!studentRow || typeof studentRow !== 'object') return studentRow;
  const role = String(activeRole || '').trim();
  const out = { ...studentRow };

  delete out.pin_sha256;
  delete out.mother_phone_masked;
  delete out.motherPhoneMasked;

  if (!LEADERSHIP_FINANCE_SET.has(role)) {
    delete out.home_address;
    delete out.homeAddress;
    delete out.zakat_hardship_note;
    delete out.zakatHardshipNote;
    delete out.reason_private;
    delete out.reasonPrivate;
    delete out.is_sayyid_hashimi;
    delete out.isSayyidHashimi;
  }

  return out;
}

/**
 * Write an immutable entry to audit_trail.
 */
export async function logAudit(
  db,
  tenantId,
  actorUserId,
  actorRole,
  actionCode,
  targetEntity = '',
  detailsObj = {}
) {
  if (!db) return null;
  const id = makeId('aud');
  const safeTenant = sanitizeText(tenantId || DEFAULT_TENANT_ID, 64) || DEFAULT_TENANT_ID;
  const safeActorRole = sanitizeText(actorRole || 'system', 64) || 'system';
  const safeAction = sanitizeText(actionCode || 'EVENT', 80) || 'EVENT';
  const safeTarget = sanitizeText(targetEntity || '', 120);

  let detailsJson = '{}';
  try {
    detailsJson = JSON.stringify(detailsObj ?? {});
  } catch {
    detailsJson = '{}';
  }

  try {
    await db
      .prepare(
        `INSERT INTO audit_trail
           (id, tenant_id, actor_user_id, actor_role, action_code, target_entity, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, safeTenant, actorUserId || null, safeActorRole, safeAction, safeTarget, detailsJson)
      .run();
    return id;
  } catch {
    return null;
  }
}
