/* Madrasa Markazul Quran Was Sunnah - Main 4-Portal Application Shell & Bootstrap */
(function initMQWSApp(global) {
  'use strict';

  const BARA_KEY = 'mqws_bara_font';
  const VALID_PORTALS = ['public', 'admin', 'ustad', 'parent'];
  const LANDMARK_SEL = 'header.topbar, nav.nav-strip, main#mainContent, footer.site-footer, #demoModeBanner';
  const FOCUSABLE_SEL =
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const ROLE_LABELS = {
    shariah_lead: { en: 'Shariah & Academic Lead', ur: 'مہتمم / شوریٰ ذمہ دار' },
    finance_admin: { en: 'Finance & Admin Lead', ur: 'ناظمِ مالیات و انتظامیہ' },
    campus_needs_lead: { en: 'Campus Needs & Hostel Lead', ur: 'ناظمِ ضروریات و دارالاقامہ' },
    ustad_hifz: { en: 'Ustad-e-Hifz', ur: 'استادِ حفظ' },
    ustad_nazirah_tajweed: { en: 'Ustad Nazirah / Tajweed', ur: 'استادِ ناظرہ و تجوید' },
    ustad_nios: { en: 'N.I.O.S. Teacher (1-10)', ur: 'این آئی او ایس معلم (1-10)' },
    senior_reviewing_ustad: { en: 'Senior Reviewing Ustad', ur: 'سینئر نگران استاد' },
    medical_duty_ustad: { en: 'Medical-Duty Ustad', ur: 'طبی نگران استاد' },
    caretaker: { en: 'Darul Iqamah Caretaker', ur: 'ناظمِ دارالاقامہ' },
    watchman_24x7: { en: '24/7 Gate Watchman', ur: '24/7 گیٹ چوکیدار' },
    advisory: { en: 'Shura Advisory', ur: 'مشیرِ شوریٰ' },
    parent: { en: 'Parent / Wali', ur: 'والدین / ولی' }
  };

  const ROLE_DEFAULT_PORTAL = {
    shariah_lead: 'admin',
    finance_admin: 'admin',
    campus_needs_lead: 'admin',
    advisory: 'admin',
    caretaker: 'admin',
    watchman_24x7: 'admin',
    medical_duty_ustad: 'admin',
    ustad_hifz: 'ustad',
    ustad_nazirah_tajweed: 'ustad',
    ustad_nios: 'ustad',
    senior_reviewing_ustad: 'ustad',
    parent: 'parent'
  };

  const PORTAL_SCRIPTS = {
    public: ['js/portal_public.js'],
    admin: ['js/portal_admin_tabs.js', 'js/portal_admin.js'],
    ustad: ['js/portal_ustad.js'],
    parent: ['js/portal_parent.js']
  };

  const FALLBACK_DEMO_CODES = {
    shura: 'STF-001',
    ustad: 'STF-004',
    caretaker: 'STF-009',
    watchman: 'STF-010',
    parent: 'PAR-001'
  };

  const MUTATION_LABELS = {
    attendance: { en: 'Attendance Roll Call', ur: 'روزانہ حاضری' },
    hifz_log: { en: 'Hifz Sabak / Manzil Log', ur: 'سبق / منزل اندراج' },
    hifz: { en: 'Hifz Sabak / Manzil Log', ur: 'سبق / منزل اندراج' },
    mushaf_mistake: { en: '15-Line Mushaf Pin', ur: '15 سطری مصحف نشان' },
    voice_log: { en: 'Ustad Voice Note', ur: 'استاد وائس نوٹ' },
    anjuman_log: { en: 'Weekly Anjuman Log', ur: 'ہفتہ وار انجمن اندراج' },
    callback_done: { en: 'Parent Callback Update', ur: 'والدین کال بیک' },
    sun_liya: { en: 'Parent Sun Liya Ack', ur: 'والدین سن لیا تصدیق' }
  };

  let activePortal = 'public';
  let preferredPortalOnAuth = null;
  let demoAccounts = [];
  let demoModeEnabled = false;
  let swRefreshing = false;
  let quickSearchCache = { loadedAt: 0, students: [], needs: [] };

  const initializedPortals = {};
  const scriptPromises = {};
  const portalPromises = {};
  const modalStack = [];

  function i18n() {
    return global.MQWS_I18N || {
      t: (_k, fb) => fb || _k,
      esc: (v) => String(v == null ? '' : v),
      fmtDate: (d) => String(d || '-'),
      lang: 'en',
      applyDOM: () => {}
    };
  }

  function api() { return global.MQWS_API; }
  function isUr() { return i18n().lang === 'ur'; }
  function bi(enText, urText) { return isUr() ? (urText || enText) : enText; }

  function renderHtml(el, html) {
    if (!el) return;
    if (typeof i18n().renderHtml === 'function') {
      i18n().renderHtml(el, html);
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    el.replaceChildren(range.createContextualFragment(String(html || '')));
  }

  function roleLabel(roleCode) {
    const entry = ROLE_LABELS[roleCode];
    return entry ? bi(entry.en, entry.ur) : String(roleCode || bi('Guest', 'مہمان'));
  }

  function cleanHash(raw) {
    const s = String(raw || '').trim();
    return s.startsWith('#') ? s.slice(1).trim() : s;
  }

  function getPortalModule(portalId) {
    if (portalId === 'public') return global.MQWS_PORTAL_PUBLIC || null;
    if (portalId === 'admin') return global.MQWS_PORTAL_ADMIN || null;
    if (portalId === 'ustad') return global.MQWS_PORTAL_USTAD || null;
    if (portalId === 'parent') return global.MQWS_PORTAL_PARENT || null;
    return null;
  }

  function isPortalReady(portalId) {
    if (portalId === 'admin') return Boolean(global.MQWS_ADMIN_TABS && global.MQWS_PORTAL_ADMIN);
    return Boolean(getPortalModule(portalId));
  }

  /* ------------------ SHARED BUTTON LOCK HELPER ------------------ */

  function collectButtons(targetEl) {
    if (!targetEl) return [];
    if (Array.isArray(targetEl)) return targetEl.filter(Boolean);
    if (targetEl.tagName === 'FORM') {
      const submits = Array.from(targetEl.querySelectorAll('button[type="submit"], input[type="submit"]'));
      return submits.length > 0 ? submits : Array.from(targetEl.querySelectorAll('button'));
    }
    return [targetEl];
  }

  async function withButtonLock(targetEl, asyncFn) {
    if (typeof asyncFn !== 'function') return null;
    const buttons = collectButtons(targetEl);
    if (buttons.some((b) => b.dataset && b.dataset.mqwsLocked === '1')) return null;
    const prev = buttons.map((btn) => ({ btn, disabled: Boolean(btn.disabled) }));
    buttons.forEach((btn) => {
      if (btn.dataset) btn.dataset.mqwsLocked = '1';
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.setAttribute('aria-busy', 'true');
    });
    try {
      return await asyncFn();
    } finally {
      prev.forEach((item) => {
        if (item.btn.dataset) delete item.btn.dataset.mqwsLocked;
        item.btn.disabled = item.disabled;
        item.btn.classList.remove('is-loading');
        item.btn.removeAttribute('aria-busy');
      });
    }
  }

  /* ------------------ TOAST NOTIFICATIONS ------------------ */

  function toast(message, type, opts) {
    const host = document.getElementById('toastHost');
    if (!host || !message) return;
    const options = opts || {};
    const kind = type || 'info';
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'success' ? ' toast-success' : (kind === 'warn' || kind === 'gold' ? ' toast-warn' : (kind === 'error' || kind === 'danger' ? ' toast-error' : '')));

    const span = document.createElement('span');
    span.textContent = String(message);
    el.appendChild(span);

    if (options.actionLabel && typeof options.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-gold btn-sm';
      btn.style.marginInlineStart = '10px';
      btn.textContent = String(options.actionLabel);
      btn.addEventListener('click', () => { options.onAction(); el.remove(); });
      el.appendChild(btn);
    }

    host.appendChild(el);
    while (host.children.length > 4) host.removeChild(host.firstChild);
    if (!options.sticky) {
      setTimeout(() => { if (el.parentNode === host) el.remove(); }, options.durationMs || (kind === 'error' ? 5200 : 3800));
    }
  }

  /* ------------------ WCAG 2.2 MODAL MANAGER (FOCUS TRAP + INERT) ------------------ */

  function setBackgroundInert(flag) {
    const nodes = document.querySelectorAll(LANDMARK_SEL);
    for (let i = 0; i < nodes.length; i += 1) nodes[i].inert = Boolean(flag);
  }

  function getFocusableInModal(modalEl) {
    if (!modalEl) return [];
    return Array.from(modalEl.querySelectorAll(FOCUSABLE_SEL)).filter((n) => n.offsetParent !== null || n === document.activeElement);
  }

  function openModal(modalEl, triggerEl) {
    if (!modalEl) return;
    const idx = modalStack.findIndex((item) => item.modalEl === modalEl);
    if (idx >= 0) modalStack.splice(idx, 1);
    modalStack.push({ modalEl, triggerEl: triggerEl || document.activeElement });

    modalEl.hidden = false;
    modalEl.setAttribute('aria-hidden', 'false');
    setBackgroundInert(true);
    if (modalEl.id === 'detailModal') document.body.classList.add('modal-detail-open');

    const focusTarget = modalEl.querySelector('[data-autofocus]') || getFocusableInModal(modalEl)[0] || modalEl.querySelector('.modal-card') || modalEl;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      if (!focusTarget.hasAttribute('tabindex') && !focusTarget.matches(FOCUSABLE_SEL)) focusTarget.setAttribute('tabindex', '-1');
      setTimeout(() => focusTarget.focus(), 20);
    }
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.hidden = true;
    modalEl.setAttribute('aria-hidden', 'true');

    let restored = null;
    const idx = modalStack.findIndex((item) => item.modalEl === modalEl);
    if (idx >= 0) {
      restored = modalStack[idx].triggerEl;
      modalStack.splice(idx, 1);
    }
    if (modalEl.id === 'detailModal') {
      document.body.classList.remove('modal-detail-open', 'printing-detail');
    }
    if (modalStack.length === 0) setBackgroundInert(false);
    if (restored && document.contains(restored) && typeof restored.focus === 'function') {
      setTimeout(() => restored.focus(), 10);
    }
  }

  function handleModalTabKey(event) {
    if (modalStack.length === 0) return;
    const top = modalStack[modalStack.length - 1].modalEl;
    const list = getFocusableInModal(top);
    if (list.length === 0) { event.preventDefault(); return; }
    const first = list[0];
    const last = list[list.length - 1];
    if (event.shiftKey && (document.activeElement === first || !top.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !top.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------ LAZY PORTAL SCRIPT LOADER ------------------ */

  function loadScriptOnce(src) {
    if (scriptPromises[src]) return scriptPromises[src];
    const existing = Array.from(document.scripts).find((s) => (s.getAttribute('src') || '') === src);
    if (existing && existing.dataset && existing.dataset.loaded === '1') return Promise.resolve(true);

    scriptPromises[src] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.addEventListener('load', () => { script.dataset.loaded = '1'; resolve(true); });
      script.addEventListener('error', () => { delete scriptPromises[src]; reject(new Error('Load failed: ' + src)); });
      document.head.appendChild(script);
    });
    return scriptPromises[src];
  }

  function renderPortalOfflineFallback(portalId) {
    const panel = document.getElementById('panel-' + portalId);
    if (!panel) return;
    const { esc } = i18n();
    renderHtml(
      panel,
      '<div class="card" style="max-width:640px;margin:24px auto;text-align:center;">' +
        '<h1 class="card-title">' + esc(bi('Portal Module Unavailable Offline', 'پورٹل ماڈیول آف لائن دستیاب نہیں')) + '</h1>' +
        '<p class="help-text">' + esc(bi('Connect once to cache this portal for offline use.', 'آف لائن استعمال کے لیے ایک بار انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔')) + '</p>' +
        '<button type="button" class="btn btn-emerald" data-retry-portal="' + esc(portalId) + '">' + esc(bi('Retry Loading Portal', 'دوبارہ لوڈ کریں')) + '</button>' +
      '</div>'
    );
  }

  async function ensurePortalLoaded(portalId) {
    const target = VALID_PORTALS.includes(portalId) ? portalId : 'public';
    if (isPortalReady(target)) return true;
    if (portalPromises[target]) return portalPromises[target];

    const panel = document.getElementById('panel-' + target);
    if (panel && panel.children.length === 0) {
      renderHtml(panel, '<div class="card loading-state">' + i18n().esc(bi('Loading portal workspace...', 'پورٹل لوڈ ہو رہا ہے...')) + '</div>');
    }

    const scripts = PORTAL_SCRIPTS[target] || [];
    portalPromises[target] = (async () => {
      try {
        for (let i = 0; i < scripts.length; i += 1) await loadScriptOnce(scripts[i]);
        return isPortalReady(target);
      } catch (_err) {
        delete portalPromises[target];
        renderPortalOfflineFallback(target);
        toast(bi('Could not load portal while offline.', 'آف لائن ہونے کی وجہ سے پورٹل لوڈ نہیں ہو سکا۔'), 'warn');
        return false;
      }
    })();
    return portalPromises[target];
  }

  /* ------------------ LAZY URDU FONT & TOPBAR SYNC ------------------ */

  function syncTopbarHeight() {
    const header = document.querySelector('.topbar');
    if (header) document.documentElement.style.setProperty('--topbar-h', header.offsetHeight + 'px');
  }

  function ensureUrduFontLoaded() {
    if (!isUr()) return;
    if (typeof i18n().loadUrduFont === 'function') i18n().loadUrduFont();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncTopbarHeight).catch(() => {});
  }

  function applyBaraMode(enabled) {
    const isOn = Boolean(enabled);
    document.body.classList.toggle('bara-font', isOn);
    const btn = document.getElementById('btnBara');
    if (btn) {
      btn.classList.toggle('active', isOn);
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    }
    try { if (global.localStorage) global.localStorage.setItem(BARA_KEY, isOn ? '1' : '0'); } catch (_e) { /* ignore */ }
    syncTopbarHeight();
  }

  /* ------------------ OFFLINE STATUS PILL & QUEUE INSPECTOR ------------------ */

  async function updateOfflineBadge(overrideCount) {
    const pill = document.getElementById('offlineStatusPill');
    const textEl = document.getElementById('offlineStatusText');
    const badgeEl = document.getElementById('syncPendingBadge');
    if (!pill || !textEl || !badgeEl) return;

    const online = api() ? api().isOnline() : navigator.onLine !== false;
    let pending = typeof overrideCount === 'number' ? overrideCount : 0;
    if (typeof overrideCount !== 'number' && api() && typeof api().getPendingCount === 'function') {
      try { pending = await api().getPendingCount(); } catch (_e) { pending = 0; }
    }

    pill.classList.toggle('is-online', online);
    pill.classList.toggle('is-offline', !online);
    pill.classList.toggle('has-pending', pending > 0);
    textEl.textContent = !online ? i18n().t('statusOffline', 'Offline') : (pending > 0 ? i18n().t('statusPending', 'Pending Sync') : i18n().t('statusOnline', 'Online'));
    badgeEl.textContent = String(pending);
    badgeEl.hidden = pending <= 0;

    const liveEl = document.getElementById('offlineLiveAnnouncer');
    if (liveEl) liveEl.textContent = textEl.textContent + (pending > 0 ? ' (' + pending + ')' : '');
  }

  function formatMutationSummary(item) {
    const p = (item && item.payload) || {};
    const parts = [p.studentNameEn || p.studentId, p.status, p.sabakSurah || p.surah, p.attendanceDate || p.date, p.tagType || p.mistakeTag].filter(Boolean);
    return parts.join(' - ') || (item.path || bi('Queued update', 'قطار شدہ اندراج'));
  }

  async function renderOfflineQueueModalBody() {
    const modal = document.getElementById('offlineQueueModal');
    const body = modal && modal.querySelector('#offlineQueueBody, .modal-body');
    if (!modal || !body) return modal;

    const { esc, fmtDate } = i18n();
    const online = api() ? api().isOnline() : navigator.onLine !== false;
    const items = api() && typeof api().getPendingItems === 'function' ? await api().getPendingItems() : [];
    const syncBtn = modal.querySelector('#btnRetrySyncAll');
    if (syncBtn) syncBtn.disabled = !online || items.length === 0;

    const statusBar =
      '<div class="row-between" style="margin-bottom:14px;">' +
        '<span class="badge ' + (online ? 'badge-em' : 'badge-red') + '">' +
          esc(online ? bi('Online - Ready to Sync', 'آن لائن - سنک کے لیے تیار') : bi('Offline - Saved on Device', 'آف لائن - ڈیوائس پر محفوظ')) +
        '</span>' +
        '<button type="button" id="btnQueueSyncAll" class="btn btn-emerald btn-sm"' + ((!online || items.length === 0) ? ' disabled' : '') + '>' +
          esc(bi('Sync All Now (' + items.length + ')', 'سب ابھی سنک کریں (' + items.length + ')')) +
        '</button>' +
      '</div>';

    const listHtml = items.length === 0
      ? '<div class="empty-state">' + esc(bi('All records are synced with the Sulibele Madrasa cloud database.', 'تمام ریکارڈ مدرسہ کے مرکزی ڈیٹابیس کے ساتھ سنک ہیں۔')) + '</div>'
      : '<div class="stack">' + items.map((item) => {
          const meta = MUTATION_LABELS[item.type] || { en: item.type || 'Record', ur: item.type || 'ریکارڈ' };
          const failed = Boolean(item.quarantined || item.lastError);
          return (
            '<div class="queue-item' + (failed ? ' is-quarantined' : '') + '">' +
              '<div><div class="row"><span class="badge ' + (failed ? 'badge-red' : 'badge-gold') + '">' + esc(bi(meta.en, meta.ur)) + '</span><span class="help-text ltr-keep">' + esc(fmtDate(item.createdAt)) + '</span></div>' +
              '<div style="font-size:13px;margin-top:4px;">' + esc(formatMutationSummary(item)) + '</div>' +
              (item.lastError ? '<div class="error-text" style="margin-top:4px;">' + esc(item.lastError) + '</div>' : '') + '</div>' +
              '<button type="button" class="btn btn-outline btn-sm" data-queue-discard="' + esc(item.clientMutationId) + '" aria-label="' + esc(bi('Discard ' + meta.en, 'حذف کریں')) + '">' + esc(bi('Discard', 'حذف کریں')) + '</button>' +
            '</div>'
          );
        }).join('') + '</div>';

    renderHtml(body, statusBar + listHtml);
    return modal;
  }

  async function openOfflineQueueModal(triggerEl) {
    const modal = await renderOfflineQueueModalBody();
    if (modal) openModal(modal, triggerEl);
  }

  /* ------------------ SESSION BAR, DEMO MODE & CHANGE PIN ------------------ */

  function renderSessionBar() {
    const bar = document.getElementById('userSessionBar');
    if (!bar) return;
    const { esc, t } = i18n();
    const user = api() ? api().user : null;

    if (!user) {
      renderHtml(bar, '<button type="button" id="btnOpenAuth" class="ctrl-btn ctrl-btn-gold" data-i18n="btnSignIn">' + esc(t('btnSignIn', 'Sign In / Switch Portal')) + '</button>');
      return;
    }

    const displayName = isUr() && user.fullNameUr ? user.fullNameUr : (user.fullNameEn || user.staffCode);
    const allowed = Array.isArray(user.allowedRoles) ? user.allowedRoles : [user.activeRole];
    const roleControlHtml = allowed.length > 1
      ? '<label for="activeRoleSelect" class="sr-only">' + esc(bi('Switch active campus role', 'فعال کیمپس رول تبدیل کریں')) + '</label>' +
        '<select id="activeRoleSelect" class="role-select">' +
          allowed.map((r) => '<option value="' + esc(r) + '"' + (r === user.activeRole ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>').join('') +
        '</select>'
      : '<span class="pill-gold">' + esc(roleLabel(user.activeRole)) + '</span>';

    renderHtml(
      bar,
      '<div class="session-pill"><strong class="' + (isUr() && user.fullNameUr ? 'urdu' : '') + '">' + esc(displayName) + '</strong>' + roleControlHtml + '</div>' +
      '<button type="button" id="btnChangePin" class="ctrl-btn" title="' + esc(bi('Change your campus PIN', 'اپنا پن تبدیل کریں')) + '">' + esc(bi('Change PIN', 'پن بدلیں')) + '</button>' +
      '<button type="button" id="btnOpenAuth" class="ctrl-btn" title="' + esc(bi('Switch Campus Account', 'اکاؤنٹ بدلیں')) + '">' + esc(bi('Switch', 'بدلیں')) + '</button>' +
      '<button type="button" id="btnSignOut" class="ctrl-btn" data-i18n="btnSignOut">' + esc(t('btnSignOut', 'Sign Out')) + '</button>'
    );
  }

  function syncDemoModeUi() {
    const banner = document.getElementById('demoModeBanner');
    if (banner) banner.hidden = !demoModeEnabled;

    const authModal = document.getElementById('authModal');
    const grid = document.getElementById('demoRoleGrid');
    const divider = authModal && authModal.querySelector('#authDemoDivider, .modal-divider');
    if (grid) grid.hidden = !demoModeEnabled;
    if (divider) divider.hidden = !demoModeEnabled;

    const form = document.getElementById('authPinForm');
    if (!form) return;
    let hint = form.querySelector('#authPinDemoHint');
    if (!demoModeEnabled) { if (hint) hint.hidden = true; return; }

    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'authPinDemoHint';
      hint.className = 'help-text field-full';
      const actions = form.querySelector('.form-actions');
      if (actions) form.insertBefore(hint, actions);
      else form.appendChild(hint);
    }
    hint.hidden = false;
    hint.textContent = bi('Demo Mode: Enter Staff ID (STF-001 to STF-010, PAR-001) + demo PIN 1447, or choose a role below.', 'ڈیمو موڈ: اسٹاف آئی ڈی اور ڈیمو پن 1447 درج کریں، یا نیچے رول منتخب کریں۔');
  }

  function renderDemoAccountsGrid() {
    syncDemoModeUi();
    const grid = document.getElementById('demoRoleGrid');
    if (!grid || !demoModeEnabled || !Array.isArray(demoAccounts) || demoAccounts.length === 0) return;

    const { esc } = i18n();
    renderHtml(grid, demoAccounts.map((acc) => {
      const code = acc.staff_code || acc.staffCode || '';
      const nameEn = acc.full_name_en || acc.fullNameEn || code;
      const nameUr = acc.full_name_ur || acc.fullNameUr || '';
      const rCode = acc.role_code || acc.roleCode || '';
      const targetPortal = ROLE_DEFAULT_PORTAL[rCode] || 'public';
      const tag = targetPortal === 'admin'
        ? bi('Portal 2: Admin', 'پورٹل 2: انتظامیہ')
        : (targetPortal === 'ustad' ? bi('Portal 3: Ustad', 'پورٹل 3: استاد') : bi('Portal 4: Parent', 'پورٹل 4: والدین'));
      const subText = (acc.title_en || roleLabel(rCode)) + ' (' + code + ' - ' + tag + ')';
      const parts = [
        '<button type="button" class="demo-role-btn" data-demo-staff-code="',
        esc(code),
        '" data-demo-portal="',
        esc(targetPortal),
        '">',
        '<strong>',
        esc(nameEn),
        '</strong>'
      ];
      if (nameUr) {
        parts.push('<span class="urdu" lang="ur">', esc(nameUr), '</span>');
      }
      parts.push('<span>', esc(subText), '</span>', '</button>');
      return parts.join('');
    }).join(''));
  }

  function setAuthError(msg) {
    const errEl = document.getElementById('authError');
    if (!errEl) return;
    errEl.textContent = msg ? String(msg) : '';
    errEl.hidden = !msg;
  }

  function openAuthModal(preferredPortal, triggerEl) {
    preferredPortalOnAuth = VALID_PORTALS.includes(preferredPortal) ? preferredPortal : null;
    setAuthError('');
    renderDemoAccountsGrid();
    openModal(document.getElementById('authModal'), triggerEl);
  }

  function closeAuthModal() {
    closeModal(document.getElementById('authModal'));
    setAuthError('');
  }

  function openChangePinModal(triggerEl) {
    if (!api() || !api().user) { openAuthModal(null, triggerEl); return; }
    const modal = document.getElementById('changePinModal');
    if (!modal) return;
    const errEl = modal.querySelector('#changePinError');
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
    const form = modal.querySelector('form');
    if (form) form.reset();
    openModal(modal, triggerEl);
  }

  async function handleChangePinSubmit(form) {
    const fd = new FormData(form);
    const currentPin = String(fd.get('currentPin') || '').trim();
    const newPin = String(fd.get('newPin') || '').trim();
    const confirmPin = String(fd.get('confirmNewPin') || fd.get('confirmPin') || newPin).trim();
    const errEl = document.getElementById('changePinError');
    const setErr = (m) => { if (errEl) { errEl.textContent = m; errEl.hidden = !m; } };

    setErr('');
    if (!currentPin || newPin.length < 4 || newPin.length > 8) { setErr(bi('Enter current PIN and a new 4 to 8 digit PIN.', 'موجودہ پن اور 4 تا 8 ہندسوں کا نیا پن درج کریں۔')); return; }
    if (newPin !== confirmPin) { setErr(bi('New PIN and confirmation do not match.', 'نیا پن اور تصدیقی پن ایک جیسے نہیں۔')); return; }
    if (newPin === currentPin) { setErr(bi('New PIN must differ from current PIN.', 'نیا پن موجودہ پن سے مختلف ہونا چاہیے۔')); return; }

    await withButtonLock(form, async () => {
      const res = await api().post('/api/auth/change-pin', { currentPin, newPin });
      if (!res || !res.ok) { setErr((res && res.error) || bi('Could not update PIN.', 'پن تبدیل نہیں ہو سکا۔')); return; }
      form.reset();
      closeModal(document.getElementById('changePinModal'));
      toast(bi('Campus PIN updated securely.', 'کیمپس پن محفوظ طریقے سے تبدیل ہو گیا۔'), 'success');
    });
  }

  /* ------------------ GLOBAL QUICK SEARCH (CTRL+K) ------------------ */

  async function refreshQuickSearchData() {
    if (Date.now() - quickSearchCache.loadedAt < 30000 && (quickSearchCache.students.length > 0 || quickSearchCache.needs.length > 0)) return;
    const jobs = [api().get('/api/public/overview', { cacheKey: 'public_overview' }).catch(() => null)];
    const user = api() ? api().user : null;
    if (user && user.activeRole !== 'parent') {
      jobs.push(api().get('/api/admin/students?status=active&track=all', { cacheKey: 'admin_students_active_all' }).catch(() => null));
    }
    const [ovRes, stuRes] = await Promise.all(jobs);
    quickSearchCache = {
      loadedAt: Date.now(),
      needs: (ovRes && Array.isArray(ovRes.needsBoard)) ? ovRes.needsBoard : [],
      students: (stuRes && Array.isArray(stuRes.students)) ? stuRes.students : []
    };
  }

  function renderQuickSearchResults(rawQuery) {
    const host = document.getElementById('quickSearchResults');
    if (!host) return;
    const { esc } = i18n();
    const q = String(rawQuery || '').trim().toLowerCase();
    const items = [];

    if (q.length >= 4 && (q.startsWith('mqws-') || q.startsWith('sanad-'))) {
      items.push('<button type="button" class="quick-search-item" data-qs-action="verify" data-qs-val="' + esc(rawQuery.trim()) + '"><strong>' + esc(bi('Verify: ', 'تصدیق: ') + rawQuery.trim()) + '</strong><span class="badge badge-em">QR</span></button>');
    }
    quickSearchCache.students.filter((s) => !q || [s.gr_number, s.full_name_en, s.full_name_ur, s.current_surah, s.room_code].join(' ').toLowerCase().includes(q)).slice(0, 6).forEach((s) => {
      items.push('<button type="button" class="quick-search-item" data-qs-action="student" data-qs-val="' + esc(s.id) + '"><div><strong>' + esc(s.gr_number + ' - ' + s.full_name_en) + '</strong><div class="help-text">' + esc((s.program_track || '') + ' | ' + (s.current_surah || '-') + ' | ' + (s.room_code || '-')) + '</div></div><span class="badge badge-gold">' + esc(bi('360 Profile', 'پروفائل')) + '</span></button>');
    });
    quickSearchCache.needs.filter((n) => !q || [n.title_en, n.title_ur, n.category].join(' ').toLowerCase().includes(q)).slice(0, 4).forEach((n) => {
      items.push('<button type="button" class="quick-search-item" data-qs-action="need" data-qs-val="' + esc(n.id) + '"><div><strong>' + esc(bi(n.title_en, n.title_ur || n.title_en)) + '</strong><div class="help-text">' + esc(bi('Campus Needs Board', 'کیمپس ضروریات بورڈ')) + '</div></div><span class="badge badge-blue">' + esc((n.progressPct || 0) + '%') + '</span></button>');
    });
    items.push('<button type="button" class="quick-search-item" data-qs-action="pub-tab" data-qs-val="pub_verify"><div><strong>' + esc(bi('QR Receipt & Sanad Verifier', 'QR رسید اور سند تصدیق')) + '</strong></div><span class="badge badge-em">QR</span></button>');

    renderHtml(host, items.join(''));
  }

  async function openQuickSearch(triggerEl) {
    const modal = document.getElementById('quickSearchModal');
    if (!modal) return;
    openModal(modal, triggerEl);
    const input = document.getElementById('quickSearchInput');
    if (input) { input.value = ''; setTimeout(() => input.focus(), 25); }
    await refreshQuickSearchData();
    renderQuickSearchResults('');
  }

  async function handleQuickSearchPick(action, value) {
    closeModal(document.getElementById('quickSearchModal'));
    if (action === 'verify' || action === 'need' || action === 'pub-tab') {
      await switchPortal('public');
      const pub = global.MQWS_PORTAL_PUBLIC;
      if (!pub) return;
      if (action === 'verify' && typeof pub.openVerify === 'function') pub.openVerify(value);
      else if (action === 'need' && typeof pub.selectNeed === 'function') pub.selectNeed(value);
      else if (action === 'pub-tab' && typeof pub.openSubtab === 'function') pub.openSubtab(value);
      return;
    }
    if (action === 'student') {
      const role = api() && api().user ? api().user.activeRole : '';
      const dest = ROLE_DEFAULT_PORTAL[role] === 'ustad' ? 'ustad' : 'admin';
      await switchPortal(dest);
      if (dest === 'admin' && global.MQWS_PORTAL_ADMIN && typeof global.MQWS_PORTAL_ADMIN.openStudentDrawer === 'function') {
        global.MQWS_PORTAL_ADMIN.openStudentDrawer(value);
      } else if (dest === 'ustad') {
        const panel = document.getElementById('panel-ustad');
        const btn = panel && Array.from(panel.querySelectorAll('[data-student-id]')).find((el) => el.getAttribute('data-student-id') === value);
        if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  /* ------------------ DETAIL MODAL & 4-PORTAL SWITCHING ------------------ */

  function openDetailModal(title, htmlContent, triggerEl) {
    const modal = document.getElementById('detailModal');
    const titleEl = document.getElementById('detailModalTitle');
    const bodyEl = document.getElementById('detailModalBody');
    if (!modal || !titleEl || !bodyEl) return;
    titleEl.textContent = String(title || i18n().t('detailModalTitle', 'Official Document Preview'));
    renderHtml(bodyEl, htmlContent || '');
    openModal(modal, triggerEl);
  }

  function closeDetailModal() { closeModal(document.getElementById('detailModal')); }

  async function renderActivePortal(reloadData) {
    const loaded = await ensurePortalLoaded(activePortal);
    if (!loaded) return;
    const mod = getPortalModule(activePortal);
    if (!mod) return;
    if ((!initializedPortals[activePortal] || Boolean(reloadData)) && typeof mod.init === 'function') {
      initializedPortals[activePortal] = true;
      await mod.init();
      return;
    }
    if (typeof mod.render === 'function') mod.render();
  }

  async function switchPortal(portalId, opts) {
    const target = VALID_PORTALS.includes(portalId) ? portalId : 'public';
    const options = opts || {};
    activePortal = target;

    const nav = document.getElementById('portalNav');
    if (nav) {
      nav.querySelectorAll('.tab-btn[data-portal]').forEach((btn) => {
        const isTarget = btn.getAttribute('data-portal') === target;
        btn.classList.toggle('active', isTarget);
        btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
        btn.setAttribute('tabindex', isTarget ? '0' : '-1');
      });
    }

    VALID_PORTALS.forEach((pid) => {
      const panel = document.getElementById('panel-' + pid);
      if (panel) panel.classList.toggle('active', pid === target);
    });

    if (!options.skipHash && global.location.hash !== '#' + target) {
      try { global.history.replaceState(null, '', '#' + target); } catch (_e) { global.location.hash = '#' + target; }
    }
    await renderActivePortal(true);
  }

  /* ------------------ AUTH ACTIONS ------------------ */

  async function loginAsDemo(staffCode, targetPortal, triggerEl) {
    if (!staffCode) return { ok: false, error: 'Missing staff code' };
    setAuthError('');
    return withButtonLock(triggerEl, async () => {
      const res = await api().post('/api/auth/login', { demoStaffCode: staffCode });
      if (!res || !res.ok || !res.user) {
        const msg = (res && res.error) || bi('Sign-in failed.', 'سائن ان ناکام ہو گیا۔');
        setAuthError(msg);
        toast(msg, 'error');
        return res;
      }
      api().setSession({ user: res.user, csrfToken: res.csrfToken });
      quickSearchCache.loadedAt = 0;
      renderSessionBar();
      closeAuthModal();
      const dest = (VALID_PORTALS.includes(targetPortal) && targetPortal) || preferredPortalOnAuth || ROLE_DEFAULT_PORTAL[res.user.activeRole] || activePortal;
      preferredPortalOnAuth = null;
      toast(bi('Signed in as ', 'سائن ان ہو گیا: ') + (res.user.fullNameEn || res.user.staffCode), 'success');
      await switchPortal(dest);
      return res;
    });
  }

  async function handlePinSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const staffCode = (document.getElementById('authPhone') || {}).value?.trim() || '';
    const pin = (document.getElementById('authPin') || {}).value?.trim() || '';
    if (!staffCode || !pin) { setAuthError(bi('Enter registered mobile / staff ID and PIN.', 'رجسٹرڈ موبائل / اسٹاف آئی ڈی اور پن درج کریں۔')); return; }

    setAuthError('');
    await withButtonLock(form, async () => {
      const res = await api().post('/api/auth/login', { staffCode, pin });
      if (!res || !res.ok || !res.user) { setAuthError((res && res.error) || bi('Invalid Staff ID or PIN.', 'غلط اسٹاف آئی ڈی یا پن۔')); return; }
      api().setSession({ user: res.user, csrfToken: res.csrfToken });
      quickSearchCache.loadedAt = 0;
      const pinEl = document.getElementById('authPin');
      if (pinEl) pinEl.value = '';
      renderSessionBar();
      closeAuthModal();
      const dest = preferredPortalOnAuth || ROLE_DEFAULT_PORTAL[res.user.activeRole] || activePortal;
      preferredPortalOnAuth = null;
      toast(bi('Welcome, ', 'خوش آمدید، ') + (res.user.fullNameEn || res.user.staffCode), 'success');
      await switchPortal(dest);
    });
  }

  async function handleSwitchRole(targetRole) {
    if (!targetRole) return;
    const res = await api().post('/api/auth/switch-role', { targetRole });
    if (!res || !res.ok || !res.user) { toast((res && res.error) || bi('Could not switch role.', 'رول تبدیل نہیں ہو سکا۔'), 'error'); renderSessionBar(); return; }
    api().setSession({ user: res.user, csrfToken: res.csrfToken });
    quickSearchCache.loadedAt = 0;
    renderSessionBar();
    toast(bi('Active role: ', 'فعال رول: ') + roleLabel(res.user.activeRole), 'success');
    const suggested = ROLE_DEFAULT_PORTAL[res.user.activeRole];
    if (suggested && activePortal !== 'public' && suggested !== activePortal) await switchPortal(suggested);
    else await renderActivePortal(true);
  }

  async function handleSignOut() {
    await api().post('/api/auth/logout', {});
    api().clearSession();
    quickSearchCache = { loadedAt: 0, students: [], needs: [] };
    renderSessionBar();
    toast(bi('Signed out safely.', 'بحفاظت سائن آؤٹ ہو گیا۔'), 'info');
    await renderActivePortal(true);
  }

  async function refreshAll() {
    await updateOfflineBadge();
    renderSessionBar();
    await renderActivePortal(true);
  }

  /* ------------------ SERVICE WORKER UPDATE FLOW ------------------ */

  function promptSwReload(worker) {
    toast(bi('A newer version of the Madrasa app is ready.', 'مدرسہ ایپ کا نیا ورژن دستیاب ہے۔'), 'gold', {
      sticky: true,
      actionLabel: bi('Update Now', 'اپ ڈیٹ کریں'),
      onAction: () => { worker.postMessage({ type: 'SKIP_WAITING' }); global.location.reload(); }
    });
  }

  function watchInstallingWorker(worker) {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) promptSwReload(worker);
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swRefreshing) return;
      swRefreshing = true;
      global.location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => watchInstallingWorker(reg.installing));
    }).catch(() => {});
  }

  /* ------------------ EVENTS & KEYBOARD NAVIGATION ------------------ */

  function handlePortalNavKeydown(event) {
    const nav = document.getElementById('portalNav');
    if (!nav) return;
    const tabs = Array.from(nav.querySelectorAll('.tab-btn[data-portal]'));
    const cur = tabs.indexOf(event.target.closest('.tab-btn[data-portal]'));
    if (cur < 0) return;

    const rtl = document.documentElement.dir === 'rtl';
    let next = -1;
    if (event.key === 'ArrowRight') next = (cur + (rtl ? -1 : 1) + tabs.length) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (cur + (rtl ? 1 : -1) + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;

    event.preventDefault();
    tabs[next].focus();
    switchPortal(tabs[next].getAttribute('data-portal'));
  }

  async function handleQueueModalClick(target) {
    const discardBtn = target.closest('[data-queue-discard]');
    if (discardBtn) {
      await api().removePendingItem(discardBtn.getAttribute('data-queue-discard'));
      toast(bi('Removed item from offline queue.', 'آف لائن قطار سے اندراج حذف کر دیا گیا۔'), 'info');
      await renderOfflineQueueModalBody();
      return true;
    }
    const syncBtn = target.closest('#btnQueueSyncAll, #btnRetrySyncAll');
    if (syncBtn) {
      await withButtonLock(syncBtn, async () => {
        const res = await api().syncNow();
        await updateOfflineBadge(res && typeof res.remaining === 'number' ? res.remaining : undefined);
        await renderOfflineQueueModalBody();
        if (res && res.ok) { toast(bi('Synced ' + (res.synced || 0) + ' offline record(s).', (res.synced || 0) + ' آف لائن ریکارڈ سنک ہو گئے۔'), 'success'); await renderActivePortal(true); }
        else toast((res && res.error) || bi('Some offline records could not sync yet.', 'کچھ آف لائن ریکارڈ ابھی سنک نہیں ہو سکے۔'), 'warn');
      });
      return true;
    }
    if (target.closest('#btnClearQuarantined')) {
      const items = typeof api().getPendingItems === 'function' ? await api().getPendingItems() : [];
      const failed = items.filter((it) => it && (it.quarantined || it.lastError));
      for (let i = 0; i < failed.length; i += 1) await api().removePendingItem(failed[i].clientMutationId);
      await renderOfflineQueueModalBody();
      toast(bi('Cleared ' + failed.length + ' failed item(s).', failed.length + ' ناکام اندراج حذف کر دیے گئے۔'), 'info');
      return true;
    }
    return false;
  }

  async function handleDocumentClick(event) {
    const target = event.target;
    if (target && target.classList && target.classList.contains('modal-backdrop')) { closeModal(target); return; }
    const closeBtn = target.closest('.modal-close, [data-close-modal]');
    if (closeBtn) { closeModal(closeBtn.closest('.modal-backdrop')); return; }
    if (target.closest('#btnPrintDetail')) {
      document.body.classList.add('printing-detail');
      global.print();
      setTimeout(() => document.body.classList.remove('printing-detail'), 1200);
      return;
    }
    const demoBtn = target.closest('#authModal .demo-role-btn');
    if (demoBtn) {
      const code = demoBtn.getAttribute('data-demo-staff-code') || FALLBACK_DEMO_CODES[demoBtn.getAttribute('data-demo-role')] || '';
      if (code) loginAsDemo(code, preferredPortalOnAuth || demoBtn.getAttribute('data-demo-portal') || '', demoBtn);
      return;
    }
    if (await handleQueueModalClick(target)) return;
    const qsItem = target.closest('[data-qs-action]');
    if (qsItem) handleQuickSearchPick(qsItem.getAttribute('data-qs-action'), qsItem.getAttribute('data-qs-val') || '');
  }

  function bindGlobalEvents() {
    const nav = document.getElementById('portalNav');
    if (nav) {
      nav.addEventListener('click', (e) => { const b = e.target.closest('.tab-btn[data-portal]'); if (b) switchPortal(b.getAttribute('data-portal')); });
      nav.addEventListener('keydown', handlePortalNavKeydown);
    }
    const main = document.getElementById('mainContent');
    if (main) main.addEventListener('click', (e) => { const b = e.target.closest('[data-retry-portal]'); if (b) switchPortal(b.getAttribute('data-retry-portal')); });

    const btnLang = document.getElementById('btnLang');
    if (btnLang) btnLang.addEventListener('click', () => { i18n().lang = isUr() ? 'en' : 'ur'; ensureUrduFontLoaded(); renderSessionBar(); syncDemoModeUi(); updateOfflineBadge(); renderActivePortal(false); syncTopbarHeight(); });
    const btnBara = document.getElementById('btnBara');
    if (btnBara) btnBara.addEventListener('click', () => applyBaraMode(!document.body.classList.contains('bara-font')));
    const pill = document.getElementById('offlineStatusPill');
    if (pill) pill.addEventListener('click', () => openOfflineQueueModal(pill));
    const qsBtn = document.getElementById('quickSearchBtn');
    if (qsBtn) qsBtn.addEventListener('click', () => openQuickSearch(qsBtn));

    const bar = document.getElementById('userSessionBar');
    if (bar) {
      bar.addEventListener('click', (e) => {
        if (e.target.closest('#btnOpenAuth')) openAuthModal(null, e.target.closest('#btnOpenAuth'));
        else if (e.target.closest('#btnChangePin')) openChangePinModal(e.target.closest('#btnChangePin'));
        else if (e.target.closest('#btnSignOut')) handleSignOut();
      });
      bar.addEventListener('change', (e) => { const s = e.target.closest('#activeRoleSelect'); if (s) handleSwitchRole(s.value); });
    }

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (!f || f.tagName !== 'FORM') return;
      if (f.id === 'authPinForm') handlePinSubmit(e);
      else if (f.id === 'changePinForm') { e.preventDefault(); handleChangePinSubmit(f); }
    });
    document.addEventListener('input', (e) => { if (e.target && e.target.id === 'quickSearchInput') renderQuickSearchResults(e.target.value); });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k') { e.preventDefault(); openQuickSearch(document.activeElement); return; }
      if (e.key === 'Escape' && modalStack.length > 0) { closeModal(modalStack[modalStack.length - 1].modalEl); return; }
      if (e.key === 'Tab' && modalStack.length > 0) handleModalTabKey(e);
    });

    global.addEventListener('hashchange', () => { const h = cleanHash(global.location.hash); if (VALID_PORTALS.includes(h) && h !== activePortal) switchPortal(h, { skipHash: true }); });
    global.addEventListener('afterprint', () => document.body.classList.remove('printing-detail'));
    global.addEventListener('mqws:sync-updated', (e) => {
      const d = (e && e.detail) || {};
      updateOfflineBadge(typeof d.pendingCount === 'number' ? d.pendingCount : d.remaining);
      if (d.synced > 0) toast(i18n().t('syncSuccessToast', 'Offline records synced to Madrasa cloud database.'), 'success');
    });
    global.addEventListener('mqws:network-change', (e) => {
      const online = e && e.detail ? Boolean(e.detail.online) : api().isOnline();
      updateOfflineBadge();
      toast(online ? bi('Signal restored! Checking offline queue...', 'سگنل بحال ہو گیا!') : bi('Offline Mode active: actions save locally.', 'آف لائن موڈ فعال: اندراج مقامی محفوظ ہوں گے۔'), online ? 'success' : 'warn');
    });
    global.addEventListener('mqws:session-updated', () => renderSessionBar());
    global.addEventListener('resize', syncTopbarHeight);
  }

  /* ------------------ BOOTSTRAP ------------------ */

  async function bootstrap() {
    registerServiceWorker();
    bindGlobalEvents();
    try { if (global.localStorage && global.localStorage.getItem(BARA_KEY) === '1') applyBaraMode(true); } catch (_e) { /* ignore */ }
    i18n().applyDOM();
    ensureUrduFontLoaded();
    syncTopbarHeight();
    await updateOfflineBadge();

    try {
      const me = await api().refreshSession();
      if (me && typeof me === 'object') {
        demoModeEnabled = me.demoMode === true;
        demoAccounts = Array.isArray(me.demoAccounts) ? me.demoAccounts : [];
      }
    } catch (_e) {
      demoModeEnabled = false;
    }

    renderSessionBar();
    renderDemoAccountsGrid();
    const initialHash = cleanHash(global.location.hash);
    await switchPortal(VALID_PORTALS.includes(initialHash) ? initialHash : 'public', { skipHash: true });
    syncTopbarHeight();
  }

  global.MQWS_APP = {
    toast, openModal, closeModal, openAuthModal, closeAuthModal,
    openDetailModal, closeDetailModal, openChangePinModal,
    openOfflineQueueModal, openQuickSearch, switchPortal,
    ensurePortalLoaded, loginAsDemo, refreshAll, withButtonLock,
    roleLabel, syncTopbarHeight,
    get activePortal() { return activePortal; },
    get demoAccounts() { return demoAccounts; },
    get demoMode() { return demoModeEnabled; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap);
  else bootstrap();
})(typeof window !== 'undefined' ? window : globalThis);
