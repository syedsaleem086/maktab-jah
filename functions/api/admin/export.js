/**
 * GET /api/admin/export?dataset=zakat|lillah|safeer|students|attendance
 * UTF-8 BOM CSV Export for Haji Yusuf Sahab & Shura Committee.
 * Enforces strict RBAC, Purdah redaction, wing scoping, and RFC-4180 formula-safe CSV escaping.
 */

import { ROLE_GROUPS, logAudit, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  escapeCsvCell,
  getWingScope,
  isLeadershipFinance,
  maskPhoneForPurdah
} from '../../_lib/admin_helpers.js';
import {
  errorResponse,
  handleOptions,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

const FINANCE_DATASETS = new Set(['zakat', 'lillah', 'safeer']);
const ADMIN_DATASETS = new Set(['students', 'attendance']);

function formatInrFromMinor(minor) {
  return (Math.round(Number(minor || 0)) / 100).toFixed(2);
}

function buildCsvText(headers, rows) {
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

async function queryZakatCsv(db, tenantId) {
  const res = await db
    .prepare(
      `SELECT z.id, z.recorded_at, z.entry_direction, z.bank_bucket, z.expense_category,
              z.amount_minor, z.deed_no, z.receipt_no, z.donor_label, z.notes,
              s.gr_number, s.full_name_en AS student_name_en,
              u.full_name_en AS approver_name_en
       FROM zakat_tamleek_firewall z
       LEFT JOIN students_enrollment s ON s.id = z.beneficiary_student_id
       LEFT JOIN users_staff_profiles u ON u.id = z.mufti_approved_by
       WHERE z.tenant_id = ?
       ORDER BY z.recorded_at DESC
       LIMIT 1000`
    )
    .bind(tenantId)
    .all();

  const headers = [
    'Entry ID', 'Recorded UTC', 'Direction', 'Bank Bucket', 'Expense Category',
    'Amount INR', 'Deed No', 'Receipt No', 'Beneficiary GR', 'Beneficiary Name',
    'Donor Label', 'Mufti Approver', 'Notes'
  ];
  const rows = (res?.results || []).map((r) => [
    r.id, r.recorded_at, r.entry_direction, r.bank_bucket, r.expense_category,
    formatInrFromMinor(r.amount_minor), r.deed_no || '', r.receipt_no || '',
    r.gr_number || '', r.student_name_en || '', r.donor_label || '',
    r.approver_name_en || '', r.notes || ''
  ]);
  return { headers, rows };
}

async function queryLillahCsv(db, tenantId) {
  const res = await db
    .prepare(
      `SELECT f.id, f.recorded_at, f.bank_bucket, f.fund_bucket, f.amount_minor,
              f.receipt_no, f.donor_name, f.is_anonymous, f.bank_utr_ref, f.notes,
              n.title_en AS need_title_en
       FROM sadaqah_waqf_funds f
       LEFT JOIN campus_needs_board n ON n.id = f.need_item_id
       WHERE f.tenant_id = ?
       ORDER BY f.recorded_at DESC
       LIMIT 1000`
    )
    .bind(tenantId)
    .all();

  const headers = [
    'Entry ID', 'Recorded UTC', 'Bank Bucket', 'Fund Bucket', 'Amount INR',
    'Receipt No', 'Donor Name', 'Anonymous', 'UTR Ref', 'Need Item', 'Notes'
  ];
  const rows = (res?.results || []).map((r) => [
    r.id, r.recorded_at, r.bank_bucket, r.fund_bucket, formatInrFromMinor(r.amount_minor),
    r.receipt_no || '', r.donor_name || '', Number(r.is_anonymous) === 1 ? 'Yes' : 'No',
    r.bank_utr_ref || '', r.need_title_en || '', r.notes || ''
  ]);
  return { headers, rows };
}

async function querySafeerCsv(db, tenantId) {
  const res = await db
    .prepare(
      `SELECT c.id, c.recorded_at, c.receipt_no, c.fund_type, c.amount_minor,
              c.donor_name, c.donor_phone_e164, c.deposited_status, c.gps_city_stamp,
              s.full_name_en AS safeer_name_en, v.full_name_en AS verified_by_name_en
       FROM safeer_collections c
       LEFT JOIN users_staff_profiles s ON s.id = c.safeer_id
       LEFT JOIN users_staff_profiles v ON v.id = c.verified_by
       WHERE c.tenant_id = ?
       ORDER BY c.recorded_at DESC
       LIMIT 1000`
    )
    .bind(tenantId)
    .all();

  const headers = [
    'Collection ID', 'Recorded UTC', 'Receipt No', 'Fund Type', 'Amount INR',
    'Donor Name', 'Donor Phone', 'Status', 'Safeer', 'Verified By', 'GPS Stamp'
  ];
  const rows = (res?.results || []).map((r) => [
    r.id, r.recorded_at, r.receipt_no, r.fund_type, formatInrFromMinor(r.amount_minor),
    r.donor_name || '', r.donor_phone_e164 || '', r.deposited_status || '',
    r.safeer_name_en || '', r.verified_by_name_en || '', r.gps_city_stamp || ''
  ]);
  return { headers, rows };
}

async function queryStudentsCsv(db, session) {
  const tenantId = session.tenantId;
  const wingScope = getWingScope(session);
  const canSeeFinancePii = isLeadershipFinance(session.activeRole);

  const res = await db
    .prepare(
      `SELECT s.gr_number, s.full_name_en, s.full_name_ur, s.dob, s.gender_wing,
              s.program_track, s.nios_class, s.current_para, s.memorized_paras,
              s.current_surah, s.status, s.blood_group, s.allergy_notes,
              u.full_name_en AS ustad_name_en, h.room_code, h.bed_code, h.presence_state,
              g.full_name_en AS guardian_name_en, g.whatsapp_e164 AS guardian_whatsapp
       FROM students_enrollment s
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id AND h.tenant_id = s.tenant_id
       LEFT JOIN guardians_contacts g ON g.id = (
         SELECT g2.id FROM guardians_contacts g2
         WHERE g2.student_id = s.id AND g2.tenant_id = s.tenant_id
         ORDER BY g2.created_at ASC LIMIT 1
       )
       WHERE s.tenant_id = ? AND (? = 'shared_admin' OR s.gender_wing = ?)
       ORDER BY s.gr_number ASC
       LIMIT 1000`
    )
    .bind(tenantId, wingScope, wingScope)
    .all();

  const headers = [
    'GR Number', 'Student Name (EN)', 'Student Name (UR)', 'DOB', 'Wing',
    'Program Track', 'NIOS Class', 'Current Para', 'Memorized Paras', 'Current Surah',
    'Status', 'Assigned Ustad', 'Room', 'Bed', 'Hostel State',
    'Guardian Name', 'Guardian WhatsApp', 'Blood Group', 'Allergies'
  ];

  const rows = (res?.results || []).map((raw) => {
    const r = redactStudentForRole(raw, session.activeRole);
    const guardianPhone = canSeeFinancePii
      ? r.guardian_whatsapp || ''
      : maskPhoneForPurdah(r.guardian_whatsapp || '');
    return [
      r.gr_number, r.full_name_en, r.full_name_ur, r.dob, r.gender_wing,
      r.program_track, r.nios_class, r.current_para, r.memorized_paras, r.current_surah,
      r.status, r.ustad_name_en || '', r.room_code || '', r.bed_code || '', r.presence_state || '',
      r.guardian_name_en || '', guardianPhone, r.blood_group || '', r.allergy_notes || ''
    ];
  });
  return { headers, rows };
}

async function queryAttendanceCsv(db, session) {
  const tenantId = session.tenantId;
  const wingScope = getWingScope(session);

  const res = await db
    .prepare(
      `SELECT a.attendance_date, a.session_code, a.status, a.capture_method, a.marked_at,
              s.gr_number, s.full_name_en, s.full_name_ur, s.gender_wing, s.program_track,
              u.full_name_en AS marked_by_en
       FROM attendance_sessions a
       INNER JOIN students_enrollment s ON s.id = a.student_id
       LEFT JOIN users_staff_profiles u ON u.id = a.ustad_id
       WHERE a.tenant_id = ? AND (? = 'shared_admin' OR s.gender_wing = ?)
       ORDER BY a.attendance_date DESC, a.session_code ASC, s.gr_number ASC
       LIMIT 2000`
    )
    .bind(tenantId, wingScope, wingScope)
    .all();

  const headers = [
    'Date', 'Session', 'GR Number', 'Student Name (EN)', 'Student Name (UR)',
    'Wing', 'Program Track', 'Status', 'Capture Method', 'Marked By', 'Marked UTC'
  ];
  const rows = (res?.results || []).map((r) => [
    r.attendance_date, r.session_code, r.gr_number, r.full_name_en, r.full_name_ur,
    r.gender_wing, r.program_track, r.status, r.capture_method, r.marked_by_en || '', r.marked_at
  ]);
  return { headers, rows };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const dataset = sanitizeText(url.searchParams.get('dataset') || '', 32).toLowerCase();

  if (!FINANCE_DATASETS.has(dataset) && !ADMIN_DATASETS.has(dataset)) {
    return errorResponse(
      'dataset query param must be one of: zakat, lillah, safeer, students, attendance',
      400,
      'INVALID_DATASET',
      null,
      request,
      env
    );
  }

  const allowedRoles = FINANCE_DATASETS.has(dataset) ? ROLE_GROUPS.LEADERSHIP_FINANCE : ROLE_GROUPS.ADMIN;
  const auth = await requireAuth(request, env, allowedRoles, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  let result;
  if (dataset === 'zakat') result = await queryZakatCsv(db, session.tenantId);
  else if (dataset === 'lillah') result = await queryLillahCsv(db, session.tenantId);
  else if (dataset === 'safeer') result = await querySafeerCsv(db, session.tenantId);
  else if (dataset === 'students') result = await queryStudentsCsv(db, session);
  else result = await queryAttendanceCsv(db, session);

  const csvBody = buildCsvText(result.headers, result.rows);
  const todayIso = todayIsoDate();

  await logAudit(db, session.tenantId, session.userId, session.activeRole, 'ADMIN_CSV_EXPORT', `export:${dataset}`, {
    dataset,
    rowCount: result.rows.length
  });

  const headers = new Headers();
  headers.set('Content-Type', 'text/csv; charset=utf-8');
  headers.set('Content-Disposition', `attachment; filename="mqws-${dataset}-${todayIso}.csv"`);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  return new Response(csvBody, { status: 200, headers });
}
