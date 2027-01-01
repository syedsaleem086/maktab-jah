/**
 * POST /api/ustad/progress
 * Handles Ustad academic progress updates across 5 actions:
 * - update_qaida: updates Noorani Qaida / Nazirah / Tajweed progress
 * - update_nios_book: updates N.I.O.S. / curriculum pages and auto-computes pacing_status
 * - log_anjuman: logs Weekly Anjuman / Peer Saami / Spot Quiz / Islahi Majlis activity
 * - toggle_auto_mute: toggles Salah/Halqah DND auto-mute preference for current Ustad
 * - log_monthly_review: logs Senior Reviewing Ustad / Admin Monthly General Review exam
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

const VALID_QAIDA_EDITIONS = new Set([
  'noorani_17',
  'yassarnal_quran',
  'nazirah_30_para',
  'tajweed_hafs_hadar'
]);

const VALID_MAKHARIJ_BADGES = new Set([
  'learning',
  'needs_drill',
  'proficient',
  'ready_for_hifz'
]);

const VALID_ACTIVITY_TYPES = new Set([
  'weekly_anjuman',
  'peer_saami',
  'spot_quiz',
  'islahi_majlis',
  'sports_day'
]);

const VALID_EXAM_MODES = new Set([
  'monthly_general_review',
  'half_yearly_oral_written',
  'annual_exam_ramadan',
  'nios_board_mock'
]);

const REVIEW_ALLOWED_ROLES = new Set(['senior_reviewing_ustad', ...ROLE_GROUPS.ADMIN]);

function computeGradeTier(marks, maxMarks) {
  const pct = maxMarks > 0 ? (marks / maxMarks) * 100 : 0;
  if (pct >= 90) return 'Mumtaz';
  if (pct >= 80) return 'Jayyid Jiddan';
  if (pct >= 65) return 'Jayyid';
  if (pct >= 50) return 'Maqbool';
  return 'Needs Review';
}

function generateSecretRollCode() {
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const num = 100 + (rand[0] % 900);
  return `MQWS-BLD-${num}`;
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

  const parsed = await readJsonBody(request, 32768);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 40).toLowerCase();
  const tenantId = session.tenantId;

  if (action === 'update_qaida') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const qaidaEdition = sanitizeText(
      body.qaidaEdition || body.qaida_edition || 'noorani_17',
      40
    );
    const currentTakhti = Math.max(
      1,
      Math.min(30, Math.trunc(Number(body.currentTakhti ?? body.current_takhti ?? 1) || 1))
    );
    const makharijBadge = sanitizeText(
      body.makharijBadge || body.makharij_badge || 'learning',
      32
    );
    const remarksUr = sanitizeText(body.remarksUr || body.remarks_ur || '', 500);

    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }
    if (!VALID_QAIDA_EDITIONS.has(qaidaEdition)) {
      return errorResponse(
        `Invalid qaidaEdition: ${qaidaEdition}`,
        400,
        'INVALID_QAIDA_EDITION',
        null,
        request,
        env
      );
    }
    if (!VALID_MAKHARIJ_BADGES.has(makharijBadge)) {
      return errorResponse(
        `Invalid makharijBadge: ${makharijBadge}`,
        400,
        'INVALID_MAKHARIJ_BADGE',
        null,
        request,
        env
      );
    }

    const student = await db
      .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(studentId, tenantId)
      .first();
    if (!student) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', { studentId }, request, env);
    }

    await db
      .prepare(
        `INSERT INTO qaida_noorani_progress (
           id, tenant_id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(tenant_id, student_id)
         DO UPDATE SET
           qaida_edition = excluded.qaida_edition,
           current_takhti = excluded.current_takhti,
           makharij_badge = excluded.makharij_badge,
           remarks_ur = excluded.remarks_ur,
           updated_at = datetime('now')`
      )
      .bind(makeId('qai'), tenantId, studentId, qaidaEdition, currentTakhti, makharijBadge, remarksUr)
      .run();

    if (qaidaEdition === 'noorani_17' || qaidaEdition === 'yassarnal_quran') {
      const label =
        qaidaEdition === 'noorani_17'
          ? `Noorani Qaida Takhti ${currentTakhti}`
          : `Yassarnal Quran Lesson ${currentTakhti}`;
      await db
        .prepare(
          `UPDATE students_enrollment
           SET current_surah = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(label, studentId, tenantId)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE students_enrollment
           SET current_para = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(currentTakhti, studentId, tenantId)
        .run();
    }

    const updated = await db
      .prepare(
        `SELECT * FROM qaida_noorani_progress WHERE tenant_id = ? AND student_id = ? LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'QAIDA_PROGRESS_UPDATED',
      `qaida_noorani_progress:${studentId}`,
      { qaidaEdition, currentTakhti, makharijBadge }
    );

    return jsonResponse(
      { ok: true, action: 'update_qaida', progress: updated },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'update_nios_book') {
    const bookId = sanitizeText(body.bookId || body.book_id || body.id || '', 80);
    if (!bookId) {
      return errorResponse('bookId is required', 400, 'MISSING_BOOK_ID', null, request, env);
    }

    const book = await db
      .prepare('SELECT * FROM darse_nizami_books WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(bookId, tenantId)
      .first();
    if (!book) {
      return errorResponse('Curriculum book not found', 404, 'BOOK_NOT_FOUND', { bookId }, request, env);
    }

    const totalPages = Math.max(1, Number(book.total_pages || 1));
    const rawCompleted = Number(body.pagesCompleted ?? body.pages_completed);
    if (!Number.isFinite(rawCompleted) || rawCompleted < 0) {
      return errorResponse(
        'pagesCompleted must be a non-negative number',
        400,
        'INVALID_PAGES',
        null,
        request,
        env
      );
    }

    const pagesCompleted = Math.min(totalPages, Math.max(0, Math.trunc(rawCompleted)));
    const actualPct = (pagesCompleted / totalPages) * 100;
    const expectedPct = Number(book.expected_pct ?? 65.0);

    let pacingStatus = 'on_track';
    if (Number(book.is_phase2) === 1 && pagesCompleted === 0) {
      pacingStatus = 'phase2_planned';
    } else if (actualPct >= expectedPct + 5) {
      pacingStatus = 'ahead';
    } else if (actualPct < expectedPct - 15) {
      pacingStatus = 'behind_15pct';
    }

    await db
      .prepare(
        `UPDATE darse_nizami_books
         SET pages_completed = ?,
             pacing_status = ?,
             updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(pagesCompleted, pacingStatus, bookId, tenantId)
      .run();

    const updatedBook = await db
      .prepare('SELECT * FROM darse_nizami_books WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(bookId, tenantId)
      .first();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'NIOS_BOOK_UPDATED',
      `darse_nizami_books:${bookId}`,
      { pagesCompleted, totalPages, pacingStatus }
    );

    return jsonResponse(
      {
        ok: true,
        action: 'update_nios_book',
        book: updatedBook,
        completionPct: Math.round(actualPct * 10) / 10,
        pacingStatus
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'log_anjuman') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }

    const student = await db
      .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(studentId, tenantId)
      .first();
    if (!student) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', { studentId }, request, env);
    }

    const saamiStudentId =
      sanitizeText(body.saamiStudentId || body.saami_student_id || '', 80) || null;
    if (saamiStudentId) {
      const saami = await db
        .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
        .bind(saamiStudentId, tenantId)
        .first();
      if (!saami) {
        return errorResponse(
          'Saami peer student not found',
          404,
          'SAAMI_NOT_FOUND',
          { saamiStudentId },
          request,
          env
        );
      }
    }

    const activityType = sanitizeText(
      body.activityType || body.activity_type || 'weekly_anjuman',
      32
    );
    if (!VALID_ACTIVITY_TYPES.has(activityType)) {
      return errorResponse(
        `Invalid activityType: ${activityType}`,
        400,
        'INVALID_ACTIVITY_TYPE',
        null,
        request,
        env
      );
    }

    const categoryCode =
      sanitizeText(body.categoryCode || body.category_code || 'qiraat', 40) || 'qiraat';
    const testedJuz = Math.max(
      1,
      Math.min(99, Math.trunc(Number(body.testedJuz ?? body.tested_juz ?? 91) || 91))
    );
    const totalPrompts = Math.max(
      1,
      Math.min(50, Math.trunc(Number(body.totalPrompts ?? body.total_prompts ?? 5) || 5))
    );
    const promptsPassed = Math.max(
      0,
      Math.min(
        totalPrompts,
        Math.trunc(Number(body.promptsPassed ?? body.prompts_passed ?? totalPrompts) || 0)
      )
    );
    const remarksUr = sanitizeText(body.remarksUr || body.remarks_ur || '', 500);

    const recordId = makeId('sam');
    await db
      .prepare(
        `INSERT INTO hifz_saami_quizzes (
           id, tenant_id, student_id, saami_student_id, judge_ustad_id,
           activity_type, category_code, tested_juz, prompts_passed, total_prompts, remarks_ur
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        recordId,
        tenantId,
        studentId,
        saamiStudentId,
        session.userId,
        activityType,
        categoryCode,
        testedJuz,
        promptsPassed,
        totalPrompts,
        remarksUr
      )
      .run();

    const record = await db
      .prepare(
        `SELECT q.*, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur
         FROM hifz_saami_quizzes q
         INNER JOIN students_enrollment s ON s.id = q.student_id
         WHERE q.id = ? LIMIT 1`
      )
      .bind(recordId)
      .first();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'ANJUMAN_ACTIVITY_LOGGED',
      `hifz_saami_quizzes:${recordId}`,
      { studentId, activityType, categoryCode, promptsPassed, totalPrompts }
    );

    return jsonResponse(
      { ok: true, action: 'log_anjuman', record },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'toggle_auto_mute') {
    const current = await db
      .prepare('SELECT auto_mute_enabled FROM users_staff_profiles WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(session.userId, tenantId)
      .first();

    let nextVal;
    if (typeof body.enabled === 'boolean') {
      nextVal = body.enabled ? 1 : 0;
    } else if (typeof body.autoMuteEnabled === 'boolean') {
      nextVal = body.autoMuteEnabled ? 1 : 0;
    } else {
      nextVal = current && Number(current.auto_mute_enabled) === 1 ? 0 : 1;
    }

    await db
      .prepare(
        `UPDATE users_staff_profiles
         SET auto_mute_enabled = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(nextVal, session.userId, tenantId)
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'AUTO_MUTE_TOGGLED',
      `users_staff_profiles:${session.userId}`,
      { autoMuteEnabled: Boolean(nextVal) }
    );

    return jsonResponse(
      { ok: true, action: 'toggle_auto_mute', autoMuteEnabled: Boolean(nextVal) },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'log_monthly_review') {
    if (!REVIEW_ALLOWED_ROLES.has(session.activeRole)) {
      return errorResponse(
        'Only Senior Reviewing Ustad or Administration can log Monthly General Review exams',
        403,
        'FORBIDDEN_ROLE',
        { activeRole: session.activeRole },
        request,
        env
      );
    }

    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }

    const student = await db
      .prepare('SELECT id FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(studentId, tenantId)
      .first();
    if (!student) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', { studentId }, request, env);
    }

    const examMode = sanitizeText(
      body.examMode || body.exam_mode || 'monthly_general_review',
      40
    );
    if (!VALID_EXAM_MODES.has(examMode)) {
      return errorResponse(
        `Invalid examMode: ${examMode}`,
        400,
        'INVALID_EXAM_MODE',
        null,
        request,
        env
      );
    }

    const maxMarks = Math.max(1, Number(body.maxMarks ?? body.max_marks ?? 100) || 100);
    const marksObtained = Number(body.marksObtained ?? body.marks_obtained);
    if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
      return errorResponse(
        `marksObtained must be between 0 and ${maxMarks}`,
        400,
        'INVALID_MARKS',
        null,
        request,
        env
      );
    }

    const hijriMonth =
      sanitizeText(body.hijriMonth || body.hijri_month || 'Shawwal 1447', 40) || 'Shawwal 1447';
    const subjectTitle =
      sanitizeText(body.subjectTitle || body.subject_title || 'Hifz & Tajweed Monthly Review', 100) ||
      'Hifz & Tajweed Monthly Review';
    const gradeTier =
      sanitizeText(body.gradeTier || body.grade_tier || computeGradeTier(marksObtained, maxMarks), 40) ||
      computeGradeTier(marksObtained, maxMarks);
    const seniorUstadNotes = sanitizeText(
      body.seniorUstadNotes || body.senior_ustad_notes || body.notes || '',
      600
    );
    const secretRollCode =
      sanitizeText(body.secretRollCode || body.secret_roll_code || generateSecretRollCode(), 40) ||
      generateSecretRollCode();

    const pct = (marksObtained / maxMarks) * 100;
    const anomalyFlag = pct < 50 ? 1 : 0;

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
        session.userId,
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

    const exam = await db
      .prepare('SELECT * FROM exams_blind_grading WHERE id = ? LIMIT 1')
      .bind(examId)
      .first();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'MONTHLY_REVIEW_LOGGED',
      `exams_blind_grading:${examId}`,
      { studentId, examMode, marksObtained, maxMarks, gradeTier, anomalyFlag }
    );

    return jsonResponse(
      { ok: true, action: 'log_monthly_review', exam },
      201,
      null,
      request,
      env
    );
  }

  return errorResponse(
    `Unsupported progress action: ${action || '(empty)'}`,
    400,
    'INVALID_ACTION',
    {
      supportedActions: [
        'update_qaida',
        'update_nios_book',
        'log_anjuman',
        'toggle_auto_mute',
        'log_monthly_review'
      ]
    },
    request,
    env
  );
}
