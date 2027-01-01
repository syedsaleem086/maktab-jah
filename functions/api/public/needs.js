/**
 * GET / POST /api/public/needs
 * Transparent Campus Needs Board (Hazrat Thanwi / Hardoi zero-solicitation principle).
 * Enforces Hanafi Zakat Tamleek firewall on non-Tamleek needs (HTTP 422 SHARIAH_BLOCK_NON_TAMLEEK),
 * records voluntary Bank IFSC/UPI contributions, updates need progress, issues SHA-256 receipt,
 * and queues WhatsApp acknowledgement.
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
  if (needItem) {
    if (needItem.category === 'matbakh') {
      return { fundBucket: 'matbakh_3meals_fruit', bankBucket: 'BANK_B_LILLAH' };
    }
    if (needItem.category === 'library') {
      return { fundBucket: 'nios_books_library', bankBucket: 'BANK_B_LILLAH' };
    }
    if (needItem.category === 'phase2_labs') {
      return { fundBucket: 'waqf_phase2_labs', bankBucket: 'BANK_C_WAQF' };
    }
    if (needItem.category === 'student_welfare') {
      return { fundBucket: 'darul_iqamah_bedding', bankBucket: 'BANK_B_LILLAH' };
    }
    return { fundBucket: 'needs_board_item', bankBucket: 'BANK_B_LILLAH' };
  }
  return { fundBucket: 'lillah_general', bankBucket: 'BANK_B_LILLAH' };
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
  const tenantId = DEFAULT_TENANT_ID;

  const fundHead = sanitizeText(body.fundHead || body.fund_head || 'lillah', 24).toLowerCase();
  const needItemId = sanitizeText(body.needItemId || body.need_item_id || '', 80) || null;
  const amountInrRaw = Number(body.amountInr ?? body.amount_inr);
  const isAnonymous =
    body.isAnonymous === true ||
    body.is_anonymous === 1 ||
    body.is_anonymous === true;
  const donorNameInput = sanitizeText(body.donorName || body.donor_name || '', 120);
  const donorName = isAnonymous
    ? 'Ahl-e-Khair (Anonymous)'
    : donorNameInput || 'Ahl-e-Khair (Well-Wisher)';
  const donorWhatsappRaw = sanitizeText(body.donorWhatsapp || body.donor_whatsapp || '', 32);
  const donorWhatsapp = normalizeWhatsapp(donorWhatsappRaw);
  const bankUtrRef = sanitizeText(body.bankUtrRef || body.bank_utr_ref || '', 80);

  if (!VALID_FUND_HEADS.has(fundHead)) {
    return errorResponse(
      'fundHead must be one of: zakat, lillah, waqf',
      400,
      'INVALID_FUND_HEAD',
      null,
      request,
      env
    );
  }

  if (!Number.isFinite(amountInrRaw) || amountInrRaw < 1 || amountInrRaw > 10000000) {
    return errorResponse(
      'amountInr must be a valid amount between 1 and 10,000,000 INR',
      400,
      'INVALID_AMOUNT',
      null,
      request,
      env
    );
  }

  const amountMinor = Math.round(amountInrRaw * 100);
  const amountInr = amountMinor / 100;

  let needItem = null;
  if (needItemId) {
    needItem = await db
      .prepare(
        `SELECT *
         FROM campus_needs_board
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(needItemId, tenantId)
      .first();

    if (!needItem) {
      return errorResponse(
        'Selected campus need item was not found',
        404,
        'NEED_ITEM_NOT_FOUND',
        { needItemId },
        request,
        env
      );
    }

    // Strict Hanafi Zakat Tamleek Firewall on Campus Needs Board
    const nonTamleekNeed =
      needItem.allowed_fund_head === 'lillah_only' ||
      needItem.allowed_fund_head === 'waqf_only' ||
      needItem.category === 'equipment' ||
      needItem.category === 'phase2_labs';

    if (fundHead === 'zakat' && nonTamleekNeed) {
      const verdict = evaluateHanafiZakatRule({
        fundHead: 'zakat',
        expenseCategory: needItem.allowed_fund_head,
        isSayyid: false,
        hasTamleek: true
      });
      return errorResponse(
        `${verdict.reasonEn} (${needItem.title_en} allows ${needItem.allowed_fund_head} only.)`,
        422,
        'SHARIAH_BLOCK_NON_TAMLEEK',
        {
          needItemId: needItem.id,
          needTitleEn: needItem.title_en,
          needTitleUr: needItem.title_ur,
          allowedFundHead: needItem.allowed_fund_head,
          reasonEn: verdict.reasonEn,
          reasonUr: verdict.reasonUr,
          recommendedBucket: verdict.recommendedBucket
        },
        request,
        env
      );
    }
  }

  let receiptNo = '';
  let fundBucket = '';
  let bankBucket = '';
  const ledgerId = makeId(fundHead === 'zakat' ? 'zkt' : 'sdq');
  const noteParts = [];
  if (needItem) noteParts.push(`Need: ${needItem.title_en}`);
  if (bankUtrRef) noteParts.push(`UTR: ${bankUtrRef}`);
  const ledgerNote = noteParts.join(' | ');

  if (fundHead === 'zakat') {
    const approver = await db
      .prepare(
        `SELECT id
         FROM users_staff_profiles
         WHERE tenant_id = ? AND is_active = 1
         ORDER BY
           CASE role_code
             WHEN 'shariah_lead' THEN 1
             WHEN 'finance_admin' THEN 2
             ELSE 3
           END
         LIMIT 1`
      )
      .bind(tenantId)
      .first();

    if (!approver) {
      return errorResponse(
        'Shariah approver profile is not configured',
        500,
        'SHARIAH_APPROVER_MISSING',
        null,
        request,
        env
      );
    }

    receiptNo = generateReceiptSerial('ZKT');
    fundBucket = 'zakat_tamleek';
    bankBucket = 'BANK_A_ZAKAT';

    await db
      .prepare(
        `INSERT INTO zakat_tamleek_firewall (
           id,
           tenant_id,
           entry_direction,
           beneficiary_student_id,
           expense_category,
           amount_minor,
           bank_bucket,
           tamleek_signed_url,
           deed_no,
           donor_label,
           receipt_no,
           mufti_approved_by,
           notes
         ) VALUES (?, ?, 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare', ?, 'BANK_A_ZAKAT', NULL, NULL, ?, ?, ?, ?)`
      )
      .bind(ledgerId, tenantId, amountMinor, donorName, receiptNo, approver.id, ledgerNote)
      .run();
  } else {
    const resolved = resolveSadaqahBucket(fundHead, needItem);
    fundBucket = resolved.fundBucket;
    bankBucket = resolved.bankBucket;
    receiptNo = generateReceiptSerial(fundHead === 'waqf' ? 'WQF' : 'LIL');

    await db
      .prepare(
        `INSERT INTO sadaqah_waqf_funds (
           id,
           tenant_id,
           fund_bucket,
           bank_bucket,
           need_item_id,
           donor_name,
           donor_whatsapp,
           is_anonymous,
           bank_utr_ref,
           amount_minor,
           receipt_no,
           notes
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ledgerId,
        tenantId,
        fundBucket,
        bankBucket,
        needItem ? needItem.id : null,
        donorName,
        donorWhatsapp,
        isAnonymous ? 1 : 0,
        bankUtrRef,
        amountMinor,
        receiptNo,
        ledgerNote
      )
      .run();
  }

  let updatedNeed = null;
  if (needItem) {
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

    updatedNeed = await db
      .prepare(
        `SELECT id, title_en, target_minor, fulfilled_minor, status
         FROM campus_needs_board
         WHERE id = ? AND tenant_id = ?
         LIMIT 1`
      )
      .bind(needItem.id, tenantId)
      .first();
  }

  const issuedAt = toIsoUtc();
  const maskedUtr = bankUtrRef.length > 4 ? `***${bankUtrRef.slice(-4)}` : bankUtrRef;
  const publicHolderEn = isAnonymous ? 'Ahl-e-Khair (Anonymous)' : donorName;
  const publicHolderUr = isAnonymous ? 'اہلِ خیر (گمنام)' : donorName;

  const obv3Payload = {
    type: 'VoluntaryContributionReceipt',
    issuer: 'Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru 562129)',
    serialNo: receiptNo,
    fundHead,
    fundBucket,
    bankBucket,
    amountInr,
    amountMinor,
    holderNameEn: publicHolderEn,
    needItemId: needItem ? needItem.id : null,
    needTitleEn: needItem ? needItem.title_en : null,
    maskedUtr,
    issuedAt
  };

  const verifyHash = await signVerifiablePayload(obv3Payload);
  const sanadId = makeId('rcp');

  await db
    .prepare(
      `INSERT INTO sanads_certificates (
         id,
         tenant_id,
         serial_no,
         student_id,
         holder_name_en,
         holder_name_ur,
         credential_type,
         fund_head,
         amount_minor,
         obv3_payload_json,
         verify_hash,
         issued_by_name,
         status
       ) VALUES (?, ?, ?, NULL, ?, ?, 'voluntary_receipt', ?, ?, ?, ?, 'Haji Yusuf Sahab (Finance & Admin)', 'valid')`
    )
    .bind(
      sanadId,
      tenantId,
      receiptNo,
      publicHolderEn,
      publicHolderUr,
      fundHead,
      amountMinor,
      JSON.stringify(obv3Payload),
      verifyHash
    )
    .run();

  const recipientPhone = donorWhatsapp || '+917760490593';
  const outboxId = makeId('wa');
  const messageEn =
    `JazakAllahu Khairan! Voluntary ${fundHead.toUpperCase()} receipt ${receiptNo} for INR ${amountInr.toFixed(2)} recorded at Madrasa Markazul Quran Was Sunnah, Sulibele. Verify hash: ${verifyHash.slice(0, 16)}.`;
  const messageUr =
    `جزاکم اللہ خیراً! مدرسہ مرکز القرآن والسنۃ، سلی بیلے بنگلورو کی جانب سے آپ کے رضاکارانہ تعاون (${amountInr.toFixed(2)} روپے) کی مصدقہ رسید ${receiptNo} جاری کر دی گئی ہے۔`;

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
       ) VALUES (?, ?, ?, 'whatsapp_cloud', '+917760490593', ?, 'voluntary_receipt_verified', ?, ?, ?, ?, 'queued_offline')`
    )
    .bind(
      outboxId,
      tenantId,
      `receipt:${receiptNo}`,
      recipientPhone,
      messageEn,
      messageUr,
      JSON.stringify({ receiptNo, verifyHash, fundHead, fundBucket, amountInr }),
      issuedAt
    )
    .run();

  await logAudit(db, tenantId, null, 'public', 'VOLUNTARY_CONTRIBUTION', `receipt:${receiptNo}`, {
    fundHead,
    fundBucket,
    bankBucket,
    amountMinor,
    needItemId: needItem ? needItem.id : null,
    needStatus: updatedNeed ? updatedNeed.status : null
  });

  const finalStatus = updatedNeed ? updatedNeed.status : 'recorded';

  return jsonResponse(
    {
      ok: true,
      receiptNo,
      verifyHash,
      fundBucket,
      bankBucket,
      fundHead,
      amountInr,
      status: finalStatus,
      needProgress: updatedNeed
        ? {
            id: updatedNeed.id,
            titleEn: updatedNeed.title_en,
            targetInr: Math.round(Number(updatedNeed.target_minor || 0)) / 100,
            fulfilledInr: Math.round(Number(updatedNeed.fulfilled_minor || 0)) / 100,
            status: updatedNeed.status
          }
        : null
    },
    201,
    null,
    request,
    env
  );
}
