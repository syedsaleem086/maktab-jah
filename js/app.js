/* Madrasa Markazul Quran Was Sunnah - Main 4-Portal Application Shell & Bootstrap */
(function initMQWSApp(global) {
  'use strict';

  const BARA_KEY = 'mqws_bara_font';
  const VALID_PORTALS = ['public', 'admin', 'ustad', 'parent'];

  const ROLE_LABELS = {
    shariah_lead: 'Shariah & Academic Lead',
    finance_admin: 'Finance & Admin Lead',
    campus_needs_lead: 'Campus Needs & Hostel Lead',
    ustad_hifz: 'Ustad-e-Hifz',
    ustad_nazirah_tajweed: 'Ustad Nazirah / Tajweed',
    ustad_nios: 'N.I.O.S. Teacher (1-10)',
    senior_reviewing_ustad: 'Senior Reviewing Ustad',
    medical_duty_ustad: 'Medical-Duty Ustad',
    caretaker: 'Darul Iqamah Caretaker',
    watchman_24x7: '24/7 Gate Watchman',
    advisory: 'Shura Advisory',
    parent: 'Parent / Wali'
  };

  const ROLE_DEFAULT_PORTAL = {
    shariah_lead: 'admin',
    finance_admin: 'admin',
    campus_needs_lead: 'admin',
    advisory: 'admin',
    caretaker: 'admin',
    watchman_24x7: 'admin',
    ustad_hifz: 'ustad',
    ustad_nazirah_tajweed: 'ustad',
    ustad_nios: 'ustad',
    senior_reviewing_ustad: 'ustad',
    medical_duty_ustad: 'ustad',
    parent: 'parent'
  };

  const FALLBACK_DEMO_CODES = {
    shura: 'STF-001',
    ustad: 'STF-004',
    caretaker: 'STF-009',
    watchman: 'STF-010',
    parent: 'PAR-001'
  };

  let activePortal = 'public';
  let preferredPortalOnAuth = null;
  let demoAccounts = [];
  let demoModeEnabled = true;
  const initializedPortals = {};

  function i18n() {
    return global.MQWS_I18N || {
      t: (_k, fb) => fb || _k,
      esc: (v) => String(v == null ? '' : v),
      lang: 'en',
      applyDOM: () => {}
    };
  }

  function api() {
    return global.MQWS_API;
  }

  function roleLabel(roleCode) {
    return ROLE_LABELS[roleCode] || String(roleCode || 'Guest');
  }

  function getPortalModule(portalId) {
    if (portalId === 'public') return global.MQWS_PORTAL_PUBLIC;
    if (portalId === 'admin') return global.MQWS_PORTAL_ADMIN;
    if (portalId === 'ustad') return global.MQWS_PORTAL_USTAD;
    if (portalId === 'parent') return global.MQWS_PORTAL_PARENT;
    return null;
  }

  /* ------------------ TOAST NOTIFICATIONS ------------------ */

  function toast(message, type) {
    const host = document.getElementById('toastHost');
    if (!host || !message) return;

    const kind = type || 'info';
    const el = document.createElement('div');
    el.className = 'toast';
    if (kind === 'success') el.classList.add('toast-success');
    else if (kind === 'warn' || kind === 'warning' || kind === 'gold') el.classList.add('toast-warn');
    else if (kind === 'error' || kind === 'danger') el.classList.add('toast-error');

    el.textContent = String(message);
    host.appendChild(el);

    while (host.children.length > 4) {
      host.removeChild(host.firstChild);
    }

    const ttl = kind === 'error' ? 5200 : 3800;
    setTimeout(() => {
      if (el.parentNode === host) {
        host.removeChild(el);
      }
    }, ttl);
  }

  /* ------------------ OFFLINE & SYNC STATUS PILL ------------------ */

  async function updateOfflineBadge(overrideCount) {
    const pill = document.getElementById('offlineStatusPill');
    const textEl = document.getElementById('offlineStatusText');
    const badgeEl = document.getElementById('syncPendingBadge');
    if (!pill || !textEl || !badgeEl) return;

    const online = api() ? api().isOnline() : navigator.onLine !== false;
    let pending = typeof overrideCount === 'number' ? overrideCount : 0;
    if (typeof overrideCount !== 'number' && api() && typeof api().getPendingCount === 'function') {
      try {
        pending = await api().getPendingCount();
      } catch (_err) {
        pending = 0;
      }
    }

    pill.classList.toggle('is-online', online);
    pill.classList.toggle('is-offline', !online);
    pill.classList.toggle('has-pending', pending > 0);

    if (!online) {
      textEl.textContent = i18n().t('statusOffline', 'Offline');
    } else if (pending > 0) {
      textEl.textContent = i18n().t('statusPending', 'Pending Sync');
    } else {
      textEl.textContent = i18n().t('statusOnline', 'Online');
    }

    if (pending > 0) {
      badgeEl.textContent = String(pending);
      badgeEl.hidden = false;
    } else {
      badgeEl.textContent = '0';
      badgeEl.hidden = true;
    }
  }

  /* ------------------ USER SESSION BAR ------------------ */

  function renderSessionBar() {
    const bar = document.getElementById('userSessionBar');
    if (!bar) return;

    const { esc, t } = i18n();
    const user = api() ? api().user : null;

    if (!user) {
      bar.innerHTML =
        '<button type="button" id="btnOpenAuth" class="ctrl-btn ctrl-btn-gold" data-i18n="btnSignIn">' +
        esc(t('btnSignIn', 'Sign In / Switch Portal')) +
        '</button>';
      return;
    }

    const displayName = i18n().lang === 'ur' && user.fullNameUr ? user.fullNameUr : user.fullNameEn || user.staffCode;
    const isUrName = i18n().lang === 'ur' && Boolean(user.fullNameUr);
    const allowed = Array.isArray(user.allowedRoles) ? user.allowedRoles : [user.activeRole];
    const hasMultiRoles = allowed.length > 1;

    let roleControlHtml = '';
    if (hasMultiRoles) {
      const optionsHtml = allowed
        .map((r) => {
          const sel = r === user.activeRole ? ' selected' : '';
          return '<option value="' + esc(r) + '"' + sel + '>' + esc(roleLabel(r)) + '</option>';
        })
        .join('');
      roleControlHtml =
        '<select id="activeRoleSelect" class="role-select" aria-label="Switch active campus role" title="Switch Role">' +
        optionsHtml +
        '</select>';
    } else {
      roleControlHtml = '<span class="pill-gold">' + esc(roleLabel(user.activeRole)) + '</span>';
    }

    bar.innerHTML =
      '<div class="session-pill">' +
      '<strong class="' + (isUrName ? 'urdu' : '') + '">' + esc(displayName) + '</strong>' +
      roleControlHtml +
      '</div>' +
      '<button type="button" id="btnOpenAuth" class="ctrl-btn" title="Switch Campus Account">' +
      esc(i18n().lang === 'ur' ? 'اکاؤنٹ بدلیں' : 'Switch') +
      '</button>' +
      '<button type="button" id="btnSignOut" class="ctrl-btn" data-i18n="btnSignOut">' +
      esc(t('btnSignOut', 'Sign Out')) +
      '</button>';
  }

  /* ------------------ DEMO ROLE GRID & AUTH MODAL ------------------ */

  function renderDemoAccountsGrid() {
    const grid = document.getElementById('demoRoleGrid');
    if (!grid) return;

    const { esc } = i18n();

    if (!demoModeEnabled) {
      grid.innerHTML =
        '<div class="help-text">Quick Demo Login is disabled on this production server. Please use your Staff ID / Phone and PIN.</div>';
      return;
    }

    if (!Array.isArray(demoAccounts) || demoAccounts.length === 0) {
      return;
    }

    grid.innerHTML = demoAccounts
      .map((acc) => {
        const code = acc.staff_code || acc.staffCode || '';
        const nameEn = acc.full_name_en || acc.fullNameEn || code;
        const nameUr = acc.full_name_ur || acc.fullNameUr || '';
        const title = acc.title_en || acc.titleEn || roleLabel(acc.role_code || acc.roleCode);
        const rCode = acc.role_code || acc.roleCode || '';
        const targetPortal = ROLE_DEFAULT_PORTAL[rCode] || 'public';
        const portalTag =
          targetPortal === 'admin'
            ? 'Portal 2: Admin'
            : targetPortal === 'ustad'
              ? 'Portal 3: Ustad'
              : 'Portal 4: Parent';

        return (
          '<button type="button" class="demo-role-btn" data-demo-staff-code="' +
          esc(code) +
          '" data-demo-portal="' +
          esc(targetPortal) +
          '">' +
          '<strong>' +
          esc(nameEn) +
          '</strong>' +
          (nameUr ? '<span class="urdu" lang="ur">' + esc(nameUr) + '</span>' : '') +
          '<span>' +
          esc(title) +
          ' (' +
          esc(code) +
          ' - ' +
          esc(portalTag) +
          ')</span>' +
          '</button>'
        );
      })
      .join('');
  }

  function ensureAuthPinHint() {
    const form = document.getElementById('authPinForm');
    if (!form || form.querySelector('#authPinDemoHint')) return;
    const hint = document.createElement('div');
    hint.id = 'authPinDemoHint';
    hint.className = 'help-text field-full';
    hint.textContent =
      'Campus Demo Hint: Enter any Staff ID (STF-001 to STF-010, PAR-001) or registered phone with default PIN 1447, or tap a role card below.';
    const actions = form.querySelector('.form-actions');
    if (actions) {
      form.insertBefore(hint, actions);
    } else {
      form.appendChild(hint);
    }
  }

  function setAuthError(msg) {
    const errEl = document.getElementById('authError');
    if (!errEl) return;
    if (!msg) {
      errEl.textContent = '';
      errEl.hidden = true;
    } else {
      errEl.textContent = String(msg);
      errEl.hidden = false;
    }
  }

  function openAuthModal(preferredPortal) {
    preferredPortalOnAuth = VALID_PORTALS.includes(preferredPortal) ? preferredPortal : null;
    setAuthError('');
    ensureAuthPinHint();
    renderDemoAccountsGrid();
    const modal = document.getElementById('authModal');
    if (modal) {
      modal.hidden = false;
      const phoneInput = document.getElementById('authPhone');
      if (phoneInput) {
        setTimeout(() => phoneInput.focus(), 30);
      }
    }
  }

  function closeAuthModal() {
    const modal = document.getElementById('authModal');
    if (modal) {
      modal.hidden = true;
    }
    setAuthError('');
  }

  /* ------------------ PRINTABLE DETAIL MODAL ------------------ */

  function openDetailModal(title, htmlContent) {
    const modal = document.getElementById('detailModal');
    const titleEl = document.getElementById('detailModalTitle');
    const bodyEl = document.getElementById('detailModalBody');
    if (!modal || !titleEl || !bodyEl) return;

    titleEl.textContent = String(title || i18n().t('detailModalTitle', 'Official Document Preview'));
    bodyEl.innerHTML = htmlContent || '';
    modal.hidden = false;
  }

  function closeDetailModal() {
    const modal = document.getElementById('detailModal');
    if (modal) {
      modal.hidden = true;
    }
    document.body.classList.remove('printing-detail');
  }

  /* ------------------ 4-PORTAL SWITCHING & RENDERING ------------------ */

  async function renderActivePortal(reloadData) {
    const mod = getPortalModule(activePortal);
    if (!mod) return;
    const needsInitOrReload = !initializedPortals[activePortal] || Boolean(reloadData);
    if (needsInitOrReload && typeof mod.init === 'function') {
      initializedPortals[activePortal] = true;
      try {
        await mod.init();
      } catch (err) {
        console.error('Portal init error (' + activePortal + '):', err);
      }
      return;
    }
    if (typeof mod.render === 'function') {
      try {
        mod.render();
      } catch (err) {
        console.error('Portal render error (' + activePortal + '):', err);
      }
    }
  }

  function switchPortal(portalId, opts) {
    const target = VALID_PORTALS.includes(portalId) ? portalId : 'public';
    const options = opts || {};
    activePortal = target;

    const nav = document.getElementById('portalNav');
    if (nav) {
      const buttons = nav.querySelectorAll('.tab-btn[data-portal]');
      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        const isTarget = btn.getAttribute('data-portal') === target;
        btn.classList.toggle('active', isTarget);
        btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
      }
    }

    for (let i = 0; i < VALID_PORTALS.length; i += 1) {
      const pid = VALID_PORTALS[i];
      const panel = document.getElementById('panel-' + pid);
      if (panel) {
        panel.classList.toggle('active', pid === target);
      }
    }

    if (!options.skipHash) {
      const desiredHash = '#' + target;
      if (global.location.hash !== desiredHash) {
        try {
          global.history.replaceState(null, '', desiredHash);
        } catch (_err) {
          global.location.hash = desiredHash;
        }
      }
    }

    renderActivePortal(true);
  }

  /* ------------------ AUTH ACTIONS ------------------ */

  async function loginAsDemo(staffCode, targetPortal) {
    if (!staffCode) return { ok: false, error: 'Missing staff code' };
    setAuthError('');

    const res = await api().post('/api/auth/login', { demoStaffCode: staffCode });
    if (!res || !res.ok || !res.user) {
      const msg = (res && res.error) || 'Sign-in failed. Please check connection.';
      setAuthError(msg);
      toast(msg, 'error');
      return res;
    }

    api().setSession({ user: res.user, csrfToken: res.csrfToken });
    renderSessionBar();
    closeAuthModal();

    const dest =
      (VALID_PORTALS.includes(targetPortal) && targetPortal) ||
      preferredPortalOnAuth ||
      ROLE_DEFAULT_PORTAL[res.user.activeRole] ||
      activePortal;
    preferredPortalOnAuth = null;

    toast('Signed in as ' + (res.user.fullNameEn || res.user.staffCode) + ' (' + roleLabel(res.user.activeRole) + ')', 'success');
    switchPortal(dest);
    return res;
  }

  async function handlePinSubmit(event) {
    event.preventDefault();
    const phoneInput = document.getElementById('authPhone');
    const pinInput = document.getElementById('authPin');
    const submitBtn = document.getElementById('btnAuthSubmit');
    if (!phoneInput || !pinInput) return;

    const staffCode = phoneInput.value.trim();
    const pin = pinInput.value.trim();
    if (!staffCode || !pin) {
      setAuthError('Please enter your registered mobile / staff ID and PIN.');
      return;
    }

    setAuthError('');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await api().post('/api/auth/login', { staffCode, pin });
      if (!res || !res.ok || !res.user) {
        setAuthError((res && res.error) || 'Invalid Staff ID / Phone or PIN.');
        return;
      }

      api().setSession({ user: res.user, csrfToken: res.csrfToken });
      pinInput.value = '';
      renderSessionBar();
      closeAuthModal();

      const dest =
        preferredPortalOnAuth ||
        ROLE_DEFAULT_PORTAL[res.user.activeRole] ||
        activePortal;
      preferredPortalOnAuth = null;

      toast('Welcome, ' + (res.user.fullNameEn || res.user.staffCode), 'success');
      switchPortal(dest);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function handleSwitchRole(targetRole) {
    if (!targetRole) return;
    const res = await api().post('/api/auth/switch-role', { targetRole });
    if (!res || !res.ok || !res.user) {
      toast((res && res.error) || 'Could not switch role.', 'error');
      renderSessionBar();
      return;
    }
    api().setSession({ user: res.user, csrfToken: res.csrfToken });
    renderSessionBar();
    toast('Switched active role to ' + roleLabel(res.user.activeRole), 'success');

    const suggested = ROLE_DEFAULT_PORTAL[res.user.activeRole];
    if (suggested && activePortal !== 'public' && suggested !== activePortal) {
      switchPortal(suggested);
    } else {
      renderActivePortal(true);
    }
  }

  async function handleSignOut() {
    await api().post('/api/auth/logout', {});
    api().clearSession();
    renderSessionBar();
    toast('Signed out safely.', 'info');
    renderActivePortal(true);
  }

  /* ------------------ ACCESSIBILITY: BARA TEXT & TOPBAR HEIGHT ------------------ */

  function applyBaraMode(enabled) {
    const isOn = Boolean(enabled);
    document.body.classList.toggle('bara-font', isOn);
    const btn = document.getElementById('btnBara');
    if (btn) {
      btn.classList.toggle('active', isOn);
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    }
    try {
      if (global.localStorage) {
        global.localStorage.setItem(BARA_KEY, isOn ? '1' : '0');
      }
    } catch (_err) {
      /* ignore */
    }
    syncTopbarHeight();
  }

  function syncTopbarHeight() {
    const header = document.querySelector('.topbar');
    if (header) {
      document.documentElement.style.setProperty('--topbar-h', header.offsetHeight + 'px');
    }
  }

  async function refreshAll() {
    await updateOfflineBadge();
    renderSessionBar();
    await renderActivePortal(true);
  }

  /* ------------------ SERVICE WORKER REGISTRATION ------------------ */

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch((err) => {
        console.warn('Service Worker registration skipped:', err && err.message ? err.message : err);
      });
    }
  }

  /* ------------------ WIRE ALL GLOBAL LISTENERS ------------------ */

  function bindGlobalEvents() {
    // 4-Portal Navigation
    const portalNav = document.getElementById('portalNav');
    if (portalNav) {
      portalNav.addEventListener('click', (event) => {
        const btn = event.target.closest('.tab-btn[data-portal]');
        if (!btn) return;
        const portalId = btn.getAttribute('data-portal');
        switchPortal(portalId);
      });
    }

    // Hash change sync
    global.addEventListener('hashchange', () => {
      const h = (global.location.hash || '').replace(/^#/, '').trim();
      if (VALID_PORTALS.includes(h) && h !== activePortal) {
        switchPortal(h, { skipHash: true });
      }
    });

    // Language toggle (EN / Urdu RTL)
    const btnLang = document.getElementById('btnLang');
    if (btnLang) {
      btnLang.addEventListener('click', () => {
        const nextLang = i18n().lang === 'ur' ? 'en' : 'ur';
        i18n().lang = nextLang;
        renderSessionBar();
        updateOfflineBadge();
        renderActivePortal(false);
        syncTopbarHeight();
      });
    }

    // Elder-Friendly A+ Larger Text mode
    const btnBara = document.getElementById('btnBara');
    if (btnBara) {
      btnBara.addEventListener('click', () => {
        applyBaraMode(!document.body.classList.contains('bara-font'));
      });
    }

    // Offline status pill -> manual sync trigger
    const offlinePill = document.getElementById('offlineStatusPill');
    if (offlinePill) {
      offlinePill.addEventListener('click', async () => {
        if (!api().isOnline()) {
          toast('Device is currently offline. Queued records are safely saved in IndexedDB and will sync automatically when signal returns.', 'warn');
          return;
        }
        const pendingBefore = await api().getPendingCount();
        if (pendingBefore === 0) {
          toast('Online & fully synced with Sulibele Madrasa cloud database.', 'success');
          return;
        }
        const textEl = document.getElementById('offlineStatusText');
        if (textEl) textEl.textContent = i18n().t('statusSyncing', 'Syncing...');
        const res = await api().syncNow();
        await updateOfflineBadge(res && typeof res.remaining === 'number' ? res.remaining : undefined);
        if (res && res.ok) {
          toast(
            'Synced ' + (res.synced || 0) + ' offline record(s)' + (res.duplicates ? ' (' + res.duplicates + ' already applied)' : '') + '.',
            'success'
          );
          renderActivePortal(true);
        } else {
          toast((res && res.error) || 'Some offline records could not sync yet.', 'warn');
        }
      });
    }

    // Session bar delegated events (Sign In / Switch Role / Sign Out)
    const sessionBar = document.getElementById('userSessionBar');
    if (sessionBar) {
      sessionBar.addEventListener('click', (event) => {
        if (event.target.closest('#btnOpenAuth')) {
          openAuthModal();
        } else if (event.target.closest('#btnSignOut')) {
          handleSignOut();
        }
      });
      sessionBar.addEventListener('change', (event) => {
        const sel = event.target.closest('#activeRoleSelect');
        if (sel) {
          handleSwitchRole(sel.value);
        }
      });
    }

    // Auth Modal events
    const authModal = document.getElementById('authModal');
    if (authModal) {
      authModal.addEventListener('click', (event) => {
        if (event.target === authModal || event.target.closest('#btnCloseAuthModal')) {
          closeAuthModal();
          return;
        }
        const demoBtn = event.target.closest('.demo-role-btn');
        if (demoBtn) {
          const staffCode =
            demoBtn.getAttribute('data-demo-staff-code') ||
            FALLBACK_DEMO_CODES[demoBtn.getAttribute('data-demo-role')] ||
            '';
          const portalHint = demoBtn.getAttribute('data-demo-portal') || '';
          if (staffCode) {
            loginAsDemo(staffCode, preferredPortalOnAuth || portalHint);
          }
        }
      });
    }

    const authPinForm = document.getElementById('authPinForm');
    if (authPinForm) {
      authPinForm.addEventListener('submit', handlePinSubmit);
    }

    // Detail Modal events
    const detailModal = document.getElementById('detailModal');
    if (detailModal) {
      detailModal.addEventListener('click', (event) => {
        if (event.target === detailModal || event.target.closest('#btnCloseDetailModal')) {
          closeDetailModal();
          return;
        }
        if (event.target.closest('#btnPrintDetail')) {
          document.body.classList.add('printing-detail');
          global.print();
          setTimeout(() => document.body.classList.remove('printing-detail'), 1200);
        }
      });
    }

    global.addEventListener('afterprint', () => {
      document.body.classList.remove('printing-detail');
    });

    // Escape closes active modal
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const dModal = document.getElementById('detailModal');
      if (dModal && !dModal.hidden) {
        closeDetailModal();
        return;
      }
      const aModal = document.getElementById('authModal');
      if (aModal && !aModal.hidden) {
        closeAuthModal();
      }
    });

    // Network & Offline Sync Events
    global.addEventListener('mqws:sync-updated', (event) => {
      const detail = (event && event.detail) || {};
      const count = typeof detail.pendingCount === 'number' ? detail.pendingCount : detail.remaining;
      updateOfflineBadge(count);
      if (detail.synced && detail.synced > 0) {
        toast(i18n().t('syncSuccessToast', 'Offline records synced to Madrasa cloud database.'), 'success');
      }
    });

    global.addEventListener('mqws:network-change', (event) => {
      const online = event && event.detail ? Boolean(event.detail.online) : api().isOnline();
      updateOfflineBadge();
      if (online) {
        toast('Signal restored! Checking pending offline queue...', 'success');
      } else {
        toast('Offline Mode active: Attendance, Sabaq & Sun Liya actions will queue safely on this device.', 'warn');
      }
    });

    global.addEventListener('mqws:session-updated', () => {
      renderSessionBar();
    });

    global.addEventListener('resize', syncTopbarHeight);
  }

  /* ------------------ BOOTSTRAP ------------------ */

  async function bootstrap() {
    registerServiceWorker();
    bindGlobalEvents();
    ensureAuthPinHint();

    // Restore elder-friendly larger text preference
    try {
      if (global.localStorage && global.localStorage.getItem(BARA_KEY) === '1') {
        applyBaraMode(true);
      }
    } catch (_err) {
      /* ignore */
    }

    syncTopbarHeight();
    i18n().applyDOM();
    await updateOfflineBadge();

    // Load auth session + demo role list from /api/auth/me
    try {
      const me = await api().refreshSession();
      if (me && typeof me === 'object') {
        demoModeEnabled = me.demoMode !== false;
        if (Array.isArray(me.demoAccounts)) {
          demoAccounts = me.demoAccounts;
        }
      }
    } catch (_err) {
      /* offline boot still works cleanly */
    }

    renderSessionBar();
    renderDemoAccountsGrid();

    // Resolve initial portal from URL hash
    const initialHash = (global.location.hash || '').replace(/^#/, '').trim();
    const initialPortal = VALID_PORTALS.includes(initialHash) ? initialHash : 'public';
    switchPortal(initialPortal, { skipHash: true });
    syncTopbarHeight();
  }

  global.MQWS_APP = {
    toast,
    openAuthModal,
    closeAuthModal,
    openDetailModal,
    closeDetailModal,
    switchPortal,
    loginAsDemo,
    refreshAll,
    get activePortal() {
      return activePortal;
    },
    get demoAccounts() {
      return demoAccounts;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(typeof window !== 'undefined' ? window : globalThis);
