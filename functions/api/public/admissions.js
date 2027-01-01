/**
 * POST /api/public/admissions
 * Public 10 Shawwal residential admission inquiry submission.
 * Validates real calendar DOB + Wali details, generates 4-digit OTP preview, and queues WhatsApp welcome.
 */

import { getDb, logAudit } from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  errorResponse,
  handleOptions,
  isValidIsoDate,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  toSqliteUtc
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

function parseAdmissionInput(body) {
  const genderWingRaw = sanitizeText(body.genderWing || body.gender_wing || 'baneen', 16).toLowerCase();
  const niosRaw = Number(body.niosTargetClass ?? body.nios_target_class ?? 5);
  const niosTargetClass = Number.isFinite(niosRaw)
    ? Math.max(0, Math.min(12, Math.trunc(niosRaw)))
    : 5;
  const waliWhatsappRaw = sanitizeText(
    body.waliWhatsapp || body.wali_whatsapp || body.wali_whatsapp_e164 || '',
    32
  );

  return {
    applicantNameEn: sanitizeText(body.applicantNameEn || body.applicant_name_en || '', 120),
    applicantNameUr: sanitizeText(body.applicantNameUr || body.applicant_name_ur || '', 160),
    dob: sanitizeText(body.dob || '', 20),
    programTrack: sanitizeText(body.programTrack || body.program_track || '', 32).toLowerCase(),
    waliName: sanitizeText(body.waliName || body.wali_name || '', 120),
    waliWhatsapp: normalizeWhatsappE164(waliWhatsappRaw),
    genderWing: genderWingRaw === 'banaat' ? 'banaat' : 'baneen',
    niosTargetClass,
    isHostelRequested: body.isHostelRequested === false || body.is_hostel_requested === 0 ? 0 : 1,
    allergyHealthNotes: sanitizeText(body.allergyHealthNotes || body.allergy_health_notes || '', 300),
    localGuardianContact: sanitizeText(
      body.localGuardianContact || body.local_guardian_contact || '',
      160
    ),
    targetHijriYear:
      sanitizeText(body.targetHijriYear || body.target_hijri_year || '1447-1448', 24) || '1447-1448',
    notes: sanitizeText(body.notes || '', 400)
  };
}

function validateAdmissionInput(input) {
  const errors = [];
  if (input.applicantNameEn.length < 2) {
    errors.push('applicantNameEn is required (min 2 characters)');
  }
  if (!isValidIsoDate(input.dob)) {
    errors.push('dob must be a valid calendar date in YYYY-MM-DD format');
  }
  if (!VALID_TRACKS.has(input.programTrack)) {
    errors.push('programTrack must be one of: hifz, nazirah_qaida, tajweed, alimiyyat, ifta');
  }
  if (input.waliName.length < 2) {
    errors.push('waliName is required (min 2 characters)');
  }
  if (!input.waliWhatsapp) {
    errors.push('waliWhatsapp must be a valid 10-digit Indian or E.164 WhatsApp number');
  }
  return errors;
}

async function insertAdmissionRecord(db, tenantId, applicationId, referenceNo, otpPreview, input) {
  const combinedNotes = input.notes ? `[Ref ${referenceNo}] ${input.notes}` : `Ref ${referenceNo}`;
  await db
    .prepare(
      `INSERT INTO admissions_waitlist (
         id, tenant_id, applicant_name_en, applicant_name_ur, dob, gender_wing,
         program_track, nios_target_class, wali_name, wali_whatsapp_e164,
         otp_code, otp_verified, is_hostel_requested, allergy_health_notes,
         local_guardian_contact, target_hijri_year, stage_status, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'applied', ?)`
    )
    .bind(
      applicationId,
      tenantId,
      input.applicantNameEn,
      input.applicantNameUr,
      input.dob,
      input.genderWing,
      input.programTrack,
      input.niosTargetClass,
      input.waliName,
      input.waliWhatsapp,
      otpPreview,
      input.isHostelRequested,
      input.allergyHealthNotes,
      input.localGuardianContact,
      input.targetHijriYear,
      combinedNotes
    )
    .run();
}

async function queueAdmissionWelcome(db, tenantId, applicationId, referenceNo, otpPreview, input) {
  const outboxId = makeId('wa');
  const messageEn =
    `Assalamu Alaikum ${input.waliName}. Admission inquiry ${referenceNo} for ${input.applicantNameEn} (${input.programTrack}, 10 Shawwal ${input.targetHijriYear}) has been received at Madrasa Markazul Quran Was Sunnah, Sulibele, Bengaluru. Verification OTP: ${otpPreview}.`;
  const messageUr =
    `السلام علیکم ${input.waliName} صاحب۔ مدرسہ مرکز القرآن والسنۃ، سلی بیلے بنگلورو میں ${input.applicantNameEn} کے داخلے کی درخواست (${referenceNo}) موصول ہو گئی ہے۔ تصدیقی کوڈ: ${otpPreview}۔`;

  await db
    .prepare(
      `INSERT INTO sync_whatsapp_outbox (
         id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
         template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, 'admission_waitlist_welcome', ?, ?, ?, ?, 'queued_offline')`
    )
    .bind(
      outboxId,
      tenantId,
      `adm-welcome:${applicationId}`,
      input.waliWhatsapp,
      messageEn,
      messageUr,
      JSON.stringify({
        applicationId,
        referenceNo,
        applicantNameEn: input.applicantNameEn,
        programTrack: input.programTrack,
        otpPreview
      }),
      toSqliteUtc()
    )
    .run();

  return outboxId;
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

  const input = parseAdmissionInput(parsed.data || {});
  const errors = validateAdmissionInput(input);
  if (errors.length > 0) {
    return errorResponse('Validation failed for admission inquiry', 400, 'VALIDATION_ERROR', errors, request, env);
  }

  const tenantId = DEFAULT_TENANT_ID;
  const applicationId = makeId('adm');
  const otpPreview = generateFourDigitOtp();
  const referenceNo = `MQWS-ADM-${applicationId.slice(-6).toUpperCase()}`;

  await insertAdmissionRecord(db, tenantId, applicationId, referenceNo, otpPreview, input);
  const outboxId = await queueAdmissionWelcome(db, tenantId, applicationId, referenceNo, otpPreview, input);

  await logAudit(db, tenantId, null, 'public', 'ADMISSION_APPLIED', `admission:${applicationId}`, {
    referenceNo,
    programTrack: input.programTrack,
    targetHijriYear: input.targetHijriYear
  });

  return jsonResponse(
    {
      ok: true,
      applicationId,
      referenceNo,
      otpPreview,
      stageStatus: 'applied',
      targetHijriYear: input.targetHijriYear,
      whatsappOutboxId: outboxId
    },
    201,
    null,
    request,
    env
  );
}
