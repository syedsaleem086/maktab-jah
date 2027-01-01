/**
 * POST /api/auth/change-pin
 * Allows an authenticated user to change their login PIN securely:
 * verifies currentPin, rejects weak/trivial PINs, stores PBKDF2-SHA256 hash,
 * revokes all other active sessions, and logs PIN_CHANGED in audit_trail.
 */

import {
  clearLoginFailures,
  hashPinPbkdf2,
  logAudit,
  requireAuth,
  verifyPinHash
} from '../../_lib/auth.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  readJsonBody,
  sanitizeText,
  sha256Hex
} from '../../_lib/http.js';

const WEAK_PINS = new Set([
  '0000',
  '1111',
  '2222',
  '3333',
  '4444',
  '5555',
  '6666',
  '7777',
  '8888',
  '9999',
  '1234',
  '4321',
  '0123',
  '12345',
  '54321',
  '000000',
  '111111',
  '123456',
  '654321',
  '12345678',
  '00000000'
]);

function validateNewPin(currentPin, newPin) {
  if (!/^\d{4,8}$/.test(newPin)) {
    return {
      ok: false,
      code: 'INVALID_PIN_FORMAT',
      error: 'New PIN must be 4 to 8 numeric digits.'
    };
  }
  if (WEAK_PINS.has(newPin) || /^(\d)\1+$/.test(newPin)) {
    return {
      ok: false,
      code: 'WEAK_PIN',
      error: 'Please choose a stronger PIN (avoid repeated or sequential digits like 0000, 1111, or 1234).'
    };
  }
  if (newPin === currentPin) {
    return {
      ok: false,
      code: 'PIN_UNCHANGED',
      error: 'New PIN must be different from your current PIN.'
    };
  }
  return { ok: true };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, null, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 8192);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const currentPin = sanitizeText(body.currentPin ?? body.current_pin ?? '', 32);
  const newPin = sanitizeText(body.newPin ?? body.new_pin ?? '', 32);

  if (!currentPin || !newPin) {
    return errorResponse(
      'Both currentPin and newPin are required',
      400,
      'MISSING_PIN_FIELDS',
      null,
      request,
      env
    );
  }

  const policy = validateNewPin(currentPin, newPin);
  if (!policy.ok) {
    return errorResponse(policy.error, 400, policy.code, null, request, env);
  }

  const userRow = await db
    .prepare(
      `SELECT id, pin_sha256
       FROM users_staff_profiles
       WHERE id = ? AND tenant_id = ? AND is_active = 1
       LIMIT 1`
    )
    .bind(session.userId, session.tenantId)
    .first();

  if (!userRow) {
    return errorResponse('Account not found or inactive', 404, 'USER_NOT_FOUND', null, request, env);
  }

  const verified = await verifyPinHash(currentPin, userRow.pin_sha256);
  if (!verified.valid) {
    await logAudit(
      db,
      session.tenantId,
      session.userId,
      session.activeRole,
      'PIN_CHANGE_FAILED',
      `user:${session.staffCode}`,
      { reason: 'incorrect_current_pin' }
    );
    return errorResponse('Current PIN is incorrect', 401, 'INVALID_CURRENT_PIN', null, request, env);
  }

  const nextHash = await hashPinPbkdf2(newPin);
  await db
    .prepare('UPDATE users_staff_profiles SET pin_sha256 = ? WHERE id = ? AND tenant_id = ?')
    .bind(nextHash, session.userId, session.tenantId)
    .run();

  const revoked = await db
    .prepare('DELETE FROM auth_sessions WHERE user_id = ? AND tenant_id = ? AND token_hash != ?')
    .bind(session.userId, session.tenantId, session.tokenHash)
    .run();

  const acctHash = await sha256Hex(`${session.tenantId}:${session.staffCode.toLowerCase()}`);
  await clearLoginFailures(db, `acct:${acctHash}`);

  await logAudit(
    db,
    session.tenantId,
    session.userId,
    session.activeRole,
    'PIN_CHANGED',
    `user:${session.staffCode}`,
    {
      hashAlgorithm: 'pbkdf2_sha256',
      otherSessionsRevoked: Number(revoked?.meta?.changes || 0)
    }
  );

  return jsonResponse(
    {
      ok: true,
      message: 'PIN updated securely.'
    },
    200,
    null,
    request,
    env
  );
}
