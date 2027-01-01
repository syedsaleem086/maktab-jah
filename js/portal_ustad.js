/* Madrasa Markazul Quran Was Sunnah - Portal 3: Offline-First Elder-Friendly Ustad App */
(function initMQWSPortalUstad(global) {
  'use strict';

  const ALLOWED_ROLES = [
    'shariah_lead',
    'finance_admin',
    'campus_needs_lead',
    'advisory',
    'ustad_hifz',
    'ustad_nazirah_tajweed',
    'ustad_nios',
    'senior_reviewing_ustad',
    'medical_duty_ustad'
  ];

  const REVIEW_ROLES = [
    'senior_reviewing_ustad',
    'shariah_lead',
    'finance_admin',
    'campus_needs_lead',
    'advisory'
  ];

  const ATTENDANCE_CYCLE = [
    'present',
    'absent',
    'late',
    'home_leave_otp',
    'clinic_vehicle_visit'
  ];

  const ATTENDANCE_META = {
    present: { label: 'Present', cls: 'btn-emerald', badge: 'badge-em' },
    absent: { label: 'Absent', cls: 'btn-danger', badge: 'badge-red' },
    late: { label: 'Late', cls: 'btn-gold', badge: 'badge-gold' },
    home_leave_otp: { label: 'Home Leave', cls: 'btn-outline', badge: 'badge-blue' },
    clinic_vehicle_visit: { label: 'Clinic', cls: 'btn-gold', badge: 'badge-gold' }
  };

  const MISTAKE_CYCLE = ['', 'memory_blank', 'tajweed_madd', 'harakat_slip', 'luqma'];

  const MISTAKE_STYLES = {
    memory_blank: {
      label: 'Memory Blank (Red)',
      short: 'Atak',
      style: 'background:#FEE2E2;border-color:#DC2626;color:#7F1D1D'
    },
    tajweed_madd: {
      label: 'Tajweed / Madd (Gold)',
      short: 'Tajweed',
      style: 'background:#FEF3C7;border-color:#D97706;color:#78350F'
    },
    harakat_slip: {
      label: 'Harakat Slip (Orange)',
      short: 'Harakat',
      style: 'background:#FFEDD5;border-color:#EA580C;color:#9A3412'
    },
    luqma: {
      label: 'Luqma Prompt (Blue)',
      short: 'Luqma',
      style: 'background:#DBEAFE;border-color:#2563EB;color:#1E3A8A'
    }
  };

  const VOICE_SAMPLES = [
    {
      label: 'Urdu Hifz Sample (Bilal - Para 29)',
      text: 'بلال کا آج پارہ ۲۹، آٹھ سطر سبق، منزل پارہ ۲۷، ایک تجوید غلطی، ممتاز'
    },
    {
      label: 'English/Roman Sample (Abdullah - Para 24)',
      text: 'Abdullah Para 24 12 lines sabaq 2 pages sabqi manzil para 21 0 mistakes Mumtaz'
    },
    {
      label: 'Weekly Anjuman Sample (Syed Hamza)',
      text: 'Syed Hamza Haftawar Anjuman Taqreer Mumtaz'
    }
  ];

  const state = {
    initialized: false,
    loading: false,
    error: '',
    activeSubtab: 'ust_roll',
    track: 'all',
    sessionCode: 'fajr_hifz',
    dateIso: new Date().toISOString().slice(0, 10),
    data: null,
    rollDraft: {},
    selectedStudentId: '',
    selectedSurahKey: 'surah_67',
    wordPins: {},
    resolvePinIds: {},
    graceLogs: [],
    graceTimerId: null,
    voiceTranscript: VOICE_SAMPLES[0].text,
    voiceRecording: false,
    voiceRecognition: null,
    voiceParsed: null,
    qaidaStudentId: '',
    showPhase2: false,
    lastCognitiveLoad: null
  };

  function i18n() {
    return global.MQWS_I18N;
  }

  function api() {
    return global.MQWS_API;
  }

  function app() {
    return global.MQWS_APP;
  }

  function panel() {
    return document.getElementById('panel-ustad');
  }

  function esc(val) {
    return i18n().esc(val);
  }

  function isUrdu() {
    return i18n().lang === 'ur';
  }

  function isAuthorized() {
    const user = api() && api().user;
    return Boolean(user && ALLOWED_ROLES.includes(user.activeRole));
  }

  function canLogMonthlyReview() {
    const user = api() && api().user;
    return Boolean(user && REVIEW_ROLES.includes(user.activeRole));
  }

  function getStudents() {
    return (state.data && Array.isArray(state.data.students) ? state.data.students : []);
  }

  function getCurrentStudent() {
    const list = getStudents();
    if (list.length === 0) return null;
    const found = list.find((s) => s.id === state.selectedStudentId);
    if (found) return found;
    const firstHifz = list.find((s) => s.program_track === 'hifz') || list[0];
    state.selectedStudentId = firstHifz.id;
    return firstHifz;
  }

  function formatCountdown(seconds) {
    const sec = Math.max(0, Math.floor(Number(seconds) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function trackName(t) {
    const map = {
      hifz: 'Hifz',
      nazirah_qaida: 'Nazirah/Qaida',
      tajweed: 'Tajweed'
    };
    return map[t] || String(t || '');
  }

  /* ------------------ LIVE 5-MINUTE UNDO GRACE TIMER ------------------ */

  function syncGraceTimer() {
    if (state.graceTimerId) {
      clearInterval(state.graceTimerId);
      state.graceTimerId = null;
    }

    const active = state.graceLogs.filter((g) => Date.parse(g.notifyAfterUtc) > Date.now());
    state.graceLogs = active;
    if (active.length === 0) return;

    state.graceTimerId = setInterval(() => {
      const now = Date.now();
      let anyExpired = false;
      for (let i = 0; i < state.graceLogs.length; i += 1) {
        const g = state.graceLogs[i];
        const rem = Math.max(0, Math.floor((Date.parse(g.notifyAfterUtc) - now) / 1000));
        const el = document.querySelector('[data-grace-countdown="' + g.logId + '"]');
        if (el) {
          el.textContent = formatCountdown(rem) + ' left before Parent WhatsApp sends';
        }
        if (rem <= 0) {
          anyExpired = true;
        }
      }
      if (anyExpired) {
        state.graceLogs = state.graceLogs.filter((g) => Date.parse(g.notifyAfterUtc) > Date.now());
        if (state.graceLogs.length === 0) {
          clearInterval(state.graceTimerId);
          state.graceTimerId = null;
        }
        render();
      }
    }, 1000);
  }

  function upsertGraceLog(entry) {
    state.graceLogs = [entry].concat(state.graceLogs.filter((g) => g.logId !== entry.logId));
    syncGraceTimer();
  }

  /* ------------------ DATA LOADER ------------------ */

  async function loadHalqah(silent) {
    if (!isAuthorized()) return;
    if (!silent) {
      state.loading = true;
      state.error = '';
      render();
    }

    const qs =
      '?track=' +
      encodeURIComponent(state.track) +
      '&session=' +
      encodeURIComponent(state.sessionCode) +
      '&date=' +
      encodeURIComponent(state.dateIso);

    const res = await api().get('/api/ustad/halqah' + qs, {
      cacheKey: 'ustad_halqah_' + state.track + '_' + state.sessionCode
    });
    state.loading = false;

    if (!res || res.ok === false) {
      state.error = (res && res.error) || 'Could not load Ustad Halqah roster.';
      render();
      return;
    }

    state.data = res;
    state.error = '';
    if (res.todayIso) {
      state.dateIso = res.todayIso;
    }

    // Initialize attendance roll defaults (present by default unless marked otherwise)
    const nextDraft = {};
    const students = getStudents();
    for (let i = 0; i < students.length; i += 1) {
      const s = students[i];
      const existing = s.todayAttendanceStatus;
      if (existing && existing !== 'unmarked' && ATTENDANCE_META[existing]) {
        nextDraft[s.id] = existing;
      } else if (s.hostelPresenceState === 'approved_home_leave_otp') {
        nextDraft[s.id] = 'home_leave_otp';
      } else if (s.hostelPresenceState === 'clinic_vehicle_trip') {
        nextDraft[s.id] = 'clinic_vehicle_visit';
      } else {
        nextDraft[s.id] = 'present';
      }
    }
    state.rollDraft = nextDraft;

    // Populate server active 5-minute grace logs
    if (Array.isArray(res.activeGraceLogs)) {
      const mapped = res.activeGraceLogs
        .filter((g) => g.notify_after_utc && Date.parse(g.notify_after_utc) > Date.now())
        .map((g) => ({
          logId: g.id,
          studentId: g.student_id,
          studentNameEn: g.student_name_en || 'Student',
          paraNo: g.para_no,
          surahName: g.surah_name,
          sabaqLines: g.sabaq_lines,
          gradeLabel: g.grade_label,
          notifyAfterUtc: g.notify_after_utc
        }));
      if (mapped.length > 0) {
        state.graceLogs = mapped;
        syncGraceTimer();
      }
    }

    if (students.length > 0 && !students.some((s) => s.id === state.selectedStudentId)) {
      const firstHifz = students.find((s) => s.program_track === 'hifz') || students[0];
      state.selectedStudentId = firstHifz.id;
    }

    if (!state.qaidaStudentId && students.length > 0) {
      const firstQaida =
        students.find((s) => s.program_track === 'nazirah_qaida' || s.program_track === 'tajweed') ||
        students[0];
      state.qaidaStudentId = firstQaida.id;
    }

    render();
  }

  /* ------------------ RENDER: SIGNED-OUT PROMPT ------------------ */

  function renderSignInGate() {
    return (
      '<div class="hero">' +
      '<div>' +
      '<span class="pill-gold">Portal 3 - Offline-First Elder-Friendly Ustad App</span>' +
      '<h1>Asatiza Classroom &amp; Halqah Workspace</h1>' +
      '<p>Built for 55+ senior Asatiza with 52dp+ touch targets, 1-tap roll call, Rs. 30 QR cards, 15-line AlQuran Neo Mushaf mistake pinning, 64dp Urdu Voice-to-Sabaq, 5-minute Undo grace bar, and full Sulibele offline IndexedDB sync.</p>' +
      '<div class="stack" style="max-width:520px">' +
      '<button type="button" class="btn btn-gold btn-lg" style="min-height:54px" data-action="quick-ustad-login" data-staff-code="STF-004">Sign In as Maulana Zubair [Hifz Ustad]</button>' +
      '<button type="button" class="btn btn-emerald btn-lg" style="min-height:54px;border:1px solid var(--gold-light)" data-action="quick-ustad-login" data-staff-code="STF-005">Sign In as Qari Imran [Nazirah/Tajweed]</button>' +
      '<button type="button" class="btn btn-ghost btn-lg" style="min-height:54px" data-action="quick-ustad-login" data-staff-code="STF-006">Sign In as Janab Shahbaz [N.I.O.S.]</button>' +
      '</div>' +
      '<div class="row" style="margin-top:12px">' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="quick-ustad-login" data-staff-code="STF-007">Senior Reviewing Ustad (Maulana Abdul Basit)</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="open-auth">Other Staff / PIN Login</button>' +
      '</div>' +
      '</div>' +
      '<div class="hero-stats">' +
      '<div class="stat-box"><div class="stat-val">34 Active</div><div class="stat-lbl">14 Hifz &bull; 13 Nazirah &bull; 7 Tajweed</div></div>' +
      '<div class="stat-box"><div class="stat-val">5-Min Undo</div><div class="stat-lbl">Grace Window Before WhatsApp</div></div>' +
      '<div class="stat-box"><div class="stat-val">AlQuran Neo</div><div class="stat-lbl">15-Line Dual-Madd Mushaf</div></div>' +
      '<div class="stat-box"><div class="stat-val">Works Offline</div><div class="stat-lbl">Auto-Syncs on Sulibele 4G</div></div>' +
      '</div>' +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 1 (1-TAP HALQAH ROLL CALL) ------------------ */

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

    const trackPills = [
      { id: 'all', label: 'All 34' },
      { id: 'hifz', label: 'Hifz 14' },
      { id: 'nazirah_qaida', label: 'Nazirah/Qaida 13' },
      { id: 'tajweed', label: 'Tajweed 7' }
    ]
      .map(
        (tr) =>
          '<button type="button" class="btn ' +
          (state.track === tr.id ? 'btn-emerald' : 'btn-outline') +
          '" style="min-height:48px" data-action="set-track" data-track="' +
          esc(tr.id) +
          '">' +
          esc(tr.label) +
          '</button>'
      )
      .join('');

    const qrOptions = students
      .filter((s) => s.nfc_qr_uid)
      .map(
        (s) =>
          '<option value="' +
          esc(s.nfc_qr_uid) +
          '">' +
          esc(s.nfc_qr_uid) +
          ' - ' +
          esc(s.full_name_en) +
          '</option>'
      )
      .join('');

    const rosterRows =
      students.length === 0
        ? '<div class="empty-state">No active students in this track filter.</div>'
        : '<div class="stack">' +
          students
            .map((s) => {
              const curStatus = state.rollDraft[s.id] || 'present';
              const meta = ATTENDANCE_META[curStatus] || ATTENDANCE_META.present;
              return (
                '<div class="row-between" style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface)">' +
                '<div>' +
                '<div style="font-size:16px;font-weight:800;color:var(--emerald-dark)">' +
                esc(s.full_name_en) +
                (s.full_name_ur
                  ? ' <span class="urdu" lang="ur" style="font-weight:400;margin-inline-start:8px;color:var(--ink)">' +
                    esc(s.full_name_ur) +
                    '</span>'
                  : '') +
                '</div>' +
                '<div class="help-text">' +
                esc(s.gr_number) +
                ' &bull; ' +
                esc(trackName(s.program_track)) +
                ' &bull; N.I.O.S. Class ' +
                esc(s.nios_class) +
                (s.hostelRoomCode ? ' &bull; Room ' + esc(s.hostelRoomCode) : '') +
                (s.nfc_qr_uid ? ' &bull; <span class="ltr-keep">' + esc(s.nfc_qr_uid) + '</span>' : '') +
                '</div>' +
                '</div>' +
                '<button type="button" class="btn ' +
                meta.cls +
                '" style="min-height:54px;min-width:152px;font-size:15px" data-action="cycle-att" data-student-id="' +
                esc(s.id) +
                '">' +
                esc(meta.label) +
                '</button>' +
                '</div>'
              );
            })
            .join('') +
          '</div>';

    return (
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">1-Tap Halqah Roll Call</h3>' +
      '<div class="help-text">Students default to Present. Tap any giant pill to cycle: Present &rarr; Absent &rarr; Late &rarr; Home Leave &rarr; Clinic.</div>' +
      '</div>' +
      '<button type="button" class="btn ' +
      (autoMute ? 'btn-emerald' : 'btn-outline') +
      '" style="min-height:52px" data-action="toggle-auto-mute">' +
      (autoMute
        ? 'Khanqah Masjid &amp; Halqah Auto-Mute: ON'
        : 'Khanqah Masjid &amp; Halqah Auto-Mute: OFF') +
      '</button>' +
      '</div>' +

      '<div class="row-between" style="margin-bottom:14px">' +
      '<div class="row">' +
      trackPills +
      '</div>' +
      '<div class="row">' +
      '<select id="ustadSessionSelect" class="select" style="min-height:48px;min-width:220px" aria-label="Select Halqah Session">' +
      '<option value="fajr_hifz"' + (state.sessionCode === 'fajr_hifz' ? ' selected' : '') + '>Fajr Hifz Halqah (fajr_hifz)</option>' +
      '<option value="morning_nios_1_10"' + (state.sessionCode === 'morning_nios_1_10' ? ' selected' : '') + '>Morning N.I.O.S. Class 1-10</option>' +
      '<option value="asr_tajweed_nazirah"' + (state.sessionCode === 'asr_tajweed_nazirah' ? ' selected' : '') + '>Asr Tajweed &amp; Nazirah</option>' +
      '<option value="weekly_anjuman"' + (state.sessionCode === 'weekly_anjuman' ? ' selected' : '') + '>Weekly Anjuman</option>' +
      '<option value="sports_day"' + (state.sessionCode === 'sports_day' ? ' selected' : '') + '>Campus Sports Day</option>' +
      '</select>' +
      '<input type="date" id="ustadRollDate" class="input ltr-keep" style="min-height:48px;width:auto" value="' +
      esc(state.dateIso) +
      '" aria-label="Roll Call Date" />' +
      '</div>' +
      '</div>' +

      /* Rs. 30 Campus QR Card Tap Bar */
      '<div style="background:var(--gold-soft);border:1px solid var(--gold-border);border-radius:12px;padding:14px;margin-bottom:16px">' +
      '<div class="field-label" style="margin-bottom:8px;color:#451A03">Rs. 30 Laminated Campus QR Card Tap Bar (Zero Student Smartphones!)</div>' +
      '<form id="ustadQrScanForm" class="row">' +
      '<input type="text" id="ustadQrInput" name="qrCardUid" class="input ltr-keep" style="min-height:48px;max-width:220px" placeholder="e.g. QR-MQWS-H01" />' +
      '<select id="ustadQrQuickSelect" class="select" style="min-height:48px;max-width:290px" aria-label="1-Tap Quick QR Card Select">' +
      '<option value="">-- 1-Tap Quick Scan Card --</option>' +
      qrOptions +
      '</select>' +
      '<button type="submit" class="btn btn-gold" style="min-height:48px">Scan Card Present</button>' +
      '</form>' +
      '</div>' +

      '<div class="row-between" style="margin-bottom:14px">' +
      '<div class="row">' +
      '<span class="badge badge-em">Present: ' + esc(presentCount) + '</span>' +
      '<span class="badge badge-red">Absent: ' + esc(absentCount) + '</span>' +
      '<span class="badge badge-blue">Showing: ' + esc(students.length) + ' Student(s)</span>' +
      '</div>' +
      '<button type="button" class="btn btn-emerald btn-lg" style="min-height:54px" data-action="save-roll-call">Save Roll Call (Works Offline!)</button>' +
      '</div>' +

      rosterRows +

      '<div style="margin-top:16px">' +
      '<button type="button" class="btn btn-emerald btn-lg btn-block" style="min-height:56px" data-action="save-roll-call">Save Roll Call (Works Offline!)</button>' +
      '</div>' +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 2 (4-MIN SWIPE HIFZ & 15-LINE MUSHAF) ------------------ */

  function renderGraceBars() {
    if (state.graceLogs.length === 0) return '';
    return state.graceLogs
      .map((g) => {
        const rem = Math.max(0, Math.floor((Date.parse(g.notifyAfterUtc) - Date.now()) / 1000));
        return (
          '<div class="undo-bar" role="status">' +
          '<div>' +
          '<strong>5-Minute Undo Grace Active: ' +
          esc(g.studentNameEn) +
          '</strong> (Para ' +
          esc(g.paraNo) +
          ', ' +
          esc(g.sabaqLines) +
          ' lines - ' +
          esc(g.gradeLabel) +
          ')' +
          '<div style="font-size:13px;color:#FDE68A" data-grace-countdown="' +
          esc(g.logId) +
          '">' +
          esc(formatCountdown(rem)) +
          ' left before Parent WhatsApp sends</div>' +
          '</div>' +
          '<button type="button" class="btn btn-gold btn-lg" style="min-height:50px" data-action="undo-hifz" data-log-id="' +
          esc(g.logId) +
          '">UNDO</button>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderMushafPinner(student) {
    const surahs = i18n().MUSHAF_SURAHS || {};
    const metaMap = i18n().MUSHAF_SURAH_META || {};
    const surahKeys = ['surah_67', 'surah_1', 'surah_2', 'surah_112'].filter((k) => surahs[k]);
    if (!surahs[state.selectedSurahKey] && surahKeys.length > 0) {
      state.selectedSurahKey = surahKeys[0];
    }

    const words = surahs[state.selectedSurahKey] || [];
    const meta = metaMap[state.selectedSurahKey] || { name: 'Surah Al-Mulk (67:1-5)', page: 562 };
    const pinnedKeys = Object.keys(state.wordPins).filter((k) => state.wordPins[k]);
    const priorMistakes = (student && Array.isArray(student.unresolvedMistakes)) ? student.unresolvedMistakes : [];

    // Render 15-Line Indo-Pak Mushaf words strictly with .arabic (AlQuran Neo)
    let lastAyah = '';
    const wordsHtml = words
      .map((w) => {
        let sep = '';
        if (lastAyah && lastAyah !== '0:0' && w.ayahRef !== lastAyah) {
          const ayahNum = lastAyah.split(':')[1] || '';
          sep = '<span class="ayah-sep arabic" lang="ar">﴿' + esc(ayahNum) + '﴾</span>';
        }
        lastAyah = w.ayahRef;

        const pinType = state.wordPins[w.id] || '';
        const pinMeta = pinType ? MISTAKE_STYLES[pinType] : null;
        const inlineStyle = pinMeta ? ' style="' + pinMeta.style + '"' : '';
        const cls = 'ayah-word arabic' + (pinType ? ' tag-' + pinType : '');

        return (
          sep +
          '<button type="button" class="' +
          cls +
          '" lang="ar"' +
          inlineStyle +
          ' data-action="cycle-word-pin" data-word-id="' +
          esc(w.id) +
          '" title="' +
          esc(w.translit + ' (' + w.ayahRef + ') - Tap to cycle mistake tag') +
          '">' +
          esc(w.arabic) +
          '</button>'
        );
      })
      .join('');

    const trailingSep =
      lastAyah && lastAyah !== '0:0'
        ? '<span class="ayah-sep arabic" lang="ar">﴿' + esc(lastAyah.split(':')[1] || '') + '﴾</span>'
        : '';

    const priorHtml =
      priorMistakes.length === 0
        ? '<div class="help-text" style="margin-top:10px">No unresolved prior Mushaf word pins for this student.</div>'
        : '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">' +
          '<div class="field-label" style="margin-bottom:8px">Unresolved Prior Pins (' +
          esc(priorMistakes.length) +
          ') - Tap to Mark Cleanly Recited &amp; Resolve:</div>' +
          '<div class="row">' +
          priorMistakes
            .map((pm) => {
              const marked = Boolean(state.resolvePinIds[pm.id]);
              return (
                '<button type="button" class="btn ' +
                (marked ? 'btn-emerald' : 'btn-outline') +
                '" style="min-height:48px" data-action="toggle-resolve-pin" data-mistake-id="' +
                esc(pm.id) +
                '">' +
                '<span class="arabic" lang="ar" style="font-size:22px">' +
                esc(pm.arabic_word) +
                '</span>' +
                '<span style="font-size:12px">(' +
                esc(pm.surah_ayah_word) +
                ' &bull; ' +
                (marked ? 'Will Resolve' : 'Streak ' + (pm.clean_streak || 0) + '/3') +
                ')</span>' +
                '</button>'
              );
            })
            .join('') +
          '</div>' +
          '</div>';

    return (
      '<div class="card" style="border-color:var(--emerald)">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">Interactive 15-Line AlQuran Neo v5x1 Mushaf Word-Mistake Pinner</h3>' +
      '<div class="help-text">Tap any Quranic word to cycle pin: None &rarr; Memory Blank (Red) &rarr; Tajweed/Madd (Gold) &rarr; Harakat Slip (Orange) &rarr; Luqma (Blue).</div>' +
      '</div>' +
      '<div class="row">' +
      '<span class="badge badge-gold">Pinned Now: ' + esc(pinnedKeys.length) + '</span>' +
      '<span class="badge badge-red">Prior Unresolved: ' + esc(priorMistakes.length) + '</span>' +
      (pinnedKeys.length > 0
        ? '<button type="button" class="btn btn-outline btn-sm" data-action="clear-word-pins">Clear Pins</button>'
        : '') +
      '</div>' +
      '</div>' +

      '<div class="row" style="margin-bottom:12px">' +
      surahKeys
        .map((k) => {
          const m = metaMap[k] || { name: k };
          return (
            '<button type="button" class="btn ' +
            (state.selectedSurahKey === k ? 'btn-emerald' : 'btn-outline') +
            '" style="min-height:44px" data-action="select-surah" data-surah-key="' +
            esc(k) +
            '">' +
            esc(m.name) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +

      '<div class="row" style="margin-bottom:10px">' +
      '<span class="badge" style="background:#FEE2E2;border-color:#DC2626;color:#7F1D1D">1 Tap: Memory Blank (Red)</span>' +
      '<span class="badge" style="background:#FEF3C7;border-color:#D97706;color:#78350F">2 Taps: Tajweed/Madd (Gold)</span>' +
      '<span class="badge" style="background:#FFEDD5;border-color:#EA580C;color:#9A3412">3 Taps: Harakat Slip (Orange)</span>' +
      '<span class="badge" style="background:#DBEAFE;border-color:#2563EB;color:#1E3A8A">4 Taps: Luqma (Blue)</span>' +
      '<span class="help-text ltr-keep">Mushaf Page ' + esc(meta.page) + '</span>' +
      '</div>' +

      '<div class="mushaf-box" lang="ar" aria-label="15-Line Indo-Pak Mushaf Words">' +
      wordsHtml +
      trailingSep +
      '</div>' +
      priorHtml +
      '</div>'
    );
  }

  function renderHifzTab() {
    const students = getStudents();
    const stu = getCurrentStudent();
    if (!stu) {
      return '<div class="card"><div class="empty-state">No students available in current Halqah roster.</div></div>';
    }

    const idx = students.findIndex((s) => s.id === stu.id);
    const latest = stu.latestHifzLog || null;
    const dueCards = Array.isArray(stu.fsrsDueCards) ? stu.fsrsDueCards : [];
    const parentAcked = Boolean(latest && latest.parent_ack_at);
    const fsrsQueue = (state.data && Array.isArray(state.data.fsrsQueue)) ? state.data.fsrsQueue : [];

    const defPara = Number(stu.current_para || (latest && latest.para_no) || 29);
    const defSurah = stu.current_surah || (latest && latest.surah_name) || 'Al-Mulk (67)';
    const defAyahFrom = Number(stu.current_ayah || (latest && latest.ayah_to) || 1);
    const defAyahTo = defAyahFrom + 8;
    const defManzilPara =
      (dueCards[0] && Number(String(dueCards[0].juz_quarter_code || '').slice(1, 3))) ||
      (latest && latest.manzil_para) ||
      Math.max(1, defPara - 2);

    const stuOptions = students
      .map(
        (s) =>
          '<option value="' +
          esc(s.id) +
          '"' +
          (s.id === stu.id ? ' selected' : '') +
          '>' +
          esc(s.full_name_en) +
          ' (' +
          esc(trackName(s.program_track)) +
          ' - Para ' +
          esc(s.current_para) +
          ')</option>'
      )
      .join('');

    const studentBar =
      '<div class="card" style="background:linear-gradient(135deg,#07392C 0%,#0B4F3E 100%);color:#FFFFFF;border-color:var(--gold)">' +
      '<div class="row-between" style="margin-bottom:10px">' +
      '<button type="button" class="btn btn-ghost" style="min-height:52px;min-width:110px" data-action="prev-student">&larr; Previous</button>' +
      '<select id="hifzStudentSelect" class="select" style="min-height:52px;max-width:360px;font-weight:700" aria-label="Select Student">' +
      stuOptions +
      '</select>' +
      '<button type="button" class="btn btn-gold" style="min-height:52px;min-width:110px" data-action="next-student">Next &rarr;</button>' +
      '</div>' +
      '<div class="row-between">' +
      '<div>' +
      '<div style="font-size:18px;font-weight:800">' +
      esc(stu.full_name_en) +
      (stu.full_name_ur ? ' <span class="urdu" lang="ur" style="color:#FDE68A;font-weight:400;margin-inline-start:8px">' + esc(stu.full_name_ur) + '</span>' : '') +
      '</div>' +
      '<div style="font-size:13px;color:#A7F3D0">Student ' +
      esc(idx + 1) +
      ' of ' +
      esc(students.length) +
      ' &bull; Current: Para ' +
      esc(stu.current_para) +
      ' (' +
      esc(stu.current_surah) +
      ') &bull; N.I.O.S. Class ' +
      esc(stu.nios_class) +
      '</div>' +
      '</div>' +
      '<div class="row">' +
      (parentAcked
        ? '<span class="badge badge-em" style="font-size:13px;padding:6px 12px">Parent "Sun Liya" Green Tick Confirmed</span>'
        : '<span class="pill-gold">Parent "Sun Liya" Pending</span>') +
      (dueCards.length > 0
        ? '<span class="badge badge-red">FSRS Due: ' +
          esc(dueCards.map((c) => c.juz_quarter_code).join(', ')) +
          '</span>'
        : '<span class="badge badge-em">FSRS Manzil On Track</span>') +
      '</div>' +
      '</div>' +
      '</div>';

    const hifzForm =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">4-Minute Daily Sabaq / Sabqi / Manzil Log</h3>' +
      '<span class="badge badge-blue">1:5:20 Cognitive Load + FSRS-6</span>' +
      '</div>' +
      (state.lastCognitiveLoad
        ? '<div class="shariah-banner ' +
          (state.lastCognitiveLoad.balanced === false ? 'block' : 'allow') +
          '">' +
          '<strong>1:5:20 Balance Check:</strong> ' +
          esc(state.lastCognitiveLoad.message || state.lastCognitiveLoad.status || 'Balanced daily load logged.') +
          '</div>'
        : '') +
      '<form id="ustadHifzForm" class="form-grid" data-student-id="' +
      esc(stu.id) +
      '">' +
      '<div class="field">' +
      '<label for="hfzPara" class="field-label">Para No (1-30)</label>' +
      '<input type="number" id="hfzPara" name="paraNo" class="input ltr-keep" min="1" max="30" value="' +
      esc(defPara) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzSurah" class="field-label">Surah</label>' +
      '<input type="text" id="hfzSurah" name="surahName" class="input" value="' +
      esc(defSurah) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzAyahFrom" class="field-label">Ayah From</label>' +
      '<input type="number" id="hfzAyahFrom" name="ayahFrom" class="input ltr-keep" min="1" value="' +
      esc(defAyahFrom) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzAyahTo" class="field-label">Ayah To</label>' +
      '<input type="number" id="hfzAyahTo" name="ayahTo" class="input ltr-keep" min="1" value="' +
      esc(defAyahTo) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzSabaqLines" class="field-label">Sabaq Lines</label>' +
      '<input type="number" id="hfzSabaqLines" name="sabaqLines" class="input ltr-keep" min="0" max="120" value="12" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzSabqiPages" class="field-label">Sabqi Pages</label>' +
      '<input type="number" id="hfzSabqiPages" name="sabqiPages" class="input ltr-keep" min="0" max="40" step="0.5" value="2" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzManzilPara" class="field-label">Manzil Para</label>' +
      '<input type="number" id="hfzManzilPara" name="manzilPara" class="input ltr-keep" min="1" max="30" value="' +
      esc(defManzilPara) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzManzilQuarters" class="field-label">Manzil Quarters</label>' +
      '<input type="number" id="hfzManzilQuarters" name="manzilQuarters" class="input ltr-keep" min="0" max="16" value="4" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzGrade" class="field-label">Quality Grade</label>' +
      '<select id="hfzGrade" name="qualityGrade" class="select">' +
      '<option value="5" selected>5 - Mumtaz (Excellent)</option>' +
      '<option value="4">4 - Jayyid Jiddan (Very Good)</option>' +
      '<option value="3">3 - Jayyid (Good)</option>' +
      '<option value="2">2 - Needs Review (Hard)</option>' +
      '<option value="1">1 - Repeat (Weak)</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzListener" class="field-label">Listener Tag</label>' +
      '<select id="hfzListener" name="listenerType" class="select">' +
      '<option value="ustad" selected>Ustad</option>' +
      '<option value="peer_saami">Peer Saami</option>' +
      '<option value="senior_reviewing_ustad">Senior Reviewing Ustad</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="hfzLogDate" class="field-label">Date (Backdated Edits Save Silently)</label>' +
      '<input type="date" id="hfzLogDate" name="logDate" class="input ltr-keep" value="' +
      esc((state.data && state.data.currentTodayIso) || state.dateIso) +
      '" required />' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="hfzNotesUr" class="field-label">Urdu Notes for Parent &amp; Register</label>' +
      '<textarea id="hfzNotesUr" name="notesUr" class="textarea urdu" lang="ur" placeholder="ماشاءاللہ سبق پختہ ہے..."></textarea>' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-emerald btn-lg btn-block" style="min-height:56px">Save Sabaq &amp; Next Student (Works Offline!)</button>' +
      '</div>' +
      '</form>' +
      renderGraceBars() +
      '</div>';

    // FSRS-6 Manzil Revision Queue
    const fsrsHtml =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">FSRS-6 Manzil Revision Queue (Due &amp; Overdue Paras)</h3>' +
      '<span class="badge ' + (fsrsQueue.length > 0 ? 'badge-gold' : 'badge-em') + '">' + esc(fsrsQueue.length) + ' Due Item(s)</span>' +
      '</div>' +
      (fsrsQueue.length === 0
        ? '<div class="empty-state">MashaAllah! No overdue FSRS-6 Manzil cards right now.</div>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Student</th><th>Juz Quarter</th><th>Retrievability</th><th>Due Date</th><th>Action</th></tr></thead><tbody>' +
          fsrsQueue
            .map((card) => {
              const r = Number(card.retrievability_pct || 0);
              const rCls = r < 75 ? 'badge-red' : r < 88 ? 'badge-gold' : 'badge-em';
              const paraNum = Number(String(card.juz_quarter_code || '').slice(1, 3)) || 1;
              return (
                '<tr>' +
                '<td><strong>' +
                esc(card.student_name_en) +
                '</strong>' +
                (card.student_name_ur ? '<div class="urdu" lang="ur" style="font-size:15px">' + esc(card.student_name_ur) + '</div>' : '') +
                '</td>' +
                '<td class="ltr-keep"><strong>' +
                esc(card.juz_quarter_code) +
                '</strong><div class="help-text">Stability: ' +
                esc(card.stability_days) +
                'd</div></td>' +
                '<td><span class="badge ' +
                rCls +
                '">' +
                esc(r.toFixed(1)) +
                '%</span></td>' +
                '<td>' +
                esc(card.next_due_date) +
                (card.isOverdue ? ' <span class="badge badge-red">' + esc(card.daysOverdue) + 'd overdue</span>' : ' <span class="badge badge-gold">Due today</span>') +
                '</td>' +
                '<td><button type="button" class="btn btn-outline btn-sm" data-action="jump-fsrs" data-student-id="' +
                esc(card.student_id) +
                '" data-manzil-para="' +
                esc(paraNum) +
                '">Review Now</button></td>' +
                '</tr>'
              );
            })
            .join('') +
          '</tbody></table></div>') +
      '</div>';

    return studentBar + renderMushafPinner(stu) + hifzForm + fsrsHtml;
  }

  /* ------------------ RENDER: SUB-TAB 3 (64dp URDU VOICE-TO-SABAQ) ------------------ */

  function renderVoiceTab() {
    const students = getStudents();
    const hasSpeech = Boolean(global.SpeechRecognition || global.webkitSpeechRecognition);
    const parsed = state.voiceParsed;

    let confirmationHtml = '';
    if (parsed) {
      const conf = Number(parsed.confidencePct || 0);
      const confCls = conf >= 80 ? 'badge-em' : conf >= 60 ? 'badge-gold' : 'badge-red';
      const studentOpts =
        '<option value="">-- Select Student --</option>' +
        students
          .map(
            (s) =>
              '<option value="' +
              esc(s.id) +
              '"' +
              (s.id === parsed.studentId ? ' selected' : '') +
              '>' +
              esc(s.full_name_en) +
              ' (' +
              esc(s.gr_number) +
              ')</option>'
          )
          .join('');

      confirmationHtml =
        '<div class="card" style="border:2px solid var(--emerald);background:var(--emerald-soft)">' +
        '<div class="card-head">' +
        '<div>' +
        '<h3 class="card-title">Voice Confirmation Card (' +
        (parsed.anjumanDetected ? 'Weekly Anjuman Detected' : 'Daily Hifz Sabaq Detected') +
        ')</h3>' +
        '<div class="help-text">Review extracted values below and tap "Confirm &amp; Save (Theek Hai)".</div>' +
        '</div>' +
        '<span class="badge ' +
        confCls +
        '">Confidence: ' +
        esc(conf) +
        '%</span>' +
        '</div>' +

        '<form id="ustadVoiceConfirmForm" class="form-grid">' +
        '<div class="field field-full">' +
        '<label for="vcStudent" class="field-label">Matched Student</label>' +
        '<select id="vcStudent" name="studentId" class="select" required>' +
        studentOpts +
        '</select>' +
        '</div>' +
        (parsed.anjumanDetected
          ? '<div class="field">' +
            '<label for="vcAnjCat" class="field-label">Anjuman Category</label>' +
            '<input type="text" id="vcAnjCat" name="anjumanCategory" class="input" value="' +
            esc(parsed.anjumanCategory || 'taqreer') +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcAnjGrade" class="field-label">Grade / Result</label>' +
            '<input type="text" id="vcAnjGrade" name="gradeLabel" class="input" value="' +
            esc(parsed.gradeLabel || 'Mumtaz') +
            '" />' +
            '</div>'
          : '<div class="field">' +
            '<label for="vcPara" class="field-label">Para No</label>' +
            '<input type="number" id="vcPara" name="paraNo" class="input ltr-keep" min="1" max="30" value="' +
            esc(parsed.paraNo || 29) +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcLines" class="field-label">Sabaq Lines</label>' +
            '<input type="number" id="vcLines" name="sabaqLines" class="input ltr-keep" min="0" max="120" value="' +
            esc(parsed.sabaqLines ?? 8) +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcSabqi" class="field-label">Sabqi Pages</label>' +
            '<input type="number" id="vcSabqi" name="sabqiPages" class="input ltr-keep" min="0" max="40" step="0.5" value="' +
            esc(parsed.sabqiPages ?? 2) +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcManzil" class="field-label">Manzil Para</label>' +
            '<input type="number" id="vcManzil" name="manzilPara" class="input ltr-keep" min="1" max="30" value="' +
            esc(parsed.manzilPara || parsed.paraNo || 27) +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcMistakes" class="field-label">Mistakes Count</label>' +
            '<input type="number" id="vcMistakes" name="mistakesCount" class="input ltr-keep" min="0" value="' +
            esc(parsed.mistakesCount ?? 0) +
            '" />' +
            '</div>' +
            '<div class="field">' +
            '<label for="vcGrade" class="field-label">Quality Grade</label>' +
            '<select id="vcGrade" name="qualityGrade" class="select">' +
            '<option value="5"' + (parsed.qualityGrade === 5 ? ' selected' : '') + '>5 - Mumtaz</option>' +
            '<option value="4"' + (parsed.qualityGrade === 4 ? ' selected' : '') + '>4 - Jayyid Jiddan</option>' +
            '<option value="3"' + (parsed.qualityGrade === 3 ? ' selected' : '') + '>3 - Jayyid</option>' +
            '<option value="2"' + (parsed.qualityGrade === 2 ? ' selected' : '') + '>2 - Needs Review</option>' +
            '<option value="1"' + (parsed.qualityGrade === 1 ? ' selected' : '') + '>1 - Repeat</option>' +
            '</select>' +
            '</div>') +
        '<div class="field field-full">' +
        '<label for="vcNotesUr" class="field-label">Urdu Notes</label>' +
        '<textarea id="vcNotesUr" name="notesUr" class="textarea urdu" lang="ur">' +
        esc(parsed.notesUr || state.voiceTranscript) +
        '</textarea>' +
        '</div>' +
        '<div class="form-actions">' +
        '<button type="submit" class="btn btn-emerald btn-lg" style="min-height:56px">Confirm &amp; Save (Theek Hai)</button>' +
        '<button type="button" class="btn btn-outline btn-lg" style="min-height:56px" data-action="clear-voice-parsed">Edit Transcript</button>' +
        '</div>' +
        '</form>' +
        '</div>';
    }

    return (
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">64dp Urdu Voice-to-Sabaq (Zero Typing Required)</h3>' +
      '<div class="help-text">Tap the giant emerald/gold microphone and speak naturally in Urdu, Roman-Urdu, or English, or try 1-tap realistic samples below.</div>' +
      '</div>' +
      '<span class="badge ' +
      (hasSpeech ? 'badge-em' : 'badge-gold') +
      '">' +
      (hasSpeech ? 'Browser Mic Ready (ur-IN)' : 'Mic Fallback: Use Samples or Type') +
      '</span>' +
      '</div>' +

      '<div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px 12px;background:var(--surface-alt);border-radius:14px;border:1px solid var(--line);margin-bottom:16px">' +
      '<button type="button" id="ustadVoiceMicBtn" class="voice-mic-btn' +
      (state.voiceRecording ? ' recording' : '') +
      '" data-action="toggle-voice-mic" aria-label="Tap to Speak Urdu Voice Sabaq">' +
      (state.voiceRecording ? 'STOP' : 'MIC') +
      '</button>' +
      '<div style="font-weight:700;color:var(--emerald-dark)">' +
      esc(
        state.voiceRecording
          ? i18n().t('voiceRecording', 'Listening in Urdu (ur-IN)... Tap again to stop')
          : i18n().t('voiceTapHold', 'Tap Mic to Speak Sabaq / Anjuman Note')
      ) +
      '</div>' +
      '</div>' +

      '<div class="field" style="margin-bottom:12px">' +
      '<label for="ustadVoiceTranscript" class="field-label">Voice Transcript (Editable Urdu / Roman-Urdu / English)</label>' +
      '<textarea id="ustadVoiceTranscript" class="textarea urdu" lang="ur" style="min-height:96px">' +
      esc(state.voiceTranscript) +
      '</textarea>' +
      '</div>' +

      '<div style="margin-bottom:14px">' +
      '<div class="field-label" style="margin-bottom:6px">1-Tap Realistic Classroom Voice Samples (Instant Demo Without Mic):</div>' +
      '<div class="stack">' +
      VOICE_SAMPLES.map(
        (smp, idx) =>
          '<button type="button" class="btn btn-outline" style="justify-content:flex-start;text-align:start;min-height:48px" data-action="use-voice-sample" data-sample-idx="' +
          esc(idx) +
          '">' +
          '<strong>' +
          esc(smp.label) +
          ':</strong>&nbsp;<span class="' +
          (/[\u0600-\u06FF]/.test(smp.text) ? 'urdu' : '') +
          '">' +
          esc(smp.text) +
          '</span>' +
          '</button>'
      ).join('') +
      '</div>' +
      '</div>' +

      '<button type="button" class="btn btn-gold btn-lg btn-block" style="min-height:56px" data-action="parse-voice">Parse Voice into Card</button>' +
      '</div>' +
      confirmationHtml +
      renderGraceBars()
    );
  }

  /* ------------------ RENDER: SUB-TAB 4 (QAIDA, N.I.O.S., ANJUMAN & MONTHLY REVIEW) ------------------ */

  function renderCurriculumTab() {
    const students = getStudents();
    const books = (state.data && Array.isArray(state.data.niosCurriculum)) ? state.data.niosCurriculum : [];
    const activeBooks = books.filter((b) => Number(b.is_phase2) === 0);
    const phase2Books = books.filter((b) => Number(b.is_phase2) === 1);
    const recentAnjuman = (state.data && Array.isArray(state.data.recentAnjuman)) ? state.data.recentAnjuman : [];

    const qaidaStu =
      students.find((s) => s.id === state.qaidaStudentId) ||
      students.find((s) => s.program_track === 'nazirah_qaida' || s.program_track === 'tajweed') ||
      students[0] ||
      null;
    const qp = (qaidaStu && qaidaStu.qaidaProgress) || {};

    const studentOptsAll = students
      .map(
        (s) =>
          '<option value="' +
          esc(s.id) +
          '">' +
          esc(s.full_name_en) +
          ' (' +
          esc(trackName(s.program_track)) +
          ')</option>'
      )
      .join('');

    const qaidaStudentOpts = students
      .map(
        (s) =>
          '<option value="' +
          esc(s.id) +
          '"' +
          (qaidaStu && s.id === qaidaStu.id ? ' selected' : '') +
          '>' +
          esc(s.full_name_en) +
          ' (' +
          esc(trackName(s.program_track)) +
          (s.qaidaProgress ? ' - Takhti/Para ' + s.qaidaProgress.current_takhti : '') +
          ')</option>'
      )
      .join('');

    // 1. Qaida / Nazirah / Tajweed Card
    const qaidaCard =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">Noorani Qaida, Nazirah &amp; Tajweed Quick-Updater</h3>' +
      '<span class="badge badge-em">13 Nazirah/Qaida &bull; 7 Tajweed</span>' +
      '</div>' +
      '<form id="ustadQaidaForm" class="form-grid">' +
      '<div class="field field-full">' +
      '<label for="qaidaStudentSelect" class="field-label">Student</label>' +
      '<select id="qaidaStudentSelect" name="studentId" class="select">' +
      qaidaStudentOpts +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="qaidaEdition" class="field-label">Track / Edition</label>' +
      '<select id="qaidaEdition" name="qaidaEdition" class="select">' +
      '<option value="noorani_17"' + (qp.qaida_edition === 'noorani_17' ? ' selected' : '') + '>Noorani Qaida (17 Takhtis)</option>' +
      '<option value="yassarnal_quran"' + (qp.qaida_edition === 'yassarnal_quran' ? ' selected' : '') + '>Yassarnal Quran</option>' +
      '<option value="nazirah_30_para"' + (qp.qaida_edition === 'nazirah_30_para' ? ' selected' : '') + '>Nazirah 30-Para Quran</option>' +
      '<option value="tajweed_hafs_hadar"' + (qp.qaida_edition === 'tajweed_hafs_hadar' ? ' selected' : '') + '>Tajweed (Hafs / Hadar)</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="qaidaTakhti" class="field-label">Current Takhti / Para (1-30)</label>' +
      '<input type="number" id="qaidaTakhti" name="currentTakhti" class="input ltr-keep" min="1" max="30" value="' +
      esc(qp.current_takhti || (qaidaStu && qaidaStu.current_para) || 1) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="qaidaBadge" class="field-label">Makharij Badge</label>' +
      '<select id="qaidaBadge" name="makharijBadge" class="select">' +
      '<option value="learning"' + (qp.makharij_badge === 'learning' ? ' selected' : '') + '>Learning</option>' +
      '<option value="needs_drill"' + (qp.makharij_badge === 'needs_drill' ? ' selected' : '') + '>Needs Makharij Drill</option>' +
      '<option value="proficient"' + (qp.makharij_badge === 'proficient' ? ' selected' : '') + '>Proficient</option>' +
      '<option value="ready_for_hifz"' + (qp.makharij_badge === 'ready_for_hifz' ? ' selected' : '') + '>Ready for Hifz</option>' +
      '</select>' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="qaidaRemarks" class="field-label">Urdu Remarks</label>' +
      '<input type="text" id="qaidaRemarks" name="remarksUr" class="input urdu" lang="ur" value="' +
      esc(qp.remarks_ur || '') +
      '" placeholder="مخارج اور روانی کے بارے میں نوٹ..." />' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-emerald btn-lg" style="min-height:52px">Update Qaida / Tajweed Progress</button>' +
      '</div>' +
      '</form>' +
      '</div>';

    // 2. N.I.O.S. Class 1-10 Active Curriculum Pacing Radar + Collapsible Phase 2 Preview
    const pacingBadge = (status) => {
      if (status === 'ahead') return '<span class="badge badge-em">Ahead of Pace</span>';
      if (status === 'behind_15pct') return '<span class="badge badge-red">Behind 15%+</span>';
      if (status === 'phase2_planned') return '<span class="badge badge-blue">Phase 2 Planned</span>';
      return '<span class="badge badge-gold">On Track</span>';
    };

    const niosCard =
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">N.I.O.S. Class 1-10 Active Curriculum Pacing Radar</h3>' +
      '<div class="help-text">Tap -5 or +5 pages to update live curriculum completion and automatic Shura pacing alerts.</div>' +
      '</div>' +
      '<span class="badge badge-em">' + esc(activeBooks.length) + ' Active Textbooks</span>' +
      '</div>' +
      '<div class="stack">' +
      activeBooks
        .map((b) => {
          const pct = Math.min(100, Math.max(0, Number(b.completionPct || 0)));
          return (
            '<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface-alt)">' +
            '<div class="row-between">' +
            '<div>' +
            '<strong>' + esc(b.kitab_name_en) + '</strong>' +
            (b.kitab_name_ur ? ' <span class="urdu" lang="ur" style="margin-inline-start:6px">' + esc(b.kitab_name_ur) + '</span>' : '') +
            '<div class="help-text">' + esc(b.darjah_level) + ' &bull; ' + esc(b.pages_completed) + ' / ' + esc(b.total_pages) + ' pages (' + esc(pct) + '% vs ' + esc(b.expected_pct) + '% target)</div>' +
            '</div>' +
            pacingBadge(b.pacing_status) +
            '</div>' +
            '<div class="needs-progress"><span style="width:' + esc(pct) + '%"></span></div>' +
            '<div class="row">' +
            '<button type="button" class="btn btn-outline btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="' +
            esc(b.id) +
            '" data-next-pages="' +
            esc(Math.max(0, Number(b.pages_completed) - 5)) +
            '">-5 Pages</button>' +
            '<button type="button" class="btn btn-emerald btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="' +
            esc(b.id) +
            '" data-next-pages="' +
            esc(Math.min(Number(b.total_pages), Number(b.pages_completed) + 5)) +
            '">+5 Pages</button>' +
            '<button type="button" class="btn btn-gold btn-sm" style="min-height:42px" data-action="step-nios" data-book-id="' +
            esc(b.id) +
            '" data-next-pages="' +
            esc(Math.min(Number(b.total_pages), Number(b.pages_completed) + 10)) +
            '">+10 Pages</button>' +
            '</div>' +
            '</div>'
          );
        })
        .join('') +
      '</div>' +

      /* Collapsible Phase 2 Expansion Preview */
      '<div style="margin-top:14px;border-top:1px dashed var(--line);padding-top:12px">' +
      '<button type="button" class="btn btn-outline" data-action="toggle-phase2">' +
      (state.showPhase2 ? 'Hide Phase 2 Expansion Preview' : 'Show Phase 2 Expansion Preview (Alimiyyat, Ifta, Computer & Science Labs)') +
      '</button>' +
      (state.showPhase2
        ? '<div class="stack" style="margin-top:12px">' +
          phase2Books
            .map(
              (b) =>
                '<div style="border:1px dashed var(--blue-border);background:var(--blue-soft);border-radius:10px;padding:10px 14px">' +
                '<div class="row-between"><strong>' +
                esc(b.kitab_name_en) +
                '</strong><span class="badge badge-blue">Phase 2 Planned</span></div>' +
                '<div class="help-text">' +
                esc(b.darjah_level) +
                ' &bull; ' +
                esc(b.total_pages) +
                ' planned pages' +
                (b.kitab_name_ur ? ' &bull; <span class="urdu" lang="ur">' + esc(b.kitab_name_ur) + '</span>' : '') +
                '</div></div>'
            )
            .join('') +
          '</div>'
        : '') +
      '</div>' +
      '</div>';

    // 3. Weekly Anjuman & Peer Saami Logger
    const anjumanCard =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">Weekly Anjuman (Qira\'at / Na\'at / Taqreer) &amp; Peer Saami</h3>' +
      '<span class="badge badge-gold">Tarbiyat Log</span>' +
      '</div>' +
      '<form id="ustadAnjumanForm" class="form-grid">' +
      '<div class="field">' +
      '<label for="anjStudent" class="field-label">Student</label>' +
      '<select id="anjStudent" name="studentId" class="select" required>' +
      studentOptsAll +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="anjActivity" class="field-label">Activity Type</label>' +
      '<select id="anjActivity" name="activityType" class="select">' +
      '<option value="weekly_anjuman">Weekly Anjuman (Haftawar)</option>' +
      '<option value="peer_saami">Peer Saami (Manzil Daur)</option>' +
      '<option value="spot_quiz">Mutashabihat Spot Quiz</option>' +
      '<option value="islahi_majlis">Islahi Majlis</option>' +
      '<option value="sports_day">Campus Sports Day</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="anjCategory" class="field-label">Category</label>' +
      '<select id="anjCategory" name="categoryCode" class="select">' +
      '<option value="qiraat">Qira\'at</option>' +
      '<option value="naat">Na\'at Sharif</option>' +
      '<option value="taqreer">Urdu / Arabic Taqreer</option>' +
      '<option value="manzil_daur">Manzil Daur</option>' +
      '<option value="mutashabihat">Mutashabihat</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="anjSaami" class="field-label">Peer Saami Student (Optional)</label>' +
      '<select id="anjSaami" name="saamiStudentId" class="select">' +
      '<option value="">-- None (Ustad Judged) --</option>' +
      studentOptsAll +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="anjPassed" class="field-label">Prompts Passed / 5</label>' +
      '<input type="number" id="anjPassed" name="promptsPassed" class="input ltr-keep" min="0" max="5" value="5" />' +
      '</div>' +
      '<div class="field">' +
      '<label for="anjJuz" class="field-label">Tested Juz (or 91 General)</label>' +
      '<input type="number" id="anjJuz" name="testedJuz" class="input ltr-keep" min="1" max="99" value="91" />' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="anjRemarks" class="field-label">Urdu Remarks</label>' +
      '<input type="text" id="anjRemarks" name="remarksUr" class="input urdu" lang="ur" placeholder="ہفتہ وار انجمن میں عمدہ کارکردگی..." />' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-emerald btn-lg" style="min-height:52px">Log Anjuman / Peer Saami</button>' +
      '</div>' +
      '</form>' +
      (recentAnjuman.length > 0
        ? '<div class="stack" style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">' +
          recentAnjuman
            .slice(0, 6)
            .map(
              (a) =>
                '<div style="border:1px solid var(--line);border-radius:10px;padding:9px 12px;background:var(--surface-alt)">' +
                '<div class="row-between"><strong>' +
                esc(a.student_name_en) +
                '</strong><span class="badge badge-em">' +
                esc(a.activity_type) +
                ' - ' +
                esc(a.category_code) +
                ' (' +
                esc(a.prompts_passed) +
                '/' +
                esc(a.total_prompts) +
                ')</span></div>' +
                (a.remarks_ur ? '<div class="urdu" lang="ur" style="font-size:16px">' + esc(a.remarks_ur) + '</div>' : '') +
                '</div>'
            )
            .join('') +
          '</div>'
        : '') +
      '</div>';

    // 4. Senior Reviewing Ustad Monthly General Review Form
    const monthlyReviewCard =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">Senior Reviewing Ustad - Monthly General Review</h3>' +
      '<span class="badge ' + (canLogMonthlyReview() ? 'badge-em' : 'badge-gold') + '">' +
      (canLogMonthlyReview() ? 'Authorized Examiner' : 'Senior Reviewer / Shura Only') +
      '</span>' +
      '</div>' +
      (!canLogMonthlyReview()
        ? '<div class="no-student-banner">' +
          '<div>Monthly General Review exam grading is restricted to Senior Reviewing Ustad or Shura Leadership. ' +
          '<button type="button" class="btn btn-gold btn-sm" style="margin-inline-start:8px" data-action="quick-ustad-login" data-staff-code="STF-007">Switch to Maulana Abdul Basit (STF-007)</button></div>' +
          '</div>'
        : '') +
      '<form id="ustadMonthlyReviewForm" class="form-grid">' +
      '<div class="field">' +
      '<label for="mrStudent" class="field-label">Student</label>' +
      '<select id="mrStudent" name="studentId" class="select" required>' +
      studentOptsAll +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="mrMode" class="field-label">Exam Mode</label>' +
      '<select id="mrMode" name="examMode" class="select">' +
      '<option value="monthly_general_review">Monthly General Review</option>' +
      '<option value="half_yearly_oral_written">Half-Yearly Oral &amp; Written</option>' +
      '<option value="annual_exam_ramadan">Annual Exam (Ramadan)</option>' +
      '<option value="nios_board_mock">N.I.O.S. Board Mock</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="mrMonth" class="field-label">Hijri Month</label>' +
      '<input type="text" id="mrMonth" name="hijriMonth" class="input" value="Shawwal 1447" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="mrSubject" class="field-label">Subject / Portion</label>' +
      '<input type="text" id="mrSubject" name="subjectTitle" class="input" value="Hifz &amp; Tajweed Oral Review" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="mrMarks" class="field-label">Marks Obtained (out of 100)</label>' +
      '<input type="number" id="mrMarks" name="marksObtained" class="input ltr-keep" min="0" max="100" value="94" required />' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="mrNotes" class="field-label">Senior Reviewing Ustad Notes</label>' +
      '<textarea id="mrNotes" name="seniorUstadNotes" class="textarea" placeholder="Manzil fluency, Tajweed precision, and recommendations..."></textarea>' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-gold btn-lg" style="min-height:52px"' +
      (canLogMonthlyReview() ? '' : ' disabled') +
      '>Save Monthly General Review</button>' +
      '</div>' +
      '</form>' +
      '</div>';

    return '<div class="grid-2">' + qaidaCard + niosCard + '</div><div class="grid-2">' + anjumanCard + monthlyReviewCard + '</div>';
  }

  /* ------------------ MAIN PORTAL RENDER ------------------ */

  function render() {
    const root = panel();
    if (!root) return;

    if (!isAuthorized()) {
      root.innerHTML = renderSignInGate();
      return;
    }

    if (state.loading && !state.data) {
      root.innerHTML = '<div class="card"><div class="loading-state">Loading Ustad Halqah App...</div></div>';
      return;
    }

    const user = api().user || {};
    const headerBar =
      '<div class="row-between" style="margin-bottom:14px">' +
      '<div>' +
      '<h2 style="margin:0;color:var(--emerald-dark)">' +
      esc(isUrdu() && user.fullNameUr ? user.fullNameUr : user.fullNameEn || 'Ustad Portal') +
      '</h2>' +
      '<div class="help-text">Offline-First Elder-Friendly Classroom App &bull; Tap "A+ Larger Text" in header for extra-large font</div>' +
      '</div>' +
      '<div class="row">' +
      '<button type="button" class="btn btn-outline btn-sm" style="min-height:42px" data-action="refresh-ustad">Refresh Halqah</button>' +
      '</div>' +
      '</div>';

    const subtabsHtml =
      '<div class="subtabs" role="tablist" aria-label="Ustad Classroom Sections">' +
      [
        { id: 'ust_roll', label: isUrdu() ? '1. روزانہ حاضری اور QR' : '1. 1-Tap Halqah Roll Call' },
        { id: 'ust_hifz', label: isUrdu() ? '2. حفظ سبق اور 15 سطری مصحف' : '2. Swipe Hifz & 15-Line Mushaf' },
        { id: 'ust_voice', label: isUrdu() ? '3. اردو وائس ٹو سبق' : '3. 64dp Urdu Voice-to-Sabaq' },
        { id: 'ust_curriculum', label: isUrdu() ? '4. قاعدہ، این آئی او ایس اور انجمن' : '4. Qaida, N.I.O.S. & Anjuman' }
      ]
        .map(
          (st) =>
            '<button type="button" class="subtab-btn' +
            (state.activeSubtab === st.id ? ' active' : '') +
            '" data-subtab="' +
            esc(st.id) +
            '" style="min-height:52px;font-size:14.5px">' +
            esc(st.label) +
            '</button>'
        )
        .join('') +
      '</div>';

    let contentHtml = '';
    if (state.error) {
      contentHtml =
        '<div class="error-text" style="margin-bottom:14px">' +
        esc(state.error) +
        ' <button type="button" class="btn btn-outline btn-sm" data-action="refresh-ustad">Retry</button></div>';
    } else if (state.activeSubtab === 'ust_roll') {
      contentHtml = renderRollCallTab();
    } else if (state.activeSubtab === 'ust_hifz') {
      contentHtml = renderHifzTab();
    } else if (state.activeSubtab === 'ust_voice') {
      contentHtml = renderVoiceTab();
    } else {
      contentHtml = renderCurriculumTab();
    }

    root.innerHTML = headerBar + subtabsHtml + contentHtml;
  }

  /* ------------------ ACTIONS ------------------ */

  async function saveRollCall() {
    const students = getStudents();
    if (students.length === 0) return;

    const records = students.map((s) => ({
      studentId: s.id,
      status: state.rollDraft[s.id] || 'present'
    }));

    const queueRecordsOffline = async () => {
      let queued = 0;
      for (let i = 0; i < records.length; i += 1) {
        const rec = records[i];
        const qRes = await api().post(
          '/api/ustad/attendance',
          {
            attendanceDate: state.dateIso,
            sessionCode: state.sessionCode,
            captureMethod: 'swipe_ui',
            records: [rec]
          },
          {
            offlineType: 'attendance',
            offlinePayload: {
              studentId: rec.studentId,
              attendanceDate: state.dateIso,
              sessionCode: state.sessionCode,
              status: rec.status,
              captureMethod: 'swipe_ui'
            }
          }
        );
        if (qRes && qRes.ok) queued += 1;
      }
      app().toast('Saved ' + queued + ' roll call entries offline in IndexedDB! Auto-syncs when signal returns.', 'warn');
    };

    if (!api().isOnline()) {
      await queueRecordsOffline();
      return;
    }

    const res = await api().post('/api/ustad/attendance', {
      attendanceDate: state.dateIso,
      sessionCode: state.sessionCode,
      captureMethod: 'swipe_ui',
      records
    });

    if (res && res.offline) {
      await queueRecordsOffline();
      return;
    }

    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'Could not save roll call.', 'error');
      return;
    }

    app().toast(
      'Roll call saved for ' +
        (res.savedCount || records.length) +
        ' students!' +
        (res.graceAlertsQueued ? ' (' + res.graceAlertsQueued + ' absence notice(s) in 5-min grace)' : ''),
      'success'
    );
    await loadHalqah(true);
  }

  async function handleQrScan(qrCardUid) {
    const code = String(qrCardUid || '').trim().toUpperCase();
    if (!code) {
      app().toast('Enter or choose a campus QR card code (e.g. QR-MQWS-H01).', 'warn');
      return;
    }

    const matchedLocal = getStudents().find((s) => String(s.nfc_qr_uid || '').toUpperCase() === code);

    const res = await api().post(
      '/api/ustad/attendance',
      {
        qrCardUid: code,
        attendanceDate: state.dateIso,
        sessionCode: state.sessionCode,
        captureMethod: 'qr_card'
      },
      matchedLocal
        ? {
            offlineType: 'attendance',
            offlinePayload: {
              studentId: matchedLocal.id,
              attendanceDate: state.dateIso,
              sessionCode: state.sessionCode,
              status: 'present',
              captureMethod: 'qr_card'
            }
          }
        : undefined
    );

    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'QR card not recognized.', 'error');
      return;
    }

    const targetId = (res.scannedStudent && res.scannedStudent.id) || (matchedLocal && matchedLocal.id);
    if (targetId) {
      state.rollDraft[targetId] = 'present';
    }

    if (res.queuedOffline) {
      app().toast('QR Card ' + code + ' queued Present offline!', 'warn');
      render();
      return;
    }

    const name = (res.scannedStudent && res.scannedStudent.full_name_en) || (matchedLocal && matchedLocal.full_name_en) || code;
    app().toast('QR Card Scanned: ' + name + ' marked Present!', 'success');
    render();
  }

  async function handleToggleAutoMute() {
    const cur = Boolean(state.data ? state.data.autoMuteEnabled : true);
    const res = await api().post('/api/ustad/progress', {
      action: 'toggle_auto_mute',
      enabled: !cur
    });
    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'Could not toggle Auto-Mute.', 'error');
      return;
    }
    if (state.data) state.data.autoMuteEnabled = Boolean(res.autoMuteEnabled);
    app().toast(
      res.autoMuteEnabled
        ? 'Khanqah Masjid & Halqah Auto-Mute enabled (DND during Jamaat & class).'
        : 'Halqah Auto-Mute paused.',
      'success'
    );
    render();
  }

  async function handleUndoHifz(logId) {
    if (!logId) return;
    const res = await api().post('/api/ustad/hifz', { action: 'undo', logId });
    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'Could not undo Hifz log.', 'error');
      return;
    }
    state.graceLogs = state.graceLogs.filter((g) => g.logId !== logId);
    syncGraceTimer();
    app().toast('Sabaq undone cleanly! Parent WhatsApp alert cancelled.', 'success');
    await loadHalqah(true);
  }

  function advanceStudent(delta) {
    const list = getStudents();
    if (list.length === 0) return;
    const idx = Math.max(0, list.findIndex((s) => s.id === state.selectedStudentId));
    const nextIdx = (idx + delta + list.length) % list.length;
    state.selectedStudentId = list[nextIdx].id;
    state.wordPins = {};
    state.resolvePinIds = {};
    render();
  }

  function toggleVoiceMic() {
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SpeechRec) {
      app().toast('SpeechRecognition is not supported in this browser. Tap any 1-tap Urdu/English sample below to test Voice-to-Sabaq!', 'warn');
      return;
    }

    if (state.voiceRecording && state.voiceRecognition) {
      try {
        state.voiceRecognition.stop();
      } catch (_err) {
        /* ignore */
      }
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

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0].transcript + ' ';
        }
        state.voiceTranscript = combined.trim();
        const ta = document.getElementById('ustadVoiceTranscript');
        if (ta) ta.value = state.voiceTranscript;
      };

      rec.onerror = (event) => {
        state.voiceRecording = false;
        app().toast('Microphone error (' + (event.error || 'denied') + '). You can edit text or tap a 1-tap sample below.', 'warn');
        render();
      };

      rec.onend = () => {
        state.voiceRecording = false;
        render();
      };

      rec.start();
    } catch (_err) {
      state.voiceRecording = false;
      app().toast('Could not access microphone. Tap any 1-tap voice sample below.', 'warn');
      render();
    }
  }

  async function handleParseVoice() {
    const ta = document.getElementById('ustadVoiceTranscript');
    if (ta) state.voiceTranscript = ta.value.trim();

    if (!state.voiceTranscript) {
      app().toast('Please speak or select a voice phrase first.', 'warn');
      return;
    }

    const res = await api().post('/api/ustad/voice-parse', {
      transcript: state.voiceTranscript
    });

    if (!res || res.ok === false || !res.parsed) {
      app().toast((res && res.error) || 'Could not parse voice transcript.', 'error');
      return;
    }

    state.voiceParsed = res.parsed;
    app().toast('Voice parsed (' + (res.parsed.confidencePct || 0) + '% confidence). Tap Confirm & Save (Theek Hai)!', 'success');
    render();
  }

  /* ------------------ DELEGATED EVENTS ------------------ */

  function bindEvents() {
    const root = panel();
    if (!root) return;

    root.addEventListener('click', async (event) => {
      const subtabBtn = event.target.closest('[data-subtab]');
      if (subtabBtn) {
        state.activeSubtab = subtabBtn.getAttribute('data-subtab') || 'ust_roll';
        render();
        return;
      }

      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');

      if (action === 'quick-ustad-login') {
        const code = btn.getAttribute('data-staff-code') || 'STF-004';
        app().loginAsDemo(code, 'ustad');
        return;
      }
      if (action === 'open-auth') {
        app().openAuthModal('ustad');
        return;
      }
      if (action === 'refresh-ustad') {
        loadHalqah(false);
        return;
      }
      if (action === 'set-track') {
        state.track = btn.getAttribute('data-track') || 'all';
        loadHalqah(false);
        return;
      }
      if (action === 'toggle-auto-mute') {
        handleToggleAutoMute();
        return;
      }
      if (action === 'cycle-att') {
        const sid = btn.getAttribute('data-student-id');
        if (!sid) return;
        const cur = state.rollDraft[sid] || 'present';
        const idx = ATTENDANCE_CYCLE.indexOf(cur);
        state.rollDraft[sid] = ATTENDANCE_CYCLE[(idx + 1) % ATTENDANCE_CYCLE.length];
        render();
        return;
      }
      if (action === 'save-roll-call') {
        saveRollCall();
        return;
      }
      if (action === 'prev-student') {
        advanceStudent(-1);
        return;
      }
      if (action === 'next-student') {
        advanceStudent(1);
        return;
      }
      if (action === 'select-surah') {
        state.selectedSurahKey = btn.getAttribute('data-surah-key') || 'surah_67';
        state.wordPins = {};
        render();
        return;
      }
      if (action === 'cycle-word-pin') {
        const wid = btn.getAttribute('data-word-id');
        if (!wid) return;
        const cur = state.wordPins[wid] || '';
        const idx = MISTAKE_CYCLE.indexOf(cur);
        const next = MISTAKE_CYCLE[(idx + 1) % MISTAKE_CYCLE.length];
        if (next) state.wordPins[wid] = next;
        else delete state.wordPins[wid];
        render();
        return;
      }
      if (action === 'clear-word-pins') {
        state.wordPins = {};
        render();
        return;
      }
      if (action === 'toggle-resolve-pin') {
        const mid = btn.getAttribute('data-mistake-id');
        if (!mid) return;
        if (state.resolvePinIds[mid]) delete state.resolvePinIds[mid];
        else state.resolvePinIds[mid] = true;
        render();
        return;
      }
      if (action === 'undo-hifz') {
        handleUndoHifz(btn.getAttribute('data-log-id'));
        return;
      }
      if (action === 'jump-fsrs') {
        const sid = btn.getAttribute('data-student-id');
        const mPara = btn.getAttribute('data-manzil-para');
        if (sid) {
          state.selectedStudentId = sid;
          state.wordPins = {};
          state.resolvePinIds = {};
          render();
          const mInput = document.getElementById('hfzManzilPara');
          if (mInput && mPara) mInput.value = mPara;
          app().toast('Loaded FSRS due student for Manzil review.', 'info');
        }
        return;
      }
      if (action === 'toggle-voice-mic') {
        toggleVoiceMic();
        return;
      }
      if (action === 'use-voice-sample') {
        const idx = Number(btn.getAttribute('data-sample-idx') || 0);
        const smp = VOICE_SAMPLES[idx];
        if (smp) {
          state.voiceTranscript = smp.text;
          state.voiceParsed = null;
          render();
        }
        return;
      }
      if (action === 'parse-voice') {
        handleParseVoice();
        return;
      }
      if (action === 'clear-voice-parsed') {
        state.voiceParsed = null;
        render();
        return;
      }
      if (action === 'step-nios') {
        const bookId = btn.getAttribute('data-book-id');
        const nextPages = Number(btn.getAttribute('data-next-pages') || 0);
        const res = await api().post('/api/ustad/progress', {
          action: 'update_nios_book',
          bookId,
          pagesCompleted: nextPages
        });
        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not update N.I.O.S. book.', 'error');
          return;
        }
        app().toast('Updated textbook progress (' + res.completionPct + '% - ' + res.pacingStatus + ').', 'success');
        await loadHalqah(true);
        return;
      }
      if (action === 'toggle-phase2') {
        state.showPhase2 = !state.showPhase2;
        render();
      }
    });

    root.addEventListener('change', (event) => {
      const target = event.target;
      if (!target) return;

      if (target.id === 'ustadSessionSelect') {
        state.sessionCode = target.value || 'fajr_hifz';
        loadHalqah(false);
        return;
      }
      if (target.id === 'ustadRollDate') {
        state.dateIso = target.value || state.dateIso;
        loadHalqah(false);
        return;
      }
      if (target.id === 'ustadQrQuickSelect' && target.value) {
        handleQrScan(target.value);
        target.value = '';
        return;
      }
      if (target.id === 'hifzStudentSelect') {
        state.selectedStudentId = target.value;
        state.wordPins = {};
        state.resolvePinIds = {};
        render();
        return;
      }
      if (target.id === 'qaidaStudentSelect') {
        state.qaidaStudentId = target.value;
        render();
        return;
      }
      if (target.id === 'ustadVoiceTranscript') {
        state.voiceTranscript = target.value;
      }
    });

    root.addEventListener('submit', async (event) => {
      const form = event.target;
      if (!form) return;

      // 1. QR Card Scan Form
      if (form.id === 'ustadQrScanForm') {
        event.preventDefault();
        const inp = document.getElementById('ustadQrInput');
        if (inp) {
          await handleQrScan(inp.value);
          inp.value = '';
        }
        return;
      }

      // 2. Save Hifz Sabaq & Next Student
      if (form.id === 'ustadHifzForm') {
        event.preventDefault();
        const stu = getCurrentStudent();
        if (!stu) return;
        const fd = new FormData(form);

        const surahWords = (i18n().MUSHAF_SURAHS && i18n().MUSHAF_SURAHS[state.selectedSurahKey]) || [];
        const surahMeta = (i18n().MUSHAF_SURAH_META && i18n().MUSHAF_SURAH_META[state.selectedSurahKey]) || { page: 562 };
        const mistakes = [];
        for (let i = 0; i < surahWords.length; i += 1) {
          const w = surahWords[i];
          const pin = state.wordPins[w.id];
          if (pin) {
            mistakes.push({
              mushafPage: surahMeta.page || 562,
              surahAyahWord: w.ayahRef + ':' + (i + 1),
              arabicWord: w.arabic,
              mistakeType: pin
            });
          }
        }
        const resolveMistakeIds = Object.keys(state.resolvePinIds).filter((k) => state.resolvePinIds[k]);

        const payload = {
          studentId: stu.id,
          logDate: String(fd.get('logDate') || state.dateIso),
          paraNo: Number(fd.get('paraNo') || stu.current_para || 1),
          surahName: String(fd.get('surahName') || stu.current_surah || 'Al-Mulk (67)'),
          ayahFrom: Number(fd.get('ayahFrom') || 1),
          ayahTo: Number(fd.get('ayahTo') || 10),
          sabaqLines: Number(fd.get('sabaqLines') || 0),
          sabqiPages: Number(fd.get('sabqiPages') || 0),
          manzilPara: Number(fd.get('manzilPara') || 1),
          manzilQuarters: Number(fd.get('manzilQuarters') || 0),
          qualityGrade: Number(fd.get('qualityGrade') || 5),
          listenerType: String(fd.get('listenerType') || 'ustad'),
          notesUr: String(fd.get('notesUr') || '').trim(),
          mistakes,
          mistakesCount: mistakes.length,
          resolveMistakeIds
        };

        const res = await api().post('/api/ustad/hifz', payload, {
          offlineType: 'hifz_log'
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not save Hifz Sabaq.', 'error');
          return;
        }

        state.wordPins = {};
        state.resolvePinIds = {};

        if (res.queuedOffline) {
          app().toast('Sabaq saved offline in IndexedDB! Advancing to next student.', 'warn');
          advanceStudent(1);
          return;
        }

        if (res.cognitiveLoad) {
          state.lastCognitiveLoad = res.cognitiveLoad;
        }

        if (!res.isBackdated && res.logId && res.notifyAfterUtc) {
          upsertGraceLog({
            logId: res.logId,
            studentId: stu.id,
            studentNameEn: stu.full_name_en,
            paraNo: payload.paraNo,
            surahName: payload.surahName,
            sabaqLines: payload.sabaqLines,
            gradeLabel: payload.qualityGrade === 5 ? 'Mumtaz' : 'Grade ' + payload.qualityGrade,
            notifyAfterUtc: res.notifyAfterUtc
          });
        }

        app().toast(
          res.isBackdated
            ? 'Backdated Sabaq saved silently (no parent WhatsApp alert).'
            : 'Sabaq saved! 5-minute Undo grace bar active before Parent WhatsApp sends.',
          'success'
        );

        await loadHalqah(true);
        advanceStudent(1);
        return;
      }

      // 3. Voice Confirmation Card Save ("Theek Hai")
      if (form.id === 'ustadVoiceConfirmForm') {
        event.preventDefault();
        if (!state.voiceParsed) return;
        const fd = new FormData(form);
        const studentId = String(fd.get('studentId') || '').trim();
        if (!studentId) {
          app().toast('Please choose the matched student before saving.', 'warn');
          return;
        }
        const stu = getStudents().find((s) => s.id === studentId);

        if (state.voiceParsed.anjumanDetected) {
          const res = await api().post('/api/ustad/progress', {
            action: 'log_anjuman',
            studentId,
            activityType: 'weekly_anjuman',
            categoryCode: String(fd.get('anjumanCategory') || 'taqreer'),
            testedJuz: 91,
            promptsPassed: 5,
            totalPrompts: 5,
            remarksUr: String(fd.get('notesUr') || '').trim()
          });
          if (!res || res.ok === false) {
            app().toast((res && res.error) || 'Could not save Anjuman log.', 'error');
            return;
          }
          state.voiceParsed = null;
          app().toast('Voice Anjuman entry confirmed & saved!', 'success');
          await loadHalqah(true);
          return;
        }

        const payload = {
          studentId,
          logDate: (state.data && state.data.currentTodayIso) || state.dateIso,
          paraNo: Number(fd.get('paraNo') || (stu && stu.current_para) || 1),
          surahName: (stu && stu.current_surah) || 'Al-Mulk (67)',
          ayahFrom: (stu && stu.current_ayah) || 1,
          ayahTo: ((stu && stu.current_ayah) || 1) + 8,
          sabaqLines: Number(fd.get('sabaqLines') || 8),
          sabqiPages: Number(fd.get('sabqiPages') || 2),
          manzilPara: Number(fd.get('manzilPara') || 1),
          manzilQuarters: 4,
          qualityGrade: Number(fd.get('qualityGrade') || 5),
          mistakesCount: Number(fd.get('mistakesCount') || 0),
          notesUr: String(fd.get('notesUr') || '').trim()
        };

        const res = await api().post('/api/ustad/hifz', payload, {
          offlineType: 'hifz_log'
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not commit Voice Sabaq.', 'error');
          return;
        }

        state.voiceParsed = null;
        if (res.queuedOffline) {
          app().toast('Voice Sabaq queued offline in IndexedDB!', 'warn');
          render();
          return;
        }

        if (res.logId && res.notifyAfterUtc) {
          upsertGraceLog({
            logId: res.logId,
            studentId,
            studentNameEn: (stu && stu.full_name_en) || 'Student',
            paraNo: payload.paraNo,
            surahName: payload.surahName,
            sabaqLines: payload.sabaqLines,
            gradeLabel: payload.qualityGrade === 5 ? 'Mumtaz' : 'Grade ' + payload.qualityGrade,
            notifyAfterUtc: res.notifyAfterUtc
          });
        }
        app().toast('Voice Sabaq confirmed & saved! 5-minute Undo grace bar active.', 'success');
        await loadHalqah(true);
        return;
      }

      // 4. Qaida / Nazirah / Tajweed Update
      if (form.id === 'ustadQaidaForm') {
        event.preventDefault();
        const fd = new FormData(form);
        const res = await api().post('/api/ustad/progress', {
          action: 'update_qaida',
          studentId: String(fd.get('studentId') || ''),
          qaidaEdition: String(fd.get('qaidaEdition') || 'noorani_17'),
          currentTakhti: Number(fd.get('currentTakhti') || 1),
          makharijBadge: String(fd.get('makharijBadge') || 'proficient'),
          remarksUr: String(fd.get('remarksUr') || '').trim()
        });
        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not update Qaida progress.', 'error');
          return;
        }
        app().toast('Qaida / Nazirah / Tajweed progress updated!', 'success');
        await loadHalqah(true);
        return;
      }

      // 5. Weekly Anjuman & Peer Saami Form
      if (form.id === 'ustadAnjumanForm') {
        event.preventDefault();
        const fd = new FormData(form);
        const res = await api().post('/api/ustad/progress', {
          action: 'log_anjuman',
          studentId: String(fd.get('studentId') || ''),
          saamiStudentId: String(fd.get('saamiStudentId') || '') || null,
          activityType: String(fd.get('activityType') || 'weekly_anjuman'),
          categoryCode: String(fd.get('categoryCode') || 'qiraat'),
          testedJuz: Number(fd.get('testedJuz') || 91),
          promptsPassed: Number(fd.get('promptsPassed') || 5),
          totalPrompts: 5,
          remarksUr: String(fd.get('remarksUr') || '').trim()
        });
        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not log Anjuman / Peer Saami.', 'error');
          return;
        }
        form.reset();
        app().toast('Weekly Anjuman / Peer Saami logged!', 'success');
        await loadHalqah(true);
        return;
      }

      // 6. Monthly General Review Form
      if (form.id === 'ustadMonthlyReviewForm') {
        event.preventDefault();
        const fd = new FormData(form);
        const res = await api().post('/api/ustad/progress', {
          action: 'log_monthly_review',
          studentId: String(fd.get('studentId') || ''),
          examMode: String(fd.get('examMode') || 'monthly_general_review'),
          hijriMonth: String(fd.get('hijriMonth') || 'Shawwal 1447'),
          subjectTitle: String(fd.get('subjectTitle') || 'Hifz & Tajweed Oral Review'),
          marksObtained: Number(fd.get('marksObtained') || 0),
          maxMarks: 100,
          seniorUstadNotes: String(fd.get('seniorUstadNotes') || '').trim()
        });
        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not log Monthly General Review.', 'error');
          return;
        }
        app().toast('Monthly General Review saved (Blind Roll: ' + (res.exam && res.exam.secret_roll_code ? res.exam.secret_roll_code : 'Recorded') + ')!', 'success');
        await loadHalqah(true);
      }
    });
  }

  async function init() {
    if (!state.initialized) {
      state.initialized = true;
      bindEvents();
    }
    if (!isAuthorized()) {
      state.data = null;
      render();
      return;
    }
    render();
    await loadHalqah(Boolean(state.data));
  }

  function renderView() {
    if (!state.initialized) {
      state.initialized = true;
      bindEvents();
    }
    if (!isAuthorized()) {
      state.data = null;
      render();
      return;
    }
    render();
    if (!state.data && !state.loading) {
      loadHalqah(false);
    }
  }

  global.MQWS_PORTAL_USTAD = {
    init,
    render: renderView
  };
})(typeof window !== 'undefined' ? window : globalThis);
