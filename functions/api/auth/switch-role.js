/**
 * POST /api/auth/switch-role
 * Switches active_role within the user's pre-approved allowedRoles list (never bypasses Purdah).
 */

import { logAudit, requireAuth } from '../../_lib/auth.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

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

  const targetRole = sanitizeText(
    parsed.data?.targetRole || parsed.data?.target_role || '',
    64
  );

  if (!targetRole) {
    return errorResponse('targetRole is required', 400, 'MISSING_TARGET_ROLE', null, request, env);
  }

  if (!Array.isArray(session.allowedRoles) || !session.allowedRoles.includes(targetRole)) {
    await logAudit(
      db,
      session.tenantId,
      session.userId,
      session.activeRole,
      'SWITCH_ROLE_DENIED',
      `user:${session.staffCode}`,
      {
        attemptedRole: targetRole,
        allowedRoles: session.allowedRoles
      }
    );
    return errorResponse(
      'You are not authorized to switch to the requested role',
      403,
      'ROLE_NOT_ALLOWED',
      { targetRole, allowedRoles: session.allowedRoles },
      request,
      env
    );
  }

  const previousRole = session.activeRole;

  await db
    .prepare('UPDATE auth_sessions SET active_role = ? WHERE token_hash = ?')
    .bind(targetRole, session.tokenHash)
    .run();

  await logAudit(
    db,
    session.tenantId,
    session.userId,
    targetRole,
    'SWITCH_ROLE',
    `user:${session.staffCode}`,
    {
      fromRole: previousRole,
      toRole: targetRole,
      purdahBypassAllowed: false
    }
  );

  const updatedUser = {
    userId: session.userId,
    tenantId: session.tenantId,
    staffCode: session.staffCode,
    fullNameEn: session.fullNameEn,
    fullNameUr: session.fullNameUr,
    titleEn: session.titleEn,
    baseRole: session.baseRole,
    activeRole: targetRole,
    allowedRoles: session.allowedRoles,
    genderWing: session.genderWing,
    phoneE164: session.phoneE164,
    csrfToken: session.csrfToken
  };

  return jsonResponse(
    {
      ok: true,
      user: updatedUser,
      csrfToken: session.csrfToken
    },
    200,
    null,
    request,
    env
  );
}
