/**
 * GET /api/ustad/halqah
 * Live Ustad Halqah dashboard data: active residential students (Purdah-redacted),
 * today's attendance, Darul Iqamah presence, latest Hifz logs, Qaida/Nazirah progress,
 * unresolved Mushaf word mistakes, FSRS-6 due queue, N.I.O.S. curriculum, Anjuman logs,
 * and active 5-minute Undo grace Hifz logs.
 */

import { ROLE_GROUPS, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  handleOptions,
  jsonResponse,
  sanitizeText,
  todayIsoDate
} from '../../_lib/http.js';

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

function normalizeUtcIso(ts) {
  if (!ts) return null;
  const s = String(ts).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

function diffDaysBetweenIso(dueIso, refIso) {
  const a = Date.parse(`${dueIso}T00:00:00Z`);
  const b = Date.parse(`${refIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(
    request,
    env,
    [...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN],
    false
  );
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const url = new URL(request.url);
  const rawTrack = sanitizeText(url.searchParams.get('track') || 'all', 32).toLowerCase();
  const track = VALID_TRACKS.has(rawTrack) ? rawTrack : 'all';

  const currentToday = todayIsoDate();
  const rawDate = sanitizeText(url.searchParams.get('date') || currentToday, 20);
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : currentToday;

  const rawSession = sanitizeText(url.searchParams.get('session') || 'fajr_hifz', 40);
  const sessionCode = VALID_SESSIONS.has(rawSession) ? rawSession : 'fajr_hifz';

  const tenantId = session.tenantId;

  const studentsSql =
    track === 'all'
      ? `SELECT
           id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
           is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
           current_para, memorized_paras, current_surah, current_ayah,
           assigned_ustad_id, blood_group, allergy_notes, status
         FROM students_enrollment
         WHERE tenant_id = ? AND status = 'active'
         ORDER BY
           CASE program_track
             WHEN 'hifz' THEN 1
             WHEN 'nazirah_qaida' THEN 2
             WHEN 'tajweed' THEN 3
             ELSE 4
           END,
           gr_number ASC`
      : `SELECT
           id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
           is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
           current_para, memorized_paras, current_surah, current_ayah,
           assigned_ustad_id, blood_group, allergy_notes, status
         FROM students_enrollment
         WHERE tenant_id = ? AND status = 'active' AND program_track = ?
         ORDER BY gr_number ASC`;

  const studentsStmt =
    track === 'all'
      ? db.prepare(studentsSql).bind(tenantId)
      : db.prepare(studentsSql).bind(tenantId, track);

  const [
    staffProfile,
    studentsRes,
    attendanceRes,
    hostelRes,
    hifzLogsRes,
    qaidaRes,
    mistakesRes,
    fsrsRes,
    niosRes,
    anjumanRes,
    graceLogsRes
  ] = await Promise.all([
    db
      .prepare(
        `SELECT auto_mute_enabled
         FROM users_staff_profiles
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(session.userId, tenantId)
      .first(),
    studentsStmt.all(),
    db
      .prepare(
        `SELECT student_id, status, capture_method, marked_at
         FROM attendance_sessions
         WHERE tenant_id = ? AND attendance_date = ? AND session_code = ?`
      )
      .bind(tenantId, targetDate, sessionCode)
      .all(),
    db
      .prepare(
        `SELECT student_id, room_code, bed_code, bedding_status, presence_state,
                active_otp_code, active_pickup_person, leave_return_due
         FROM hostel_rooms_muster
         WHERE tenant_id = ?`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT
           id, student_id, ustad_id, log_date, program_track,
           para_no, surah_name, ayah_from, ayah_to,
           sabaq_lines, sabqi_pages, manzil_para, manzil_quarters,
           quality_grade, grade_label, listener_type, mistakes_count,
           notes_ur, notify_after_utc, is_backdated, log_status,
           parent_ack_at, created_at
         FROM hifz_daily_logs
         WHERE tenant_id = ? AND log_status != 'undone'
         ORDER BY log_date DESC, created_at DESC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur, updated_at
         FROM qaida_noorani_progress
         WHERE tenant_id = ?`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT id, hifz_log_id, student_id, mushaf_page, surah_ayah_word,
                arabic_word, mistake_type, clean_streak, is_resolved, created_at
         FROM hifz_mushaf_mistakes
         WHERE tenant_id = ? AND is_resolved = 0
         ORDER BY created_at DESC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT
           f.id, f.student_id, f.juz_quarter_code,
           f.stability_days, f.difficulty_score, f.retrievability_pct,
           f.reps_count, f.lapses_count, f.next_due_date, f.last_reviewed_at,
           s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
           s.program_track, s.current_para
         FROM hifz_fsrs_memory f
         INNER JOIN students_enrollment s ON s.id = f.student_id
         WHERE f.tenant_id = ? AND s.status = 'active'
         ORDER BY f.next_due_date ASC, f.retrievability_pct ASC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT
           b.id, b.darjah_level, b.kitab_name_en, b.kitab_name_ur, b.ustad_id,
           b.total_pages, b.pages_completed, b.expected_pct, b.pacing_status,
           b.is_phase2, b.updated_at,
           u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
         FROM darse_nizami_books b
         LEFT JOIN users_staff_profiles u ON u.id = b.ustad_id
         WHERE b.tenant_id = ?
         ORDER BY b.is_phase2 ASC, b.darjah_level ASC, b.id ASC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT
           q.id, q.student_id, q.saami_student_id, q.judge_ustad_id,
           q.activity_type, q.category_code, q.tested_juz,
           q.prompts_passed, q.total_prompts, q.remarks_ur, q.conducted_at,
           s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
           sa.full_name_en AS saami_name_en, sa.full_name_ur AS saami_name_ur,
           u.full_name_en AS judge_name_en
         FROM hifz_saami_quizzes q
         INNER JOIN students_enrollment s ON s.id = q.student_id
         LEFT JOIN students_enrollment sa ON sa.id = q.saami_student_id
         LEFT JOIN users_staff_profiles u ON u.id = q.judge_ustad_id
         WHERE q.tenant_id = ?
         ORDER BY q.conducted_at DESC
         LIMIT 25`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT
           l.id, l.student_id, l.ustad_id, l.log_date, l.para_no, l.surah_name,
           l.ayah_from, l.ayah_to, l.sabaq_lines, l.sabqi_pages, l.manzil_para,
           l.manzil_quarters, l.quality_grade, l.grade_label, l.mistakes_count,
           l.notes_ur, l.notify_after_utc, l.log_status, l.created_at,
           s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur
         FROM hifz_daily_logs l
         INNER JOIN students_enrollment s ON s.id = l.student_id
         WHERE l.tenant_id = ?
           AND l.log_status = 'grace_pending'
           AND datetime(l.notify_after_utc) > datetime('now')
         ORDER BY l.created_at DESC`
      )
      .bind(tenantId)
      .all()
  ]);

  const attendanceByStudent = new Map();
  for (const row of attendanceRes?.results || []) {
    attendanceByStudent.set(row.student_id, row);
  }

  const hostelByStudent = new Map();
  for (const row of hostelRes?.results || []) {
    hostelByStudent.set(row.student_id, row);
  }

  const latestLogByStudent = new Map();
  for (const row of hifzLogsRes?.results || []) {
    if (!latestLogByStudent.has(row.student_id)) {
      latestLogByStudent.set(row.student_id, {
        ...row,
        notify_after_utc: normalizeUtcIso(row.notify_after_utc)
      });
    }
  }

  const qaidaByStudent = new Map();
  for (const row of qaidaRes?.results || []) {
    qaidaByStudent.set(row.student_id, row);
  }

  const mistakesByStudent = new Map();
  for (const row of mistakesRes?.results || []) {
    if (!mistakesByStudent.has(row.student_id)) {
      mistakesByStudent.set(row.student_id, []);
    }
    mistakesByStudent.get(row.student_id).push(row);
  }

  const fsrsDueByStudent = new Map();
  const fsrsQueue = [];
  for (const card of fsrsRes?.results || []) {
    const isDue = card.next_due_date <= targetDate;
    const daysOverdue = Math.max(0, diffDaysBetweenIso(card.next_due_date, targetDate));
    const enriched = {
      ...card,
      isDue,
      isOverdue: card.next_due_date < targetDate,
      daysOverdue
    };
    if (isDue) {
      fsrsQueue.push(enriched);
      if (!fsrsDueByStudent.has(card.student_id)) {
        fsrsDueByStudent.set(card.student_id, []);
      }
      fsrsDueByStudent.get(card.student_id).push(enriched);
    }
  }

  const students = (studentsRes?.results || []).map((raw) => {
    const safeStudent = redactStudentForRole(raw, session.activeRole);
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

  const niosCurriculum = (niosRes?.results || []).map((book) => {
    const total = Number(book.total_pages || 1);
    const completed = Number(book.pages_completed || 0);
    return {
      ...book,
      completionPct: Math.min(100, Math.round((completed / total) * 1000) / 10)
    };
  });

  const nowMs = Date.now();
  const activeGraceLogs = (graceLogsRes?.results || []).map((row) => {
    const iso = normalizeUtcIso(row.notify_after_utc);
    const targetMs = iso ? Date.parse(iso) : nowMs;
    const graceSecondsRemaining = Number.isFinite(targetMs)
      ? Math.max(0, Math.floor((targetMs - nowMs) / 1000))
      : 0;
    return {
      ...row,
      notify_after_utc: iso,
      graceSecondsRemaining
    };
  });

  return jsonResponse(
    {
      ok: true,
      todayIso: targetDate,
      currentTodayIso: currentToday,
      sessionCode,
      track,
      autoMuteEnabled: Boolean(staffProfile ? staffProfile.auto_mute_enabled : 1),
      students,
      fsrsQueue,
      niosCurriculum,
      recentAnjuman: anjumanRes?.results || [],
      activeGraceLogs
    },
    200,
    null,
    request,
    env
  );
}
