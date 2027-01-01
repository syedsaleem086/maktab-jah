/**
 * GET / POST / PATCH /api/admin/students
 * Student roster, Purdah-redacted guardian view, admissions waitlist approval,
 * and direct student enrollment / profile updates.
 */

import { ROLE_GROUPS, logAudit, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  toIsoUtc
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
const VALID_ADMISSION_STAGES = new Set([
  'applied',
  'interview_set',
  'waitlisted_bed',
  'offered',
  'enrolled',
  'declined'
]);

function normalizeWhatsapp(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) return cleaned;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0?\d{10}$/.test(cleaned)) return `+91${cleaned.slice(-10)}`;
  return '+917760490593';
}

function defaultSurahForTrack(track) {
  if (track === 'nazirah_qaida') return 'Noorani Qaida Takhti 1';
  if (track === 'tajweed') return 'Al-Fatihah (1)';
  return 'Al-Mulk (67)';
}

async function resolveAssignedUstad(db, tenantId, requestedUstadId, programTrack) {
  if (requestedUstadId) {
    const found = await db
      .prepare(
        `SELECT id
         FROM users_staff_profiles
         WHERE id = ? AND tenant_id = ? AND is_active = 1
         LIMIT 1`
      )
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
      `SELECT id
       FROM users_staff_profiles
       WHERE tenant_id = ? AND is_active = 1
       ORDER BY
         CASE WHEN role_code = ? THEN 1
              WHEN role_code = 'shariah_lead' THEN 2
              ELSE 3 END,
         staff_code ASC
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
  let seq = Number(countRow?.cnt || 0) + 1;

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `GR-1447-${String(seq + attempt).padStart(3, '0')}`;
    const exists = await db
      .prepare(
        'SELECT 1 AS hit FROM students_enrollment WHERE tenant_id = ? AND gr_number = ? LIMIT 1'
      )
      .bind(tenantId, candidate)
      .first();
    if (!exists) return candidate;
  }

  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  return `GR-1447-${String(100 + (rand[0] % 900))}`;
}

async function generateBedCode(db, tenantId, roomCode, requestedBedCode) {
  const cleanBed = sanitizeText(requestedBedCode || '', 24);
  if (cleanBed) return cleanBed;

  const countRow = await db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM hostel_rooms_muster WHERE tenant_id = ? AND room_code = ?'
    )
    .bind(tenantId, roomCode)
    .first();
  const nextNum = Number(countRow?.cnt || 0) + 1;
  return `${roomCode}-B${String(nextNum).padStart(2, '0')}`;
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

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, READ_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;

  let statusParam = 'active';
  let trackParam = 'all';
  let queryParam = '';

  try {
    const url = new URL(request.url);
    statusParam = sanitizeText(url.searchParams.get('status') || 'active', 24).toLowerCase();
    trackParam = sanitizeText(url.searchParams.get('track') || 'all', 32).toLowerCase();
    queryParam = sanitizeText(url.searchParams.get('q') || '', 80);
  } catch {
    // keep defaults
  }

  const whereClauses = ['s.tenant_id = ?'];
  const binds = [tenantId];

  if (statusParam !== 'all') {
    if (!VALID_STATUSES.has(statusParam)) {
      return errorResponse(
        'status must be active, alumni, transferred, inactive, or all',
        400,
        'INVALID_STATUS',
        null,
        request,
        env
      );
    }
    whereClauses.push('s.status = ?');
    binds.push(statusParam);
  }

  if (trackParam !== 'all') {
    if (!VALID_TRACKS.has(trackParam)) {
      return errorResponse(
        'track must be all, hifz, nazirah_qaida, tajweed, alimiyyat, ifta, or alumni_archive',
        400,
        'INVALID_TRACK',
        null,
        request,
        env
      );
    }
    whereClauses.push('s.program_track = ?');
    binds.push(trackParam);
  }

  if (queryParam) {
    const likePattern = `%${queryParam}%`;
    whereClauses.push(
      `(lower(s.full_name_en) LIKE lower(?) OR s.full_name_ur LIKE ? OR lower(s.gr_number) LIKE lower(?) OR lower(s.current_surah) LIKE lower(?) OR lower(COALESCE(h.room_code, '')) LIKE lower(?))`
    );
    binds.push(likePattern, likePattern, likePattern, likePattern, likePattern);
  }

  const studentsSql = `
    SELECT
      s.*,
      u.full_name_en AS ustad_name_en,
      u.full_name_ur AS ustad_name_ur,
      h.room_code,
      h.bed_code,
      h.presence_state,
      h.bedding_status,
      g.full_name_en AS guardian_name_en,
      g.full_name_ur AS guardian_name_ur,
      g.whatsapp_e164 AS guardian_whatsapp,
      g.mother_phone_masked,
      g.home_address
    FROM students_enrollment s
    LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
    LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id AND h.tenant_id = s.tenant_id
    LEFT JOIN guardians_contacts g ON g.id = (
      SELECT g2.id
      FROM guardians_contacts g2
      WHERE g2.student_id = s.id AND g2.tenant_id = s.tenant_id
      ORDER BY g2.created_at ASC
      LIMIT 1
    )
    WHERE ${whereClauses.join(' AND ')}
    ORDER BY
      CASE s.status WHEN 'active' THEN 1 WHEN 'alumni' THEN 2 ELSE 3 END,
      s.gr_number ASC
  `;

  const isAdmin = ROLE_GROUPS.ADMIN.includes(session.activeRole);
  const isWatchman = session.activeRole === 'watchman_24x7';

  const [studentsRes, countsRes, waitlistRes] = await Promise.all([
    db.prepare(studentsSql).bind(...binds).all(),
    db
      .prepare(
        `SELECT status, program_track, COUNT(*) AS cnt
         FROM students_enrollment
         WHERE tenant_id = ?
         GROUP BY status, program_track`
      )
      .bind(tenantId)
      .all(),
    db
      .prepare(
        `SELECT *
         FROM admissions_waitlist
         WHERE tenant_id = ?
         ORDER BY
           CASE stage_status
             WHEN 'applied' THEN 1
             WHEN 'interview_set' THEN 2
             WHEN 'waitlisted_bed' THEN 3
             WHEN 'offered' THEN 4
             WHEN 'enrolled' THEN 5
             ELSE 6
           END,
           created_at DESC`
      )
      .bind(tenantId)
      .all()
  ]);

  const students = (studentsRes?.results || []).map((row) => {
    const redacted = redactStudentForRole(row, session.activeRole);
    if (isWatchman) {
      delete redacted.guardian_whatsapp;
      delete redacted.whatsapp_e164;
    }
    return redacted;
  });

  const admissionsWaitlist = (waitlistRes?.results || []).map((row) => {
    if (isAdmin) return row;
    const sanitized = { ...row };
    delete sanitized.wali_whatsapp_e164;
    delete sanitized.local_guardian_contact;
    delete sanitized.otp_code;
    return sanitized;
  });

  const counts = {
    active: 0,
    hifz: 0,
    nazirah_qaida: 0,
    tajweed: 0,
    alumni: 0
  };
  for (const row of countsRes?.results || []) {
    const cnt = Number(row.cnt || 0);
    if (row.status === 'active') {
      counts.active += cnt;
      if (row.program_track === 'hifz') counts.hifz += cnt;
      else if (row.program_track === 'nazirah_qaida') counts.nazirah_qaida += cnt;
      else if (row.program_track === 'tajweed') counts.tajweed += cnt;
    } else if (row.status === 'alumni') {
      counts.alumni += cnt;
    }
  }

  return jsonResponse(
    {
      ok: true,
      students,
      admissionsWaitlist,
      counts
    },
    200,
    null,
    request,
    env
  );
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, ROLE_GROUPS.ADMIN, true);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'enroll_student') {
    const fullNameEn = sanitizeText(body.fullNameEn || body.full_name_en || '', 120);
    if (fullNameEn.length < 2) {
      return errorResponse(
        'fullNameEn is required (at least 2 characters)',
        400,
        'MISSING_NAME',
        null,
        request,
        env
      );
    }

    const fullNameUr = sanitizeText(body.fullNameUr || body.full_name_ur || fullNameEn, 120) || fullNameEn;
    const dob = sanitizeText(body.dob || '2014-01-01', 20);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      return errorResponse('dob must be YYYY-MM-DD', 400, 'INVALID_DOB', null, request, env);
    }

    const genderWing = sanitizeText(body.genderWing || body.gender_wing || 'baneen', 16).toLowerCase();
    if (!VALID_WINGS.has(genderWing)) {
      return errorResponse('genderWing must be baneen or banaat', 400, 'INVALID_WING', null, request, env);
    }

    const programTrack = sanitizeText(
      body.programTrack || body.program_track || 'hifz',
      32
    ).toLowerCase();
    if (!VALID_TRACKS.has(programTrack) || programTrack === 'alumni_archive') {
      return errorResponse('Invalid programTrack for enrollment', 400, 'INVALID_TRACK', null, request, env);
    }

    const niosClassRaw = Number(body.niosClass ?? body.nios_class ?? 5);
    if (!Number.isInteger(niosClassRaw) || niosClassRaw < 0 || niosClassRaw > 12) {
      return errorResponse('niosClass must be an integer between 0 and 12', 400, 'INVALID_NIOS_CLASS', null, request, env);
    }

    const canSetSayyid = ROLE_GROUPS.LEADERSHIP_FINANCE.includes(session.activeRole);
    const requestedSayyid =
      body.isSayyidHashimi === true ||
      body.isSayyidHashimi === 1 ||
      body.is_sayyid_hashimi === true ||
      body.is_sayyid_hashimi === 1;
    const isSayyidHashimi = canSetSayyid && requestedSayyid ? 1 : 0;

    const currentPara = Math.max(1, Math.min(30, Math.trunc(Number(body.currentPara ?? body.current_para ?? 1) || 1)));
    const memorizedParas = Math.max(
      0,
      Math.min(30, Math.trunc(Number(body.memorizedParas ?? body.memorized_paras ?? 0) || 0))
    );
    const currentSurah =
      sanitizeText(body.currentSurah || body.current_surah || '', 80) ||
      defaultSurahForTrack(programTrack);
    const bloodGroup = sanitizeText(body.bloodGroup || body.blood_group || 'B+', 10) || 'B+';
    const allergyNotes = sanitizeText(body.allergyNotes || body.allergy_notes || 'None', 240);

    const assignedUstadId = await resolveAssignedUstad(
      db,
      tenantId,
      sanitizeText(body.assignedUstadId || body.assigned_ustad_id || '', 80),
      programTrack
    );

    const customGr = sanitizeText(body.grNumber || body.gr_number || '', 40);
    const grNumber = customGr || (await generateNextGrNumber(db, tenantId));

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
          studentId,
          tenantId,
          grNumber,
          fullNameEn,
          fullNameUr,
          dob,
          genderWing,
          isSayyidHashimi,
          nfcQrUid,
          programTrack,
          niosClassRaw,
          currentPara,
          memorizedParas,
          currentSurah,
          assignedUstadId,
          bloodGroup,
          allergyNotes
        )
        .run();
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('UNIQUE') || msg.includes('gr_number')) {
        return errorResponse(
          `GR number ${grNumber} already exists`,
          409,
          'DUPLICATE_GR_NUMBER',
          null,
          request,
          env
        );
      }
      throw err;
    }

    const roomCode = sanitizeText(body.roomCode || body.room_code || 'R01', 16) || 'R01';
    const bedCode = await generateBedCode(db, tenantId, roomCode, body.bedCode || body.bed_code);

    await db
      .prepare(
        `INSERT INTO hostel_rooms_muster (
           id, tenant_id, student_id, room_code, bed_code, bedding_status, presence_state
         ) VALUES (?, ?, ?, ?, ?, 'clean_issued', 'in_hostel')`
      )
      .bind(makeId('hst'), tenantId, studentId, roomCode, bedCode)
      .run();

    const waliName = sanitizeText(body.waliName || body.guardianNameEn || body.guardian_name_en || '', 120);
    const waliWhatsappRaw = sanitizeText(
      body.waliWhatsapp || body.guardianWhatsapp || body.whatsapp_e164 || '',
      32
    );
    if (waliName) {
      await db
        .prepare(
          `INSERT INTO guardians_contacts (
             id, tenant_id, student_id, relation_type, full_name_en, full_name_ur,
             whatsapp_e164, home_address, preferred_lang
           ) VALUES (?, ?, ?, 'father', ?, ?, ?, ?, 'ur')`
        )
        .bind(
          makeId('grd'),
          tenantId,
          studentId,
          waliName,
          sanitizeText(body.waliNameUr || waliName, 120),
          normalizeWhatsapp(waliWhatsappRaw),
          sanitizeText(body.homeAddress || body.home_address || '', 240)
        )
        .run();
    }

    await seedQaidaIfApplicable(db, tenantId, studentId, programTrack);

    const createdRow = await db
      .prepare(
        `SELECT s.*, h.room_code, h.bed_code, h.presence_state, h.bedding_status
         FROM students_enrollment s
         LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id
         WHERE s.id = ? AND s.tenant_id = ?
         LIMIT 1`
      )
      .bind(studentId, tenantId)
      .first();

    await logAudit(db, tenantId, session.userId, session.activeRole, 'STUDENT_ENROLLED', `student:${studentId}`, {
      grNumber,
      programTrack,
      niosClass: niosClassRaw,
      roomCode,
      bedCode
    });

    return jsonResponse(
      {
        ok: true,
        student: redactStudentForRole(createdRow, session.activeRole)
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'approve_admission') {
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

    if (adm.stage_status === 'enrolled') {
      return errorResponse(
        'This admission application has already been enrolled',
        409,
        'ALREADY_ENROLLED',
        { admissionId },
        request,
        env
      );
    }

    const programTrack = VALID_TRACKS.has(adm.program_track) && adm.program_track !== 'alumni_archive'
      ? adm.program_track
      : 'hifz';
    const genderWing = VALID_WINGS.has(adm.gender_wing) ? adm.gender_wing : 'baneen';
    const niosClass = Math.max(0, Math.min(12, Math.trunc(Number(adm.nios_target_class ?? 5) || 5)));

    const assignedUstadId = await resolveAssignedUstad(
      db,
      tenantId,
      sanitizeText(body.assignedUstadId || body.assigned_ustad_id || '', 80),
      programTrack
    );

    const studentId = makeId('stu');
    const grNumber = await generateNextGrNumber(db, tenantId);
    const nfcQrUid = `QR-MQWS-${studentId.slice(-6).toUpperCase()}`;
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
        studentId,
        tenantId,
        grNumber,
        adm.applicant_name_en,
        adm.applicant_name_ur || adm.applicant_name_en,
        adm.dob || '2015-01-01',
        genderWing,
        nfcQrUid,
        programTrack,
        niosClass,
        defaultSurahForTrack(programTrack),
        assignedUstadId,
        adm.allergy_health_notes || 'None'
      )
      .run();

    await db
      .prepare(
        `INSERT INTO guardians_contacts (
           id, tenant_id, student_id, relation_type, full_name_en, full_name_ur,
           whatsapp_e164, home_address, preferred_lang
         ) VALUES (?, ?, ?, 'father', ?, '', ?, ?, 'ur')`
      )
      .bind(
        makeId('grd'),
        tenantId,
        studentId,
        adm.wali_name,
        normalizeWhatsapp(adm.wali_whatsapp_e164),
        adm.local_guardian_contact || ''
      )
      .run();

    await db
      .prepare(
        `INSERT INTO hostel_rooms_muster (
           id, tenant_id, student_id, room_code, bed_code, bedding_status, presence_state
         ) VALUES (?, ?, ?, ?, ?, 'clean_issued', 'in_hostel')`
      )
      .bind(makeId('hst'), tenantId, studentId, roomCode, bedCode)
      .run();

    await seedQaidaIfApplicable(db, tenantId, studentId, programTrack);

    await db
      .prepare(
        `UPDATE admissions_waitlist
         SET stage_status = 'enrolled',
             notes = CASE
               WHEN trim(COALESCE(notes, '')) = '' THEN ?
               ELSE notes || ' | ' || ?
             END
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        `Enrolled as ${grNumber} (${roomCode}/${bedCode})`,
        `Enrolled as ${grNumber} (${roomCode}/${bedCode})`,
        admissionId,
        tenantId
      )
      .run();

    const nowIso = toIsoUtc();
    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
           student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'admission_enrolled', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `adm_enrolled:${admissionId}`,
        normalizeWhatsapp(adm.wali_whatsapp_e164),
        studentId,
        `Assalamu Alaikum ${adm.wali_name}. ${adm.applicant_name_en} is officially enrolled at Madrasa Markazul Quran Was Sunnah, Sulibele (GR: ${grNumber}, Room: ${roomCode}, Bed: ${bedCode}).`,
        `السلام علیکم ${adm.wali_name}۔ ${adm.applicant_name_ur || adm.applicant_name_en} کا داخلہ مدرسہ مرکز القرآن والسنۃ، سلی بیلے میں مکمل ہو گیا ہے (جی آر: ${grNumber}، کمرہ: ${roomCode})۔`,
        JSON.stringify({ admissionId, studentId, grNumber, roomCode, bedCode }),
        nowIso
      )
      .run();

    await logAudit(db, tenantId, session.userId, session.activeRole, 'ADMISSION_APPROVED', `admission:${admissionId}`, {
      studentId,
      grNumber,
      roomCode,
      bedCode,
      assignedUstadId
    });

    return jsonResponse(
      {
        ok: true,
        studentId,
        grNumber,
        roomCode,
        bedCode,
        assignedUstadId
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'update_admission_stage') {
    const admissionId = sanitizeText(body.admissionId || body.admission_id || '', 80);
    const stageStatus = sanitizeText(body.stageStatus || body.stage_status || '', 32).toLowerCase();
    const notes = body.notes !== undefined ? sanitizeText(body.notes, 500) : undefined;
    const rawScore = body.entranceScore !== undefined ? body.entranceScore : body.entrance_score;

    if (!admissionId) {
      return errorResponse('admissionId is required', 400, 'MISSING_ADMISSION_ID', null, request, env);
    }
    if (!VALID_ADMISSION_STAGES.has(stageStatus)) {
      return errorResponse(
        'stageStatus must be applied, interview_set, waitlisted_bed, offered, enrolled, or declined',
        400,
        'INVALID_STAGE',
        null,
        request,
        env
      );
    }

    let entranceScore = undefined;
    if (rawScore !== undefined && rawScore !== null && String(rawScore).trim() !== '') {
      const scoreNum = Math.trunc(Number(rawScore));
      if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100) {
        return errorResponse(
          'entranceScore must be an integer between 0 and 100',
          400,
          'INVALID_SCORE',
          null,
          request,
          env
        );
      }
      entranceScore = scoreNum;
    } else if (rawScore === null || rawScore === '') {
      entranceScore = null;
    }

    const existing = await db
      .prepare('SELECT id FROM admissions_waitlist WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(admissionId, tenantId)
      .first();
    if (!existing) {
      return errorResponse('Admission application not found', 404, 'ADMISSION_NOT_FOUND', null, request, env);
    }

    const sets = ['stage_status = ?'];
    const params = [stageStatus];
    if (entranceScore !== undefined) {
      sets.push('entrance_score = ?');
      params.push(entranceScore);
    }
    if (notes !== undefined) {
      sets.push('notes = ?');
      params.push(notes);
    }
    params.push(admissionId, tenantId);

    await db
      .prepare(`UPDATE admissions_waitlist SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`)
      .bind(...params)
      .run();

    await logAudit(db, tenantId, session.userId, session.activeRole, 'ADMISSION_STAGE_UPDATED', `admission:${admissionId}`, {
      stageStatus,
      entranceScore: entranceScore === undefined ? null : entranceScore
    });

    return jsonResponse({ ok: true, admissionId, stageStatus }, 200, null, request, env);
  }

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
  const auth = await requireAuth(request, env, ROLE_GROUPS.ADMIN, true);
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
    .prepare('SELECT * FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(studentId, tenantId)
    .first();

  if (!existing) {
    return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
  }

  const updates = [];
  const binds = [];
  const changed = {};

  const sayyidProvided =
    body.isSayyidHashimi !== undefined || body.is_sayyid_hashimi !== undefined;
  if (sayyidProvided) {
    if (!ROLE_GROUPS.LEADERSHIP_FINANCE.includes(session.activeRole)) {
      return errorResponse(
        'Only Shariah Lead or Finance Admin can update the Sayyid/Hashimi Zakat protection flag',
        403,
        'FORBIDDEN_SAYYID_EDIT',
        { activeRole: session.activeRole },
        request,
        env
      );
    }
    const rawSayyid = body.isSayyidHashimi !== undefined ? body.isSayyidHashimi : body.is_sayyid_hashimi;
    const sayyidInt = rawSayyid === true || rawSayyid === 1 || rawSayyid === '1' ? 1 : 0;
    updates.push('is_sayyid_hashimi = ?');
    binds.push(sayyidInt);
    changed.isSayyidHashimi = sayyidInt;
  }

  const rawTrack = body.programTrack !== undefined ? body.programTrack : body.program_track;
  if (rawTrack !== undefined) {
    const cleanTrack = sanitizeText(rawTrack, 32).toLowerCase();
    if (!VALID_TRACKS.has(cleanTrack)) {
      return errorResponse('Invalid programTrack', 400, 'INVALID_TRACK', null, request, env);
    }
    updates.push('program_track = ?');
    binds.push(cleanTrack);
    changed.programTrack = cleanTrack;
  }

  const rawNios = body.niosClass !== undefined ? body.niosClass : body.nios_class;
  if (rawNios !== undefined) {
    const niosInt = Number(rawNios);
    if (!Number.isInteger(niosInt) || niosInt < 0 || niosInt > 12) {
      return errorResponse('niosClass must be an integer between 0 and 12', 400, 'INVALID_NIOS_CLASS', null, request, env);
    }
    updates.push('nios_class = ?');
    binds.push(niosInt);
    changed.niosClass = niosInt;
  }

  if (body.status !== undefined) {
    const cleanStatus = sanitizeText(body.status, 24).toLowerCase();
    if (!VALID_STATUSES.has(cleanStatus)) {
      return errorResponse('Invalid student status', 400, 'INVALID_STATUS', null, request, env);
    }
    updates.push('status = ?');
    binds.push(cleanStatus);
    changed.status = cleanStatus;
  }

  const rawAllergy = body.allergyNotes !== undefined ? body.allergyNotes : body.allergy_notes;
  if (rawAllergy !== undefined) {
    const cleanAllergy = sanitizeText(rawAllergy, 240);
    updates.push('allergy_notes = ?');
    binds.push(cleanAllergy);
    changed.allergyNotes = cleanAllergy;
  }

  const rawUstad = body.assignedUstadId !== undefined ? body.assignedUstadId : body.assigned_ustad_id;
  if (rawUstad !== undefined) {
    const cleanUstad = sanitizeText(rawUstad, 80);
    if (cleanUstad) {
      const ustadRow = await db
        .prepare(
          'SELECT id FROM users_staff_profiles WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1'
        )
        .bind(cleanUstad, tenantId)
        .first();
      if (!ustadRow) {
        return errorResponse('Assigned Ustad profile not found', 404, 'USTAD_NOT_FOUND', null, request, env);
      }
      updates.push('assigned_ustad_id = ?');
      binds.push(cleanUstad);
      changed.assignedUstadId = cleanUstad;
    } else {
      updates.push('assigned_ustad_id = NULL');
      changed.assignedUstadId = null;
    }
  }

  if (updates.length === 0) {
    return errorResponse('No valid updatable fields were supplied', 400, 'NO_CHANGES', null, request, env);
  }

  binds.push(studentId, tenantId);
  await db
    .prepare(`UPDATE students_enrollment SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`)
    .bind(...binds)
    .run();

  const updated = await db
    .prepare(
      `SELECT s.*, u.full_name_en AS ustad_name_en, h.room_code, h.bed_code, h.presence_state
       FROM students_enrollment s
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       LEFT JOIN hostel_rooms_muster h ON h.student_id = s.id
       WHERE s.id = ? AND s.tenant_id = ?
       LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'STUDENT_UPDATED', `student:${studentId}`, changed);

  return jsonResponse(
    {
      ok: true,
      student: redactStudentForRole(updated, session.activeRole)
    },
    200,
    null,
    request,
    env
  );
}
