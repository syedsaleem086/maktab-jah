/**
 * POST /api/ustad/attendance
 * Marks Halqah / N.I.O.S. / Jamaat / Anjuman attendance via swipe UI, voice batch,
 * or Rs. 30 QR card scan (nfc_qr_uid).
 * Queues a polite 5-minute Undo grace WhatsApp notice for today's absences without duplicates
 * or backdated alerts.
 */

import {
  ROLE_GROUPS,
  logAudit,
  redactStudentForRole,
  requireAuth
} from '../../_lib/auth.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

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

function toSqliteUtc(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(
    request,
    env,
    [...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN],
    true
  );
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const tenantId = session.tenantId;
  const currentToday = todayIsoDate();

  const attendanceDate = sanitizeText(
    body.attendanceDate || body.attendance_date || currentToday,
    20
  );
  if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate)) {
    return errorResponse(
      'attendanceDate must be in YYYY-MM-DD format',
      400,
      'INVALID_DATE',
      null,
      request,
      env
    );
  }

  const sessionCode = sanitizeText(body.sessionCode || body.session_code || 'fajr_hifz', 40);
  if (!VALID_SESSIONS.has(sessionCode)) {
    return errorResponse(
      `Unsupported sessionCode: ${sessionCode}`,
      400,
      'INVALID_SESSION_CODE',
      null,
      request,
      env
    );
  }

  const rawCapture = sanitizeText(
    body.captureMethod || body.capture_method || 'swipe_ui',
    24
  );
  const defaultCaptureMethod = VALID_CAPTURE_METHODS.has(rawCapture) ? rawCapture : 'swipe_ui';

  const qrCardUid = sanitizeText(body.qrCardUid || body.qr_card_uid || '', 64);
  const itemsToSave = [];
  let scannedStudent = null;

  if (qrCardUid) {
    const matched = await db
      .prepare(
        `SELECT
           id, tenant_id, gr_number, full_name_en, full_name_ur, gender_wing,
           is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
           current_para, current_surah, status
         FROM students_enrollment
         WHERE tenant_id = ?
           AND status = 'active'
           AND UPPER(nfc_qr_uid) = UPPER(?)
         LIMIT 1`
      )
      .bind(tenantId, qrCardUid)
      .first();

    if (!matched) {
      return errorResponse(
        `No active residential student matched QR card "${qrCardUid}"`,
        404,
        'QR_CARD_NOT_FOUND',
        { qrCardUid },
        request,
        env
      );
    }

    scannedStudent = redactStudentForRole(matched, session.activeRole);
    itemsToSave.push({
      studentId: matched.id,
      status: 'present',
      captureMethod: 'qr_card'
    });
  }

  if (Array.isArray(body.records)) {
    if (body.records.length > 100) {
      return errorResponse(
        'Maximum 100 attendance records allowed per request',
        400,
        'TOO_MANY_RECORDS',
        null,
        request,
        env
      );
    }
    for (let i = 0; i < body.records.length; i++) {
      const rec = body.records[i];
      if (!rec || typeof rec !== 'object') continue;
      const studentId = sanitizeText(rec.studentId || rec.student_id || '', 80);
      const status = sanitizeText(rec.status || '', 40);
      if (!studentId || !VALID_STATUSES.has(status)) {
        return errorResponse(
          `Invalid attendance record at index ${i}`,
          400,
          'INVALID_ATTENDANCE_RECORD',
          { index: i, studentId, status },
          request,
          env
        );
      }
      itemsToSave.push({
        studentId,
        status,
        captureMethod: defaultCaptureMethod
      });
    }
  }

  if (itemsToSave.length === 0) {
    return errorResponse(
      'Provide either qrCardUid or a non-empty records array',
      400,
      'EMPTY_RECORDS',
      null,
      request,
      env
    );
  }

  const isToday = attendanceDate === currentToday;
  const graceSendAfter = toSqliteUtc(new Date(Date.now() + 5 * 60 * 1000));
  let savedCount = 0;
  let graceAlertsQueued = 0;

  for (const item of itemsToSave) {
    const studentRow = await db
      .prepare(
        `SELECT id, full_name_en, full_name_ur
         FROM students_enrollment
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(item.studentId, tenantId)
      .first();

    if (!studentRow) {
      return errorResponse(
        `Student not found: ${item.studentId}`,
        404,
        'STUDENT_NOT_FOUND',
        { studentId: item.studentId },
        request,
        env
      );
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
      .bind(
        makeId('att'),
        tenantId,
        item.studentId,
        session.userId,
        attendanceDate,
        sessionCode,
        item.status,
        item.captureMethod,
        sanitizeText(body.clientMutationId || '', 100) || null
      )
      .run();

    savedCount += 1;

    const absentIdemKey = `absent:${tenantId}:${item.studentId}:${attendanceDate}:${sessionCode}`;

    if (isToday && item.status === 'absent') {
      const guardian = await db
        .prepare(
          `SELECT full_name_en, full_name_ur, whatsapp_e164
           FROM guardians_contacts
           WHERE tenant_id = ? AND student_id = ?
           ORDER BY created_at ASC
           LIMIT 1`
        )
        .bind(tenantId, item.studentId)
        .first();

      const recipientE164 = guardian?.whatsapp_e164 || '+917760490593';
      const guardianNameEn = guardian?.full_name_en || 'Respected Guardian';
      const guardianNameUr = guardian?.full_name_ur || 'محترم سرپرست';
      const sessionEn = SESSION_LABELS_EN[sessionCode] || sessionCode;
      const sessionUr = SESSION_LABELS_UR[sessionCode] || sessionCode;

      const msgEn =
        `Assalamu Alaikum ${guardianNameEn}. Polite campus update: ${studentRow.full_name_en} was marked absent during ${sessionEn} on ${attendanceDate}. Kindly reply if already on approved leave.`;
      const msgUr =
        `السلام علیکم ${guardianNameUr}۔ اطلاع: ${studentRow.full_name_ur} آج (${attendanceDate}) ${sessionUr} میں غیر حاضر درج ہوئے ہیں۔ اگر منظور شدہ رخصت پر ہیں تو براہِ کرم مطلع فرمائیں۔`;

      const ins = await db
        .prepare(
          `INSERT OR IGNORE INTO sync_whatsapp_outbox (
             id, tenant_id, idempotency_key, channel_type,
             sender_e164, recipient_e164, student_id, template_key,
             message_en, message_ur, payload_json, send_after_utc, delivery_state
           ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'polite_absence_notice', ?, ?, ?, ?, 'pending_grace')`
        )
        .bind(
          makeId('wa'),
          tenantId,
          absentIdemKey,
          recipientE164,
          item.studentId,
          msgEn,
          msgUr,
          JSON.stringify({
            studentId: item.studentId,
            attendanceDate,
            sessionCode,
            graceMinutes: 5
          }),
          graceSendAfter
        )
        .run();

      if (ins?.meta?.changes > 0) {
        graceAlertsQueued += 1;
      }
    } else if (isToday && item.status !== 'absent') {
      // Cancel any pending 5-minute grace absence notice if Ustad corrects the roll call
      await db
        .prepare(
          `UPDATE sync_whatsapp_outbox
           SET delivery_state = 'cancelled_undo'
           WHERE tenant_id = ?
             AND idempotency_key = ?
             AND delivery_state = 'pending_grace'
             AND datetime(send_after_utc) > datetime('now')`
        )
        .bind(tenantId, absentIdemKey)
        .run();
    }
  }

  await logAudit(
    db,
    tenantId,
    session.userId,
    session.activeRole,
    'ATTENDANCE_MARKED',
    `attendance:${attendanceDate}:${sessionCode}`,
    {
      savedCount,
      captureMethod: qrCardUid ? 'qr_card' : defaultCaptureMethod,
      qrCardUid: qrCardUid || null,
      graceAlertsQueued
    }
  );

  return jsonResponse(
    {
      ok: true,
      savedCount,
      attendanceDate,
      sessionCode,
      scannedStudent,
      graceAlertsQueued
    },
    200,
    null,
    request,
    env
  );
}
