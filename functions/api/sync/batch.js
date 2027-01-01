/**
 * POST /api/sync/batch
 * Idempotent offline-first batch sync endpoint for Sulibele campus IndexedDB mutation queue.
 * Supports: 'attendance', 'hifz_log', 'hostel_muster', 'parent_ack'.
 * Enforces strict action RBAC, user-scoped idempotency, Purdah wing scope, OTP leave guard,
 * Mushaf mistake persistence, student progress updates, and sanitized error responses.
 */

import { ROLE_GROUPS, buildWingScope, logAudit, requireAuth } from '../../_lib/auth.js';
import { checkCognitiveLoad, updateFsrsCard } from '../../_lib/fsrs.js';
import {
  constantTimeEqual,
  errorResponse,
  handleOptions,
  isValidIsoDate,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate,
  toSqliteUtc
} from '../../_lib/http.js';

const SUPPORTED_TYPES = new Set(['attendance', 'hifz_log', 'hostel_muster', 'parent_ack']);

const VALID_ATTENDANCE_SESSIONS = new Set([
  'fajr_hifz',
  'morning_nios_1_10',
  'zuhr_jamaat',
  'asr_tajweed_nazirah',
  'weekly_anjuman',
  'sports_day',
  'isha_muster'
]);

const VALID_ATTENDANCE_STATUSES = new Set([
  'present',
  'absent',
  'late',
  'home_leave_otp',
  'clinic_vehicle_visit'
]);

const VALID_CAPTURE_METHODS = new Set(['swipe_ui', 'qr_card', 'voice_batch']);

const VALID_PRESENCE_STATES = new Set([
  'in_hostel',
  'approved_home_leave_otp',
  'clinic_vehicle_trip',
  'excursion_group',
  'overdue_return'
]);

const VALID_BEDDING_STATUSES = new Set(['clean_issued', 'laundry_in_progress', 'needs_wash']);
const VALID_LISTENER_TYPES = new Set(['ustad', 'peer_saami', 'senior_reviewing_ustad']);
const VALID_MISTAKE_TYPES = new Set([
  'memory_blank',
  'harakat_slip',
  'tajweed_madd',
  'makhraj_slip',
  'mutashabihat_mix',
  'luqma'
]);

const GRADE_LABELS_EN = { 1: 'Repeat', 2: 'Needs Review', 3: 'Jayyid', 4: 'Jayyid Jiddan', 5: 'Mumtaz' };
const GRADE_LABELS_UR = { 1: 'دوبارہ مشق', 2: 'توجہ درکار', 3: 'جید', 4: 'جید جداً', 5: 'ممتاز' };
const HOSTEL_SYNC_ROLES = new Set(['caretaker', 'campus_needs_lead', ...ROLE_GROUPS.ADMIN_WRITE]);

function canPerformType(activeRole, type) {
  if (type === 'attendance' || type === 'hifz_log') {
    return ROLE_GROUPS.USTAD.includes(activeRole) || ROLE_GROUPS.ADMIN_WRITE.includes(activeRole);
  }
  if (type === 'hostel_muster') {
    return HOSTEL_SYNC_ROLES.has(activeRole);
  }
  if (type === 'parent_ack') {
    return ROLE_GROUPS.PARENT.includes(activeRole);
  }
  return false;
}

function buildScopedKey(session, clientMutationId) {
  return `${session.tenantId}:${session.userId}:${clientMutationId}`;
}

function isStudentWingAllowed(session, student) {
  const scope = buildWingScope(session);
  if (scope.isSharedAdmin || !student?.gender_wing) return true;
  return String(student.gender_wing).toLowerCase() === scope.wing;
}

async function recordWalSync(db, session, scopedKey, clientMutationId, type, studentId, meta) {
  const walId = makeId('wal');
  await db
    .prepare(
      `INSERT OR IGNORE INTO sync_whatsapp_outbox (
         id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
         student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
       ) VALUES (?, ?, ?, 'powersync_wal', '+917760490593', ?, ?, ?, ?, '', ?, ?, 'delivered')`
    )
    .bind(
      walId,
      session.tenantId,
      scopedKey,
      session.phoneE164 || '+917760490593',
      studentId || null,
      `powersync_${type}`,
      `Offline ${type} mutation synced (${clientMutationId})`,
      JSON.stringify({
        clientMutationId,
        type,
        actorUserId: session.userId,
        actorRole: session.activeRole,
        ...meta
      }),
      toSqliteUtc()
    )
    .run();
  return walId;
}

async function handleAttendance(db, session, scopedKey, clientMutationId, payload) {
  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  const attendanceDate = sanitizeText(payload.attendanceDate || payload.attendance_date || todayIsoDate(), 20);
  const sessionCode = sanitizeText(payload.sessionCode || payload.session_code || 'fajr_hifz', 40);
  const status = sanitizeText(payload.status || 'present', 40);
  const captureMethod = sanitizeText(payload.captureMethod || payload.capture_method || 'swipe_ui', 24);

  if (!studentId) return { ok: false, error: 'studentId is required' };
  if (!isValidIsoDate(attendanceDate)) return { ok: false, error: 'attendanceDate must be a valid YYYY-MM-DD date' };
  if (!VALID_ATTENDANCE_SESSIONS.has(sessionCode)) return { ok: false, error: 'Invalid sessionCode' };
  if (!VALID_ATTENDANCE_STATUSES.has(status)) return { ok: false, error: 'Invalid attendance status' };
  if (!VALID_CAPTURE_METHODS.has(captureMethod)) return { ok: false, error: 'Invalid captureMethod' };

  const student = await db
    .prepare('SELECT id, gender_wing FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(studentId, session.tenantId)
    .first();
  if (!student) return { ok: false, error: 'Student not found' };
  if (!isStudentWingAllowed(session, student)) {
    return { ok: false, error: 'Not authorized for this student wing' };
  }

  const attId = makeId('att');
  await db
    .prepare(
      `INSERT INTO attendance_sessions (
         id, tenant_id, student_id, ustad_id, attendance_date,
         session_code, status, capture_method, client_mutation_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (tenant_id, student_id, attendance_date, session_code)
       DO UPDATE SET
         status = excluded.status,
         capture_method = excluded.capture_method,
         ustad_id = excluded.ustad_id,
         client_mutation_id = excluded.client_mutation_id,
         marked_at = datetime('now')`
    )
    .bind(attId, session.tenantId, studentId, session.userId, attendanceDate, sessionCode, status, captureMethod, scopedKey)
    .run();

  await recordWalSync(db, session, scopedKey, clientMutationId, 'attendance', studentId, {
    attendanceDate,
    sessionCode,
    status
  });
  return { ok: true, status: 'applied', entityId: attId };
}

function parseHifzFields(payload, student) {
  const paraNo = Math.max(1, Math.min(30, Math.trunc(Number(payload.paraNo ?? payload.para_no ?? student.current_para ?? 1) || 1)));
  const surahName = sanitizeText(payload.surahName || payload.surah_name || student.current_surah || 'Al-Mulk (67)', 80) || 'Al-Mulk (67)';
  const ayahFrom = Math.max(1, Math.trunc(Number(payload.ayahFrom ?? payload.ayah_from ?? student.current_ayah ?? 1) || 1));
  const ayahTo = Math.max(ayahFrom, Math.trunc(Number(payload.ayahTo ?? payload.ayah_to ?? ayahFrom) || ayahFrom));
  const sabaqLines = Math.max(0, Math.min(120, Math.trunc(Number(payload.sabaqLines ?? payload.sabaq_lines ?? 0) || 0)));
  const sabqiPages = Math.max(0, Math.min(40, Number(payload.sabqiPages ?? payload.sabqi_pages ?? 0) || 0));
  const manzilPara = Math.max(1, Math.min(30, Math.trunc(Number(payload.manzilPara ?? payload.manzil_para ?? paraNo) || paraNo)));
  const manzilQuarters = Math.max(0, Math.min(16, Math.trunc(Number(payload.manzilQuarters ?? payload.manzil_quarters ?? 0) || 0)));
  const qualityGrade = Math.max(1, Math.min(5, Math.trunc(Number(payload.qualityGrade ?? payload.quality_grade ?? 4) || 4)));
  const gradeLabel = sanitizeText(payload.gradeLabel || payload.grade_label || GRADE_LABELS_EN[qualityGrade] || 'Jayyid Jiddan', 40) || 'Jayyid Jiddan';
  const listenerRaw = sanitizeText(payload.listenerType || payload.listener_type || 'ustad', 32);
  const listenerType = VALID_LISTENER_TYPES.has(listenerRaw) ? listenerRaw : 'ustad';
  const notesUr = sanitizeText(payload.notesUr || payload.notes_ur || '', 600);
  const rawMistakes = Array.isArray(payload.mistakes) ? payload.mistakes.slice(0, 30) : [];
  const cleanMistakes = parseCleanMistakes(rawMistakes, paraNo, ayahFrom);
  const mistakesCount = cleanMistakes.length > 0
    ? cleanMistakes.length
    : Math.max(0, Math.trunc(Number(payload.mistakesCount ?? payload.mistakes_count ?? 0) || 0));
  const resolveMistakeIds = Array.isArray(payload.resolveMistakeIds || payload.resolve_mistake_ids)
    ? (payload.resolveMistakeIds || payload.resolve_mistake_ids).slice(0, 30)
    : [];

  return {
    paraNo, surahName, ayahFrom, ayahTo, sabaqLines, sabqiPages,
    manzilPara, manzilQuarters, qualityGrade, gradeLabel, listenerType,
    notesUr, cleanMistakes, mistakesCount, resolveMistakeIds
  };
}

function parseCleanMistakes(rawMistakes, paraNo, ayahFrom) {
  const out = [];
  for (let i = 0; i < rawMistakes.length; i++) {
    const m = rawMistakes[i];
    if (!m || typeof m !== 'object') continue;
    const arabicWord = sanitizeText(m.arabicWord || m.arabic_word || '', 120);
    if (!arabicWord) continue;
    const mushafPage = Math.max(1, Math.min(611, Math.trunc(Number(m.mushafPage ?? m.mushaf_page ?? 562) || 562)));
    const surahAyahWord = sanitizeText(m.surahAyahWord || m.surah_ayah_word || `${paraNo}:${ayahFrom}:1`, 40) || `${paraNo}:${ayahFrom}:1`;
    const mTypeRaw = sanitizeText(m.mistakeType || m.mistake_type || 'tajweed_madd', 32);
    const mistakeType = VALID_MISTAKE_TYPES.has(mTypeRaw) ? mTypeRaw : 'tajweed_madd';
    out.push({ mushafPage, surahAyahWord, arabicWord, mistakeType });
  }
  return out;
}

async function persistHifzMistakesAndProgress(db, tenantId, student, logId, f) {
  for (let i = 0; i < f.cleanMistakes.length; i++) {
    const m = f.cleanMistakes[i];
    await db
      .prepare(
        `INSERT INTO hifz_mushaf_mistakes (
           id, tenant_id, hifz_log_id, student_id, mushaf_page, surah_ayah_word,
           arabic_word, mistake_type, clean_streak, is_resolved
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
      )
      .bind(makeId('mst'), tenantId, logId, student.id, m.mushafPage, m.surahAyahWord, m.arabicWord, m.mistakeType)
      .run();
  }

  for (let i = 0; i < f.resolveMistakeIds.length; i++) {
    const mid = sanitizeText(f.resolveMistakeIds[i], 80);
    if (!mid) continue;
    await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = CASE WHEN clean_streak < 3 THEN 3 ELSE clean_streak + 1 END,
             is_resolved = 1
         WHERE id = ? AND tenant_id = ? AND student_id = ? AND is_resolved = 0`
      )
      .bind(mid, tenantId, student.id)
      .run();
  }

  if (f.qualityGrade >= 4 && f.mistakesCount === 0 && f.cleanMistakes.length === 0) {
    await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = clean_streak + 1,
             is_resolved = CASE WHEN (clean_streak + 1) >= 3 THEN 1 ELSE is_resolved END
         WHERE tenant_id = ? AND student_id = ? AND is_resolved = 0`
      )
      .bind(tenantId, student.id)
      .run();
  }

  const nextMemParas =
    student.program_track === 'hifz'
      ? Math.max(Number(student.memorized_paras || 0), Math.max(0, f.paraNo - 1))
      : Number(student.memorized_paras || 0);

  await db
    .prepare(
      `UPDATE students_enrollment
       SET current_para = ?, memorized_paras = ?, current_surah = ?, current_ayah = ?
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(f.paraNo, nextMemParas, f.surahName, f.ayahTo, student.id, tenantId)
    .run();
}

async function queueParentHifzDigest(db, tenantId, student, logId, f, notifyAfterSqlite) {
  const guardian = await db
    .prepare(
      `SELECT full_name_en, full_name_ur, whatsapp_e164
       FROM guardians_contacts
       WHERE tenant_id = ? AND student_id = ?
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .bind(tenantId, student.id)
    .first();

  const recipientE164 = guardian?.whatsapp_e164 || '+917760490593';
  const guardianEn = guardian?.full_name_en || 'Respected Guardian';
  const guardianUr = guardian?.full_name_ur || 'محترم سرپرست';
  const gradeUr = GRADE_LABELS_UR[f.qualityGrade] || 'جید جداً';

  const messageEn =
    `Assalamu Alaikum ${guardianEn}. ${student.full_name_en} (Para ${f.paraNo}, ${f.surahName} ${f.ayahFrom}-${f.ayahTo}): Sabaq ${f.sabaqLines} lines, Sabqi ${f.sabqiPages} pages, Manzil Para ${f.manzilPara} (${f.manzilQuarters}q). Grade: ${f.gradeLabel}. Mistakes: ${f.mistakesCount}. Reply 1 for Sun Liya.`;
  const messageUr =
    `السلام علیکم ${guardianUr}۔ ${student.full_name_ur} (پارہ ${f.paraNo}، ${f.surahName}): سبق ${f.sabaqLines} سطریں، سبقی ${f.sabqiPages} صفحات، منزل پارہ ${f.manzilPara}۔ درجہ: ${gradeUr}۔ غلطیاں: ${f.mistakesCount}۔${f.notesUr ? ' نوٹ: ' + f.notesUr : ''} "سن لیا" کے لیے 1 لکھ کر بھیجیں۔`;

  await db
    .prepare(
      `INSERT OR IGNORE INTO sync_whatsapp_outbox (
         id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
         student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'daily_hifz_digest', ?, ?, ?, ?, 'pending_grace')`
    )
    .bind(
      makeId('wa'),
      tenantId,
      `hifz:${logId}`,
      recipientE164,
      student.id,
      messageEn,
      messageUr,
      JSON.stringify({
        logId,
        studentId: student.id,
        paraNo: f.paraNo,
        sabaqLines: f.sabaqLines,
        sabqiPages: f.sabqiPages,
        manzilPara: f.manzilPara,
        qualityGrade: f.qualityGrade,
        gradeLabel: f.gradeLabel
      }),
      notifyAfterSqlite
    )
    .run();
}

async function upsertFsrsMemory(db, tenantId, studentId, payload, f) {
  const quarterNum = Math.min(4, Math.max(1, f.manzilQuarters || 1));
  const rawCode = sanitizeText(payload.juzQuarterCode || payload.juz_quarter_code || '', 16);
  const juzQuarterCode = /^J\d{2}-Q[1-4]$/.test(rawCode)
    ? rawCode
    : `J${String(f.manzilPara).padStart(2, '0')}-Q${quarterNum}`;

  const existingCard = await db
    .prepare('SELECT * FROM hifz_fsrs_memory WHERE tenant_id = ? AND student_id = ? AND juz_quarter_code = ? LIMIT 1')
    .bind(tenantId, studentId, juzQuarterCode)
    .first();

  const nextFsrs = updateFsrsCard(existingCard, f.qualityGrade);
  await db
    .prepare(
      `INSERT INTO hifz_fsrs_memory (
         id, tenant_id, student_id, juz_quarter_code, stability_days, difficulty_score,
         retrievability_pct, reps_count, lapses_count, next_due_date, last_reviewed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (tenant_id, student_id, juz_quarter_code)
       DO UPDATE SET
         stability_days = excluded.stability_days,
         difficulty_score = excluded.difficulty_score,
         retrievability_pct = excluded.retrievability_pct,
         reps_count = excluded.reps_count,
         lapses_count = excluded.lapses_count,
         next_due_date = excluded.next_due_date,
         last_reviewed_at = datetime('now')`
    )
    .bind(
      existingCard ? existingCard.id : makeId('fsrs'),
      tenantId,
      studentId,
      juzQuarterCode,
      nextFsrs.stability_days,
      nextFsrs.difficulty_score,
      nextFsrs.retrievability_pct,
      nextFsrs.reps_count,
      nextFsrs.lapses_count,
      nextFsrs.next_due_date
    )
    .run();

  return { juzQuarterCode, nextFsrs };
}

async function handleHifzLog(db, session, scopedKey, clientMutationId, payload) {
  const existing = await db
    .prepare('SELECT id FROM hifz_daily_logs WHERE client_mutation_id = ? AND tenant_id = ? LIMIT 1')
    .bind(scopedKey, session.tenantId)
    .first();
  if (existing) {
    return { ok: true, duplicate: true, status: 'duplicate_ok', entityId: existing.id };
  }

  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  if (!studentId) return { ok: false, error: 'studentId is required' };

  const student = await db
    .prepare(
      `SELECT id, full_name_en, full_name_ur, gender_wing, program_track,
              current_para, memorized_paras, current_surah, current_ayah
       FROM students_enrollment
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`
    )
    .bind(studentId, session.tenantId)
    .first();
  if (!student) return { ok: false, error: 'Student not found' };
  if (!isStudentWingAllowed(session, student)) {
    return { ok: false, error: 'Not authorized for this student wing' };
  }

  const currentToday = todayIsoDate();
  const logDate = sanitizeText(payload.logDate || payload.log_date || currentToday, 20);
  if (!isValidIsoDate(logDate)) return { ok: false, error: 'logDate must be a valid YYYY-MM-DD date' };

  const f = parseHifzFields(payload, student);
  const isBackdated = logDate < currentToday ? 1 : 0;
  const notifyDate = isBackdated ? new Date() : new Date(Date.now() + 5 * 60 * 1000);
  const notifyAfterSqlite = toSqliteUtc(notifyDate);
  const logStatus = isBackdated ? 'committed' : 'grace_pending';
  const logId = makeId('hfz');

  await db
    .prepare(
      `INSERT INTO hifz_daily_logs (
         id, tenant_id, student_id, ustad_id, log_date, program_track,
         para_no, surah_name, ayah_from, ayah_to, sabaq_lines, sabqi_pages,
         manzil_para, manzil_quarters, quality_grade, grade_label, listener_type,
         mistakes_count, notes_ur, notify_after_utc, is_backdated, log_status, client_mutation_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      logId, session.tenantId, studentId, session.userId, logDate, student.program_track || 'hifz',
      f.paraNo, f.surahName, f.ayahFrom, f.ayahTo, f.sabaqLines, f.sabqiPages,
      f.manzilPara, f.manzilQuarters, f.qualityGrade, f.gradeLabel, f.listenerType,
      f.mistakesCount, f.notesUr, notifyAfterSqlite, isBackdated, logStatus, scopedKey
    )
    .run();

  await persistHifzMistakesAndProgress(db, session.tenantId, student, logId, f);
  const { juzQuarterCode, nextFsrs } = await upsertFsrsMemory(db, session.tenantId, studentId, payload, f);
  if (!isBackdated) {
    await queueParentHifzDigest(db, session.tenantId, student, logId, f, notifyAfterSqlite);
  }

  const cognitiveLoad = checkCognitiveLoad(f.sabaqLines, f.sabqiPages, f.manzilQuarters);
  await recordWalSync(db, session, scopedKey, clientMutationId, 'hifz_log', studentId, {
    logId, logDate, qualityGrade: f.qualityGrade, juzQuarterCode, nextDueDate: nextFsrs.next_due_date, isBackdated: Boolean(isBackdated)
  });

  return { ok: true, status: 'applied', entityId: logId, fsrs: nextFsrs, cognitiveLoad };
}

async function handleHostelMuster(db, session, scopedKey, clientMutationId, payload) {
  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  if (!studentId) return { ok: false, error: 'studentId is required' };

  const presenceState = sanitizeText(payload.presenceState || payload.presence_state || '', 40);
  const beddingStatus = sanitizeText(payload.beddingStatus || payload.bedding_status || '', 40);
  const leaveReturnDue = sanitizeText(payload.leaveReturnDue || payload.leave_return_due || '', 40) || null;
  const providedOtp = sanitizeText(payload.otpCode || payload.otp_code || '', 16);

  if (presenceState && !VALID_PRESENCE_STATES.has(presenceState)) {
    return { ok: false, error: 'Invalid presenceState' };
  }
  if (beddingStatus && !VALID_BEDDING_STATUSES.has(beddingStatus)) {
    return { ok: false, error: 'Invalid beddingStatus' };
  }

  const hostelRow = await db
    .prepare(
      `SELECT h.id, h.presence_state, h.bedding_status, h.leave_return_due, h.active_otp_code, s.gender_wing
       FROM hostel_rooms_muster h
       INNER JOIN students_enrollment s ON s.id = h.student_id
       WHERE h.tenant_id = ? AND h.student_id = ?
       LIMIT 1`
    )
    .bind(session.tenantId, studentId)
    .first();

  if (!hostelRow) return { ok: false, error: 'Student Darul Iqamah bed record not found' };
  if (!isStudentWingAllowed(session, hostelRow)) {
    return { ok: false, error: 'Not authorized for this student wing' };
  }

  if (presenceState === 'approved_home_leave_otp') {
    const activeOtp = sanitizeText(hostelRow.active_otp_code || '', 16);
    if (!activeOtp || !providedOtp || !constantTimeEqual(activeOtp, providedOtp)) {
      return {
        ok: false,
        error: 'Setting approved_home_leave_otp requires a valid parent Gate Pickup OTP'
      };
    }
  }

  const nextPresence = presenceState || hostelRow.presence_state;
  const nextBedding = beddingStatus || hostelRow.bedding_status;
  const nextReturnDue = leaveReturnDue !== null ? leaveReturnDue : hostelRow.leave_return_due;
  const clearOtp = presenceState === 'approved_home_leave_otp';
  const updateLaundry = beddingStatus === 'clean_issued';

  await db
    .prepare(
      `UPDATE hostel_rooms_muster
       SET presence_state = ?,
           bedding_status = ?,
           leave_return_due = ?,
           active_otp_code = CASE WHEN ? = 1 THEN NULL ELSE active_otp_code END,
           last_laundry_at = CASE WHEN ? = 1 THEN datetime('now') ELSE last_laundry_at END,
           last_muster_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(nextPresence, nextBedding, nextReturnDue, clearOtp ? 1 : 0, updateLaundry ? 1 : 0, hostelRow.id, session.tenantId)
    .run();

  await recordWalSync(db, session, scopedKey, clientMutationId, 'hostel_muster', studentId, {
    hostelId: hostelRow.id,
    presenceState: nextPresence,
    beddingStatus: nextBedding
  });
  return { ok: true, status: 'applied', entityId: hostelRow.id };
}

async function handleParentAck(db, session, scopedKey, clientMutationId, payload) {
  const hifzLogId = sanitizeText(payload.hifzLogId || payload.hifz_log_id || '', 80);
  const studentIdInput = sanitizeText(payload.studentId || payload.student_id || '', 80);

  if (!hifzLogId && !studentIdInput) {
    return { ok: false, error: 'Either hifzLogId or studentId is required' };
  }

  let targetLog = null;
  let resolvedStudentId = studentIdInput;

  if (hifzLogId) {
    targetLog = await db
      .prepare('SELECT id, student_id FROM hifz_daily_logs WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(hifzLogId, session.tenantId)
      .first();
    if (targetLog) {
      resolvedStudentId = targetLog.student_id;
    } else if (!resolvedStudentId) {
      return { ok: false, error: 'Target Hifz log not found' };
    }
  }

  const student = await db
    .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(resolvedStudentId, session.tenantId)
    .first();
  if (!student) return { ok: false, error: 'Student not found' };

  if (session.activeRole === 'parent') {
    const guardianLink = await db
      .prepare(
        `SELECT id FROM guardians_contacts
         WHERE tenant_id = ? AND student_id = ? AND guardian_user_id = ?
         LIMIT 1`
      )
      .bind(session.tenantId, resolvedStudentId, session.userId)
      .first();
    if (!guardianLink) {
      return { ok: false, error: 'Not authorized to acknowledge logs for this student' };
    }
  }

  if (!targetLog) {
    targetLog = await db
      .prepare(
        `SELECT id, student_id FROM hifz_daily_logs
         WHERE student_id = ? AND tenant_id = ? AND log_status != 'undone'
         ORDER BY log_date DESC, created_at DESC
         LIMIT 1`
      )
      .bind(resolvedStudentId, session.tenantId)
      .first();
  }

  if (targetLog) {
    await db
      .prepare("UPDATE hifz_daily_logs SET parent_ack_at = COALESCE(parent_ack_at, datetime('now')) WHERE id = ? AND tenant_id = ?")
      .bind(targetLog.id, session.tenantId)
      .run();
    await recordWalSync(db, session, scopedKey, clientMutationId, 'parent_ack', resolvedStudentId, {
      hifzLogId: targetLog.id
    });
    return { ok: true, status: 'applied', entityId: targetLog.id };
  }

  // Graceful acknowledgement for Nazirah / Qaida students with no hifz_daily_logs yet
  await recordWalSync(db, session, scopedKey, clientMutationId, 'parent_ack', resolvedStudentId, {
    hifzLogId: null,
    acknowledgedWithoutHifzLog: true
  });
  return { ok: true, status: 'applied', entityId: resolvedStudentId, acknowledgedWithoutHifzLog: true };
}

function formatMutationOutcome(clientMutationId, type, outcome) {
  if (!outcome.ok) {
    return { kind: 'error', entry: { clientMutationId, type, ok: false, status: 'error', error: outcome.error } };
  }
  if (outcome.status === 'duplicate_ok' || outcome.duplicate) {
    const dupEntry = { clientMutationId, type, ok: true, duplicate: true, status: 'duplicate_ok' };
    if (outcome.entityId) dupEntry.entityId = outcome.entityId;
    return { kind: 'duplicate', entry: dupEntry };
  }
  const appliedEntry = { clientMutationId, type, ok: true, status: 'applied', entityId: outcome.entityId };
  if (outcome.fsrs) appliedEntry.fsrs = outcome.fsrs;
  if (outcome.cognitiveLoad) appliedEntry.cognitiveLoad = outcome.cognitiveLoad;
  if (outcome.acknowledgedWithoutHifzLog) appliedEntry.acknowledgedWithoutHifzLog = true;
  return { kind: 'applied', entry: appliedEntry };
}

const MUTATION_HANDLERS = {
  attendance: handleAttendance,
  hifz_log: handleHifzLog,
  hostel_muster: handleHostelMuster,
  parent_ack: handleParentAck
};

async function processSingleMutation(db, session, item, index) {
  if (!item || typeof item !== 'object') {
    return { kind: 'error', entry: { index, ok: false, status: 'error', error: 'Invalid mutation object' } };
  }

  const clientMutationId = sanitizeText(item.clientMutationId || item.client_mutation_id || '', 100);
  const type = sanitizeText(item.type || '', 40).toLowerCase();
  const payload = item.payload && typeof item.payload === 'object' ? item.payload : {};

  if (!clientMutationId) {
    return { kind: 'error', entry: { index, type, ok: false, status: 'error', error: 'clientMutationId is required' } };
  }
  if (!SUPPORTED_TYPES.has(type)) {
    return { kind: 'error', entry: { clientMutationId, type, ok: false, status: 'error', error: 'Unsupported mutation type' } };
  }
  if (!canPerformType(session.activeRole, type)) {
    const msg = `Active role "${session.activeRole}" cannot sync "${type}" mutations`;
    return { kind: 'error', entry: { clientMutationId, type, ok: false, status: 'forbidden', error: msg } };
  }

  const scopedKey = buildScopedKey(session, clientMutationId);
  const existingWal = await db
    .prepare('SELECT id FROM sync_whatsapp_outbox WHERE idempotency_key = ? LIMIT 1')
    .bind(scopedKey)
    .first();
  if (existingWal) {
    return {
      kind: 'duplicate',
      entry: { clientMutationId, type, ok: true, duplicate: true, status: 'duplicate_ok' }
    };
  }

  try {
    const outcome = await MUTATION_HANDLERS[type](db, session, scopedKey, clientMutationId, payload);
    return formatMutationOutcome(clientMutationId, type, outcome);
  } catch (err) {
    console.error('[mqws-sync-error]', type, err && err.name ? String(err.name) : 'Error');
    return {
      kind: 'error',
      entry: {
        clientMutationId,
        type,
        ok: false,
        status: 'error',
        error: 'Unable to apply mutation due to a server error.'
      }
    };
  }
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, null, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 262144);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const mutations = parsed.data?.mutations;
  if (!Array.isArray(mutations)) {
    return errorResponse('mutations must be an array', 400, 'INVALID_MUTATIONS', null, request, env);
  }
  if (mutations.length > 100) {
    return errorResponse('Maximum 100 mutations allowed per sync batch', 400, 'BATCH_TOO_LARGE', { max: 100, received: mutations.length }, request, env);
  }

  const results = [];
  let appliedCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  for (let i = 0; i < mutations.length; i++) {
    const res = await processSingleMutation(db, session, mutations[i], i);
    results.push(res.entry);
    if (res.kind === 'applied') appliedCount++;
    else if (res.kind === 'duplicate') duplicateCount++;
    else errorCount++;
  }

  await logAudit(db, session.tenantId, session.userId, session.activeRole, 'SYNC_BATCH', 'powersync_wal', {
    total: mutations.length,
    appliedCount,
    duplicateCount,
    errorCount
  });

  return jsonResponse(
    {
      ok: true,
      summary: {
        total: mutations.length,
        applied: appliedCount,
        duplicates: duplicateCount,
        errors: errorCount
      },
      results
    },
    200,
    null,
    request,
    env
  );
}
