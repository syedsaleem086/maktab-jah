/**
 * GET /api/parent/overview
 * Family-friendly Parent Portal overview for linked residential children (with sibling switcher).
 * Uses 100% static parameterized SQL, hides 5-minute Undo grace Hifz logs & pending WhatsApp alerts,
 * and falls back to SQLite UTC date('now') when IST crosses midnight before fresh attendance.
 */

import { ROLE_GROUPS, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import { handleOptions, jsonResponse, todayIsoDate } from '../../_lib/http.js';

const PREVIEW_GUARDIAN_USER_ID = 'usr-parent-imran';

const ATTENDANCE_LABELS_UR = {
  present: 'حاضر ہیں',
  absent: 'غیر حاضر درج ہوئے ہیں',
  late: 'تھوڑی تاخیر سے حاضر ہوئے',
  home_leave_otp: 'منظور شدہ گھریلو رخصت پر ہیں',
  clinic_vehicle_visit: 'مدرسہ گاڑی سے کلینک گئے ہیں',
  unmarked: 'آج کی حاضری جلد اپڈیٹ ہوگی'
};

const GRADE_LABELS_UR = {
  5: 'ممتاز',
  4: 'جید جداً',
  3: 'جید',
  2: 'توجہ درکار',
  1: 'دوبارہ مشق'
};

const QAIDA_EDITION_UR = {
  noorani_17: 'نورانی قاعدہ',
  yassarnal_quran: 'یسرنا القرآن',
  nazirah_30_para: 'ناظرہ قرآنِ مجید',
  tajweed_hafs_hadar: 'تجوید بروایتِ حفص'
};

const MAKHARIJ_BADGE_UR = {
  learning: 'مشق جاری ہے',
  needs_drill: 'اضافی مشق درکار ہے',
  proficient: 'عمدہ مخارج کے ساتھ پختہ',
  ready_for_hifz: 'ماشاءاللہ حفظ کے لیے تیار'
};

const HOSTEL_STATE_UR = {
  in_hostel: 'دارالاقامہ میں خیریت سے موجود ہیں',
  approved_home_leave_otp: 'منظور شدہ رخصت پر او ٹی پی کے ساتھ درج ہیں',
  clinic_vehicle_trip: 'استاد کی نگرانی میں کلینک کے لیے روانہ ہیں',
  excursion_group: 'مدرسہ کے اجتماعی تفریحی پروگرام میں شریک ہیں',
  overdue_return: 'رخصت سے واپسی کا وقت گزر چکا ہے'
};

function buildUrduAudioScript(childData, guardianNameUr) {
  const { student, todayAttendance, recentHifzLogs, qaidaProgress, pinnedMistakes, hostelStatus } = childData;
  const greeting = `السلام علیکم ورحمۃ اللہ وبرکاتہ، محترم ${guardianNameUr || 'سرپرست صاحب'}۔`;
  const childName = student.full_name_ur || student.full_name_en;
  const attStatus = todayAttendance ? todayAttendance.status : 'unmarked';
  const parts = [greeting, `آپ کے فرزند ${childName} آج ${ATTENDANCE_LABELS_UR[attStatus] || ATTENDANCE_LABELS_UR.unmarked}۔`];

  if (recentHifzLogs.length > 0) {
    const latest = recentHifzLogs[0];
    const gradeUr = GRADE_LABELS_UR[Number(latest.quality_grade)] || 'جید جداً';
    parts.push(
      `حفظ کی تازہ رپورٹ کے مطابق پارہ ${latest.para_no} میں سبق ${latest.sabaq_lines} سطریں، سبقی ${latest.sabqi_pages} صفحات اور منزل پارہ ${latest.manzil_para || latest.para_no} سنایا۔ درجہ ${gradeUr} رہا۔`
    );
    if (latest.notes_ur) parts.push(`استادِ محترم کی رائے: ${latest.notes_ur}`);
  } else if (qaidaProgress) {
    const edUr = QAIDA_EDITION_UR[qaidaProgress.qaida_edition] || 'نورانی قاعدہ';
    const badgeUr = MAKHARIJ_BADGE_UR[qaidaProgress.makharij_badge] || 'مشق جاری ہے';
    const unitLabel =
      qaidaProgress.qaida_edition === 'noorani_17' || qaidaProgress.qaida_edition === 'yassarnal_quran'
        ? `تختی ${qaidaProgress.current_takhti}`
        : `پارہ ${qaidaProgress.current_takhti}`;
    parts.push(`${edUr} میں ${unitLabel} پر تعلیم جاری ہے اور مخارج کی کیفیت: ${badgeUr}۔`);
    if (qaidaProgress.remarks_ur) parts.push(`استادِ محترم کی رائے: ${qaidaProgress.remarks_ur}`);
  } else {
    parts.push(`اس وقت پارہ ${student.current_para || 1} اور این آئی او ایس جماعت ${student.nios_class || 5} میں تعلیم جاری ہے۔`);
  }

  if (pinnedMistakes.length > 0) {
    parts.push(`تلاوت میں ${pinnedMistakes.length} الفاظ پر خصوصی توجہ کی نشاندہی کی گئی ہے، براہِ کرم دعا اور حوصلہ افزائی فرمائیں۔`);
  }

  const presenceKey = hostelStatus ? hostelStatus.presence_state : 'in_hostel';
  parts.push(`الحمدللہ، ${childName} ${HOSTEL_STATE_UR[presenceKey] || HOSTEL_STATE_UR.in_hostel}۔ جزاک اللہ خیراً۔`);
  return parts.join(' ');
}

function groupByStudent(rows, limitPerStudent = 0) {
  const map = new Map();
  for (const r of rows || []) {
    if (!map.has(r.student_id)) map.set(r.student_id, []);
    const arr = map.get(r.student_id);
    if (limitPerStudent === 0 || arr.length < limitPerStudent) arr.push(r);
  }
  return map;
}

function indexByStudent(rows) {
  const map = new Map();
  for (const r of rows || []) map.set(r.student_id, r);
  return map;
}

async function fetchChildrenAcademic(db, tenantId, guardianUserId, todayIso) {
  return Promise.all([
    db
      .prepare(
        `SELECT student_id, attendance_date, session_code, status, capture_method, marked_at
         FROM attendance_sessions
         WHERE tenant_id = ? AND attendance_date = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY marked_at DESC`
      )
      .bind(tenantId, todayIso, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT l.id, l.student_id, l.log_date, l.program_track, l.para_no, l.surah_name,
                l.ayah_from, l.ayah_to, l.sabaq_lines, l.sabqi_pages, l.manzil_para,
                l.manzil_quarters, l.quality_grade, l.grade_label, l.listener_type,
                l.mistakes_count, l.notes_ur, l.log_status, l.parent_ack_at, l.created_at,
                u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
         FROM hifz_daily_logs l
         LEFT JOIN users_staff_profiles u ON u.id = l.ustad_id
         WHERE l.tenant_id = ?
           AND l.student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
           AND l.log_status != 'undone'
           AND NOT (l.log_status = 'grace_pending' AND datetime(l.notify_after_utc) > datetime('now'))
         ORDER BY l.log_date DESC, l.created_at DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur, updated_at
         FROM qaida_noorani_progress
         WHERE tenant_id = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT id, hifz_log_id, student_id, mushaf_page, surah_ayah_word,
                arabic_word, mistake_type, clean_streak, is_resolved, created_at
         FROM hifz_mushaf_mistakes
         WHERE tenant_id = ? AND is_resolved = 0
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY created_at DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT e.id, e.student_id, e.exam_mode, e.hijri_month, e.subject_title,
                e.marks_obtained, e.max_marks, e.grade_tier, e.senior_ustad_notes, e.recorded_at,
                u.full_name_en AS examiner_name_en
         FROM exams_blind_grading e
         LEFT JOIN users_staff_profiles u ON u.id = e.examiner_ustad_id
         WHERE e.tenant_id = ?
           AND e.student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY e.recorded_at DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT q.id, q.student_id, q.activity_type, q.category_code, q.tested_juz,
                q.prompts_passed, q.total_prompts, q.remarks_ur, q.conducted_at,
                u.full_name_en AS judge_name_en
         FROM hifz_saami_quizzes q
         LEFT JOIN users_staff_profiles u ON u.id = q.judge_ustad_id
         WHERE q.tenant_id = ?
           AND q.student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY q.conducted_at DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all()
  ]);
}

async function fetchChildrenOpsFinance(db, tenantId, guardianUserId) {
  return Promise.all([
    db
      .prepare(
        `SELECT student_id, room_code, bed_code, bedding_status, last_laundry_at,
                presence_state, active_otp_code, active_pickup_person, leave_return_due, last_muster_at
         FROM hostel_rooms_muster
         WHERE tenant_id = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT id, invoice_no, student_id, billing_month, title_en,
                amount_minor, paid_minor, payment_status, payment_mode,
                bank_ref_matched, receipt_serial, created_at
         FROM fee_invoices_ledgers
         WHERE tenant_id = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY billing_month DESC, created_at DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT id, student_id, txn_type, item_note, amount_minor,
                running_balance_minor, weekly_cap_minor, created_at
         FROM canteen_prepaid_wallets
         WHERE tenant_id = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY created_at DESC, rowid DESC`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT id, student_id, requested_waiver_pct, reason_private,
                funding_source, status, review_note, created_at, updated_at
         FROM fee_muafi_requests
         WHERE tenant_id = ? AND guardian_user_id = ?
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY created_at DESC`
      )
      .bind(tenantId, guardianUserId, tenantId, guardianUserId)
      .all(),
    db
      .prepare(
        `SELECT w.id, w.student_id, w.template_key, w.message_en, w.message_ur,
                w.delivery_state, w.send_after_utc, w.created_at,
                s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur
         FROM sync_whatsapp_outbox w
         LEFT JOIN students_enrollment s ON s.id = w.student_id
         WHERE w.tenant_id = ?
           AND w.student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
           AND w.channel_type = 'whatsapp_cloud'
           AND w.delivery_state != 'cancelled_undo'
           AND NOT (w.delivery_state = 'pending_grace' AND datetime(w.send_after_utc) > datetime('now'))
         ORDER BY w.created_at DESC
         LIMIT 30`
      )
      .bind(tenantId, tenantId, guardianUserId)
      .all()
  ]);
}

async function fetchChildrenRecords(db, tenantId, guardianUserId, todayIso) {
  const [academic, opsFinance] = await Promise.all([
    fetchChildrenAcademic(db, tenantId, guardianUserId, todayIso),
    fetchChildrenOpsFinance(db, tenantId, guardianUserId)
  ]);
  return [...academic, ...opsFinance];
}

function buildChildOverview(row, maps, guardianNameUr) {
  const safeStudent = redactStudentForRole(
    {
      id: row.id,
      gr_number: row.gr_number,
      full_name_en: row.full_name_en,
      full_name_ur: row.full_name_ur,
      dob: row.dob,
      gender_wing: row.gender_wing,
      program_track: row.program_track,
      nios_class: row.nios_class,
      current_para: row.current_para,
      memorized_paras: row.memorized_paras,
      current_surah: row.current_surah,
      current_ayah: row.current_ayah,
      assigned_ustad_id: row.assigned_ustad_id,
      assigned_ustad_name_en: row.assigned_ustad_name_en || '',
      assigned_ustad_name_ur: row.assigned_ustad_name_ur || '',
      blood_group: row.blood_group,
      allergy_notes: row.allergy_notes,
      status: row.status
    },
    'parent'
  );

  const attList = maps.attMap.get(row.id) || [];
  const feeInvoices = (maps.invoicesMap.get(row.id) || []).map((inv) => ({
    ...inv,
    amountInr: Math.round(Number(inv.amount_minor || 0)) / 100,
    paidInr: Math.round(Number(inv.paid_minor || 0)) / 100,
    dueInr: Math.max(0, Math.round(Number(inv.amount_minor || 0) - Number(inv.paid_minor || 0)) / 100)
  }));
  const walletHistory = (maps.walletsMap.get(row.id) || []).map((w) => ({
    ...w,
    amountInr: Math.round(Number(w.amount_minor || 0)) / 100,
    runningBalanceInr: Math.round(Number(w.running_balance_minor || 0)) / 100
  }));
  const walletBalanceMinor = walletHistory.length > 0 ? Number(walletHistory[0].running_balance_minor || 0) : 0;

  const childPayload = {
    student: safeStudent,
    todayAttendance: attList.find((a) => a.session_code === 'fajr_hifz') || attList[0] || null,
    todayAttendanceList: attList,
    recentHifzLogs: maps.hifzMap.get(row.id) || [],
    qaidaProgress: maps.qaidaMap.get(row.id) || null,
    pinnedMistakes: maps.mistakesMap.get(row.id) || [],
    recentExams: maps.examsMap.get(row.id) || [],
    recentAnjuman: maps.anjumanMap.get(row.id) || [],
    hostelStatus: maps.hostelMap.get(row.id) || null,
    feeInvoices,
    walletBalanceMinor,
    walletBalanceInr: Math.round(walletBalanceMinor) / 100,
    walletHistory,
    muafiRequests: maps.muafiMap.get(row.id) || []
  };

  childPayload.urduAudioScript = buildUrduAudioScript(childPayload, guardianNameUr);
  return childPayload;
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, ROLE_GROUPS.PARENT, false);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const tenantId = session.tenantId;
  const todayIso = todayIsoDate();
  let effectiveGuardianUserId = session.userId;
  let isPreviewMode = false;

  if (session.activeRole === 'shariah_lead') {
    const ownLink = await db
      .prepare('SELECT id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ? LIMIT 1')
      .bind(tenantId, session.userId)
      .first();
    if (!ownLink) {
      effectiveGuardianUserId = PREVIEW_GUARDIAN_USER_ID;
      isPreviewMode = true;
    }
  }

  const linkedRes = await db
    .prepare(
      `SELECT g.id AS guardian_link_id, g.relation_type, g.full_name_en AS guardian_name_en,
              g.full_name_ur AS guardian_name_ur, g.whatsapp_e164 AS guardian_whatsapp_e164,
              g.preferred_lang, g.digest_time_local,
              s.id, s.tenant_id, s.gr_number, s.full_name_en, s.full_name_ur,
              s.dob, s.gender_wing, s.program_track, s.nios_class, s.current_para,
              s.memorized_paras, s.current_surah, s.current_ayah, s.assigned_ustad_id,
              s.blood_group, s.allergy_notes, s.status,
              u.full_name_en AS assigned_ustad_name_en, u.full_name_ur AS assigned_ustad_name_ur
       FROM guardians_contacts g
       INNER JOIN students_enrollment s ON s.id = g.student_id
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       WHERE g.tenant_id = ? AND g.guardian_user_id = ?
       ORDER BY s.gr_number ASC`
    )
    .bind(tenantId, effectiveGuardianUserId)
    .all();

  const linkedRows = linkedRes?.results || [];
  const guardianInfo =
    linkedRows.length > 0
      ? {
          userId: effectiveGuardianUserId,
          fullNameEn: linkedRows[0].guardian_name_en,
          fullNameUr: linkedRows[0].guardian_name_ur,
          whatsappE164: linkedRows[0].guardian_whatsapp_e164,
          preferredLang: linkedRows[0].preferred_lang || 'ur',
          digestTimeLocal: linkedRows[0].digest_time_local || '19:30'
        }
      : {
          userId: effectiveGuardianUserId,
          fullNameEn: session.fullNameEn,
          fullNameUr: session.fullNameUr,
          whatsappE164: session.phoneE164,
          preferredLang: 'ur',
          digestTimeLocal: '19:30'
        };

  if (linkedRows.length === 0) {
    return jsonResponse({ ok: true, todayIso, isPreviewMode, guardian: guardianInfo, children: [], whatsappHistory: [] }, 200, null, request, env);
  }

  const [attendanceRes, hifzRes, qaidaRes, mistakesRes, examsRes, anjumanRes, hostelRes, invoicesRes, walletsRes, muafiRes, whatsappRes] =
    await fetchChildrenRecords(db, tenantId, effectiveGuardianUserId, todayIso);

  let attRows = attendanceRes?.results || [];
  if (attRows.length === 0) {
    const utcAttRes = await db
      .prepare(
        `SELECT student_id, attendance_date, session_code, status, capture_method, marked_at
         FROM attendance_sessions
         WHERE tenant_id = ? AND attendance_date = date('now')
           AND student_id IN (SELECT student_id FROM guardians_contacts WHERE tenant_id = ? AND guardian_user_id = ?)
         ORDER BY marked_at DESC`
      )
      .bind(tenantId, tenantId, effectiveGuardianUserId)
      .all();
    attRows = utcAttRes?.results || [];
  }

  const maps = {
    attMap: groupByStudent(attRows, 0),
    hifzMap: groupByStudent(hifzRes?.results, 5),
    mistakesMap: groupByStudent(mistakesRes?.results, 20),
    examsMap: groupByStudent(examsRes?.results, 8),
    anjumanMap: groupByStudent(anjumanRes?.results, 8),
    invoicesMap: groupByStudent(invoicesRes?.results, 12),
    walletsMap: groupByStudent(walletsRes?.results, 15),
    muafiMap: groupByStudent(muafiRes?.results, 10),
    qaidaMap: indexByStudent(qaidaRes?.results),
    hostelMap: indexByStudent(hostelRes?.results)
  };

  const children = linkedRows.map((row) => buildChildOverview(row, maps, guardianInfo.fullNameUr));
  return jsonResponse({ ok: true, todayIso, isPreviewMode, guardian: guardianInfo, children, whatsappHistory: whatsappRes?.results || [] }, 200, null, request, env);
}
