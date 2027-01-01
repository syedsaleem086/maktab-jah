/**
 * POST /api/auth/switch-role
 * Switches active_role within the user's pre-approved allowedRoles list,
 * enforces purdah_access_views.allow_switch_role policy, and rotates session & CSRF tokens.
 */

import {
  SESSION_TTL_SECONDS,
  createSession,
  logAudit,
  requireAuth,
  sanitizeSessionForClient
} from '../../_lib/auth.js';
import {
  buildSessionCookie,
  errorResponse,
  handleOptions,
  isHttpsRequest,
  jsonResponse,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

async function isSwitchBlockedByPurdah(db, tenantId, roleToCheck) {
  const policy = await db
    .prepare(
      `SELECT
         COUNT(*) AS rule_count,
         COALESCE(MAX(allow_switch_role), 1) AS max_allow
       FROM purdah_access_views
       WHERE tenant_id = ? AND viewer_role = ?`
    )
    .bind(tenantId, roleToCheck)
    .first();

  return Boolean(policy && Number(policy.rule_count || 0) > 0 && Number(policy.max_allow || 0) === 0);
}

async function checkPurdahSwitchPolicy(db, session, targetRole) {
  if (await isSwitchBlockedByPurdah(db, session.tenantId, session.baseRole)) {
    return { blocked: true, blockedRole: session.baseRole };
  }
  if (
    targetRole !== session.baseRole &&
    session.activeRole !== session.baseRole &&
    (await isSwitchBlockedByPurdah(db, session.tenantId, session.activeRole))
  ) {
    return { blocked: true, blockedRole: session.activeRole };
  }
  return { blocked: false, blockedRole: null };
}

async function rotateSessionForRole(db, session, targetRole, request) {
  const userRow = await db
    .prepare(
      `SELECT *
       FROM users_staff_profiles
       WHERE id = ? AND tenant_id = ? AND is_active = 1
       LIMIT 1`
    )
    .bind(session.userId, session.tenantId)
    .first();

  if (!userRow) return null;

  const previousRole = session.activeRole;
  const { token, csrfToken, session: rotatedSession } = await createSession(
    db,
    userRow,
    request,
    targetRole
  );

  await db
    .prepare('DELETE FROM auth_sessions WHERE token_hash = ?')
    .bind(session.tokenHash)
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
      sessionRotated: true,
      purdahBypassAllowed: false
    }
  );

  return { token, csrfToken, rotatedSession };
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

  const targetRole = sanitizeText(parsed.data?.targetRole || parsed.data?.target_role || '', 64);
  if (!targetRole) {
    return errorResponse('targetRole is required', 400, 'MISSING_TARGET_ROLE', null, request, env);
  }

  const purdahCheck = await checkPurdahSwitchPolicy(db, session, targetRole);
  if (purdahCheck.blocked) {
    await logAudit(
      db,
      session.tenantId,
      session.userId,
      session.activeRole,
      'SWITCH_ROLE_BLOCKED_PURDAH',
      `user:${session.staffCode}`,
      { blockedRole: purdahCheck.blockedRole, attemptedRole: targetRole }
    );
    return errorResponse(
      'Role switching is disabled for this role under Purdah access policy',
      403,
      'SWITCH_ROLE_BLOCKED_PURDAH',
      { activeRole: session.activeRole, targetRole },
      request,
      env
    );
  }

  if (!Array.isArray(session.allowedRoles) || !session.allowedRoles.includes(targetRole)) {
    await logAudit(
      db,
      session.tenantId,
      session.userId,
      session.activeRole,
      'SWITCH_ROLE_DENIED',
      `user:${session.staffCode}`,
      { attemptedRole: targetRole, allowedRoles: session.allowedRoles }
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

  const rotated = await rotateSessionForRole(db, session, targetRole, request);
  if (!rotated) {
    return errorResponse('Account is inactive or unavailable', 401, 'UNAUTHORIZED', null, request, env);
  }

  const cookie = buildSessionCookie(rotated.token, SESSION_TTL_SECONDS, isHttpsRequest(request));
  return jsonResponse(
    {
      ok: true,
      user: sanitizeSessionForClient(rotated.rotatedSession),
      csrfToken: rotated.csrfToken
    },
    200,
    { 'Set-Cookie': cookie },
    request,
    env
  );
}
