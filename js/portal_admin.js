/* Madrasa Markazul Quran Was Sunnah - Portal 2: Shura & Admin Command Controller */
(function initMQWSPortalAdmin(global) {
  'use strict';

  const ADMIN_PORTAL_ROLES = new Set([
    'shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory',
    'caretaker', 'watchman_24x7', 'medical_duty_ustad'
  ]);
  const ADMIN_STRICT_ROLES = new Set(['shariah_lead', 'finance_admin', 'campus_needs_lead', 'advisory']);
  const HOSTEL_FIRST_ROLES = new Set(['caretaker', 'watchman_24x7', 'medical_duty_ustad']);
  const LEADERSHIP_FINANCE_ROLES = new Set(['shariah_lead', 'finance_admin']);

  const SUBTABS = [
    { id: 'adm_kpi', en: '1. Shura Command KPIs', ur: '1. شوریٰ کمانڈ ڈیش بورڈ' },
    { id: 'adm_students', en: '2. Students, Alumni & Admissions', ur: '2. طلبہ، فضلاء اور داخلے' },
    { id: 'adm_zakat', en: '3. Hanafi Zakat Firewall & Treasury', ur: '3. حنفی زکوٰۃ فائر وال اور خزانہ' },
    { id: 'adm_hostel', en: '4. Darul Iqamah, Matbakh & Gate', ur: '4. دارالاقامہ، مطبخ اور گیٹ' },
    { id: 'adm_ops', en: '5. Timetable, Exams, Library & Ops', ur: '5. ٹائم ٹیبل، امتحانات، کتب خانہ' }
  ];

  const ROLE_LABELS = {
    shariah_lead: { en: 'Shariah & Academic Lead (Mohtamim)', ur: 'مہتمم / شوریٰ ذمہ دار' },
    finance_admin: { en: 'Finance & Admin Lead', ur: 'ناظمِ مالیات و انتظامیہ' },
    campus_needs_lead: { en: 'Campus Needs & Residential Lead', ur: 'ناظمِ ضروریات و دارالاقامہ' },
    advisory: { en: 'Shura Advisory', ur: 'مشیرِ شوریٰ' },
    ustad_hifz: { en: 'Ustad-e-Hifz', ur: 'استادِ حفظ' },
    ustad_nazirah_tajweed: { en: 'Ustad Nazirah / Tajweed', ur: 'استادِ ناظرہ و تجوید' },
    ustad_nios: { en: 'N.I.O.S. Teacher (1-10)', ur: 'این آئی او ایس معلم (1-10)' },
    senior_reviewing_ustad: { en: 'Senior Reviewing Ustad', ur: 'سینئر نگران استاد' },
    medical_duty_ustad: { en: 'Medical-Duty Ustad', ur: 'طبی نگران استاد' },
    caretaker: { en: 'Darul Iqamah Caretaker', ur: 'ناظمِ دارالاقامہ' },
    watchman_24x7: { en: '24/7 Main Gate Watchman', ur: '24/7 گیٹ چوکیدار' },
    parent: { en: 'Parent / Wali', ur: 'والدین / ولی' }
  };

  function makeFreshDeedNo() {
    let n = 200 + Math.floor(Math.random() * 799);
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      global.crypto.getRandomValues(buf);
      n = 100 + (buf[0] % 899);
    }
    return 'TMLK-1447-' + String(n);
  }

  const startDeed = makeFreshDeedNo();

  const state = {
    initialized: false, activeSubtab: 'adm_kpi', lastLoadedRole: '',
    dashboard: null, dashboardError: '', studentsData: null,
    allActiveStudents: [], ustadsList: [],
    studentsFilter: { status: 'active', track: 'all', q: '' },
    showAddStudent: false, selectedStudentId: '', editingAdmissionId: '',
    zakatData: null, zakatError: '', showAddNeed: false,
    zakatForm: {
      beneficiaryStudentId: 'stu-h04', expenseCategory: 'mustahiq_student_welfare', amountInr: '5000',
      deedNo: startDeed, tamleekSignedUrl: 'https://archive.mqws.org/tamleek/' + startDeed + '.pdf',
      notes: 'Monthly Mustahiq boarding & N.I.O.S. Tamleek scholarship'
    },
    zakatVerdict: null, officeReceiptResult: null,
    hostelData: null, hostelError: '',
    gateForm: { studentId: '', otpCode: '', cctvCamRef: 'CCTV-CAM-01' },
    gateFeedback: null, musterResult: null,
    opsData: null, opsError: '', timetableClashError: '',
    timetableForm: {
      roomCode: 'HALL-HIFZ', ustadId: 'usr-maulana-zubair',
      subjectLabel: 'Extra Hifz Revision Halqah', subjectLabelUr: 'اضافی حفظ دہرائی حلقہ',
      weekdayNum: '1', startTime: '06:00', endTime: '07:00'
    },
    examResult: null, rolloverResult: null, sanadResult: null,
    revokingSanadId: '', libraryCheckoutStudent: 'stu-h01', muafiError: ''
  };

  function getI18n() {
    return global.MQWS_I18N || { lang: 'en', esc: (v) => String(v == null ? '' : v), fmtInr: (p) => 'Rs. ' + Math.round((Number(p) || 0) / 100), fmtDate: (d) => String(d || '-') };
  }
  function getApi() { return global.MQWS_API; }
  function getApp() { return global.MQWS_APP || {}; }
  function getTabs() { return global.MQWS_ADMIN_TABS || null; }
  function isUr() { return getI18n().lang === 'ur'; }
  function bi(enText, urText) { return isUr() ? (urText || enText) : enText; }
  function esc(val) { return getI18n().esc(val); }
  function fmtMinor(p) { return getI18n().fmtInr(Number(p) || 0); }
  function fmtRupees(inr) { return getI18n().fmtInr(Math.round((Number(inr) || 0) * 100)); }
  function currentUser() { return getApi() ? getApi().user : null; }
  function canAccessAdminPortal(u) { return Boolean(u && ADMIN_PORTAL_ROLES.has(u.activeRole)); }
  function isAdminStrict(u) { return Boolean(u && ADMIN_STRICT_ROLES.has(u.activeRole)); }
  function isLeadershipFinance(u) { return Boolean(u && LEADERSHIP_FINANCE_ROLES.has(u.activeRole)); }
  function getPanel() { return document.getElementById('panel-admin'); }

  function renderHtml(el, html) {
    if (!el) return;
    if (typeof getI18n().renderHtml === 'function') { getI18n().renderHtml(el, html); return; }
    const range = document.createRange();
    range.selectNodeContents(el);
    el.replaceChildren(range.createContextualFragment(String(html || '')));
  }

  function fmtMinToClock(mins) {
    const m = Number(mins);
    if (!Number.isFinite(m)) return '-';
    const hh = Math.floor(m / 60);
    return String(hh % 12 === 0 ? 12 : hh % 12).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + (hh >= 12 ? ' PM' : ' AM');
  }

  function roleLabel(code) {
    const entry = ROLE_LABELS[code];
    return entry ? bi(entry.en, entry.ur) : String(code || bi('Guest', 'مہمان'));
  }

  function withLock(el, fn) { return typeof getApp().withButtonLock === 'function' ? getApp().withButtonLock(el, fn) : fn(); }
  function toast(msg, type) { if (typeof getApp().toast === 'function') getApp().toast(msg, type || 'info'); }
  function openPrintModal(title, html, triggerEl) { if (typeof getApp().openDetailModal === 'function') getApp().openDetailModal(title, html, triggerEl); }

  function trackBadge(track) {
    const t = String(track || '').toLowerCase();
    if (t === 'hifz') return '<span class="badge badge-em">' + esc(bi('Hifz', 'حفظ')) + '</span>';
    if (t === 'nazirah_qaida') return '<span class="badge badge-gold">' + esc(bi('Nazirah / Qaida', 'ناظرہ / قاعدہ')) + '</span>';
    if (t === 'tajweed') return '<span class="badge badge-blue">' + esc(bi('Tajweed', 'تجوید')) + '</span>';
    if (t === 'alumni_archive') return '<span class="badge">' + esc(bi('Alumni', 'فضلاء')) + '</span>';
    return '<span class="badge">' + esc(t || '-') + '</span>';
  }

  function presenceBadge(st) {
    const s = String(st || '');
    if (s === 'in_hostel') return '<span class="badge badge-em">' + esc(bi('In Hostel', 'دارالاقامہ میں')) + '</span>';
    if (s === 'approved_home_leave_otp') return '<span class="badge badge-gold">' + esc(bi('Approved Leave OTP', 'منظور شدہ رخصت')) + '</span>';
    if (s === 'clinic_vehicle_trip') return '<span class="badge badge-blue">' + esc(bi('Clinic Vehicle', 'کلینک گاڑی')) + '</span>';
    if (s === 'overdue_return') return '<span class="badge badge-red">' + esc(bi('Overdue Return', 'واپسی میں تاخیر')) + '</span>';
    return '<span class="badge">' + esc(s) + '</span>';
  }

  function beddingBadge(st) {
    if (st === 'clean_issued') return '<span class="badge badge-em">' + esc(bi('Clean', 'صاف')) + '</span>';
    if (st === 'laundry_in_progress') return '<span class="badge badge-gold">' + esc(bi('Laundry', 'دھلائی میں')) + '</span>';
    return '<span class="badge badge-red">' + esc(bi('Needs Wash', 'دھلائی درکار')) + '</span>';
  }

  function buildCtx(user) {
    return {
      user, state, subtabs: SUBTABS, demoMode: Boolean(getApp().demoMode),
      h: { esc, bi, fmtMinor, fmtRupees, fmtMinToClock, roleLabel, trackBadge, presenceBadge, beddingBadge, isAdminStrict, isLeadershipFinance }
    };
  }

  /* ------------------ DATA LOADERS (ZERO DOUBLE-FETCH) ------------------ */

  function syncRoleContext(user) {
    if (!canAccessAdminPortal(user)) { state.lastLoadedRole = ''; return false; }
    const roleKey = (user.userId || user.staffCode || '') + ':' + (user.activeRole || '');
    if (state.lastLoadedRole === roleKey) return false;
    state.lastLoadedRole = roleKey;
    state.dashboard = null;
    state.studentsData = null;
    state.zakatData = null;
    state.hostelData = null;
    state.opsData = null;
    state.selectedStudentId = '';
    state.editingAdmissionId = '';
    state.revokingSanadId = '';
    if (HOSTEL_FIRST_ROLES.has(user.activeRole)) state.activeSubtab = 'adm_hostel';
    return true;
  }

  async function loadDashboard() {
    state.dashboardError = '';
    const res = await getApi().get('/api/admin/dashboard', { cacheKey: 'admin_dashboard' });
    if (res && res.ok) state.dashboard = res;
    else state.dashboardError = (res && res.error) || bi('Could not load dashboard metrics.', 'ڈیش بورڈ لوڈ نہیں ہو سکا۔');
  }

  async function loadAllActiveStudents() {
    const res = await getApi().get('/api/admin/students?status=active&track=all', { cacheKey: 'admin_students_active_all' });
    if (res && res.ok && Array.isArray(res.students)) {
      state.allActiveStudents = res.students;
      if (!state.libraryCheckoutStudent && res.students.length > 0) state.libraryCheckoutStudent = res.students[0].id;
    }
  }

  async function loadStudents() {
    const f = state.studentsFilter;
    const qs = 'status=' + encodeURIComponent(f.status) + '&track=' + encodeURIComponent(f.track) + (f.q ? '&q=' + encodeURIComponent(f.q) : '');
    const res = await getApi().get('/api/admin/students?' + qs, { cacheKey: 'admin_students_' + f.status + '_' + f.track });
    if (res && res.ok) {
      state.studentsData = res;
      if (f.status === 'active' && f.track === 'all' && !f.q && Array.isArray(res.students)) state.allActiveStudents = res.students;
    }
  }

  async function loadZakat() {
    state.zakatError = '';
    if (!isAdminStrict(currentUser())) {
      state.zakatData = null;
      state.zakatError = bi('Hanafi Zakat Firewall & Treasury require Shura, Finance, Campus Needs, or Advisory role.', 'حنفی زکوٰۃ فائر وال کے لیے شوریٰ یا مالیات کا رول درکار ہے۔');
      return;
    }
    const res = await getApi().get('/api/admin/zakat', { cacheKey: 'admin_zakat' });
    if (res && res.ok) state.zakatData = res;
    else state.zakatError = (res && res.error) || bi('Could not load Zakat & Treasury ledgers.', 'زکوٰۃ کھاتہ لوڈ نہیں ہو سکا۔');
  }

  async function loadHostel() {
    state.hostelError = '';
    const res = await getApi().get('/api/admin/hostel', { cacheKey: 'admin_hostel' });
    if (!res || !res.ok) { state.hostelError = (res && res.error) || bi('Could not load Darul Iqamah data.', 'دارالاقامہ ڈیٹا لوڈ نہیں ہو سکا۔'); return; }
    state.hostelData = res;
    const rooms = Array.isArray(res.rooms) ? res.rooms : [];
    const cur = rooms.find((r) => r.student_id === state.gateForm.studentId);
    const otpRoom = rooms.find((r) => Boolean(r.hasActiveOtp));
    const leaveRoom = rooms.find((r) => r.presence_state === 'approved_home_leave_otp');
    if (otpRoom && (!cur || !cur.hasActiveOtp)) { state.gateForm.studentId = otpRoom.student_id; state.gateForm.otpCode = ''; }
    else if (!cur) { const pick = otpRoom || leaveRoom || rooms[0]; state.gateForm.studentId = pick ? pick.student_id : ''; state.gateForm.otpCode = ''; }
  }

  async function loadOps() {
    state.opsError = '';
    if (!isAdminStrict(currentUser())) {
      state.opsData = null;
      state.opsError = bi('Timetable, Exams, Kutub Khana, Fee Muafi, and Rollover require Shura / Admin role.', 'ٹائم ٹیبل، امتحانات اور کتب خانہ کے لیے شوریٰ یا انتظامی رول درکار ہے۔');
      return;
    }
    const res = await getApi().get('/api/admin/ops', { cacheKey: 'admin_ops' });
    if (res && res.ok) { state.opsData = res; if (Array.isArray(res.ustads)) state.ustadsList = res.ustads; }
    else state.opsError = (res && res.error) || bi('Could not load operations data.', 'انتظامی ڈیٹا لوڈ نہیں ہو سکا۔');
  }

  async function loadActiveSubtabData() {
    const user = currentUser();
    if (!canAccessAdminPortal(user)) return;
    if (state.activeSubtab === 'adm_kpi') { await loadDashboard(); return; }
    if (state.activeSubtab === 'adm_students') {
      const jobs = [loadStudents()];
      if (state.allActiveStudents.length === 0) jobs.push(loadAllActiveStudents());
      if (state.ustadsList.length === 0 && isAdminStrict(user)) jobs.push(loadOps());
      await Promise.all(jobs);
      return;
    }
    if (state.activeSubtab === 'adm_zakat') { await loadZakat(); return; }
    if (state.activeSubtab === 'adm_hostel') { await loadHostel(); return; }
    if (state.activeSubtab === 'adm_ops') {
      const jobs = [loadOps()];
      if (state.allActiveStudents.length === 0) jobs.push(loadAllActiveStudents());
      await Promise.all(jobs);
    }
  }

  /* ------------------ CSV EXPORT & ZAKAT ACTIONS ------------------ */

  async function fetchCsvAndDownload(dataset) {
    const resp = await fetch('/api/admin/export?dataset=' + encodeURIComponent(dataset), { method: 'GET', credentials: 'include' });
    if (!resp.ok) {
      const parsed = await resp.json().catch(() => null);
      toast((parsed && parsed.error) || bi('CSV export denied or unavailable.', 'CSV ڈاؤن لوڈ دستیاب نہیں۔'), 'warn');
      return;
    }
    const url = URL.createObjectURL(await resp.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mqws-' + dataset + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(bi('Downloaded ' + dataset + ' CSV export.', dataset + ' CSV فائل ڈاؤن لوڈ ہو گئی۔'), 'success');
  }

  async function downloadDatasetCsv(dataset, btnEl) {
    await withLock(btnEl, async () => {
      try { await fetchCsvAndDownload(dataset); }
      catch (_e) { toast(bi('CSV export requires internet connection.', 'CSV ڈاؤن لوڈ کے لیے انٹرنیٹ درکار ہے۔'), 'warn'); }
    });
  }

  function readZakatFormIntoState(panel) {
    const form = panel.querySelector('#admZakatForm');
    if (!form) return;
    const fd = new FormData(form);
    state.zakatForm = {
      beneficiaryStudentId: String(fd.get('beneficiaryStudentId') || ''),
      expenseCategory: String(fd.get('expenseCategory') || 'mustahiq_student_welfare'),
      amountInr: String(fd.get('amountInr') || '5000'),
      deedNo: String(fd.get('deedNo') || ''),
      tamleekSignedUrl: String(fd.get('tamleekSignedUrl') || ''),
      notes: String(fd.get('notes') || '')
    };
  }

  function applyZakatDryRunResult(res) {
    if (res && res.ok && res.evaluation) {
      const ev = res.evaluation;
      state.zakatVerdict = {
        allowed: Boolean(ev.allowed),
        title: (ev.allowed ? 'DRY-RUN APPROVED: ' : 'DRY-RUN BLOCKED: ') + (ev.code || 'SHARIAH'),
        reasonEn: ev.reasonEn,
        reasonUr: ev.reasonUr,
        recommendedBucket: ev.recommendedBucket
      };
      toast(ev.allowed ? bi('Shariah dry-run passed!', 'شرعی ڈرائی رن منظور!') : bi('Shariah dry-run blocked: ' + ev.code, 'شرعی فائر وال نے روک دیا'), ev.allowed ? 'success' : 'warn');
    } else {
      toast((res && res.error) || bi('Dry-run failed.', 'ڈرائی رن ناکام۔'), 'error');
    }
    render();
  }

  async function runZakatDryRun(panel, triggerBtn) {
    readZakatFormIntoState(panel);
    const zf = state.zakatForm;
    const payload = {
      action: 'test_firewall',
      fundHead: 'zakat',
      expenseCategory: zf.expenseCategory,
      studentId: zf.beneficiaryStudentId,
      hasTamleek: Boolean(String(zf.tamleekSignedUrl || '').trim())
    };
    await withLock(triggerBtn, async () => {
      const res = await getApi().post('/api/admin/zakat', payload);
      applyZakatDryRunResult(res);
    });
  }

  async function applyZakatCommitResult(res) {
    if (res && res.ok) {
      const fresh = makeFreshDeedNo();
      state.zakatForm.deedNo = fresh;
      state.zakatForm.tamleekSignedUrl = 'https://archive.mqws.org/tamleek/' + fresh + '.pdf';
      state.zakatVerdict = {
        allowed: true,
        title: 'COMMITTED - Deed ' + res.deedNo + ' (' + res.receiptNo + ')',
        reasonEn: 'Hanafi Zakat Tamleek passed SQLite triggers and was appended immutably to Bank A.',
        reasonUr: 'زکوٰۃ تملیک کی ادائیگی بینک A کھاتے میں محفوظ ہو گئی۔'
      };
      toast(bi('Zakat Tamleek disbursed: ' + res.deedNo, 'زکوٰۃ تملیک محفوظ: ' + res.deedNo), 'success');
      await loadZakat();
    } else if (res && (res.blockedByTrigger || res.status === 422)) {
      state.zakatVerdict = {
        allowed: false,
        title: 'BLOCKED BY SQLITE TRIGGER (422 - ' + (res.code || 'SHARIAH_BLOCK') + ')',
        reasonEn: res.error || 'Blocked by Hanafi Zakat trigger.',
        reasonUr: res.shariahNoteUr || '',
        recommendedBucket: res.recommendedBucket || 'lillah_general'
      };
      toast(bi('Blocked by SQLite Shariah Trigger.', 'شرعی SQLite ٹرگر نے روک دیا۔'), 'warn');
    } else {
      toast((res && res.error) || bi('Zakat disbursement failed.', 'زکوٰۃ ادائیگی ناکام۔'), 'error');
    }
    render();
  }

  async function commitZakatDisbursement(panel, formEl) {
    readZakatFormIntoState(panel);
    const zf = state.zakatForm;
    const payload = {
      action: 'disburse_zakat',
      beneficiaryStudentId: zf.beneficiaryStudentId,
      expenseCategory: zf.expenseCategory,
      amountInr: Number(zf.amountInr || 0),
      deedNo: zf.deedNo,
      tamleekSignedUrl: zf.tamleekSignedUrl,
      notes: zf.notes
    };
    await withLock(formEl, async () => {
      const res = await getApi().post('/api/admin/zakat', payload);
      await applyZakatCommitResult(res);
    });
  }

  function applyZakatPreset(preset) {
    state.zakatVerdict = null;
    if (preset === 'sayyid') {
      state.zakatForm = { beneficiaryStudentId: 'stu-h04', expenseCategory: 'mustahiq_student_welfare', amountInr: '5000', deedNo: 'TMLK-TEST-SYD', tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-TEST-SYD.pdf', notes: 'Sayyid/Banu Hashim Hanafi Fiqh test' };
    } else if (preset === 'salary') {
      state.zakatForm = { beneficiaryStudentId: 'stu-h02', expenseCategory: 'salary', amountInr: '12000', deedNo: 'TMLK-TEST-SAL', tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-TEST-SAL.pdf', notes: 'Non-Tamleek salary trigger test' };
    } else {
      const fresh = makeFreshDeedNo();
      state.zakatForm = { beneficiaryStudentId: 'stu-h02', expenseCategory: 'mustahiq_student_welfare', amountInr: '3500', deedNo: fresh, tamleekSignedUrl: 'https://archive.mqws.org/tamleek/' + fresh + '.pdf', notes: 'Verified non-Sayyid Mustahiq Tamleek boarding support' };
    }
    render();
  }

  /* ------------------ CLICK DISPATCHERS (MODULAR & FLAT) ------------------ */

  async function runSimplePost(btn, url, payload, okMsg, failMsg, reloadFn) {
    await withLock(btn, async () => {
      const res = await getApi().post(url, payload);
      if (res && res.ok) { toast(okMsg, 'success'); await reloadFn(res); }
      else toast((res && res.error) || failMsg, 'error');
      render();
    });
  }

  function runOpsAction(el, payload, okMsg, failMsg, onOk) {
    return runSimplePost(el, '/api/admin/ops', payload, okMsg, failMsg, onOk || loadOps);
  }

  async function submitGateAction(el, payload, buildOkMsg, failMsg) {
    await withLock(el, async () => {
      const res = await getApi().post('/api/admin/hostel', payload);
      const ok = Boolean(res && res.ok);
      const message = ok ? buildOkMsg(res) : ((res && res.error) || failMsg);
      state.gateFeedback = { ok, message };
      toast(message, ok ? 'success' : 'error');
      if (ok) await loadHostel();
      render();
    });
  }

  async function submitMuafiDecision(btn) {
    state.muafiError = '';
    const payload = {
      action: 'review_muafi',
      requestId: btn.getAttribute('data-muafi-id'),
      decision: btn.getAttribute('data-decision'),
      fundingSource: btn.getAttribute('data-funding') || 'lillah_waiver',
      reviewNote: 'Reviewed via Shura Command'
    };
    await withLock(btn, async () => {
      const res = await getApi().post('/api/admin/ops', payload);
      if (res && res.ok) { toast(bi('Fee Muafi decision recorded.', 'فیس معافی فیصلہ محفوظ۔'), 'success'); await loadOps(); }
      else { state.muafiError = (res && res.error) || bi('Muafi review failed.', 'معافی کارروائی ناکام۔'); toast(state.muafiError, 'warn'); }
      render();
    });
  }

  async function handleStudentsClicks(action, btn, panel) {
    if (action === 'toggle-add-student') { state.showAddStudent = !state.showAddStudent; render(); return true; }
    if (action === 'open-student-360') {
      state.selectedStudentId = btn.getAttribute('data-student-id') || '';
      if (state.ustadsList.length === 0 && isAdminStrict(currentUser())) await loadOps();
      render();
      const dr = panel.querySelector('#admStudent360Drawer');
      if (dr) dr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return true;
    }
    if (action === 'close-student-360') { state.selectedStudentId = ''; render(); return true; }
    if (action === 'print-progress-card' && getTabs()) {
      const sid = btn.getAttribute('data-student-id');
      const stu = ((state.studentsData && state.studentsData.students) || []).find((s) => s.id === sid) || state.allActiveStudents.find((s) => s.id === sid);
      if (stu) openPrintModal(bi('Progress Card - ' + stu.full_name_en, 'تعلیمی کارڈ - ' + stu.full_name_en), getTabs().buildProgressCardPrintHtml(buildCtx(currentUser()), stu), btn);
      return true;
    }
    if (action === 'filter-students') {
      state.studentsFilter.status = btn.getAttribute('data-status') || 'active';
      state.studentsFilter.track = btn.getAttribute('data-track') || 'all';
      await withLock(btn, async () => { await loadStudents(); render(); });
      return true;
    }
    if (action === 'edit-admission-stage') { state.editingAdmissionId = btn.getAttribute('data-admission-id') || ''; render(); return true; }
    if (action === 'cancel-stage-edit') { state.editingAdmissionId = ''; render(); return true; }
    if (action === 'approve-admission') {
      await runSimplePost(btn, '/api/admin/students', { action: 'approve_admission', admissionId: btn.getAttribute('data-admission-id'), roomCode: 'R04' }, bi('Student enrolled in Darul Iqamah!', 'طالب علم داخل ہو گیا!'), bi('Could not approve admission.', 'داخلہ منظور نہیں ہو سکا۔'), () => Promise.all([loadStudents(), loadAllActiveStudents()]));
      return true;
    }
    return false;
  }

  async function handleZakatClicks(action, btn, panel) {
    if (action === 'export-csv') { await downloadDatasetCsv(btn.getAttribute('data-dataset') || 'students', btn); return true; }
    if (action === 'zakat-preset') { applyZakatPreset(btn.getAttribute('data-preset')); return true; }
    if (action === 'zakat-dry-run') { await runZakatDryRun(panel, btn); return true; }
    if (action === 'toggle-add-need') { state.showAddNeed = !state.showAddNeed; render(); return true; }
    if (action === 'need-status') {
      await runSimplePost(btn, '/api/admin/zakat', { action: 'update_need_status', needItemId: btn.getAttribute('data-need-id'), status: btn.getAttribute('data-next-status') }, bi('Need item status updated.', 'ضرورت کی حیثیت اپ ڈیٹ ہو گئی۔'), bi('Could not update need.', 'اپ ڈیٹ ناکام۔'), loadZakat);
      return true;
    }
    if (action === 'verify-safeer') {
      await runSimplePost(btn, '/api/admin/zakat', { action: 'verify_safeer_deposit', collectionId: btn.getAttribute('data-collection-id') }, bi('Safeer deposit verified.', 'سفیر رسید تصدیق ہو گئی۔'), bi('Could not verify deposit.', 'تصدیق ناکام۔'), loadZakat);
      return true;
    }
    return false;
  }

  async function handleHostelClicks(action, btn, panel) {
    if (action === 'select-gate-student') {
      state.gateForm.studentId = btn.getAttribute('data-student-id') || '';
      state.gateForm.otpCode = '';
      render();
      const inp = panel.querySelector('#gtOtp');
      if (inp) inp.focus();
      return true;
    }
    if (action === 'run-night-muster') {
      await runSimplePost(btn, '/api/admin/hostel', { action: 'run_night_muster' }, bi('Nightly Isha Fire Muster logged.', 'عشاء فائر مسٹر مکمل ہو گیا۔'), bi('Could not run muster.', 'مسٹر ناکام۔'), async (res) => { state.musterResult = res; await loadHostel(); });
      return true;
    }
    if (action === 'set-bedding') {
      await runSimplePost(btn, '/api/admin/hostel', { action: 'update_bedding', studentId: btn.getAttribute('data-student-id'), beddingStatus: btn.getAttribute('data-bedding') }, bi('Bedding status updated.', 'بستر کیفیت اپ ڈیٹ ہو گئی۔'), bi('Could not update bedding.', 'اپ ڈیٹ ناکام۔'), loadHostel);
      return true;
    }
    if (action === 'gate-mark-returned') {
      const form = panel.querySelector('#admGateOtpForm');
      const studentId = form ? form.querySelector('#gtStudent').value : state.gateForm.studentId;
      const cctvCamRef = form ? form.querySelector('#gtCctv').value : 'CCTV-CAM-01';
      await submitGateAction(
        btn,
        { action: 'mark_returned', studentId, cctvCamRef },
        (res) => bi('Student returned safely (' + cctvCamRef + '). Matbakh synced to ' + res.liveStudentsToFeed + '.', 'طالب علم بحفاظت واپس آ گیا۔'),
        bi('Return failed.', 'واپسی اندراج ناکام۔')
      );
      return true;
    }
    if (action === 'medical-return') {
      await runSimplePost(btn, '/api/admin/hostel', { action: 'medical_return', studentId: btn.getAttribute('data-student-id'), medicalLogId: btn.getAttribute('data-medical-id') }, bi('Marked returned from clinic.', 'کلینک سے بحفاظت واپسی درج۔'), bi('Could not mark clinic return.', 'واپسی اندراج ناکام۔'), loadHostel);
      return true;
    }
    return false;
  }

  async function handleOpsClicks(action, btn, panel) {
    if (action === 'preset-clash') {
      state.timetableForm = { roomCode: 'HALL-HIFZ', ustadId: 'usr-maulana-zubair', subjectLabel: 'Overlapping Fajr Hifz Clash Test', subjectLabelUr: '', weekdayNum: '1', startTime: '06:00', endTime: '07:00' };
      state.timetableClashError = '';
      render();
      toast(bi('Filled overlapping slot test (Mon 06:00-07:00 HALL-HIFZ).', 'ٹکراؤ ٹیسٹ بھر دیا گیا۔'), 'info');
      return true;
    }
    if (action === 'lib-checkout' || action === 'lib-return') {
      const sel = panel.querySelector('#admLibStudentSelect');
      const payload = action === 'lib-checkout' ? { action: 'library_checkout', bookId: btn.getAttribute('data-book-id'), studentId: sel ? sel.value : state.libraryCheckoutStudent } : { action: 'library_return', bookId: btn.getAttribute('data-book-id') };
      await runOpsAction(btn, payload, action === 'lib-checkout' ? bi('Book checked out.', 'کتاب جاری ہو گئی۔') : bi('Book returned.', 'کتاب واپس ہو گئی۔'), bi('Library action failed.', 'کتب خانہ کارروائی ناکام۔'));
      return true;
    }
    if (action === 'review-muafi') { await submitMuafiDecision(btn); return true; }
    if (action === 'run-rollover') {
      await runOpsAction(btn, { action: 'rollover_dry_run', fromHijriYear: '1447-1448', toHijriYear: '1448-1449' }, bi('10 Shawwal Rollover Dry-Run complete.', 'رول اوور ڈرائی رن مکمل۔'), bi('Rollover failed.', 'رول اوور ناکام۔'), async (res) => { state.rolloverResult = res; await loadOps(); });
      return true;
    }
    if (action === 'toggle-phase2') {
      await runOpsAction(btn, { action: 'toggle_phase2_flag', flagKey: btn.getAttribute('data-flag-key'), enabled: btn.getAttribute('data-next-val') === '1' }, bi('Phase 2 flag updated.', 'فیز 2 فلیگ اپ ڈیٹ ہو گیا۔'), bi('Could not toggle flag.', 'فلیگ تبدیل نہیں ہو سکا۔'));
      return true;
    }
    if (action === 'print-admin-annual' && getTabs()) { openPrintModal(bi('Shura Annual Report', 'شوریٰ سالانہ رپورٹ'), getTabs().buildAdminAnnualReportPrintHtml(buildCtx(currentUser())), btn); return true; }
    if (action === 'start-revoke-sanad') { state.revokingSanadId = btn.getAttribute('data-sanad-id') || ''; render(); return true; }
    if (action === 'cancel-revoke-sanad') { state.revokingSanadId = ''; render(); return true; }
    if (action === 'print-sanad' && getTabs()) {
      const sn = ((state.opsData && state.opsData.sanads) || []).find((i) => i.id === btn.getAttribute('data-sanad-id'));
      if (sn) openPrintModal(bi('Official Sanad - ' + sn.serial_no, 'سرکاری سند - ' + sn.serial_no), getTabs().buildSanadPrintHtml(buildCtx(currentUser()), sn), btn);
      return true;
    }
    return false;
  }

  /* ------------------ FORM SUBMIT HANDLERS ------------------ */

  async function saveStudent360Patch(form, body) {
    const res = await getApi().patch('/api/admin/students', body);
    if (res && res.ok) {
      toast(bi('Student 360 profile updated.', '360 پروفائل محفوظ ہو گیا۔'), 'success');
      await Promise.all([loadStudents(), loadAllActiveStudents()]);
    } else {
      toast((res && res.error) || bi('Update failed.', 'پروفائل محفوظ نہیں ہو سکا۔'), 'error');
    }
    render();
  }

  async function submitTimetableSlot(form) {
    const tf = state.timetableForm;
    const payload = {
      action: 'add_timetable_slot',
      roomCode: tf.roomCode,
      ustadId: tf.ustadId,
      subjectLabel: tf.subjectLabel,
      weekdayNum: Number(tf.weekdayNum),
      startTime: tf.startTime,
      endTime: tf.endTime,
      autoMuteDnd: true
    };
    const res = await getApi().post('/api/admin/ops', payload);
    if (res && res.ok) {
      toast(bi('Timetable slot saved.', 'ٹائم ٹیبل پیریڈ محفوظ۔'), 'success');
      await loadOps();
    } else if (res && (res.status === 409 || res.code === 'TIMETABLE_CLASH')) {
      state.timetableClashError = res.error || 'Overlapping slot.';
      toast(bi('HTTP 409 TIMETABLE_CLASH blocked overlap!', 'ٹائم ٹیبل ٹکراؤ روک دیا گیا!'), 'warn');
    } else {
      toast((res && res.error) || bi('Could not add slot.', 'پیریڈ محفوظ نہیں ہو سکا۔'), 'error');
    }
    render();
  }

  async function handleStudentsAndZakatForms(form, panel) {
    const fd = new FormData(form);
    if (form.id === 'admStudentSearchForm') {
      state.studentsFilter.q = String(fd.get('q') || '').trim();
      await withLock(form, async () => { await loadStudents(); render(); });
      return true;
    }
    if (form.id === 'admStudent360Form') {
      const body = { studentId: String(fd.get('studentId') || ''), programTrack: String(fd.get('programTrack') || 'hifz'), niosClass: Number(fd.get('niosClass') || 0), assignedUstadId: String(fd.get('assignedUstadId') || ''), status: String(fd.get('status') || 'active'), allergyNotes: String(fd.get('allergyNotes') || 'None').trim() };
      if (form.querySelector('#s360Sayyid')) body.isSayyidHashimi = form.querySelector('#s360Sayyid').checked;
      await withLock(form, () => saveStudent360Patch(form, body));
      return true;
    }
    if (form.classList.contains('adm-stage-form')) {
      const sc = String(fd.get('entranceScore') || '').trim();
      await runSimplePost(form, '/api/admin/students', { action: 'update_admission_stage', admissionId: form.getAttribute('data-admission-id'), stageStatus: String(fd.get('stageStatus') || 'interview_set'), entranceScore: sc === '' ? null : Number(sc), notes: String(fd.get('notes') || '').trim() }, bi('Admission stage updated.', 'داخلہ مرحلہ محفوظ ہو گیا۔'), bi('Could not update stage.', 'مرحلہ محفوظ نہیں ہو سکا۔'), async () => { state.editingAdmissionId = ''; await loadStudents(); });
      return true;
    }
    if (form.id === 'admEnrollStudentForm') {
      await runSimplePost(form, '/api/admin/students', { action: 'enroll_student', fullNameEn: String(fd.get('fullNameEn') || '').trim(), fullNameUr: String(fd.get('fullNameUr') || '').trim(), dob: String(fd.get('dob') || '2014-05-01').trim(), programTrack: String(fd.get('programTrack') || 'hifz'), niosClass: Number(fd.get('niosClass') || 6), roomCode: String(fd.get('roomCode') || 'R01'), waliName: String(fd.get('waliName') || '').trim(), waliWhatsapp: String(fd.get('waliWhatsapp') || '').trim(), allergyNotes: String(fd.get('allergyNotes') || 'None').trim(), isSayyidHashimi: Boolean(fd.get('isSayyidHashimi')) }, bi('Student enrolled!', 'طالب علم داخل ہو گیا!'), bi('Enrollment failed.', 'داخلہ ناکام۔'), async () => { state.showAddStudent = false; await Promise.all([loadStudents(), loadAllActiveStudents()]); });
      return true;
    }
    if (form.id === 'admZakatForm') { await commitZakatDisbursement(panel, form); return true; }
    if (form.id === 'admAddNeedForm') {
      await runSimplePost(form, '/api/admin/zakat', { action: 'add_need_item', titleEn: String(fd.get('titleEn') || '').trim(), titleUr: String(fd.get('titleUr') || '').trim(), descriptionEn: String(fd.get('descriptionEn') || '').trim(), category: String(fd.get('category') || 'equipment'), allowedFundHead: String(fd.get('allowedFundHead') || 'lillah_only'), targetInr: Number(fd.get('targetInr') || 0) }, bi('Campus need published.', 'نئی ضرورت شائع ہو گئی۔'), bi('Could not publish need.', 'ضرورت شائع نہیں ہو سکی۔'), async () => { state.showAddNeed = false; await loadZakat(); });
      return true;
    }
    if (form.id === 'admSafeerForm') {
      await runSimplePost(form, '/api/admin/zakat', { action: 'record_office_receipt', donorName: String(fd.get('donorName') || '').trim(), donorPhoneE164: String(fd.get('donorPhoneE164') || '').trim(), fundType: String(fd.get('fundType') || 'lillah'), amountInr: Number(fd.get('amountInr') || 0) }, bi('Office receipt issued!', 'دفتر رسید جاری ہو گئی!'), bi('Could not issue receipt.', 'رسید جاری نہیں ہو سکی۔'), async (res) => { state.officeReceiptResult = res; await loadZakat(); });
      return true;
    }
    return false;
  }

  async function handleHostelAndOpsForms(form) {
    const fd = new FormData(form);
    if (form.id === 'admGateOtpForm') {
      state.gateForm = { studentId: String(fd.get('studentId') || ''), otpCode: String(fd.get('otpCode') || '').trim(), cctvCamRef: String(fd.get('cctvCamRef') || 'CCTV-CAM-01').trim() };
      await submitGateAction(
        form,
        Object.assign({ action: 'verify_gate_otp' }, state.gateForm),
        (res) => bi('GATE OTP VERIFIED (' + res.cctvCamRef + '): ' + res.studentNameEn + ' departed. Matbakh synced to ' + res.liveStudentsToFeed + '.', 'گیٹ او ٹی پی تصدیق ہو گئی۔'),
        bi('OTP denied.', 'او ٹی پی مسترد۔')
      );
      return;
    }
    if (form.id === 'admMatbakhForm') {
      await runSimplePost(form, '/api/admin/hostel', { action: 'log_matbakh', mealSlot: String(fd.get('mealSlot') || 'evening_fruit'), txnKind: String(fd.get('txnKind') || 'daily_3meals_fruit_issue'), itemNameEn: String(fd.get('itemNameEn') || '').trim(), quantityKgL: Number(fd.get('quantityKgL') || 0), staffGuestCount: Number(fd.get('staffGuestCount') || 8), fundSource: 'matbakh_lillah' }, bi('Matbakh entry saved.', 'مطبخ اندراج محفوظ۔'), bi('Matbakh log failed.', 'مطبخ اندراج ناکام۔'), loadHostel);
      return;
    }
    if (form.id === 'admMedicalForm') {
      const sev = String(fd.get('severityLevel') || 'campus_first_aid');
      await runSimplePost(form, '/api/admin/hostel', { action: 'log_medical', studentId: String(fd.get('studentId') || ''), severityLevel: sev, symptomSummary: String(fd.get('symptomSummary') || '').trim(), medicineGiven: String(fd.get('medicineGiven') || '').trim(), clinicName: String(fd.get('clinicName') || 'Sulibele Primary Health Clinic').trim(), vehicleDispatched: sev === 'madrasa_vehicle_clinic' || sev === 'hoskote_hospital_urgent' }, bi('Medical care logged & parent notified!', 'طبی اندراج محفوظ اور والدین کو اطلاع۔'), bi('Medical log failed.', 'طبی اندراج ناکام۔'), loadHostel);
      return;
    }
    if (form.id === 'admTimetableForm') {
      state.timetableForm = { roomCode: String(fd.get('roomCode') || 'HALL-HIFZ'), ustadId: String(fd.get('ustadId') || ''), subjectLabel: String(fd.get('subjectLabel') || '').trim(), subjectLabelUr: '', weekdayNum: String(fd.get('weekdayNum') || '1'), startTime: String(fd.get('startTime') || '06:00'), endTime: String(fd.get('endTime') || '07:00') };
      state.timetableClashError = '';
      await withLock(form, () => submitTimetableSlot(form));
      return;
    }
    if (form.id === 'admExamForm') {
      await runOpsAction(form, { action: 'record_exam', studentId: String(fd.get('studentId') || ''), examMode: String(fd.get('examMode') || 'monthly_general_review'), subjectTitle: String(fd.get('subjectTitle') || '').trim(), marksObtained: Number(fd.get('marksObtained') || 0), maxMarks: 100 }, bi('Exam recorded.', 'امتحان محفوظ ہو گیا۔'), bi('Could not record exam.', 'امتحان محفوظ نہیں ہو سکا۔'), async (res) => { state.examResult = res; await loadOps(); });
      return;
    }
    if (form.id === 'admSanadForm') {
      await runOpsAction(form, { action: 'issue_sanad', studentId: String(fd.get('studentId') || ''), credentialType: String(fd.get('credentialType') || 'sanad_hifz_quran') }, bi('Signed QR Sanad issued!', 'مصدقہ QR سند جاری!'), bi('Could not issue Sanad.', 'سند جاری نہیں ہو سکی۔'), async (res) => { state.sanadResult = res; await loadOps(); });
      return;
    }
    if (form.classList.contains('adm-revoke-sanad-form')) {
      const reason = String(fd.get('reason') || '').trim();
      await runOpsAction(form, { action: 'revoke_sanad', sanadId: form.getAttribute('data-sanad-id'), revokedReason: reason, reason }, bi('Sanad revoked & logged.', 'سند منسوخ ہو گئی۔'), bi('Could not revoke Sanad.', 'سند منسوخ نہیں ہو سکی۔'), async () => { state.revokingSanadId = ''; await loadOps(); });
    }
  }

  /* ------------------ DELEGATED PANEL EVENTS ------------------ */

  async function handlePanelClick(event, panel) {
    const demoBtn = event.target.closest('[data-adm-demo]');
    if (demoBtn) {
      const code = demoBtn.getAttribute('data-adm-demo');
      if (code && typeof getApp().loginAsDemo === 'function') await getApp().loginAsDemo(code, 'admin', demoBtn);
      return;
    }
    const tabBtn = event.target.closest('[data-adm-subtab]');
    if (tabBtn) {
      const next = tabBtn.getAttribute('data-adm-subtab');
      if (next && SUBTABS.some((s) => s.id === next)) { state.activeSubtab = next; render(); await loadActiveSubtabData(); render(); }
      return;
    }
    const actBtn = event.target.closest('[data-adm-action]');
    if (!actBtn) return;
    const action = actBtn.getAttribute('data-adm-action');
    if (action === 'open-auth-modal') { if (typeof getApp().openAuthModal === 'function') getApp().openAuthModal('admin', actBtn); return; }
    if (action === 'refresh-tab') { await withLock(actBtn, async () => { await loadActiveSubtabData(); render(); toast(bi('Refreshed live D1 data.', 'لائیو ڈیٹا تازہ ہو گیا۔'), 'success'); }); return; }
    if (await handleStudentsClicks(action, actBtn, panel)) return;
    if (await handleZakatClicks(action, actBtn, panel)) return;
    if (await handleHostelClicks(action, actBtn, panel)) return;
    await handleOpsClicks(action, actBtn, panel);
  }

  async function switchActiveRole(targetRole) {
    const res = await getApi().post('/api/auth/switch-role', { targetRole });
    if (res && res.ok && res.user) {
      getApi().setSession({ user: res.user, csrfToken: res.csrfToken });
      toast(bi('Role switched to ', 'رول تبدیل: ') + roleLabel(res.user.activeRole), 'success');
      if (typeof getApp().refreshAll === 'function') await getApp().refreshAll();
      else await init();
      return;
    }
    toast((res && res.error) || bi('Role switch denied.', 'رول تبدیلی مسترد۔'), 'error');
    render();
  }

  async function handlePanelChange(event) {
    const t = event.target;
    if (!t) return;
    if (t.id === 'admRoleSwitchSelect') { await switchActiveRole(t.value); return; }
    if (t.id === 'admLibStudentSelect') state.libraryCheckoutStudent = t.value;
    else if (t.id === 'gtStudent') { state.gateForm.studentId = t.value; state.gateForm.otpCode = ''; }
  }

  function bindEvents(panel) {
    panel.addEventListener('click', (e) => handlePanelClick(e, panel));
    panel.addEventListener('change', handlePanelChange);
    panel.addEventListener('submit', async (e) => {
      const form = e.target;
      if (!form || form.tagName !== 'FORM') return;
      e.preventDefault();
      if (await handleStudentsAndZakatForms(form, panel)) return;
      await handleHostelAndOpsForms(form);
    });
  }

  /* ------------------ RENDER & PUBLIC LIFECYCLE ------------------ */

  function render() {
    const panel = getPanel();
    const tabs = getTabs();
    if (!panel || !tabs) return;
    const user = currentUser();
    const ctx = buildCtx(user);
    if (!canAccessAdminPortal(user)) { state.lastLoadedRole = ''; renderHtml(panel, tabs.renderAuthGate(ctx)); return; }

    let bodyHtml = '';
    if (state.activeSubtab === 'adm_kpi') bodyHtml = tabs.renderKpiSubtab(ctx);
    else if (state.activeSubtab === 'adm_students') bodyHtml = tabs.renderStudentsSubtab(ctx);
    else if (state.activeSubtab === 'adm_zakat') bodyHtml = tabs.renderZakatSubtab(ctx);
    else if (state.activeSubtab === 'adm_hostel') bodyHtml = tabs.renderHostelSubtab(ctx);
    else if (state.activeSubtab === 'adm_ops') bodyHtml = tabs.renderOpsSubtab(ctx);
    renderHtml(panel, tabs.renderAdminHeader(ctx) + bodyHtml);
  }

  async function init() {
    const panel = getPanel();
    if (!panel) return;
    if (!state.initialized) { bindEvents(panel); state.initialized = true; }
    const user = currentUser();
    syncRoleContext(user);
    render();
    if (canAccessAdminPortal(user)) { await loadActiveSubtabData(); render(); }
  }

  async function openStudentDrawer(studentId) {
    if (!canAccessAdminPortal(currentUser())) return;
    state.activeSubtab = 'adm_students';
    state.selectedStudentId = studentId || '';
    await loadActiveSubtabData();
    render();
    const drawer = getPanel() && getPanel().querySelector('#admStudent360Drawer');
    if (drawer) drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  global.MQWS_PORTAL_ADMIN = { init, render, openStudentDrawer };
})(typeof window !== 'undefined' ? window : globalThis);
