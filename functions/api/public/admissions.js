/**
 * POST /api/public/admissions
 * Public 10 Shawwal residential admission inquiry submission.
 * Validates applicant + Wali details, generates 4-digit OTP preview, and queues WhatsApp welcome.
 */

import { getDb, logAudit } from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  toIsoUtc
} from '../../_lib/http.js';

const VALID_TRACKS = new Set(['hifz', 'nazirah_qaida', 'tajweed', 'alimiyyat', 'ifta']);

function normalizeWhatsappE164(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) return cleaned;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0?\d{10}$/.test(cleaned)) return `+91${cleaned.slice(-10)}`;
  return '';
}

function generateFourDigitOtp() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(1000 + (buf[0] % 9000));
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const parsed = await readJsonBody(request, 32768);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const applicantNameEn = sanitizeText(body.applicantNameEn || body.applicant_name_en || '', 120);
  const applicantNameUr = sanitizeText(body.applicantNameUr || body.applicant_name_ur || '', 160);
  const dob = sanitizeText(body.dob || '', 20);
  const programTrack = sanitizeText(body.programTrack || body.program_track || '', 32).toLowerCase();
  const waliName = sanitizeText(body.waliName || body.wali_name || '', 120);
  const waliWhatsappRaw = sanitizeText(
    body.waliWhatsapp || body.wali_whatsapp || body.wali_whatsapp_e164 || '',
    32
  );
  const waliWhatsapp = normalizeWhatsappE164(waliWhatsappRaw);

  const genderWingRaw = sanitizeText(body.genderWing || body.gender_wing || 'baneen', 16).toLowerCase();
  const genderWing = genderWingRaw === 'banaat' ? 'banaat' : 'baneen';

  const niosRaw = Number(body.niosTargetClass ?? body.nios_target_class ?? 5);
  const niosTargetClass = Number.isFinite(niosRaw)
    ? Math.max(0, Math.min(12, Math.trunc(niosRaw)))
    : 5;

  const isHostelRequested =
    body.isHostelRequested === false || body.is_hostel_requested === 0 ? 0 : 1;
  const allergyHealthNotes = sanitizeText(
    body.allergyHealthNotes || body.allergy_health_notes || '',
    300
  );
  const localGuardianContact = sanitizeText(
    body.localGuardianContact || body.local_guardian_contact || '',
    160
  );
  const targetHijriYear =
    sanitizeText(body.targetHijriYear || body.target_hijri_year || '1447-1448', 24) || '1447-1448';
  const notes = sanitizeText(body.notes || '', 400);

  const errors = [];
  if (applicantNameEn.length < 2) {
    errors.push('applicantNameEn is required (min 2 characters)');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    errors.push('dob must be in YYYY-MM-DD format');
  }
  if (!VALID_TRACKS.has(programTrack)) {
    errors.push('programTrack must be one of: hifz, nazirah_qaida, tajweed, alimiyyat, ifta');
  }
  if (waliName.length < 2) {
    errors.push('waliName is required (min 2 characters)');
  }
  if (!waliWhatsapp) {
    errors.push('waliWhatsapp must be a valid 10-digit Indian or E.164 WhatsApp number');
  }

  if (errors.length > 0) {
    return errorResponse('Validation failed for admission inquiry', 400, 'VALIDATION_ERROR', errors, request, env);
  }

  const tenantId = DEFAULT_TENANT_ID;
  const applicationId = makeId('adm');
  const otpPreview = generateFourDigitOtp();
  const suffix = applicationId.slice(-6).toUpperCase();
  const referenceNo = `MQWS-ADM-${suffix}`;

  await db
    .prepare(
      `INSERT INTO admissions_waitlist (
         id,
         tenant_id,
         applicant_name_en,
         applicant_name_ur,
         dob,
         gender_wing,
         program_track,
         nios_target_class,
         wali_name,
         wali_whatsapp_e164,
         otp_code,
         otp_verified,
         is_hostel_requested,
         allergy_health_notes,
         local_guardian_contact,
         target_hijri_year,
         stage_status,
         notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'applied', ?)`
    )
    .bind(
      applicationId,
      tenantId,
      applicantNameEn,
      applicantNameUr,
      dob,
      genderWing,
      programTrack,
      niosTargetClass,
      waliName,
      waliWhatsapp,
      otpPreview,
      isHostelRequested,
      allergyHealthNotes,
      localGuardianContact,
      targetHijriYear,
      notes ? `[Ref ${referenceNo}] ${notes}` : `Ref ${referenceNo}`
    )
    .run();

  const outboxId = makeId('wa');
  const messageEn =
    `Assalamu Alaikum ${waliName}. Admission inquiry ${referenceNo} for ${applicantNameEn} (${programTrack}, 10 Shawwal ${targetHijriYear}) has been received at Madrasa Markazul Quran Was Sunnah, Sulibele, Bengaluru. Verification OTP: ${otpPreview}.`;
  const messageUr =
    `السلام علیکم ${waliName} صاحب۔ مدرسہ مرکز القرآن والسنۃ، سلی بیلے بنگلورو میں ${applicantNameEn} کے داخلے کی درخواست (${referenceNo}) موصول ہو گئی ہے۔ تصدیقی کوڈ: ${otpPreview}۔`;

  await db
    .prepare(
      `INSERT INTO sync_whatsapp_outbox (
         id,
         tenant_id,
         idempotency_key,
         channel_type,
         sender_e164,
         recipient_e164,
         template_key,
         message_en,
         message_ur,
         payload_json,
         send_after_utc,
         delivery_state
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, 'admission_waitlist_welcome', ?, ?, ?, ?, 'queued_offline')`
    )
    .bind(
      outboxId,
      tenantId,
      `adm-welcome:${applicationId}`,
      waliWhatsapp,
      messageEn,
      messageUr,
      JSON.stringify({
        applicationId,
        referenceNo,
        applicantNameEn,
        programTrack,
        otpPreview
      }),
      toIsoUtc()
    )
    .run();

  await logAudit(db, tenantId, null, 'public', 'ADMISSION_APPLIED', `admission:${applicationId}`, {
    referenceNo,
    programTrack,
    targetHijriYear
  });

  return jsonResponse(
    {
      ok: true,
      applicationId,
      referenceNo,
      otpPreview,
      stageStatus: 'applied',
      targetHijriYear,
      whatsappOutboxId: outboxId
    },
    201,
    null,
    request,
    env
  );
}
