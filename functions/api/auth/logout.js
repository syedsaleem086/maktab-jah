/**
 * POST /api/auth/logout
 * Enforces CSRF verification on active sessions before revoking auth_sessions and clearing cookie.
 */

import { getDb, getSession, logAudit } from '../../_lib/auth.js';
import {
  clearSessionCookie,
  errorResponse,
  handleOptions,
  isHttpsRequest,
  jsonResponse,
  verifyCsrf
} from '../../_lib/http.js';

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const db = getDb(env);
  const session = db ? await getSession(request, env) : null;

  if (session) {
    if (!verifyCsrf(request, session)) {
      return errorResponse(
        'Missing or invalid X-MQWS-CSRF token',
        403,
        'CSRF_MISMATCH',
        null,
        request,
        env
      );
    }

    await db
      .prepare('DELETE FROM auth_sessions WHERE token_hash = ?')
      .bind(session.tokenHash)
      .run();

    await logAudit(
      db,
      session.tenantId,
      session.userId,
      session.activeRole,
      'LOGOUT',
      `user:${session.staffCode}`,
      { baseRole: session.baseRole }
    );
  }

  const clearCookie = clearSessionCookie(isHttpsRequest(request));
  return jsonResponse(
    { ok: true, loggedOut: true },
    200,
    { 'Set-Cookie': clearCookie },
    request,
    env
  );
}
