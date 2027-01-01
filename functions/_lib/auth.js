/**
 * Authentication, Session, RBAC, Purdah Redaction, and Audit Trail Helpers
 * Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
 * Pure ESM WebCrypto (zero external dependencies, Workers + Node 22 compatible)
 */

import {
  DEFAULT_TENANT_ID,
  SESSION_COOKIE_NAME,
  errorResponse,
  makeId,
  parseCookies,
  randomHex,
  sanitizeText,
  sha256Hex,
  verifyCsrf
} from './http.js';

export const SESSION_COOKIE = SESSION_COOKIE_NAME;
export const PIN_SALT_PREFIX = 'mqws-pin-v1:';
export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60; // 14 days

export const ROLE_GROUPS = {
  ADMIN: ['shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory'],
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

const PURDAH_PRIVILEGED_ROLES = new Set(['shariah_lead', 'finance_admin']);
const SAYYID_HIDDEN_ROLES = new Set(['parent', 'watchman_24x7', 'caretaker']);

/**
 * Hash a staff or parent PIN with the versioned domain salt prefix.
 */
export async function hashPin(pin) {
  return sha256Hex(PIN_SALT_PREFIX + String(pin ?? '').trim());
}

/**
 * Return Cloudflare D1 database binding from env, or null if absent.
 */
export function getDb(env) {
  return env && env.DB ? env.DB : null;
}

/**
 * Safely parse allowed_roles_json ensuring the user's base role is always included.
 */
export function parseAllowedRoles(allowedRolesJson, baseRole) {
  const roles = new Set();
  if (baseRole) roles.add(String(baseRole));
  if (Array.isArray(allowedRolesJson)) {
    for (const r of allowedRolesJson) {
      if (typeof r === 'string' && r.trim()) roles.add(r.trim());
    }
  } else if (typeof allowedRolesJson === 'string' && allowedRolesJson.trim()) {
    try {
      const parsed = JSON.parse(allowedRolesJson);
      if (Array.isArray(parsed)) {
        for (const r of parsed) {
          if (typeof r === 'string' && r.trim()) roles.add(r.trim());
        }
      }
    } catch {
      // keep base role only
    }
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
         s.token_hash,
         s.tenant_id,
         s.user_id,
         s.active_role,
         s.csrf_token,
         s.expires_at,
         u.staff_code,
         u.full_name_en,
         u.full_name_ur,
         u.title_en,
         u.role_code AS base_role,
         u.allowed_roles_json,
         u.gender_wing,
         u.phone_e164
       FROM auth_sessions s
       INNER JOIN users_staff_profiles u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.expires_at > datetime('now')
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
export async function createSession(db, user, request = null) {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const csrfToken = randomHex(16);

  const clientIp =
    (request &&
      request.headers &&
      (request.headers.get('CF-Connecting-IP') ||
        (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim())) ||
    '';
  const ipHash = clientIp ? await sha256Hex(clientIp) : '';

  const tenantId = user.tenant_id || user.tenantId || DEFAULT_TENANT_ID;
  const userId = user.id || user.userId;
  const baseRole = user.role_code || user.baseRole;
  const allowedRoles = parseAllowedRoles(user.allowed_roles_json || user.allowedRoles, baseRole);

  await db
    .prepare(
      `INSERT INTO auth_sessions
         (token_hash, tenant_id, user_id, active_role, csrf_token, ip_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now', '+14 days'))`
    )
    .bind(tokenHash, tenantId, userId, baseRole, csrfToken, ipHash)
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
    activeRole: baseRole,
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

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    if (!allowedRoles.includes(session.activeRole)) {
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
 * Enforce Purdah and family dignity redaction on student or guardian records by active role.
 */
export function redactStudentForRole(studentRow, activeRole) {
  if (!studentRow || typeof studentRow !== 'object') return studentRow;
  const role = String(activeRole || '').trim();
  const out = { ...studentRow };

  // Never expose password/PIN hashes if joined accidentally
  delete out.pin_sha256;

  if (!PURDAH_PRIVILEGED_ROLES.has(role)) {
    delete out.mother_phone_masked;
    delete out.motherPhoneMasked;
    delete out.home_address;
    delete out.homeAddress;
    delete out.zakat_hardship_note;
    delete out.zakatHardshipNote;
    delete out.reason_private;
    delete out.reasonPrivate;
  }

  if (SAYYID_HIDDEN_ROLES.has(role)) {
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
