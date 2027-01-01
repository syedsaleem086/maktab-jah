/**
 * POST /api/auth/logout
 * Deletes active session from auth_sessions and clears the mqws_session cookie.
 */

import { extractSessionToken, getDb, getSession, logAudit } from '../../_lib/auth.js';
import {
  clearSessionCookie,
  handleOptions,
  isHttpsRequest,
  jsonResponse,
  sha256Hex
} from '../../_lib/http.js';

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const db = getDb(env);
  const rawToken = extractSessionToken(request);

  if (db && rawToken) {
    const session = await getSession(request, env);
    const tokenHash = session ? session.tokenHash : await sha256Hex(rawToken);

    await db
      .prepare('DELETE FROM auth_sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();

    if (session) {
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
