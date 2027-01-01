-- ============================================================================
-- Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
-- Migration 0003: Idempotent Production Security, Zakat & Receipt Hardening
-- Safe to execute directly on live Cloudflare D1 database maktab-jah-db
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. Brute-Force Login Lockout Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT DEFAULT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_locked ON auth_login_attempts (locked_until);

-- ----------------------------------------------------------------------------
-- 2. Strict Hanafi Zakat Tamleek Allowlist & Overdraw Protection Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_zakat_allowlist_category
BEFORE INSERT ON zakat_tamleek_firewall
FOR EACH ROW
WHEN NEW.entry_direction = 'tamleek_disbursement'
  AND lower(NEW.expense_category) NOT IN (
    'mustahiq_student_welfare',
    'mustahiq_stipend',
    'mustahiq_boarding_meals',
    'mustahiq_books_clothing',
    'mustahiq_medical_aid'
  )
BEGIN
  SELECT RAISE(ABORT, 'SHARIAH_BLOCK_NON_TAMLEEK: Zakat disbursement is strictly restricted to approved Hanafi Mustahiq Tamleek categories.');
END;

CREATE TRIGGER IF NOT EXISTS trg_zakat_no_overdraw
BEFORE INSERT ON zakat_tamleek_firewall
FOR EACH ROW
WHEN NEW.entry_direction = 'tamleek_disbursement'
  AND NEW.amount_minor > COALESCE((
    SELECT SUM(CASE WHEN entry_direction = 'voluntary_zakat_receipt' THEN amount_minor ELSE -amount_minor END)
    FROM zakat_tamleek_firewall
    WHERE tenant_id = NEW.tenant_id
  ), 0)
BEGIN
  SELECT RAISE(ABORT, 'SHARIAH_BLOCK_OVERDRAW: Insufficient Bank A Zakat balance for this disbursement.');
END;

-- ----------------------------------------------------------------------------
-- 3. Fix Privilege Escalation on STF-006 (usr-shahbaz: ustad_nios only)
-- ----------------------------------------------------------------------------
UPDATE users_staff_profiles
SET allowed_roles_json = '["ustad_nios"]'
WHERE id = 'usr-shahbaz';

DELETE FROM auth_sessions
WHERE user_id = 'usr-shahbaz'
  AND active_role != 'ustad_nios';

-- ----------------------------------------------------------------------------
-- 4. Verifiable SHA-256 Sanads/Certificates Rows for All Remaining Seeded Receipts
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO sanads_certificates (
  id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
  credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
  issued_by_name, status
) VALUES
  ('crt-04', 'mqws-blr-01', 'MQWS-2026-LIL-001431', NULL,
   'Ahl-e-Khair (Anonymous)', 'اہلِ خیر (گمنام)',
   'voluntary_receipt', 'needs_board_item', 1800000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","VoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-LIL-001431","bankBucket":"BANK_B_LILLAH","fundHead":"needs_board_item","needItem":"need-projector","amountINR":18000}',
   '75224d0b8da3971a5b40f36ae32f2d6d98786b01a80df746cc87da7c40530c54',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-05', 'mqws-blr-01', 'MQWS-2026-LIL-001435', NULL,
   'Bengaluru Alumni Group', 'بنگلور فضلاء گروپ',
   'voluntary_receipt', 'needs_board_item', 1500000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","VoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-LIL-001435","bankBucket":"BANK_B_LILLAH","fundHead":"needs_board_item","needItem":"need-printer","amountINR":15000}',
   '7bff7e987ad7199d84e118eb8e85cd9148a5b3e861f088f8aa349897de032ffc',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-06', 'mqws-blr-01', 'MQWS-2026-LIL-001440', NULL,
   'Haji Shakeel Ahmed', 'حاجی شکیل احمد',
   'voluntary_receipt', 'matbakh_3meals_fruit', 2200000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","VoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-LIL-001440","bankBucket":"BANK_B_LILLAH","fundHead":"matbakh_3meals_fruit","amountINR":22000}',
   '7f02c1d66e3449ff94e0cf457fdefc0a02ebb11449abc5f1c6a7e1e8780031ea',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-07', 'mqws-blr-01', 'MQWS-2026-LIL-001444', NULL,
   'Ahl-e-Khair (Anonymous)', 'اہلِ خیر (گمنام)',
   'voluntary_receipt', 'medical_vehicle_upkeep', 950000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","VoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-LIL-001444","bankBucket":"BANK_B_LILLAH","fundHead":"medical_vehicle_upkeep","amountINR":9500}',
   'f0f670d2b0ddcca96ad74e852b3f757e572fa45d0e42e6dea48face29a2925d6',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-08', 'mqws-blr-01', 'MQWS-2026-WQF-000201', NULL,
   'Sulibele Waqf Trust Supporters', 'سولی بیلے وقف ٹرسٹ معاونین',
   'voluntary_receipt', 'waqf_phase2_labs', 8500000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","WaqfReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-WQF-000201","bankBucket":"BANK_C_WAQF","fundHead":"waqf_phase2_labs","needItem":"need-phase2-labs","amountINR":85000}',
   'fcd3e4a473a1f39cad2bc62a6b47ed73b854c97fbd870fceeb4b2edd06f8074d',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-09', 'mqws-blr-01', 'MQWS-FEE-1447-0101', 'stu-h01',
   'Bilal Ahmad Qasmi (Haji Imran Khan)', 'بلال احمد قاسمی (حاجی عمران خان)',
   'voluntary_receipt', 'boarding_nios_fee', 350000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","BoardingFeeReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-FEE-1447-0101","invoiceNo":"INV-1447-04-H01","student":"Bilal Ahmad Qasmi","billingMonth":"2026-04","amountINR":3500}',
   '37cbbc4eae255a560d8f53b57c7526ff18a7ee81624ca9627306c00f2fc9c084',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-10', 'mqws-blr-01', 'MQWS-OFF-1447-041', NULL,
   'Janab Abdul Karim (Sulibele)', 'جناب عبدالکریم (سولی بیلے)',
   'voluntary_receipt', 'lillah', 1000000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","OfficeVoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-OFF-1447-041","fundHead":"lillah","amountINR":10000}',
   'edf4bf36fd83397d26b810385a84f9514afad65a29dcef8befa2df4f224232c5',
   'Mufti Muhammad Suhaib Sahab (Campus Needs Lead)', 'valid'),

  ('crt-11', 'mqws-blr-01', 'MQWS-OFF-1447-042', NULL,
   'Well-Wisher (Hoskote Masjid)', 'خیر خواہ (ہوسکوٹہ مسجد)',
   'voluntary_receipt', 'needs_board_item', 500000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","OfficeVoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-OFF-1447-042","fundHead":"needs_board_item","amountINR":5000}',
   'f290ff3da01b8099cb04e8965bb42b677a35ac85a016c47d371251dd2e66a180',
   'Mufti Muhammad Suhaib Sahab (Campus Needs Lead)', 'valid');

-- ----------------------------------------------------------------------------
-- 5. Normalize Arabic Yeh (U+064A) -> Farsi Yeh (U+06CC) in Mushaf Mistakes
--    Matches AlQuran Neo v5x1 Indo-Pak orthography in js/i18n.js
-- ----------------------------------------------------------------------------
UPDATE hifz_mushaf_mistakes
SET arabic_word = 'لِیَبْلُوَكُمْ'
WHERE id = 'mst-03';

UPDATE hifz_mushaf_mistakes
SET arabic_word = 'الضَّآلِّیْنَ'
WHERE id = 'mst-05';
