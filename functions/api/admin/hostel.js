/**
 * GET / POST /api/admin/hostel
 * Darul Iqamah Hostel Muster, Bedding & Laundry Status, 24/7 Watchman CCTV Gate OTP,
 * Live Matbakh Headcount Stock, and Sickbay / Madrasa Vehicle Medical Dispatch.
 */

import { ROLE_GROUPS, logAudit, redactStudentForRole, requireAuth } from '../../_lib/auth.js';
import {
  constantTimeEqual,
  errorResponse,
  handleOptions,
  jsonResponse,
  makeId,
  readJsonBody,
  sanitizeText,
  todayIsoDate,
  toIsoUtc
} from '../../_lib/http.js';

const HOSTEL_ROLES = Array.from(
  new Set([...ROLE_GROUPS.ADMIN, ...ROLE_GROUPS.HOSTEL_OPS])
);

const VALID_BEDDING = new Set(['clean_issued', 'laundry_in_progress', 'needs_wash']);
const VALID_MEAL_SLOTS = new Set([
  'breakfast',
  'lunch',
  'evening_fruit',
  'dinner',
  'weekly_biryani',
  'all_3_meals_and_fruit',
  'sehri',
  'iftar'
]);
const VALID_MATBAKH_KINDS = new Set([
  'purchase_in',
  'voluntary_needs_gift_in',
  'daily_3meals_fruit_issue',
  'weekly_biryani_issue',
  'wastage_audit'
]);
const VALID_MATBAKH_FUNDS = new Set(['matbakh_lillah', 'zakat_tamleek_boarder']);
const VALID_MEDICAL_SEVERITIES = new Set([
  'campus_first_aid',
  'monitor_rest',
  'madrasa_vehicle_clinic',
  'hoskote_hospital_urgent'
]);

async function getLiveInHostelCount(db, tenantId) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM hostel_rooms_muster h
       INNER JOIN students_enrollment s ON s.id = h.student_id
       WHERE h.tenant_id = ?
         AND s.status = 'active'
         AND h.presence_state = 'in_hostel'`
    )
    .bind(tenantId)
    .first();
  return Number(row?.cnt || 0);
}

async function getGuardianWhatsapp(db, tenantId, studentId) {
  const row = await db
    .prepare(
      `SELECT whatsapp_e164, full_name_en
       FROM guardians_contacts
       WHERE tenant_id = ? AND student_id = ?
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .bind(tenantId, studentId)
    .first();
  return {
    phone: row?.whatsapp_e164 || '+917760490593',
    guardianName: row?.full_name_en || 'Parent / Guardian'
  };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, HOSTEL_ROLES, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;

  const [roomsRes, matbakhRes, medicalRes, alertsRes] = await Promise.all([
    db
      .prepare(
        `SELECT
           h.*,
           s.gr_number,
           s.full_name_en,
           s.full_name_ur,
           s.program_track,
           s.nios_class,
           s.blood_group,
           s.allergy_notes
         FROM hostel_rooms_muster h
         INNER JOIN students_enrollment s ON s.id = h.student_id
         WHERE h.tenant_id = ? AND s.status = 'active'
         ORDER BY h.room_code ASC, h.bed_code ASC`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT *
         FROM matbakh_kitchen_stock
         WHERE tenant_id = ?
         ORDER BY meal_date DESC, logged_at DESC
         LIMIT 25`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           m.*,
           s.gr_number,
           s.full_name_en AS student_name_en,
           s.full_name_ur AS student_name_ur,
           s.allergy_notes,
           s.blood_group,
           u.full_name_en AS medical_ustad_name_en
         FROM sickbay_medical_logs m
         INNER JOIN students_enrollment s ON s.id = m.student_id
         LEFT JOIN users_staff_profiles u ON u.id = m.medical_ustad_id
         WHERE m.tenant_id = ?
         ORDER BY m.visited_at DESC
         LIMIT 30`
      )
      .bind(tenantId)
      .all(),

    db
      .prepare(
        `SELECT
           a.*,
           s.gr_number,
           s.full_name_en AS student_name_en,
           s.full_name_ur AS student_name_ur,
           w.full_name_en AS watchman_name_en
         FROM safeguarding_ews_alerts a
         LEFT JOIN students_enrollment s ON s.id = a.student_id
         LEFT JOIN users_staff_profiles w ON w.id = a.watchman_id
         WHERE a.tenant_id = ?
         ORDER BY
           CASE WHEN a.resolved_at IS NULL THEN 0 ELSE 1 END,
           a.created_at DESC
         LIMIT 30`
      )
      .bind(tenantId)
      .all()
  ]);

  const rooms = (roomsRes?.results || []).map((row) =>
    redactStudentForRole(row, session.activeRole)
  );

  const summary = {
    totalBeds: rooms.length,
    inHostel: 0,
    onLeave: 0,
    clinicTrip: 0,
    overdue: 0,
    cleanBedding: 0,
    laundryPending: 0
  };

  for (const r of rooms) {
    if (r.presence_state === 'in_hostel') summary.inHostel += 1;
    else if (r.presence_state === 'approved_home_leave_otp') summary.onLeave += 1;
    else if (r.presence_state === 'clinic_vehicle_trip') summary.clinicTrip += 1;
    else if (r.presence_state === 'overdue_return') summary.overdue += 1;

    if (r.bedding_status === 'clean_issued') summary.cleanBedding += 1;
    else summary.laundryPending += 1;
  }

  const recentLogs = matbakhRes?.results || [];
  const staffGuestCount =
    recentLogs.length > 0 ? Number(recentLogs[0].staff_guest_count || 8) : 8;
  const liveStudentsToFeed = summary.inHostel;

  return jsonResponse(
    {
      ok: true,
      summary,
      rooms,
      matbakh: {
        liveStudentsToFeed,
        staffGuestCount,
        totalPlates: liveStudentsToFeed + staffGuestCount,
        recentLogs
      },
      medicalLogs: medicalRes?.results || [],
      gateAlerts: alertsRes?.results || []
    },
    200,
    null,
    request,
    env
  );
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, HOSTEL_ROLES, true);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const tenantId = session.tenantId;

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'run_night_muster') {
    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET last_muster_at = datetime('now')
         WHERE tenant_id = ? AND presence_state = 'in_hostel'`
      )
      .bind(tenantId)
      .run();

    const accountedCount = await getLiveInHostelCount(db, tenantId);

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'NIGHT_MUSTER_COMPLETE',
      'hostel_rooms_muster',
      { accountedCount }
    );

    return jsonResponse(
      {
        ok: true,
        accountedCount,
        completedAt: toIsoUtc()
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'update_bedding') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const beddingStatus = sanitizeText(
      body.beddingStatus || body.bedding_status || '',
      32
    ).toLowerCase();

    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }
    if (!VALID_BEDDING.has(beddingStatus)) {
      return errorResponse(
        'beddingStatus must be clean_issued, laundry_in_progress, or needs_wash',
        400,
        'INVALID_BEDDING_STATUS',
        null,
        request,
        env
      );
    }

    const res = await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET bedding_status = ?,
             last_laundry_at = CASE WHEN ? = 'clean_issued' THEN datetime('now') ELSE last_laundry_at END
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(beddingStatus, beddingStatus, tenantId, studentId)
      .run();

    if (!res?.meta || Number(res.meta.changes || 0) === 0) {
      return errorResponse(
        'Hostel bed record not found for student',
        404,
        'HOSTEL_RECORD_NOT_FOUND',
        null,
        request,
        env
      );
    }

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'HOSTEL_BEDDING_UPDATED',
      `student:${studentId}`,
      { beddingStatus }
    );

    return jsonResponse({ ok: true, studentId, beddingStatus }, 200, null, request, env);
  }

  if (action === 'verify_gate_otp') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const otpCode = sanitizeText(body.otpCode || body.otp_code || '', 16);
    const cctvCamRef =
      sanitizeText(body.cctvCamRef || body.cctv_cam_ref || 'CCTV-CAM-01', 40) || 'CCTV-CAM-01';

    if (!studentId || !otpCode) {
      return errorResponse(
        'studentId and otpCode are required',
        400,
        'MISSING_OTP_FIELDS',
        null,
        request,
        env
      );
    }

    const row = await db
      .prepare(
        `SELECT h.*, s.full_name_en, s.full_name_ur, s.gr_number
         FROM hostel_rooms_muster h
         INNER JOIN students_enrollment s ON s.id = h.student_id
         WHERE h.tenant_id = ? AND h.student_id = ?
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    if (!row) {
      return errorResponse('Hostel record not found for student', 404, 'HOSTEL_RECORD_NOT_FOUND', null, request, env);
    }

    const storedOtp = String(row.active_otp_code || '').trim();
    if (!storedOtp || !constantTimeEqual(storedOtp, otpCode)) {
      await logAudit(
        db,
        tenantId,
        session.userId,
        session.activeRole,
        'GATE_OTP_FAILED',
        `student:${studentId}`,
        { cctvCamRef }
      );
      return errorResponse(
        'Invalid or expired gate pickup OTP. Departure denied.',
        400,
        'INVALID_OTP',
        { studentId },
        request,
        env
      );
    }

    const pickupPerson = row.active_pickup_person || 'Authorized Guardian';

    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = 'approved_home_leave_otp',
             active_otp_code = NULL,
             last_muster_at = datetime('now')
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(tenantId, studentId)
      .run();

    await db
      .prepare(
        `UPDATE safeguarding_ews_alerts
         SET resolved_at = datetime('now')
         WHERE tenant_id = ?
           AND student_id = ?
           AND alert_category = 'watchman_cctv_gate_otp'
           AND resolved_at IS NULL`
      )
      .bind(tenantId, studentId)
      .run();

    const alertId = makeId('alrt');
    await db
      .prepare(
        `INSERT INTO safeguarding_ews_alerts (
           id, tenant_id, student_id, alert_category, severity_band,
           cctv_cam_ref, watchman_id, action_note, resolved_at
         ) VALUES (?, ?, ?, 'watchman_cctv_gate_otp', 'info_gate', ?, ?, ?, datetime('now'))`
      )
      .bind(
        alertId,
        tenantId,
        studentId,
        cctvCamRef,
        session.userId,
        `Gate OTP verified by ${session.fullNameEn}. ${row.full_name_en} departed campus safely with ${pickupPerson} (${cctvCamRef}).`
      )
      .run();

    const guardian = await getGuardianWhatsapp(db, tenantId, studentId);
    const nowIso = toIsoUtc();
    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
           student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'gate_exit_confirmed', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `gate_exit:${studentId}:${Date.now()}`,
        guardian.phone,
        studentId,
        `Assalamu Alaikum ${guardian.guardianName}. Gate OTP verified at Sulibele Main Gate (${cctvCamRef}). ${row.full_name_en} has departed with ${pickupPerson}.`,
        `السلام علیکم ${guardian.guardianName}۔ مرکزی گیٹ (${cctvCamRef}) پر او ٹی پی کی تصدیق ہو گئی۔ ${row.full_name_ur} کو ${pickupPerson} کے ہمراہ روانہ کر دیا گیا ہے۔`,
        JSON.stringify({ studentId, cctvCamRef, pickupPerson }),
        nowIso
      )
      .run();

    const liveStudentsToFeed = await getLiveInHostelCount(db, tenantId);

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'GATE_OTP_VERIFIED',
      `student:${studentId}`,
      { cctvCamRef, pickupPerson, liveStudentsToFeed }
    );

    return jsonResponse(
      {
        ok: true,
        verified: true,
        studentId,
        studentNameEn: row.full_name_en,
        pickupPerson,
        cctvCamRef,
        liveStudentsToFeed
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'mark_returned') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const cctvCamRef =
      sanitizeText(body.cctvCamRef || body.cctv_cam_ref || 'CCTV-CAM-01', 40) || 'CCTV-CAM-01';

    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }

    const row = await db
      .prepare(
        `SELECT h.*, s.full_name_en, s.full_name_ur
         FROM hostel_rooms_muster h
         INNER JOIN students_enrollment s ON s.id = h.student_id
         WHERE h.tenant_id = ? AND h.student_id = ?
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    if (!row) {
      return errorResponse('Hostel record not found for student', 404, 'HOSTEL_RECORD_NOT_FOUND', null, request, env);
    }

    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = 'in_hostel',
             active_otp_code = NULL,
             active_pickup_person = NULL,
             leave_return_due = NULL,
             last_muster_at = datetime('now')
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(tenantId, studentId)
      .run();

    await db
      .prepare(
        `UPDATE safeguarding_ews_alerts
         SET resolved_at = datetime('now')
         WHERE tenant_id = ?
           AND student_id = ?
           AND alert_category = 'watchman_cctv_gate_otp'
           AND resolved_at IS NULL`
      )
      .bind(tenantId, studentId)
      .run();

    await db
      .prepare(
        `INSERT INTO safeguarding_ews_alerts (
           id, tenant_id, student_id, alert_category, severity_band,
           cctv_cam_ref, watchman_id, action_note, resolved_at
         ) VALUES (?, ?, ?, 'watchman_cctv_gate_otp', 'info_gate', ?, ?, ?, datetime('now'))`
      )
      .bind(
        makeId('alrt'),
        tenantId,
        studentId,
        cctvCamRef,
        session.userId,
        `${row.full_name_en} checked back into Darul Iqamah (${row.room_code}) via ${cctvCamRef} by ${session.fullNameEn}.`
      )
      .run();

    const guardian = await getGuardianWhatsapp(db, tenantId, studentId);
    const nowIso = toIsoUtc();
    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
           student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'gate_return_confirmed', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `gate_return:${studentId}:${Date.now()}`,
        guardian.phone,
        studentId,
        `Assalamu Alaikum ${guardian.guardianName}. ${row.full_name_en} has safely returned to Darul Iqamah (${row.room_code}) at Madrasa Markazul Quran Was Sunnah (${cctvCamRef}).`,
        `السلام علیکم ${guardian.guardianName}۔ ${row.full_name_ur} بحفاظت دارالاقامہ (${row.room_code}) مدرسہ مرکز القرآن والسنۃ واپس پہنچ گئے ہیں۔`,
        JSON.stringify({ studentId, cctvCamRef, roomCode: row.room_code }),
        nowIso
      )
      .run();

    const liveStudentsToFeed = await getLiveInHostelCount(db, tenantId);

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'HOSTEL_STUDENT_RETURNED',
      `student:${studentId}`,
      { cctvCamRef, liveStudentsToFeed }
    );

    return jsonResponse(
      {
        ok: true,
        studentId,
        presenceState: 'in_hostel',
        liveStudentsToFeed
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'log_matbakh') {
    const mealSlot = sanitizeText(
      body.mealSlot || body.meal_slot || 'all_3_meals_and_fruit',
      32
    ).toLowerCase();
    const itemNameEn = sanitizeText(body.itemNameEn || body.item_name_en || '', 160);
    const itemNameUr = sanitizeText(body.itemNameUr || body.item_name_ur || itemNameEn, 160) || itemNameEn;
    const txnKind = sanitizeText(
      body.txnKind || body.txn_kind || 'daily_3meals_fruit_issue',
      32
    ).toLowerCase();
    const fundSource = sanitizeText(
      body.fundSource || body.fund_source || 'matbakh_lillah',
      32
    ).toLowerCase();
    const quantityKgL = Number(body.quantityKgL ?? body.quantity_kg_l ?? 0);
    const staffGuestCount = Math.max(
      0,
      Math.min(200, Math.trunc(Number(body.staffGuestCount ?? body.staff_guest_count ?? 8) || 0))
    );
    const mealDate = sanitizeText(body.mealDate || body.meal_date || todayIsoDate(), 20);

    if (!itemNameEn) {
      return errorResponse('itemNameEn is required', 400, 'MISSING_ITEM_NAME', null, request, env);
    }
    if (!VALID_MEAL_SLOTS.has(mealSlot)) {
      return errorResponse('Invalid mealSlot', 400, 'INVALID_MEAL_SLOT', null, request, env);
    }
    if (!VALID_MATBAKH_KINDS.has(txnKind)) {
      return errorResponse('Invalid txnKind', 400, 'INVALID_TXN_KIND', null, request, env);
    }
    if (!VALID_MATBAKH_FUNDS.has(fundSource)) {
      return errorResponse('Invalid fundSource', 400, 'INVALID_FUND_SOURCE', null, request, env);
    }
    if (!Number.isFinite(quantityKgL) || quantityKgL < 0) {
      return errorResponse('quantityKgL must be a non-negative number', 400, 'INVALID_QUANTITY', null, request, env);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate)) {
      return errorResponse('mealDate must be YYYY-MM-DD', 400, 'INVALID_DATE', null, request, env);
    }

    const liveStudentsToFeed = await getLiveInHostelCount(db, tenantId);
    const logId = makeId('mtb');

    await db
      .prepare(
        `INSERT INTO matbakh_kitchen_stock (
           id, tenant_id, meal_date, meal_slot, item_name_en, item_name_ur,
           txn_kind, quantity_kg_l, students_fed_count, staff_guest_count, fund_source
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        logId,
        tenantId,
        mealDate,
        mealSlot,
        itemNameEn,
        itemNameUr,
        txnKind,
        quantityKgL,
        liveStudentsToFeed,
        staffGuestCount,
        fundSource
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'MATBAKH_LOGGED',
      `matbakh:${logId}`,
      { mealSlot, txnKind, liveStudentsToFeed, staffGuestCount, quantityKgL }
    );

    return jsonResponse(
      {
        ok: true,
        logId,
        liveStudentsToFeed,
        staffGuestCount,
        totalPlates: liveStudentsToFeed + staffGuestCount
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'log_medical') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const symptomSummary = sanitizeText(body.symptomSummary || body.symptom_summary || '', 300);
    const medicineGiven = sanitizeText(body.medicineGiven || body.medicine_given || '', 300);
    const severityLevel = sanitizeText(
      body.severityLevel || body.severity_level || 'campus_first_aid',
      32
    ).toLowerCase();
    const clinicName =
      sanitizeText(
        body.clinicName || body.clinic_name || 'Sulibele Primary Health Clinic',
        160
      ) || 'Sulibele Primary Health Clinic';
    const allergyChecked = body.allergyChecked === false || body.allergy_checked === 0 ? 0 : 1;

    if (!studentId || !symptomSummary || !medicineGiven) {
      return errorResponse(
        'studentId, symptomSummary, and medicineGiven are required',
        400,
        'MISSING_MEDICAL_FIELDS',
        null,
        request,
        env
      );
    }
    if (!VALID_MEDICAL_SEVERITIES.has(severityLevel)) {
      return errorResponse('Invalid severityLevel', 400, 'INVALID_SEVERITY', null, request, env);
    }

    const stu = await db
      .prepare(
        `SELECT id, full_name_en, full_name_ur, allergy_notes
         FROM students_enrollment
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(studentId, tenantId)
      .first();
    if (!stu) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
    }

    const vehicleDispatched =
      body.vehicleDispatched === true ||
      body.vehicle_dispatched === true ||
      body.vehicle_dispatched === 1 ||
      severityLevel === 'madrasa_vehicle_clinic' ||
      severityLevel === 'hoskote_hospital_urgent';

    const medicalLogId = makeId('med');
    await db
      .prepare(
        `INSERT INTO sickbay_medical_logs (
           id, tenant_id, student_id, medical_ustad_id, symptom_summary, medicine_given,
           allergy_checked, severity_level, vehicle_dispatched, clinic_name,
           vehicle_departed_at, vehicle_returned_at, parent_notified
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END, NULL, 1)`
      )
      .bind(
        medicalLogId,
        tenantId,
        studentId,
        session.userId,
        symptomSummary,
        medicineGiven,
        allergyChecked,
        severityLevel,
        vehicleDispatched ? 1 : 0,
        clinicName,
        vehicleDispatched ? 1 : 0
      )
      .run();

    if (vehicleDispatched) {
      await db
        .prepare(
          `UPDATE hostel_rooms_muster
           SET presence_state = 'clinic_vehicle_trip',
               last_muster_at = datetime('now')
           WHERE tenant_id = ? AND student_id = ?`
        )
        .bind(tenantId, studentId)
        .run();
    }

    const severityBand =
      severityLevel === 'hoskote_hospital_urgent'
        ? 'red_leadership_urgent'
        : vehicleDispatched
          ? 'amber_followup'
          : 'info_gate';

    await db
      .prepare(
        `INSERT INTO safeguarding_ews_alerts (
           id, tenant_id, student_id, alert_category, severity_band,
           cctv_cam_ref, watchman_id, action_note, resolved_at
         ) VALUES (?, ?, ?, 'frequent_clinic_alert', ?, 'CCTV-CAM-01', ?, ?, NULL)`
      )
      .bind(
        makeId('alrt'),
        tenantId,
        studentId,
        severityBand,
        session.userId,
        vehicleDispatched
          ? `Madrasa vehicle dispatched to ${clinicName} for ${stu.full_name_en} (${symptomSummary}). Medicine/Care: ${medicineGiven}.`
          : `Campus first-aid logged for ${stu.full_name_en}: ${symptomSummary}. Care: ${medicineGiven}.`
      )
      .run();

    const guardian = await getGuardianWhatsapp(db, tenantId, studentId);
    const nowIso = toIsoUtc();
    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
           student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'medical_sickbay_alert', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `med_alert:${medicalLogId}`,
        guardian.phone,
        studentId,
        `Medical Update for ${stu.full_name_en}: ${symptomSummary}. Care: ${medicineGiven}. ${vehicleDispatched ? `Madrasa vehicle escorted student to ${clinicName}.` : 'Treated at campus first-aid bay.'} Allergies checked: ${stu.allergy_notes || 'None'}.`,
        `طبی اطلاع برائے ${stu.full_name_ur}: ${symptomSummary}۔ علاج: ${medicineGiven}۔ ${vehicleDispatched ? `مدرسہ گاڑی کے ذریعے ${clinicName} لے جایا گیا ہے۔` : 'کیمپس فرسٹ ایڈ پر علاج کیا گیا ہے۔'}`,
        JSON.stringify({ medicalLogId, studentId, severityLevel, vehicleDispatched, clinicName }),
        nowIso
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'MEDICAL_LOGGED',
      `sickbay:${medicalLogId}`,
      { studentId, severityLevel, vehicleDispatched, clinicName }
    );

    return jsonResponse(
      {
        ok: true,
        medicalLogId,
        studentId,
        vehicleDispatched,
        presenceState: vehicleDispatched ? 'clinic_vehicle_trip' : 'in_hostel'
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'medical_return') {
    const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
    const medicalLogId = sanitizeText(body.medicalLogId || body.medical_log_id || '', 80);

    if (!studentId) {
      return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
    }

    const stu = await db
      .prepare('SELECT id, full_name_en, full_name_ur FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(studentId, tenantId)
      .first();
    if (!stu) {
      return errorResponse('Student not found', 404, 'STUDENT_NOT_FOUND', null, request, env);
    }

    if (medicalLogId) {
      await db
        .prepare(
          `UPDATE sickbay_medical_logs
           SET vehicle_returned_at = datetime('now')
           WHERE tenant_id = ? AND id = ?`
        )
        .bind(tenantId, medicalLogId)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE sickbay_medical_logs
           SET vehicle_returned_at = datetime('now')
           WHERE tenant_id = ?
             AND student_id = ?
             AND vehicle_dispatched = 1
             AND vehicle_returned_at IS NULL`
        )
        .bind(tenantId, studentId)
        .run();
    }

    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = 'in_hostel',
             last_muster_at = datetime('now')
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(tenantId, studentId)
      .run();

    await db
      .prepare(
        `UPDATE safeguarding_ews_alerts
         SET resolved_at = datetime('now')
         WHERE tenant_id = ?
           AND student_id = ?
           AND alert_category = 'frequent_clinic_alert'
           AND resolved_at IS NULL`
      )
      .bind(tenantId, studentId)
      .run();

    const guardian = await getGuardianWhatsapp(db, tenantId, studentId);
    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
           student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'medical_vehicle_returned', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `med_ret:${studentId}:${Date.now()}`,
        guardian.phone,
        studentId,
        `Alhamdulillah. ${stu.full_name_en} has returned safely from the clinic to Darul Iqamah at Madrasa Markazul Quran Was Sunnah and is resting comfortably.`,
        `الحمدللہ! ${stu.full_name_ur} کلینک سے بحفاظت دارالاقامہ واپس پہنچ کر آرام کر رہے ہیں۔`,
        JSON.stringify({ studentId, medicalLogId: medicalLogId || null }),
        toIsoUtc()
      )
      .run();

    const liveStudentsToFeed = await getLiveInHostelCount(db, tenantId);

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'MEDICAL_VEHICLE_RETURNED',
      `student:${studentId}`,
      { medicalLogId: medicalLogId || null, liveStudentsToFeed }
    );

    return jsonResponse(
      {
        ok: true,
        studentId,
        presenceState: 'in_hostel',
        liveStudentsToFeed
      },
      200,
      null,
      request,
      env
    );
  }

  return errorResponse(
    'Unsupported action. Use run_night_muster, update_bedding, verify_gate_otp, mark_returned, log_matbakh, log_medical, or medical_return.',
    400,
    'INVALID_ACTION',
    null,
    request,
    env
  );
}
