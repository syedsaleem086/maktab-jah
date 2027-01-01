/* Madrasa Markazul Quran Was Sunnah - Portal 2: Shura & Admin Command (5-Tab Executive Workspace) */
(function initMQWSPortalAdmin(global) {
  'use strict';

  const ADMIN_PORTAL_ROLES = new Set([
    'shariah_lead',
    'finance_admin',
    'campus_needs_lead',
    'advisory',
    'caretaker',
    'watchman_24x7',
    'medical_duty_ustad'
  ]);

  const ADMIN_STRICT_ROLES = new Set([
    'shariah_lead',
    'finance_admin',
    'campus_needs_lead',
    'advisory'
  ]);

  const LEADERSHIP_FINANCE_ROLES = new Set(['shariah_lead', 'finance_admin']);

  const SUBTABS = [
    { id: 'adm_kpi', en: '1. Shura Command KPIs', ur: '1. شوریٰ کمانڈ ڈیش بورڈ' },
    { id: 'adm_students', en: '2. Students, Alumni & Admissions', ur: '2. طلبہ، فضلاء اور داخلے' },
    { id: 'adm_zakat', en: '3. Hanafi Zakat Firewall & Treasury', ur: '3. حنفی زکوٰۃ فائر وال اور خزانہ' },
    { id: 'adm_hostel', en: '4. Darul Iqamah, Matbakh & Gate', ur: '4. دارالاقامہ، مطبخ اور گیٹ' },
    { id: 'adm_ops', en: '5. Timetable, Exams, Library & Ops', ur: '5. ٹائم ٹیبل، امتحانات، کتب خانہ' }
  ];

  const ROLE_LABELS = {
    shariah_lead: 'Shariah & Academic Lead (Mohtamim)',
    finance_admin: 'Finance & Admin Lead',
    campus_needs_lead: 'Campus Needs & Residential Lead',
    advisory: 'Shura Advisory',
    ustad_hifz: 'Ustad-e-Hifz',
    ustad_nazirah_tajweed: 'Ustad Nazirah / Tajweed',
    ustad_nios: 'N.I.O.S. Teacher (1-10)',
    senior_reviewing_ustad: 'Senior Reviewing Ustad',
    medical_duty_ustad: 'Medical-Duty Ustad',
    caretaker: 'Darul Iqamah Caretaker',
    watchman_24x7: '24/7 Main Gate Watchman',
    parent: 'Parent / Wali'
  };

  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const PHASE2_META = [
    { key: 'alimiyyat_8yr', en: '8-Year Alimiyyat (Dars-e-Nizami)', ur: '8 سالہ عالمیت (درسِ نظامی)' },
    { key: 'ifta_course', en: 'Takhassus fil-Ifta (Fatwa Course)', ur: 'تخصص فی الافتاء کورس' },
    { key: 'computer_lab', en: 'Campus Computer & Coding Lab', ur: 'کیمپس کمپیوٹر لیب' },
    { key: 'science_lab', en: 'N.I.O.S. Practical Science Lab', ur: 'این آئی او ایس سائنس لیب' },
    { key: 'banaat_wing', en: 'Dedicated Banaat (Girls) Purdah Wing', ur: 'مخصوص شعبہ بنات (پردہ ونگ)' }
  ];

  const state = {
    initialized: false,
    activeSubtab: 'adm_kpi',
    lastLoadedRole: '',
    dashboard: null,
    dashboardError: '',
    studentsData: null,
    studentsFilter: { status: 'active', track: 'all', q: '' },
    showAddStudent: false,
    zakatData: null,
    zakatError: '',
    zakatForm: {
      beneficiaryStudentId: 'stu-h04',
      expenseCategory: 'mustahiq_student_welfare',
      amountInr: '5000',
      deedNo: 'TMLK-1447-201',
      tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-1447-201.pdf',
      notes: 'Monthly Mustahiq boarding & N.I.O.S. Tamleek scholarship'
    },
    zakatVerdict: null,
    officeReceiptResult: null,
    hostelData: null,
    hostelError: '',
    gateForm: {
      studentId: 'stu-h03',
      otpCode: '482916',
      cctvCamRef: 'CCTV-CAM-01'
    },
    gateFeedback: null,
    musterResult: null,
    opsData: null,
    opsError: '',
    timetableClashError: '',
    timetableForm: {
      roomCode: 'HALL-HIFZ',
      ustadId: 'usr-maulana-zubair',
      subjectLabel: 'Extra Hifz Revision Halqah',
      subjectLabelUr: 'اضافی حفظ دہرائی حلقہ',
      weekdayNum: '1',
      startTime: '06:00',
      endTime: '07:00'
    },
    examResult: null,
    rolloverResult: null,
    sanadResult: null,
    libraryCheckoutStudent: 'stu-h01',
    muafiError: ''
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

  function fmtMinor(paise) {
    return getI18n().fmtInr(Number(paise) || 0);
  }

  function fmtRupees(inr) {
    return getI18n().fmtInr(Math.round((Number(inr) || 0) * 100));
  }

  function fmtMinToClock(mins) {
    const m = Number(mins);
    if (!Number.isFinite(m)) return '-';
    const hh = Math.floor(m / 60);
    const mm = m % 60;
    const suffix = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' ' + suffix;
  }

  function roleLabel(code) {
    return ROLE_LABELS[code] || String(code || 'Guest');
  }

  function currentUser() {
    return getApi() ? getApi().user : null;
  }

  function canAccessAdminPortal(user) {
    return Boolean(user && ADMIN_PORTAL_ROLES.has(user.activeRole));
  }

  function isAdminStrict(user) {
    return Boolean(user && ADMIN_STRICT_ROLES.has(user.activeRole));
  }

  function isLeadershipFinance(user) {
    return Boolean(user && LEADERSHIP_FINANCE_ROLES.has(user.activeRole));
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

  function getPanel() {
    return document.getElementById('panel-admin');
  }

  function trackBadge(track) {
    const t = String(track || '').toLowerCase();
    if (t === 'hifz') return '<span class="badge badge-em">Hifz</span>';
    if (t === 'nazirah_qaida') return '<span class="badge badge-gold">Nazirah / Qaida</span>';
    if (t === 'tajweed') return '<span class="badge badge-blue">Tajweed</span>';
    if (t === 'alumni_archive') return '<span class="badge">Alumni</span>';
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

  /* ------------------ DATA LOADERS ------------------ */

  async function loadDashboard() {
    state.dashboardError = '';
    const res = await getApi().get('/api/admin/dashboard', { cacheKey: 'admin_dashboard' });
    if (res && res.ok) {
      state.dashboard = res;
    } else {
      state.dashboardError = (res && res.error) || 'Could not load dashboard metrics.';
    }
  }

  async function loadStudents() {
    const f = state.studentsFilter;
    const qs =
      'status=' + encodeURIComponent(f.status) +
      '&track=' + encodeURIComponent(f.track) +
      (f.q ? '&q=' + encodeURIComponent(f.q) : '');
    const res = await getApi().get('/api/admin/students?' + qs, { cacheKey: 'admin_students_' + f.status + '_' + f.track });
    if (res && res.ok) {
      state.studentsData = res;
    }
  }

  async function loadZakat() {
    state.zakatError = '';
    const user = currentUser();
    if (!isAdminStrict(user)) {
      state.zakatData = null;
      state.zakatError = 'Hanafi Zakat Firewall & Treasury ledgers require Shariah Lead, Finance Admin, Campus Needs Lead, or Shura Advisory role.';
      return;
    }
    const res = await getApi().get('/api/admin/zakat', { cacheKey: 'admin_zakat' });
    if (res && res.ok) {
      state.zakatData = res;
    } else {
      state.zakatError = (res && res.error) || 'Could not load Zakat & Treasury ledgers.';
    }
  }

  async function loadHostel() {
    state.hostelError = '';
    const res = await getApi().get('/api/admin/hostel', { cacheKey: 'admin_hostel' });
    if (res && res.ok) {
      state.hostelData = res;
      const onLeave = (res.rooms || []).find((r) => r.active_otp_code || r.presence_state === 'approved_home_leave_otp');
      if (onLeave && !state.gateForm.studentId) {
        state.gateForm.studentId = onLeave.student_id;
        state.gateForm.otpCode = onLeave.active_otp_code || '';
      }
    } else {
      state.hostelError = (res && res.error) || 'Could not load Darul Iqamah & Matbakh data.';
    }
  }

  async function loadOps() {
    state.opsError = '';
    const user = currentUser();
    if (!isAdminStrict(user)) {
      state.opsData = null;
      state.opsError = 'Timetable, Exams, Kutub Khana, Confidential Fee Muafi, and 10 Shawwal Rollover require Shura / Admin role.';
      return;
    }
    const res = await getApi().get('/api/admin/ops', { cacheKey: 'admin_ops' });
    if (res && res.ok) {
      state.opsData = res;
    } else {
      state.opsError = (res && res.error) || 'Could not load operations data.';
    }
  }

  async function loadActiveSubtabData() {
    const user = currentUser();
    if (!canAccessAdminPortal(user)) return;

    if (state.activeSubtab === 'adm_kpi') {
      await loadDashboard();
    } else if (state.activeSubtab === 'adm_students') {
      await loadStudents();
    } else if (state.activeSubtab === 'adm_zakat') {
      await loadZakat();
    } else if (state.activeSubtab === 'adm_hostel') {
      await loadHostel();
    } else if (state.activeSubtab === 'adm_ops') {
      await Promise.all([loadOps(), state.studentsData ? Promise.resolve() : loadStudents()]);
    }
  }

  /* ------------------ AUTH GATE (WHEN SIGNED OUT OR NON-ADMIN) ------------------ */

  function renderAuthGate(user) {
    const signedInMsg = user
      ? '<div class="no-student-banner">' +
          '<div><strong>' + esc(bi('Current Role:', 'موجودہ رول:')) + '</strong> ' +
          esc(user.fullNameEn || user.staffCode) + ' (' + esc(roleLabel(user.activeRole)) + '). ' +
          esc(bi('Portal 2 requires Shura, Finance, Campus Needs, Caretaker, Medical Ustad, or Watchman access.', 'پورٹل 2 کے لیے شوریٰ، مالیات، ناظم دارالاقامہ یا چوکیدار کا رول درکار ہے۔')) +
          '</div>' +
        '</div>'
      : '';

    return (
      '<div class="card" style="max-width:780px;margin:16px auto;">' +
        '<div class="card-head">' +
          '<div>' +
            '<span class="badge badge-gold">' + esc(bi('Portal 2 - Protected Shura & Campus Operations', 'پورٹل 2 - محفوظ شوریٰ اور کیمپس انتظامیہ')) + '</span>' +
            '<h2 class="card-title" style="margin-top:8px;font-size:21px;">' + esc(bi('Sign In to Shura, Finance & Darul Iqamah Command', 'شوریٰ، مالیات اور دارالاقامہ کمانڈ میں سائن ان کریں')) + '</h2>' +
          '</div>' +
        '</div>' +
        signedInMsg +
        '<p class="help-text" style="margin-bottom:16px;">' + esc(bi(
          'Select a 1-click campus leadership or hostel operations role below, or open the PIN sign-in dialog. Every login and role switch is logged in the immutable Shura audit trail.',
          'ذیل میں کسی بھی کیمپس ذمہ دار رول کا انتخاب کریں یا پن سائن ان کھولیں۔ ہر لاگ ان اور رول تبدیلی شوریٰ آڈٹ لاگ میں محفوظ ہوتی ہے۔'
        )) + '</p>' +
        '<div class="demo-role-grid" style="margin-bottom:16px;">' +
          '<button type="button" class="demo-role-btn" data-adm-demo="STF-001">' +
            '<strong>' + esc(bi('Sign In as Shura / Muhtamim (Mufti Faisal Sahab)', 'شوریٰ / مہتمم (مفتی فیصل صاحب)')) + '</strong>' +
            '<span>STF-001 | Full KPIs, Hanafi Zakat Firewall, Confidential Muafi, Multi-Hat Switcher</span>' +
          '</button>' +
          '<button type="button" class="demo-role-btn" data-adm-demo="STF-002">' +
            '<strong>' + esc(bi('Sign In as Finance Lead (Haji Yusuf Sahab)', 'مالیات و انتظامیہ (حاجی یوسف صاحب)')) + '</strong>' +
            '<span>STF-002 | Bank A/B/C Treasury, Zakat Tamleek Deeds, Safeer Deposits & Muafi</span>' +
          '</button>' +
          '<button type="button" class="demo-role-btn" data-adm-demo="STF-009">' +
            '<strong>' + esc(bi('Sign In as Caretaker (Hafiz Nadeem)', 'ناظم دارالاقامہ (حافظ ندیم)')) + '</strong>' +
            '<span>STF-009 | 34-Bed Darul Iqamah Muster, Laundry, Matbakh & Purdah-Redacted View</span>' +
          '</button>' +
          '<button type="button" class="demo-role-btn" data-adm-demo="STF-010">' +
            '<strong>' + esc(bi('Sign In as 24/7 Watchman (Janab Kareemullah)', '24/7 گیٹ چوکیدار (جناب کریم اللہ)')) + '</strong>' +
            '<span>STF-010 | Main Gate CCTV OTP Verification & Student Safe Return</span>' +
          '</button>' +
        '</div>' +
        '<div class="row">' +
          '<button type="button" class="btn btn-emerald" data-adm-action="open-auth-modal">' +
            esc(bi('Sign In With Staff ID / Phone & PIN', 'اسٹاف آئی ڈی / موبائل اور پن سے سائن ان')) +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------ TOP COMMAND HEADER + SUBTABS ------------------ */

  function renderAdminHeader(user) {
    const allowed = Array.isArray(user.allowedRoles) ? user.allowedRoles : [user.activeRole];
    const roleSwitcherHtml = allowed.length > 1
      ? '<div class="row">' +
          '<label for="admRoleSwitchSelect" class="help-text" style="font-weight:700;">' + esc(bi('Multi-Hat Role Switch:', 'ملٹی رول تبدیلی:')) + '</label>' +
          '<select id="admRoleSwitchSelect" class="select" style="width:auto;min-width:220px;min-height:36px;padding:5px 10px;">' +
            allowed.map((r) => (
              '<option value="' + esc(r) + '"' + (r === user.activeRole ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>'
            )).join('') +
          '</select>' +
        '</div>'
      : '<span class="badge badge-gold">' + esc(roleLabel(user.activeRole)) + '</span>';

    const tabsHtml =
      '<div class="subtabs no-print" role="tablist" aria-label="Admin Portal Sections">' +
      SUBTABS.map((tab) => {
        const active = state.activeSubtab === tab.id;
        return (
          '<button type="button" role="tab" class="subtab-btn' + (active ? ' active' : '') + '"' +
          ' aria-selected="' + (active ? 'true' : 'false') + '"' +
          ' data-adm-subtab="' + esc(tab.id) + '">' +
          esc(bi(tab.en, tab.ur)) +
          '</button>'
        );
      }).join('') +
      '</div>';

    return (
      '<div class="card" style="padding:14px 18px;margin-bottom:14px;border-inline-start:5px solid var(--emerald);">' +
        '<div class="row-between">' +
          '<div>' +
            '<div class="row">' +
              '<strong style="font-size:16px;color:var(--emerald-dark);">' + esc(user.fullNameEn || user.staffCode) + '</strong>' +
              (user.fullNameUr ? '<span class="urdu" lang="ur" style="color:var(--muted);">' + esc(user.fullNameUr) + '</span>' : '') +
              '<span class="badge badge-em">' + esc(roleLabel(user.activeRole)) + '</span>' +
            '</div>' +
            '<div class="help-text">' + esc(bi('Staff Code: ' + (user.staffCode || '-') + ' | Every write & role switch is recorded in Shura audit trail.', 'اسٹاف کوڈ: ' + (user.staffCode || '-') + ' | ہر کارروائی آڈٹ لاگ میں محفوظ ہوتی ہے۔')) + '</div>' +
          '</div>' +
          '<div class="row">' +
            roleSwitcherHtml +
            '<button type="button" class="btn btn-outline btn-sm" data-adm-action="refresh-tab">' + esc(bi('Refresh', 'تازہ کریں')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      tabsHtml
    );
  }

  /* ------------------ SUBTAB 1: SHURA COMMAND DASHBOARD ------------------ */

  function renderKpiSubtab(user) {
    if (state.dashboardError) {
      return '<div class="error-text">' + esc(state.dashboardError) + '</div>';
    }
    const d = state.dashboard;
    if (!d) {
      return '<div class="card loading-state">' + esc(bi('Loading Shura Command Dashboard...', 'شوریٰ کمانڈ ڈیش بورڈ لوڈ ہو رہا ہے...')) + '</div>';
    }

    const att = d.attendance || {};
    const byTrack = att.byTrack || {};
    const tr = d.treasury || {};
    const hs = d.hostel || {};
    const ob = d.outboxStats || {};
    const alerts = Array.isArray(d.alerts) ? d.alerts : [];
    const audit = Array.isArray(d.recentAudit) ? d.recentAudit : [];
    const purdah = Array.isArray(d.purdahPolicies) ? d.purdahPolicies : [];

    const alertsHtml = alerts.length > 0
      ? alerts.map((a) => {
          const badgeClass =
            a.severity_band === 'red_leadership_urgent'
              ? 'badge-red'
              : a.severity_band === 'amber_followup'
                ? 'badge-gold'
                : 'badge-blue';
          return (
            '<div style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-alt);">' +
              '<div class="row-between" style="margin-bottom:4px;">' +
                '<div class="row">' +
                  '<span class="badge ' + badgeClass + '">' + esc(a.severity_band) + '</span>' +
                  '<span class="badge">' + esc(a.alert_category) + '</span>' +
                  (a.cctv_cam_ref ? '<span class="badge badge-em ltr-keep">' + esc(a.cctv_cam_ref) + '</span>' : '') +
                '</div>' +
                '<span class="help-text ltr-keep">' + esc(a.created_at || '') + '</span>' +
              '</div>' +
              '<div style="font-weight:700;font-size:13.5px;">' +
                (a.student_name_en ? esc(a.student_name_en) + ' (' + esc(a.gr_number || '') + ') - ' : '') +
                esc(a.action_note) +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div class="empty-state">' + esc(bi('No active unresolved safeguarding or EWS alerts.', 'کوئی فعال الرٹ موجود نہیں۔')) + '</div>';

    const auditRows = audit.length > 0
      ? audit.map((r) => (
          '<tr>' +
            '<td class="ltr-keep" style="font-size:12px;">' + esc(r.created_at) + '</td>' +
            '<td><strong>' + esc(r.actor_name_en || 'Public / System') + '</strong><br /><span class="help-text">' + esc(r.actor_role) + '</span></td>' +
            '<td><span class="badge badge-em">' + esc(r.action_code) + '</span></td>' +
            '<td class="ltr-keep" style="font-size:12.5px;"><code>' + esc(r.target_entity || '-') + '</code></td>' +
          '</tr>'
        )).join('')
      : '<tr><td colspan="4" class="empty-state">No audit records yet.</td></tr>';

    const purdahRows = purdah.length > 0
      ? purdah.map((p) => (
          '<tr>' +
            '<td><strong>' + esc(p.viewer_role) + '</strong></td>' +
            '<td><span class="badge">' + esc(p.viewer_wing) + '</span></td>' +
            '<td class="ltr-keep"><code>' + esc(p.target_table) + '</code></td>' +
            '<td class="ltr-keep" style="font-size:12px;">' + esc((p.maskedColumns || []).join(', ')) + '</td>' +
            '<td>' + (p.allow_switch_role ? '<span class="badge badge-em">Yes</span>' : '<span class="badge badge-red">No</span>') + '</td>' +
          '</tr>'
        )).join('')
      : '<tr><td colspan="5" class="empty-state">No Purdah policy rows configured.</td></tr>';

    return (
      '<div class="kpi-grid">' +
        '<div class="kpi-card">' +
          '<div class="kpi-lbl">' + esc(bi('Daily Campus Attendance (' + (d.todayIso || '') + ')', 'روزانہ کیمپس حاضری')) + '</div>' +
          '<div class="kpi-val">' + esc(att.present || 0) + ' / ' + esc(att.totalActive || 34) + '</div>' +
          '<div class="kpi-sub">' + esc(
            'Hifz ' + (byTrack.hifz || 0) + ' | Nazirah ' + (byTrack.nazirah_qaida || 0) + ' | Tajweed ' + (byTrack.tajweed || 0) +
            ' (Leave ' + (att.leave || 0) + ', Clinic ' + (att.clinic || 0) + ')'
          ) + '</div>' +
        '</div>' +

        '<div class="kpi-card gold">' +
          '<div class="kpi-lbl">' + esc(bi('Segregated Shariah Treasury', 'الگ شرعی خزانہ (A / B / C)')) + '</div>' +
          '<div class="kpi-val">' + esc(fmtMinor(tr.zakatBalanceMinor)) + ' <span style="font-size:12px;font-weight:700;color:var(--muted);">Bank A</span></div>' +
          '<div class="kpi-sub">' +
            'Lillah B: <strong>' + esc(fmtMinor(tr.lillahBalanceMinor)) + '</strong> | Waqf C: <strong>' + esc(fmtMinor(tr.waqfBalanceMinor)) + '</strong>' +
          '</div>' +
        '</div>' +

        '<div class="kpi-card blue">' +
          '<div class="kpi-lbl">' + esc(bi('Darul Iqamah Live Occupancy', 'دارالاقامہ لائیو حاضری')) + '</div>' +
          '<div class="kpi-val">' + esc(hs.inHostel || 0) + ' / ' + esc(hs.totalBeds || 34) + '</div>' +
          '<div class="kpi-sub">' +
            'Leave: ' + esc(hs.onLeave || 0) + ' | Clinic: ' + esc(hs.clinicTrip || 0) + ' | Overdue: ' + esc(hs.overdue || 0) + ' | Laundry: ' + esc(hs.laundryPending || 0) +
          '</div>' +
        '</div>' +

        '<div class="kpi-card">' +
          '<div class="kpi-lbl">' + esc(bi('Admissions, Muafi & WhatsApp', 'داخلے، معافی اور واٹس ایپ')) + '</div>' +
          '<div class="kpi-val">' + esc(d.admissionsPendingCount || 0) + ' <span style="font-size:12px;color:var(--muted);">Waitlist</span></div>' +
          '<div class="kpi-sub">' +
            'WA Delivered: ' + esc(ob.delivered || 0) + ' | Queued: ' + esc(ob.queuedOffline || 0) +
            (isLeadershipFinance(user) && d.muafiPendingCount !== null
              ? ' | <strong>Muafi Pending: ' + esc(d.muafiPendingCount) + '</strong>'
              : ' | Muafi: Purdah Locked') +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">' + esc(bi('Active Safeguarding & EWS Alerts', 'فعال حفاظتی اور تعلیمی الرٹس')) + '</h3>' +
            '<span class="badge badge-gold">' + esc(alerts.length) + ' ' + esc(bi('Active', 'فعال')) + '</span>' +
          '</div>' +
          '<div class="stack">' + alertsHtml + '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">' + esc(bi('Recent Immutable Shura Audit Trail', 'حالیہ شوریٰ آڈٹ لاگ')) + '</h3>' +
            '<span class="badge badge-em ltr-keep">' + esc(d.hijriDate || '') + '</span>' +
          '</div>' +
          '<div class="table-wrap">' +
            '<table class="data-table">' +
              '<thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>' +
              '<tbody>' + auditRows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h3 class="card-title">' + esc(bi('Purdah Column-Masking & Role Policy Matrix', 'پردہ کالم ماسکنگ اور رول پالیسی')) + '</h3>' +
            '<p class="help-text" style="margin:3px 0 0;">' + esc(bi(
              'Server-side column redaction prevents maternal contact numbers, home addresses, and confidential Muafi hardship notes from ever leaving D1 for unauthorized roles.',
              'سرور کی سطح پر پردہ ماسکنگ غیر مجاز رولز سے والدہ کے نمبر، گھر کا پتہ اور فیس معافی کی تفصیلات مخفی رکھتی ہے۔'
            )) + '</p>' +
          '</div>' +
          '<span class="badge badge-em">Server-Side Enforced</span>' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Viewer Role</th><th>Wing</th><th>Target Table</th><th>Masked Columns</th><th>Role Switch</th></tr></thead>' +
            '<tbody>' + purdahRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 2: STUDENTS, ALUMNI & ADMISSIONS ------------------ */

  function renderStudentsSubtab(user) {
    const data = state.studentsData;
    const f = state.studentsFilter;
    const counts = (data && data.counts) || { active: 34, hifz: 14, nazirah_qaida: 13, tajweed: 7, alumni: 5 };
    const students = (data && data.students) || [];
    const waitlist = (data && data.admissionsWaitlist) || [];
    const canEdit = isAdminStrict(user);
    const canSeeSayyid = isLeadershipFinance(user);

    const filterBtns = [
      { id: 'all_active', status: 'active', track: 'all', label: bi('All Active (' + counts.active + ')', 'تمام فعال (' + counts.active + ')') },
      { id: 'hifz', status: 'active', track: 'hifz', label: bi('Hifz (' + counts.hifz + ')', 'حفظ (' + counts.hifz + ')') },
      { id: 'nazirah', status: 'active', track: 'nazirah_qaida', label: bi('Nazirah / Qaida (' + counts.nazirah_qaida + ')', 'ناظرہ / قاعدہ (' + counts.nazirah_qaida + ')') },
      { id: 'tajweed', status: 'active', track: 'tajweed', label: bi('Tajweed (' + counts.tajweed + ')', 'تجوید (' + counts.tajweed + ')') },
      { id: 'alumni', status: 'alumni', track: 'all', label: bi('Alumni Archive (' + counts.alumni + ' / ~50)', 'فضلاء آرکائیو (' + counts.alumni + ')') }
    ];

    const addFormHtml = state.showAddStudent && canEdit
      ? '<div class="card" style="border:2px solid var(--emerald);background:var(--emerald-soft);">' +
          '<div class="card-head">' +
            '<h3 class="card-title">' + esc(bi('Enroll New Residential Student (Direct + Hostel Bed)', 'نئے اقامتی طالب علم کا براہِ راست داخلہ')) + '</h3>' +
            '<button type="button" class="btn btn-outline btn-sm" data-adm-action="toggle-add-student">' + esc(bi('Close', 'بند کریں')) + '</button>' +
          '</div>' +
          '<form id="admEnrollStudentForm" class="form-grid">' +
            '<div class="field"><label class="field-label">Full Name (EN) *</label><input type="text" name="fullNameEn" class="input" required minlength="2" placeholder="e.g. Muhammad Talha" /></div>' +
            '<div class="field"><label class="field-label">Full Name (Urdu)</label><input type="text" name="fullNameUr" class="input urdu" dir="rtl" placeholder="محمد طلحہ" /></div>' +
            '<div class="field"><label class="field-label">Date of Birth *</label><input type="date" name="dob" class="input ltr-keep" required value="2014-05-01" /></div>' +
            '<div class="field"><label class="field-label">Track *</label>' +
              '<select name="programTrack" class="select">' +
                '<option value="hifz">Hifz-ul-Quran</option>' +
                '<option value="nazirah_qaida">Nazirah & Noorani Qaida</option>' +
                '<option value="tajweed">Tajweed</option>' +
              '</select>' +
            '</div>' +
            '<div class="field"><label class="field-label">N.I.O.S. Class (1-10)</label><input type="number" name="niosClass" class="input ltr-keep" min="1" max="10" value="6" /></div>' +
            '<div class="field"><label class="field-label">Room Code (Darul Iqamah)</label>' +
              '<select name="roomCode" class="select"><option value="R01">Room R01</option><option value="R02">Room R02</option><option value="R03">Room R03</option><option value="R04">Room R04</option></select>' +
            '</div>' +
            '<div class="field"><label class="field-label">Wali / Father Name</label><input type="text" name="waliName" class="input" placeholder="Father / Guardian Name" /></div>' +
            '<div class="field"><label class="field-label">Wali WhatsApp (+91...)</label><input type="tel" name="waliWhatsapp" class="input ltr-keep" placeholder="+919845001122" /></div>' +
            '<div class="field"><label class="field-label">Allergy Notes</label><input type="text" name="allergyNotes" class="input" value="None" /></div>' +
            (canSeeSayyid
              ? '<div class="field"><label class="field-label">Hanafi Zakat Protection</label><label class="row" style="margin-top:8px;"><input type="checkbox" name="isSayyidHashimi" /> <span>Sayyid / Banu Hashim (Block Zakat)</span></label></div>'
              : '') +
            '<div class="form-actions">' +
              '<button type="submit" class="btn btn-emerald">' + esc(bi('Enroll Student & Assign Hostel Bed', 'طالب علم داخل کریں')) + '</button>' +
            '</div>' +
          '</form>' +
        '</div>'
      : '';

    const studentRows = students.length > 0
      ? students.map((s) => {
          const hasAllergy = s.allergy_notes && String(s.allergy_notes).trim().toLowerCase() !== 'none';
          const sayyidFlag = Number(s.is_sayyid_hashimi) === 1;
          return (
            '<tr>' +
              '<td class="ltr-keep"><code>' + esc(s.gr_number) + '</code></td>' +
              '<td>' +
                '<strong>' + esc(s.full_name_en) + '</strong>' +
                (s.full_name_ur ? '<div class="urdu" lang="ur" style="font-size:14.5px;color:var(--muted);">' + esc(s.full_name_ur) + '</div>' : '') +
                (canSeeSayyid && sayyidFlag ? '<span class="badge badge-red" style="margin-top:3px;">Sayyid / Banu Hashim (No Zakat)</span>' : '') +
              '</td>' +
              '<td>' + trackBadge(s.program_track) + '</td>' +
              '<td>Class ' + esc(s.nios_class) + '</td>' +
              '<td>Para ' + esc(s.current_para) + ' (' + esc(s.memorized_paras || 0) + ' done)<br /><span class="help-text">' + esc(s.current_surah || '-') + '</span></td>' +
              '<td class="ltr-keep"><code>' + esc(s.nfc_qr_uid || '-') + '</code><br /><span class="help-text">' + esc(s.room_code ? (s.room_code + ' / ' + (s.bed_code || '')) : (s.graduation_year ? 'Grad ' + s.graduation_year : '-')) + '</span></td>' +
              '<td>' + (hasAllergy ? '<span class="badge badge-red">Allergy: ' + esc(s.allergy_notes) + '</span>' : '<span class="help-text">None</span>') + '</td>' +
            '</tr>'
          );
        }).join('')
      : '<tr><td colspan="7" class="empty-state">' + esc(data ? 'No students match this filter.' : 'Loading student roster...') + '</td></tr>';

    const waitlistRows = waitlist.length > 0
      ? waitlist.map((w) => {
          const isEnrolled = w.stage_status === 'enrolled';
          return (
            '<tr>' +
              '<td><strong>' + esc(w.applicant_name_en) + '</strong>' +
                (w.applicant_name_ur ? '<div class="urdu" lang="ur" style="font-size:14px;color:var(--muted);">' + esc(w.applicant_name_ur) + '</div>' : '') +
              '</td>' +
              '<td>' + trackBadge(w.program_track) + '<br /><span class="help-text">NIOS Class ' + esc(w.nios_target_class) + '</span></td>' +
              '<td>' + esc(w.wali_name) + (w.wali_whatsapp_e164 ? '<div class="help-text ltr-keep">' + esc(w.wali_whatsapp_e164) + '</div>' : '') + '</td>' +
              '<td><span class="badge ' + (isEnrolled ? 'badge-em' : 'badge-gold') + '">' + esc(w.stage_status) + '</span>' +
                (w.entrance_score != null ? '<div class="help-text">Score: ' + esc(w.entrance_score) + '/100</div>' : '') +
              '</td>' +
              '<td style="max-width:240px;font-size:12.5px;">' + esc(w.notes || '-') + '</td>' +
              '<td>' +
                (canEdit && !isEnrolled
                  ? '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="approve-admission" data-admission-id="' + esc(w.id) + '">' +
                      esc(bi('Approve & Enroll', 'منظور و داخلہ')) +
                    '</button>'
                  : '<span class="help-text">' + esc(isEnrolled ? 'Enrolled' : 'View Only') + '</span>') +
              '</td>' +
            '</tr>'
          );
        }).join('')
      : '<tr><td colspan="6" class="empty-state">No admissions applications in waitlist.</td></tr>';

    return (
      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('Residential Students (34 Active) & Alumni Archive (~50)', 'اقامتی طلبہ (34 فعال) اور فضلاء آرکائیو')) + '</h2>' +
            '<p class="help-text" style="margin:3px 0 0;">' + esc(bi(
              'Sayyid/Banu Hashim Zakat-protection badges are strictly restricted to Shariah Lead & Finance Admin.',
              'سادات / بنو ہاشم زکوٰۃ تحفظ بیج صرف شوریٰ اور مالیات ذمہ داران کو نظر آتا ہے۔'
            )) + '</p>' +
          '</div>' +
          (canEdit
            ? '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="toggle-add-student">' +
                esc(state.showAddStudent ? bi('Hide Add Form', 'فارم بند کریں') : bi('+ Add Student', '+ نیا طالب علم')) +
              '</button>'
            : '') +
        '</div>' +

        '<div class="row-between" style="margin-bottom:14px;">' +
          '<div class="row">' +
            filterBtns.map((b) => {
              const isAct = f.status === b.status && f.track === b.track;
              return (
                '<button type="button" class="btn btn-sm ' + (isAct ? 'btn-emerald' : 'btn-outline') + '"' +
                ' data-adm-action="filter-students" data-status="' + esc(b.status) + '" data-track="' + esc(b.track) + '">' +
                esc(b.label) +
                '</button>'
              );
            }).join('') +
          '</div>' +
          '<form id="admStudentSearchForm" class="row">' +
            '<input type="search" id="admStudentSearchInput" name="q" class="input" style="min-width:210px;min-height:36px;" value="' + esc(f.q) + '" placeholder="Search GR, Name, Surah, Room..." />' +
            '<button type="submit" class="btn btn-outline btn-sm">' + esc(bi('Search', 'تلاش')) + '</button>' +
          '</form>' +
        '</div>' +

        addFormHtml +

        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr>' +
              '<th>GR No.</th><th>Student (EN / UR)</th><th>Track</th><th>N.I.O.S.</th><th>Para / Surah</th><th>QR UID / Room</th><th>Allergy Watch</th>' +
            '</tr></thead>' +
            '<tbody>' + studentRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<h3 class="card-title">' + esc(bi('10 Shawwal Admissions Waitlist & 1-Tap Enrollment', '10 شوال داخلہ ویٹ لسٹ اور منظوری')) + '</h3>' +
          '<span class="badge badge-gold">' + esc(waitlist.length) + ' Applications</span>' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Applicant</th><th>Track / NIOS</th><th>Father / Wali</th><th>Stage</th><th>Notes</th><th>Action</th></tr></thead>' +
            '<tbody>' + waitlistRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 3: HANAFI ZAKAT FIREWALL & TREASURY ------------------ */

  function renderZakatSubtab(user) {
    if (state.zakatError) {
      return '<div class="shariah-banner block"><div><strong>' + esc(bi('Access / Policy Notice:', 'رسائی اطلاع:')) + '</strong> ' + esc(state.zakatError) + '</div></div>';
    }
    const z = state.zakatData;
    if (!z) {
      return '<div class="card loading-state">' + esc(bi('Loading Hanafi Zakat Firewall & Segregated Treasury...', 'حنفی زکوٰۃ فائر وال اور خزانہ لوڈ ہو رہا ہے...')) + '</div>';
    }

    const bal = z.balances || {};
    const students = Array.isArray(z.students) ? z.students : [];
    const zakatLedger = Array.isArray(z.zakatLedger) ? z.zakatLedger : [];
    const lillahLedger = Array.isArray(z.lillahLedger) ? z.lillahLedger : [];
    const safeer = Array.isArray(z.safeerCollections) ? z.safeerCollections : [];
    const zf = state.zakatForm;
    const canDisburse = isLeadershipFinance(user);

    const verdict = state.zakatVerdict;
    let verdictBannerHtml = '';
    if (verdict) {
      if (verdict.allowed) {
        verdictBannerHtml = (
          '<div class="shariah-banner allow" role="status">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">' + esc(verdict.title) + '</div>' +
              '<div>' + esc(verdict.reasonEn) + '</div>' +
              (verdict.reasonUr ? '<div class="urdu" lang="ur" style="margin-top:5px;font-weight:400;">' + esc(verdict.reasonUr) + '</div>' : '') +
            '</div>' +
          '</div>'
        );
      } else {
        verdictBannerHtml = (
          '<div class="shariah-banner block" role="alert">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">' + esc(verdict.title) + '</div>' +
              '<div>' + esc(verdict.reasonEn) + '</div>' +
              (verdict.reasonUr ? '<div class="urdu" lang="ur" style="margin-top:5px;font-weight:400;">' + esc(verdict.reasonUr) + '</div>' : '') +
              (verdict.recommendedBucket ? '<div style="margin-top:6px;"><span class="badge badge-gold">Recommended Shariah Route: ' + esc(verdict.recommendedBucket) + '</span></div>' : '') +
            '</div>' +
          '</div>'
        );
      }
    }

    const studentOptions = students.map((s) => {
      const isSayyid = Number(s.is_sayyid_hashimi) === 1;
      const label = s.gr_number + ' - ' + s.full_name_en + (isSayyid ? ' [SAYYID / BANU HASHIM - BLOCKED]' : ' [Non-Sayyid Eligible]');
      return '<option value="' + esc(s.id) + '"' + (zf.beneficiaryStudentId === s.id ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');

    const safeerRows = safeer.length > 0
      ? safeer.map((c) => (
          '<tr>' +
            '<td class="ltr-keep"><code>' + esc(c.receipt_no) + '</code></td>' +
            '<td><strong>' + esc(c.donor_name) + '</strong><br /><span class="help-text ltr-keep">' + esc(c.donor_phone_e164) + '</span></td>' +
            '<td><span class="badge badge-gold">' + esc(c.fund_type) + '</span></td>' +
            '<td class="num"><strong>' + esc(fmtMinor(c.amount_minor)) + '</strong></td>' +
            '<td style="font-size:12px;">' + esc(c.gps_city_stamp || '-') + '</td>' +
            '<td><span class="badge ' + (c.deposited_status === 'verified_at_treasury' ? 'badge-em' : 'badge-gold') + '">' + esc(c.deposited_status) + '</span></td>' +
            '<td>' +
              (c.deposited_status !== 'verified_at_treasury'
                ? '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="verify-safeer" data-collection-id="' + esc(c.id) + '">' +
                    esc(bi('Verify Treasury Deposit', 'خزانہ تصدیق')) +
                  '</button>'
                : '<span class="help-text">' + esc(c.verified_by_name_en || 'Verified') + '</span>') +
            '</td>' +
          '</tr>'
        )).join('')
      : '<tr><td colspan="7" class="empty-state">No office/Safeer receipts recorded.</td></tr>';

    const zakatRows = zakatLedger.map((r) => (
      '<tr>' +
        '<td class="ltr-keep"><code>' + esc(r.receipt_no || r.deed_no || r.id) + '</code></td>' +
        '<td><span class="badge ' + (r.entry_direction === 'tamleek_disbursement' ? 'badge-gold' : 'badge-em') + '">' + esc(r.entry_direction) + '</span></td>' +
        '<td>' + esc(r.student_name_en || r.donor_label || '-') + '</td>' +
        '<td>' + esc(r.expense_category) + '</td>' +
        '<td class="num"><strong>' + esc(fmtMinor(r.amount_minor)) + '</strong></td>' +
        '<td class="ltr-keep" style="font-size:12px;">' + esc(r.deed_no || '-') + '</td>' +
        '<td style="font-size:12.5px;">' + esc(r.approver_name_en || '-') + '</td>' +
      '</tr>'
    )).join('');

    const lillahRows = lillahLedger.map((r) => (
      '<tr>' +
        '<td class="ltr-keep"><code>' + esc(r.receipt_no) + '</code></td>' +
        '<td><span class="badge ' + (r.bank_bucket === 'BANK_C_WAQF' ? 'badge-blue' : 'badge-gold') + '">' + esc(r.bank_bucket) + '</span></td>' +
        '<td>' + esc(r.fund_bucket) + (r.need_title_en ? '<div class="help-text">' + esc(r.need_title_en) + '</div>' : '') + '</td>' +
        '<td>' + esc(r.donor_name) + '</td>' +
        '<td class="num"><strong>' + esc(fmtMinor(r.amount_minor)) + '</strong></td>' +
        '<td class="ltr-keep" style="font-size:12px;">' + esc(r.bank_utr_ref || '-') + '</td>' +
      '</tr>'
    )).join('');

    return (
      '<div class="kpi-grid">' +
        '<div class="kpi-card">' +
          '<div class="kpi-lbl">Bank A - Zakat Pool Balance</div>' +
          '<div class="kpi-val">' + esc(fmtMinor(bal.zakatBalanceMinor)) + '</div>' +
          '<div class="kpi-sub">In: ' + esc(fmtMinor(bal.zakatReceiptsMinor)) + ' | Tamleek Out: ' + esc(fmtMinor(bal.zakatDisbursedMinor)) + '</div>' +
        '</div>' +
        '<div class="kpi-card gold">' +
          '<div class="kpi-lbl">Bank B - Lillah & Matbakh</div>' +
          '<div class="kpi-val">' + esc(fmtMinor(bal.lillahMinor)) + '</div>' +
          '<div class="kpi-sub">Utilities, teacher honorarium, 3 meals, fruit, equipment</div>' +
        '</div>' +
        '<div class="kpi-card blue">' +
          '<div class="kpi-lbl">Bank C - Waqf Endowment</div>' +
          '<div class="kpi-val">' + esc(fmtMinor(bal.waqfMinor)) + '</div>' +
          '<div class="kpi-sub">Permanent facilities & Phase 2 Computer/Science labs</div>' +
        '</div>' +
      '</div>' +

      '<div class="card" style="border:2px solid var(--emerald);">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('LIVE Hanafi Zakat Tamleek Disbursement & SQLite Trigger Firewall', 'لائیو حنفی زکوٰۃ تملیک اور SQLite شرعی فائر وال')) + '</h2>' +
            '<p class="help-text" style="margin:3px 0 0;">' + esc(bi(
              'Protected by immutable SQLite BEFORE INSERT triggers: blocks Sayyid/Banu Hashim recipients, blocks salaries/construction/projector/electricity, and mandates signed Tamleek ownership proof.',
              'ڈیٹابیس SQLite ٹرگرز کے ذریعے محفوظ: سادات، تنخواہ، تعمیر، پروجیکٹر، بجلی اور بغیر تملیک ادائیگی کو خودکار روک دیتا ہے۔'
            )) + '</p>' +
          '</div>' +
          '<span class="badge badge-red">D1 Trigger Enforced</span>' +
        '</div>' +

        '<div class="row" style="margin-bottom:14px;">' +
          '<span class="help-text">' + esc(bi('Quick Firewall Test Presets:', 'فوری فائر وال ٹیسٹ نمونے:')) + '</span>' +
          '<button type="button" class="btn btn-outline btn-sm" data-adm-action="zakat-preset" data-preset="sayyid">Test Sayyid Block (Syed Hamza)</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-adm-action="zakat-preset" data-preset="salary">Test Non-Tamleek Block (Salary)</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-adm-action="zakat-preset" data-preset="valid">Test Valid Tamleek (Abdullah Siddiqui)</button>' +
        '</div>' +

        verdictBannerHtml +

        '<form id="admZakatForm" class="form-grid">' +
          '<div class="field">' +
            '<label for="zkStudent" class="field-label">Beneficiary Student *</label>' +
            '<select id="zkStudent" name="beneficiaryStudentId" class="select">' + studentOptions + '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="zkCategory" class="field-label">Expense Category *</label>' +
            '<select id="zkCategory" name="expenseCategory" class="select">' +
              '<option value="mustahiq_student_welfare"' + (zf.expenseCategory === 'mustahiq_student_welfare' ? ' selected' : '') + '>mustahiq_student_welfare (Valid Tamleek)</option>' +
              '<option value="salary"' + (zf.expenseCategory === 'salary' ? ' selected' : '') + '>salary (BLOCKED by Hanafi Trigger)</option>' +
              '<option value="construction"' + (zf.expenseCategory === 'construction' ? ' selected' : '') + '>construction (BLOCKED by Hanafi Trigger)</option>' +
              '<option value="projector"' + (zf.expenseCategory === 'projector' ? ' selected' : '') + '>projector (BLOCKED by Hanafi Trigger)</option>' +
              '<option value="electricity"' + (zf.expenseCategory === 'electricity' ? ' selected' : '') + '>electricity (BLOCKED by Hanafi Trigger)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="zkAmount" class="field-label">Amount (INR) *</label>' +
            '<input type="number" id="zkAmount" name="amountInr" class="input ltr-keep" min="1" required value="' + esc(zf.amountInr) + '" />' +
          '</div>' +
          '<div class="field">' +
            '<label for="zkDeed" class="field-label">Tamleek Deed No.</label>' +
            '<input type="text" id="zkDeed" name="deedNo" class="input ltr-keep" value="' + esc(zf.deedNo) + '" />' +
          '</div>' +
          '<div class="field field-full">' +
            '<label for="zkUrl" class="field-label">Signed Tamleek Ownership Proof URL (Leave blank to test NO_TAMLEEK block)</label>' +
            '<input type="text" id="zkUrl" name="tamleekSignedUrl" class="input ltr-keep" value="' + esc(zf.tamleekSignedUrl) + '" />' +
          '</div>' +
          '<div class="field field-full">' +
            '<label for="zkNotes" class="field-label">Shariah Approval Notes</label>' +
            '<input type="text" id="zkNotes" name="notes" class="input" value="' + esc(zf.notes) + '" />' +
          '</div>' +
          '<div class="form-actions">' +
            '<button type="button" class="btn btn-gold" data-adm-action="zakat-dry-run">' + esc(bi('Dry-Run Shariah Check', 'شرعی چیک (ڈرائی رن)')) + '</button>' +
            '<button type="submit" class="btn btn-emerald"' + (canDisburse ? '' : ' disabled title="Requires Shariah Lead or Finance Admin"') + '>' +
              esc(bi('Commit Zakat Disbursement to D1', 'زکوٰۃ ادائیگی D1 میں محفوظ کریں')) +
            '</button>' +
            (!canDisburse ? '<span class="help-text">Commit requires Shariah Lead or Finance Admin role.</span>' : '') +
          '</div>' +
        '</form>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<h3 class="card-title">' + esc(bi('Voluntary Office / Safeer Receipts & Treasury Verification', 'دفتر / سفیر رضاکارانہ رسیدیں اور تصدیق')) + '</h3>' +
        '</div>' +
        (state.officeReceiptResult
          ? '<div class="shariah-banner allow"><div>Issued verifiable receipt <strong>' + esc(state.officeReceiptResult.receiptNo) + '</strong> (SHA-256: <code class="ltr-keep">' + esc(String(state.officeReceiptResult.verifyHash || '').slice(0, 24)) + '...</code>) and queued WhatsApp acknowledgement!</div></div>'
          : '') +
        '<form id="admSafeerForm" class="form-grid" style="margin-bottom:16px;">' +
          '<div class="field"><label class="field-label">Donor / Well-Wisher Name *</label><input type="text" name="donorName" class="input" required placeholder="e.g. Janab Tariq Ahmed" /></div>' +
          '<div class="field"><label class="field-label">WhatsApp Phone (+91...)</label><input type="tel" name="donorPhoneE164" class="input ltr-keep" placeholder="+919845112233" /></div>' +
          '<div class="field"><label class="field-label">Fund Type</label>' +
            '<select name="fundType" class="select">' +
              '<option value="lillah">Lillah (Bank B)</option>' +
              '<option value="zakat">Zakat (Bank A)</option>' +
              '<option value="sadaqah_fitr">Sadaqah al-Fitr (Bank A)</option>' +
              '<option value="needs_board_item">Needs Board Item (Bank B)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label class="field-label">Amount (INR) *</label><input type="number" name="amountInr" class="input ltr-keep" required min="1" placeholder="2500" /></div>' +
          '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">' + esc(bi('Issue Office Receipt + SHA-256 QR', 'دفتر رسید جاری کریں')) + '</button></div>' +
        '</form>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Receipt</th><th>Donor</th><th>Fund</th><th class="num">Amount</th><th>Office Stamp</th><th>Status</th><th>Action</th></tr></thead>' +
            '<tbody>' + safeerRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">Append-Only Bank A Zakat Ledger</h3><span class="badge badge-em">Immutable</span></div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt/Deed</th><th>Type</th><th>Student / Donor</th><th>Category</th><th class="num">Amount</th><th>Deed</th><th>Approved By</th></tr></thead><tbody>' + zakatRows + '</tbody></table></div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">Bank B (Lillah) & Bank C (Waqf) Ledger</h3><span class="badge badge-gold">Segregated</span></div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt</th><th>Bank</th><th>Bucket</th><th>Donor</th><th class="num">Amount</th><th>UTR</th></tr></thead><tbody>' + lillahRows + '</tbody></table></div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------ SUBTAB 4: DARUL IQAMAH, MATBAKH, MEDICAL & GATE ------------------ */

  function renderHostelSubtab() {
    if (state.hostelError) {
      return '<div class="error-text">' + esc(state.hostelError) + '</div>';
    }
    const h = state.hostelData;
    if (!h) {
      return '<div class="card loading-state">' + esc(bi('Loading Darul Iqamah, Matbakh & 24/7 Watchman Gate...', 'دارالاقامہ، مطبخ اور گیٹ سکیورٹی لوڈ ہو رہی ہے...')) + '</div>';
    }

    const sum = h.summary || {};
    const rooms = Array.isArray(h.rooms) ? h.rooms : [];
    const mat = h.matbakh || {};
    const matLogs = Array.isArray(mat.recentLogs) ? mat.recentLogs : [];
    const medLogs = Array.isArray(h.medicalLogs) ? h.medicalLogs : [];
    const gf = state.gateForm;

    const allergyWatch = rooms.filter((r) => r.allergy_notes && String(r.allergy_notes).trim().toLowerCase() !== 'none');

    const studentOptions = rooms.map((r) => {
      const otpTag = r.active_otp_code ? ' [OTP: ' + r.active_otp_code + ']' : '';
      const stTag = r.presence_state !== 'in_hostel' ? ' (' + r.presence_state + ')' : '';
      return '<option value="' + esc(r.student_id) + '"' + (gf.studentId === r.student_id ? ' selected' : '') + '>' +
        esc(r.gr_number + ' - ' + r.full_name_en + ' (' + r.room_code + ')' + stTag + otpTag) +
      '</option>';
    }).join('');

    const medStudentOptions = rooms.map((r) => {
      const allergyTag = r.allergy_notes && String(r.allergy_notes).trim().toLowerCase() !== 'none'
        ? ' [ALLERGY: ' + r.allergy_notes + ']'
        : '';
      return '<option value="' + esc(r.student_id) + '">' + esc(r.gr_number + ' - ' + r.full_name_en + allergyTag) + '</option>';
    }).join('');

    const groupedRooms = {};
    rooms.forEach((r) => {
      const code = r.room_code || 'R01';
      if (!groupedRooms[code]) groupedRooms[code] = [];
      groupedRooms[code].push(r);
    });
    const roomCodes = Object.keys(groupedRooms).sort();

    const roomGridHtml = roomCodes.map((code) => {
      const beds = groupedRooms[code];
      return (
        '<div class="card" style="margin-bottom:0;">' +
          '<div class="card-head" style="margin-bottom:10px;">' +
            '<h4 class="card-title">Room ' + esc(code) + '</h4>' +
            '<span class="badge badge-em">' + esc(beds.length) + ' Beds</span>' +
          '</div>' +
          '<div class="stack">' +
            beds.map((b) => (
              '<div style="padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-alt);">' +
                '<div class="row-between">' +
                  '<div><strong>' + esc(b.bed_code) + '</strong> - ' + esc(b.full_name_en) +
                    (b.active_otp_code ? ' <span class="badge badge-gold ltr-keep">OTP ' + esc(b.active_otp_code) + '</span>' : '') +
                  '</div>' +
                  presenceBadge(b.presence_state) +
                '</div>' +
                '<div class="row-between" style="margin-top:6px;">' +
                  '<div>' + beddingBadge(b.bedding_status) + '</div>' +
                  '<div class="row">' +
                    '<button type="button" class="btn btn-outline btn-sm" style="padding:3px 8px;min-height:26px;font-size:11.5px;" data-adm-action="set-bedding" data-student-id="' + esc(b.student_id) + '" data-bedding="clean_issued">Clean</button>' +
                    '<button type="button" class="btn btn-outline btn-sm" style="padding:3px 8px;min-height:26px;font-size:11.5px;" data-adm-action="set-bedding" data-student-id="' + esc(b.student_id) + '" data-bedding="laundry_in_progress">Laundry</button>' +
                    '<button type="button" class="btn btn-outline btn-sm" style="padding:3px 8px;min-height:26px;font-size:11.5px;" data-adm-action="set-bedding" data-student-id="' + esc(b.student_id) + '" data-bedding="needs_wash">Wash</button>' +
                  '</div>' +
                '</div>' +
              '</div>'
            )).join('') +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="card" style="background:linear-gradient(135deg, var(--emerald-dark) 0%, var(--emerald) 100%);color:#FFFFFF;">' +
        '<div class="row-between">' +
          '<div>' +
            '<span class="pill-gold">Darul Iqamah Nightly Safety & Fire Muster</span>' +
            '<h2 style="margin:6px 0 4px;">' + esc(sum.inHostel || 0) + ' In-Hostel | ' + esc(sum.onLeave || 0) + ' Approved Leave | ' + esc(sum.clinicTrip || 0) + ' Clinic | ' + esc(sum.laundryPending || 0) + ' Laundry Pending</h2>' +
            (state.musterResult
              ? '<div style="font-size:13px;color:#A7F3D0;">Last Isha Fire Muster completed: <strong>' + esc(state.musterResult.accountedCount) + '</strong> students accounted for at ' + esc(state.musterResult.completedAt) + '</div>'
              : '<div style="font-size:13px;color:#D1FAE5;">Tap once after Isha Jamaat to stamp Darul Iqamah headcount and sync Matbakh breakfast plates.</div>') +
          '</div>' +
          '<button type="button" class="btn btn-gold btn-lg" data-adm-action="run-night-muster">' +
            esc(bi('1-Tap Nightly Isha Fire Muster', '1-ٹیپ عشاء فائر مسٹر')) +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">' + esc(bi('24/7 Watchman CCTV Gate OTP Verification', '24/7 چوکیدار CCTV گیٹ او ٹی پی تصدیق')) + '</h3>' +
            '<span class="badge badge-em">CCTV Logged</span>' +
          '</div>' +
          (state.gateFeedback
            ? '<div class="shariah-banner ' + (state.gateFeedback.ok ? 'allow' : 'block') + '"><div>' + esc(state.gateFeedback.message) + '</div></div>'
            : '') +
          '<form id="admGateOtpForm" class="form-grid">' +
            '<div class="field field-full">' +
              '<label for="gtStudent" class="field-label">Select Student (e.g. Anas Rahman - OTP 482916)</label>' +
              '<select id="gtStudent" name="studentId" class="select">' + studentOptions + '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label for="gtOtp" class="field-label">6-Digit Gate Leave OTP</label>' +
              '<input type="text" id="gtOtp" name="otpCode" class="input ltr-keep" maxlength="10" value="' + esc(gf.otpCode) + '" placeholder="482916" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="gtCctv" class="field-label">CCTV Camera Reference</label>' +
              '<input type="text" id="gtCctv" name="cctvCamRef" class="input ltr-keep" value="' + esc(gf.cctvCamRef) + '" />' +
            '</div>' +
            '<div class="form-actions">' +
              '<button type="submit" class="btn btn-emerald">' + esc(bi('Verify Departure OTP', 'روانگی او ٹی پی تصدیق')) + '</button>' +
              '<button type="button" class="btn btn-gold" data-adm-action="gate-mark-returned">' + esc(bi('Mark Student Safely Returned', 'بحفاظت واپسی درج کریں')) + '</button>' +
            '</div>' +
          '</form>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">' + esc(bi('Matbakh 3 Meals + Fruit + Weekly Biryani Planner', 'مطبخ: تین وقت طعام، پھل اور ہفتہ وار بریانی')) + '</h3>' +
            '<span class="badge badge-gold">Auto-Synced: ' + esc(mat.totalPlates || 41) + ' Plates</span>' +
          '</div>' +
          '<div class="no-student-banner" style="margin-bottom:12px;">' +
            '<div><strong>Live Headcount Auto-Synced from Darul Iqamah:</strong> ' +
            esc(mat.liveStudentsToFeed || 0) + ' In-Hostel Students + ' + esc(mat.staffGuestCount || 8) + ' Asatiza/Staff = <strong>' + esc(mat.totalPlates || 0) + ' Total Plates</strong> (updates automatically on Gate exit/return!).</div>' +
          '</div>' +
          '<form id="admMatbakhForm" class="form-grid">' +
            '<div class="field"><label class="field-label">Meal Slot</label>' +
              '<select name="mealSlot" class="select">' +
                '<option value="breakfast">Breakfast</option>' +
                '<option value="lunch">Lunch</option>' +
                '<option value="evening_fruit">Evening Fresh Fruit</option>' +
                '<option value="dinner">Dinner</option>' +
                '<option value="weekly_biryani">Weekly Friday Biryani</option>' +
                '<option value="all_3_meals_and_fruit">All 3 Meals + Fruit</option>' +
              '</select>' +
            '</div>' +
            '<div class="field"><label class="field-label">Entry Kind</label>' +
              '<select name="txnKind" class="select">' +
                '<option value="daily_3meals_fruit_issue">Daily 3 Meals / Fruit Issue</option>' +
                '<option value="weekly_biryani_issue">Weekly Biryani Issue</option>' +
                '<option value="purchase_in">Ration Purchase In</option>' +
              '</select>' +
            '</div>' +
            '<div class="field field-full"><label class="field-label">Menu / Item Description *</label><input type="text" name="itemNameEn" class="input" required placeholder="e.g. Fresh Bananas, Apples & Dates for Evening Fruit" /></div>' +
            '<div class="field"><label class="field-label">Quantity (kg / L)</label><input type="number" name="quantityKgL" class="input ltr-keep" step="0.5" min="0" value="12" /></div>' +
            '<div class="field"><label class="field-label">Staff / Guest Count</label><input type="number" name="staffGuestCount" class="input ltr-keep" min="0" value="' + esc(mat.staffGuestCount || 8) + '" /></div>' +
            '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">' + esc(bi('Log Matbakh Meal / Stock', 'مطبخ اندراج محفوظ کریں')) + '</button></div>' +
          '</form>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<h3 class="card-title">' + esc(bi('Medical-Duty Ustad & Madrasa Vehicle Clinic Log', 'طبی نگران استاد اور مدرسہ گاڑی کلینک لاگ')) + '</h3>' +
          '<span class="badge badge-red">Auto-Notifies Parents on WhatsApp</span>' +
        '</div>' +
        (allergyWatch.length > 0
          ? '<div class="shariah-banner block" style="margin-bottom:14px;"><div><strong>Active Student Allergy Watch:</strong> ' +
              allergyWatch.map((a) => esc(a.full_name_en + ' (' + a.room_code + '): ' + a.allergy_notes)).join(' | ') +
            '</div></div>'
          : '') +
        '<form id="admMedicalForm" class="form-grid" style="margin-bottom:16px;">' +
          '<div class="field"><label class="field-label">Student *</label><select name="studentId" class="select">' + medStudentOptions + '</select></div>' +
          '<div class="field"><label class="field-label">Severity / Transport</label>' +
            '<select name="severityLevel" class="select">' +
              '<option value="campus_first_aid">Campus First-Aid Bay</option>' +
              '<option value="monitor_rest">Monitor & Rest in Sickbay</option>' +
              '<option value="madrasa_vehicle_clinic">Dispatch Madrasa Vehicle to Sulibele Clinic</option>' +
              '<option value="hoskote_hospital_urgent">Urgent Madrasa Vehicle to Hoskote Hospital</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label class="field-label">Symptom Summary *</label><input type="text" name="symptomSummary" class="input" required placeholder="e.g. Mild fever 100.2 F" /></div>' +
          '<div class="field"><label class="field-label">Medicine / Care Given *</label><input type="text" name="medicineGiven" class="input" required placeholder="e.g. Paracetamol 500mg + warm fluids" /></div>' +
          '<div class="field"><label class="field-label">Clinic / Hospital Name</label><input type="text" name="clinicName" class="input" value="Sulibele Primary Health Clinic" /></div>' +
          '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">' + esc(bi('Log Care & Auto-Notify Parent WhatsApp', 'طبی اندراج اور والدین اطلاع')) + '</button></div>' +
        '</form>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Student</th><th>Symptom & Care</th><th>Severity / Clinic</th><th>Vehicle Status</th><th>Action</th></tr></thead>' +
            '<tbody>' +
              (medLogs.length > 0
                ? medLogs.map((m) => {
                    const outOnTrip = Number(m.vehicle_dispatched) === 1 && !m.vehicle_returned_at;
                    return (
                      '<tr>' +
                        '<td><strong>' + esc(m.student_name_en) + '</strong><br /><span class="help-text">Allergy: ' + esc(m.allergy_notes || 'None') + '</span></td>' +
                        '<td>' + esc(m.symptom_summary) + '<div class="help-text">Care: ' + esc(m.medicine_given) + '</div></td>' +
                        '<td><span class="badge ' + (outOnTrip ? 'badge-red' : 'badge-blue') + '">' + esc(m.severity_level) + '</span><div class="help-text">' + esc(m.clinic_name || '-') + '</div></td>' +
                        '<td>' + (Number(m.vehicle_dispatched) === 1 ? (m.vehicle_returned_at ? '<span class="badge badge-em">Returned</span>' : '<span class="badge badge-gold">Out in Vehicle</span>') : '<span class="help-text">Campus Only</span>') + '</td>' +
                        '<td>' +
                          (outOnTrip
                            ? '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="medical-return" data-student-id="' + esc(m.student_id) + '" data-medical-id="' + esc(m.id) + '">Mark Returned</button>'
                            : '<span class="help-text">Completed</span>') +
                        '</td>' +
                      '</tr>'
                    );
                  }).join('')
                : '<tr><td colspan="5" class="empty-state">No medical logs yet.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h3 class="card-title">Recent Matbakh Meals & Stock Log</h3><span class="badge badge-gold">' + esc(matLogs.length) + ' Entries</span></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Slot</th><th>Item / Menu</th><th>Qty</th><th>Fed</th><th>Fund</th></tr></thead><tbody>' +
          matLogs.slice(0, 8).map((ml) => (
            '<tr>' +
              '<td class="ltr-keep">' + esc(ml.meal_date) + '</td>' +
              '<td><span class="badge badge-gold">' + esc(ml.meal_slot) + '</span></td>' +
              '<td>' + esc(ml.item_name_en) + '</td>' +
              '<td class="ltr-keep">' + esc(ml.quantity_kg_l) + ' kg/L</td>' +
              '<td>' + esc(ml.students_fed_count) + ' stu + ' + esc(ml.staff_guest_count) + ' staff</td>' +
              '<td><span class="badge">' + esc(ml.fund_source) + '</span></td>' +
            '</tr>'
          )).join('') +
        '</tbody></table></div>' +
      '</div>' +

      '<div class="sec-head"><div><h2>34-Bed Darul Iqamah Dormitory Grid (Rooms R01-R04)</h2><p>1-tap Caretaker bedding & laundry toggles per residential student.</p></div></div>' +
      '<div class="grid-2">' + roomGridHtml + '</div>'
    );
  }

  /* ------------------ SUBTAB 5: TIMETABLE, EXAMS, LIBRARY, MUAFI & ROLLOVER ------------------ */

  function renderOpsSubtab(user) {
    if (state.opsError) {
      return '<div class="shariah-banner block"><div><strong>' + esc(bi('Access / Policy Notice:', 'رسائی اطلاع:')) + '</strong> ' + esc(state.opsError) + '</div></div>';
    }
    const o = state.opsData;
    if (!o) {
      return '<div class="card loading-state">' + esc(bi('Loading Timetable, Exams, Kutub Khana & Rollover Ops...', 'ٹائم ٹیبل، امتحانات اور کتب خانہ لوڈ ہو رہا ہے...')) + '</div>';
    }

    const timetable = Array.isArray(o.timetable) ? o.timetable : [];
    const exams = Array.isArray(o.exams) ? o.exams : [];
    const library = Array.isArray(o.library) ? o.library : [];
    const muafi = Array.isArray(o.muafiRequests) ? o.muafiRequests : [];
    const rollovers = Array.isArray(o.rollovers) ? o.rollovers : [];
    const outbox = Array.isArray(o.outbox) ? o.outbox : [];
    const sanads = Array.isArray(o.sanads) ? o.sanads : [];
    const ustads = Array.isArray(o.ustads) ? o.ustads : [];
    const flags = o.phase2Flags || {};
    const students = (state.studentsData && state.studentsData.students) || [];
    const tf = state.timetableForm;

    const ustadOptions = ustads.map((u) => (
      '<option value="' + esc(u.id) + '"' + (tf.ustadId === u.id ? ' selected' : '') + '>' + esc(u.full_name_en + ' (' + u.staff_code + ')') + '</option>'
    )).join('');

    const stuOptions = (students.length > 0 ? students : [
      { id: 'stu-h01', gr_number: 'GR-1444-001', full_name_en: 'Bilal Ahmad Qasmi' },
      { id: 'stu-h02', gr_number: 'GR-1444-002', full_name_en: 'Abdullah Siddiqui' },
      { id: 'stu-t01', gr_number: 'GR-1445-028', full_name_en: 'Hafiz Owais Raza' }
    ]).map((s) => (
      '<option value="' + esc(s.id) + '"' + (state.libraryCheckoutStudent === s.id ? ' selected' : '') + '>' + esc(s.gr_number + ' - ' + s.full_name_en) + '</option>'
    )).join('');

    const muafiSectionHtml = o.muafiRestricted
      ? '<div class="shariah-banner block">' +
          '<div><strong>Purdah Privacy Lock Active:</strong> 100% Confidential Fee Muafi Inbox is restricted strictly to Shariah Lead (Mufti Faisal Sahab) and Finance Admin (Haji Yusuf Sahab). Family financial hardship notes are never transmitted to other roles.</div>' +
        '</div>'
      : '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Student</th><th>Waiver %</th><th>Private Hardship Note</th><th>Status / Funding</th><th>Decision</th></tr></thead>' +
            '<tbody>' +
              (muafi.length > 0
                ? muafi.map((m) => (
                    '<tr>' +
                      '<td><strong>' + esc(m.student_name_en) + '</strong> (' + esc(m.gr_number) + ')' +
                        (Number(m.is_sayyid_hashimi) === 1 ? ' <span class="badge badge-red">Sayyid (Lillah Only)</span>' : '') +
                      '</td>' +
                      '<td><strong>' + esc(m.requested_waiver_pct) + '%</strong></td>' +
                      '<td style="max-width:300px;font-size:13px;">' + esc(m.reason_private) + '</td>' +
                      '<td><span class="badge ' + (m.status === 'approved' ? 'badge-em' : m.status === 'declined' ? 'badge-red' : 'badge-gold') + '">' + esc(m.status) + '</span>' +
                        (m.funding_source ? '<div class="help-text">' + esc(m.funding_source) + '</div>' : '') +
                      '</td>' +
                      '<td>' +
                        '<div class="row">' +
                          '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="review-muafi" data-muafi-id="' + esc(m.id) + '" data-decision="approved" data-funding="lillah_waiver">Approve (Lillah)</button>' +
                          '<button type="button" class="btn btn-gold btn-sm" data-adm-action="review-muafi" data-muafi-id="' + esc(m.id) + '" data-decision="approved" data-funding="zakat_tamleek">Approve (Zakat)</button>' +
                          '<button type="button" class="btn btn-outline btn-sm" data-adm-action="review-muafi" data-muafi-id="' + esc(m.id) + '" data-decision="declined" data-funding="">Decline</button>' +
                        '</div>' +
                      '</td>' +
                    '</tr>'
                  )).join('')
                : '<tr><td colspan="5" class="empty-state">No Fee Muafi requests on file.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>';

    const rolloverPreviewHtml = state.rolloverResult
      ? '<div class="shariah-banner allow" style="flex-direction:column;">' +
          '<div><strong>10 Shawwal Rollover Dry-Run Recorded (' + esc(state.rolloverResult.rolloverId) + '):</strong> ' +
            'Promoted: <strong>' + esc(state.rolloverResult.studentsPromoted) + '</strong> | ' +
            'Graduated Alumni: <strong>' + esc(state.rolloverResult.alumniGraduated) + '</strong> | ' +
            'Library Clearance Blocked: <strong>' + esc(state.rolloverResult.clearanceBlocked) + '</strong> | ' +
            'Bedding Laundry Pending: <strong>' + esc(state.rolloverResult.beddingPendingCount) + '</strong>' +
          '</div>' +
          (state.rolloverResult.summary && Array.isArray(state.rolloverResult.summary.blockedBooks) && state.rolloverResult.summary.blockedBooks.length > 0
            ? '<div style="font-size:12.5px;">Unreturned Library Blockers: ' +
                state.rolloverResult.summary.blockedBooks.map((b) => esc(b.studentName + ' (' + b.barcode + ' - ' + b.title + ')')).join('; ') +
              '</div>'
            : '') +
        '</div>'
      : '';

    return (
      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + esc(bi('Timetable Clash-Free Scheduler (HTTP 409 SQLite Guard)', 'ٹائم ٹیبل ٹکراؤ محافظ (HTTP 409)')) + '</h2>' +
            '<p class="help-text" style="margin:3px 0 0;">Overlapping room or Ustad slots are rejected at the database trigger layer with HTTP 409 TIMETABLE_CLASH.</p>' +
          '</div>' +
          '<button type="button" class="btn btn-outline btn-sm" data-adm-action="preset-clash">Fill Overlapping Clash Test</button>' +
        '</div>' +
        (state.timetableClashError ? '<div class="shariah-banner block" role="alert"><div><strong>HTTP 409 TIMETABLE_CLASH:</strong> ' + esc(state.timetableClashError) + '</div></div>' : '') +
        '<form id="admTimetableForm" class="form-grid" style="margin-bottom:14px;">' +
          '<div class="field"><label class="field-label">Room Code</label>' +
            '<select name="roomCode" class="select">' +
              ['HALL-HIFZ', 'ROOM-NAZIRAH', 'HALL-NIOS', 'ROOM-TAJWEED', 'MASJID-MAIN'].map((rc) => (
                '<option value="' + rc + '"' + (tf.roomCode === rc ? ' selected' : '') + '>' + rc + '</option>'
              )).join('') +
            '</select>' +
          '</div>' +
          '<div class="field"><label class="field-label">Assigned Ustad</label><select name="ustadId" class="select">' + ustadOptions + '</select></div>' +
          '<div class="field"><label class="field-label">Subject Label *</label><input type="text" name="subjectLabel" class="input" required value="' + esc(tf.subjectLabel) + '" /></div>' +
          '<div class="field"><label class="field-label">Weekday</label>' +
            '<select name="weekdayNum" class="select">' +
              WEEKDAYS.map((w, idx) => '<option value="' + idx + '"' + (String(tf.weekdayNum) === String(idx) ? ' selected' : '') + '>' + w + '</option>').join('') +
            '</select>' +
          '</div>' +
          '<div class="field"><label class="field-label">Start Time (24h)</label><input type="time" name="startTime" class="input ltr-keep" required value="' + esc(tf.startTime) + '" /></div>' +
          '<div class="field"><label class="field-label">End Time (24h)</label><input type="time" name="endTime" class="input ltr-keep" required value="' + esc(tf.endTime) + '" /></div>' +
          '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">Add Timetable Slot</button></div>' +
        '</form>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Day</th><th>Window</th><th>Room</th><th>Ustad</th><th>Subject</th><th>DND</th></tr></thead><tbody>' +
          timetable.map((t) => (
            '<tr>' +
              '<td>' + esc(WEEKDAYS[t.weekday_num] || t.weekday_num) + '</td>' +
              '<td class="ltr-keep">' + esc(fmtMinToClock(t.start_min)) + ' - ' + esc(fmtMinToClock(t.end_min)) + '</td>' +
              '<td><span class="badge badge-blue">' + esc(t.room_code) + '</span></td>' +
              '<td>' + esc(t.ustad_name_en || t.ustad_id) + '</td>' +
              '<td>' + esc(t.subject_label) + (t.subject_label_ur ? '<div class="urdu" lang="ur" style="font-size:14px;color:var(--muted);">' + esc(t.subject_label_ur) + '</div>' : '') + '</td>' +
              '<td>' + (t.auto_mute_dnd ? '<span class="badge badge-em">Auto-Mute</span>' : '<span class="badge">Off</span>') + '</td>' +
            '</tr>'
          )).join('') +
        '</tbody></table></div>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">Exams (Monthly / Half-Yearly / Annual) & &gt;25% Anomaly Guard</h3></div>' +
          (state.examResult
            ? '<div class="shariah-banner ' + (state.examResult.anomalyFlag ? 'block' : 'allow') + '"><div>Recorded Exam <strong>' + esc(state.examResult.secretRollCode) + '</strong>: ' + esc(state.examResult.percentage) + '% (' + esc(state.examResult.gradeTier) + ')' + (state.examResult.anomalyFlag ? ' - ANOMALY GUARD FLAGGED (&gt;25% deviation from student average)!' : '') + '</div></div>'
            : '') +
          '<form id="admExamForm" class="form-grid" style="margin-bottom:14px;">' +
            '<div class="field"><label class="field-label">Student</label><select name="studentId" class="select">' + stuOptions + '</select></div>' +
            '<div class="field"><label class="field-label">Exam Mode</label>' +
              '<select name="examMode" class="select">' +
                '<option value="monthly_general_review">Monthly General Review</option>' +
                '<option value="half_yearly_oral_written">Half-Yearly Oral/Written</option>' +
                '<option value="annual_exam_ramadan">Annual Exam (Ramadan)</option>' +
                '<option value="nios_board_mock">N.I.O.S. Board Mock</option>' +
              '</select>' +
            '</div>' +
            '<div class="field"><label class="field-label">Subject Title</label><input type="text" name="subjectTitle" class="input" required value="Hifz Oral & Tajweed" /></div>' +
            '<div class="field"><label class="field-label">Marks Obtained (out of 100)</label><input type="number" name="marksObtained" class="input ltr-keep" required min="0" max="100" value="94" /></div>' +
            '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">Record Blind-Graded Exam</button></div>' +
          '</form>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Roll</th><th>Student</th><th>Mode / Subject</th><th>Score</th><th>Guard</th></tr></thead><tbody>' +
            exams.slice(0, 10).map((e) => (
              '<tr>' +
                '<td class="ltr-keep"><code>' + esc(e.secret_roll_code) + '</code></td>' +
                '<td>' + esc(e.student_name_en) + '</td>' +
                '<td><span class="badge">' + esc(e.exam_mode) + '</span><div class="help-text">' + esc(e.subject_title) + '</div></td>' +
                '<td><strong>' + esc(e.marks_obtained) + '/' + esc(e.max_marks) + '</strong> (' + esc(e.grade_tier) + ')</td>' +
                '<td>' + (Number(e.anomaly_flag) === 1 ? '<span class="badge badge-red">&gt;25% Anomaly</span>' : '<span class="badge badge-em">Normal</span>') + '</td>' +
              '</tr>'
            )).join('') +
          '</tbody></table></div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">Kutub Khana (Urdu / English / N.I.O.S. Library)</h3>' +
            '<select id="admLibStudentSelect" class="select" style="width:auto;min-height:34px;padding:4px 8px;">' + stuOptions + '</select>' +
          '</div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Code</th><th>Kitab / Book</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
            library.map((b) => (
              '<tr>' +
                '<td class="ltr-keep"><code>' + esc(b.barcode_acc_no) + '</code><br /><span class="badge">' + esc(b.language_shelf) + '</span></td>' +
                '<td><strong>' + esc(b.kitab_title_en) + '</strong>' + (b.kitab_title_ur ? '<div class="urdu" lang="ur" style="font-size:14px;color:var(--muted);">' + esc(b.kitab_title_ur) + '</div>' : '') + '</td>' +
                '<td>' + (b.issued_to_student_id ? '<span class="badge badge-gold">Issued: ' + esc(b.borrower_name_en) + '</span><div class="help-text">Due ' + esc(b.due_date || '-') + '</div>' : '<span class="badge badge-em">Available</span>') + '</td>' +
                '<td>' +
                  (b.issued_to_student_id
                    ? '<button type="button" class="btn btn-gold btn-sm" data-adm-action="lib-return" data-book-id="' + esc(b.id) + '">Return</button>'
                    : '<button type="button" class="btn btn-emerald btn-sm" data-adm-action="lib-checkout" data-book-id="' + esc(b.id) + '">Checkout</button>') +
                '</td>' +
              '</tr>'
            )).join('') +
          '</tbody></table></div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<h3 class="card-title">100% Confidential Fee Muafi Inbox (Purdah Protected)</h3>' +
          '<span class="badge ' + (o.muafiRestricted ? 'badge-red' : 'badge-em') + '">' + (o.muafiRestricted ? 'Purdah Locked' : 'Leadership / Finance Authorized') + '</span>' +
        '</div>' +
        (state.muafiError ? '<div class="shariah-banner block"><div>' + esc(state.muafiError) + '</div></div>' : '') +
        muafiSectionHtml +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">10 Shawwal - 18 Ramadan Rollover Dry-Run</h3>' +
            '<button type="button" class="btn btn-gold btn-sm" data-adm-action="run-rollover">Run 1447-1448 Dry-Run</button>' +
          '</div>' +
          rolloverPreviewHtml +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Session</th><th>Promoted</th><th>Alumni</th><th>Blocked</th><th>Status</th></tr></thead><tbody>' +
            rollovers.map((r) => (
              '<tr>' +
                '<td class="ltr-keep">' + esc(r.from_hijri_year + ' -> ' + r.to_hijri_year) + '</td>' +
                '<td>' + esc(r.students_promoted) + '</td>' +
                '<td>' + esc(r.alumni_graduated) + '</td>' +
                '<td>' + esc(r.clearance_blocked) + '</td>' +
                '<td><span class="badge ' + (r.run_status === 'committed' ? 'badge-em' : 'badge-gold') + '">' + esc(r.run_status) + '</span></td>' +
              '</tr>'
            )).join('') +
          '</tbody></table></div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">Issue Verifiable QR Sanad (OpenBadge v3)</h3></div>' +
          (state.sanadResult
            ? '<div class="shariah-banner allow"><div>Issued Sanad <strong>' + esc(state.sanadResult.serialNo) + '</strong> for ' + esc(state.sanadResult.holderNameEn) + ' (SHA-256: <code class="ltr-keep">' + esc(String(state.sanadResult.verifyHash || '').slice(0, 20)) + '...</code>)</div></div>'
            : '') +
          '<form id="admSanadForm" class="form-grid" style="margin-bottom:12px;">' +
            '<div class="field"><label class="field-label">Student</label><select name="studentId" class="select">' + stuOptions + '</select></div>' +
            '<div class="field"><label class="field-label">Credential Type</label>' +
              '<select name="credentialType" class="select">' +
                '<option value="sanad_hifz_quran">Sanad-e-Hifz-ul-Quran</option>' +
                '<option value="sanad_tajweed">Sanad-e-Tajweed</option>' +
                '<option value="nios_progress_card">N.I.O.S. Progress Card</option>' +
                '<option value="alumni_archive_cert">Alumni Archive Certificate</option>' +
              '</select>' +
            '</div>' +
            '<div class="form-actions"><button type="submit" class="btn btn-emerald btn-sm">Issue Signed QR Sanad</button></div>' +
          '</form>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Serial</th><th>Holder</th><th>Type</th><th>Print</th></tr></thead><tbody>' +
            sanads.slice(0, 6).map((sn) => (
              '<tr>' +
                '<td class="ltr-keep" style="font-size:12px;"><code>' + esc(sn.serial_no) + '</code></td>' +
                '<td>' + esc(sn.holder_name_en) + '</td>' +
                '<td><span class="badge">' + esc(sn.credential_type) + '</span></td>' +
                '<td><button type="button" class="btn btn-outline btn-sm" data-adm-action="print-sanad" data-sanad-id="' + esc(sn.id) + '">A4</button></td>' +
              '</tr>'
            )).join('') +
          '</tbody></table></div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h3 class="card-title">Phase 2 Expansion Feature Flags (Zero-Rebuild Architecture)</h3>' +
            '<p class="help-text" style="margin:3px 0 0;">Toggle future campus wings & programs live in D1 tenants_branches.phase2_flags_json.</p>' +
          '</div>' +
        '</div>' +
        '<div class="grid-3">' +
          PHASE2_META.map((fm) => {
            const on = Boolean(flags[fm.key]);
            return (
              '<div style="padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:' + (on ? 'var(--emerald-soft)' : 'var(--surface-alt)') + ';">' +
                '<div class="row-between" style="margin-bottom:6px;">' +
                  '<strong style="font-size:13.5px;">' + esc(fm.en) + '</strong>' +
                  '<span class="badge ' + (on ? 'badge-em' : '') + '">' + (on ? 'ENABLED' : 'Planned') + '</span>' +
                '</div>' +
                '<div class="urdu" lang="ur" style="font-size:14px;color:var(--muted);margin-bottom:8px;">' + esc(fm.ur) + '</div>' +
                '<button type="button" class="btn btn-sm ' + (on ? 'btn-outline' : 'btn-emerald') + '" data-adm-action="toggle-phase2" data-flag-key="' + esc(fm.key) + '" data-next-val="' + (on ? '0' : '1') + '">' +
                  esc(on ? 'Disable Flag' : 'Enable Phase 2 Flag') +
                '</button>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h3 class="card-title">WhatsApp Cloud Outbox Monitor</h3><span class="badge badge-blue">' + esc(outbox.length) + ' Recent Messages</span></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Template</th><th>Recipient</th><th>Message Preview (EN / UR)</th><th>State</th></tr></thead><tbody>' +
          outbox.slice(0, 12).map((w) => (
            '<tr>' +
              '<td><span class="badge">' + esc(w.template_key) + '</span></td>' +
              '<td class="ltr-keep">' + esc(w.recipient_e164) + (w.student_name_en ? '<div class="help-text">' + esc(w.student_name_en) + '</div>' : '') + '</td>' +
              '<td style="font-size:12.5px;max-width:440px;">' + esc(String(w.message_en || '').slice(0, 140)) + '</td>' +
              '<td><span class="badge ' + (w.delivery_state === 'delivered' || w.delivery_state === 'sent' ? 'badge-em' : 'badge-gold') + '">' + esc(w.delivery_state) + '</span></td>' +
            '</tr>'
          )).join('') +
        '</tbody></table></div>' +
      '</div>'
    );
  }

  /* ------------------ ACTION HANDLERS ------------------ */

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

  async function runZakatDryRun(panel) {
    readZakatFormIntoState(panel);
    const zf = state.zakatForm;
    const res = await getApi().post('/api/admin/zakat', {
      action: 'test_firewall',
      fundHead: 'zakat',
      expenseCategory: zf.expenseCategory,
      studentId: zf.beneficiaryStudentId,
      hasTamleek: Boolean(String(zf.tamleekSignedUrl || '').trim())
    });
    if (res && res.ok && res.evaluation) {
      const ev = res.evaluation;
      state.zakatVerdict = {
        allowed: Boolean(ev.allowed),
        title: ev.allowed
          ? 'DRY-RUN APPROVED: ' + (ev.code || 'SHARIAH_OK_ZAKAT_TAMLEEK')
          : 'DRY-RUN BLOCKED BY HANAFI SHARIAH FIREWALL: ' + (ev.code || 'SHARIAH_BLOCK'),
        reasonEn: ev.reasonEn,
        reasonUr: ev.reasonUr,
        recommendedBucket: ev.recommendedBucket
      };
      toast(ev.allowed ? 'Shariah dry-run passed!' : 'Shariah dry-run blocked: ' + ev.code, ev.allowed ? 'success' : 'warn');
    } else {
      toast((res && res.error) || 'Dry-run failed.', 'error');
    }
    render();
  }

  async function commitZakatDisbursement(panel) {
    readZakatFormIntoState(panel);
    const zf = state.zakatForm;
    const res = await getApi().post('/api/admin/zakat', {
      action: 'disburse_zakat',
      beneficiaryStudentId: zf.beneficiaryStudentId,
      expenseCategory: zf.expenseCategory,
      amountInr: Number(zf.amountInr || 0),
      deedNo: zf.deedNo,
      tamleekSignedUrl: zf.tamleekSignedUrl,
      notes: zf.notes
    });
    if (res && res.ok) {
      state.zakatVerdict = {
        allowed: true,
        title: 'COMMITTED TO D1 LEDGER - Deed ' + res.deedNo + ' (' + res.receiptNo + ')',
        reasonEn: 'Hanafi Zakat Tamleek disbursement passed all SQLite triggers and was appended immutably to Bank A ledger.',
        reasonUr: 'زکوٰۃ تملیک کی ادائیگی تمام شرعی SQLite ٹرگرز سے تصدیق ہو کر بینک A کھاتے میں محفوظ ہو گئی۔'
      };
      toast('Zakat Tamleek disbursed: ' + res.deedNo, 'success');
      await loadZakat();
    } else if (res && (res.blockedByTrigger || res.status === 422)) {
      state.zakatVerdict = {
        allowed: false,
        title: 'BLOCKED BY SQLITE SHARIAH TRIGGER (HTTP 422 - ' + (res.code || 'SHARIAH_BLOCK') + ')',
        reasonEn: res.error || 'Blocked by database-level Hanafi Zakat Tamleek trigger.',
        reasonUr: res.shariahNoteUr || '',
        recommendedBucket: res.recommendedBucket || 'lillah_general'
      };
      toast('Blocked by SQLite Shariah Trigger: ' + (res.code || '422'), 'warn');
    } else {
      toast((res && res.error) || 'Zakat disbursement failed.', 'error');
    }
    render();
  }

  function bindEvents(panel) {
    panel.addEventListener('click', async (event) => {
      const demoBtn = event.target.closest('[data-adm-demo]');
      if (demoBtn) {
        const staffCode = demoBtn.getAttribute('data-adm-demo');
        if (staffCode && typeof getApp().loginAsDemo === 'function') {
          await getApp().loginAsDemo(staffCode, 'admin');
        }
        return;
      }

      const tabBtn = event.target.closest('[data-adm-subtab]');
      if (tabBtn) {
        const nextTab = tabBtn.getAttribute('data-adm-subtab');
        if (nextTab && SUBTABS.some((s) => s.id === nextTab)) {
          state.activeSubtab = nextTab;
          render();
          await loadActiveSubtabData();
          render();
        }
        return;
      }

      const actBtn = event.target.closest('[data-adm-action]');
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-adm-action');

      if (action === 'open-auth-modal') {
        if (typeof getApp().openAuthModal === 'function') getApp().openAuthModal('admin');
        return;
      }

      if (action === 'refresh-tab') {
        await loadActiveSubtabData();
        render();
        toast('Refreshed live D1 data.', 'success');
        return;
      }

      if (action === 'toggle-add-student') {
        state.showAddStudent = !state.showAddStudent;
        render();
        return;
      }

      if (action === 'filter-students') {
        state.studentsFilter.status = actBtn.getAttribute('data-status') || 'active';
        state.studentsFilter.track = actBtn.getAttribute('data-track') || 'all';
        await loadStudents();
        render();
        return;
      }

      if (action === 'approve-admission') {
        const admissionId = actBtn.getAttribute('data-admission-id');
        actBtn.disabled = true;
        const res = await getApi().post('/api/admin/students', {
          action: 'approve_admission',
          admissionId,
          roomCode: 'R04'
        });
        if (res && res.ok) {
          toast('Enrolled student as ' + res.grNumber + ' in ' + res.roomCode + '/' + res.bedCode + '!', 'success');
          await loadStudents();
        } else {
          toast((res && res.error) || 'Could not approve admission.', 'error');
        }
        render();
        return;
      }

      if (action === 'zakat-preset') {
        const p = actBtn.getAttribute('data-preset');
        state.zakatVerdict = null;
        if (p === 'sayyid') {
          state.zakatForm = {
            beneficiaryStudentId: 'stu-h04',
            expenseCategory: 'mustahiq_student_welfare',
            amountInr: '5000',
            deedNo: 'TMLK-TEST-SYD',
            tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-TEST-SYD.pdf',
            notes: 'Sayyid/Banu Hashim Hanafi Fiqh test'
          };
        } else if (p === 'salary') {
          state.zakatForm = {
            beneficiaryStudentId: 'stu-h02',
            expenseCategory: 'salary',
            amountInr: '12000',
            deedNo: 'TMLK-TEST-SAL',
            tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-TEST-SAL.pdf',
            notes: 'Non-Tamleek salary trigger test'
          };
        } else {
          state.zakatForm = {
            beneficiaryStudentId: 'stu-h02',
            expenseCategory: 'mustahiq_student_welfare',
            amountInr: '3500',
            deedNo: 'TMLK-1447-' + String(Math.floor(100 + Math.random() * 899)),
            tamleekSignedUrl: 'https://archive.mqws.org/tamleek/TMLK-1447-OK.pdf',
            notes: 'Verified non-Sayyid Mustahiq Tamleek boarding support'
          };
        }
        render();
        return;
      }

      if (action === 'zakat-dry-run') {
        await runZakatDryRun(panel);
        return;
      }

      if (action === 'verify-safeer') {
        const collectionId = actBtn.getAttribute('data-collection-id');
        const res = await getApi().post('/api/admin/zakat', {
          action: 'verify_safeer_deposit',
          collectionId
        });
        if (res && res.ok) {
          toast('Safeer office deposit verified at treasury.', 'success');
          await loadZakat();
        } else {
          toast((res && res.error) || 'Could not verify deposit.', 'error');
        }
        render();
        return;
      }

      if (action === 'run-night-muster') {
        const res = await getApi().post('/api/admin/hostel', { action: 'run_night_muster' });
        if (res && res.ok) {
          state.musterResult = res;
          toast('Nightly Isha Fire Muster logged: ' + res.accountedCount + ' in-hostel students accounted for.', 'success');
          await loadHostel();
        } else {
          toast((res && res.error) || 'Could not run fire muster.', 'error');
        }
        render();
        return;
      }

      if (action === 'set-bedding') {
        const studentId = actBtn.getAttribute('data-student-id');
        const beddingStatus = actBtn.getAttribute('data-bedding');
        const res = await getApi().post('/api/admin/hostel', {
          action: 'update_bedding',
          studentId,
          beddingStatus
        });
        if (res && res.ok) {
          toast('Updated bedding/laundry status to ' + beddingStatus + '.', 'success');
          await loadHostel();
        } else {
          toast((res && res.error) || 'Could not update bedding.', 'error');
        }
        render();
        return;
      }

      if (action === 'gate-mark-returned') {
        const form = panel.querySelector('#admGateOtpForm');
        const studentId = form ? form.querySelector('#gtStudent').value : state.gateForm.studentId;
        const cctvCamRef = form ? form.querySelector('#gtCctv').value : 'CCTV-CAM-01';
        const res = await getApi().post('/api/admin/hostel', {
          action: 'mark_returned',
          studentId,
          cctvCamRef
        });
        if (res && res.ok) {
          state.gateFeedback = {
            ok: true,
            message: 'Student checked back into Darul Iqamah (' + cctvCamRef + '). Live Matbakh headcount auto-updated to ' + res.liveStudentsToFeed + ' students!'
          };
          toast('Student safely returned! Matbakh headcount synced.', 'success');
          await loadHostel();
        } else {
          state.gateFeedback = { ok: false, message: (res && res.error) || 'Return check-in failed.' };
          toast(state.gateFeedback.message, 'error');
        }
        render();
        return;
      }

      if (action === 'medical-return') {
        const studentId = actBtn.getAttribute('data-student-id');
        const medicalLogId = actBtn.getAttribute('data-medical-id');
        const res = await getApi().post('/api/admin/hostel', {
          action: 'medical_return',
          studentId,
          medicalLogId
        });
        if (res && res.ok) {
          toast('Student marked safely returned from clinic. Parent notified via WhatsApp.', 'success');
          await loadHostel();
        } else {
          toast((res && res.error) || 'Could not mark clinic return.', 'error');
        }
        render();
        return;
      }

      if (action === 'preset-clash') {
        state.timetableForm = {
          roomCode: 'HALL-HIFZ',
          ustadId: 'usr-maulana-zubair',
          subjectLabel: 'Overlapping Fajr Hifz Clash Test',
          subjectLabelUr: '',
          weekdayNum: '1',
          startTime: '06:00',
          endTime: '07:00'
        };
        state.timetableClashError = '';
        render();
        toast('Pre-filled Monday 06:00-07:00 in HALL-HIFZ (overlaps seeded 05:45-07:45 slot). Submit to test HTTP 409!', 'info');
        return;
      }

      if (action === 'lib-checkout') {
        const bookId = actBtn.getAttribute('data-book-id');
        const sel = panel.querySelector('#admLibStudentSelect');
        const studentId = sel ? sel.value : state.libraryCheckoutStudent;
        const res = await getApi().post('/api/admin/ops', {
          action: 'library_checkout',
          bookId,
          studentId
        });
        if (res && res.ok) {
          toast('Book checked out cleanly (Due: ' + res.dueDate + ').', 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Checkout failed.', 'error');
        }
        render();
        return;
      }

      if (action === 'lib-return') {
        const bookId = actBtn.getAttribute('data-book-id');
        const res = await getApi().post('/api/admin/ops', {
          action: 'library_return',
          bookId
        });
        if (res && res.ok) {
          toast('Book returned to Kutub Khana shelf.', 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Return failed.', 'error');
        }
        render();
        return;
      }

      if (action === 'review-muafi') {
        state.muafiError = '';
        const requestId = actBtn.getAttribute('data-muafi-id');
        const decision = actBtn.getAttribute('data-decision');
        const fundingSource = actBtn.getAttribute('data-funding') || 'lillah_waiver';
        const res = await getApi().post('/api/admin/ops', {
          action: 'review_muafi',
          requestId,
          decision,
          fundingSource,
          reviewNote: 'Reviewed via Shura Command Console'
        });
        if (res && res.ok) {
          toast('Confidential Fee Muafi marked ' + decision + (res.fundingSource ? ' (' + res.fundingSource + ')' : '') + '.', 'success');
          await loadOps();
        } else {
          state.muafiError = (res && res.error) || 'Could not update Fee Muafi request.';
          toast(state.muafiError, 'warn');
        }
        render();
        return;
      }

      if (action === 'run-rollover') {
        const res = await getApi().post('/api/admin/ops', {
          action: 'rollover_dry_run',
          fromHijriYear: '1447-1448',
          toHijriYear: '1448-1449'
        });
        if (res && res.ok) {
          state.rolloverResult = res;
          toast('10 Shawwal Rollover Dry-Run complete (' + res.studentsPromoted + ' promoted, ' + res.clearanceBlocked + ' blocked).', 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Rollover dry-run failed.', 'error');
        }
        render();
        return;
      }

      if (action === 'toggle-phase2') {
        const flagKey = actBtn.getAttribute('data-flag-key');
        const enabled = actBtn.getAttribute('data-next-val') === '1';
        const res = await getApi().post('/api/admin/ops', {
          action: 'toggle_phase2_flag',
          flagKey,
          enabled
        });
        if (res && res.ok) {
          toast('Phase 2 flag ' + flagKey + ' set to ' + (enabled ? 'ENABLED' : 'PLANNED') + '.', 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Could not toggle Phase 2 flag.', 'error');
        }
        render();
        return;
      }

      if (action === 'print-sanad') {
        const sanadId = actBtn.getAttribute('data-sanad-id');
        const list = (state.opsData && state.opsData.sanads) || [];
        const sn = list.find((item) => item.id === sanadId);
        if (sn) {
          openPrintModal(
            'Official Sanad / Credential - ' + sn.serial_no,
            '<div class="sanad-frame">' +
              '<div style="text-align:center;border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:14px;">' +
                '<div class="arabic" lang="ar" style="font-size:22px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>' +
                '<h2 style="margin:6px 0;color:var(--emerald-dark);">Madrasa Markazul Quran Was Sunnah</h2>' +
                '<div class="urdu" lang="ur" style="font-size:19px;color:var(--gold-text);">مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور</div>' +
                '<div class="help-text">W3C OpenBadge v3 Cryptographically Signed Credential</div>' +
              '</div>' +
              '<table class="data-table"><tbody>' +
                '<tr><th>Serial Number</th><td class="ltr-keep"><strong>' + esc(sn.serial_no) + '</strong></td></tr>' +
                '<tr><th>Holder</th><td><strong>' + esc(sn.holder_name_en) + '</strong> ' + (sn.holder_name_ur ? '<span class="urdu" lang="ur">' + esc(sn.holder_name_ur) + '</span>' : '') + '</td></tr>' +
                '<tr><th>Credential Type</th><td>' + esc(sn.credential_type) + '</td></tr>' +
                '<tr><th>Issued By</th><td>' + esc(sn.issued_by_name) + '</td></tr>' +
                '<tr><th>SHA-256 Digest</th><td class="ltr-keep" style="word-break:break-all;font-size:11.5px;"><code>' + esc(sn.verify_hash) + '</code></td></tr>' +
              '</tbody></table>' +
            '</div>'
          );
        }
      }
    });

    panel.addEventListener('change', async (event) => {
      const target = event.target;
      if (!target) return;

      if (target.id === 'admRoleSwitchSelect') {
        const targetRole = target.value;
        const res = await getApi().post('/api/auth/switch-role', { targetRole });
        if (res && res.ok && res.user) {
          getApi().setSession({ user: res.user, csrfToken: res.csrfToken });
          toast('Audit-logged role switch to ' + roleLabel(res.user.activeRole), 'success');
          if (typeof getApp().refreshAll === 'function') {
            await getApp().refreshAll();
          } else {
            await loadActiveSubtabData();
            render();
          }
        } else {
          toast((res && res.error) || 'Role switch denied.', 'error');
          render();
        }
        return;
      }

      if (target.id === 'admLibStudentSelect') {
        state.libraryCheckoutStudent = target.value;
        return;
      }

      if (target.id === 'gtStudent' && state.hostelData && Array.isArray(state.hostelData.rooms)) {
        const found = state.hostelData.rooms.find((r) => r.student_id === target.value);
        state.gateForm.studentId = target.value;
        if (found && found.active_otp_code) {
          state.gateForm.otpCode = found.active_otp_code;
          const otpInput = panel.querySelector('#gtOtp');
          if (otpInput) otpInput.value = found.active_otp_code;
        }
      }
    });

    panel.addEventListener('submit', async (event) => {
      const form = event.target;
      if (!form || form.tagName !== 'FORM') return;
      event.preventDefault();

      if (form.id === 'admStudentSearchForm') {
        const input = form.querySelector('#admStudentSearchInput');
        state.studentsFilter.q = input ? input.value.trim() : '';
        await loadStudents();
        render();
        return;
      }

      if (form.id === 'admEnrollStudentForm') {
        const fd = new FormData(form);
        const res = await getApi().post('/api/admin/students', {
          action: 'enroll_student',
          fullNameEn: String(fd.get('fullNameEn') || '').trim(),
          fullNameUr: String(fd.get('fullNameUr') || '').trim(),
          dob: String(fd.get('dob') || '2014-05-01').trim(),
          programTrack: String(fd.get('programTrack') || 'hifz'),
          niosClass: Number(fd.get('niosClass') || 6),
          roomCode: String(fd.get('roomCode') || 'R01'),
          waliName: String(fd.get('waliName') || '').trim(),
          waliWhatsapp: String(fd.get('waliWhatsapp') || '').trim(),
          allergyNotes: String(fd.get('allergyNotes') || 'None').trim(),
          isSayyidHashimi: Boolean(fd.get('isSayyidHashimi'))
        });
        if (res && res.ok && res.student) {
          toast('Enrolled ' + res.student.full_name_en + ' (' + res.student.gr_number + ')!', 'success');
          state.showAddStudent = false;
          await loadStudents();
        } else {
          toast((res && res.error) || 'Enrollment failed.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admZakatForm') {
        await commitZakatDisbursement(panel);
        return;
      }

      if (form.id === 'admSafeerForm') {
        const fd = new FormData(form);
        const res = await getApi().post('/api/admin/zakat', {
          action: 'record_office_receipt',
          donorName: String(fd.get('donorName') || '').trim(),
          donorPhoneE164: String(fd.get('donorPhoneE164') || '').trim(),
          fundType: String(fd.get('fundType') || 'lillah'),
          amountInr: Number(fd.get('amountInr') || 0)
        });
        if (res && res.ok) {
          state.officeReceiptResult = res;
          toast('Office receipt ' + res.receiptNo + ' issued!', 'success');
          await loadZakat();
        } else {
          toast((res && res.error) || 'Could not issue office receipt.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admGateOtpForm') {
        const fd = new FormData(form);
        state.gateForm = {
          studentId: String(fd.get('studentId') || ''),
          otpCode: String(fd.get('otpCode') || '').trim(),
          cctvCamRef: String(fd.get('cctvCamRef') || 'CCTV-CAM-01').trim()
        };
        const res = await getApi().post('/api/admin/hostel', {
          action: 'verify_gate_otp',
          studentId: state.gateForm.studentId,
          otpCode: state.gateForm.otpCode,
          cctvCamRef: state.gateForm.cctvCamRef
        });
        if (res && res.ok) {
          state.gateFeedback = {
            ok: true,
            message: 'GATE OTP VERIFIED (' + res.cctvCamRef + '): ' + res.studentNameEn + ' departed with ' + res.pickupPerson + '. Live Matbakh count auto-synced to ' + res.liveStudentsToFeed + ' students!'
          };
          toast('Gate departure verified! Parent notified on WhatsApp.', 'success');
          await loadHostel();
        } else {
          state.gateFeedback = { ok: false, message: (res && res.error) || 'OTP verification denied.' };
          toast(state.gateFeedback.message, 'error');
        }
        render();
        return;
      }

      if (form.id === 'admMatbakhForm') {
        const fd = new FormData(form);
        const res = await getApi().post('/api/admin/hostel', {
          action: 'log_matbakh',
          mealSlot: String(fd.get('mealSlot') || 'evening_fruit'),
          txnKind: String(fd.get('txnKind') || 'daily_3meals_fruit_issue'),
          itemNameEn: String(fd.get('itemNameEn') || '').trim(),
          quantityKgL: Number(fd.get('quantityKgL') || 0),
          staffGuestCount: Number(fd.get('staffGuestCount') || 8),
          fundSource: 'matbakh_lillah'
        });
        if (res && res.ok) {
          toast('Matbakh logged for ' + res.totalPlates + ' total plates!', 'success');
          await loadHostel();
        } else {
          toast((res && res.error) || 'Could not log Matbakh entry.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admMedicalForm') {
        const fd = new FormData(form);
        const sev = String(fd.get('severityLevel') || 'campus_first_aid');
        const res = await getApi().post('/api/admin/hostel', {
          action: 'log_medical',
          studentId: String(fd.get('studentId') || ''),
          severityLevel: sev,
          symptomSummary: String(fd.get('symptomSummary') || '').trim(),
          medicineGiven: String(fd.get('medicineGiven') || '').trim(),
          clinicName: String(fd.get('clinicName') || 'Sulibele Primary Health Clinic').trim(),
          vehicleDispatched: sev === 'madrasa_vehicle_clinic' || sev === 'hoskote_hospital_urgent'
        });
        if (res && res.ok) {
          toast('Medical care logged & parent notified via WhatsApp!', 'success');
          await loadHostel();
        } else {
          toast((res && res.error) || 'Could not log medical care.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admTimetableForm') {
        const fd = new FormData(form);
        state.timetableForm = {
          roomCode: String(fd.get('roomCode') || 'HALL-HIFZ'),
          ustadId: String(fd.get('ustadId') || ''),
          subjectLabel: String(fd.get('subjectLabel') || '').trim(),
          subjectLabelUr: '',
          weekdayNum: String(fd.get('weekdayNum') || '1'),
          startTime: String(fd.get('startTime') || '06:00'),
          endTime: String(fd.get('endTime') || '07:00')
        };
        state.timetableClashError = '';
        const res = await getApi().post('/api/admin/ops', {
          action: 'add_timetable_slot',
          roomCode: state.timetableForm.roomCode,
          ustadId: state.timetableForm.ustadId,
          subjectLabel: state.timetableForm.subjectLabel,
          weekdayNum: Number(state.timetableForm.weekdayNum),
          startTime: state.timetableForm.startTime,
          endTime: state.timetableForm.endTime,
          autoMuteDnd: true
        });
        if (res && res.ok) {
          toast('Conflict-free timetable slot saved!', 'success');
          await loadOps();
        } else if (res && (res.status === 409 || res.code === 'TIMETABLE_CLASH')) {
          state.timetableClashError = res.error || 'Room or Ustad is already booked during this time window.';
          toast('HTTP 409 TIMETABLE_CLASH blocked overlapping slot!', 'warn');
        } else {
          toast((res && res.error) || 'Could not add timetable slot.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admExamForm') {
        const fd = new FormData(form);
        const res = await getApi().post('/api/admin/ops', {
          action: 'record_exam',
          studentId: String(fd.get('studentId') || ''),
          examMode: String(fd.get('examMode') || 'monthly_general_review'),
          subjectTitle: String(fd.get('subjectTitle') || '').trim(),
          marksObtained: Number(fd.get('marksObtained') || 0),
          maxMarks: 100
        });
        if (res && res.ok) {
          state.examResult = res;
          toast('Exam recorded (' + res.gradeTier + ')' + (res.anomalyFlag ? ' - Anomaly flagged!' : ''), res.anomalyFlag ? 'warn' : 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Could not record exam.', 'error');
        }
        render();
        return;
      }

      if (form.id === 'admSanadForm') {
        const fd = new FormData(form);
        const res = await getApi().post('/api/admin/ops', {
          action: 'issue_sanad',
          studentId: String(fd.get('studentId') || ''),
          credentialType: String(fd.get('credentialType') || 'sanad_hifz_quran')
        });
        if (res && res.ok) {
          state.sanadResult = res;
          toast('Signed OpenBadge v3 Sanad issued: ' + res.serialNo, 'success');
          await loadOps();
        } else {
          toast((res && res.error) || 'Could not issue Sanad.', 'error');
        }
        render();
      }
    });
  }

  function render() {
    const panel = getPanel();
    if (!panel) return;
    const user = currentUser();

    if (!canAccessAdminPortal(user)) {
      state.lastLoadedRole = '';
      panel.innerHTML = renderAuthGate(user);
      return;
    }

    // Automatically refresh data when role or user changes
    const roleKey = (user.userId || user.staffCode || '') + ':' + (user.activeRole || '');
    if (state.lastLoadedRole !== roleKey) {
      state.lastLoadedRole = roleKey;
      state.dashboard = null;
      state.studentsData = null;
      state.zakatData = null;
      state.hostelData = null;
      state.opsData = null;
      if ((user.activeRole === 'caretaker' || user.activeRole === 'watchman_24x7' || user.activeRole === 'medical_duty_ustad') &&
          (state.activeSubtab === 'adm_zakat' || state.activeSubtab === 'adm_ops')) {
        state.activeSubtab = 'adm_hostel';
      }
      loadActiveSubtabData().then(() => {
        if (getPanel()) render();
      });
    }

    let bodyHtml = '';
    if (state.activeSubtab === 'adm_kpi') {
      bodyHtml = renderKpiSubtab(user);
    } else if (state.activeSubtab === 'adm_students') {
      bodyHtml = renderStudentsSubtab(user);
    } else if (state.activeSubtab === 'adm_zakat') {
      bodyHtml = renderZakatSubtab(user);
    } else if (state.activeSubtab === 'adm_hostel') {
      bodyHtml = renderHostelSubtab();
    } else if (state.activeSubtab === 'adm_ops') {
      bodyHtml = renderOpsSubtab(user);
    }

    panel.innerHTML = renderAdminHeader(user) + bodyHtml;
  }

  async function init() {
    const panel = getPanel();
    if (!panel) return;
    if (!state.initialized) {
      bindEvents(panel);
      state.initialized = true;
    }
    render();
    if (canAccessAdminPortal(currentUser())) {
      await loadActiveSubtabData();
      render();
    }
  }

  global.MQWS_PORTAL_ADMIN = {
    init,
    render
  };
})(typeof window !== 'undefined' ? window : globalThis);
