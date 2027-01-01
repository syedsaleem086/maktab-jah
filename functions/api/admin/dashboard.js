/**
 * GET /api/admin/dashboard
 * Executive Command Dashboard for Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru 562129).
 * Redacts treasury balances and Muafi/Zakat audit rows for non-Leadership/Finance roles.
 */

import { ROLE_GROUPS, requireAuth } from '../../_lib/auth.js';
import {
  isLeadershipFinance,
  maskOtpInText,
  parseJsonSafe
} from '../../_lib/admin_helpers.js';
import {
  bengaluruHijriLabel,
  handleOptions,
  jsonResponse,
  todayIsoDate
} from '../../_lib/http.js';

const DASHBOARD_ROLES = Array.from(
  new Set([...ROLE_GROUPS.ADMIN, ...ROLE_GROUPS.HOSTEL_OPS])
);

const SENSITIVE_AUDIT_PREFIX = /^(PARENT_MUAFI_|MUAFI_|ZAKAT_)/i;

function summarizeTracks(rows) {
  const byTrack = { hifz: 0, nazirah_qaida: 0, tajweed: 0 };
  let totalActive = 0;
  for (const row of rows || []) {
    const cnt = Number(row.cnt || 0);
    totalActive += cnt;
    if (Object.prototype.hasOwnProperty.call(byTrack, row.program_track)) {
      byTrack[row.program_track] = cnt;
    }
  }
  return { totalActive, byTrack };
}

function summarizeAttendance(attRows) {
  const statusByStudent = new Map();
  for (const row of attRows || []) {
    if (!statusByStudent.has(row.student_id)) {
      statusByStudent.set(row.student_id, row.status);
    }
  }
  let present = 0;
  let absent = 0;
  let leave = 0;
  let clinic = 0;
  for (const st of statusByStudent.values()) {
    if (st === 'present' || st === 'late') present += 1;
    else if (st === 'absent') absent += 1;
    else if (st === 'home_leave_otp') leave += 1;
    else if (st === 'clinic_vehicle_visit') clinic += 1;
  }
  return { present, absent, leave, clinic };
}

function summarizeOutbox(rows) {
  const stats = { pendingGrace: 0, delivered: 0, queuedOffline: 0, cancelledUndo: 0 };
  for (const row of rows || []) {
    const cnt = Number(row.cnt || 0);
    if (row.delivery_state === 'pending_grace') stats.pendingGrace += cnt;
    else if (row.delivery_state === 'delivered' || row.delivery_state === 'sent') stats.delivered += cnt;
    else if (row.delivery_state === 'queued_offline') stats.queuedOffline += cnt;
    else if (row.delivery_state === 'cancelled_undo') stats.cancelledUndo += cnt;
  }
  return stats;
}

function buildTreasuryPayload(activeRole, canViewFinance, zakatSumRow, sadaqahSumRow, safeerSumRow) {
  const officeCustodyMinor = Number(safeerSumRow?.office_custody_minor || 0);
  if (canViewFinance) {
    const zakatInMinor = Number(zakatSumRow?.zakat_in_minor || 0);
    const zakatOutMinor = Number(zakatSumRow?.zakat_out_minor || 0);
    return {
      restricted: false,
      zakatInMinor,
      zakatOutMinor,
      zakatBalanceMinor: zakatInMinor - zakatOutMinor,
      lillahBalanceMinor: Number(sadaqahSumRow?.lillah_balance_minor || 0),
      waqfBalanceMinor: Number(sadaqahSumRow?.waqf_balance_minor || 0),
      officeCustodyMinor
    };
  }
  if (activeRole === 'campus_needs_lead') {
    return { restricted: true, officeCustodyMinor };
  }
  return { restricted: true };
}

async function fetchAuditRows(db, tenantId, canViewFinance) {
  if (canViewFinance) {
    const res = await db
      .prepare(
        `SELECT a.id, a.actor_user_id, a.actor_role, a.action_code, a.target_entity,
                a.details_json, a.created_at,
                u.full_name_en AS actor_name_en, u.full_name_ur AS actor_name_ur
         FROM audit_trail a
         LEFT JOIN users_staff_profiles u ON u.id = a.actor_user_id
         WHERE a.tenant_id = ?
         ORDER BY a.created_at DESC
         LIMIT 20`
      )
      .bind(tenantId)
      .all();
    return (res?.results || []).map((row) => ({ ...row, details: parseJsonSafe(row.details_json, {}) }));
  }

  const res = await db
    .prepare(
      `SELECT a.id, a.actor_user_id, a.actor_role, a.action_code, a.target_entity,
              a.details_json, a.created_at,
              u.full_name_en AS actor_name_en, u.full_name_ur AS actor_name_ur
       FROM audit_trail a
       LEFT JOIN users_staff_profiles u ON u.id = a.actor_user_id
       WHERE a.tenant_id = ?
         AND a.action_code NOT LIKE 'PARENT_MUAFI_%'
         AND a.action_code NOT LIKE 'MUAFI_%'
         AND a.action_code NOT LIKE 'ZAKAT_%'
       ORDER BY a.created_at DESC
       LIMIT 20`
    )
    .bind(tenantId)
    .all();

  return (res?.results || [])
    .filter((row) => !SENSITIVE_AUDIT_PREFIX.test(String(row.action_code || '')))
    .map((row) => ({ ...row, details: parseJsonSafe(row.details_json, {}) }));
}

async function fetchDashboardQueries(db, tenantId, todayIso, activeRole, canViewFinance) {
  const canViewCustody = canViewFinance || activeRole === 'campus_needs_lead';
  return Promise.all([
    db
      .prepare('SELECT hijri_offset_days, name_en, name_ur, academic_calendar FROM tenants_branches WHERE id = ? LIMIT 1')
      .bind(tenantId)
      .first(),
    db
      .prepare("SELECT program_track, COUNT(*) AS cnt FROM students_enrollment WHERE tenant_id = ? AND status = 'active' GROUP BY program_track")
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT a.student_id, a.status, a.session_code, a.marked_at
         FROM attendance_sessions a
         INNER JOIN students_enrollment s ON s.id = a.student_id
         WHERE a.tenant_id = ? AND s.status = 'active' AND a.attendance_date = ?
         ORDER BY a.marked_at DESC`
      )
      .bind(tenantId, todayIso)
      .all(),
    canViewFinance
      ? db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0) AS zakat_in_minor,
                    COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS zakat_out_minor
             FROM zakat_tamleek_firewall WHERE tenant_id = ?`
          )
          .bind(tenantId)
          .first()
      : Promise.resolve(null),
    canViewFinance
      ? db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_B_LILLAH' THEN amount_minor ELSE 0 END), 0) AS lillah_balance_minor,
                    COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_C_WAQF' THEN amount_minor ELSE 0 END), 0) AS waqf_balance_minor
             FROM sadaqah_waqf_funds WHERE tenant_id = ?`
          )
          .bind(tenantId)
          .first()
      : Promise.resolve(null),
    canViewCustody
      ? db
          .prepare("SELECT COALESCE(SUM(CASE WHEN deposited_status = 'office_custody' THEN amount_minor ELSE 0 END), 0) AS office_custody_minor FROM safeer_collections WHERE tenant_id = ?")
          .bind(tenantId)
          .first()
      : Promise.resolve(null),
    db
      .prepare(
        `SELECT COUNT(*) AS total_beds,
                COALESCE(SUM(CASE WHEN h.presence_state = 'in_hostel' THEN 1 ELSE 0 END), 0) AS in_hostel,
                COALESCE(SUM(CASE WHEN h.presence_state = 'approved_home_leave_otp' THEN 1 ELSE 0 END), 0) AS on_leave,
                COALESCE(SUM(CASE WHEN h.presence_state = 'clinic_vehicle_trip' THEN 1 ELSE 0 END), 0) AS clinic_trip,
                COALESCE(SUM(CASE WHEN h.presence_state = 'overdue_return' THEN 1 ELSE 0 END), 0) AS overdue,
                COALESCE(SUM(CASE WHEN h.bedding_status IN ('laundry_in_progress', 'needs_wash') THEN 1 ELSE 0 END), 0) AS laundry_pending
         FROM hostel_rooms_muster h
         INNER JOIN students_enrollment s ON s.id = h.student_id
         WHERE h.tenant_id = ? AND s.status = 'active'`
      )
      .bind(tenantId)
      .first(),
    db
      .prepare(
        `SELECT a.id, a.student_id, a.alert_category, a.severity_band, a.cctv_cam_ref,
                a.watchman_id, a.action_note, a.created_at, a.resolved_at,
                s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur, s.gr_number
         FROM safeguarding_ews_alerts a
         LEFT JOIN students_enrollment s ON s.id = a.student_id
         WHERE a.tenant_id = ? AND a.resolved_at IS NULL
         ORDER BY CASE a.severity_band WHEN 'red_leadership_urgent' THEN 1 WHEN 'amber_followup' THEN 2 ELSE 3 END, a.created_at DESC
         LIMIT 20`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM admissions_waitlist WHERE tenant_id = ? AND stage_status IN ('applied', 'interview_set', 'waitlisted_bed', 'offered')")
      .bind(tenantId)
      .first(),
    canViewFinance
      ? db.prepare("SELECT COUNT(*) AS cnt FROM fee_muafi_requests WHERE tenant_id = ? AND status = 'pending'").bind(tenantId).first()
      : Promise.resolve(null),
    db.prepare('SELECT delivery_state, COUNT(*) AS cnt FROM sync_whatsapp_outbox WHERE tenant_id = ? GROUP BY delivery_state').bind(tenantId).all(),
    db
      .prepare('SELECT id, viewer_role, viewer_wing, target_table, masked_columns_json, allow_switch_role, updated_at FROM purdah_access_views WHERE tenant_id = ? ORDER BY viewer_role ASC, target_table ASC')
      .bind(tenantId)
      .all(),
    fetchAuditRows(db, tenantId, canViewFinance)
  ]);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, DASHBOARD_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;
  const todayIso = todayIsoDate();
  const canViewFinance = isLeadershipFinance(session.activeRole);

  const [
    branchRow,
    trackRes,
    attTodayRes,
    zakatSumRow,
    sadaqahSumRow,
    safeerSumRow,
    hostelSumRow,
    alertsRes,
    admissionsPendingRow,
    muafiPendingRow,
    outboxRes,
    purdahRes,
    recentAudit
  ] = await fetchDashboardQueries(db, tenantId, todayIso, session.activeRole, canViewFinance);

  let attRows = attTodayRes?.results || [];
  if (attRows.length === 0) {
    const utcRes = await db
      .prepare(
        `SELECT a.student_id, a.status, a.session_code, a.marked_at
         FROM attendance_sessions a
         INNER JOIN students_enrollment s ON s.id = a.student_id
         WHERE a.tenant_id = ? AND s.status = 'active' AND a.attendance_date = date('now')
         ORDER BY a.marked_at DESC`
      )
      .bind(tenantId)
      .all();
    attRows = utcRes?.results || [];
  }

  const { totalActive, byTrack } = summarizeTracks(trackRes?.results);
  const attCounts = summarizeAttendance(attRows);
  const alerts = (alertsRes?.results || []).map((row) => ({
    ...row,
    action_note: maskOtpInText(row.action_note)
  }));
  const purdahPolicies = (purdahRes?.results || []).map((row) => ({
    ...row,
    maskedColumns: parseJsonSafe(row.masked_columns_json, [])
  }));

  return jsonResponse(
    {
      ok: true,
      todayIso,
      hijriDate: bengaluruHijriLabel(Number(branchRow?.hijri_offset_days || 0)),
      attendance: { totalActive, ...attCounts, byTrack },
      treasury: buildTreasuryPayload(session.activeRole, canViewFinance, zakatSumRow, sadaqahSumRow, safeerSumRow),
      hostel: {
        totalBeds: Number(hostelSumRow?.total_beds || 0),
        inHostel: Number(hostelSumRow?.in_hostel || 0),
        onLeave: Number(hostelSumRow?.on_leave || 0),
        clinicTrip: Number(hostelSumRow?.clinic_trip || 0),
        overdue: Number(hostelSumRow?.overdue || 0),
        laundryPending: Number(hostelSumRow?.laundry_pending || 0)
      },
      alerts,
      admissionsPendingCount: Number(admissionsPendingRow?.cnt || 0),
      muafiPendingCount: canViewFinance ? Number(muafiPendingRow?.cnt || 0) : null,
      outboxStats: summarizeOutbox(outboxRes?.results),
      purdahPolicies,
      recentAudit
    },
    200,
    null,
    request,
    env
  );
}
