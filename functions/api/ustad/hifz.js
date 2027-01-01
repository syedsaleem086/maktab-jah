/**
 * POST /api/ustad/hifz
 * Logs daily Hifz Sabaq / Sabqi / Manzil with 1:5:20 cognitive load check,
 * pinned Indo-Pak Mushaf word mistakes, FSRS-6 Manzil scheduling, and a
 * 5-minute Undo grace window before parent WhatsApp delivery (action='undo').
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
  todayIsoDate
} from '../../_lib/http.js';

const VALID_LISTENER_TYPES = new Set(['ustad', 'peer_saami', 'senior_reviewing_ustad']);
const VALID_MISTAKE_TYPES = new Set([
  'memory_blank',
  'harakat_slip',
  'tajweed_madd',
  'makhraj_slip',
  'mutashabihat_mix',
  'luqma'
]);

const GRADE_LABELS_EN = {
  1: 'Repeat',
  2: 'Needs Review',
  3: 'Jayyid',
  4: 'Jayyid Jiddan',
  5: 'Mumtaz'
};

const GRADE_LABELS_UR = {
  1: 'دوبارہ مشق',
  2: 'توجہ درکار',
  3: 'جید',
  4: 'جید جداً',
  5: 'ممتاز'
};

function toSqliteUtc(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function normalizeUtcIso(ts) {
  if (!ts) return new Date().toISOString();
  const s = String(ts).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

async function handleUndo(request, env, db, session, body) {
  const logId = sanitizeText(body.logId || body.log_id || '', 80);
  if (!logId) {
    return errorResponse('logId is required to undo a Hifz log', 400, 'MISSING_LOG_ID', null, request, env);
  }

  const row = await db
    .prepare(
      `SELECT
         id, student_id, log_date, log_status, notify_after_utc,
         CASE
           WHEN log_status = 'grace_pending' AND datetime(notify_after_utc) > datetime('now')
           THEN 1 ELSE 0
         END AS can_undo
       FROM hifz_daily_logs
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`
    )
    .bind(logId, session.tenantId)
    .first();

  if (!row) {
    return errorResponse('Hifz log not found', 404, 'LOG_NOT_FOUND', { logId }, request, env);
  }

  if (row.log_status === 'undone') {
    return errorResponse(
      'This Hifz log has already been undone.',
      409,
      'ALREADY_UNDONE',
      { logId },
      request,
      env
    );
  }

  if (!row.can_undo) {
    return errorResponse(
      '5-minute undo grace window has passed.',
      409,
      'GRACE_EXPIRED',
      { logId, logStatus: row.log_status },
      request,
      env
    );
  }

  await db
    .prepare(
      `UPDATE hifz_daily_logs
       SET log_status = 'undone'
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(logId, session.tenantId)
    .run();

  await db
    .prepare(
      `UPDATE sync_whatsapp_outbox
       SET delivery_state = 'cancelled_undo'
       WHERE tenant_id = ?
         AND idempotency_key = ?
         AND delivery_state = 'pending_grace'`
    )
    .bind(session.tenantId, `hifz:${logId}`)
    .run();

  await logAudit(
    db,
    session.tenantId,
    session.userId,
    session.activeRole,
    'HIFZ_LOG_UNDONE',
    `hifz_daily_logs:${logId}`,
    {
      studentId: row.student_id,
      logDate: row.log_date
    }
  );

  return jsonResponse({ ok: true, undone: true, logId }, 200, null, request, env);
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
  const action = sanitizeText(body.action || 'log_sabaq', 32).toLowerCase();

  if (action === 'undo') {
    return handleUndo(request, env, db, session, body);
  }

  const tenantId = session.tenantId;
  const clientMutationId = sanitizeText(
    body.clientMutationId || body.client_mutation_id || '',
    100
  ) || null;

  if (clientMutationId) {
    const existing = await db
      .prepare(
        `SELECT id, log_status, notify_after_utc, is_backdated,
                sabaq_lines, sabqi_pages, manzil_quarters
         FROM hifz_daily_logs
         WHERE client_mutation_id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(clientMutationId, tenantId)
      .first();

    if (existing) {
      const iso = normalizeUtcIso(existing.notify_after_utc);
      const remaining = existing.is_backdated
        ? 0
        : Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
      return jsonResponse(
        {
          ok: true,
          duplicate: true,
          logId: existing.id,
          logStatus: existing.log_status,
          notifyAfterUtc: iso,
          graceSeconds: remaining,
          cognitiveLoad: checkCognitiveLoad(
            existing.sabaq_lines,
            existing.sabqi_pages,
            existing.manzil_quarters
          ),
          fsrsUpdated: null,
          isBackdated: Boolean(existing.is_backdated)
        },
        200,
        null,
        request,
        env
      );
    }
  }

  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  if (!studentId) {
    return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
  }

  const student = await db
    .prepare(
      `SELECT id, full_name_en, full_name_ur, program_track, current_para, memorized_paras, current_surah, current_ayah
       FROM students_enrollment
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  if (!student) {
    return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', { studentId }, request, env);
  }

  const currentToday = todayIsoDate();
  const logDate = sanitizeText(body.logDate || body.log_date || currentToday, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
    return errorResponse('logDate must be YYYY-MM-DD', 400, 'INVALID_DATE', null, request, env);
  }

  const paraNo = Math.max(
    1,
    Math.min(30, Math.trunc(Number(body.paraNo ?? body.para_no ?? student.current_para ?? 1) || 1))
  );
  const surahName =
    sanitizeText(body.surahName || body.surah_name || student.current_surah || 'Al-Mulk (67)', 80) ||
    'Al-Mulk (67)';
  const ayahFrom = Math.max(
    1,
    Math.trunc(Number(body.ayahFrom ?? body.ayah_from ?? student.current_ayah ?? 1) || 1)
  );
  const ayahTo = Math.max(
    ayahFrom,
    Math.trunc(Number(body.ayahTo ?? body.ayah_to ?? ayahFrom) || ayahFrom)
  );
  const sabaqLines = Math.max(
    0,
    Math.min(120, Math.trunc(Number(body.sabaqLines ?? body.sabaq_lines ?? 0) || 0))
  );
  const sabqiPages = Math.max(
    0,
    Math.min(40, Number(body.sabqiPages ?? body.sabqi_pages ?? 0) || 0)
  );
  const manzilPara = Math.max(
    1,
    Math.min(30, Math.trunc(Number(body.manzilPara ?? body.manzil_para ?? paraNo) || paraNo))
  );
  const manzilQuarters = Math.max(
    0,
    Math.min(16, Math.trunc(Number(body.manzilQuarters ?? body.manzil_quarters ?? 0) || 0))
  );
  const qualityGrade = Math.max(
    1,
    Math.min(5, Math.trunc(Number(body.qualityGrade ?? body.quality_grade ?? 4) || 4))
  );
  const gradeLabel =
    sanitizeText(body.gradeLabel || body.grade_label || GRADE_LABELS_EN[qualityGrade] || 'Jayyid Jiddan', 40) ||
    'Jayyid Jiddan';
  const rawListener = sanitizeText(body.listenerType || body.listener_type || 'ustad', 32);
  const listenerType = VALID_LISTENER_TYPES.has(rawListener) ? rawListener : 'ustad';
  const notesUr = sanitizeText(body.notesUr || body.notes_ur || '', 600);

  const rawMistakes = Array.isArray(body.mistakes) ? body.mistakes.slice(0, 30) : [];
  const cleanMistakes = [];
  for (const m of rawMistakes) {
    if (!m || typeof m !== 'object') continue;
    const arabicWord = sanitizeText(m.arabicWord || m.arabic_word || '', 120);
    if (!arabicWord) continue;
    const mushafPage = Math.max(
      1,
      Math.min(611, Math.trunc(Number(m.mushafPage ?? m.mushaf_page ?? 562) || 562))
    );
    const surahAyahWord =
      sanitizeText(m.surahAyahWord || m.surah_ayah_word || `${paraNo}:${ayahFrom}:1`, 40) ||
      `${paraNo}:${ayahFrom}:1`;
    const mTypeRaw = sanitizeText(m.mistakeType || m.mistake_type || 'tajweed_madd', 32);
    const mistakeType = VALID_MISTAKE_TYPES.has(mTypeRaw) ? mTypeRaw : 'tajweed_madd';
    cleanMistakes.push({ mushafPage, surahAyahWord, arabicWord, mistakeType });
  }

  const mistakesCount =
    cleanMistakes.length > 0
      ? cleanMistakes.length
      : Math.max(0, Math.trunc(Number(body.mistakesCount ?? body.mistakes_count ?? 0) || 0));

  const cognitiveLoad = checkCognitiveLoad(sabaqLines, sabqiPages, manzilQuarters);

  const isBackdatedInt = logDate < currentToday ? 1 : 0;
  const now = new Date();
  const notifyDate = isBackdatedInt ? now : new Date(now.getTime() + 5 * 60 * 1000);
  const notifyAfterSqlite = toSqliteUtc(notifyDate);
  const notifyAfterUtc = notifyDate.toISOString();
  const logStatus = isBackdatedInt ? 'committed' : 'grace_pending';

  const logId = makeId('hlg');

  await db
    .prepare(
      `INSERT INTO hifz_daily_logs (
         id, tenant_id, student_id, ustad_id, log_date, program_track,
         para_no, surah_name, ayah_from, ayah_to,
         sabaq_lines, sabqi_pages, manzil_para, manzil_quarters,
         quality_grade, grade_label, listener_type, mistakes_count,
         notes_ur, notify_after_utc, is_backdated, log_status, client_mutation_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      logId,
      tenantId,
      studentId,
      session.userId,
      logDate,
      student.program_track || 'hifz',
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
      notifyAfterSqlite,
      isBackdatedInt,
      logStatus,
      clientMutationId
    )
    .run();

  for (const m of cleanMistakes) {
    await db
      .prepare(
        `INSERT INTO hifz_mushaf_mistakes (
           id, tenant_id, hifz_log_id, student_id,
           mushaf_page, surah_ayah_word, arabic_word, mistake_type,
           clean_streak, is_resolved
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
      )
      .bind(
        makeId('mst'),
        tenantId,
        logId,
        studentId,
        m.mushafPage,
        m.surahAyahWord,
        m.arabicWord,
        m.mistakeType
      )
      .run();
  }

  const resolveMistakeIds = Array.isArray(body.resolveMistakeIds || body.resolve_mistake_ids)
    ? (body.resolveMistakeIds || body.resolve_mistake_ids).slice(0, 30)
    : [];
  let resolvedMistakesCount = 0;

  for (const rawMid of resolveMistakeIds) {
    const mid = sanitizeText(rawMid, 80);
    if (!mid) continue;
    const upd = await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = CASE WHEN clean_streak < 3 THEN 3 ELSE clean_streak + 1 END,
             is_resolved = 1
         WHERE id = ? AND tenant_id = ? AND student_id = ? AND is_resolved = 0`
      )
      .bind(mid, tenantId, studentId)
      .run();
    if (upd?.meta?.changes > 0) {
      resolvedMistakesCount += 1;
    }
  }

  // If student had a clean recitation (grade >= 4, 0 new mistakes), increment clean_streak on other unresolved words
  if (qualityGrade >= 4 && mistakesCount === 0 && cleanMistakes.length === 0) {
    await db
      .prepare(
        `UPDATE hifz_mushaf_mistakes
         SET clean_streak = clean_streak + 1,
             is_resolved = CASE WHEN (clean_streak + 1) >= 3 THEN 1 ELSE is_resolved END
         WHERE tenant_id = ? AND student_id = ? AND is_resolved = 0`
      )
      .bind(tenantId, studentId)
      .run();
  }

  const nextMemorizedParas =
    student.program_track === 'hifz'
      ? Math.max(Number(student.memorized_paras || 0), Math.max(0, paraNo - 1))
      : Number(student.memorized_paras || 0);

  await db
    .prepare(
      `UPDATE students_enrollment
       SET current_para = ?,
           memorized_paras = ?,
           current_surah = ?,
           current_ayah = ?
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(paraNo, nextMemorizedParas, surahName, ayahTo, studentId, tenantId)
    .run();

  const quarterNum = Math.min(4, Math.max(1, manzilQuarters || 1));
  const rawJuzCode = sanitizeText(body.juzQuarterCode || body.juz_quarter_code || '', 16);
  const juzQuarterCode = /^J\d{2}-Q[1-4]$/.test(rawJuzCode)
    ? rawJuzCode
    : `J${String(manzilPara).padStart(2, '0')}-Q${quarterNum}`;

  const existingCard = await db
    .prepare(
      `SELECT *
       FROM hifz_fsrs_memory
       WHERE tenant_id = ? AND student_id = ? AND juz_quarter_code = ?
       LIMIT 1`
    )
    .bind(tenantId, studentId, juzQuarterCode)
    .first();

  const nextFsrs = updateFsrsCard(existingCard, qualityGrade);

  await db
    .prepare(
      `INSERT INTO hifz_fsrs_memory (
         id, tenant_id, student_id, juz_quarter_code,
         stability_days, difficulty_score, retrievability_pct,
         reps_count, lapses_count, next_due_date, last_reviewed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(tenant_id, student_id, juz_quarter_code)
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
      existingCard ? existingCard.id : makeId('fsr'),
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

  const fsrsUpdated = {
    juzQuarterCode,
    ...nextFsrs
  };

  if (!isBackdatedInt) {
    const guardian = await db
      .prepare(
        `SELECT full_name_en, full_name_ur, whatsapp_e164
         FROM guardians_contacts
         WHERE tenant_id = ? AND student_id = ?
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    const recipientE164 = guardian?.whatsapp_e164 || '+917760490593';
    const guardianEn = guardian?.full_name_en || 'Respected Guardian';
    const guardianUr = guardian?.full_name_ur || 'محترم سرپرست';
    const gradeUr = GRADE_LABELS_UR[qualityGrade] || 'جید جداً';

    const messageEn =
      `Assalamu Alaikum ${guardianEn}. ${student.full_name_en} (Para ${paraNo}, ${surahName} ${ayahFrom}-${ayahTo}): Sabaq ${sabaqLines} lines, Sabqi ${sabqiPages} pages, Manzil Para ${manzilPara} (${manzilQuarters}q). Grade: ${gradeLabel}. Mistakes: ${mistakesCount}. Reply 1 for Sun Liya.`;
    const messageUr =
      `السلام علیکم ${guardianUr}۔ ${student.full_name_ur} (پارہ ${paraNo}، ${surahName}): سبق ${sabaqLines} سطریں، سبقی ${sabqiPages} صفحات، منزل پارہ ${manzilPara}۔ درجہ: ${gradeUr}۔ غلطیاں: ${mistakesCount}۔${notesUr ? ' نوٹ: ' + notesUr : ''} "سن لیا" کے لیے 1 لکھ کر بھیجیں۔`;

    await db
      .prepare(
        `INSERT OR IGNORE INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'daily_hifz_digest', ?, ?, ?, ?, 'pending_grace')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `hifz:${logId}`,
        recipientE164,
        studentId,
        messageEn,
        messageUr,
        JSON.stringify({
          logId,
          studentId,
          paraNo,
          sabaqLines,
          sabqiPages,
          manzilPara,
          qualityGrade,
          gradeLabel
        }),
        notifyAfterSqlite
      )
      .run();
  }

  await logAudit(
    db,
    tenantId,
    session.userId,
    session.activeRole,
    'HIFZ_LOG_CREATED',
    `hifz_daily_logs:${logId}`,
    {
      studentId,
      logDate,
      paraNo,
      sabaqLines,
      sabqiPages,
      manzilPara,
      qualityGrade,
      mistakesCount,
      isBackdated: Boolean(isBackdatedInt),
      juzQuarterCode
    }
  );

  return jsonResponse(
    {
      ok: true,
      logId,
      logStatus,
      notifyAfterUtc,
      graceSeconds: isBackdatedInt ? 0 : 300,
      cognitiveLoad,
      fsrsUpdated,
      pinnedMistakesCount: cleanMistakes.length,
      resolvedMistakesCount,
      isBackdated: Boolean(isBackdatedInt)
    },
    201,
    null,
    request,
    env
  );
}
