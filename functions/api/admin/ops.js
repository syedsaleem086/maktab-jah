/**
 * GET / POST /api/admin/ops
 * Conflict-free Timetable (SQLite clash trigger), Blind-Grading Exams & Anomaly Check,
 * Kutub Khana Library Circulation, Confidential Fee Muafi (Leadership/Finance only),
 * W3C Open Badges v3 Sanads, 10 Shawwal - 18 Ramadan Rollover Dry-Run, and Phase 2 Flags.
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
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
import { evaluateHanafiZakatRule, signVerifiablePayload } from '../../_lib/shariah.js';

const READ_ROLES = Array.from(new Set([...ROLE_GROUPS.ADMIN, ...ROLE_GROUPS.USTAD]));

const VALID_EXAM_MODES = new Set([
  'monthly_general_review',
  'half_yearly_oral_written',
  'annual_exam_ramadan',
  'nios_board_mock'
]);

const VALID_BOOK_CONDITIONS = new Set(['new', 'good', 'binding_repair', 'damaged', 'replaced']);

const VALID_CREDENTIAL_TYPES = new Set([
  'sanad_hifz_quran',
  'sanad_tajweed',
  'nios_progress_card',
  'alumni_archive_cert',
  'annual_report_summary',
  'voluntary_receipt',
  'phase2_alimiyyat_ifta'
]);

const PHASE2_FLAG_ALIASES = {
  alimiyyat_8yr: 'alimiyyat_8yr',
  alimiyyat: 'alimiyyat_8yr',
  ifta_course: 'ifta_course',
  ifta: 'ifta_course',
  computer_lab: 'computer_lab',
  science_lab: 'science_lab',
  banaat_wing: 'banaat_wing',
  banaat: 'banaat_wing'
};

const DEFAULT_PHASE2_FLAGS = {
  alimiyyat_8yr: false,
  ifta_course: false,
  computer_lab: false,
  science_lab: false,
  banaat_wing: false
};

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseMinutesValue(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
      const [h, m] = trimmed.split(':').map(Number);
      if (h >= 0 && h <= 24 && m >= 0 && m <= 59) return h * 60 + m;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) return Math.trunc(num);
  }
  return NaN;
}

function addDaysIso(baseIso, days) {
  const base = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return baseIso;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function computeGradeTier(pct) {
  if (pct >= 90) return 'Mumtaz';
  if (pct >= 80) return 'Jayyid Jiddan';
  if (pct >= 65) return 'Jayyid';
  return 'Needs Review';
}

function shortCredentialTag(credentialType) {
  const map = {
    sanad_hifz_quran: 'HIFZ',
    sanad_tajweed: 'TAJW',
    nios_progress_card: 'NIOS',
    alumni_archive_cert: 'ALUM',
    annual_report_summary: 'RPT',
    voluntary_receipt: 'RCPT',
    phase2_alimiyyat_ifta: 'ALIM'
  };
  return map[credentialType] || 'CERT';
}

function randomFourDigits() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(1000 + (buf[0] % 9000));
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, READ_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;
  const isLeadershipFinance = ROLE_GROUPS.LEADERSHIP_FINANCE.includes(session.activeRole);

  const [
    timetableRes,
    examsRes,
    libraryRes,
    muafiRes,
    rolloversRes,
    outboxRes,
    sanadsRes,
    branchRow,
    ustadsRes,
    studentStatsRes,
    examStatsRow,
    financeZakatRow,
    financeSadaqahRow,
    matbakhCountRow
  ] = await Promise.all([
    db
      .prepare(
        `SELECT
           t.*,
           u.full_name_en AS ustad_name_en,
           u.full_name_ur AS ustad_name_ur,
           u.staff_code AS ustad_staff_code
         FROM timetable_slots t
         LEFT JOIN users_staff_profiles u ON u.id = t.ustad_id
         WHERE t.tenant_id = ?
         ORDER BY t.weekday_num ASC, t.start_min ASC`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           e.*,
           s.gr_number,
           s.full_name_en AS student_name_en,
           s.full_name_ur AS student_name_ur,
           u.full_name_en AS examiner_name_en,
           u.full_name_ur AS examiner_name_ur
         FROM exams_blind_grading e
         INNER JOIN students_enrollment s ON s.id = e.student_id
         LEFT JOIN users_staff_profiles u ON u.id = e.examiner_ustad_id
         WHERE e.tenant_id = ?
         ORDER BY e.recorded_at DESC
         LIMIT 60`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           k.*,
           s.gr_number AS borrower_gr_number,
           s.full_name_en AS borrower_name_en,
           s.full_name_ur AS borrower_name_ur
         FROM kutub_khana_books k
         LEFT JOIN students_enrollment s ON s.id = k.issued_to_student_id
         WHERE k.tenant_id = ?
         ORDER BY k.language_shelf ASC, k.barcode_acc_no ASC`
      )
      .bind(tenantId)
      .all(),

    isLeadershipFinance
      ? db
          .prepare(
            `SELECT
               m.*,
               s.gr_number,
               s.full_name_en AS student_name_en,
               s.full_name_ur AS student_name_ur,
               s.is_sayyid_hashimi,
               r.full_name_en AS reviewer_name_en
             FROM fee_muafi_requests m
             INNER JOIN students_enrollment s ON s.id = m.student_id
             LEFT JOIN users_staff_profiles r ON r.id = m.reviewed_by
             WHERE m.tenant_id = ?
             ORDER BY CASE m.status WHEN 'pending' THEN 1 ELSE 2 END, m.created_at DESC`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null),

    db
      .prepare(
        `SELECT
           r.*,
           u.full_name_en AS executed_by_name_en
         FROM academic_year_rollover r
         LEFT JOIN users_staff_profiles u ON u.id = r.executed_by
         WHERE r.tenant_id = ?
         ORDER BY r.executed_at DESC
         LIMIT 20`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           o.*,
           s.full_name_en AS student_name_en,
           s.gr_number
         FROM sync_whatsapp_outbox o
         LEFT JOIN students_enrollment s ON s.id = o.student_id
         WHERE o.tenant_id = ?
         ORDER BY o.created_at DESC
         LIMIT 40`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT *
         FROM sanads_certificates
         WHERE tenant_id = ?
         ORDER BY issued_at DESC
         LIMIT 30`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT founded_year, academic_calendar, phase2_flags_json, name_en, name_ur
         FROM tenants_branches
         WHERE id = ?
         LIMIT 1`
      )
      .bind(tenantId)
      .first(),

    db
      .prepare(
        `SELECT id, staff_code, full_name_en, full_name_ur, role_code, title_en
         FROM users_staff_profiles
         WHERE tenant_id = ? AND is_active = 1 AND role_code != 'parent'
         ORDER BY staff_code ASC`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT status, program_track, COUNT(*) AS cnt
         FROM students_enrollment
         WHERE tenant_id = ?
         GROUP BY status, program_track`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           COUNT(*) AS total_exams,
           COALESCE(AVG((marks_obtained * 100.0) / max_marks), 0) AS avg_pct,
           COALESCE(SUM(CASE WHEN grade_tier = 'Mumtaz' THEN 1 ELSE 0 END), 0) AS mumtaz_count,
           COALESCE(SUM(CASE WHEN anomaly_flag = 1 THEN 1 ELSE 0 END), 0) AS anomaly_count
         FROM exams_blind_grading
         WHERE tenant_id = ?`
      )
      .bind(tenantId)
      .first(),

    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0) AS zakat_in,
           COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS zakat_out
         FROM zakat_tamleek_firewall
         WHERE tenant_id = ?`
      )
      .bind(tenantId)
      .first(),

    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_B_LILLAH' THEN amount_minor ELSE 0 END), 0) AS lillah_total,
           COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_C_WAQF' THEN amount_minor ELSE 0 END), 0) AS waqf_total
         FROM sadaqah_waqf_funds
         WHERE tenant_id = ?`
      )
      .bind(tenantId)
      .first(),

    db
      .prepare('SELECT COUNT(*) AS cnt FROM matbakh_kitchen_stock WHERE tenant_id = ?')
      .bind(tenantId)
      .first()
  ]);

  const phase2Flags = {
    ...DEFAULT_PHASE2_FLAGS,
    ...parseJsonSafe(branchRow?.phase2_flags_json, {})
  };

  const libraryRows = libraryRes?.results || [];
  const libraryIssuedCount = libraryRows.filter((b) => Boolean(b.issued_to_student_id)).length;

  let activeStudents = 0;
  let alumniCount = 0;
  const byTrack = { hifz: 0, nazirah_qaida: 0, tajweed: 0 };
  for (const r of studentStatsRes?.results || []) {
    const cnt = Number(r.cnt || 0);
    if (r.status === 'active') {
      activeStudents += cnt;
      if (r.program_track === 'hifz') byTrack.hifz = cnt;
      else if (r.program_track === 'nazirah_qaida') byTrack.nazirah_qaida = cnt;
      else if (r.program_track === 'tajweed') byTrack.tajweed = cnt;
    } else if (r.status === 'alumni') {
      alumniCount += cnt;
    }
  }

  const sanads = sanadsRes?.results || [];
  const rollovers = (rolloversRes?.results || []).map((r) => ({
    ...r,
    summary: parseJsonSafe(r.summary_json, {})
  }));

  const annualReport = {
    institutionNameEn: branchRow?.name_en || 'Madrasa Markazul Quran Was Sunnah',
    institutionNameUr: branchRow?.name_ur || 'مدرسہ مرکزالقرآن والسنہ',
    foundedYear: Number(branchRow?.founded_year || 2013),
    academicCalendar: branchRow?.academic_calendar || '10 Shawwal - 18 Ramadan',
    activeStudents,
    alumniCount,
    byTrack,
    examsRecorded: Number(examStatsRow?.total_exams || 0),
    averageExamPct: Math.round(Number(examStatsRow?.avg_pct || 0) * 10) / 10,
    mumtazCount: Number(examStatsRow?.mumtaz_count || 0),
    anomalyCount: Number(examStatsRow?.anomaly_count || 0),
    libraryTotalBooks: libraryRows.length,
    libraryIssuedBooks: libraryIssuedCount,
    sanadsIssuedCount: sanads.length,
    zakatReceivedInr: Math.round(Number(financeZakatRow?.zakat_in || 0)) / 100,
    zakatDisbursedInr: Math.round(Number(financeZakatRow?.zakat_out || 0)) / 100,
    lillahTotalInr: Math.round(Number(financeSadaqahRow?.lillah_total || 0)) / 100,
    waqfTotalInr: Math.round(Number(financeSadaqahRow?.waqf_total || 0)) / 100,
    matbakhLogsCount: Number(matbakhCountRow?.cnt || 0),
    generatedAt: toIsoUtc()
  };

  return jsonResponse(
    {
      ok: true,
      timetable: timetableRes?.results || [],
      exams: examsRes?.results || [],
      library: libraryRows,
      muafiRequests: isLeadershipFinance ? muafiRes?.results || [] : [],
      muafiRestricted: !isLeadershipFinance,
      rollovers,
      outbox: outboxRes?.results || [],
      sanads,
      phase2Flags,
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
  const auth = await requireAuth(request, env, ROLE_GROUPS.ADMIN, true);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'add_timetable_slot') {
    const roomCode = sanitizeText(body.roomCode || body.room_code || '', 40);
    const ustadId = sanitizeText(body.ustadId || body.ustad_id || '', 80);
    const subjectLabel = sanitizeText(body.subjectLabel || body.subject_label || '', 120);
    const subjectLabelUr = sanitizeText(
      body.subjectLabelUr || body.subject_label_ur || '',
      120
    );
    const weekdayNum = Number(body.weekdayNum ?? body.weekday_num);
    const startMin = parseMinutesValue(
      body.startMin !== undefined ? body.startMin : (body.start_min ?? body.startTime)
    );
    const endMin = parseMinutesValue(
      body.endMin !== undefined ? body.endMin : (body.end_min ?? body.endTime)
    );
    const autoMuteDnd = body.autoMuteDnd === false || body.auto_mute_dnd === 0 ? 0 : 1;
    const isPhase2 = body.isPhase2 === true || body.is_phase2 === 1 ? 1 : 0;

    if (!roomCode || !ustadId || !subjectLabel) {
      return errorResponse(
        'roomCode, ustadId, and subjectLabel are required',
        400,
        'MISSING_TIMETABLE_FIELDS',
        null,
        request,
        env
      );
    }
    if (!Number.isInteger(weekdayNum) || weekdayNum < 0 || weekdayNum > 6) {
      return errorResponse('weekdayNum must be an integer 0..6', 400, 'INVALID_WEEKDAY', null, request, env);
    }
    if (
      !Number.isInteger(startMin) ||
      !Number.isInteger(endMin) ||
      startMin < 0 ||
      startMin > 1439 ||
      endMin < 1 ||
      endMin > 1440 ||
      endMin <= startMin
    ) {
      return errorResponse(
        'startMin (0..1439) and endMin (1..1440) must be valid with endMin > startMin',
        400,
        'INVALID_TIME_RANGE',
        null,
        request,
        env
      );
    }

    const ustadRow = await db
      .prepare('SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(ustadId, tenantId)
      .first();
    if (!ustadRow) {
      return errorResponse('Ustad profile not found', 404, 'USTAD_NOT_FOUND', null, request, env);
    }

    const slotId = makeId('tt');

    try {
      await db
        .prepare(
          `INSERT INTO timetable_slots (
             id, tenant_id, room_code, ustad_id, subject_label, subject_label_ur,
             weekday_num, start_min, end_min, auto_mute_dnd, is_phase2
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          slotId,
          tenantId,
          roomCode,
          ustadId,
          subjectLabel,
          subjectLabelUr,
          weekdayNum,
          startMin,
          endMin,
          autoMuteDnd,
          isPhase2
        )
        .run();
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (msg.includes('TIMETABLE_CLASH')) {
        return jsonResponse(
          {
            ok: false,
            code: 'TIMETABLE_CLASH',
            error: 'Room or Ustad is already booked during this time window.'
          },
          409,
          null,
          request,
          env
        );
      }
      throw err;
    }

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'TIMETABLE_SLOT_ADDED',
      `timetable:${slotId}`,
      { roomCode, ustadId, weekdayNum, startMin, endMin }
    );

    return jsonResponse(
      { ok: true, slotId, roomCode, ustadId, weekdayNum, startMin, endMin },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'record_exam') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const examinerUstadId =
      sanitizeText(body.examinerUstadId || body.examiner_ustad_id || '', 80) || session.userId;
    const examMode = sanitizeText(
      body.examMode || body.exam_mode || 'monthly_general_review',
      40
    ).toLowerCase();
    const hijriMonth =
      sanitizeText(body.hijriMonth || body.hijri_month || 'Shawwal 1447', 48) || 'Shawwal 1447';
    const subjectTitle =
      sanitizeText(body.subjectTitle || body.subject_title || 'Hifz & Tajweed', 120) ||
      'Hifz & Tajweed';
    const marksObtained = Number(body.marksObtained ?? body.marks_obtained);
    const maxMarks = Number(body.maxMarks ?? body.max_marks ?? 100);
    const seniorUstadNotes = sanitizeText(
      body.seniorUstadNotes || body.senior_ustad_notes || body.notes || '',
      400
    );

    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }
    if (!VALID_EXAM_MODES.has(examMode)) {
      return errorResponse('Invalid examMode', 400, 'INVALID_EXAM_MODE', null, request, env);
    }
    if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
      return errorResponse('maxMarks must be greater than 0', 400, 'INVALID_MAX_MARKS', null, request, env);
    }
    if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
      return errorResponse(
        'marksObtained must be between 0 and maxMarks',
        400,
        'INVALID_MARKS',
        null,
        request,
        env
      );
    }

    const stu = await db
      .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(studentId, tenantId)
      .first();
    if (!stu) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
    }

    const prevStats = await db
      .prepare(
        `SELECT
           COUNT(*) AS cnt,
           AVG((marks_obtained * 100.0) / max_marks) AS avg_pct
         FROM exams_blind_grading
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(tenantId, studentId)
      .first();

    const pct = (marksObtained / maxMarks) * 100;
    const gradeTier = computeGradeTier(pct);
    const prevCount = Number(prevStats?.cnt || 0);
    const prevAvg = Number(prevStats?.avg_pct || 0);
    const anomalyFlag = prevCount > 0 && Math.abs(pct - prevAvg) > 25 ? 1 : 0;

    const secretRollCode =
      sanitizeText(body.secretRollCode || body.secret_roll_code || '', 40) ||
      `MQWS-BLD-${randomFourDigits()}`;
    const examId = makeId('exm');

    await db
      .prepare(
        `INSERT INTO exams_blind_grading (
           id, tenant_id, secret_roll_code, student_id, examiner_ustad_id,
           exam_mode, hijri_month, subject_title, marks_obtained, max_marks,
           grade_tier, senior_ustad_notes, anomaly_flag
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        examId,
        tenantId,
        secretRollCode,
        studentId,
        examinerUstadId,
        examMode,
        hijriMonth,
        subjectTitle,
        marksObtained,
        maxMarks,
        gradeTier,
        seniorUstadNotes,
        anomalyFlag
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'EXAM_RECORDED',
      `exam:${examId}`,
      { studentId, examMode, pct: Math.round(pct * 10) / 10, gradeTier, anomalyFlag }
    );

    return jsonResponse(
      {
        ok: true,
        examId,
        secretRollCode,
        percentage: Math.round(pct * 10) / 10,
        gradeTier,
        anomalyFlag: Boolean(anomalyFlag)
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'library_checkout') {
    const bookId = sanitizeText(body.bookId || body.book_id || '', 80);
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const dueDate =
      sanitizeText(body.dueDate || body.due_date || '', 20) || addDaysIso(todayIsoDate(), 14);

    if (!bookId || !studentId) {
      return errorResponse(
        'bookId and studentId are required',
        400,
        'MISSING_LIBRARY_FIELDS',
        null,
        request,
        env
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return errorResponse('dueDate must be YYYY-MM-DD', 400, 'INVALID_DUE_DATE', null, request, env);
    }

    const [book, student] = await Promise.all([
      db
        .prepare('SELECT id, issued_to_student_id, kitab_title_en FROM kutub_khana_books WHERE id = ? AND tenant_id = ? LIMIT 1')
        .bind(bookId, tenantId)
        .first(),
      db
        .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
        .bind(studentId, tenantId)
        .first()
    ]);

    if (!book) {
      return errorResponse('Book not found in Kutub Khana', 404, 'BOOK_NOT_FOUND', null, request, env);
    }
    if (!student) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
    }
    if (book.issued_to_student_id) {
      return errorResponse(
        'This book is already checked out to another student',
        409,
        'BOOK_ALREADY_ISSUED',
        { bookId, issuedTo: book.issued_to_student_id },
        request,
        env
      );
    }

    await db
      .prepare(
        `UPDATE kutub_khana_books
         SET issued_to_student_id = ?, due_date = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(studentId, dueDate, bookId, tenantId)
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'LIBRARY_CHECKOUT',
      `book:${bookId}`,
      { studentId, dueDate, title: book.kitab_title_en }
    );

    return jsonResponse({ ok: true, bookId, studentId, dueDate }, 200, null, request, env);
  }

  if (action === 'library_return') {
    const bookId = sanitizeText(body.bookId || body.book_id || '', 80);
    const conditionGrade = sanitizeText(
      body.conditionGrade || body.condition_grade || '',
      24
    ).toLowerCase();

    if (!bookId) {
      return errorResponse('bookId is required', 400, 'MISSING_BOOK_ID', null, request, env);
    }
    if (conditionGrade && !VALID_BOOK_CONDITIONS.has(conditionGrade)) {
      return errorResponse('Invalid conditionGrade', 400, 'INVALID_CONDITION', null, request, env);
    }

    const book = await db
      .prepare('SELECT id, issued_to_student_id FROM kutub_khana_books WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(bookId, tenantId)
      .first();
    if (!book) {
      return errorResponse('Book not found in Kutub Khana', 404, 'BOOK_NOT_FOUND', null, request, env);
    }

    if (conditionGrade) {
      await db
        .prepare(
          `UPDATE kutub_khana_books
           SET issued_to_student_id = NULL, due_date = NULL, condition_grade = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(conditionGrade, bookId, tenantId)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE kutub_khana_books
           SET issued_to_student_id = NULL, due_date = NULL
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(bookId, tenantId)
        .run();
    }

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'LIBRARY_RETURN',
      `book:${bookId}`,
      { previousBorrower: book.issued_to_student_id, conditionGrade: conditionGrade || null }
    );

    return jsonResponse({ ok: true, bookId }, 200, null, request, env);
  }

  if (action === 'review_muafi') {
    if (!ROLE_GROUPS.LEADERSHIP_FINANCE.includes(session.activeRole)) {
      return errorResponse(
        'Confidential Fee Muafi requests can only be reviewed by Shariah Lead or Finance Admin',
        403,
        'FORBIDDEN_ROLE',
        { activeRole: session.activeRole, allowedRoles: ROLE_GROUPS.LEADERSHIP_FINANCE },
        request,
        env
      );
    }

    const requestId = sanitizeText(body.requestId || body.request_id || body.id || '', 80);
    const decision = sanitizeText(body.decision || body.status || '', 24).toLowerCase();
    const fundingSource = sanitizeText(
      body.fundingSource || body.funding_source || 'lillah_waiver',
      32
    ).toLowerCase();
    const reviewNote = sanitizeText(body.reviewNote || body.review_note || '', 400);

    if (!requestId) {
      return errorResponse('requestId is required', 400, 'MISSING_REQUEST_ID', null, request, env);
    }
    if (decision !== 'approved' && decision !== 'declined') {
      return errorResponse(
        'decision must be approved or declined',
        400,
        'INVALID_DECISION',
        null,
        request,
        env
      );
    }

    const reqRow = await db
      .prepare(
        `SELECT m.*, s.full_name_en, s.is_sayyid_hashimi
         FROM fee_muafi_requests m
         INNER JOIN students_enrollment s ON s.id = m.student_id
         WHERE m.id = ? AND m.tenant_id = ?
         LIMIT 1`
      )
      .bind(requestId, tenantId)
      .first();

    if (!reqRow) {
      return errorResponse('Fee Muafi request not found', 404, 'MUAFI_NOT_FOUND', null, request, env);
    }

    let resolvedFundingSource = null;
    if (decision === 'approved') {
      if (fundingSource !== 'zakat_tamleek' && fundingSource !== 'lillah_waiver') {
        return errorResponse(
          'fundingSource must be zakat_tamleek or lillah_waiver',
          400,
          'INVALID_FUNDING_SOURCE',
          null,
          request,
          env
        );
      }

      if (fundingSource === 'zakat_tamleek' && Number(reqRow.is_sayyid_hashimi) === 1) {
        const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', isSayyid: true });
        return jsonResponse(
          {
            ok: false,
            code: 'SHARIAH_BLOCK_SAYYID',
            error: verdict.reasonEn,
            shariahNoteUr: verdict.reasonUr,
            recommendedFundingSource: 'lillah_waiver'
          },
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
         SET status = ?,
             funding_source = ?,
             reviewed_by = ?,
             review_note = ?,
             updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(decision, resolvedFundingSource, session.userId, reviewNote, requestId, tenantId)
      .run();

    // Never store private hardship reason in general audit trail
    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'MUAFI_REVIEWED',
      `muafi:${requestId}`,
      { decision, fundingSource: resolvedFundingSource }
    );

    return jsonResponse(
      {
        ok: true,
        requestId,
        status: decision,
        fundingSource: resolvedFundingSource
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'issue_sanad') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80) || null;
    const credentialType = sanitizeText(
      body.credentialType || body.credential_type || 'sanad_hifz_quran',
      40
    ).toLowerCase();
    const notes = sanitizeText(body.notes || '', 300);

    if (!VALID_CREDENTIAL_TYPES.has(credentialType)) {
      return errorResponse('Invalid credentialType', 400, 'INVALID_CREDENTIAL_TYPE', null, request, env);
    }

    let student = null;
    if (studentId) {
      student = await db
        .prepare(
          `SELECT id, gr_number, full_name_en, full_name_ur, program_track, memorized_paras, nios_class, graduation_year
           FROM students_enrollment
           WHERE id = ? AND tenant_id = ?
           LIMIT 1`
        )
        .bind(studentId, tenantId)
        .first();
      if (!student) {
        return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
      }
    }

    const holderNameEn =
      sanitizeText(body.holderNameEn || body.holder_name_en || '', 140) ||
      student?.full_name_en ||
      '';
    const holderNameUr =
      sanitizeText(body.holderNameUr || body.holder_name_ur || '', 140) ||
      student?.full_name_ur ||
      holderNameEn;

    if (!holderNameEn) {
      return errorResponse(
        'holderNameEn or a valid studentId is required',
        400,
        'MISSING_HOLDER',
        null,
        request,
        env
      );
    }

    const tag = shortCredentialTag(credentialType);
    const serialNo = `SANAD-MQWS-${tag}-1447-${randomFourDigits()}`;
    const issuedAt = toIsoUtc();
    const issuedByName = session.titleEn
      ? `${session.fullNameEn} (${session.titleEn})`
      : session.fullNameEn;

    const obv3Payload = {
      '@context': [
        'https://www.w3.org/2018/credentials/v1',
        'https://purl.imsglobal.org/spec/ob/v3p0/context.json'
      ],
      type: ['VerifiableCredential', 'OpenBadgeCredential', credentialType],
      issuer: {
        id: 'urn:mqws:sulibele-bengaluru-562129',
        name: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)'
      },
      issuanceDate: issuedAt,
      serialNo,
      credentialSubject: {
        name: holderNameEn,
        nameUr: holderNameUr,
        grNumber: student?.gr_number || null,
        programTrack: student?.program_track || null,
        memorizedParas: student ? Number(student.memorized_paras || 0) : null,
        niosClass: student ? Number(student.nios_class || 0) : null,
        achievement: credentialType,
        notes
      },
      issuedBy: issuedByName
    };

    const verifyHash = await signVerifiablePayload(obv3Payload);
    const sanadId = makeId('crt');

    await db
      .prepare(
        `INSERT INTO sanads_certificates (
           id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
           credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
           issued_by_name, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 'valid')`
      )
      .bind(
        sanadId,
        tenantId,
        serialNo,
        student ? student.id : null,
        holderNameEn,
        holderNameUr,
        credentialType,
        JSON.stringify(obv3Payload),
        verifyHash,
        issuedByName
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'SANAD_ISSUED',
      `sanad:${serialNo}`,
      { studentId: student ? student.id : null, credentialType, verifyHash: verifyHash.slice(0, 16) }
    );

    return jsonResponse(
      {
        ok: true,
        sanadId,
        serialNo,
        verifyHash,
        credentialType,
        holderNameEn,
        obv3Payload
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'rollover_dry_run') {
    const fromHijriYear =
      sanitizeText(body.fromHijriYear || body.from_hijri_year || '1447-1448', 32) || '1447-1448';
    const toHijriYear =
      sanitizeText(body.toHijriYear || body.to_hijri_year || '1448-1449', 32) || '1448-1449';

    const [activeStudentsRes, unreturnedBooksRes, beddingPendingRes] = await Promise.all([
      db
        .prepare(
          `SELECT id, gr_number, full_name_en, full_name_ur, program_track, nios_class, memorized_paras
           FROM students_enrollment
           WHERE tenant_id = ? AND status = 'active'
           ORDER BY gr_number ASC`
        )
        .bind(tenantId)
        .all(),

      db
        .prepare(
          `SELECT k.id, k.barcode_acc_no, k.kitab_title_en, k.issued_to_student_id, k.due_date,
                  s.gr_number, s.full_name_en
           FROM kutub_khana_books k
           INNER JOIN students_enrollment s ON s.id = k.issued_to_student_id
           WHERE k.tenant_id = ? AND k.issued_to_student_id IS NOT NULL`
        )
        .bind(tenantId)
        .all(),

      db
        .prepare(
          `SELECT h.student_id, h.room_code, h.bed_code, h.bedding_status, s.gr_number, s.full_name_en
           FROM hostel_rooms_muster h
           INNER JOIN students_enrollment s ON s.id = h.student_id
           WHERE h.tenant_id = ?
             AND s.status = 'active'
             AND h.bedding_status IN ('laundry_in_progress', 'needs_wash')`
        )
        .bind(tenantId)
        .all()
    ]);

    const activeStudents = activeStudentsRes?.results || [];
    const unreturnedBooks = unreturnedBooksRes?.results || [];
    const beddingPending = beddingPendingRes?.results || [];

    const blockedStudentIds = new Set(unreturnedBooks.map((b) => b.issued_to_student_id));
    let alumniGraduated = 0;
    let studentsPromoted = 0;

    for (const s of activeStudents) {
      if (blockedStudentIds.has(s.id)) continue;
      const readyToGraduate =
        Number(s.memorized_paras || 0) >= 30 &&
        (s.program_track === 'tajweed' || Number(s.nios_class || 0) >= 10);
      if (readyToGraduate) alumniGraduated += 1;
      else studentsPromoted += 1;
    }

    const clearanceBlocked = blockedStudentIds.size;

    const summary = {
      calendar: '10 Shawwal - 18 Ramadan',
      fromHijriYear,
      toHijriYear,
      totalActive: activeStudents.length,
      studentsPromoted,
      alumniGraduated,
      clearanceBlocked,
      unreturnedBooksCount: unreturnedBooks.length,
      beddingPendingCount: beddingPending.length,
      blockedBooks: unreturnedBooks.map((b) => ({
        bookId: b.id,
        barcode: b.barcode_acc_no,
        title: b.kitab_title_en,
        studentId: b.issued_to_student_id,
        studentName: b.full_name_en,
        grNumber: b.gr_number,
        dueDate: b.due_date
      })),
      beddingPending: beddingPending.map((b) => ({
        studentId: b.student_id,
        studentName: b.full_name_en,
        grNumber: b.gr_number,
        roomCode: b.room_code,
        beddingStatus: b.bedding_status
      }))
    };

    const rolloverId = makeId('roll');
    await db
      .prepare(
        `INSERT INTO academic_year_rollover (
           id, tenant_id, from_hijri_year, to_hijri_year,
           students_promoted, alumni_graduated, clearance_blocked,
           summary_json, run_status, executed_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'dry_run', ?)`
      )
      .bind(
        rolloverId,
        tenantId,
        fromHijriYear,
        toHijriYear,
        studentsPromoted,
        alumniGraduated,
        clearanceBlocked,
        JSON.stringify(summary),
        session.userId
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'ACADEMIC_ROLLOVER_DRY_RUN',
      `rollover:${rolloverId}`,
      { fromHijriYear, toHijriYear, studentsPromoted, alumniGraduated, clearanceBlocked }
    );

    return jsonResponse(
      {
        ok: true,
        rolloverId,
        runStatus: 'dry_run',
        studentsPromoted,
        alumniGraduated,
        clearanceBlocked,
        beddingPendingCount: beddingPending.length,
        summary
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'toggle_phase2_flag') {
    const rawKey = sanitizeText(body.flagKey || body.flag_key || body.flag || '', 40).toLowerCase();
    const canonicalKey = PHASE2_FLAG_ALIASES[rawKey];
    if (!canonicalKey) {
      return errorResponse(
        'flagKey must be one of: alimiyyat_8yr, ifta_course, computer_lab, science_lab, banaat_wing',
        400,
        'INVALID_PHASE2_FLAG',
        null,
        request,
        env
      );
    }

    const branch = await db
      .prepare('SELECT phase2_flags_json FROM tenants_branches WHERE id = ? LIMIT 1')
      .bind(tenantId)
      .first();

    const flags = {
      ...DEFAULT_PHASE2_FLAGS,
      ...parseJsonSafe(branch?.phase2_flags_json, {})
    };

    const nextEnabled =
      typeof body.enabled === 'boolean'
        ? body.enabled
        : typeof body.value === 'boolean'
          ? body.value
          : !Boolean(flags[canonicalKey]);

    flags[canonicalKey] = nextEnabled;

    await db
      .prepare('UPDATE tenants_branches SET phase2_flags_json = ? WHERE id = ?')
      .bind(JSON.stringify(flags), tenantId)
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PHASE2_FLAG_TOGGLED',
      `tenants_branches:${tenantId}`,
      { flagKey: canonicalKey, enabled: nextEnabled }
    );

    return jsonResponse(
      {
        ok: true,
        flagKey: canonicalKey,
        enabled: nextEnabled,
        phase2Flags: flags
      },
      200,
      null,
      request,
      env
    );
  }

  return errorResponse(
    'Unsupported action. Use add_timetable_slot, record_exam, library_checkout, library_return, review_muafi, issue_sanad, rollover_dry_run, or toggle_phase2_flag.',
    400,
    'INVALID_ACTION',
    null,
    request,
    env
  );
}
