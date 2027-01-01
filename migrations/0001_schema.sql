-- ============================================================================
-- Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
-- Migration 0001: Canonical 32-Table D1 / SQLite 3.x Schema + Shariah Triggers
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ============================================================================
-- DOMAIN 1: Identity, Purdah & Waitlist (6 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS tenants_branches (
  id TEXT PRIMARY KEY,
  branch_code TEXT UNIQUE NOT NULL,
  name_en TEXT NOT NULL,
  name_ur TEXT NOT NULL,
  address_en TEXT NOT NULL,
  address_ur TEXT NOT NULL,
  founded_year INTEGER NOT NULL DEFAULT 2013,
  hijri_offset_days INTEGER NOT NULL DEFAULT 0 CHECK (hijri_offset_days BETWEEN -2 AND 2),
  academic_calendar TEXT NOT NULL DEFAULT '10 Shawwal - 18 Ramadan',
  official_whatsapp TEXT NOT NULL DEFAULT '+917760490593',
  secondary_whatsapp TEXT NOT NULL DEFAULT '+917666341815',
  email TEXT NOT NULL DEFAULT 'markazqws@gmail.com',
  patron_en TEXT NOT NULL,
  patron_ur TEXT NOT NULL,
  jamaat_times_json TEXT NOT NULL,
  tier_plan TEXT NOT NULL DEFAULT 'residential_phase1_phase2_ready',
  phase2_flags_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users_staff_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  staff_code TEXT NOT NULL,
  full_name_en TEXT NOT NULL,
  full_name_ur TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  role_code TEXT NOT NULL CHECK (
    role_code IN (
      'shariah_lead',
      'finance_admin',
      'campus_needs_lead',
      'ustad_hifz',
      'ustad_nazirah_tajweed',
      'ustad_nios',
      'senior_reviewing_ustad',
      'medical_duty_ustad',
      'caretaker',
      'watchman_24x7',
      'advisory',
      'parent'
    )
  ),
  allowed_roles_json TEXT NOT NULL DEFAULT '[]',
  gender_wing TEXT NOT NULL DEFAULT 'baneen' CHECK (gender_wing IN ('baneen','banaat','shared_admin')),
  phone_e164 TEXT NOT NULL,
  email TEXT DEFAULT '',
  pin_sha256 TEXT NOT NULL,
  auto_mute_enabled INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, staff_code)
);

CREATE TABLE IF NOT EXISTS students_enrollment (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  gr_number TEXT NOT NULL,
  full_name_en TEXT NOT NULL,
  full_name_ur TEXT NOT NULL,
  dob TEXT NOT NULL DEFAULT '2014-01-01',
  gender_wing TEXT NOT NULL DEFAULT 'baneen' CHECK (gender_wing IN ('baneen','banaat')),
  is_sayyid_hashimi INTEGER NOT NULL DEFAULT 0 CHECK (is_sayyid_hashimi IN (0,1)),
  nfc_qr_uid TEXT,
  program_track TEXT NOT NULL CHECK (
    program_track IN ('hifz','nazirah_qaida','tajweed','alimiyyat','ifta','alumni_archive')
  ),
  nios_class INTEGER NOT NULL DEFAULT 5 CHECK (nios_class BETWEEN 0 AND 12),
  current_para INTEGER NOT NULL DEFAULT 1,
  memorized_paras INTEGER NOT NULL DEFAULT 0,
  current_surah TEXT NOT NULL DEFAULT 'Al-Mulk (67)',
  current_ayah INTEGER NOT NULL DEFAULT 1,
  assigned_ustad_id TEXT REFERENCES users_staff_profiles(id),
  blood_group TEXT DEFAULT 'B+',
  allergy_notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','alumni','transferred','inactive')),
  graduation_year TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, gr_number)
);

CREATE TABLE IF NOT EXISTS guardians_contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  guardian_user_id TEXT REFERENCES users_staff_profiles(id),
  relation_type TEXT NOT NULL DEFAULT 'father',
  full_name_en TEXT NOT NULL,
  full_name_ur TEXT NOT NULL DEFAULT '',
  whatsapp_e164 TEXT NOT NULL,
  mother_phone_masked TEXT DEFAULT '',
  home_address TEXT DEFAULT '',
  preferred_lang TEXT NOT NULL DEFAULT 'ur',
  mistake_alert_threshold INTEGER NOT NULL DEFAULT 3,
  digest_time_local TEXT NOT NULL DEFAULT '19:30',
  consent_valid_until TEXT NOT NULL DEFAULT '2027-03-10',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admissions_waitlist (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  applicant_name_en TEXT NOT NULL,
  applicant_name_ur TEXT NOT NULL DEFAULT '',
  dob TEXT NOT NULL,
  gender_wing TEXT NOT NULL DEFAULT 'baneen',
  program_track TEXT NOT NULL DEFAULT 'hifz',
  nios_target_class INTEGER NOT NULL DEFAULT 5,
  wali_name TEXT NOT NULL,
  wali_whatsapp_e164 TEXT NOT NULL,
  otp_code TEXT DEFAULT '',
  otp_verified INTEGER NOT NULL DEFAULT 0,
  is_hostel_requested INTEGER NOT NULL DEFAULT 1,
  allergy_health_notes TEXT DEFAULT '',
  local_guardian_contact TEXT DEFAULT '',
  target_hijri_year TEXT NOT NULL DEFAULT '1447-1448',
  entrance_score INTEGER CHECK (entrance_score IS NULL OR entrance_score BETWEEN 0 AND 100),
  stage_status TEXT NOT NULL DEFAULT 'applied' CHECK (
    stage_status IN ('applied','interview_set','waitlisted_bed','offered','enrolled','declined')
  ),
  import_batch_id TEXT DEFAULT NULL,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purdah_access_views (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  viewer_role TEXT NOT NULL,
  viewer_wing TEXT NOT NULL DEFAULT 'baneen',
  target_table TEXT NOT NULL,
  masked_columns_json TEXT NOT NULL,
  allow_switch_role INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- DOMAIN 2: Hifz FSRS-6, N.I.O.S. & Phase 2 (6 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS hifz_daily_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  ustad_id TEXT NOT NULL REFERENCES users_staff_profiles(id),
  log_date TEXT NOT NULL,
  program_track TEXT NOT NULL DEFAULT 'hifz',
  para_no INTEGER NOT NULL DEFAULT 1,
  surah_name TEXT NOT NULL DEFAULT 'Al-Mulk (67)',
  ayah_from INTEGER NOT NULL DEFAULT 1,
  ayah_to INTEGER NOT NULL DEFAULT 10,
  sabaq_lines INTEGER NOT NULL DEFAULT 0,
  sabqi_pages REAL NOT NULL DEFAULT 0,
  manzil_para INTEGER DEFAULT 1,
  manzil_quarters INTEGER NOT NULL DEFAULT 0,
  quality_grade INTEGER NOT NULL DEFAULT 4 CHECK (quality_grade BETWEEN 1 AND 5),
  grade_label TEXT NOT NULL DEFAULT 'Mumtaz',
  listener_type TEXT NOT NULL DEFAULT 'ustad' CHECK (
    listener_type IN ('ustad','peer_saami','senior_reviewing_ustad')
  ),
  mistakes_count INTEGER NOT NULL DEFAULT 0,
  notes_ur TEXT DEFAULT '',
  notify_after_utc TEXT NOT NULL,
  is_backdated INTEGER NOT NULL DEFAULT 0,
  log_status TEXT NOT NULL DEFAULT 'grace_pending' CHECK (
    log_status IN ('grace_pending','committed','undone')
  ),
  parent_ack_at TEXT DEFAULT NULL,
  client_mutation_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hifz_mushaf_mistakes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  hifz_log_id TEXT REFERENCES hifz_daily_logs(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  mushaf_page INTEGER NOT NULL DEFAULT 562 CHECK (mushaf_page BETWEEN 1 AND 611),
  surah_ayah_word TEXT NOT NULL,
  arabic_word TEXT NOT NULL,
  mistake_type TEXT NOT NULL CHECK (
    mistake_type IN (
      'memory_blank',
      'harakat_slip',
      'tajweed_madd',
      'makhraj_slip',
      'mutashabihat_mix',
      'luqma'
    )
  ),
  clean_streak INTEGER NOT NULL DEFAULT 0,
  is_resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hifz_fsrs_memory (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  juz_quarter_code TEXT NOT NULL,
  stability_days REAL NOT NULL DEFAULT 2.5,
  difficulty_score REAL NOT NULL DEFAULT 5.0,
  retrievability_pct REAL NOT NULL DEFAULT 92.0,
  reps_count INTEGER NOT NULL DEFAULT 1,
  lapses_count INTEGER NOT NULL DEFAULT 0,
  next_due_date TEXT NOT NULL,
  last_reviewed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, student_id, juz_quarter_code)
);

CREATE TABLE IF NOT EXISTS qaida_noorani_progress (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  qaida_edition TEXT NOT NULL CHECK (
    qaida_edition IN ('noorani_17','yassarnal_quran','nazirah_30_para','tajweed_hafs_hadar')
  ),
  current_takhti INTEGER NOT NULL DEFAULT 1,
  makharij_badge TEXT NOT NULL DEFAULT 'learning' CHECK (
    makharij_badge IN ('learning','needs_drill','proficient','ready_for_hifz')
  ),
  remarks_ur TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, student_id)
);

CREATE TABLE IF NOT EXISTS darse_nizami_books (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  darjah_level TEXT NOT NULL,
  kitab_name_en TEXT NOT NULL,
  kitab_name_ur TEXT NOT NULL,
  ustad_id TEXT REFERENCES users_staff_profiles(id),
  total_pages INTEGER NOT NULL CHECK (total_pages > 0),
  pages_completed INTEGER NOT NULL DEFAULT 0,
  expected_pct REAL NOT NULL DEFAULT 65.0,
  pacing_status TEXT NOT NULL DEFAULT 'on_track' CHECK (
    pacing_status IN ('ahead','on_track','behind_15pct','phase2_planned')
  ),
  is_phase2 INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hifz_saami_quizzes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  saami_student_id TEXT REFERENCES students_enrollment(id),
  judge_ustad_id TEXT REFERENCES users_staff_profiles(id),
  activity_type TEXT NOT NULL DEFAULT 'weekly_anjuman' CHECK (
    activity_type IN ('weekly_anjuman','peer_saami','spot_quiz','islahi_majlis','sports_day')
  ),
  category_code TEXT NOT NULL DEFAULT 'qiraat',
  tested_juz INTEGER NOT NULL DEFAULT 91 CHECK (tested_juz BETWEEN 1 AND 99),
  prompts_passed INTEGER NOT NULL DEFAULT 5,
  total_prompts INTEGER NOT NULL DEFAULT 5 CHECK (total_prompts > 0),
  remarks_ur TEXT DEFAULT '',
  conducted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- DOMAIN 3: Timetable, Exams & Kutub Khana (6 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  ustad_id TEXT REFERENCES users_staff_profiles(id),
  attendance_date TEXT NOT NULL,
  session_code TEXT NOT NULL CHECK (
    session_code IN (
      'fajr_hifz',
      'morning_nios_1_10',
      'zuhr_jamaat',
      'asr_tajweed_nazirah',
      'weekly_anjuman',
      'sports_day',
      'isha_muster'
    )
  ),
  status TEXT NOT NULL CHECK (
    status IN ('present','absent','late','home_leave_otp','clinic_vehicle_visit')
  ),
  capture_method TEXT NOT NULL DEFAULT 'swipe_ui' CHECK (
    capture_method IN ('swipe_ui','qr_card','voice_batch')
  ),
  client_mutation_id TEXT,
  marked_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, student_id, attendance_date, session_code)
);

CREATE TABLE IF NOT EXISTS timetable_slots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  room_code TEXT NOT NULL,
  ustad_id TEXT NOT NULL REFERENCES users_staff_profiles(id),
  subject_label TEXT NOT NULL,
  subject_label_ur TEXT NOT NULL DEFAULT '',
  weekday_num INTEGER NOT NULL CHECK (weekday_num BETWEEN 0 AND 6),
  start_min INTEGER NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
  end_min INTEGER NOT NULL CHECK (end_min BETWEEN 1 AND 1440 AND end_min > start_min),
  auto_mute_dnd INTEGER NOT NULL DEFAULT 1,
  is_phase2 INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER IF NOT EXISTS trg_timetable_room_clash_ins
BEFORE INSERT ON timetable_slots
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM timetable_slots t
  WHERE t.tenant_id = NEW.tenant_id
    AND t.weekday_num = NEW.weekday_num
    AND t.room_code = NEW.room_code
    AND t.id != NEW.id
    AND NEW.start_min < t.end_min
    AND NEW.end_min > t.start_min
)
BEGIN
  SELECT RAISE(ABORT, 'TIMETABLE_CLASH: Room or Ustad is already booked during this time window.');
END;

CREATE TRIGGER IF NOT EXISTS trg_timetable_ustad_clash_ins
BEFORE INSERT ON timetable_slots
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM timetable_slots t
  WHERE t.tenant_id = NEW.tenant_id
    AND t.weekday_num = NEW.weekday_num
    AND t.ustad_id = NEW.ustad_id
    AND t.id != NEW.id
    AND NEW.start_min < t.end_min
    AND NEW.end_min > t.start_min
)
BEGIN
  SELECT RAISE(ABORT, 'TIMETABLE_CLASH: Room or Ustad is already booked during this time window.');
END;

CREATE TRIGGER IF NOT EXISTS trg_timetable_room_clash_upd
BEFORE UPDATE ON timetable_slots
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM timetable_slots t
  WHERE t.tenant_id = NEW.tenant_id
    AND t.weekday_num = NEW.weekday_num
    AND t.room_code = NEW.room_code
    AND t.id != NEW.id
    AND NEW.start_min < t.end_min
    AND NEW.end_min > t.start_min
)
BEGIN
  SELECT RAISE(ABORT, 'TIMETABLE_CLASH: Room or Ustad is already booked during this time window.');
END;

CREATE TRIGGER IF NOT EXISTS trg_timetable_ustad_clash_upd
BEFORE UPDATE ON timetable_slots
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM timetable_slots t
  WHERE t.tenant_id = NEW.tenant_id
    AND t.weekday_num = NEW.weekday_num
    AND t.ustad_id = NEW.ustad_id
    AND t.id != NEW.id
    AND NEW.start_min < t.end_min
    AND NEW.end_min > t.start_min
)
BEGIN
  SELECT RAISE(ABORT, 'TIMETABLE_CLASH: Room or Ustad is already booked during this time window.');
END;

CREATE TABLE IF NOT EXISTS exams_blind_grading (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  secret_roll_code TEXT NOT NULL,
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  examiner_ustad_id TEXT REFERENCES users_staff_profiles(id),
  exam_mode TEXT NOT NULL CHECK (
    exam_mode IN ('monthly_general_review','half_yearly_oral_written','annual_exam_ramadan','nios_board_mock')
  ),
  hijri_month TEXT NOT NULL DEFAULT 'Shawwal 1447',
  subject_title TEXT NOT NULL DEFAULT 'Hifz & Tajweed',
  marks_obtained REAL NOT NULL CHECK (marks_obtained >= 0),
  max_marks REAL NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  grade_tier TEXT NOT NULL DEFAULT 'Mumtaz',
  senior_ustad_notes TEXT DEFAULT '',
  anomaly_flag INTEGER NOT NULL DEFAULT 0,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sanads_certificates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  serial_no TEXT UNIQUE NOT NULL,
  student_id TEXT REFERENCES students_enrollment(id),
  holder_name_en TEXT NOT NULL,
  holder_name_ur TEXT NOT NULL DEFAULT '',
  credential_type TEXT NOT NULL CHECK (
    credential_type IN (
      'sanad_hifz_quran',
      'sanad_tajweed',
      'nios_progress_card',
      'alumni_archive_cert',
      'annual_report_summary',
      'voluntary_receipt',
      'phase2_alimiyyat_ifta'
    )
  ),
  fund_head TEXT DEFAULT NULL,
  amount_minor INTEGER DEFAULT NULL,
  obv3_payload_json TEXT NOT NULL,
  verify_hash TEXT UNIQUE NOT NULL,
  issued_by_name TEXT NOT NULL DEFAULT 'Haji Yusuf Sahab (Finance & Admin)',
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','cancelled','revoked')),
  revoked_reason TEXT DEFAULT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kutub_khana_books (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  barcode_acc_no TEXT NOT NULL,
  language_shelf TEXT NOT NULL DEFAULT 'UR' CHECK (language_shelf IN ('UR','EN','AR','NIOS')),
  kitab_title_en TEXT NOT NULL,
  kitab_title_ur TEXT NOT NULL DEFAULT '',
  author_name TEXT DEFAULT '',
  issued_to_student_id TEXT REFERENCES students_enrollment(id),
  due_date TEXT DEFAULT NULL,
  condition_grade TEXT NOT NULL DEFAULT 'good' CHECK (
    condition_grade IN ('new','good','binding_repair','damaged','replaced')
  ),
  UNIQUE (tenant_id, barcode_acc_no)
);

CREATE TABLE IF NOT EXISTS academic_year_rollover (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  from_hijri_year TEXT NOT NULL,
  to_hijri_year TEXT NOT NULL,
  students_promoted INTEGER NOT NULL DEFAULT 0,
  alumni_graduated INTEGER NOT NULL DEFAULT 0,
  clearance_blocked INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  run_status TEXT NOT NULL DEFAULT 'dry_run' CHECK (run_status IN ('dry_run','committed','rolled_back')),
  executed_by TEXT REFERENCES users_staff_profiles(id),
  executed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- DOMAIN 4: Shariah Finance, Needs Board & Zakat (5 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS fee_invoices_ledgers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  invoice_no TEXT UNIQUE NOT NULL,
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  billing_month TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT 'Monthly Boarding & N.I.O.S. Support',
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  payment_status TEXT NOT NULL DEFAULT 'sent' CHECK (
    payment_status IN ('draft_preview','sent','partial','paid','waived_scholarship')
  ),
  payment_mode TEXT DEFAULT 'upi',
  bank_ref_matched TEXT DEFAULT NULL,
  receipt_serial TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS zakat_tamleek_firewall (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  entry_direction TEXT NOT NULL CHECK (
    entry_direction IN ('voluntary_zakat_receipt','tamleek_disbursement')
  ),
  beneficiary_student_id TEXT REFERENCES students_enrollment(id),
  expense_category TEXT NOT NULL DEFAULT 'mustahiq_student_welfare',
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  bank_bucket TEXT NOT NULL DEFAULT 'BANK_A_ZAKAT' CHECK (bank_bucket = 'BANK_A_ZAKAT'),
  tamleek_signed_url TEXT DEFAULT NULL,
  deed_no TEXT DEFAULT NULL,
  donor_label TEXT DEFAULT 'Ahl-e-Khair',
  receipt_no TEXT DEFAULT NULL,
  mufti_approved_by TEXT NOT NULL REFERENCES users_staff_profiles(id),
  notes TEXT DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TRIGGER IF NOT EXISTS trg_zakat_block_sayyid
BEFORE INSERT ON zakat_tamleek_firewall
FOR EACH ROW
WHEN NEW.entry_direction = 'tamleek_disbursement'
  AND NEW.beneficiary_student_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM students_enrollment s
    WHERE s.id = NEW.beneficiary_student_id AND s.is_sayyid_hashimi = 1
  )
BEGIN
  SELECT RAISE(ABORT, 'SHARIAH_BLOCK_SAYYID: Banu Hashim/Sayyid students cannot receive Zakat under Hanafi Fiqh. Use Lillah fund (Bank B) instead.');
END;

CREATE TRIGGER IF NOT EXISTS trg_zakat_block_non_tamleek
BEFORE INSERT ON zakat_tamleek_firewall
FOR EACH ROW
WHEN lower(NEW.expense_category) IN (
  'construction',
  'salary',
  'electricity',
  'projector',
  'printing_machine',
  'vehicle_fuel',
  'utilities',
  'campus_equipment'
)
BEGIN
  SELECT RAISE(ABORT, 'SHARIAH_BLOCK_NON_TAMLEEK: Zakat cannot pay salaries, electricity, construction, projector, printing machine, or vehicle costs. Use Lillah/Waqf instead.');
END;

CREATE TRIGGER IF NOT EXISTS trg_zakat_require_tamleek_proof
BEFORE INSERT ON zakat_tamleek_firewall
FOR EACH ROW
WHEN NEW.entry_direction = 'tamleek_disbursement'
  AND (
    NEW.tamleek_signed_url IS NULL
    OR trim(NEW.tamleek_signed_url) = ''
    OR NEW.beneficiary_student_id IS NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'SHARIAH_BLOCK_NO_TAMLEEK: Signed Hanafi Tamleek permission proof and Mustahiq student beneficiary are mandatory.');
END;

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

CREATE TRIGGER IF NOT EXISTS trg_zakat_no_update
BEFORE UPDATE ON zakat_tamleek_firewall
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_LEDGER: Zakat Tamleek records are append-only and cannot be edited.');
END;

CREATE TRIGGER IF NOT EXISTS trg_zakat_no_delete
BEFORE DELETE ON zakat_tamleek_firewall
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_LEDGER: Zakat Tamleek records are append-only and cannot be deleted.');
END;

CREATE TABLE IF NOT EXISTS sadaqah_waqf_funds (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  fund_bucket TEXT NOT NULL CHECK (
    fund_bucket IN (
      'lillah_general',
      'needs_board_item',
      'matbakh_3meals_fruit',
      'darul_iqamah_bedding',
      'nios_books_library',
      'medical_vehicle_upkeep',
      'waqf_phase2_labs'
    )
  ),
  bank_bucket TEXT NOT NULL DEFAULT 'BANK_B_LILLAH' CHECK (
    bank_bucket IN ('BANK_B_LILLAH','BANK_C_WAQF')
  ),
  need_item_id TEXT DEFAULT NULL,
  donor_name TEXT NOT NULL DEFAULT 'Ahl-e-Khair (Anonymous)',
  donor_whatsapp TEXT DEFAULT '',
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  bank_utr_ref TEXT DEFAULT '',
  amount_minor INTEGER NOT NULL,
  receipt_no TEXT NOT NULL,
  notes TEXT DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, receipt_no)
);

CREATE TABLE IF NOT EXISTS safeer_collections (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  safeer_id TEXT NOT NULL REFERENCES users_staff_profiles(id),
  donor_name TEXT NOT NULL DEFAULT 'Well-Wisher',
  donor_phone_e164 TEXT NOT NULL,
  fund_type TEXT NOT NULL CHECK (fund_type IN ('zakat','lillah','sadaqah_fitr','needs_board_item')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  receipt_no TEXT UNIQUE NOT NULL,
  gps_city_stamp TEXT DEFAULT '13.1297,77.7955 (Sulibele Campus Office)',
  deposited_status TEXT NOT NULL DEFAULT 'office_custody' CHECK (
    deposited_status IN ('office_custody','bank_ifsc_deposited','verified_at_treasury')
  ),
  verified_by TEXT REFERENCES users_staff_profiles(id),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS canteen_prepaid_wallets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  txn_type TEXT NOT NULL CHECK (
    txn_type IN ('parent_topup','stationery_debit','nios_exam_fee','excursion_share','refund')
  ),
  item_note TEXT NOT NULL DEFAULT 'Stationery',
  amount_minor INTEGER NOT NULL,
  running_balance_minor INTEGER NOT NULL CHECK (running_balance_minor >= 0),
  weekly_cap_minor INTEGER NOT NULL DEFAULT 10000,
  logged_by TEXT REFERENCES users_staff_profiles(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- DOMAIN 5: Darul Iqamah, Medical & Matbakh (3 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS hostel_rooms_muster (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT UNIQUE NOT NULL REFERENCES students_enrollment(id),
  room_code TEXT NOT NULL,
  bed_code TEXT NOT NULL,
  bedding_status TEXT NOT NULL DEFAULT 'clean_issued' CHECK (
    bedding_status IN ('clean_issued','laundry_in_progress','needs_wash')
  ),
  last_laundry_at TEXT NOT NULL DEFAULT (datetime('now')),
  presence_state TEXT NOT NULL DEFAULT 'in_hostel' CHECK (
    presence_state IN (
      'in_hostel',
      'approved_home_leave_otp',
      'clinic_vehicle_trip',
      'excursion_group',
      'overdue_return'
    )
  ),
  active_otp_code TEXT DEFAULT NULL,
  active_pickup_person TEXT DEFAULT NULL,
  leave_return_due TEXT DEFAULT NULL,
  last_muster_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sickbay_medical_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  medical_ustad_id TEXT REFERENCES users_staff_profiles(id),
  symptom_summary TEXT NOT NULL,
  medicine_given TEXT NOT NULL,
  allergy_checked INTEGER NOT NULL DEFAULT 1,
  severity_level TEXT NOT NULL CHECK (
    severity_level IN (
      'campus_first_aid',
      'monitor_rest',
      'madrasa_vehicle_clinic',
      'hoskote_hospital_urgent'
    )
  ),
  vehicle_dispatched INTEGER NOT NULL DEFAULT 0,
  clinic_name TEXT DEFAULT 'Sulibele Primary Health Clinic',
  vehicle_departed_at TEXT DEFAULT NULL,
  vehicle_returned_at TEXT DEFAULT NULL,
  parent_notified INTEGER NOT NULL DEFAULT 1,
  visited_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS matbakh_kitchen_stock (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  meal_date TEXT NOT NULL,
  meal_slot TEXT NOT NULL DEFAULT 'all_3_meals_and_fruit' CHECK (
    meal_slot IN (
      'breakfast',
      'lunch',
      'evening_fruit',
      'dinner',
      'weekly_biryani',
      'all_3_meals_and_fruit',
      'sehri',
      'iftar'
    )
  ),
  item_name_en TEXT NOT NULL,
  item_name_ur TEXT NOT NULL DEFAULT '',
  txn_kind TEXT NOT NULL CHECK (
    txn_kind IN (
      'purchase_in',
      'voluntary_needs_gift_in',
      'daily_3meals_fruit_issue',
      'weekly_biryani_issue',
      'wastage_audit'
    )
  ),
  quantity_kg_l REAL NOT NULL DEFAULT 0,
  students_fed_count INTEGER NOT NULL DEFAULT 34,
  staff_guest_count INTEGER NOT NULL DEFAULT 8,
  fund_source TEXT NOT NULL DEFAULT 'matbakh_lillah' CHECK (
    fund_source IN ('matbakh_lillah','zakat_tamleek_boarder')
  ),
  logged_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- DOMAIN 6: 24/7 Gate, Safety & Offline Sync (2 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS safeguarding_ews_alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT REFERENCES students_enrollment(id),
  alert_category TEXT NOT NULL CHECK (
    alert_category IN (
      'watchman_cctv_gate_otp',
      'excursion_sports_consent',
      'ews_hifz_nios_stall',
      'frequent_clinic_alert',
      'safeguarding_note',
      'parent_at_gate'
    )
  ),
  severity_band TEXT NOT NULL DEFAULT 'info_gate' CHECK (
    severity_band IN ('info_gate','amber_followup','red_leadership_urgent')
  ),
  cctv_cam_ref TEXT DEFAULT 'CCTV-CAM-01',
  watchman_id TEXT REFERENCES users_staff_profiles(id),
  action_note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS sync_whatsapp_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  idempotency_key TEXT UNIQUE,
  channel_type TEXT NOT NULL DEFAULT 'whatsapp_cloud' CHECK (
    channel_type IN ('whatsapp_cloud','fcm_push','sms_fallback','powersync_wal')
  ),
  sender_e164 TEXT NOT NULL DEFAULT '+917760490593',
  recipient_e164 TEXT NOT NULL,
  student_id TEXT REFERENCES students_enrollment(id),
  template_key TEXT NOT NULL,
  message_en TEXT NOT NULL DEFAULT '',
  message_ur TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  send_after_utc TEXT NOT NULL DEFAULT (datetime('now')),
  delivery_state TEXT NOT NULL DEFAULT 'delivered' CHECK (
    delivery_state IN (
      'pending_grace',
      'queued_offline',
      'sent',
      'delivered',
      'cancelled_undo',
      'failed_retry'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- SUPPORTING OPERATIONAL TABLES (4 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  user_id TEXT NOT NULL REFERENCES users_staff_profiles(id),
  active_role TEXT NOT NULL,
  csrf_token TEXT NOT NULL,
  ip_hash TEXT DEFAULT '',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT DEFAULT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campus_needs_board (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  title_en TEXT NOT NULL,
  title_ur TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_ur TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('equipment','library','student_welfare','matbakh','phase2_labs')
  ),
  allowed_fund_head TEXT NOT NULL CHECK (
    allowed_fund_head IN ('lillah_only','zakat_or_lillah','waqf_only')
  ),
  target_minor INTEGER NOT NULL CHECK (target_minor > 0),
  fulfilled_minor INTEGER NOT NULL DEFAULT 0 CHECK (fulfilled_minor >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','fulfilled','paused')),
  sort_order INTEGER NOT NULL DEFAULT 10,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fee_muafi_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  student_id TEXT NOT NULL REFERENCES students_enrollment(id),
  guardian_user_id TEXT REFERENCES users_staff_profiles(id),
  requested_waiver_pct INTEGER NOT NULL CHECK (requested_waiver_pct BETWEEN 10 AND 100),
  reason_private TEXT NOT NULL,
  funding_source TEXT DEFAULT NULL CHECK (
    funding_source IS NULL OR funding_source IN ('zakat_tamleek','lillah_waiver')
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  reviewed_by TEXT REFERENCES users_staff_profiles(id),
  review_note TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_trail (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'mqws-blr-01' REFERENCES tenants_branches(id),
  actor_user_id TEXT REFERENCES users_staff_profiles(id),
  actor_role TEXT NOT NULL DEFAULT 'system',
  action_code TEXT NOT NULL,
  target_entity TEXT DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- PRACTICAL INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users_staff_profiles (tenant_id, role_code, is_active);
CREATE INDEX IF NOT EXISTS idx_students_tenant_status_track ON students_enrollment (tenant_id, status, program_track);
CREATE INDEX IF NOT EXISTS idx_students_ustad ON students_enrollment (tenant_id, assigned_ustad_id);
CREATE INDEX IF NOT EXISTS idx_guardians_student ON guardians_contacts (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_guardians_user ON guardians_contacts (tenant_id, guardian_user_id);
CREATE INDEX IF NOT EXISTS idx_waitlist_tenant_stage ON admissions_waitlist (tenant_id, stage_status);
CREATE INDEX IF NOT EXISTS idx_purdah_tenant_role ON purdah_access_views (tenant_id, viewer_role, target_table);

CREATE INDEX IF NOT EXISTS idx_hifz_logs_student_date ON hifz_daily_logs (tenant_id, student_id, log_date);
CREATE INDEX IF NOT EXISTS idx_hifz_logs_date ON hifz_daily_logs (tenant_id, log_date);
CREATE INDEX IF NOT EXISTS idx_hifz_logs_status_notify ON hifz_daily_logs (tenant_id, log_status, notify_after_utc);
CREATE INDEX IF NOT EXISTS idx_mushaf_mistakes_student ON hifz_mushaf_mistakes (tenant_id, student_id, is_resolved);
CREATE INDEX IF NOT EXISTS idx_fsrs_due ON hifz_fsrs_memory (tenant_id, next_due_date);
CREATE INDEX IF NOT EXISTS idx_fsrs_student_due ON hifz_fsrs_memory (tenant_id, student_id, next_due_date);
CREATE INDEX IF NOT EXISTS idx_qaida_student ON qaida_noorani_progress (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_darse_tenant_phase2 ON darse_nizami_books (tenant_id, is_phase2, darjah_level);
CREATE INDEX IF NOT EXISTS idx_saami_student ON hifz_saami_quizzes (tenant_id, student_id, conducted_at);

CREATE INDEX IF NOT EXISTS idx_attendance_date_session ON attendance_sessions (tenant_id, attendance_date, session_code);
CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON attendance_sessions (tenant_id, student_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_timetable_room ON timetable_slots (tenant_id, weekday_num, room_code, start_min);
CREATE INDEX IF NOT EXISTS idx_timetable_ustad ON timetable_slots (tenant_id, weekday_num, ustad_id, start_min);
CREATE INDEX IF NOT EXISTS idx_exams_student ON exams_blind_grading (tenant_id, student_id, exam_mode);
CREATE INDEX IF NOT EXISTS idx_sanads_serial ON sanads_certificates (serial_no);
CREATE INDEX IF NOT EXISTS idx_sanads_student ON sanads_certificates (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_kutub_student ON kutub_khana_books (tenant_id, issued_to_student_id);
CREATE INDEX IF NOT EXISTS idx_rollover_tenant ON academic_year_rollover (tenant_id, from_hijri_year);

CREATE INDEX IF NOT EXISTS idx_invoices_student_status ON fee_invoices_ledgers (tenant_id, student_id, payment_status);
CREATE INDEX IF NOT EXISTS idx_zakat_tenant_dir ON zakat_tamleek_firewall (tenant_id, entry_direction, recorded_at);
CREATE INDEX IF NOT EXISTS idx_zakat_beneficiary ON zakat_tamleek_firewall (tenant_id, beneficiary_student_id);
CREATE INDEX IF NOT EXISTS idx_sadaqah_tenant_bank ON sadaqah_waqf_funds (tenant_id, bank_bucket, fund_bucket);
CREATE INDEX IF NOT EXISTS idx_safeer_tenant_status ON safeer_collections (tenant_id, deposited_status);
CREATE INDEX IF NOT EXISTS idx_canteen_student ON canteen_prepaid_wallets (tenant_id, student_id, created_at);

CREATE INDEX IF NOT EXISTS idx_hostel_presence ON hostel_rooms_muster (tenant_id, presence_state, room_code);
CREATE INDEX IF NOT EXISTS idx_hostel_otp ON hostel_rooms_muster (tenant_id, active_otp_code);
CREATE INDEX IF NOT EXISTS idx_sickbay_student ON sickbay_medical_logs (tenant_id, student_id, visited_at);
CREATE INDEX IF NOT EXISTS idx_matbakh_date ON matbakh_kitchen_stock (tenant_id, meal_date, meal_slot);

CREATE INDEX IF NOT EXISTS idx_alerts_tenant_sev ON safeguarding_ews_alerts (tenant_id, severity_band, resolved_at);
CREATE INDEX IF NOT EXISTS idx_alerts_student ON safeguarding_ews_alerts (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_outbox_delivery ON sync_whatsapp_outbox (tenant_id, delivery_state, send_after_utc);
CREATE INDEX IF NOT EXISTS idx_outbox_student ON sync_whatsapp_outbox (tenant_id, student_id);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON auth_sessions (tenant_id, user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_locked ON auth_login_attempts (locked_until);
CREATE INDEX IF NOT EXISTS idx_needs_tenant_status ON campus_needs_board (tenant_id, status, sort_order);
CREATE INDEX IF NOT EXISTS idx_muafi_tenant_status ON fee_muafi_requests (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON audit_trail (tenant_id, created_at);
