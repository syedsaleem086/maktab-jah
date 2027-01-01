/**
 * POST /api/auth/login
 * Authenticates via { staffCode, pin } with PBKDF2 auto-upgrade & brute-force lockout,
 * or { demoStaffCode } strictly when DEMO_MODE === 'true'.
 */

import {
  SESSION_TTL_SECONDS,
  checkLoginLockout,
  clearLoginFailures,
  createSession,
  getClientIp,
  getDb,
  hashPinPbkdf2,
  isDemoModeEnabled,
  logAudit,
  purgeExpiredSessions,
  recordLoginFailure,
  sanitizeSessionForClient,
  verifyPinHash
} from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  buildSessionCookie,
  errorResponse,
  handleOptions,
  isHttpsRequest,
  jsonResponse,
  readJsonBody,
  sanitizeText,
  sha256Hex
} from '../../_lib/http.js';

async function buildLockoutKeys(staffCode, clientIp) {
  const normalized = String(staffCode || '').trim().toLowerCase();
  const acctHash = await sha256Hex(`${DEFAULT_TENANT_ID}:${normalized}`);
  const acctKey = `acct:${acctHash}`;
  const ipNorm = clientIp ? String(clientIp).trim() : 'unknown';
  const pairHash = await sha256Hex(`${DEFAULT_TENANT_ID}:${normalized}:${ipNorm}`);
  const acctIpKey = `acct_ip:${pairHash}`;
  return { acctKey, acctIpKey };
}

async function findUserByStaffOrPhone(db, staffCode) {
  const phoneDigits = staffCode.replace(/\D/g, '');
  const phoneSuffix = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

  return db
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
}

async function authenticateDemoUser(db, env, demoStaffCode, request) {
  if (!isDemoModeEnabled(env)) {
    return {
      ok: false,
      response: errorResponse(
        'Quick demo login is disabled on this environment',
        403,
        'DEMO_MODE_DISABLED',
        null,
        request,
        env
      )
    };
  }

  const user = await db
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
    return {
      ok: false,
      response: errorResponse('Unknown or inactive demo account', 401, 'INVALID_CREDENTIALS', null, request, env)
    };
  }

  return { ok: true, user, loginMethod: 'demo_quick_login' };
}

async function authenticatePinUser(db, env, staffCode, pin, request) {
  if (!staffCode || !pin) {
    return {
      ok: false,
      response: errorResponse('Both staffCode and pin are required', 400, 'MISSING_CREDENTIALS', null, request, env)
    };
  }

  const clientIp = getClientIp(request);
  const { acctKey, acctIpKey } = await buildLockoutKeys(staffCode, clientIp);
  const [acctLock, pairLock] = await Promise.all([
    checkLoginLockout(db, acctKey),
    checkLoginLockout(db, acctIpKey)
  ]);

  if (acctLock.locked || pairLock.locked) {
    const retryAfterSec = Math.max(acctLock.retryAfterSec, pairLock.retryAfterSec, 60);
    const waitMins = Math.max(1, Math.ceil(retryAfterSec / 60));
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          code: 'ACCOUNT_LOCKED',
          error: `Too many failed login attempts. Please try again in ${waitMins} minute(s).`,
          details: { retryAfterSec }
        },
        429,
        { 'Retry-After': String(retryAfterSec) },
        request,
        env
      )
    };
  }

  const user = await findUserByStaffOrPhone(db, staffCode);
  const verification = user
    ? await verifyPinHash(pin, user.pin_sha256)
    : { valid: false, needsUpgrade: false };

  if (!verification.valid) {
    await Promise.all([recordLoginFailure(db, acctKey), recordLoginFailure(db, acctIpKey)]);
    await logAudit(
      db,
      DEFAULT_TENANT_ID,
      user ? user.id : null,
      user ? user.role_code : 'anonymous',
      'LOGIN_FAILED',
      `staff:${staffCode}`,
      { reason: 'invalid_pin_or_code' }
    );
    return {
      ok: false,
      response: errorResponse('Invalid staff code or PIN', 401, 'INVALID_CREDENTIALS', null, request, env)
    };
  }

  await Promise.all([clearLoginFailures(db, acctKey), clearLoginFailures(db, acctIpKey)]);

  if (verification.needsUpgrade) {
    const upgradedHash = await hashPinPbkdf2(pin);
    await db
      .prepare('UPDATE users_staff_profiles SET pin_sha256 = ? WHERE id = ? AND tenant_id = ?')
      .bind(upgradedHash, user.id, user.tenant_id || DEFAULT_TENANT_ID)
      .run();
  }

  return { ok: true, user, loginMethod: 'pin' };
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

  const authResult = demoStaffCode
    ? await authenticateDemoUser(db, env, demoStaffCode, request)
    : await authenticatePinUser(db, env, staffCode, pin, request);

  if (!authResult.ok) return authResult.response;

  await purgeExpiredSessions(db);
  const { token, csrfToken, session } = await createSession(db, authResult.user, request);

  await logAudit(
    db,
    session.tenantId,
    session.userId,
    session.activeRole,
    'LOGIN',
    `user:${session.staffCode}`,
    {
      method: authResult.loginMethod,
      baseRole: session.baseRole,
      activeRole: session.activeRole
    }
  );

  const cookie = buildSessionCookie(token, SESSION_TTL_SECONDS, isHttpsRequest(request));
  return jsonResponse(
    { ok: true, user: sanitizeSessionForClient(session), csrfToken },
    200,
    { 'Set-Cookie': cookie },
    request,
    env
  );
}
