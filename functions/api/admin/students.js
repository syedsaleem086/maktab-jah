/**
 * GET / POST / PATCH /api/admin/students
 * Student roster, Purdah-redacted guardian view, Leadership-only admissions waitlist,
 * direct student enrollment, and parameterized profile updates.
 */

import { ROLE_GROUPS, logAudit, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  getAdminWriteRoles,
  getWingScope,
  isLeadershipFinance,
  isValidIsoDate,
  isWingAllowed,
  normalizeStrictWhatsapp,
  queueWhatsappMessage,
  randomDigits,
  toSqliteUtc
} from '../../_lib/admin_helpers.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

const READ_ROLES = Array.from(
  new Set([...ROLE_GROUPS.ADMIN, ...ROLE_GROUPS.HOSTEL_OPS, ...ROLE_GROUPS.USTAD])
);

const VALID_TRACKS = new Set([
  'hifz',
  'nazirah_qaida',
  'tajweed',
  'alimiyyat',
  'ifta',
  'alumni_archive'
]);
const VALID_STATUSES = new Set(['active', 'alumni', 'transferred', 'inactive']);
const VALID_WINGS = new Set(['baneen', 'banaat']);
const UPDATABLE_ADMISSION_STAGES = new Set([
  'applied',
  'interview_set',
  'waitlisted_bed',
  'offered',
  'declined'
]);

function defaultSurahForTrack(track) {
  if (track === 'nazirah_qaida') return 'Noorani Qaida Takhti 1';
  if (track === 'tajweed') return 'Al-Fatihah (1)';
  return 'Al-Mulk (67)';
}

async function resolveAssignedUstad(db, tenantId, requestedUstadId, programTrack) {
  if (requestedUstadId) {
    const found = await db
      .prepare('SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1')
      .bind(requestedUstadId, tenantId)
      .first();
    if (found) return found.id;
  }

  const preferredRole =
    programTrack === 'hifz'
      ? 'ustad_hifz'
      : programTrack === 'nazirah_qaida' || programTrack === 'tajweed'
        ? 'ustad_nazirah_tajweed'
        : 'shariah_lead';

  const fallback = await db
    .prepare(
      `SELECT id FROM users_staff_profiles
       WHERE tenant_id = ? AND is_active = 1
       ORDER BY CASE WHEN role_code = ? THEN 1 WHEN role_code = 'shariah_lead' THEN 2 ELSE 3 END, staff_code ASC
       LIMIT 1`
    )
    .bind(tenantId, preferredRole)
    .first();
  return fallback ? fallback.id : null;
}

async function generateNextGrNumber(db, tenantId) {
  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM students_enrollment WHERE tenant_id = ?')
    .bind(tenantId)
    .first();
  const baseSeq = Number(countRow?.cnt || 0) + 1;

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `GR-1447-${String(baseSeq + attempt).padStart(3, '0')}`;
    const exists = await db
      .prepare('SELECT 1 AS hit FROM students_enrollment WHERE tenant_id = ? AND gr_number = ? LIMIT 1')
      .bind(tenantId, candidate)
      .first();
    if (!exists) return candidate;
  }
  return `GR-1447-${randomDigits(3)}`;
}

async function generateBedCode(db, tenantId, roomCode, requestedBedCode) {
  const cleanBed = sanitizeText(requestedBedCode || '', 24);
  if (cleanBed) return cleanBed;
  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM hostel_rooms_muster WHERE tenant_id = ? AND room_code = ?')
    .bind(tenantId, roomCode)
    .first();
  return `${roomCode}-B${String(Number(countRow?.cnt || 0) + 1).padStart(2, '0')}`;
}

async function seedQaidaIfApplicable(db, tenantId, studentId, programTrack) {
  if (programTrack !== 'nazirah_qaida' && programTrack !== 'tajweed') return;
  const edition = programTrack === 'tajweed' ? 'tajweed_hafs_hadar' : 'noorani_17';
  await db
    .prepare(
      `INSERT OR IGNORE INTO qaida_noorani_progress
         (id, tenant_id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur)
       VALUES (?, ?, ?, ?, 1, 'learning', '')`
    )
    .bind(makeId('qai'), tenantId, studentId, edition)
    .run();
}

function summarizeStudentCounts(rows) {
  const counts = { active: 0, hifz: 0, nazirah_qaida: 0, tajweed: 0, alumni: 0 };
  for (const row of rows || []) {
    const cnt = Number(row.cnt || 0);
    if (row.status === 'active') {
      counts.active += cnt;
      if (Object.prototype.hasOwnProperty.call(counts, row.program_track)) {
        counts[row.program_track] += cnt;
      }
    } else if (row.status === 'alumni') {
      counts.alumni += cnt;
    }
  }
  return counts;
}

function validateEnrollInput(body, session) {
  const fullNameEn = sanitizeText(body.fullNameEn || body.full_name_en || '', 120);
  if (fullNameEn.length < 2) {
    return { ok: false, status: 400, code: 'MISSING_NAME', error: 'fullNameEn is required (at least 2 characters)' };
  }
  const dob = sanitizeText(body.dob || '2014-01-01', 20);
  if (!isValidIsoDate(dob)) {
    return { ok: false, status: 400, code: 'INVALID_DOB', error: 'dob must be a valid YYYY-MM-DD calendar date' };
  }
  const genderWing = sanitizeText(body.genderWing || body.gender_wing || 'baneen', 16).toLowerCase();
  if (!VALID_WINGS.has(genderWing)) {
    return { ok: false, status: 400, code: 'INVALID_WING', error: 'genderWing must be baneen or banaat' };
  }
  if (!isWingAllowed(session, genderWing)) {
    return { ok: false, status: 403, code: 'FORBIDDEN_WING', error: 'You cannot enroll students outside your assigned wing' };
  }
  const programTrack = sanitizeText(body.programTrack || body.program_track || 'hifz', 32).toLowerCase();
  if (!VALID_TRACKS.has(programTrack) || programTrack === 'alumni_archive') {
    return { ok: false, status: 400, code: 'INVALID_TRACK', error: 'Invalid programTrack for enrollment' };
  }
  const niosClass = Number(body.niosClass ?? body.nios_class ?? 5);
  if (!Number.isInteger(niosClass) || niosClass < 0 || niosClass > 12) {
    return { ok: false, status: 400, code: 'INVALID_NIOS_CLASS', error: 'niosClass must be an integer between 0 and 12' };
  }
  const waliName = sanitizeText(body.waliName || body.guardianNameEn || body.guardian_name_en || '', 120);
  const rawPhone = sanitizeText(body.waliWhatsapp || body.guardianWhatsapp || body.whatsapp_e164 || '', 32);
  let normalizedPhone = null;
  if (waliName || rawPhone) {
    normalizedPhone = normalizeStrictWhatsapp(rawPhone);
    if (!normalizedPhone) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_WHATSAPP',
        error: 'Valid guardian WhatsApp phone number is required (e.g. +919845123456)'
      };
    }
  }
  return {
    ok: true,
    data: { fullNameEn, dob, genderWing, programTrack, niosClass, waliName, normalizedPhone }
  };
}

async function handleEnrollStudent(request, env, db, session, body) {
  const checked = validateEnrollInput(body, session);
  if (!checked.ok) {
    return errorResponse(checked.error, checked.status, checked.code, null, request, env);
  }
  const { fullNameEn, dob, genderWing, programTrack, niosClass, waliName, normalizedPhone } = checked.data;
  const tenantId = session.tenantId;
  const fullNameUr = sanitizeText(body.fullNameUr || body.full_name_ur || fullNameEn, 120) || fullNameEn;
  const canSetSayyid = isLeadershipFinance(session.activeRole);
  const reqSayyid = body.isSayyidHashimi === true || body.isSayyidHashimi === 1 || body.is_sayyid_hashimi === true || body.is_sayyid_hashimi === 1;
  const isSayyidHashimi = canSetSayyid && reqSayyid ? 1 : 0;
  const currentPara = Math.max(1, Math.min(30, Math.trunc(Number(body.currentPara ?? body.current_para ?? 1) || 1)));
  const memorizedParas = Math.max(0, Math.min(30, Math.trunc(Number(body.memorizedParas ?? body.memorized_paras ?? 0) || 0)));
  const currentSurah = sanitizeText(body.currentSurah || body.current_surah || '', 80) || defaultSurahForTrack(programTrack);
  const bloodGroup = sanitizeText(body.bloodGroup || body.blood_group || 'B+', 10) || 'B+';
  const allergyNotes = sanitizeText(body.allergyNotes || body.allergy_notes || 'None', 240);
  const assignedUstadId = await resolveAssignedUstad(db, tenantId, sanitizeText(body.assignedUstadId || body.assigned_ustad_id || '', 80), programTrack);
  const grNumber = sanitizeText(body.grNumber || body.gr_number || '', 40) || (await generateNextGrNumber(db, tenantId));
  const studentId = makeId('stu');
  const nfcQrUid = sanitizeText(body.nfcQrUid || body.nfc_qr_uid || '', 48) || `QR-MQWS-${studentId.slice(-6).toUpperCase()}`;

  try {
    await db
      .prepare(
        `INSERT INTO students_enrollment (
           id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
           is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
           current_para, memorized_paras, current_surah, current_ayah,
           assigned_ustad_id, blood_group, allergy_notes, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'active')`
      )
      .bind(
        studentId, tenantId, grNumber, fullNameEn, fullNameUr, dob, genderWing,
        isSayyidHashimi, nfcQrUid, programTrack, niosClass,
        currentPara, memorizedParas, currentSurah, assignedUstadId, bloodGroup, allergyNotes
      )
      .run();
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return errorResponse(`GR number ${grNumber} already exists`, 409, 'DUPLICATE_GR_NUMBER', null, request, env);
    }
    throw err;
  }

  const roomCode = sanitizeText(body.roomCode || body.room_code || 'R01', 16) || 'R01';
  const bedCode = await generateBedCode(db, tenantId, roomCode, body.bedCode || body.bed_code);
  await db
    .prepare(
      `INSERT INTO hostel_rooms_muster (id, tenant_id, student_id, room_code, bed_code, bedding_status, presence_state)
       VALUES (?, ?, ?, ?, ?, 'clean_issued', 'in_hostel')`
    )
    .bind(makeId('hst'), tenantId, studentId, roomCode, bedCode)
    .run();

  if (waliName && normalizedPhone) {
    await db
      .prepare(
        `INSERT INTO guardians_contacts (
           id, tenant_id, student_id, relation_type, full_name_en, full_name_ur,
           whatsapp_e164, home_address, preferred_lang
         ) VALUES (?, ?, ?, 'father', ?, ?, ?, ?, 'ur')`
      )
      .bind(
        makeId('grd'), tenantId, studentId, waliName, sanitizeText(body.waliNameUr || waliName, 120),
        normalizedPhone, sanitizeText(body.homeAddress || body.home_address || '', 240)
      )
      .run();
  }

  await seedQaidaIfApplicable(db, tenantId, studentId, programTrack);
  const createdRow = await db
    .prepare(
      `SELECT s.*, h.room_code, h.bed_code, h.presence_state, h.bedding_status
       FROM students_enrollment s
       LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id
       WHERE s.id = ? AND s.tenant_id = ? LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'STUDENT_ENROLLED', `student:${studentId}`, {
    grNumber, programTrack, niosClass, roomCode, bedCode
  });
  return jsonResponse({ ok: true, student: redactStudentForRole(createdRow, session.activeRole) }, 201, null, request, env);
}

async function handleApproveAdmission(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const admissionId = sanitizeText(body.admissionId || body.admission_id || '', 80);
  if (!admissionId) {
    return errorResponse('admissionId is required', 400, 'MISSING_ADMISSION_ID', null, request, env);
  }
  const adm = await db
    .prepare('SELECT * FROM admissions_waitlist WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(admissionId, tenantId)
    .first();
  if (!adm) {
    return errorResponse('Admission application not found', 404, 'ADMISSION_NOT_FOUND', null, request, env);
  }
  if (!isWingAllowed(session, adm.gender_wing)) {
    return errorResponse('You cannot approve admissions outside your assigned wing', 403, 'FORBIDDEN_WING', null, request, env);
  }
  if (adm.stage_status === 'enrolled') {
    return errorResponse('This admission application has already been enrolled', 409, 'ALREADY_ENROLLED', { admissionId }, request, env);
  }

  const dob = isValidIsoDate(adm.dob) ? adm.dob : null;
  if (!dob) {
    return errorResponse('Admission application contains an invalid calendar DOB', 400, 'INVALID_DOB', null, request, env);
  }
  const waliPhone = normalizeStrictWhatsapp(adm.wali_whatsapp_e164);
  if (!waliPhone) {
    return errorResponse('Admission application contains an invalid WhatsApp phone', 400, 'INVALID_WHATSAPP', null, request, env);
  }

  const programTrack = VALID_TRACKS.has(adm.program_track) && adm.program_track !== 'alumni_archive' ? adm.program_track : 'hifz';
  const genderWing = VALID_WINGS.has(adm.gender_wing) ? adm.gender_wing : 'baneen';
  const niosClass = Math.max(0, Math.min(12, Math.trunc(Number(adm.nios_target_class ?? 5) || 5)));
  const assignedUstadId = await resolveAssignedUstad(db, tenantId, sanitizeText(body.assignedUstadId || body.assigned_ustad_id || '', 80), programTrack);
  const studentId = makeId('stu');
  const grNumber = await generateNextGrNumber(db, tenantId);
  const roomCode = sanitizeText(body.roomCode || body.room_code || 'R04', 16) || 'R04';
  const bedCode = await generateBedCode(db, tenantId, roomCode, body.bedCode || body.bed_code);

  await db
    .prepare(
      `INSERT INTO students_enrollment (
         id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
         is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
         current_para, memorized_paras, current_surah, current_ayah,
         assigned_ustad_id, blood_group, allergy_notes, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, 0, ?, 1, ?, 'B+', ?, 'active')`
    )
    .bind(
      studentId, tenantId, grNumber, adm.applicant_name_en, adm.applicant_name_ur || adm.applicant_name_en,
      dob, genderWing, `QR-MQWS-${studentId.slice(-6).toUpperCase()}`, programTrack, niosClass,
      defaultSurahForTrack(programTrack), assignedUstadId, adm.allergy_health_notes || 'None'
    )
    .run();

  await db
    .prepare(
      `INSERT INTO guardians_contacts (
         id, tenant_id, student_id, relation_type, full_name_en, full_name_ur, whatsapp_e164, home_address, preferred_lang
       ) VALUES (?, ?, ?, 'father', ?, '', ?, ?, 'ur')`
    )
    .bind(makeId('grd'), tenantId, studentId, adm.wali_name, waliPhone, adm.local_guardian_contact || '')
    .run();

  await db
    .prepare(
      `INSERT INTO hostel_rooms_muster (id, tenant_id, student_id, room_code, bed_code, bedding_status, presence_state)
       VALUES (?, ?, ?, ?, ?, 'clean_issued', 'in_hostel')`
    )
    .bind(makeId('hst'), tenantId, studentId, roomCode, bedCode)
    .run();

  await seedQaidaIfApplicable(db, tenantId, studentId, programTrack);

  const noteSuffix = `Enrolled as ${grNumber} (${roomCode}/${bedCode})`;
  await db
    .prepare(
      `UPDATE admissions_waitlist
       SET stage_status = 'enrolled',
           notes = CASE WHEN trim(COALESCE(notes, '')) = '' THEN ? ELSE notes || ' | ' || ? END
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(noteSuffix, noteSuffix, admissionId, tenantId)
    .run();

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `adm_enrolled:${admissionId}`,
    recipientE164: waliPhone,
    studentId,
    templateKey: 'admission_enrolled',
    messageEn: `Assalamu Alaikum ${adm.wali_name}. ${adm.applicant_name_en} is officially enrolled at Madrasa Markazul Quran Was Sunnah, Sulibele (GR: ${grNumber}, Room: ${roomCode}, Bed: ${bedCode}).`,
    messageUr: `السلام علیکم ${adm.wali_name}۔ ${adm.applicant_name_ur || adm.applicant_name_en} کا داخلہ مدرسہ مرکزالقرآن والسنہ، سولی بیلے میں مکمل ہو گیا ہے (جی آر: ${grNumber}، کمرہ: ${roomCode})۔`,
    payload: { admissionId, studentId, grNumber, roomCode, bedCode },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ADMISSION_APPROVED', `admission:${admissionId}`, {
    studentId, grNumber, roomCode, bedCode, assignedUstadId
  });
  return jsonResponse({ ok: true, studentId, grNumber, roomCode, bedCode, assignedUstadId }, 201, null, request, env);
}

async function handleUpdateAdmissionStage(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const admissionId = sanitizeText(body.admissionId || body.admission_id || '', 80);
  const stageStatus = sanitizeText(body.stageStatus || body.stage_status || '', 32).toLowerCase();
  const notesProvided = body.notes !== undefined;
  const notesVal = notesProvided ? sanitizeText(body.notes, 500) : null;
  const rawScore = body.entranceScore !== undefined ? body.entranceScore : body.entrance_score;

  if (!admissionId) {
    return errorResponse('admissionId is required', 400, 'MISSING_ADMISSION_ID', null, request, env);
  }
  if (stageStatus === 'enrolled') {
    return errorResponse(
      'Cannot set stageStatus to enrolled directly. Use action=approve_admission to enroll a student.',
      400,
      'USE_APPROVE_ADMISSION',
      null,
      request,
      env
    );
  }
  if (!UPDATABLE_ADMISSION_STAGES.has(stageStatus)) {
    return errorResponse(
      'stageStatus must be applied, interview_set, waitlisted_bed, offered, or declined',
      400,
      'INVALID_STAGE',
      null,
      request,
      env
    );
  }

  let hasScoreUpdate = 0;
  let scoreValue = null;
  if (rawScore !== undefined) {
    hasScoreUpdate = 1;
    if (rawScore !== null && String(rawScore).trim() !== '') {
      const scoreNum = Math.trunc(Number(rawScore));
      if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100) {
        return errorResponse('entranceScore must be an integer between 0 and 100', 400, 'INVALID_SCORE', null, request, env);
      }
      scoreValue = scoreNum;
    }
  }

  const existing = await db
    .prepare('SELECT id, gender_wing FROM admissions_waitlist WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(admissionId, tenantId)
    .first();
  if (!existing) {
    return errorResponse('Admission application not found', 404, 'ADMISSION_NOT_FOUND', null, request, env);
  }
  if (!isWingAllowed(session, existing.gender_wing)) {
    return errorResponse('You cannot update admissions outside your assigned wing', 403, 'FORBIDDEN_WING', null, request, env);
  }

  await db
    .prepare(
      `UPDATE admissions_waitlist
       SET stage_status = ?,
           entrance_score = CASE WHEN ? = 1 THEN ? ELSE entrance_score END,
           notes = COALESCE(?, notes)
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(stageStatus, hasScoreUpdate, scoreValue, notesVal, admissionId, tenantId)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ADMISSION_STAGE_UPDATED', `admission:${admissionId}`, {
    stageStatus,
    entranceScore: hasScoreUpdate ? scoreValue : null
  });
  return jsonResponse({ ok: true, admissionId, stageStatus }, 200, null, request, env);
}

async function parsePatchFields(db, tenantId, session, body) {
  const fields = {
    sayyid: null,
    track: null,
    nios: null,
    status: null,
    allergy: null,
    hasUstad: 0,
    ustadId: null,
    changed: {}
  };

  const sayyidProvided = body.isSayyidHashimi !== undefined || body.is_sayyid_hashimi !== undefined;
  if (sayyidProvided) {
    if (!isLeadershipFinance(session.activeRole)) {
      return { ok: false, status: 403, code: 'FORBIDDEN_SAYYID_EDIT', error: 'Only Shariah Lead or Finance Admin can update the Sayyid/Hashimi Zakat protection flag' };
    }
    const rawSayyid = body.isSayyidHashimi !== undefined ? body.isSayyidHashimi : body.is_sayyid_hashimi;
    fields.sayyid = rawSayyid === true || rawSayyid === 1 || rawSayyid === '1' ? 1 : 0;
    fields.changed.isSayyidHashimi = fields.sayyid;
  }

  const rawTrack = body.programTrack !== undefined ? body.programTrack : body.program_track;
  if (rawTrack !== undefined) {
    const cleanTrack = sanitizeText(rawTrack, 32).toLowerCase();
    if (!VALID_TRACKS.has(cleanTrack)) return { ok: false, status: 400, code: 'INVALID_TRACK', error: 'Invalid programTrack' };
    fields.track = cleanTrack;
    fields.changed.programTrack = cleanTrack;
  }

  const rawNios = body.niosClass !== undefined ? body.niosClass : body.nios_class;
  if (rawNios !== undefined) {
    const niosInt = Number(rawNios);
    if (!Number.isInteger(niosInt) || niosInt < 0 || niosInt > 12) {
      return { ok: false, status: 400, code: 'INVALID_NIOS_CLASS', error: 'niosClass must be an integer between 0 and 12' };
    }
    fields.nios = niosInt;
    fields.changed.niosClass = niosInt;
  }

  if (body.status !== undefined) {
    const cleanStatus = sanitizeText(body.status, 24).toLowerCase();
    if (!VALID_STATUSES.has(cleanStatus)) return { ok: false, status: 400, code: 'INVALID_STATUS', error: 'Invalid student status' };
    fields.status = cleanStatus;
    fields.changed.status = cleanStatus;
  }

  const rawAllergy = body.allergyNotes !== undefined ? body.allergyNotes : body.allergy_notes;
  if (rawAllergy !== undefined) {
    fields.allergy = sanitizeText(rawAllergy, 240);
    fields.changed.allergyNotes = fields.allergy;
  }

  const rawUstad = body.assignedUstadId !== undefined ? body.assignedUstadId : body.assigned_ustad_id;
  if (rawUstad !== undefined) {
    fields.hasUstad = 1;
    const cleanUstad = sanitizeText(rawUstad, 80);
    if (cleanUstad) {
      const ustadRow = await db
        .prepare('SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1')
        .bind(cleanUstad, tenantId)
        .first();
      if (!ustadRow) return { ok: false, status: 404, code: 'USTAD_NOT_FOUND', error: 'Assigned Ustad profile not found' };
      fields.ustadId = cleanUstad;
    }
    fields.changed.assignedUstadId = fields.ustadId;
  }

  if (Object.keys(fields.changed).length === 0) {
    return { ok: false, status: 400, code: 'NO_CHANGES', error: 'No valid updatable fields were supplied' };
  }
  return { ok: true, fields };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, READ_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;
  const wingScope = getWingScope(session);
  const canViewWaitlist = isLeadershipFinance(session.activeRole);
  const url = new URL(request.url);
  const statusParam = sanitizeText(url.searchParams.get('status') || 'active', 24).toLowerCase();
  const trackParam = sanitizeText(url.searchParams.get('track') || 'all', 32).toLowerCase();
  const queryParam = sanitizeText(url.searchParams.get('q') || '', 80);

  if (statusParam !== 'all' && !VALID_STATUSES.has(statusParam)) {
    return errorResponse('status must be active, alumni, transferred, inactive, or all', 400, 'INVALID_STATUS', null, request, env);
  }
  if (trackParam !== 'all' && !VALID_TRACKS.has(trackParam)) {
    return errorResponse('track must be all, hifz, nazirah_qaida, tajweed, alimiyyat, ifta, or alumni_archive', 400, 'INVALID_TRACK', null, request, env);
  }

  const likePattern = `%${queryParam}%`;
  const [studentsRes, countsRes, waitlistRes] = await Promise.all([
    db
      .prepare(
        `SELECT s.*, u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur,
                h.room_code, h.bed_code, h.presence_state, h.bedding_status,
                g.full_name_en AS guardian_name_en, g.full_name_ur AS guardian_name_ur,
                g.whatsapp_e164 AS guardian_whatsapp, g.mother_phone_masked, g.home_address
         FROM students_enrollment s
         LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
         LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id AND h.tenant_id = s.tenant_id
         LEFT JOIN guardians_contacts g ON g.id = (
           SELECT g2.id FROM guardians_contacts g2
           WHERE g2.student_id = s.id AND g2.tenant_id = s.tenant_id
           ORDER BY g2.created_at ASC LIMIT 1
         )
         WHERE s.tenant_id = ?
           AND (? = 'all' OR s.status = ?)
           AND (? = 'all' OR s.program_track = ?)
           AND (? = '' OR lower(s.full_name_en) LIKE lower(?) OR s.full_name_ur LIKE ? OR lower(s.gr_number) LIKE lower(?) OR lower(s.current_surah) LIKE lower(?) OR lower(COALESCE(h.room_code, '')) LIKE lower(?))
           AND (? = 'shared_admin' OR s.gender_wing = ?)
         ORDER BY CASE s.status WHEN 'active' THEN 1 WHEN 'alumni' THEN 2 ELSE 3 END, s.gr_number ASC`
      )
      .bind(
        tenantId, statusParam, statusParam, trackParam, trackParam,
        queryParam, likePattern, likePattern, likePattern, likePattern, likePattern,
        wingScope, wingScope
      )
      .all(),
    db
      .prepare(
        `SELECT status, program_track, COUNT(*) AS cnt
         FROM students_enrollment
         WHERE tenant_id = ? AND (? = 'shared_admin' OR gender_wing = ?)
         GROUP BY status, program_track`
      )
      .bind(tenantId, wingScope, wingScope)
      .all(),
    canViewWaitlist
      ? db
          .prepare(
            `SELECT id, tenant_id, applicant_name_en, applicant_name_ur, dob, gender_wing,
                    program_track, nios_target_class, wali_name, wali_whatsapp_e164,
                    otp_verified, is_hostel_requested, allergy_health_notes,
                    local_guardian_contact, target_hijri_year, entrance_score,
                    stage_status, import_batch_id, notes, created_at
             FROM admissions_waitlist
             WHERE tenant_id = ? AND (? = 'shared_admin' OR gender_wing = ?)
             ORDER BY CASE stage_status
               WHEN 'applied' THEN 1 WHEN 'interview_set' THEN 2 WHEN 'waitlisted_bed' THEN 3
               WHEN 'offered' THEN 4 WHEN 'enrolled' THEN 5 ELSE 6 END, created_at DESC`
          )
          .bind(tenantId, wingScope, wingScope)
          .all()
      : Promise.resolve(null)
  ]);

  const isWatchman = session.activeRole === 'watchman_24x7';
  const students = (studentsRes?.results || []).map((row) => {
    const redacted = redactStudentForRole(row, session.activeRole);
    if (isWatchman) {
      delete redacted.guardian_whatsapp;
      delete redacted.whatsapp_e164;
    }
    return redacted;
  });

  return jsonResponse(
    {
      ok: true,
      students,
      admissionsWaitlist: canViewWaitlist ? waitlistRes?.results || [] : [],
      counts: summarizeStudentCounts(countsRes?.results)
    },
    200,
    null,
    request,
    env
  );
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, getAdminWriteRoles(), true);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'enroll_student') return handleEnrollStudent(request, env, auth.db, auth.session, body);
  if (action === 'approve_admission') return handleApproveAdmission(request, env, auth.db, auth.session, body);
  if (action === 'update_admission_stage') return handleUpdateAdmissionStage(request, env, auth.db, auth.session, body);

  return errorResponse(
    'Unsupported action. Use enroll_student, approve_admission, or update_admission_stage.',
    400,
    'INVALID_ACTION',
    null,
    request,
    env
  );
}

export async function onRequestPatch({ request, env }) {
  const auth = await requireAuth(request, env, getAdminWriteRoles(), true);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;
  const parsed = await readJsonBody(request, 32768);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const studentId = sanitizeText(body.studentId || body.student_id || body.id || '', 80);
  if (!studentId) {
    return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
  }

  const existing = await db
    .prepare('SELECT id, gender_wing FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(studentId, tenantId)
    .first();
  if (!existing) {
    return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
  }
  if (!isWingAllowed(session, existing.gender_wing)) {
    return errorResponse('You cannot edit students outside your assigned wing', 403, 'FORBIDDEN_WING', null, request, env);
  }

  const parsedFields = await parsePatchFields(db, tenantId, session, body);
  if (!parsedFields.ok) {
    return errorResponse(parsedFields.error, parsedFields.status, parsedFields.code, null, request, env);
  }

  const f = parsedFields.fields;
  await db
    .prepare(
      `UPDATE students_enrollment
       SET is_sayyid_hashimi = COALESCE(?, is_sayyid_hashimi),
           program_track = COALESCE(?, program_track),
           nios_class = COALESCE(?, nios_class),
           status = COALESCE(?, status),
           allergy_notes = COALESCE(?, allergy_notes),
           assigned_ustad_id = CASE WHEN ? = 1 THEN ? ELSE assigned_ustad_id END
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(f.sayyid, f.track, f.nios, f.status, f.allergy, f.hasUstad, f.ustadId, studentId, tenantId)
    .run();

  const updated = await db
    .prepare(
      `SELECT s.*, u.full_name_en AS ustad_name_en, h.room_code, h.bed_code, h.presence_state
       FROM students_enrollment s
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id
       WHERE s.id = ? AND s.tenant_id = ? LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'STUDENT_UPDATED', `student:${studentId}`, f.changed);
  return jsonResponse({ ok: true, student: redactStudentForRole(updated, session.activeRole) }, 200, null, request, env);
}
