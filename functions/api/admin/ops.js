/**
 * GET / POST /api/admin/ops
 * Conflict-free Timetable, Blind-Grading Exams, Kutub Khana Circulation,
 * Confidential Fee Muafi, W3C Open Badges v3 Sanads (issue + revoke),
 * 10 Shawwal - 18 Ramadan Rollover (dry-run + commit), and Phase 2 Flags.
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import {
  addDaysIso,
  applyRolloverTransitions,
  buildAnnualReportData,
  computeGradeTier,
  computeRolloverDryRun,
  createVerifiableSanadRecord,
  getAdminWriteRoles,
  isLeadershipFinance,
  isValidIsoDate,
  parseJsonSafe,
  parseMinutesValue,
  randomDigits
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
import { evaluateHanafiZakatRule } from '../../_lib/shariah.js';

const READ_ROLES = Array.from(new Set([...ROLE_GROUPS.ADMIN, ...ROLE_GROUPS.USTAD]));

const VALID_EXAM_MODES = new Set(['monthly_general_review', 'half_yearly_oral_written', 'annual_exam_ramadan', 'nios_board_mock']);
const VALID_BOOK_CONDITIONS = new Set(['new', 'good', 'binding_repair', 'damaged', 'replaced']);
const VALID_CREDENTIAL_TYPES = new Set([
  'sanad_hifz_quran', 'sanad_tajweed', 'nios_progress_card', 'alumni_archive_cert',
  'annual_report_summary', 'voluntary_receipt', 'phase2_alimiyyat_ifta'
]);
const PHASE2_FLAG_ALIASES = {
  alimiyyat_8yr: 'alimiyyat_8yr', alimiyyat: 'alimiyyat_8yr',
  ifta_course: 'ifta_course', ifta: 'ifta_course',
  computer_lab: 'computer_lab', science_lab: 'science_lab',
  banaat_wing: 'banaat_wing', banaat: 'banaat_wing'
};
const DEFAULT_PHASE2_FLAGS = {
  alimiyyat_8yr: false, ifta_course: false, computer_lab: false, science_lab: false, banaat_wing: false
};

async function handleAddTimetableSlot(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const roomCode = sanitizeText(body.roomCode || body.room_code || '', 40);
  const ustadId = sanitizeText(body.ustadId || body.ustad_id || '', 80);
  const subjectLabel = sanitizeText(body.subjectLabel || body.subject_label || '', 120);
  const subjectLabelUr = sanitizeText(body.subjectLabelUr || body.subject_label_ur || '', 120);
  const weekdayNum = Number(body.weekdayNum ?? body.weekday_num);
  const startMin = parseMinutesValue(body.startMin !== undefined ? body.startMin : (body.start_min ?? body.startTime));
  const endMin = parseMinutesValue(body.endMin !== undefined ? body.endMin : (body.end_min ?? body.endTime));
  const autoMuteDnd = body.autoMuteDnd === false || body.auto_mute_dnd === 0 ? 0 : 1;
  const isPhase2 = body.isPhase2 === true || body.is_phase2 === 1 ? 1 : 0;

  if (!roomCode || !ustadId || !subjectLabel) {
    return errorResponse('roomCode, ustadId, and subjectLabel are required', 400, 'MISSING_TIMETABLE_FIELDS', null, request, env);
  }
  if (!Number.isInteger(weekdayNum) || weekdayNum < 0 || weekdayNum > 6) {
    return errorResponse('weekdayNum must be an integer 0..6', 400, 'INVALID_WEEKDAY', null, request, env);
  }
  if (!Number.isInteger(startMin) || !Number.isInteger(endMin) || startMin < 0 || startMin > 1439 || endMin < 1 || endMin > 1440 || endMin <= startMin) {
    return errorResponse('startMin (0..1439) and endMin (1..1440) must be valid with endMin > startMin', 400, 'INVALID_TIME_RANGE', null, request, env);
  }

  const ustadRow = await db
    .prepare('SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(ustadId, tenantId)
    .first();
  if (!ustadRow) return errorResponse('Ustad profile not found', 404, 'USTAD_NOT_FOUND', null, request, env);

  const slotId = makeId('tt');
  try {
    await db
      .prepare(
        `INSERT INTO timetable_slots (
           id, tenant_id, room_code, ustad_id, subject_label, subject_label_ur,
           weekday_num, start_min, end_min, auto_mute_dnd, is_phase2
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(slotId, tenantId, roomCode, ustadId, subjectLabel, subjectLabelUr, weekdayNum, startMin, endMin, autoMuteDnd, isPhase2)
      .run();
  } catch (err) {
    if (String(err?.message || '').includes('TIMETABLE_CLASH')) {
      return jsonResponse({ ok: false, code: 'TIMETABLE_CLASH', error: 'Room or Ustad is already booked during this time window.' }, 409, null, request, env);
    }
    throw err;
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'TIMETABLE_SLOT_ADDED', `timetable:${slotId}`, {
    roomCode, ustadId, weekdayNum, startMin, endMin
  });
  return jsonResponse({ ok: true, slotId, roomCode, ustadId, weekdayNum, startMin, endMin }, 201, null, request, env);
}

async function handleRecordExam(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  const examinerUstadId = sanitizeText(body.examinerUstadId || body.examiner_ustad_id || '', 80) || session.userId;
  const examMode = sanitizeText(body.examMode || body.exam_mode || 'monthly_general_review', 40).toLowerCase();
  const hijriMonth = sanitizeText(body.hijriMonth || body.hijri_month || 'Shawwal 1447', 48) || 'Shawwal 1447';
  const subjectTitle = sanitizeText(body.subjectTitle || body.subject_title || 'Hifz & Tajweed', 120) || 'Hifz & Tajweed';
  const marksObtained = Number(body.marksObtained ?? body.marks_obtained);
  const maxMarks = Number(body.maxMarks ?? body.max_marks ?? 100);
  const seniorUstadNotes = sanitizeText(body.seniorUstadNotes || body.senior_ustad_notes || body.notes || '', 400);

  if (!studentId) return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
  if (!VALID_EXAM_MODES.has(examMode)) return errorResponse('Invalid examMode', 400, 'INVALID_EXAM_MODE', null, request, env);
  if (!Number.isFinite(maxMarks) || maxMarks < 1 || maxMarks > 1000) {
    return errorResponse('maxMarks must be a finite number between 1 and 1000', 400, 'INVALID_MAX_MARKS', null, request, env);
  }
  if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
    return errorResponse('marksObtained must be between 0 and maxMarks', 400, 'INVALID_MARKS', null, request, env);
  }

  const [stu, examiner, prevStats] = await Promise.all([
    db.prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1').bind(studentId, tenantId).first(),
    db.prepare('SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1').bind(examinerUstadId, tenantId).first(),
    db
      .prepare('SELECT COUNT(*) AS cnt, AVG((marks_obtained * 100.0) / max_marks) AS avg_pct FROM exams_blind_grading WHERE tenant_id = ? AND student_id = ?')
      .bind(tenantId, studentId)
      .first()
  ]);

  if (!stu) return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
  if (!examiner) return errorResponse('Examiner Ustad profile not found', 404, 'EXAMINER_NOT_FOUND', { examinerUstadId }, request, env);

  const pct = (marksObtained / maxMarks) * 100;
  const gradeTier = computeGradeTier(pct);
  const anomalyFlag = Number(prevStats?.cnt || 0) > 0 && Math.abs(pct - Number(prevStats?.avg_pct || 0)) > 25 ? 1 : 0;
  const secretRollCode = sanitizeText(body.secretRollCode || body.secret_roll_code || '', 40) || `MQWS-BLD-${randomDigits(4)}`;
  const examId = makeId('exm');

  await db
    .prepare(
      `INSERT INTO exams_blind_grading (
         id, tenant_id, secret_roll_code, student_id, examiner_ustad_id,
         exam_mode, hijri_month, subject_title, marks_obtained, max_marks,
         grade_tier, senior_ustad_notes, anomaly_flag
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(examId, tenantId, secretRollCode, studentId, examinerUstadId, examMode, hijriMonth, subjectTitle, marksObtained, maxMarks, gradeTier, seniorUstadNotes, anomalyFlag)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'EXAM_RECORDED', `exam:${examId}`, {
    studentId, examMode, pct: Math.round(pct * 10) / 10, gradeTier, anomalyFlag
  });
  return jsonResponse({ ok: true, examId, secretRollCode, percentage: Math.round(pct * 10) / 10, gradeTier, anomalyFlag: Boolean(anomalyFlag) }, 201, null, request, env);
}

async function handleLibraryCheckout(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const bookId = sanitizeText(body.bookId || body.book_id || '', 80);
  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  const dueDate = sanitizeText(body.dueDate || body.due_date || '', 20) || addDaysIso(todayIsoDate(), 14);

  if (!bookId || !studentId) return errorResponse('bookId and studentId are required', 400, 'MISSING_LIBRARY_FIELDS', null, request, env);
  if (!isValidIsoDate(dueDate)) return errorResponse('dueDate must be a valid YYYY-MM-DD date', 400, 'INVALID_DUE_DATE', null, request, env);

  const [book, student] = await Promise.all([
    db.prepare('SELECT id, issued_to_student_id, kitab_title_en FROM kutub_khana_books WHERE id = ? AND tenant_id = ? LIMIT 1').bind(bookId, tenantId).first(),
    db.prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1').bind(studentId, tenantId).first()
  ]);

  if (!book) return errorResponse('Book not found in Kutub Khana', 404, 'BOOK_NOT_FOUND', null, request, env);
  if (!student) return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
  if (book.issued_to_student_id) {
    return errorResponse('This book is already checked out to another student', 409, 'BOOK_ALREADY_ISSUED', { bookId, issuedTo: book.issued_to_student_id }, request, env);
  }

  await db
    .prepare('UPDATE kutub_khana_books SET issued_to_student_id = ?, due_date = ? WHERE id = ? AND tenant_id = ?')
    .bind(studentId, dueDate, bookId, tenantId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'LIBRARY_CHECKOUT', `book:${bookId}`, {
    studentId, dueDate, title: book.kitab_title_en
  });
  return jsonResponse({ ok: true, bookId, studentId, dueDate }, 200, null, request, env);
}

async function handleLibraryReturn(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const bookId = sanitizeText(body.bookId || body.book_id || '', 80);
  const conditionGrade = sanitizeText(body.conditionGrade || body.condition_grade || '', 24).toLowerCase();

  if (!bookId) return errorResponse('bookId is required', 400, 'MISSING_BOOK_ID', null, request, env);
  if (conditionGrade && !VALID_BOOK_CONDITIONS.has(conditionGrade)) {
    return errorResponse('Invalid conditionGrade', 400, 'INVALID_CONDITION', null, request, env);
  }

  const book = await db
    .prepare('SELECT id, issued_to_student_id FROM kutub_khana_books WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(bookId, tenantId)
    .first();
  if (!book) return errorResponse('Book not found in Kutub Khana', 404, 'BOOK_NOT_FOUND', null, request, env);

  await db
    .prepare(
      `UPDATE kutub_khana_books
       SET issued_to_student_id = NULL,
           due_date = NULL,
           condition_grade = COALESCE(?, condition_grade)
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(conditionGrade || null, bookId, tenantId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'LIBRARY_RETURN', `book:${bookId}`, {
    previousBorrower: book.issued_to_student_id,
    conditionGrade: conditionGrade || null
  });
  return jsonResponse({ ok: true, bookId }, 200, null, request, env);
}

async function handleReviewMuafi(request, env, db, session, body) {
  if (!isLeadershipFinance(session.activeRole)) {
    return errorResponse(
      'Confidential Fee Muafi requests can only be reviewed by Shariah Lead or Finance Admin',
      403,
      'FORBIDDEN_ROLE',
      { activeRole: session.activeRole, allowedRoles: ROLE_GROUPS.LEADERSHIP_FINANCE },
      request,
      env
    );
  }

  const tenantId = session.tenantId;
  const requestId = sanitizeText(body.requestId || body.request_id || body.id || '', 80);
  const decision = sanitizeText(body.decision || body.status || '', 24).toLowerCase();
  const fundingSource = sanitizeText(body.fundingSource || body.funding_source || 'lillah_waiver', 32).toLowerCase();
  const reviewNote = sanitizeText(body.reviewNote || body.review_note || '', 400);

  if (!requestId) return errorResponse('requestId is required', 400, 'MISSING_REQUEST_ID', null, request, env);
  if (decision !== 'approved' && decision !== 'declined') {
    return errorResponse('decision must be approved or declined', 400, 'INVALID_DECISION', null, request, env);
  }

  const reqRow = await db
    .prepare(
      `SELECT m.*, s.full_name_en, s.is_sayyid_hashimi
       FROM fee_muafi_requests m
       INNER JOIN students_enrollment s ON s.id = m.student_id
       WHERE m.id = ? AND m.tenant_id = ? LIMIT 1`
    )
    .bind(requestId, tenantId)
    .first();

  if (!reqRow) return errorResponse('Fee Muafi request not found', 404, 'MUAFI_NOT_FOUND', null, request, env);
  if (reqRow.status !== 'pending') {
    return errorResponse('This Fee Muafi request has already been reviewed', 409, 'ALREADY_REVIEWED', { requestId, status: reqRow.status }, request, env);
  }

  let resolvedFundingSource = null;
  if (decision === 'approved') {
    if (fundingSource !== 'zakat_tamleek' && fundingSource !== 'lillah_waiver') {
      return errorResponse('fundingSource must be zakat_tamleek or lillah_waiver', 400, 'INVALID_FUNDING_SOURCE', null, request, env);
    }
    if (fundingSource === 'zakat_tamleek' && Number(reqRow.is_sayyid_hashimi) === 1) {
      const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', isSayyid: true });
      return jsonResponse(
        { ok: false, code: 'SHARIAH_BLOCK_SAYYID', error: verdict.reasonEn, shariahNoteUr: verdict.reasonUr, recommendedFundingSource: 'lillah_waiver' },
        422,
        null,
        request,
        env
      );
    }
    resolvedFundingSource = fundingSource;
  }

  await db
    .prepare(
      `UPDATE fee_muafi_requests
       SET status = ?, funding_source = ?, reviewed_by = ?, review_note = ?, updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ? AND status = 'pending'`
    )
    .bind(decision, resolvedFundingSource, session.userId, reviewNote, requestId, tenantId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'MUAFI_REVIEWED', `muafi:${requestId}`, {
    decision, fundingSource: resolvedFundingSource
  });
  return jsonResponse({ ok: true, requestId, status: decision, fundingSource: resolvedFundingSource }, 200, null, request, env);
}

async function handleIssueSanad(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const studentId = sanitizeText(body.studentId || body.student_id || '', 80) || null;
  const credentialType = sanitizeText(body.credentialType || body.credential_type || 'sanad_hifz_quran', 40).toLowerCase();
  const notes = sanitizeText(body.notes || '', 300);

  if (!VALID_CREDENTIAL_TYPES.has(credentialType)) {
    return errorResponse('Invalid credentialType', 400, 'INVALID_CREDENTIAL_TYPE', null, request, env);
  }

  let student = null;
  if (studentId) {
    student = await db
      .prepare(
        `SELECT id, gr_number, full_name_en, full_name_ur, program_track, memorized_paras, nios_class, graduation_year
         FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1`
      )
      .bind(studentId, tenantId)
      .first();
    if (!student) return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
  }

  const holderNameEn = sanitizeText(body.holderNameEn || body.holder_name_en || '', 140) || student?.full_name_en || '';
  const holderNameUr = sanitizeText(body.holderNameUr || body.holder_name_ur || '', 140) || student?.full_name_ur || holderNameEn;
  if (!holderNameEn) {
    return errorResponse('holderNameEn or a valid studentId is required', 400, 'MISSING_HOLDER', null, request, env);
  }

  const result = await createVerifiableSanadRecord(db, session, { student, holderNameEn, holderNameUr, credentialType, notes });
  return jsonResponse({ ok: true, ...result }, 201, null, request, env);
}

async function handleRevokeSanad(request, env, db, session, body) {
  if (!isLeadershipFinance(session.activeRole)) {
    return errorResponse('Only Shariah Lead or Finance Admin can revoke issued Sanads or receipts', 403, 'FORBIDDEN_ROLE', null, request, env);
  }

  const tenantId = session.tenantId;
  const sanadId = sanitizeText(body.sanadId || body.sanad_id || body.id || '', 80);
  const serialNo = sanitizeText(body.serialNo || body.serial_no || '', 80);
  const revokedReason = sanitizeText(body.revokedReason || body.revoked_reason || body.reason || '', 300);

  if (!sanadId && !serialNo) {
    return errorResponse('sanadId or serialNo is required', 400, 'MISSING_SANAD_ID', null, request, env);
  }
  if (revokedReason.length < 3) {
    return errorResponse('revokedReason is required (at least 3 characters)', 400, 'MISSING_REASON', null, request, env);
  }

  const existing = sanadId
    ? await db.prepare('SELECT id, serial_no, status FROM sanads_certificates WHERE id = ? AND tenant_id = ? LIMIT 1').bind(sanadId, tenantId).first()
    : await db.prepare('SELECT id, serial_no, status FROM sanads_certificates WHERE serial_no = ? AND tenant_id = ? LIMIT 1').bind(serialNo, tenantId).first();

  if (!existing) return errorResponse('Sanad or certificate not found', 404, 'SANAD_NOT_FOUND', null, request, env);
  if (existing.status === 'revoked') {
    return errorResponse('This Sanad has already been revoked', 409, 'ALREADY_REVOKED', { serialNo: existing.serial_no }, request, env);
  }

  await db
    .prepare("UPDATE sanads_certificates SET status = 'revoked', revoked_reason = ? WHERE id = ? AND tenant_id = ?")
    .bind(revokedReason, existing.id, tenantId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'SANAD_REVOKED', `sanad:${existing.serial_no}`, {
    sanadId: existing.id, revokedReason
  });
  return jsonResponse({ ok: true, sanadId: existing.id, serialNo: existing.serial_no, status: 'revoked', revokedReason }, 200, null, request, env);
}

async function handleRolloverDryRun(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const fromHijriYear = sanitizeText(body.fromHijriYear || body.from_hijri_year || '1447-1448', 32) || '1447-1448';
  const toHijriYear = sanitizeText(body.toHijriYear || body.to_hijri_year || '1448-1449', 32) || '1448-1449';

  const calc = await computeRolloverDryRun(db, tenantId, fromHijriYear, toHijriYear);
  const rolloverId = makeId('roll');

  await db
    .prepare(
      `INSERT INTO academic_year_rollover (
         id, tenant_id, from_hijri_year, to_hijri_year,
         students_promoted, alumni_graduated, clearance_blocked,
         summary_json, run_status, executed_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'dry_run', ?)`
    )
    .bind(rolloverId, tenantId, fromHijriYear, toHijriYear, calc.studentsPromoted, calc.alumniGraduated, calc.clearanceBlocked, JSON.stringify(calc.summary), session.userId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ACADEMIC_ROLLOVER_DRY_RUN', `rollover:${rolloverId}`, {
    fromHijriYear, toHijriYear, studentsPromoted: calc.studentsPromoted, alumniGraduated: calc.alumniGraduated, clearanceBlocked: calc.clearanceBlocked
  });

  return jsonResponse(
    {
      ok: true,
      rolloverId,
      runStatus: 'dry_run',
      studentsPromoted: calc.studentsPromoted,
      alumniGraduated: calc.alumniGraduated,
      clearanceBlocked: calc.clearanceBlocked,
      beddingPendingCount: calc.beddingPendingCount,
      summary: calc.summary
    },
    201,
    null,
    request,
    env
  );
}

async function handleCommitRollover(request, env, db, session, body) {
  if (!isLeadershipFinance(session.activeRole)) {
    return errorResponse('Only Shariah Lead or Finance Admin can commit an Academic Year Rollover', 403, 'FORBIDDEN_ROLE', null, request, env);
  }

  const tenantId = session.tenantId;
  const rolloverIdInput = sanitizeText(body.rolloverId || body.rollover_id || '', 80);
  let fromHijriYear = sanitizeText(body.fromHijriYear || body.from_hijri_year || '1447-1448', 32) || '1447-1448';
  let toHijriYear = sanitizeText(body.toHijriYear || body.to_hijri_year || '1448-1449', 32) || '1448-1449';

  let existingRollover = null;
  if (rolloverIdInput) {
    existingRollover = await db
      .prepare('SELECT id, from_hijri_year, to_hijri_year, run_status FROM academic_year_rollover WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(rolloverIdInput, tenantId)
      .first();
    if (!existingRollover) return errorResponse('Rollover dry-run record not found', 404, 'ROLLOVER_NOT_FOUND', null, request, env);
    if (existingRollover.run_status === 'committed') {
      return errorResponse('This academic rollover has already been committed', 409, 'ALREADY_COMMITTED', { rolloverId: rolloverIdInput }, request, env);
    }
    fromHijriYear = existingRollover.from_hijri_year;
    toHijriYear = existingRollover.to_hijri_year;
  }

  const calc = await computeRolloverDryRun(db, tenantId, fromHijriYear, toHijriYear);
  if (calc.clearanceBlocked > 0) {
    return errorResponse(
      `Cannot commit rollover while ${calc.clearanceBlocked} student(s) still hold unreturned Kutub Khana books.`,
      409,
      'CLEARANCE_BLOCKED',
      { clearanceBlocked: calc.clearanceBlocked, blockedBooks: calc.summary.blockedBooks },
      request,
      env
    );
  }

  await applyRolloverTransitions(db, tenantId, fromHijriYear, calc.promotingIds, calc.graduatingIds);

  const finalRolloverId = existingRollover ? existingRollover.id : makeId('roll');
  if (existingRollover) {
    await db
      .prepare(
        `UPDATE academic_year_rollover
         SET students_promoted = ?, alumni_graduated = ?, clearance_blocked = 0,
             summary_json = ?, run_status = 'committed', executed_by = ?, executed_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(calc.studentsPromoted, calc.alumniGraduated, JSON.stringify(calc.summary), session.userId, finalRolloverId, tenantId)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO academic_year_rollover (
           id, tenant_id, from_hijri_year, to_hijri_year,
           students_promoted, alumni_graduated, clearance_blocked,
           summary_json, run_status, executed_by
         ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'committed', ?)`
      )
      .bind(finalRolloverId, tenantId, fromHijriYear, toHijriYear, calc.studentsPromoted, calc.alumniGraduated, JSON.stringify(calc.summary), session.userId)
      .run();
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ACADEMIC_ROLLOVER_COMMITTED', `rollover:${finalRolloverId}`, {
    fromHijriYear, toHijriYear, studentsPromoted: calc.studentsPromoted, alumniGraduated: calc.alumniGraduated
  });
  return jsonResponse(
    {
      ok: true,
      rolloverId: finalRolloverId,
      runStatus: 'committed',
      studentsPromoted: calc.studentsPromoted,
      alumniGraduated: calc.alumniGraduated,
      clearanceBlocked: 0,
      summary: calc.summary
    },
    200,
    null,
    request,
    env
  );
}

async function handleTogglePhase2Flag(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const rawKey = sanitizeText(body.flagKey || body.flag_key || body.flag || '', 40).toLowerCase();
  const canonicalKey = PHASE2_FLAG_ALIASES[rawKey];
  if (!canonicalKey) {
    return errorResponse('flagKey must be one of: alimiyyat_8yr, ifta_course, computer_lab, science_lab, banaat_wing', 400, 'INVALID_PHASE2_FLAG', null, request, env);
  }

  const branch = await db.prepare('SELECT phase2_flags_json FROM tenants_branches WHERE id = ? LIMIT 1').bind(tenantId).first();
  const flags = { ...DEFAULT_PHASE2_FLAGS, ...parseJsonSafe(branch?.phase2_flags_json, {}) };
  const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : typeof body.value === 'boolean' ? body.value : !Boolean(flags[canonicalKey]);
  flags[canonicalKey] = nextEnabled;

  await db.prepare('UPDATE tenants_branches SET phase2_flags_json = ? WHERE id = ?').bind(JSON.stringify(flags), tenantId).run();
  await logAudit(db, tenantId, session.userId, session.activeRole, 'PHASE2_FLAG_TOGGLED', `tenants_branches:${tenantId}`, {
    flagKey: canonicalKey, enabled: nextEnabled
  });
  return jsonResponse({ ok: true, flagKey: canonicalKey, enabled: nextEnabled, phase2Flags: flags }, 200, null, request, env);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

async function fetchOpsDashboardRows(db, tenantId, canViewFinance) {
  return Promise.all([
    db
      .prepare(
        `SELECT t.*, u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur, u.staff_code AS ustad_staff_code
         FROM timetable_slots t LEFT JOIN users_staff_profiles u ON u.id = t.ustad_id
         WHERE t.tenant_id = ? ORDER BY t.weekday_num ASC, t.start_min ASC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT e.*, s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
                u.full_name_en AS examiner_name_en, u.full_name_ur AS examiner_name_ur
         FROM exams_blind_grading e
         INNER JOIN students_enrollment s ON s.id = e.student_id
         LEFT JOIN users_staff_profiles u ON u.id = e.examiner_ustad_id
         WHERE e.tenant_id = ? ORDER BY e.recorded_at DESC LIMIT 60`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT k.*, s.gr_number AS borrower_gr_number, s.full_name_en AS borrower_name_en, s.full_name_ur AS borrower_name_ur
         FROM kutub_khana_books k LEFT JOIN students_enrollment s ON s.id = k.issued_to_student_id
         WHERE k.tenant_id = ? ORDER BY k.language_shelf ASC, k.barcode_acc_no ASC`
      )
      .bind(tenantId)
      .all(),
    canViewFinance
      ? db
          .prepare(
            `SELECT m.*, s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
                    s.is_sayyid_hashimi, r.full_name_en AS reviewer_name_en
             FROM fee_muafi_requests m
             INNER JOIN students_enrollment s ON s.id = m.student_id
             LEFT JOIN users_staff_profiles r ON r.id = m.reviewed_by
             WHERE m.tenant_id = ? ORDER BY CASE m.status WHEN 'pending' THEN 1 ELSE 2 END, m.created_at DESC`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null),
    db
      .prepare(
        `SELECT r.*, u.full_name_en AS executed_by_name_en
         FROM academic_year_rollover r LEFT JOIN users_staff_profiles u ON u.id = r.executed_by
         WHERE r.tenant_id = ? ORDER BY r.executed_at DESC LIMIT 20`
      )
      .bind(tenantId)
      .all(),
    canViewFinance
      ? db
          .prepare(
            `SELECT o.*, s.full_name_en AS student_name_en, s.gr_number
             FROM sync_whatsapp_outbox o LEFT JOIN students_enrollment s ON s.id = o.student_id
             WHERE o.tenant_id = ? ORDER BY o.created_at DESC LIMIT 40`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null),
    canViewFinance
      ? db.prepare('SELECT * FROM sanads_certificates WHERE tenant_id = ? ORDER BY issued_at DESC LIMIT 30').bind(tenantId).all()
      : Promise.resolve(null),
    db.prepare('SELECT phase2_flags_json FROM tenants_branches WHERE id = ? LIMIT 1').bind(tenantId).first(),
    db
      .prepare("SELECT id, staff_code, full_name_en, full_name_ur, role_code, title_en FROM users_staff_profiles WHERE tenant_id = ? AND is_active = 1 AND role_code != 'parent' ORDER BY staff_code ASC")
      .bind(tenantId)
      .all(),
    buildAnnualReportData(db, tenantId, canViewFinance)
  ]);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, READ_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const canViewFinance = isLeadershipFinance(session.activeRole);
  const [timetableRes, examsRes, libraryRes, muafiRes, rolloversRes, outboxRes, sanadsRes, branchRow, ustadsRes, annualReport] =
    await fetchOpsDashboardRows(db, session.tenantId, canViewFinance);

  return jsonResponse(
    {
      ok: true,
      timetable: timetableRes?.results || [],
      exams: examsRes?.results || [],
      library: libraryRes?.results || [],
      muafiRequests: canViewFinance ? muafiRes?.results || [] : [],
      muafiRestricted: !canViewFinance,
      financeRestricted: !canViewFinance,
      rollovers: (rolloversRes?.results || []).map((r) => ({ ...r, summary: parseJsonSafe(r.summary_json, {}) })),
      outbox: canViewFinance ? outboxRes?.results || [] : [],
      sanads: canViewFinance ? sanadsRes?.results || [] : [],
      phase2Flags: { ...DEFAULT_PHASE2_FLAGS, ...parseJsonSafe(branchRow?.phase2_flags_json, {}) },
      annualReport,
      ustads: ustadsRes?.results || []
    },
    200,
    null,
    request,
    env
  );
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, getAdminWriteRoles(), true);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'add_timetable_slot') return handleAddTimetableSlot(request, env, auth.db, auth.session, body);
  if (action === 'record_exam') return handleRecordExam(request, env, auth.db, auth.session, body);
  if (action === 'library_checkout') return handleLibraryCheckout(request, env, auth.db, auth.session, body);
  if (action === 'library_return') return handleLibraryReturn(request, env, auth.db, auth.session, body);
  if (action === 'review_muafi') return handleReviewMuafi(request, env, auth.db, auth.session, body);
  if (action === 'issue_sanad') return handleIssueSanad(request, env, auth.db, auth.session, body);
  if (action === 'revoke_sanad') return handleRevokeSanad(request, env, auth.db, auth.session, body);
  if (action === 'rollover_dry_run') return handleRolloverDryRun(request, env, auth.db, auth.session, body);
  if (action === 'commit_rollover') return handleCommitRollover(request, env, auth.db, auth.session, body);
  if (action === 'toggle_phase2_flag') return handleTogglePhase2Flag(request, env, auth.db, auth.session, body);

  return errorResponse(
    'Unsupported action. Use add_timetable_slot, record_exam, library_checkout, library_return, review_muafi, issue_sanad, revoke_sanad, rollover_dry_run, commit_rollover, or toggle_phase2_flag.',
    400,
    'INVALID_ACTION',
    null,
    request,
    env
  );
}
