/**
 * POST /api/ustad/hifz
 * Logs daily Hifz Sabaq / Sabqi / Manzil with 1:5:20 cognitive load check,
 * pinned Indo-Pak Mushaf word mistakes, FSRS-6 Manzil scheduling, and a
 * 5-minute Undo grace window (owner or Leadership/Finance only, cleaning mistakes on undo).
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import {
  getGuardianWhatsapp,
  isLeadershipFinance,
  isValidIsoDate,
  isWingAllowed,
  normalizeUtcIso,
  queueWhatsappMessage,
  toSqliteUtc
} from '../../_lib/admin_helpers.js';
import { checkCognitiveLoad, updateFsrsCard } from '../../_lib/fsrs.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

const HIFZ_ROLES = Array.from(new Set([...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN]));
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

function parseBoundedInt(raw, fallback, min, max, fieldName) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: fallback };
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { ok: false, error: `${fieldName} must be a finite number between ${min} and ${max}` };
  }
  return { ok: true, value: Math.trunc(num) };
}

function parseBoundedFloat(raw, fallback, min, max, fieldName) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: fallback };
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { ok: false, error: `${fieldName} must be a finite number between ${min} and ${max}` };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

function extractCleanMistakes(body, paraNo, ayahFrom) {
  const rawMistakes = Array.isArray(body.mistakes) ? body.mistakes.slice(0, 30) : [];
  const cleanMistakes = [];
  for (const m of rawMistakes) {
    if (!m || typeof m !== 'object') continue;
    const arabicWord = sanitizeText(m.arabicWord || m.arabic_word || '', 120);
    if (!arabicWord) continue;
    const mushafPage = Math.max(1, Math.min(611, Math.trunc(Number(m.mushafPage ?? m.mushaf_page ?? 562) || 562)));
    const surahAyahWord = sanitizeText(m.surahAyahWord || m.surah_ayah_word || `${paraNo}:${ayahFrom}:1`, 40) || `${paraNo}:${ayahFrom}:1`;
    const mTypeRaw = sanitizeText(m.mistakeType || m.mistake_type || 'tajweed_madd', 32);
    cleanMistakes.push({
      mushafPage,
      surahAyahWord,
      arabicWord,
      mistakeType: VALID_MISTAKE_TYPES.has(mTypeRaw) ? mTypeRaw : 'tajweed_madd'
    });
  }
  return cleanMistakes;
}

function parseHifzFields(body, student, currentToday) {
  const logDate = sanitizeText(body.logDate || body.log_date || currentToday, 20);
  if (!isValidIsoDate(logDate)) return { ok: false, code: 'INVALID_DATE', error: 'logDate must be a valid YYYY-MM-DD calendar date' };

  const paraRes = parseBoundedInt(body.paraNo ?? body.para_no, Number(student.current_para || 1), 1, 30, 'paraNo');
  const ayahFromRes = parseBoundedInt(body.ayahFrom ?? body.ayah_from, Number(student.current_ayah || 1), 1, 286, 'ayahFrom');
  const sabaqRes = parseBoundedInt(body.sabaqLines ?? body.sabaq_lines, 0, 0, 120, 'sabaqLines');
  const sabqiRes = parseBoundedFloat(body.sabqiPages ?? body.sabqi_pages, 0, 0, 40, 'sabqiPages');
  const manzilParaRes = parseBoundedInt(body.manzilPara ?? body.manzil_para, paraRes.ok ? paraRes.value : 1, 1, 30, 'manzilPara');
  const manzilQRes = parseBoundedInt(body.manzilQuarters ?? body.manzil_quarters, 0, 0, 16, 'manzilQuarters');
  const gradeRes = parseBoundedInt(body.qualityGrade ?? body.quality_grade, 4, 1, 5, 'qualityGrade');
  const mistakesRawRes = parseBoundedInt(body.mistakesCount ?? body.mistakes_count, 0, 0, 100, 'mistakesCount');

  for (const r of [paraRes, ayahFromRes, sabaqRes, sabqiRes, manzilParaRes, manzilQRes, gradeRes, mistakesRawRes]) {
    if (!r.ok) return { ok: false, code: 'INVALID_HIFZ_PARAM', error: r.error };
  }

  const ayahToRes = parseBoundedInt(body.ayahTo ?? body.ayah_to, ayahFromRes.value, ayahFromRes.value, 286, 'ayahTo');
  if (!ayahToRes.ok) return { ok: false, code: 'INVALID_HIFZ_PARAM', error: ayahToRes.error };

  const surahName = sanitizeText(body.surahName || body.surah_name || student.current_surah || 'Al-Mulk (67)', 80) || 'Al-Mulk (67)';
  const gradeLabel = sanitizeText(body.gradeLabel || body.grade_label || GRADE_LABELS_EN[gradeRes.value] || 'Jayyid Jiddan', 40) || 'Jayyid Jiddan';
  const rawListener = sanitizeText(body.listenerType || body.listener_type || 'ustad', 32);
  const cleanMistakes = extractCleanMistakes(body, paraRes.value, ayahFromRes.value);

  return {
    ok: true,
    data: {
      logDate,
      paraNo: paraRes.value,
      surahName,
      ayahFrom: ayahFromRes.value,
      ayahTo: ayahToRes.value,
      sabaqLines: sabaqRes.value,
      sabqiPages: sabqiRes.value,
      manzilPara: manzilParaRes.value,
      manzilQuarters: manzilQRes.value,
      qualityGrade: gradeRes.value,
      gradeLabel,
      listenerType: VALID_LISTENER_TYPES.has(rawListener) ? rawListener : 'ustad',
      notesUr: sanitizeText(body.notesUr || body.notes_ur || '', 600),
      cleanMistakes,
      mistakesCount: cleanMistakes.length > 0 ? cleanMistakes.length : mistakesRawRes.value
    }
  };
}

async function handleUndo(request, env, db, session, body) {
  const logId = sanitizeText(body.logId || body.log_id || '', 80);
  if (!logId) return errorResponse('logId is required to undo a Hifz log', 400, 'MISSING_LOG_ID', null, request, env);

  const row = await db
    .prepare(
      `SELECT l.id, l.student_id, l.ustad_id, l.log_date, l.log_status, l.notify_after_utc,
              s.gender_wing,
              CASE WHEN l.log_status = 'grace_pending' AND datetime(l.notify_after_utc) > datetime('now') THEN 1 ELSE 0 END AS can_undo
       FROM hifz_daily_logs l
       INNER JOIN students_enrollment s ON s.id = l.student_id
       WHERE l.id = ? AND l.tenant_id = ? LIMIT 1`
    )
    .bind(logId, session.tenantId)
    .first();

  if (!row) return errorResponse('Hifz log not found', 404, 'LOG_NOT_FOUND', { logId }, request, env);
  if (!isWingAllowed(session, row.gender_wing)) {
    return errorResponse('Cannot undo Hifz logs outside your gender wing', 403, 'FORBIDDEN_WING', null, request, env);
  }
  if (row.ustad_id !== session.userId && !isLeadershipFinance(session.activeRole)) {
    return errorResponse(
      'Only the recording Ustad or Leadership/Finance can undo this Hifz log',
      403,
      'FORBIDDEN_UNDO',
      { logId },
      request,
      env
    );
  }
  if (row.log_status === 'undone') return errorResponse('This Hifz log has already been undone.', 409, 'ALREADY_UNDONE', { logId }, request, env);
  if (!row.can_undo) return errorResponse('5-minute undo grace window has passed.', 409, 'GRACE_EXPIRED', { logId, logStatus: row.log_status }, request, env);

  await db.prepare("UPDATE hifz_daily_logs SET log_status = 'undone' WHERE id = ? AND tenant_id = ?").bind(logId, session.tenantId).run();
  await db.prepare('DELETE FROM hifz_mushaf_mistakes WHERE tenant_id = ? AND hifz_log_id = ?').bind(session.tenantId, logId).run();
  await db
    .prepare("UPDATE sync_whatsapp_outbox SET delivery_state = 'cancelled_undo' WHERE tenant_id = ? AND idempotency_key = ? AND delivery_state = 'pending_grace'")
    .bind(session.tenantId, `hifz:${logId}`)
    .run();

  await logAudit(db, session.tenantId, session.userId, session.activeRole, 'HIFZ_LOG_UNDONE', `hifz_daily_logs:${logId}`, {
    studentId: row.student_id, logDate: row.log_date
  });
  return jsonResponse({ ok: true, undone: true, logId }, 200, null, request, env);
}

async function applyMistakeUpdates(db, tenantId, studentId, logId, data, body) {
  for (const m of data.cleanMistakes) {
    await db
      .prepare(
        `INSERT INTO hifz_mushaf_mistakes (
           id, tenant_id, hifz_log_id, student_id, mushaf_page, surah_ayah_word,
           arabic_word, mistake_type, clean_streak, is_resolved
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
      )
      .bind(makeId('mst'), tenantId, logId, studentId, m.mushafPage, m.surahAyahWord, m.arabicWord, m.mistakeType)
      .run();
  }

  const resolveIds = Array.isArray(body.resolveMistakeIds || body.resolve_mistake_ids)
    ? (body.resolveMistakeIds || body.resolve_mistake_ids).slice(0, 30)
    : [];
  let resolvedCount = 0;

  for (const rawMid of resolveIds) {
    const mid = sanitizeText(rawMid, 80);
    if (!mid) continue;
    const upd = await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = CASE WHEN clean_streak < 3 THEN 3 ELSE clean_streak + 1 END, is_resolved = 1
         WHERE id = ? AND tenant_id = ? AND student_id = ? AND is_resolved = 0`
      )
      .bind(mid, tenantId, studentId)
      .run();
    if (upd?.meta?.changes > 0) resolvedCount += 1;
  }

  if (data.qualityGrade >= 4 && data.mistakesCount === 0 && data.cleanMistakes.length === 0) {
    await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = clean_streak + 1,
             is_resolved = CASE WHEN (clean_streak + 1) >= 3 THEN 1 ELSE is_resolved END
         WHERE tenant_id = ? AND student_id = ? AND is_resolved = 0
           AND (
             surah_ayah_word LIKE ?
             OR hifz_log_id IN (
               SELECT id FROM hifz_daily_logs
               WHERE tenant_id = ? AND student_id = ? AND (para_no = ? OR lower(surah_name) = lower(?))
             )
           )`
      )
      .bind(tenantId, studentId, `${data.paraNo}:%`, tenantId, studentId, data.paraNo, data.surahName)
      .run();
  }
  return resolvedCount;
}

async function updateStudentFsrsAndProgress(db, tenantId, student, data, body) {
  const nextMemorizedParas =
    student.program_track === 'hifz'
      ? Math.max(Number(student.memorized_paras || 0), Math.max(0, data.paraNo - 1))
      : Number(student.memorized_paras || 0);

  await db
    .prepare('UPDATE students_enrollment SET current_para = ?, memorized_paras = ?, current_surah = ?, current_ayah = ? WHERE id = ? AND tenant_id = ?')
    .bind(data.paraNo, nextMemorizedParas, data.surahName, data.ayahTo, student.id, tenantId)
    .run();

  const quarterNum = Math.min(4, Math.max(1, data.manzilQuarters || 1));
  const rawJuzCode = sanitizeText(body.juzQuarterCode || body.juz_quarter_code || '', 16);
  const juzQuarterCode = /^J\d{2}-Q[1-4]$/.test(rawJuzCode) ? rawJuzCode : `J${String(data.manzilPara).padStart(2, '0')}-Q${quarterNum}`;

  const existingCard = await db
    .prepare('SELECT * FROM hifz_fsrs_memory WHERE tenant_id = ? AND student_id = ? AND juz_quarter_code = ? LIMIT 1')
    .bind(tenantId, student.id, juzQuarterCode)
    .first();

  const nextFsrs = updateFsrsCard(existingCard, data.qualityGrade);
  await db
    .prepare(
      `INSERT INTO hifz_fsrs_memory (
         id, tenant_id, student_id, juz_quarter_code, stability_days, difficulty_score,
         retrievability_pct, reps_count, lapses_count, next_due_date, last_reviewed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(tenant_id, student_id, juz_quarter_code)
       DO UPDATE SET
         stability_days = excluded.stability_days, difficulty_score = excluded.difficulty_score,
         retrievability_pct = excluded.retrievability_pct, reps_count = excluded.reps_count,
         lapses_count = excluded.lapses_count, next_due_date = excluded.next_due_date,
         last_reviewed_at = datetime('now')`
    )
    .bind(
      existingCard ? existingCard.id : makeId('fsr'), tenantId, student.id, juzQuarterCode,
      nextFsrs.stability_days, nextFsrs.difficulty_score, nextFsrs.retrievability_pct,
      nextFsrs.reps_count, nextFsrs.lapses_count, nextFsrs.next_due_date
    )
    .run();

  return { juzQuarterCode, ...nextFsrs };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

async function findDuplicateHifzResponse(db, tenantId, clientMutationId, request, env) {
  if (!clientMutationId) return null;
  const existing = await db
    .prepare('SELECT id, log_status, notify_after_utc, is_backdated, sabaq_lines, sabqi_pages, manzil_quarters FROM hifz_daily_logs WHERE client_mutation_id = ? AND tenant_id = ? LIMIT 1')
    .bind(clientMutationId, tenantId)
    .first();
  if (!existing) return null;
  const iso = normalizeUtcIso(existing.notify_after_utc) || new Date().toISOString();
  const remaining = existing.is_backdated ? 0 : Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
  return jsonResponse(
    {
      ok: true, duplicate: true, logId: existing.id, logStatus: existing.log_status,
      notifyAfterUtc: iso, graceSeconds: remaining,
      cognitiveLoad: checkCognitiveLoad(existing.sabaq_lines, existing.sabqi_pages, existing.manzil_quarters),
      fsrsUpdated: null, isBackdated: Boolean(existing.is_backdated)
    },
    200,
    null,
    request,
    env
  );
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, HIFZ_ROLES, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);

  const body = parsed.data || {};
  if (sanitizeText(body.action || 'log_sabaq', 32).toLowerCase() === 'undo') {
    return handleUndo(request, env, db, session, body);
  }

  const tenantId = session.tenantId;
  const clientMutationId = sanitizeText(body.clientMutationId || body.client_mutation_id || '', 100) || null;
  const dupResp = await findDuplicateHifzResponse(db, tenantId, clientMutationId, request, env);
  if (dupResp) return dupResp;

  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  if (!studentId) return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);

  const student = await db
    .prepare('SELECT id, full_name_en, full_name_ur, gender_wing, program_track, current_para, memorized_paras, current_surah, current_ayah FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(studentId, tenantId)
    .first();
  if (!student) return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', { studentId }, request, env);
  if (!isWingAllowed(session, student.gender_wing)) {
    return errorResponse('Cannot log Hifz for a student outside your gender wing', 403, 'FORBIDDEN_WING', null, request, env);
  }

  const currentToday = todayIsoDate();
  const fieldCheck = parseHifzFields(body, student, currentToday);
  if (!fieldCheck.ok) return errorResponse(fieldCheck.error, 400, fieldCheck.code, null, request, env);

  const data = fieldCheck.data;
  const cognitiveLoad = checkCognitiveLoad(data.sabaqLines, data.sabqiPages, data.manzilQuarters);
  const isBackdatedInt = data.logDate < currentToday ? 1 : 0;
  const notifyDate = isBackdatedInt ? new Date() : new Date(Date.now() + 5 * 60 * 1000);
  const notifyAfterSqlite = toSqliteUtc(notifyDate);
  const logStatus = isBackdatedInt ? 'committed' : 'grace_pending';
  const logId = makeId('hlg');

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
      logId, tenantId, studentId, session.userId, data.logDate, student.program_track || 'hifz',
      data.paraNo, data.surahName, data.ayahFrom, data.ayahTo, data.sabaqLines, data.sabqiPages,
      data.manzilPara, data.manzilQuarters, data.qualityGrade, data.gradeLabel, data.listenerType,
      data.mistakesCount, data.notesUr, notifyAfterSqlite, isBackdatedInt, logStatus, clientMutationId
    )
    .run();

  const resolvedMistakesCount = await applyMistakeUpdates(db, tenantId, studentId, logId, data, body);
  const fsrsUpdated = await updateStudentFsrsAndProgress(db, tenantId, student, data, body);

  if (!isBackdatedInt) {
    const guardian = await getGuardianWhatsapp(db, tenantId, studentId);
    const gradeUr = GRADE_LABELS_UR[data.qualityGrade] || 'جید جداً';
    await queueWhatsappMessage(db, {
      tenantId,
      idempotencyKey: `hifz:${logId}`,
      recipientE164: guardian.phone,
      studentId,
      templateKey: 'daily_hifz_digest',
      messageEn: `Assalamu Alaikum ${guardian.guardianName}. ${student.full_name_en} (Para ${data.paraNo}, ${data.surahName} ${data.ayahFrom}-${data.ayahTo}): Sabaq ${data.sabaqLines} lines, Sabqi ${data.sabqiPages} pages, Manzil Para ${data.manzilPara} (${data.manzilQuarters}q). Grade: ${data.gradeLabel}. Mistakes: ${data.mistakesCount}. Reply 1 for Sun Liya.`,
      messageUr: `السلام علیکم ${guardian.guardianNameUr}۔ ${student.full_name_ur} (پارہ ${data.paraNo}، ${data.surahName}): سبق ${data.sabaqLines} سطریں، سبقی ${data.sabqiPages} صفحات، منزل پارہ ${data.manzilPara}۔ درجہ: ${gradeUr}۔ غلطیاں: ${data.mistakesCount}۔${data.notesUr ? ' نوٹ: ' + data.notesUr : ''} "سن لیا" کے لیے 1 لکھ کر بھیجیں۔`,
      payload: { logId, studentId, paraNo: data.paraNo, sabaqLines: data.sabaqLines, sabqiPages: data.sabqiPages, manzilPara: data.manzilPara, qualityGrade: data.qualityGrade, gradeLabel: data.gradeLabel },
      sendAfterUtc: notifyAfterSqlite,
      deliveryState: 'pending_grace'
    });
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'HIFZ_LOG_CREATED', `hifz_daily_logs:${logId}`, {
    studentId, logDate: data.logDate, paraNo: data.paraNo, sabaqLines: data.sabaqLines,
    sabqiPages: data.sabqiPages, manzilPara: data.manzilPara, qualityGrade: data.qualityGrade,
    mistakesCount: data.mistakesCount, isBackdated: Boolean(isBackdatedInt), juzQuarterCode: fsrsUpdated.juzQuarterCode
  });

  return jsonResponse(
    {
      ok: true, logId, logStatus, notifyAfterUtc: notifyDate.toISOString(),
      graceSeconds: isBackdatedInt ? 0 : 300, cognitiveLoad, fsrsUpdated,
      pinnedMistakesCount: data.cleanMistakes.length, resolvedMistakesCount, isBackdated: Boolean(isBackdatedInt)
    },
    201,
    null,
    request,
    env
  );
}
