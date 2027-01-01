/**
 * POST /api/parent/actions
 * Parent Portal interactive actions with strict guardian-child ownership checks:
 * - sun_liya: 1-tap parent acknowledgement of latest daily report
 * - whatsapp_reply: 1-5 WhatsApp Bot simulator (1=Sun Liya, 2=Gate OTP, 3=Audio/Review Summary, 4=Bank IFSC & Needs Board, 5=Ustad Callback)
 * - request_chhutti: issues 6-digit Gate Pickup OTP on hostel_rooms_muster + watchman CCTV alert
 * - im_at_gate: notifies 24/7 Watchman & Darul Iqamah Caretaker that parent arrived at main gate
 * - pay_fee: settles fee invoice, issues SHA-256 verifiable receipt in sanads_certificates, queues WhatsApp receipt
 * - topup_wallet: tops up student's cashless stationery/pocket wallet
 * - request_muafi: submits 100% confidential fee waiver request to Mohtamim & Finance Lead only
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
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

function generateSixDigitOtp() {
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  return String(100000 + (rand[0] % 900000));
}

function defaultReturnDueString() {
  const target = new Date(Date.now() + 48 * 3600 * 1000 + (5 * 60 + 30) * 60 * 1000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d} 18:00:00`;
}

function toSqliteUtc(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

async function resolveStudentAndGuardian(db, session, studentId) {
  const tenantId = session.tenantId;
  const student = await db
    .prepare(
      `SELECT s.id, s.gr_number, s.full_name_en, s.full_name_ur, s.program_track,
              s.current_para, s.current_surah, s.nios_class, s.assigned_ustad_id,
              u.full_name_en AS ustad_name_en, u.full_name_ur AS ustad_name_ur
       FROM students_enrollment s
       LEFT JOIN users_staff_profiles u ON u.id = s.assigned_ustad_id
       WHERE s.id = ? AND s.tenant_id = ?
       LIMIT 1`
    )
    .bind(studentId, tenantId)
    .first();

  if (!student) {
    return { ok: false, status: 404, code: 'STUDENT_NOT_FOUND', error: 'Student not found' };
  }

  if (session.activeRole === 'shariah_lead') {
    const guardian = await db
      .prepare(
        `SELECT * FROM guardians_contacts
         WHERE tenant_id = ? AND student_id = ?
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    return {
      ok: true,
      student,
      guardian,
      effectiveGuardianUserId: guardian?.guardian_user_id || session.userId
    };
  }

  const guardian = await db
    .prepare(
      `SELECT * FROM guardians_contacts
       WHERE tenant_id = ? AND student_id = ? AND guardian_user_id = ?
       LIMIT 1`
    )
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

  return {
    ok: true,
    student,
    guardian,
    effectiveGuardianUserId: session.userId
  };
}

async function markLatestLogAcknowledged(db, tenantId, studentId) {
  const latestLog = await db
    .prepare(
      `SELECT id
       FROM hifz_daily_logs
       WHERE tenant_id = ? AND student_id = ? AND log_status != 'undone'
       ORDER BY log_date DESC, created_at DESC
       LIMIT 1`
    )
    .bind(tenantId, studentId)
    .first();

  if (latestLog) {
    await db
      .prepare(
        `UPDATE hifz_daily_logs
         SET parent_ack_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(latestLog.id, tenantId)
      .run();
  }

  return latestLog ? latestLog.id : null;
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, ROLE_GROUPS.PARENT, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 32768);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 40).toLowerCase();
  const tenantId = session.tenantId;

  // Special entry path for pay_fee where invoiceId determines the target studentId
  if (action === 'pay_fee') {
    const invoiceId = sanitizeText(body.invoiceId || body.invoice_id || '', 80);
    const bankUtrRef = sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80);
    const rawMode = sanitizeText(body.paymentMode || body.payment_mode || 'upi', 32).toLowerCase();
    const paymentMode = VALID_PAYMENT_MODES.has(rawMode) ? rawMode : 'upi';

    if (!invoiceId) {
      return errorResponse('invoiceId is required', 400, 'MISSING_INVOICE_ID', null, request, env);
    }
    if (!bankUtrRef || bankUtrRef.length < 4) {
      return errorResponse(
        'Please enter a valid UPI / Bank UTR reference (at least 4 characters)',
        400,
        'UTR_REQUIRED',
        null,
        request,
        env
      );
    }

    const invoice = await db
      .prepare(
        `SELECT * FROM fee_invoices_ledgers WHERE id = ? AND tenant_id = ? LIMIT 1`
      )
      .bind(invoiceId, tenantId)
      .first();

    if (!invoice) {
      return errorResponse('Fee invoice not found', 404, 'INVOICE_NOT_FOUND', { invoiceId }, request, env);
    }

    const owned = await resolveStudentAndGuardian(db, session, invoice.student_id);
    if (!owned.ok) {
      return errorResponse(owned.error, owned.status, owned.code, null, request, env);
    }

    if (invoice.payment_status === 'paid' || invoice.payment_status === 'waived_scholarship') {
      return errorResponse(
        'This invoice is already settled.',
        409,
        'INVOICE_ALREADY_SETTLED',
        { invoiceId, receiptSerial: invoice.receipt_serial },
        request,
        env
      );
    }

    const { student, guardian } = owned;
    const receiptSerial = generateReceiptSerial('FEE');
    const amountMinor = Number(invoice.amount_minor || 0);
    const amountInr = Math.round(amountMinor) / 100;
    const issuedAt = toIsoUtc();

    const obv3Payload = {
      type: 'BoardingFeeReceipt',
      issuer: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru 562129)',
      serialNo: receiptSerial,
      invoiceNo: invoice.invoice_no,
      billingMonth: invoice.billing_month,
      studentId: student.id,
      studentGr: student.gr_number,
      studentNameEn: student.full_name_en,
      amountMinor,
      amountInr,
      paymentMode,
      maskedUtr: bankUtrRef.length > 4 ? `***${bankUtrRef.slice(-4)}` : bankUtrRef,
      issuedAt
    };

    const verifyHash = await signVerifiablePayload(obv3Payload);

    await db
      .prepare(
        `UPDATE fee_invoices_ledgers
         SET paid_minor = amount_minor,
             payment_status = 'paid',
             payment_mode = ?,
             bank_ref_matched = ?,
             receipt_serial = ?
         WHERE id = ? AND tenant_id = ?`
      )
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
      .bind(
        makeId('crt'),
        tenantId,
        receiptSerial,
        student.id,
        student.full_name_en,
        student.full_name_ur || '',
        amountMinor,
        JSON.stringify(obv3Payload),
        verifyHash
      )
      .run();

    const recipientE164 = guardian?.whatsapp_e164 || session.phoneE164 || '+917760490593';
    const msgEn =
      `JazakAllah Khair. Boarding fee receipt ${receiptSerial} (INR ${amountInr.toFixed(2)}, ${invoice.billing_month}, UTR ${bankUtrRef}) verified for ${student.full_name_en}. Verify hash: ${verifyHash.slice(0, 16)}.`;
    const msgUr =
      `جزاک اللہ خیراً۔ ${student.full_name_ur} کی ماہانہ فیس (${amountInr.toFixed(2)} روپے، ماہ ${invoice.billing_month}) کی مصدقہ رسید ${receiptSerial} جاری کر دی گئی ہے۔`;

    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'fee_payment_receipt', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `fee:${invoiceId}:${receiptSerial}`,
        recipientE164,
        student.id,
        msgEn,
        msgUr,
        JSON.stringify({ invoiceId, receiptSerial, verifyHash, amountInr }),
        toSqliteUtc()
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_FEE_PAID',
      `fee_invoices_ledgers:${invoiceId}`,
      { studentId: student.id, receiptSerial, amountMinor, paymentMode }
    );

    return jsonResponse(
      {
        ok: true,
        invoiceId,
        receiptSerial,
        verifyHash,
        amountInr,
        paymentStatus: 'paid'
      },
      200,
      null,
      request,
      env
    );
  }

  // All remaining actions require studentId and ownership verification
  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  if (!studentId) {
    return errorResponse('studentId is required', 400, 'MISSING_STUDENT_ID', null, request, env);
  }

  const owned = await resolveStudentAndGuardian(db, session, studentId);
  if (!owned.ok) {
    return errorResponse(owned.error, owned.status, owned.code, null, request, env);
  }

  const { student, guardian, effectiveGuardianUserId } = owned;
  const recipientE164 = guardian?.whatsapp_e164 || session.phoneE164 || '+917760490593';
  const guardianNameEn = guardian?.full_name_en || session.fullNameEn || 'Guardian';
  const guardianNameUr = guardian?.full_name_ur || session.fullNameUr || 'سرپرست';

  if (action === 'sun_liya') {
    const logId = await markLatestLogAcknowledged(db, tenantId, studentId);
    const ackAt = toIsoUtc();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_SUN_LIYA',
      `students_enrollment:${studentId}`,
      { logId, ackAt }
    );

    return jsonResponse({ ok: true, ackAt, logId, studentId }, 200, null, request, env);
  }

  if (action === 'whatsapp_reply') {
    const rawDigit = sanitizeText(String(body.digit ?? ''), 8).replace(
      /[۰-۹٠-٩]/g,
      (ch) => URDU_DIGITS[ch] || ch
    );
    const digit = rawDigit.trim();
    if (!['1', '2', '3', '4', '5'].includes(digit)) {
      return errorResponse(
        'digit must be one of "1", "2", "3", "4", or "5"',
        400,
        'INVALID_WHATSAPP_DIGIT',
        null,
        request,
        env
      );
    }

    let replyEn = '';
    let replyUr = '';
    let systemEffect = '';
    let generatedOtp = null;

    if (digit === '1') {
      const logId = await markLatestLogAcknowledged(db, tenantId, studentId);
      systemEffect = 'parent_ack_recorded';
      replyEn = `JazakAllah Khair ${guardianNameEn}. Your "Sun Liya" acknowledgement for ${student.full_name_en} has been delivered to ${student.ustad_name_en || 'the Halqah Ustad'}.`;
      replyUr = `جزاک اللہ خیراً ${guardianNameUr}۔ ${student.full_name_ur} کی رپورٹ پر آپ کی "سن لیا" تصدیق استادِ محترم تک پہنچا دی گئی ہے۔`;
      await logAudit(db, tenantId, session.userId, session.activeRole, 'PARENT_SUN_LIYA', `students_enrollment:${studentId}`, { via: 'whatsapp_reply_1', logId });
    } else if (digit === '2') {
      generatedOtp = generateSixDigitOtp();
      const returnDue = defaultReturnDueString();
      const pickupPerson = `${guardianNameEn} (Wali)`;

      await db
        .prepare(
          `UPDATE hostel_rooms_muster
           SET presence_state = 'approved_home_leave_otp',
               active_otp_code = ?,
               active_pickup_person = ?,
               leave_return_due = ?,
               last_muster_at = datetime('now')
           WHERE tenant_id = ? AND student_id = ?`
        )
        .bind(generatedOtp, pickupPerson, returnDue, tenantId, studentId)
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
          studentId,
          `WhatsApp Reply 2: Home leave Gate OTP ${generatedOtp} generated for ${student.full_name_en}. Pickup by ${pickupPerson}. Return due: ${returnDue}.`
        )
        .run();

      systemEffect = 'gate_otp_generated';
      replyEn = `Gate Pickup OTP for ${student.full_name_en}: ${generatedOtp}. Please show this 6-digit OTP to Janab Kareemullah (24/7 Watchman) at Sulibele Main Gate. Expected return: ${returnDue}.`;
      replyUr = `${student.full_name_ur} کی گھریلو رخصت کے لیے گیٹ او ٹی پی: ${generatedOtp}۔ براہِ کرم مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو یہ کوڈ دکھائیں۔ متوقع واپسی: ${returnDue}۔`;
    } else if (digit === '3') {
      const [latestLog, qaida, latestExam] = await Promise.all([
        db
          .prepare(
            `SELECT para_no, surah_name, sabaq_lines, sabqi_pages, manzil_para, grade_label, notes_ur
             FROM hifz_daily_logs
             WHERE tenant_id = ? AND student_id = ? AND log_status != 'undone'
             ORDER BY log_date DESC, created_at DESC
             LIMIT 1`
          )
          .bind(tenantId, studentId)
          .first(),
        db
          .prepare(
            `SELECT qaida_edition, current_takhti, makharij_badge, remarks_ur
             FROM qaida_noorani_progress
             WHERE tenant_id = ? AND student_id = ?
             LIMIT 1`
          )
          .bind(tenantId, studentId)
          .first(),
        db
          .prepare(
            `SELECT hijri_month, subject_title, marks_obtained, max_marks, grade_tier, senior_ustad_notes
             FROM exams_blind_grading
             WHERE tenant_id = ? AND student_id = ?
             ORDER BY recorded_at DESC
             LIMIT 1`
          )
          .bind(tenantId, studentId)
          .first()
      ]);

      const dailyEn = latestLog
        ? `Para ${latestLog.para_no} (${latestLog.surah_name}): Sabaq ${latestLog.sabaq_lines} lines, Sabqi ${latestLog.sabqi_pages}p, Manzil Para ${latestLog.manzil_para}, Grade ${latestLog.grade_label}.`
        : qaida
          ? `${qaida.qaida_edition} Takhti/Para ${qaida.current_takhti} (${qaida.makharij_badge}).`
          : `Para ${student.current_para}, N.I.O.S. Class ${student.nios_class}.`;

      const examEn = latestExam
        ? ` Latest Review (${latestExam.hijri_month}): ${latestExam.subject_title} - ${latestExam.marks_obtained}/${latestExam.max_marks} (${latestExam.grade_tier}).`
        : '';

      const dailyUr = latestLog
        ? `پارہ ${latestLog.para_no}: سبق ${latestLog.sabaq_lines} سطریں، سبقی ${latestLog.sabqi_pages} صفحات، منزل پارہ ${latestLog.manzil_para}۔${latestLog.notes_ur ? ' ' + latestLog.notes_ur : ''}`
        : qaida
          ? `تختی/پارہ ${qaida.current_takhti} (${qaida.remarks_ur || 'تعلیم بخوبی جاری ہے'})۔`
          : `پارہ ${student.current_para} اور این آئی او ایس جماعت ${student.nios_class} میں تعلیم جاری ہے۔`;

      const examUr = latestExam
        ? ` ماہانہ جائزہ (${latestExam.hijri_month}): ${latestExam.marks_obtained}/${latestExam.max_marks} (${latestExam.grade_tier})۔`
        : '';

      systemEffect = 'audio_review_summary_generated';
      replyEn = `Progress & Monthly Review Summary for ${student.full_name_en}: ${dailyEn}${examEn}`;
      replyUr = `${student.full_name_ur} کی تعلیمی و ماہانہ جائزہ رپورٹ: ${dailyUr}${examUr}`;
    } else if (digit === '4') {
      const openNeeds = await db
        .prepare(
          `SELECT title_en, title_ur, allowed_fund_head, target_minor, fulfilled_minor
           FROM campus_needs_board
           WHERE tenant_id = ? AND status = 'open'
           ORDER BY sort_order ASC
           LIMIT 4`
        )
        .bind(tenantId)
        .all();

      const needsLinesEn = (openNeeds?.results || [])
        .map((n) => {
          const rem = Math.max(0, Math.round((Number(n.target_minor) - Number(n.fulfilled_minor)) / 100));
          return `${n.title_en} (${n.allowed_fund_head}, INR ${rem} remaining)`;
        })
        .join('; ');

      const needsLinesUr = (openNeeds?.results || [])
        .map((n) => `${n.title_ur}`)
        .join('، ');

      systemEffect = 'bank_needs_info_sent';
      replyEn =
        `Official Segregated Accounts (Zero-Solicitation Info, Sulibele Campus): Bank A (Zakat Tamleek ONLY - non-Sayyid Mustahiq students, IFSC: SBIN0007014-ZKT) is strictly separate from Bank B (Lillah for Matbakh 3 meals & fruit, projector, printer, library, utilities, IFSC: SBIN0007014-LIL) and Bank C (Waqf Phase 2). Current Open Campus Needs: ${needsLinesEn || 'All current needs fulfilled.'}`;
      replyUr =
        `مدرسہ مرکزالقرآن والسنہ کے علیحدہ بینک کھاتے: بینک اے صرف زکوٰۃ تملیکِ شرعی (مستحق غیر سید طلبہ) کے لیے، اور بینک بی صرف للہ (مطبخ، کتب خانہ، پروجیکٹر، پرنٹر اور بجلی) کے لیے مخصوص ہے۔ موجودہ کیمپس ضروریات: ${needsLinesUr || 'الحمدللہ تمام ضروریات مکمل ہیں'}۔`;
    } else if (digit === '5') {
      systemEffect = 'ustad_callback_scheduled';
      const ustadEn = student.ustad_name_en || 'Assigned Halqah Ustad';
      const ustadUr = student.ustad_name_ur || 'متعلقہ استادِ محترم';
      replyEn = `Callback ticket registered for ${guardianNameEn}. ${ustadEn} will call you during the parent consultation window (Asr to Maghrib, 5:15 PM - 6:00 PM IST) regarding ${student.full_name_en}.`;
      replyUr = `محترم ${guardianNameUr}، آپ کی کال بیک درخواست درج کر لی گئی ہے۔ ${ustadUr} عصر تا مغرب (شام ۵:۱۵ تا ۶:۰۰ بجے) آپ سے ${student.full_name_ur} کے متعلق رابطہ فرمائیں گے۔`;

      await logAudit(
        db,
        tenantId,
        session.userId,
        session.activeRole,
        'PARENT_CALLBACK_REQUESTED',
        `students_enrollment:${studentId}`,
        {
          assignedUstadId: student.assigned_ustad_id || null,
          windowIst: '17:15-18:00 (Asr to Maghrib)',
          guardianWhatsapp: recipientE164
        }
      );
    }

    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, ?, ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `wareply:${studentId}:${digit}:${Date.now()}:${makeId('k')}`,
        recipientE164,
        studentId,
        digit === '5' ? 'ustad_callback_ticket' : `whatsapp_bot_reply_${digit}`,
        replyEn,
        replyUr,
        JSON.stringify({ digit, systemEffect, generatedOtp }),
        toSqliteUtc()
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_WHATSAPP_REPLY',
      `students_enrollment:${studentId}`,
      { digit, systemEffect, hasOtp: Boolean(generatedOtp) }
    );

    return jsonResponse(
      {
        ok: true,
        digit,
        replyEn,
        replyUr,
        systemEffect,
        generatedOtp
      },
      200,
      null,
      request,
      env
    );
  }

  if (action === 'request_chhutti') {
    const pickupPersonName =
      sanitizeText(body.pickupPersonName || body.pickup_person_name || '', 120) ||
      `${guardianNameEn} (Wali)`;
    const returnDue =
      sanitizeText(body.returnDue || body.return_due || '', 40) || defaultReturnDueString();
    const otpCode = generateSixDigitOtp();

    await db
      .prepare(
        `UPDATE hostel_rooms_muster
         SET presence_state = 'approved_home_leave_otp',
             active_otp_code = ?,
             active_pickup_person = ?,
             leave_return_due = ?,
             last_muster_at = datetime('now')
         WHERE tenant_id = ? AND student_id = ?`
      )
      .bind(otpCode, pickupPersonName, returnDue, tenantId, studentId)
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
        studentId,
        `Chhutti Gate OTP ${otpCode} issued for ${student.full_name_en}. Authorized pickup: ${pickupPersonName}. Expected return: ${returnDue}.`
      )
      .run();

    const msgEn = `Approved Gate Pickup OTP for ${student.full_name_en}: ${otpCode}. Pickup person: ${pickupPersonName}. Expected return: ${returnDue}. Show at Sulibele Main Gate to Janab Kareemullah.`;
    const msgUr = `${student.full_name_ur} کی رخصت کے لیے گیٹ او ٹی پی: ${otpCode}۔ لینے والے: ${pickupPersonName}۔ متوقع واپسی: ${returnDue}۔ مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو دکھائیں۔`;

    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'gate_leave_otp', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `chhutti:${studentId}:${otpCode}:${Date.now()}`,
        recipientE164,
        studentId,
        msgEn,
        msgUr,
        JSON.stringify({ studentId, otpCode, pickupPersonName, returnDue }),
        toSqliteUtc()
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_CHHUTTI_OTP_ISSUED',
      `hostel_rooms_muster:${studentId}`,
      { pickupPersonName, returnDue }
    );

    return jsonResponse(
      {
        ok: true,
        otpCode,
        pickupPersonName,
        returnDue,
        studentId
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'im_at_gate') {
    const arrivalNote = sanitizeText(body.arrivalNote || body.arrival_note || '', 240);
    const hostel = await db
      .prepare(
        `SELECT room_code, bed_code, active_otp_code
         FROM hostel_rooms_muster
         WHERE tenant_id = ? AND student_id = ?
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    const alertId = makeId('alrt');
    const roomPart = hostel ? ` (Room ${hostel.room_code} / ${hostel.bed_code})` : '';
    const otpPart = hostel?.active_otp_code ? ` Active OTP: ${hostel.active_otp_code}.` : '';
    const noteText =
      `Parent at Sulibele Main Gate: ${guardianNameEn} arrived for ${student.full_name_en}${roomPart}.${otpPart} Watchman Janab Kareemullah & Caretaker Hafiz Nadeem notified.${arrivalNote ? ' Note: ' + arrivalNote : ''}`;

    await db
      .prepare(
        `INSERT INTO safeguarding_ews_alerts (
           id, tenant_id, student_id, alert_category, severity_band,
           cctv_cam_ref, watchman_id, action_note
         ) VALUES (?, ?, ?, 'parent_at_gate', 'amber_followup', 'CCTV-CAM-01', 'usr-watchman', ?)`
      )
      .bind(alertId, tenantId, studentId, noteText)
      .run();

    const msgEn = `Watchman Janab Kareemullah & Caretaker Hafiz Nadeem have been alerted that ${guardianNameEn} is at Sulibele Main Gate for ${student.full_name_en}.`;
    const msgUr = `مرکزی گیٹ پر چوکیدار جناب کریم اللہ اور دارالاقامہ نگران حافظ ندیم کو آپ کی آمد کی اطلاع دے دی گئی ہے۔`;

    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'parent_at_gate_alert', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `gate:${studentId}:${alertId}`,
        recipientE164,
        studentId,
        msgEn,
        msgUr,
        JSON.stringify({ alertId, studentId }),
        toSqliteUtc()
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_AT_GATE',
      `safeguarding_ews_alerts:${alertId}`,
      { studentId, roomCode: hostel?.room_code || null }
    );

    return jsonResponse(
      { ok: true, alertId, studentId, messageEn: msgEn, messageUr: msgUr },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'topup_wallet') {
    const amountInrRaw = Number(body.amountInr ?? body.amount_inr);
    const bankUtrRef = sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80);

    if (!Number.isFinite(amountInrRaw) || amountInrRaw < 10 || amountInrRaw > 25000) {
      return errorResponse(
        'amountInr must be between 10 and 25,000 INR',
        400,
        'INVALID_TOPUP_AMOUNT',
        null,
        request,
        env
      );
    }

    const amountMinor = Math.round(amountInrRaw * 100);
    const amountInr = amountMinor / 100;

    const latestWallet = await db
      .prepare(
        `SELECT running_balance_minor, weekly_cap_minor
         FROM canteen_prepaid_wallets
         WHERE tenant_id = ? AND student_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 1`
      )
      .bind(tenantId, studentId)
      .first();

    const prevBalanceMinor = Number(latestWallet?.running_balance_minor || 0);
    const weeklyCapMinor = Number(latestWallet?.weekly_cap_minor || 10000);
    const runningBalanceMinor = prevBalanceMinor + amountMinor;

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
      .bind(
        txnId,
        tenantId,
        studentId,
        itemNote,
        amountMinor,
        runningBalanceMinor,
        weeklyCapMinor,
        session.userId
      )
      .run();

    const runningBalanceInr = Math.round(runningBalanceMinor) / 100;
    const msgEn = `Pocket & stationery wallet credited with INR ${amountInr.toFixed(2)} for ${student.full_name_en}. New balance: INR ${runningBalanceInr.toFixed(2)}.`;
    const msgUr = `${student.full_name_ur} کے اسٹیشنری و پاکٹ والٹ میں ${amountInr.toFixed(2)} روپے جمع ہو گئے ہیں۔ نیا بیلنس: ${runningBalanceInr.toFixed(2)} روپے۔`;

    await db
      .prepare(
        `INSERT INTO sync_whatsapp_outbox (
           id, tenant_id, idempotency_key, channel_type,
           sender_e164, recipient_e164, student_id, template_key,
           message_en, message_ur, payload_json, send_after_utc, delivery_state
         ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, ?, 'wallet_topup_confirmed', ?, ?, ?, ?, 'delivered')`
      )
      .bind(
        makeId('wa'),
        tenantId,
        `wtopup:${txnId}`,
        recipientE164,
        studentId,
        msgEn,
        msgUr,
        JSON.stringify({ txnId, amountInr, runningBalanceInr }),
        toSqliteUtc()
      )
      .run();

    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_WALLET_TOPUP',
      `canteen_prepaid_wallets:${txnId}`,
      { studentId, amountMinor, runningBalanceMinor }
    );

    return jsonResponse(
      {
        ok: true,
        txnId,
        studentId,
        amountInr,
        runningBalanceMinor,
        runningBalanceInr
      },
      201,
      null,
      request,
      env
    );
  }

  if (action === 'request_muafi') {
    const requestedWaiverPct = Math.trunc(
      Number(body.requestedWaiverPct ?? body.requested_waiver_pct)
    );
    const reasonPrivate = sanitizeText(body.reasonPrivate || body.reason_private || '', 1000);

    if (!Number.isFinite(requestedWaiverPct) || requestedWaiverPct < 10 || requestedWaiverPct > 100) {
      return errorResponse(
        'requestedWaiverPct must be between 10 and 100',
        400,
        'INVALID_WAIVER_PCT',
        null,
        request,
        env
      );
    }

    if (!reasonPrivate || reasonPrivate.length < 5) {
      return errorResponse(
        'Please share a brief confidential note for Mufti Faisal Sahab and Haji Yusuf Sahab',
        400,
        'MISSING_REASON',
        null,
        request,
        env
      );
    }

    const requestId = makeId('muafi');
    await db
      .prepare(
        `INSERT INTO fee_muafi_requests (
           id, tenant_id, student_id, guardian_user_id,
           requested_waiver_pct, reason_private, status
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending')`
      )
      .bind(
        requestId,
        tenantId,
        studentId,
        effectiveGuardianUserId,
        requestedWaiverPct,
        reasonPrivate
      )
      .run();

    // Never write reasonPrivate into audit_trail to maintain strict family dignity and Purdah
    await logAudit(
      db,
      tenantId,
      session.userId,
      session.activeRole,
      'PARENT_MUAFI_REQUESTED',
      `fee_muafi_requests:${requestId}`,
      { studentId, requestedWaiverPct, confidential: true }
    );

    return jsonResponse(
      {
        ok: true,
        requestId,
        studentId,
        requestedWaiverPct,
        status: 'pending'
      },
      201,
      null,
      request,
      env
    );
  }

  return errorResponse(
    `Unsupported parent action: ${action || '(empty)'}`,
    400,
    'INVALID_ACTION',
    {
      supportedActions: [
        'sun_liya',
        'whatsapp_reply',
        'request_chhutti',
        'im_at_gate',
        'pay_fee',
        'topup_wallet',
        'request_muafi'
      ]
    },
    request,
    env
  );
}
