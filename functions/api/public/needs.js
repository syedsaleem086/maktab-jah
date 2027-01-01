/**
 * GET / POST /api/public/needs
 * Transparent Campus Needs Board (Hazrat Thanwi / Hardoi zero-solicitation principle).
 * Enforces need open-state checks, strict allowed_fund_head matching, and Hanafi Zakat Tamleek firewall.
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
  toIsoUtc,
  toSqliteUtc
} from '../../_lib/http.js';
import {
  evaluateHanafiZakatRule,
  generateReceiptSerial,
  signVerifiablePayload
} from '../../_lib/shariah.js';

const VALID_FUND_HEADS = new Set(['zakat', 'lillah', 'waqf']);

function normalizeWhatsapp(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) return cleaned;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0?\d{10}$/.test(cleaned)) return `+91${cleaned.slice(-10)}`;
  return '';
}

function resolveSadaqahBucket(fundHead, needItem) {
  if (fundHead === 'waqf' || needItem?.allowed_fund_head === 'waqf_only') {
    return { fundBucket: 'waqf_phase2_labs', bankBucket: 'BANK_C_WAQF' };
  }
  if (!needItem) {
    return { fundBucket: 'lillah_general', bankBucket: 'BANK_B_LILLAH' };
  }
  const byCategory = {
    matbakh: { fundBucket: 'matbakh_3meals_fruit', bankBucket: 'BANK_B_LILLAH' },
    library: { fundBucket: 'nios_books_library', bankBucket: 'BANK_B_LILLAH' },
    phase2_labs: { fundBucket: 'waqf_phase2_labs', bankBucket: 'BANK_C_WAQF' },
    student_welfare: { fundBucket: 'darul_iqamah_bedding', bankBucket: 'BANK_B_LILLAH' }
  };
  return byCategory[needItem.category] || { fundBucket: 'needs_board_item', bankBucket: 'BANK_B_LILLAH' };
}

function parseContributionBody(body) {
  const isAnonymous =
    body.isAnonymous === true || body.is_anonymous === 1 || body.is_anonymous === true;
  const donorNameInput = sanitizeText(body.donorName || body.donor_name || '', 120);
  const donorWhatsappRaw = sanitizeText(body.donorWhatsapp || body.donor_whatsapp || '', 32);

  return {
    fundHead: sanitizeText(body.fundHead || body.fund_head || 'lillah', 24).toLowerCase(),
    needItemId: sanitizeText(body.needItemId || body.need_item_id || '', 80) || null,
    amountInrRaw: Number(body.amountInr ?? body.amount_inr),
    isAnonymous,
    donorName: isAnonymous ? 'Ahl-e-Khair (Anonymous)' : donorNameInput || 'Ahl-e-Khair (Well-Wisher)',
    donorWhatsapp: normalizeWhatsapp(donorWhatsappRaw),
    bankUtrRef: sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80)
  };
}

function checkNeedShariahEligibility(needItem, fundHead) {
  if (needItem.status !== 'open') {
    return {
      ok: false,
      status: 422,
      code: 'NEED_NOT_OPEN',
      error: `This campus need is currently "${needItem.status}" and is not open for new contributions.`,
      details: { needItemId: needItem.id, status: needItem.status }
    };
  }

  const allowed = String(needItem.allowed_fund_head || '').toLowerCase();
  const nonTamleekNeed =
    allowed === 'lillah_only' ||
    allowed === 'waqf_only' ||
    needItem.category === 'equipment' ||
    needItem.category === 'phase2_labs';

  if (fundHead === 'zakat' && nonTamleekNeed) {
    const verdict = evaluateHanafiZakatRule({
      fundHead: 'zakat',
      expenseCategory: allowed || needItem.category,
      isSayyid: false,
      hasTamleek: true
    });
    return {
      ok: false,
      status: 422,
      code: 'SHARIAH_BLOCK_NON_TAMLEEK',
      error: `${verdict.reasonEn} (${needItem.title_en} allows ${allowed} only.)`,
      details: {
        needItemId: needItem.id,
        needTitleEn: needItem.title_en,
        needTitleUr: needItem.title_ur,
        allowedFundHead: allowed,
        reasonEn: verdict.reasonEn,
        reasonUr: verdict.reasonUr,
        recommendedBucket: verdict.recommendedBucket
      }
    };
  }

  const validByHead = {
    lillah_only: new Set(['lillah']),
    waqf_only: new Set(['waqf']),
    zakat_or_lillah: new Set(['zakat', 'lillah'])
  };
  const permitted = validByHead[allowed];
  if (!permitted || !permitted.has(fundHead)) {
    return {
      ok: false,
      status: 422,
      code: 'FUND_HEAD_MISMATCH',
      error: `Fund head "${fundHead}" is not permitted for "${needItem.title_en}" (allowed: ${allowed}).`,
      details: { needItemId: needItem.id, allowedFundHead: allowed, providedFundHead: fundHead }
    };
  }

  return { ok: true };
}

async function recordZakatContribution(db, tenantId, ledgerId, amountMinor, donorName, ledgerNote) {
  const approver = await db
    .prepare(
      `SELECT id
       FROM users_staff_profiles
       WHERE tenant_id = ? AND is_active = 1
       ORDER BY CASE role_code WHEN 'shariah_lead' THEN 1 WHEN 'finance_admin' THEN 2 ELSE 3 END
       LIMIT 1`
    )
    .bind(tenantId)
    .first();

  if (!approver) {
    return { ok: false };
  }

  const receiptNo = generateReceiptSerial('ZKT');
  await db
    .prepare(
      `INSERT INTO zakat_tamleek_firewall (
         id, tenant_id, entry_direction, beneficiary_student_id, expense_category,
         amount_minor, bank_bucket, tamleek_signed_url, deed_no, donor_label,
         receipt_no, mufti_approved_by, notes
       ) VALUES (?, ?, 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare', ?, 'BANK_A_ZAKAT', NULL, NULL, ?, ?, ?, ?)`
    )
    .bind(ledgerId, tenantId, amountMinor, donorName, receiptNo, approver.id, ledgerNote)
    .run();

  return { ok: true, receiptNo, fundBucket: 'zakat_tamleek', bankBucket: 'BANK_A_ZAKAT' };
}

async function recordSadaqahContribution(db, tenantId, ledgerId, input, needItem, amountMinor, ledgerNote) {
  const { fundBucket, bankBucket } = resolveSadaqahBucket(input.fundHead, needItem);
  const receiptNo = generateReceiptSerial(input.fundHead === 'waqf' ? 'WQF' : 'LIL');

  await db
    .prepare(
      `INSERT INTO sadaqah_waqf_funds (
         id, tenant_id, fund_bucket, bank_bucket, need_item_id, donor_name,
         donor_whatsapp, is_anonymous, bank_utr_ref, amount_minor, receipt_no, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      ledgerId,
      tenantId,
      fundBucket,
      bankBucket,
      needItem ? needItem.id : null,
      input.donorName,
      input.donorWhatsapp,
      input.isAnonymous ? 1 : 0,
      input.bankUtrRef,
      amountMinor,
      receiptNo,
      ledgerNote
    )
    .run();

  return { receiptNo, fundBucket, bankBucket };
}

async function updateNeedProgress(db, tenantId, needItem, amountMinor) {
  if (!needItem) return null;
  await db
    .prepare(
      `UPDATE campus_needs_board
       SET fulfilled_minor = fulfilled_minor + ?,
           status = CASE WHEN (fulfilled_minor + ?) >= target_minor THEN 'fulfilled' ELSE status END,
           updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    )
    .bind(amountMinor, amountMinor, needItem.id, tenantId)
    .run();

  return db
    .prepare(
      `SELECT id, title_en, target_minor, fulfilled_minor, status
       FROM campus_needs_board
       WHERE id = ? AND tenant_id = ?
       LIMIT 1`
    )
    .bind(needItem.id, tenantId)
    .first();
}

async function issueReceiptAndWhatsapp(db, tenantId, ctx) {
  const now = new Date();
  const issuedAt = toIsoUtc(now);
  const sendAfterSqlite = toSqliteUtc(now);
  const maskedUtr = ctx.bankUtrRef.length > 4 ? `***${ctx.bankUtrRef.slice(-4)}` : ctx.bankUtrRef;
  const publicHolderEn = ctx.isAnonymous ? 'Ahl-e-Khair (Anonymous)' : ctx.donorName;
  const publicHolderUr = ctx.isAnonymous ? 'اہلِ خیر (گمنام)' : ctx.donorName;

  const obv3Payload = {
    type: 'VoluntaryContributionReceipt',
    issuer: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru 562129)',
    serialNo: ctx.receiptNo,
    fundHead: ctx.fundHead,
    fundBucket: ctx.fundBucket,
    bankBucket: ctx.bankBucket,
    amountInr: ctx.amountInr,
    amountMinor: ctx.amountMinor,
    holderNameEn: publicHolderEn,
    needItemId: ctx.needItem ? ctx.needItem.id : null,
    needTitleEn: ctx.needItem ? ctx.needItem.title_en : null,
    maskedUtr,
    issuedAt
  };

  const verifyHash = await signVerifiablePayload(obv3Payload);

  await db
    .prepare(
      `INSERT INTO sanads_certificates (
         id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
         credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
         issued_by_name, status
       ) VALUES (?, ?, ?, NULL, ?, ?, 'voluntary_receipt', ?, ?, ?, ?, 'Haji Yusuf Sahab (Finance & Admin)', 'valid')`
    )
    .bind(
      makeId('rcp'),
      tenantId,
      ctx.receiptNo,
      publicHolderEn,
      publicHolderUr,
      ctx.fundHead,
      ctx.amountMinor,
      JSON.stringify(obv3Payload),
      verifyHash
    )
    .run();

  const recipientPhone = ctx.donorWhatsapp || '+917760490593';
  const messageEn =
    `JazakAllahu Khairan! Voluntary ${ctx.fundHead.toUpperCase()} receipt ${ctx.receiptNo} for INR ${ctx.amountInr.toFixed(2)} recorded at Madrasa Markazul Quran Was Sunnah, Sulibele. Verify hash: ${verifyHash.slice(0, 16)}.`;
  const messageUr =
    `جزاکم اللہ خیراً! مدرسہ مرکز القرآن والسنۃ، سلی بیلے بنگلورو کی جانب سے آپ کے رضاکارانہ تعاون (${ctx.amountInr.toFixed(2)} روپے) کی مصدقہ رسید ${ctx.receiptNo} جاری کر دی گئی ہے۔`;

  await db
    .prepare(
      `INSERT INTO sync_whatsapp_outbox (
         id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
         template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, 'voluntary_receipt_verified', ?, ?, ?, ?, 'queued_offline')`
    )
    .bind(
      makeId('wa'),
      tenantId,
      `receipt:${ctx.receiptNo}`,
      recipientPhone,
      messageEn,
      messageUr,
      JSON.stringify({
        receiptNo: ctx.receiptNo,
        verifyHash,
        fundHead: ctx.fundHead,
        fundBucket: ctx.fundBucket,
        amountInr: ctx.amountInr
      }),
      sendAfterSqlite
    )
    .run();

  return verifyHash;
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const res = await db
    .prepare(
      `SELECT
         id, title_en, title_ur, description_en, description_ur,
         category, allowed_fund_head, target_minor, fulfilled_minor,
         status, sort_order, updated_at
       FROM campus_needs_board
       WHERE tenant_id = ? AND status IN ('open', 'fulfilled')
       ORDER BY CASE status WHEN 'open' THEN 1 ELSE 2 END, sort_order ASC, id ASC`
    )
    .bind(DEFAULT_TENANT_ID)
    .all();

  const items = (res?.results || []).map((row) => {
    const targetMinor = Number(row.target_minor || 0);
    const fulfilledMinor = Number(row.fulfilled_minor || 0);
    return {
      ...row,
      targetInr: Math.round(targetMinor) / 100,
      fulfilledInr: Math.round(fulfilledMinor) / 100,
      progressPct: targetMinor > 0 ? Math.min(100, Math.round((fulfilledMinor / targetMinor) * 100)) : 0
    };
  });

  return jsonResponse({ ok: true, needs: items }, 200, null, request, env);
}

function formatNeedProgress(updatedNeed) {
  if (!updatedNeed) return null;
  return {
    id: updatedNeed.id,
    titleEn: updatedNeed.title_en,
    targetInr: Math.round(Number(updatedNeed.target_minor || 0)) / 100,
    fulfilledInr: Math.round(Number(updatedNeed.fulfilled_minor || 0)) / 100,
    status: updatedNeed.status
  };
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

  const tenantId = DEFAULT_TENANT_ID;
  const input = parseContributionBody(parsed.data || {});

  if (!VALID_FUND_HEADS.has(input.fundHead)) {
    return errorResponse('fundHead must be one of: zakat, lillah, waqf', 400, 'INVALID_FUND_HEAD', null, request, env);
  }
  if (!Number.isFinite(input.amountInrRaw) || input.amountInrRaw < 1 || input.amountInrRaw > 10000000) {
    return errorResponse('amountInr must be a valid amount between 1 and 10,000,000 INR', 400, 'INVALID_AMOUNT', null, request, env);
  }

  const amountMinor = Math.round(input.amountInrRaw * 100);
  const amountInr = amountMinor / 100;

  let needItem = null;
  if (input.needItemId) {
    needItem = await db
      .prepare('SELECT * FROM campus_needs_board WHERE id = ? AND tenant_id = ? LIMIT 1')
      .bind(input.needItemId, tenantId)
      .first();
    if (!needItem) {
      return errorResponse('Selected campus need item was not found', 404, 'NEED_ITEM_NOT_FOUND', { needItemId: input.needItemId }, request, env);
    }
    const check = checkNeedShariahEligibility(needItem, input.fundHead);
    if (!check.ok) {
      return errorResponse(check.error, check.status, check.code, check.details, request, env);
    }
  }

  const ledgerId = makeId(input.fundHead === 'zakat' ? 'zkt' : 'sdq');
  const noteParts = [];
  if (needItem) noteParts.push(`Need: ${needItem.title_en}`);
  if (input.bankUtrRef) noteParts.push(`UTR: ${input.bankUtrRef}`);
  const ledgerNote = noteParts.join(' | ');

  let ledger;
  if (input.fundHead === 'zakat') {
    ledger = await recordZakatContribution(db, tenantId, ledgerId, amountMinor, input.donorName, ledgerNote);
    if (!ledger.ok) {
      return errorResponse('Shariah approver profile is not configured', 500, 'SHARIAH_APPROVER_MISSING', null, request, env);
    }
  } else {
    ledger = await recordSadaqahContribution(db, tenantId, ledgerId, input, needItem, amountMinor, ledgerNote);
  }

  const updatedNeed = await updateNeedProgress(db, tenantId, needItem, amountMinor);
  const verifyHash = await issueReceiptAndWhatsapp(db, tenantId, {
    ...input,
    ...ledger,
    amountMinor,
    amountInr,
    needItem
  });

  await logAudit(db, tenantId, null, 'public', 'VOLUNTARY_CONTRIBUTION', `receipt:${ledger.receiptNo}`, {
    fundHead: input.fundHead,
    fundBucket: ledger.fundBucket,
    bankBucket: ledger.bankBucket,
    amountMinor,
    needItemId: needItem ? needItem.id : null,
    needStatus: updatedNeed ? updatedNeed.status : null
  });

  return jsonResponse(
    {
      ok: true,
      receiptNo: ledger.receiptNo,
      verifyHash,
      fundBucket: ledger.fundBucket,
      bankBucket: ledger.bankBucket,
      fundHead: input.fundHead,
      amountInr,
      status: updatedNeed ? updatedNeed.status : 'recorded',
      needProgress: formatNeedProgress(updatedNeed)
    },
    201,
    null,
    request,
    env
  );
}
