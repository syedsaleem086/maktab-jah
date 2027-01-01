/**
 * POST /api/ustad/attendance
 * Marks Halqah / N.I.O.S. / Jamaat / Anjuman attendance via swipe UI, voice batch,
 * or QR card scan (nfc_qr_uid) with wing scoping and 5-minute Undo grace WhatsApp notices.
 */

import { ROLE_GROUPS, logAudit, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  getGuardianWhatsapp,
  isValidIsoDate,
  isWingAllowed,
  queueWhatsappMessage,
  toSqliteUtc
} from '../../_lib/admin_helpers.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

const ATTENDANCE_ROLES = Array.from(new Set([...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN]));

const VALID_SESSIONS = new Set([
  'fajr_hifz',
  'morning_nios_1_10',
  'zuhr_jamaat',
  'asr_tajweed_nazirah',
  'weekly_anjuman',
  'sports_day',
  'isha_muster'
]);

const VALID_STATUSES = new Set([
  'present',
  'absent',
  'late',
  'home_leave_otp',
  'clinic_vehicle_visit'
]);

const VALID_CAPTURE_METHODS = new Set(['swipe_ui', 'qr_card', 'voice_batch']);

const SESSION_LABELS_EN = {
  fajr_hifz: 'Fajr Hifz Halqah',
  morning_nios_1_10: 'Morning N.I.O.S. Class',
  zuhr_jamaat: 'Zuhr Jamaat & Manzil',
  asr_tajweed_nazirah: 'Asr Tajweed & Nazirah',
  weekly_anjuman: 'Weekly Anjuman',
  sports_day: 'Campus Sports Session',
  isha_muster: 'Isha Hostel Muster'
};

const SESSION_LABELS_UR = {
  fajr_hifz: 'فجر حلقہ حفظ',
  morning_nios_1_10: 'صبح این آئی او ایس کلاس',
  zuhr_jamaat: 'ظہر جماعت و منزل',
  asr_tajweed_nazirah: 'عصر تجوید و ناظرہ',
  weekly_anjuman: 'ہفتہ وار انجمن',
  sports_day: 'کیمپس کھیل سیشن',
  isha_muster: 'عشاء دارالاقامہ حاضری'
};

function parseRecordsArray(records, defaultCaptureMethod) {
  if (!Array.isArray(records)) return { ok: true, items: [] };
  if (records.length > 100) {
    return { ok: false, status: 400, code: 'TOO_MANY_RECORDS', error: 'Maximum 100 attendance records allowed per request', details: null };
  }
  const items = [];
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec || typeof rec !== 'object') continue;
    const studentId = sanitizeText(rec.studentId || rec.student_id || '', 80);
    const status = sanitizeText(rec.status || '', 40);
    if (!studentId || !VALID_STATUSES.has(status)) {
      return { ok: false, status: 400, code: 'INVALID_ATTENDANCE_RECORD', error: `Invalid attendance record at index ${i}`, details: { index: i, studentId, status } };
    }
    items.push({ studentId, status, captureMethod: defaultCaptureMethod });
  }
  return { ok: true, items };
}

async function collectAttendanceItems(db, session, body, defaultCaptureMethod) {
  const tenantId = session.tenantId;
  const qrCardUid = sanitizeText(body.qrCardUid || body.qr_card_uid || '', 64);
  const itemsToSave = [];
  let scannedStudent = null;

  if (qrCardUid) {
    const matched = await db
      .prepare(
        `SELECT id, tenant_id, gr_number, full_name_en, full_name_ur, gender_wing,
                nfc_qr_uid, program_track, nios_class, current_para, current_surah, status
         FROM students_enrollment
         WHERE tenant_id = ? AND status = 'active' AND UPPER(nfc_qr_uid) = UPPER(?)
         LIMIT 1`
      )
      .bind(tenantId, qrCardUid)
      .first();

    if (!matched) {
      return { ok: false, status: 404, code: 'QR_CARD_NOT_FOUND', error: `No active residential student matched QR card "${qrCardUid}"`, details: { qrCardUid } };
    }
    if (!isWingAllowed(session, matched.gender_wing)) {
      return { ok: false, status: 403, code: 'FORBIDDEN_WING', error: 'Student belongs to a different gender wing', details: null };
    }
    scannedStudent = redactStudentForRole(matched, session.activeRole);
    itemsToSave.push({ studentId: matched.id, status: 'present', captureMethod: 'qr_card' });
  }

  const parsedRecs = parseRecordsArray(body.records, defaultCaptureMethod);
  if (!parsedRecs.ok) return parsedRecs;
  itemsToSave.push(...parsedRecs.items);

  if (itemsToSave.length === 0) {
    return { ok: false, status: 400, code: 'EMPTY_RECORDS', error: 'Provide either qrCardUid or a non-empty records array', details: null };
  }
  return { ok: true, qrCardUid, scannedStudent, itemsToSave };
}

async function syncAbsenceNotice(db, tenantId, studentRow, item, attendanceDate, sessionCode, graceSendAfter) {
  const absentIdemKey = `absent:${tenantId}:${item.studentId}:${attendanceDate}:${sessionCode}`;
  if (item.status === 'absent') {
    const guardian = await getGuardianWhatsapp(db, tenantId, item.studentId);
    const sessionEn = SESSION_LABELS_EN[sessionCode] || sessionCode;
    const sessionUr = SESSION_LABELS_UR[sessionCode] || sessionCode;
    const ins = await queueWhatsappMessage(db, {
      tenantId,
      idempotencyKey: absentIdemKey,
      recipientE164: guardian.phone,
      studentId: item.studentId,
      templateKey: 'polite_absence_notice',
      messageEn: `Assalamu Alaikum ${guardian.guardianName}. Polite campus update: ${studentRow.full_name_en} was marked absent during ${sessionEn} on ${attendanceDate}. Kindly reply if already on approved leave.`,
      messageUr: `السلام علیکم ${guardian.guardianNameUr}۔ اطلاع: ${studentRow.full_name_ur} آج (${attendanceDate}) ${sessionUr} میں غیر حاضر درج ہوئے ہیں۔ اگر منظور شدہ رخصت پر ہیں تو براہِ کرم مطلع فرمائیں۔`,
      payload: { studentId: item.studentId, attendanceDate, sessionCode, graceMinutes: 5 },
      sendAfterUtc: graceSendAfter,
      deliveryState: 'pending_grace'
    });
    return ins?.meta?.changes > 0 ? 1 : 0;
  }

  await db
    .prepare(
      `UPDATE sync_whatsapp_outbox
       SET delivery_state = 'cancelled_undo'
       WHERE tenant_id = ? AND idempotency_key = ?
         AND delivery_state = 'pending_grace'
         AND datetime(send_after_utc) > datetime('now')`
    )
    .bind(tenantId, absentIdemKey)
    .run();
  return 0;
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, ATTENDANCE_ROLES, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);

  const body = parsed.data || {};
  const tenantId = session.tenantId;
  const currentToday = todayIsoDate();
  const attendanceDate = sanitizeText(body.attendanceDate || body.attendance_date || currentToday, 20);
  if (!isValidIsoDate(attendanceDate)) {
    return errorResponse('attendanceDate must be a valid YYYY-MM-DD calendar date', 400, 'INVALID_DATE', null, request, env);
  }

  const sessionCode = sanitizeText(body.sessionCode || body.session_code || 'fajr_hifz', 40);
  if (!VALID_SESSIONS.has(sessionCode)) {
    return errorResponse(`Unsupported sessionCode: ${sessionCode}`, 400, 'INVALID_SESSION_CODE', null, request, env);
  }

  const rawCapture = sanitizeText(body.captureMethod || body.capture_method || 'swipe_ui', 24);
  const defaultCaptureMethod = VALID_CAPTURE_METHODS.has(rawCapture) ? rawCapture : 'swipe_ui';

  const collected = await collectAttendanceItems(db, session, body, defaultCaptureMethod);
  if (!collected.ok) {
    return errorResponse(collected.error, collected.status, collected.code, collected.details, request, env);
  }

  const isToday = attendanceDate === currentToday;
  const graceSendAfter = toSqliteUtc(new Date(Date.now() + 5 * 60 * 1000));
  const clientMutationId = sanitizeText(body.clientMutationId || '', 100) || null;
  let savedCount = 0;
  let graceAlertsQueued = 0;

  for (const item of collected.itemsToSave) {
    const studentRow = await db
      .prepare('SELECT id, full_name_en, full_name_ur, gender_wing FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(item.studentId, tenantId)
      .first();
    if (!studentRow) {
      return errorResponse(`Student not found: ${item.studentId}`, 404, 'STUDENT_NOT_FOUND', { studentId: item.studentId }, request, env);
    }
    if (!isWingAllowed(session, studentRow.gender_wing)) {
      return errorResponse('Cannot mark attendance for a student outside your gender wing', 403, 'FORBIDDEN_WING', null, request, env);
    }

    await db
      .prepare(
        `INSERT INTO attendance_sessions (
           id, tenant_id, student_id, ustad_id, attendance_date,
           session_code, status, capture_method, client_mutation_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, student_id, attendance_date, session_code)
         DO UPDATE SET
           status = excluded.status,
           capture_method = excluded.capture_method,
           ustad_id = excluded.ustad_id,
           marked_at = datetime('now')`
      )
      .bind(makeId('att'), tenantId, item.studentId, session.userId, attendanceDate, sessionCode, item.status, item.captureMethod, clientMutationId)
      .run();

    savedCount += 1;
    if (isToday) {
      graceAlertsQueued += await syncAbsenceNotice(db, tenantId, studentRow, item, attendanceDate, sessionCode, graceSendAfter);
    }
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ATTENDANCE_MARKED', `attendance:${attendanceDate}:${sessionCode}`, {
    savedCount,
    captureMethod: collected.qrCardUid ? 'qr_card' : defaultCaptureMethod,
    qrCardUid: collected.qrCardUid || null,
    graceAlertsQueued
  });

  return jsonResponse(
    { ok: true, savedCount, attendanceDate, sessionCode, scannedStudent: collected.scannedStudent, graceAlertsQueued },
    200,
    null,
    request,
    env
  );
}
