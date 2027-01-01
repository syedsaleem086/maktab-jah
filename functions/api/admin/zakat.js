/**
 * GET / POST /api/admin/zakat
 * Hanafi Shariah Zakat Tamleek Firewall, Bank A/B/C Treasury Ledgers,
 * Safeer / Office Voluntary Receipts (with atomic treasury credit & anti-self-verify),
 * and Campus Needs Board management.
 */

import { ROLE_GROUPS, logAudit, requireAuth } from '../../_lib/auth.js';
import {
  getAdminWriteRoles,
  isLeadershipFinance,
  isSafeHttpsUrl,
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
  sanitizeText,
  toIsoUtc
} from '../../_lib/http.js';
import {
  evaluateHanafiZakatRule,
  generateReceiptSerial,
  signVerifiablePayload
} from '../../_lib/shariah.js';

const VALID_SAFEER_FUNDS = new Set(['zakat', 'lillah', 'sadaqah_fitr', 'needs_board_item']);
const VALID_NEED_CATEGORIES = new Set([
  'equipment',
  'library',
  'student_welfare',
  'matbakh',
  'phase2_labs'
]);
const VALID_ALLOWED_FUND_HEADS = new Set(['lillah_only', 'zakat_or_lillah', 'waqf_only']);
const VALID_NEED_STATUSES = new Set(['open', 'fulfilled', 'paused']);
const NON_ZAKAT_NEED_CATEGORIES = new Set(['equipment', 'library', 'matbakh', 'phase2_labs']);
const MAX_TARGET_INR = 50000000;

function classifyZakatTriggerError(errMessage) {
  const msg = String(errMessage || '');
  if (msg.includes('SHARIAH_BLOCK_OVERDRAW')) {
    return {
      matched: true,
      code: 'SHARIAH_BLOCK_OVERDRAW',
      triggerMsg:
        'SHARIAH_BLOCK_OVERDRAW: Disbursement exceeds available Bank A Zakat Tamleek balance. Zakat funds cannot be overdrawn or mixed with Lillah.',
      shariahNoteUr:
        'بینک اے زکوٰۃ کھاتے میں مطلوبہ رقم موجود نہیں۔ زکوٰۃ کھاتے کو منفی نہیں کیا جا سکتا اور نہ ہی للہ فنڈ سے ملایا جا سکتا ہے۔',
      recommendedBucket: 'lillah_general'
    };
  }
  if (msg.includes('SHARIAH_BLOCK_SAYYID')) {
    const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', isSayyid: true });
    return {
      matched: true,
      code: 'SHARIAH_BLOCK_SAYYID',
      triggerMsg:
        'SHARIAH_BLOCK_SAYYID: Banu Hashim/Sayyid students cannot receive Zakat under Hanafi Fiqh. Use Lillah fund (Bank B) instead.',
      shariahNoteUr: verdict.reasonUr,
      recommendedBucket: verdict.recommendedBucket
    };
  }
  if (msg.includes('SHARIAH_BLOCK_NON_TAMLEEK')) {
    const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', expenseCategory: 'construction' });
    return {
      matched: true,
      code: 'SHARIAH_BLOCK_NON_TAMLEEK',
      triggerMsg:
        'SHARIAH_BLOCK_NON_TAMLEEK: Zakat cannot pay non-Tamleek expenses such as salaries, electricity, construction, projector, printing machine, or vehicle costs. Use Lillah/Waqf instead.',
      shariahNoteUr: verdict.reasonUr,
      recommendedBucket: verdict.recommendedBucket
    };
  }
  if (msg.includes('SHARIAH_BLOCK_NO_TAMLEEK')) {
    const verdict = evaluateHanafiZakatRule({
      fundHead: 'zakat',
      expenseCategory: 'mustahiq_student_welfare',
      hasTamleek: false
    });
    return {
      matched: true,
      code: 'SHARIAH_BLOCK_NO_TAMLEEK',
      triggerMsg:
        'SHARIAH_BLOCK_NO_TAMLEEK: Signed Hanafi Tamleek permission proof and Mustahiq student beneficiary are mandatory.',
      shariahNoteUr: verdict.reasonUr,
      recommendedBucket: verdict.recommendedBucket
    };
  }
  return { matched: false };
}

function parseDisburseAmountMinor(body) {
  const amountInrRaw = Number(body.amountInr ?? body.amount_inr);
  if (Number.isFinite(amountInrRaw) && amountInrRaw > 0) return Math.round(amountInrRaw * 100);
  const amountMinorRaw = Number(body.amountMinor ?? body.amount_minor);
  if (Number.isFinite(amountMinorRaw) && amountMinorRaw > 0) return Math.round(amountMinorRaw);
  return 0;
}

async function getBankAZakatBalanceMinor(db, tenantId) {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0)
              - COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS balance_minor
       FROM zakat_tamleek_firewall
       WHERE tenant_id = ?`
    )
    .bind(tenantId)
    .first();
  return Number(row?.balance_minor || 0);
}

async function handleTestFirewall(request, env, db, tenantId, body) {
  const fundHead = sanitizeText(body.fundHead || body.fund_head || 'zakat', 32).toLowerCase();
  const expenseCategory = sanitizeText(
    body.expenseCategory || body.expense_category || 'mustahiq_student_welfare',
    80
  ).toLowerCase();
  const studentId = sanitizeText(body.studentId || body.student_id || '', 80);
  const hasTamleek =
    body.hasTamleek === false || body.has_tamleek === false || body.hasTamleek === 0 ? false : true;

  let studentRow = null;
  if (studentId) {
    studentRow = await db
      .prepare(
        `SELECT id, gr_number, full_name_en, full_name_ur, is_sayyid_hashimi, program_track
         FROM students_enrollment
         WHERE id = ? AND tenant_id = ? LIMIT 1`
      )
      .bind(studentId, tenantId)
      .first();
  }

  const resolvedIsSayyid = studentRow
    ? Number(studentRow.is_sayyid_hashimi) === 1
    : Boolean(body.isSayyid || body.is_sayyid);

  const evaluation = evaluateHanafiZakatRule({
    fundHead,
    expenseCategory,
    isSayyid: resolvedIsSayyid,
    hasTamleek
  });
  return jsonResponse({ ok: true, evaluation, student: studentRow }, 200, null, request, env);
}

async function handleDisburseZakat(request, env, db, session, body) {
  if (!isLeadershipFinance(session.activeRole)) {
    return errorResponse(
      'Only Shariah Lead (Mufti) or Finance Admin can authorize Zakat Tamleek disbursements',
      403,
      'FORBIDDEN_ROLE',
      { activeRole: session.activeRole, allowedRoles: ROLE_GROUPS.LEADERSHIP_FINANCE },
      request,
      env
    );
  }

  const tenantId = session.tenantId;
  const beneficiaryStudentId = sanitizeText(body.beneficiaryStudentId || body.beneficiary_student_id || '', 80) || null;
  const expenseCategory =
    sanitizeText(body.expenseCategory || body.expense_category || 'mustahiq_student_welfare', 80).toLowerCase() ||
    'mustahiq_student_welfare';
  const tamleekSignedUrl = sanitizeText(body.tamleekSignedUrl || body.tamleek_signed_url || '', 500);
  const deedNo = sanitizeText(body.deedNo || body.deed_no || '', 64) || `TMLK-1447-${randomDigits(4)}`;
  const notes = sanitizeText(body.notes || '', 500);
  const amountMinor = parseDisburseAmountMinor(body);

  if (amountMinor <= 0 || amountMinor > 1000000000) {
    return errorResponse('amountInr must be a positive INR amount', 400, 'INVALID_AMOUNT', null, request, env);
  }
  if (tamleekSignedUrl && !isSafeHttpsUrl(tamleekSignedUrl)) {
    return errorResponse(
      'tamleekSignedUrl must be a valid https:// URL or safe relative path',
      400,
      'INVALID_TAMLEEK_URL',
      null,
      request,
      env
    );
  }

  let studentRow = null;
  if (beneficiaryStudentId) {
    studentRow = await db
      .prepare('SELECT id, is_sayyid_hashimi FROM students_enrollment WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(beneficiaryStudentId, tenantId)
      .first();
    if (!studentRow) {
      return errorResponse('Beneficiary student not found', 404, 'STUDENT_NOT_FOUND', { beneficiaryStudentId }, request, env);
    }
  }

  const verdict = evaluateHanafiZakatRule({
    fundHead: 'zakat',
    expenseCategory,
    isSayyid: Boolean(studentRow && Number(studentRow.is_sayyid_hashimi) === 1),
    hasTamleek: Boolean(tamleekSignedUrl && beneficiaryStudentId)
  });
  if (!verdict.allowed) {
    await logAudit(db, tenantId, session.userId, session.activeRole, 'ZAKAT_FIREWALL_BLOCKED', beneficiaryStudentId ? `student:${beneficiaryStudentId}` : `expense:${expenseCategory}`, {
      code: verdict.code, expenseCategory, amountMinor, blockedByTrigger: false
    });
    return jsonResponse(
      {
        ok: false,
        blockedByTrigger: false,
        blockedByFirewall: true,
        code: verdict.code,
        error: verdict.reasonEn,
        shariahNoteUr: verdict.reasonUr,
        recommendedBucket: verdict.recommendedBucket
      },
      422,
      null,
      request,
      env
    );
  }

  const zakatBalanceMinor = await getBankAZakatBalanceMinor(db, tenantId);
  if (zakatBalanceMinor < amountMinor) {
    await logAudit(db, tenantId, session.userId, session.activeRole, 'ZAKAT_FIREWALL_BLOCKED', `student:${beneficiaryStudentId}`, {
      code: 'SHARIAH_BLOCK_OVERDRAW', amountMinor, availableBalanceMinor: zakatBalanceMinor
    });
    return jsonResponse(
      {
        ok: false,
        blockedByTrigger: false,
        code: 'SHARIAH_BLOCK_OVERDRAW',
        error: 'Disbursement exceeds available Bank A Zakat Tamleek balance. Zakat funds cannot be overdrawn.',
        shariahNoteUr: 'بینک اے زکوٰۃ کھاتے میں مطلوبہ رقم موجود نہیں۔ زکوٰۃ کھاتے کو منفی نہیں کیا جا سکتا۔',
        availableBalanceMinor: zakatBalanceMinor,
        requestedMinor: amountMinor,
        recommendedBucket: 'lillah_general'
      },
      422,
      null,
      request,
      env
    );
  }

  return commitZakatInsert(request, env, db, session, {
    beneficiaryStudentId, expenseCategory, amountMinor, tamleekSignedUrl, deedNo, notes
  });
}

async function commitZakatInsert(request, env, db, session, data) {
  const tenantId = session.tenantId;
  const entryId = makeId('zkt');
  const receiptNo = generateReceiptSerial('DISB');
  try {
    await db
      .prepare(
        `INSERT INTO zakat_tamleek_firewall (
           id, tenant_id, entry_direction, beneficiary_student_id, expense_category,
           amount_minor, bank_bucket, tamleek_signed_url, deed_no, donor_label,
           receipt_no, mufti_approved_by, notes
         ) VALUES (?, ?, 'tamleek_disbursement', ?, ?, ?, 'BANK_A_ZAKAT', ?, ?, 'Bank A Zakat Pool', ?, ?, ?)`
      )
      .bind(
        entryId, tenantId, data.beneficiaryStudentId, data.expenseCategory, data.amountMinor,
        data.tamleekSignedUrl || null, data.deedNo, receiptNo, session.userId, data.notes
      )
      .run();
  } catch (err) {
    const classified = classifyZakatTriggerError(err?.message || String(err));
    if (classified.matched) {
      await logAudit(db, tenantId, session.userId, session.activeRole, 'ZAKAT_FIREWALL_BLOCKED', data.beneficiaryStudentId ? `student:${data.beneficiaryStudentId}` : `expense:${data.expenseCategory}`, {
        code: classified.code, expenseCategory: data.expenseCategory, amountMinor: data.amountMinor, blockedByTrigger: true
      });
      return jsonResponse(
        {
          ok: false,
          blockedByTrigger: true,
          code: classified.code,
          error: classified.triggerMsg,
          shariahNoteUr: classified.shariahNoteUr,
          recommendedBucket: classified.recommendedBucket
        },
        422,
        null,
        request,
        env
      );
    }
    throw err;
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'ZAKAT_TAMLEEK_DISBURSED', `zakat_tamleek_firewall:${entryId}`, {
    beneficiaryStudentId: data.beneficiaryStudentId,
    expenseCategory: data.expenseCategory,
    amountMinor: data.amountMinor,
    deedNo: data.deedNo,
    receiptNo
  });
  return jsonResponse({ ok: true, entryId, deedNo: data.deedNo, receiptNo, amountMinor: data.amountMinor }, 201, null, request, env);
}

async function handleRecordOfficeReceipt(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const donorName = sanitizeText(body.donorName || body.donor_name || 'Well-Wisher', 120) || 'Well-Wisher';
  const donorPhoneE164 = normalizeStrictWhatsapp(body.donorPhoneE164 || body.donor_phone_e164 || body.donorWhatsapp || '');
  const fundType = sanitizeText(body.fundType || body.fund_type || 'lillah', 32).toLowerCase();
  const gpsCityStamp =
    sanitizeText(body.gpsCityStamp || body.gps_city_stamp || '13.1297,77.7955 (Sulibele Campus Office)', 160) ||
    '13.1297,77.7955 (Sulibele Campus Office)';

  if (!donorPhoneE164) {
    return errorResponse('Valid donor WhatsApp phone number is required', 400, 'INVALID_WHATSAPP', null, request, env);
  }
  if (!VALID_SAFEER_FUNDS.has(fundType)) {
    return errorResponse('fundType must be zakat, lillah, sadaqah_fitr, or needs_board_item', 400, 'INVALID_FUND_TYPE', null, request, env);
  }

  const amountInrRaw = Number(body.amountInr ?? body.amount_inr);
  if (!Number.isFinite(amountInrRaw) || amountInrRaw < 1 || amountInrRaw > 10000000) {
    return errorResponse('amountInr must be between 1 and 10,000,000 INR', 400, 'INVALID_AMOUNT', null, request, env);
  }

  const amountMinor = Math.round(amountInrRaw * 100);
  const amountInr = amountMinor / 100;
  const receiptNo = generateReceiptSerial(fundType === 'zakat' || fundType === 'sadaqah_fitr' ? 'ZKT' : 'OFF');
  const collectionId = makeId('saf');
  const issuedAtIso = toIsoUtc();

  await db
    .prepare(
      `INSERT INTO safeer_collections (
         id, tenant_id, safeer_id, donor_name, donor_phone_e164, fund_type,
         amount_minor, receipt_no, gps_city_stamp, deposited_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'office_custody')`
    )
    .bind(collectionId, tenantId, session.userId, donorName, donorPhoneE164, fundType, amountMinor, receiptNo, gpsCityStamp)
    .run();

  const obv3Payload = {
    '@context': ['https://www.w3.org/2018/credentials/v1'],
    type: ['VerifiableCredential', 'OfficeVoluntaryReceipt'],
    issuer: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)',
    serialNo: receiptNo,
    fundHead: fundType,
    amountInr,
    amountMinor,
    holderNameEn: donorName,
    recordedBy: session.fullNameEn,
    gpsCityStamp,
    issuedAt: issuedAtIso
  };
  const verifyHash = await signVerifiablePayload(obv3Payload);

  await db
    .prepare(
      `INSERT INTO sanads_certificates (
         id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
         credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
         issued_by_name, status
       ) VALUES (?, ?, ?, NULL, ?, ?, 'voluntary_receipt', ?, ?, ?, ?, ?, 'valid')`
    )
    .bind(makeId('rcp'), tenantId, receiptNo, donorName, donorName, fundType, amountMinor, JSON.stringify(obv3Payload), verifyHash, session.fullNameEn)
    .run();

  await queueWhatsappMessage(db, {
    tenantId,
    idempotencyKey: `safeer:${receiptNo}`,
    recipientE164: donorPhoneE164,
    templateKey: 'office_safeer_receipt',
    messageEn: `JazakAllahu Khairan ${donorName}. Official campus receipt ${receiptNo} for INR ${amountInr.toFixed(2)} (${fundType}) issued by ${session.fullNameEn}. Verify: ${verifyHash.slice(0, 16)}.`,
    messageUr: `جزاکم اللہ خیراً ${donorName}۔ مدرسہ مرکزالقرآن والسنہ، سولی بیلے کی جانب سے ${amountInr.toFixed(2)} روپے کی مصدقہ دفتر رسید ${receiptNo} جاری کر دی گئی ہے۔`,
    payload: { receiptNo, verifyHash, fundType, amountInr },
    sendAfterUtc: toSqliteUtc()
  });

  await logAudit(db, tenantId, session.userId, session.activeRole, 'OFFICE_RECEIPT_RECORDED', `safeer_collections:${collectionId}`, {
    receiptNo, fundType, amountMinor
  });
  return jsonResponse({ ok: true, collectionId, receiptNo, verifyHash, amountMinor }, 201, null, request, env);
}

function buildSafeerCreditStatement(db, tenantId, verifierUserId, existing) {
  const isZakatFund = existing.fund_type === 'zakat' || existing.fund_type === 'sadaqah_fitr';
  const ledgerEntryId = isZakatFund ? makeId('zkt') : makeId('sdq');
  const creditStmt = isZakatFund
    ? db
        .prepare(
          `INSERT INTO zakat_tamleek_firewall (
             id, tenant_id, entry_direction, beneficiary_student_id, expense_category,
             amount_minor, bank_bucket, tamleek_signed_url, deed_no, donor_label,
             receipt_no, mufti_approved_by, notes
           ) VALUES (?, ?, 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare', ?, 'BANK_A_ZAKAT', NULL, NULL, ?, ?, ?, ?)`
        )
        .bind(
          ledgerEntryId, tenantId, existing.amount_minor, existing.donor_name,
          existing.receipt_no, verifierUserId, `Verified Safeer deposit (${existing.fund_type})`
        )
    : db
        .prepare(
          `INSERT INTO sadaqah_waqf_funds (
             id, tenant_id, fund_bucket, bank_bucket, need_item_id, donor_name,
             donor_whatsapp, is_anonymous, bank_utr_ref, amount_minor, receipt_no, notes
           ) VALUES (?, ?, ?, 'BANK_B_LILLAH', NULL, ?, ?, 0, ?, ?, ?, ?)`
        )
        .bind(
          ledgerEntryId,
          tenantId,
          existing.fund_type === 'needs_board_item' ? 'needs_board_item' : 'lillah_general',
          existing.donor_name,
          existing.donor_phone_e164 || '',
          `SAFEER-${existing.receipt_no}`,
          existing.amount_minor,
          existing.receipt_no,
          `Verified Safeer deposit (${existing.fund_type})`
        );
  return {
    creditStmt,
    ledgerEntryId,
    creditedLedger: isZakatFund ? 'zakat_tamleek_firewall' : 'sadaqah_waqf_funds'
  };
}

async function handleVerifySafeerDeposit(request, env, db, session, body) {
  if (!isLeadershipFinance(session.activeRole)) {
    return errorResponse(
      'Only Shariah Lead or Finance Admin can verify Safeer treasury deposits',
      403,
      'FORBIDDEN_ROLE',
      { activeRole: session.activeRole, allowedRoles: ROLE_GROUPS.LEADERSHIP_FINANCE },
      request,
      env
    );
  }

  const tenantId = session.tenantId;
  const collectionId = sanitizeText(body.collectionId || body.collection_id || body.id || '', 80);
  if (!collectionId) return errorResponse('collectionId is required', 400, 'MISSING_COLLECTION_ID', null, request, env);

  const existing = await db
    .prepare(
      `SELECT id, safeer_id, donor_name, donor_phone_e164, fund_type, amount_minor, receipt_no, deposited_status
       FROM safeer_collections WHERE id = ? AND tenant_id = ? LIMIT 1`
    )
    .bind(collectionId, tenantId)
    .first();

  if (!existing) return errorResponse('Safeer collection record not found', 404, 'COLLECTION_NOT_FOUND', null, request, env);
  if (existing.deposited_status === 'verified_at_treasury') {
    return errorResponse('This Safeer deposit has already been verified at treasury', 409, 'ALREADY_VERIFIED', { collectionId }, request, env);
  }
  if (existing.safeer_id === session.userId) {
    return errorResponse(
      'Self-verification is not permitted. Another Leadership or Finance officer must verify this Safeer deposit.',
      403,
      'SELF_VERIFY_BLOCKED',
      { collectionId },
      request,
      env
    );
  }

  const updateStmt = db
    .prepare(
      `UPDATE safeer_collections
       SET deposited_status = 'verified_at_treasury', verified_by = ?
       WHERE id = ? AND tenant_id = ? AND deposited_status != 'verified_at_treasury'`
    )
    .bind(session.userId, collectionId, tenantId);
  const { creditStmt, ledgerEntryId, creditedLedger } = buildSafeerCreditStatement(db, tenantId, session.userId, existing);

  if (typeof db.batch === 'function') {
    await db.batch([updateStmt, creditStmt]);
  } else {
    await updateStmt.run();
    await creditStmt.run();
  }

  await logAudit(db, tenantId, session.userId, session.activeRole, 'SAFEER_DEPOSIT_VERIFIED', `safeer_collections:${collectionId}`, {
    receiptNo: existing.receipt_no, fundType: existing.fund_type, amountMinor: existing.amount_minor, creditedLedger, ledgerEntryId
  });
  return jsonResponse({ ok: true, collectionId, depositedStatus: 'verified_at_treasury', verifiedBy: session.userId, creditedLedger, ledgerEntryId }, 200, null, request, env);
}

async function handleAddNeedItem(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const titleEn = sanitizeText(body.titleEn || body.title_en || '', 140);
  const titleUr = sanitizeText(body.titleUr || body.title_ur || titleEn, 140) || titleEn;
  const descriptionEn = sanitizeText(body.descriptionEn || body.description_en || titleEn, 400) || titleEn;
  const descriptionUr = sanitizeText(body.descriptionUr || body.description_ur || titleUr, 400) || titleUr;
  const category = sanitizeText(body.category || 'equipment', 32).toLowerCase();
  const allowedFundHead = sanitizeText(body.allowedFundHead || body.allowed_fund_head || 'lillah_only', 32).toLowerCase();
  const targetInrRaw = Number(body.targetInr ?? body.target_inr);
  const sortOrder = Math.max(1, Math.min(999, Math.trunc(Number(body.sortOrder ?? body.sort_order ?? 60) || 60)));

  if (titleEn.length < 3) {
    return errorResponse('titleEn must be at least 3 characters', 400, 'INVALID_TITLE', null, request, env);
  }
  if (!VALID_NEED_CATEGORIES.has(category)) {
    return errorResponse('category must be equipment, library, student_welfare, matbakh, or phase2_labs', 400, 'INVALID_CATEGORY', null, request, env);
  }
  if (!VALID_ALLOWED_FUND_HEADS.has(allowedFundHead)) {
    return errorResponse('allowedFundHead must be lillah_only, zakat_or_lillah, or waqf_only', 400, 'INVALID_FUND_HEAD', null, request, env);
  }
  if (NON_ZAKAT_NEED_CATEGORIES.has(category) && allowedFundHead === 'zakat_or_lillah') {
    const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', expenseCategory: 'campus_equipment' });
    return jsonResponse(
      {
        ok: false,
        code: 'SHARIAH_BLOCK_NON_TAMLEEK',
        error: 'Equipment, library, communal Matbakh, and Phase 2 lab needs cannot allow Zakat under Hanafi Tamleek Fiqh. Set allowedFundHead to lillah_only or waqf_only.',
        shariahNoteUr: verdict.reasonUr
      },
      422,
      null,
      request,
      env
    );
  }
  if (!Number.isFinite(targetInrRaw) || targetInrRaw < 100 || targetInrRaw > MAX_TARGET_INR) {
    return errorResponse(`targetInr must be between 100 and ${MAX_TARGET_INR} INR`, 400, 'INVALID_TARGET', null, request, env);
  }

  const targetMinor = Math.round(targetInrRaw * 100);
  const needId = makeId('need');
  await db
    .prepare(
      `INSERT INTO campus_needs_board (
         id, tenant_id, title_en, title_ur, description_en, description_ur,
         category, allowed_fund_head, target_minor, fulfilled_minor, status, sort_order
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'open', ?)`
    )
    .bind(needId, tenantId, titleEn, titleUr, descriptionEn, descriptionUr, category, allowedFundHead, targetMinor, sortOrder)
    .run();

  const needItem = await db
    .prepare('SELECT * FROM campus_needs_board WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(needId, tenantId)
    .first();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'NEED_ITEM_ADDED', `need:${needId}`, {
    category, allowedFundHead, targetMinor
  });
  return jsonResponse({ ok: true, needItem }, 201, null, request, env);
}

async function handleUpdateNeedStatus(request, env, db, session, body) {
  const tenantId = session.tenantId;
  const needItemId = sanitizeText(body.needItemId || body.need_item_id || body.id || '', 80);
  if (!needItemId) {
    return errorResponse('needItemId is required', 400, 'MISSING_NEED_ID', null, request, env);
  }

  const existing = await db
    .prepare('SELECT * FROM campus_needs_board WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(needItemId, tenantId)
    .first();
  if (!existing) {
    return errorResponse('Campus need item not found', 404, 'NEED_NOT_FOUND', null, request, env);
  }

  let nextStatus = null;
  let nextFund = null;
  let nextFulfilledMinor = null;

  if (body.status !== undefined) {
    const cleanStatus = sanitizeText(body.status, 24).toLowerCase();
    if (!VALID_NEED_STATUSES.has(cleanStatus)) {
      return errorResponse('status must be open, fulfilled, or paused', 400, 'INVALID_STATUS', null, request, env);
    }
    nextStatus = cleanStatus;
  }

  const rawFund = body.allowedFundHead !== undefined ? body.allowedFundHead : body.allowed_fund_head;
  if (rawFund !== undefined) {
    const cleanFund = sanitizeText(rawFund, 32).toLowerCase();
    if (!VALID_ALLOWED_FUND_HEADS.has(cleanFund)) {
      return errorResponse('Invalid allowedFundHead', 400, 'INVALID_FUND_HEAD', null, request, env);
    }
    if (NON_ZAKAT_NEED_CATEGORIES.has(existing.category) && cleanFund === 'zakat_or_lillah') {
      const verdict = evaluateHanafiZakatRule({ fundHead: 'zakat', expenseCategory: 'campus_equipment' });
      return jsonResponse(
        {
          ok: false,
          code: 'SHARIAH_BLOCK_NON_TAMLEEK',
          error: 'Equipment, library, communal Matbakh, and Phase 2 lab needs cannot allow Zakat under Hanafi Tamleek rules.',
          shariahNoteUr: verdict.reasonUr
        },
        422,
        null,
        request,
        env
      );
    }
    nextFund = cleanFund;
  }

  if (body.fulfilledInr !== undefined || body.fulfilled_inr !== undefined) {
    const fRaw = Number(body.fulfilledInr ?? body.fulfilled_inr);
    if (!Number.isFinite(fRaw) || fRaw < 0 || fRaw > MAX_TARGET_INR) {
      return errorResponse(`fulfilledInr must be between 0 and ${MAX_TARGET_INR}`, 400, 'INVALID_AMOUNT', null, request, env);
    }
    nextFulfilledMinor = Math.round(fRaw * 100);
  }

  if (nextStatus === null && nextFund === null && nextFulfilledMinor === null) {
    return errorResponse('No valid updates provided', 400, 'NO_CHANGES', null, request, env);
  }

  await db
    .prepare(
      `UPDATE campus_needs_board
       SET status = COALESCE(?, status),
           allowed_fund_head = COALESCE(?, allowed_fund_head),
           fulfilled_minor = COALESCE(?, fulfilled_minor),
           updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(nextStatus, nextFund, nextFulfilledMinor, needItemId, tenantId)
    .run();

  const updated = await db
    .prepare('SELECT * FROM campus_needs_board WHERE id = ? AND tenant_id = ? LIMIT 1')
    .bind(needItemId, tenantId)
    .first();

  await logAudit(db, tenantId, session.userId, session.activeRole, 'NEED_ITEM_UPDATED', `need:${needItemId}`, {
    status: updated?.status,
    allowedFundHead: updated?.allowed_fund_head
  });
  return jsonResponse({ ok: true, needItem: updated }, 200, null, request, env);
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

async function fetchZakatLedgers(db, tenantId, canViewFinance) {
  return Promise.all([
    canViewFinance
      ? db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE 0 END), 0) AS receipts_minor,
                    COALESCE(SUM(CASE WHEN entry_direction = 'tamleek_disbursement' THEN amount_minor ELSE 0 END), 0) AS disbursed_minor
             FROM zakat_tamleek_firewall WHERE tenant_id = ?`
          )
          .bind(tenantId)
          .first()
      : Promise.resolve(null),
    canViewFinance
      ? db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_B_LILLAH' THEN amount_minor ELSE 0 END), 0) AS lillah_minor,
                    COALESCE(SUM(CASE WHEN bank_bucket = 'BANK_C_WAQF' THEN amount_minor ELSE 0 END), 0) AS waqf_minor
             FROM sadaqah_waqf_funds WHERE tenant_id = ?`
          )
          .bind(tenantId)
          .first()
      : Promise.resolve(null),
    canViewFinance
      ? db
          .prepare(
            `SELECT z.*, s.gr_number, s.full_name_en AS student_name_en, s.full_name_ur AS student_name_ur,
                    s.is_sayyid_hashimi, u.full_name_en AS approver_name_en
             FROM zakat_tamleek_firewall z
             LEFT JOIN students_enrollment s ON s.id = z.beneficiary_student_id
             LEFT JOIN users_staff_profiles u ON u.id = z.mufti_approved_by
             WHERE z.tenant_id = ? ORDER BY z.recorded_at DESC LIMIT 80`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null),
    canViewFinance
      ? db
          .prepare(
            `SELECT f.*, n.title_en AS need_title_en, n.title_ur AS need_title_ur
             FROM sadaqah_waqf_funds f
             LEFT JOIN campus_needs_board n ON n.id = f.need_item_id
             WHERE f.tenant_id = ? ORDER BY f.recorded_at DESC LIMIT 80`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null),
    db
      .prepare(
        `SELECT c.*, s.full_name_en AS safeer_name_en, s.full_name_ur AS safeer_name_ur,
                v.full_name_en AS verified_by_name_en
         FROM safeer_collections c
         LEFT JOIN users_staff_profiles s ON s.id = c.safeer_id
         LEFT JOIN users_staff_profiles v ON v.id = c.verified_by
         WHERE c.tenant_id = ? ORDER BY c.recorded_at DESC LIMIT 60`
      )
      .bind(tenantId)
      .all(),
    db.prepare('SELECT * FROM campus_needs_board WHERE tenant_id = ? ORDER BY sort_order ASC, id ASC').bind(tenantId).all(),
    canViewFinance
      ? db
          .prepare(
            `SELECT id, gr_number, full_name_en, full_name_ur, is_sayyid_hashimi, program_track
             FROM students_enrollment WHERE tenant_id = ? AND status = 'active' ORDER BY gr_number ASC`
          )
          .bind(tenantId)
          .all()
      : Promise.resolve(null)
  ]);
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAuth(request, env, ROLE_GROUPS.ADMIN, false);
  if (!auth.ok) return auth.response;

  const { session, db } = auth;
  const canViewFinance = isLeadershipFinance(session.activeRole);
  const [zakatSumRow, sadaqahSumRow, zakatLedgerRes, lillahLedgerRes, safeerRes, needsRes, studentsRes] =
    await fetchZakatLedgers(db, session.tenantId, canViewFinance);

  const zakatReceiptsMinor = Number(zakatSumRow?.receipts_minor || 0);
  const zakatDisbursedMinor = Number(zakatSumRow?.disbursed_minor || 0);
  const needsBoard = (needsRes?.results || []).map((row) => {
    const targetMinor = Number(row.target_minor || 0);
    const fulfilledMinor = Number(row.fulfilled_minor || 0);
    return {
      ...row,
      targetInr: Math.round(targetMinor) / 100,
      fulfilledInr: Math.round(fulfilledMinor) / 100,
      progressPct: targetMinor > 0 ? Math.min(100, Math.round((fulfilledMinor / targetMinor) * 100)) : 0
    };
  });

  return jsonResponse(
    {
      ok: true,
      financeRestricted: !canViewFinance,
      balances: canViewFinance
        ? {
            zakatReceiptsMinor,
            zakatDisbursedMinor,
            zakatBalanceMinor: zakatReceiptsMinor - zakatDisbursedMinor,
            lillahMinor: Number(sadaqahSumRow?.lillah_minor || 0),
            waqfMinor: Number(sadaqahSumRow?.waqf_minor || 0)
          }
        : { restricted: true },
      zakatLedger: canViewFinance ? zakatLedgerRes?.results || [] : [],
      lillahLedger: canViewFinance ? lillahLedgerRes?.results || [] : [],
      safeerCollections: safeerRes?.results || [],
      needsBoard,
      students: canViewFinance ? studentsRes?.results || [] : []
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

  const parsed = await readJsonBody(request, 65536);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);
  }

  const body = parsed.data || {};
  const action = sanitizeText(body.action || '', 48).toLowerCase();

  if (action === 'test_firewall') {
    return handleTestFirewall(request, env, auth.db, auth.session.tenantId, body);
  }

  if (!getAdminWriteRoles().includes(auth.session.activeRole)) {
    return errorResponse(
      'Advisory role is read-only and cannot modify Zakat, Safeer, or Needs Board records',
      403,
      'FORBIDDEN_ROLE',
      { activeRole: auth.session.activeRole, allowedRoles: getAdminWriteRoles() },
      request,
      env
    );
  }

  if (action === 'disburse_zakat') return handleDisburseZakat(request, env, auth.db, auth.session, body);
  if (action === 'record_office_receipt') return handleRecordOfficeReceipt(request, env, auth.db, auth.session, body);
  if (action === 'verify_safeer_deposit') return handleVerifySafeerDeposit(request, env, auth.db, auth.session, body);
  if (action === 'add_need_item') return handleAddNeedItem(request, env, auth.db, auth.session, body);
  if (action === 'update_need_status') return handleUpdateNeedStatus(request, env, auth.db, auth.session, body);

  return errorResponse(
    'Unsupported action. Use test_firewall, disburse_zakat, record_office_receipt, verify_safeer_deposit, add_need_item, or update_need_status.',
    400,
    'INVALID_ACTION',
    null,
    request,
    env
  );
}
