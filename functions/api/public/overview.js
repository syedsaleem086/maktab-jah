/**
 * GET /api/public/overview
 * Public campus overview, live Bengaluru Hijri date, 5 Jamaat times,
 * anonymized student/alumni counts, Transparent Needs Board, and Annual Report summary.
 */

import { getDb } from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  bengaluruHijriLabel,
  errorResponse,
  handleOptions,
  jsonResponse,
  todayIsoDate
} from '../../_lib/http.js';

const DEFAULT_JAMAAT_TIMES = {
  fajr: '05:30 AM',
  zuhr: '01:15 PM',
  asr: '05:00 PM',
  maghrib: '06:35 PM',
  isha: '08:15 PM',
  jumuah: '01:30 PM'
};

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

async function fetchOverviewQueries(db, tenantId) {
  const [branch, studentCounts, needsRes, zakatAgg, sadaqahAgg, recentPublicReceipts, sanadsAgg] =
    await Promise.all([
      db.prepare('SELECT * FROM tenants_branches WHERE id = ? LIMIT 1').bind(tenantId).first(),
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS total_active,
             SUM(CASE WHEN status = 'active' AND program_track = 'hifz' THEN 1 ELSE 0 END) AS hifz_count,
             SUM(CASE WHEN status = 'active' AND program_track = 'nazirah_qaida' THEN 1 ELSE 0 END) AS nazirah_qaida_count,
             SUM(CASE WHEN status = 'active' AND program_track = 'tajweed' THEN 1 ELSE 0 END) AS tajweed_count,
             SUM(CASE WHEN status = 'alumni' OR program_track = 'alumni_archive' THEN 1 ELSE 0 END) AS alumni_count
           FROM students_enrollment
           WHERE tenant_id = ?`
        )
        .bind(tenantId)
        .first(),
      db
        .prepare(
          `SELECT
             id, title_en, title_ur, description_en, description_ur,
             category, allowed_fund_head, target_minor, fulfilled_minor,
             status, sort_order, updated_at
           FROM campus_needs_board
           WHERE tenant_id = ? AND status IN ('open', 'fulfilled')
           ORDER BY CASE status WHEN 'open' THEN 1 ELSE 2 END, sort_order ASC, id ASC`
        )
        .bind(tenantId)
        .all(),
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN 1 ELSE 0 END) AS receipts_count,
             COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0) AS receipts_minor,
             SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN 1 ELSE 0 END) AS disbursed_count,
             COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS disbursed_minor
           FROM zakat_tamleek_firewall
           WHERE tenant_id = ?`
        )
        .bind(tenantId)
        .first(),
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_entries,
             COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_B_LILLAH' AND amount_minor > 0 THEN amount_minor ELSE 0 END), 0) AS lillah_in_minor,
             COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_C_WAQF' AND amount_minor > 0 THEN amount_minor ELSE 0 END), 0) AS waqf_in_minor
           FROM sadaqah_waqf_funds
           WHERE tenant_id = ?`
        )
        .bind(tenantId)
        .first(),
      db
        .prepare(
          `SELECT
             receipt_no, fund_bucket, bank_bucket,
             CASE WHEN is_anonymous = 1 THEN 'Ahl-e-Khair (Anonymous)' ELSE donor_name END AS public_donor_label,
             amount_minor, recorded_at
           FROM sadaqah_waqf_funds
           WHERE tenant_id = ? AND amount_minor > 0
           ORDER BY recorded_at DESC
           LIMIT 8`
        )
        .bind(tenantId)
        .all(),
      db
        .prepare(
          `SELECT COUNT(*) AS valid_count
           FROM sanads_certificates
           WHERE tenant_id = ? AND status = 'valid'`
        )
        .bind(tenantId)
        .first()
    ]);

  return { branch, studentCounts, needsRes, zakatAgg, sadaqahAgg, recentPublicReceipts, sanadsAgg };
}

function formatNeedsBoard(needsRes) {
  const rows = needsRes && Array.isArray(needsRes.results) ? needsRes.results : [];
  return rows.map((item) => {
    const targetMinor = Number(item.target_minor) || 0;
    const fulfilledMinor = Number(item.fulfilled_minor) || 0;
    const progressPct =
      targetMinor > 0 ? Math.min(100, Math.round((fulfilledMinor / targetMinor) * 100)) : 0;
    return {
      id: item.id,
      title_en: item.title_en,
      title_ur: item.title_ur,
      description_en: item.description_en,
      description_ur: item.description_ur,
      category: item.category,
      allowed_fund_head: item.allowed_fund_head,
      target_minor: targetMinor,
      fulfilled_minor: fulfilledMinor,
      targetInr: Math.round(targetMinor) / 100,
      fulfilledInr: Math.round(fulfilledMinor) / 100,
      remainingInr: Math.max(0, Math.round(targetMinor - fulfilledMinor) / 100),
      progressPct,
      status: item.status,
      sort_order: item.sort_order,
      updated_at: item.updated_at
    };
  });
}

function buildAnnualReport(branch, zakatAgg, sadaqahAgg, sanadsAgg, recentPublicReceipts, needsBoard) {
  const openNeedsCount = needsBoard.filter((n) => n.status === 'open').length;
  const fulfilledNeedsCount = needsBoard.filter((n) => n.status === 'fulfilled').length;

  return {
    academicCalendar: branch?.academic_calendar || '10 Shawwal - 18 Ramadan',
    zakatReceiptsCount: Number(zakatAgg?.receipts_count || 0),
    zakatReceiptsInr: Math.round(Number(zakatAgg?.receipts_minor || 0)) / 100,
    zakatDisbursedCount: Number(zakatAgg?.disbursed_count || 0),
    zakatDisbursedInr: Math.round(Number(zakatAgg?.disbursed_minor || 0)) / 100,
    lillahReceiptsInr: Math.round(Number(sadaqahAgg?.lillah_in_minor || 0)) / 100,
    waqfReceiptsInr: Math.round(Number(sadaqahAgg?.waqf_in_minor || 0)) / 100,
    lillahEntriesCount: Number(sadaqahAgg?.total_entries || 0),
    needsOpenCount: openNeedsCount,
    needsFulfilledCount: fulfilledNeedsCount,
    verifiedCredentialsCount: Number(sanadsAgg?.valid_count || 0),
    recentAcknowledgements: (recentPublicReceipts?.results || []).map((r) => ({
      receiptNo: r.receipt_no,
      fundBucket: r.fund_bucket,
      bankBucket: r.bank_bucket,
      donorLabel: r.public_donor_label,
      amountInr: Math.round(Number(r.amount_minor || 0)) / 100,
      recordedAt: r.recorded_at
    }))
  };
}

function buildCampusProfile(branch, tenantId, hijriOffsetDays, phase2Flags) {
  return {
    id: branch?.id || tenantId,
    branchCode: branch?.branch_code || 'MQWS-BLR-01',
    nameEn: branch?.name_en || 'Madrasa Markazul Quran Was Sunnah',
    nameUr: branch?.name_ur || 'مدرسہ مرکز القرآن والسنۃ، سلی بیلے، بنگلورو',
    addressEn:
      branch?.address_en ||
      'Khanqah Darul Ehsan, Quba Colony, Giddappanahalli, Sulibele, Taluka Hoskote, Bengaluru 562129',
    addressUr:
      branch?.address_ur ||
      'خانقاہ دارالاحسان، قباء کالونی، گڈاپنہلی، سلی بیلے، تعلقہ ہوسکوٹ، بنگلورو ۵۶۲۱۲۹',
    foundedYear: Number(branch?.founded_year || 2013),
    hijriOffsetDays,
    academicCalendar: branch?.academic_calendar || '10 Shawwal - 18 Ramadan',
    officialWhatsapp: branch?.official_whatsapp || '+917760490593',
    secondaryWhatsapp: branch?.secondary_whatsapp || '+917666341815',
    email: branch?.email || 'markazqws@gmail.com',
    patronEn: branch?.patron_en || 'Hazrat Maulana Abdul Basit Sahab',
    patronUr: branch?.patron_ur || 'حضرت مولانا عبدالباسط صاحب دامت برکاتہم',
    tierPlan: branch?.tier_plan || 'residential_phase1_phase2_ready',
    phase2Flags
  };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const tenantId = DEFAULT_TENANT_ID;
  const data = await fetchOverviewQueries(db, tenantId);
  const hijriOffsetDays = Number(data.branch?.hijri_offset_days ?? 0) || 0;
  const jamaatTimes = safeJsonParse(data.branch?.jamaat_times_json, DEFAULT_JAMAAT_TIMES);
  const phase2Flags = safeJsonParse(data.branch?.phase2_flags_json, {});
  const needsBoard = formatNeedsBoard(data.needsRes);

  const stats = {
    totalActive: Number(data.studentCounts?.total_active || 0),
    hifz: Number(data.studentCounts?.hifz_count || 0),
    nazirahQaida: Number(data.studentCounts?.nazirah_qaida_count || 0),
    tajweed: Number(data.studentCounts?.tajweed_count || 0),
    alumniCount: Number(data.studentCounts?.alumni_count || 0)
  };

  const annualReport = buildAnnualReport(
    data.branch,
    data.zakatAgg,
    data.sadaqahAgg,
    data.sanadsAgg,
    data.recentPublicReceipts,
    needsBoard
  );
  const campus = buildCampusProfile(data.branch, tenantId, hijriOffsetDays, phase2Flags);

  return jsonResponse(
    {
      ok: true,
      campus,
      hijriDate: bengaluruHijriLabel(hijriOffsetDays),
      todayIso: todayIsoDate(),
      jamaatTimes,
      stats,
      needsBoard,
      annualReport
    },
    200,
    null,
    request,
    env
  );
}
