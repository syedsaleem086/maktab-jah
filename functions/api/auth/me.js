/**
 * GET /api/auth/me
 * Returns current authenticated session (if any) and safe demo role list when DEMO_MODE is active.
 */

import { getDb, getSession } from '../../_lib/auth.js';
import { DEFAULT_TENANT_ID, errorResponse, handleOptions, jsonResponse } from '../../_lib/http.js';

function sanitizeSessionForClient(session) {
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

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const session = await getSession(request, env);
  const demoMode = String(env?.DEMO_MODE ?? 'true').toLowerCase() !== 'false';
  const tenantId = session?.tenantId || DEFAULT_TENANT_ID;

  let demoAccounts = [];
  if (demoMode) {
    const res = await db
      .prepare(
        `SELECT
           staff_code,
           full_name_en,
           full_name_ur,
           role_code,
           title_en,
           gender_wing
         FROM users_staff_profiles
         WHERE tenant_id = ?
           AND is_active = 1
         ORDER BY
           CASE role_code
             WHEN 'shariah_lead' THEN 1
             WHEN 'finance_admin' THEN 2
             WHEN 'campus_needs_lead' THEN 3
             WHEN 'ustad_hifz' THEN 4
             WHEN 'senior_reviewing_ustad' THEN 5
             WHEN 'ustad_nazirah_tajweed' THEN 6
             WHEN 'ustad_nios' THEN 7
             WHEN 'medical_duty_ustad' THEN 8
             WHEN 'caretaker' THEN 9
             WHEN 'watchman_24x7' THEN 10
             WHEN 'parent' THEN 11
             WHEN 'advisory' THEN 12
             ELSE 99
           END,
           staff_code ASC`
      )
      .bind(tenantId)
      .all();

    demoAccounts = (res && Array.isArray(res.results) ? res.results : []).map((row) => ({
      staff_code: row.staff_code,
      full_name_en: row.full_name_en,
      full_name_ur: row.full_name_ur,
      role_code: row.role_code,
      title_en: row.title_en || '',
      gender_wing: row.gender_wing || 'baneen'
    }));
  }

  const publicUser = sanitizeSessionForClient(session);

  return jsonResponse(
    {
      ok: true,
      authenticated: Boolean(publicUser),
      user: publicUser,
      csrfToken: publicUser ? publicUser.csrfToken : null,
      demoMode,
      demoAccounts
    },
    200,
    null,
    request,
    env
  );
}
