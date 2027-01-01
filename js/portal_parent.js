/* Madrasa Markazul Quran Was Sunnah - Portal 4: Parent / Wali & 2-Way WhatsApp Bot */
(function initMQWSPortalParent(global) {
  'use strict';

  const ALLOWED_ROLES = ['parent', 'shariah_lead'];
  let cachedVoices = [];

  const state = {
    initialized: false, loading: false, error: '', activeSubtab: 'par_today',
    selectedStudentId: '', data: null, localWaSent: {}, localAcks: {},
    localOtpOverride: {}, localAtGate: {}, receiptHashes: {},
    speaking: false, speakTimer: null, payingInvoiceId: ''
  };

  function i18n() { return global.MQWS_I18N; }
  function api() { return global.MQWS_API; }
  function app() { return global.MQWS_APP; }
  function panel() { return document.getElementById('panel-parent'); }
  function esc(v) { return i18n().esc(v); }
  function fmtInr(p) { return i18n().fmtInr(p); }
  function fmtDate(iso) { return i18n().fmtDate(iso); }
  function isUrdu() { return i18n().lang === 'ur'; }
  function tr(en, ur) { return isUrdu() ? ur : en; }
  function renderHtml(el, html) { if (el && i18n() && typeof i18n().renderHtml === 'function') i18n().renderHtml(el, html); }
  function qrSvg(code) { return i18n() && typeof i18n().renderQrSvg === 'function' ? i18n().renderQrSvg(code, 76) : `<span class="badge badge-em ltr-keep">QR: ${esc(code)}</span>`; }
  function isAuthorized() { return Boolean(api() && api().user && ALLOWED_ROLES.includes(api().user.activeRole)); }
  function getChildren() { return state.data && Array.isArray(state.data.children) ? state.data.children : []; }
  function stuObj(cb) { return cb ? (cb.student || cb) : {}; }
  function childId(cb) { const s = stuObj(cb); return s.id || (cb && cb.studentId) || ''; }
  function childNameEn(cb) { const s = stuObj(cb); return s.full_name_en || s.fullNameEn || 'Student'; }
  function childNameUr(cb) { const s = stuObj(cb); return s.full_name_ur || s.fullNameUr || ''; }
  function childDisplayName(cb) { return isUrdu() && childNameUr(cb) ? childNameUr(cb) : childNameEn(cb); }
  function scrollWaToBottom() { const box = document.getElementById('parentWaMessages'); if (box) box.scrollTop = box.scrollHeight; }

  function runLocked(targetEl, fn) {
    const a = app();
    if (a && typeof a.withButtonLock === 'function') return a.withButtonLock(targetEl, fn);
    if (!targetEl) return Promise.resolve().then(fn);
    if (targetEl.disabled) return Promise.resolve();
    targetEl.disabled = true;
    return Promise.resolve().then(fn).finally(() => { targetEl.disabled = false; });
  }

  function field(id, label, inputHtml, full) {
    const cls = full ? 'field field-full' : 'field';
    return `<div class="${cls}"><label for="${esc(id)}" class="field-label ur-text">${esc(label)}</label>${inputHtml}</div>`;
  }

  function badgeHtml(item) { return `<span class="badge ${item[1]}">${esc(item[0])}</span>`; }

  function kpiBox(label, valHtml, subHtml, tone) {
    const cls = tone ? `kpi-card ${tone}` : 'kpi-card';
    return `<div class="${cls}"><div class="kpi-lbl">${esc(label)}</div><div class="kpi-val">${valHtml}</div><div class="kpi-sub">${subHtml}</div></div>`;
  }

  function urduNoteCard(label, noteUr) {
    if (!noteUr) return '';
    return [
      '<div class="card" style="background:#FFFDF6;border-color:var(--gold-border);margin-bottom:0">',
      `<div class="field-label ur-text">${esc(label)}</div>`,
      `<div class="urdu" lang="ur" style="margin-top:4px;color:var(--emerald-dark)">${esc(noteUr)}</div>`,
      '</div>'
    ].join('');
  }

  function cardBox(title, rightHtml, bodyHtml, extraStyle) {
    const st = extraStyle ? ` style="${extraStyle}"` : '';
    return [
      `<div class="card"${st}>`,
      `<div class="card-head"><h2 class="card-title ur-text">${esc(title)}</h2>${rightHtml || ''}</div>`,
      bodyHtml,
      '</div>'
    ].join('');
  }

  function infoPair(label, valHtml) {
    return `<div><strong>${esc(label)}</strong> ${valHtml}</div>`;
  }

  function dataTable(headers, rowsHtml, emptyMsg) {
    if (!rowsHtml) return `<div class="empty-state">${esc(emptyMsg)}</div>`;
    const ths = headers.map((h) => Array.isArray(h) ? `<th class="${h[1]}">${esc(h[0])}</th>` : `<th>${esc(h)}</th>`).join('');
    return `<div class="table-wrap"><table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
  }

  function trackLabel(track) {
    const map = {
      hifz: tr('Hifz-ul-Quran', 'حفظ القرآن'), nazirah_qaida: tr('Nazirah & Noorani Qaida', 'ناظرہ و نورانی قاعدہ'),
      tajweed: tr('Tajweed-ul-Quran', 'تجوید القرآن'), alimiyyat: tr('Alimiyyat (Phase 2)', 'عالمیت (فیز 2)'),
      ifta: tr('Ifta (Phase 2)', 'افتاء (فیز 2)')
    };
    return map[track] || String(track || tr('Residential', 'اقامتی'));
  }

  function attendanceBadge(status) {
    const map = {
      present: [tr('Present in Campus', 'کیمپس میں حاضر'), 'badge-em'],
      absent: [tr('Absent', 'غیر حاضر'), 'badge-red'],
      late: [tr('Arrived Late', 'تاخیر سے حاضر'), 'badge-gold'],
      home_leave_otp: [tr('Approved Home Leave (OTP)', 'منظور شدہ گھریلو رخصت (OTP)'), 'badge-blue'],
      clinic_vehicle_visit: [tr('Clinic Visit (Madrasa Vehicle)', 'کلینک وزٹ (مدرسہ گاڑی)'), 'badge-gold']
    };
    return badgeHtml(map[status] || [status ? String(status) : tr('In Campus', 'کیمپس میں موجود'), 'badge-em']);
  }

  function mistakeBadge(type) {
    const map = {
      memory_blank: [tr('Memory Blank (Atak)', 'حفظ میں اٹک'), 'badge-red'],
      tajweed_madd: [tr('Tajweed / Madd', 'تجوید / مد'), 'badge-gold'],
      harakat_slip: [tr('Harakat / Zabar-Zer', 'حرکات / زبر زیر'), 'badge-blue'],
      makhraj_slip: [tr('Makhraj Slip', 'مخرج کی غلطی'), 'badge-gold'],
      mutashabihat_mix: [tr('Mutashabihat', 'متشابہات'), 'badge-red'],
      luqma: [tr('Ustad Luqma', 'استاد کا لقمہ'), 'badge-blue']
    };
    return badgeHtml(map[type] || [String(type || tr('Review', 'دہرائی')), 'badge-gold']);
  }

  function presenceLabel(code) {
    const map = {
      in_hostel: [tr('Safe Inside Darul Iqamah Hostel', 'دارالاقامہ میں بخیر و عافیت موجود'), 'badge-em'],
      approved_home_leave_otp: [tr('Approved Home Leave (6-Digit OTP Active)', 'منظور شدہ رخصت (6 ہندسوں کا OTP فعال)'), 'badge-gold'],
      clinic_vehicle_trip: [tr('Madrasa Vehicle Clinic Escort', 'مدرسہ گاڑی سے کلینک روانگی'), 'badge-blue'],
      excursion_group: [tr('Supervised Campus Excursion', 'نگرانی میں کیمپس سیر'), 'badge-blue'],
      overdue_return: [tr('Return Overdue - Please Contact Office', 'واپسی میں تاخیر - دفتر سے رابطہ کریں'), 'badge-red']
    };
    return map[code] || [String(code || tr('In Hostel', 'دارالاقامہ میں')), 'badge-em'];
  }

  function qaidaEditionLabel(ed) {
    const map = {
      noorani_17: tr('Noorani Qaida (17 Takhtis)', 'نورانی قاعدہ (17 تختیاں)'),
      yassarnal_quran: tr('Yassarnal Quran', 'یسرنا القرآن'),
      nazirah_30_para: tr('Nazirah 30-Para Quran', 'ناظرہ 30 پارے قرآن مجید'),
      tajweed_hafs_hadar: tr('Tajweed (Riwayat Hafs / Hadar)', 'تجوید (بروایت حفص / حدر)')
    };
    return map[ed] || String(ed || tr('Noorani Qaida', 'نورانی قاعدہ'));
  }

  function makharijBadgeHtml(badge) {
    const map = {
      learning: [tr('Learning', 'مشق جاری ہے'), 'badge-blue'],
      needs_drill: [tr('Needs Makharij Drill', 'مخارج کی مشق درکار'), 'badge-gold'],
      proficient: [tr('Proficient', 'پختہ مخارج'), 'badge-em'],
      ready_for_hifz: [tr('Ready for Hifz Track', 'حفظ کے لیے تیار'), 'badge-em']
    };
    return badgeHtml(map[badge] || [String(badge || tr('Active', 'جاری')), 'badge-em']);
  }

  function invoiceStatusBadge(status) {
    const map = {
      paid: [tr('Paid', 'ادا شدہ'), 'badge-em'],
      waived_scholarship: [tr('Scholarship / Muafi Covered', 'معافی / اسکالرشپ'), 'badge-em'],
      partial: [tr('Partially Paid', 'جزوی ادا شدہ'), 'badge-gold'],
      sent: [tr('Due', 'واجب الادا'), 'badge-red'],
      draft_preview: [tr('Upcoming', 'آئندہ'), 'badge-blue']
    };
    return badgeHtml(map[status] || [String(status || tr('Due', 'واجب الادا')), 'badge-gold']);
  }

  function activityLabel(code) {
    const map = { weekly_anjuman: tr('Weekly Anjuman', 'ہفتہ وار انجمن'), peer_saami: tr('Peer Saami', 'ساتھی سامع'), spot_quiz: tr('Mutashabihat Quiz', 'متشابہات کوئز'), islahi_majlis: tr('Islahi Majlis', 'اصلاحی مجلس'), sports_day: tr('Sports Day', 'کیمپس کھیل') };
    return map[code] || String(code || '').replace(/_/g, ' ');
  }

  function categoryLabel(code) {
    const map = { qiraat: tr('Qiraat', 'قراءت'), naat: tr('Naat Sharif', 'نعت شریف'), taqreer: tr('Taqreer', 'تقریر'), manzil_daur: tr('Manzil Daur', 'منزل دور'), mutashabihat: tr('Mutashabihat', 'متشابہات') };
    return map[code] || String(code || '').replace(/_/g, ' ');
  }

  function guardianDisplayName() {
    const g = state.data && state.data.guardian;
    const u = api() && api().user;
    if (isUrdu()) return (g && (g.fullNameUr || g.fullNameEn)) || (u && (u.fullNameUr || u.fullNameEn)) || 'محترم سرپرست';
    return (g && g.fullNameEn) || (u && u.fullNameEn) || 'Parent / Wali';
  }

  function getSelectedChild() {
    const list = getChildren();
    if (list.length === 0) return null;
    const match = list.find((c) => childId(c) === state.selectedStudentId);
    if (match) return match;
    state.selectedStudentId = childId(list[0]);
    return list[0];
  }

  function getChildHostel(cb) {
    if (!cb) return {};
    const base = cb.hostelStatus || cb.hostel || {};
    const ov = state.localOtpOverride[childId(cb)];
    return ov ? Object.assign({}, base, ov) : base;
  }

  function insertPendingBefore(merged, placed, sent, msgId) {
    for (let j = 0; j < sent.length; j += 1) {
      if (!placed[sent[j]._optId] && sent[j].beforeMsgId === msgId) {
        merged.push(sent[j]);
        placed[sent[j]._optId] = true;
      }
    }
  }

  function getWhatsappThread(cb) {
    const sid = childId(cb);
    const serverList = state.data && Array.isArray(state.data.whatsappHistory) ? state.data.whatsappHistory : [];
    const chronological = serverList.filter((m) => !m.student_id || m.student_id === sid).slice().reverse();
    const sent = state.localWaSent[sid] || [];
    if (sent.length === 0) return chronological;

    const merged = [];
    const placed = {};
    for (let i = 0; i < chronological.length; i += 1) {
      const msg = chronological[i];
      insertPendingBefore(merged, placed, sent, msg.id);
      merged.push(msg);
    }
    for (let j = 0; j < sent.length; j += 1) {
      if (!placed[sent[j]._optId]) merged.push(sent[j]);
    }
    return merged;
  }

  function getUrduAudioScript(cb) {
    if (!cb) return '';
    if (cb.urduAudioScript) return cb.urduAudioScript;
    const s = stuObj(cb);
    return `السلام علیکم ورحمۃ اللہ۔ ${s.full_name_ur || s.full_name_en || 'طالب علم'} خانقاہ دارالاحسان سولی بیلے میں بخیر و عافیت ہیں اور روزانہ تعلیم و تربیت جاری ہے۔`;
  }

  /* ------------------ URDU SPEECH SYNTHESIS ("SUNIYE") ------------------ */

  function refreshCachedVoices(synth) {
    const next = synth.getVoices();
    if (Array.isArray(next) && next.length > 0) cachedVoices = next;
  }

  function warmVoices() {
    try {
      const synth = global.speechSynthesis;
      if (!synth || typeof synth.getVoices !== 'function') return;
      refreshCachedVoices(synth);
      if (typeof synth.addEventListener === 'function') {
        synth.addEventListener('voiceschanged', () => refreshCachedVoices(synth));
      }
    } catch (_err) { /* ignore */ }
  }

  function clearSpeakTimer() {
    if (!state.speakTimer) return;
    clearTimeout(state.speakTimer);
    state.speakTimer = null;
  }

  function stopUrduAudio() {
    clearSpeakTimer();
    try { if (global.speechSynthesis && typeof global.speechSynthesis.cancel === 'function') global.speechSynthesis.cancel(); } catch (_err) { /* ignore */ }
    state.speaking = false;
  }

  function pickUrduVoice(synth) {
    const live = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    const voices = live.length > 0 ? live : cachedVoices;
    return voices.find((v) => /ur/i.test(v.lang || '')) || voices.find((v) => /hi/i.test(v.lang || '')) || null;
  }

  function finishSpeechUi() {
    state.speaking = false;
    clearSpeakTimer();
    render();
  }

  function bindUtteranceLifecycle(utter) {
    utter.onstart = clearSpeakTimer;
    utter.onend = finishSpeechUi;
    utter.onerror = finishSpeechUi;
  }

  function speakWithBrowserVoice(text) {
    try {
      const synth = global.speechSynthesis;
      if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') return false;
      synth.cancel();
      const utter = new global.SpeechSynthesisUtterance(text);
      const urVoice = pickUrduVoice(synth);
      utter.voice = urVoice || null;
      utter.lang = urVoice ? urVoice.lang : 'ur-PK';
      utter.rate = 0.92;
      bindUtteranceLifecycle(utter);
      synth.speak(utter);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function playUrduAudio(text) {
    if (state.speaking) { stopUrduAudio(); render(); return; }
    state.speaking = true;
    render();
    const startedApi = speakWithBrowserVoice(text);
    state.speakTimer = setTimeout(() => { if (state.speaking) finishSpeechUi(); }, startedApi ? 8000 : 6500);
  }

  /* ------------------ DATA LOADER ------------------ */

  async function loadOverview(silent) {
    if (!isAuthorized()) return;
    if (!silent) { state.loading = true; state.error = ''; render(); }
    const res = await api().get('/api/parent/overview', { cacheKey: 'parent_overview' });
    state.loading = false;
    if (!res || res.ok === false) {
      state.error = (res && res.error) || tr('Could not load Parent Portal overview.', 'والدین پورٹل کا ڈیٹا لوڈ نہیں ہو سکا۔');
      render();
      return;
    }
    state.data = res;
    state.error = '';
    const children = getChildren();
    if (children.length > 0 && !children.some((c) => childId(c) === state.selectedStudentId)) state.selectedStudentId = childId(children[0]);
    render();
  }

  /* ------------------ RENDER: SIGN-IN GATE & SUB-TAB 1 ------------------ */

  function renderSignInGate() {
    const stat = (val, lbl, ltr) => `<div class="stat-box"><div class="stat-val${ltr ? ' ltr-keep' : ''}">${val}</div><div class="stat-lbl">${esc(lbl)}</div></div>`;
    const statsHtml = [
      stat('+91 77604 90593', tr('Official Madrasa WhatsApp Bot', 'مدرسہ سرکاری واٹس ایپ بوٹ'), true),
      stat(esc(tr('Purdah Safe', 'پردہ محفوظ')), tr('Server-Side Redaction Active', 'سرور پر رازداری فعال')),
      stat(esc(tr('Zero Student App', 'طلبہ کا موبائل نہیں')), tr('100% Phone-Free Hostel', '100 فیصد موبائل فری دارالاقامہ')),
      stat(esc(tr('Private Muafi', 'خفیہ معافی')), tr('Mohtamim & Finance Only', 'صرف مہتمم اور شعبہ مالیات'))
    ].join('');
    return `<div class="hero"><div>
      <span class="pill-gold">${esc(tr('Portal 4 - Parent / Wali & 2-Way WhatsApp', 'پورٹل 4 - والدین / ولی اور دوطرفہ واٹس ایپ'))}</span>
      <h1 class="ur-text">${esc(tr('Warm, Calm Residential Ward Portal', 'اقامتی طلبہ کے والدین کا پُرسکون پورٹل'))}</h1>
      <p class="ur-text">${esc(tr('View daily Hifz Sabaq, Noorani Qaida & N.I.O.S. updates, listen to Urdu "Suniye" audio summaries, confirm "Sun Liya" (works offline!), use the live 1-5 WhatsApp Bot, generate 6-digit Chhutti Gate OTPs, and submit 100% confidential Fee Muafi requests.', 'روزانہ حفظ سبق، نورانی قاعدہ اور این آئی او ایس کارکردگی دیکھیں، اردو "سنیے" آڈیو خلاصہ سنیں، "سن لیا" تصدیق بھیجیں، لائیو 1 تا 5 واٹس ایپ بوٹ استعمال کریں، 6 ہندسوں کا رخصت گیٹ او ٹی پی بنائیں اور 100 فیصد خفیہ فیس معافی درخواست دیں۔'))}</p>
      <div class="row"><button type="button" class="btn btn-gold btn-lg" style="min-height:52px" data-action="quick-parent-login">${esc(tr('Sign In as Haji Imran Khan (Father of Bilal & Umar)', 'حاجی عمران خان (والدِ بلال و عمر) کے طور پر سائن ان کریں'))}</button>
      <button type="button" class="btn btn-ghost btn-lg" style="min-height:52px" data-action="open-auth">${esc(tr('Registered Mobile + PIN', 'رجسٹرڈ موبائل + پن'))}</button></div></div>
      <div class="hero-stats">${statsHtml}</div></div>
      <div class="no-student-banner"><strong class="ur-text">${esc(tr('Purdah & Family Dignity Guarantee:', 'پردہ اور خاندانی وقار کی ضمانت:'))}</strong> <span class="ur-text">${esc(i18n().t('purdahNotice', 'Female Wali contact details and confidential Fee Muafi requests are strictly hidden from classroom Ustads and classmates.'))}</span></div>`;
  }

  function renderStudySummary(s, latest, qaida) {
    if (latest) {
      const uName = isUrdu() && (latest.ustad_name_ur || s.assigned_ustad_name_ur) ? (latest.ustad_name_ur || s.assigned_ustad_name_ur) : (latest.ustad_name_en || s.assigned_ustad_name_en || tr('Ustad', 'استادِ محترم'));
      const sabaqSub = `${latest.surah_name || s.current_surah || ''} (${tr('Ayah ', 'آیت ')}${latest.ayah_from || 1}-${latest.ayah_to || 10}) • ${latest.sabaq_lines || 0} ${tr('lines', 'سطریں')}`;
      const sabqiVal = `${latest.sabqi_pages || 0} ${tr('pg', 'ص')} / ${tr('P-', 'پ-')}${latest.manzil_para || '-'}`;
      const sabqiSub = `${latest.manzil_quarters || 0} ${tr('Manzil quarters', 'منزل ربع')} • ${latest.mistakes_count ?? 0} ${tr('mistake pin(s)', 'غلطی نشان')}`;
      const niosSub = `${tr('N.I.O.S. Class ', 'این آئی او ایس جماعت ')}${s.nios_class || '-'} • ${fmtDate(latest.log_date)}`;
      const note = urduNoteCard(`${tr('Ustad Daily Note', 'استادِ محترم کی روزانہ رائے')} (${uName})`, latest.notes_ur);
      return '<div class="kpi-grid">' + [
        kpiBox(tr("Today's Sabaq", 'آج کا سبق'), esc(tr('Para ', 'پارہ ') + (latest.para_no || s.current_para || 1)), esc(sabaqSub)),
        kpiBox(tr('Sabqi & Manzil', 'سبقی اور منزل'), esc(sabqiVal), esc(sabqiSub), 'gold'),
        kpiBox(tr('Grade & N.I.O.S.', 'درجہ اور این آئی او ایس'), esc(latest.grade_label || tr('Mumtaz', 'ممتاز')), esc(niosSub), 'blue')
      ].join('') + '</div>' + note;
    }
    if (qaida) {
      const makhVal = `<span style="font-size:18px;display:inline-block;margin-top:4px">${makharijBadgeHtml(qaida.makharij_badge)}</span>`;
      const note = urduNoteCard(tr('Qari Sahab Remarks', 'قاری صاحب کی رائے'), qaida.remarks_ur);
      return '<div class="kpi-grid">' + [
        kpiBox(tr('Noorani Qaida / Nazirah', 'نورانی قاعدہ / ناظرہ'), esc(tr('Takhti ', 'تختی ') + (qaida.current_takhti || 1)), esc(qaidaEditionLabel(qaida.qaida_edition))),
        kpiBox(tr('Makharij & Fluency', 'مخارج اور روانی'), makhVal, esc(tr('Updated: ', 'اپڈیٹ: ') + fmtDate(qaida.updated_at)), 'gold'),
        kpiBox(tr('N.I.O.S. Schooling', 'این آئی او ایس تعلیم'), esc(tr('Class ', 'جماعت ') + (s.nios_class || '-')), esc(s.current_surah || trackLabel(s.program_track)), 'blue')
      ].join('') + '</div>' + note;
    }
    return `<div class="empty-state">${esc(`${tr('Residential study active: ', 'اقامتی تعلیم جاری: ')}${trackLabel(s.program_track)}, ${tr('Para ', 'پارہ ')}${s.current_para || 1}, ${tr('N.I.O.S. Class ', 'جماعت ')}${s.nios_class || '-'}`)}</div>`;
  }

  function renderTodayTab(child) {
    const s = stuObj(child);
    const sid = childId(child);
    const att = child.todayAttendance || null;
    const latest = (Array.isArray(child.recentHifzLogs) && child.recentHifzLogs[0]) || null;
    const mistakes = Array.isArray(child.pinnedMistakes) ? child.pinnedMistakes : [];
    const exams = Array.isArray(child.recentExams) ? child.recentExams : [];
    const anjuman = Array.isArray(child.recentAnjuman) ? child.recentAnjuman : [];
    const hostel = getChildHostel(child);
    const isAcked = Boolean((latest && latest.parent_ack_at) || state.localAcks[sid]);
    const ackMeta = state.localAcks[sid] || (latest && latest.parent_ack_at) || '';
    const ustadDisp = isUrdu() && s.assigned_ustad_name_ur ? s.assigned_ustad_name_ur : (s.assigned_ustad_name_en || tr('Halqah Ustad', 'استادِ حلقہ'));

    const ackBanner = isAcked
      ? `<div class="shariah-banner allow" style="margin-top:12px;margin-bottom:0"><strong>${esc(tr('JazakAllahu Khairan!', 'جزاک اللہ خیراً!'))}</strong> ${esc(ackMeta === 'queued_offline' ? tr(`Your "Sun Liya" is saved offline and will sync to ${ustadDisp} when signal returns.`, `آپ کی "سن لیا" تصدیق آف لائن محفوظ ہو گئی، سگنل آتے ہی ${ustadDisp} تک پہنچ جائے گی۔`) : tr(`Your "Sun Liya" green tick has synced to ${ustadDisp}.`, `آپ کی "سن لیا" تصدیق ${ustadDisp} تک پہنچ گئی ہے۔`))}</div>`
      : '';
    const suniyeCard = [
      '<div class="card" style="border-top:4px solid var(--gold);background:linear-gradient(180deg,#FFFFFF 0%,#FFFDF7 100%)">',
      `<div class="card-head"><div><h2 class="card-title ur-text">${esc(tr('1-Tap "Suniye" Urdu Audio Summary & Ustad Acknowledgement', 'ون ٹیپ "سنیے" اردو آڈیو خلاصہ اور "سن لیا" تصدیق'))}</h2>`,
      `<div class="help-text ur-text">${esc(tr('Play the warm Urdu voice summary and tap "Sun Liya" so your child\'s Ustad receives a live green tick (works offline!).', 'اردو آڈیو خلاصہ سنیں اور "سن لیا" دبائیں تاکہ استادِ محترم کو تصدیق مل جائے (آف لائن بھی کام کرتا ہے)۔'))}</div></div>`,
      `<span class="badge ${state.speaking ? 'badge-gold' : 'badge-em'}">${esc(state.speaking ? tr('Playing Urdu Audio...', 'اردو آڈیو جاری ہے...') : tr('Urdu Audio Ready', 'اردو آڈیو تیار ہے'))}</span></div>`,
      `<div class="urdu" lang="ur" style="background:#FAF8F3;border:1px solid var(--gold-border);border-radius:12px;padding:14px 18px;margin-bottom:14px;color:#07392C">${esc(getUrduAudioScript(child))}</div>`,
      `<div class="row"><button type="button" class="btn ${state.speaking ? 'btn-danger' : 'btn-gold'} btn-lg" style="min-height:52px" data-action="play-suniye" aria-pressed="${state.speaking ? 'true' : 'false'}">${esc(state.speaking ? tr('Stop Urdu Audio', 'آڈیو روکیں') : tr('Suniye (Play Urdu Audio Summary)', 'سنیے (اردو آڈیو خلاصہ چلائیں)'))}</button>`,
      `<button type="button" class="btn btn-emerald btn-lg" style="min-height:52px" data-action="sun-liya" data-student-id="${esc(sid)}" data-hifz-log-id="${esc((latest && latest.id) || '')}">${esc(isAcked ? tr('Sun Liya Confirmed (Green Tick Synced)', 'سن لیا تصدیق ہو گئی (استاد کو موصول)') : tr('Sun Liya (Acknowledge to Ustad)', 'سن لیا (استاد کو تصدیق بھیجیں)'))}</button></div>`,
      ackBanner,
      '</div>'
    ].join('');

    const pinItems = mistakes.map((m) => [
      '<div class="card" style="margin-bottom:0;background:#FFFDF6;border-color:var(--emerald-border)">',
      `<div class="row-between">${mistakeBadge(m.mistake_type)}<span class="help-text ltr-keep">${esc(`${tr('Page ', 'صفحہ ')}${m.mushaf_page || '-'} • ${m.surah_ayah_word || ''}`)}</span></div>`,
      `<div class="arabic" lang="ar" style="font-size:30px;text-align:center;margin:10px 0;color:#0F172A">${esc(m.arabic_word || '')}</div>`,
      `<div class="help-text ur-text">${esc(tr('Clean recitation streak: ', 'درست تلاوت کا تسلسل: '))}<strong>${esc(`${m.clean_streak || 0} / 3`)}</strong></div>`,
      '</div>'
    ].join('')).join('');
    const mistakesBody = mistakes.length === 0
      ? `<div class="empty-state">${esc(tr(`MashaAllah! Zero unresolved Mushaf word pins for ${childDisplayName(child)}.`, `ماشاءاللہ! ${childDisplayName(child)} کی کوئی حل طلب مصحف غلطی باقی نہیں۔`))}</div>`
      : `<div class="grid-3">${pinItems}</div>`;
    const mistakesCard = cardBox(
      tr('15-Line Mushaf Words to Practice (AlQuran Neo)', '15 سطری مصحف میں مشق کے الفاظ (القرآن نیو)'),
      `<span class="badge ${mistakes.length > 0 ? 'badge-gold' : 'badge-em'}">${esc(`${mistakes.length} ${tr('Active Pin(s)', 'فعال نشان')}`)}</span>`,
      mistakesBody
    );

    const examRows = exams.map((ex) => [
      `<tr><td><strong>${esc(ex.hijri_month || '-')}</strong><div class="help-text">${esc(String(ex.exam_mode || '').replace(/_/g, ' '))}</div></td>`,
      `<td>${esc(ex.subject_title || '-')}${ex.senior_ustad_notes ? `<div class="help-text">${esc(ex.senior_ustad_notes)}</div>` : ''}</td>`,
      `<td class="num"><strong>${esc(`${ex.marks_obtained ?? 0} / ${ex.max_marks ?? 100}`)}</strong></td>`,
      `<td><span class="badge badge-em">${esc(ex.grade_tier || tr('Good', 'جید'))}</span></td></tr>`
    ].join('')).join('');
    const examsCard = cardBox(
      tr('Monthly General Review & Exam Scores', 'ماہانہ عمومی جائزہ اور امتحانی نتائج'),
      `<span class="badge badge-blue">${esc(`${exams.length} ${tr('Record(s)', 'ریکارڈ')}`)}</span>`,
      dataTable(
        [tr('Month / Exam', 'مہینہ / امتحان'), tr('Subject', 'مضمون'), [tr('Score', 'نمبرات'), 'num'], tr('Grade', 'درجہ')],
        examRows,
        tr('No exam review scores published for this child yet.', 'ابھی تک کوئی امتحانی نتیجہ شائع نہیں ہوا۔')
      )
    );

    const anjRows = anjuman.map((a) => [
      '<div style="border:1px solid var(--line);border-radius:11px;padding:12px 14px;background:var(--surface-alt)">',
      `<div class="row-between"><span class="badge badge-em">${esc(`${activityLabel(a.activity_type)} - ${categoryLabel(a.category_code)}`)}</span><span class="help-text">${esc(`${a.prompts_passed ?? 5}/${a.total_prompts ?? 5} • ${fmtDate(a.conducted_at)}`)}</span></div>`,
      a.remarks_ur ? `<div class="urdu" lang="ur" style="margin-top:6px">${esc(a.remarks_ur)}</div>` : '',
      '</div>'
    ].join('')).join('');
    const anjBody = anjuman.length === 0
      ? `<div class="empty-state">${esc(tr('No Weekly Anjuman or Peer Saami records logged yet.', 'ابھی تک کوئی ہفتہ وار انجمن ریکارڈ درج نہیں ہوا۔'))}</div>`
      : `<div class="stack">${anjRows}</div>`;
    const anjCard = cardBox(
      tr('Weekly Anjuman & Peer Saami Notes', 'ہفتہ وار انجمن اور ساتھی سامع نوٹس'),
      `<span class="badge badge-gold">${esc(`${anjuman.length} ${tr('Record(s)', 'ریکارڈ')}`)}</span>`,
      anjBody
    );

    const roomPart = hostel.room_code ? ` • ${tr('Darul Iqamah ', 'دارالاقامہ ')}${hostel.room_code} (${hostel.bed_code || ''})` : '';
    const urSuffix = !isUrdu() && childNameUr(child) ? ` <span class="urdu" lang="ur" style="font-weight:400;margin-inline-start:8px">${esc(childNameUr(child))}</span>` : '';
    const headCard = [
      `<div class="card"><div class="card-head"><div><h2 class="card-title ur-text">${esc(tr('Daily Progress: ', 'روزانہ کارکردگی: ') + childDisplayName(child))}${urSuffix}</h2>`,
      `<div class="help-text">${esc(`GR: ${s.gr_number || '-'} • ${trackLabel(s.program_track)} • ${tr('Ustad: ', 'استاد: ')}${ustadDisp}${roomPart}`)}</div></div>`,
      `<div class="row">${attendanceBadge(att && att.status)}<button type="button" class="btn btn-gold btn-sm" style="min-height:40px" data-action="print-progress-card">${esc(tr('Print A4 Progress Card', 'A4 رپورٹ کارڈ پرنٹ کریں'))}</button></div></div>`,
      renderStudySummary(s, latest, child.qaidaProgress || null),
      '</div>'
    ].join('');

    return headCard + suniyeCard + mistakesCard + `<div class="grid-2">${examsCard}${anjCard}</div>`;
  }

  /* ------------------ RENDER: SUB-TAB 2 & 3 (WHATSAPP & GATE OTP) ------------------ */

  function renderWaBubble(m) {
    const ts = m.created_at || m.send_after_utc || '';
    const enHtml = m.message_en ? `<div>${esc(m.message_en)}</div>` : '';
    const urHtml = m.message_ur ? `<div class="urdu" lang="ur" style="margin-top:6px;border-top:1px dashed rgba(15,23,42,0.12);padding-top:4px">${esc(m.message_ur)}</div>` : '';
    const timeTxt = m.pending ? tr('Sending...', 'بھیجا جا رہا ہے...') : (ts ? String(ts).replace('T', ' ').slice(0, 16) : tr('Just now', 'ابھی'));
    return `<div class="wa-bubble${m.isUser ? ' user' : ''}">${enHtml}${urHtml}<span class="wa-time">${esc(timeTxt)}</span></div>`;
  }

  function renderWhatsappTab(child) {
    const sid = childId(child);
    const messages = getWhatsappThread(child);
    const waButtons = [
      [1, tr('1 = Sun Liya', '1 = سن لیا'), tr("Acknowledge today's Sabaq to Ustad", 'آج کے سبق کی تصدیق استاد کو بھیجیں')],
      [2, tr('2 = Request Gate OTP', '2 = گیٹ او ٹی پی لیں'), tr('Generate 6-digit Chhutti pass', '6 ہندسوں کا رخصت گیٹ پاس بنائیں')],
      [3, tr('3 = Audio & Monthly Review', '3 = آڈیو اور ماہانہ جائزہ'), tr('Latest exam & daily summary', 'تازہ امتحان اور روزانہ خلاصہ')],
      [4, tr('4 = Needs Board & Bank IFSC', '4 = ضروریات اور بینک کھاتے'), tr('Segregated Bank A/B/C info', 'علیحدہ بینک کھاتوں کی معلومات')],
      [5, tr('5 = Request Ustad Callback', '5 = استاد سے کال بیک'), tr('Schedule Asr-Maghrib callback', 'عصر تا مغرب کال بیک طے کریں')]
    ];
    const bubblesHtml = messages.length === 0
      ? `<div class="wa-bubble">Assalamu Alaikum! Connected to Madrasa Markazul Quran Was Sunnah (+91 77604 90593). Tap any live reply button (1-5) below for ${esc(childNameEn(child))}.<div class="urdu" lang="ur" style="margin-top:6px">السلام علیکم! مدرسہ مرکز القرآن والسنہ کے سرکاری واٹس ایپ بوٹ سے رابطہ قائم ہے۔ نیچے 1 تا 5 بٹن دبائیں۔</div></div>`
      : messages.map(renderWaBubble).join('');

    return `<div class="card" style="padding:0;overflow:hidden;border:none;background:transparent;box-shadow:none"><div class="wa-chat">
      <div class="wa-header"><div><h2 style="margin:0;font-size:15.5px;color:#FFFFFF" class="ur-text">${esc(tr('Madrasa Markazul Quran Was Sunnah - Official WhatsApp Bot', 'مدرسہ مرکز القرآن والسنہ - سرکاری واٹس ایپ بوٹ'))}</h2>
      <div style="font-size:12px;opacity:0.9" class="ltr-keep">+91 77604 90593 &bull; ${esc(tr('Ward: ', 'طالب علم: ') + childDisplayName(child))}</div></div>
      <span class="pill-gold">${esc(tr('Live 2-Way Campus Bot', 'لائیو دوطرفہ بوٹ'))}</span></div>
      <div class="wa-messages" id="parentWaMessages" aria-live="polite">${bubblesHtml}</div>
      <div class="wa-composer">${waButtons.map(([d, l, t]) => `<button type="button" class="btn btn-emerald btn-sm" style="min-height:42px" data-action="wa-reply" data-student-id="${esc(sid)}" data-digit="${d}" title="${esc(t)}">${esc(l)}</button>`).join('')}</div></div></div>`;
  }

  function renderGatePassTab(child) {
    const s = stuObj(child);
    const sid = childId(child);
    const hostel = getChildHostel(child);
    const pInfo = presenceLabel(hostel.presence_state || 'in_hostel');
    const otp = hostel.active_otp_code || '';
    const guardianName = guardianDisplayName();
    const defaultReturn = new Date(Date.now() + 2 * 86400000 + 330 * 60000).toISOString().slice(0, 10) + 'T18:00';
    const atGateMsg = state.localAtGate[sid] || '';
    const returnPart = hostel.leave_return_due
      ? ` &bull; ${esc(tr('Return Due: ', 'متوقع واپسی: '))}<strong class="ltr-keep">${esc(String(hostel.leave_return_due).replace('T', ' '))}</strong>`
      : '';
    const otpBox = otp
      ? `<div style="padding:12px;background:#FFFDF6;border:1px solid var(--gold-border);border-radius:12px"><div class="field-label ur-text" style="margin-bottom:6px">${esc(tr('Active 6-Digit Chhutti Gate OTP (Show to 24/7 Watchman)', 'فعال 6 ہندسوں کا رخصت گیٹ او ٹی پی (چوکیدار کو دکھائیں)'))}</div><div class="gate-pass-otp ltr-keep">${esc(otp)}</div><div class="help-text" style="margin-top:8px">${esc(tr('Pickup Wali: ', 'لینے والے سرپرست: '))}<strong>${esc(hostel.active_pickup_person || guardianName)}</strong>${returnPart}</div><div style="margin-top:10px"><button type="button" class="btn btn-outline btn-sm" data-action="print-gate-pass">${esc(tr('Preview / Print Gate Pass', 'گیٹ پاس پرنٹ / دیکھیں'))}</button></div></div>`
      : `<div class="help-text ur-text">${esc(tr('No active Chhutti Leave OTP right now. Use the form beside to generate a live 6-digit Gate OTP.', 'فی الحال کوئی رخصت او ٹی پی فعال نہیں۔ ساتھ والے فارم سے 6 ہندسوں کا گیٹ او ٹی پی بنائیں۔'))}</div>`;

    return `<div class="grid-2"><div class="gate-pass-card"><div class="row-between" style="margin-bottom:10px"><div>
      <h2 class="card-title ur-text">${esc(tr('Darul Iqamah Residential Gate Pass', 'دارالاقامہ اقامتی گیٹ پاس'))}</h2>
      <div class="help-text ur-text">${esc(tr('24/7 Watchman CCTV-CAM-01 Verification • Sulibele Main Gate', '24/7 چوکیدار CCTV-CAM-01 تصدیق • سولی بیلے مرکزی گیٹ'))}</div></div>${badgeHtml(pInfo)}</div>
      <div class="stack">
        ${infoPair(tr('Student:', 'طالب علم:'), `${esc(childDisplayName(child))} (<span class="ltr-keep">${esc(s.gr_number || '-')}</span>)`)}
        ${infoPair(tr('Hostel Room / Bed:', 'کمرہ / بستر:'), esc(`${hostel.room_code || 'R01'} / ${hostel.bed_code || tr('Assigned', 'مقرر')}`))}
        ${otpBox}
        <div style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px"><button type="button" class="btn btn-gold btn-lg btn-block" style="min-height:52px" data-action="im-at-gate" data-student-id="${esc(sid)}">${esc(tr('I Am At Campus Gate (Notify Caretaker & Watchman)', 'میں کیمپس گیٹ پر پہنچ گیا ہوں (چوکیدار کو اطلاع دیں)'))}</button>
        ${atGateMsg ? `<div class="shariah-banner allow" style="margin-top:10px;margin-bottom:0">${esc(atGateMsg)}</div>` : ''}</div></div></div>
      <div class="card"><div class="card-head"><h2 class="card-title ur-text">${esc(tr('Request Chhutti Leave (6-Digit Gate OTP)', 'رخصت کی درخواست (6 ہندسوں کا گیٹ او ٹی پی)'))}</h2><span class="badge badge-gold">${esc(tr('CCTV-CAM-01 Logged', 'CCTV-CAM-01 محفوظ'))}</span></div>
      <form id="parentChhuttiForm" class="form-grid" data-student-id="${esc(sid)}">
        ${field('chhuttiPickup', tr('Authorized Pickup Person Name', 'مجاز لینے والے کا نام'), `<input type="text" id="chhuttiPickup" name="pickupPersonName" class="input" value="${esc(guardianName)}" required />`, true)}
        ${field('chhuttiReturn', tr('Expected Return Date & Time to Darul Iqamah', 'دارالاقامہ میں واپسی کی متوقع تاریخ و وقت'), `<input type="datetime-local" id="chhuttiReturn" name="returnDue" class="input ltr-keep" value="${esc(defaultReturn)}" required />`, true)}
        <div class="form-actions"><button type="submit" class="btn btn-emerald btn-lg btn-block" style="min-height:52px">${esc(tr('Generate Live 6-Digit Chhutti Gate OTP', 'لائیو 6 ہندسوں کا رخصت گیٹ او ٹی پی بنائیں'))}</button></div>
      </form></div></div>`;
  }

  /* ------------------ RENDER: SUB-TAB 4 (FEES, WALLET & MUAFI) ------------------ */

  function renderInvoiceRow(inv) {
    const amt = Number(inv.amount_minor || 0);
    const paid = Number(inv.paid_minor || 0);
    const rem = Math.max(0, amt - paid);
    const st = inv.payment_status || 'sent';
    const openPay = state.payingInvoiceId === inv.id;
    const utrId = 'payUtr_' + esc(inv.id);
    const modeId = 'payMode_' + esc(inv.id);
    const actBtn = (st === 'paid' || st === 'waived_scholarship')
      ? `<button type="button" class="btn btn-outline btn-sm" data-action="view-fee-receipt" data-invoice-id="${esc(inv.id)}">${esc(tr('View / Print Receipt', 'رسید دیکھیں / پرنٹ'))}</button>`
      : `<button type="button" class="btn btn-emerald btn-sm" data-action="toggle-pay-fee" data-invoice-id="${esc(inv.id)}">${esc(openPay ? tr('Close', 'بند کریں') : tr('Record UPI / Bank UTR Payment', 'ادائیگی / UTR درج کریں'))}</button>`;
    const confirmLbl = tr(`Confirm Remaining Payment (${fmtInr(rem || amt)}) & Issue Receipt`, `باقی رقم (${fmtInr(rem || amt)}) کی تصدیق اور رسید`);
    const payRow = !openPay ? '' : [
      `<tr><td colspan="5" style="background:var(--emerald-soft)"><form class="form-grid" data-form="pay-fee" data-invoice-id="${esc(inv.id)}">`,
      field(utrId, tr('UPI / Bank UTR Reference', 'یو پی آئی / بینک UTR نمبر'), `<input type="text" id="${utrId}" name="bankUtrRef" class="input ltr-keep" value="${esc('UPI' + String(Date.now()).slice(-9))}" minlength="4" required />`),
      field(modeId, tr('Payment Mode', 'ادائیگی کا طریقہ'), `<select id="${modeId}" name="paymentMode" class="select"><option value="upi">UPI</option><option value="bank_transfer">${esc(tr('Bank Transfer', 'بینک ٹرانسفر'))}</option><option value="imps">IMPS</option><option value="neft">NEFT</option></select>`),
      `<div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-emerald">${esc(confirmLbl)}</button></div></form></td></tr>`
    ].join('');
    const paidTxt = `${tr('Paid: ', 'ادا شدہ: ')}${fmtInr(paid)} • `;
    const remTxt = tr('Remaining: ', 'باقی: ') + fmtInr(rem);
    const partial = paid > 0 && paid < amt ? `<div class="help-text">${esc(paidTxt)}<strong style="color:var(--danger-dark)">${esc(remTxt)}</strong></div>` : '';
    const serialSub = inv.receipt_serial ? `<div class="help-text">${esc(inv.receipt_serial)}</div>` : '';
    return [
      `<tr><td class="ltr-keep"><strong>${esc(inv.invoice_no || inv.id)}</strong>${serialSub}</td>`,
      `<td><strong>${esc(inv.billing_month || '-')}</strong><div class="help-text">${esc(inv.title_en || tr('Monthly Boarding & N.I.O.S. Support', 'ماہانہ قیام و طعام اور این آئی او ایس'))}</div></td>`,
      `<td class="num"><strong>${esc(fmtInr(amt))}</strong>${partial}</td>`,
      `<td>${invoiceStatusBadge(st)}</td><td>${actBtn}</td></tr>`,
      payRow
    ].join('');
  }

  function renderInvoicesTable(invoices) {
    return dataTable(
      [tr('Invoice', 'انوائس'), tr('Month & Description', 'مہینہ اور تفصیل'), [tr('Amount', 'رقم'), 'num'], tr('Status', 'حالت'), tr('Action', 'عمل')],
      invoices.map(renderInvoiceRow).join(''),
      tr('No monthly boarding or N.I.O.S. invoices on record for this child yet.', 'اس طالب علم کا ابھی کوئی ماہانہ فیس بل موجود نہیں۔')
    );
  }

  function renderMuafiItem(m) {
    const pctText = `${tr('Requested Relief: ', 'درخواست کردہ رعایت: ')}${m.requested_waiver_pct || 50}%`;
    const noteText = m.review_note
      ? `${tr('Leadership Note: ', 'انتظامیہ نوٹ: ')}${m.review_note}`
      : `${tr('Submitted ', 'درج تاریخ: ')}${fmtDate(m.created_at)}`;
    return [
      '<div style="border:1px solid var(--emerald-border);background:var(--emerald-soft);border-radius:10px;padding:10px 14px">',
      `<div class="row-between"><strong>${esc(pctText)}</strong><span class="badge badge-gold">${esc(m.status || 'pending')}</span></div>`,
      `<div class="help-text" style="margin-top:4px">${esc(noteText)}</div>`,
      '</div>'
    ].join('');
  }

  function renderFeesTab(child) {
    const sid = childId(child);
    const invoices = Array.isArray(child.feeInvoices) ? child.feeInvoices : [];
    const walletHistory = Array.isArray(child.walletHistory) ? child.walletHistory : [];
    const walletBalance = Number(child.walletBalanceMinor || 0);
    const muafiList = Array.isArray(child.muafiRequests) ? child.muafiRequests : [];

    const walletRows = walletHistory.map((tx) => {
      const a = Number(tx.amount_minor || 0);
      const sign = a >= 0 ? '+' : '';
      return [
        `<tr><td>${esc(fmtDate(tx.created_at))}</td>`,
        `<td><strong>${esc(tx.item_note || tx.txn_type || '-')}</strong></td>`,
        `<td class="num"><span class="badge ${a >= 0 ? 'badge-em' : 'badge-gold'}">${sign}${esc(fmtInr(a))}</span></td>`,
        `<td class="num"><strong>${esc(fmtInr(Number(tx.running_balance_minor || 0)))}</strong></td></tr>`
      ].join('');
    }).join('');
    const walletTable = dataTable(
      [tr('Date', 'تاریخ'), tr('Item / Note', 'تفصیل'), [tr('Amount', 'رقم'), 'num'], [tr('Balance', 'بیلنس'), 'num']],
      walletRows,
      tr('No pocket wallet transactions yet.', 'ابھی کوئی والٹ لین دین درج نہیں ہوا۔')
    );
    const walletCard = [
      `<div class="card"><div class="card-head"><div><h2 class="card-title ur-text">${esc(tr('Cashless Pocket-Money & Stationery Ledger', 'کیش لیس جیب خرچ اور اسٹیشنری کھاتہ'))}</h2>`,
      `<div class="help-text ur-text">${esc(tr('Zero physical cash needed • Weekly spending cap: Rs. 100 / week', 'نقد رقم کی ضرورت نہیں • ہفتہ وار حد: 100 روپے فی ہفتہ'))}</div></div>`,
      `<div style="text-align:end"><div class="kpi-lbl" style="margin:0">${esc(tr('Current Balance', 'موجودہ بیلنس'))}</div><div class="kpi-val">${esc(fmtInr(walletBalance))}</div></div></div>`,
      `<form id="parentWalletTopupForm" class="form-grid" data-student-id="${esc(sid)}" style="margin-bottom:14px;padding:12px;background:var(--surface-alt);border-radius:12px;border:1px solid var(--line)">`,
      field('walletAmountInr', tr('Top-Up Amount (INR)', 'جمع رقم (روپے)'), '<input type="number" id="walletAmountInr" name="amountInr" class="input ltr-keep" min="10" max="25000" step="10" value="300" required />'),
      field('walletUtr', tr('UPI / Bank UTR Reference (Optional)', 'یو پی آئی / بینک UTR (اختیاری)'), '<input type="text" id="walletUtr" name="bankUtrRef" class="input ltr-keep" placeholder="e.g. UPI6099112233" />'),
      `<div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-emerald">${esc(tr('1-Tap Wallet Top-Up', 'والٹ میں رقم جمع کریں'))}</button></div>`,
      `<div class="field-full row">${[200, 500, 1000].map((v) => `<button type="button" class="btn btn-outline btn-sm" data-action="preset-topup" data-amount="${v}">Rs. ${v.toLocaleString('en-IN')}</button>`).join('')}</div></form>`,
      walletTable,
      '</div>'
    ].join('');

    const muafiStack = muafiList.length > 0
      ? `<div class="stack" style="margin-bottom:14px">${muafiList.map(renderMuafiItem).join('')}</div>`
      : '';
    const muafiCard = cardBox(
      tr('100% Confidential Fee Muafi Request', '100 فیصد خفیہ فیس معافی درخواست'),
      `<span class="badge badge-em">${esc(tr('Zero Ustad / Classmate Visibility', 'اساتذہ و طلبہ سے مکمل پوشیدہ'))}</span>`,
      [
        `<div class="no-student-banner ur-text"><strong>${esc(tr('Strict Confidentiality Guarantee:', 'مکمل رازداری کی ضمانت:'))}</strong> ${esc(tr('Zero visibility to Ustads, Caretakers, or classmates. Routed exclusively to Mufti Abu Hurairah Faisal Sahab (Mohtamim) & Haji Yusuf Sahab (Finance Lead).', 'اساتذہ، نگران یا ہم جماعتوں کو کوئی علم نہیں ہوگا۔ صرف مفتی ابو ہریرہ فیصل صاحب (مہتمم) اور حاجی یوسف صاحب (مالیات) تک محدود ہے۔'))}</div>`,
        muafiStack,
        `<form id="parentMuafiForm" class="form-grid" data-student-id="${esc(sid)}">`,
        field('muafiPct', tr('Requested Fee Waiver Percentage', 'فیس معافی کا تناسب'), `<select id="muafiPct" name="requestedWaiverPct" class="select"><option value="25">${esc(tr('25% Relief', '25% رعایت'))}</option><option value="50" selected>${esc(tr('50% Relief', '50% رعایت'))}</option><option value="75">${esc(tr('75% Relief', '75% رعایت'))}</option><option value="100">${esc(tr('100% Full Muafi / Scholarship', '100% مکمل معافی / وظیفہ'))}</option></select>`),
        field('muafiReason', tr('Private Family Note (Mohtamim & Finance Only)', 'ذاتی خاندانی نوٹ (صرف مہتمم و مالیات)'), `<textarea id="muafiReason" name="reasonPrivate" class="textarea" minlength="5" placeholder="${esc(tr('Share your family circumstances in complete dignity and confidence...', 'مکمل وقار اور اعتماد کے ساتھ اپنے حالات تحریر فرمائیں...'))}" required></textarea>`, true),
        `<div class="form-actions"><button type="submit" class="btn btn-emerald">${esc(tr('Submit 100% Private Muafi Request', 'خفیہ معافی کی درخواست جمع کریں'))}</button></div></form>`
      ].join(''),
      'border-top:4px solid var(--emerald);background:linear-gradient(180deg,#FFFFFF 0%,#F8FDFB 100%)'
    );

    const invCard = cardBox(
      tr('Monthly Boarding & N.I.O.S. Fee Invoices', 'ماہانہ قیام و طعام اور این آئی او ایس فیس بل'),
      `<span class="badge badge-blue">${esc(`${invoices.length} ${tr('Invoice(s)', 'انوائس')}`)}</span>`,
      renderInvoicesTable(invoices)
    );
    return invCard + `<div class="grid-2">${walletCard}${muafiCard}</div>`;
  }

  /* ------------------ MAIN PORTAL RENDER ------------------ */

  function renderSiblingBtn(c, activeId) {
    const s = stuObj(c);
    const cid = childId(c);
    const isSel = cid === activeId;
    const prog = s.program_track === 'hifz'
      ? tr('Hifz Para ', 'حفظ پارہ ') + (s.current_para || 1)
      : (c.qaidaProgress && c.qaidaProgress.current_takhti ? tr('Noorani Qaida Takhti ', 'نورانی قاعدہ تختی ') + c.qaidaProgress.current_takhti : trackLabel(s.program_track));
    const btnCls = isSel ? 'btn-gold' : 'btn-ghost';
    const metaText = `${prog} + ${tr('N.I.O.S. Class ', 'جماعت ')}${s.nios_class || '-'}`;
    return `<button type="button" class="btn ${btnCls}" data-action="select-child" data-student-id="${esc(cid)}" aria-pressed="${isSel ? 'true' : 'false'}" style="min-height:48px"><span class="ur-text"><strong>${esc(childDisplayName(c))}</strong> - ${esc(metaText)}</span></button>`;
  }

  function render() {
    const root = panel();
    if (!root) return;
    if (!isAuthorized()) { renderHtml(root, renderSignInGate()); return; }
    if (state.loading && !state.data) { renderHtml(root, `<div class="card"><div class="loading-state">${esc(tr('Loading Parent / Wali Portal...', 'والدین پورٹل لوڈ ہو رہا ہے...'))}</div></div>`); return; }

    const children = getChildren();
    const activeChild = getSelectedChild();
    const activeId = childId(activeChild);
    const childBtns = children.length === 0
      ? `<span class="pill-gold">${esc(tr('No linked wards found', 'کوئی طالب علم منسلک نہیں'))}</span>`
      : children.map((c) => renderSiblingBtn(c, activeId)).join('');
    const modeSuffix = state.data && state.data.isPreviewMode
      ? tr(' (Shariah Lead Preview)', ' (مہتمم پیش منظر)')
      : tr(' • Purdah Protected', ' • پردہ محفوظ');
    const siblingBar = [
      '<div class="card" style="padding:14px 16px;background:linear-gradient(135deg,#07392C 0%,#0B4F3E 100%);color:#FFFFFF;border-color:var(--gold)">',
      '<div class="row-between" style="margin-bottom:10px"><div>',
      `<div style="font-size:12px;color:#FDE68A;font-weight:700;text-transform:uppercase;letter-spacing:0.04em">${esc(tr('Multi-Child Sibling Switcher', 'بچوں کا انتخاب') + modeSuffix)}</div>`,
      `<h1 class="ur-text" style="margin:2px 0 0;font-size:20px;color:#FFFFFF">${esc(tr('Assalamu Alaikum, ', 'السلام علیکم، ') + guardianDisplayName())}</h1></div>`,
      `<div class="row"><span class="pill-gold ltr-keep">${esc(tr('WhatsApp: ', 'واٹس ایپ: '))}+91 77604 90593</span>`,
      `<button type="button" class="btn btn-ghost btn-sm" data-action="refresh-parent">${esc(tr('Refresh', 'تازہ کریں'))}</button></div></div>`,
      `<div class="row">${childBtns}</div></div>`
    ].join('');

    const tabs = [
      ['par_today', tr('1. Today\'s Sabaq, N.I.O.S. & "Suniye" Audio', '1. آج کا سبق اور سنیے آڈیو')],
      ['par_wa', tr('2. Zero-App 2-Way WhatsApp Bot', '2. واٹس ایپ بوٹ (1 تا 5)')],
      ['par_pass', tr('3. Darul Iqamah 6-Digit Gate OTP & Visit', '3. دارالاقامہ گیٹ او ٹی پی')],
      ['par_fees', tr('4. Fees, Pocket Wallet & Private Muafi', '4. فیس، والٹ اور خفیہ معافی')]
    ];
    const subtabsHtml = `<div class="subtabs" role="tablist" aria-label="${esc(tr('Parent Portal Sections', 'والدین پورٹل شعبے'))}">` +
      tabs.map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${state.activeSubtab === id ? 'true' : 'false'}" class="subtab-btn${state.activeSubtab === id ? ' active' : ''}" data-subtab="${esc(id)}" style="min-height:46px">${esc(lbl)}</button>`).join('') + '</div>';

    let bodyHtml = '';
    if (state.error) bodyHtml = `<div class="error-text" style="margin-bottom:14px">${esc(state.error)} <button type="button" class="btn btn-outline btn-sm" data-action="refresh-parent">${esc(tr('Retry', 'دوبارہ کوشش'))}</button></div>`;
    else if (!activeChild) bodyHtml = `<div class="card"><div class="empty-state">${esc(tr('No residential students are linked to this Parent / Wali profile yet.', 'اس والدین پروفائل سے کوئی طالب علم منسلک نہیں ہے۔'))}</div></div>`;
    else if (state.activeSubtab === 'par_today') bodyHtml = renderTodayTab(activeChild);
    else if (state.activeSubtab === 'par_wa') bodyHtml = renderWhatsappTab(activeChild);
    else if (state.activeSubtab === 'par_pass') bodyHtml = renderGatePassTab(activeChild);
    else bodyHtml = renderFeesTab(activeChild);

    renderHtml(root, siblingBar + subtabsHtml + bodyHtml);
    if (state.activeSubtab === 'par_wa') scrollWaToBottom();
  }

  /* ------------------ PRINTABLE A4 RECEIPT, GATE PASS & PROGRESS CARD ------------------ */

  function openFeeReceiptModal(child, inv) {
    if (!inv || !app()) return;
    const s = stuObj(child);
    const serial = inv.receipt_serial || inv.invoice_no || 'MQWS-REC';
    const amt = Number(inv.paid_minor || inv.amount_minor || 0);
    const hash = inv.verify_hash || inv.verifyHash || state.receiptHashes[inv.id] || '';
    const stuVal = `${esc(s.full_name_en)}${s.full_name_ur ? ` <span class="urdu" lang="ur">(${esc(s.full_name_ur)})</span>` : ''}`;
    const infoGrid = [
      infoPair(tr('Receipt Serial:', 'رسید نمبر:'), `<span class="ltr-keep">${esc(serial)}</span>`),
      infoPair(tr('Invoice No:', 'انوائس نمبر:'), `<span class="ltr-keep">${esc(inv.invoice_no || '-')}</span>`),
      infoPair(tr('Student:', 'طالب علم:'), stuVal),
      infoPair(tr('Billing Month:', 'مہینہ:'), esc(inv.billing_month || '-')),
      infoPair(tr('Amount Received:', 'موصول شدہ رقم:'), esc(fmtInr(amt))),
      infoPair(tr('Reference / Mode:', 'حوالہ / طریقہ:'), `<span class="ltr-keep">${esc(inv.bank_ref_matched || inv.payment_mode || 'UPI')}</span>`)
    ].join('');
    const html = `<div class="receipt-sheet">
      <div class="row-between" style="border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:14px"><div>
      <h3 style="margin:0;color:var(--emerald-dark)">Madrasa Markazul Quran Was Sunnah</h3>
      <div class="urdu" lang="ur" style="font-size:18px;color:var(--emerald-dark)">مدرسہ مرکز القرآن والسنہ - خانقاہ دارالاحسان، سولی بیلے، بنگلور 562129</div>
      <div class="help-text">Khanqah Darul Ehsan, Sulibele, Hoskote, Bengaluru 562129 (Est. 2013)</div></div>
      <div style="text-align:center">${qrSvg(serial)}<div class="badge badge-em" style="margin-top:4px">${esc(tr('SHA-256 Verified Receipt', 'SHA-256 مصدقہ رسید'))}</div></div></div>
      <div class="grid-2" style="margin-bottom:12px">${infoGrid}</div>
      <div style="background:var(--surface-alt);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:14px">
        <div class="field-label">${esc(tr('Cryptographic SHA-256 Verification Hash:', 'خفیہ SHA-256 تصدیقی ہیش:'))}</div>
        <div id="receiptVerifyHashEl" class="ltr-keep" style="font-family:monospace;font-size:12px;word-break:break-all;color:var(--emerald-dark)">${esc(hash || `Verify live via Portal 1 Serial Lookup: ${serial}`)}</div></div>
      <div class="row-between" style="padding-top:12px;border-top:1px dashed var(--line)">
        <div><strong>${esc(tr('Finance Desk Signature:', 'دستخط شعبہ مالیات:'))}</strong><div class="help-text">Haji Yusuf Sahab (Finance &amp; Admin Lead)</div></div>
        <div style="text-align:end"><strong>${esc(tr('Guardian:', 'سرپرست:'))}</strong><div class="help-text">${esc(guardianDisplayName())}</div></div></div></div>`;
    app().openDetailModal(tr('Official Fee Receipt - ', 'سرکاری فیس رسید - ') + serial, html);
    if (!hash && inv.receipt_serial && api().isOnline()) {
      api().get('/api/public/verify?serial=' + encodeURIComponent(inv.receipt_serial), { cacheKey: 'verify_' + inv.receipt_serial }).then((r) => {
        const vh = (r && r.document && r.document.verifyHash) || (r && r.verifyHash) || '';
        if (!vh) return;
        state.receiptHashes[inv.id] = vh;
        const el = document.getElementById('receiptVerifyHashEl');
        if (el) el.textContent = vh;
      }).catch(() => null);
    }
  }

  function openGatePassModal(child) {
    const s = stuObj(child);
    const hostel = getChildHostel(child);
    const otp = hostel.active_otp_code || '------';
    const passGrid = [
      infoPair(tr('Student:', 'طالب علم:'), esc(childDisplayName(child))),
      infoPair(tr('GR Number:', 'جی آر نمبر:'), `<span class="ltr-keep">${esc(s.gr_number || '-')}</span>`),
      infoPair(tr('Darul Iqamah Bed:', 'کمرہ / بستر:'), esc(`${hostel.room_code || 'R01'} / ${hostel.bed_code || '-'}`)),
      infoPair(tr('Pickup Wali:', 'لینے والے:'), esc(hostel.active_pickup_person || guardianDisplayName())),
      infoPair(tr('Expected Return:', 'متوقع واپسی:'), `<span class="ltr-keep">${esc(hostel.leave_return_due || '-')}</span>`),
      infoPair(tr('Campus Contact:', 'رابطہ:'), '<span class="ltr-keep">+91 77604 90593</span>')
    ].join('');
    const html = `<div class="receipt-sheet">
      <div class="row-between"><div><h3 style="margin:0;color:var(--emerald-dark)">${esc(tr('Darul Iqamah Official Chhutti Gate Pass', 'دارالاقامہ سرکاری رخصت گیٹ پاس'))}</h3>
      <p class="help-text">${esc(tr('Present this 6-digit OTP to Janab Kareemullah (24/7 Watchman) under CCTV-CAM-01.', 'یہ 6 ہندسوں کا کوڈ مرکزی گیٹ پر چوکیدار جناب کریم اللہ کو CCTV-CAM-01 کے تحت دکھائیں۔'))}</p></div><div>${qrSvg('OTP-' + otp)}</div></div>
      <div style="text-align:center;margin:16px 0"><div class="gate-pass-otp ltr-keep" style="font-size:28px">${esc(otp)}</div></div>
      <div class="grid-2">${passGrid}</div></div>`;
    app().openDetailModal(tr('Darul Iqamah Gate Pass - ', 'دارالاقامہ گیٹ پاس - ') + childDisplayName(child), html);
  }

  function openProgressReportModal(child) {
    if (!child || !app()) return;
    const s = stuObj(child);
    const latest = (Array.isArray(child.recentHifzLogs) && child.recentHifzLogs[0]) || null;
    const qaida = child.qaidaProgress || null;
    const mistakes = Array.isArray(child.pinnedMistakes) ? child.pinnedMistakes : [];
    const exams = Array.isArray(child.recentExams) ? child.recentExams : [];
    const anjuman = Array.isArray(child.recentAnjuman) ? child.recentAnjuman : [];
    const hostel = getChildHostel(child);

    const dailyLine = latest
      ? `Para ${latest.para_no} (${latest.surah_name} ${latest.ayah_from}-${latest.ayah_to}) • Sabaq ${latest.sabaq_lines} lines • Sabqi ${latest.sabqi_pages}p • Manzil P-${latest.manzil_para} • Grade: ${latest.grade_label || 'Mumtaz'}`
      : (qaida ? `${qaidaEditionLabel(qaida.qaida_edition)} • Takhti/Para ${qaida.current_takhti} (${qaida.makharij_badge})` : `${trackLabel(s.program_track)} • Para ${s.current_para || 1}`);
    const pinsHtml = mistakes.length === 0 ? `<div class="help-text">${esc(tr('MashaAllah! Zero active Mushaf word pins.', 'ماشاءاللہ! مصحف میں کوئی فعال غلطی باقی نہیں۔'))}</div>`
      : '<div class="row" style="gap:10px">' + mistakes.map((m) => `<div style="border:1px solid var(--emerald-border);background:#FFFDF6;border-radius:10px;padding:6px 10px"><span class="arabic" lang="ar" style="font-size:24px">${esc(m.arabic_word)}</span> <span class="help-text ltr-keep">(${esc(`${m.surah_ayah_word || ''} • ${m.clean_streak || 0}/3`)})</span></div>`).join('') + '</div>';
    const examsHtml = exams.length === 0 ? `<div class="help-text">${esc(tr('No Monthly General Review exams recorded yet.', 'ابھی کوئی ماہانہ امتحان درج نہیں ہوا۔'))}</div>`
      : `<table class="data-table"><thead><tr><th>${esc(tr('Month', 'مہینہ'))}</th><th>${esc(tr('Subject', 'مضمون'))}</th><th class="num">${esc(tr('Marks', 'نمبرات'))}</th><th>${esc(tr('Grade', 'درجہ'))}</th></tr></thead><tbody>` + exams.slice(0, 5).map((ex) => `<tr><td>${esc(ex.hijri_month || '-')}</td><td>${esc(ex.subject_title || '-')}</td><td class="num"><strong>${esc(`${ex.marks_obtained ?? 0}/${ex.max_marks ?? 100}`)}</strong></td><td>${esc(ex.grade_tier || '-')}</td></tr>`).join('') + '</tbody></table>';
    const anjHtml = anjuman.length === 0 ? `<div class="help-text">${esc(tr('No Weekly Anjuman entries yet.', 'ابھی کوئی ہفتہ وار انجمن اندراج نہیں۔'))}</div>`
      : '<ul style="margin:6px 0;padding-inline-start:18px">' + anjuman.slice(0, 4).map((a) => `<li><strong>${esc(`${activityLabel(a.activity_type)} - ${categoryLabel(a.category_code)}`)}</strong> (${esc(`${a.prompts_passed ?? 5}/${a.total_prompts ?? 5}`)})${a.remarks_ur ? ` <span class="urdu" lang="ur">${esc(a.remarks_ur)}</span>` : ''}</li>`).join('') + '</ul>';

    const stuMetaLine = `GR: ${s.gr_number || '-'} • ${trackLabel(s.program_track)} • N.I.O.S. Class ${s.nios_class || '-'}${hostel.room_code ? ` • Darul Iqamah ${hostel.room_code}` : ''}`;
    const html = `<div class="receipt-sheet">
      <div style="text-align:center;margin-bottom:10px"><div class="arabic" lang="ar" style="font-size:28px;color:var(--emerald-dark)">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>
      <h3 style="margin:2px 0;color:var(--emerald-dark)">Madrasa Markazul Quran Was Sunnah</h3>
      <div class="urdu" lang="ur" style="font-size:20px;color:var(--emerald-dark)">مدرسہ مرکز القرآن والسنہ - خانقاہ دارالاحسان، سولی بیلے، بنگلور 562129</div>
      <div class="help-text">Bilingual A4 Residential Child Progress Report Card &bull; ${esc(fmtDate(state.data && state.data.todayIso))}</div></div>
      <div class="row-between" style="border-top:2px solid var(--emerald);border-bottom:1px solid var(--line);padding:10px 0;margin-bottom:12px">
        <div><div><strong>${esc(s.full_name_en)}</strong>${s.full_name_ur ? ` <span class="urdu" lang="ur">(${esc(s.full_name_ur)})</span>` : ''}</div>
        <div class="help-text">${esc(stuMetaLine)}</div>
        <div class="help-text"><strong>${esc(tr('Guardian:', 'سرپرست:'))}</strong> ${esc(guardianDisplayName())}</div></div><div>${qrSvg(s.gr_number || s.id)}</div></div>
      <div style="margin-bottom:10px"><strong>${esc(tr('Daily Sabaq / Study Progress:', 'روزانہ تعلیمی کارکردگی:'))}</strong> ${esc(dailyLine)}</div>
      ${latest && latest.notes_ur ? `<div class="urdu" lang="ur" style="background:#FFFDF6;border:1px solid var(--gold-border);padding:8px 12px;border-radius:10px;margin-bottom:10px">${esc(latest.notes_ur)}</div>` : ''}
      <h4 style="margin:10px 0 6px;color:var(--emerald-dark)">${esc(tr('Active 15-Line AlQuran Neo Mushaf Pinned Words', '15 سطری القرآن نیو مصحف کے نشان زد الفاظ'))}</h4>${pinsHtml}
      <h4 style="margin:12px 0 6px;color:var(--emerald-dark)">${esc(tr('N.I.O.S. Class & Monthly General Review Scores', 'این آئی او ایس اور ماہانہ عمومی جائزہ نتائج'))}</h4>${examsHtml}
      <h4 style="margin:12px 0 6px;color:var(--emerald-dark)">${esc(tr('Weekly Anjuman & Peer Saami Notes', 'ہفتہ وار انجمن اور ساتھی سامع'))}</h4>${anjHtml}
      <div class="row-between" style="margin-top:18px;padding-top:12px;border-top:1px dashed var(--line)">
        <div><strong>${esc(tr('Mohtamim Signature:', 'دستخط مہتمم:'))}</strong><div class="help-text">Mufti Abu Hurairah Faisal Sahab</div></div>
        <div style="text-align:end"><strong>${esc(tr('Guardian Signature:', 'دستخط سرپرست:'))}</strong><div class="help-text">${esc(guardianDisplayName())}</div></div></div></div>`;
    app().openDetailModal(tr('A4 Child Progress Report Card - ', 'A4 تعلیمی رپورٹ کارڈ - ') + childDisplayName(child), html);
  }

  /* ------------------ ACTIONS & FORM SUBMISSIONS ------------------ */

  async function postParentAction(payload, failEn, failUr, opts) {
    const res = await api().post('/api/parent/actions', payload, opts);
    if (!res || res.ok === false) {
      app().toast((res && res.error) || tr(failEn, failUr), 'error');
      return null;
    }
    return res;
  }

  async function handleSunLiya(studentId, hifzLogId) {
    const res = await postParentAction(
      { action: 'sun_liya', studentId },
      'Could not record Sun Liya.',
      '"سن لیا" تصدیق محفوظ نہیں ہو سکی۔',
      { offlineType: 'parent_ack', offlinePayload: { studentId, hifzLogId: hifzLogId || undefined } }
    );
    if (!res) return;
    if (res.queuedOffline) {
      state.localAcks[studentId] = 'queued_offline';
      app().toast(i18n().t('offlineSavedToast', 'Saved offline on this device. Will sync when signal returns.'), 'warn');
      render();
      return;
    }
    state.localAcks[studentId] = res.ackAt || new Date().toISOString();
    app().toast(tr('Sun Liya confirmed! Green tick synced to Ustad.', 'سن لیا تصدیق ہو گئی! استاد کو سبز نشان موصول ہو گیا۔'), 'success');
    await loadOverview(true);
  }

  async function handleWhatsappReply(studentId, digit) {
    const labelsEn = { 1: '1 - Sun Liya (Acknowledge Sabaq)', 2: '2 - Request 6-Digit Chhutti Gate OTP', 3: '3 - Send Urdu Audio & Monthly Review', 4: '4 - Dignified Needs Board & Bank IFSC', 5: '5 - Request Ustad Callback' };
    const labelsUr = { 1: '1 - سن لیا (سبق کی تصدیق)', 2: '2 - 6 ہندسوں کا رخصت گیٹ او ٹی پی', 3: '3 - اردو آڈیو اور ماہانہ جائزہ رپورٹ', 4: '4 - باوقار ضروریات بورڈ اور بینک کھاتے', 5: '5 - استاد سے کال بیک کی درخواست' };
    const existingIds = new Set((state.data && Array.isArray(state.data.whatsappHistory) ? state.data.whatsappHistory : []).map((m) => m.id));
    const optMsg = { _optId: `opt_${Date.now()}_${digit}`, isUser: true, pending: true, message_en: labelsEn[digit] || String(digit), message_ur: labelsUr[digit] || '', created_at: new Date().toISOString() };
    if (!state.localWaSent[studentId]) state.localWaSent[studentId] = [];
    state.localWaSent[studentId].push(optMsg);
    render();
    scrollWaToBottom();

    const res = await postParentAction({ action: 'whatsapp_reply', studentId, digit: String(digit) }, 'WhatsApp Bot requires internet connection.', 'واٹس ایپ بوٹ کے لیے انٹرنیٹ درکار ہے۔');
    if (!res) {
      state.localWaSent[studentId] = state.localWaSent[studentId].filter((m) => m._optId !== optMsg._optId);
      render();
      return;
    }
    optMsg.pending = false;
    if (Number(digit) === 1) state.localAcks[studentId] = new Date().toISOString();
    if (res.generatedOtp) state.localOtpOverride[studentId] = { presence_state: 'approved_home_leave_otp', active_otp_code: res.generatedOtp };
    app().toast(tr(`WhatsApp reply #${digit} processed live!`, `واٹس ایپ جواب #${digit} مکمل ہو گیا!`), 'success');
    await loadOverview(true);

    const freshList = state.data && Array.isArray(state.data.whatsappHistory) ? state.data.whatsappHistory : [];
    const newReply = freshList.find((m) => (!m.student_id || m.student_id === studentId) && !existingIds.has(m.id));
    if (newReply) { optMsg.beforeMsgId = newReply.id; render(); }
    scrollWaToBottom();
  }

  async function handleImAtGate(studentId) {
    const res = await postParentAction({ action: 'im_at_gate', studentId }, 'Could not notify campus gate.', 'کیمپس گیٹ کو اطلاع نہیں جا سکی۔');
    if (!res) return;
    state.localAtGate[studentId] = isUrdu()
      ? (res.messageUr || res.messageEn || 'مرکزی گیٹ پر چوکیدار جناب کریم اللہ اور نگران حافظ ندیم کو اطلاع دے دی گئی ہے۔')
      : (res.messageEn || 'Watchman Janab Kareemullah & Caretaker Hafiz Nadeem notified under CCTV-CAM-01.');
    app().toast(tr('Campus Gate & Caretaker notified!', 'کیمپس گیٹ اور نگران کو اطلاع دے دی گئی!'), 'success');
    render();
  }

  async function submitChhutti(form) {
    const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
    const fd = new FormData(form);
    const pickupPersonName = String(fd.get('pickupPersonName') || '').trim();
    const returnDue = String(fd.get('returnDue') || '').trim().replace('T', ' ');
    const res = await postParentAction({ action: 'request_chhutti', studentId: sid, pickupPersonName, returnDue }, 'Could not generate Chhutti Gate OTP.', 'رخصت گیٹ او ٹی پی نہیں بن سکا۔');
    if (!res) return;
    if (res.otpCode) state.localOtpOverride[sid] = { presence_state: 'approved_home_leave_otp', active_otp_code: res.otpCode, active_pickup_person: res.pickupPersonName || pickupPersonName, leave_return_due: res.returnDue || returnDue };
    app().toast(tr('Live 6-Digit Chhutti Gate OTP generated: ', 'لائیو 6 ہندسوں کا گیٹ او ٹی پی جاری: ') + (res.otpCode || ''), 'success');
    await loadOverview(true);
  }

  async function submitPayFee(form) {
    const invoiceId = form.getAttribute('data-invoice-id') || '';
    const fd = new FormData(form);
    const res = await postParentAction({ action: 'pay_fee', invoiceId, bankUtrRef: String(fd.get('bankUtrRef') || '').trim(), paymentMode: String(fd.get('paymentMode') || 'upi') }, 'Could not record fee payment.', 'فیس ادائیگی درج نہیں ہو سکی۔');
    if (!res) return;
    if (res.verifyHash) state.receiptHashes[invoiceId] = res.verifyHash;
    state.payingInvoiceId = '';
    app().toast(tr('Payment recorded! Verifiable Receipt: ', 'ادائیگی محفوظ! مصدقہ رسید: ') + (res.receiptSerial || ''), 'success');
    await loadOverview(true);
    const c = getSelectedChild();
    const inv = (c && Array.isArray(c.feeInvoices) ? c.feeInvoices : []).find((x) => x.id === invoiceId);
    if (c && inv) openFeeReceiptModal(c, inv);
  }

  async function submitWalletTopup(form) {
    const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
    const fd = new FormData(form);
    const amountInr = Number(fd.get('amountInr') || 0);
    if (!Number.isFinite(amountInr) || amountInr < 10) { app().toast(tr('Please enter at least Rs. 10.', 'کم از کم 10 روپے درج فرمائیں۔'), 'warn'); return; }
    const res = await postParentAction({ action: 'topup_wallet', studentId: sid, amountInr, bankUtrRef: String(fd.get('bankUtrRef') || '').trim() }, 'Could not top up pocket wallet.', 'والٹ میں رقم جمع نہیں ہو سکی۔');
    if (!res) return;
    app().toast(tr('Pocket wallet topped up! New balance: ', 'والٹ بیلنس اپڈیٹ ہو گیا! نیا بیلنس: ') + fmtInr(res.runningBalanceMinor || 0), 'success');
    await loadOverview(true);
  }

  async function submitMuafi(form) {
    const sid = form.getAttribute('data-student-id') || childId(getSelectedChild());
    const fd = new FormData(form);
    const reasonPrivate = String(fd.get('reasonPrivate') || '').trim();
    if (reasonPrivate.length < 5) { app().toast(tr('Please share at least a brief sentence in confidence.', 'براہ کرم کم از کم ایک مختصر جملہ تحریر فرمائیں۔'), 'warn'); return; }
    const res = await postParentAction({ action: 'request_muafi', studentId: sid, requestedWaiverPct: Number(fd.get('requestedWaiverPct') || 50), reasonPrivate }, 'Could not submit confidential Muafi request.', 'خفیہ معافی درخواست جمع نہیں ہو سکی۔');
    if (!res) return;
    form.reset();
    app().toast(tr('100% Confidential Muafi request routed exclusively to Mohtamim & Finance Lead.', 'آپ کی خفیہ معافی درخواست صرف مہتمم اور شعبہ مالیات کو ارسال کر دی گئی۔'), 'success');
    await loadOverview(true);
  }

  /* ------------------ DELEGATED EVENTS ------------------ */

  function handleClick(event) {
    const subtabBtn = event.target.closest('[data-subtab]');
    if (subtabBtn) { stopUrduAudio(); state.activeSubtab = subtabBtn.getAttribute('data-subtab') || 'par_today'; render(); return; }
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const a = btn.getAttribute('data-action');
    if (a === 'quick-parent-login') app().loginAsDemo('PAR-001', 'parent', btn);
    else if (a === 'open-auth') app().openAuthModal('parent', btn);
    else if (a === 'refresh-parent') loadOverview(false);
    else if (a === 'select-child') { stopUrduAudio(); state.selectedStudentId = btn.getAttribute('data-student-id') || ''; state.payingInvoiceId = ''; render(); }
    else if (a === 'play-suniye') { const c = getSelectedChild(); if (c) playUrduAudio(getUrduAudioScript(c)); }
    else if (a === 'sun-liya') { const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild()); runLocked(btn, () => handleSunLiya(sid, btn.getAttribute('data-hifz-log-id') || '')); }
    else if (a === 'print-progress-card') openProgressReportModal(getSelectedChild());
    else if (a === 'wa-reply') { const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild()); runLocked(btn, () => handleWhatsappReply(sid, Number(btn.getAttribute('data-digit') || 1))); }
    else if (a === 'im-at-gate') { const sid = btn.getAttribute('data-student-id') || childId(getSelectedChild()); runLocked(btn, () => handleImAtGate(sid)); }
    else if (a === 'print-gate-pass') { const c = getSelectedChild(); if (c) openGatePassModal(c); }
    else if (a === 'toggle-pay-fee') { const id = btn.getAttribute('data-invoice-id') || ''; state.payingInvoiceId = state.payingInvoiceId === id ? '' : id; render(); }
    else if (a === 'view-fee-receipt') { const c = getSelectedChild(); const inv = (c && Array.isArray(c.feeInvoices) ? c.feeInvoices : []).find((x) => x.id === btn.getAttribute('data-invoice-id')); if (c && inv) openFeeReceiptModal(c, inv); }
    else if (a === 'preset-topup') { const inp = document.getElementById('walletAmountInr'); if (inp) inp.value = btn.getAttribute('data-amount') || '300'; }
  }

  function handleSubmit(event) {
    const form = event.target;
    if (!form) return;
    if (form.id === 'parentChhuttiForm') { event.preventDefault(); runLocked(form, () => submitChhutti(form)); }
    else if (form.getAttribute('data-form') === 'pay-fee') { event.preventDefault(); runLocked(form, () => submitPayFee(form)); }
    else if (form.id === 'parentWalletTopupForm') { event.preventDefault(); runLocked(form, () => submitWalletTopup(form)); }
    else if (form.id === 'parentMuafiForm') { event.preventDefault(); runLocked(form, () => submitMuafi(form)); }
  }

  function bindEvents() {
    const root = panel();
    if (!root) return;
    root.addEventListener('click', handleClick);
    root.addEventListener('submit', handleSubmit);
  }

  async function init() {
    if (!state.initialized) { state.initialized = true; warmVoices(); bindEvents(); }
    if (!isAuthorized()) { state.data = null; render(); return; }
    render();
    await loadOverview(Boolean(state.data));
  }

  function renderView() {
    if (!state.initialized) { state.initialized = true; warmVoices(); bindEvents(); }
    if (!isAuthorized()) { state.data = null; render(); return; }
    render();
    if (!state.data && !state.loading) loadOverview(false);
  }

  global.MQWS_PORTAL_PARENT = { init, render: renderView };
})(typeof window !== 'undefined' ? window : globalThis);
