/* Madrasa Markazul Quran Was Sunnah - Bilingual EN/UR i18n, Safe DOM Renderer, QR SVG, CSV Export & 15-Line Indo-Pak Mushaf */
(function initMQWSI18N(global) {
  'use strict';

  const STORAGE_KEY = 'mqws_lang';
  const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const FORBIDDEN_TAGS = new Set([
    'script', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'foreignobject'
  ]);
  const URL_ATTRS = new Set([
    'href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'data'
  ]);

  let urduFontRequested = false;
  let urduFontPromise = null;

  const DICT = {
    en: {
      skipToMain: 'Skip to main content',
      brandTitle: 'Madrasa Markazul Quran Was Sunnah',
      brandSub: 'Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129 • Est. 2013 • 10 Shawwal - 18 Ramadan',
      statusOnline: 'Online',
      statusOffline: 'Offline',
      statusSyncing: 'Syncing...',
      statusPending: 'Pending Sync',
      btnSearch: 'Search',
      btnBara: 'A+ Larger Text',
      btnSignIn: 'Sign In / Switch Portal',
      btnSignOut: 'Sign Out',
      btnSyncNow: 'Sync Now',
      btnClearFailed: 'Clear Failed',
      btnChangePin: 'Change PIN',
      btnSave: 'Save',
      btnCancel: 'Cancel',
      btnClose: 'Close',
      btnPrint: 'Print / Save A4 PDF',
      btnUndo: 'Undo',
      btnApprove: 'Approve',
      btnReject: 'Reject',
      btnVerify: 'Verify',
      btnSubmit: 'Submit',
      btnExportCsv: 'Export CSV',
      btnProgressCard: 'Progress Card',

      demoBannerText: 'Demo Sandbox Mode active: 1-tap role switching is enabled for preview. Production disables demo sign-in and uses Staff PINs.',
      storageWarning: 'Browser storage is restricted (Private Mode / Quota full). Offline queue is held in temporary memory: keep this tab open until synced.',

      portalPublic: 'Public Home & Needs Board',
      portalAdmin: 'Shura & Admin Command',
      portalUstad: 'Ustad App (Offline-First)',
      portalParent: 'Parent / Wali & WhatsApp',

      authModalTitle: 'Sign In / Switch Campus Role',
      authModalSub: 'Use your registered phone + PIN, or try 1-tap Demo Sign-In for any portal role.',
      authPhoneLabel: 'Registered Mobile / Staff ID',
      authPinLabel: 'Campus PIN (4-8 digits)',
      authSubmitBtn: 'Sign In With PIN',
      authDemoHeading: 'Or 1-Tap Demo Role Sign-In',
      detailModalTitle: 'Official Document Preview',

      changePinTitle: 'Change Campus PIN',
      changePinSub: 'Choose a private 4 to 8 digit PIN for your staff or parent account.',
      currentPinLabel: 'Current PIN',
      newPinLabel: 'New PIN (4-8 digits)',
      confirmNewPinLabel: 'Confirm New PIN',
      changePinSubmit: 'Update Campus PIN',

      offlineQueueTitle: 'Offline Sync Queue Inspector',
      offlineQueueSub: 'Inspect queued roll call, Sabaq/Manzil, muster, and acknowledgement mutations saved on this device.',
      quickSearchTitle: 'Global Campus Search',
      quickSearchPlaceholder: 'Search 34 students, alumni, needs, kitabs...',
      quickSearchHint: 'Search across 34 residential students, alumni Sanads, campus needs, and Darul Mutalaah kitabs.',

      roleShura: 'Shura / Muhtamim',
      roleShuraDesc: 'Portal 2: Zakat Firewall, Admissions, Matbakh & Reports',
      roleUstad: 'Hifz / Tajweed Ustad',
      roleUstadDesc: 'Portal 3: Offline Sabak/Manzil, 15-Line Mushaf & Voice Log',
      roleCaretaker: 'Hostel & Matbakh Caretaker',
      roleCaretakerDesc: 'Portal 2/3: Darul Iqamah, Meals, Fruit & Sick-Bay',
      roleWatchman: 'Campus Watchman',
      roleWatchmanDesc: 'Gate Pass OTP Verification & Visitor Log',
      roleParent: 'Parent / Wali',
      roleParentDesc: 'Portal 4: Purdah-Safe Ward Progress, Gate Pass & WhatsApp',

      role_shariah_lead: 'Shariah & Academic Lead',
      role_finance_admin: 'Finance & Admin Lead',
      role_campus_needs_lead: 'Campus Needs & Hostel Lead',
      role_ustad_hifz: 'Ustad-e-Hifz',
      role_ustad_nazirah_tajweed: 'Ustad Nazirah / Tajweed',
      role_ustad_nios: 'N.I.O.S. Teacher (1-10)',
      role_senior_reviewing_ustad: 'Senior Reviewing Ustad',
      role_medical_duty_ustad: 'Medical-Duty Ustad',
      role_caretaker: 'Darul Iqamah Caretaker',
      role_watchman_24x7: '24/7 Gate Watchman',
      role_advisory: 'Shura Advisory',
      role_parent: 'Parent / Wali',

      day_sun: 'Sunday',
      day_mon: 'Monday',
      day_tue: 'Tuesday',
      day_wed: 'Wednesday',
      day_thu: 'Thursday',
      day_fri: 'Friday',
      day_sat: 'Saturday',

      heroTitle: 'Madrasa Markazul Quran Was Sunnah, Sulibele',
      heroDesc: '100% physical offline residential campus at Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129: Hifz-ul-Quran, Nazirah & Noorani Qaida, Tajweed, Class 1-10 N.I.O.S. schooling, Darul Iqamah & Matbakh, and dignified Shariah-audited stewardship since 2013.',
      zeroStudentBadge: 'Zero Student Mobile App',
      zeroStudentFooter: '100% physical offline residential campus. Students study and live at Khanqah Darul Ehsan without mobile phones; software serves Asatiza, Shura, Caretakers, Watchman, and Parents/Walis only.',
      footerAddress: 'Khanqah Darul Ehsan, Sulibele, Hoskote Taluk, Bengaluru Rural, Karnataka 562129 (Est. 2013)',
      footerCalendar: 'Academic Year: 10 Shawwal - 18 Ramadan',
      footerPrivacy: 'Privacy & Purdah Policy',

      needsBoardTitle: 'Dignified Needs Board (Zero-Begging Ethos)',
      needsBoardSub: 'Following the principle of Hazrat Thanwi and Hazrat Hardoi (rahimahumullah): transparent campus requirements without active solicitation.',
      pledgeTitle: 'Record a Humble Contribution Pledge',
      admissionTitle: 'New Residential Admission Inquiry (10 Shawwal Intake)',
      sanadVerifyTitle: 'Verify Alumni Hifz / Tajweed Sanad',
      progressCardTitle: 'Official Student Progress Card',
      verifiedMatrixLabel: 'Official Verification Matrix',

      shariahFirewallTitle: 'Hanafi Zakat Shariah Firewall',
      shariahAllow: 'SHARIAH ALLOWED: Valid Hanafi Tamleek transfer to verified Mustahiq (destitute) student or Lillah/Sadaqah Nafilah account.',
      shariahBlock: 'SHARIAH BLOCKED: Zakat funds CANNOT pay staff salaries, electricity, construction, or non-Mustahiq expenses under Hanafi Fiqh (Tamleek required).',
      purdahNotice: 'Purdah Privacy Active: Female Wali contact details and family identifiers are server-side redacted for non-authorized roles.',

      adminOverview: 'Overview & KPIs',
      adminStudents: 'Students & N.I.O.S.',
      adminFinance: 'Zakat / Lillah Ledger',
      adminNeeds: 'Needs & Pledges',
      adminHostel: 'Hostel & Matbakh',
      adminSafety: 'Library, Gate & Safety',
      adminExams: 'Exams, Sanads & Annual Report',
      adminAudit: 'Shura Audit Log',
      adminExportLedger: 'Export Ledger CSV',
      adminExportStudents: 'Export Students CSV',
      adminNightMuster: '1-Tap Nightly Isha Fire Muster',
      adminQuickAddStudent: 'Enroll New Residential Student',
      adminPurdahActive: 'Purdah Redaction Enforced',

      ustadAttendance: 'Daily Roll Call',
      ustadHifz: 'Sabak / Sabqi / Manzil',
      ustadMushaf: '15-Line Mushaf Pinning',
      ustadVoice: 'Voice Log (Elder-Friendly)',
      ustadAnjuman: 'Weekly Anjuman & Tarbiyah',
      ustadCallbacks: 'Parent Callback Queue',
      ustadOfflineQueue: 'Offline Sync Queue',
      ustadRollCallHint: 'Tap student status badge to cycle, then save entire Halqah in one tap (instant offline queue when signal drops).',
      ustadSaveAllOffline: 'Save Roll Call (Offline-Safe)',
      ustadSunLiyaConfirmed: 'Parent "Sun Liya" Green Tick Confirmed',
      ustadSunLiyaPending: 'Parent "Sun Liya" Pending',
      ustadGraceCountdown: 'left before Parent WhatsApp sends',
      ustadFsrsDue: 'FSRS Manzil Due',
      ustadFsrsOnTrack: 'FSRS Manzil On Track',
      ustadPhase2Toggle: 'Show Phase 2 (Alimiyyat / Ifta)',
      ustadQaidaLabel: 'Qaida / Nazirah & Makharij Tracker',
      ustadMonthlyReview: 'Senior Ustad Monthly Review',

      tagMemoryBlank: 'Memory Blank (Atak)',
      tagTajweedMadd: 'Tajweed / Madd Slip',
      tagHarakatSlip: 'Harakat / Zabar-Zer Slip',
      tagLuqma: 'Ustad Luqma Prompt',
      voiceTapHold: 'Tap Mic to Record Voice Note',
      voiceRecording: 'Recording... Tap Again to Save',

      parentOverview: 'My Ward Progress',
      parentGatePass: 'Gate Pass & Leave OTP',
      parentWhatsapp: 'WhatsApp Parent Bot (1-5)',
      parentReceipts: 'Receipts & Campus Notices',
      parentTodayCard: 'Today\'s Campus Snapshot',
      parentWeeklyProgress: 'Recent Sabaq & Manzil History',
      parentSunLiyaBtn: 'Sun Liya (Acknowledge Report)',
      parentGateOtpLabel: 'Active 6-Digit Gate Pass OTP',
      parentAtGateBtn: 'I Am At Campus Gate',
      parentAudioBriefBtn: 'Listen to Urdu Voice Summary',
      parentCallbackBtn: 'Request Ustad Callback',
      parentFeesTitle: 'Contribution Receipts & Statements',
      parentNoticesTitle: 'Campus Announcements',

      offlineSavedToast: 'Saved offline on this device. Will sync automatically when signal returns.',
      syncSuccessToast: 'All offline records synced to Madrasa cloud database.',
      authRequiredNotice: 'Please sign in with an authorized campus role to access this portal.'
    },

    ur: {
      skipToMain: 'براہِ راست اصل مواد پر جائیں',
      brandTitle: 'مدرسہ مرکز القرآن والسنہ',
      brandSub: 'خانقاہ دارالاحسان، سولی بیلے، ہوسکوٹے، بنگلور 562129 • قیام 2013 • 10 شوال تا 18 رمضان',
      statusOnline: 'آن لائن',
      statusOffline: 'آف لائن',
      statusSyncing: 'سنک ہو رہا ہے...',
      statusPending: 'سنک باقی',
      btnSearch: 'تلاش',
      btnBara: 'بڑا خط (A+)',
      btnSignIn: 'سائن ان / پورٹل بدلیں',
      btnSignOut: 'سائن آؤٹ',
      btnSyncNow: 'ابھی سنک کریں',
      btnClearFailed: 'ناکام اندراج صاف کریں',
      btnChangePin: 'پن تبدیل کریں',
      btnSave: 'محفوظ کریں',
      btnCancel: 'منسوخ',
      btnClose: 'بند کریں',
      btnPrint: 'پرنٹ / A4 پی ڈی ایف',
      btnUndo: 'واپس لیں',
      btnApprove: 'منظور کریں',
      btnReject: 'مسترد کریں',
      btnVerify: 'تصدیق کریں',
      btnSubmit: 'جمع کریں',
      btnExportCsv: 'سی ایس وی ڈاؤن لوڈ',
      btnProgressCard: 'ترقی کارڈ',

      demoBannerText: 'ڈیمو سینڈ باکس موڈ فعال ہے: پیش نظارہ کے لیے ون ٹیپ رول تبدیلی دستیاب ہے۔ پروڈکشن میں اسٹاف پن لازمی ہے۔',
      storageWarning: 'براؤزر اسٹوریج محدود ہے (پرائیویٹ موڈ)۔ آف لائن قطار عارضی میموری میں محفوظ ہے، سنک ہونے تک ٹیب بند نہ کریں۔',

      portalPublic: 'عوامی صفحہ اور ضروریات بورڈ',
      portalAdmin: 'شوریٰ اور انتظامیہ کمانڈ',
      portalUstad: 'استاد ایپ (آف لائن فرسٹ)',
      portalParent: 'والدین / ولی اور واٹس ایپ',

      authModalTitle: 'سائن ان / کیمپس رول منتخب کریں',
      authModalSub: 'رجسٹرڈ موبائل اور پن درج کریں، یا کسی بھی رول کے لیے ون ٹیپ ڈیمو سائن ان استعمال کریں۔',
      authPhoneLabel: 'رجسٹرڈ موبائل / اسٹاف آئی ڈی',
      authPinLabel: 'کیمپس پن (4 تا 8 ہندسے)',
      authSubmitBtn: 'پن کے ساتھ سائن ان کریں',
      authDemoHeading: 'یا ون ٹیپ ڈیمو رول سائن ان',
      detailModalTitle: 'سرکاری دستاویز کا پیش منظر',

      changePinTitle: 'کیمپس پن تبدیل کریں',
      changePinSub: 'اپنے اسٹاف یا والدین اکاؤنٹ کے لیے 4 تا 8 ہندسوں کا نیا خفیہ پن منتخب کریں۔',
      currentPinLabel: 'موجودہ پن',
      newPinLabel: 'نیا پن (4 تا 8 ہندسے)',
      confirmNewPinLabel: 'نئے پن کی تصدیق کریں',
      changePinSubmit: 'کیمپس پن محفوظ کریں',

      offlineQueueTitle: 'آف لائن سنک قطار معائنہ کار',
      offlineQueueSub: 'اس ڈیوائس پر محفوظ حاضری، سبق/منزل، مسٹر اور والدین کی تصدیق کے اندراجات دیکھیں۔',
      quickSearchTitle: 'مکمل کیمپس تلاش',
      quickSearchPlaceholder: '34 طلبہ، فضلاء، ضروریات اور کتب میں تلاش کریں...',
      quickSearchHint: '34 اقامتی طلبہ، فضلاء کی اسناد، ضروریات بورڈ اور دارالمطالعہ کتب میں فوری تلاش کریں۔',

      roleShura: 'شوریٰ / مہتمم',
      roleShuraDesc: 'پورٹل 2: زکوٰۃ فائر وال، داخلے، مطبخ اور رپورٹس',
      roleUstad: 'استادِ حفظ و تجوید',
      roleUstadDesc: 'پورٹل 3: آف لائن سبق/منزل، 15 سطری مصحف اور وائس لاگ',
      roleCaretaker: 'ناظم دارالاقامہ و مطبخ',
      roleCaretakerDesc: 'پورٹل 2/3: رہائش، تین وقت کا کھانا، پھل اور تیمارداری',
      roleWatchman: 'کیمپس چوکیدار',
      roleWatchmanDesc: 'گیٹ پاس او ٹی پی تصدیق اور ملاقاتی رجسٹر',
      roleParent: 'والدین / ولی',
      roleParentDesc: 'پورٹل 4: پردہ محفوظ تعلیمی رپورٹ، گیٹ پاس اور واٹس ایپ',

      role_shariah_lead: 'ناظمِ شریعت و تعلیمات',
      role_finance_admin: 'ناظمِ مالیات و انتظامیہ',
      role_campus_needs_lead: 'ناظمِ ضروریات و دارالاقامہ',
      role_ustad_hifz: 'استادِ حفظ القرآن',
      role_ustad_nazirah_tajweed: 'استادِ ناظرہ و تجوید',
      role_ustad_nios: 'معلمِ این آئی او ایس (1 تا 10)',
      role_senior_reviewing_ustad: 'سینئر ممتحن استاد',
      role_medical_duty_ustad: 'نگراں تیمارداری استاد',
      role_caretaker: 'ناظمِ دارالاقامہ',
      role_watchman_24x7: 'چوکیدار گیٹ (24/7)',
      role_advisory: 'مشیرِ شوریٰ',
      role_parent: 'والدین / ولی',

      day_sun: 'اتوار',
      day_mon: 'پیر',
      day_tue: 'منگل',
      day_wed: 'بدھ',
      day_thu: 'جمعرات',
      day_fri: 'جمعہ',
      day_sat: 'ہفتہ',

      heroTitle: 'مدرسہ مرکز القرآن والسنہ، سولی بیلے',
      heroDesc: 'خانقاہ دارالاحسان میں 100 فیصد اقامتی آف لائن مدرسہ: حفظ القرآن، ناظرہ و قاعدہ، تجوید، کلاس 1 تا 10 این آئی او ایس تعلیم، دارالاقامہ و مطبخ اور 2013 سے شرعی شفاف امانت داری۔',
      zeroStudentBadge: 'طلبہ کے لیے موبائل ایپ نہیں',
      zeroStudentFooter: '100 فیصد اقامتی آف لائن مدرسہ۔ طلبہ خانقاہ دارالاحسان میں بغیر موبائل فون کے تعلیم و تربیت حاصل کرتے ہیں؛ یہ نظام صرف اساتذہ، شوریٰ، ناظم، چوکیدار اور والدین کے لیے ہے۔',
      footerAddress: 'خانقاہ دارالاحسان، سولی بیلے، ہوسکوٹے تعلقہ، بنگلور دیہی، کرناٹک 562129 (قیام 2013)',
      footerCalendar: 'تعلیمی سال: 10 شوال تا 18 رمضان',
      footerPrivacy: 'پرائیویسی اور پردہ پالیسی',

      needsBoardTitle: 'باوقار ضروریات بورڈ (استغناء کا اصول)',
      needsBoardSub: 'حضرت تھانوی اور حضرت ہردوئی رحمہم اللہ کے اصول کے مطابق: بغیر سوال و تقاضا کے صرف مدرسہ کی حقیقی ضروریات کا اظہار۔',
      pledgeTitle: 'تعاون کا عہد درج کریں',
      admissionTitle: 'نئے اقامتی داخلے کی درخواست (10 شوال)',
      sanadVerifyTitle: 'فضلاء کی حفظ و تجوید سند کی تصدیق',
      progressCardTitle: 'طالب علم کا سرکاری ترقی کارڈ',
      verifiedMatrixLabel: 'سرکاری تصدیقی کوڈ',

      shariahFirewallTitle: 'حنفی زکوٰۃ شرعی فائر وال',
      shariahAllow: 'شرعاً جائز: مستحق طالب علم کو حنفی تملیک کے ساتھ ادائیگی یا للہ / صدقہ نافلہ اکاؤنٹ میں اندراج۔',
      shariahBlock: 'شرعاً ممنوع: فقہ حنفی کے مطابق زکوٰۃ کی رقم تنخواہ، بجلی بل، تعمیر یا غیر مستحق مصارف میں خرچ نہیں ہو سکتی۔',
      purdahNotice: 'پردہ پرائیویسی فعال: خواتین ولی کے رابطہ نمبر اور ذاتی تفصیلات غیر مجاز رولز سے سرور پر مخفی رکھی جاتی ہیں۔',

      adminOverview: 'جائزہ اور اہم اعداد',
      adminStudents: 'طلبہ اور این آئی او ایس',
      adminFinance: 'زکوٰۃ / للہ کھاتہ',
      adminNeeds: 'ضروریات اور عہد',
      adminHostel: 'دارالاقامہ اور مطبخ',
      adminSafety: 'کتب خانہ، گیٹ اور حفاظت',
      adminExams: 'امتحانات، اسناد اور سالانہ رپورٹ',
      adminAudit: 'شوریٰ آڈٹ لاگ',
      adminExportLedger: 'کھاتہ سی ایس وی ڈاؤن لوڈ',
      adminExportStudents: 'طلبہ فہرست سی ایس وی',
      adminNightMuster: '1-ٹیپ عشاء فائر مسٹر',
      adminQuickAddStudent: 'نیا اقامتی طالب علم داخل کریں',
      adminPurdahActive: 'پردہ تحفظ فعال ہے',

      ustadAttendance: 'روزانہ حاضری',
      ustadHifz: 'سبق / سبقی / منزل',
      ustadMushaf: '15 سطری مصحف نشان دہی',
      ustadVoice: 'آواز میں اندراج (بزرگ اساتذہ)',
      ustadAnjuman: 'ہفتہ وار انجمن و تربیت',
      ustadCallbacks: 'والدین کال بیک قطار',
      ustadOfflineQueue: 'آف لائن سنک قطار',
      ustadRollCallHint: 'طالب علم کی حاضری بدلنے کے لیے ٹیپ کریں اور پورا حلقہ ایک ساتھ محفوظ کریں۔',
      ustadSaveAllOffline: 'حاضری محفوظ کریں (آف لائن محفوظ)',
      ustadSunLiyaConfirmed: 'والدین کا "سن لیا" سبز نشان موصول',
      ustadSunLiyaPending: 'والدین کا "سن لیا" باقی ہے',
      ustadGraceCountdown: 'والدین واٹس ایپ ارسال سے پہلے باقی',
      ustadFsrsDue: 'ایف ایس آر ایس منزل واجب',
      ustadFsrsOnTrack: 'منزل درست رفتار پر ہے',
      ustadPhase2Toggle: 'فیز 2 دکھائیں (عالمیت / افتاء)',
      ustadQaidaLabel: 'قاعدہ / ناظرہ اور مخارج ریکارڈ',
      ustadMonthlyReview: 'سینئر استاد ماہانہ جائزہ',

      tagMemoryBlank: 'حفظ میں اٹک',
      tagTajweedMadd: 'تجوید / مد کی غلطی',
      tagHarakatSlip: 'حرکات / زبر زیر کی غلطی',
      tagLuqma: 'استاد کا لقمہ',
      voiceTapHold: 'آواز ریکارڈ کرنے کے لیے مائیک دبائیں',
      voiceRecording: 'ریکارڈنگ جاری ہے... محفوظ کرنے کے لیے دوبارہ دبائیں',

      parentOverview: 'بچے کی تعلیمی کارکردگی',
      parentGatePass: 'گیٹ پاس اور رخصت او ٹی پی',
      parentWhatsapp: 'واٹس ایپ والدین بوٹ (1 تا 5)',
      parentReceipts: 'رسیدیں اور مدرسہ اعلانات',
      parentTodayCard: 'آج کی کیمپس رپورٹ',
      parentWeeklyProgress: 'حالیہ سبق اور منزل ریکارڈ',
      parentSunLiyaBtn: 'سن لیا (رپورٹ کی تصدیق)',
      parentGateOtpLabel: 'فعال 6 ہندسوں کا گیٹ پاس او ٹی پی',
      parentAtGateBtn: 'میں مدرسہ گیٹ پر پہنچ گیا ہوں',
      parentAudioBriefBtn: 'اردو صوتی خلاصہ سنیں',
      parentCallbackBtn: 'استاد سے کال بیک کی درخواست',
      parentFeesTitle: 'تعاون کی رسیدیں اور تفصیلات',
      parentNoticesTitle: 'مدرسہ کے اعلانات',

      offlineSavedToast: 'یہ اندراج موبائل میں آف لائن محفوظ ہو گیا۔ سگنل آتے ہی خودکار سنک ہو جائے گا۔',
      syncSuccessToast: 'تمام آف لائن اندراجات مدرسہ کے مرکزی ریکارڈ میں سنک ہو گئے۔',
      authRequiredNotice: 'اس پورٹل کو کھولنے کے لیے مجاز کیمپس رول سے سائن ان کریں۔'
    }
  };

  function makeSurahWordList(meta, words) {
    const arr = words.map((w) => ({
      id: w.id,
      ayahRef: w.ayahRef,
      arabic: w.arabic,
      translit: w.translit
    }));
    Object.defineProperties(arr, {
      id: { value: meta.id, enumerable: false },
      name: { value: meta.name, enumerable: false },
      label: { value: meta.name, enumerable: false },
      nameAr: { value: meta.nameAr, enumerable: false },
      nameUr: { value: meta.nameUr, enumerable: false },
      para: { value: meta.para, enumerable: false },
      page: { value: meta.page, enumerable: false },
      ayahRange: { value: meta.ayahRange, enumerable: false },
      words: { get: () => arr, enumerable: false }
    });
    return arr;
  }

  /* Authentic 15-Line Indo-Pak Quran passages verified for AlQuran Neo v5x1:
     - U+0653 (ARABIC MADDAH ABOVE) = Madd Muttasil & Madd Lazim
     - U+06E4 (ARABIC SMALL HIGH MADDA) = Madd Munfasil
     - U+0670 (SUPERSCRIPT ALEF) = Khari Zabar
     - 100% complete tashkeel, jazm (U+0652), and shaddah (U+0651) */
  const MUSHAF_SURAH_META = {
    surah_67: {
      id: 'surah_67',
      name: 'Surah Al-Mulk (67:1-5)',
      nameAr: 'سُوْرَةُ الْمُلْكِ',
      nameUr: 'سورۃ الملک (67:1-5)',
      para: 29,
      page: 562,
      ayahRange: '67:1-5'
    },
    surah_1: {
      id: 'surah_1',
      name: 'Surah Al-Fatihah (1:1-7)',
      nameAr: 'سُوْرَةُ الْفَاتِحَةِ',
      nameUr: 'سورۃ الفاتحہ (1:1-7)',
      para: 1,
      page: 1,
      ayahRange: '1:1-7'
    },
    surah_2: {
      id: 'surah_2',
      name: 'Surah Al-Baqarah (2:1-5)',
      nameAr: 'سُوْرَةُ الْبَقَرَةِ',
      nameUr: 'سورۃ البقرہ (2:1-5)',
      para: 1,
      page: 2,
      ayahRange: '2:1-5'
    },
    surah_112: {
      id: 'surah_112',
      name: 'Surah Al-Ikhlas (112:1-4)',
      nameAr: 'سُوْرَةُ الْاِخْلَاصِ',
      nameUr: 'سورۃ الاخلاص (112:1-4)',
      para: 30,
      page: 604,
      ayahRange: '112:1-4'
    }
  };

  const MUSHAF_SURAHS = {
    surah_67: makeSurahWordList(MUSHAF_SURAH_META.surah_67, [
      { id: 's67_01', ayahRef: '0:0', arabic: 'بِسْمِ', translit: 'Bismi' },
      { id: 's67_02', ayahRef: '0:0', arabic: 'اللّٰهِ', translit: 'Allahi' },
      { id: 's67_03', ayahRef: '0:0', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's67_04', ayahRef: '0:0', arabic: 'الرَّحِیْمِ', translit: 'Ar-Rahimi' },

      { id: 's67_05', ayahRef: '67:1', arabic: 'تَبٰرَكَ', translit: 'Tabaraka' },
      { id: 's67_06', ayahRef: '67:1', arabic: 'الَّذِیْ', translit: 'Alladhi' },
      { id: 's67_07', ayahRef: '67:1', arabic: 'بِیَدِهِ', translit: 'Biyadihi' },
      { id: 's67_08', ayahRef: '67:1', arabic: 'الْمُلْكُ', translit: 'Al-Mulku' },
      { id: 's67_09', ayahRef: '67:1', arabic: 'وَهُوَ', translit: 'Wa-Huwa' },
      { id: 's67_10', ayahRef: '67:1', arabic: 'عَلٰی', translit: 'Ala' },
      { id: 's67_11', ayahRef: '67:1', arabic: 'كُلِّ', translit: 'Kulli' },
      { id: 's67_12', ayahRef: '67:1', arabic: 'شَیْءٍ', translit: 'Shayin' },
      { id: 's67_13', ayahRef: '67:1', arabic: 'قَدِیْرٌ', translit: 'Qadirun' },

      { id: 's67_14', ayahRef: '67:2', arabic: 'الَّذِیْ', translit: 'Alladhi' },
      { id: 's67_15', ayahRef: '67:2', arabic: 'خَلَقَ', translit: 'Khalaqa' },
      { id: 's67_16', ayahRef: '67:2', arabic: 'الْمَوْتَ', translit: 'Al-Mawta' },
      { id: 's67_17', ayahRef: '67:2', arabic: 'وَالْحَیٰوةَ', translit: 'Wal-Hayata' },
      { id: 's67_18', ayahRef: '67:2', arabic: 'لِیَبْلُوَكُمْ', translit: 'Liyabluwakum' },
      { id: 's67_19', ayahRef: '67:2', arabic: 'اَیُّكُمْ', translit: 'Ayyukum' },
      { id: 's67_20', ayahRef: '67:2', arabic: 'اَحْسَنُ', translit: 'Ahsanu' },
      { id: 's67_21', ayahRef: '67:2', arabic: 'عَمَلًا', translit: 'Amalan' },
      { id: 's67_22', ayahRef: '67:2', arabic: 'وَهُوَ', translit: 'Wa-Huwa' },
      { id: 's67_23', ayahRef: '67:2', arabic: 'الْعَزِیْزُ', translit: 'Al-Azizu' },
      { id: 's67_24', ayahRef: '67:2', arabic: 'الْغَفُوْرُ', translit: 'Al-Ghafuru' },

      { id: 's67_25', ayahRef: '67:3', arabic: 'الَّذِیْ', translit: 'Alladhi' },
      { id: 's67_26', ayahRef: '67:3', arabic: 'خَلَقَ', translit: 'Khalaqa' },
      { id: 's67_27', ayahRef: '67:3', arabic: 'سَبْعَ', translit: 'Saba' },
      { id: 's67_28', ayahRef: '67:3', arabic: 'سَمٰوٰتٍ', translit: 'Samawatin' },
      { id: 's67_29', ayahRef: '67:3', arabic: 'طِبَاقًا', translit: 'Tibaqan' },
      { id: 's67_30', ayahRef: '67:3', arabic: 'مَا', translit: 'Ma' },
      { id: 's67_31', ayahRef: '67:3', arabic: 'تَرٰی', translit: 'Tara' },
      { id: 's67_32', ayahRef: '67:3', arabic: 'فِیْ', translit: 'Fi' },
      { id: 's67_33', ayahRef: '67:3', arabic: 'خَلْقِ', translit: 'Khalqi' },
      { id: 's67_34', ayahRef: '67:3', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's67_35', ayahRef: '67:3', arabic: 'مِنْ', translit: 'Min' },
      { id: 's67_36', ayahRef: '67:3', arabic: 'تَفٰوُتٍ', translit: 'Tafawutin' },
      { id: 's67_37', ayahRef: '67:3', arabic: 'فَارْجِعِ', translit: 'Farjii' },
      { id: 's67_38', ayahRef: '67:3', arabic: 'الْبَصَرَ', translit: 'Al-Basara' },
      { id: 's67_39', ayahRef: '67:3', arabic: 'هَلْ', translit: 'Hal' },
      { id: 's67_40', ayahRef: '67:3', arabic: 'تَرٰی', translit: 'Tara' },
      { id: 's67_41', ayahRef: '67:3', arabic: 'مِنْ', translit: 'Min' },
      { id: 's67_42', ayahRef: '67:3', arabic: 'فُطُوْرٍ', translit: 'Futurin' },

      { id: 's67_43', ayahRef: '67:4', arabic: 'ثُمَّ', translit: 'Thumma' },
      { id: 's67_44', ayahRef: '67:4', arabic: 'ارْجِعِ', translit: 'Irjii' },
      { id: 's67_45', ayahRef: '67:4', arabic: 'الْبَصَرَ', translit: 'Al-Basara' },
      { id: 's67_46', ayahRef: '67:4', arabic: 'كَرَّتَیْنِ', translit: 'Karratayni' },
      { id: 's67_47', ayahRef: '67:4', arabic: 'یَنْقَلِبْ', translit: 'Yanqalib' },
      { id: 's67_48', ayahRef: '67:4', arabic: 'اِلَیْكَ', translit: 'Ilayka' },
      { id: 's67_49', ayahRef: '67:4', arabic: 'الْبَصَرُ', translit: 'Al-Basaru' },
      { id: 's67_50', ayahRef: '67:4', arabic: 'خَاسِئًا', translit: 'Khasian' },
      { id: 's67_51', ayahRef: '67:4', arabic: 'وَّهُوَ', translit: 'Wa-Huwa' },
      { id: 's67_52', ayahRef: '67:4', arabic: 'حَسِیْرٌ', translit: 'Hasirun' },

      { id: 's67_53', ayahRef: '67:5', arabic: 'وَلَقَدْ', translit: 'Walaqad' },
      { id: 's67_54', ayahRef: '67:5', arabic: 'زَیَّنَّا', translit: 'Zayyanna' },
      { id: 's67_55', ayahRef: '67:5', arabic: 'السَّمَآءَ', translit: 'As-Samaa-a' },
      { id: 's67_56', ayahRef: '67:5', arabic: 'الدُّنْیَا', translit: 'Ad-Dunya' },
      { id: 's67_57', ayahRef: '67:5', arabic: 'بِمَصَابِیْحَ', translit: 'Bimasabiha' },
      { id: 's67_58', ayahRef: '67:5', arabic: 'وَجَعَلْنٰهَا', translit: 'Wajaalnaha' },
      { id: 's67_59', ayahRef: '67:5', arabic: 'رُجُوْمًا', translit: 'Rujuman' },
      { id: 's67_60', ayahRef: '67:5', arabic: 'لِّلشَّیٰطِیْنِ', translit: 'Lish-Shayatini' },
      { id: 's67_61', ayahRef: '67:5', arabic: 'وَاَعْتَدْنَا', translit: 'Wa-Atadna' },
      { id: 's67_62', ayahRef: '67:5', arabic: 'لَهُمْ', translit: 'Lahum' },
      { id: 's67_63', ayahRef: '67:5', arabic: 'عَذَابَ', translit: 'Adhaba' },
      { id: 's67_64', ayahRef: '67:5', arabic: 'السَّعِیْرِ', translit: 'As-Sairi' }
    ]),

    surah_1: makeSurahWordList(MUSHAF_SURAH_META.surah_1, [
      { id: 's1_01', ayahRef: '1:1', arabic: 'بِسْمِ', translit: 'Bismi' },
      { id: 's1_02', ayahRef: '1:1', arabic: 'اللّٰهِ', translit: 'Allahi' },
      { id: 's1_03', ayahRef: '1:1', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's1_04', ayahRef: '1:1', arabic: 'الرَّحِیْمِ', translit: 'Ar-Rahimi' },

      { id: 's1_05', ayahRef: '1:2', arabic: 'اَلْحَمْدُ', translit: 'Al-Hamdu' },
      { id: 's1_06', ayahRef: '1:2', arabic: 'لِلّٰهِ', translit: 'Lillahi' },
      { id: 's1_07', ayahRef: '1:2', arabic: 'رَبِّ', translit: 'Rabbi' },
      { id: 's1_08', ayahRef: '1:2', arabic: 'الْعٰلَمِیْنَ', translit: 'Al-Alamina' },

      { id: 's1_09', ayahRef: '1:3', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's1_10', ayahRef: '1:3', arabic: 'الرَّحِیْمِ', translit: 'Ar-Rahimi' },

      { id: 's1_11', ayahRef: '1:4', arabic: 'مٰلِكِ', translit: 'Maliki' },
      { id: 's1_12', ayahRef: '1:4', arabic: 'یَوْمِ', translit: 'Yawmi' },
      { id: 's1_13', ayahRef: '1:4', arabic: 'الدِّیْنِ', translit: 'Ad-Dini' },

      { id: 's1_14', ayahRef: '1:5', arabic: 'اِیَّاكَ', translit: 'Iyyaka' },
      { id: 's1_15', ayahRef: '1:5', arabic: 'نَعْبُدُ', translit: 'Nabudu' },
      { id: 's1_16', ayahRef: '1:5', arabic: 'وَاِیَّاكَ', translit: 'Wa-Iyyaka' },
      { id: 's1_17', ayahRef: '1:5', arabic: 'نَسْتَعِیْنُ', translit: 'Nastainu' },

      { id: 's1_18', ayahRef: '1:6', arabic: 'اِهْدِنَا', translit: 'Ihdina' },
      { id: 's1_19', ayahRef: '1:6', arabic: 'الصِّرَاطَ', translit: 'As-Sirata' },
      { id: 's1_20', ayahRef: '1:6', arabic: 'الْمُسْتَقِیْمَ', translit: 'Al-Mustaqima' },

      { id: 's1_21', ayahRef: '1:7', arabic: 'صِرَاطَ', translit: 'Sirata' },
      { id: 's1_22', ayahRef: '1:7', arabic: 'الَّذِیْنَ', translit: 'Alladhina' },
      { id: 's1_23', ayahRef: '1:7', arabic: 'اَنْعَمْتَ', translit: 'Anamta' },
      { id: 's1_24', ayahRef: '1:7', arabic: 'عَلَیْهِمْ', translit: 'Alayhim' },
      { id: 's1_25', ayahRef: '1:7', arabic: 'غَیْرِ', translit: 'Ghayri' },
      { id: 's1_26', ayahRef: '1:7', arabic: 'الْمَغْضُوْبِ', translit: 'Al-Maghdubi' },
      { id: 's1_27', ayahRef: '1:7', arabic: 'عَلَیْهِمْ', translit: 'Alayhim' },
      { id: 's1_28', ayahRef: '1:7', arabic: 'وَلَا', translit: 'Wa-La' },
      { id: 's1_29', ayahRef: '1:7', arabic: 'الضَّآلِّیْنَ', translit: 'Ad-Daaallina' }
    ]),

    surah_2: makeSurahWordList(MUSHAF_SURAH_META.surah_2, [
      { id: 's2_01', ayahRef: '0:0', arabic: 'بِسْمِ', translit: 'Bismi' },
      { id: 's2_02', ayahRef: '0:0', arabic: 'اللّٰهِ', translit: 'Allahi' },
      { id: 's2_03', ayahRef: '0:0', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's2_04', ayahRef: '0:0', arabic: 'الرَّحِیْمِ', translit: 'Ar-Rahimi' },

      { id: 's2_05', ayahRef: '2:1', arabic: 'الٓمّٓ', translit: 'Alif-Laaam-Meeem' },

      { id: 's2_06', ayahRef: '2:2', arabic: 'ذٰلِكَ', translit: 'Dhalika' },
      { id: 's2_07', ayahRef: '2:2', arabic: 'الْكِتٰبُ', translit: 'Al-Kitabu' },
      { id: 's2_08', ayahRef: '2:2', arabic: 'لَا', translit: 'La' },
      { id: 's2_09', ayahRef: '2:2', arabic: 'رَیْبَ', translit: 'Rayba' },
      { id: 's2_10', ayahRef: '2:2', arabic: 'فِیْهِ', translit: 'Fihi' },
      { id: 's2_11', ayahRef: '2:2', arabic: 'هُدًی', translit: 'Hudan' },
      { id: 's2_12', ayahRef: '2:2', arabic: 'لِّلْمُتَّقِیْنَ', translit: 'Lil-Muttaqina' },

      { id: 's2_13', ayahRef: '2:3', arabic: 'الَّذِیْنَ', translit: 'Alladhina' },
      { id: 's2_14', ayahRef: '2:3', arabic: 'یُؤْمِنُوْنَ', translit: 'Yuminuna' },
      { id: 's2_15', ayahRef: '2:3', arabic: 'بِالْغَیْبِ', translit: 'Bil-Ghaybi' },
      { id: 's2_16', ayahRef: '2:3', arabic: 'وَیُقِیْمُوْنَ', translit: 'Wa-Yuqimuna' },
      { id: 's2_17', ayahRef: '2:3', arabic: 'الصَّلٰوةَ', translit: 'As-Salata' },
      { id: 's2_18', ayahRef: '2:3', arabic: 'وَمِمَّا', translit: 'Wa-Mimma' },
      { id: 's2_19', ayahRef: '2:3', arabic: 'رَزَقْنٰهُمْ', translit: 'Razaqnahum' },
      { id: 's2_20', ayahRef: '2:3', arabic: 'یُنْفِقُوْنَ', translit: 'Yunfiquna' },

      { id: 's2_21', ayahRef: '2:4', arabic: 'وَالَّذِیْنَ', translit: 'Walladhina' },
      { id: 's2_22', ayahRef: '2:4', arabic: 'یُؤْمِنُوْنَ', translit: 'Yuminuna' },
      { id: 's2_23', ayahRef: '2:4', arabic: 'بِمَاۤ', translit: 'Bimaaa' },
      { id: 's2_24', ayahRef: '2:4', arabic: 'اُنْزِلَ', translit: 'Unzila' },
      { id: 's2_25', ayahRef: '2:4', arabic: 'اِلَیْكَ', translit: 'Ilayka' },
      { id: 's2_26', ayahRef: '2:4', arabic: 'وَمَاۤ', translit: 'Wa-Maaa' },
      { id: 's2_27', ayahRef: '2:4', arabic: 'اُنْزِلَ', translit: 'Unzila' },
      { id: 's2_28', ayahRef: '2:4', arabic: 'مِنْ', translit: 'Min' },
      { id: 's2_29', ayahRef: '2:4', arabic: 'قَبْلِكَ', translit: 'Qablika' },
      { id: 's2_30', ayahRef: '2:4', arabic: 'وَبِالْاٰخِرَةِ', translit: 'Wa-Bil-Akhirati' },
      { id: 's2_31', ayahRef: '2:4', arabic: 'هُمْ', translit: 'Hum' },
      { id: 's2_32', ayahRef: '2:4', arabic: 'یُوْقِنُوْنَ', translit: 'Yuqinuna' },

      { id: 's2_33', ayahRef: '2:5', arabic: 'اُولٰٓىِٕكَ', translit: 'Ulaaa-ika' },
      { id: 's2_34', ayahRef: '2:5', arabic: 'عَلٰی', translit: 'Ala' },
      { id: 's2_35', ayahRef: '2:5', arabic: 'هُدًی', translit: 'Hudan' },
      { id: 's2_36', ayahRef: '2:5', arabic: 'مِّنْ', translit: 'Min' },
      { id: 's2_37', ayahRef: '2:5', arabic: 'رَّبِّهِمْ', translit: 'Rabbihim' },
      { id: 's2_38', ayahRef: '2:5', arabic: 'وَاُولٰٓىِٕكَ', translit: 'Wa-Ulaaa-ika' },
      { id: 's2_39', ayahRef: '2:5', arabic: 'هُمُ', translit: 'Humu' },
      { id: 's2_40', ayahRef: '2:5', arabic: 'الْمُفْلِحُوْنَ', translit: 'Al-Muflihuna' }
    ]),

    surah_112: makeSurahWordList(MUSHAF_SURAH_META.surah_112, [
      { id: 's112_01', ayahRef: '0:0', arabic: 'بِسْمِ', translit: 'Bismi' },
      { id: 's112_02', ayahRef: '0:0', arabic: 'اللّٰهِ', translit: 'Allahi' },
      { id: 's112_03', ayahRef: '0:0', arabic: 'الرَّحْمٰنِ', translit: 'Ar-Rahmani' },
      { id: 's112_04', ayahRef: '0:0', arabic: 'الرَّحِیْمِ', translit: 'Ar-Rahimi' },

      { id: 's112_05', ayahRef: '112:1', arabic: 'قُلْ', translit: 'Qul' },
      { id: 's112_06', ayahRef: '112:1', arabic: 'هُوَ', translit: 'Huwa' },
      { id: 's112_07', ayahRef: '112:1', arabic: 'اللّٰهُ', translit: 'Allahu' },
      { id: 's112_08', ayahRef: '112:1', arabic: 'اَحَدٌ', translit: 'Ahadun' },

      { id: 's112_09', ayahRef: '112:2', arabic: 'اَللّٰهُ', translit: 'Allahu' },
      { id: 's112_10', ayahRef: '112:2', arabic: 'الصَّمَدُ', translit: 'As-Samadu' },

      { id: 's112_11', ayahRef: '112:3', arabic: 'لَمْ', translit: 'Lam' },
      { id: 's112_12', ayahRef: '112:3', arabic: 'یَلِدْ', translit: 'Yalid' },
      { id: 's112_13', ayahRef: '112:3', arabic: 'وَلَمْ', translit: 'Wa-Lam' },
      { id: 's112_14', ayahRef: '112:3', arabic: 'یُوْلَدْ', translit: 'Yulad' },

      { id: 's112_15', ayahRef: '112:4', arabic: 'وَلَمْ', translit: 'Wa-Lam' },
      { id: 's112_16', ayahRef: '112:4', arabic: 'یَكُنْ', translit: 'Yakun' },
      { id: 's112_17', ayahRef: '112:4', arabic: 'لَّهٗ', translit: 'Lahu' },
      { id: 's112_18', ayahRef: '112:4', arabic: 'كُفُوًا', translit: 'Kufuwan' },
      { id: 's112_19', ayahRef: '112:4', arabic: 'اَحَدٌ', translit: 'Ahadun' }
    ])
  };

  let currentLang = 'en';
  try {
    const saved = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ur' || saved === 'en') {
      currentLang = saved;
    }
  } catch (_err) {
    currentLang = 'en';
  }

  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toArabicDigits(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)] || d);
  }

  function fmtInr(paise) {
    const raw = Number(paise);
    if (!Number.isFinite(raw)) return 'Rs. 0';
    const negative = raw < 0;
    const absPaise = Math.round(Math.abs(raw));
    const rupees = absPaise / 100;
    const hasFraction = absPaise % 100 !== 0;
    const formatted = rupees.toLocaleString('en-IN', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0
    });
    return (negative ? '-Rs. ' : 'Rs. ') + formatted;
  }

  function fmtDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function t(key, fallback) {
    const table = DICT[currentLang] || DICT.en;
    if (Object.prototype.hasOwnProperty.call(table, key)) {
      return table[key];
    }
    if (Object.prototype.hasOwnProperty.call(DICT.en, key)) {
      return DICT.en[key];
    }
    return fallback !== undefined ? fallback : key;
  }

  /* ------------------ SAFE DOMPARSER HTML RENDERER (DOM-SAFE REPLACECHILDREN) ------------------ */

  function isUnsafeUrl(rawVal) {
    const normalized = String(rawVal || '')
      .replace(/[\u0000-\u001F\u007F\s]+/g, '')
      .toLowerCase();
    return (
      normalized.startsWith('javascript:') ||
      normalized.startsWith('vbscript:') ||
      normalized.startsWith('data:text/html')
    );
  }

  function sanitizeElementAttrs(node) {
    const attrs = Array.from(node.attributes || []);
    for (let i = 0; i < attrs.length; i += 1) {
      const name = attrs[i].name.toLowerCase();
      const val = attrs[i].value || '';
      if (name.startsWith('on')) {
        node.removeAttribute(attrs[i].name);
      } else if (URL_ATTRS.has(name) && isUnsafeUrl(val)) {
        node.removeAttribute(attrs[i].name);
      } else if (name === 'style' && /(?:expression\s*\(|javascript:|vbscript:)/i.test(val)) {
        node.removeAttribute(attrs[i].name);
      }
    }
  }

  function sanitizeChildNode(child, stack) {
    if (child.nodeType !== 1) return;
    const tag = String(child.tagName || '').toLowerCase();
    if (FORBIDDEN_TAGS.has(tag)) {
      child.remove();
      return;
    }
    sanitizeElementAttrs(child);
    stack.push(child);
  }

  function sanitizeTree(root) {
    const stack = [root];
    while (stack.length > 0) {
      const current = stack.pop();
      const children = Array.from(current.childNodes || []);
      for (let i = children.length - 1; i >= 0; i -= 1) {
        sanitizeChildNode(children[i], stack);
      }
    }
  }

  function parseHtmlFragment(el, text) {
    const tag = el && el.tagName ? String(el.tagName).toUpperCase() : '';
    const parser = new DOMParser();
    if (tag === 'TBODY' || tag === 'THEAD' || tag === 'TFOOT') {
      const doc = parser.parseFromString('<table><tbody>' + text + '</tbody></table>', 'text/html');
      return doc.querySelector('tbody');
    }
    if (tag === 'TR') {
      const doc = parser.parseFromString('<table><tbody><tr>' + text + '</tr></tbody></table>', 'text/html');
      return doc.querySelector('tr');
    }
    if (tag === 'SELECT') {
      const doc = parser.parseFromString('<select>' + text + '</select>', 'text/html');
      return doc.querySelector('select');
    }
    const doc = parser.parseFromString(text, 'text/html');
    return doc && doc.body ? doc.body : null;
  }

  function renderHtml(el, html) {
    if (!el || typeof document === 'undefined') return;
    const text = html === null || html === undefined ? '' : String(html);
    if (!text) {
      el.replaceChildren();
      return;
    }
    if (typeof DOMParser === 'undefined') {
      el.textContent = text;
      return;
    }
    const container = parseHtmlFragment(el, text);
    if (!container) {
      el.replaceChildren();
      return;
    }
    sanitizeTree(container);
    const nodes = Array.from(container.childNodes).map((n) => document.importNode(n, true));
    el.replaceChildren(...nodes);
  }

  /* ------------------ LAZY URDU NASTALEEQ FONT LOADER ------------------ */

  function loadUrduFont() {
    if (typeof document === 'undefined') return Promise.resolve();
    if (urduFontPromise) return urduFontPromise;

    urduFontRequested = true;
    if (!document.getElementById('mqwsUrduFontStyle')) {
      const style = document.createElement('style');
      style.id = 'mqwsUrduFontStyle';
      style.textContent =
        "@font-face{font-family:'Jameel Noori Nastaleeq';src:url('fonts/JameelNooriNastaleeq.woff2') format('woff2');font-display:swap;}";
      if (document.head) {
        document.head.appendChild(style);
      }
    }

    const emitReady = () => {
      document.documentElement.classList.add('urdu-font-loaded');
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent('mqws:urdu-font-ready'));
      }
    };

    if (document.fonts && typeof document.fonts.load === 'function') {
      urduFontPromise = document.fonts
        .load("16px 'Jameel Noori Nastaleeq'")
        .then(() => document.fonts.ready)
        .then(emitReady)
        .catch(() => null);
      return urduFontPromise;
    }

    emitReady();
    urduFontPromise = Promise.resolve();
    return urduFontPromise;
  }

  /* ------------------ DETERMINISTIC VERIFICATION MATRIX SVG ------------------ */

  function hashCodeSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 0x9e3779b9;
  }

  function finderCellValue(r, c) {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= 14;
    const inBottomLeft = r >= 14 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return -1;

    const lr = r >= 14 ? r - 14 : r;
    const lc = c >= 14 ? c - 14 : c;
    const onBorder = lr === 0 || lr === 6 || lc === 0 || lc === 6;
    const inCenter = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
    return onBorder || inCenter ? 1 : 0;
  }

  function isQuietSeparator(r, c) {
    if ((r === 7 && c <= 7) || (c === 7 && r <= 7)) return true;
    if ((r === 7 && c >= 13) || (c === 13 && r <= 7)) return true;
    if ((r === 13 && c <= 7) || (c === 7 && r >= 13)) return true;
    return false;
  }

  function resolveQrCell(r, c, rng) {
    const finder = finderCellValue(r, c);
    if (finder !== -1) return finder === 1;
    if (isQuietSeparator(r, c)) return false;
    if (r === 6 || c === 6) return (r + c) % 2 === 0;
    rng.state ^= rng.state << 13;
    rng.state ^= rng.state >>> 17;
    rng.state ^= rng.state << 5;
    return ((rng.state >>> 0) & 1) === 1;
  }

  function buildQrRects(code) {
    const rng = { state: hashCodeSeed(String(code || 'MQWS')) };
    const rects = [];
    for (let r = 0; r < 21; r += 1) {
      for (let c = 0; c < 21; c += 1) {
        if (resolveQrCell(r, c, rng)) rects.push('<rect x="' + (c + 2) + '" y="' + (r + 2) + '" width="1" height="1" />');
      }
    }
    return rects.join('');
  }

  function renderQrSvg(code, size) {
    const dim = Math.max(48, Math.min(240, Number(size) || 84));
    const safeCode = String(code || 'MQWS-VERIFY');
    const label = esc('Verification code matrix for ' + safeCode);
    const rects = buildQrRects(safeCode);
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" width="' +
      dim +
      '" height="' +
      dim +
      '" role="img" aria-label="' +
      label +
      '" shape-rendering="crispEdges">' +
      '<title>' + label + '</title>' +
      '<rect x="0" y="0" width="25" height="25" fill="#FFFFFF" stroke="#07392C" stroke-width="0.6" />' +
      '<g fill="#07392C">' + rects + '</g>' +
      '</svg>'
    );
  }

  /* ------------------ UTF-8 BOM CSV DOWNLOAD WITH FORMULA GUARD ------------------ */

  function sanitizeCsvCell(val) {
    if (val === null || val === undefined) return '';
    let str = String(val);
    if (/^\s*[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function downloadCsv(filename, headers, rows) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
    const safeName = String(filename || 'mqws-export.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
    const finalName = safeName.toLowerCase().endsWith('.csv') ? safeName : safeName + '.csv';
    const headerLine = (Array.isArray(headers) ? headers : []).map(sanitizeCsvCell).join(',');
    const bodyLines = (Array.isArray(rows) ? rows : []).map((row) =>
      (Array.isArray(row) ? row : []).map(sanitizeCsvCell).join(',')
    );
    const csvContent = '\uFEFF' + [headerLine].concat(bodyLines).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = finalName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ------------------ DOM LANGUAGE APPLICATION ------------------ */

  function applyDOM(root) {
    if (typeof document === 'undefined') return;
    const isUr = currentLang === 'ur';
    if (isUr) {
      loadUrduFont();
    }
    document.documentElement.lang = isUr ? 'ur' : 'en';
    document.documentElement.dir = isUr ? 'rtl' : 'ltr';
    if (document.body) {
      document.body.classList.toggle('lang-ur', isUr);
    }
    const scope = root || document;
    const nodes = scope.querySelectorAll('[data-i18n]');
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      const key = el.getAttribute('data-i18n');
      if (!key) continue;
      el.textContent = t(key, el.textContent);
      el.classList.toggle('ur-text', isUr);
    }
    const btnLang = document.getElementById('btnLang');
    if (btnLang) {
      btnLang.setAttribute('aria-pressed', isUr ? 'true' : 'false');
      btnLang.classList.toggle('active', isUr);
    }
  }

  function persistLang(lang) {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, lang);
    } catch (_err) {
      /* ignore storage quota or private mode restrictions */
    }
  }

  function emitLangChange(lang) {
    if (typeof global.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
    const detail = { lang };
    global.dispatchEvent(new CustomEvent('mqws:lang-change', { detail }));
  }

  const api = {
    DICT,
    MUSHAF_SURAHS,
    MUSHAF_SURAH_META,
    t,
    esc,
    fmtInr,
    fmtDate,
    toArabicDigits,
    renderHtml,
    loadUrduFont,
    renderQrSvg,
    downloadCsv,
    applyDOM,
    get urduFontRequested() {
      return urduFontRequested;
    },
    get lang() {
      return currentLang;
    },
    set lang(next) {
      const normalized = next === 'ur' ? 'ur' : 'en';
      currentLang = normalized;
      persistLang(normalized);
      applyDOM();
      emitLangChange(normalized);
    }
  };

  global.MQWS_I18N = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => applyDOM());
    } else {
      applyDOM();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
