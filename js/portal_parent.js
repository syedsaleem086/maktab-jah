/* Madrasa Markazul Quran Was Sunnah - Portal 4: Parent / Wali & 2-Way WhatsApp Bot */
(function initMQWSPortalParent(global) {
  'use strict';

  const ALLOWED_ROLES = ['parent', 'shariah_lead'];

  const state = {
    initialized: false,
    loading: false,
    error: '',
    activeSubtab: 'par_today',
    selectedStudentId: '',
    data: null,
    localWaPending: {},
    localAcks: {},
    localOtpOverride: {},
    localAtGate: {},
    speaking: false,
    speakTimer: null,
    payingInvoiceId: ''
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
    return document.getElementById('panel-parent');
  }

  function esc(val) {
    return i18n().esc(val);
  }

  function fmtInr(paise) {
    return i18n().fmtInr(paise);
  }

  function fmtDate(iso) {
    return i18n().fmtDate(iso);
  }

  function isUrdu() {
    return i18n().lang === 'ur';
  }

  function isAuthorized() {
    const user = api() && api().user;
    return Boolean(user && ALLOWED_ROLES.includes(user.activeRole));
  }

  function trackLabel(track) {
    const map = {
      hifz: 'Hifz-ul-Quran',
      nazirah_qaida: 'Nazirah & Noorani Qaida',
      tajweed: 'Tajweed-ul-Quran',
      alimiyyat: 'Alimiyyat (Phase 2)',
      ifta: 'Ifta (Phase 2)'
    };
    return map[track] || String(track || 'Residential');
  }

  function attendanceBadge(status) {
    const map = {
      present: ['Present in Campus', 'badge-em'],
      absent: ['Absent', 'badge-red'],
      late: ['Arrived Late', 'badge-gold'],
      home_leave_otp: ['On Approved Home Leave (OTP)', 'badge-blue'],
      clinic_vehicle_visit: ['Clinic Visit (Madrasa Vehicle)', 'badge-gold']
    };
    const item = map[status] || [status ? String(status) : 'In Campus', 'badge-em'];
    return '<span class="badge ' + item[1] + '">' + esc(item[0]) + '</span>';
  }

  function mistakeBadge(type) {
    const map = {
      memory_blank: ['Memory Blank (Atak)', 'badge-red'],
      tajweed_madd: ['Tajweed / Madd', 'badge-gold'],
      harakat_slip: ['Harakat / Zabar-Zer', 'badge-blue'],
      makhraj_slip: ['Makhraj Slip', 'badge-gold'],
      mutashabihat_mix: ['Mutashabihat', 'badge-red'],
      luqma: ['Ustad Luqma', 'badge-blue']
    };
    const item = map[type] || [String(type || 'Review'), 'badge-gold'];
    return '<span class="badge ' + item[1] + '">' + esc(item[0]) + '</span>';
  }

  function presenceLabel(code) {
    const map = {
      in_hostel: ['Safe Inside Darul Iqamah Hostel', 'badge-em'],
      approved_home_leave_otp: ['Approved Home Leave (6-Digit Gate OTP Active)', 'badge-gold'],
      clinic_vehicle_trip: ['Madrasa Vehicle Clinic Escort', 'badge-blue'],
      excursion_group: ['Supervised Campus Excursion', 'badge-blue'],
      overdue_return: ['Return Overdue - Please Contact Office', 'badge-red']
    };
    return map[code] || [String(code || 'In Hostel'), 'badge-em'];
  }

  function qaidaEditionLabel(ed) {
    const map = {
      noorani_17: 'Noorani Qaida (17 Takhtis)',
      yassarnal_quran: 'Yassarnal Quran',
      nazirah_30_para: 'Nazirah 30-Para Quran',
      tajweed_hafs_hadar: 'Tajweed (Riwayat Hafs / Hadar)'
    };
    return map[ed] || String(ed || 'Noorani Qaida');
  }

  function makharijBadgeHtml(badge) {
    const map = {
      learning: ['Learning', 'badge-blue'],
      needs_drill: ['Needs Makharij Drill', 'badge-gold'],
      proficient: ['Proficient', 'badge-em'],
      ready_for_hifz: ['Ready for Hifz Track', 'badge-em']
    };
    const item = map[badge] || [String(badge || 'Active'), 'badge-em'];
    return '<span class="badge ' + item[1] + '">' + esc(item[0]) + '</span>';
  }

  function invoiceStatusBadge(status) {
    const map = {
      paid: ['Paid', 'badge-em'],
      waived_scholarship: ['Scholarship / Muafi Covered', 'badge-em'],
      partial: ['Partially Paid', 'badge-gold'],
      sent: ['Due', 'badge-red'],
      draft_preview: ['Upcoming', 'badge-blue']
    };
    const item = map[status] || [String(status || 'Sent'), 'badge-gold'];
    return '<span class="badge ' + item[1] + '">' + esc(item[0]) + '</span>';
  }

  /* ------------------ EXACT OVERVIEW ACCESSORS ------------------ */

  function getChildren() {
    if (!state.data || !Array.isArray(state.data.children)) return [];
    return state.data.children;
  }

  function stuObj(childBundle) {
    if (!childBundle) return {};
    return childBundle.student || childBundle;
  }

  function childId(childBundle) {
    const s = stuObj(childBundle);
    return s.id || childBundle.studentId || '';
  }

  function childNameEn(childBundle) {
    const s = stuObj(childBundle);
    return s.full_name_en || s.fullNameEn || 'Student';
  }

  function childNameUr(childBundle) {
    const s = stuObj(childBundle);
    return s.full_name_ur || s.fullNameUr || '';
  }

  function getSelectedChild() {
    const children = getChildren();
    if (children.length === 0) return null;
    const match = children.find((c) => childId(c) === state.selectedStudentId);
    if (match) return match;
    state.selectedStudentId = childId(children[0]);
    return children[0];
  }

  function getChildHostel(childBundle) {
    if (!childBundle) return {};
    const sid = childId(childBundle);
    const base = childBundle.hostelStatus || childBundle.hostel || {};
    const ov = state.localOtpOverride[sid];
    return ov ? Object.assign({}, base, ov) : base;
  }

  function getWhatsappThread(childBundle) {
    const sid = childId(childBundle);
    const serverList = (state.data && Array.isArray(state.data.whatsappHistory)) ? state.data.whatsappHistory : [];
    const filtered = serverList
      .filter((m) => !m.student_id || m.student_id === sid)
      .slice()
      .reverse();
    const pending = state.localWaPending[sid] || [];
    return filtered.concat(pending);
  }

  function getUrduAudioScript(childBundle) {
    if (!childBundle) return '';
    if (childBundle.urduAudioScript) return childBundle.urduAudioScript;
    const s = stuObj(childBundle);
    return (
      'السلام علیکم ورحمۃ اللہ۔ ' +
      (s.full_name_ur || s.full_name_en || 'طالب علم') +
      ' خانقاہ دارالاحسان سولی بیلے میں بخیر و عافیت ہیں اور روزانہ تعلیم و تربیت جاری ہے۔'
    );
  }

  /* ------------------ URDU SPEECH SYNTHESIS ("SUNIYE") ------------------ */

  function stopUrduAudio() {
    if (state.speakTimer) {
      clearTimeout(state.speakTimer);
      state.speakTimer = null;
    }
    try {
      if (global.speechSynthesis && typeof global.speechSynthesis.cancel === 'function') {
        global.speechSynthesis.cancel();
      }
    } catch (_err) {
      /* ignore */
    }
    state.speaking = false;
  }

  function playUrduAudio(text) {
    if (state.speaking) {
      stopUrduAudio();
      render();
      return;
    }
    state.speaking = true;
    render();

    let startedSpeech = false;
    try {
      if (global.speechSynthesis && typeof global.SpeechSynthesisUtterance === 'function') {
        global.speechSynthesis.cancel();
        const utter = new global.SpeechSynthesisUtterance(text);
        const voices = global.speechSynthesis.getVoices ? global.speechSynthesis.getVoices() : [];
        const urVoice = voices.find((v) => /ur|hi/i.test(v.lang || ''));
        if (urVoice) {
          utter.voice = urVoice;
          utter.lang = urVoice.lang;
        } else {
          utter.lang = 'ur-PK';
        }
        utter.rate = 0.92;
        utter.onend = () => {
          state.speaking = false;
          if (state.speakTimer) clearTimeout(state.speakTimer);
          render();
        };
        utter.onerror = () => {
          state.speaking = false;
          if (state.speakTimer) clearTimeout(state.speakTimer);
          render();
        };
        global.speechSynthesis.speak(utter);
        startedSpeech = true;
      }
    } catch (_err) {
      startedSpeech = false;
    }

    state.speakTimer = setTimeout(
      () => {
        if (state.speaking) {
          state.speaking = false;
          render();
        }
      },
      startedSpeech ? 16000 : 6500
    );
  }

  /* ------------------ DATA LOADER ------------------ */

  async function loadOverview(silent) {
    if (!isAuthorized()) return;
    if (!silent) {
      state.loading = true;
      state.error = '';
      render();
    }

    const res = await api().get('/api/parent/overview', { cacheKey: 'parent_overview' });
    state.loading = false;

    if (!res || res.ok === false) {
      state.error = (res && res.error) || 'Could not load Parent Portal overview.';
      render();
      return;
    }

    state.data = res;
    state.error = '';
    const children = getChildren();
    if (children.length > 0 && !children.some((c) => childId(c) === state.selectedStudentId)) {
      state.selectedStudentId = childId(children[0]);
    }
    render();
  }

  /* ------------------ RENDER: SIGNED-OUT PROMPT ------------------ */

  function renderSignInGate() {
    return (
      '<div class="hero">' +
      '<div>' +
      '<span class="pill-gold">Portal 4 - Parent / Wali &amp; 2-Way WhatsApp</span>' +
      '<h1>Warm, Calm Residential Ward Portal</h1>' +
      '<p>View daily Hifz Sabaq, Noorani Qaida &amp; N.I.O.S. updates, listen to Urdu "Suniye" audio summaries, confirm "Sun Liya" (works offline!), use the live 1-5 WhatsApp Bot, generate 6-digit Chhutti Gate OTPs, and submit 100% confidential Fee Muafi requests.</p>' +
      '<div class="row">' +
      '<button type="button" class="btn btn-gold btn-lg" style="min-height:52px" data-action="quick-parent-login">Sign In as Haji Imran Khan (Father of Bilal &amp; Umar)</button>' +
      '<button type="button" class="btn btn-ghost btn-lg" style="min-height:52px" data-action="open-auth">Registered Mobile + PIN</button>' +
      '</div>' +
      '</div>' +
      '<div class="hero-stats">' +
      '<div class="stat-box"><div class="stat-val ltr-keep">+91 77604 90593</div><div class="stat-lbl">Official Madrasa WhatsApp Bot</div></div>' +
      '<div class="stat-box"><div class="stat-val">Purdah Safe</div><div class="stat-lbl">Server-Side Redaction Active</div></div>' +
      '<div class="stat-box"><div class="stat-val">Zero Student App</div><div class="stat-lbl">100% Phone-Free Hostel</div></div>' +
      '<div class="stat-box"><div class="stat-val">Private Muafi</div><div class="stat-lbl">Mohtamim &amp; Finance Only</div></div>' +
      '</div>' +
      '</div>' +
      '<div class="no-student-banner">' +
      '<strong>Purdah &amp; Family Dignity Guarantee:</strong> ' +
      esc(i18n().t('purdahNotice', 'Female Wali contact details and confidential Fee Muafi requests are strictly hidden from classroom Ustads and classmates.')) +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 1 (TODAY, AUDIO & SUN LIYA) ------------------ */

  function renderTodayTab(child) {
    const s = stuObj(child);
    const sid = childId(child);
    const att = child.todayAttendance || null;
    const hifzLogs = Array.isArray(child.recentHifzLogs) ? child.recentHifzLogs : [];
    const latest = hifzLogs[0] || null;
    const qaida = child.qaidaProgress || null;
    const mistakes = Array.isArray(child.pinnedMistakes) ? child.pinnedMistakes : [];
    const exams = Array.isArray(child.recentExams) ? child.recentExams : [];
    const anjuman = Array.isArray(child.recentAnjuman) ? child.recentAnjuman : [];
    const hostel = getChildHostel(child);
    const audioTextUr = getUrduAudioScript(child);

    const isAcked = Boolean((latest && latest.parent_ack_at) || state.localAcks[sid]);
    const ackMeta = state.localAcks[sid] || (latest && latest.parent_ack_at) || '';
    const latestId = (latest && latest.id) || '';

    let studyHtml = '';
    if (latest) {
      studyHtml =
        '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-lbl">Today\'s Sabaq</div><div class="kpi-val">Para ' +
        esc(latest.para_no || s.current_para || 1) +
        '</div><div class="kpi-sub">' +
        esc(latest.surah_name || s.current_surah || '') +
        ' (Ayah ' +
        esc(latest.ayah_from || 1) +
        '-' +
        esc(latest.ayah_to || 10) +
        ') &bull; ' +
        esc(latest.sabaq_lines || 0) +
        ' lines</div></div>' +
        '<div class="kpi-card gold"><div class="kpi-lbl">Sabqi &amp; Manzil</div><div class="kpi-val">' +
        esc(latest.sabqi_pages || 0) +
        ' pg / P-' +
        esc(latest.manzil_para || '-') +
        '</div><div class="kpi-sub">' +
        esc(latest.manzil_quarters || 0) +
        ' Manzil quarters &bull; ' +
        esc(latest.mistakes_count ?? 0) +
        ' mistake pin(s)</div></div>' +
        '<div class="kpi-card blue"><div class="kpi-lbl">Grade &amp; N.I.O.S.</div><div class="kpi-val">' +
        esc(latest.grade_label || 'Mumtaz') +
        '</div><div class="kpi-sub">N.I.O.S. Class ' +
        esc(s.nios_class || '-') +
        ' &bull; Date: ' +
        esc(fmtDate(latest.log_date)) +
        '</div></div>' +
        '</div>' +
        (latest.notes_ur
          ? '<div class="card" style="background:#FFFDF6;border-color:var(--gold-border);margin-bottom:0">' +
            '<div class="field-label">Ustad Daily Note (' + esc(latest.ustad_name_en || s.assigned_ustad_name_en || 'Ustad') + ')</div>' +
            '<div class="urdu" lang="ur" style="margin-top:4px;color:var(--emerald-dark)">' +
            esc(latest.notes_ur) +
            '</div></div>'
          : '');
    } else if (qaida) {
      studyHtml =
        '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-lbl">Noorani Qaida / Nazirah</div><div class="kpi-val">Takhti ' +
        esc(qaida.current_takhti || 1) +
        '</div><div class="kpi-sub">' +
        esc(qaidaEditionLabel(qaida.qaida_edition)) +
        '</div></div>' +
        '<div class="kpi-card gold"><div class="kpi-lbl">Makharij &amp; Fluency</div><div class="kpi-val" style="font-size:18px;margin-top:4px">' +
        makharijBadgeHtml(qaida.makharij_badge) +
        '</div><div class="kpi-sub">Updated: ' +
        esc(fmtDate(qaida.updated_at)) +
        '</div></div>' +
        '<div class="kpi-card blue"><div class="kpi-lbl">N.I.O.S. Schooling</div><div class="kpi-val">Class ' +
        esc(s.nios_class || '-') +
        '</div><div class="kpi-sub">' +
        esc(s.current_surah || trackLabel(s.program_track)) +
        '</div></div>' +
        '</div>' +
        (qaida.remarks_ur
          ? '<div class="card" style="background:#FFFDF6;border-color:var(--gold-border);margin-bottom:0">' +
            '<div class="field-label">Qari Sahab Remarks (' + esc(s.assigned_ustad_name_en || 'Qari Sahab') + ')</div>' +
            '<div class="urdu" lang="ur" style="margin-top:4px;color:var(--emerald-dark)">' +
            esc(qaida.remarks_ur) +
            '</div></div>'
          : '');
    } else {
      studyHtml =
        '<div class="empty-state">Residential study active: ' +
        esc(trackLabel(s.program_track)) +
        ', Para ' +
        esc(s.current_para || 1) +
        ', N.I.O.S. Class ' +
        esc(s.nios_class || '-') +
        '.</div>';
    }

    const suniyeCard =
      '<div class="card" style="border-top:4px solid var(--gold);background:linear-gradient(180deg,#FFFFFF 0%,#FFFDF7 100%)">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">1-Tap "Suniye" Urdu Audio Summary &amp; Ustad Acknowledgement</h3>' +
      '<div class="help-text">Play the warm Urdu voice summary and tap "Sun Liya" so your child\'s Ustad receives a live green tick (works offline!).</div>' +
      '</div>' +
      (state.speaking ? '<span class="badge badge-gold">Playing Urdu Audio...</span>' : '<span class="badge badge-em">Urdu Audio Ready</span>') +
      '</div>' +
      '<div class="urdu" lang="ur" style="background:#FAF8F3;border:1px solid var(--gold-border);border-radius:12px;padding:14px 18px;margin-bottom:14px;color:#07392C">' +
      esc(audioTextUr) +
      '</div>' +
      '<div class="row">' +
      '<button type="button" class="btn ' +
      (state.speaking ? 'btn-danger' : 'btn-gold') +
      ' btn-lg" style="min-height:52px" data-action="play-suniye">' +
      (state.speaking ? 'Stop Urdu Audio' : 'Suniye (Play Urdu Audio Summary)') +
      '</button>' +
      '<button type="button" class="btn btn-emerald btn-lg" style="min-height:52px" data-action="sun-liya" data-student-id="' +
      esc(sid) +
      '" data-hifz-log-id="' +
      esc(latestId) +
      '">' +
      (isAcked ? 'Sun Liya Confirmed (Green Tick Synced to Ustad)' : 'Sun Liya (Acknowledge to Ustad)') +
      '</button>' +
      '</div>' +
      (isAcked
        ? '<div class="shariah-banner allow" style="margin-top:12px;margin-bottom:0">' +
          '<strong>JazakAllahu Khairan!</strong> Your "Sun Liya" green tick has synced to ' +
          esc(s.assigned_ustad_name_en || 'the Halqah Ustad') +
          (ackMeta === 'queued_offline' ? ' (saved offline on this device; will sync automatically when signal returns).' : '.') +
          '</div>'
        : '') +
      '</div>';

    // Unresolved Mushaf pinned words rendered strictly with AlQuran Neo (.arabic)
    const mistakesCard =
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">15-Line Mushaf Words to Practice (AlQuran Neo)</h3>' +
      '<span class="badge ' +
      (mistakes.length > 0 ? 'badge-gold' : 'badge-em') +
      '">' +
      esc(mistakes.length) +
      ' Active Pin(s)</span>' +
      '</div>' +
      (mistakes.length === 0
        ? '<div class="empty-state">MashaAllah! Zero unresolved Mushaf word pins for ' + esc(childNameEn(child)) + '.</div>'
        : '<div class="grid-3">' +
          mistakes
            .map((m) => {
              const streak = Number(m.clean_streak || 0);
              return (
                '<div class="card" style="margin-bottom:0;background:#FFFDF6;border-color:var(--emerald-border)">' +
                '<div class="row-between">' +
                mistakeBadge(m.mistake_type) +
                '<span class="help-text ltr-keep">Page ' +
                esc(m.mushaf_page || '-') +
                ' &bull; ' +
                esc(m.surah_ayah_word || '') +
                '</span>' +
                '</div>' +
                '<div class="arabic" lang="ar" style="font-size:30px;text-align:center;margin:10px 0;color:#0F172A">' +
                esc(m.arabic_word || '') +
                '</div>' +
                '<div class="help-text">Clean recitation streak: <strong>' +
                esc(streak) +
                ' / 3</strong> (auto-clears at 3 clean recitations)</div>' +
                '</div>'
              );
            })
            .join('') +
          '</div>') +
      '</div>';

    const examsCard =
      '<div class="card">' +
      '<div class="card-head"><h3 class="card-title">Monthly General Review &amp; Exam Scores</h3><span class="badge badge-blue">' +
      esc(exams.length) +
      ' Record(s)</span></div>' +
      (exams.length === 0
        ? '<div class="empty-state">No exam review scores published for this child yet.</div>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Month / Exam</th><th>Subject</th><th class="num">Score</th><th>Grade</th></tr></thead><tbody>' +
          exams
            .map((ex) => (
              '<tr>' +
              '<td><strong>' +
              esc(ex.hijri_month || '-') +
              '</strong><div class="help-text">' +
              esc(String(ex.exam_mode || '').replace(/_/g, ' ')) +
              '</div></td>' +
              '<td>' +
              esc(ex.subject_title || '-') +
              (ex.senior_ustad_notes ? '<div class="help-text">' + esc(ex.senior_ustad_notes) + '</div>' : '') +
              '</td>' +
              '<td class="num"><strong>' +
              esc(ex.marks_obtained ?? 0) +
              ' / ' +
              esc(ex.max_marks ?? 100) +
              '</strong></td>' +
              '<td><span class="badge badge-em">' +
              esc(ex.grade_tier || 'Good') +
              '</span></td>' +
              '</tr>'
            ))
            .join('') +
          '</tbody></table></div>') +
      '</div>';

    const anjumanCard =
      '<div class="card">' +
      '<div class="card-head"><h3 class="card-title">Weekly Anjuman &amp; Peer Saami Notes</h3><span class="badge badge-gold">' +
      esc(anjuman.length) +
      ' Record(s)</span></div>' +
      (anjuman.length === 0
        ? '<div class="empty-state">No Weekly Anjuman or Peer Saami records logged yet.</div>'
        : '<div class="stack">' +
          anjuman
            .map((a) => (
              '<div style="border:1px solid var(--line);border-radius:11px;padding:12px 14px;background:var(--surface-alt)">' +
              '<div class="row-between">' +
              '<span class="badge badge-em">' +
              esc(String(a.activity_type || 'weekly_anjuman').replace(/_/g, ' ')) +
              ' - ' +
              esc(String(a.category_code || 'qiraat').replace(/_/g, ' ')) +
              '</span>' +
              '<span class="help-text">' +
              esc(a.prompts_passed ?? 5) +
              '/' +
              esc(a.total_prompts ?? 5) +
              ' prompts &bull; ' +
              esc(fmtDate(a.conducted_at)) +
              '</span>' +
              '</div>' +
              (a.remarks_ur ? '<div class="urdu" lang="ur" style="margin-top:6px">' + esc(a.remarks_ur) + '</div>' : '') +
              '</div>'
            ))
            .join('') +
          '</div>') +
      '</div>';

    return (
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">Daily Progress: ' +
      esc(childNameEn(child)) +
      (childNameUr(child) ? ' <span class="urdu" lang="ur" style="font-weight:400;margin-inline-start:8px">' + esc(childNameUr(child)) + '</span>' : '') +
      '</h3>' +
      '<div class="help-text">GR: ' +
      esc(s.gr_number || '-') +
      ' &bull; ' +
      esc(trackLabel(s.program_track)) +
      (s.assigned_ustad_name_en ? ' &bull; Ustad: ' + esc(s.assigned_ustad_name_en) : '') +
      (hostel.room_code ? ' &bull; Darul Iqamah ' + esc(hostel.room_code) + ' (' + esc(hostel.bed_code || '') + ')' : '') +
      '</div>' +
      '</div>' +
      '<div class="row">' +
      attendanceBadge(att && att.status) +
      '</div>' +
      '</div>' +
      studyHtml +
      '</div>' +
      suniyeCard +
      mistakesCard +
      '<div class="grid-2">' +
      examsCard +
      anjumanCard +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 2 (ZERO-APP 2-WAY WHATSAPP BOT) ------------------ */

  function renderWhatsappTab(child) {
    const sid = childId(child);
    const messages = getWhatsappThread(child);
    const waButtons = [
      { digit: 1, label: '1 = Sun Liya', desc: 'Acknowledge today\'s Sabaq to Ustad' },
      { digit: 2, label: '2 = Request Gate OTP', desc: 'Generate 6-digit Chhutti pass' },
      { digit: 3, label: '3 = Urdu Audio & Monthly Review', desc: 'Latest exam & daily summary' },
      { digit: 4, label: '4 = Dignified Needs / Bank IFSC', desc: 'Segregated Bank A/B/C info' },
      { digit: 5, label: '5 = Request Ustad Callback', desc: 'Schedule Asr-Maghrib callback' }
    ];

    const bubblesHtml =
      messages.length === 0
        ? '<div class="wa-bubble">' +
          'Assalamu Alaikum! Connected to Madrasa Markazul Quran Was Sunnah (+91 77604 90593). Tap any live reply button (1-5) below for ' +
          esc(childNameEn(child)) +
          '.' +
          '<div class="urdu" lang="ur" style="margin-top:6px">السلام علیکم! مدرسہ مرکز القرآن والسنہ کے سرکاری واٹس ایپ بوٹ سے رابطہ قائم ہے۔ نیچے 1 تا 5 بٹن دبائیں۔</div>' +
          '</div>'
        : messages
            .map((m) => {
              const isUser = Boolean(m.isUser);
              const ts = m.created_at || m.send_after_utc || '';
              return (
                '<div class="wa-bubble' +
                (isUser ? ' user' : '') +
                '">' +
                (m.message_en ? '<div>' + esc(m.message_en) + '</div>' : '') +
                (m.message_ur ? '<div class="urdu" lang="ur" style="margin-top:6px;border-top:1px dashed rgba(15,23,42,0.12);padding-top:4px">' + esc(m.message_ur) + '</div>' : '') +
                '<span class="wa-time">' +
                esc(ts ? String(ts).replace('T', ' ').slice(0, 16) : 'Just now') +
                '</span>' +
                '</div>'
              );
            })
            .join('');

    return (
      '<div class="card" style="padding:0;overflow:hidden;border:none;background:transparent;box-shadow:none">' +
      '<div class="wa-chat">' +
      '<div class="wa-header">' +
      '<div>' +
      '<strong>Madrasa Markazul Quran Was Sunnah - Official WhatsApp Bot</strong>' +
      '<div style="font-size:12px;opacity:0.9" class="ltr-keep">+91 77604 90593 &bull; Ward: ' +
      esc(childNameEn(child)) +
      '</div>' +
      '</div>' +
      '<span class="pill-gold">Live 2-Way Campus Bot</span>' +
      '</div>' +
      '<div class="wa-messages" id="parentWaMessages">' +
      bubblesHtml +
      '</div>' +
      '<div class="wa-composer">' +
      waButtons
        .map(
          (b) =>
            '<button type="button" class="btn btn-emerald btn-sm" style="min-height:42px" data-action="wa-reply" data-student-id="' +
            esc(sid) +
            '" data-digit="' +
            esc(b.digit) +
            '" title="' +
            esc(b.desc) +
            '">' +
            esc(b.label) +
            '</button>'
        )
        .join('') +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 3 (DARUL IQAMAH 6-DIGIT GATE OTP & VISIT) ------------------ */

  function renderGatePassTab(child) {
    const s = stuObj(child);
    const sid = childId(child);
    const hostel = getChildHostel(child);
    const pInfo = presenceLabel(hostel.presence_state || 'in_hostel');
    const otp = hostel.active_otp_code || '';
    const pickup = hostel.active_pickup_person || '';
    const returnDue = hostel.leave_return_due || '';
    const guardianName =
      (state.data && state.data.guardian && state.data.guardian.fullNameEn) ||
      (api() && api().user && api().user.fullNameEn) ||
      'Haji Imran Khan (Father)';
    const defaultReturn = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) + 'T18:00';
    const atGateMsg = state.localAtGate[sid] || '';

    return (
      '<div class="grid-2">' +
      '<div class="gate-pass-card">' +
      '<div class="row-between" style="margin-bottom:10px">' +
      '<div>' +
      '<h3 class="card-title">Darul Iqamah Residential Gate Pass</h3>' +
      '<div class="help-text">24/7 Watchman CCTV-CAM-01 Verification &bull; Sulibele Main Gate</div>' +
      '</div>' +
      '<span class="badge ' +
      pInfo[1] +
      '">' +
      esc(pInfo[0]) +
      '</span>' +
      '</div>' +
      '<div class="stack">' +
      '<div><strong>Student:</strong> ' +
      esc(childNameEn(child)) +
      ' (' +
      esc(s.gr_number || '-') +
      ')</div>' +
      '<div><strong>Hostel Room / Bed:</strong> ' +
      esc(hostel.room_code || 'R01') +
      ' / ' +
      esc(hostel.bed_code || 'Assigned') +
      ' &bull; Bedding: ' +
      esc(String(hostel.bedding_status || 'clean_issued').replace(/_/g, ' ')) +
      '</div>' +
      (otp
        ? '<div style="padding:12px;background:#FFFDF6;border:1px solid var(--gold-border);border-radius:12px">' +
          '<div class="field-label" style="margin-bottom:6px">Active 6-Digit Chhutti Gate OTP (Show to 24/7 Watchman under CCTV)</div>' +
          '<div class="gate-pass-otp ltr-keep">' +
          esc(otp) +
          '</div>' +
          '<div class="help-text" style="margin-top:8px">Pickup Wali: <strong>' +
          esc(pickup || guardianName) +
          '</strong>' +
          (returnDue ? ' &bull; Return Due: <strong>' + esc(String(returnDue).replace('T', ' ')) + '</strong>' : '') +
          '</div>' +
          '<div style="margin-top:10px"><button type="button" class="btn btn-outline btn-sm" data-action="print-gate-pass">Preview / Print Gate Pass</button></div>' +
          '</div>'
        : '<div class="help-text">No active Chhutti Leave OTP right now. Use the Request Chhutti Leave form to generate a live 6-digit Gate OTP.</div>') +
      '<div style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px">' +
      '<button type="button" class="btn btn-gold btn-lg btn-block" style="min-height:52px" data-action="im-at-gate" data-student-id="' +
      esc(sid) +
      '">I Am At Campus Gate (Notify Caretaker &amp; 24/7 Watchman)</button>' +
      (atGateMsg
        ? '<div class="shariah-banner allow" style="margin-top:10px;margin-bottom:0">' + esc(atGateMsg) + '</div>'
        : '') +
      '</div>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">Request Chhutti Leave (6-Digit Gate OTP)</h3>' +
      '<span class="badge badge-gold">CCTV-CAM-01 Logged</span>' +
      '</div>' +
      '<form id="parentChhuttiForm" class="form-grid" data-student-id="' +
      esc(sid) +
      '">' +
      '<div class="field field-full">' +
      '<label for="chhuttiPickup" class="field-label">Authorized Pickup Person Name</label>' +
      '<input type="text" id="chhuttiPickup" name="pickupPersonName" class="input" value="' +
      esc(guardianName) +
      '" required />' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="chhuttiReturn" class="field-label">Expected Return Date &amp; Time to Darul Iqamah</label>' +
      '<input type="datetime-local" id="chhuttiReturn" name="returnDue" class="input ltr-keep" value="' +
      esc(defaultReturn) +
      '" required />' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-emerald btn-lg btn-block" style="min-height:52px">Generate Live 6-Digit Chhutti Gate OTP</button>' +
      '</div>' +
      '</form>' +
      '</div>' +
      '</div>'
    );
  }

  /* ------------------ RENDER: SUB-TAB 4 (FEES, POCKET WALLET & PRIVATE MUAFI) ------------------ */

  function renderFeesTab(child) {
    const sid = childId(child);
    const invoices = Array.isArray(child.feeInvoices) ? child.feeInvoices : [];
    const walletHistory = Array.isArray(child.walletHistory) ? child.walletHistory : [];
    const walletBalance = Number(child.walletBalanceMinor || 0);
    const muafiList = Array.isArray(child.muafiRequests) ? child.muafiRequests : [];

    const invoicesHtml =
      invoices.length === 0
        ? '<div class="empty-state">No monthly boarding or N.I.O.S. invoices on record for this child yet.</div>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Invoice</th><th>Month &amp; Description</th><th class="num">Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          invoices
            .map((inv) => {
              const amt = Number(inv.amount_minor || 0);
              const paid = Number(inv.paid_minor || 0);
              const rem = Math.max(0, amt - paid);
              const st = inv.payment_status || 'sent';
              const isOpenPay = state.payingInvoiceId === inv.id;

              const actionCell =
                st === 'paid' || st === 'waived_scholarship'
                  ? '<button type="button" class="btn btn-outline btn-sm" data-action="view-fee-receipt" data-invoice-id="' +
                    esc(inv.id) +
                    '">View / Print Receipt</button>'
                  : '<button type="button" class="btn btn-emerald btn-sm" data-action="toggle-pay-fee" data-invoice-id="' +
                    esc(inv.id) +
                    '">' +
                    (isOpenPay ? 'Close' : 'Record UPI / Bank UTR Payment') +
                    '</button>';

              let payRow = '';
              if (isOpenPay) {
                const defaultUtr = 'UPI' + String(Date.now()).slice(-9);
                payRow =
                  '<tr><td colspan="5" style="background:var(--emerald-soft)">' +
                  '<form class="form-grid" data-form="pay-fee" data-invoice-id="' +
                  esc(inv.id) +
                  '">' +
                  '<div class="field"><label class="field-label">UPI / Bank UTR Reference</label>' +
                  '<input type="text" name="bankUtrRef" class="input ltr-keep" value="' +
                  esc(defaultUtr) +
                  '" minlength="4" required /></div>' +
                  '<div class="field"><label class="field-label">Payment Mode</label>' +
                  '<select name="paymentMode" class="select"><option value="upi">UPI</option><option value="bank_transfer">Bank Transfer</option><option value="imps">IMPS</option><option value="neft">NEFT</option></select></div>' +
                  '<div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-emerald">Confirm Payment (' +
                  esc(fmtInr(rem || amt)) +
                  ') &amp; Issue Verifiable Receipt</button></div>' +
                  '</form></td></tr>';
              }

              return (
                '<tr>' +
                '<td class="ltr-keep"><strong>' +
                esc(inv.invoice_no || inv.id) +
                '</strong>' +
                (inv.receipt_serial ? '<div class="help-text">' + esc(inv.receipt_serial) + '</div>' : '') +
                '</td>' +
                '<td><strong>' +
                esc(inv.billing_month || '-') +
                '</strong><div class="help-text">' +
                esc(inv.title_en || 'Monthly Boarding & N.I.O.S. Support') +
                '</div></td>' +
                '<td class="num"><strong>' +
                esc(fmtInr(amt)) +
                '</strong>' +
                (paid > 0 && paid < amt ? '<div class="help-text">Paid: ' + esc(fmtInr(paid)) + '</div>' : '') +
                '</td>' +
                '<td>' +
                invoiceStatusBadge(st) +
                '</td>' +
                '<td>' +
                actionCell +
                '</td>' +
                '</tr>' +
                payRow
              );
            })
            .join('') +
          '</tbody></table></div>';

    const walletHtml =
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h3 class="card-title">Cashless Pocket-Money &amp; Stationery Ledger</h3>' +
      '<div class="help-text">Zero physical cash needed &bull; Weekly spending cap: Rs. 100 / week</div>' +
      '</div>' +
      '<div style="text-align:end"><div class="kpi-lbl" style="margin:0">Current Balance</div><div class="kpi-val">' +
      esc(fmtInr(walletBalance)) +
      '</div></div>' +
      '</div>' +
      '<form id="parentWalletTopupForm" class="form-grid" data-student-id="' +
      esc(sid) +
      '" style="margin-bottom:14px;padding:12px;background:var(--surface-alt);border-radius:12px;border:1px solid var(--line)">' +
      '<div class="field">' +
      '<label for="walletAmountInr" class="field-label">Top-Up Amount (INR)</label>' +
      '<input type="number" id="walletAmountInr" name="amountInr" class="input ltr-keep" min="10" max="25000" step="10" value="300" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="walletUtr" class="field-label">UPI / Bank UTR Reference (Optional)</label>' +
      '<input type="text" id="walletUtr" name="bankUtrRef" class="input ltr-keep" placeholder="e.g. UPI6099112233" />' +
      '</div>' +
      '<div class="field" style="justify-content:flex-end">' +
      '<button type="submit" class="btn btn-emerald">1-Tap Wallet Top-Up</button>' +
      '</div>' +
      '<div class="field-full row">' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="preset-topup" data-amount="200">Rs. 200</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="preset-topup" data-amount="500">Rs. 500</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="preset-topup" data-amount="1000">Rs. 1,000</button>' +
      '</div>' +
      '</form>' +
      (walletHistory.length === 0
        ? '<div class="empty-state">No pocket wallet transactions yet.</div>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Item / Note</th><th class="num">Amount</th><th class="num">Balance</th></tr></thead><tbody>' +
          walletHistory
            .map((tx) => {
              const amt = Number(tx.amount_minor || 0);
              const bal = Number(tx.running_balance_minor || 0);
              const isCredit = amt >= 0;
              return (
                '<tr>' +
                '<td>' +
                esc(fmtDate(tx.created_at)) +
                '</td>' +
                '<td><strong>' +
                esc(tx.item_note || tx.txn_type || '-') +
                '</strong></td>' +
                '<td class="num"><span class="badge ' +
                (isCredit ? 'badge-em' : 'badge-gold') +
                '">' +
                (isCredit ? '+' : '') +
                esc(fmtInr(amt)) +
                '</span></td>' +
                '<td class="num"><strong>' +
                esc(fmtInr(bal)) +
                '</strong></td>' +
                '</tr>'
              );
            })
            .join('') +
          '</tbody></table></div>') +
      '</div>';

    const muafiCard =
      '<div class="card" style="border-top:4px solid var(--emerald);background:linear-gradient(180deg,#FFFFFF 0%,#F8FDFB 100%)">' +
      '<div class="card-head">' +
      '<h3 class="card-title">100% Confidential Fee Muafi Request</h3>' +
      '<span class="badge badge-em">Zero Ustad / Classmate Visibility</span>' +
      '</div>' +
      '<div class="no-student-banner">' +
      '<strong>Strict Confidentiality Guarantee:</strong> Zero visibility to Ustads, Caretakers, or classmates. Routed exclusively to <strong>Mufti Abu Burairah Faisal Sahab (Mohtamim)</strong> &amp; <strong>Haji Yusuf Sahab (Finance Lead)</strong>.' +
      '</div>' +
      (muafiList.length > 0
        ? '<div class="stack" style="margin-bottom:14px">' +
          muafiList
            .map(
              (m) =>
                '<div style="border:1px solid var(--emerald-border);background:var(--emerald-soft);border-radius:10px;padding:10px 14px">' +
                '<div class="row-between"><strong>Requested Relief: ' +
                esc(m.requested_waiver_pct || 50) +
                '%</strong><span class="badge badge-gold">' +
                esc(m.status || 'pending') +
                '</span></div>' +
                (m.review_note
                  ? '<div class="help-text" style="margin-top:4px">Leadership Note: ' + esc(m.review_note) + '</div>'
                  : '<div class="help-text" style="margin-top:4px">Submitted ' + esc(fmtDate(m.created_at)) + ' - Exclusively visible to Mohtamim &amp; Finance Lead.</div>') +
                '</div>'
            )
            .join('') +
          '</div>'
        : '') +
      '<form id="parentMuafiForm" class="form-grid" data-student-id="' +
      esc(sid) +
      '">' +
      '<div class="field">' +
      '<label for="muafiPct" class="field-label">Requested Fee Waiver Percentage</label>' +
      '<select id="muafiPct" name="requestedWaiverPct" class="select">' +
      '<option value="25">25% Relief</option>' +
      '<option value="50" selected>50% Relief</option>' +
      '<option value="75">75% Relief</option>' +
      '<option value="100">100% Full Muafi / Scholarship</option>' +
      '</select>' +
      '</div>' +
      '<div class="field field-full">' +
      '<label for="muafiReason" class="field-label">Private Family Note (Mohtamim &amp; Finance Lead Only)</label>' +
      '<textarea id="muafiReason" name="reasonPrivate" class="textarea" minlength="5" placeholder="Share your family circumstances in complete dignity and confidence..." required></textarea>' +
      '</div>' +
      '<div class="form-actions">' +
      '<button type="submit" class="btn btn-emerald">Submit 100% Private Muafi Request</button>' +
      '</div>' +
      '</form>' +
      '</div>';

    return (
      '<div class="card">' +
      '<div class="card-head">' +
      '<h3 class="card-title">Monthly Boarding &amp; N.I.O.S. Fee Invoices</h3>' +
      '<span class="badge badge-blue">' +
      esc(invoices.length) +
      ' Invoice(s)</span>' +
      '</div>' +
      invoicesHtml +
      '</div>' +
      '<div class="grid-2">' +
      walletHtml +
      muafiCard +
      '</div>'
    );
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
      root.innerHTML = '<div class="card"><div class="loading-state">Loading Parent / Wali Portal...</div></div>';
      return;
    }

    const children = getChildren();
    const activeChild = getSelectedChild();
    const guardianName =
      (state.data && state.data.guardian && state.data.guardian.fullNameEn) ||
      (api().user && api().user.fullNameEn) ||
      'Parent / Wali';

    const siblingBar =
      '<div class="card" style="padding:14px 16px;background:linear-gradient(135deg,#07392C 0%,#0B4F3E 100%);color:#FFFFFF;border-color:var(--gold)">' +
      '<div class="row-between" style="margin-bottom:10px">' +
      '<div>' +
      '<div style="font-size:12px;color:#FDE68A;font-weight:700;text-transform:uppercase;letter-spacing:0.04em">Multi-Child Sibling Switcher' +
      (state.data && state.data.isPreviewMode ? ' (Shariah Lead Preview)' : ' &bull; Purdah Protected') +
      '</div>' +
      '<div style="font-size:16px;font-weight:700">Assalamu Alaikum, ' +
      esc(guardianName) +
      '</div>' +
      '</div>' +
      '<div class="row">' +
      '<span class="pill-gold ltr-keep">WhatsApp: +91 77604 90593</span>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="refresh-parent">Refresh</button>' +
      '</div>' +
      '</div>' +
      '<div class="row">' +
      (children.length === 0
        ? '<span class="pill-gold">No linked wards found</span>'
        : children
            .map((c) => {
              const s = stuObj(c);
              const cid = childId(c);
              const isSelected = cid === childId(activeChild);
              const progText =
                s.program_track === 'hifz'
                  ? 'Hifz Para ' + (s.current_para || 1)
                  : c.qaidaProgress && c.qaidaProgress.current_takhti
                    ? 'Noorani Qaida Takhti ' + c.qaidaProgress.current_takhti
                    : trackLabel(s.program_track);
              return (
                '<button type="button" class="btn ' +
                (isSelected ? 'btn-gold' : 'btn-ghost') +
                '" data-action="select-child" data-student-id="' +
                esc(cid) +
                '" style="min-height:48px">' +
                '<span><strong>' +
                esc(childNameEn(c)) +
                '</strong> - ' +
                esc(progText) +
                ' + N.I.O.S. Class ' +
                esc(s.nios_class || '-') +
                '</span>' +
                '</button>'
              );
            })
            .join('')) +
      '</div>' +
      '</div>';

    const subtabsHtml =
      '<div class="subtabs" role="tablist" aria-label="Parent Portal Sections">' +
      [
        { id: 'par_today', label: isUrdu() ? '1. آج کا سبق اور سنیے آڈیو' : '1. Today\'s Sabaq, N.I.O.S. & "Suniye" Audio' },
        { id: 'par_wa', label: isUrdu() ? '2. واٹس ایپ بوٹ (1 تا 5)' : '2. Zero-App 2-Way WhatsApp Bot' },
        { id: 'par_pass', label: isUrdu() ? '3. دارالاقامہ گیٹ او ٹی پی' : '3. Darul Iqamah 6-Digit Gate OTP & Visit' },
        { id: 'par_fees', label: isUrdu() ? '4. فیس، والٹ اور خفیہ معافی' : '4. Fees, Pocket Wallet & Private Muafi' }
      ]
        .map(
          (st) =>
            '<button type="button" class="subtab-btn' +
            (state.activeSubtab === st.id ? ' active' : '') +
            '" data-subtab="' +
            esc(st.id) +
            '" style="min-height:46px">' +
            esc(st.label) +
            '</button>'
        )
        .join('') +
      '</div>';

    let bodyHtml = '';
    if (state.error) {
      bodyHtml =
        '<div class="error-text" style="margin-bottom:14px">' +
        esc(state.error) +
        ' <button type="button" class="btn btn-outline btn-sm" data-action="refresh-parent">Retry</button></div>';
    } else if (!activeChild) {
      bodyHtml = '<div class="card"><div class="empty-state">No residential students are linked to this Parent / Wali profile yet.</div></div>';
    } else if (state.activeSubtab === 'par_today') {
      bodyHtml = renderTodayTab(activeChild);
    } else if (state.activeSubtab === 'par_wa') {
      bodyHtml = renderWhatsappTab(activeChild);
    } else if (state.activeSubtab === 'par_pass') {
      bodyHtml = renderGatePassTab(activeChild);
    } else {
      bodyHtml = renderFeesTab(activeChild);
    }

    root.innerHTML = siblingBar + subtabsHtml + bodyHtml;
  }

  /* ------------------ PRINTABLE RECEIPT & GATE PASS MODALS ------------------ */

  function openFeeReceiptModal(child, inv) {
    if (!inv || !app()) return;
    const s = stuObj(child);
    const serial = inv.receipt_serial || inv.invoice_no || 'MQWS-REC';
    const amt = Number(inv.paid_minor || inv.amount_minor || 0);
    const html =
      '<div class="receipt-sheet">' +
      '<div class="row-between" style="border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:14px">' +
      '<div>' +
      '<h3 style="margin:0;color:var(--emerald-dark)">Madrasa Markazul Quran Was Sunnah</h3>' +
      '<div class="help-text">Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129 (Est. 2013)</div>' +
      '</div>' +
      '<span class="badge badge-em">SHA-256 Verified Receipt</span>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:12px">' +
      '<div><strong>Receipt Serial:</strong> <span class="ltr-keep">' + esc(serial) + '</span></div>' +
      '<div><strong>Invoice No:</strong> <span class="ltr-keep">' + esc(inv.invoice_no || '-') + '</span></div>' +
      '<div><strong>Student:</strong> ' + esc(s.full_name_en) + ' (' + esc(s.gr_number || '') + ')</div>' +
      '<div><strong>Billing Month:</strong> ' + esc(inv.billing_month || '-') + '</div>' +
      '<div><strong>Amount Received:</strong> ' + esc(fmtInr(amt)) + '</div>' +
      '<div><strong>Reference / Mode:</strong> ' + esc(inv.bank_ref_matched || inv.payment_mode || 'UPI') + '</div>' +
      '</div>' +
      '<div class="help-text">Issued by Haji Yusuf Sahab (Finance &amp; Admin). Verify anytime on Portal 1 using Serial No: ' + esc(serial) + '.</div>' +
      '</div>';
    app().openDetailModal('Official Fee Receipt - ' + serial, html);
  }

  function openGatePassModal(child) {
    const s = stuObj(child);
    const hostel = getChildHostel(child);
    const otp = hostel.active_otp_code || '------';
    const html =
      '<div class="receipt-sheet">' +
      '<h3 style="margin-top:0;color:var(--emerald-dark)">Darul Iqamah Official Chhutti Gate Pass</h3>' +
      '<p class="help-text">Present this 6-digit OTP to Janab Kareemullah (24/7 Main Gate Watchman) under CCTV-CAM-01.</p>' +
      '<div style="text-align:center;margin:18px 0"><div class="gate-pass-otp ltr-keep" style="font-size:28px">' +
      esc(otp) +
      '</div></div>' +
      '<div class="grid-2">' +
      '<div><strong>Student:</strong> ' + esc(s.full_name_en) + '</div>' +
      '<div><strong>GR Number:</strong> ' + esc(s.gr_number || '-') + '</div>' +
      '<div><strong>Darul Iqamah Bed:</strong> ' + esc(hostel.room_code || 'R01') + ' / ' + esc(hostel.bed_code || '-') + '</div>' +
      '<div><strong>Pickup Wali:</strong> ' + esc(hostel.active_pickup_person || 'Guardian') + '</div>' +
      '<div><strong>Expected Return:</strong> ' + esc(hostel.leave_return_due || '-') + '</div>' +
      '<div><strong>Campus Contact:</strong> +91 77604 90593</div>' +
      '</div></div>';
    app().openDetailModal('Darul Iqamah Gate Pass - ' + s.full_name_en, html);
  }

  /* ------------------ ACTIONS ------------------ */

  async function handleSunLiya(studentId, hifzLogId) {
    const res = await api().post(
      '/api/parent/actions',
      { action: 'sun_liya', studentId },
      {
        offlineType: 'parent_ack',
        offlinePayload: { studentId, hifzLogId: hifzLogId || undefined }
      }
    );

    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'Could not record Sun Liya acknowledgement.', 'error');
      return;
    }

    if (res.queuedOffline) {
      state.localAcks[studentId] = 'queued_offline';
      app().toast(i18n().t('offlineSavedToast', 'Saved offline on this device. Will sync when signal returns.'), 'warn');
      render();
      return;
    }

    state.localAcks[studentId] = res.ackAt || new Date().toISOString();
    app().toast('Sun Liya confirmed! Green tick synced to Ustad.', 'success');
    await loadOverview(true);
  }

  async function handleWhatsappReply(studentId, digit) {
    const labels = {
      1: '1 - Sun Liya (Acknowledge Sabaq)',
      2: '2 - Request 6-Digit Chhutti Gate OTP',
      3: '3 - Send Urdu Audio & Monthly Review',
      4: '4 - Dignified Needs Board & Bank IFSC',
      5: '5 - Request Ustad Callback'
    };

    if (!state.localWaPending[studentId]) state.localWaPending[studentId] = [];
    state.localWaPending[studentId].push({
      isUser: true,
      message_en: labels[digit] || String(digit),
      created_at: new Date().toISOString()
    });
    render();

    const res = await api().post('/api/parent/actions', {
      action: 'whatsapp_reply',
      studentId,
      digit: String(digit)
    });

    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'WhatsApp Bot requires internet connection.', 'error');
      return;
    }

    if (Number(digit) === 1) {
      state.localAcks[studentId] = new Date().toISOString();
    }
    if (res.generatedOtp) {
      state.localOtpOverride[studentId] = {
        presence_state: 'approved_home_leave_otp',
        active_otp_code: res.generatedOtp
      };
    }

    // Clear temporary pending bubble since server persisted the real reply into whatsappHistory
    state.localWaPending[studentId] = [];
    app().toast('WhatsApp reply #' + digit + ' processed live (' + (res.systemEffect || 'done') + ')!', 'success');
    await loadOverview(true);

    const box = document.getElementById('parentWaMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  async function handleImAtGate(studentId) {
    const res = await api().post('/api/parent/actions', {
      action: 'im_at_gate',
      studentId
    });
    if (!res || res.ok === false) {
      app().toast((res && res.error) || 'Could not notify campus gate.', 'error');
      return;
    }
    state.localAtGate[studentId] =
      res.messageEn ||
      'Watchman Janab Kareemullah & Caretaker Hafiz Nadeem notified under CCTV-CAM-01.';
    app().toast('Campus Gate & Caretaker notified!', 'success');
    render();
  }

  /* ------------------ DELEGATED EVENTS ------------------ */

  function bindEvents() {
    const root = panel();
    if (!root) return;

    root.addEventListener('click', (event) => {
      const subtabBtn = event.target.closest('[data-subtab]');
      if (subtabBtn) {
        stopUrduAudio();
        state.activeSubtab = subtabBtn.getAttribute('data-subtab') || 'par_today';
        render();
        return;
      }

      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');

      if (action === 'quick-parent-login') {
        app().loginAsDemo('PAR-001', 'parent');
        return;
      }
      if (action === 'open-auth') {
        app().openAuthModal('parent');
        return;
      }
      if (action === 'refresh-parent') {
        loadOverview(false);
        return;
      }
      if (action === 'select-child') {
        stopUrduAudio();
        state.selectedStudentId = btn.getAttribute('data-student-id') || '';
        state.payingInvoiceId = '';
        render();
        return;
      }
      if (action === 'play-suniye') {
        const child = getSelectedChild();
        if (child) playUrduAudio(getUrduAudioScript(child));
        return;
      }
      if (action === 'sun-liya') {
        const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild());
        const lid = btn.getAttribute('data-hifz-log-id') || '';
        handleSunLiya(sid, lid);
        return;
      }
      if (action === 'wa-reply') {
        const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild());
        const digit = Number(btn.getAttribute('data-digit') || 1);
        handleWhatsappReply(sid, digit);
        return;
      }
      if (action === 'im-at-gate') {
        const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild());
        handleImAtGate(sid);
        return;
      }
      if (action === 'print-gate-pass') {
        const child = getSelectedChild();
        if (child) openGatePassModal(child);
        return;
      }
      if (action === 'toggle-pay-fee') {
        const invId = btn.getAttribute('data-invoice-id') || '';
        state.payingInvoiceId = state.payingInvoiceId === invId ? '' : invId;
        render();
        return;
      }
      if (action === 'view-fee-receipt') {
        const child = getSelectedChild();
        const invId = btn.getAttribute('data-invoice-id') || '';
        const inv = (child && Array.isArray(child.feeInvoices) ? child.feeInvoices : []).find(
          (x) => x.id === invId
        );
        if (child && inv) openFeeReceiptModal(child, inv);
        return;
      }
      if (action === 'preset-topup') {
        const amt = btn.getAttribute('data-amount') || '300';
        const input = document.getElementById('walletAmountInr');
        if (input) input.value = amt;
      }
    });

    root.addEventListener('submit', async (event) => {
      const form = event.target;
      if (!form) return;

      // 1. Request Chhutti Leave 6-Digit Gate OTP
      if (form.id === 'parentChhuttiForm') {
        event.preventDefault();
        const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
        const fd = new FormData(form);
        const pickupPersonName = String(fd.get('pickupPersonName') || '').trim();
        const rawReturn = String(fd.get('returnDue') || '').trim();
        const returnDue = rawReturn ? rawReturn.replace('T', ' ') : '';

        const res = await api().post('/api/parent/actions', {
          action: 'request_chhutti',
          studentId: sid,
          pickupPersonName,
          returnDue
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not generate Chhutti Gate OTP.', 'error');
          return;
        }

        if (res.otpCode) {
          state.localOtpOverride[sid] = {
            presence_state: 'approved_home_leave_otp',
            active_otp_code: res.otpCode,
            active_pickup_person: res.pickupPersonName || pickupPersonName,
            leave_return_due: res.returnDue || returnDue
          };
        }
        app().toast('Live 6-Digit Chhutti Gate OTP generated: ' + (res.otpCode || 'Active'), 'success');
        await loadOverview(true);
        return;
      }

      // 2. Record UPI / Bank UTR Fee Payment
      if (form.getAttribute('data-form') === 'pay-fee') {
        event.preventDefault();
        const invoiceId = form.getAttribute('data-invoice-id') || '';
        const fd = new FormData(form);
        const bankUtrRef = String(fd.get('bankUtrRef') || '').trim();
        const paymentMode = String(fd.get('paymentMode') || 'upi');

        const res = await api().post('/api/parent/actions', {
          action: 'pay_fee',
          invoiceId,
          bankUtrRef,
          paymentMode
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not record fee payment.', 'error');
          return;
        }

        state.payingInvoiceId = '';
        app().toast('Payment recorded! Verifiable Receipt: ' + (res.receiptSerial || 'Issued'), 'success');
        await loadOverview(true);

        const updatedChild = getSelectedChild();
        const updatedInv = (updatedChild && Array.isArray(updatedChild.feeInvoices)
          ? updatedChild.feeInvoices
          : []
        ).find((x) => x.id === invoiceId);
        if (updatedChild && updatedInv) {
          openFeeReceiptModal(updatedChild, updatedInv);
        }
        return;
      }

      // 3. Cashless Pocket Wallet Top-Up
      if (form.id === 'parentWalletTopupForm') {
        event.preventDefault();
        const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
        const fd = new FormData(form);
        const amountInr = Number(fd.get('amountInr') || 0);
        const bankUtrRef = String(fd.get('bankUtrRef') || '').trim();

        if (!Number.isFinite(amountInr) || amountInr < 10) {
          app().toast('Please enter at least Rs. 10 for pocket wallet top-up.', 'warn');
          return;
        }

        const res = await api().post('/api/parent/actions', {
          action: 'topup_wallet',
          studentId: sid,
          amountInr,
          bankUtrRef
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not top up pocket wallet.', 'error');
          return;
        }

        app().toast('Pocket wallet topped up! New balance: ' + fmtInr(res.runningBalanceMinor || 0), 'success');
        await loadOverview(true);
        return;
      }

      // 4. 100% Confidential Fee Muafi Request
      if (form.id === 'parentMuafiForm') {
        event.preventDefault();
        const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
        const fd = new FormData(form);
        const requestedWaiverPct = Number(fd.get('requestedWaiverPct') || 50);
        const reasonPrivate = String(fd.get('reasonPrivate') || '').trim();

        if (reasonPrivate.length < 5) {
          app().toast('Please share at least a brief sentence in confidence.', 'warn');
          return;
        }

        const res = await api().post('/api/parent/actions', {
          action: 'request_muafi',
          studentId: sid,
          requestedWaiverPct,
          reasonPrivate
        });

        if (!res || res.ok === false) {
          app().toast((res && res.error) || 'Could not submit confidential Muafi request.', 'error');
          return;
        }

        form.reset();
        app().toast('100% Confidential Muafi request routed exclusively to Mohtamim & Finance Lead.', 'success');
        await loadOverview(true);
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
    await loadOverview(Boolean(state.data));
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
      loadOverview(false);
    }
  }

  global.MQWS_PORTAL_PARENT = {
    init,
    render: renderView
  };
})(typeof window !== 'undefined' ? window : globalThis);
