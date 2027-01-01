/* Madrasa Markazul Quran Was Sunnah - Portal 1: Public Home, Admissions, Transparent Needs Board & QR Verifier */
(function initMQWSPortalPublic(global) {
  'use strict';

  const SUBTABS = [
    { id: 'pub_home', en: 'Campus Home & Prayer Strip', ur: 'کیمپس ہوم اور اوقاتِ نماز' },
    { id: 'pub_admission', en: '10 Shawwal Admission Form', ur: '10 شوال داخلہ فارم' },
    { id: 'pub_needs', en: 'Transparent Needs Board', ur: 'شفاف ضروریات بورڈ' },
    { id: 'pub_verify', en: 'QR Receipt & Sanad Verifier', ur: 'رسید اور سند تصدیق' }
  ];

  const SAMPLE_CODES = [
    { code: 'MQWS-2026-LIL-001428', labelEn: 'Lillah Receipt', labelUr: 'للہ رسید' },
    { code: 'MQWS-2026-ZKT-000914', labelEn: 'Zakat Receipt', labelUr: 'زکوٰۃ رسید' },
    { code: 'SANAD-MQWS-HIFZ-1447-0051', labelEn: 'Hifz Sanad', labelUr: 'سندِ حفظ' }
  ];

  const state = {
    initialized: false,
    activeSubtab: 'pub_home',
    loading: false,
    overview: null,
    loadError: '',
    admissionResult: null,
    admissionDraft: {
      applicantNameEn: '',
      applicantNameUr: '',
      dob: '',
      programTrack: 'hifz',
      niosTargetClass: '6',
      waliName: '',
      waliWhatsapp: '+91',
      isHostelRequested: true,
      allergyHealthNotes: '',
      localGuardianContact: ''
    },
    contribDraft: {
      fundHead: 'lillah',
      needItemId: '',
      amountInr: '',
      bankUtrRef: '',
      donorName: '',
      donorWhatsapp: '+91',
      isAnonymous: false
    },
    contribResult: null,
    contribBlock: null,
    contribError: '',
    verifyCode: '',
    verifyLoading: false,
    verifyResult: null,
    verifyError: ''
  };

  function getI18n() {
    return global.MQWS_I18N || {
      lang: 'en',
      t: (_k, fb) => fb || '',
      esc: (v) => String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;'),
      fmtInr: (p) => 'Rs. ' + Math.round((Number(p) || 0) / 100).toLocaleString('en-IN'),
      fmtDate: (d) => String(d || '-')
    };
  }

  function getApi() {
    return global.MQWS_API;
  }

  function getApp() {
    return global.MQWS_APP || {};
  }

  function isUr() {
    return getI18n().lang === 'ur';
  }

  function bi(enText, urText) {
    return isUr() ? (urText || enText) : enText;
  }

  function esc(val) {
    return getI18n().esc(val);
  }

  function fmtRupees(inr) {
    const num = Number(inr);
    if (!Number.isFinite(num)) return getI18n().fmtInr(0);
    return getI18n().fmtInr(Math.round(num * 100));
  }

  function fmtMinor(paise) {
    return getI18n().fmtInr(Number(paise) || 0);
  }

  function fmtTime12h(raw) {
    const str = String(raw || '').trim();
    if (!str) return '-';
    if (/(AM|PM)$/i.test(str)) return str;
    const m = /^(\d{1,2}):(\d{2})$/.exec(str);
    if (!m) return str;
    let h = parseInt(m[1], 10);
    const mins = m[2];
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return String(h).padStart(2, '0') + ':' + mins + ' ' + suffix;
  }

  function toast(msg, type) {
    const app = getApp();
    if (typeof app.toast === 'function') {
      app.toast(msg, type || 'info');
    }
  }

  function openPrintModal(title, html) {
    const app = getApp();
    if (typeof app.openDetailModal === 'function') {
      app.openDetailModal(title, html);
      return;
    }
    const modal = document.getElementById('detailModal');
    const titleEl = document.getElementById('detailModalTitle');
    const bodyEl = document.getElementById('detailModalBody');
    if (modal && titleEl && bodyEl) {
      titleEl.textContent = title;
      bodyEl.innerHTML = html;
      modal.hidden = false;
    }
  }

  function fundHeadBadge(allowedHead) {
    const head = String(allowedHead || '').toLowerCase();
    if (head === 'lillah_only') {
      return '<span class="badge badge-gold">' + esc(bi('Lillah Only (Bank B)', 'صرف للہ (بینک B)')) + '</span>';
    }
    if (head === 'zakat_or_lillah') {
      return '<span class="badge badge-em">' + esc(bi('Zakat or Lillah (Tamleek Eligible)', 'زکوٰۃ یا للہ (قابلِ تملیک)')) + '</span>';
    }
    if (head === 'waqf_only') {
      return '<span class="badge badge-blue">' + esc(bi('Waqf Only (Bank C)', 'صرف وقف (بینک C)')) + '</span>';
    }
    return '<span class="badge">' + esc(head || 'General') + '</span>';
  }

  function trackLabel(track) {
    const t = String(track || '').toLowerCase();
    if (t === 'hifz') return bi('Hifz-ul-Quran', 'حفظ القرآن');
    if (t === 'nazirah_qaida') return bi('Nazirah & Noorani Qaida', 'ناظرہ اور نورانی قاعدہ');
    if (t === 'tajweed') return bi('Tajweed (Hafs / Hadar)', 'تجوید (حفص / حدر)');
    if (t === 'alimiyyat') return bi('Alimiyyat (Phase 2)', 'عالمیت (فیز 2)');
    if (t === 'ifta') return bi('Ifta (Phase 2)', 'افتاء (فیز 2)');
    return track || '-';
  }

  function credentialTypeLabel(credType) {
    const c = String(credType || '').toLowerCase();
    if (c === 'voluntary_receipt') return bi('Voluntary Contribution Receipt', 'رضاکارانہ تعاون کی رسید');
    if (c === 'sanad_hifz_quran') return bi('Sanad-e-Hifz-ul-Quran', 'سندِ حفظ القرآن');
    if (c === 'sanad_tajweed') return bi('Sanad-e-Tajweed', 'سندِ تجوید');
    if (c === 'sanad_nazirah') return bi('Certificate of Nazirah', 'سندِ ناظرہ');
    if (c === 'nios_completion') return bi('N.I.O.S. Completion Certificate', 'این آئی او ایس سرٹیفکیٹ');
    return credType || '-';
  }

  function getPanel() {
    return document.getElementById('panel-public');
  }

  async function loadOverview(force) {
    if (state.loading && !force) return;
    const api = getApi();
    if (!api) return;

    state.loading = true;
    state.loadError = '';
    try {
      const res = await api.get('/api/public/overview', { cacheKey: 'public_overview' });
      if (res && res.ok) {
        state.overview = res;
      } else {
        state.loadError = (res && res.error) || 'Could not load campus overview.';
      }
    } catch (_err) {
      state.loadError = 'Unable to reach Madrasa overview service.';
    } finally {
      state.loading = false;
    }
  }

  function renderSubtabs() {
    return (
      '<div class="subtabs no-print" role="tablist" aria-label="Public Portal Sections">' +
      SUBTABS.map((tab) => {
        const active = state.activeSubtab === tab.id;
        return (
          '<button type="button" role="tab" class="subtab-btn' + (active ? ' active' : '') + '"' +
          ' aria-selected="' + (active ? 'true' : 'false') + '"' +
          ' data-pub-subtab="' + esc(tab.id) + '">' +
          esc(bi(tab.en, tab.ur)) +
          '</button>'
        );
      }).join('') +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 1: CAMPUS HOME & PRAYER STRIP ------------------ */

  function renderHomeSubtab() {
    const ov = state.overview || {};
    const campus = ov.campus || {};
    const stats = ov.stats || {};
    const jt = ov.jamaatTimes || {};
    const ar = ov.annualReport || {};

    const totalActive = stats.totalActive != null ? stats.totalActive : 34;
    const hifzCount = stats.hifz != null ? stats.hifz : 14;
    const nazirahCount = stats.nazirahQaida != null ? stats.nazirahQaida : 13;
    const tajweedCount = stats.tajweed != null ? stats.tajweed : 7;
    const alumniArchive = stats.alumniCount != null ? stats.alumniCount : 5;

    const patronEn = campus.patronEn || 'Hazrat Maulana Syed Muhammad Talha Sahab Qasmi Naqshbandi Mujaddidi (D.B.)';
    const patronUr = campus.patronUr || 'حضرت مولانا سید محمد طلحہ صاحب قاسمی نقشبندی مجددی دامت برکاتہم';
    const addressEn = campus.addressEn || 'Khanqah Darul Ehsan, Quba Colony, Sulibele, Hoskote, Bengaluru 562129';
    const addressUr = campus.addressUr || 'خانقاہ دارالاحسان، قبا کالونی، سولی بیلے، ہوسکوٹہ، بنگلور ۵۶۲۱۲۹';
    const calendar = campus.academicCalendar || '10 Shawwal - 18 Ramadan';
    const hijriDate = ov.hijriDate || '1447 AH (Bengaluru)';

    const prayerSlots = [
      { key: 'fajr', en: 'Fajr', ur: 'فجر', val: fmtTime12h(jt.fajr || '05:15') },
      { key: 'zuhr', en: 'Zuhr', ur: 'ظہر', val: fmtTime12h(jt.zuhr || '13:15') },
      { key: 'asr', en: 'Asr', ur: 'عصر', val: fmtTime12h(jt.asr || '17:05') },
      { key: 'maghrib', en: 'Maghrib', ur: 'مغرب', val: fmtTime12h(jt.maghrib || '18:42') },
      { key: 'isha', en: 'Isha', ur: 'عشاء', val: fmtTime12h(jt.isha || '20:15') },
      { key: 'jummah', en: 'Jummah', ur: 'جمعہ', val: fmtTime12h(jt.jummah || jt.jumuah || '13:30') }
    ];

    const cacheBanner = ov._fromOfflineCache
      ? '<div class="no-student-banner"><strong>' + esc(bi('Offline Cached View:', 'آف لائن محفوظ شدہ منظر:')) + '</strong> ' +
        esc(bi('Showing the latest saved campus overview from this device.', 'اس ڈیوائس پر محفوظ آخری کیمپس رپورٹ دکھائی جا رہی ہے۔')) + '</div>'
      : '';

    const ackRows = Array.isArray(ar.recentAcknowledgements) && ar.recentAcknowledgements.length > 0
      ? ar.recentAcknowledgements.map((row) => (
          '<tr>' +
            '<td class="ltr-keep"><code>' + esc(row.receiptNo) + '</code></td>' +
            '<td>' + esc(row.donorLabel || 'Ahl-e-Khair (Anonymous)') + '</td>' +
            '<td><span class="badge ' + (row.bankBucket === 'BANK_C_WAQF' ? 'badge-blue' : 'badge-gold') + '">' +
              esc(row.bankBucket === 'BANK_C_WAQF' ? 'Bank C (Waqf)' : 'Bank B (Lillah)') +
            '</span></td>' +
            '<td class="num"><strong>' + esc(fmtRupees(row.amountInr)) + '</strong></td>' +
            '<td class="ltr-keep">' + esc(getI18n().fmtDate(row.recordedAt)) + '</td>' +
            '<td class="no-print"><button type="button" class="btn btn-outline btn-sm" data-pub-action="verify-code" data-code="' + esc(row.receiptNo) + '">' +
              esc(bi('Verify', 'تصدیق')) +
            '</button></td>' +
          '</tr>'
        )).join('')
      : '<tr><td colspan="6" class="empty-state">' + esc(bi('No recent acknowledgements recorded yet.', 'ابھی کوئی حالیہ اندراج موجود نہیں۔')) + '</td></tr>';

    return (
      cacheBanner +
      '<div class="hero">' +
        '<div>' +
          '<div class="row">' +
            '<span class="pill-gold">' + esc(bi('Est. ' + (campus.foundedYear || 2013) + ' | ' + calendar, 'قیام ' + (campus.foundedYear || 2013) + ' | ' + calendar)) + '</span>' +
            '<span class="pill-gold ltr-keep">' + esc(hijriDate) + '</span>' +
          '</div>' +
          '<div class="arabic" lang="ar" style="font-size:24px;color:#FDE68A;margin-top:10px;">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>' +
          '<h1>' + esc(campus.nameEn || 'Madrasa Markazul Quran Was Sunnah') + '</h1>' +
          '<div class="urdu" lang="ur" style="font-size:22px;color:#FDE68A;margin-bottom:8px;">' + esc(campus.nameUr || 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور') + '</div>' +
          '<p>' + esc(bi(addressEn, addressUr)) + '</p>' +
          '<p style="margin-bottom:14px;"><strong>' + esc(bi('Patron / Sarparast:', 'سرپرستِ اعلیٰ:')) + '</strong> ' +
            esc(patronEn) + ' <span class="urdu" lang="ur" style="color:#FDE68A;margin-inline-start:6px;">' + esc(patronUr) + '</span>' +
          '</p>' +
          '<div class="row">' +
            '<button type="button" class="btn btn-gold" data-pub-subtab="pub_admission">' + esc(bi('Apply for 10 Shawwal Admission', '10 شوال داخلہ فارم')) + '</button>' +
            '<button type="button" class="btn btn-ghost" data-pub-subtab="pub_needs">' + esc(bi('Transparent Needs Board', 'شفاف ضروریات بورڈ')) + '</button>' +
            '<button type="button" class="btn btn-ghost" data-pub-subtab="pub_verify">' + esc(bi('Verify Receipt / Sanad', 'رسید / سند تصدیق')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div style="font-size:12px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;color:#FDE68A;margin-bottom:8px;">' +
            esc(bi('Khanqah Darul Ehsan - Daily Jamaat Times (Bengaluru)', 'خانقاہ دارالاحسان - روزانہ اوقاتِ جماعت (بنگلور)')) +
          '</div>' +
          '<div class="hero-stats">' +
            prayerSlots.map((p) => (
              '<div class="stat-box">' +
                '<div class="stat-val ltr-keep">' + esc(p.val) + '</div>' +
                '<div class="stat-lbl">' + esc(p.en) + ' <span class="urdu" lang="ur" style="margin-inline-start:4px;">' + esc(p.ur) + '</span></div>' +
              '</div>'
            )).join('') +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="kpi-card">' +
          '<div class="kpi-lbl">' + esc(bi('Active Residential Students', 'فعال اقامتی طلبہ')) + '</div>' +
          '<div class="kpi-val">' + esc(totalActive) + '</div>' +
          '<div class="kpi-sub">' + esc(bi(
            hifzCount + ' Hifz | ' + nazirahCount + ' Nazirah & Qaida | ' + tajweedCount + ' Tajweed',
            hifzCount + ' حفظ | ' + nazirahCount + ' ناظرہ و قاعدہ | ' + tajweedCount + ' تجوید'
          )) + '</div>' +
        '</div>' +
        '<div class="kpi-card gold">' +
          '<div class="kpi-lbl">' + esc(bi('Integrated Schooling', 'مربوط عصری تعلیم')) + '</div>' +
          '<div class="kpi-val">N.I.O.S. 1-10</div>' +
          '<div class="kpi-sub">' + esc(bi('English, Math, Science & Urdu along with Hifz/Tajweed', 'حفظ و تجوید کے ساتھ انگریزی، ریاضی، سائنس اور اردو')) + '</div>' +
        '</div>' +
        '<div class="kpi-card blue">' +
          '<div class="kpi-lbl">' + esc(bi('Alumni Since 2013', 'فضلاء (2013 سے)')) + '</div>' +
          '<div class="kpi-val">~50</div>' +
          '<div class="kpi-sub">' + esc(bi(
            alumniArchive + ' digitized archive records | ' + (ar.verifiedCredentialsCount || 0) + ' QR credentials active',
            alumniArchive + ' ڈیجیٹل ریکارڈز | ' + (ar.verifiedCredentialsCount || 0) + ' مصدقہ اسناد و رسیدیں'
          )) + '</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-lbl">' + esc(bi('Campus Digital Ethos', 'کیمپس ڈیجیٹل اصول')) + '</div>' +
          '<div class="kpi-val" style="font-size:20px;">' + esc(bi('Zero Student Phones', 'طلبہ کے لیے موبائل نہیں')) + '</div>' +
          '<div class="kpi-sub"><span class="badge badge-em">' + esc(bi('100% Physical Offline Residential Campus', '100 فیصد اقامتی آف لائن مدرسہ')) + '</span></div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('Dignified Ethos & Annual Financial Stewardship Summary', 'باوقار اصول اور سالانہ مالی امانت داری کا خلاصہ')) + '</h2>' +
            '<p class="help-text" style="margin:4px 0 0;">' + esc(bi(
              'Strict 3-bucket Shariah segregation: Bank A (Zakat Tamleek) is never mixed with Bank B (Lillah) or Bank C (Waqf).',
              'سخت شرعی تفریق: بینک A (زکوٰۃ تملیک) کو کبھی بینک B (للہ) یا بینک C (وقف) کے ساتھ نہیں ملایا جاتا۔'
            )) + '</p>' +
          '</div>' +
          '<div class="row">' +
            '<button type="button" class="btn btn-gold btn-sm" data-pub-action="print-annual-report">' +
              esc(bi('Print A4 Annual Report Summary', 'A4 سالانہ رپورٹ پرنٹ کریں')) +
            '</button>' +
          '</div>' +
        '</div>' +

        '<div class="grid-3" style="margin-bottom:16px;">' +
          '<div class="kpi-card" style="margin-bottom:0;">' +
            '<div class="kpi-lbl">' + esc(bi('Bank A - Zakat (Tamleek Only)', 'بینک A - زکوٰۃ (صرف تملیک)')) + '</div>' +
            '<div class="kpi-val">' + esc(fmtRupees(ar.zakatReceiptsInr)) + '</div>' +
            '<div class="kpi-sub">' + esc(bi(
              'Disbursed via signed Tamleek: ' + fmtRupees(ar.zakatDisbursedInr) + ' (' + (ar.zakatDisbursedCount || 0) + ' deeds)',
              'مصدقہ تملیک ادائیگی: ' + fmtRupees(ar.zakatDisbursedInr)
            )) + '</div>' +
          '</div>' +
          '<div class="kpi-card gold" style="margin-bottom:0;">' +
            '<div class="kpi-lbl">' + esc(bi('Bank B - Lillah & Matbakh', 'بینک B - للہ اور مطبخ')) + '</div>' +
            '<div class="kpi-val">' + esc(fmtRupees(ar.lillahReceiptsInr)) + '</div>' +
            '<div class="kpi-sub">' + esc(bi('Utilities, teachers, 3 meals, fruit, library & equipment', 'بجلی، اساتذہ، تین وقت طعام، پھل، کتب خانہ اور سامان')) + '</div>' +
          '</div>' +
          '<div class="kpi-card blue" style="margin-bottom:0;">' +
            '<div class="kpi-lbl">' + esc(bi('Bank C - Waqf Capital Reserve', 'بینک C - وقف اثاثہ')) + '</div>' +
            '<div class="kpi-val">' + esc(fmtRupees(ar.waqfReceiptsInr)) + '</div>' +
            '<div class="kpi-sub">' + esc(bi('Durable campus facilities & Phase 2 labs endowment', 'مستقل کیمپس عمارت اور فیز 2 لیبز وقف')) + '</div>' +
          '</div>' +
        '</div>' +

        '<h3 style="margin:12px 0 8px;font-size:15px;color:var(--emerald-dark);">' +
          esc(bi('Recent Anonymized & Voluntary Acknowledgements', 'حالیہ رضاکارانہ تعاون کی مصدقہ رسیدیں')) +
        '</h3>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr>' +
              '<th>' + esc(bi('Receipt Serial', 'رسید نمبر')) + '</th>' +
              '<th>' + esc(bi('Donor / Well-Wisher', 'معاون')) + '</th>' +
              '<th>' + esc(bi('Segregated Bank', 'بینک کھاتہ')) + '</th>' +
              '<th class="num">' + esc(bi('Amount', 'رقم')) + '</th>' +
              '<th>' + esc(bi('Date', 'تاریخ')) + '</th>' +
              '<th class="no-print">' + esc(bi('Action', 'عمل')) + '</th>' +
            '</tr></thead>' +
            '<tbody>' + ackRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 2: 10 SHAWWAL RESIDENTIAL ADMISSION FORM ------------------ */

  function renderAdmissionSubtab() {
    const d = state.admissionDraft;
    const res = state.admissionResult;

    const confirmationHtml = res
      ? '<div class="card" style="border:2px solid var(--emerald);background:var(--emerald-soft);">' +
          '<div class="card-head">' +
            '<div>' +
              '<span class="badge badge-em">' + esc(bi('Application Received & Queued', 'درخواست موصول ہو گئی')) + '</span>' +
              '<h3 class="card-title" style="margin-top:6px;">' + esc(bi('10 Shawwal Residential Admission Confirmation', '10 شوال اقامتی داخلہ تصدیقی رسید')) + '</h3>' +
            '</div>' +
            '<button type="button" class="btn btn-gold btn-sm" data-pub-action="print-admission-slip">' +
              esc(bi('Print Confirmation Slip', 'تصدیقی سلپ پرنٹ کریں')) +
            '</button>' +
          '</div>' +
          '<div class="grid-3">' +
            '<div><div class="help-text">' + esc(bi('Application Reference No.', 'درخواست ریفرنس نمبر')) + '</div><div class="ltr-keep" style="font-size:19px;font-weight:800;color:var(--emerald-dark);">' + esc(res.referenceNo) + '</div></div>' +
            '<div><div class="help-text">' + esc(bi('4-Digit Verification OTP Preview', '4 ہندسوں کا تصدیقی او ٹی پی')) + '</div><div class="gate-pass-otp ltr-keep">' + esc(res.otpPreview) + '</div></div>' +
            '<div><div class="help-text">' + esc(bi('Target Academic Year', 'تعلیمی سال')) + '</div><div style="font-weight:700;">' + esc(res.targetHijriYear || '1447-1448') + ' (10 Shawwal)</div></div>' +
          '</div>' +
          '<p class="help-text" style="margin:10px 0 0;color:var(--emerald-dark);">' +
            esc(bi(
              'A bilingual WhatsApp welcome notification has been queued to ' + (res.submittedWaliWhatsapp || 'the Wali WhatsApp number') + '. Please bring original birth certificate & previous school/maktab record for the entrance interview.',
              'والدین کے واٹس ایپ پر دو لسانی پیغام قطار میں شامل کر دیا گیا ہے۔ انٹرویو کے وقت تاریخِ پیدائش اور گزشتہ تعلیمی کاغذات ساتھ لائیں۔'
            )) +
          '</p>' +
        '</div>'
      : '';

    let niosOptions = '';
    for (let c = 1; c <= 10; c += 1) {
      niosOptions += '<option value="' + c + '"' + (String(d.niosTargetClass) === String(c) ? ' selected' : '') + '>N.I.O.S. Class ' + c + '</option>';
    }

    return (
      '<div class="no-student-banner">' +
        '<div><strong>' + esc(bi('10 Shawwal Residential Intake (Academic Year: 10 Shawwal - 18 Ramadan):', '10 شوال اقامتی داخلہ (تعلیمی سال: 10 شوال تا 18 رمضان):')) + '</strong> ' +
        esc(bi(
          'Residential campus at Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129. Zero student mobile phones permitted in Darul Iqamah.',
          'خانقاہ دارالاحسان، سولی بیلے، ہوسکوٹہ، بنگلور 562129 میں مکمل اقامتی نظم۔ دارالاقامہ میں طلبہ کے لیے موبائل فون سختی سے ممنوع ہے۔'
        )) + '</div>' +
      '</div>' +
      confirmationHtml +
      '<div class="card">' +
        '<div class="card-head">' +
          '<h2 class="card-title">' + esc(bi('New Residential Admission Inquiry Form', 'نئے اقامتی داخلے کی درخواست کا فارم')) + '</h2>' +
          '<span class="badge badge-gold">10 Shawwal 1447-1448</span>' +
        '</div>' +
        '<form id="pubAdmissionForm" class="form-grid">' +
          '<div class="field">' +
            '<label for="admNameEn" class="field-label">' + esc(bi('Student Full Name (English) *', 'طالب علم کا پورا نام (انگریزی) *')) + '</label>' +
            '<input type="text" id="admNameEn" name="applicantNameEn" class="input" required minlength="2" maxlength="120" value="' + esc(d.applicantNameEn) + '" placeholder="e.g. Muhammad Bilal Ahmad" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="admNameUr" class="field-label">' + esc(bi('Student Full Name (Urdu)', 'طالب علم کا نام (اردو)')) + '</label>' +
            '<input type="text" id="admNameUr" name="applicantNameUr" class="input urdu" dir="rtl" maxlength="160" value="' + esc(d.applicantNameUr) + '" placeholder="مثلاً محمد بلال احمد" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="admDob" class="field-label">' + esc(bi('Date of Birth *', 'تاریخِ پیدائش *')) + '</label>' +
            '<input type="date" id="admDob" name="dob" class="input ltr-keep" required value="' + esc(d.dob) + '" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="admTrack" class="field-label">' + esc(bi('Integrated Deeni Track *', 'دینی تعلیمی شعبہ *')) + '</label>' +
            '<select id="admTrack" name="programTrack" class="select" required>' +
              '<option value="hifz"' + (d.programTrack === 'hifz' ? ' selected' : '') + '>' + esc(bi('Hifz-ul-Quran (15-Line IndoPak)', 'حفظ القرآن (15 سطری)')) + '</option>' +
              '<option value="nazirah_qaida"' + (d.programTrack === 'nazirah_qaida' ? ' selected' : '') + '>' + esc(bi('Nazirah & Noorani Qaida', 'ناظرہ اور نورانی قاعدہ')) + '</option>' +
              '<option value="tajweed"' + (d.programTrack === 'tajweed' ? ' selected' : '') + '>' + esc(bi('Tajweed (Hafs / Hadar)', 'تجوید (حفص / حدر)')) + '</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="admNios" class="field-label">' + esc(bi('N.I.O.S. Target Class (1-10) *', 'این آئی او ایس مطلوبہ کلاس (1 تا 10) *')) + '</label>' +
            '<select id="admNios" name="niosTargetClass" class="select" required>' + niosOptions + '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="admWali" class="field-label">' + esc(bi('Father / Wali Full Name *', 'والد / ولی کا پورا نام *')) + '</label>' +
            '<input type="text" id="admWali" name="waliName" class="input" required minlength="2" maxlength="120" value="' + esc(d.waliName) + '" placeholder="e.g. Janab Abdul Kareem" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="admWhatsapp" class="field-label">' + esc(bi('Father / Wali WhatsApp (+91...) *', 'والد / ولی واٹس ایپ نمبر (+91...) *')) + '</label>' +
            '<input type="tel" id="admWhatsapp" name="waliWhatsapp" class="input ltr-keep" required value="' + esc(d.waliWhatsapp) + '" placeholder="+919845001122" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="admGuardian" class="field-label">' + esc(bi('Local Bengaluru / Hoskote Guardian Contact', 'مقامی بنگلور / ہوسکوٹہ سرپرست رابطہ')) + '</label>' +
            '<input type="text" id="admGuardian" name="localGuardianContact" class="input" maxlength="160" value="' + esc(d.localGuardianContact) + '" placeholder="Name & phone in Bengaluru/Hoskote" />' +
          '</div>' +
          '<div class="field field-full">' +
            '<label for="admAllergy" class="field-label">' + esc(bi('Allergy / Medical / Dietary Notes', 'الرجی / طبی یا غذائی احتیاط')) + '</label>' +
            '<textarea id="admAllergy" name="allergyHealthNotes" class="textarea" maxlength="300" placeholder="List any food allergies, asthma inhaler, or regular medication (or type None)">' + esc(d.allergyHealthNotes) + '</textarea>' +
          '</div>' +
          '<div class="field field-full">' +
            '<label class="row" style="cursor:pointer;font-weight:700;">' +
              '<input type="checkbox" id="admHostel" name="isHostelRequested"' + (d.isHostelRequested ? ' checked' : '') + ' style="width:18px;height:18px;" />' +
              '<span>' + esc(bi('Request Darul Iqamah Residential Seat (Boarding, 3 Meals, Evening Fruit & Weekly Biryani)', 'دارالاقامہ اقامتی نشست درکار ہے (رہائش، تین وقت طعام، شام کے پھل اور ہفتہ وار بریانی)')) + '</span>' +
            '</label>' +
          '</div>' +
          '<div id="pubAdmissionErr" class="error-text" hidden></div>' +
          '<div class="form-actions">' +
            '<button type="submit" class="btn btn-emerald btn-lg">' + esc(bi('Submit 10 Shawwal Admission Inquiry', '10 شوال داخلہ درخواست جمع کریں')) + '</button>' +
            '<button type="button" class="btn btn-outline" data-pub-action="reset-admission">' + esc(bi('Clear Form', 'فارم صاف کریں')) + '</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 3: TRANSPARENT NEEDS BOARD & SHARIAH COOPERATION ------------------ */

  function renderNeedsSubtab() {
    const ov = state.overview || {};
    const needs = Array.isArray(ov.needsBoard) ? ov.needsBoard : [];
    const cd = state.contribDraft;

    const selectedNeedObj = needs.find((n) => n.id === cd.needItemId) || null;
    const preWarnNonTamleek = Boolean(
      cd.fundHead === 'zakat' &&
      selectedNeedObj &&
      (selectedNeedObj.allowed_fund_head === 'lillah_only' || selectedNeedObj.allowed_fund_head === 'waqf_only')
    );

    const needsCardsHtml = needs.length > 0
      ? '<div class="grid-2" style="margin-bottom:20px;">' +
          needs.map((item) => {
            const pct = Number(item.progressPct || 0);
            const isSelected = cd.needItemId === item.id;
            const titleText = bi(item.title_en, item.title_ur || item.title_en);
            const descText = bi(item.description_en, item.description_ur || item.description_en);
            return (
              '<div class="card" style="margin-bottom:0;' + (isSelected ? 'border:2px solid var(--emerald);' : '') + '">' +
                '<div class="row-between" style="margin-bottom:8px;">' +
                  fundHeadBadge(item.allowed_fund_head) +
                  '<span class="badge ' + (item.status === 'fulfilled' ? 'badge-em' : 'badge-blue') + '">' +
                    esc(item.status === 'fulfilled' ? bi('Fulfilled', 'مکمل') : pct + '%') +
                  '</span>' +
                '</div>' +
                '<h3 class="card-title" style="font-size:16px;">' + esc(titleText) + '</h3>' +
                (isUr() ? '' : (item.title_ur ? '<div class="urdu" lang="ur" style="font-size:15px;color:var(--muted);">' + esc(item.title_ur) + '</div>' : '')) +
                '<p class="help-text" style="margin:6px 0 10px;">' + esc(descText) + '</p>' +
                '<div class="needs-progress" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
                  '<span style="width:' + pct + '%;"></span>' +
                '</div>' +
                '<div class="row-between" style="font-size:13px;margin-bottom:12px;">' +
                  '<span><strong>' + esc(fmtRupees(item.fulfilledInr)) + '</strong> ' + esc(bi('received', 'موصول')) + '</span>' +
                  '<span>' + esc(bi('Target:', 'ہدف:')) + ' <strong>' + esc(fmtRupees(item.targetInr)) + '</strong></span>' +
                '</div>' +
                '<div class="row-between">' +
                  '<span class="help-text">' + esc(bi('Remaining: ' + fmtRupees(item.remainingInr), 'باقی: ' + fmtRupees(item.remainingInr))) + '</span>' +
                  '<button type="button" class="btn btn-emerald btn-sm" data-pub-action="support-need" data-need-id="' + esc(item.id) + '">' +
                    esc(bi('Support This Need', 'اس ضرورت میں تعاون کریں')) +
                  '</button>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>'
      : '<div class="card empty-state">' + esc(bi('Loading Transparent Needs Board items...', 'شفاف ضروریات بورڈ لوڈ ہو رہا ہے...')) + '</div>';

    const needOptionsHtml =
      '<option value="">' + esc(bi('-- General Madrasa Stewardship (No Specific Item) --', '-- عمومی مدرسہ تعاون (کوئی مخصوص شے نہیں) --')) + '</option>' +
      needs.map((n) => (
        '<option value="' + esc(n.id) + '"' + (cd.needItemId === n.id ? ' selected' : '') + '>' +
          esc(n.title_en) + ' [' + esc(n.allowed_fund_head) + ']' +
        '</option>'
      )).join('');

    const blockBannerHtml = state.contribBlock
      ? '<div class="shariah-banner block" role="alert">' +
          '<div>' +
            '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">' +
              esc(bi('HTTP 422 SHARIAH FIREWALL BLOCK - HANAFI ZAKAT TAMLEEK PROTECTION', 'HTTP 422 شرعی فائر وال بلاک - فقہ حنفی تملیک تحفظ')) +
            '</div>' +
            '<div>' + esc(state.contribBlock.error || state.contribBlock.reasonEn || '') + '</div>' +
            (state.contribBlock.reasonUr
              ? '<div class="urdu" lang="ur" style="margin-top:6px;font-weight:400;">' + esc(state.contribBlock.reasonUr) + '</div>'
              : '') +
            '<div class="row" style="margin-top:10px;">' +
              '<button type="button" class="btn btn-gold btn-sm" data-pub-action="switch-to-lillah">' +
                esc(bi('Switch Fund Head to Lillah (Bank B)', 'فنڈ کو للہ (بینک B) پر منتقل کریں')) +
              '</button>' +
              '<button type="button" class="btn btn-outline btn-sm" data-pub-action="switch-to-waqf">' +
                esc(bi('Switch to Waqf (Bank C)', 'وقف (بینک C) پر منتقل کریں')) +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      : (preWarnNonTamleek
        ? '<div class="shariah-banner block">' +
            '<div><strong>' + esc(bi('Hanafi Shariah Notice:', 'فقہ حنفی تنبیہ:')) + '</strong> ' +
            esc(bi(
              'You selected Zakat (Bank A) for a non-Tamleek item (' + selectedNeedObj.title_en + '). Submitting will trigger the live HTTP 422 Shariah Firewall block to protect Zakat sanctity.',
              'آپ نے غیر تملیکی شے کے لیے زکوٰۃ منتخب کی ہے۔ جمع کرنے پر شرعی فائر وال (HTTP 422) زکوٰۃ کے تحفظ کے لیے اسے روک دے گا۔'
            )) + '</div>' +
          '</div>'
        : '');

    const receiptResultHtml = state.contribResult
      ? '<div class="shariah-banner allow" style="flex-direction:column;">' +
          '<div class="row-between" style="width:100%;">' +
            '<div>' +
              '<span class="badge badge-em">' + esc(bi('Verified Cryptographic Receipt Issued', 'مصدقہ کرپٹوگرافک رسید جاری')) + '</span>' +
              '<h3 style="margin:6px 0 2px;color:var(--emerald-dark);">' + esc(state.contribResult.receiptNo) + '</h3>' +
            '</div>' +
            '<div style="font-size:20px;font-weight:800;color:var(--emerald-dark);">' + esc(fmtRupees(state.contribResult.amountInr)) + '</div>' +
          '</div>' +
          '<div style="font-size:13px;width:100%;">' +
            '<strong>' + esc(bi('Segregated Bank Bucket:', 'بینک کھاتہ:')) + '</strong> ' + esc(state.contribResult.bankBucket) +
            ' | <strong>' + esc(bi('Fund Head:', 'مد:')) + '</strong> ' + esc(String(state.contribResult.fundHead || '').toUpperCase()) +
          '</div>' +
          '<div class="ltr-keep" style="font-size:12px;word-break:break-all;background:#FFFFFF;padding:8px 10px;border-radius:8px;border:1px solid var(--emerald-border);width:100%;">' +
            '<strong>SHA-256 Verify Hash:</strong> <code>' + esc(state.contribResult.verifyHash) + '</code>' +
          '</div>' +
          '<div class="row" style="margin-top:4px;">' +
            '<button type="button" class="btn btn-emerald btn-sm" data-pub-action="verify-code" data-code="' + esc(state.contribResult.receiptNo) + '">' +
              esc(bi('Verify This Receipt Now', 'ابھی اس رسید کی تصدیق کریں')) +
            '</button>' +
            '<button type="button" class="btn btn-gold btn-sm" data-pub-action="print-contrib-receipt">' +
              esc(bi('Print A4 Receipt', 'A4 رسید پرنٹ کریں')) +
            '</button>' +
          '</div>' +
        '</div>'
      : '';

    return (
      '<div class="shariah-banner allow">' +
        '<div>' +
          '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">' +
            esc(bi(
              'Hazrat Thanwi (R.A.) & Hazrat Hardoi (R.A.) Zero-Begging Ethos (Istighna)',
              'حضرت تھانویؒ اور حضرت ہردوئیؒ کا استغناء اور بغیر تقاضا اصول'
            )) +
          '</div>' +
          '<div>' + esc(bi(
            'Madrasa Markazul Quran Was Sunnah strictly avoids aggressive solicitation or door-to-door begging. Genuine campus needs are displayed transparently for voluntary Ahl-e-Khair cooperation only. Bank A (Zakat - Hanafi Tamleek) is strictly segregated from Bank B (Lillah) and Bank C (Waqf).',
            'مدرسہ مرکز القرآن والسنہ ہر قسم کے تقاضا اور سوال سے اجتناب کرتا ہے۔ کیمپس کی حقیقی ضروریات صرف اہلِ خیر کے رضاکارانہ تعاون کے لیے شفاف انداز میں پیش کی جاتی ہیں۔ بینک A (زکوٰۃ تملیک)، بینک B (للہ) اور بینک C (وقف) مکمل طور پر الگ ہیں۔'
          )) + '</div>' +
        '</div>' +
      '</div>' +

      '<div class="sec-head">' +
        '<div>' +
          '<h2>' + esc(bi('Live Campus Needs Board', 'لائیو کیمپس ضروریات بورڈ')) + '</h2>' +
          '<p>' + esc(bi('Tap "Support This Need" on any item to pre-fill the voluntary cooperation form below.', 'نیچے تعاون فارم بھرنے کے لیے کسی بھی ضرورت پر "تعاون کریں" دبائیں۔')) + '</p>' +
        '</div>' +
      '</div>' +
      needsCardsHtml +

      '<div class="card" id="pubContribCard">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('Voluntary Contribution & Instant SHA-256 Receipt', 'رضاکارانہ تعاون اور فوری مصدقہ رسید')) + '</h2>' +
            '<p class="help-text" style="margin:3px 0 0;">' + esc(bi(
              'Record a direct Bank IFSC / UPI transfer and receive a cryptographically verifiable QR receipt.',
              'براہِ راست بینک یا یو پی آئی منتقلی درج کریں اور کرپٹوگرافک مصدقہ رسید حاصل کریں۔'
            )) + '</p>' +
          '</div>' +
          '<span class="badge badge-em">' + esc(bi('Live Hanafi Zakat Firewall Active', 'حنفی زکوٰۃ فائر وال فعال')) + '</span>' +
        '</div>' +
        blockBannerHtml +
        receiptResultHtml +
        (state.contribError ? '<div class="error-text" style="margin-bottom:12px;">' + esc(state.contribError) + '</div>' : '') +
        '<form id="pubContribForm" class="form-grid">' +
          '<div class="field">' +
            '<label for="conFundHead" class="field-label">' + esc(bi('Segregated Fund Head *', 'شرعی فنڈ مد *')) + '</label>' +
            '<select id="conFundHead" name="fundHead" class="select" required>' +
              '<option value="zakat"' + (cd.fundHead === 'zakat' ? ' selected' : '') + '>' + esc(bi('Zakat (Bank A - Mustahiq Tamleek Only)', 'زکوٰۃ (بینک A - صرف مستحق تملیک)')) + '</option>' +
              '<option value="lillah"' + (cd.fundHead === 'lillah' ? ' selected' : '') + '>' + esc(bi('Lillah / Sadaqah Nafl (Bank B - Campus & Matbakh)', 'للہ / نفلی صدقہ (بینک B - کیمپس و مطبخ)')) + '</option>' +
              '<option value="waqf"' + (cd.fundHead === 'waqf' ? ' selected' : '') + '>' + esc(bi('Waqf Endowment (Bank C - Permanent Assets)', 'وقف فنڈ (بینک C - مستقل اثاثے)')) + '</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="conNeedItem" class="field-label">' + esc(bi('Linked Need Item', 'متعلقہ ضرورت')) + '</label>' +
            '<select id="conNeedItem" name="needItemId" class="select">' + needOptionsHtml + '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="conAmount" class="field-label">' + esc(bi('Amount (INR) *', 'رقم (روپے) *')) + '</label>' +
            '<input type="number" id="conAmount" name="amountInr" class="input ltr-keep" required min="1" max="10000000" step="1" value="' + esc(cd.amountInr) + '" placeholder="e.g. 5000" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="conUtr" class="field-label">' + esc(bi('Bank IFSC / UPI UTR Reference', 'بینک یا یو پی آئی UTR ریفرنس')) + '</label>' +
            '<input type="text" id="conUtr" name="bankUtrRef" class="input ltr-keep" maxlength="80" value="' + esc(cd.bankUtrRef) + '" placeholder="e.g. UTR609912345678" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="conDonorName" class="field-label">' + esc(bi('Donor / Well-Wisher Name', 'معاون کا نام')) + '</label>' +
            '<input type="text" id="conDonorName" name="donorName" class="input" maxlength="120" value="' + esc(cd.donorName) + '" placeholder="e.g. Haji Abdul Rahman" ' + (cd.isAnonymous ? 'disabled' : '') + ' />' +
          '</div>' +
          '<div class="field">' +
            '<label for="conWhatsapp" class="field-label">' + esc(bi('WhatsApp for Receipt (+91...)', 'رسید کے لیے واٹس ایپ نمبر')) + '</label>' +
            '<input type="tel" id="conWhatsapp" name="donorWhatsapp" class="input ltr-keep" maxlength="32" value="' + esc(cd.donorWhatsapp) + '" placeholder="+919845001122" />' +
          '</div>' +
          '<div class="field field-full">' +
            '<label class="row" style="cursor:pointer;font-weight:700;">' +
              '<input type="checkbox" id="conAnon" name="isAnonymous"' + (cd.isAnonymous ? ' checked' : '') + ' style="width:18px;height:18px;" />' +
              '<span>' + esc(bi('Keep Anonymous (Gumnam / Ahl-e-Khair) on public acknowledgements', 'عوامی فہرست میں نام گمنام (اہلِ خیر) رکھیں')) + '</span>' +
            '</label>' +
          '</div>' +
          '<div class="form-actions">' +
            '<button type="submit" class="btn btn-emerald btn-lg">' + esc(bi('Record Voluntary Contribution & Issue SHA-256 Receipt', 'تعاون درج کریں اور مصدقہ رسید حاصل کریں')) + '</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 4: INSTANT QR RECEIPT & SANAD VERIFIER ------------------ */

  function renderVerifySubtab() {
    const res = state.verifyResult;
    let resultHtml = '';

    if (state.verifyLoading) {
      resultHtml = '<div class="loading-state">' + esc(bi('Verifying cryptographic record in Madrasa registry...', 'مدرسہ ریکارڈ میں کرپٹوگرافک تصدیق جاری ہے...')) + '</div>';
    } else if (state.verifyError) {
      resultHtml = '<div class="shariah-banner block"><div>' + esc(state.verifyError) + '</div></div>';
    } else if (res) {
      if (res.verified && res.document) {
        const doc = res.document;
        resultHtml = (
          '<div class="sanad-frame">' +
            '<div class="row-between" style="margin-bottom:12px;">' +
              '<span class="badge badge-em" style="font-size:13px;padding:5px 12px;">' +
                esc(bi('VERIFIED AUTHENTIC CRYPTOGRAPHIC RECORD', 'مصدقہ اور اصلی کرپٹوگرافک ریکارڈ')) +
              '</span>' +
              '<button type="button" class="btn btn-gold btn-sm no-print" data-pub-action="print-verified-doc">' +
                esc(bi('Print A4 Certificate / Receipt Preview', 'A4 سند / رسید پرنٹ کریں')) +
              '</button>' +
            '</div>' +
            '<h3 class="card-title" style="font-size:20px;margin-bottom:4px;">' + esc(credentialTypeLabel(doc.credentialType)) + '</h3>' +
            '<div class="help-text" style="margin-bottom:14px;">' + esc(res.message || '') + '</div>' +
            '<div class="grid-2">' +
              '<div>' +
                '<div class="help-text">' + esc(bi('Serial Number', 'سیریل نمبر')) + '</div>' +
                '<div class="ltr-keep" style="font-weight:800;font-size:16px;"><code>' + esc(doc.serialNo) + '</code></div>' +
              '</div>' +
              '<div>' +
                '<div class="help-text">' + esc(bi('Holder / Recipient', 'نام')) + '</div>' +
                '<div style="font-weight:800;font-size:16px;">' + esc(doc.holderNameEn) +
                  (doc.holderNameUr ? ' <span class="urdu" lang="ur" style="margin-inline-start:6px;font-weight:400;">' + esc(doc.holderNameUr) + '</span>' : '') +
                '</div>' +
              '</div>' +
              (doc.fundHead ? (
                '<div>' +
                  '<div class="help-text">' + esc(bi('Fund / Shariah Head', 'شرعی مد')) + '</div>' +
                  '<div><span class="badge badge-gold">' + esc(doc.fundHead) + '</span></div>' +
                '</div>'
              ) : '') +
              (doc.amountInr !== null && doc.amountInr !== undefined ? (
                '<div>' +
                  '<div class="help-text">' + esc(bi('Verified Amount', 'مصدقہ رقم')) + '</div>' +
                  '<div style="font-weight:800;font-size:18px;color:var(--emerald-dark);">' + esc(fmtRupees(doc.amountInr)) + '</div>' +
                '</div>'
              ) : '') +
              '<div>' +
                '<div class="help-text">' + esc(bi('Issued By', 'جاری کنندہ')) + '</div>' +
                '<div style="font-weight:700;">' + esc(doc.issuedBy) + '</div>' +
              '</div>' +
              '<div>' +
                '<div class="help-text">' + esc(bi('Issued Date & Status', 'تاریخِ اجراء اور کیفیت')) + '</div>' +
                '<div><span class="ltr-keep">' + esc(getI18n().fmtDate(doc.issuedAt)) + '</span> | <span class="badge badge-em">' + esc(doc.status) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="ltr-keep" style="margin-top:14px;padding:10px 12px;background:var(--surface-alt);border:1px solid var(--line);border-radius:10px;font-size:12px;word-break:break-all;">' +
              '<strong>SHA-256 Digest:</strong> <code>' + esc(doc.verifyHash) + '</code>' +
            '</div>' +
            '<div class="help-text" style="margin-top:10px;">' +
              esc((doc.institution && doc.institution.nameEn) || 'Madrasa Markazul Quran Was Sunnah') + ' - ' +
              esc((doc.institution && doc.institution.addressEn) || 'Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129') +
            '</div>' +
          '</div>'
        );
      } else {
        resultHtml = (
          '<div class="shariah-banner block" role="alert">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">' +
                esc(bi('NOT VERIFIED / NOT FOUND OR REVOKED', 'تصدیق ناکام - ریکارڈ نہیں ملا یا منسوخ ہے')) +
              '</div>' +
              '<div>' + esc(res.message || 'No matching valid credential or receipt was found.') + '</div>' +
              (res.document && res.document.revokedReason
                ? '<div style="margin-top:4px;"><strong>' + esc(bi('Reason:', 'وجہ:')) + '</strong> ' + esc(res.document.revokedReason) + '</div>'
                : '') +
            '</div>' +
          '</div>'
        );
      }
    }

    return (
      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('Instant QR Receipt & Alumni Sanad Verifier', 'فوری QR رسید اور سندِ فضلاء کی تصدیق')) + '</h2>' +
            '<p class="help-text" style="margin:3px 0 0;">' + esc(bi(
              'Enter any voluntary receipt serial, alumni Hifz/Tajweed Sanad serial, or 12+ character SHA-256 hash prefix.',
              'کسی بھی رضاکارانہ رسید کا نمبر، حفظ یا تجوید کی سند کا سیریل، یا SHA-256 ہیش درج کریں۔'
            )) + '</p>' +
          '</div>' +
          '<span class="badge badge-em">SHA-256 OpenBadge v3</span>' +
        '</div>' +

        '<form id="pubVerifyForm" class="row" style="margin-bottom:14px;">' +
          '<input type="text" id="pubVerifyInput" name="code" class="input ltr-keep" style="flex:1 1 280px;" required value="' + esc(state.verifyCode) + '" placeholder="e.g. MQWS-2026-LIL-001428 or SANAD-MQWS-HIFZ-1447-0051" />' +
          '<button type="submit" class="btn btn-emerald">' + esc(bi('Verify Now', 'تصدیق کریں')) + '</button>' +
        '</form>' +

        '<div class="row" style="margin-bottom:16px;">' +
          '<span class="help-text">' + esc(bi('Quick Samples:', 'فوری نمونے:')) + '</span>' +
          SAMPLE_CODES.map((s) => (
            '<button type="button" class="btn btn-outline btn-sm ltr-keep" data-pub-action="verify-code" data-code="' + esc(s.code) + '">' +
              esc(s.code) + ' (' + esc(bi(s.labelEn, s.labelUr)) + ')' +
            '</button>'
          )).join('') +
        '</div>' +

        resultHtml +
      '</div>'
    );
  }

  /* ------------------ PRINTABLE A4 DOCUMENT BUILDERS ------------------ */

  function buildAnnualReportPrintHtml() {
    const ov = state.overview || {};
    const campus = ov.campus || {};
    const stats = ov.stats || {};
    const ar = ov.annualReport || {};
    const ackRows = (ar.recentAcknowledgements || []).map((r) => (
      '<tr>' +
        '<td class="ltr-keep">' + esc(r.receiptNo) + '</td>' +
        '<td>' + esc(r.donorLabel) + '</td>' +
        '<td>' + esc(r.bankBucket) + '</td>' +
        '<td class="num">' + esc(fmtRupees(r.amountInr)) + '</td>' +
      '</tr>'
    )).join('');

    return (
      '<div class="receipt-sheet">' +
        '<div style="text-align:center;border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:16px;">' +
          '<div class="arabic" lang="ar" style="font-size:22px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>' +
          '<h2 style="margin:6px 0 2px;color:var(--emerald-dark);">' + esc(campus.nameEn || 'Madrasa Markazul Quran Was Sunnah') + '</h2>' +
          '<div class="urdu" lang="ur" style="font-size:20px;color:var(--gold-text);">' + esc(campus.nameUr || 'مدرسہ مرکز القرآن والسنہ') + '</div>' +
          '<div class="help-text">' + esc(campus.addressEn || 'Khanqah Darul Ehsan, Quba Colony, Sulibele, Hoskote, Bengaluru 562129') + ' | Est. ' + esc(campus.foundedYear || 2013) + '</div>' +
          '<div style="margin-top:6px;font-weight:800;">Annual Stewardship & Academic Summary (' + esc(ar.academicCalendar || '10 Shawwal - 18 Ramadan') + ')</div>' +
        '</div>' +
        '<div class="grid-3" style="margin-bottom:14px;">' +
          '<div class="kpi-card" style="margin-bottom:0;"><div class="kpi-lbl">Residential Students</div><div class="kpi-val">' + esc(stats.totalActive || 34) + '</div><div class="kpi-sub">Hifz ' + esc(stats.hifz || 14) + ' | Nazirah ' + esc(stats.nazirahQaida || 13) + ' | Tajweed ' + esc(stats.tajweed || 7) + '</div></div>' +
          '<div class="kpi-card gold" style="margin-bottom:0;"><div class="kpi-lbl">Bank A (Zakat Tamleek)</div><div class="kpi-val">' + esc(fmtRupees(ar.zakatReceiptsInr)) + '</div><div class="kpi-sub">Disbursed: ' + esc(fmtRupees(ar.zakatDisbursedInr)) + '</div></div>' +
          '<div class="kpi-card blue" style="margin-bottom:0;"><div class="kpi-lbl">Bank B (Lillah) + C (Waqf)</div><div class="kpi-val">' + esc(fmtRupees((ar.lillahReceiptsInr || 0) + (ar.waqfReceiptsInr || 0))) + '</div><div class="kpi-sub">Lillah ' + esc(fmtRupees(ar.lillahReceiptsInr)) + ' | Waqf ' + esc(fmtRupees(ar.waqfReceiptsInr)) + '</div></div>' +
        '</div>' +
        '<table class="data-table"><thead><tr><th>Receipt Serial</th><th>Donor</th><th>Bank Bucket</th><th class="num">Amount</th></tr></thead><tbody>' + ackRows + '</tbody></table>' +
        '<p class="help-text" style="margin-top:14px;">Generated on ' + esc(ov.todayIso || '') + ' (' + esc(ov.hijriDate || '') + '). Zero-Begging Ethos (Hazrat Thanwi R.A. & Hazrat Hardoi R.A.).</p>' +
      '</div>'
    );
  }

  function buildAdmissionSlipHtml() {
    const res = state.admissionResult;
    if (!res) return '';
    return (
      '<div class="receipt-sheet">' +
        '<div style="text-align:center;border-bottom:2px solid var(--emerald);padding-bottom:10px;margin-bottom:14px;">' +
          '<div class="arabic" lang="ar" style="font-size:20px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>' +
          '<h2 style="margin:4px 0;color:var(--emerald-dark);">Madrasa Markazul Quran Was Sunnah - Admission Inquiry Slip</h2>' +
          '<div class="help-text">Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129 | Academic Year: 10 Shawwal - 18 Ramadan</div>' +
        '</div>' +
        '<table class="data-table"><tbody>' +
          '<tr><th>Reference Number</th><td class="ltr-keep"><strong>' + esc(res.referenceNo) + '</strong></td></tr>' +
          '<tr><th>4-Digit OTP Preview</th><td class="ltr-keep"><strong>' + esc(res.otpPreview) + '</strong></td></tr>' +
          '<tr><th>Applicant Name</th><td>' + esc(res.submittedApplicantEn) + (res.submittedApplicantUr ? ' / <span class="urdu" lang="ur">' + esc(res.submittedApplicantUr) + '</span>' : '') + '</td></tr>' +
          '<tr><th>Track & N.I.O.S. Class</th><td>' + esc(trackLabel(res.submittedTrack)) + ' | N.I.O.S. Class ' + esc(res.submittedNiosClass) + '</td></tr>' +
          '<tr><th>Father / Wali</th><td>' + esc(res.submittedWaliName) + ' (<span class="ltr-keep">' + esc(res.submittedWaliWhatsapp) + '</span>)</td></tr>' +
          '<tr><th>Darul Iqamah Residential</th><td>' + (res.submittedHostel ? 'Requested (Boarding + 3 Meals + Fruit)' : 'Day / Non-Residential') + '</td></tr>' +
        '</tbody></table>' +
        '<p class="help-text" style="margin-top:12px;">Campus Office: +917760490593 / +917666341815 | Zero Student Mobile Phones Policy applies to all Darul Iqamah residents.</p>' +
      '</div>'
    );
  }

  function buildReceiptPrintHtml(receipt) {
    if (!receipt) return '';
    return (
      '<div class="receipt-sheet">' +
        '<div style="text-align:center;border-bottom:2px solid var(--emerald);padding-bottom:10px;margin-bottom:14px;">' +
          '<div class="arabic" lang="ar" style="font-size:20px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>' +
          '<h2 style="margin:4px 0;color:var(--emerald-dark);">Madrasa Markazul Quran Was Sunnah</h2>' +
          '<div class="urdu" lang="ur" style="font-size:18px;color:var(--gold-text);">مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور</div>' +
          '<div class="help-text">Official Cryptographically Verifiable Receipt</div>' +
        '</div>' +
        '<table class="data-table"><tbody>' +
          '<tr><th>Receipt Serial</th><td class="ltr-keep"><strong>' + esc(receipt.receiptNo || receipt.serialNo) + '</strong></td></tr>' +
          '<tr><th>Holder / Donor</th><td>' + esc(receipt.holderNameEn || receipt.donorName || 'Ahl-e-Khair (Anonymous)') +
            (receipt.holderNameUr ? ' <span class="urdu" lang="ur" style="margin-inline-start:6px;">' + esc(receipt.holderNameUr) + '</span>' : '') + '</td></tr>' +
          '<tr><th>Fund Head / Bank Bucket</th><td>' + esc(receipt.fundHead || '-') + (receipt.bankBucket ? ' (' + esc(receipt.bankBucket) + ')' : '') + '</td></tr>' +
          (receipt.amountInr !== null && receipt.amountInr !== undefined
            ? '<tr><th>Amount (INR)</th><td><strong>' + esc(fmtRupees(receipt.amountInr)) + '</strong></td></tr>'
            : '') +
          '<tr><th>Issued By</th><td>' + esc(receipt.issuedBy || 'Haji Yusuf Sahab (Finance & Admin)') + '</td></tr>' +
          '<tr><th>SHA-256 Digest</th><td class="ltr-keep" style="word-break:break-all;font-size:11.5px;"><code>' + esc(receipt.verifyHash) + '</code></td></tr>' +
        '</tbody></table>' +
        '<p class="help-text" style="margin-top:12px;">Verify anytime online at Madrasa Markazul Quran Was Sunnah Public Portal using the Serial Number or SHA-256 digest above.</p>' +
      '</div>'
    );
  }

  /* ------------------ ACTIONS & EVENT HANDLERS ------------------ */

  async function runVerification(code) {
    const clean = String(code || '').trim();
    if (!clean) return;
    state.verifyCode = clean;
    state.verifyLoading = true;
    state.verifyError = '';
    state.verifyResult = null;
    render();

    try {
      const res = await getApi().get('/api/public/verify?code=' + encodeURIComponent(clean), {
        cacheKey: 'public_verify_' + clean
      });
      if (res && res.ok) {
        state.verifyResult = res;
      } else {
        state.verifyError = (res && res.error) || 'Could not verify code.';
      }
    } catch (_err) {
      state.verifyError = 'Network error while verifying credential.';
    } finally {
      state.verifyLoading = false;
      render();
    }
  }

  async function handleAdmissionSubmit(form) {
    const fd = new FormData(form);
    const payload = {
      applicantNameEn: String(fd.get('applicantNameEn') || '').trim(),
      applicantNameUr: String(fd.get('applicantNameUr') || '').trim(),
      dob: String(fd.get('dob') || '').trim(),
      programTrack: String(fd.get('programTrack') || 'hifz').trim(),
      niosTargetClass: Number(fd.get('niosTargetClass') || 5),
      waliName: String(fd.get('waliName') || '').trim(),
      waliWhatsapp: String(fd.get('waliWhatsapp') || '').trim(),
      isHostelRequested: Boolean(form.querySelector('#admHostel') && form.querySelector('#admHostel').checked),
      allergyHealthNotes: String(fd.get('allergyHealthNotes') || '').trim(),
      localGuardianContact: String(fd.get('localGuardianContact') || '').trim()
    };

    state.admissionDraft = Object.assign({}, state.admissionDraft, {
      applicantNameEn: payload.applicantNameEn,
      applicantNameUr: payload.applicantNameUr,
      dob: payload.dob,
      programTrack: payload.programTrack,
      niosTargetClass: String(payload.niosTargetClass),
      waliName: payload.waliName,
      waliWhatsapp: payload.waliWhatsapp,
      isHostelRequested: payload.isHostelRequested,
      allergyHealthNotes: payload.allergyHealthNotes,
      localGuardianContact: payload.localGuardianContact
    });

    const errBox = form.querySelector('#pubAdmissionErr');
    if (errBox) errBox.hidden = true;

    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;

    try {
      const res = await getApi().post('/api/public/admissions', payload);
      if (res && res.ok) {
        state.admissionResult = Object.assign({}, res, {
          submittedApplicantEn: payload.applicantNameEn,
          submittedApplicantUr: payload.applicantNameUr,
          submittedTrack: payload.programTrack,
          submittedNiosClass: payload.niosTargetClass,
          submittedWaliName: payload.waliName,
          submittedWaliWhatsapp: payload.waliWhatsapp,
          submittedHostel: payload.isHostelRequested
        });
        toast(bi('Admission inquiry submitted! Ref: ' + res.referenceNo, 'داخلہ درخواست جمع ہو گئی: ' + res.referenceNo), 'success');
        render();
      } else {
        const msg = (res && res.error) + (res && Array.isArray(res.details) ? ' (' + res.details.join('; ') + ')' : '');
        if (errBox) {
          errBox.textContent = msg || 'Submission failed.';
          errBox.hidden = false;
        }
        toast(msg || 'Admission submission failed.', 'error');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleContribSubmit(form) {
    const fd = new FormData(form);
    const isAnon = Boolean(form.querySelector('#conAnon') && form.querySelector('#conAnon').checked);
    const payload = {
      fundHead: String(fd.get('fundHead') || 'lillah').trim(),
      needItemId: String(fd.get('needItemId') || '').trim() || null,
      amountInr: Number(fd.get('amountInr') || 0),
      bankUtrRef: String(fd.get('bankUtrRef') || '').trim(),
      donorName: isAnon ? '' : String(fd.get('donorName') || '').trim(),
      donorWhatsapp: String(fd.get('donorWhatsapp') || '').trim(),
      isAnonymous: isAnon
    };

    state.contribDraft = {
      fundHead: payload.fundHead,
      needItemId: payload.needItemId || '',
      amountInr: payload.amountInr ? String(payload.amountInr) : '',
      bankUtrRef: payload.bankUtrRef,
      donorName: payload.donorName,
      donorWhatsapp: payload.donorWhatsapp,
      isAnonymous: isAnon
    };
    state.contribBlock = null;
    state.contribError = '';
    state.contribResult = null;

    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;

    try {
      const res = await getApi().post('/api/public/needs', payload);
      if (res && res.ok) {
        state.contribResult = Object.assign({}, res, {
          donorName: isAnon ? 'Ahl-e-Khair (Anonymous)' : (payload.donorName || 'Ahl-e-Khair (Well-Wisher)')
        });
        toast(bi('Verified receipt issued: ' + res.receiptNo, 'مصدقہ رسید جاری: ' + res.receiptNo), 'success');
        await loadOverview(true);
        render();
      } else if (res && (res.status === 422 || res.code === 'SHARIAH_BLOCK_NON_TAMLEEK' || res.code === 'SHARIAH_BLOCK_SAYYID')) {
        state.contribBlock = {
          error: res.error,
          code: res.code,
          reasonEn: res.details && res.details.reasonEn,
          reasonUr: res.details && res.details.reasonUr
        };
        toast(bi('Blocked by Hanafi Zakat Shariah Firewall (HTTP 422).', 'حنفی زکوٰۃ شرعی فائر وال نے روک دیا (HTTP 422)۔'), 'warn');
        render();
      } else {
        state.contribError = (res && res.error) || 'Could not record contribution.';
        toast(state.contribError, 'error');
        render();
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function bindEvents(panel) {
    panel.addEventListener('click', (event) => {
      const tabBtn = event.target.closest('[data-pub-subtab]');
      if (tabBtn) {
        const nextTab = tabBtn.getAttribute('data-pub-subtab');
        if (nextTab && SUBTABS.some((s) => s.id === nextTab)) {
          state.activeSubtab = nextTab;
          render();
          panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }

      const actBtn = event.target.closest('[data-pub-action]');
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-pub-action');

      if (action === 'support-need') {
        const needId = actBtn.getAttribute('data-need-id') || '';
        const needs = (state.overview && state.overview.needsBoard) || [];
        const found = needs.find((n) => n.id === needId);
        state.contribDraft.needItemId = needId;
        state.contribBlock = null;
        state.contribError = '';
        if (found) {
          if (found.allowed_fund_head === 'waqf_only') {
            state.contribDraft.fundHead = 'waqf';
          } else if (found.allowed_fund_head === 'lillah_only') {
            state.contribDraft.fundHead = 'lillah';
          }
        }
        render();
        const formCard = panel.querySelector('#pubContribCard');
        if (formCard) formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      if (action === 'switch-to-lillah') {
        state.contribDraft.fundHead = 'lillah';
        state.contribBlock = null;
        render();
        return;
      }

      if (action === 'switch-to-waqf') {
        state.contribDraft.fundHead = 'waqf';
        state.contribBlock = null;
        render();
        return;
      }

      if (action === 'verify-code') {
        const code = actBtn.getAttribute('data-code') || '';
        state.activeSubtab = 'pub_verify';
        runVerification(code);
        return;
      }

      if (action === 'print-annual-report') {
        openPrintModal(
          bi('Annual Financial & Academic Report Summary', 'سالانہ مالی و تعلیمی رپورٹ'),
          buildAnnualReportPrintHtml()
        );
        return;
      }

      if (action === 'print-admission-slip') {
        openPrintModal(
          bi('10 Shawwal Admission Inquiry Confirmation', '10 شوال داخلہ تصدیقی سلپ'),
          buildAdmissionSlipHtml()
        );
        return;
      }

      if (action === 'print-contrib-receipt' && state.contribResult) {
        openPrintModal(
          bi('Official Voluntary Receipt - ' + state.contribResult.receiptNo, 'سرکاری رسید - ' + state.contribResult.receiptNo),
          buildReceiptPrintHtml(state.contribResult)
        );
        return;
      }

      if (action === 'print-verified-doc' && state.verifyResult && state.verifyResult.document) {
        openPrintModal(
          bi('Verified Official Credential - ' + state.verifyResult.document.serialNo, 'مصدقہ دستاویز - ' + state.verifyResult.document.serialNo),
          buildReceiptPrintHtml(state.verifyResult.document)
        );
        return;
      }

      if (action === 'reset-admission') {
        state.admissionResult = null;
        state.admissionDraft = {
          applicantNameEn: '',
          applicantNameUr: '',
          dob: '',
          programTrack: 'hifz',
          niosTargetClass: '6',
          waliName: '',
          waliWhatsapp: '+91',
          isHostelRequested: true,
          allergyHealthNotes: '',
          localGuardianContact: ''
        };
        render();
      }
    });

    function syncContribDraftFromDom() {
      const form = panel.querySelector('#pubContribForm');
      if (!form) return;
      const amtEl = form.querySelector('#conAmount');
      const utrEl = form.querySelector('#conUtr');
      const nameEl = form.querySelector('#conDonorName');
      const waEl = form.querySelector('#conWhatsapp');
      const fhEl = form.querySelector('#conFundHead');
      const niEl = form.querySelector('#conNeedItem');
      const anEl = form.querySelector('#conAnon');
      if (fhEl) state.contribDraft.fundHead = fhEl.value;
      if (niEl) state.contribDraft.needItemId = niEl.value;
      if (amtEl) state.contribDraft.amountInr = amtEl.value;
      if (utrEl) state.contribDraft.bankUtrRef = utrEl.value;
      if (nameEl && !nameEl.disabled) state.contribDraft.donorName = nameEl.value;
      if (waEl) state.contribDraft.donorWhatsapp = waEl.value;
      if (anEl) state.contribDraft.isAnonymous = anEl.checked;
    }

    panel.addEventListener('change', (event) => {
      const target = event.target;
      if (!target) return;
      if (target.id === 'conFundHead') {
        syncContribDraftFromDom();
        state.contribDraft.fundHead = target.value;
        state.contribBlock = null;
        render();
      } else if (target.id === 'conNeedItem') {
        syncContribDraftFromDom();
        state.contribDraft.needItemId = target.value;
        state.contribBlock = null;
        render();
      } else if (target.id === 'conAnon') {
        syncContribDraftFromDom();
        state.contribDraft.isAnonymous = target.checked;
        render();
      }
    });

    panel.addEventListener('submit', (event) => {
      const form = event.target;
      if (!form || form.tagName !== 'FORM') return;
      event.preventDefault();
      if (form.id === 'pubAdmissionForm') {
        handleAdmissionSubmit(form);
      } else if (form.id === 'pubContribForm') {
        handleContribSubmit(form);
      } else if (form.id === 'pubVerifyForm') {
        const input = form.querySelector('#pubVerifyInput');
        runVerification(input ? input.value : '');
      }
    });
  }

  function render() {
    const panel = getPanel();
    if (!panel) return;

    let bodyHtml = '';
    if (state.activeSubtab === 'pub_home') {
      bodyHtml = renderHomeSubtab();
    } else if (state.activeSubtab === 'pub_admission') {
      bodyHtml = renderAdmissionSubtab();
    } else if (state.activeSubtab === 'pub_needs') {
      bodyHtml = renderNeedsSubtab();
    } else if (state.activeSubtab === 'pub_verify') {
      bodyHtml = renderVerifySubtab();
    }

    const errStrip = state.loadError && !state.overview
      ? '<div class="error-text" style="margin-bottom:14px;">' + esc(state.loadError) + '</div>'
      : '';

    panel.innerHTML = renderSubtabs() + errStrip + bodyHtml;
  }

  async function init() {
    const panel = getPanel();
    if (!panel) return;
    if (!state.initialized) {
      bindEvents(panel);
      state.initialized = true;
    }
    render();
    await loadOverview(true);
    render();
  }

  global.MQWS_PORTAL_PUBLIC = {
    init,
    render
  };
})(typeof window !== 'undefined' ? window : globalThis);
