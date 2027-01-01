-- ============================================================================
-- Madrasa Markazul Quran Was Sunnah (Sulibele, Hoskote, Bengaluru 562129)
-- Migration 0002: Idempotent Authentic Seed Data (34 Active + 5 Alumni)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. Tenant / Branch Profile
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO tenants_branches (
  id, branch_code, name_en, name_ur, address_en, address_ur,
  founded_year, hijri_offset_days, academic_calendar,
  official_whatsapp, secondary_whatsapp, email,
  patron_en, patron_ur, jamaat_times_json, tier_plan, phase2_flags_json
) VALUES (
  'mqws-blr-01',
  'MQWS-BLR-01',
  'Madrasa Markazul Quran Was Sunnah',
  'مدرسہ مرکزالقرآن والسنہ',
  'Khanqah Darul Ehsan, Quba Colony, Giddappanahalli, Sulibele, Taluka Hoskote, Bengaluru 562129, Karnataka',
  'خانقاہ دارالاحسان، قبا کالونی، گڈاپنہ ہلی، سولی بیلے، تعلقہ ہوسکوٹہ، بنگلور ۵۶۲۱۲۹',
  2013,
  0,
  '10 Shawwal - 18 Ramadan',
  '+917760490593',
  '+917666341815',
  'markazqws@gmail.com',
  'Hazrat Maulana Syed Muhammad Talha Sahab Qasmi Naqshbandi Mujaddidi (D.B.)',
  'حضرت مولانا سید محمد طلحہ صاحب قاسمی نقشبندی مجددی دامت برکاتہم',
  '{"fajr":"05:15","zuhr":"13:15","asr":"17:05","maghrib":"18:42","isha":"20:15","jummah":"13:30","timezone":"Asia/Kolkata"}',
  'residential_phase1_phase2_ready',
  '{"alimiyyat_8yr":false,"ifta_course":false,"computer_lab":false,"science_lab":false,"banaat_wing":false}'
);

-- ----------------------------------------------------------------------------
-- 2. Staff & Parent Accounts (11 accounts, default PIN 1447 -> sha256('mqws-pin-v1:1447'))
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO users_staff_profiles (
  id, tenant_id, staff_code, full_name_en, full_name_ur, title_en,
  role_code, allowed_roles_json, gender_wing, phone_e164, email,
  pin_sha256, auto_mute_enabled, is_active
) VALUES
  ('usr-mufti-faisal', 'mqws-blr-01', 'STF-001',
   'Mufti Abu Hurairah Faisal Sahab', 'مفتی ابو ہریرہ فیصل صاحب',
   'Shariah & Academic Lead (Mohtamim)',
   'shariah_lead', '["shariah_lead","ustad_hifz","senior_reviewing_ustad","parent"]',
   'shared_admin', '+917760490593', 'markazqws@gmail.com',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-haji-yusuf', 'mqws-blr-01', 'STF-002',
   'Haji Yusuf Sahab', 'حاجی یوسف صاحب',
   'Finance & Administration Lead',
   'finance_admin', '["finance_admin","shariah_lead"]',
   'shared_admin', '+917666341815', 'finance@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-mufti-suhaib', 'mqws-blr-01', 'STF-003',
   'Mufti Muhammad Suhaib Sahab', 'مفتی محمد صہیب صاحب',
   'Campus Needs & Residential Welfare Lead',
   'campus_needs_lead', '["campus_needs_lead","caretaker","watchman_24x7"]',
   'shared_admin', '+919900112203', 'campus@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-maulana-zubair', 'mqws-blr-01', 'STF-004',
   'Maulana Abu Abdullah Zubair Ahmad Sahab', 'مولانا ابو عبداللہ زبیر احمد صاحب',
   'Senior Ustad-e-Hifz',
   'ustad_hifz', '["ustad_hifz","ustad_nazirah_tajweed"]',
   'baneen', '+919900112204', 'zubair@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-qari-imran', 'mqws-blr-01', 'STF-005',
   'Qari Muhammad Imran Sahab', 'قاری محمد عمران صاحب',
   'Ustad-e-Nazirah, Noorani Qaida & Tajweed',
   'ustad_nazirah_tajweed', '["ustad_nazirah_tajweed","ustad_hifz"]',
   'baneen', '+919900112205', 'imran.qari@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-shahbaz', 'mqws-blr-01', 'STF-006',
   'Janab Shahbaz Bhai', 'جناب شہباز بھائی',
   'N.I.O.S. Academic Teacher (Class 1-10)',
   'ustad_nios', '["ustad_nios"]',
   'baneen', '+919900112206', 'nios@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-senior-reviewer', 'mqws-blr-01', 'STF-007',
   'Hazrat Maulana Abdul Basit Sahab (Advisor / Senior Reviewing Ustad)', 'حضرت مولانا عبدالباسط صاحب',
   'Advisor & Senior Reviewing Ustad',
   'senior_reviewing_ustad', '["senior_reviewing_ustad","ustad_hifz"]',
   'baneen', '+919900112207', 'advisor@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-medical-ustad', 'mqws-blr-01', 'STF-008',
   'Maulana Salman Nadwi (Medical-Duty Ustad)', 'مولانا سلمان ندوی صاحب',
   'Medical-Duty Ustad & Clinic Escort',
   'medical_duty_ustad', '["medical_duty_ustad","caretaker"]',
   'baneen', '+919900112208', 'medical@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-caretaker', 'mqws-blr-01', 'STF-009',
   'Hafiz Nadeem (Darul Iqamah Caretaker)', 'حافظ ندیم',
   'Darul Iqamah Caretaker & Laundry Supervisor',
   'caretaker', '["caretaker"]',
   'baneen', '+919900112209', 'hostel@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-watchman', 'mqws-blr-01', 'STF-010',
   'Janab Kareemullah (24/7 Main Gate Watchman)', 'جناب کریم اللہ',
   '24/7 Main Gate Security & CCTV Operator',
   'watchman_24x7', '["watchman_24x7"]',
   'baneen', '+919900112210', 'gate@markazqws.org',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1),

  ('usr-parent-imran', 'mqws-blr-01', 'PAR-001',
   'Haji Imran Khan (Father of Bilal & Umar)', 'حاجی عمران خان',
   'Parent / Guardian (Wali)',
   'parent', '["parent"]',
   'baneen', '+919845112233', 'imran.parent@example.com',
   'f339bf9fa9ae4fe636778ebefaea1710ea41eeba847f2d6de9419037d0ed0d07', 1, 1);

-- ----------------------------------------------------------------------------
-- 3. Students Enrollment: 34 Active (14 Hifz, 13 Nazirah/Qaida, 7 Tajweed) + 5 Alumni
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO students_enrollment (
  id, tenant_id, gr_number, full_name_en, full_name_ur, dob, gender_wing,
  is_sayyid_hashimi, nfc_qr_uid, program_track, nios_class,
  current_para, memorized_paras, current_surah, current_ayah,
  assigned_ustad_id, blood_group, allergy_notes, status, graduation_year
) VALUES
  -- 14 Hifz Residential Students
  ('stu-h01', 'mqws-blr-01', 'GR-1444-001', 'Bilal Ahmad Qasmi', 'بلال احمد قاسمی', '2013-05-14', 'baneen', 0, 'QR-MQWS-H01', 'hifz', 7, 29, 28, 'Al-Mulk (67)', 16, 'usr-maulana-zubair', 'B+', 'None', 'active', NULL),
  ('stu-h02', 'mqws-blr-01', 'GR-1444-002', 'Abdullah Siddiqui', 'عبداللہ صدیقی', '2012-09-21', 'baneen', 0, 'QR-MQWS-H02', 'hifz', 8, 24, 23, 'Az-Zumar (39)', 32, 'usr-maulana-zubair', 'O+', 'None', 'active', NULL),
  ('stu-h03', 'mqws-blr-01', 'GR-1444-003', 'Anas Rahman', 'انس رحمان', '2014-01-11', 'baneen', 0, 'QR-MQWS-H03', 'hifz', 6, 18, 17, 'Al-Muminun (23)', 14, 'usr-maulana-zubair', 'A+', 'Mild peanut sensitivity', 'active', NULL),
  ('stu-h04', 'mqws-blr-01', 'GR-1444-004', 'Syed Hamza Hussaini', 'سید حمزہ حسینی', '2013-03-19', 'baneen', 1, 'QR-MQWS-H04', 'hifz', 7, 21, 20, 'Al-Ankabut (29)', 45, 'usr-maulana-zubair', 'B+', 'None', 'active', NULL),
  ('stu-h05', 'mqws-blr-01', 'GR-1444-005', 'Muhammad Huzaifa', 'محمد حذیفہ', '2014-06-08', 'baneen', 0, 'QR-MQWS-H05', 'hifz', 6, 15, 14, 'Al-Isra (17)', 23, 'usr-maulana-zubair', 'AB+', 'Dust allergy (mild)', 'active', NULL),
  ('stu-h06', 'mqws-blr-01', 'GR-1445-006', 'Zaid bin Tariq', 'زید بن طارق', '2015-02-17', 'baneen', 0, 'QR-MQWS-H06', 'hifz', 5, 12, 11, 'Hud (11)', 41, 'usr-maulana-zubair', 'O+', 'None', 'active', NULL),
  ('stu-h07', 'mqws-blr-01', 'GR-1445-007', 'Talha Mansoor', 'طلحہ منصور', '2014-08-25', 'baneen', 0, 'QR-MQWS-H07', 'hifz', 6, 10, 9, 'Al-Anfal (8)', 60, 'usr-maulana-zubair', 'A+', 'None', 'active', NULL),
  ('stu-h08', 'mqws-blr-01', 'GR-1445-008', 'Saad Farooqui', 'سعد فاروقی', '2015-04-03', 'baneen', 0, 'QR-MQWS-H08', 'hifz', 5, 8, 7, 'Al-Anam (6)', 111, 'usr-maulana-zubair', 'B-', 'None', 'active', NULL),
  ('stu-h09', 'mqws-blr-01', 'GR-1445-009', 'Muaz Ismail', 'معاذ اسماعیل', '2012-11-30', 'baneen', 0, 'QR-MQWS-H09', 'hifz', 8, 26, 25, 'Al-Ahqaf (46)', 15, 'usr-mufti-faisal', 'O+', 'None', 'active', NULL),
  ('stu-h10', 'mqws-blr-01', 'GR-1445-010', 'Ibrahim Khan', 'ابراہیم خان', '2013-07-12', 'baneen', 0, 'QR-MQWS-H10', 'hifz', 7, 19, 18, 'Al-Furqan (25)', 63, 'usr-maulana-zubair', 'B+', 'None', 'active', NULL),
  ('stu-h11', 'mqws-blr-01', 'GR-1446-011', 'Salman Qureshi', 'سلمان قریشی', '2015-09-10', 'baneen', 0, 'QR-MQWS-H11', 'hifz', 5, 6, 5, 'An-Nisa (4)', 148, 'usr-maulana-zubair', 'A+', 'None', 'active', NULL),
  ('stu-h12', 'mqws-blr-01', 'GR-1446-012', 'Rayyan Shaikh', 'ریان شیخ', '2016-01-22', 'baneen', 0, 'QR-MQWS-H12', 'hifz', 4, 4, 3, 'Aal-e-Imran (3)', 92, 'usr-maulana-zubair', 'O-', 'None', 'active', NULL),
  ('stu-h13', 'mqws-blr-01', 'GR-1446-013', 'Yusuf Patel', 'یوسف پٹیل', '2014-03-04', 'baneen', 0, 'QR-MQWS-H13', 'hifz', 6, 14, 13, 'Al-Hijr (15)', 9, 'usr-maulana-zubair', 'B+', 'None', 'active', NULL),
  ('stu-h14', 'mqws-blr-01', 'GR-1446-014', 'Abdur Rahman Nadwi', 'عبدالرحمٰن ندوی', '2011-12-09', 'baneen', 0, 'QR-MQWS-H14', 'hifz', 9, 27, 26, 'Adh-Dhariyat (51)', 56, 'usr-mufti-faisal', 'A+', 'None', 'active', NULL),

  -- 13 Nazirah & Noorani Qaida Residential Students
  ('stu-n01', 'mqws-blr-01', 'GR-1446-015', 'Umar Ahmad Qasmi', 'عمر احمد قاسمی', '2016-04-18', 'baneen', 0, 'QR-MQWS-N01', 'nazirah_qaida', 4, 1, 0, 'Noorani Qaida Takhti 11', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-n02', 'mqws-blr-01', 'GR-1446-016', 'Ayaan Mirza', 'ایان مرزا', '2017-02-09', 'baneen', 0, 'QR-MQWS-N02', 'nazirah_qaida', 3, 1, 0, 'Noorani Qaida Takhti 8', 1, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-n03', 'mqws-blr-01', 'GR-1446-017', 'Hamza Ansari', 'حمزہ انصاری', '2016-06-15', 'baneen', 0, 'QR-MQWS-N03', 'nazirah_qaida', 4, 3, 0, 'Al-Baqarah (2)', 255, 'usr-qari-imran', 'A+', 'None', 'active', NULL),
  ('stu-n04', 'mqws-blr-01', 'GR-1446-018', 'Faizan Baig', 'فیضان بیگ', '2015-05-27', 'baneen', 0, 'QR-MQWS-N04', 'nazirah_qaida', 5, 7, 0, 'Al-Maidah (5)', 82, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-n05', 'mqws-blr-01', 'GR-1446-019', 'Arhaan Pasha', 'ارحان پاشا', '2017-07-01', 'baneen', 0, 'QR-MQWS-N05', 'nazirah_qaida', 3, 1, 0, 'Noorani Qaida Takhti 14', 1, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-n06', 'mqws-blr-01', 'GR-1446-020', 'Syed Zaid Al-Hashimi', 'سید زید الہاشمی', '2015-10-12', 'baneen', 1, 'QR-MQWS-N06', 'nazirah_qaida', 5, 9, 0, 'Al-Araf (7)', 156, 'usr-qari-imran', 'A+', 'None', 'active', NULL),
  ('stu-n07', 'mqws-blr-01', 'GR-1446-021', 'Zubair Shariff', 'زبیر شریف', '2014-09-05', 'baneen', 0, 'QR-MQWS-N07', 'nazirah_qaida', 6, 12, 0, 'Yusuf (12)', 4, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-n08', 'mqws-blr-01', 'GR-1446-022', 'Farhan Ali', 'فرحان علی', '2018-01-19', 'baneen', 0, 'QR-MQWS-N08', 'nazirah_qaida', 2, 1, 0, 'Noorani Qaida Takhti 6', 1, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-n09', 'mqws-blr-01', 'GR-1446-023', 'Suhail Ahmed', 'سہیل احمد', '2014-12-03', 'baneen', 0, 'QR-MQWS-N09', 'nazirah_qaida', 6, 16, 0, 'Al-Kahf (18)', 10, 'usr-qari-imran', 'AB+', 'None', 'active', NULL),
  ('stu-n10', 'mqws-blr-01', 'GR-1446-024', 'Adnan Riyaz', 'عدنان ریاض', '2013-08-29', 'baneen', 0, 'QR-MQWS-N10', 'nazirah_qaida', 7, 22, 0, 'Ya-Sin (36)', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-n11', 'mqws-blr-01', 'GR-1447-025', 'Sufiyan Jamadar', 'سفیان جمعدار', '2016-03-11', 'baneen', 0, 'QR-MQWS-N11', 'nazirah_qaida', 4, 1, 0, 'Noorani Qaida Takhti 16', 1, 'usr-qari-imran', 'A+', 'None', 'active', NULL),
  ('stu-n12', 'mqws-blr-01', 'GR-1447-026', 'Maaz Kulkarni', 'معاذ کلکرنی', '2015-01-16', 'baneen', 0, 'QR-MQWS-N12', 'nazirah_qaida', 5, 5, 0, 'An-Nisa (4)', 36, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-n13', 'mqws-blr-01', 'GR-1447-027', 'Danish Mulla', 'دانش ملا', '2017-04-24', 'baneen', 0, 'QR-MQWS-N13', 'nazirah_qaida', 3, 1, 0, 'Noorani Qaida Takhti 9', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),

  -- 7 Tajweed Residential Students
  ('stu-t01', 'mqws-blr-01', 'GR-1445-028', 'Hafiz Owais Raza', 'حافظ اویس رضا', '2011-05-14', 'baneen', 0, 'QR-MQWS-T01', 'tajweed', 9, 30, 30, 'An-Naba (78)', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-t02', 'mqws-blr-01', 'GR-1445-029', 'Hafiz Rehan Usmani', 'حافظ ریحان عثمانی', '2011-08-20', 'baneen', 0, 'QR-MQWS-T02', 'tajweed', 9, 30, 30, 'Al-Fatihah (1)', 1, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-t03', 'mqws-blr-01', 'GR-1445-030', 'Irfan Mehmood', 'عرفان محمود', '2012-03-11', 'baneen', 0, 'QR-MQWS-T03', 'tajweed', 8, 29, 12, 'Al-Mulk (67)', 1, 'usr-qari-imran', 'A+', 'None', 'active', NULL),
  ('stu-t04', 'mqws-blr-01', 'GR-1446-031', 'Noman Hashim', 'نعمان ہاشم', '2012-06-19', 'baneen', 0, 'QR-MQWS-T04', 'tajweed', 8, 30, 15, 'Al-Qiyamah (75)', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),
  ('stu-t05', 'mqws-blr-01', 'GR-1446-032', 'Shadab Alam', 'شاداب عالم', '2010-11-07', 'baneen', 0, 'QR-MQWS-T05', 'tajweed', 10, 30, 30, 'Al-Muzzammil (73)', 4, 'usr-qari-imran', 'O+', 'None', 'active', NULL),
  ('stu-t06', 'mqws-blr-01', 'GR-1446-033', 'Tariq Jamil', 'طارق جمیل', '2013-02-28', 'baneen', 0, 'QR-MQWS-T06', 'tajweed', 7, 28, 10, 'Al-Hashr (59)', 21, 'usr-qari-imran', 'A-', 'None', 'active', NULL),
  ('stu-t07', 'mqws-blr-01', 'GR-1446-034', 'Waqas Ahmad', 'وقاص احمد', '2011-09-13', 'baneen', 0, 'QR-MQWS-T07', 'tajweed', 9, 30, 20, 'Al-Insan (76)', 1, 'usr-qari-imran', 'B+', 'None', 'active', NULL),

  -- 5 Alumni Archive Records (representing ~50 graduates since 2013)
  ('stu-a01', 'mqws-blr-01', 'GR-1439-A01', 'Hafiz Muhammad Anas Sulibele', 'حافظ محمد انس سولی بیلے', '2004-03-15', 'baneen', 0, 'QR-MQWS-A01', 'alumni_archive', 10, 30, 30, 'An-Nas (114)', 6, 'usr-mufti-faisal', 'O+', 'None', 'alumni', '2018'),
  ('stu-a02', 'mqws-blr-01', 'GR-1441-A02', 'Hafiz Abdul Malik Qasmi', 'حافظ عبدالمالک قاسمی', '2006-07-22', 'baneen', 0, 'QR-MQWS-A02', 'alumni_archive', 10, 30, 30, 'An-Nas (114)', 6, 'usr-mufti-faisal', 'B+', 'None', 'alumni', '2020'),
  ('stu-a03', 'mqws-blr-01', 'GR-1443-A03', 'Hafiz Zeeshan Ahmad', 'حافظ ذیشان احمد', '2008-01-10', 'baneen', 0, 'QR-MQWS-A03', 'alumni_archive', 10, 30, 30, 'An-Nas (114)', 6, 'usr-maulana-zubair', 'A+', 'None', 'alumni', '2022'),
  ('stu-a04', 'mqws-blr-01', 'GR-1445-A04', 'Hafiz Muhammad Saqib', 'حافظ محمد ثاقب', '2009-09-04', 'baneen', 0, 'QR-MQWS-A04', 'alumni_archive', 10, 30, 30, 'An-Nas (114)', 6, 'usr-maulana-zubair', 'O+', 'None', 'alumni', '2024'),
  ('stu-a05', 'mqws-blr-01', 'GR-1446-A05', 'Hafiz Luqman Hoskote', 'حافظ لقمان ہوسکوٹہ', '2010-02-18', 'baneen', 0, 'QR-MQWS-A05', 'alumni_archive', 10, 30, 30, 'An-Nas (114)', 6, 'usr-mufti-faisal', 'B+', 'None', 'alumni', '2025');

-- ----------------------------------------------------------------------------
-- 4. Guardians Contacts (Bilal + Umar linked to usr-parent-imran for Sibling Switcher)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO guardians_contacts (
  id, tenant_id, student_id, guardian_user_id, relation_type,
  full_name_en, full_name_ur, whatsapp_e164, mother_phone_masked,
  home_address, preferred_lang, mistake_alert_threshold, digest_time_local, consent_valid_until
) VALUES
  ('grd-01', 'mqws-blr-01', 'stu-h01', 'usr-parent-imran', 'father',
   'Haji Imran Khan', 'حاجی عمران خان', '+919845112233', '+9198******88',
   'Shivajinagar, Bengaluru 560051', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-02', 'mqws-blr-01', 'stu-n01', 'usr-parent-imran', 'father',
   'Haji Imran Khan', 'حاجی عمران خان', '+919845112233', '+9198******88',
   'Shivajinagar, Bengaluru 560051', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-03', 'mqws-blr-01', 'stu-h02', NULL, 'father',
   'Muhammad Yousuf Siddiqui', 'محمد یوسف صدیقی', '+919845223344', '+9197******41',
   'Hoskote Town, Bengaluru Rural 562114', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-04', 'mqws-blr-01', 'stu-h03', NULL, 'father',
   'Abdul Rahman', 'عبدالرحمٰن', '+919845334455', '+9196******29',
   'Sulibele Main Road, Hoskote 562129', 'ur', 2, '19:30', '2027-03-10'),
  ('grd-05', 'mqws-blr-01', 'stu-h04', NULL, 'father',
   'Syed Rashid Hussaini', 'سید راشد حسینی', '+919845445566', '+9195******72',
   'Frazer Town, Bengaluru 560005', 'en', 3, '20:00', '2027-03-10'),
  ('grd-06', 'mqws-blr-01', 'stu-h05', NULL, 'father',
   'Abdul Qadir', 'عبدالقادر', '+919845556677', '+9194******15',
   'Devanahalli, Bengaluru Rural 562110', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-07', 'mqws-blr-01', 'stu-n06', NULL, 'father',
   'Syed Arif Al-Hashimi', 'سید عارف الہاشمی', '+919845667788', '+9193******63',
   'RT Nagar, Bengaluru 560032', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-08', 'mqws-blr-01', 'stu-t01', NULL, 'father',
   'Muhammad Iqbal Raza', 'محمد اقبال رضا', '+919845778899', '+9191******54',
   'KR Puram, Bengaluru 560036', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-09', 'mqws-blr-01', 'stu-h09', NULL, 'father',
   'Ismail Shariff', 'اسماعیل شریف', '+919845889900', '+9190******18',
   'Kolar Town, Karnataka 563101', 'ur', 3, '19:30', '2027-03-10'),
  ('grd-10', 'mqws-blr-01', 'stu-h14', NULL, 'father',
   'Maulana Naeem Nadwi', 'مولانا نعیم ندوی', '+919845990011', '+9199******09',
   'Tannery Road, Bengaluru 560045', 'ur', 3, '19:30', '2027-03-10');

-- ----------------------------------------------------------------------------
-- 5. Admissions Waitlist (10 Shawwal 1447-1448 Inquiries)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO admissions_waitlist (
  id, tenant_id, applicant_name_en, applicant_name_ur, dob, gender_wing,
  program_track, nios_target_class, wali_name, wali_whatsapp_e164,
  otp_code, otp_verified, is_hostel_requested, allergy_health_notes,
  local_guardian_contact, target_hijri_year, entrance_score, stage_status, notes
) VALUES
  ('adm-01', 'mqws-blr-01', 'Muhammad Yahya Qasmi', 'محمد یحییٰ قاسمی', '2015-08-12', 'baneen',
   'hifz', 5, 'Muhammad Tariq', '+919880112233', '519204', 1, 1, 'No allergies',
   'Sulibele Uncle +919880998877', '1447-1448', 88, 'interview_set',
   'Completed Noorani Qaida and 3 Paras Nazirah. Interview set for 12 Shawwal.'),
  ('adm-02', 'mqws-blr-01', 'Zainul Abideen', 'زین العابدین', '2016-01-25', 'baneen',
   'nazirah_qaida', 4, 'Salman Baig', '+919880223344', '742619', 1, 1, 'Asthma inhaler standby',
   'Hoskote Relative +919880776655', '1447-1448', 79, 'waitlisted_bed',
   'Good pronunciation. Waiting for next Darul Iqamah bed allocation.'),
  ('adm-03', 'mqws-blr-01', 'Hafiz Musab Ahmad', 'حافظ مصعب احمد', '2012-10-03', 'baneen',
   'tajweed', 8, 'Iftikhar Ahmad', '+919880334455', '', 0, 1, 'None',
   'Whitefield Local Guardian +919880554433', '1447-1448', NULL, 'applied',
   'Hifz completed at local Maktab; applying for 1-year Tajweed & N.I.O.S. Class 8.');

-- ----------------------------------------------------------------------------
-- 6. Purdah Access Views (Column-Level Privacy & Gender-Wing Redaction Policy)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO purdah_access_views (
  id, tenant_id, viewer_role, viewer_wing, target_table, masked_columns_json, allow_switch_role
) VALUES
  ('prv-01', 'mqws-blr-01', 'ustad_hifz', 'baneen', 'guardians_contacts', '["mother_phone_masked","home_address"]', 1),
  ('prv-02', 'mqws-blr-01', 'ustad_nazirah_tajweed', 'baneen', 'guardians_contacts', '["mother_phone_masked","home_address"]', 1),
  ('prv-03', 'mqws-blr-01', 'ustad_nios', 'baneen', 'guardians_contacts', '["mother_phone_masked","home_address"]', 0),
  ('prv-04', 'mqws-blr-01', 'watchman_24x7', 'baneen', 'guardians_contacts', '["mother_phone_masked","home_address","whatsapp_e164"]', 0),
  ('prv-05', 'mqws-blr-01', 'caretaker', 'baneen', 'fee_muafi_requests', '["reason_private","requested_waiver_pct"]', 0),
  ('prv-06', 'mqws-blr-01', 'ustad_hifz', 'baneen', 'fee_muafi_requests', '["reason_private","requested_waiver_pct","funding_source"]', 0),
  ('prv-07', 'mqws-blr-01', 'shariah_lead', 'shared_admin', 'guardians_contacts', '["mother_phone_masked"]', 1),
  ('prv-08', 'mqws-blr-01', 'finance_admin', 'shared_admin', 'guardians_contacts', '["mother_phone_masked"]', 1);

-- ----------------------------------------------------------------------------
-- 7. Campus Needs Board (Booklet Page 8 Authentic Needs)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO campus_needs_board (
  id, tenant_id, title_en, title_ur, description_en, description_ur,
  category, allowed_fund_head, target_minor, fulfilled_minor, status, sort_order
) VALUES
  ('need-projector', 'mqws-blr-01',
   'Classroom Projector (N.I.O.S. & Tajweed Visuals)',
   'کلاس روم پروجیکٹر (این آئی او ایس اور تجوید کی تعلیم)',
   'HD classroom projector and screen for N.I.O.S. Science/Math lessons and Makharij visual diagrams. Lillah fund only (non-Tamleek equipment).',
   'این آئی او ایس سائنس، ریاضی اور مخارجِ حروف کی تصویری تعلیم کے لیے کلاس روم پروجیکٹر۔ صرف للہ فنڈ سے قابلِ ادائیگی۔',
   'equipment', 'lillah_only', 4500000, 1800000, 'open', 10),

  ('need-printer', 'mqws-blr-01',
   'Duplex Printing Machine (Worksheets & Exam Papers)',
   'ڈوپلیکس پرنٹنگ مشین (امتحانی پرچے اور ورک شیٹس)',
   'Reliable monochrome duplex printer for monthly general review papers, N.I.O.S. practice sheets, and parent circulars. Lillah fund only.',
   'ماہانہ جائزہ امتحانات، این آئی او ایس ورک شیٹس اور سرپرست نوٹس کی طباعت کے لیے پرنٹنگ مشین۔ صرف للہ فنڈ۔',
   'equipment', 'lillah_only', 3800000, 1500000, 'open', 20),

  ('need-library', 'mqws-blr-01',
   'Urdu & English Library Books (Kutub Khana)',
   'اردو اور انگریزی کتب خانہ کی کتابیں',
   'Curated Islamic history, Seerah, Tajweed manuals, and N.I.O.S. Class 1-10 reference books for residential students. Lillah fund only.',
   'رہائشی طلبہ کے مطالعہ کے لیے سیرت، تاریخ، تجوید اور این آئی او ایس کی معیاری اردو و انگریزی کتابیں۔',
   'library', 'lillah_only', 2500000, 1450000, 'open', 30),

  ('need-kafalat', 'mqws-blr-01',
   'Mustahiq Student Monthly Kafalat (3 Meals, Fruit & Boarding)',
   'مستحق طالبِ علم کی ماہانہ کفالت (تین وقت طعام، پھل اور رہائش)',
   'Sponsors boarding, 3 daily meals, evening fresh fruit, laundry, and N.I.O.S. materials for verified non-Sayyid Mustahiq students with signed Hanafi Tamleek.',
   'تصدیق شدہ مستحق (غیر سید) طلبہ کے قیام و طعام، شام کے تازہ پھل اور تعلیمی اخراجات کی کفالت تملیکِ شرعی کے ساتھ۔',
   'student_welfare', 'zakat_or_lillah', 12000000, 7200000, 'open', 40),

  ('need-phase2-labs', 'mqws-blr-01',
   'Phase 2 Future Computer & Science Lab (Waqf)',
   'فیز ۲ کمپیوٹر اور سائنس لیب (وقف فنڈ)',
   'Dedicated Waqf capital reserve for future Phase 2 Computer Lab, Science Practical Lab, and 8-year Alimiyyat expansion block.',
   'مستقبل کے فیز ۲ کمپیوٹر لیب، سائنس لیب اور درسِ نظامی شعبہ کے لیے مخصوص وقف فنڈ۔',
   'phase2_labs', 'waqf_only', 35000000, 8500000, 'open', 50);

-- ----------------------------------------------------------------------------
-- 8. Zakat Tamleek Firewall (Bank A - Strict Hanafi Tamleek & Non-Sayyid Verified)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO zakat_tamleek_firewall (
  id, tenant_id, entry_direction, beneficiary_student_id, expense_category,
  amount_minor, bank_bucket, tamleek_signed_url, deed_no, donor_label,
  receipt_no, mufti_approved_by, notes, recorded_at
) VALUES
  ('zkt-01', 'mqws-blr-01', 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare',
   5000000, 'BANK_A_ZAKAT', NULL, NULL, 'Haji Abdul Aziz (Bengaluru)',
   'MQWS-2026-ZKT-000911', 'usr-mufti-faisal',
   'Voluntary Ramadan Zakat received into Bank A segregated Zakat account.', '2026-03-14 10:15:00'),

  ('zkt-02', 'mqws-blr-01', 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare',
   3500000, 'BANK_A_ZAKAT', NULL, NULL, 'Ahl-e-Khair Family (Hoskote)',
   'MQWS-2026-ZKT-000914', 'usr-mufti-faisal',
   'Voluntary Zakat for verified Mustahiq residential Hifz boarders.', '2026-03-22 14:30:00'),

  ('zkt-03', 'mqws-blr-01', 'voluntary_zakat_receipt', NULL, 'mustahiq_student_welfare',
   2500000, 'BANK_A_ZAKAT', NULL, NULL, 'Anonymous Well-Wisher (Sulibele)',
   'MQWS-2026-ZKT-000919', 'usr-mufti-faisal',
   'Zakat al-Mal deposited in Bank A for Mustahiq Tamleek Kafalat.', '2026-04-02 11:00:00'),

  ('zkt-04', 'mqws-blr-01', 'tamleek_disbursement', 'stu-h02', 'mustahiq_student_welfare',
   1800000, 'BANK_A_ZAKAT', 'https://archive.mqws.org/tamleek/TMLK-1447-001.pdf', 'TMLK-1447-001',
   'Bank A Zakat Pool', 'DISB-ZKT-1447-001', 'usr-mufti-faisal',
   'Signed Hanafi Tamleek ownership transfer to verified non-Sayyid Mustahiq student Abdullah Siddiqui (wali consent on file).', '2026-04-05 16:00:00'),

  ('zkt-05', 'mqws-blr-01', 'tamleek_disbursement', 'stu-h05', 'mustahiq_student_welfare',
   1800000, 'BANK_A_ZAKAT', 'https://archive.mqws.org/tamleek/TMLK-1447-002.pdf', 'TMLK-1447-002',
   'Bank A Zakat Pool', 'DISB-ZKT-1447-002', 'usr-mufti-faisal',
   'Signed Hanafi Tamleek ownership transfer to verified non-Sayyid Mustahiq student Muhammad Huzaifa for boarding and meals.', '2026-04-06 16:20:00');

-- ----------------------------------------------------------------------------
-- 9. Sadaqah, Lillah (Bank B) & Waqf (Bank C) Funds
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO sadaqah_waqf_funds (
  id, tenant_id, fund_bucket, bank_bucket, need_item_id, donor_name,
  donor_whatsapp, is_anonymous, bank_utr_ref, amount_minor, receipt_no, notes, recorded_at
) VALUES
  ('sad-01', 'mqws-blr-01', 'lillah_general', 'BANK_B_LILLAH', NULL, 'Janab Mohammed Rafiq',
   '+919845001122', 0, 'UTR609218445101', 1500000, 'MQWS-2026-LIL-001428',
   'General Lillah support for utilities, teacher honorarium, and campus upkeep.', '2026-04-01 09:45:00'),

  ('sad-02', 'mqws-blr-01', 'needs_board_item', 'BANK_B_LILLAH', 'need-projector', 'Ahl-e-Khair (Anonymous)',
   '+919845002233', 1, 'UTR609319220145', 1800000, 'MQWS-2026-LIL-001431',
   'Contribution toward Classroom Projector (Lillah only).', '2026-04-03 12:10:00'),

  ('sad-03', 'mqws-blr-01', 'needs_board_item', 'BANK_B_LILLAH', 'need-printer', 'Bengaluru Alumni Group',
   '+919845003344', 0, 'UTR609412889021', 1500000, 'MQWS-2026-LIL-001435',
   'Partial funding for Duplex Printing Machine for exams and worksheets.', '2026-04-04 15:20:00'),

  ('sad-04', 'mqws-blr-01', 'matbakh_3meals_fruit', 'BANK_B_LILLAH', NULL, 'Haji Shakeel Ahmed',
   '+919845004455', 0, 'UTR609511447788', 2200000, 'MQWS-2026-LIL-001440',
   'Monthly Matbakh Lillah contribution for 3 meals, evening fruit, and Friday Biryani.', '2026-04-07 11:30:00'),

  ('sad-05', 'mqws-blr-01', 'medical_vehicle_upkeep', 'BANK_B_LILLAH', NULL, 'Ahl-e-Khair (Anonymous)',
   '', 1, 'UTR609610223399', 950000, 'MQWS-2026-LIL-001444',
   'Lillah fuel and servicing support for Madrasa medical-escort vehicle.', '2026-04-09 17:00:00'),

  ('sad-06', 'mqws-blr-01', 'waqf_phase2_labs', 'BANK_C_WAQF', 'need-phase2-labs', 'Sulibele Waqf Trust Supporters',
   '+919845005566', 0, 'UTR609710881122', 8500000, 'MQWS-2026-WQF-000201',
   'Dedicated Bank C Waqf reserve for future Phase 2 Computer & Science Labs.', '2026-04-10 13:40:00');

-- ----------------------------------------------------------------------------
-- 10. Safeer / Office Voluntary Collections
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO safeer_collections (
  id, tenant_id, safeer_id, donor_name, donor_phone_e164, fund_type,
  amount_minor, receipt_no, gps_city_stamp, deposited_status, verified_by, recorded_at
) VALUES
  ('saf-01', 'mqws-blr-01', 'usr-mufti-suhaib', 'Janab Abdul Karim (Sulibele)', '+919844112233', 'lillah',
   1000000, 'MQWS-OFF-1447-041', '13.1297,77.7955 (Sulibele Campus Office)', 'verified_at_treasury', 'usr-haji-yusuf', '2026-04-08 11:20:00'),
  ('saf-02', 'mqws-blr-01', 'usr-mufti-suhaib', 'Well-Wisher (Hoskote Masjid)', '+919844223344', 'needs_board_item',
   500000, 'MQWS-OFF-1447-042', '13.0707,77.7981 (Hoskote)', 'office_custody', NULL, '2026-04-12 14:10:00');

-- ----------------------------------------------------------------------------
-- 11. Fee Invoices & Canteen Prepaid Wallets & Confidential Muafi Request
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO fee_invoices_ledgers (
  id, tenant_id, invoice_no, student_id, billing_month, title_en,
  amount_minor, paid_minor, payment_status, payment_mode, bank_ref_matched, receipt_serial
) VALUES
  ('inv-01', 'mqws-blr-01', 'INV-1447-04-H01', 'stu-h01', '2026-04', 'Monthly Boarding, Meals & N.I.O.S. Support', 350000, 350000, 'paid', 'upi', 'UPI6098123401', 'MQWS-FEE-1447-0101'),
  ('inv-02', 'mqws-blr-01', 'INV-1447-04-N01', 'stu-n01', '2026-04', 'Monthly Boarding, Meals & N.I.O.S. Support', 350000, 0, 'sent', 'upi', NULL, NULL),
  ('inv-03', 'mqws-blr-01', 'INV-1447-04-H02', 'stu-h02', '2026-04', 'Monthly Boarding (Mustahiq Tamleek Scholarship)', 350000, 350000, 'waived_scholarship', 'zakat_tamleek', 'TMLK-1447-001', 'MQWS-SCH-1447-0002'),
  ('inv-04', 'mqws-blr-01', 'INV-1447-04-H03', 'stu-h03', '2026-04', 'Monthly Boarding, Meals & N.I.O.S. Support', 350000, 175000, 'partial', 'upi', 'UPI6099221104', 'MQWS-FEE-1447-0104'),
  ('inv-05', 'mqws-blr-01', 'INV-1447-04-H04', 'stu-h04', '2026-04', 'Monthly Boarding, Meals & N.I.O.S. Support', 350000, 350000, 'paid', 'bank_transfer', 'NEFT6098442290', 'MQWS-FEE-1447-0105'),
  ('inv-06', 'mqws-blr-01', 'INV-1447-04-H05', 'stu-h05', '2026-04', 'Monthly Boarding (Mustahiq Tamleek Scholarship)', 350000, 350000, 'waived_scholarship', 'zakat_tamleek', 'TMLK-1447-002', 'MQWS-SCH-1447-0005');

INSERT OR IGNORE INTO canteen_prepaid_wallets (
  id, tenant_id, student_id, txn_type, item_note, amount_minor, running_balance_minor, weekly_cap_minor, logged_by, created_at
) VALUES
  ('wal-01', 'mqws-blr-01', 'stu-h01', 'parent_topup', 'Monthly pocket wallet top-up by Haji Imran Khan', 50000, 50000, 10000, 'usr-haji-yusuf', '2026-04-01 10:00:00'),
  ('wal-02', 'mqws-blr-01', 'stu-h01', 'stationery_debit', 'N.I.O.S. notebooks, gel pens and miswak', -16000, 34000, 10000, 'usr-caretaker', '2026-04-08 16:30:00'),
  ('wal-03', 'mqws-blr-01', 'stu-n01', 'parent_topup', 'Monthly pocket wallet top-up by Haji Imran Khan', 30000, 30000, 10000, 'usr-haji-yusuf', '2026-04-01 10:05:00'),
  ('wal-04', 'mqws-blr-01', 'stu-n01', 'stationery_debit', 'Noorani Qaida cover and slate chalk', -8000, 22000, 10000, 'usr-caretaker', '2026-04-09 16:15:00'),
  ('wal-05', 'mqws-blr-01', 'stu-h04', 'parent_topup', 'Stationery and excursion allowance', 40000, 40000, 10000, 'usr-haji-yusuf', '2026-04-02 11:00:00');

INSERT OR IGNORE INTO fee_muafi_requests (
  id, tenant_id, student_id, guardian_user_id, requested_waiver_pct,
  reason_private, funding_source, status, reviewed_by, review_note
) VALUES
  ('muafi-01', 'mqws-blr-01', 'stu-h03', NULL, 50,
   'Father recovering from medical surgery in Hoskote; kindly requesting confidential 50% boarding fee relief for 3 months.',
   NULL, 'pending', NULL, '');

-- ----------------------------------------------------------------------------
-- 12. Darul Iqamah Hostel Muster (ALL 34 Active Students across R01-R04)
--     33 in_hostel + 1 approved_home_leave_otp (OTP 482916 for Watchman Gate check)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO hostel_rooms_muster (
  id, tenant_id, student_id, room_code, bed_code, bedding_status,
  presence_state, active_otp_code, active_pickup_person, leave_return_due
) VALUES
  -- Room R01 (9 Hifz students)
  ('hst-01', 'mqws-blr-01', 'stu-h01', 'R01', 'R01-B01', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-02', 'mqws-blr-01', 'stu-h02', 'R01', 'R01-B02', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-03', 'mqws-blr-01', 'stu-h03', 'R01', 'R01-B03', 'clean_issued', 'approved_home_leave_otp', '482916', 'Abdul Rahman (Father)', '2026-04-20 18:00:00'),
  ('hst-04', 'mqws-blr-01', 'stu-h04', 'R01', 'R01-B04', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-05', 'mqws-blr-01', 'stu-h05', 'R01', 'R01-B05', 'laundry_in_progress', 'in_hostel', NULL, NULL, NULL),
  ('hst-06', 'mqws-blr-01', 'stu-h06', 'R01', 'R01-B06', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-07', 'mqws-blr-01', 'stu-h07', 'R01', 'R01-B07', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-08', 'mqws-blr-01', 'stu-h08', 'R01', 'R01-B08', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-09', 'mqws-blr-01', 'stu-h09', 'R01', 'R01-B09', 'clean_issued', 'in_hostel', NULL, NULL, NULL),

  -- Room R02 (5 Hifz + 4 Tajweed students)
  ('hst-10', 'mqws-blr-01', 'stu-h10', 'R02', 'R02-B01', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-11', 'mqws-blr-01', 'stu-h11', 'R02', 'R02-B02', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-12', 'mqws-blr-01', 'stu-h12', 'R02', 'R02-B03', 'needs_wash', 'in_hostel', NULL, NULL, NULL),
  ('hst-13', 'mqws-blr-01', 'stu-h13', 'R02', 'R02-B04', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-14', 'mqws-blr-01', 'stu-h14', 'R02', 'R02-B05', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-15', 'mqws-blr-01', 'stu-t01', 'R02', 'R02-B06', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-16', 'mqws-blr-01', 'stu-t02', 'R02', 'R02-B07', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-17', 'mqws-blr-01', 'stu-t03', 'R02', 'R02-B08', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-18', 'mqws-blr-01', 'stu-t04', 'R02', 'R02-B09', 'clean_issued', 'in_hostel', NULL, NULL, NULL),

  -- Room R03 (3 Tajweed + 5 Nazirah/Qaida students)
  ('hst-19', 'mqws-blr-01', 'stu-t05', 'R03', 'R03-B01', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-20', 'mqws-blr-01', 'stu-t06', 'R03', 'R03-B02', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-21', 'mqws-blr-01', 'stu-t07', 'R03', 'R03-B03', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-22', 'mqws-blr-01', 'stu-n01', 'R03', 'R03-B04', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-23', 'mqws-blr-01', 'stu-n02', 'R03', 'R03-B05', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-24', 'mqws-blr-01', 'stu-n03', 'R03', 'R03-B06', 'laundry_in_progress', 'in_hostel', NULL, NULL, NULL),
  ('hst-25', 'mqws-blr-01', 'stu-n04', 'R03', 'R03-B07', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-26', 'mqws-blr-01', 'stu-n05', 'R03', 'R03-B08', 'clean_issued', 'in_hostel', NULL, NULL, NULL),

  -- Room R04 (8 Nazirah/Qaida students)
  ('hst-27', 'mqws-blr-01', 'stu-n06', 'R04', 'R04-B01', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-28', 'mqws-blr-01', 'stu-n07', 'R04', 'R04-B02', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-29', 'mqws-blr-01', 'stu-n08', 'R04', 'R04-B03', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-30', 'mqws-blr-01', 'stu-n09', 'R04', 'R04-B04', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-31', 'mqws-blr-01', 'stu-n10', 'R04', 'R04-B05', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-32', 'mqws-blr-01', 'stu-n11', 'R04', 'R04-B06', 'clean_issued', 'in_hostel', NULL, NULL, NULL),
  ('hst-33', 'mqws-blr-01', 'stu-n12', 'R04', 'R04-B07', 'needs_wash', 'in_hostel', NULL, NULL, NULL),
  ('hst-34', 'mqws-blr-01', 'stu-n13', 'R04', 'R04-B08', 'clean_issued', 'in_hostel', NULL, NULL, NULL);

-- ----------------------------------------------------------------------------
-- 13. Matbakh Kitchen Stock (3 Meals + Evening Fresh Fruit + Weekly Friday Biryani)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO matbakh_kitchen_stock (
  id, tenant_id, meal_date, meal_slot, item_name_en, item_name_ur,
  txn_kind, quantity_kg_l, students_fed_count, staff_guest_count, fund_source
) VALUES
  ('mtb-01', 'mqws-blr-01', date('now'), 'breakfast', 'Idli, Sambar, Boiled Eggs & Milk Tea', 'اڈلی، سامبر، ابلے انڈے اور چائے', 'daily_3meals_fruit_issue', 14.5, 34, 8, 'matbakh_lillah'),
  ('mtb-02', 'mqws-blr-01', date('now'), 'lunch', 'Steamed Sona Masoori Rice, Masoor Dal & Mixed Sabzi', 'سونا مسوری چاول، مسور دال اور سبزی', 'daily_3meals_fruit_issue', 18.0, 34, 8, 'matbakh_lillah'),
  ('mtb-03', 'mqws-blr-01', date('now'), 'evening_fruit', 'Fresh Seasonal Bananas, Apples & Dates', 'تازہ کیلے، سیب اور کھجور', 'daily_3meals_fruit_issue', 9.5, 34, 8, 'matbakh_lillah'),
  ('mtb-04', 'mqws-blr-01', date('now'), 'dinner', 'Wheat Chapati, Chicken Curry & Salad', 'روٹی، چکن سالن اور سلاد', 'daily_3meals_fruit_issue', 16.0, 34, 8, 'matbakh_lillah'),
  ('mtb-05', 'mqws-blr-01', date('now', '-2 days'), 'weekly_biryani', 'Friday Special Hyderabadi Chicken Biryani & Raita', 'جمعہ اسپیشل حیدرآبادی بریانی اور رائتہ', 'weekly_biryani_issue', 24.0, 34, 10, 'matbakh_lillah'),
  ('mtb-06', 'mqws-blr-01', date('now', '-1 days'), 'all_3_meals_and_fruit', 'Sona Masoori Rice 50kg & Toor Dal 15kg Restock', 'سونا مسوری چاول ۵۰ کلو اور تور دال ۱۵ کلو', 'purchase_in', 65.0, 34, 8, 'matbakh_lillah');

-- ----------------------------------------------------------------------------
-- 14. Sickbay & Medical-Duty Logs (Madrasa Vehicle Clinic Trip + First Aid)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO sickbay_medical_logs (
  id, tenant_id, student_id, medical_ustad_id, symptom_summary, medicine_given,
  allergy_checked, severity_level, vehicle_dispatched, clinic_name,
  vehicle_departed_at, vehicle_returned_at, parent_notified
) VALUES
  ('med-01', 'mqws-blr-01', 'stu-h05', 'usr-medical-ustad',
   'Mild seasonal fever (100.4 F) and cough since Fajr',
   'Paracetamol 500mg + warm steam inhalation prescribed by clinic doctor',
   1, 'madrasa_vehicle_clinic', 1, 'Sulibele Primary Health Clinic',
   datetime('now', '-4 hours'), datetime('now', '-2 hours'), 1),
  ('med-02', 'mqws-blr-01', 'stu-n02', 'usr-medical-ustad',
   'Minor knee scrape during Asr outdoor football session',
   'Antiseptic Savlon wash and sterile bandage applied at campus first-aid bay',
   1, 'campus_first_aid', 0, 'Campus First-Aid Bay',
   NULL, NULL, 1);

-- ----------------------------------------------------------------------------
-- 15. Hifz Daily Logs, Mushaf Word Mistakes (Hanafi Dual-Madd AlQuran Neo) & FSRS-6
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO hifz_daily_logs (
  id, tenant_id, student_id, ustad_id, log_date, program_track,
  para_no, surah_name, ayah_from, ayah_to, sabaq_lines, sabqi_pages,
  manzil_para, manzil_quarters, quality_grade, grade_label, listener_type,
  mistakes_count, notes_ur, notify_after_utc, is_backdated, log_status,
  parent_ack_at, client_mutation_id
) VALUES
  ('hlg-01', 'mqws-blr-01', 'stu-h01', 'usr-maulana-zubair', date('now'), 'hifz',
   29, 'Al-Mulk (67)', 1, 16, 15, 2.5, 27, 4, 5, 'Mumtaz', 'ustad',
   1, 'ماشاءاللہ سبق پختہ ہے، مدِ متصل پر معمولی توجہ کی ضرورت ہے۔',
   datetime('now', '-20 minutes'), 0, 'committed', datetime('now', '-5 minutes'), 'mut-seed-hlg-01'),

  ('hlg-02', 'mqws-blr-01', 'stu-h01', 'usr-maulana-zubair', date('now', '-1 days'), 'hifz',
   29, 'At-Tahrim (66)', 6, 12, 14, 2.0, 26, 4, 5, 'Mumtaz', 'ustad',
   0, 'بہترین روانی اور درست مخارج۔',
   datetime('now', '-1 days'), 0, 'committed', datetime('now', '-20 hours'), 'mut-seed-hlg-02'),

  ('hlg-03', 'mqws-blr-01', 'stu-h02', 'usr-maulana-zubair', date('now'), 'hifz',
   24, 'Az-Zumar (39)', 22, 32, 12, 2.0, 21, 3, 4, 'Jayyid Jiddan', 'ustad',
   2, 'منزل پارہ ۲۱ کا ربع آخر دوبارہ دہرانے کی ہدایت۔',
   datetime('now', '-30 minutes'), 0, 'committed', NULL, 'mut-seed-hlg-03'),

  ('hlg-04', 'mqws-blr-01', 'stu-h04', 'usr-maulana-zubair', date('now'), 'hifz',
   21, 'Al-Ankabut (29)', 35, 45, 13, 2.0, 18, 4, 5, 'Mumtaz', 'ustad',
   0, 'سید حمزہ کا سبق اور سبقی دونوں عمدہ رہے۔',
   datetime('now', '-25 minutes'), 0, 'committed', NULL, 'mut-seed-hlg-04'),

  ('hlg-05', 'mqws-blr-01', 'stu-h09', 'usr-mufti-faisal', date('now'), 'hifz',
   26, 'Al-Ahqaf (46)', 1, 15, 16, 3.0, 22, 4, 5, 'Mumtaz', 'senior_reviewing_ustad',
   0, 'پارہ ۲۶ کی تکمیل قریب، تجوید درست ہے۔',
   datetime('now', '-15 minutes'), 0, 'committed', NULL, 'mut-seed-hlg-05'),

  ('hlg-06', 'mqws-blr-01', 'stu-h11', 'usr-maulana-zubair', date('now'), 'hifz',
   6, 'An-Nisa (4)', 140, 148, 8, 1.0, 4, 2, 2, 'Needs Review', 'ustad',
   4, 'متشابہات اور مدِ منفصل میں اضافی مشق درکار ہے۔',
   datetime('now', '-10 minutes'), 0, 'committed', NULL, 'mut-seed-hlg-06'),

  ('hlg-07', 'mqws-blr-01', 'stu-h14', 'usr-mufti-faisal', date('now'), 'hifz',
   27, 'Adh-Dhariyat (51)', 40, 56, 18, 3.0, 25, 4, 5, 'Mumtaz', 'ustad',
   0, 'ماشاءاللہ حفظ تکمیل کے آخری مرحلہ میں۔',
   datetime('now', '-12 minutes'), 0, 'committed', NULL, 'mut-seed-hlg-07');

-- Authentic Hanafi Dual-Madd AlQuran Neo words (U+0653 Muttasil/Lazim, U+06E4 Munfasil, U+0670 Khari Zabar, U+0652 Jazm, U+0651 Shaddah)
INSERT OR IGNORE INTO hifz_mushaf_mistakes (
  id, tenant_id, hifz_log_id, student_id, mushaf_page, surah_ayah_word,
  arabic_word, mistake_type, clean_streak, is_resolved
) VALUES
  ('mst-01', 'mqws-blr-01', 'hlg-01', 'stu-h01', 563, '67:16:4', 'السَّمَآءِ', 'tajweed_madd', 1, 0),
  ('mst-02', 'mqws-blr-01', 'hlg-01', 'stu-h01', 562, '67:1:1', 'تَبٰرَكَ', 'harakat_slip', 2, 0),
  ('mst-03', 'mqws-blr-01', 'hlg-01', 'stu-h01', 562, '67:2:5', 'لِیَبْلُوَكُمْ', 'makhraj_slip', 3, 1),
  ('mst-04', 'mqws-blr-01', 'hlg-03', 'stu-h02', 2, '2:4:3', 'بِمَاۤ أُنْزِلَ', 'tajweed_madd', 0, 0),
  ('mst-05', 'mqws-blr-01', 'hlg-06', 'stu-h11', 1, '1:7:9', 'الضَّآلِّیْنَ', 'tajweed_madd', 1, 0),
  ('mst-06', 'mqws-blr-01', 'hlg-06', 'stu-h11', 329, '21:87:14', 'لَاۤ إِلٰهَ إِلَّاۤ أَنْتَ', 'tajweed_madd', 0, 0);

INSERT OR IGNORE INTO hifz_fsrs_memory (
  id, tenant_id, student_id, juz_quarter_code, stability_days, difficulty_score,
  retrievability_pct, reps_count, lapses_count, next_due_date
) VALUES
  ('fsr-01', 'mqws-blr-01', 'stu-h01', 'J29-Q1', 6.5, 4.1, 95.4, 5, 0, date('now', '+4 days')),
  ('fsr-02', 'mqws-blr-01', 'stu-h01', 'J28-Q4', 4.2, 5.0, 86.2, 4, 1, date('now')),
  ('fsr-03', 'mqws-blr-01', 'stu-h01', 'J27-Q2', 3.1, 5.8, 79.5, 3, 1, date('now', '-1 days')),
  ('fsr-04', 'mqws-blr-01', 'stu-h01', 'J15-Q3', 11.0, 4.4, 91.0, 7, 0, date('now', '+2 days')),
  ('fsr-05', 'mqws-blr-01', 'stu-h02', 'J21-Q4', 2.4, 6.2, 74.8, 3, 2, date('now')),
  ('fsr-06', 'mqws-blr-01', 'stu-h04', 'J18-Q2', 8.5, 3.9, 96.1, 6, 0, date('now', '+5 days')),
  ('fsr-07', 'mqws-blr-01', 'stu-h09', 'J22-Q1', 9.2, 4.0, 94.3, 6, 0, date('now', '+3 days')),
  ('fsr-08', 'mqws-blr-01', 'stu-h11', 'J04-Q2', 1.8, 7.1, 68.4, 2, 2, date('now', '-2 days')),
  ('fsr-09', 'mqws-blr-01', 'stu-h14', 'J25-Q4', 12.4, 3.6, 97.2, 8, 0, date('now', '+6 days'));

-- ----------------------------------------------------------------------------
-- 16. Noorani Qaida, Nazirah & Tajweed Progress (All 13 Nazirah + 7 Tajweed = 20 rows)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO qaida_noorani_progress (
  id, tenant_id, student_id, qaida_edition, current_takhti, makharij_badge, remarks_ur
) VALUES
  ('qai-n01', 'mqws-blr-01', 'stu-n01', 'noorani_17', 11, 'proficient', 'تختی ۱۱ جزم و سکون پر عمدہ گرفت، عنقریب ناظرہ کے لیے تیار۔'),
  ('qai-n02', 'mqws-blr-01', 'stu-n02', 'noorani_17', 8, 'learning', 'حروفِ مدہ اور لین کی مشق جاری ہے۔'),
  ('qai-n03', 'mqws-blr-01', 'stu-n03', 'nazirah_30_para', 3, 'proficient', 'ناظرہ پارہ ۳ درست مخارج کے ساتھ جاری۔'),
  ('qai-n04', 'mqws-blr-01', 'stu-n04', 'nazirah_30_para', 7, 'proficient', 'ناظرہ پارہ ۷ روانی اچھی ہے۔'),
  ('qai-n05', 'mqws-blr-01', 'stu-n05', 'noorani_17', 14, 'proficient', 'تشدید کی تختی ۱۴ مکمل ہونے کے قریب۔'),
  ('qai-n06', 'mqws-blr-01', 'stu-n06', 'nazirah_30_para', 9, 'ready_for_hifz', 'سید زید کا ناظرہ پختہ ہے، اگلے تعلیمی سال حفظ کے لیے موزوں۔'),
  ('qai-n07', 'mqws-blr-01', 'stu-n07', 'nazirah_30_para', 12, 'proficient', 'ناظرہ پارہ ۱۲ باقاعدگی سے جاری۔'),
  ('qai-n08', 'mqws-blr-01', 'stu-n08', 'noorani_17', 6, 'needs_drill', 'حروفِ حلقی کے مخارج کی روزانہ مشق درکار ہے۔'),
  ('qai-n09', 'mqws-blr-01', 'stu-n09', 'nazirah_30_para', 16, 'proficient', 'ناظرہ پارہ ۱۶ وقف و ابتدا درست۔'),
  ('qai-n10', 'mqws-blr-01', 'stu-n10', 'nazirah_30_para', 22, 'ready_for_hifz', 'پارہ ۲۲ عمدہ تجوید کے ساتھ۔'),
  ('qai-n11', 'mqws-blr-01', 'stu-n11', 'noorani_17', 16, 'proficient', 'نورانی قاعدہ آخری تختیوں پر۔'),
  ('qai-n12', 'mqws-blr-01', 'stu-n12', 'nazirah_30_para', 5, 'learning', 'ناظرہ پارہ ۵ رفتار بہتر ہو رہی ہے۔'),
  ('qai-n13', 'mqws-blr-01', 'stu-n13', 'noorani_17', 9, 'learning', 'تنوین و نون ساکن کی مشق جاری۔'),

  ('qai-t01', 'mqws-blr-01', 'stu-t01', 'tajweed_hafs_hadar', 30, 'ready_for_hifz', 'تجوید بروایتِ حفص مکمل مشق اور حدر ممتاز۔'),
  ('qai-t02', 'mqws-blr-01', 'stu-t02', 'tajweed_hafs_hadar', 30, 'ready_for_hifz', 'صفاتِ حروف اور احکامِ مد میں مہارت۔'),
  ('qai-t03', 'mqws-blr-01', 'stu-t03', 'tajweed_hafs_hadar', 29, 'proficient', 'مخارج و صفات کی عملی مشق جاری۔'),
  ('qai-t04', 'mqws-blr-01', 'stu-t04', 'tajweed_hafs_hadar', 30, 'proficient', 'تجوید جزریہ کے قواعد پختہ۔'),
  ('qai-t05', 'mqws-blr-01', 'stu-t05', 'tajweed_hafs_hadar', 30, 'ready_for_hifz', 'سندِ تجوید کے سالانہ امتحان کے لیے تیار۔'),
  ('qai-t06', 'mqws-blr-01', 'stu-t06', 'tajweed_hafs_hadar', 28, 'proficient', 'ادغام اور اخفاء کی مشق عمدہ۔'),
  ('qai-t07', 'mqws-blr-01', 'stu-t07', 'tajweed_hafs_hadar', 30, 'proficient', 'مکمل قرآن با تجوید دور جاری۔');

-- ----------------------------------------------------------------------------
-- 17. N.I.O.S. Class 1-10 Active Curriculum + Phase 2 Alimiyyat/Ifta/Labs Templates
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO darse_nizami_books (
  id, tenant_id, darjah_level, kitab_name_en, kitab_name_ur, ustad_id,
  total_pages, pages_completed, expected_pct, pacing_status, is_phase2
) VALUES
  -- Active Phase 1 N.I.O.S. Class 1-10 & Core Deeniyat
  ('crs-01', 'mqws-blr-01', 'NIOS Class 6-8', 'N.I.O.S. English Language & Grammar', 'این آئی او ایس انگریزی زبان و گرامر', 'usr-shahbaz', 220, 158, 68.0, 'ahead', 0),
  ('crs-02', 'mqws-blr-01', 'NIOS Class 6-8', 'N.I.O.S. Mathematics Foundation', 'این آئی او ایس ریاضی', 'usr-shahbaz', 260, 174, 65.0, 'on_track', 0),
  ('crs-03', 'mqws-blr-01', 'NIOS Class 8-10', 'N.I.O.S. Science & Technology', 'این آئی او ایس سائنس اور ٹیکنالوجی', 'usr-shahbaz', 240, 149, 65.0, 'on_track', 0),
  ('crs-04', 'mqws-blr-01', 'NIOS Class 1-10', 'Urdu Adab & Islamiat Tarbiyat', 'اردو ادب اور دینیات و تربیت', 'usr-shahbaz', 180, 132, 68.0, 'ahead', 0),
  ('crs-05', 'mqws-blr-01', 'Tajweed Wing', 'Fawaid-e-Makkiyyah & Muqaddamah Jazariyyah', 'فوائدِ مکیہ اور مقدمہ جزریہ', 'usr-qari-imran', 140, 102, 70.0, 'on_track', 0),

  -- Dormant Phase 2 Future Expansion Templates (is_phase2 = 1)
  ('crs-p2-01', 'mqws-blr-01', 'Phase 2: Alimiyyat Year 1', 'Nahw Mir, Sarf Mir & Arabic Grammar (8-Year Track)', 'نحو میر اور صرف میر (فیز ۲ عالمیت)', 'usr-mufti-faisal', 320, 0, 0.0, 'phase2_planned', 1),
  ('crs-p2-02', 'mqws-blr-01', 'Phase 2: Alimiyyat Senior', 'Al-Hidayah & Tafsir al-Jalalayn', 'الہدایہ اور تفسیر جلالین (فیز ۲ عالمیت)', 'usr-mufti-faisal', 640, 0, 0.0, 'phase2_planned', 1),
  ('crs-p2-03', 'mqws-blr-01', 'Phase 2: Takhassus fil-Ifta', 'Raddul Muhtar & Usool al-Ifta (Fatwa Training)', 'ردالمحتار اور اصولِ افتاء (فیز ۲)', 'usr-mufti-faisal', 500, 0, 0.0, 'phase2_planned', 1),
  ('crs-p2-04', 'mqws-blr-01', 'Phase 2: Modern Labs', 'Computer Literacy & Coding Lab Curriculum', 'کمپیوٹر لیب نصاب (فیز ۲)', 'usr-shahbaz', 200, 0, 0.0, 'phase2_planned', 1),
  ('crs-p2-05', 'mqws-blr-01', 'Phase 2: Modern Labs', 'NIOS Practical Science Lab Manual', 'سائنس پریکٹیکل لیب (فیز ۲)', 'usr-shahbaz', 180, 0, 0.0, 'phase2_planned', 1);

-- ----------------------------------------------------------------------------
-- 18. Weekly Anjuman, Peer Saami & Islahi Majlis Activities
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO hifz_saami_quizzes (
  id, tenant_id, student_id, saami_student_id, judge_ustad_id,
  activity_type, category_code, tested_juz, prompts_passed, total_prompts, remarks_ur
) VALUES
  ('sam-01', 'mqws-blr-01', 'stu-h01', 'stu-h02', 'usr-maulana-zubair',
   'peer_saami', 'manzil_daur', 27, 5, 5, 'بلال نے عبداللہ کو پارہ ۲۷ بغیر لقمہ سنایا۔'),
  ('sam-02', 'mqws-blr-01', 'stu-t01', NULL, 'usr-qari-imran',
   'weekly_anjuman', 'qiraat', 30, 5, 5, 'ہفتہ وار انجمن میں حافظ اویس نے بہترین قراءت پیش کی۔'),
  ('sam-03', 'mqws-blr-01', 'stu-h04', NULL, 'usr-mufti-faisal',
   'weekly_anjuman', 'taqreer', 91, 5, 5, 'اردو تقریر بعنوان آدابِ تلاوتِ قرآن پر اول انعام۔'),
  ('sam-04', 'mqws-blr-01', 'stu-n01', NULL, 'usr-qari-imran',
   'weekly_anjuman', 'naat', 91, 4, 5, 'عمر احمد نے خوش الحانی سے نعتِ رسول ﷺ پڑھی۔'),
  ('sam-05', 'mqws-blr-01', 'stu-h09', 'stu-h14', 'usr-senior-reviewer',
   'spot_quiz', 'mutashabihat', 25, 5, 5, 'متشابہات کے پانچوں سوالات کے درست جواب دیے۔');

-- ----------------------------------------------------------------------------
-- 19. Today's Attendance Roll Call (All 34 Active Residential Students)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO attendance_sessions (
  id, tenant_id, student_id, ustad_id, attendance_date, session_code, status, capture_method
) VALUES
  ('att-h01', 'mqws-blr-01', 'stu-h01', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h02', 'mqws-blr-01', 'stu-h02', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h03', 'mqws-blr-01', 'stu-h03', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'home_leave_otp', 'qr_card'),
  ('att-h04', 'mqws-blr-01', 'stu-h04', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h05', 'mqws-blr-01', 'stu-h05', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'clinic_vehicle_visit', 'swipe_ui'),
  ('att-h06', 'mqws-blr-01', 'stu-h06', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h07', 'mqws-blr-01', 'stu-h07', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h08', 'mqws-blr-01', 'stu-h08', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h09', 'mqws-blr-01', 'stu-h09', 'usr-mufti-faisal', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h10', 'mqws-blr-01', 'stu-h10', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h11', 'mqws-blr-01', 'stu-h11', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h12', 'mqws-blr-01', 'stu-h12', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h13', 'mqws-blr-01', 'stu-h13', 'usr-maulana-zubair', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-h14', 'mqws-blr-01', 'stu-h14', 'usr-mufti-faisal', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),

  ('att-n01', 'mqws-blr-01', 'stu-n01', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n02', 'mqws-blr-01', 'stu-n02', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n03', 'mqws-blr-01', 'stu-n03', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n04', 'mqws-blr-01', 'stu-n04', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n05', 'mqws-blr-01', 'stu-n05', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n06', 'mqws-blr-01', 'stu-n06', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n07', 'mqws-blr-01', 'stu-n07', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n08', 'mqws-blr-01', 'stu-n08', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n09', 'mqws-blr-01', 'stu-n09', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n10', 'mqws-blr-01', 'stu-n10', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n11', 'mqws-blr-01', 'stu-n11', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n12', 'mqws-blr-01', 'stu-n12', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-n13', 'mqws-blr-01', 'stu-n13', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),

  ('att-t01', 'mqws-blr-01', 'stu-t01', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t02', 'mqws-blr-01', 'stu-t02', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t03', 'mqws-blr-01', 'stu-t03', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t04', 'mqws-blr-01', 'stu-t04', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t05', 'mqws-blr-01', 'stu-t05', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t06', 'mqws-blr-01', 'stu-t06', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),
  ('att-t07', 'mqws-blr-01', 'stu-t07', 'usr-qari-imran', date('now'), 'fajr_hifz', 'present', 'swipe_ui'),

  -- Morning N.I.O.S. sample roll call
  ('att-nios-01', 'mqws-blr-01', 'stu-h01', 'usr-shahbaz', date('now'), 'morning_nios_1_10', 'present', 'swipe_ui'),
  ('att-nios-02', 'mqws-blr-01', 'stu-n01', 'usr-shahbaz', date('now'), 'morning_nios_1_10', 'present', 'swipe_ui');

-- ----------------------------------------------------------------------------
-- 20. Conflict-Free Timetable Slots (Protected by SQLite Clash Triggers)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO timetable_slots (
  id, tenant_id, room_code, ustad_id, subject_label, subject_label_ur,
  weekday_num, start_min, end_min, auto_mute_dnd, is_phase2
) VALUES
  ('tt-01', 'mqws-blr-01', 'HALL-HIFZ', 'usr-maulana-zubair', 'Fajr Hifz Sabaq & Sabqi', 'فجر حفظ سبق اور سبقی', 1, 345, 465, 1, 0),
  ('tt-02', 'mqws-blr-01', 'ROOM-NAZIRAH', 'usr-qari-imran', 'Fajr Noorani Qaida & Nazirah', 'فجر نورانی قاعدہ اور ناظرہ', 1, 345, 465, 1, 0),
  ('tt-03', 'mqws-blr-01', 'HALL-NIOS', 'usr-shahbaz', 'N.I.O.S. Class 1-10 Math & English', 'این آئی او ایس ریاضی و انگریزی', 1, 540, 690, 1, 0),
  ('tt-04', 'mqws-blr-01', 'HALL-HIFZ', 'usr-mufti-faisal', 'Zuhr Hifz Manzil & Deeniyat', 'ظہر منزل اور دینیات', 1, 840, 945, 1, 0),
  ('tt-05', 'mqws-blr-01', 'ROOM-TAJWEED', 'usr-qari-imran', 'Asr Tajweed & Makharij Drill', 'عصر تجوید اور مشقِ مخارج', 1, 1050, 1110, 1, 0),
  ('tt-06', 'mqws-blr-01', 'MASJID-MAIN', 'usr-senior-reviewer', 'Thursday Weekly Anjuman & Review', 'جمعرات ہفتہ وار انجمن اور جائزہ', 4, 1040, 1115, 1, 0),
  ('tt-07', 'mqws-blr-01', 'HALL-HIFZ', 'usr-maulana-zubair', 'Saturday Monthly Review Prep', 'ہفتہ ماہانہ جائزہ تیاری', 6, 345, 465, 1, 0);

-- ----------------------------------------------------------------------------
-- 21. Blind Grading & Senior Reviewing Ustad Exam Records
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO exams_blind_grading (
  id, tenant_id, secret_roll_code, student_id, examiner_ustad_id, exam_mode,
  hijri_month, subject_title, marks_obtained, max_marks, grade_tier, senior_ustad_notes, anomaly_flag
) VALUES
  ('exm-01', 'mqws-blr-01', 'MQWS-BLD-101', 'stu-h01', 'usr-senior-reviewer', 'monthly_general_review',
   'Shawwal 1447', 'Hifz 28 Paras & Tajweed Oral', 96, 100, 'Mumtaz',
   'Strong Manzil fluency; minor Madd Muttasil pull corrected in Surah Al-Mulk.', 0),
  ('exm-02', 'mqws-blr-01', 'MQWS-BLD-102', 'stu-h02', 'usr-senior-reviewer', 'monthly_general_review',
   'Shawwal 1447', 'Hifz 23 Paras Oral Review', 89, 100, 'Jayyid Jiddan',
   'Solid retention overall; focus extra 15 mins daily on Para 21.', 0),
  ('exm-03', 'mqws-blr-01', 'MQWS-BLD-103', 'stu-h04', 'usr-senior-reviewer', 'half_yearly_oral_written',
   'Shaban 1447', 'Half-Yearly Hifz & Deeniyat', 94, 100, 'Mumtaz',
   'Exemplary composure and clear Makharij.', 0),
  ('exm-04', 'mqws-blr-01', 'MQWS-BLD-104', 'stu-t01', 'usr-senior-reviewer', 'half_yearly_oral_written',
   'Shaban 1447', 'Tajweed Hafs Practical & Theory', 97, 100, 'Mumtaz',
   'Recommended for Sanad-e-Tajweed oral final before Ramadan.', 0),
  ('exm-05', 'mqws-blr-01', 'MQWS-BLD-105', 'stu-h01', 'usr-shahbaz', 'nios_board_mock',
   'Shawwal 1447', 'N.I.O.S. Class 7 English & Math', 91, 100, 'Mumtaz',
   'Consistent performance in both Deeni and N.I.O.S. tracks.', 0),
  ('exm-06', 'mqws-blr-01', 'MQWS-BLD-106', 'stu-n01', 'usr-qari-imran', 'monthly_general_review',
   'Shawwal 1447', 'Noorani Qaida Takhti 1-11', 92, 100, 'Mumtaz',
   'Clear pronunciation of Qalqalah and Huroof-e-Halqi.', 0);

-- ----------------------------------------------------------------------------
-- 22. Kutub Khana (Physical Library: Urdu, English, Arabic & N.I.O.S.)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO kutub_khana_books (
  id, tenant_id, barcode_acc_no, language_shelf, kitab_title_en, kitab_title_ur,
  author_name, issued_to_student_id, due_date, condition_grade
) VALUES
  ('lib-01', 'mqws-blr-01', 'ACC-UR-001', 'UR', 'Seerat-ul-Mustafa (Vol. 1)', 'سیرت المصطفیٰ جلد اول', 'Maulana Idrees Kandhlawi', 'stu-h01', date('now', '+7 days'), 'good'),
  ('lib-02', 'mqws-blr-01', 'ACC-UR-002', 'UR', 'Fawaid-e-Makkiyyah (Tajweed)', 'فوائدِ مکیہ', 'Qari Abdur Rahman Makki', 'stu-t01', date('now', '+5 days'), 'good'),
  ('lib-03', 'mqws-blr-01', 'ACC-UR-003', 'UR', 'Taleem-ul-Islam Complete', 'تعلیم الاسلام مکمل', 'Mufti Kifayatullah Dehlawi', NULL, NULL, 'new'),
  ('lib-04', 'mqws-blr-01', 'ACC-UR-004', 'UR', 'Bahishti Zewar (Abridged Student Ed.)', 'بہشتی زیور طلبہ ایڈیشن', 'Maulana Ashraf Ali Thanwi', NULL, NULL, 'good'),
  ('lib-05', 'mqws-blr-01', 'ACC-EN-001', 'EN', 'Stories of the Prophets (English)', 'قصص الانبیاء انگریزی', 'Maulana Abul Hasan Ali Nadwi', NULL, NULL, 'new'),
  ('lib-06', 'mqws-blr-01', 'ACC-EN-002', 'EN', 'Oxford Learner Pocket Dictionary', 'آکسفورڈ انگریزی ڈکشنری', 'Oxford University Press', NULL, NULL, 'good'),
  ('lib-07', 'mqws-blr-01', 'ACC-NIOS-001', 'NIOS', 'N.I.O.S. Class 8 Mathematics Guide', 'این آئی او ایس ریاضی گائیڈ', 'N.I.O.S. Academic Board', NULL, NULL, 'good'),
  ('lib-08', 'mqws-blr-01', 'ACC-AR-001', 'AR', 'Al-Mushaf Al-Mufassar (IndoPak 15-Line)', 'قرآن مجید ۱۵ سطری مع حاشیہ', 'Darul Ishaat', NULL, NULL, 'binding_repair');

-- ----------------------------------------------------------------------------
-- 23. Verifiable Sanads, Certificates & Voluntary Receipts (QR / SHA-256)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO sanads_certificates (
  id, tenant_id, serial_no, student_id, holder_name_en, holder_name_ur,
  credential_type, fund_head, amount_minor, obv3_payload_json, verify_hash,
  issued_by_name, status
) VALUES
  ('crt-01', 'mqws-blr-01', 'MQWS-2026-LIL-001428', NULL,
   'Janab Mohammed Rafiq', 'جناب محمد رفیق',
   'voluntary_receipt', 'lillah_general', 1500000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","VoluntaryReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-LIL-001428","bankBucket":"BANK_B_LILLAH","amountINR":15000}',
   'ab10bcb7bd1af733082fe27439cd880a04b496f10b58195c6bef1efac6e19725',
   'Haji Yusuf Sahab (Finance & Admin)', 'valid'),

  ('crt-02', 'mqws-blr-01', 'MQWS-2026-ZKT-000914', NULL,
   'Ahl-e-Khair Family (Hoskote)', 'اہلِ خیر خاندان (ہوسکوٹہ)',
   'voluntary_receipt', 'zakat_tamleek', 3500000,
   '{"@context":["https://www.w3.org/2018/credentials/v1"],"type":["VerifiableCredential","ZakatTamleekReceipt"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"MQWS-2026-ZKT-000914","bankBucket":"BANK_A_ZAKAT","amountINR":35000,"shariahRule":"Hanafi Tamleek Non-Sayyid Mustahiq Only"}',
   '536cd7bf34b856cfb108a1bd1944b19ea8c133ab714eaebdc8b0d92753cf583a',
   'Mufti Abu Hurairah Faisal Sahab (Shariah Lead)', 'valid'),

  ('crt-03', 'mqws-blr-01', 'SANAD-MQWS-HIFZ-1447-0051', 'stu-a05',
   'Hafiz Luqman Hoskote', 'حافظ لقمان ہوسکوٹہ',
   'sanad_hifz_quran', NULL, NULL,
   '{"@context":["https://www.w3.org/2018/credentials/v1","https://purl.imsglobal.org/spec/ob/v3p0/context.json"],"type":["VerifiableCredential","OpenBadgeCredential","SanadHifzAlQuran"],"issuer":"Madrasa Markazul Quran Was Sunnah (Sulibele, Bengaluru)","serial":"SANAD-MQWS-HIFZ-1447-0051","student":"Hafiz Luqman Hoskote","paras":30,"graduationYear":"2025"}',
   '8975fc031e5c8142d7b702f89355a3e10fed2a14d56a48797b06e9fe2f8df53f',
   'Mufti Abu Hurairah Faisal Sahab (Mohtamim)', 'valid'),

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
-- 24. Academic Year Rollover Log (Closed Session 1446-1447)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO academic_year_rollover (
  id, tenant_id, from_hijri_year, to_hijri_year, students_promoted,
  alumni_graduated, clearance_blocked, summary_json, run_status, executed_by, executed_at
) VALUES
  ('roll-1446-1447', 'mqws-blr-01', '1446-1447', '1447-1448', 29, 5, 0,
   '{"calendar":"10 Shawwal - 18 Ramadan","newAdmissions":5,"activeResidential":34,"libraryReturnsCleared":true}',
   'committed', 'usr-mufti-faisal', '2026-03-28 18:00:00');

-- ----------------------------------------------------------------------------
-- 25. 24/7 Gate, CCTV & Safeguarding / EWS Alerts
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO safeguarding_ews_alerts (
  id, tenant_id, student_id, alert_category, severity_band,
  cctv_cam_ref, watchman_id, action_note, resolved_at
) VALUES
  ('alrt-01', 'mqws-blr-01', 'stu-h03', 'watchman_cctv_gate_otp', 'info_gate',
   'CCTV-CAM-01', 'usr-watchman',
   'Home leave OTP 482916 generated for Anas Rahman pickup by Abdul Rahman (Father). Awaiting gate scan.', NULL),
  ('alrt-02', 'mqws-blr-01', 'stu-h11', 'ews_hifz_nios_stall', 'amber_followup',
   'CCTV-CAM-03', NULL,
   'Early Warning: Salman Qureshi FSRS retrievability dropped to 68.4% on Para 4 Q2; assigned extra peer Saami revision.', NULL),
  ('alrt-03', 'mqws-blr-01', 'stu-h05', 'frequent_clinic_alert', 'amber_followup',
   'CCTV-CAM-01', 'usr-watchman',
   'Madrasa vehicle departed to Sulibele Primary Health Clinic with Maulana Salman Nadwi and returned safely.', datetime('now', '-2 hours')),
  ('alrt-04', 'mqws-blr-01', 'stu-h01', 'excursion_sports_consent', 'info_gate',
   'CCTV-CAM-02', NULL,
   'Friday afternoon campus sports day and inter-room football consent verified for all 33 in-hostel students.', datetime('now', '-1 days'));

-- ----------------------------------------------------------------------------
-- 26. WhatsApp Cloud Outbox & Parent Digest History
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO sync_whatsapp_outbox (
  id, tenant_id, idempotency_key, channel_type, sender_e164, recipient_e164,
  student_id, template_key, message_en, message_ur, payload_json, send_after_utc, delivery_state
) VALUES
  ('wao-01', 'mqws-blr-01', 'idem-digest-h01-today', 'whatsapp_cloud', '+917760490593', '+919845112233',
   'stu-h01', 'daily_hifz_digest',
   'Assalamu Alaikum Haji Imran Khan. Bilal Ahmad Qasmi (Para 29, Surah Al-Mulk 1-16): Sabaq 15 lines, Sabqi 2.5 pages, Manzil Para 27. Grade: Mumtaz.',
   'السلام علیکم حاجی عمران خان۔ بلال احمد قاسمی (پارہ ۲۹، سورہ الملک ۱ تا ۱۶): سبق ۱۵ سطریں، سبقی ۲.۵ صفحات، منزل پارہ ۲۷۔ درجہ: ممتاز۔',
   '{"studentId":"stu-h01","grade":"Mumtaz","sabaqLines":15}', datetime('now', '-15 minutes'), 'delivered'),

  ('wao-02', 'mqws-blr-01', 'idem-digest-n01-today', 'whatsapp_cloud', '+917760490593', '+919845112233',
   'stu-n01', 'daily_qaida_digest',
   'Assalamu Alaikum Haji Imran Khan. Umar Ahmad Qasmi completed Noorani Qaida Takhti 11 practice with Proficient Makharij badge.',
   'السلام علیکم حاجی عمران خان۔ عمر احمد قاسمی نے نورانی قاعدہ تختی ۱۱ کی مشق عمدہ مخارج کے ساتھ مکمل کی۔',
   '{"studentId":"stu-n01","takhti":11,"badge":"proficient"}', datetime('now', '-12 minutes'), 'delivered'),

  ('wao-03', 'mqws-blr-01', 'idem-gate-otp-h03', 'whatsapp_cloud', '+917760490593', '+919845334455',
   'stu-h03', 'gate_leave_otp',
   'Approved Gate Pickup OTP for Anas Rahman: 482916. Please show at Sulibele Main Gate to Janab Kareemullah (Watchman).',
   'انس رحمان کی رخصت کے لیے گیٹ او ٹی پی: 482916۔ براہِ کرم مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو دکھائیں۔',
   '{"studentId":"stu-h03","otp":"482916"}', datetime('now', '-1 hours'), 'delivered'),

  ('wao-04', 'mqws-blr-01', 'idem-rcpt-zkt-914', 'whatsapp_cloud', '+917760490593', '+919845001122',
   NULL, 'voluntary_receipt_qr',
   'JazakAllah Khair. Voluntary Zakat Receipt MQWS-2026-ZKT-000914 (INR 35,000, Bank A Zakat Tamleek) verified and issued.',
   'جزاک اللہ خیراً۔ زکوٰۃ رسید MQWS-2026-ZKT-000914 (۳۵،۰۰۰ روپے، بینک اے تملیکِ شرعی) جاری کر دی گئی ہے۔',
   '{"serialNo":"MQWS-2026-ZKT-000914","amountINR":35000}', datetime('now', '-3 days'), 'delivered');

-- ----------------------------------------------------------------------------
-- 27. Initial Audit Trail
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO audit_trail (
  id, tenant_id, actor_user_id, actor_role, action_code, target_entity, details_json
) VALUES
  ('aud-01', 'mqws-blr-01', 'usr-mufti-faisal', 'shariah_lead', 'SYSTEM_BOOTSTRAP', 'tenants_branches:mqws-blr-01',
   '{"version":"1.0","tables":32,"activeStudents":34,"alumni":5}'),
  ('aud-02', 'mqws-blr-01', 'usr-mufti-faisal', 'shariah_lead', 'ZAKAT_TAMLEEK_APPROVED', 'zakat_tamleek_firewall:zkt-04',
   '{"deedNo":"TMLK-1447-001","beneficiary":"stu-h02","sayyidCheck":"PASSED_NON_SAYYID"}'),
  ('aud-03', 'mqws-blr-01', 'usr-haji-yusuf', 'finance_admin', 'RECEIPT_VERIFIED', 'sanads_certificates:MQWS-2026-LIL-001428',
   '{"bankBucket":"BANK_B_LILLAH","amountINR":15000}');
