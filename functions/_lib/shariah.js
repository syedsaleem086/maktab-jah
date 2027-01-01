/**
 * Hanafi Shariah Zakat Tamleek Firewall & Verifiable Receipt Helpers
 * Enforces Tamleek, Sayyid/Hashimi protection, strict allowlist, and Lillah/Waqf separation
 * Pure ESM WebCrypto (zero external dependencies, Workers + Node 22 compatible)
 */

import { sha256Hex } from './http.js';

export const ALLOWED_TAMLEEK_CATEGORIES = new Set([
  'mustahiq_student_welfare',
  'mustahiq_stipend',
  'mustahiq_boarding_meals',
  'mustahiq_books_clothing',
  'mustahiq_medical_aid'
]);

const NON_TAMLEEK_EXPENSES = new Set([
  'construction',
  'salary',
  'electricity',
  'projector',
  'printing_machine',
  'vehicle_fuel',
  'utilities',
  'campus_equipment'
]);

const WAQF_PREF_CATEGORIES = new Set([
  'construction',
  'waqf_only',
  'building',
  'phase2_lab_expansion',
  'phase2_labs',
  'infrastructure'
]);

const ZAKAT_HEADS = new Set([
  'zakat',
  'zakat_tamleek',
  'fitrana',
  'sadaqah_fitr',
  'wajib_sadaqah'
]);

function buildNonTamleekBlock(category) {
  const preferWaqf = WAQF_PREF_CATEGORIES.has(category);
  return {
    allowed: false,
    code: 'SHARIAH_BLOCK_NON_TAMLEEK',
    reasonEn:
      'Hanafi Zakat requires direct Tamleek (transfer of personal ownership) to an eligible Mustahiq student under an approved Mustahiq welfare category. Construction, salaries, electricity, projectors, printing machines, vehicle fuel, and campus equipment must be funded strictly via Lillah or Waqf.',
    reasonUr:
      'فقہ حنفی میں زکوٰۃ کی ادائیگی کے لیے مستحق طالب علم کو براہِ راست تملیک (مالک بنانا) لازم ہے۔ تعمیرات، تنخواہیں، بجلی، پروجیکٹر، پرنٹنگ مشین، گاڑی کے ایندھن اور کیمپس کے سامان پر زکوٰۃ نہیں لگائی جا سکتی؛ اس کے لیے صرف للہ یا وقف استعمال کریں۔',
    recommendedBucket: preferWaqf ? 'waqf_campus_asset' : 'lillah_general'
  };
}

function evaluateZakatHead(category, isSayyid, hasTamleek) {
  if (Boolean(isSayyid)) {
    return {
      allowed: false,
      code: 'SHARIAH_BLOCK_SAYYID',
      reasonEn:
        'Hanafi Fiqh strictly prohibits giving Zakat or Sadaqah al-Fitr to Sayyid (Banu Hashim) recipients. Route this scholarship through Lillah funds instead.',
      reasonUr:
        'فقہ حنفی کی رو سے سادات (بنو ہاشم) کو زکوٰۃ یا صدقہ فطر دینا شرعاً جائز نہیں۔ اس طالب علم کے وظیفے کے لیے للہ فنڈ استعمال کریں۔',
      recommendedBucket: 'lillah_scholarship'
    };
  }

  if (category && !ALLOWED_TAMLEEK_CATEGORIES.has(category)) {
    return buildNonTamleekBlock(category);
  }

  if (hasTamleek === false) {
    return {
      allowed: false,
      code: 'SHARIAH_BLOCK_NO_TAMLEEK',
      reasonEn:
        'Hanafi Zakat disbursement requires a signed Tamleek ownership transfer acknowledgement from the Mustahiq student or legal guardian before release.',
      reasonUr:
        'زکوٰۃ کی رقم جاری کرنے سے پہلے مستحق طالب علم یا سرپرست کی دستخط شدہ تملیک رسید کا اندراج لازم ہے۔',
      recommendedBucket: 'zakat_pending_tamleek'
    };
  }

  if (!ALLOWED_TAMLEEK_CATEGORIES.has(category)) {
    return buildNonTamleekBlock(category);
  }

  return {
    allowed: true,
    code: 'SHARIAH_OK_ZAKAT_TAMLEEK',
    reasonEn:
      'Verified compliant with Hanafi Zakat Tamleek rules (non-Sayyid Mustahiq with documented personal ownership transfer).',
    reasonUr:
      'فقہ حنفی کے اصولِ تملیک کے مطابق درست ہے (غیر سادات مستحق اور باقاعدہ تملیک)۔',
    recommendedBucket: 'zakat_tamleek'
  };
}

/**
 * Evaluate Hanafi Fiqh rules for Zakat/Fitrana Tamleek vs Lillah vs Waqf disbursements/receipts.
 *
 * @param {object} params
 * @param {string} params.fundHead - 'zakat' | 'fitrana' | 'sadaqah_fitr' | 'lillah' | 'waqf' | 'sadaqah_nafl'
 * @param {string} [params.expenseCategory] - Must be in ALLOWED_TAMLEEK_CATEGORIES for Zakat/Fitrana
 * @param {boolean} [params.isSayyid] - TRUE if beneficiary is Sayyid / Banu Hashim
 * @param {boolean} [params.hasTamleek] - FALSE explicitly indicates missing Tamleek ownership proof
 */
export function evaluateHanafiZakatRule({
  fundHead = 'lillah',
  expenseCategory = '',
  isSayyid = false,
  hasTamleek = true
} = {}) {
  const head = String(fundHead || 'lillah').trim().toLowerCase();
  const category = String(expenseCategory || '').trim().toLowerCase();

  if (ZAKAT_HEADS.has(head)) {
    return evaluateZakatHead(category, isSayyid, hasTamleek);
  }

  if (head === 'waqf') {
    return {
      allowed: true,
      code: 'SHARIAH_OK_WAQF',
      reasonEn:
        'Verified under Waqf endowment ledger for permanent campus facilities, books, or durable educational assets.',
      reasonUr:
        'وقف کھاتے کے تحت مستقل کیمپس سہولیات، کتب خانہ یا پائیدار تعلیمی اثاثوں کے لیے درست ہے۔',
      recommendedBucket: 'waqf_campus_asset'
    };
  }

  return {
    allowed: true,
    code: 'SHARIAH_OK_LILLAH',
    reasonEn:
      'Voluntary Lillah / Sadaqah Nafl is permissible for all Madrasa academic, residential, Matbakh, scholarship, and campus expenses.',
    reasonUr:
      'رضاکارانہ للہ / نفلی صدقہ مدرسہ کے تمام تعلیمی، اقامتی، مطبخ، وظیفہ اور کیمپس مصارف کے لیے جائز ہے۔',
    recommendedBucket: 'lillah_general'
  };
}

/**
 * Generate a verifiable receipt serial number, e.g., MQWS-2026-LIL-482910.
 */
export function generateReceiptSerial(prefix = 'LIL') {
  const cleanPrefix =
    String(prefix || 'LIL')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'LIL';

  const istDate = new Date(Date.now() + (5 * 60 + 30) * 60 * 1000);
  const year = istDate.getUTCFullYear();

  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const sixDigits = String(100000 + (rand[0] % 900000));

  return `MQWS-${year}-${cleanPrefix}-${sixDigits}`;
}

/**
 * Deterministically canonicalize a JS value for stable SHA-256 signing.
 */
function canonicalizeValue(val) {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) {
    return val.map((item) => canonicalizeValue(item));
  }
  if (typeof val === 'object') {
    const out = {};
    const keys = Object.keys(val).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (val[k] !== undefined) {
        out[k] = canonicalizeValue(val[k]);
      }
    }
    return out;
  }
  return val;
}

/**
 * Compute SHA-256 hex digest of a canonical JSON payload for Sanads & receipts.
 */
export async function signVerifiablePayload(payloadObj) {
  const canonicalJson = JSON.stringify(canonicalizeValue(payloadObj ?? {}));
  return sha256Hex(canonicalJson);
}
