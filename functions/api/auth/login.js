/**
 * POST /api/auth/login
 * Authenticates via { staffCode, pin } or { demoStaffCode } (only when DEMO_MODE !== 'false').
 */

import {
  SESSION_TTL_SECONDS,
  createSession,
  getDb,
  hashPin,
  logAudit
} from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  buildSessionCookie,
  constantTimeEqual,
  errorResponse,
  handleOptions,
  isHttpsRequest,
  jsonResponse,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

function sanitizeSessionForClient(session) {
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

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const parsed = await readJsonBody(request, 16384);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const demoStaffCode = sanitizeText(body.demoStaffCode || body.demo_staff_code || '', 64);
  const staffCode = sanitizeText(body.staffCode || body.staff_code || body.phone || '', 64);
  const pin = sanitizeText(body.pin || '', 32);
  const demoMode = String(env?.DEMO_MODE ?? 'true').toLowerCase() !== 'false';

  let user = null;
  let loginMethod = 'pin';

  if (demoStaffCode) {
    if (!demoMode) {
      return errorResponse(
        'Quick demo login is disabled on this environment',
        403,
        'DEMO_MODE_DISABLED',
        null,
        request,
        env
      );
    }
    loginMethod = 'demo_quick_login';
    user = await db
      .prepare(
        `SELECT *
         FROM users_staff_profiles
         WHERE tenant_id = ?
           AND lower(staff_code) = lower(?)
           AND is_active = 1
         LIMIT 1`
      )
      .bind(DEFAULT_TENANT_ID, demoStaffCode)
      .first();

    if (!user) {
      return errorResponse('Unknown or inactive demo account', 401, 'INVALID_CREDENTIALS', null, request, env);
    }
  } else {
    if (!staffCode || !pin) {
      return errorResponse(
        'Both staffCode and pin are required',
        400,
        'MISSING_CREDENTIALS',
        null,
        request,
        env
      );
    }

    const phoneDigits = staffCode.replace(/\D/g, '');
    const phoneSuffix = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

    user = await db
      .prepare(
        `SELECT *
         FROM users_staff_profiles
         WHERE tenant_id = ?
           AND (
             lower(staff_code) = lower(?)
             OR phone_e164 = ?
             OR (? != '' AND substr(replace(replace(phone_e164, '+', ''), ' ', ''), -10) = ?)
           )
           AND is_active = 1
         LIMIT 1`
      )
      .bind(DEFAULT_TENANT_ID, staffCode, staffCode, phoneSuffix, phoneSuffix)
      .first();

    const pinHash = await hashPin(pin);
    const valid = Boolean(
      user &&
        user.pin_sha256 &&
        constantTimeEqual(pinHash.toLowerCase(), String(user.pin_sha256).trim().toLowerCase())
    );

    if (!valid) {
      await logAudit(
        db,
        DEFAULT_TENANT_ID,
        user ? user.id : null,
        user ? user.role_code : 'anonymous',
        'LOGIN_FAILED',
        `staff:${staffCode}`,
        { reason: 'invalid_pin_or_code' }
      );
      return errorResponse('Invalid staff code or PIN', 401, 'INVALID_CREDENTIALS', null, request, env);
    }
  }

  const { token, csrfToken, session } = await createSession(db, user, request);

  await logAudit(
    db,
    session.tenantId,
    session.userId,
    session.activeRole,
    'LOGIN',
    `user:${session.staffCode}`,
    {
      method: loginMethod,
      baseRole: session.baseRole,
      activeRole: session.activeRole
    }
  );

  const cookie = buildSessionCookie(token, SESSION_TTL_SECONDS, isHttpsRequest(request));
  const publicUser = sanitizeSessionForClient(session);

  return jsonResponse(
    {
      ok: true,
      user: publicUser,
      csrfToken
    },
    200,
    { 'Set-Cookie': cookie },
    request,
    env
  );
}
