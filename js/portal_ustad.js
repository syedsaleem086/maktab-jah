/* Madrasa Markazul Quran Was Sunnah - Portal 3: Offline-First Elder-Friendly Ustad App */
(function initMQWSPortalUstad(global) {
  'use strict';

  const ALLOWED_ROLES = ['shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory', 'ustad_hifz', 'ustad_nazirah_tajweed', 'ustad_nios', 'senior_reviewing_ustad', 'medical_duty_ustad'];
  const REVIEW_ROLES = ['senior_reviewing_ustad', 'shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory'];
  const ATTENDANCE_CYCLE = ['present', 'absent', 'late', 'home_leave_otp', 'clinic_vehicle_visit'];
  const ATTENDANCE_META = {
    present: { en: 'Present', ur: 'حاضر', cls: 'btn-emerald' }, absent: { en: 'Absent', ur: 'غیر حاضر', cls: 'btn-danger' },
    late: { en: 'Late', ur: 'تاخیر', cls: 'btn-gold' }, home_leave_otp: { en: 'Home Leave', ur: 'گھریلو رخصت', cls: 'btn-outline' },
    clinic_vehicle_visit: { en: 'Clinic', ur: 'کلینک', cls: 'btn-gold' }
  };
  const SESSIONS = [
    ['fajr_hifz', 'Fajr Hifz Halqah', 'فجر حلقہ حفظ'], ['morning_nios_1_10', 'Morning N.I.O.S. Class 1-10', 'صبح این آئی او ایس کلاس 1-10'],
    ['zuhr_jamaat', 'Zuhr Jamaat & Manzil', 'ظہر جماعت و منزل'], ['asr_tajweed_nazirah', 'Asr Tajweed & Nazirah', 'عصر تجوید و ناظرہ'],
    ['weekly_anjuman', 'Weekly Anjuman', 'ہفتہ وار انجمن'], ['sports_day', 'Campus Sports Day', 'کیمپس کھیل سیشن'],
    ['isha_muster', 'Isha Hostel Muster', 'عشاء دارالاقامہ حاضری']
  ];
  const MISTAKE_CYCLE = ['', 'memory_blank', 'tajweed_madd', 'harakat_slip', 'luqma'];
  const MISTAKE_META = {
    memory_blank: { code: 'M', en: 'Memory Blank', ur: 'حفظ میں اٹک' }, tajweed_madd: { code: 'T', en: 'Tajweed / Madd', ur: 'تجوید / مد' },
    harakat_slip: { code: 'H', en: 'Harakat Slip', ur: 'حرکات کی غلطی' }, luqma: { code: 'L', en: 'Luqma Prompt', ur: 'استاد کا لقمہ' }
  };
  const GRADE_META = { 1: { en: 'Repeat', ur: 'دوبارہ مشق' }, 2: { en: 'Needs Review', ur: 'توجہ درکار' }, 3: { en: 'Jayyid', ur: 'جید' }, 4: { en: 'Jayyid Jiddan', ur: 'جید جداً' }, 5: { en: 'Mumtaz', ur: 'ممتاز' } };
  const VOICE_SAMPLES = [
    { en: 'Urdu Hifz Sample (Bilal - Para 29)', ur: 'اردو حفظ مثال (بلال - پارہ 29)', text: 'بلال کا آج پارہ ۲۹، آٹھ سطر سبق، منزل پارہ ۲۷، ایک تجوید غلطی، ممتاز' },
    { en: 'English/Roman Sample (Abdullah - Para 24)', ur: 'انگریزی/رومن مثال (عبداللہ - پارہ 24)', text: 'Abdullah Para 24 12 lines sabaq 2 pages sabqi manzil para 21 0 mistakes Mumtaz' },
    { en: 'Weekly Anjuman Sample (Syed Hamza)', ur: 'ہفتہ وار انجمن مثال (سید حمزہ)', text: 'Syed Hamza Haftawar Anjuman Taqreer Mumtaz' }
  ];

  function todayIstIso() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }

  const state = {
    initialized: false, loading: false, error: '', activeSubtab: 'ust_roll', track: 'all',
    sessionCode: 'fajr_hifz', dateIso: todayIstIso(), data: null, rollDraft: {},
    selectedStudentId: '', selectedSurahKey: 'surah_67', wordPins: {}, resolvePinIds: {},
    graceLogs: [], graceTimerId: null, voiceTranscript: VOICE_SAMPLES[0].text,
    voiceRecording: false, voiceRecognition: null, voiceParsed: null, voiceMode: 'hifz',
    qaidaStudentId: '', showPhase2: false, lastCognitiveLoad: null
  };

  function i18n() { return global.MQWS_I18N; }
  function api() { return global.MQWS_API; }
  function app() { return global.MQWS_APP; }
  function panel() { return document.getElementById('panel-ustad'); }
  function esc(v) { return i18n().esc(v); }
  function isUrdu() { return i18n().lang === 'ur'; }
  function tr(en, ur) { return isUrdu() ? ur : en; }
  function fmtDate(iso) { return i18n().fmtDate(iso); }
  function renderHtml(el, html) { if (el && i18n() && typeof i18n().renderHtml === 'function') i18n().renderHtml(el, html); }
  function arDigits(n) { return i18n() && typeof i18n().toArabicDigits === 'function' ? i18n().toArabicDigits(n) : String(n ?? '').replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]); }
  function qrSvg(code) { return i18n() && typeof i18n().renderQrSvg === 'function' ? i18n().renderQrSvg(code, 76) : '<span class="badge badge-em ltr-keep">QR: ' + esc(code) + '</span>'; }
  function isAuthorized() { return Boolean(api() && api().user && ALLOWED_ROLES.includes(api().user.activeRole)); }
  function canLogMonthlyReview() { return Boolean(api() && api().user && REVIEW_ROLES.includes(api().user.activeRole)); }
  function getStudents() { return state.data && Array.isArray(state.data.students) ? state.data.students : []; }
  function formatCountdown(s) { const n = Math.max(0, Math.floor(Number(s) || 0)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }
  function studentDisplay(s) { return s ? (isUrdu() && s.full_name_ur ? s.full_name_ur : s.full_name_en || '') : ''; }
  function gradeLabel(num, fb) { const g = GRADE_META[Number(num)]; return g ? tr(g.en, g.ur) : (fb ? String(fb) : tr('Jayyid Jiddan', 'جید جداً')); }
  function attLabel(code) { const m = ATTENDANCE_META[code] || ATTENDANCE_META.present; return tr(m.en, m.ur); }

  function trackName(t) { return ({ hifz: tr('Hifz', 'حفظ'), nazirah_qaida: tr('Nazirah / Qaida', 'ناظرہ / قاعدہ'), tajweed: tr('Tajweed', 'تجوید') })[t] || String(t || ''); }
  function field(id, label, inputHtml, full) { return `<div class="field${full ? ' field-full' : ''}"><label for="${esc(id)}" class="field-label ur-text">${esc(label)}</label>${inputHtml}</div>`; }
  function selOpts(items, selected) { return items.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(selected) ? ' selected' : ''}>${esc(l)}</option>`).join(''); }

  function runLocked(targetEl, fn) {
    if (app() && typeof app().withButtonLock === 'function') return app().withButtonLock(targetEl, fn);
    if (!targetEl || targetEl.disabled) return targetEl ? Promise.resolve() : Promise.resolve().then(fn);
    targetEl.disabled = true;
    return Promise.resolve().then(fn).finally(() => { targetEl.disabled = false; });
  }

  function getCurrentStudent() {
    const list = getStudents();
    if (list.length === 0) return null;
    const found = list.find((s) => s.id === state.selectedStudentId) || list.find((s) => s.program_track === 'hifz') || list[0];
    state.selectedStudentId = found.id;
    return found;
  }

  /* ------------------ IN-PLACE GRACE TIMER & MUSHAF / ROLL CALL UPDATERS ------------------ */

  function updateGraceHost() { const host = document.getElementById('ustadGraceHost'); if (host) renderHtml(host, renderGraceBars()); }

  function tickGraceBars() {
    const now = Date.now();
    const kept = [];
    for (let i = 0; i < state.graceLogs.length; i += 1) {
      const g = state.graceLogs[i];
      const rem = Math.max(0, Math.floor((Date.parse(g.notifyAfterUtc) - now) / 1000));
      if (rem <= 0) { const bar = document.querySelector(`[data-grace-bar="${g.logId}"]`); if (bar) bar.remove(); continue; }
      kept.push(g);
      const el = document.querySelector(`[data-grace-countdown="${g.logId}"]`);
      if (el) el.textContent = formatCountdown(rem) + ' ' + tr('left before Parent WhatsApp sends', 'باقی ہیں والدین کو واٹس ایپ جانے میں');
    }
    state.graceLogs = kept;
    if (kept.length === 0 && state.graceTimerId) { clearInterval(state.graceTimerId); state.graceTimerId = null; }
  }

  function syncGraceTimer() {
    if (state.graceTimerId) { clearInterval(state.graceTimerId); state.graceTimerId = null; }
    state.graceLogs = state.graceLogs.filter((g) => Date.parse(g.notifyAfterUtc) > Date.now());
    if (state.graceLogs.length > 0) state.graceTimerId = setInterval(tickGraceBars, 1000);
  }

  function upsertGraceLog(entry) {
    state.graceLogs = [entry].concat(state.graceLogs.filter((g) => g.logId !== entry.logId));
    syncGraceTimer();
    updateGraceHost();
  }

  function wordAriaLabel(w, pinType) {
    const base = `${w.translit || w.arabic} (${w.ayahRef || ''})`;
    const pm = pinType ? MISTAKE_META[pinType] : null;
    if (!pm) return `${base} - ${tr('No mistake pin, tap to tag', 'کوئی غلطی نہیں، نشان لگانے کے لیے دبائیں')}`;
    return `${base} - ${tr(`Pinned: ${pm.en} (${pm.code})`, `نشان زد: ${pm.ur} (${pm.code})`)}`;
  }

  function buildWordInnerHtml(arabicText, pinType) {
    const pm = pinType ? MISTAKE_META[pinType] : null;
    return pm ? `${esc(arabicText)}<span class="pin-tag-badge ltr-keep" aria-hidden="true">${esc(pm.code)}</span>` : esc(arabicText);
  }

  function updatePinSummaryInPlace() {
    const count = Object.keys(state.wordPins).filter((k) => state.wordPins[k]).length;
    const el = document.getElementById('mushafPinCount');
    if (el) el.textContent = tr('Pinned Now: ', 'نشان زد الفاظ: ') + count;
    const btn = document.getElementById('btnClearPins');
    if (btn) btn.hidden = count === 0;
  }

  function updateWordPinInPlace(btn, wid) {
    const cur = state.wordPins[wid] || '';
    const next = MISTAKE_CYCLE[(MISTAKE_CYCLE.indexOf(cur) + 1) % MISTAKE_CYCLE.length];
    if (next) state.wordPins[wid] = next;
    else delete state.wordPins[wid];

    for (let i = 1; i < MISTAKE_CYCLE.length; i += 1) btn.classList.remove('tag-' + MISTAKE_CYCLE[i]);
    if (next) btn.classList.add('tag-' + next);

    const words = (i18n().MUSHAF_SURAHS && i18n().MUSHAF_SURAHS[state.selectedSurahKey]) || [];
    const w = words.find((x) => x.id === wid) || {
      arabic: btn.getAttribute('data-arabic') || '',
      translit: btn.getAttribute('data-translit') || '',
      ayahRef: btn.getAttribute('data-ayah') || ''
    };
    renderHtml(btn, buildWordInnerHtml(w.arabic, next));
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    btn.setAttribute('aria-label', wordAriaLabel(w, next));
    updatePinSummaryInPlace();
  }

  function clearWordPinsInPlace() {
    state.wordPins = {};
    const buttons = document.querySelectorAll('#mushafWordsBox .ayah-word[data-word-id]');
    for (let i = 0; i < buttons.length; i += 1) {
      const b = buttons[i];
      for (let j = 1; j < MISTAKE_CYCLE.length; j += 1) b.classList.remove('tag-' + MISTAKE_CYCLE[j]);
      const ar = b.getAttribute('data-arabic') || '';
      renderHtml(b, esc(ar));
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', wordAriaLabel({ arabic: ar, translit: b.getAttribute('data-translit') || '', ayahRef: b.getAttribute('data-ayah') || '' }, ''));
    }
    updatePinSummaryInPlace();
  }

  function toggleResolvePinInPlace(btn, mid) {
    if (state.resolvePinIds[mid]) delete state.resolvePinIds[mid];
    else state.resolvePinIds[mid] = true;
    const marked = Boolean(state.resolvePinIds[mid]);
    btn.classList.toggle('btn-emerald', marked);
    btn.classList.toggle('btn-outline', !marked);
    btn.setAttribute('aria-pressed', marked ? 'true' : 'false');
    const stEl = btn.querySelector('[data-resolve-status]');
    const streak = btn.getAttribute('data-streak') || '0';
    if (stEl) stEl.textContent = marked ? tr('Will Resolve', 'حل ہو جائے گا') : tr(`Streak ${streak}/3`, `تسلسل ${streak}/3`);
  }

  function cycleAttendanceInPlace(btn, sid) {
    const cur = state.rollDraft[sid] || 'present';
    const next = ATTENDANCE_CYCLE[(ATTENDANCE_CYCLE.indexOf(cur) + 1) % ATTENDANCE_CYCLE.length];
    state.rollDraft[sid] = next;
    btn.className = 'btn ' + (ATTENDANCE_META[next] || ATTENDANCE_META.present).cls;
    btn.textContent = attLabel(next);

    const students = getStudents();
    let p = 0;
    let a = 0;
    for (let i = 0; i < students.length; i += 1) {
      const st = state.rollDraft[students[i].id] || 'present';
      if (st === 'present') p += 1;
      if (st === 'absent') a += 1;
    }
    const pEl = document.getElementById('rollPresentBadge');
    const aEl = document.getElementById('rollAbsentBadge');
    if (pEl) pEl.textContent = tr('Present: ', 'حاضر: ') + p;
    if (aEl) aEl.textContent = tr('Absent: ', 'غیر حاضر: ') + a;
  }

  /* ------------------ DATA LOADER ------------------ */

  function defaultStudentStatus(s) {
    const ex = s.todayAttendanceStatus;
    if (ex && ex !== 'unmarked' && ATTENDANCE_META[ex]) return ex;
    if (s.hostelPresenceState === 'approved_home_leave_otp') return 'home_leave_otp';
    if (s.hostelPresenceState === 'clinic_vehicle_trip') return 'clinic_vehicle_visit';
    return 'present';
  }

  async function loadHalqah(silent) {
    if (!isAuthorized()) return;
    if (!silent) { state.loading = true; state.error = ''; render(); }
    const qs = `?track=${encodeURIComponent(state.track)}&session=${encodeURIComponent(state.sessionCode)}&date=${encodeURIComponent(state.dateIso)}`;
    const res = await api().get('/api/ustad/halqah' + qs, { cacheKey: `ustad_halqah_${state.track}_${state.sessionCode}` });
    state.loading = false;
    if (!res || res.ok === false) { state.error = (res && res.error) || tr('Could not load Ustad Halqah roster.', 'استاد حلقہ کی فہرست لوڈ نہیں ہو سکی۔'); render(); return; }
    state.data = res;
    state.error = '';
    if (res.todayIso) state.dateIso = res.todayIso;

    const students = getStudents();
    state.rollDraft = Object.fromEntries(students.map((s) => [s.id, defaultStudentStatus(s)]));
    if (Array.isArray(res.activeGraceLogs)) {
      const mapped = res.activeGraceLogs.filter((g) => g.notify_after_utc && Date.parse(g.notify_after_utc) > Date.now()).map((g) => ({
        logId: g.id, studentId: g.student_id, studentNameEn: g.student_name_en || 'Student', studentNameUr: g.student_name_ur || '',
        paraNo: g.para_no, surahName: g.surah_name, sabaqLines: g.sabaq_lines, qualityGrade: g.quality_grade, gradeLabel: g.grade_label, notifyAfterUtc: g.notify_after_utc
      }));
      if (mapped.length > 0) { state.graceLogs = mapped; syncGraceTimer(); }
    }
    if (students.length > 0 && !students.some((s) => s.id === state.selectedStudentId)) state.selectedStudentId = (students.find((s) => s.program_track === 'hifz') || students[0]).id;
    if (!state.qaidaStudentId && students.length > 0) state.qaidaStudentId = (students.find((s) => s.program_track === 'nazirah_qaida' || s.program_track === 'tajweed') || students[0]).id;
    render();
  }

  /* ------------------ RENDER: SIGN-IN GATE & SUB-TAB 1 ------------------ */

  function renderSignInGate() {
    return `<div class="hero"><div>
      <span class="pill-gold">${esc(tr('Portal 3 - Offline-First Elder-Friendly Ustad App', 'پورٹل 3 - آف لائن فرسٹ بزرگ دوست استاد ایپ'))}</span>
      <h1 class="ur-text">${esc(tr('Asatiza Classroom & Halqah Workspace', 'اساتذہ کرام کا کلاس روم اور حلقہ ڈیش بورڈ'))}</h1>
      <p class="ur-text">${esc(tr('Built for 55+ senior Asatiza with 52dp+ touch targets, 1-tap roll call, Rs. 30 QR cards, 15-line AlQuran Neo Mushaf mistake pinning, 64dp Urdu Voice-to-Sabaq, 5-minute Undo grace bar, and full Sulibele offline IndexedDB sync.', 'بزرگ اساتذہ کے لیے بڑے بٹن، ون ٹیپ حاضری، 30 روپے کیمپس QR کارڈ، 15 سطری القرآن نیو مصحف غلطی نشان دہی، 64dp اردو وائس ٹو سبق، 5 منٹ انڈو مہلت اور مکمل آف لائن سنک۔'))}</p>
      <div class="stack" style="max-width:520px">
        <button type="button" class="btn btn-gold btn-lg" style="min-height:54px" data-action="quick-ustad-login" data-staff-code="STF-004">${esc(tr('Sign In as Maulana Zubair [Hifz Ustad]', 'مولانا زبیر [استادِ حفظ] کے طور پر سائن ان کریں'))}</button>
        <button type="button" class="btn btn-emerald btn-lg" style="min-height:54px;border:1px solid var(--gold-light)" data-action="quick-ustad-login" data-staff-code="STF-005">${esc(tr('Sign In as Qari Imran [Nazirah/Tajweed]', 'قاری عمران [ناظرہ و تجوید] کے طور پر سائن ان کریں'))}</button>
        <button type="button" class="btn btn-ghost btn-lg" style="min-height:54px" data-action="quick-ustad-login" data-staff-code="STF-006">${esc(tr('Sign In as Janab Shahbaz [N.I.O.S.]', 'جناب شہباز [این آئی او ایس] کے طور پر سائن ان کریں'))}</button>
      </div>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn btn-ghost btn-sm" data-action="quick-ustad-login" data-staff-code="STF-007">${esc(tr('Senior Reviewing Ustad (Maulana Abdul Basit)', 'سینئر ممتحن استاد (مولانا عبدالباسط)'))}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="open-auth">${esc(tr('Other Staff / PIN Login', 'دیگر اسٹاف / پن لاگ ان'))}</button>
      </div></div>
      <div class="hero-stats">
        <div class="stat-box"><div class="stat-val">${esc(tr('34 Active', '34 طلبہ'))}</div><div class="stat-lbl">${esc(tr('14 Hifz • 13 Nazirah • 7 Tajweed', '14 حفظ • 13 ناظرہ • 7 تجوید'))}</div></div>
        <div class="stat-box"><div class="stat-val">${esc(tr('5-Min Undo', '5 منٹ انڈو'))}</div><div class="stat-lbl">${esc(tr('Grace Window Before WhatsApp', 'واٹس ایپ سے پہلے تصحیح کی مہلت'))}</div></div>
        <div class="stat-box"><div class="stat-val">AlQuran Neo</div><div class="stat-lbl">${esc(tr('15-Line Dual-Madd Mushaf', '15 سطری دوہرے مد والا مصحف'))}</div></div>
        <div class="stat-box"><div class="stat-val">${esc(tr('Works Offline', 'آف لائن سہولت'))}</div><div class="stat-lbl">${esc(tr('Auto-Syncs on Sulibele 4G', 'سگنل آتے ہی خودکار سنک'))}</div></div>
      </div></div>`;
  }

  function renderCallbackQueue() {
    const tickets = state.data && Array.isArray(state.data.callbackTickets) ? state.data.callbackTickets : [];
    const itemsHtml = tickets.length === 0
      ? `<div class="empty-state">${esc(tr('No pending parent callback requests from WhatsApp Reply 5 right now.', 'فی الحال واٹس ایپ جواب 5 سے والدین کی کوئی کال بیک درخواست زیرِ التواء نہیں ہے۔'))}</div>`
      : '<div class="stack">' + tickets.map((t) => {
        const sName = isUrdu() && (t.studentNameUr || t.student_name_ur) ? (t.studentNameUr || t.student_name_ur) : (t.studentNameEn || t.student_name_en || 'Student');
        const gr = t.grNumber || t.gr_number || '';
        const phone = t.guardianPhoneMasked || '';
        const msg = isUrdu() ? (t.messageUr || t.message_ur || t.messageEn || '') : (t.messageEn || t.message_en || t.messageUr || '');
        return `<div style="border:1px solid var(--gold-border);background:var(--gold-soft);border-radius:12px;padding:12px 14px">
          <div class="row-between"><div><strong class="ur-text">${esc(sName)}</strong>${gr ? ` <span class="help-text ltr-keep">(${esc(gr)})</span>` : ''}${phone ? ` <span class="badge badge-blue ltr-keep">${esc(phone)}</span>` : ''}</div>
          <span class="badge badge-gold">${esc(tr('Asr-Maghrib (5:15-6:00 PM IST)', 'عصر تا مغرب (5:15 تا 6:00)'))}</span></div>
          ${msg ? `<div class="help-text ur-text" style="margin-top:6px;color:var(--ink)">${esc(msg)}</div>` : ''}
          <div class="help-text" style="margin-top:4px">${esc(fmtDate(t.createdAt || t.created_at))}</div></div>`;
      }).join('') + '</div>';

    return `<div class="card"><div class="card-head"><div>
      <h2 class="card-title ur-text">${esc(tr('Parent Callback Queue (WhatsApp Reply 5)', 'والدین کال بیک قطار (واٹس ایپ جواب 5)'))}</h2>
      <div class="help-text ur-text">${esc(tr('Parents requesting Asr-Maghrib consultation calls. Purdah phone masking enforced server-side.', 'عصر تا مغرب مشاورت کے منتظر والدین۔ پردہ تحفظ سرور پر فعال ہے۔'))}</div></div>
      <span class="badge ${tickets.length > 0 ? 'badge-gold' : 'badge-em'}">${esc(tickets.length + ' ' + tr('Request(s)', 'درخواستیں'))}</span></div>${itemsHtml}</div>`;
  }

  function renderRollCallTab() {
    const students = getStudents();
    const autoMute = Boolean(state.data ? state.data.autoMuteEnabled : true);
    let presentCount = 0;
    let absentCount = 0;
    for (let i = 0; i < students.length; i += 1) {
      const st = state.rollDraft[students[i].id] || 'present';
      if (st === 'present') presentCount += 1;
      if (st === 'absent') absentCount += 1;
    }

    const trackPills = [['all', tr('All 34', 'کل 34')], ['hifz', tr('Hifz 14', 'حفظ 14')], ['nazirah_qaida', tr('Nazirah/Qaida 13', 'ناظرہ/قاعدہ 13')], ['tajweed', tr('Tajweed 7', 'تجوید 7')]]
      .map(([id, lbl]) => `<button type="button" class="btn ${state.track === id ? 'btn-emerald' : 'btn-outline'}" style="min-height:48px" data-action="set-track" data-track="${esc(id)}">${esc(lbl)}</button>`).join('');
    const sessionOpts = selOpts(SESSIONS.map(([v, en, ur]) => [v, tr(en, ur)]), state.sessionCode);
    const qrOpts = students.filter((s) => s.nfc_qr_uid).map((s) => `<option value="${esc(s.nfc_qr_uid)}">${esc(s.nfc_qr_uid + ' - ' + studentDisplay(s))}</option>`).join('');

    const rowsHtml = students.length === 0
      ? `<div class="empty-state">${esc(tr('No active students in this track filter.', 'اس زمرے میں کوئی طالب علم موجود نہیں۔'))}</div>`
      : '<div class="stack">' + students.map((s) => {
        const st = state.rollDraft[s.id] || 'present';
        const meta = ATTENDANCE_META[st] || ATTENDANCE_META.present;
        return `<div class="row-between" style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface)">
          <div><div style="font-size:16px;font-weight:800;color:var(--emerald-dark)">${esc(s.full_name_en)}${s.full_name_ur ? ` <span class="urdu" lang="ur" style="font-weight:400;margin-inline-start:8px;color:var(--ink)">${esc(s.full_name_ur)}</span>` : ''}</div>
          <div class="help-text">${esc(`${s.gr_number} • ${trackName(s.program_track)} • ${tr('N.I.O.S. Class ', 'جماعت ')}${s.nios_class}`)}${s.hostelRoomCode ? ` &bull; ${esc(tr('Room ', 'کمرہ ') + s.hostelRoomCode)}` : ''}${s.nfc_qr_uid ? ` &bull; <span class="ltr-keep">${esc(s.nfc_qr_uid)}</span>` : ''}</div></div>
          <button type="button" class="btn ${meta.cls}" style="min-height:54px;min-width:152px;font-size:15px" data-action="cycle-att" data-student-id="${esc(s.id)}">${esc(attLabel(st))}</button></div>`;
      }).join('') + '</div>';

    return `<div class="card"><div class="card-head"><div>
      <h2 class="card-title ur-text">${esc(tr('1-Tap Halqah Roll Call', 'ون ٹیپ حلقہ حاضری رجسٹر'))}</h2>
      <div class="help-text ur-text">${esc(tr('Students default to Present. Tap any giant pill to cycle: Present, Absent, Late, Home Leave, Clinic.', 'تمام طلبہ پہلے سے حاضر ہیں۔ کسی بھی بٹن کو دبا کر حالت بدلیں: حاضر، غیر حاضر، تاخیر، گھریلو رخصت، کلینک۔'))}</div></div>
      <button type="button" class="btn ${autoMute ? 'btn-emerald' : 'btn-outline'}" style="min-height:52px" data-action="toggle-auto-mute">${esc(autoMute ? tr('Khanqah Masjid & Halqah Auto-Mute: ON', 'مسجد و حلقہ آٹو میوٹ: فعال') : tr('Khanqah Masjid & Halqah Auto-Mute: OFF', 'مسجد و حلقہ آٹو میوٹ: بند'))}</button></div>
      <div class="row-between" style="margin-bottom:14px"><div class="row">${trackPills}</div>
      <div class="row"><select id="ustadSessionSelect" class="select" style="min-height:48px;min-width:220px" aria-label="${esc(tr('Select Halqah Session', 'حلقہ سیشن منتخب کریں'))}">${sessionOpts}</select>
      <input type="date" id="ustadRollDate" class="input ltr-keep" style="min-height:48px;width:auto" value="${esc(state.dateIso)}" aria-label="${esc(tr('Roll Call Date', 'حاضری کی تاریخ'))}" /></div></div>
      <div style="background:var(--gold-soft);border:1px solid var(--gold-border);border-radius:12px;padding:14px;margin-bottom:16px">
      <div class="field-label ur-text" style="margin-bottom:8px;color:#451A03">${esc(tr('Rs. 30 Laminated Campus QR Card Tap Bar (Zero Student Smartphones!)', '30 روپے کیمپس QR کارڈ اسکین بار (طلبہ کے پاس موبائل نہیں)'))}</div>
      <form id="ustadQrScanForm" class="row"><input type="text" id="ustadQrInput" name="qrCardUid" class="input ltr-keep" style="min-height:48px;max-width:220px" placeholder="e.g. QR-MQWS-H01" aria-label="${esc(tr('Campus QR Card UID', 'کیمپس QR کارڈ کوڈ'))}" />
      <select id="ustadQrQuickSelect" class="select" style="min-height:48px;max-width:290px" aria-label="${esc(tr('1-Tap Quick QR Card Select', 'ون ٹیپ فوری QR کارڈ انتخاب'))}"><option value="">${esc(tr('-- 1-Tap Quick Scan Card --', '-- فوری QR کارڈ منتخب کریں --'))}</option>${qrOpts}</select>
      <button type="submit" class="btn btn-gold" style="min-height:48px">${esc(tr('Scan Card Present', 'کارڈ حاضری لگائیں'))}</button></form></div>
      <div class="row-between" style="margin-bottom:14px"><div class="row">
        <span id="rollPresentBadge" class="badge badge-em">${esc(tr('Present: ', 'حاضر: ') + presentCount)}</span>
        <span id="rollAbsentBadge" class="badge badge-red">${esc(tr('Absent: ', 'غیر حاضر: ') + absentCount)}</span>
        <span class="badge badge-blue">${esc(tr('Showing: ', 'کل طلبہ: ') + students.length)}</span></div>
        <button type="button" class="btn btn-emerald btn-lg" style="min-height:54px" data-action="save-roll-call">${esc(tr('Save Roll Call (Works Offline!)', 'حاضری محفوظ کریں (آف لائن بھی)'))}</button></div>
      ${rowsHtml}
      <div style="margin-top:16px"><button type="button" class="btn btn-emerald btn-lg btn-block" style="min-height:56px" data-action="save-roll-call">${esc(tr('Save Roll Call (Works Offline!)', 'حاضری محفوظ کریں (آف لائن بھی)'))}</button></div>
      </div>${renderCallbackQueue()}`;
  }

  /* ------------------ RENDER: SUB-TAB 2 (HIFZ & 15-LINE MUSHAF) ------------------ */

  function renderGraceBars() {
    if (state.graceLogs.length === 0) return '';
    return state.graceLogs.map((g) => {
      const rem = Math.max(0, Math.floor((Date.parse(g.notifyAfterUtc) - Date.now()) / 1000));
      const sName = isUrdu() && g.studentNameUr ? g.studentNameUr : g.studentNameEn;
      const gLbl = g.qualityGrade ? gradeLabel(g.qualityGrade, g.gradeLabel) : (g.gradeLabel || gradeLabel(5));
      return `<div class="undo-bar" role="status" data-grace-bar="${esc(g.logId)}"><div>
        <strong class="ur-text">${esc(tr('5-Minute Undo Grace Active: ', '5 منٹ انڈو مہلت فعال: ') + sName)}</strong> (${esc(`${tr('Para ', 'پارہ ')}${g.paraNo}, ${g.sabaqLines} ${tr('lines', 'سطریں')} - ${gLbl}`)})
        <div style="font-size:13px;color:#FDE68A" data-grace-countdown="${esc(g.logId)}">${esc(formatCountdown(rem) + ' ' + tr('left before Parent WhatsApp sends', 'باقی ہیں والدین کو واٹس ایپ جانے میں'))}</div></div>
        <button type="button" class="btn btn-gold btn-lg" style="min-height:50px" data-action="undo-hifz" data-log-id="${esc(g.logId)}">${esc(tr('UNDO', 'واپس لیں'))}</button></div>`;
    }).join('');
  }

  function renderCognitiveBanner() {
    const cl = state.lastCognitiveLoad;
    if (!cl) return '';
    const isWarn = cl.ok === false;
    const msg = isWarn
      ? (isUrdu() ? (cl.warningUr || cl.warningEn) : (cl.warningEn || cl.warningUr))
      : tr('Balanced 1:5:20 Sabaq, Sabqi and Manzil load logged.', 'توازن ۱:۵:۲۰ کے مطابق سبق، سبقی اور منزل محفوظ ہو گیا۔');
    return `<div class="shariah-banner ${isWarn ? 'block' : 'allow'}"><strong class="ur-text">${esc(tr('1:5:20 Balance Check:', '۱:۵:۲۰ توازن جائزہ:'))}</strong> <span class="ur-text">${esc(msg)}</span></div>`;
  }

  function renderMushafPinner(student) {
    const surahs = i18n().MUSHAF_SURAHS || {};
    const metaMap = i18n().MUSHAF_SURAH_META || {};
    const surahKeys = ['surah_67', 'surah_1', 'surah_2', 'surah_112'].filter((k) => surahs[k]);
    if (!surahs[state.selectedSurahKey] && surahKeys.length > 0) state.selectedSurahKey = surahKeys[0];

    const words = surahs[state.selectedSurahKey] || [];
    const meta = metaMap[state.selectedSurahKey] || { name: 'Surah Al-Mulk (67:1-5)', nameUr: 'سورۃ الملک (67:1-5)', page: 562 };
    const pinnedCount = Object.keys(state.wordPins).filter((k) => state.wordPins[k]).length;
    const prior = student && Array.isArray(student.unresolvedMistakes) ? student.unresolvedMistakes : [];

    let lastAyah = '';
    const wordsHtml = words.map((w) => {
      let sep = '';
      if (lastAyah && lastAyah !== '0:0' && w.ayahRef !== lastAyah) {
        sep = `<span class="ayah-sep arabic" lang="ar">\u06DD${esc(arDigits(lastAyah.split(':')[1] || ''))}</span>`;
      }
      lastAyah = w.ayahRef;
      const pinType = state.wordPins[w.id] || '';
      const cls = 'ayah-word arabic' + (pinType ? ' tag-' + pinType : '');
      return `${sep}<button type="button" class="${cls}" lang="ar" data-action="cycle-word-pin" data-word-id="${esc(w.id)}" data-arabic="${esc(w.arabic)}" data-translit="${esc(w.translit || '')}" data-ayah="${esc(w.ayahRef || '')}" aria-pressed="${pinType ? 'true' : 'false'}" aria-label="${esc(wordAriaLabel(w, pinType))}" title="${esc(wordAriaLabel(w, pinType))}">${buildWordInnerHtml(w.arabic, pinType)}</button>`;
    }).join('');
    const trailSep = lastAyah && lastAyah !== '0:0' ? `<span class="ayah-sep arabic" lang="ar">\u06DD${esc(arDigits(lastAyah.split(':')[1] || ''))}</span>` : '';

    const legendHtml = MISTAKE_CYCLE.slice(1).map((key) => {
      const pm = MISTAKE_META[key];
      return `<span class="ayah-word tag-${esc(key)}" style="font-family:inherit;font-size:12px;line-height:1.4;padding:3px 9px;cursor:default"><span class="pin-tag-badge" aria-hidden="true">${esc(pm.code)}</span> ${esc(tr(pm.en, pm.ur))}</span>`;
    }).join('');

    const priorHtml = prior.length === 0
      ? `<div class="help-text ur-text" style="margin-top:10px">${esc(tr('No unresolved prior Mushaf word pins for this student.', 'اس طالب علم کی کوئی سابقہ حل طلب مصحف غلطی باقی نہیں۔'))}</div>`
      : `<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px"><div class="field-label ur-text" style="margin-bottom:8px">${esc(tr(`Unresolved Prior Pins (${prior.length}) - Tap to Mark Cleanly Recited:`, `سابقہ نشان زد الفاظ (${prior.length}) - درست تلاوت پر کلک کریں:`))}</div><div class="row">` +
        prior.map((pm) => {
          const marked = Boolean(state.resolvePinIds[pm.id]);
          const streak = Number(pm.clean_streak || 0);
          return `<button type="button" class="btn ${marked ? 'btn-emerald' : 'btn-outline'}" style="min-height:48px" data-action="toggle-resolve-pin" data-mistake-id="${esc(pm.id)}" data-streak="${esc(streak)}" aria-pressed="${marked ? 'true' : 'false'}"><span class="arabic" lang="ar" style="font-size:22px">${esc(pm.arabic_word)}</span><span style="font-size:12px">(${esc(pm.surah_ayah_word)} &bull; <span data-resolve-status>${esc(marked ? tr('Will Resolve', 'حل ہو جائے گا') : tr(`Streak ${streak}/3`, `تسلسل ${streak}/3`))}</span>)</span></button>`;
        }).join('') + '</div></div>';

    return `<div class="card" style="border-color:var(--emerald)"><div class="card-head"><div>
      <h2 class="card-title ur-text">${esc(tr('Interactive 15-Line AlQuran Neo v5x1 Mushaf Word-Mistake Pinner', '15 سطری القرآن نیو مصحف غلطی نشان دہی'))}</h2>
      <div class="help-text ur-text">${esc(tr('Tap any word to cycle: M (Memory), T (Tajweed/Madd), H (Harakat), L (Luqma). Form entries stay intact!', 'کسی بھی لفظ پر کلک کریں: M حفظ، T تجوید، H حرکات، L لقمہ۔ فارم کا ڈیٹا محفوظ رہے گا۔'))}</div></div>
      <div class="row"><span id="mushafPinCount" class="badge badge-gold">${esc(tr('Pinned Now: ', 'نشان زد الفاظ: ') + pinnedCount)}</span>
      <span class="badge badge-red">${esc(tr('Prior Unresolved: ', 'سابقہ باقی: ') + prior.length)}</span>
      <button type="button" id="btnClearPins" class="btn btn-outline btn-sm" data-action="clear-word-pins"${pinnedCount === 0 ? ' hidden' : ''}>${esc(tr('Clear Pins', 'نشان صاف کریں'))}</button></div></div>
      <div class="row" style="margin-bottom:12px">${surahKeys.map((k) => {
        const m = metaMap[k] || { name: k, nameUr: k };
        return `<button type="button" class="btn ${state.selectedSurahKey === k ? 'btn-emerald' : 'btn-outline'}" style="min-height:44px" data-action="select-surah" data-surah-key="${esc(k)}">${esc(isUrdu() ? (m.nameUr || m.name) : m.name)}</button>`;
      }).join('')}</div>
      <div class="row" style="margin-bottom:10px">${legendHtml}<span class="help-text ltr-keep">${esc(tr('Mushaf Page ', 'صفحہ ') + meta.page)}</span></div>
      <div id="mushafWordsBox" class="mushaf-box" lang="ar" aria-label="${esc(tr('15-Line Indo-Pak Mushaf Words', '15 سطری ہندوپاک مصحف کے الفاظ'))}">${wordsHtml}${trailSep}</div>${priorHtml}</div>`;
  }

  function renderFsrsTable(fsrsQueue) {
    const body = fsrsQueue.length === 0
      ? `<div class="empty-state">${esc(tr('MashaAllah! No overdue FSRS-6 Manzil cards right now.', 'ماشاءاللہ! اس وقت کوئی منزل دہرائی باقی نہیں ہے۔'))}</div>`
      : `<div class="table-wrap"><table class="data-table"><thead><tr><th>${esc(tr('Student', 'طالب علم'))}</th><th>${esc(tr('Juz Quarter', 'پارہ / ربع'))}</th><th>${esc(tr('Retrievability', 'یادداشت'))}</th><th>${esc(tr('Due Date', 'تاریخ'))}</th><th>${esc(tr('Action', 'عمل'))}</th></tr></thead><tbody>` +
        fsrsQueue.map((c) => {
          const r = Number(c.retrievability_pct || 0);
          const rCls = r < 75 ? 'badge-red' : r < 88 ? 'badge-gold' : 'badge-em';
          const pNum = Number(String(c.juz_quarter_code || '').slice(1, 3)) || 1;
          return `<tr><td><strong>${esc(c.student_name_en)}</strong>${c.student_name_ur ? `<div class="urdu" lang="ur" style="font-size:15px">${esc(c.student_name_ur)}</div>` : ''}</td>
            <td class="ltr-keep"><strong>${esc(c.juz_quarter_code)}</strong><div class="help-text">${esc(tr('Stability: ', 'پختگی: ') + c.stability_days + 'd')}</div></td>
            <td><span class="badge ${rCls}">${esc(r.toFixed(1))}%</span></td>
            <td>${esc(c.next_due_date)} ${c.isOverdue ? `<span class="badge badge-red">${esc(c.daysOverdue + tr('d overdue', ' دن تاخیر'))}</span>` : `<span class="badge badge-gold">${esc(tr('Due today', 'آج واجب'))}</span>`}</td>
            <td><button type="button" class="btn btn-outline btn-sm" data-action="jump-fsrs" data-student-id="${esc(c.student_id)}" data-manzil-para="${esc(pNum)}">${esc(tr('Review Now', 'ابھی سنیں'))}</button></td></tr>`;
        }).join('') + '</tbody></table></div>';
    return `<div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('FSRS-6 Manzil Revision Queue (Due & Overdue Paras)', 'FSRS-6 منزل دہرائی قطار (واجب پارے)'))}</h2><span class="badge ${fsrsQueue.length > 0 ? 'badge-gold' : 'badge-em'}">${esc(fsrsQueue.length + ' ' + tr('Due Item(s)', 'پارے باقی'))}</span></div>${body}</div>`;
  }

  function renderHifzTab() {
    const students = getStudents();
    const stu = getCurrentStudent();
    if (!stu) return `<div class="card"><div class="empty-state">${esc(tr('No students available in current Halqah roster.', 'موجودہ حلقہ میں کوئی طالب علم نہیں ہے۔'))}</div></div>`;

    const idx = students.findIndex((s) => s.id === stu.id);
    const latest = stu.latestHifzLog || null;
    const dueCards = Array.isArray(stu.fsrsDueCards) ? stu.fsrsDueCards : [];
    const fsrsQueue = state.data && Array.isArray(state.data.fsrsQueue) ? state.data.fsrsQueue : [];
    const defPara = Number(stu.current_para || (latest && latest.para_no) || 29);
    const defSurah = stu.current_surah || (latest && latest.surah_name) || 'Al-Mulk (67)';
    const defAyahFrom = Math.min(286, (Number(stu.current_ayah) || 0) + 1);
    const defAyahTo = Math.min(286, defAyahFrom + 7);
    const defManzil = (dueCards[0] && Number(String(dueCards[0].juz_quarter_code || '').slice(1, 3))) || (latest && latest.manzil_para) || Math.max(1, defPara - 2);
    const stuOpts = selOpts(students.map((s) => [s.id, `${studentDisplay(s)} (${trackName(s.program_track)} - ${tr('Para ', 'پارہ ')}${s.current_para})`]), stu.id);
    const gradeOpts = selOpts([5, 4, 3, 2, 1].map((n) => [n, `${n} - ${gradeLabel(n)}`]), 5);
    const listOpts = selOpts([['ustad', tr('Ustad', 'استاد')], ['peer_saami', tr('Peer Saami', 'ساتھی سامع')], ['senior_reviewing_ustad', tr('Senior Reviewing Ustad', 'سینئر ممتحن استاد')]], 'ustad');

    const studentBar = `<div class="card" style="background:linear-gradient(135deg,#07392C 0%,#0B4F3E 100%);color:#FFFFFF;border-color:var(--gold)">
      <div class="row-between" style="margin-bottom:10px">
        <button type="button" class="btn btn-ghost" style="min-height:52px;min-width:110px" data-action="prev-student">${esc(tr('Previous', 'پچھلا طالب علم'))}</button>
        <select id="hifzStudentSelect" class="select" style="min-height:52px;max-width:360px;font-weight:700" aria-label="${esc(tr('Select Student', 'طالب علم منتخب کریں'))}">${stuOpts}</select>
        <button type="button" class="btn btn-gold" style="min-height:52px;min-width:110px" data-action="next-student">${esc(tr('Next', 'اگلا طالب علم'))}</button></div>
      <div class="row-between"><div><div style="font-size:18px;font-weight:800">${esc(stu.full_name_en)}${stu.full_name_ur ? ` <span class="urdu" lang="ur" style="color:#FDE68A;font-weight:400;margin-inline-start:8px">${esc(stu.full_name_ur)}</span>` : ''}</div>
      <div style="font-size:13px;color:#A7F3D0">${esc(`${tr('Student ', 'طالب علم ')}${idx + 1}/${students.length} • ${tr('Para ', 'پارہ ')}${stu.current_para} (${stu.current_surah}) • ${tr('N.I.O.S. Class ', 'جماعت ')}${stu.nios_class}`)}</div></div>
      <div class="row">${latest && latest.parent_ack_at ? `<span class="badge badge-em" style="font-size:13px;padding:6px 12px">${esc(tr('Parent "Sun Liya" Confirmed', 'والدین نے "سن لیا" تصدیق کر دی'))}</span>` : `<span class="pill-gold">${esc(tr('Parent "Sun Liya" Pending', 'والدین کی "سن لیا" باقی'))}</span>`}
      ${dueCards.length > 0 ? `<span class="badge badge-red">${esc(tr('FSRS Due: ', 'منزل باقی: ') + dueCards.map((c) => c.juz_quarter_code).join(', '))}</span>` : `<span class="badge badge-em">${esc(tr('FSRS Manzil On Track', 'منزل شیڈول درست ہے'))}</span>`}
      <button type="button" class="btn btn-gold btn-sm" style="min-height:40px" data-action="print-student-card">${esc(tr('Print A4 Progress Card', 'A4 تعلیمی کارڈ پرنٹ'))}</button></div></div></div>`;

    const hifzForm = `<div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('4-Minute Daily Sabaq / Sabqi / Manzil Log', 'روزانہ سبق، سبقی اور منزل کا اندراج'))}</h2><span class="badge badge-blue">${esc(tr('1:5:20 Cognitive Load + FSRS-6', '۱:۵:۲۰ توازن + FSRS-6'))}</span></div>
      ${renderCognitiveBanner()}
      <form id="ustadHifzForm" class="form-grid" data-student-id="${esc(stu.id)}">
        ${field('hfzPara', tr('Para No (1-30)', 'پارہ نمبر (1-30)'), `<input type="number" id="hfzPara" name="paraNo" class="input ltr-keep" min="1" max="30" value="${esc(defPara)}" required />`)}
        ${field('hfzSurah', tr('Surah', 'سورۃ'), `<input type="text" id="hfzSurah" name="surahName" class="input" value="${esc(defSurah)}" required />`)}
        ${field('hfzAyahFrom', tr('Ayah From', 'آیت از'), `<input type="number" id="hfzAyahFrom" name="ayahFrom" class="input ltr-keep" min="1" max="286" value="${esc(defAyahFrom)}" required />`)}
        ${field('hfzAyahTo', tr('Ayah To', 'آیت تا'), `<input type="number" id="hfzAyahTo" name="ayahTo" class="input ltr-keep" min="1" max="286" value="${esc(defAyahTo)}" required />`)}
        ${field('hfzSabaqLines', tr('Sabaq Lines', 'سبق سطریں'), '<input type="number" id="hfzSabaqLines" name="sabaqLines" class="input ltr-keep" min="0" max="120" value="12" required />')}
        ${field('hfzSabqiPages', tr('Sabqi Pages', 'سبقی صفحات'), '<input type="number" id="hfzSabqiPages" name="sabqiPages" class="input ltr-keep" min="0" max="40" step="0.5" value="2" required />')}
        ${field('hfzManzilPara', tr('Manzil Para', 'منزل پارہ'), `<input type="number" id="hfzManzilPara" name="manzilPara" class="input ltr-keep" min="1" max="30" value="${esc(defManzil)}" required />`)}
        ${field('hfzManzilQuarters', tr('Manzil Quarters', 'منزل ربع'), '<input type="number" id="hfzManzilQuarters" name="manzilQuarters" class="input ltr-keep" min="0" max="16" value="4" required />')}
        ${field('hfzGrade', tr('Quality Grade', 'معیار / درجہ'), `<select id="hfzGrade" name="qualityGrade" class="select">${gradeOpts}</select>`)}
        ${field('hfzListener', tr('Listener Tag', 'سننے والا'), `<select id="hfzListener" name="listenerType" class="select">${listOpts}</select>`)}
        ${field('hfzLogDate', tr('Date (Backdated Saves Silently)', 'تاریخ (پرانا اندراج خاموشی سے محفوظ)'), `<input type="date" id="hfzLogDate" name="logDate" class="input ltr-keep" value="${esc((state.data && state.data.currentTodayIso) || state.dateIso)}" required />`)}
        ${field('hfzNotesUr', tr('Urdu Notes for Parent & Register', 'والدین اور رجسٹر کے لیے اردو نوٹ'), '<textarea id="hfzNotesUr" name="notesUr" class="textarea urdu" lang="ur" placeholder="ماشاءاللہ سبق پختہ ہے..."></textarea>', true)}
        <div class="form-actions"><button type="submit" class="btn btn-emerald btn-lg btn-block" style="min-height:56px">${esc(tr('Save Sabaq & Next Student (Works Offline!)', 'سبق محفوظ کریں اور اگلا طالب علم (آف لائن بھی)'))}</button></div>
      </form><div id="ustadGraceHost">${renderGraceBars()}</div></div>`;

    return studentBar + renderMushafPinner(stu) + hifzForm + renderFsrsTable(fsrsQueue);
  }

  /* ------------------ RENDER: SUB-TAB 3 (VOICE-TO-SABAQ) ------------------ */

  function renderVoiceConfirmCard(parsed, students) {
    if (!parsed) return '';
    const conf = Number(parsed.confidencePct || 0);
    const confCls = conf >= 80 ? 'badge-em' : conf >= 60 ? 'badge-gold' : 'badge-red';
    const isAnj = state.voiceMode === 'anjuman';
    const stuOpts = `<option value="">${esc(tr('-- Select Student --', '-- طالب علم منتخب کریں --'))}</option>` +
      selOpts(students.map((s) => [s.id, `${studentDisplay(s)} (${s.gr_number})`]), parsed.studentId);
    const gradeOpts = selOpts([5, 4, 3, 2, 1].map((n) => [n, `${n} - ${gradeLabel(n)}`]), Number(parsed.qualityGrade || 5));

    const modeFields = isAnj
      ? field('vcAnjCat', tr('Anjuman Category', 'انجمن زمرہ'), `<input type="text" id="vcAnjCat" name="anjumanCategory" class="input" value="${esc(parsed.anjumanCategory || 'taqreer')}" />`) +
        field('vcAnjGrade', tr('Grade / Result', 'درجہ / نتیجہ'), `<input type="text" id="vcAnjGrade" name="gradeLabel" class="input" value="${esc(parsed.gradeLabel || 'Mumtaz')}" />`)
      : field('vcPara', tr('Para No', 'پارہ نمبر'), `<input type="number" id="vcPara" name="paraNo" class="input ltr-keep" min="1" max="30" value="${esc(parsed.paraNo || 29)}" />`) +
        field('vcLines', tr('Sabaq Lines', 'سبق سطریں'), `<input type="number" id="vcLines" name="sabaqLines" class="input ltr-keep" min="0" max="120" value="${esc(parsed.sabaqLines ?? 8)}" />`) +
        field('vcSabqi', tr('Sabqi Pages', 'سبقی صفحات'), `<input type="number" id="vcSabqi" name="sabqiPages" class="input ltr-keep" min="0" max="40" step="0.5" value="${esc(parsed.sabqiPages ?? 2)}" />`) +
        field('vcManzil', tr('Manzil Para', 'منزل پارہ'), `<input type="number" id="vcManzil" name="manzilPara" class="input ltr-keep" min="1" max="30" value="${esc(parsed.manzilPara || parsed.paraNo || 27)}" />`) +
        field('vcMistakes', tr('Mistakes Count', 'غلطیوں کی تعداد'), `<input type="number" id="vcMistakes" name="mistakesCount" class="input ltr-keep" min="0" value="${esc(parsed.mistakesCount ?? 0)}" />`) +
        field('vcGrade', tr('Quality Grade', 'معیار / درجہ'), `<select id="vcGrade" name="qualityGrade" class="select">${gradeOpts}</select>`);

    return `<div class="card" style="border:2px solid var(--emerald);background:var(--emerald-soft)"><div class="card-head"><div>
      <h2 class="card-title ur-text">${esc(tr('Voice Confirmation Card', 'آواز کی تصدیقی کارڈ'))}</h2>
      <div class="help-text ur-text">${esc(tr('Switch mode if needed, verify values, then tap "Confirm & Save (Theek Hai)".', 'ضرورت ہو تو موڈ بدلیں، تفصیلات جانچیں اور "ٹھیک ہے، محفوظ کریں" دبائیں۔'))}</div></div>
      <span class="badge ${confCls}">${esc(tr('Confidence: ', 'درستگی: ') + conf + '%')}</span></div>
      <div class="row" style="margin-bottom:14px">
        <button type="button" class="btn ${!isAnj ? 'btn-emerald' : 'btn-outline'}" style="min-height:46px" data-action="set-voice-mode" data-mode="hifz" aria-pressed="${!isAnj ? 'true' : 'false'}">${esc(tr('Save as Hifz Sabaq', 'بطور حفظ سبق محفوظ کریں'))}</button>
        <button type="button" class="btn ${isAnj ? 'btn-emerald' : 'btn-outline'}" style="min-height:46px" data-action="set-voice-mode" data-mode="anjuman" aria-pressed="${isAnj ? 'true' : 'false'}">${esc(tr('Save as Weekly Anjuman', 'بطور ہفتہ وار انجمن محفوظ کریں'))}</button></div>
      <form id="ustadVoiceConfirmForm" class="form-grid">
        ${field('vcStudent', tr('Matched Student', 'منتخب طالب علم'), `<select id="vcStudent" name="studentId" class="select" required>${stuOpts}</select>`, true)}
        ${modeFields}
        ${field('vcNotesUr', tr('Urdu Notes', 'اردو نوٹس'), `<textarea id="vcNotesUr" name="notesUr" class="textarea urdu" lang="ur">${esc(parsed.notesUr || state.voiceTranscript)}</textarea>`, true)}
        <div class="form-actions"><button type="submit" class="btn btn-emerald btn-lg" style="min-height:56px">${esc(tr('Confirm & Save (Theek Hai)', 'ٹھیک ہے، محفوظ کریں'))}</button>
        <button type="button" class="btn btn-outline btn-lg" style="min-height:56px" data-action="clear-voice-parsed">${esc(tr('Edit Transcript', 'عبارت بدلیں'))}</button></div>
      </form></div>`;
  }

  function renderVoiceTab() {
    const students = getStudents();
    const hasSpeech = Boolean(global.SpeechRecognition || global.webkitSpeechRecognition);
    const micAria = state.voiceRecording ? tr('Stop Urdu voice recording', 'اردو وائس ریکارڈنگ بند کریں') : tr('Start Urdu voice recording for Sabaq', 'سبق کے لیے اردو وائس ریکارڈنگ شروع کریں');
    const samplesHtml = VOICE_SAMPLES.map((smp, i) =>
      `<button type="button" class="btn btn-outline" style="justify-content:flex-start;text-align:start;min-height:48px" data-action="use-voice-sample" data-sample-idx="${i}"><strong>${esc(tr(smp.en, smp.ur))}:</strong>&nbsp;<span class="${/[\u0600-\u06FF]/.test(smp.text) ? 'urdu' : ''}">${esc(smp.text)}</span></button>`
    ).join('');

    return `<div class="card"><div class="card-head"><div>
      <h2 class="card-title ur-text">${esc(tr('64dp Urdu Voice-to-Sabaq (Zero Typing Required)', '64dp اردو وائس ٹو سبق (ٹائپنگ کے بغیر)'))}</h2>
      <div class="help-text ur-text">${esc(tr('Tap the giant microphone and speak in Urdu, Roman-Urdu, or English, or try 1-tap classroom samples below.', 'بڑا مائیک دبائیں اور اردو یا انگریزی میں بولیں، یا نیچے 1 ٹیپ مثال منتخب کریں۔'))}</div></div>
      <span class="badge ${hasSpeech ? 'badge-em' : 'badge-gold'}">${esc(hasSpeech ? tr('Browser Mic Ready (ur-IN)', 'مائیک تیار ہے (اردو)') : tr('Mic Fallback: Use Samples or Type', 'مائیک دستیاب نہیں: مثال یا تحریر استعمال کریں'))}</span></div>
      ${renderCognitiveBanner()}
      <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px 12px;background:var(--surface-alt);border-radius:14px;border:1px solid var(--line);margin-bottom:16px">
        <button type="button" id="ustadVoiceMicBtn" class="voice-mic-btn${state.voiceRecording ? ' recording' : ''}" data-action="toggle-voice-mic" aria-pressed="${state.voiceRecording ? 'true' : 'false'}" aria-label="${esc(micAria)}">${esc(state.voiceRecording ? tr('STOP', 'بند') : tr('MIC', 'مائیک'))}</button>
        <div class="ur-text" style="font-weight:700;color:var(--emerald-dark)">${esc(state.voiceRecording ? tr('Listening in Urdu (ur-IN)... Tap again to stop', 'اردو سنی جا رہی ہے... روکنے کے لیے دوبارہ دبائیں') : tr('Tap Mic to Speak Sabaq / Anjuman Note', 'سبق یا انجمن بولنے کے لیے مائیک دبائیں'))}</div></div>
      <div class="field" style="margin-bottom:12px"><label for="ustadVoiceTranscript" class="field-label ur-text">${esc(tr('Voice Transcript (Editable Urdu / Roman-Urdu / English)', 'آواز کی عبارت (ترمیم ممکن ہے)'))}</label>
      <textarea id="ustadVoiceTranscript" class="textarea urdu" lang="ur" style="min-height:96px">${esc(state.voiceTranscript)}</textarea></div>
      <div style="margin-bottom:14px"><div class="field-label ur-text" style="margin-bottom:6px">${esc(tr('1-Tap Realistic Classroom Voice Samples:', 'ون ٹیپ کلاس روم آواز کی مثالیں:'))}</div><div class="stack">${samplesHtml}</div></div>
      <button type="button" class="btn btn-gold btn-lg btn-block" style="min-height:56px" data-action="parse-voice">${esc(tr('Parse Voice into Card', 'آواز کو کارڈ میں تبدیل کریں'))}</button></div>
      ${renderVoiceConfirmCard(state.voiceParsed, students)}<div id="ustadGraceHost">${renderGraceBars()}</div>`;
  }

  /* ------------------ RENDER: SUB-TAB 4 (QAIDA, N.I.O.S., ANJUMAN & REVIEW) ------------------ */

  function renderQaidaAndNios(students, books) {
    const qStu = students.find((s) => s.id === state.qaidaStudentId) || students.find((s) => s.program_track === 'nazirah_qaida' || s.program_track === 'tajweed') || students[0] || null;
    const qp = (qStu && qStu.qaidaProgress) || {};
    const qOpts = selOpts(students.map((s) => [s.id, `${studentDisplay(s)} (${trackName(s.program_track)}${s.qaidaProgress ? ' - ' + s.qaidaProgress.current_takhti : ''})`]), qStu ? qStu.id : '');
    const edOpts = selOpts([['noorani_17', tr('Noorani Qaida (17 Takhtis)', 'نورانی قاعدہ (17 تختیاں)')], ['yassarnal_quran', tr('Yassarnal Quran', 'یسرنا القرآن')], ['nazirah_30_para', tr('Nazirah 30-Para Quran', 'ناظرہ 30 پارے')], ['tajweed_hafs_hadar', tr('Tajweed (Hafs / Hadar)', 'تجوید (حفص / حدر)')]], qp.qaida_edition || 'noorani_17');
    const bOpts = selOpts([['learning', tr('Learning', 'سیکھ رہے ہیں')], ['needs_drill', tr('Needs Makharij Drill', 'مخارج مشق درکار')], ['proficient', tr('Proficient', 'پختہ مخارج')], ['ready_for_hifz', tr('Ready for Hifz', 'حفظ کے لیے تیار')]], qp.makharij_badge || 'learning');

    const qaidaCard = `<div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('Noorani Qaida, Nazirah & Tajweed Quick-Updater', 'نورانی قاعدہ، ناظرہ اور تجوید اپڈیٹر'))}</h2><span class="badge badge-em">${esc(tr('13 Nazirah • 7 Tajweed', '13 ناظرہ • 7 تجوید'))}</span></div>
      <form id="ustadQaidaForm" class="form-grid">
        ${field('qaidaStudentSelect', tr('Student', 'طالب علم'), `<select id="qaidaStudentSelect" name="studentId" class="select">${qOpts}</select>`, true)}
        ${field('qaidaEdition', tr('Track / Edition', 'نصاب / کتاب'), `<select id="qaidaEdition" name="qaidaEdition" class="select">${edOpts}</select>`)}
        ${field('qaidaTakhti', tr('Current Takhti / Para (1-30)', 'موجودہ تختی / پارہ (1-30)'), `<input type="number" id="qaidaTakhti" name="currentTakhti" class="input ltr-keep" min="1" max="30" value="${esc(qp.current_takhti || (qStu && qStu.current_para) || 1)}" required />`)}
        ${field('qaidaBadge', tr('Makharij Badge', 'مخارج کا درجہ'), `<select id="qaidaBadge" name="makharijBadge" class="select">${bOpts}</select>`)}
        ${field('qaidaRemarks', tr('Urdu Remarks', 'اردو تاثرات'), `<input type="text" id="qaidaRemarks" name="remarksUr" class="input urdu" lang="ur" value="${esc(qp.remarks_ur || '')}" placeholder="مخارج اور روانی کے بارے میں نوٹ..." />`, true)}
        <div class="form-actions"><button type="submit" class="btn btn-emerald btn-lg" style="min-height:52px">${esc(tr('Update Qaida / Tajweed Progress', 'قاعدہ / تجوید محفوظ کریں'))}</button></div>
      </form></div>`;

    const active = books.filter((b) => Number(b.is_phase2) === 0);
    const phase2 = books.filter((b) => Number(b.is_phase2) === 1);
    const pBadge = (st) => st === 'ahead' ? `<span class="badge badge-em">${esc(tr('Ahead of Pace', 'ہدف سے آگے'))}</span>`
      : st === 'behind_15pct' ? `<span class="badge badge-red">${esc(tr('Behind 15%+', '15% سے پیچھے'))}</span>`
        : `<span class="badge badge-gold">${esc(tr('On Track', 'درست رفتار'))}</span>`;

    const niosCard = `<div class="card"><div class="card-head"><div><h2 class="card-title ur-text">${esc(tr('N.I.O.S. Class 1-10 Active Curriculum Pacing Radar', 'این آئی او ایس کلاس 1-10 نصاب ریڈار'))}</h2>
      <div class="help-text ur-text">${esc(tr('Tap -5, +5, or +10 pages to update live curriculum pacing.', 'نصاب کی رفتار اپڈیٹ کرنے کے لیے -5، +5 یا +10 صفحات دبائیں۔'))}</div></div>
      <span class="badge badge-em">${esc(active.length + ' ' + tr('Active Textbooks', 'فعال کتابیں'))}</span></div><div class="stack">` +
      active.map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.completionPct || 0)));
        const title = isUrdu() && b.kitab_name_ur ? b.kitab_name_ur : b.kitab_name_en;
        return `<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface-alt)"><div class="row-between"><div><strong class="ur-text">${esc(title)}</strong><div class="help-text">${esc(`${b.darjah_level} • ${b.pages_completed}/${b.total_pages} ${tr('pages', 'صفحات')} (${pct}% / ${b.expected_pct}%)`)}</div></div>${pBadge(b.pacing_status)}</div>
          <div class="needs-progress" role="progressbar" aria-valuenow="${esc(Math.round(pct))}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(`${title} ${pct}%`)}"><span style="width:${esc(pct)}%"></span></div>
          <div class="row"><button type="button" class="btn btn-outline btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="${esc(b.id)}" data-next-pages="${esc(Math.max(0, Number(b.pages_completed) - 5))}">-5 ${esc(tr('Pages', 'صفحات'))}</button>
          <button type="button" class="btn btn-emerald btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="${esc(b.id)}" data-next-pages="${esc(Math.min(Number(b.total_pages), Number(b.pages_completed) + 5))}">+5 ${esc(tr('Pages', 'صفحات'))}</button>
          <button type="button" class="btn btn-gold btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="${esc(b.id)}" data-next-pages="${esc(Math.min(Number(b.total_pages), Number(b.pages_completed) + 10))}">+10 ${esc(tr('Pages', 'صفحات'))}</button></div></div>`;
      }).join('') + `</div><div style="margin-top:14px;border-top:1px dashed var(--line);padding-top:12px">
      <button type="button" class="btn btn-outline" data-action="toggle-phase2">${esc(state.showPhase2 ? tr('Hide Phase 2 Expansion Preview', 'فیز 2 پیش منظر چھپائیں') : tr('Show Phase 2 Expansion Preview (Alimiyyat, Ifta, Labs)', 'فیز 2 توسیعی منصوبہ دیکھیں (عالمیت، افتاء، لیبز)'))}</button>
      ${state.showPhase2 ? '<div class="stack" style="margin-top:12px">' + phase2.map((b) => `<div style="border:1px dashed var(--blue-border);background:var(--blue-soft);border-radius:10px;padding:10px 14px"><div class="row-between"><strong class="ur-text">${esc(isUrdu() && b.kitab_name_ur ? b.kitab_name_ur : b.kitab_name_en)}</strong><span class="badge badge-blue">${esc(tr('Phase 2 Planned', 'فیز 2 منصوبہ'))}</span></div><div class="help-text">${esc(`${b.darjah_level} • ${b.total_pages} ${tr('planned pages', 'مجوزہ صفحات')}`)}</div></div>`).join('') + '</div>' : ''}</div></div>`;

    return `<div class="grid-2">${qaidaCard}${niosCard}</div>`;
  }

  function renderAnjumanAndReview(students, recentAnjuman) {
    const stuOpts = selOpts(students.map((s) => [s.id, `${studentDisplay(s)} (${trackName(s.program_track)})`]), '');
    const actOpts = selOpts([['weekly_anjuman', tr('Weekly Anjuman', 'ہفتہ وار انجمن')], ['peer_saami', tr('Peer Saami (Manzil Daur)', 'ساتھی سامع (منزل دور)')], ['spot_quiz', tr('Mutashabihat Spot Quiz', 'متشابہات کوئز')], ['islahi_majlis', tr('Islahi Majlis', 'اصلاحی مجلس')], ['sports_day', tr('Campus Sports Day', 'کیمپس کھیل')]], 'weekly_anjuman');
    const catOpts = selOpts([['qiraat', tr('Qiraat', 'قراءت')], ['naat', tr('Naat Sharif', 'نعت شریف')], ['taqreer', tr('Urdu / Arabic Taqreer', 'اردو / عربی تقریر')], ['manzil_daur', tr('Manzil Daur', 'منزل دور')], ['mutashabihat', tr('Mutashabihat', 'متشابہات')]], 'qiraat');
    const examOpts = selOpts([['monthly_general_review', tr('Monthly General Review', 'ماہانہ عمومی جائزہ')], ['half_yearly_oral_written', tr('Half-Yearly Oral & Written', 'ششماہی زبانی و تحریری')], ['annual_exam_ramadan', tr('Annual Exam (Ramadan)', 'سالانہ امتحان (رمضان)')], ['nios_board_mock', tr('N.I.O.S. Board Mock', 'این آئی او ایس موک امتحان')]], 'monthly_general_review');

    const anjCard = `<div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('Weekly Anjuman & Peer Saami', 'ہفتہ وار انجمن اور ساتھی سامع'))}</h2><span class="badge badge-gold">${esc(tr('Tarbiyat Log', 'تربیت لاگ'))}</span></div>
      <form id="ustadAnjumanForm" class="form-grid">
        ${field('anjStudent', tr('Student', 'طالب علم'), `<select id="anjStudent" name="studentId" class="select" required>${stuOpts}</select>`)}
        ${field('anjActivity', tr('Activity Type', 'سرگرمی کی قسم'), `<select id="anjActivity" name="activityType" class="select">${actOpts}</select>`)}
        ${field('anjCategory', tr('Category', 'شعبہ'), `<select id="anjCategory" name="categoryCode" class="select">${catOpts}</select>`)}
        ${field('anjSaami', tr('Peer Saami Student (Optional)', 'ساتھی سامع (اختیاری)'), `<select id="anjSaami" name="saamiStudentId" class="select"><option value="">${esc(tr('-- None (Ustad) --', '-- کوئی نہیں (استاد) --'))}</option>${stuOpts}</select>`)}
        ${field('anjPassed', tr('Prompts Passed / 5', 'کامیاب سوالات / 5'), '<input type="number" id="anjPassed" name="promptsPassed" class="input ltr-keep" min="0" max="5" value="5" />')}
        ${field('anjJuz', tr('Tested Juz (91 General)', 'پارہ نمبر (91 عمومی)'), '<input type="number" id="anjJuz" name="testedJuz" class="input ltr-keep" min="1" max="99" value="91" />')}
        ${field('anjRemarks', tr('Urdu Remarks', 'اردو تاثرات'), '<input type="text" id="anjRemarks" name="remarksUr" class="input urdu" lang="ur" placeholder="ہفتہ وار انجمن میں عمدہ کارکردگی..." />', true)}
        <div class="form-actions"><button type="submit" class="btn btn-emerald btn-lg" style="min-height:52px">${esc(tr('Log Anjuman / Peer Saami', 'انجمن / سامع محفوظ کریں'))}</button></div>
      </form>${recentAnjuman.length > 0 ? '<div class="stack" style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">' + recentAnjuman.slice(0, 6).map((a) => `<div style="border:1px solid var(--line);border-radius:10px;padding:9px 12px;background:var(--surface-alt)"><div class="row-between"><strong>${esc(isUrdu() && a.student_name_ur ? a.student_name_ur : a.student_name_en)}</strong><span class="badge badge-em">${esc(`${a.activity_type} - ${a.category_code} (${a.prompts_passed}/${a.total_prompts})`)}</span></div>${a.remarks_ur ? `<div class="urdu" lang="ur" style="font-size:16px">${esc(a.remarks_ur)}</div>` : ''}</div>`).join('') + '</div>' : ''}</div>`;

    const revCard = `<div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('Senior Reviewing Ustad - Monthly General Review', 'سینئر ممتحن استاد - ماہانہ عمومی جائزہ'))}</h2>
      <span class="badge ${canLogMonthlyReview() ? 'badge-em' : 'badge-gold'}">${esc(canLogMonthlyReview() ? tr('Authorized Examiner', 'مجاز ممتحن') : tr('Senior Reviewer / Shura Only', 'صرف سینئر ممتحن / شوریٰ'))}</span></div>
      ${!canLogMonthlyReview() ? `<div class="no-student-banner"><div>${esc(tr('Monthly General Review grading is restricted to Senior Reviewing Ustad or Shura.', 'ماہانہ عمومی جائزہ صرف سینئر ممتحن استاد یا شوریٰ کے لیے مختص ہے۔'))} <button type="button" class="btn btn-gold btn-sm" style="margin-inline-start:8px" data-action="quick-ustad-login" data-staff-code="STF-007">${esc(tr('Switch to Maulana Abdul Basit (STF-007)', 'مولانا عبدالباسط (STF-007)'))}</button></div></div>` : ''}
      <form id="ustadMonthlyReviewForm" class="form-grid">
        ${field('mrStudent', tr('Student', 'طالب علم'), `<select id="mrStudent" name="studentId" class="select" required>${stuOpts}</select>`)}
        ${field('mrMode', tr('Exam Mode', 'امتحان کی قسم'), `<select id="mrMode" name="examMode" class="select">${examOpts}</select>`)}
        ${field('mrMonth', tr('Hijri Month', 'ہجری مہینہ'), '<input type="text" id="mrMonth" name="hijriMonth" class="input" value="Shawwal 1447" required />')}
        ${field('mrSubject', tr('Subject / Portion', 'مضمون / نصاب'), '<input type="text" id="mrSubject" name="subjectTitle" class="input" value="Hifz & Tajweed Oral Review" required />')}
        ${field('mrMarks', tr('Marks Obtained (out of 100)', 'حاصل کردہ نمبرات (از 100)'), '<input type="number" id="mrMarks" name="marksObtained" class="input ltr-keep" min="0" max="100" value="94" required />')}
        ${field('mrNotes', tr('Senior Reviewing Ustad Notes', 'سینئر ممتحن استاد کے تاثرات'), `<textarea id="mrNotes" name="seniorUstadNotes" class="textarea" placeholder="${esc(tr('Manzil fluency, Tajweed precision, and recommendations...', 'منزل کی روانی، تجوید کی درستگی اور ہدایات...'))}"></textarea>`, true)}
        <div class="form-actions"><button type="submit" class="btn btn-gold btn-lg" style="min-height:52px"${canLogMonthlyReview() ? '' : ' disabled'}>${esc(tr('Save Monthly General Review', 'ماہانہ جائزہ محفوظ کریں'))}</button></div>
      </form></div>`;

    return `<div class="grid-2">${anjCard}${revCard}</div>`;
  }

  /* ------------------ PRINTABLE A4 STUDENT PROGRESS CARD ------------------ */

  function openStudentProgressModal(stu) {
    if (!stu || !app()) return;
    const latest = stu.latestHifzLog || null;
    const mistakes = Array.isArray(stu.unresolvedMistakes) ? stu.unresolvedMistakes : [];
    const dueCards = Array.isArray(stu.fsrsDueCards) ? stu.fsrsDueCards : [];
    const user = (api() && api().user) || {};

    const pinsHtml = mistakes.length === 0
      ? `<div class="help-text">${esc(tr('Zero unresolved Mushaf word pins.', 'مصحف میں کوئی حل طلب غلطی باقی نہیں۔'))}</div>`
      : '<div class="row" style="gap:10px">' + mistakes.map((m) => {
        const pm = MISTAKE_META[m.mistake_type] || { code: 'T' };
        return `<div class="ayah-word tag-${esc(m.mistake_type || 'tajweed_madd')}" style="padding:5px 10px;cursor:default"><span class="arabic" lang="ar" style="font-size:24px">${esc(m.arabic_word)}</span><span class="pin-tag-badge">${esc(pm.code)}</span><span style="font-family:system-ui,sans-serif;font-size:11px">${esc(`${m.surah_ayah_word || ''} (${m.clean_streak || 0}/3)`)}</span></div>`;
      }).join('') + '</div>';

    const fsrsHtml = dueCards.length === 0
      ? `<div class="help-text">${esc(tr('All FSRS-6 Manzil revision cards are on schedule.', 'تمام منزل دہرائی کارڈز شیڈول کے مطابق ہیں۔'))}</div>`
      : `<table class="data-table"><thead><tr><th>${esc(tr('Juz Quarter', 'پارہ/ربع'))}</th><th>${esc(tr('Retrievability', 'یادداشت'))}</th><th>${esc(tr('Stability', 'پختگی'))}</th><th>${esc(tr('Next Due', 'آئندہ تاریخ'))}</th></tr></thead><tbody>` +
        dueCards.map((c) => `<tr><td class="ltr-keep"><strong>${esc(c.juz_quarter_code)}</strong></td><td>${esc(Number(c.retrievability_pct || 0).toFixed(1))}%</td><td>${esc(c.stability_days)}d</td><td class="ltr-keep">${esc(c.next_due_date)}</td></tr>`).join('') + '</tbody></table>';

    const html = `<div class="receipt-sheet">
      <div style="text-align:center;margin-bottom:10px"><div class="arabic" lang="ar" style="font-size:28px;color:var(--emerald-dark)">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>
      <h3 style="margin:2px 0;color:var(--emerald-dark)">Madrasa Markazul Quran Was Sunnah</h3>
      <div class="urdu" lang="ur" style="font-size:20px;color:var(--emerald-dark)">مدرسہ مرکز القرآن والسنہ - خانقاہ دارالاحسان، سولی بیلے، بنگلور 562129</div>
      <div class="help-text">Official A4 Student Hifz, Mushaf &amp; FSRS Progress Card &bull; ${esc(fmtDate(state.dateIso))}</div></div>
      <div class="row-between" style="border-top:2px solid var(--emerald);border-bottom:1px solid var(--line);padding:10px 0;margin-bottom:12px">
        <div><div><strong>${esc(stu.full_name_en)}</strong>${stu.full_name_ur ? ` <span class="urdu" lang="ur">(${esc(stu.full_name_ur)})</span>` : ''}</div>
        <div class="help-text">${esc(`GR: ${stu.gr_number} • ${trackName(stu.program_track)} • Para ${stu.current_para} (${stu.current_surah}) • N.I.O.S. Class ${stu.nios_class}`)}</div></div>
        <div>${qrSvg(stu.gr_number || stu.id)}</div></div>
      <div class="grid-2" style="margin-bottom:12px">
        <div><strong>${esc(tr('Latest Sabaq:', 'تازہ سبق:'))}</strong> ${esc(latest ? `Para ${latest.para_no} (${latest.surah_name} ${latest.ayah_from}-${latest.ayah_to}) • ${latest.sabaq_lines} lines` : 'Active')}</div>
        <div><strong>${esc(tr('Sabqi / Manzil / Grade:', 'سبقی / منزل / درجہ:'))}</strong> ${esc(latest ? `${latest.sabqi_pages}p / P-${latest.manzil_para} / ${gradeLabel(latest.quality_grade, latest.grade_label)}` : '-')}</div></div>
      ${latest && latest.notes_ur ? `<div class="urdu" lang="ur" style="background:#FFFDF6;border:1px solid var(--gold-border);padding:8px 12px;border-radius:10px;margin-bottom:12px">${esc(latest.notes_ur)}</div>` : ''}
      <h4 style="margin:10px 0 6px;color:var(--emerald-dark)">${esc(tr('Active 15-Line AlQuran Neo Mushaf Pinned Words', '15 سطری القرآن نیو مصحف کے نشان زد الفاظ'))}</h4>${pinsHtml}
      <h4 style="margin:12px 0 6px;color:var(--emerald-dark)">${esc(tr('FSRS-6 Manzil Retention Schedule', 'FSRS-6 منزل دہرائی شیڈول'))}</h4>${fsrsHtml}
      <div class="row-between" style="margin-top:18px;padding-top:12px;border-top:1px dashed var(--line)">
        <div><strong>${esc(tr('Halqah Ustad:', 'استادِ حلقہ:'))}</strong> ${esc(user.fullNameEn || 'Ustad')}</div>
        <div><strong>${esc(tr('Mohtamim / Shura:', 'مہتمم / شوریٰ:'))}</strong> Mufti Abu Hurairah Faisal Sahab</div></div></div>`;
    app().openDetailModal(tr('A4 Student Progress Card - ', 'A4 تعلیمی کارڈ - ') + studentDisplay(stu), html);
  }

  /* ------------------ MAIN PORTAL RENDER ------------------ */

  function render() {
    const root = panel();
    if (!root) return;
    if (!isAuthorized()) { renderHtml(root, renderSignInGate()); return; }
    if (state.loading && !state.data) {
      renderHtml(root, `<div class="card"><div class="loading-state">${esc(tr('Loading Ustad Halqah App...', 'استاد حلقہ ایپ لوڈ ہو رہی ہے...'))}</div></div>`);
      return;
    }

    const user = api().user || {};
    const cbCount = state.data && Array.isArray(state.data.callbackTickets) ? state.data.callbackTickets.length : 0;
    const headerBar = `<div class="row-between" style="margin-bottom:14px"><div>
      <h1 class="ur-text" style="margin:0;font-size:22px;color:var(--emerald-dark)">${esc(isUrdu() && user.fullNameUr ? user.fullNameUr : user.fullNameEn || tr('Ustad Portal', 'استاد پورٹل'))}</h1>
      <div class="help-text ur-text">${esc(tr('Offline-First Elder-Friendly Classroom App • Tap "A+ Larger Text" in header for extra-large font', 'آف لائن فرسٹ بزرگ دوست استاد ایپ • بڑے خط کے لیے اوپر "بڑا خط (A+)" دبائیں'))}</div></div>
      <div class="row"><button type="button" class="btn btn-outline btn-sm" style="min-height:42px" data-action="refresh-ustad">${esc(tr('Refresh Halqah', 'تازہ کریں'))}</button></div></div>`;

    const tabs = [
      ['ust_roll', tr('1. 1-Tap Halqah Roll Call', '1. روزانہ حاضری اور QR') + (cbCount > 0 ? ` (${cbCount})` : '')],
      ['ust_hifz', tr('2. Swipe Hifz & 15-Line Mushaf', '2. حفظ سبق اور 15 سطری مصحف')],
      ['ust_voice', tr('3. 64dp Urdu Voice-to-Sabaq', '3. اردو وائس ٹو سبق')],
      ['ust_curriculum', tr('4. Qaida, N.I.O.S. & Anjuman', '4. قاعدہ، این آئی او ایس اور انجمن')]
    ];
    const subtabsHtml = `<div class="subtabs" role="tablist" aria-label="${esc(tr('Ustad Classroom Sections', 'استاد کلاس روم شعبے'))}">` +
      tabs.map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${state.activeSubtab === id ? 'true' : 'false'}" class="subtab-btn${state.activeSubtab === id ? ' active' : ''}" data-subtab="${esc(id)}" style="min-height:52px;font-size:14.5px">${esc(lbl)}</button>`).join('') + '</div>';

    let contentHtml = '';
    if (state.error) {
      contentHtml = `<div class="error-text" style="margin-bottom:14px">${esc(state.error)} <button type="button" class="btn btn-outline btn-sm" data-action="refresh-ustad">${esc(tr('Retry', 'دوبارہ کوشش'))}</button></div>`;
    } else if (state.activeSubtab === 'ust_roll') contentHtml = renderRollCallTab();
    else if (state.activeSubtab === 'ust_hifz') contentHtml = renderHifzTab();
    else if (state.activeSubtab === 'ust_voice') contentHtml = renderVoiceTab();
    else contentHtml = renderQaidaAndNios(getStudents(), (state.data && state.data.niosCurriculum) || []) + renderAnjumanAndReview(getStudents(), (state.data && state.data.recentAnjuman) || []);

    renderHtml(root, headerBar + subtabsHtml + contentHtml);
  }

  /* ------------------ ACTIONS & FORM SUBMISSIONS ------------------ */

  async function enqueueOfflineAttendance(records) {
    let queued = 0;
    const a = api();
    for (let i = 0; i < records.length; i += 1) {
      const rec = records[i];
      const offPayload = { studentId: rec.studentId, attendanceDate: state.dateIso, sessionCode: state.sessionCode, status: rec.status, captureMethod: 'swipe_ui' };
      const res = typeof a.enqueueOffline === 'function'
        ? await a.enqueueOffline('/api/ustad/attendance', offPayload, { offlineType: 'attendance', offlinePayload: offPayload, label: `Roll Call ${state.dateIso}` })
        : await a.post('/api/ustad/attendance', { attendanceDate: state.dateIso, sessionCode: state.sessionCode, captureMethod: 'swipe_ui', records: [rec] }, { offlineType: 'attendance', offlinePayload: offPayload });
      if (res && res.ok) queued += 1;
    }
    app().toast(tr(`Saved ${queued} roll call entries offline! Auto-syncs when signal returns.`, `${queued} طلبہ کی حاضری آف لائن محفوظ ہو گئی! سگنل آتے ہی سنک ہو جائے گی۔`), 'warn');
  }

  async function saveRollCall() {
    const students = getStudents();
    if (students.length === 0) return;
    const records = students.map((s) => ({ studentId: s.id, status: state.rollDraft[s.id] || 'present' }));
    if (!api().isOnline()) { await enqueueOfflineAttendance(records); return; }
    const res = await api().post('/api/ustad/attendance', { attendanceDate: state.dateIso, sessionCode: state.sessionCode, captureMethod: 'swipe_ui', records });
    if (res && res.offline) { await enqueueOfflineAttendance(records); return; }
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not save roll call.', 'حاضری محفوظ نہیں ہو سکی۔'), 'error'); return; }
    app().toast(tr(`Roll call saved for ${res.savedCount || records.length} students!`, `${res.savedCount || records.length} طلبہ کی حاضری محفوظ ہو گئی!`), 'success');
    await loadHalqah(true);
  }

  async function handleQrScan(qrCardUid) {
    const code = String(qrCardUid || '').trim().toUpperCase();
    if (!code) { app().toast(tr('Enter or choose a campus QR card code.', 'کیمپس QR کارڈ کوڈ درج یا منتخب کریں۔'), 'warn'); return; }
    const matched = getStudents().find((s) => String(s.nfc_qr_uid || '').toUpperCase() === code);
    const offOpts = matched ? { offlineType: 'attendance', offlinePayload: { studentId: matched.id, attendanceDate: state.dateIso, sessionCode: state.sessionCode, status: 'present', captureMethod: 'qr_card' } } : undefined;
    const res = await api().post('/api/ustad/attendance', { qrCardUid: code, attendanceDate: state.dateIso, sessionCode: state.sessionCode, captureMethod: 'qr_card' }, offOpts);
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('QR card not recognized.', 'QR کارڈ شناخت نہیں ہو سکا۔'), 'error'); return; }
    const tid = (res.scannedStudent && res.scannedStudent.id) || (matched && matched.id);
    if (tid) state.rollDraft[tid] = 'present';
    const name = (res.scannedStudent && studentDisplay(res.scannedStudent)) || (matched && studentDisplay(matched)) || code;
    app().toast(res.queuedOffline ? tr(`QR Card ${code} queued Present offline!`, `QR کارڈ ${code} آف لائن حاضر درج ہو گیا!`) : tr(`QR Card Scanned: ${name} marked Present!`, `QR اسکین مکمل: ${name} حاضر درج ہو گئے!`), res.queuedOffline ? 'warn' : 'success');
    render();
  }

  async function handleToggleAutoMute() {
    const cur = Boolean(state.data ? state.data.autoMuteEnabled : true);
    const res = await api().post('/api/ustad/progress', { action: 'toggle_auto_mute', enabled: !cur });
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not toggle Auto-Mute.', 'آٹو میوٹ تبدیل نہیں ہو سکا۔'), 'error'); return; }
    if (state.data) state.data.autoMuteEnabled = Boolean(res.autoMuteEnabled);
    app().toast(res.autoMuteEnabled ? tr('Khanqah Masjid & Halqah Auto-Mute enabled.', 'مسجد و حلقہ آٹو میوٹ فعال ہو گیا۔') : tr('Halqah Auto-Mute paused.', 'حلقہ آٹو میوٹ عارضی بند کر دیا گیا۔'), 'success');
    render();
  }

  async function handleUndoHifz(logId) {
    if (!logId) return;
    const res = await api().post('/api/ustad/hifz', { action: 'undo', logId });
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not undo Hifz log.', 'سبق واپس نہیں لیا جا سکا۔'), 'error'); return; }
    state.graceLogs = state.graceLogs.filter((g) => g.logId !== logId);
    syncGraceTimer();
    updateGraceHost();
    app().toast(tr('Sabaq undone cleanly! Parent WhatsApp alert cancelled.', 'سبق واپس لے لیا گیا! والدین کا واٹس ایپ منسوخ ہو گیا۔'), 'success');
    await loadHalqah(true);
  }

  function advanceStudent(delta) {
    const list = getStudents();
    if (list.length === 0) return;
    const idx = Math.max(0, list.findIndex((s) => s.id === state.selectedStudentId));
    state.selectedStudentId = list[(idx + delta + list.length) % list.length].id;
    state.wordPins = {};
    state.resolvePinIds = {};
    state.lastCognitiveLoad = null;
    render();
  }

  function toggleVoiceMic() {
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SpeechRec) { app().toast(tr('SpeechRecognition is not supported in this browser. Tap a 1-tap sample below!', 'اس براؤزر میں مائیک سپورٹ نہیں، نیچے 1 ٹیپ مثال استعمال کریں۔'), 'warn'); return; }
    if (state.voiceRecording && state.voiceRecognition) {
      try { state.voiceRecognition.stop(); } catch (_err) { /* ignore */ }
      state.voiceRecording = false;
      render();
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'ur-IN';
      rec.continuous = false;
      rec.interimResults = true;
      state.voiceRecognition = rec;
      state.voiceRecording = true;
      render();
      rec.onresult = (e) => {
        state.voiceTranscript = Array.from(e.results).map((r) => r[0].transcript).join(' ').trim();
        const ta = document.getElementById('ustadVoiceTranscript');
        if (ta) ta.value = state.voiceTranscript;
      };
      rec.onerror = () => { state.voiceRecording = false; app().toast(tr('Microphone error. Use samples or type below.', 'مائیک خرابی، براہ کرم مثال منتخب کریں یا تحریر کریں۔'), 'warn'); render(); };
      rec.onend = () => { state.voiceRecording = false; render(); };
      rec.start();
    } catch (_err) {
      state.voiceRecording = false;
      app().toast(tr('Could not access microphone. Tap any 1-tap sample below.', 'مائیک دستیاب نہیں، نیچے مثال منتخب کریں۔'), 'warn');
      render();
    }
  }

  async function handleParseVoice() {
    const ta = document.getElementById('ustadVoiceTranscript');
    if (ta) state.voiceTranscript = ta.value.trim();
    if (!state.voiceTranscript) { app().toast(tr('Please speak or select a voice phrase first.', 'پہلے بولیں یا کوئی مثال منتخب کریں۔'), 'warn'); return; }
    const res = await api().post('/api/ustad/voice-parse', { transcript: state.voiceTranscript });
    if (!res || res.ok === false || !res.parsed) { app().toast((res && res.error) || tr('Could not parse voice transcript.', 'آواز کا تجزیہ نہیں ہو سکا۔'), 'error'); return; }
    state.voiceParsed = res.parsed;
    state.voiceMode = res.parsed.anjumanDetected ? 'anjuman' : 'hifz';
    app().toast(tr(`Voice parsed (${res.parsed.confidencePct || 0}%). Tap Confirm & Save!`, `آواز شناخت ہو گئی (${res.parsed.confidencePct || 0}%)۔ تصدیق کر کے محفوظ کریں!`), 'success');
    render();
  }

  async function submitHifzForm(form) {
    const stu = getCurrentStudent();
    if (!stu) return;
    const fd = new FormData(form);
    const words = (i18n().MUSHAF_SURAHS && i18n().MUSHAF_SURAHS[state.selectedSurahKey]) || [];
    const page = ((i18n().MUSHAF_SURAH_META && i18n().MUSHAF_SURAH_META[state.selectedSurahKey]) || {}).page || 562;
    const mistakes = words.reduce((acc, w, i) => {
      if (state.wordPins[w.id]) acc.push({ mushafPage: page, surahAyahWord: `${w.ayahRef}:${i + 1}`, arabicWord: w.arabic, mistakeType: state.wordPins[w.id] });
      return acc;
    }, []);
    const qGrade = Number(fd.get('qualityGrade') || 5);
    const payload = {
      studentId: stu.id, logDate: String(fd.get('logDate') || state.dateIso),
      paraNo: Number(fd.get('paraNo') || stu.current_para || 1), surahName: String(fd.get('surahName') || stu.current_surah || 'Al-Mulk (67)'),
      ayahFrom: Number(fd.get('ayahFrom') || 1), ayahTo: Number(fd.get('ayahTo') || 8),
      sabaqLines: Number(fd.get('sabaqLines') || 0), sabqiPages: Number(fd.get('sabqiPages') || 0),
      manzilPara: Number(fd.get('manzilPara') || 1), manzilQuarters: Number(fd.get('manzilQuarters') || 0),
      qualityGrade: qGrade, listenerType: String(fd.get('listenerType') || 'ustad'),
      notesUr: String(fd.get('notesUr') || '').trim(), mistakes, mistakesCount: mistakes.length,
      resolveMistakeIds: Object.keys(state.resolvePinIds).filter((k) => state.resolvePinIds[k])
    };
    const res = await api().post('/api/ustad/hifz', payload, { offlineType: 'hifz_log' });
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not save Hifz Sabaq.', 'حفظ سبق محفوظ نہیں ہو سکا۔'), 'error'); return; }
    state.wordPins = {};
    state.resolvePinIds = {};
    if (res.queuedOffline) { app().toast(tr('Sabaq saved offline! Advancing to next student.', 'سبق آف لائن محفوظ ہو گیا! اگلے طالب علم پر جا رہے ہیں۔'), 'warn'); advanceStudent(1); return; }
    state.lastCognitiveLoad = res.cognitiveLoad || null;
    if (!res.isBackdated && res.logId && res.notifyAfterUtc) {
      upsertGraceLog({ logId: res.logId, studentId: stu.id, studentNameEn: stu.full_name_en, studentNameUr: stu.full_name_ur || '', paraNo: payload.paraNo, surahName: payload.surahName, sabaqLines: payload.sabaqLines, qualityGrade: qGrade, gradeLabel: gradeLabel(qGrade), notifyAfterUtc: res.notifyAfterUtc });
    }
    const overload = Boolean(res.cognitiveLoad && res.cognitiveLoad.ok === false);
    app().toast(overload ? (isUrdu() ? (res.cognitiveLoad.warningUr || res.cognitiveLoad.warningEn) : res.cognitiveLoad.warningEn)
      : (res.isBackdated ? tr('Backdated Sabaq saved silently.', 'پرانی تاریخ کا سبق خاموشی سے محفوظ ہو گیا۔') : tr('Sabaq saved! 5-minute Undo grace bar active.', 'سبق محفوظ ہو گیا! 5 منٹ انڈو مہلت فعال ہے۔')), overload ? 'warn' : 'success');
    await loadHalqah(true);
    if (!overload) advanceStudent(1);
  }

  async function submitVoiceConfirmForm(form) {
    if (!state.voiceParsed) return;
    const fd = new FormData(form);
    const studentId = String(fd.get('studentId') || '').trim();
    if (!studentId) { app().toast(tr('Please choose the matched student before saving.', 'محفوظ کرنے سے پہلے طالب علم منتخب کریں۔'), 'warn'); return; }
    const stu = getStudents().find((s) => s.id === studentId);
    if (state.voiceMode === 'anjuman') {
      const res = await api().post('/api/ustad/progress', { action: 'log_anjuman', studentId, activityType: 'weekly_anjuman', categoryCode: String(fd.get('anjumanCategory') || 'taqreer'), testedJuz: 91, promptsPassed: 5, totalPrompts: 5, remarksUr: String(fd.get('notesUr') || '').trim() });
      if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not save Anjuman log.', 'انجمن اندراج محفوظ نہیں ہو سکا۔'), 'error'); return; }
      state.voiceParsed = null;
      app().toast(tr('Voice Anjuman entry confirmed & saved!', 'آواز انجمن اندراج محفوظ ہو گیا!'), 'success');
      await loadHalqah(true);
      return;
    }
    const qGrade = Number(fd.get('qualityGrade') || 5);
    const ayahFrom = Math.min(286, (Number(stu && stu.current_ayah) || 0) + 1);
    const payload = {
      studentId, logDate: (state.data && state.data.currentTodayIso) || state.dateIso,
      paraNo: Number(fd.get('paraNo') || (stu && stu.current_para) || 1), surahName: (stu && stu.current_surah) || 'Al-Mulk (67)',
      ayahFrom, ayahTo: Math.min(286, ayahFrom + 7), sabaqLines: Number(fd.get('sabaqLines') || 8),
      sabqiPages: Number(fd.get('sabqiPages') || 2), manzilPara: Number(fd.get('manzilPara') || 1), manzilQuarters: 4,
      qualityGrade: qGrade, mistakesCount: Number(fd.get('mistakesCount') || 0), notesUr: String(fd.get('notesUr') || '').trim()
    };
    const res = await api().post('/api/ustad/hifz', payload, { offlineType: 'hifz_log' });
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not commit Voice Sabaq.', 'آواز سبق محفوظ نہیں ہو سکا۔'), 'error'); return; }
    state.voiceParsed = null;
    if (res.cognitiveLoad) state.lastCognitiveLoad = res.cognitiveLoad;
    if (res.queuedOffline) { app().toast(tr('Voice Sabaq queued offline!', 'آواز سبق آف لائن محفوظ ہو گیا!'), 'warn'); render(); return; }
    if (res.logId && res.notifyAfterUtc) {
      upsertGraceLog({ logId: res.logId, studentId, studentNameEn: (stu && stu.full_name_en) || 'Student', studentNameUr: (stu && stu.full_name_ur) || '', paraNo: payload.paraNo, surahName: payload.surahName, sabaqLines: payload.sabaqLines, qualityGrade: qGrade, gradeLabel: gradeLabel(qGrade), notifyAfterUtc: res.notifyAfterUtc });
    }
    app().toast(tr('Voice Sabaq confirmed & saved! 5-minute Undo grace bar active.', 'آواز سبق محفوظ ہو گیا! 5 منٹ انڈو مہلت فعال ہے۔'), 'success');
    await loadHalqah(true);
  }

  async function submitCurriculumForm(form) {
    const fd = new FormData(form);
    if (form.id === 'ustadQaidaForm') {
      const res = await api().post('/api/ustad/progress', { action: 'update_qaida', studentId: String(fd.get('studentId') || ''), qaidaEdition: String(fd.get('qaidaEdition') || 'noorani_17'), currentTakhti: Number(fd.get('currentTakhti') || 1), makharijBadge: String(fd.get('makharijBadge') || 'proficient'), remarksUr: String(fd.get('remarksUr') || '').trim() });
      if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not update Qaida.', 'قاعدہ اپڈیٹ نہیں ہو سکا۔'), 'error'); return; }
      app().toast(tr('Qaida / Nazirah / Tajweed progress updated!', 'قاعدہ / ناظرہ / تجوید اپڈیٹ ہو گیا!'), 'success');
    } else if (form.id === 'ustadAnjumanForm') {
      const res = await api().post('/api/ustad/progress', { action: 'log_anjuman', studentId: String(fd.get('studentId') || ''), saamiStudentId: String(fd.get('saamiStudentId') || '') || null, activityType: String(fd.get('activityType') || 'weekly_anjuman'), categoryCode: String(fd.get('categoryCode') || 'qiraat'), testedJuz: Number(fd.get('testedJuz') || 91), promptsPassed: Number(fd.get('promptsPassed') || 5), totalPrompts: 5, remarksUr: String(fd.get('remarksUr') || '').trim() });
      if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not log Anjuman.', 'انجمن محفوظ نہیں ہو سکا۔'), 'error'); return; }
      form.reset();
      app().toast(tr('Weekly Anjuman / Peer Saami logged!', 'ہفتہ وار انجمن / ساتھی سامع محفوظ ہو گیا!'), 'success');
    } else if (form.id === 'ustadMonthlyReviewForm') {
      const res = await api().post('/api/ustad/progress', { action: 'log_monthly_review', studentId: String(fd.get('studentId') || ''), examMode: String(fd.get('examMode') || 'monthly_general_review'), hijriMonth: String(fd.get('hijriMonth') || 'Shawwal 1447'), subjectTitle: String(fd.get('subjectTitle') || 'Hifz & Tajweed Oral Review'), marksObtained: Number(fd.get('marksObtained') || 0), maxMarks: 100, seniorUstadNotes: String(fd.get('seniorUstadNotes') || '').trim() });
      if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not log Monthly Review.', 'ماہانہ جائزہ محفوظ نہیں ہو سکا۔'), 'error'); return; }
      const roll = res.exam && res.exam.secret_roll_code ? res.exam.secret_roll_code : tr('Recorded', 'محفوظ');
      app().toast(tr(`Monthly General Review saved (${roll})!`, `ماہانہ عمومی جائزہ محفوظ ہو گیا (${roll})!`), 'success');
    }
    await loadHalqah(true);
  }

  /* ------------------ DELEGATED EVENTS ------------------ */

  function handleJumpFsrs(btn) {
    const sid = btn.getAttribute('data-student-id');
    const mPara = btn.getAttribute('data-manzil-para');
    if (!sid) return;
    state.selectedStudentId = sid;
    state.wordPins = {};
    state.resolvePinIds = {};
    state.lastCognitiveLoad = null;
    render();
    const mInput = document.getElementById('hfzManzilPara');
    if (mInput && mPara) mInput.value = mPara;
    const formEl = document.getElementById('ustadHifzForm');
    if (formEl && typeof formEl.scrollIntoView === 'function') {
      const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      formEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }
    app().toast(tr('Loaded FSRS due student for Manzil review.', 'منزل دہرائی کے لیے طالب علم کھل گیا ہے۔'), 'info');
  }

  async function handleStepNios(btn) {
    const res = await api().post('/api/ustad/progress', { action: 'update_nios_book', bookId: btn.getAttribute('data-book-id'), pagesCompleted: Number(btn.getAttribute('data-next-pages') || 0) });
    if (!res || res.ok === false) { app().toast((res && res.error) || tr('Could not update N.I.O.S. book.', 'کتاب اپڈیٹ نہیں ہو سکی۔'), 'error'); return; }
    app().toast(tr(`Updated textbook progress (${res.completionPct}%).`, `کتاب کی پیش رفت اپڈیٹ ہو گئی (${res.completionPct}%)۔`), 'success');
    await loadHalqah(true);
  }

  function handleClick(event) {
    const subtabBtn = event.target.closest('[data-subtab]');
    if (subtabBtn) { state.activeSubtab = subtabBtn.getAttribute('data-subtab') || 'ust_roll'; render(); return; }
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const a = btn.getAttribute('data-action');
    if (a === 'quick-ustad-login') app().loginAsDemo(btn.getAttribute('data-staff-code') || 'STF-004', 'ustad', btn);
    else if (a === 'open-auth') app().openAuthModal('ustad', btn);
    else if (a === 'refresh-ustad') loadHalqah(false);
    else if (a === 'set-track') { state.track = btn.getAttribute('data-track') || 'all'; loadHalqah(false); }
    else if (a === 'toggle-auto-mute') runLocked(btn, handleToggleAutoMute);
    else if (a === 'cycle-att') { const sid = btn.getAttribute('data-student-id'); if (sid) cycleAttendanceInPlace(btn, sid); }
    else if (a === 'save-roll-call') runLocked(btn, saveRollCall);
    else if (a === 'prev-student') advanceStudent(-1);
    else if (a === 'next-student') advanceStudent(1);
    else if (a === 'print-student-card') openStudentProgressModal(getCurrentStudent());
    else if (a === 'select-surah') { state.selectedSurahKey = btn.getAttribute('data-surah-key') || 'surah_67'; state.wordPins = {}; render(); }
    else if (a === 'cycle-word-pin') { const wid = btn.getAttribute('data-word-id'); if (wid) updateWordPinInPlace(btn, wid); }
    else if (a === 'clear-word-pins') clearWordPinsInPlace();
    else if (a === 'toggle-resolve-pin') { const mid = btn.getAttribute('data-mistake-id'); if (mid) toggleResolvePinInPlace(btn, mid); }
    else if (a === 'undo-hifz') runLocked(btn, () => handleUndoHifz(btn.getAttribute('data-log-id')));
    else if (a === 'jump-fsrs') handleJumpFsrs(btn);
    else if (a === 'toggle-voice-mic') toggleVoiceMic();
    else if (a === 'use-voice-sample') { const smp = VOICE_SAMPLES[Number(btn.getAttribute('data-sample-idx') || 0)]; if (smp) { state.voiceTranscript = smp.text; state.voiceParsed = null; render(); } }
    else if (a === 'parse-voice') runLocked(btn, handleParseVoice);
    else if (a === 'set-voice-mode') { state.voiceMode = btn.getAttribute('data-mode') === 'anjuman' ? 'anjuman' : 'hifz'; render(); }
    else if (a === 'clear-voice-parsed') { state.voiceParsed = null; render(); }
    else if (a === 'step-nios') runLocked(btn, () => handleStepNios(btn));
    else if (a === 'toggle-phase2') { state.showPhase2 = !state.showPhase2; render(); }
  }

  function handleChange(event) {
    const t = event.target;
    if (!t) return;
    if (t.id === 'ustadSessionSelect') { state.sessionCode = t.value || 'fajr_hifz'; loadHalqah(false); }
    else if (t.id === 'ustadRollDate') { state.dateIso = t.value || todayIstIso(); loadHalqah(false); }
    else if (t.id === 'ustadQrQuickSelect' && t.value) { const v = t.value; t.value = ''; handleQrScan(v); }
    else if (t.id === 'hifzStudentSelect') { state.selectedStudentId = t.value; state.wordPins = {}; state.resolvePinIds = {}; state.lastCognitiveLoad = null; render(); }
    else if (t.id === 'qaidaStudentSelect') { state.qaidaStudentId = t.value; render(); }
    else if (t.id === 'ustadVoiceTranscript') state.voiceTranscript = t.value;
  }

  function handleSubmit(event) {
    const form = event.target;
    if (!form) return;
    if (form.id === 'ustadQrScanForm') {
      event.preventDefault();
      const inp = document.getElementById('ustadQrInput');
      if (inp) runLocked(form, async () => { await handleQrScan(inp.value); inp.value = ''; });
    } else if (form.id === 'ustadHifzForm') { event.preventDefault(); runLocked(form, () => submitHifzForm(form)); }
    else if (form.id === 'ustadVoiceConfirmForm') { event.preventDefault(); runLocked(form, () => submitVoiceConfirmForm(form)); }
    else if (form.id === 'ustadQaidaForm' || form.id === 'ustadAnjumanForm' || form.id === 'ustadMonthlyReviewForm') {
      event.preventDefault();
      runLocked(form, () => submitCurriculumForm(form));
    }
  }

  function bindEvents() {
    const root = panel();
    if (!root) return;
    root.addEventListener('click', handleClick);
    root.addEventListener('change', handleChange);
    root.addEventListener('submit', handleSubmit);
  }

  function ensurePortalReady(reload) {
    if (!state.initialized) { state.initialized = true; bindEvents(); }
    if (!isAuthorized()) { state.data = null; render(); return; }
    render();
    if (reload) return loadHalqah(Boolean(state.data));
    if (!state.data && !state.loading) loadHalqah(false);
  }

  global.MQWS_PORTAL_USTAD = { init: () => ensurePortalReady(true), render: () => ensurePortalReady(false) };
})(typeof window !== 'undefined' ? window : globalThis);
