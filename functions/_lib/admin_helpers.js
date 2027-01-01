/**
 * Shared Pure-ESM Helpers for Admin, Ustad, Parent, and CSV Export APIs
 * Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
 * Eliminates code duplication, enforces strict date/phone/wing/OTP hygiene,
 * and keeps all endpoint handlers concise (<110 LOC, nesting <= 4).
 */

import { ROLE_GROUPS, logAudit } from './auth.js';
import {
  escapeCsvCell,
  isSafeHttpsUrl,
  isValidIsoDate,
  makeId,
  sanitizeText,
  toIsoUtc,
  toSqliteUtc
} from './http.js';
import { signVerifiablePayload } from './shariah.js';

export { escapeCsvCell, isSafeHttpsUrl, isValidIsoDate, toSqliteUtc };

const FALLBACK_ADMIN_WRITE = ['shariah_lead', 'finance_admin', 'campus_needs_lead'];

const CREDENTIAL_TAGS = {
  sanad_hifz_quran: 'HIFZ',
  sanad_tajweed: 'TAJW',
  nios_progress_card: 'NIOS',
  alumni_archive_cert: 'ALUM',
  annual_report_summary: 'RPT',
  voluntary_receipt: 'RCPT',
  phase2_alimiyyat_ifta: 'ALIM'
};

export function getAdminWriteRoles() {
  return Array.isArray(ROLE_GROUPS.ADMIN_WRITE) ? ROLE_GROUPS.ADMIN_WRITE : FALLBACK_ADMIN_WRITE;
}

export function isLeadershipFinance(role) {
  return ROLE_GROUPS.LEADERSHIP_FINANCE.includes(role);
}

export function getWingScope(session) {
  const wing = sanitizeText(session?.genderWing || '', 24).toLowerCase();
  if (wing === 'baneen' || wing === 'banaat') return wing;
  return 'shared_admin';
}

export function isWingAllowed(session, targetWing) {
  const scope = getWingScope(session);
  if (scope === 'shared_admin') return true;
  const cleanTarget = sanitizeText(targetWing || '', 24).toLowerCase();
  if (!cleanTarget) return true;
  return cleanTarget === scope;
}

export function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeUtcIso(ts) {
  if (!ts) return null;
  const s = String(ts).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

export function normalizeStrictWhatsapp(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) return cleaned;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0?[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(-10)}`;
  return null;
}

export function maskOtpInText(text) {
  if (!text) return '';
  let out = String(text).replace(/(\bOTP\s*[:#-]?\s*)(\d{4,8})\b/gi, '$1******');
  out = out.replace(/(?<!\d)(\d{6})(?!\d)/g, (match) => (match === '562129' ? match : '******'));
  return out;
}

export function maskPhoneForPurdah(phone) {
  const str = String(phone || '').trim();
  if (str.length < 7) return '******';
  return `${str.slice(0, 3)}******${str.slice(-4)}`;
}

export function randomDigits(len = 4) {
  const digits = Math.max(1, Math.min(9, Math.trunc(len)));
  const min = Math.pow(10, digits - 1);
  const span = min * 9;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(min + (buf[0] % span));
}

export function addDaysIso(baseIso, days) {
  const base = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return baseIso;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function diffDaysBetweenIso(dueIso, refIso) {
  const a = Date.parse(`${dueIso}T00:00:00Z`);
  const b = Date.parse(`${refIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function parseMinutesValue(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  if (typeof val !== 'string') return NaN;
  const trimmed = val.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    if (h >= 0 && h <= 24 && m >= 0 && m <= 59) return h * 60 + m;
    return NaN;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.trunc(num) : NaN;
}

export function computeGradeTier(pct) {
  if (pct >= 90) return 'Mumtaz';
  if (pct >= 80) return 'Jayyid Jiddan';
  if (pct >= 65) return 'Jayyid';
  return 'Needs Review';
}

export function shortCredentialTag(credentialType) {
  return CREDENTIAL_TAGS[credentialType] || 'CERT';
}

export async function getGuardianWhatsapp(db, tenantId, studentId) {
  const row = await db
    .prepare(
      `SELECT whatsapp_e164, full_name_en, full_name_ur
       FROM guardians_contacts
       WHERE tenant_id = ? AND student_id = ?
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .bind(tenantId, studentId)
    .first();
  return {
    phone: row?.whatsapp_e164 || '+917760490593',
    guardianName: row?.full_name_en || 'Respected Guardian',
    guardianNameUr: row?.full_name_ur || 'محترم سرپرست'
  };
}

export async function queueWhatsappMessage(db, opts) {
  const sendAfter = opts.sendAfterUtc || toSqliteUtc();
  const state = opts.deliveryState || 'delivered';
  const payload = typeof opts.payload === 'string' ? opts.payload : JSON.stringify(opts.payload || {});
  return db
    .prepare(
      `INSERT OR IGNORE INTO sync_whatsapp_outbox (
         id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
         student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      makeId('wa'),
      opts.tenantId,
      opts.idempotencyKey,
      opts.recipientE164,
      opts.studentId || null,
      opts.templateKey,
      opts.messageEn || '',
      opts.messageUr || '',
      payload,
      sendAfter,
      state
    )
    .run();
}

export async function buildAnnualReportData(db, tenantId, includeFinance) {
  const [branchRow, studentStatsRes, examStatsRow, libraryRes, sanadCountRow, matbakhCountRow, zakatRow, sadaqahRow] =
    await Promise.all([
      db
        .prepare('SELECT founded_year, academic_calendar, name_en, name_ur FROM tenants_branches WHERE id = ? LIMIT 1')
        .bind(tenantId)
        .first(),
      db
        .prepare('SELECT status, program_track, COUNT(*) AS cnt FROM students_enrollment WHERE tenant_id = ? GROUP BY status, program_track')
        .bind(tenantId)
        .all(),
      db
        .prepare(
          `SELECT COUNT(*) AS total_exams,
                  COALESCE(AVG((marks_obtained * 100.0) / max_marks), 0) AS avg_pct,
                  COALESCE(SUM(CASE WHEN grade_tier = 'Mumtaz' THEN 1 ELSE 0 END), 0) AS mumtaz_count,
                  COALESCE(SUM(CASE WHEN anomaly_flag = 1 THEN 1 ELSE 0 END), 0) AS anomaly_count
           FROM exams_blind_grading WHERE tenant_id = ?`
        )
        .bind(tenantId)
        .first(),
      db
        .prepare('SELECT COUNT(*) AS total_books, COALESCE(SUM(CASE WHEN issued_to_student_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS issued_books FROM kutub_khana_books WHERE tenant_id = ?')
        .bind(tenantId)
        .first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM sanads_certificates WHERE tenant_id = ?').bind(tenantId).first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM matbakh_kitchen_stock WHERE tenant_id = ?').bind(tenantId).first(),
      includeFinance
        ? db
            .prepare(
              `SELECT COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0) AS zakat_in,
                      COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS zakat_out
               FROM zakat_tamleek_firewall WHERE tenant_id = ?`
            )
            .bind(tenantId)
            .first()
        : Promise.resolve(null),
      includeFinance
        ? db
            .prepare(
              `SELECT COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_B_LILLAH' THEN amount_minor ELSE 0 END), 0) AS lillah_total,
                      COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_C_WAQF' THEN amount_minor ELSE 0 END), 0) AS waqf_total
               FROM sadaqah_waqf_funds WHERE tenant_id = ?`
            )
            .bind(tenantId)
            .first()
        : Promise.resolve(null)
    ]);

  let activeStudents = 0;
  let alumniCount = 0;
  const byTrack = { hifz: 0, nazirah_qaida: 0, tajweed: 0 };
  for (const r of studentStatsRes?.results || []) {
    const cnt = Number(r.cnt || 0);
    if (r.status === 'active') {
      activeStudents += cnt;
      if (Object.prototype.hasOwnProperty.call(byTrack, r.program_track)) byTrack[r.program_track] = cnt;
    } else if (r.status === 'alumni') {
      alumniCount += cnt;
    }
  }

  const report = {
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
    libraryTotalBooks: Number(libraryRes?.total_books || 0),
    libraryIssuedBooks: Number(libraryRes?.issued_books || 0),
    sanadsIssuedCount: includeFinance ? Number(sanadCountRow?.cnt || 0) : null,
    matbakhLogsCount: Number(matbakhCountRow?.cnt || 0),
    financeRestricted: !includeFinance,
    generatedAt: toIsoUtc()
  };

  if (includeFinance) {
    report.zakatReceivedInr = Math.round(Number(zakatRow?.zakat_in || 0)) / 100;
    report.zakatDisbursedInr = Math.round(Number(zakatRow?.zakat_out || 0)) / 100;
    report.lillahTotalInr = Math.round(Number(sadaqahRow?.lillah_total || 0)) / 100;
    report.waqfTotalInr = Math.round(Number(sadaqahRow?.waqf_total || 0)) / 100;
  }
  return report;
}

export async function computeRolloverDryRun(db, tenantId, fromHijriYear, toHijriYear) {
  const [activeRes, booksRes, beddingRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, gr_number, full_name_en, full_name_ur, program_track, nios_class, memorized_paras
         FROM students_enrollment WHERE tenant_id = ? AND status = 'active' ORDER BY gr_number ASC`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT k.id, k.barcode_acc_no, k.kitab_title_en, k.issued_to_student_id, k.due_date, s.gr_number, s.full_name_en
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
         WHERE h.tenant_id = ? AND s.status = 'active' AND h.bedding_status IN ('laundry_in_progress', 'needs_wash')`
      )
      .bind(tenantId)
      .all()
  ]);

  const activeStudents = activeRes?.results || [];
  const unreturnedBooks = booksRes?.results || [];
  const beddingPending = beddingRes?.results || [];
  const blockedIds = new Set(unreturnedBooks.map((b) => b.issued_to_student_id));
  const graduatingIds = [];
  const promotingIds = [];

  for (const s of activeStudents) {
    if (blockedIds.has(s.id)) continue;
    const isGrad = Number(s.memorized_paras || 0) >= 30 && (s.program_track === 'tajweed' || Number(s.nios_class || 0) >= 10);
    if (isGrad) graduatingIds.push(s.id);
    else promotingIds.push(s.id);
  }

  const summary = {
    calendar: '10 Shawwal - 18 Ramadan',
    fromHijriYear,
    toHijriYear,
    totalActive: activeStudents.length,
    studentsPromoted: promotingIds.length,
    alumniGraduated: graduatingIds.length,
    clearanceBlocked: blockedIds.size,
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

  return {
    studentsPromoted: promotingIds.length,
    alumniGraduated: graduatingIds.length,
    clearanceBlocked: blockedIds.size,
    beddingPendingCount: beddingPending.length,
    graduatingIds,
    promotingIds,
    summary
  };
}

export async function createVerifiableSanadRecord(db, session, opts) {
  const { student, holderNameEn, holderNameUr, credentialType, notes } = opts;
  const tenantId = session.tenantId;
  const serialNo = `SANAD-MQWS-${shortCredentialTag(credentialType)}-1447-${randomDigits(4)}`;
  const issuedAt = toIsoUtc();
  const issuedByName = session.titleEn ? `${session.fullNameEn} (${session.titleEn})` : session.fullNameEn;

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

  await logAudit(db, tenantId, session.userId, session.activeRole, 'SANAD_ISSUED', `sanad:${serialNo}`, {
    studentId: student ? student.id : null,
    credentialType,
    verifyHash: verifyHash.slice(0, 16)
  });

  return { sanadId, serialNo, verifyHash, credentialType, holderNameEn, obv3Payload };
}

export async function applyRolloverTransitions(db, tenantId, fromHijriYear, promotingIds, graduatingIds) {
  for (const stuId of promotingIds) {
    await db
      .prepare(
        `UPDATE students_enrollment
         SET nios_class = CASE WHEN nios_class < 10 THEN nios_class + 1 ELSE nios_class END
         WHERE id = ? AND tenant_id = ? AND status = 'active'`
      )
      .bind(stuId, tenantId)
      .run();
  }
  for (const stuId of graduatingIds) {
    await db
      .prepare(
        `UPDATE students_enrollment
         SET status = 'alumni', graduation_year = ?
         WHERE id = ? AND tenant_id = ? AND status = 'active'`
      )
      .bind(fromHijriYear, stuId, tenantId)
      .run();
  }
}
