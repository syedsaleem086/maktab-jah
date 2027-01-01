/**
 * GET /api/public/verify?code=...
 * Public cryptographic verification endpoint for Sanads, alumni certificates, and voluntary receipts.
 * Never exposes private phone numbers, home addresses, or sensitive family notes.
 */

import { getDb } from '../../_lib/auth.js';
import {
  DEFAULT_TENANT_ID,
  errorResponse,
  handleOptions,
  jsonResponse,
  sanitizeText
} from '../../_lib/http.js';

function maskPrivatePatterns(text) {
  if (!text) return '';
  return String(text).replace(/(?:\+?\d[\d\s-]{8,14}\d)/g, '[REDACTED]');
}

function extractVerifyCode(request) {
  try {
    const url = new URL(request.url);
    const raw =
      url.searchParams.get('code') ||
      url.searchParams.get('hash') ||
      url.searchParams.get('serial') ||
      '';
    return sanitizeText(raw, 128);
  } catch {
    return '';
  }
}

async function findCertificateByCode(db, code) {
  const exact = await db
    .prepare(
      `SELECT
         c.id, c.tenant_id, c.serial_no, c.credential_type,
         c.holder_name_en, c.holder_name_ur, c.fund_head, c.amount_minor,
         c.verify_hash, c.issued_by_name, c.status, c.revoked_reason, c.issued_at
       FROM sanads_certificates c
       WHERE lower(c.serial_no) = lower(?)
          OR lower(c.verify_hash) = lower(?)
       LIMIT 1`
    )
    .bind(code, code)
    .first();

  if (exact) return exact;

  if (code.length < 12 || !/^[0-9a-f]+$/i.test(code)) {
    return null;
  }

  return db
    .prepare(
      `SELECT
         c.id, c.tenant_id, c.serial_no, c.credential_type,
         c.holder_name_en, c.holder_name_ur, c.fund_head, c.amount_minor,
         c.verify_hash, c.issued_by_name, c.status, c.revoked_reason, c.issued_at
       FROM sanads_certificates c
       WHERE lower(c.verify_hash) LIKE lower(?)
       LIMIT 1`
    )
    .bind(`${code}%`)
    .first();
}

async function loadInstitutionInfo(db, tenantId) {
  const branch = await db
    .prepare(
      `SELECT branch_code, name_en, name_ur, address_en, founded_year, official_whatsapp
       FROM tenants_branches
       WHERE id = ?
       LIMIT 1`
    )
    .bind(tenantId || DEFAULT_TENANT_ID)
    .first();

  return {
    branchCode: branch?.branch_code || 'MQWS-BLR-01',
    nameEn: branch?.name_en || 'Madrasa Markazul Quran Was Sunnah',
    nameUr: branch?.name_ur || 'مدرسہ مرکز القرآن والسنۃ، سلی بیلے، بنگلورو',
    addressEn:
      branch?.address_en ||
      'Khanqah Darul Ehsan, Quba Colony, Giddappanahalli, Sulibele, Taluka Hoskote, Bengaluru 562129',
    foundedYear: Number(branch?.founded_year || 2013),
    officialWhatsapp: branch?.official_whatsapp || '+917760490593'
  };
}

function formatVerifiedDocument(row, institution) {
  const amountInr =
    row.amount_minor !== null && row.amount_minor !== undefined
      ? Math.round(Number(row.amount_minor)) / 100
      : null;

  return {
    serialNo: row.serial_no,
    credentialType: row.credential_type,
    holderNameEn: maskPrivatePatterns(row.holder_name_en),
    holderNameUr: maskPrivatePatterns(row.holder_name_ur || ''),
    fundHead: row.fund_head || null,
    amountInr,
    issuedBy: row.issued_by_name,
    issuedAt: row.issued_at,
    status: row.status,
    revokedReason: row.revoked_reason || null,
    verifyHash: row.verify_hash,
    institution
  };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const db = getDb(env);
  if (!db) {
    return errorResponse('Database binding is unavailable', 503, 'DB_UNAVAILABLE', null, request, env);
  }

  const code = extractVerifyCode(request);
  if (!code) {
    return errorResponse(
      'Query parameter "code" (serial number or verification hash) is required',
      400,
      'MISSING_CODE',
      null,
      request,
      env
    );
  }

  const row = await findCertificateByCode(db, code);
  if (!row) {
    return jsonResponse(
      {
        ok: true,
        verified: false,
        message: 'No matching Sanad, alumni certificate, or voluntary receipt was found for this code.'
      },
      200,
      null,
      request,
      env
    );
  }

  const institution = await loadInstitutionInfo(db, row.tenant_id);
  const document = formatVerifiedDocument(row, institution);
  const isValid = row.status === 'valid';

  return jsonResponse(
    {
      ok: true,
      verified: isValid,
      message: isValid
        ? 'Verified authentic record issued by Madrasa Markazul Quran Was Sunnah.'
        : `Record found but currently marked as ${row.status}.`,
      document
    },
    200,
    null,
    request,
    env
  );
}
