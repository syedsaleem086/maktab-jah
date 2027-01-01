/**
 * POST /api/sync/batch
 * Idempotent offline-first batch sync endpoint for Sulibele campus IndexedDB mutation queue.
 * Supports: 'attendance', 'hifz_log', 'hostel_muster', 'parent_ack'.
 * Logs each synced mutation into sync_whatsapp_outbox (channel_type = 'powersync_wal').
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import { checkCognitiveLoad, updateFsrsCard } from '../../_lib/fsrs.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate,
  toIsoUtc
} from '../../_lib/http.js';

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

const VALID_BEDDING_STATUSES = new Set([
  'clean_issued',
  'laundry_in_progress',
  'needs_wash'
]);

const VALID_LISTENER_TYPES = new Set(['ustad', 'peer_saami', 'senior_reviewing_ustad']);

const GRADE_LABELS = {
  1: 'Weak (Repeat)',
  2: 'Hard',
  3: 'Good',
  4: 'Jayyid Jiddan',
  5: 'Mumtaz'
};

function canPerformType(activeRole, type) {
  if (type === 'attendance') {
    return (
      ROLE_GROUPS.USTAD.includes(activeRole) ||
      ROLE_GROUPS.ADMIN.includes(activeRole) ||
      ROLE_GROUPS.HOSTEL_OPS.includes(activeRole)
    );
  }
  if (type === 'hifz_log') {
    return ROLE_GROUPS.USTAD.includes(activeRole) || ROLE_GROUPS.ADMIN.includes(activeRole);
  }
  if (type === 'hostel_muster') {
    return ROLE_GROUPS.HOSTEL_OPS.includes(activeRole) || ROLE_GROUPS.ADMIN.includes(activeRole);
  }
  if (type === 'parent_ack') {
    return ROLE_GROUPS.PARENT.includes(activeRole);
  }
  return false;
}

async function recordWalSync(db, session, clientMutationId, type, studentId, meta) {
  const walId = makeId('wal');
  const idemKey = `wal:${clientMutationId}`;
  await db
    .prepare(
      `INSERT OR IGNORE INTO sync_whatsapp_outbox (
         id,
         tenant_id,
         idempotency_key,
         channel_type,
         sender_e164,
         recipient_e164,
         student_id,
         template_key,
         message_en,
         message_ur,
         payload_json,
         send_after_utc,
         delivery_state
       ) VALUES (?, ?, ?, 'powersync_wal', '+917760490593', ?, ?, ?, ?, '', ?, ?, 'delivered')`
    )
    .bind(
      walId,
      session.tenantId,
      idemKey,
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
      toIsoUtc()
    )
    .run();
  return walId;
}

async function handleAttendance(db, session, clientMutationId, payload) {
  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  const attendanceDate = sanitizeText(
    payload.attendanceDate || payload.attendance_date || todayIsoDate(),
    20
  );
  const sessionCode = sanitizeText(payload.sessionCode || payload.session_code || 'fajr_hifz', 40);
  const status = sanitizeText(payload.status || 'present', 40);
  const captureMethod = sanitizeText(
    payload.captureMethod || payload.capture_method || 'swipe_ui',
    24
  );

  if (!studentId) return { ok: false, error: 'studentId is required' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate)) {
    return { ok: false, error: 'attendanceDate must be YYYY-MM-DD' };
  }
  if (!VALID_ATTENDANCE_SESSIONS.has(sessionCode)) {
    return { ok: false, error: `Invalid sessionCode: ${sessionCode}` };
  }
  if (!VALID_ATTENDANCE_STATUSES.has(status)) {
    return { ok: false, error: `Invalid attendance status: ${status}` };
  }
  if (!VALID_CAPTURE_METHODS.has(captureMethod)) {
    return { ok: false, error: `Invalid captureMethod: ${captureMethod}` };
  }

  const student = await db
    .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(studentId, session.tenantId)
    .first();
  if (!student) return { ok: false, error: 'Student not found' };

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
    .bind(
      attId,
      session.tenantId,
      studentId,
      session.userId,
      attendanceDate,
      sessionCode,
      status,
      captureMethod,
      clientMutationId
    )
    .run();

  await recordWalSync(db, session, clientMutationId, 'attendance', studentId, {
    attendanceDate,
    sessionCode,
    status
  });

  return { ok: true, status: 'applied', entityId: attId };
}

async function handleHifzLog(db, session, clientMutationId, payload) {
  const existing = await db
    .prepare('SELECT id FROM hifz_daily_logs WHERE client_mutation_id = ? LIMIT 1')
    .bind(clientMutationId)
    .first();
  if (existing) {
    return { ok: true, status: 'duplicate_ok', entityId: existing.id };
  }

  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  if (!studentId) return { ok: false, error: 'studentId is required' };

  const student = await db
    .prepare(
      `SELECT id, program_track, current_para, current_surah
       FROM students_enrollment
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`
    )
    .bind(studentId, session.tenantId)
    .first();
  if (!student) return { ok: false, error: 'Student not found' };

  const logDate = sanitizeText(payload.logDate || payload.log_date || todayIsoDate(), 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
    return { ok: false, error: 'logDate must be YYYY-MM-DD' };
  }

  const programTrack = sanitizeText(
    payload.programTrack || payload.program_track || student.program_track || 'hifz',
    32
  );
  const paraNo = Math.max(1, Math.min(30, Math.trunc(Number(payload.paraNo ?? payload.para_no ?? student.current_para ?? 1) || 1)));
  const surahName =
    sanitizeText(payload.surahName || payload.surah_name || student.current_surah || 'Al-Mulk (67)', 80) ||
    'Al-Mulk (67)';
  const ayahFrom = Math.max(1, Math.trunc(Number(payload.ayahFrom ?? payload.ayah_from ?? 1) || 1));
  const ayahTo = Math.max(ayahFrom, Math.trunc(Number(payload.ayahTo ?? payload.ayah_to ?? ayahFrom) || ayahFrom));
  const sabaqLines = Math.max(0, Math.min(120, Math.trunc(Number(payload.sabaqLines ?? payload.sabaq_lines ?? 0) || 0)));
  const sabqiPages = Math.max(0, Math.min(40, Number(payload.sabqiPages ?? payload.sabqi_pages ?? 0) || 0));
  const manzilPara = Math.max(1, Math.min(30, Math.trunc(Number(payload.manzilPara ?? payload.manzil_para ?? paraNo) || paraNo)));
  const manzilQuarters = Math.max(0, Math.min(16, Math.trunc(Number(payload.manzilQuarters ?? payload.manzil_quarters ?? 0) || 0)));
  const qualityGrade = Math.max(1, Math.min(5, Math.trunc(Number(payload.qualityGrade ?? payload.quality_grade ?? 4) || 4)));
  const gradeLabel =
    sanitizeText(payload.gradeLabel || payload.grade_label || GRADE_LABELS[qualityGrade] || 'Good', 40) ||
    'Good';
  const listenerRaw = sanitizeText(payload.listenerType || payload.listener_type || 'ustad', 32);
  const listenerType = VALID_LISTENER_TYPES.has(listenerRaw) ? listenerRaw : 'ustad';
  const mistakesCount = Math.max(0, Math.trunc(Number(payload.mistakesCount ?? payload.mistakes_count ?? 0) || 0));
  const notesUr = sanitizeText(payload.notesUr || payload.notes_ur || '', 400);
  const isBackdated = logDate < todayIsoDate() ? 1 : 0;
  const notifyAfterUtc = toIsoUtc(new Date(Date.now() + 5 * 60 * 1000));

  const logId = makeId('hfz');
  await db
    .prepare(
      `INSERT INTO hifz_daily_logs (
         id, tenant_id, student_id, ustad_id, log_date, program_track,
         para_no, surah_name, ayah_from, ayah_to,
         sabaq_lines, sabqi_pages, manzil_para, manzil_quarters,
         quality_grade, grade_label, listener_type, mistakes_count,
         notes_ur, notify_after_utc, is_backdated, log_status, client_mutation_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'grace_pending', ?)`
    )
    .bind(
      logId,
      session.tenantId,
      studentId,
      session.userId,
      logDate,
      programTrack,
      paraNo,
      surahName,
      ayahFrom,
      ayahTo,
      sabaqLines,
      sabqiPages,
      manzilPara,
      manzilQuarters,
      qualityGrade,
      gradeLabel,
      listenerType,
      mistakesCount,
      notesUr,
      notifyAfterUtc,
      isBackdated,
      clientMutationId
    )
    .run();

  // Update FSRS-6 Manzil card for this student's recited Juz quarter
  const juzQuarterCode =
    sanitizeText(payload.juzQuarterCode || payload.juz_quarter_code || '', 16) ||
    `J${String(manzilPara).padStart(2, '0')}-Q1`;

  const existingCard = await db
    .prepare(
      `SELECT * FROM hifz_fsrs_memory
       WHERE tenant_id = ? AND student_id = ? AND juz_quarter_code = ?
       LIMIT 1`
    )
    .bind(session.tenantId, studentId, juzQuarterCode)
    .first();

  const nextFsrs = updateFsrsCard(existingCard, qualityGrade);

  await db
    .prepare(
      `INSERT INTO hifz_fsrs_memory (
         id, tenant_id, student_id, juz_quarter_code,
         stability_days, difficulty_score, retrievability_pct,
         reps_count, lapses_count, next_due_date, last_reviewed_at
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
      session.tenantId,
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

  const cognitiveLoad = checkCognitiveLoad(sabaqLines, sabqiPages, manzilQuarters);

  await recordWalSync(db, session, clientMutationId, 'hifz_log', studentId, {
    logId,
    logDate,
    qualityGrade,
    juzQuarterCode,
    nextDueDate: nextFsrs.next_due_date
  });

  return {
    ok: true,
    status: 'applied',
    entityId: logId,
    fsrs: nextFsrs,
    cognitiveLoad
  };
}

async function handleHostelMuster(db, session, clientMutationId, payload) {
  const studentId = sanitizeText(payload.studentId || payload.student_id || '', 80);
  if (!studentId) return { ok: false, error: 'studentId is required' };

  const presenceState = sanitizeText(payload.presenceState || payload.presence_state || '', 40);
  const beddingStatus = sanitizeText(payload.beddingStatus || payload.bedding_status || '', 40);
  const leaveReturnDue =
    sanitizeText(payload.leaveReturnDue || payload.leave_return_due || '', 40) || null;

  if (presenceState && !VALID_PRESENCE_STATES.has(presenceState)) {
    return { ok: false, error: `Invalid presenceState: ${presenceState}` };
  }
  if (beddingStatus && !VALID_BEDDING_STATUSES.has(beddingStatus)) {
    return { ok: false, error: `Invalid beddingStatus: ${beddingStatus}` };
  }

  const hostelRow = await db
    .prepare(
      `SELECT id, presence_state, bedding_status, leave_return_due
       FROM hostel_rooms_muster
       WHERE tenant_id = ? AND student_id = ?
       LIMIT 1`
    )
    .bind(session.tenantId, studentId)
    .first();

  if (!hostelRow) {
    return { ok: false, error: 'Student Darul Iqamah bed record not found' };
  }

  const nextPresence = presenceState || hostelRow.presence_state;
  const nextBedding = beddingStatus || hostelRow.bedding_status;
  const nextReturnDue = leaveReturnDue !== null ? leaveReturnDue : hostelRow.leave_return_due;
  const updateLaundryStamp = beddingStatus === 'clean_issued';

  if (updateLaundryStamp) {
    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = ?,
             bedding_status = ?,
             leave_return_due = ?,
             last_laundry_at = datetime('now'),
             last_muster_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(nextPresence, nextBedding, nextReturnDue, hostelRow.id, session.tenantId)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = ?,
             bedding_status = ?,
             leave_return_due = ?,
             last_muster_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(nextPresence, nextBedding, nextReturnDue, hostelRow.id, session.tenantId)
      .run();
  }

  await recordWalSync(db, session, clientMutationId, 'hostel_muster', studentId, {
    hostelId: hostelRow.id,
    presenceState: nextPresence,
    beddingStatus: nextBedding
  });

  return { ok: true, status: 'applied', entityId: hostelRow.id };
}

async function handleParentAck(db, session, clientMutationId, payload) {
  const hifzLogId = sanitizeText(payload.hifzLogId || payload.hifz_log_id || '', 80);
  const studentIdInput = sanitizeText(payload.studentId || payload.student_id || '', 80);

  let targetLog = null;
  if (hifzLogId) {
    targetLog = await db
      .prepare(
        `SELECT id, student_id
         FROM hifz_daily_logs
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(hifzLogId, session.tenantId)
      .first();
  } else if (studentIdInput) {
    targetLog = await db
      .prepare(
        `SELECT id, student_id
         FROM hifz_daily_logs
         WHERE student_id = ? AND tenant_id = ? AND log_status != 'undone'
         ORDER BY log_date DESC, created_at DESC
         LIMIT 1`
      )
      .bind(studentIdInput, session.tenantId)
      .first();
  } else {
    return { ok: false, error: 'Either hifzLogId or studentId is required' };
  }

  if (!targetLog) {
    return { ok: false, error: 'Target Hifz log not found' };
  }

  // Enforce strict parent-child ownership boundary when active role is parent
  if (session.activeRole === 'parent') {
    const guardianLink = await db
      .prepare(
        `SELECT id
         FROM guardians_contacts
         WHERE tenant_id = ? AND student_id = ? AND guardian_user_id = ?
         LIMIT 1`
      )
      .bind(session.tenantId, targetLog.student_id, session.userId)
      .first();

    if (!guardianLink) {
      return { ok: false, error: 'Not authorized to acknowledge logs for this student' };
    }
  }

  await db
    .prepare(
      `UPDATE hifz_daily_logs
       SET parent_ack_at = COALESCE(parent_ack_at, datetime('now'))
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(targetLog.id, session.tenantId)
    .run();

  await recordWalSync(db, session, clientMutationId, 'parent_ack', targetLog.student_id, {
    hifzLogId: targetLog.id
  });

  return { ok: true, status: 'applied', entityId: targetLog.id };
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
    return errorResponse(
      'Maximum 100 mutations allowed per sync batch',
      400,
      'BATCH_TOO_LARGE',
      { max: 100, received: mutations.length },
      request,
      env
    );
  }

  const results = [];
  let appliedCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  for (let i = 0; i < mutations.length; i++) {
    const item = mutations[i];
    if (!item || typeof item !== 'object') {
      errorCount++;
      results.push({ index: i, status: 'error', error: 'Invalid mutation object' });
      continue;
    }

    const clientMutationId = sanitizeText(
      item.clientMutationId || item.client_mutation_id || '',
      100
    );
    const type = sanitizeText(item.type || '', 40).toLowerCase();
    const payload = item.payload && typeof item.payload === 'object' ? item.payload : {};

    if (!clientMutationId) {
      errorCount++;
      results.push({ index: i, type, status: 'error', error: 'clientMutationId is required' });
      continue;
    }

    if (!['attendance', 'hifz_log', 'hostel_muster', 'parent_ack'].includes(type)) {
      errorCount++;
      results.push({
        clientMutationId,
        type,
        status: 'error',
        error: `Unsupported mutation type: ${type}`
      });
      continue;
    }

    if (!canPerformType(session.activeRole, type)) {
      errorCount++;
      results.push({
        clientMutationId,
        type,
        status: 'forbidden',
        error: `Active role "${session.activeRole}" cannot sync "${type}" mutations`
      });
      continue;
    }

    // Global WAL idempotency check
    const existingWal = await db
      .prepare('SELECT id FROM sync_whatsapp_outbox WHERE idempotency_key = ? LIMIT 1')
      .bind(`wal:${clientMutationId}`)
      .first();

    if (existingWal) {
      duplicateCount++;
      results.push({
        clientMutationId,
        type,
        status: 'duplicate_ok'
      });
      continue;
    }

    try {
      let outcome;
      if (type === 'attendance') {
        outcome = await handleAttendance(db, session, clientMutationId, payload);
      } else if (type === 'hifz_log') {
        outcome = await handleHifzLog(db, session, clientMutationId, payload);
      } else if (type === 'hostel_muster') {
        outcome = await handleHostelMuster(db, session, clientMutationId, payload);
      } else {
        outcome = await handleParentAck(db, session, clientMutationId, payload);
      }

      if (!outcome.ok) {
        errorCount++;
        results.push({
          clientMutationId,
          type,
          status: 'error',
          error: outcome.error
        });
      } else if (outcome.status === 'duplicate_ok') {
        duplicateCount++;
        results.push({
          clientMutationId,
          type,
          status: 'duplicate_ok',
          entityId: outcome.entityId
        });
      } else {
        appliedCount++;
        results.push({
          clientMutationId,
          type,
          status: 'applied',
          entityId: outcome.entityId,
          ...(outcome.fsrs ? { fsrs: outcome.fsrs } : {}),
          ...(outcome.cognitiveLoad ? { cognitiveLoad: outcome.cognitiveLoad } : {})
        });
      }
    } catch (err) {
      errorCount++;
      results.push({
        clientMutationId,
        type,
        status: 'error',
        error: sanitizeText(err && err.message ? err.message : 'Mutation execution failed', 200)
      });
    }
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
