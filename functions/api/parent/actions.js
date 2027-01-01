/**
 * POST /api/parent/actions
 * Parent Portal interactive actions with strict ownership-first checks (no 404 oracle),
 * partial-payment-safe fee settlement + duplicate UTR block, OTP-free watchman alert notes,
 * WhatsApp 1-5 simulator, Gate arrival alerts, wallet top-up, and confidential Fee Muafi.
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import {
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
  sanitizeText,
  toIsoUtc
} from '../../_lib/http.js';
import { generateReceiptSerial, signVerifiablePayload } from '../../_lib/shariah.js';

const URDU_DIGITS = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
};

const VALID_PAYMENT_MODES = new Set([
  'upi',
  'bank_transfer',
  'imps',
  'neft',
  'card',
  'cash_office'
]);

function defaultReturnDueString() {
  const target = new Date(Date.now() + 48 * 3600 * 1000 + (5 * 60 + 30) * 60 * 1000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d} 18:00:00`;
}

async function resolveStudentAndGuardian(db, session, studentId) {
  const tenantId = session.tenantId;

  // Enforce guardian ownership FIRST for real parents to eliminate 404 existence oracles
  if (session.activeRole !== 'shariah_lead') {
    const guardian = await db
      .prepare('SELECT * FROM guardians_contacts WHERE tenant_id = ? AND student_id = ? AND guardian_user_id = ? LIMIT 1')
      .bind(tenantId, studentId, session.userId)
      .first();

    if (!guardian) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_CHILD',
        error: 'You are not authorized to perform actions for this student'
      };
    }

    const student = await db
      .prepare(
        `SELECT s.id, s.gr_number, s.full_name_en, s.full_name_ur, s.program_track,
                s.current_para, s.current_surah, s.nios_class, s.assigned_ustad_id,
                u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
         FROM students_enrollment s
         LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
         WHERE s.id = ? AND s.tenant_id = ? LIMIT 1`
      )
      .bind(studentId, tenantId)
      .first();

    if (!student) {
      return { ok: false, status: 403, code: 'FORBIDDEN_CHILD', error: 'You are not authorized to perform actions for this student' };
    }
    return { ok: true, student, guardian, effectiveGuardianUserId: session.userId };
  }

  const student = await db
    .prepare(
      `SELECT s.id, s.gr_number, s.full_name_en, s.full_name_ur, s.program_track,
              s.current_para, s.current_surah, s.nios_class, s.assigned_ustad_id,
              u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
       FROM students_enrollment s
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       WHERE s.id = ? AND s.tenant_id = ? LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  if (!student) return { ok: false, status: 404, code: 'STUDENT_NOT_FOUND', error: 'Student not found' };

  const guardian = await db
    .prepare('SELECT * FROM guardians_contacts WHERE tenant_id = ? AND student_id = ? ORDER BY created_at ASC LIMIT 1')
    .bind(tenantId, studentId)
    .first();

  return { ok: true, student, guardian, effectiveGuardianUserId: guardian?.guardian_user_id || session.userId };
}

async function markLatestLogAcknowledged(db, tenantId, studentId) {
  const latestLog = await db
    .prepare(
      `SELECT id FROM hifz_daily_logs
       WHERE tenant_id = ? AND student_id = ? AND log_status != 'undone'
         AND NOT (log_status = 'grace_pending' AND datetime(notify_after_utc) > datetime('now'))
       ORDER BY log_date DESC, created_at DESC LIMIT 1`
    )
    .bind(tenantId, studentId)
    .first();

  if (latestLog) {
    await db
      .prepare("UPDATE hifz_daily_logs SET parent_ack_at = datetime('now') WHERE id = ? AND tenant_id = ?")
      .bind(latestLog.id, tenantId)
      .run();
  }
  return latestLog ? latestLog.id : null;
}

async function loadAuthorizedInvoice(db, session, invoiceId) {
  const tenantId = session.tenantId;
  if (session.activeRole !== 'shariah_lead') {
    const invoice = await db
      .prepare(
        `SELECT f.*
         FROM fee_invoices_ledgers f
         INNER JOIN guardians_contacts g ON g.student_id = f.student_id AND g.tenant_id = f.tenant_id
         WHERE f.id = ? AND f.tenant_id = ? AND g.guardian_user_id = ? LIMIT 1`
      )
      .bind(invoiceId, tenantId, session.userId)
      .first();
    if (!invoice) return { ok: false, status: 403, code: 'FORBIDDEN_INVOICE', error: 'You are not authorized to pay this invoice' };
    return { ok: true, invoice };
  }
  const invoice = await db.prepare('SELECT * FROM fee_invoices_ledgers WHERE id = ? AND tenant_id = ? LIMIT 1').bind(invoiceId, tenantId).first();
  if (!invoice) return { ok: false, status: 404, code: 'INVOICE_NOT_FOUND', error: 'Fee invoice not found' };
  return { ok: true, invoice };
}

async function handlePayFee(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const invoiceId = sanitizeText(body.invoiceId || body.invoice_id || '', 80);
  const bankUtrRef = sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80);
  const rawMode = sanitizeText(body.paymentMode || body.payment_mode || 'upi', 32).toLowerCase();
  const paymentMode = VALID_PAYMENT_MODES.has(rawMode) ? rawMode : 'upi';

  if (!invoiceId) return errorResponse('invoiceId is required', 400, 'MISSING_INVOICE_ID', null, request, env);
  if (!bankUtrRef || bankUtrRef.length < 4) {
    return errorResponse('Please enter a valid UPI / Bank UTR reference (at least 4 characters)', 400, 'UTR_REQUIRED', null, request, env);
  }

  const invRes = await loadAuthorizedInvoice(db, session, invoiceId);
  if (!invRes.ok) return errorResponse(invRes.error, invRes.status, invRes.code, null, request, env);
  const invoice = invRes.invoice;

  const owned = await resolveStudentAndGuardian(db, session, invoice.student_id);
  if (!owned.ok) return errorResponse(owned.error, owned.status, owned.code, null, request, env);

  const paidNowMinor = Math.max(0, Number(invoice.amount_minor || 0) - Number(invoice.paid_minor || 0));
  if (invoice.payment_status === 'paid' || invoice.payment_status === 'waived_scholarship' || paidNowMinor <= 0) {
    return errorResponse('This invoice is already settled.', 409, 'INVOICE_ALREADY_SETTLED', { invoiceId, receiptSerial: invoice.receipt_serial }, request, env);
  }

  const duplicateUtr = await db
    .prepare('SELECT id FROM fee_invoices_ledgers WHERE tenant_id = ? AND lower(bank_ref_matched) = lower(?) AND id != ? LIMIT 1')
    .bind(tenantId, bankUtrRef, invoiceId)
    .first();
  if (duplicateUtr) {
    return errorResponse('This Bank/UPI UTR reference has already been matched to another invoice.', 409, 'DUPLICATE_UTR_REF', { bankUtrRef }, request, env);
  }

  const { student, guardian } = owned;
  const receiptSerial = generateReceiptSerial('FEE');
  const paidNowInr = Math.round(paidNowMinor) / 100;
  const obv3Payload = {
    type: 'BoardingFeeReceipt',
    issuer: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru 562129)',
    serialNo: receiptSerial,
    invoiceNo: invoice.invoice_no,
    billingMonth: invoice.billing_month,
    studentId: student.id,
    studentGr: student.gr_number,
    studentNameEn: student.full_name_en,
    amountMinor: paidNowMinor,
    amountInr: paidNowInr,
    invoiceTotalMinor: Number(invoice.amount_minor || 0),
    previouslyPaidMinor: Number(invoice.paid_minor || 0),
    paymentMode,
    maskedUtr: bankUtrRef.length > 4 ? `***${bankUtrRef.slice(-4)}` : bankUtrRef,
    issuedAt: toIsoUtc()
  };
  const verifyHash = await signVerifiablePayload(obv3Payload);

  await db
    .prepare("UPDATE fee_invoices_ledgers SET paid_minor = amount_minor, payment_status = 'paid', payment_mode = ?, bank_ref_matched = ?, receipt_serial = ? WHERE id = ? AND tenant_id = ?")
    .bind(paymentMode, bankUtrRef, receiptSerial, invoiceId, tenantId)
    .run();

  await db
    .prepare(
      `INSERT INTO sanads_certificates (
         id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
         credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
         issued_by_name, status
       ) VALUES (?, ?, ?, ?, ?, ?, 'voluntary_receipt', 'boarding_fee', ?, ?, ?, 'Haji Yusuf Sahab (Finance & Admin)', 'valid')`
    )
    .bind(makeId('crt'), tenantId, receiptSerial, student.id, student.full_name_en, student.full_name_ur || '', paidNowMinor, JSON.stringify(obv3Payload), verifyHash)
    .run();

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `fee:${invoiceId}:${receiptSerial}`,
    recipientE164: guardian?.whatsapp_e164 || session.phoneE164 || '+917760490593',
    studentId: student.id,
    templateKey: 'fee_payment_receipt',
    messageEn: `JazakAllah Khair. Boarding fee receipt ${receiptSerial} (INR ${paidNowInr.toFixed(2)}, ${invoice.billing_month}, UTR ${bankUtrRef}) verified for ${student.full_name_en}. Verify hash: ${verifyHash.slice(0, 16)}.`,
    messageUr: `جزاک اللہ خیراً۔ ${student.full_name_ur} کی ماہانہ فیس (${paidNowInr.toFixed(2)} روپے، ماہ ${invoice.billing_month}) کی مصدقہ رسید ${receiptSerial} جاری کر دی گئی ہے۔`,
    payload: { invoiceId, receiptSerial, verifyHash, amountInr: paidNowInr, paidNowMinor },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_FEE_PAID', `fee_invoices_ledgers:${invoiceId}`, {
    studentId: student.id, receiptSerial, amountMinor: paidNowMinor, paymentMode
  });
  return jsonResponse({ ok: true, invoiceId, receiptSerial, verifyHash, amountInr: paidNowInr, paidNowMinor, paymentStatus: 'paid' }, 200, null, request, env);
}

async function buildWhatsappReviewReply(db, tenantId, student) {
  const [latestLog, qaida, latestExam] = await Promise.all([
    db
      .prepare(
        `SELECT para_no, surah_name, sabaq_lines, sabqi_pages, manzil_para, grade_label, notes_ur
         FROM hifz_daily_logs
         WHERE tenant_id = ? AND student_id = ? AND log_status != 'undone'
           AND NOT (log_status = 'grace_pending' AND datetime(notify_after_utc) > datetime('now'))
         ORDER BY log_date DESC, created_at DESC LIMIT 1`
      )
      .bind(tenantId, student.id)
      .first(),
    db.prepare('SELECT qaida_edition, current_takhti, makharij_badge, remarks_ur FROM qaida_noorani_progress WHERE tenant_id = ? AND student_id = ? LIMIT 1').bind(tenantId, student.id).first(),
    db.prepare('SELECT hijri_month, subject_title, marks_obtained, max_marks, grade_tier FROM exams_blind_grading WHERE tenant_id = ? AND student_id = ? ORDER BY recorded_at DESC LIMIT 1').bind(tenantId, student.id).first()
  ]);

  const dailyEn = latestLog
    ? `Para ${latestLog.para_no} (${latestLog.surah_name}): Sabaq ${latestLog.sabaq_lines} lines, Sabqi ${latestLog.sabqi_pages}p, Manzil Para ${latestLog.manzil_para}, Grade ${latestLog.grade_label}.`
    : qaida
      ? `${qaida.qaida_edition} Takhti/Para ${qaida.current_takhti} (${qaida.makharij_badge}).`
      : `Para ${student.current_para}, N.I.O.S. Class ${student.nios_class}.`;
  const examEn = latestExam ? ` Latest Review (${latestExam.hijri_month}): ${latestExam.subject_title} - ${latestExam.marks_obtained}/${latestExam.max_marks} (${latestExam.grade_tier}).` : '';

  const dailyUr = latestLog
    ? `پارہ ${latestLog.para_no}: سبق ${latestLog.sabaq_lines} سطریں، سبقی ${latestLog.sabqi_pages} صفحات، منزل پارہ ${latestLog.manzil_para}۔${latestLog.notes_ur ? ' ' + latestLog.notes_ur : ''}`
    : qaida
      ? `تختی/پارہ ${qaida.current_takhti} (${qaida.remarks_ur || 'تعلیم بخوبی جاری ہے'})۔`
      : `پارہ ${student.current_para} اور این آئی او ایس جماعت ${student.nios_class} میں تعلیم جاری ہے۔`;
  const examUr = latestExam ? ` ماہانہ جائزہ (${latestExam.hijri_month}): ${latestExam.marks_obtained}/${latestExam.max_marks} (${latestExam.grade_tier})۔` : '';

  return {
    systemEffect: 'audio_review_summary_generated',
    replyEn: `Progress & Monthly Review Summary for ${student.full_name_en}: ${dailyEn}${examEn}`,
    replyUr: `${student.full_name_ur} کی تعلیمی و ماہانہ جائزہ رپورٹ: ${dailyUr}${examUr}`
  };
}

async function buildWhatsappNeedsReply(db, tenantId) {
  const openNeeds = await db
    .prepare("SELECT title_en, title_ur, allowed_fund_head, target_minor, fulfilled_minor FROM campus_needs_board WHERE tenant_id = ? AND status = 'open' ORDER BY sort_order ASC LIMIT 4")
    .bind(tenantId)
    .all();

  const needsLinesEn = (openNeeds?.results || [])
    .map((n) => `${n.title_en} (${n.allowed_fund_head}, INR ${Math.max(0, Math.round((Number(n.target_minor) - Number(n.fulfilled_minor)) / 100))} remaining)`)
    .join('; ');
  const needsLinesUr = (openNeeds?.results || []).map((n) => n.title_ur).join('، ');

  return {
    systemEffect: 'bank_needs_info_sent',
    replyEn: `Official Segregated Accounts (Zero-Solicitation Info, Sulibele Campus): Bank A (Zakat Tamleek ONLY - non-Sayyid Mustahiq students, IFSC: SBIN0007014-ZKT) is strictly separate from Bank B (Lillah for Matbakh 3 meals & fruit, projector, printer, library, utilities, IFSC: SBIN0007014-LIL) and Bank C (Waqf Phase 2). Current Open Campus Needs: ${needsLinesEn || 'All current needs fulfilled.'}`,
    replyUr: `مدرسہ مرکزالقرآن والسنہ، سولی بیلے کے علیحدہ بینک کھاتے: بینک اے صرف زکوٰۃ تملیکِ شرعی (مستحق غیر سید طلبہ) کے لیے، اور بینک بی صرف للہ (مطبخ، کتب خانہ، پروجیکٹر، پرنٹر اور بجلی) کے لیے مخصوص ہے۔ موجودہ کیمپس ضروریات: ${needsLinesUr || 'الحمدللہ تمام ضروریات مکمل ہیں'}۔`
  };
}

async function issueGateOtpForStudent(db, tenantId, student, pickupPerson, returnDue) {
  const otpCode = randomDigits(6);
  await db
    .prepare(
      `UPDATE hostel_rooms_muster
       SET presence_state = 'approved_home_leave_otp', active_otp_code = ?,
           active_pickup_person = ?, leave_return_due = ?, last_muster_at = datetime('now')
       WHERE tenant_id = ? AND student_id = ?`
    )
    .bind(otpCode, pickupPerson, returnDue, tenantId, student.id)
    .run();

  await db
    .prepare(
      `INSERT INTO safeguarding_ews_alerts (
         id, tenant_id, student_id, alert_category, severity_band,
         cctv_cam_ref, watchman_id, action_note
       ) VALUES (?, ?, ?, 'watchman_cctv_gate_otp', 'info_gate', 'CCTV-CAM-01', 'usr-watchman', ?)`
    )
    .bind(
      makeId('alrt'),
      tenantId,
      student.id,
      `Home leave Gate OTP generated for ${student.full_name_en}. Authorized pickup: ${pickupPerson}. Expected return: ${returnDue}. Awaiting Watchman verification.`
    )
    .run();

  return otpCode;
}

async function handleWhatsappReply(request, env, db, session, ctx, body) {
  const { tenantId, student, recipientE164, guardianNameEn, guardianNameUr } = ctx;
  const digit = sanitizeText(String(body.digit ?? ''), 8).replace(/[۰-۹٠-٩]/g, (ch) => URDU_DIGITS[ch] || ch).trim();
  if (!['1', '2', '3', '4', '5'].includes(digit)) {
    return errorResponse('digit must be one of "1", "2", "3", "4", or "5"', 400, 'INVALID_WHATSAPP_DIGIT', null, request, env);
  }

  let replyEn = '';
  let replyUr = '';
  let systemEffect = '';
  let generatedOtp = null;

  if (digit === '1') {
    const logId = await markLatestLogAcknowledged(db, tenantId, student.id);
    systemEffect = 'parent_ack_recorded';
    replyEn = `JazakAllah Khair ${guardianNameEn}. Your "Sun Liya" acknowledgement for ${student.full_name_en} has been delivered to ${student.ustad_name_en || 'the Halqah Ustad'}.`;
    replyUr = `جزاک اللہ خیراً ${guardianNameUr}۔ ${student.full_name_ur} کی رپورٹ پر آپ کی "سن لیا" تصدیق استادِ محترم تک پہنچا دی گئی ہے۔`;
    await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_SUN_LIYA', `students_enrollment:${student.id}`, { via: 'whatsapp_reply_1', logId });
  } else if (digit === '2') {
    const returnDue = defaultReturnDueString();
    generatedOtp = await issueGateOtpForStudent(db, tenantId, student, `${guardianNameEn} (Wali)`, returnDue);
    systemEffect = 'gate_otp_generated';
    replyEn = `Gate Pickup OTP for ${student.full_name_en}: ${generatedOtp}. Please show this 6-digit OTP to Janab Kareemullah (24/7 Watchman) at Sulibele Main Gate. Expected return: ${returnDue}.`;
    replyUr = `${student.full_name_ur} کی گھریلو رخصت کے لیے گیٹ او ٹی پی: ${generatedOtp}۔ براہِ کرم مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو یہ کوڈ دکھائیں۔ متوقع واپسی: ${returnDue}۔`;
  } else if (digit === '3') {
    ({ systemEffect, replyEn, replyUr } = await buildWhatsappReviewReply(db, tenantId, student));
  } else if (digit === '4') {
    ({ systemEffect, replyEn, replyUr } = await buildWhatsappNeedsReply(db, tenantId));
  } else {
    systemEffect = 'ustad_callback_scheduled';
    const ustadEn = student.ustad_name_en || 'Assigned Halqah Ustad';
    const ustadUr = student.ustad_name_ur || 'متعلقہ استادِ محترم';
    replyEn = `Callback ticket registered for ${guardianNameEn}. ${ustadEn} will call you during the parent consultation window (Asr to Maghrib, 5:15 PM - 6:00 PM IST) regarding ${student.full_name_en}.`;
    replyUr = `محترم ${guardianNameUr}، آپ کی کال بیک درخواست درج کر لی گئی ہے۔ ${ustadUr} عصر تا مغرب (شام ۵:۱۵ تا ۶:۰۰ بجے) آپ سے ${student.full_name_ur} کے متعلق رابطہ فرمائیں گے۔`;
    await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_CALLBACK_REQUESTED', `students_enrollment:${student.id}`, {
      assignedUstadId: student.assigned_ustad_id || null, windowIst: '17:15-18:00 (Asr to Maghrib)'
    });
  }

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `wareply:${student.id}:${digit}:${Date.now()}:${makeId('k')}`,
    recipientE164,
    studentId: student.id,
    templateKey: digit === '5' ? 'ustad_callback_ticket' : `whatsapp_bot_reply_${digit}`,
    messageEn: replyEn,
    messageUr: replyUr,
    payload: { digit, systemEffect, hasOtp: Boolean(generatedOtp) },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_WHATSAPP_REPLY', `students_enrollment:${student.id}`, {
    digit, systemEffect, hasOtp: Boolean(generatedOtp)
  });
  return jsonResponse({ ok: true, digit, replyEn, replyUr, systemEffect, generatedOtp }, 200, null, request, env);
}

async function handleRequestChhutti(request, env, db, session, ctx, body) {
  const { tenantId, student, recipientE164, guardianNameEn } = ctx;
  const pickupPersonName = sanitizeText(body.pickupPersonName || body.pickup_person_name || '', 120) || `${guardianNameEn} (Wali)`;
  const returnDue = sanitizeText(body.returnDue || body.return_due || '', 40) || defaultReturnDueString();
  const otpCode = await issueGateOtpForStudent(db, tenantId, student, pickupPersonName, returnDue);

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `chhutti:${student.id}:${otpCode}:${Date.now()}`,
    recipientE164,
    studentId: student.id,
    templateKey: 'gate_leave_otp',
    messageEn: `Approved Gate Pickup OTP for ${student.full_name_en}: ${otpCode}. Pickup person: ${pickupPersonName}. Expected return: ${returnDue}. Show at Sulibele Main Gate to Janab Kareemullah.`,
    messageUr: `${student.full_name_ur} کی رخصت کے لیے گیٹ او ٹی پی: ${otpCode}۔ لینے والے: ${pickupPersonName}۔ متوقع واپسی: ${returnDue}۔ مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو دکھائیں۔`,
    payload: { studentId: student.id, pickupPersonName, returnDue },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_CHHUTTI_OTP_ISSUED', `hostel_rooms_muster:${student.id}`, {
    pickupPersonName, returnDue
  });
  return jsonResponse({ ok: true, otpCode, pickupPersonName, returnDue, studentId: student.id }, 201, null, request, env);
}

async function handleImAtGate(request, env, db, session, ctx, body) {
  const { tenantId, student, recipientE164, guardianNameEn } = ctx;
  const arrivalNote = sanitizeText(body.arrivalNote || body.arrival_note || '', 240);
  const hostel = await db
    .prepare('SELECT room_code, bed_code, active_otp_code FROM hostel_rooms_muster WHERE tenant_id = ? AND student_id = ? LIMIT 1')
    .bind(tenantId, student.id)
    .first();

  const alertId = makeId('alrt');
  const roomPart = hostel ? ` (Room ${hostel.room_code} / ${hostel.bed_code})` : '';
  const otpPart = hostel?.active_otp_code ? ' Active Gate OTP on file for Watchman verification.' : '';
  const noteText =
    `Parent at Sulibele Main Gate: ${guardianNameEn} arrived for ${student.full_name_en}${roomPart}.${otpPart} Watchman Janab Kareemullah & Caretaker Hafiz Nadeem notified.${arrivalNote ? ' Note: ' + arrivalNote : ''}`;

  await db
    .prepare(
      `INSERT INTO safeguarding_ews_alerts (
         id, tenant_id, student_id, alert_category, severity_band,
         cctv_cam_ref, watchman_id, action_note
       ) VALUES (?, ?, ?, 'parent_at_gate', 'amber_followup', 'CCTV-CAM-01', 'usr-watchman', ?)`
    )
    .bind(alertId, tenantId, student.id, noteText)
    .run();

  const msgEn = `Watchman Janab Kareemullah & Caretaker Hafiz Nadeem have been alerted that ${guardianNameEn} is at Sulibele Main Gate for ${student.full_name_en}.`;
  const msgUr = `مرکزی گیٹ پر چوکیدار جناب کریم اللہ اور دارالاقامہ نگران حافظ ندیم کو آپ کی آمد کی اطلاع دے دی گئی ہے۔`;

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `gate:${student.id}:${alertId}`,
    recipientE164,
    studentId: student.id,
    templateKey: 'parent_at_gate_alert',
    messageEn: msgEn,
    messageUr: msgUr,
    payload: { alertId, studentId: student.id },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_AT_GATE', `safeguarding_ews_alerts:${alertId}`, {
    studentId: student.id, roomCode: hostel?.room_code || null
  });
  return jsonResponse({ ok: true, alertId, studentId: student.id, messageEn: msgEn, messageUr: msgUr }, 201, null, request, env);
}

async function handleTopupWallet(request, env, db, session, ctx, body) {
  const { tenantId, student, recipientE164, guardianNameEn } = ctx;
  const amountInrRaw = Number(body.amountInr ?? body.amount_inr);
  const bankUtrRef = sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80);

  if (!Number.isFinite(amountInrRaw) || amountInrRaw < 10 || amountInrRaw > 25000) {
    return errorResponse('amountInr must be between 10 and 25,000 INR', 400, 'INVALID_TOPUP_AMOUNT', null, request, env);
  }

  const amountMinor = Math.round(amountInrRaw * 100);
  const amountInr = amountMinor / 100;
  const latestWallet = await db
    .prepare('SELECT running_balance_minor, weekly_cap_minor FROM canteen_prepaid_wallets WHERE tenant_id = ? AND student_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .bind(tenantId, student.id)
    .first();

  const runningBalanceMinor = Number(latestWallet?.running_balance_minor || 0) + amountMinor;
  const weeklyCapMinor = Number(latestWallet?.weekly_cap_minor || 10000);
  const txnId = makeId('wal');
  const itemNote = bankUtrRef
    ? `Parent wallet top-up by ${guardianNameEn} (UTR: ${bankUtrRef})`
    : `Parent wallet top-up by ${guardianNameEn}`;

  await db
    .prepare(
      `INSERT INTO canteen_prepaid_wallets (
         id, tenant_id, student_id, txn_type, item_note,
         amount_minor, running_balance_minor, weekly_cap_minor, logged_by
       ) VALUES (?, ?, ?, 'parent_topup', ?, ?, ?, ?, ?)`
    )
    .bind(txnId, tenantId, student.id, itemNote, amountMinor, runningBalanceMinor, weeklyCapMinor, session.userId)
    .run();

  const runningBalanceInr = Math.round(runningBalanceMinor) / 100;
  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `wtopup:${txnId}`,
    recipientE164,
    studentId: student.id,
    templateKey: 'wallet_topup_confirmed',
    messageEn: `Pocket & stationery wallet credited with INR ${amountInr.toFixed(2)} for ${student.full_name_en}. New balance: INR ${runningBalanceInr.toFixed(2)}.`,
    messageUr: `${student.full_name_ur} کے اسٹیشنری و پاکٹ والٹ میں ${amountInr.toFixed(2)} روپے جمع ہو گئے ہیں۔ نیا بیلنس: ${runningBalanceInr.toFixed(2)} روپے۔`,
    payload: { txnId, amountInr, runningBalanceInr },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_WALLET_TOPUP', `canteen_prepaid_wallets:${txnId}`, {
    studentId: student.id, amountMinor, runningBalanceMinor
  });
  return jsonResponse({ ok: true, txnId, studentId: student.id, amountInr, runningBalanceMinor, runningBalanceInr }, 201, null, request, env);
}

async function handleRequestMuafi(request, env, db, session, ctx, body) {
  const { tenantId, student, effectiveGuardianUserId } = ctx;
  const requestedWaiverPct = Math.trunc(Number(body.requestedWaiverPct ?? body.requested_waiver_pct));
  const reasonPrivate = sanitizeText(body.reasonPrivate || body.reason_private || '', 1000);

  if (!Number.isFinite(requestedWaiverPct) || requestedWaiverPct < 10 || requestedWaiverPct > 100) {
    return errorResponse('requestedWaiverPct must be between 10 and 100', 400, 'INVALID_WAIVER_PCT', null, request, env);
  }
  if (!reasonPrivate || reasonPrivate.length < 5) {
    return errorResponse('Please share a brief confidential note for Mufti Faisal Sahab and Haji Yusuf Sahab', 400, 'MISSING_REASON', null, request, env);
  }

  const requestId = makeId('muafi');
  await db
    .prepare(
      `INSERT INTO fee_muafi_requests (
         id, tenant_id, student_id, guardian_user_id, requested_waiver_pct, reason_private, status
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending')`
    )
    .bind(requestId, tenantId, student.id, effectiveGuardianUserId, requestedWaiverPct, reasonPrivate)
    .run();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_MUAFI_REQUESTED', `fee_muafi_requests:${requestId}`, {
    studentId: student.id, requestedWaiverPct, confidential: true
  });
  return jsonResponse({ ok: true, requestId, studentId: student.id, requestedWaiverPct, status: 'pending' }, 201, null, request, env);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, ROLE_GROUPS.PARENT, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 32768);
  if (!parsed.ok) return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 40).toLowerCase();

  if (action === 'pay_fee') return handlePayFee(request, env, db, session, body);

  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  if (!studentId) return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);

  const owned = await resolveStudentAndGuardian(db, session, studentId);
  if (!owned.ok) return errorResponse(owned.error, owned.status, owned.code, null, request, env);

  const ctx = {
    tenantId: session.tenantId,
    student: owned.student,
    effectiveGuardianUserId: owned.effectiveGuardianUserId,
    recipientE164: owned.guardian?.whatsapp_e164 || session.phoneE164 || '+917760490593',
    guardianNameEn: owned.guardian?.full_name_en || session.fullNameEn || 'Guardian',
    guardianNameUr: owned.guardian?.full_name_ur || session.fullNameUr || 'سرپرست'
  };

  if (action === 'sun_liya') {
    const logId = await markLatestLogAcknowledged(db, session.tenantId, studentId);
    const ackAt = toIsoUtc();
    await logAudit(db, session.tenantId, session.userId, session.activeRole, 'PARENT_SUN_LIYA', `students_enrollment:${studentId}`, { logId, ackAt });
    return jsonResponse({ ok: true, ackAt, logId, studentId }, 200, null, request, env);
  }
  if (action === 'whatsapp_reply') return handleWhatsappReply(request, env, db, session, ctx, body);
  if (action === 'request_chhutti') return handleRequestChhutti(request, env, db, session, ctx, body);
  if (action === 'im_at_gate') return handleImAtGate(request, env, db, session, ctx, body);
  if (action === 'topup_wallet') return handleTopupWallet(request, env, db, session, ctx, body);
  if (action === 'request_muafi') return handleRequestMuafi(request, env, db, session, ctx, body);

  return errorResponse(
    `Unsupported parent action: ${action || '(empty)'}`,
    400,
    'INVALID_ACTION',
    { supportedActions: ['sun_liya', 'whatsapp_reply', 'request_chhutti', 'im_at_gate', 'pay_fee', 'topup_wallet', 'request_muafi'] },
    request,
    env
  );
}
