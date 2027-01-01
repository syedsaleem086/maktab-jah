/* Madrasa Markazul Quran Was Sunnah - Portal 1: Public Home, Admissions, Needs Board & QR Verifier */
(function initMQWSPortalPublic(global) {
  'use strict';

  const SUBTABS = [
    { id: 'pub_home', en: 'Campus Home & Prayer Strip', ur: 'کیمپس ہوم اور اوقاتِ نماز' },
    { id: 'pub_admission', en: '10 Shawwal Admission Form', ur: '10 شوال داخلہ فارم' },
    { id: 'pub_needs', en: 'Transparent Needs Board', ur: 'شفاف ضروریات بورڈ' },
    { id: 'pub_verify', en: 'QR Receipt & Sanad Verifier', ur: 'رسید اور سند تصدیق' }
  ];

  const SAMPLE_CODES = [
    { code: 'MQWS-2026-LIL-001428', en: 'Lillah Receipt', ur: 'للہ رسید' },
    { code: 'MQWS-2026-ZKT-000914', en: 'Zakat Receipt', ur: 'زکوٰۃ رسید' },
    { code: 'SANAD-MQWS-HIFZ-1447-0051', en: 'Hifz Sanad', ur: 'سندِ حفظ' }
  ];

  const CREDENTIAL_LABELS = {
    sanad_hifz_quran: { en: 'Sanad-e-Hifz-ul-Quran', ur: 'سندِ حفظ القرآن' },
    sanad_tajweed: { en: 'Sanad-e-Tajweed', ur: 'سندِ تجوید' },
    nios_progress_card: { en: 'N.I.O.S. Academic Progress Card', ur: 'این آئی او ایس تعلیمی رپورٹ کارڈ' },
    alumni_archive_cert: { en: 'Alumni Archive Certificate', ur: 'فضلاء آرکائیو سرٹیفکیٹ' },
    annual_report_summary: { en: 'Annual Financial & Academic Report', ur: 'سالانہ مالی و تعلیمی رپورٹ' },
    voluntary_receipt: { en: 'Official Voluntary Contribution Receipt', ur: 'رضاکارانہ تعاون کی سرکاری رسید' },
    phase2_alimiyyat_ifta: { en: 'Phase 2 Alimiyyat / Ifta Credential', ur: 'فیز 2 عالمیت / افتاء سند' }
  };

  function defaultAdmissionDraft() {
    return {
      applicantNameEn: '', applicantNameUr: '', dob: '', programTrack: 'hifz',
      niosTargetClass: '6', waliName: '', waliWhatsapp: '+91',
      isHostelRequested: true, allergyHealthNotes: '', localGuardianContact: ''
    };
  }

  const state = {
    initialized: false, activeSubtab: 'pub_home', loading: false, overview: null, loadError: '',
    admissionResult: null, admissionDraft: defaultAdmissionDraft(),
    contribDraft: { fundHead: 'lillah', needItemId: '', amountInr: '', bankUtrRef: '', donorName: '', donorWhatsapp: '+91', isAnonymous: false },
    contribResult: null, contribBlock: null, contribError: '',
    verifyCode: '', verifyLoading: false, verifyResult: null, verifyError: ''
  };

  function getI18n() {
    return global.MQWS_I18N || { lang: 'en', esc: (v) => String(v == null ? '' : v), fmtInr: (p) => 'Rs. ' + Math.round((Number(p) || 0) / 100), fmtDate: (d) => String(d || '-') };
  }
  function getApi() { return global.MQWS_API; }
  function getApp() { return global.MQWS_APP || {}; }
  function isUr() { return getI18n().lang === 'ur'; }
  function bi(enText, urText) { return isUr() ? (urText || enText) : enText; }
  function esc(val) { return getI18n().esc(val); }
  function getPanel() { return document.getElementById('panel-public'); }

  function renderHtml(el, html) {
    if (!el) return;
    if (typeof getI18n().renderHtml === 'function') { getI18n().renderHtml(el, html); return; }
    const range = document.createRange();
    range.selectNodeContents(el);
    el.replaceChildren(range.createContextualFragment(String(html || '')));
  }

  function renderQrSvg(code) {
    if (typeof getI18n().renderQrSvg === 'function') return getI18n().renderQrSvg(code, 84);
    return `<span class="badge badge-em ltr-keep">QR: ${esc(code || 'MQWS')}</span>`;
  }

  function fmtRupees(inr) {
    const num = Number(inr);
    return getI18n().fmtInr(Number.isFinite(num) ? Math.round(num * 100) : 0);
  }

  function fmtTime12h(raw) {
    const str = String(raw || '').trim();
    if (!str) return '-';
    const upper = str.toUpperCase();
    if (upper.endsWith('AM') || upper.endsWith('PM')) return str;
    const parts = str.split(':');
    if (parts.length !== 2 || parts[1].length !== 2) return str;
    const hNum = Number(parts[0]);
    const mNum = Number(parts[1]);
    if (!Number.isInteger(hNum) || !Number.isInteger(mNum) || hNum < 0 || hNum > 23 || mNum < 0 || mNum > 59) return str;
    const h12 = String(hNum % 12 === 0 ? 12 : hNum % 12).padStart(2, '0');
    const mm = String(mNum).padStart(2, '0');
    return `${h12}:${mm}${hNum >= 12 ? ' PM' : ' AM'}`;
  }

  function withLock(targetEl, fn) {
    return typeof getApp().withButtonLock === 'function' ? getApp().withButtonLock(targetEl, fn) : fn();
  }
  function toast(msg, type) { if (typeof getApp().toast === 'function') getApp().toast(msg, type || 'info'); }
  function openPrintModal(title, html, triggerEl) { if (typeof getApp().openDetailModal === 'function') getApp().openDetailModal(title, html, triggerEl); }

  /* ------------------ COMPACT UI & PRINT BUILDERS ------------------ */

  function fieldBox(id, label, controlHtml, full) {
    const cls = full ? 'field field-full' : 'field';
    return `<div class="${cls}"><label for="${esc(id)}" class="field-label">${esc(label)}</label>${controlHtml}</div>`;
  }

  function inputBox(id, name, label, attrs, opts) {
    const o = opts || {};
    const extra = attrs ? ` ${attrs}` : '';
    return fieldBox(id, label, `<input type="${o.type || 'text'}" id="${esc(id)}" name="${esc(name)}" class="${o.cls || 'input'}"${extra} />`, o.full);
  }

  function metaBox(label, valHtml) {
    return `<div><div class="help-text">${esc(label)}</div>${valHtml}</div>`;
  }

  function checkFieldBox(id, name, label, checked) {
    const chk = checked ? ' checked' : '';
    return [
      '<div class="field field-full">',
      `<label for="${esc(id)}" class="row" style="cursor:pointer;font-weight:700;">`,
      `<input type="checkbox" id="${esc(id)}" name="${esc(name)}"${chk} style="width:18px;height:18px;" />`,
      `<span>${esc(label)}</span>`,
      '</label></div>'
    ].join('');
  }

  function buildSelectHtml(id, name, items, selectedVal, extraAttrs) {
    const attrs = extraAttrs ? ` ${extraAttrs}` : '';
    const opts = items.map((it) => {
      const sel = String(selectedVal) === String(it.val) ? ' selected' : '';
      return `<option value="${esc(it.val)}"${sel}>${esc(it.label)}</option>`;
    }).join('');
    return `<select id="${esc(id)}" name="${esc(name)}" class="select"${attrs}>${opts}</select>`;
  }

  function kpiBox(label, valHtml, subHtml, tone, extraStyle) {
    const cls = tone ? `kpi-card ${tone}` : 'kpi-card';
    const st = extraStyle ? ` style="${extraStyle}"` : '';
    return [
      `<div class="${cls}"${st}>`,
      `<div class="kpi-lbl">${esc(label)}</div>`,
      `<div class="kpi-val">${valHtml}</div>`,
      subHtml ? `<div class="kpi-sub">${subHtml}</div>` : '',
      '</div>'
    ].join('');
  }

  function kvTable(rows) {
    const body = rows.filter(Boolean).map((r) => `<tr><th>${esc(r[0])}</th>${r[1]}</tr>`).join('');
    return `<table class="data-table"><tbody>${body}</tbody></table>`;
  }

  function printDocShell(title, subtitle, bodyHtml, sigHtml, opts) {
    const o = opts || {};
    const c = (state.overview && state.overview.campus) || {};
    const frameCls = o.frameCls || 'receipt-sheet';
    const qrCode = o.qrCode || 'MQWS';
    const addr = bi(
      c.addressEn || 'Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129',
      c.addressUr || 'خانقاہ دارالاحسان، سولی بیلے، بنگلور ۵۶۲۱۲۹'
    );
    return [
      `<div class="${frameCls}">`,
      '<div class="row-between" style="border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:16px;align-items:center;">',
      '<div style="flex:1;">',
      '<div class="arabic" lang="ar" style="font-size:22px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>',
      `<h2 style="margin:4px 0;color:var(--emerald-dark);">${esc(title || c.nameEn || 'Madrasa Markazul Quran Was Sunnah')}</h2>`,
      `<div class="urdu" lang="ur" style="font-size:19px;color:var(--gold-text);">${esc(c.nameUr || 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور')}</div>`,
      `<div class="help-text">${esc(addr)}</div>`,
      `<div style="margin-top:6px;font-weight:800;">${esc(subtitle)}</div>`,
      '</div>',
      `<div class="qr-verify-box">${renderQrSvg(qrCode)}</div>`,
      '</div>',
      bodyHtml,
      sigHtml || '',
      '</div>'
    ].join('');
  }

  function fundHeadBadge(allowedHead) {
    const head = String(allowedHead || '').toLowerCase();
    if (head === 'lillah_only') return `<span class="badge badge-gold">${esc(bi('Lillah Only (Bank B)', 'صرف للہ (بینک B)'))}</span>`;
    if (head === 'zakat_or_lillah') return `<span class="badge badge-em">${esc(bi('Zakat or Lillah (Tamleek Eligible)', 'زکوٰۃ یا للہ (قابلِ تملیک)'))}</span>`;
    if (head === 'waqf_only') return `<span class="badge badge-blue">${esc(bi('Waqf Only (Bank C)', 'صرف وقف (بینک C)'))}</span>`;
    return `<span class="badge">${esc(head || bi('General', 'عمومی'))}</span>`;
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
    const entry = CREDENTIAL_LABELS[String(credType || '').toLowerCase()];
    return entry ? bi(entry.en, entry.ur) : (credType || '-');
  }

  function safeErrorMessage(res, fallbackEn, fallbackUr) {
    const base = res && res.error ? String(res.error) : bi(fallbackEn, fallbackUr);
    if (res && Array.isArray(res.details) && res.details.length > 0) {
      return `${base} (${res.details.join('; ')})`;
    }
    return base;
  }

  async function loadOverview(force) {
    if (state.loading && !force) return;
    if (!getApi()) return;
    state.loading = true;
    state.loadError = '';
    try {
      const res = await getApi().get('/api/public/overview', { cacheKey: 'public_overview' });
      if (res && res.ok) state.overview = res;
      else state.loadError = safeErrorMessage(res, 'Could not load campus overview.', 'کیمپس رپورٹ لوڈ نہیں ہو سکی۔');
    } catch (_err) {
      state.loadError = bi('Unable to reach Madrasa overview service.', 'مدرسہ سروس تک رسائی ممکن نہیں ہو سکی۔');
    } finally {
      state.loading = false;
    }
  }

  function renderSubtabs() {
    const btns = SUBTABS.map((tab) => {
      const active = state.activeSubtab === tab.id;
      const cls = active ? 'subtab-btn active' : 'subtab-btn';
      return `<button type="button" role="tab" class="${cls}" aria-selected="${active ? 'true' : 'false'}" data-pub-subtab="${esc(tab.id)}">${esc(bi(tab.en, tab.ur))}</button>`;
    }).join('');
    return `<div class="subtabs no-print" role="tablist" aria-label="${esc(bi('Public Portal Sections', 'عوامی پورٹل کے حصے'))}">${btns}</div>`;
  }

  /* ------------------ SUBTAB 1: CAMPUS HOME & PRAYER STRIP ------------------ */

  function renderHeroSection(ov) {
    const campus = ov.campus || {};
    const jt = ov.jamaatTimes || {};
    const yr = campus.foundedYear || 2013;
    const cal = campus.academicCalendar || '10 Shawwal - 18 Ramadan';
    const heroBadge = isUr() ? `قیام ${yr} | 10 شوال تا 18 رمضان` : `Est. ${yr} | ${cal}`;
    const patronEn = campus.patronEn || 'Hazrat Maulana Syed Muhammad Talha Sahab Qasmi Naqshbandi Mujaddidi (D.B.)';
    const patronUr = campus.patronUr || 'حضرت مولانا سید محمد طلحہ صاحب قاسمی نقشبندی مجددی دامت برکاتہم';
    const addrEn = campus.addressEn || 'Khanqah Darul Ehsan, Quba Colony, Sulibele, Hoskote, Bengaluru 562129';
    const addrUr = campus.addressUr || 'خانقاہ دارالاحسان، قبا کالونی، سولی بیلے، ہوسکوٹہ، بنگلور ۵۶۲۱۲۹';
    const slots = [
      { en: 'Fajr', ur: 'فجر', val: fmtTime12h(jt.fajr || '05:15') },
      { en: 'Zuhr', ur: 'ظہر', val: fmtTime12h(jt.zuhr || '13:15') },
      { en: 'Asr', ur: 'عصر', val: fmtTime12h(jt.asr || '17:05') },
      { en: 'Maghrib', ur: 'مغرب', val: fmtTime12h(jt.maghrib || '18:42') },
      { en: 'Isha', ur: 'عشاء', val: fmtTime12h(jt.isha || '20:15') },
      { en: 'Jummah', ur: 'جمعہ', val: fmtTime12h(jt.jummah || jt.jumuah || '13:30') }
    ];
    const slotBoxes = slots.map((p) => {
      const urSpan = !isUr() ? ` <span class="urdu" lang="ur" style="margin-inline-start:4px;">${esc(p.ur)}</span>` : '';
      return `<div class="stat-box"><div class="stat-val ltr-keep">${esc(p.val)}</div><div class="stat-lbl">${esc(bi(p.en, p.ur))}${urSpan}</div></div>`;
    }).join('');
    const urTitle = !isUr()
      ? `<div class="urdu" lang="ur" style="font-size:22px;color:#FDE68A;margin-bottom:8px;">${esc(campus.nameUr || 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور')}</div>`
      : '';
    const urPatron = !isUr()
      ? ` <span class="urdu" lang="ur" style="color:#FDE68A;margin-inline-start:6px;">${esc(patronUr)}</span>`
      : '';

    return [
      '<div class="hero"><div>',
      `<div class="row"><span class="pill-gold">${esc(heroBadge)}</span><span class="pill-gold ltr-keep">${esc(ov.hijriDate || '1447 AH (Bengaluru)')}</span></div>`,
      '<div class="arabic" lang="ar" style="font-size:24px;color:#FDE68A;margin-top:10px;">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>',
      `<h1>${esc(bi(campus.nameEn || 'Madrasa Markazul Quran Was Sunnah', campus.nameUr || 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور'))}</h1>`,
      urTitle,
      `<p>${esc(bi(addrEn, addrUr))}</p>`,
      `<p style="margin-bottom:14px;"><strong>${esc(bi('Patron / Sarparast:', 'سرپرستِ اعلیٰ:'))}</strong> ${esc(bi(patronEn, patronUr))}${urPatron}</p>`,
      '<div class="row">',
      `<button type="button" class="btn btn-gold" data-pub-subtab="pub_admission">${esc(bi('Apply for 10 Shawwal Admission', '10 شوال داخلہ فارم'))}</button>`,
      `<button type="button" class="btn btn-ghost" data-pub-subtab="pub_needs">${esc(bi('Transparent Needs Board', 'شفاف ضروریات بورڈ'))}</button>`,
      `<button type="button" class="btn btn-ghost" data-pub-subtab="pub_verify">${esc(bi('Verify Receipt / Sanad', 'رسید / سند تصدیق'))}</button>`,
      '</div></div>',
      '<div>',
      `<div style="font-size:12px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;color:#FDE68A;margin-bottom:8px;">${esc(bi('Khanqah Darul Ehsan - Daily Jamaat Times (Bengaluru)', 'خانقاہ دارالاحسان - روزانہ اوقاتِ جماعت (بنگلور)'))}</div>`,
      `<div class="hero-stats">${slotBoxes}</div>`,
      '</div></div>'
    ].join('');
  }

  function renderAckRow(row) {
    const isWaqf = row.bankBucket === 'BANK_C_WAQF';
    const bankCls = isWaqf ? 'badge-blue' : 'badge-gold';
    const bankLbl = isWaqf ? bi('Bank C (Waqf)', 'بینک C (وقف)') : bi('Bank B (Lillah)', 'بینک B (للہ)');
    const donor = row.donorLabel || bi('Ahl-e-Khair (Anonymous)', 'اہلِ خیر (گمنام)');
    const verifyAria = bi(`Verify receipt ${row.receiptNo}`, `رسید تصدیق کریں ${row.receiptNo}`);
    return [
      '<tr>',
      `<td class="ltr-keep"><code>${esc(row.receiptNo)}</code></td>`,
      `<td>${esc(donor)}</td>`,
      `<td><span class="badge ${bankCls}">${esc(bankLbl)}</span></td>`,
      `<td class="num"><strong>${esc(fmtRupees(row.amountInr))}</strong></td>`,
      `<td class="ltr-keep">${esc(getI18n().fmtDate(row.recordedAt))}</td>`,
      `<td class="no-print"><button type="button" class="btn btn-outline btn-sm" data-pub-action="verify-code" data-code="${esc(row.receiptNo)}" aria-label="${esc(verifyAria)}">${esc(bi('Verify', 'تصدیق'))}</button></td>`,
      '</tr>'
    ].join('');
  }

  function renderHomeSubtab() {
    const ov = state.overview || {};
    const st = ov.stats || {};
    const ar = ov.annualReport || {};
    const acks = Array.isArray(ar.recentAcknowledgements) ? ar.recentAcknowledgements : [];
    const ackRows = acks.length > 0
      ? acks.map(renderAckRow).join('')
      : `<tr><td colspan="6" class="empty-state">${esc(bi('No recent acknowledgements recorded yet.', 'ابھی کوئی حالیہ اندراج موجود نہیں۔'))}</td></tr>`;
    const cacheBanner = ov._fromOfflineCache
      ? `<div class="no-student-banner"><strong>${esc(bi('Offline Cached View:', 'آف لائن محفوظ شدہ منظر:'))}</strong> ${esc(bi('Showing latest saved overview from this device.', 'اس ڈیوائس پر محفوظ آخری رپورٹ دکھائی جا رہی ہے۔'))}</div>`
      : '';
    const tracksSub = bi(
      `${st.hifz || 14} Hifz | ${st.nazirahQaida || 13} Nazirah | ${st.tajweed || 7} Tajweed`,
      `${st.hifz || 14} حفظ | ${st.nazirahQaida || 13} ناظرہ | ${st.tajweed || 7} تجوید`
    );
    const alumniSub = bi(
      `${st.alumniCount || 5} archive | ${ar.verifiedCredentialsCount || 0} QR credentials`,
      `${st.alumniCount || 5} آرکائیو | ${ar.verifiedCredentialsCount || 0} مصدقہ اسناد`
    );

    return [
      cacheBanner,
      renderHeroSection(ov),
      '<div class="kpi-grid">',
      kpiBox(bi('Active Residential Students', 'فعال اقامتی طلبہ'), esc(st.totalActive != null ? st.totalActive : 34), esc(tracksSub)),
      kpiBox(bi('Integrated Schooling', 'مربوط عصری تعلیم'), 'N.I.O.S. 1-10', esc(bi('English, Math, Science & Urdu with Hifz/Tajweed', 'حفظ و تجوید کے ساتھ عصری تعلیم')), 'gold'),
      kpiBox(bi('Alumni Since 2013', 'فضلاء (2013 سے)'), '~50', esc(alumniSub), 'blue'),
      kpiBox(
        bi('Campus Digital Ethos', 'کیمپس ڈیجیٹل اصول'),
        `<span style="font-size:20px;">${esc(bi('Zero Student Phones', 'طلبہ کے لیے موبائل نہیں'))}</span>`,
        `<span class="badge badge-em">${esc(bi('100% Offline Residential Campus', '100 فیصد اقامتی آف لائن مدرسہ'))}</span>`
      ),
      '</div>',
      '<div class="card">',
      '<div class="card-head"><div>',
      `<h2 class="card-title">${esc(bi('Dignified Ethos & Annual Financial Stewardship', 'باوقار اصول اور سالانہ مالی امانت داری'))}</h2>`,
      `<p class="help-text" style="margin:4px 0 0;">${esc(bi('Strict 3-bucket Shariah segregation: Bank A (Zakat Tamleek), Bank B (Lillah), Bank C (Waqf).', 'سخت شرعی تفریق: بینک A (زکوٰۃ)، بینک B (للہ)، بینک C (وقف)۔'))}</p>`,
      `</div><button type="button" class="btn btn-gold btn-sm" data-pub-action="print-annual-report">${esc(bi('Print A4 Annual Report', 'A4 سالانہ رپورٹ پرنٹ کریں'))}</button></div>`,
      '<div class="grid-3" style="margin-bottom:16px;">',
      kpiBox(bi('Bank A - Zakat (Tamleek)', 'بینک A - زکوٰۃ (تملیک)'), esc(fmtRupees(ar.zakatReceiptsInr)), esc(bi(`Disbursed: ${fmtRupees(ar.zakatDisbursedInr)}`, `ادائیگی: ${fmtRupees(ar.zakatDisbursedInr)}`)), '', 'margin-bottom:0;'),
      kpiBox(bi('Bank B - Lillah & Matbakh', 'بینک B - للہ اور مطبخ'), esc(fmtRupees(ar.lillahReceiptsInr)), esc(bi('Utilities, teachers, 3 meals, fruit & books', 'بجلی، اساتذہ، تین وقت طعام، پھل اور کتب')), 'gold', 'margin-bottom:0;'),
      kpiBox(bi('Bank C - Waqf Reserve', 'بینک C - وقف اثاثہ'), esc(fmtRupees(ar.waqfReceiptsInr)), esc(bi('Durable campus facilities & Phase 2 labs', 'مستقل کیمپس عمارت اور فیز 2 لیبز')), 'blue', 'margin-bottom:0;'),
      '</div>',
      `<h3 style="margin:12px 0 8px;font-size:15px;color:var(--emerald-dark);">${esc(bi('Recent Anonymized & Voluntary Acknowledgements', 'حالیہ رضاکارانہ تعاون کی مصدقہ رسیدیں'))}</h3>`,
      '<div class="table-wrap"><table class="data-table"><thead><tr>',
      `<th>${esc(bi('Receipt Serial', 'رسید نمبر'))}</th>`,
      `<th>${esc(bi('Donor', 'معاون'))}</th>`,
      `<th>${esc(bi('Bank', 'بینک'))}</th>`,
      `<th class="num">${esc(bi('Amount', 'رقم'))}</th>`,
      `<th>${esc(bi('Date', 'تاریخ'))}</th>`,
      `<th class="no-print">${esc(bi('Action', 'عمل'))}</th>`,
      `</tr></thead><tbody>${ackRows}</tbody></table></div>`,
      '</div>'
    ].join('');
  }

  /* ------------------ SUBTAB 2: 10 SHAWWAL ADMISSION FORM ------------------ */

  function renderAdmissionConf(res) {
    if (!res) return '';
    return [
      '<div class="card" style="border:2px solid var(--emerald);background:var(--emerald-soft);">',
      `<div class="card-head"><div><span class="badge badge-em">${esc(bi('Application Received', 'درخواست موصول'))}</span><h2 class="card-title" style="margin-top:6px;">${esc(bi('10 Shawwal Admission Confirmation', '10 شوال داخلہ تصدیقی رسید'))}</h2></div><button type="button" class="btn btn-gold btn-sm" data-pub-action="print-admission-slip">${esc(bi('Print Confirmation Slip', 'تصدیقی سلپ پرنٹ کریں'))}</button></div>`,
      '<div class="grid-3">',
      metaBox(bi('Reference No.', 'ریفرنس نمبر'), `<div class="ltr-keep" style="font-size:19px;font-weight:800;color:var(--emerald-dark);">${esc(res.referenceNo)}</div>`),
      metaBox(bi('4-Digit OTP', '4 ہندسوں کا او ٹی پی'), `<div class="gate-pass-otp ltr-keep">${esc(res.otpPreview)}</div>`),
      metaBox(bi('Academic Year', 'تعلیمی سال'), `<strong>${esc(res.targetHijriYear || '1447-1448')}</strong>`),
      '</div></div>'
    ].join('');
  }

  function renderAdmissionSubtab() {
    const d = state.admissionDraft;
    const trackItems = [
      { val: 'hifz', label: bi('Hifz-ul-Quran (15-Line)', 'حفظ القرآن (15 سطری)') },
      { val: 'nazirah_qaida', label: bi('Nazirah & Noorani Qaida', 'ناظرہ اور نورانی قاعدہ') },
      { val: 'tajweed', label: bi('Tajweed (Hafs / Hadar)', 'تجوید (حفص / حدر)') }
    ];
    const niosItems = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((c) => ({
      val: String(c),
      label: bi(`N.I.O.S. Class ${c}`, `این آئی او ایس کلاس ${c}`)
    }));
    const waLabel = bi('Father / Wali WhatsApp (+91...) *', 'والد واٹس ایپ (+91...) *');

    return [
      `<div class="no-student-banner"><div><strong>${esc(bi('10 Shawwal Residential Intake:', '10 شوال اقامتی داخلہ:'))}</strong> ${esc(bi('Khanqah Darul Ehsan, Sulibele, Bengaluru 562129. Zero student mobile phones permitted.', 'خانقاہ دارالاحسان، سولی بیلے، بنگلور 562129۔ طلبہ کے لیے موبائل فون ممنوع ہے۔'))}</div></div>`,
      renderAdmissionConf(state.admissionResult),
      '<div class="card">',
      `<div class="card-head"><h1 class="card-title">${esc(bi('New Residential Admission Inquiry Form', 'نئے اقامتی داخلے کی درخواست کا فارم'))}</h1><span class="badge badge-gold">10 Shawwal 1447-1448</span></div>`,
      '<form id="pubAdmissionForm" class="form-grid">',
      inputBox('admNameEn', 'applicantNameEn', bi('Student Full Name (English) *', 'طالب علم کا نام (انگریزی) *'), `required minlength="2" maxlength="120" value="${esc(d.applicantNameEn)}" placeholder="Muhammad Bilal Ahmad"`),
      inputBox('admNameUr', 'applicantNameUr', bi('Student Full Name (Urdu)', 'طالب علم کا نام (اردو)'), `dir="rtl" maxlength="160" value="${esc(d.applicantNameUr)}" placeholder="محمد بلال احمد"`, { cls: 'input urdu' }),
      inputBox('admDob', 'dob', bi('Date of Birth *', 'تاریخِ پیدائش *'), `required value="${esc(d.dob)}"`, { type: 'date', cls: 'input ltr-keep' }),
      fieldBox('admTrack', bi('Integrated Deeni Track *', 'دینی تعلیمی شعبہ *'), buildSelectHtml('admTrack', 'programTrack', trackItems, d.programTrack, 'required')),
      fieldBox('admNios', bi('N.I.O.S. Target Class (1-10) *', 'این آئی او ایس کلاس (1-10) *'), buildSelectHtml('admNios', 'niosTargetClass', niosItems, d.niosTargetClass, 'required')),
      inputBox('admWali', 'waliName', bi('Father / Wali Full Name *', 'والد / ولی کا پورا نام *'), `required minlength="2" maxlength="120" value="${esc(d.waliName)}" placeholder="Janab Abdul Kareem"`),
      inputBox('admWhatsapp', 'waliWhatsapp', waLabel, `required value="${esc(d.waliWhatsapp)}" placeholder="+919845001122"`, { type: 'tel', cls: 'input ltr-keep' }),
      inputBox('admGuardian', 'localGuardianContact', bi('Local Bengaluru / Hoskote Guardian', 'مقامی بنگلور / ہوسکوٹہ سرپرست'), `maxlength="160" value="${esc(d.localGuardianContact)}"`),
      fieldBox('admAllergy', bi('Allergy / Medical / Dietary Notes', 'الرجی / طبی احتیاط'), `<textarea id="admAllergy" name="allergyHealthNotes" class="textarea" maxlength="300">${esc(d.allergyHealthNotes)}</textarea>`, true),
      checkFieldBox('admHostel', 'isHostelRequested', bi('Request Darul Iqamah Residential Seat (Boarding, 3 Meals, Fruit & Weekly Biryani)', 'دارالاقامہ اقامتی نشست درکار ہے'), d.isHostelRequested),
      '<div id="pubAdmissionErr" class="error-text field-full" role="alert" hidden></div>',
      `<div class="form-actions field-full"><button type="submit" class="btn btn-emerald btn-lg">${esc(bi('Submit 10 Shawwal Admission Inquiry', '10 شوال داخلہ درخواست جمع کریں'))}</button><button type="button" class="btn btn-outline" data-pub-action="reset-admission">${esc(bi('Clear Form', 'فارم صاف کریں'))}</button></div>`,
      '</form></div>'
    ].join('');
  }

  /* ------------------ SUBTAB 3: TRANSPARENT NEEDS BOARD ------------------ */

  function renderNeedCard(item, selectedId) {
    const pct = Number(item.progressPct || 0);
    const title = bi(item.title_en, item.title_ur || item.title_en);
    const desc = bi(item.description_en, item.description_ur || item.description_en);
    const isSel = selectedId === item.id;
    const done = item.status === 'fulfilled';
    const urSub = !isUr() && item.title_ur
      ? `<div class="urdu" lang="ur" style="font-size:15px;color:var(--muted);">${esc(item.title_ur)}</div>`
      : '';
    return [
      `<div class="card" style="margin-bottom:0;${isSel ? 'border:2px solid var(--emerald);' : ''}">`,
      `<div class="row-between" style="margin-bottom:8px;">${fundHeadBadge(item.allowed_fund_head)}<span class="badge ${done ? 'badge-em' : 'badge-blue'}">${esc(done ? bi('Fulfilled', 'مکمل') : `${pct}%`)}</span></div>`,
      `<h3 class="card-title" style="font-size:16px;">${esc(title)}</h3>`,
      urSub,
      `<p class="help-text" style="margin:6px 0 10px;">${esc(desc)}</p>`,
      `<div class="needs-progress" role="progressbar" aria-label="${esc(`${title}: ${pct}%`)}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%;"></span></div>`,
      `<div class="row-between" style="font-size:13px;margin-bottom:12px;"><span><strong>${esc(fmtRupees(item.fulfilledInr))}</strong> ${esc(bi('received', 'موصول'))}</span><span>${esc(bi('Target:', 'ہدف:'))} <strong>${esc(fmtRupees(item.targetInr))}</strong></span></div>`,
      `<div class="row-between"><span class="help-text">${esc(bi(`Remaining: ${fmtRupees(item.remainingInr)}`, `باقی: ${fmtRupees(item.remainingInr)}`))}</span><button type="button" class="btn btn-emerald btn-sm" data-pub-action="support-need" data-need-id="${esc(item.id)}">${esc(bi('Support This Need', 'تعاون کریں'))}</button></div>`,
      '</div>'
    ].join('');
  }

  function renderContribBanners(selectedNeed) {
    const cd = state.contribDraft;
    if (state.contribBlock) {
      const urMsg = state.contribBlock.reasonUr
        ? `<div class="urdu" lang="ur" style="margin-top:6px;">${esc(state.contribBlock.reasonUr)}</div>`
        : '';
      return [
        '<div class="shariah-banner block" role="alert"><div>',
        `<div style="font-weight:800;margin-bottom:4px;">${esc(bi('HTTP 422 SHARIAH FIREWALL BLOCK - HANAFI ZAKAT TAMLEEK', 'HTTP 422 شرعی فائر وال بلاک - فقہ حنفی تملیک'))}</div>`,
        `<div>${esc(state.contribBlock.error || state.contribBlock.reasonEn || '')}</div>`,
        urMsg,
        '<div class="row" style="margin-top:10px;">',
        `<button type="button" class="btn btn-gold btn-sm" data-pub-action="switch-to-lillah">${esc(bi('Switch to Lillah (Bank B)', 'للہ (بینک B) منتخب کریں'))}</button>`,
        `<button type="button" class="btn btn-outline btn-sm" data-pub-action="switch-to-waqf">${esc(bi('Switch to Waqf (Bank C)', 'وقف (بینک C) منتخب کریں'))}</button>`,
        '</div></div></div>'
      ].join('');
    }
    const nonTamleek = selectedNeed && (selectedNeed.allowed_fund_head === 'lillah_only' || selectedNeed.allowed_fund_head === 'waqf_only');
    const warn = cd.fundHead === 'zakat' && nonTamleek
      ? `<div class="shariah-banner block"><div><strong>${esc(bi('Hanafi Shariah Notice:', 'فقہ حنفی تنبیہ:'))}</strong> ${esc(bi(`Zakat cannot fund non-Tamleek item "${selectedNeed.title_en}".`, 'غیر تملیکی ضرورت کے لیے زکوٰۃ جائز نہیں۔'))}</div></div>`
      : '';
    const r = state.contribResult;
    const okHtml = r ? [
      '<div class="shariah-banner allow" style="flex-direction:column;">',
      `<div class="row-between" style="width:100%;"><div><span class="badge badge-em">${esc(bi('Verified Receipt Issued', 'مصدقہ رسید جاری'))}</span><h3 style="margin:6px 0 2px;">${esc(r.receiptNo)}</h3></div><strong style="font-size:20px;">${esc(fmtRupees(r.amountInr))}</strong></div>`,
      `<div class="ltr-keep" style="font-size:12px;word-break:break-all;background:#FFF;padding:8px;border-radius:8px;width:100%;"><strong>SHA-256:</strong> <code>${esc(r.verifyHash)}</code></div>`,
      '<div class="row">',
      `<button type="button" class="btn btn-emerald btn-sm" data-pub-action="verify-code" data-code="${esc(r.receiptNo)}">${esc(bi('Verify Receipt', 'تصدیق کریں'))}</button>`,
      `<button type="button" class="btn btn-gold btn-sm" data-pub-action="print-contrib-receipt">${esc(bi('Print A4 Receipt', 'A4 رسید پرنٹ کریں'))}</button>`,
      '</div></div>'
    ].join('') : '';
    return warn + okHtml;
  }

  function renderNeedsSubtab() {
    const needs = Array.isArray((state.overview || {}).needsBoard) ? state.overview.needsBoard : [];
    const cd = state.contribDraft;
    const selectedNeed = needs.find((n) => n.id === cd.needItemId) || null;
    const fundItems = [
      { val: 'zakat', label: bi('Zakat (Bank A - Mustahiq Tamleek)', 'زکوٰۃ (بینک A - تملیک)') },
      { val: 'lillah', label: bi('Lillah (Bank B - Campus & Matbakh)', 'للہ (بینک B - کیمپس و مطبخ)') },
      { val: 'waqf', label: bi('Waqf (Bank C - Permanent Assets)', 'وقف (بینک C - مستقل اثاثے)') }
    ];
    const needItems = [{ val: '', label: bi('-- General Madrasa Stewardship --', '-- عمومی مدرسہ تعاون --') }]
      .concat(needs.map((n) => ({ val: n.id, label: `${bi(n.title_en, n.title_ur || n.title_en)} [${n.allowed_fund_head}]` })));
    const needsGrid = needs.length > 0
      ? `<div class="grid-2" style="margin-bottom:20px;">${needs.map((i) => renderNeedCard(i, cd.needItemId)).join('')}</div>`
      : `<div class="card empty-state">${esc(bi('No open needs right now.', 'اس وقت کوئی ضرورت درج نہیں۔'))}</div>`;
    const anonDis = cd.isAnonymous ? ' disabled' : '';

    return [
      '<div class="shariah-banner allow"><div>',
      `<div style="font-weight:800;margin-bottom:4px;">${esc(bi('Hazrat Thanwi (R.A.) & Hazrat Hardoi (R.A.) Zero-Begging Ethos', 'حضرت تھانویؒ اور حضرت ہردوئیؒ کا استغناء اصول'))}</div>`,
      `<div>${esc(bi('Transparent campus requirements for voluntary Ahl-e-Khair cooperation only. Bank A (Zakat), Bank B (Lillah), Bank C (Waqf) are strictly segregated.', 'کیمپس کی حقیقی ضروریات صرف اہلِ خیر کے رضاکارانہ تعاون کے لیے پیش کی جاتی ہیں۔ تینوں شرعی کھاتے الگ ہیں۔'))}</div>`,
      '</div></div>',
      `<div class="sec-head"><div><h1>${esc(bi('Live Campus Needs Board', 'لائیو کیمپس ضروریات بورڈ'))}</h1></div></div>`,
      needsGrid,
      '<div class="card" id="pubContribCard">',
      `<div class="card-head"><div><h2 class="card-title">${esc(bi('Voluntary Contribution & Instant SHA-256 Receipt', 'رضاکارانہ تعاون اور فوری مصدقہ رسید'))}</h2></div><span class="badge badge-em">${esc(bi('Hanafi Zakat Firewall', 'حنفی زکوٰۃ فائر وال'))}</span></div>`,
      renderContribBanners(selectedNeed),
      state.contribError ? `<div class="error-text" role="alert" style="margin-bottom:12px;">${esc(state.contribError)}</div>` : '',
      '<form id="pubContribForm" class="form-grid">',
      fieldBox('conFundHead', bi('Segregated Fund Head *', 'شرعی فنڈ مد *'), buildSelectHtml('conFundHead', 'fundHead', fundItems, cd.fundHead, 'required')),
      fieldBox('conNeedItem', bi('Linked Need Item', 'متعلقہ ضرورت'), buildSelectHtml('conNeedItem', 'needItemId', needItems, cd.needItemId)),
      inputBox('conAmount', 'amountInr', bi('Amount (INR) *', 'رقم (روپے) *'), `required min="1" max="10000000" step="1" value="${esc(cd.amountInr)}" placeholder="5000"`, { type: 'number', cls: 'input ltr-keep' }),
      inputBox('conUtr', 'bankUtrRef', bi('Bank IFSC / UPI UTR Reference', 'بینک / یو پی آئی UTR'), `maxlength="80" value="${esc(cd.bankUtrRef)}" placeholder="UTR609912345678"`, { cls: 'input ltr-keep' }),
      inputBox('conDonorName', 'donorName', bi('Donor / Well-Wisher Name', 'معاون کا نام'), `maxlength="120" value="${esc(cd.donorName)}"${anonDis}`),
      inputBox('conWhatsapp', 'donorWhatsapp', bi('WhatsApp for Receipt (+91...)', 'رسید کے لیے واٹس ایپ'), `maxlength="32" value="${esc(cd.donorWhatsapp)}" placeholder="+919845001122"`, { type: 'tel', cls: 'input ltr-keep' }),
      checkFieldBox('conAnon', 'isAnonymous', bi('Keep Anonymous (Gumnam / Ahl-e-Khair)', 'نام گمنام (اہلِ خیر) رکھیں'), cd.isAnonymous),
      `<div class="form-actions field-full"><button type="submit" class="btn btn-emerald btn-lg">${esc(bi('Record Contribution & Issue SHA-256 Receipt', 'تعاون درج کریں اور رسید حاصل کریں'))}</button></div>`,
      '</form></div>'
    ].join('');
  }

  /* ------------------ SUBTAB 4: QR RECEIPT & SANAD VERIFIER ------------------ */

  function renderVerifyResult() {
    if (state.verifyLoading) return `<div class="loading-state">${esc(bi('Verifying cryptographic record...', 'تصدیق جاری ہے...'))}</div>`;
    if (state.verifyError) return `<div class="shariah-banner block" role="alert"><div>${esc(state.verifyError)}</div></div>`;
    const res = state.verifyResult;
    if (!res) return '';
    if (!res.verified || !res.document) {
      const reason = res.document && res.document.revokedReason
        ? `<div><strong>${esc(bi('Reason:', 'وجہ:'))}</strong> ${esc(res.document.revokedReason)}</div>`
        : '';
      return [
        '<div class="shariah-banner block" role="alert"><div>',
        `<strong>${esc(bi('NOT VERIFIED / NOT FOUND OR REVOKED', 'تصدیق ناکام - ریکارڈ نہیں ملا یا منسوخ ہے'))}</strong>`,
        `<div>${esc(res.message || bi('No valid credential found.', 'کوئی مصدقہ ریکارڈ نہیں ملا۔'))}</div>`,
        reason,
        '</div></div>'
      ].join('');
    }
    const doc = res.document;
    const holderUr = doc.holderNameUr ? ` <span class="urdu" lang="ur" style="font-weight:400;">${esc(doc.holderNameUr)}</span>` : '';
    const cells = [
      metaBox(bi('Serial Number', 'سیریل نمبر'), `<strong class="ltr-keep"><code>${esc(doc.serialNo)}</code></strong>`),
      metaBox(bi('Holder / Recipient', 'نام'), `<strong>${esc(doc.holderNameEn)}${holderUr}</strong>`),
      doc.fundHead ? metaBox(bi('Fund Head', 'شرعی مد'), `<span class="badge badge-gold">${esc(doc.fundHead)}</span>`) : '',
      doc.amountInr != null ? metaBox(bi('Verified Amount', 'مصدقہ رقم'), `<strong style="font-size:18px;color:var(--emerald-dark);">${esc(fmtRupees(doc.amountInr))}</strong>`) : '',
      metaBox(bi('Issued By', 'جاری کنندہ'), `<strong>${esc(doc.issuedBy)}</strong>`),
      metaBox(bi('Issued Date & Status', 'تاریخ اور حیثیت'), `<span class="ltr-keep">${esc(getI18n().fmtDate(doc.issuedAt))}</span> | <span class="badge badge-em">${esc(doc.status)}</span>`)
    ].join('');
    return [
      '<div class="sanad-frame">',
      `<div class="row-between" style="margin-bottom:12px;"><span class="badge badge-em">${esc(bi('VERIFIED AUTHENTIC RECORD', 'مصدقہ اصلی ریکارڈ'))}</span><button type="button" class="btn btn-gold btn-sm no-print" data-pub-action="print-verified-doc">${esc(bi('Print A4 Certificate / Receipt', 'A4 سند / رسید پرنٹ کریں'))}</button></div>`,
      `<div class="row-between" style="align-items:flex-start;"><div><h2 class="card-title" style="font-size:20px;">${esc(credentialTypeLabel(doc.credentialType))}</h2><div class="help-text">${esc(res.message || '')}</div></div><div class="qr-verify-box">${renderQrSvg(doc.serialNo)}</div></div>`,
      `<div class="grid-2" style="margin-top:10px;">${cells}</div>`,
      `<div class="ltr-keep" style="margin-top:12px;padding:10px;background:var(--surface-alt);border-radius:10px;font-size:12px;word-break:break-all;"><strong>SHA-256:</strong> <code>${esc(doc.verifyHash)}</code></div>`,
      '</div>'
    ].join('');
  }

  function renderVerifySubtab() {
    const sampleBtns = SAMPLE_CODES.map((s) => {
      const lbl = `${s.code} (${bi(s.en, s.ur)})`;
      return `<button type="button" class="btn btn-outline btn-sm ltr-keep" data-pub-action="verify-code" data-code="${esc(s.code)}">${esc(lbl)}</button>`;
    }).join('');
    const verifyCtrl = [
      '<div class="row">',
      `<input type="text" id="pubVerifyInput" name="code" class="input ltr-keep" style="flex:1 1 280px;" required value="${esc(state.verifyCode)}" aria-label="${esc(bi('Receipt or Sanad verification serial number', 'رسید یا سند تصدیقی سیریل نمبر'))}" placeholder="MQWS-2026-LIL-001428 / SANAD-MQWS-HIFZ-1447-0051" />`,
      `<button type="submit" class="btn btn-emerald">${esc(bi('Verify Now', 'تصدیق کریں'))}</button>`,
      '</div>'
    ].join('');

    return [
      '<div class="card">',
      '<div class="card-head"><div>',
      `<h1 class="card-title">${esc(bi('Instant QR Receipt & Alumni Sanad Verifier', 'فوری QR رسید اور سندِ فضلاء کی تصدیق'))}</h1>`,
      `<p class="help-text" style="margin:3px 0 0;">${esc(bi('Enter receipt serial, alumni Sanad serial, or 12+ character SHA-256 hash prefix.', 'رسید نمبر، سند سیریل یا SHA-256 ہیش درج کریں۔'))}</p>`,
      '</div><span class="badge badge-em">SHA-256 OpenBadge v3</span></div>',
      '<form id="pubVerifyForm" class="form-grid" style="margin-bottom:14px;">',
      fieldBox('pubVerifyInput', bi('Receipt / Sanad Serial or SHA-256 Prefix', 'رسید / سند سیریل یا SHA-256 ہیش'), verifyCtrl, true),
      '</form>',
      `<div class="row" style="margin-bottom:16px;"><span class="help-text">${esc(bi('Quick Samples:', 'فوری نمونے:'))}</span>${sampleBtns}</div>`,
      renderVerifyResult(),
      '</div>'
    ].join('');
  }

  /* ------------------ BILINGUAL A4 PRINT TEMPLATES ------------------ */

  function buildSanadPrintHtml(doc) {
    if (!doc) return '';
    const urHolder = doc.holderNameUr ? `<div class="urdu" lang="ur" style="font-size:21px;color:var(--gold-text);">${esc(doc.holderNameUr)}</div>` : '';
    const body = [
      '<div style="text-align:center;margin:14px 0;">',
      `<div class="help-text">${esc(bi('This is to certify with honour that', 'تصدیق کی جاتی ہے کہ'))}</div>`,
      `<div style="font-size:22px;font-weight:800;color:var(--emerald-dark);">${esc(doc.holderNameEn)}</div>`,
      urHolder,
      `<div style="margin-top:8px;"><span class="badge badge-gold">${esc(credentialTypeLabel(doc.credentialType))}</span></div>`,
      '</div>',
      kvTable([
        [bi('Serial No.', 'سیریل نمبر'), `<td class="ltr-keep"><strong>${esc(doc.serialNo)}</strong></td>`],
        [bi('Issued Date & Status', 'تاریخ اور حیثیت'), `<td><span class="ltr-keep">${esc(getI18n().fmtDate(doc.issuedAt))}</span> (${esc(doc.status || 'valid')})</td>`],
        [bi('Issued By', 'جاری کنندہ'), `<td>${esc(doc.issuedBy || 'Mufti Abu Hurairah Faisal Sahab')}</td>`],
        ['SHA-256', `<td class="ltr-keep" style="word-break:break-all;font-size:11.5px;"><code>${esc(doc.verifyHash)}</code></td>`]
      ])
    ].join('');
    const sig = [
      '<div class="grid-2" style="margin-top:26px;padding-top:16px;border-top:1px dashed var(--line);text-align:center;">',
      `<div><strong>${esc(bi('Mohtamim / Shariah Lead', 'مہتمم / شوریٰ ذمہ دار'))}</strong><div class="help-text">${esc(bi('Signature & Seal', 'دستخط اور مہر'))}</div></div>`,
      `<div><strong>${esc(bi('Nazim-e-Talimat', 'ناظمِ تعلیمات'))}</strong><div class="help-text">${esc(bi('Academic Signature', 'تعلیمی تصدیقی دستخط'))}</div></div>`,
      '</div>'
    ].join('');
    return printDocShell('', bi('Official Sanad Certificate (OpenBadge v3)', 'سرکاری سند (OpenBadge v3)'), body, sig, { frameCls: 'sanad-frame', qrCode: doc.serialNo });
  }

  function buildReceiptPrintHtml(receipt) {
    if (!receipt) return '';
    const serial = receipt.receiptNo || receipt.serialNo || 'MQWS-RCPT';
    const headVal = `${receipt.fundHead || '-'}${receipt.bankBucket ? ` (${receipt.bankBucket})` : ''}`;
    const body = kvTable([
      [bi('Receipt Serial', 'رسید نمبر'), `<td class="ltr-keep"><strong>${esc(serial)}</strong></td>`],
      [bi('Donor', 'معاون'), `<td>${esc(receipt.holderNameEn || receipt.donorName || bi('Ahl-e-Khair (Anonymous)', 'اہلِ خیر (گمنام)'))}</td>`],
      [bi('Shariah Head / Bank', 'شرعی مد / بینک'), `<td>${esc(headVal)}</td>`],
      receipt.amountInr != null ? [bi('Amount (INR)', 'رقم'), `<td><strong>${esc(fmtRupees(receipt.amountInr))}</strong></td>`] : null,
      [bi('Issued By', 'جاری کنندہ'), `<td>${esc(receipt.issuedBy || 'Haji Yusuf Sahab (Finance & Admin)')}</td>`],
      ['SHA-256', `<td class="ltr-keep" style="word-break:break-all;font-size:11.5px;"><code>${esc(receipt.verifyHash)}</code></td>`]
    ]);
    const sig = [
      '<div class="row-between" style="margin-top:22px;padding-top:14px;border-top:1px dashed var(--line);">',
      `<div class="help-text">${esc(bi('Verify online using Serial or QR above.', 'اوپر دیے گئے QR یا سیریل سے آن لائن تصدیق کریں۔'))}</div>`,
      `<div style="text-align:center;"><strong>${esc(bi('Finance & Admin Lead', 'ناظمِ مالیات و انتظامیہ'))}</strong></div>`,
      '</div>'
    ].join('');
    return printDocShell('', bi('Official Voluntary Contribution Receipt', 'رضاکارانہ تعاون کی سرکاری رسید'), body, sig, { frameCls: 'receipt-sheet', qrCode: serial });
  }

  function buildAnnualReportPrintHtml() {
    const ov = state.overview || {};
    const st = ov.stats || {};
    const ar = ov.annualReport || {};
    const rows = (ar.recentAcknowledgements || []).map((r) => [
      `<tr><td class="ltr-keep">${esc(r.receiptNo)}</td>`,
      `<td>${esc(r.donorLabel)}</td>`,
      `<td>${esc(r.bankBucket)}</td>`,
      `<td class="num">${esc(fmtRupees(r.amountInr))}</td></tr>`
    ].join('')).join('') || '<tr><td colspan="4" class="empty-state">-</td></tr>';
    const body = [
      '<div class="grid-3" style="margin-bottom:14px;">',
      kpiBox(bi('Students', 'طلبہ'), esc(st.totalActive || 34), '', '', 'margin-bottom:0;'),
      kpiBox(bi('Bank A (Zakat)', 'بینک A (زکوٰۃ)'), esc(fmtRupees(ar.zakatReceiptsInr)), '', 'gold', 'margin-bottom:0;'),
      kpiBox(bi('Bank B+C (Lillah/Waqf)', 'بینک B+C (للہ/وقف)'), esc(fmtRupees((ar.lillahReceiptsInr || 0) + (ar.waqfReceiptsInr || 0))), '', 'blue', 'margin-bottom:0;'),
      '</div>',
      '<table class="data-table"><thead><tr>',
      `<th>${esc(bi('Receipt', 'رسید'))}</th><th>${esc(bi('Donor', 'معاون'))}</th><th>${esc(bi('Bank', 'بینک'))}</th><th class="num">${esc(bi('Amount', 'رقم'))}</th>`,
      `</tr></thead><tbody>${rows}</tbody></table>`
    ].join('');
    const sig = [
      '<div class="grid-2" style="margin-top:20px;padding-top:12px;border-top:1px dashed var(--line);text-align:center;">',
      `<div><strong>${esc(bi('Mohtamim / Shariah Lead', 'مہتمم / شوریٰ'))}</strong></div>`,
      `<div><strong>${esc(bi('Finance & Admin Lead', 'ناظمِ مالیات'))}</strong></div>`,
      '</div>'
    ].join('');
    const sub = bi(`Annual Financial & Academic Report (${ar.academicCalendar || '10 Shawwal - 18 Ramadan'})`, 'سالانہ مالی و تعلیمی رپورٹ');
    return printDocShell('', sub, body, sig, { frameCls: 'receipt-sheet', qrCode: 'MQWS-ANNUAL-1447' });
  }

  function buildAdmissionSlipHtml() {
    const r = state.admissionResult;
    if (!r) return '';
    const body = kvTable([
      [bi('Reference No.', 'ریفرنس'), `<td class="ltr-keep"><strong>${esc(r.referenceNo)}</strong></td>`],
      [bi('4-Digit OTP', 'او ٹی پی'), `<td class="ltr-keep"><strong>${esc(r.otpPreview)}</strong></td>`],
      [bi('Applicant', 'طالب علم'), `<td>${esc(r.submittedApplicantEn)}</td>`],
      [bi('Track & Class', 'شعبہ اور کلاس'), `<td>${esc(`${trackLabel(r.submittedTrack)} | N.I.O.S. ${r.submittedNiosClass}`)}</td>`],
      [bi('Father / Wali', 'والد / ولی'), `<td>${esc(r.submittedWaliName)} (<span class="ltr-keep">${esc(r.submittedWaliWhatsapp)}</span>)</td>`]
    ]);
    return printDocShell('', bi('10 Shawwal Admission Confirmation Slip', '10 شوال داخلہ تصدیقی سلپ'), body, '', { frameCls: 'receipt-sheet', qrCode: r.referenceNo });
  }

  function buildVerifiedDocPrintHtml(doc) {
    const c = String((doc && doc.credentialType) || '').toLowerCase();
    if (c === 'annual_report_summary') return buildAnnualReportPrintHtml();
    if (c === 'voluntary_receipt') return buildReceiptPrintHtml(doc);
    return buildSanadPrintHtml(doc);
  }

  /* ------------------ ACTIONS & EVENTS ------------------ */

  async function executeVerifyFetch(clean) {
    try {
      const res = await getApi().get('/api/public/verify?code=' + encodeURIComponent(clean), { cacheKey: 'public_verify_' + clean });
      if (res && res.ok) state.verifyResult = res;
      else state.verifyError = safeErrorMessage(res, 'Could not verify code.', 'کوڈ کی تصدیق نہیں ہو سکی۔');
    } catch (_err) {
      state.verifyError = bi('Network error while verifying credential.', 'تصدیق کے دوران نیٹ ورک خرابی پیش آئی۔');
    } finally {
      state.verifyLoading = false;
      render();
    }
  }

  async function runVerification(code, formEl) {
    const clean = String(code || '').trim();
    if (!clean) return;
    state.verifyCode = clean;
    state.verifyLoading = true;
    state.verifyError = '';
    state.verifyResult = null;
    render();
    await withLock(formEl, () => executeVerifyFetch(clean));
  }

  function applyAdmissionSuccess(res, payload) {
    const extra = {
      submittedApplicantEn: payload.applicantNameEn,
      submittedTrack: payload.programTrack,
      submittedNiosClass: payload.niosTargetClass,
      submittedWaliName: payload.waliName,
      submittedWaliWhatsapp: payload.waliWhatsapp,
      submittedHostel: payload.isHostelRequested
    };
    state.admissionResult = Object.assign({}, res, extra);
    toast(bi('Admission inquiry submitted! Ref: ' + res.referenceNo, 'داخلہ درخواست جمع: ' + res.referenceNo), 'success');
    render();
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
    state.admissionDraft = Object.assign({}, payload, { niosTargetClass: String(payload.niosTargetClass) });
    const errBox = form.querySelector('#pubAdmissionErr');
    if (errBox) errBox.hidden = true;

    await withLock(form, async () => {
      const res = await getApi().post('/api/public/admissions', payload);
      if (res && res.ok) { applyAdmissionSuccess(res, payload); return; }
      const msg = safeErrorMessage(res, 'Admission submission failed.', 'داخلہ درخواست جمع نہیں ہو سکی۔');
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      toast(msg, 'error');
    });
  }

  async function applyContribResponse(res, payload, isAnon) {
    if (res && res.ok) {
      const donorName = isAnon
        ? bi('Ahl-e-Khair (Anonymous)', 'اہلِ خیر (گمنام)')
        : (payload.donorName || bi('Ahl-e-Khair', 'اہلِ خیر'));
      state.contribResult = Object.assign({}, res, { donorName });
      toast(bi('Verified receipt issued: ' + res.receiptNo, 'مصدقہ رسید جاری: ' + res.receiptNo), 'success');
      await loadOverview(true);
      render();
      return;
    }
    if (res && (res.status === 422 || res.code === 'SHARIAH_BLOCK_NON_TAMLEEK' || res.code === 'SHARIAH_BLOCK_SAYYID')) {
      state.contribBlock = {
        error: res.error,
        code: res.code,
        reasonEn: res.details && res.details.reasonEn,
        reasonUr: res.details && res.details.reasonUr
      };
      toast(bi('Blocked by Hanafi Zakat Shariah Firewall (HTTP 422).', 'حنفی زکوٰۃ شرعی فائر وال نے روک دیا۔'), 'warn');
      render();
      return;
    }
    state.contribError = safeErrorMessage(res, 'Could not record contribution.', 'تعاون درج نہیں ہو سکا۔');
    toast(state.contribError, 'error');
    render();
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
    state.contribDraft = Object.assign({}, payload, { needItemId: payload.needItemId || '', amountInr: payload.amountInr ? String(payload.amountInr) : '' });
    state.contribBlock = null;
    state.contribError = '';
    state.contribResult = null;

    await withLock(form, async () => {
      const res = await getApi().post('/api/public/needs', payload);
      await applyContribResponse(res, payload, isAnon);
    });
  }

  function syncContribDraftFromDom(panel) {
    const form = panel.querySelector('#pubContribForm');
    if (!form) return;
    const val = (s) => (form.querySelector(s) ? form.querySelector(s).value : '');
    const nameEl = form.querySelector('#conDonorName');
    const anEl = form.querySelector('#conAnon');
    state.contribDraft.fundHead = val('#conFundHead') || state.contribDraft.fundHead;
    state.contribDraft.needItemId = val('#conNeedItem');
    state.contribDraft.amountInr = val('#conAmount');
    state.contribDraft.bankUtrRef = val('#conUtr');
    if (nameEl && !nameEl.disabled) state.contribDraft.donorName = nameEl.value;
    state.contribDraft.donorWhatsapp = val('#conWhatsapp');
    if (anEl) state.contribDraft.isAnonymous = anEl.checked;
  }

  function handleActionClick(btn, panel) {
    const action = btn.getAttribute('data-pub-action');
    if (action === 'support-need') { selectNeed(btn.getAttribute('data-need-id') || '', panel); return; }
    if (action === 'switch-to-lillah' || action === 'switch-to-waqf') { state.contribDraft.fundHead = action === 'switch-to-waqf' ? 'waqf' : 'lillah'; state.contribBlock = null; render(); return; }
    if (action === 'verify-code') { openVerify(btn.getAttribute('data-code') || ''); return; }
    if (action === 'print-annual-report') { openPrintModal(bi('Annual Report', 'سالانہ رپورٹ'), buildAnnualReportPrintHtml(), btn); return; }
    if (action === 'print-admission-slip') { openPrintModal(bi('Admission Confirmation', 'داخلہ تصدیق'), buildAdmissionSlipHtml(), btn); return; }
    if (action === 'print-contrib-receipt' && state.contribResult) { openPrintModal(bi('Receipt - ' + state.contribResult.receiptNo, 'رسید - ' + state.contribResult.receiptNo), buildReceiptPrintHtml(state.contribResult), btn); return; }
    if (action === 'print-verified-doc' && state.verifyResult && state.verifyResult.document) { const d = state.verifyResult.document; openPrintModal(credentialTypeLabel(d.credentialType) + ' - ' + d.serialNo, buildVerifiedDocPrintHtml(d), btn); return; }
    if (action === 'reset-admission') { state.admissionResult = null; state.admissionDraft = defaultAdmissionDraft(); render(); }
  }

  function handlePanelClick(e, panel) {
    const tab = e.target.closest('[data-pub-subtab]');
    if (tab) {
      openSubtab(tab.getAttribute('data-pub-subtab'));
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const btn = e.target.closest('[data-pub-action]');
    if (btn) handleActionClick(btn, panel);
  }

  function bindEvents(panel) {
    panel.addEventListener('click', (e) => handlePanelClick(e, panel));
    panel.addEventListener('change', (e) => {
      const id = e.target && e.target.id;
      if (id === 'conFundHead' || id === 'conNeedItem' || id === 'conAnon') {
        syncContribDraftFromDom(panel);
        state.contribBlock = null;
        render();
      }
    });
    panel.addEventListener('submit', (e) => {
      const form = e.target;
      if (!form || form.tagName !== 'FORM') return;
      e.preventDefault();
      if (form.id === 'pubAdmissionForm') handleAdmissionSubmit(form);
      else if (form.id === 'pubContribForm') handleContribSubmit(form);
      else if (form.id === 'pubVerifyForm') {
        const inp = form.querySelector('#pubVerifyInput');
        runVerification(inp ? inp.value : '', form);
      }
    });
  }

  function openSubtab(tabId) { if (SUBTABS.some((s) => s.id === tabId)) { state.activeSubtab = tabId; render(); } }
  function openVerify(code) { state.activeSubtab = 'pub_verify'; runVerification(code); }
  function selectNeed(needId, panelRef) {
    const found = ((state.overview && state.overview.needsBoard) || []).find((n) => n.id === needId);
    state.activeSubtab = 'pub_needs';
    state.contribDraft.needItemId = needId || '';
    state.contribBlock = null;
    state.contribError = '';
    if (found && found.allowed_fund_head === 'waqf_only') state.contribDraft.fundHead = 'waqf';
    else if (found && found.allowed_fund_head === 'lillah_only') state.contribDraft.fundHead = 'lillah';
    render();
    const card = (panelRef || getPanel()) && (panelRef || getPanel()).querySelector('#pubContribCard');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function render() {
    const panel = getPanel();
    if (!panel) return;
    let bodyHtml = '';
    if (state.activeSubtab === 'pub_home') bodyHtml = renderHomeSubtab();
    else if (state.activeSubtab === 'pub_admission') bodyHtml = renderAdmissionSubtab();
    else if (state.activeSubtab === 'pub_needs') bodyHtml = renderNeedsSubtab();
    else if (state.activeSubtab === 'pub_verify') bodyHtml = renderVerifySubtab();
    const err = state.loadError && !state.overview ? `<div class="error-text" role="alert" style="margin-bottom:14px;">${esc(state.loadError)}</div>` : '';
    renderHtml(panel, renderSubtabs() + err + bodyHtml);
  }

  async function init() {
    const panel = getPanel();
    if (!panel) return;
    if (!state.initialized) { bindEvents(panel); state.initialized = true; }
    if (!panel.querySelector('h1') || state.overview || state.activeSubtab !== 'pub_home') render();
    await loadOverview(true);
    render();
  }

  global.MQWS_PORTAL_PUBLIC = { init, render, openSubtab, openVerify, selectNeed };
})(typeof window !== 'undefined' ? window : globalThis);
