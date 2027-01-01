/**
 * GET /api/ustad/halqah
 * Live Ustad Halqah dashboard: active students (Purdah + wing-scoped, no Sayyid flag),
 * today's attendance (with IST/UTC fallback), Darul Iqamah presence, Hifz/Qaida progress,
 * unresolved Mushaf mistakes, FSRS-6 due queue, N.I.O.S. curriculum, Anjuman logs,
 * Parent Callback Queue (Purdah phone-masked), and active 5-minute Undo grace logs.
 */

import { ROLE_GROUPS, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  diffDaysBetweenIso,
  getWingScope,
  isValidIsoDate,
  maskPhoneForPurdah,
  normalizeUtcIso
} from '../../_lib/admin_helpers.js';
import {
  handleOptions,
  jsonResponse,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

const HALQAH_ROLES = Array.from(new Set([...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN]));
const VALID_TRACKS = new Set(['all', 'hifz', 'nazirah_qaida', 'tajweed']);
const VALID_SESSIONS = new Set([
  'fajr_hifz',
  'morning_nios_1_10',
  'zuhr_jamaat',
  'asr_tajweed_nazirah',
  'weekly_anjuman',
  'sports_day',
  'isha_muster'
]);

function indexByKey(rows, keyName) {
  const map = new Map();
  for (const row of rows || []) {
    if (!map.has(row[keyName])) map.set(row[keyName], row);
  }
  return map;
}

function groupByKey(rows, keyName) {
  const map = new Map();
  for (const row of rows || []) {
    if (!map.has(row[keyName])) map.set(row[keyName], []);
    map.get(row[keyName]).push(row);
  }
  return map;
}

function buildFsrsQueues(fsrsRows, targetDate) {
  const fsrsDueByStudent = new Map();
  const fsrsQueue = [];
  for (const card of fsrsRows || []) {
    const isDue = card.next_due_date <= targetDate;
    if (!isDue) continue;
    const enriched = {
      ...card,
      isDue: true,
      isOverdue: card.next_due_date < targetDate,
      daysOverdue: Math.max(0, diffDaysBetweenIso(card.next_due_date, targetDate))
    };
    fsrsQueue.push(enriched);
    if (!fsrsDueByStudent.has(card.student_id)) fsrsDueByStudent.set(card.student_id, []);
    fsrsDueByStudent.get(card.student_id).push(enriched);
  }
  return { fsrsQueue, fsrsDueByStudent };
}

async function fetchHalqahCore(db, tenantId, userId, wingScope, track, targetDate, sessionCode) {
  return Promise.all([
    db.prepare('SELECT auto_mute_enabled FROM users_staff_profiles WHERE id = ? AND tenant_id = ? LIMIT 1').bind(userId, tenantId).first(),
    db
      .prepare(
        `SELECT id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
                nfc_qr_uid, program_track, nios_class, current_para, memorized_paras,
                current_surah, current_ayah, assigned_ustad_id, blood_group, allergy_notes, status
         FROM students_enrollment
         WHERE tenant_id = ?
           AND status = 'active'
           AND (? = 'all' OR program_track = ?)
           AND (? = 'shared_admin' OR gender_wing = ?)
         ORDER BY CASE program_track WHEN 'hifz' THEN 1 WHEN 'nazirah_qaida' THEN 2 WHEN 'tajweed' THEN 3 ELSE 4 END, gr_number ASC`
      )
      .bind(tenantId, track, track, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT a.student_id, a.status, a.capture_method, a.marked_at
         FROM attendance_sessions a
         INNER JOIN students_enrollment s ON s.id = a.student_id
         WHERE a.tenant_id = ? AND a.attendance_date = ? AND a.session_code = ?
           AND (? = 'shared_admin' OR s.gender_wing = ?)`
      )
      .bind(tenantId, targetDate, sessionCode, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT h.student_id, h.room_code, h.bed_code, h.bedding_status, h.presence_state,
                h.active_pickup_person, h.leave_return_due
         FROM hostel_rooms_muster h
         INNER JOIN students_enrollment s ON s.id = h.student_id
         WHERE h.tenant_id = ? AND (? = 'shared_admin' OR s.gender_wing = ?)`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT l.id, l.student_id, l.ustad_id, l.log_date, l.program_track,
                l.para_no, l.surah_name, l.ayah_from, l.ayah_to,
                l.sabaq_lines, l.sabqi_pages, l.manzil_para, l.manzil_quarters,
                l.quality_grade, l.grade_label, l.listener_type, l.mistakes_count,
                l.notes_ur, l.notify_after_utc, l.is_backdated, l.log_status,
                l.parent_ack_at, l.created_at
         FROM hifz_daily_logs l
         INNER JOIN students_enrollment s ON s.id = l.student_id
         WHERE l.tenant_id = ? AND l.log_status != 'undone'
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY l.log_date DESC, l.created_at DESC`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db.prepare('SELECT id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur, updated_at FROM qaida_noorani_progress WHERE tenant_id = ?').bind(tenantId).all()
  ]);
}

async function fetchHalqahSecondary(db, tenantId, wingScope) {
  return Promise.all([
    db
      .prepare(
        `SELECT m.id, m.hifz_log_id, m.student_id, m.mushaf_page, m.surah_ayah_word,
                m.arabic_word, m.mistake_type, m.clean_streak, m.is_resolved, m.created_at
         FROM hifz_mushaf_mistakes m
         INNER JOIN students_enrollment s ON s.id = m.student_id
         WHERE m.tenant_id = ? AND m.is_resolved = 0
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY m.created_at DESC`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT f.id, f.student_id, f.juz_quarter_code, f.stability_days, f.difficulty_score,
                f.retrievability_pct, f.reps_count, f.lapses_count, f.next_due_date, f.last_reviewed_at,
                s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
                s.program_track, s.current_para
         FROM hifz_fsrs_memory f
         INNER JOIN students_enrollment s ON s.id = f.student_id
         WHERE f.tenant_id = ? AND s.status = 'active'
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY f.next_due_date ASC, f.retrievability_pct ASC`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT b.id, b.darjah_level, b.kitab_name_en, b.kitab_name_ur, b.ustad_id,
                b.total_pages, b.pages_completed, b.expected_pct, b.pacing_status,
                b.is_phase2, b.updated_at,
                u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
         FROM darse_nizami_books b
         LEFT JOIN users_staff_profiles u ON u.id = b.ustad_id
         WHERE b.tenant_id = ? ORDER BY b.is_phase2 ASC, b.darjah_level ASC, b.id ASC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT q.id, q.student_id, q.saami_student_id, q.judge_ustad_id,
                q.activity_type, q.category_code, q.tested_juz,
                q.prompts_passed, q.total_prompts, q.remarks_ur, q.conducted_at,
                s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
                sa.full_name_en AS saami_name_en, sa.full_name_ur AS saami_name_ur,
                u.full_name_en AS judge_name_en
         FROM hifz_saami_quizzes q
         INNER JOIN students_enrollment s ON s.id = q.student_id
         LEFT JOIN students_enrollment sa ON sa.id = q.saami_student_id
         LEFT JOIN users_staff_profiles u ON u.id = q.judge_ustad_id
         WHERE q.tenant_id = ? AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY q.conducted_at DESC LIMIT 25`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT l.id, l.student_id, l.ustad_id, l.log_date, l.para_no, l.surah_name,
                l.ayah_from, l.ayah_to, l.sabaq_lines, l.sabqi_pages, l.manzil_para,
                l.manzil_quarters, l.quality_grade, l.grade_label, l.mistakes_count,
                l.notes_ur, l.notify_after_utc, l.log_status, l.created_at,
                s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur
         FROM hifz_daily_logs l
         INNER JOIN students_enrollment s ON s.id = l.student_id
         WHERE l.tenant_id = ? AND l.log_status = 'grace_pending'
           AND datetime(l.notify_after_utc) > datetime('now')
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY l.created_at DESC`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    db
      .prepare(
        `SELECT w.id, w.student_id, w.recipient_e164, w.message_en, w.message_ur,
                w.delivery_state, w.created_at,
                s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur
         FROM sync_whatsapp_outbox w
         INNER JOIN students_enrollment s ON s.id = w.student_id
         WHERE w.tenant_id = ?
           AND w.template_key = 'ustad_callback_ticket'
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY w.created_at DESC
         LIMIT 20`
      )
      .bind(tenantId, wingScope, wingScope)
      .all()
  ]);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

function formatHalqahPayload(rawData, sessionRole, targetDate) {
  const { studentsRows, attRows, hostelRows, hifzRows, qaidaRows, mistakesRows, fsrsRows, niosRows, graceRows, callbackRows } = rawData;
  const attendanceByStudent = indexByKey(attRows, 'student_id');
  const hostelByStudent = indexByKey(hostelRows, 'student_id');
  const qaidaByStudent = indexByKey(qaidaRows, 'student_id');
  const mistakesByStudent = groupByKey(mistakesRows, 'student_id');
  const latestLogByStudent = new Map();
  for (const row of hifzRows || []) {
    if (!latestLogByStudent.has(row.student_id)) {
      latestLogByStudent.set(row.student_id, { ...row, notify_after_utc: normalizeUtcIso(row.notify_after_utc) });
    }
  }

  const { fsrsQueue, fsrsDueByStudent } = buildFsrsQueues(fsrsRows, targetDate);
  const students = (studentsRows || []).map((raw) => {
    const safeStudent = redactStudentForRole(raw, sessionRole);
    const att = attendanceByStudent.get(raw.id) || null;
    const hostel = hostelByStudent.get(raw.id) || null;
    return {
      ...safeStudent,
      todayAttendanceStatus: att ? att.status : 'unmarked',
      todayAttendanceCaptureMethod: att ? att.capture_method : null,
      hostelPresenceState: hostel ? hostel.presence_state : 'in_hostel',
      hostelRoomCode: hostel ? hostel.room_code : null,
      hostelBedCode: hostel ? hostel.bed_code : null,
      latestHifzLog: latestLogByStudent.get(raw.id) || null,
      qaidaProgress: qaidaByStudent.get(raw.id) || null,
      unresolvedMistakes: mistakesByStudent.get(raw.id) || [],
      fsrsDueCards: fsrsDueByStudent.get(raw.id) || []
    };
  });

  const nowMs = Date.now();
  const activeGraceLogs = (graceRows || []).map((row) => {
    const iso = normalizeUtcIso(row.notify_after_utc);
    const targetMs = iso ? Date.parse(iso) : nowMs;
    return { ...row, notify_after_utc: iso, graceSecondsRemaining: Number.isFinite(targetMs) ? Math.max(0, Math.floor((targetMs - nowMs) / 1000)) : 0 };
  });

  const callbackTickets = (callbackRows || []).map((row) => ({
    id: row.id,
    studentId: row.student_id,
    grNumber: row.gr_number,
    studentNameEn: row.student_name_en,
    studentNameUr: row.student_name_ur,
    guardianPhoneMasked: maskPhoneForPurdah(row.recipient_e164),
    messageEn: row.message_en,
    messageUr: row.message_ur,
    deliveryState: row.delivery_state,
    createdAt: row.created_at
  }));

  const niosCurriculum = (niosRows || []).map((book) => ({
    ...book,
    completionPct: Math.min(100, Math.round((Number(book.pages_completed || 0) / Math.max(1, Number(book.total_pages || 1))) * 1000) / 10)
  }));

  return { students, fsrsQueue, niosCurriculum, activeGraceLogs, callbackTickets };
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, HALQAH_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;
  const wingScope = getWingScope(session);
  const url = new URL(request.url);

  const rawTrack = sanitizeText(url.searchParams.get('track') || 'all', 32).toLowerCase();
  const track = VALID_TRACKS.has(rawTrack) ? rawTrack : 'all';
  const currentToday = todayIsoDate();
  const rawDate = sanitizeText(url.searchParams.get('date') || currentToday, 20);
  const targetDate = isValidIsoDate(rawDate) ? rawDate : currentToday;
  const rawSession = sanitizeText(url.searchParams.get('session') || 'fajr_hifz', 40);
  const sessionCode = VALID_SESSIONS.has(rawSession) ? rawSession : 'fajr_hifz';

  const [core, secondary] = await Promise.all([
    fetchHalqahCore(db, tenantId, session.userId, wingScope, track, targetDate, sessionCode),
    fetchHalqahSecondary(db, tenantId, wingScope)
  ]);

  const [staffProfile, studentsRes, attendanceRes, hostelRes, hifzLogsRes, qaidaRes] = core;
  const [mistakesRes, fsrsRes, niosRes, anjumanRes, graceLogsRes, callbackRes] = secondary;

  let attRows = attendanceRes?.results || [];
  if (targetDate === currentToday && attRows.length === 0) {
    const utcRes = await db
      .prepare(
        `SELECT a.student_id, a.status, a.capture_method, a.marked_at
         FROM attendance_sessions a
         INNER JOIN students_enrollment s ON s.id = a.student_id
         WHERE a.tenant_id = ? AND a.attendance_date = date('now') AND a.session_code = ?
           AND (? = 'shared_admin' OR s.gender_wing = ?)`
      )
      .bind(tenantId, sessionCode, wingScope, wingScope)
      .all();
    attRows = utcRes?.results || [];
  }

  const formatted = formatHalqahPayload(
    {
      studentsRows: studentsRes?.results,
      attRows,
      hostelRows: hostelRes?.results,
      hifzRows: hifzLogsRes?.results,
      qaidaRows: qaidaRes?.results,
      mistakesRows: mistakesRes?.results,
      fsrsRows: fsrsRes?.results,
      niosRows: niosRes?.results,
      graceRows: graceLogsRes?.results,
      callbackRows: callbackRes?.results
    },
    session.activeRole,
    targetDate
  );

  return jsonResponse(
    {
      ok: true,
      todayIso: targetDate,
      currentTodayIso: currentToday,
      sessionCode,
      track,
      autoMuteEnabled: Boolean(staffProfile ? staffProfile.auto_mute_enabled : 1),
      ...formatted,
      recentAnjuman: anjumanRes?.results || []
    },
    200,
    null,
    request,
    env
  );
}
