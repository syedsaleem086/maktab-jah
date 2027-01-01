/* Madrasa Markazul Quran Was Sunnah - Portal 2 Modular Tab Renderers & A4 Print Builders */
(function initMQWSAdminTabs(global) {
  'use strict';

  const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEKDAYS_UR = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];

  const PHASE2_META = [
    { key: 'alimiyyat_8yr', en: '8-Year Alimiyyat (Dars-e-Nizami)', ur: '8 سالہ عالمیت (درسِ نظامی)' },
    { key: 'ifta_course', en: 'Takhassus fil-Ifta (Fatwa Course)', ur: 'تخصص فی الافتاء کورس' },
    { key: 'computer_lab', en: 'Campus Computer & Coding Lab', ur: 'کیمپس کمپیوٹر لیب' },
    { key: 'science_lab', en: 'N.I.O.S. Practical Science Lab', ur: 'این آئی او ایس سائنس لیب' },
    { key: 'banaat_wing', en: 'Dedicated Banaat (Girls) Purdah Wing', ur: 'مخصوص شعبہ بنات (پردہ ونگ)' }
  ];

  const ADMISSION_STAGES = [
    { val: 'applied', en: 'Applied', ur: 'درخواست جمع' },
    { val: 'interview_set', en: 'Interview Scheduled', ur: 'انٹرویو طے' },
    { val: 'waitlisted_bed', en: 'Waitlisted (Bed)', ur: 'بستر انتظار فہرست' },
    { val: 'offered', en: 'Seat Offered', ur: 'نشست کی پیشکش' },
    { val: 'declined', en: 'Declined', ur: 'مسترد' }
  ];

  function dayLabel(h, idx) {
    const n = Number(idx);
    if (!Number.isInteger(n) || n < 0 || n > 6) return String(idx);
    return h.bi(WEEKDAYS_EN[n], WEEKDAYS_UR[n]);
  }

  function qrSvg(code) {
    const mod = global.MQWS_I18N;
    if (mod && typeof mod.renderQrSvg === 'function') return mod.renderQrSvg(code, 84);
    return `<span class="badge badge-em ltr-keep">QR: ${String(code || 'MQWS')}</span>`;
  }

  /* ------------------ REUSABLE UI & PRINT BUILDERS ------------------ */

  function formField(id, label, ctrl, opts) {
    const cls = opts && opts.full ? 'field field-full' : 'field';
    return `<div class="${cls}"><label for="${id}" class="field-label">${label}</label>${ctrl}</div>`;
  }

  function selectField(id, name, label, optionsHtml, opts) {
    return formField(id, label, `<select id="${id}" name="${name}" class="select">${optionsHtml}</select>`, opts);
  }

  function inputField(id, name, label, attrs, opts) {
    const o = opts || {};
    const extra = attrs ? ` ${attrs}` : '';
    const ctrl = `<input type="${o.type || 'text'}" id="${id}" name="${name}" class="${o.inputCls || 'input'}"${extra} />`;
    return formField(id, label, ctrl, o);
  }

  function numField(id, name, label, attrs, full) {
    return inputField(id, name, label, attrs, { type: 'number', inputCls: 'input ltr-keep', full });
  }

  function btnRow(specs) {
    return specs.map(([attrs, label, cls]) => actionBtn(attrs, label, cls)).join('');
  }

  function optHtml(h, items, selectedVal) {
    return items.map((it) => {
      const sel = selectedVal !== undefined && String(selectedVal) === String(it.val) ? ' selected' : '';
      return `<option value="${h.esc(it.val)}"${sel}>${h.esc(it.label)}</option>`;
    }).join('');
  }

  function submitBar(label, cls, extraHtml, disabled) {
    const dis = disabled ? ' disabled' : '';
    const pre = extraHtml || '';
    return `<div class="form-actions field-full">${pre}<button type="submit" class="btn ${cls || 'btn-emerald btn-sm'}"${dis}>${label}</button></div>`;
  }

  function badge(text, tone, extra) {
    const cls = tone ? `badge ${tone}` : 'badge';
    const ex = extra ? ` ${extra}` : '';
    return `<span class="${cls}"${ex}>${text}</span>`;
  }

  function urSub(esc, text, size) {
    if (!text) return '';
    return `<div class="urdu" lang="ur" style="font-size:${size || 14}px;color:var(--muted);">${esc(text)}</div>`;
  }

  function cardBox(title, badgeHtml, bodyHtml, opts) {
    const o = opts || {};
    const tag = o.tag || 'h3';
    const idAttr = o.id ? ` id="${o.id}"` : '';
    const styleAttr = o.style ? ` style="${o.style}"` : '';
    const headStyle = o.headStyle ? ` style="${o.headStyle}"` : '';
    const tStyle = o.titleStyle ? ` style="${o.titleStyle}"` : '';
    const pre = o.preTitle || '';
    const sub = o.subHtml ? `<p class="help-text" style="margin:3px 0 0;">${o.subHtml}</p>` : '';
    const headLeft = pre || sub ? `<div>${pre}<${tag} class="card-title"${tStyle}>${title}</${tag}>${sub}</div>` : `<${tag} class="card-title">${title}</${tag}>`;
    return `<div class="card"${idAttr}${styleAttr}><div class="card-head"${headStyle}>${headLeft}${badgeHtml || ''}</div>${bodyHtml}</div>`;
  }

  function dataTable(headers, rowsHtml, emptyColspan, emptyMsg) {
    const ths = headers.map((hd) => (Array.isArray(hd) ? `<th class="${hd[1]}">${hd[0]}</th>` : `<th>${hd}</th>`)).join('');
    const body = rowsHtml || `<tr><td colspan="${emptyColspan}" class="empty-state">${emptyMsg}</td></tr>`;
    return `<div class="table-wrap"><table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function kpiBox(label, valHtml, subHtml, tone) {
    const cls = tone ? `kpi-card ${tone}` : 'kpi-card';
    return `<div class="${cls}"><div class="kpi-lbl">${label}</div><div class="kpi-val">${valHtml}</div><div class="kpi-sub">${subHtml}</div></div>`;
  }

  function actionBtn(attrs, label, cls) {
    return `<button type="button" class="btn ${cls || 'btn-outline btn-sm'}" ${attrs}>${label}</button>`;
  }

  function shariahBanner(tone, innerHtml, roleAttr, style) {
    const rAttr = roleAttr ? ` role="${roleAttr}"` : '';
    const stAttr = style ? ` style="${style}"` : '';
    return `<div class="shariah-banner ${tone}"${rAttr}${stAttr}>${innerHtml}</div>`;
  }

  function kvTable(rows, tableStyle) {
    const st = tableStyle ? ` style="${tableStyle}"` : '';
    const body = rows.map((r) => `<tr>${r}</tr>`).join('');
    return `<table class="data-table"${st}><tbody>${body}</tbody></table>`;
  }

  function printShell(frameCls, titleEn, titleUr, subHtml, qrCode, bodyHtml, sigLeft, sigRight) {
    const head = `<div class="row-between" style="border-bottom:2px solid var(--emerald);padding-bottom:12px;margin-bottom:14px;align-items:center;"><div><div class="arabic" lang="ar" style="font-size:22px;color:var(--emerald-dark);">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div><h2 style="margin:4px 0;color:var(--emerald-dark);">${titleEn}</h2><div class="urdu" lang="ur" style="font-size:19px;color:var(--gold-text);">${titleUr}</div>${subHtml}</div><div>${qrSvg(qrCode)}</div></div>`;
    const sig = `<div class="grid-2" style="margin-top:26px;padding-top:14px;border-top:1px dashed var(--line);text-align:center;"><div><strong>${sigLeft}</strong></div><div><strong>${sigRight}</strong></div></div>`;
    return `<div class="${frameCls}">${head}${bodyHtml}${sig}</div>`;
  }

  /* ------------------ AUTH GATE & TOP HEADER ------------------ */

  function renderAuthGate(ctx) {
    const { user, h } = ctx;
    const { esc, bi, roleLabel } = h;
    const signedInMsg = user
      ? `<div class="no-student-banner"><div><strong>${esc(bi('Current Role:', 'موجودہ رول:'))}</strong> ${esc(`${user.fullNameEn || user.staffCode} (${roleLabel(user.activeRole)}). `)}${esc(bi('Portal 2 requires Shura, Finance, Campus Needs, Caretaker, Medical Ustad, or Watchman access.', 'پورٹل 2 کے لیے شوریٰ، مالیات، ناظم دارالاقامہ، طبی استاد یا چوکیدار کا رول درکار ہے۔'))}</div></div>`
      : '';
    const demoRoles = [
      ['STF-001', bi('Shura / Muhtamim (Mufti Abu Hurairah Faisal Sahab)', 'شوریٰ / مہتمم (مفتی ابو ہریرہ فیصل صاحب)'), bi('KPIs, Hanafi Zakat Firewall, Muafi & Reports', 'ڈیش بورڈ، زکوٰۃ فائر وال، معافی اور رپورٹس')],
      ['STF-002', bi('Finance Lead (Haji Yusuf Sahab)', 'ناظمِ مالیات (حاجی یوسف صاحب)'), bi('Bank A/B/C Treasury, Tamleek Deeds & Safeer', 'بینک A/B/C خزانہ، تملیک اور سفیر رسیدیں')],
      ['STF-009', bi('Caretaker (Hafiz Nadeem)', 'ناظمِ دارالاقامہ (حافظ ندیم)'), bi('34-Bed Darul Iqamah Muster, Laundry & Matbakh', 'دارالاقامہ حاضری، دھلائی اور مطبخ')],
      ['STF-010', bi('24/7 Watchman (Janab Kareemullah)', '24/7 گیٹ چوکیدار (جناب کریم اللہ)'), bi('CCTV Gate OTP Verification & Safe Return', 'سی سی ٹی وی گیٹ او ٹی پی تصدیق')]
    ];
    const demoGrid = ctx.demoMode
      ? `<div class="demo-role-grid" style="margin-bottom:16px;">${demoRoles.map(([c, t, d]) => `<button type="button" class="demo-role-btn" data-adm-demo="${c}"><strong>${esc(t)}</strong><span>${c} | ${esc(d)}</span></button>`).join('')}</div>`
      : '';
    const body = `${signedInMsg}<p class="help-text" style="margin-bottom:16px;">${esc(bi('Sign in with your Staff ID & PIN or select an authorized campus role. Every action is logged in the immutable Shura audit trail.', 'اسٹاف آئی ڈی اور پن سے سائن ان کریں۔ ہر کارروائی شوریٰ آڈٹ لاگ میں محفوظ ہوتی ہے۔'))}</p>${demoGrid}<div class="row">${actionBtn('data-adm-action="open-auth-modal"', esc(bi('Sign In With Staff ID / Phone & PIN', 'اسٹاف آئی ڈی / موبائل اور پن سے سائن ان')), 'btn-emerald')}</div>`;
    return cardBox(
      esc(bi('Sign In to Shura, Finance & Darul Iqamah Command', 'شوریٰ، مالیات اور دارالاقامہ کمانڈ میں سائن ان کریں')),
      '', body,
      { tag: 'h1', style: 'max-width:780px;margin:16px auto;', titleStyle: 'margin-top:8px;font-size:21px;', preTitle: badge(esc(bi('Portal 2 - Protected Shura & Campus Operations', 'پورٹل 2 - محفوظ شوریٰ اور کیمپس انتظامیہ')), 'badge-gold') }
    );
  }

  function renderAdminHeader(ctx) {
    const { user, state, subtabs, h } = ctx;
    const { esc, bi, roleLabel } = h;
    const allowed = Array.isArray(user.allowedRoles) ? user.allowedRoles : [user.activeRole];
    const roleOpts = optHtml(h, allowed.map((r) => ({ val: r, label: roleLabel(r) })), user.activeRole);
    const roleSwitcher = allowed.length > 1
      ? `<div class="row"><label for="admRoleSwitchSelect" class="help-text" style="font-weight:700;">${esc(bi('Multi-Hat Role:', 'رول تبدیلی:'))}</label><select id="admRoleSwitchSelect" class="select" style="width:auto;min-width:210px;min-height:44px;padding:6px 10px;">${roleOpts}</select></div>`
      : badge(esc(roleLabel(user.activeRole)), 'badge-gold');
    const tabBtns = subtabs.map((tab) => {
      const active = state.activeSubtab === tab.id;
      return `<button type="button" role="tab" class="subtab-btn${active ? ' active' : ''}" aria-selected="${active ? 'true' : 'false'}" data-adm-subtab="${esc(tab.id)}">${esc(bi(tab.en, tab.ur))}</button>`;
    }).join('');
    const staffNote = bi(`Staff Code: ${user.staffCode || '-'} | Immutable Shura audit logging active.`, `اسٹاف کوڈ: ${user.staffCode || '-'} | ہر اندراج شوریٰ آڈٹ لاگ میں محفوظ ہے۔`);
    const urName = user.fullNameUr ? `<span class="urdu" lang="ur" style="color:var(--muted);">${esc(user.fullNameUr)}</span>` : '';
    const hdr = `<div class="card" style="padding:14px 18px;margin-bottom:14px;border-inline-start:5px solid var(--emerald);"><div class="row-between"><div><h1 style="margin:0 0 4px;font-size:19px;color:var(--emerald-dark);">${esc(bi('Shura & Campus Operations Command', 'شوریٰ اور کیمپس انتظامی کمانڈ'))}</h1><div class="row"><strong>${esc(user.fullNameEn || user.staffCode)}</strong>${urName}${badge(esc(roleLabel(user.activeRole)), 'badge-em')}</div><div class="help-text">${esc(staffNote)}</div></div><div class="row">${roleSwitcher}${actionBtn('data-adm-action="refresh-tab"', esc(bi('Refresh', 'تازہ کریں')), 'btn-outline btn-sm')}</div></div></div>`;
    return `${hdr}<div class="subtabs no-print" role="tablist" aria-label="${esc(bi('Admin Portal Sections', 'انتظامی پورٹل کے حصے'))}">${tabBtns}</div>`;
  }

  /* ------------------ TAB 1: SHURA COMMAND KPIS ------------------ */

  function renderAlertItem(a, esc) {
    const cls = a.severity_band === 'red_leadership_urgent' ? 'badge-red' : (a.severity_band === 'amber_followup' ? 'badge-gold' : 'badge-blue');
    const cctv = a.cctv_cam_ref ? badge(esc(a.cctv_cam_ref), 'badge-em ltr-keep') : '';
    const stuPrefix = a.student_name_en ? esc(`${a.student_name_en} (${a.gr_number || ''}) - `) : '';
    return `<div style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-alt);"><div class="row-between" style="margin-bottom:4px;"><div class="row">${badge(esc(a.severity_band), cls)}${badge(esc(a.alert_category))}${cctv}</div><span class="help-text ltr-keep">${esc(a.created_at || '')}</span></div><div style="font-weight:700;font-size:13.5px;">${stuPrefix}${esc(a.action_note)}</div></div>`;
  }

  function renderKpiSubtab(ctx) {
    const { state, user, h } = ctx;
    const { esc, bi, fmtMinor, isLeadershipFinance } = h;
    if (state.dashboardError) return `<div class="error-text" role="alert">${esc(state.dashboardError)}</div>`;
    const d = state.dashboard;
    if (!d) return `<div class="card loading-state">${esc(bi('Loading Shura Command Dashboard...', 'شوریٰ کمانڈ ڈیش بورڈ لوڈ ہو رہا ہے...'))}</div>`;

    const att = d.attendance || {};
    const bt = att.byTrack || {};
    const tr = d.treasury || {};
    const hs = d.hostel || {};
    const ob = d.outboxStats || {};
    const alerts = Array.isArray(d.alerts) ? d.alerts : [];
    const audit = Array.isArray(d.recentAudit) ? d.recentAudit : [];
    const purdah = Array.isArray(d.purdahPolicies) ? d.purdahPolicies : [];

    const alertsHtml = alerts.length > 0
      ? alerts.map((a) => renderAlertItem(a, esc)).join('')
      : `<div class="empty-state">${esc(bi('No active unresolved safeguarding or EWS alerts.', 'کوئی فعال الرٹ موجود نہیں۔'))}</div>`;
    const auditRows = audit.map((r) => `<tr><td class="ltr-keep" style="font-size:12px;">${esc(r.created_at)}</td><td><strong>${esc(r.actor_name_en || bi('System', 'سسٹم'))}</strong><br /><span class="help-text">${esc(r.actor_role)}</span></td><td>${badge(esc(r.action_code), 'badge-em')}</td><td class="ltr-keep" style="font-size:12px;"><code>${esc(r.target_entity || '-')}</code></td></tr>`).join('');
    const purdahRows = purdah.map((p) => `<tr><td><strong>${esc(p.viewer_role)}</strong></td><td>${badge(esc(p.viewer_wing))}</td><td class="ltr-keep"><code>${esc(p.target_table)}</code></td><td class="ltr-keep" style="font-size:12px;">${esc((p.maskedColumns || []).join(', '))}</td><td>${badge(esc(p.allow_switch_role ? bi('Yes', 'ہاں') : bi('No', 'نہیں')), p.allow_switch_role ? 'badge-em' : 'badge-red')}</td></tr>`).join('');
    const muafiSub = isLeadershipFinance(user) && d.muafiPendingCount !== null
      ? `<strong>${esc(bi(`Muafi Pending: ${d.muafiPendingCount}`, `زیرِ التواء معافی: ${d.muafiPendingCount}`))}</strong>`
      : esc(bi('Muafi: Purdah Locked', 'معافی: پردہ محفوظ'));

    const kpis = [
      kpiBox(esc(bi(`Daily Attendance (${d.todayIso || ''})`, `روزانہ حاضری (${d.todayIso || ''})`)), `${esc(att.present || 0)} / ${esc(att.totalActive || 34)}`, esc(bi(`Hifz ${bt.hifz || 0} | Nazirah ${bt.nazirah_qaida || 0} | Tajweed ${bt.tajweed || 0}`, `حفظ ${bt.hifz || 0} | ناظرہ ${bt.nazirah_qaida || 0} | تجوید ${bt.tajweed || 0}`))),
      kpiBox(esc(bi('Segregated Shariah Treasury', 'الگ شرعی خزانہ (A / B / C)')), `${esc(fmtMinor(tr.zakatBalanceMinor))} <span style="font-size:12px;color:var(--muted);">Bank A</span>`, `${esc(bi('Lillah B: ', 'للہ B: '))}<strong>${esc(fmtMinor(tr.lillahBalanceMinor))}</strong> | ${esc(bi('Waqf C: ', 'وقف C: '))}<strong>${esc(fmtMinor(tr.waqfBalanceMinor))}</strong>`, 'gold'),
      kpiBox(esc(bi('Darul Iqamah Live Occupancy', 'دارالاقامہ لائیو حاضری')), `${esc(hs.inHostel || 0)} / ${esc(hs.totalBeds || 34)}`, esc(bi(`Leave: ${hs.onLeave || 0} | Clinic: ${hs.clinicTrip || 0} | Laundry: ${hs.laundryPending || 0}`, `رخصت: ${hs.onLeave || 0} | کلینک: ${hs.clinicTrip || 0} | دھلائی: ${hs.laundryPending || 0}`)), 'blue'),
      kpiBox(esc(bi('Admissions, Muafi & WhatsApp', 'داخلے، معافی اور واٹس ایپ')), `${esc(d.admissionsPendingCount || 0)} <span style="font-size:12px;color:var(--muted);">${esc(bi('Waitlist', 'ویٹ لسٹ'))}</span>`, `${esc(bi(`WA Sent: ${ob.delivered || 0} | `, `واٹس ایپ: ${ob.delivered || 0} | `))}${muafiSub}`)
    ].join('');
    const row2 = `<div class="grid-2">${cardBox(esc(bi('Active Safeguarding & EWS Alerts', 'فعال حفاظتی اور تعلیمی الرٹس')), badge(esc(alerts.length), 'badge-gold'), `<div class="stack">${alertsHtml}</div>`, { tag: 'h2' })}${cardBox(esc(bi('Recent Immutable Shura Audit Trail', 'حالیہ شوریٰ آڈٹ لاگ')), badge(esc(d.hijriDate || ''), 'badge-em ltr-keep'), dataTable([esc(bi('Time', 'وقت')), esc(bi('Actor', 'ذمہ دار')), esc(bi('Action', 'عمل')), esc(bi('Entity', 'ریکارڈ'))], auditRows, 4, esc(bi('No audit records yet.', 'ابھی کوئی آڈٹ ریکارڈ نہیں۔'))), { tag: 'h2' })}</div>`;
    const purdahCard = cardBox(
      esc(bi('Purdah Column-Masking & Role Policy Matrix', 'پردہ کالم ماسکنگ اور رول پالیسی')),
      badge(esc(bi('Server Enforced', 'سرور نافذ')), 'badge-em'),
      dataTable([esc(bi('Viewer Role', 'رول')), esc(bi('Wing', 'ونگ')), esc(bi('Table', 'ٹیبل')), esc(bi('Masked Columns', 'مخفی کالمز')), esc(bi('Switch', 'تبدیلی'))], purdahRows, 5, esc(bi('No Purdah policy rows configured.', 'کوئی پردہ پالیسی موجود نہیں۔'))),
      { tag: 'h2', subHtml: esc(bi('Server-side column redaction hides maternal phone numbers, home addresses, and confidential Muafi hardship notes.', 'سرور پر پردہ ماسکنگ غیر مجاز رولز سے والدہ کے نمبر، پتہ اور معافی تفصیلات مخفی رکھتی ہے۔')) }
    );
    return `<div class="kpi-grid">${kpis}</div>${row2}${purdahCard}`;
  }

  /* ------------------ TAB 2: STUDENTS 360 DRAWER, ROSTER & ADMISSIONS PIPELINE ------------------ */

  function buildStudent360DrawerHtml(ctx, student) {
    const { user, state, h } = ctx;
    const { esc, bi, isAdminStrict, isLeadershipFinance } = h;
    if (!student) return '';
    const ustadItems = [{ val: '', label: bi('-- Unassigned --', '-- غیر متعین --') }].concat((state.ustadsList || []).map((u) => ({ val: u.id, label: `${u.full_name_en} (${u.staff_code})` })));
    const trackOpts = optHtml(h, [{ val: 'hifz', label: bi('Hifz-ul-Quran', 'حفظ القرآن') }, { val: 'nazirah_qaida', label: bi('Nazirah & Qaida', 'ناظرہ اور قاعدہ') }, { val: 'tajweed', label: bi('Tajweed', 'تجوید') }, { val: 'alumni_archive', label: bi('Alumni Archive', 'فضلاء آرکائیو') }], student.program_track);
    const statusOpts = optHtml(h, [{ val: 'active', label: bi('Active Residential', 'فعال اقامتی') }, { val: 'alumni', label: bi('Alumni / Graduated', 'فاضل / فارغ التحصیل') }, { val: 'transferred', label: bi('Transferred', 'منتقل') }, { val: 'inactive', label: bi('Inactive', 'غیر فعال') }], student.status);
    const sayyidRow = isLeadershipFinance(user)
      ? `<div class="field field-full"><label for="s360Sayyid" class="row" style="cursor:pointer;font-weight:700;"><input type="checkbox" id="s360Sayyid" name="isSayyidHashimi"${Number(student.is_sayyid_hashimi) === 1 ? ' checked' : ''} style="width:18px;height:18px;" /><span>${esc(bi('Sayyid / Banu Hashim (Leadership Only - Strictly Block Zakat Tamleek)', 'سادات / بنو ہاشم (صرف شوریٰ / مالیات - زکوٰۃ ممنوع)'))}</span></label></div>`
      : '';
    const editForm = isAdminStrict(user) ? `<form id="admStudent360Form" class="form-grid" style="margin-top:14px;"><input type="hidden" name="studentId" value="${esc(student.id)}" />${[
      selectField('s360Track', 'programTrack', esc(bi('Program Track', 'تعلیمی شعبہ')), trackOpts),
      numField('s360Nios', 'niosClass', esc(bi('N.I.O.S. Class (0-12)', 'این آئی او ایس کلاس')), `min="0" max="12" value="${esc(student.nios_class || 0)}"`),
      selectField('s360Ustad', 'assignedUstadId', esc(bi('Assigned Ustad', 'متعین استاد')), optHtml(h, ustadItems, student.assigned_ustad_id)),
      selectField('s360Status', 'status', esc(bi('Enrollment Status', 'داخلہ حیثیت')), statusOpts),
      inputField('s360Allergy', 'allergyNotes', esc(bi('Allergy / Dietary Watch Notes', 'الرجی / طبی احتیاط')), `maxlength="240" value="${esc(student.allergy_notes || 'None')}"`, { full: true }),
      sayyidRow,
      submitBar(esc(bi('Save Student 360 Changes', 'طالب علم کی تبدیلیاں محفوظ کریں')), 'btn-emerald')
    ].join('')}</form>` : '';

    const urSpan = student.full_name_ur ? ` <span class="urdu" lang="ur" style="font-weight:400;margin-inline-start:6px;">${esc(student.full_name_ur)}</span>` : '';
    const printAria = esc(bi(`Print A4 Progress Card for ${student.full_name_en}`, `A4 تعلیمی کارڈ پرنٹ کریں ${student.full_name_en}`));
    const headBtns = `<div class="row">${actionBtn(`style="min-height:44px;" data-adm-action="print-progress-card" data-student-id="${esc(student.id)}" aria-label="${printAria}"`, esc(bi('Print A4 Progress Card', 'A4 تعلیمی کارڈ پرنٹ کریں')), 'btn-gold btn-sm')}${actionBtn('style="min-height:44px;" data-adm-action="close-student-360"', esc(bi('Close Drawer', 'بند کریں')), 'btn-outline btn-sm')}</div>`;
    const metaCells = [
      [bi('Para / Surah', 'پارہ / سورۃ'), `<strong>${esc(bi(`Para ${student.current_para || 1} (${student.memorized_paras || 0} done)`, `پارہ ${student.current_para || 1} (${student.memorized_paras || 0} مکمل)`))}</strong><div class="help-text">${esc(student.current_surah || '-')}</div>`],
      [bi('Room / Bed / QR', 'کمرہ / بستر / QR'), `<strong class="ltr-keep">${esc(`${student.room_code || '-'} / ${student.bed_code || '-'}`)}</strong><div class="help-text ltr-keep">${esc(student.nfc_qr_uid || '-')}</div>`],
      [bi('Ustad & Blood Group', 'استاد اور بلڈ گروپ'), `<strong>${esc(student.ustad_name_en || '-')}</strong><div class="help-text">${esc(`${bi('Blood: ', 'بلڈ گروپ: ')}${student.blood_group || '-'}`)}</div>`],
      [bi('Guardian / Wali', 'والد / ولی'), `<strong>${esc(student.guardian_name_en || '-')}</strong><div class="help-text ltr-keep">${esc(student.guardian_whatsapp || bi('Purdah Redacted', 'پردہ مخفی'))}</div>`]
    ].map(([l, v]) => `<div><div class="help-text">${esc(l)}</div>${v}</div>`).join('');

    return cardBox(
      `${esc(`${student.full_name_en} (${student.gr_number})`)}${urSpan}`,
      headBtns, `<div class="grid-4">${metaCells}</div>${editForm}`,
      { id: 'admStudent360Drawer', style: 'border:2px solid var(--gold);background:var(--gold-soft);margin-bottom:16px;', titleStyle: 'margin-top:6px;', preTitle: badge(esc(bi('Student 360 Detail & Inline Edit Drawer', 'طالب علم 360 تفصیل اور ترمیم')), 'badge-gold') }
    );
  }

  function renderAddStudentForm(ctx) {
    const { user, state, h } = ctx;
    const { esc, bi, isAdminStrict, isLeadershipFinance } = h;
    if (!state.showAddStudent || !isAdminStrict(user)) return '';
    const trackOpts = optHtml(h, [{ val: 'hifz', label: bi('Hifz-ul-Quran', 'حفظ القرآن') }, { val: 'nazirah_qaida', label: bi('Nazirah & Qaida', 'ناظرہ اور قاعدہ') }, { val: 'tajweed', label: bi('Tajweed', 'تجوید') }]);
    const roomOpts = optHtml(h, ['R01', 'R02', 'R03', 'R04'].map((r) => ({ val: r, label: r })));
    const sayyidField = isLeadershipFinance(user)
      ? formField('enrSayyid', esc(bi('Hanafi Zakat Protection', 'حنفی زکوٰۃ تحفظ')), `<label for="enrSayyid" class="row" style="margin-top:8px;"><input type="checkbox" id="enrSayyid" name="isSayyidHashimi" /> <span>${esc(bi('Sayyid / Banu Hashim (Block Zakat)', 'سادات / بنو ہاشم (زکوٰۃ ممنوع)'))}</span></label>`)
      : '';
    const fields = [
      inputField('enrNameEn', 'fullNameEn', esc(bi('Full Name (EN) *', 'پورا نام (انگریزی) *')), 'required minlength="2" placeholder="Muhammad Talha"'),
      inputField('enrNameUr', 'fullNameUr', esc(bi('Full Name (Urdu)', 'نام (اردو)')), 'dir="rtl" placeholder="محمد طلحہ"', { inputCls: 'input urdu' }),
      inputField('enrDob', 'dob', esc(bi('Date of Birth *', 'تاریخِ پیدائش *')), 'required value="2014-05-01"', { type: 'date', inputCls: 'input ltr-keep' }),
      selectField('enrTrack', 'programTrack', esc(bi('Track *', 'شعبہ *')), trackOpts),
      numField('enrNios', 'niosClass', esc(bi('N.I.O.S. Class (1-10)', 'این آئی او ایس کلاس (1-10)')), 'min="1" max="10" value="6"'),
      selectField('enrRoom', 'roomCode', esc(bi('Room Code (Darul Iqamah)', 'کمرہ کوڈ (دارالاقامہ)')), roomOpts),
      inputField('enrWali', 'waliName', esc(bi('Wali / Father Name', 'والد / ولی کا نام')), ''),
      inputField('enrWa', 'waliWhatsapp', esc(bi('Wali WhatsApp (+91...)', 'والد واٹس ایپ (+91...)')), 'placeholder="+919845001122"', { type: 'tel', inputCls: 'input ltr-keep' }),
      inputField('enrAllergy', 'allergyNotes', esc(bi('Allergy Notes', 'الرجی تفصیل')), 'value="None"'),
      sayyidField,
      submitBar(esc(bi('Enroll Student & Assign Hostel Bed', 'طالب علم داخل کریں')), 'btn-emerald')
    ].join('');
    return cardBox(
      esc(bi('Enroll New Residential Student (Direct + Hostel Bed)', 'نئے اقامتی طالب علم کا براہِ راست داخلہ')),
      actionBtn('data-adm-action="toggle-add-student"', esc(bi('Close', 'بند کریں')), 'btn-outline btn-sm'),
      `<form id="admEnrollStudentForm" class="form-grid">${fields}</form>`,
      { style: 'border:2px solid var(--emerald);background:var(--emerald-soft);' }
    );
  }

  function renderAdmissionRow(w, editingId, canEdit, h) {
    const { esc, bi, trackBadge } = h;
    const isEnrolled = w.stage_status === 'enrolled';
    const wid = esc(w.id);
    const stageOpts = optHtml(h, ADMISSION_STAGES.map((st) => ({ val: st.val, label: bi(st.en, st.ur) })), w.stage_status);
    const cancelBtn = actionBtn('data-adm-action="cancel-stage-edit"', esc(bi('Cancel', 'منسوخ')), 'btn-outline btn-sm');
    const stageEditor = editingId === w.id && canEdit && !isEnrolled
      ? `<tr><td colspan="6" style="background:var(--gold-soft);padding:12px;"><form class="form-grid adm-stage-form" data-admission-id="${wid}">${[
          selectField(`stgSel_${wid}`, 'stageStatus', esc(bi('Pipeline Stage', 'داخلہ مرحلہ')), stageOpts),
          numField(`stgScore_${wid}`, 'entranceScore', esc(bi('Entrance Score (0-100)', 'امتحانی نمبر (0-100)')), `min="0" max="100" value="${esc(w.entrance_score != null ? w.entrance_score : '')}"`),
          inputField(`stgNote_${wid}`, 'notes', esc(bi('Interview / Pipeline Notes', 'انٹرویو / نوٹس')), `maxlength="400" value="${esc(w.notes || '')}"`, { full: true }),
          `<div class="form-actions field-full"><button type="submit" class="btn btn-emerald btn-sm">${esc(bi('Save Stage Update', 'مرحلہ محفوظ کریں'))}</button>${cancelBtn}</div>`
        ].join('')}</form></td></tr>`
      : '';
    const stageCls = isEnrolled ? 'badge-em' : (w.stage_status === 'declined' ? 'badge-red' : 'badge-gold');
    const scoreLine = w.entrance_score != null ? `<div class="help-text">${esc(`${bi('Score: ', 'نمبر: ')}${w.entrance_score}/100`)}</div>` : '';
    const actCell = canEdit && !isEnrolled
      ? `<div class="row">${actionBtn(`style="min-height:44px;" data-adm-action="edit-admission-stage" data-admission-id="${wid}"`, esc(bi('Stage / Score', 'مرحلہ / نمبر')), 'btn-outline btn-sm')}${actionBtn(`style="min-height:44px;" data-adm-action="approve-admission" data-admission-id="${wid}"`, esc(bi('Enroll', 'داخلہ منظور')), 'btn-emerald btn-sm')}</div>`
      : `<span class="help-text">${esc(isEnrolled ? bi('Enrolled', 'داخل شدہ') : bi('View Only', 'صرف مشاہدہ'))}</span>`;
    return `<tr><td><strong>${esc(w.applicant_name_en)}</strong>${urSub(esc, w.applicant_name_ur, 14)}</td><td>${trackBadge(w.program_track)}<br /><span class="help-text">NIOS ${esc(w.nios_target_class)}</span></td><td>${esc(w.wali_name)}${w.wali_whatsapp_e164 ? `<div class="help-text ltr-keep">${esc(w.wali_whatsapp_e164)}</div>` : ''}</td><td>${badge(esc(w.stage_status), stageCls)}${scoreLine}</td><td style="max-width:220px;font-size:12.5px;">${esc(w.notes || '-')}</td><td>${actCell}</td></tr>${stageEditor}`;
  }

  function renderStudentRow(s, canSeeSayyid, h) {
    const { esc, bi, trackBadge } = h;
    const hasAllergy = s.allergy_notes && String(s.allergy_notes).trim().toLowerCase() !== 'none';
    const sayyidBadge = canSeeSayyid && Number(s.is_sayyid_hashimi) === 1
      ? badge(esc(bi('Sayyid / Banu Hashim (No Zakat)', 'سادات / بنو ہاشم (زکوٰۃ ممنوع)')), 'badge-red', 'style="margin-top:3px;"')
      : '';
    const paraText = bi(`Para ${s.current_para} (${s.memorized_paras || 0} done)`, `پارہ ${s.current_para} (${s.memorized_paras || 0} مکمل)`);
    const roomText = s.room_code ? `${s.room_code} / ${s.bed_code || ''}` : '-';
    const allergyHtml = hasAllergy ? badge(esc(s.allergy_notes), 'badge-red') : `<span class="help-text">${esc(bi('None', 'کوئی نہیں'))}</span>`;
    const aria = esc(bi(`Open 360 profile for ${s.full_name_en}`, `360 پروفائل کھولیں ${s.full_name_en}`));
    return `<tr><td class="ltr-keep"><code>${esc(s.gr_number)}</code></td><td><strong>${esc(s.full_name_en)}</strong>${urSub(esc, s.full_name_ur, 14.5)}${sayyidBadge}</td><td>${trackBadge(s.program_track)}</td><td>${esc(bi(`Class ${s.nios_class}`, `کلاس ${s.nios_class}`))}</td><td>${esc(paraText)}<br /><span class="help-text">${esc(s.current_surah || '-')}</span></td><td class="ltr-keep"><code>${esc(s.nfc_qr_uid || '-')}</code><br /><span class="help-text">${esc(roomText)}</span></td><td>${allergyHtml}</td><td>${actionBtn(`style="min-height:44px;" data-adm-action="open-student-360" data-student-id="${esc(s.id)}" aria-label="${aria}"`, esc(bi('360 Profile', '360 پروفائل')), 'btn-outline btn-sm')}</td></tr>`;
  }

  function renderStudentsSubtab(ctx) {
    const { user, state, h } = ctx;
    const { esc, bi, isAdminStrict, isLeadershipFinance } = h;
    const data = state.studentsData;
    const f = state.studentsFilter;
    const counts = (data && data.counts) || { active: 34, hifz: 14, nazirah_qaida: 13, tajweed: 7, alumni: 5 };
    const students = (data && data.students) || [];
    const waitlist = (data && data.admissionsWaitlist) || [];
    const canEdit = isAdminStrict(user);
    const selectedStu = students.find((s) => s.id === state.selectedStudentId) || (state.allActiveStudents || []).find((s) => s.id === state.selectedStudentId) || null;

    const filterBtns = [
      ['active', 'all', bi(`All Active (${counts.active})`, `تمام فعال (${counts.active})`)],
      ['active', 'hifz', bi(`Hifz (${counts.hifz})`, `حفظ (${counts.hifz})`)],
      ['active', 'nazirah_qaida', bi(`Nazirah / Qaida (${counts.nazirah_qaida})`, `ناظرہ / قاعدہ (${counts.nazirah_qaida})`)],
      ['active', 'tajweed', bi(`Tajweed (${counts.tajweed})`, `تجوید (${counts.tajweed})`)],
      ['alumni', 'all', bi(`Alumni (${counts.alumni} / ~50)`, `فضلاء (${counts.alumni})`)]
    ].map(([st, trk, lbl]) => actionBtn(`data-adm-action="filter-students" data-status="${st}" data-track="${trk}"`, esc(lbl), f.status === st && f.track === trk ? 'btn-emerald btn-sm' : 'btn-outline btn-sm')).join('');

    const headActions = canEdit
      ? `<div class="row">${btnRow([
          ['data-adm-action="export-csv" data-dataset="students"', esc(bi('Students CSV', 'طلبہ CSV')), 'btn-outline btn-sm'],
          ['data-adm-action="export-csv" data-dataset="attendance"', esc(bi('Attendance CSV', 'حاضری CSV')), 'btn-outline btn-sm'],
          ['data-adm-action="toggle-add-student"', esc(state.showAddStudent ? bi('Hide Add Form', 'فارم بند کریں') : bi('+ Add Student', '+ نیا طالب علم')), 'btn-emerald btn-sm']
        ])}</div>`
      : '';
    const filterRow = `<div class="row-between" style="margin-bottom:14px;"><div class="row">${filterBtns}</div><form id="admStudentSearchForm" class="row"><label for="admStudentSearchInput" class="sr-only">${esc(bi('Search students', 'طلبہ تلاش کریں'))}</label><input type="search" id="admStudentSearchInput" name="q" class="input" style="min-width:210px;min-height:44px;" value="${esc(f.q)}" placeholder="${esc(bi('Search GR, Name, Surah, Room...', 'جی آر، نام، سورۃ یا کمرہ تلاش کریں...'))}" /><button type="submit" class="btn btn-outline btn-sm" style="min-height:44px;">${esc(bi('Search', 'تلاش'))}</button></form></div>`;
    const stuRows = students.map((s) => renderStudentRow(s, isLeadershipFinance(user), h)).join('');
    const rosterCard = cardBox(
      esc(bi('Residential Students (34 Active) & Alumni Archive', 'اقامتی طلبہ (34 فعال) اور فضلاء آرکائیو')),
      headActions,
      filterRow + renderAddStudentForm(ctx) + buildStudent360DrawerHtml(ctx, selectedStu) + dataTable([esc(bi('GR No.', 'جی آر')), esc(bi('Student (EN / UR)', 'طالب علم')), esc(bi('Track', 'شعبہ')), esc(bi('N.I.O.S.', 'کلاس')), esc(bi('Para / Surah', 'پارہ / سورۃ')), esc(bi('QR / Room', 'کوڈ / کمرہ')), esc(bi('Allergy', 'الرجی')), esc(bi('Detail', 'تفصیل'))], stuRows, 8, esc(data ? bi('No students match this filter.', 'اس فلٹر میں کوئی طالب علم نہیں ملا۔') : bi('Loading student roster...', 'طلبہ کی فہرست لوڈ ہو رہی ہے...'))),
      { tag: 'h2', subHtml: esc(bi('Click 360 Profile on any student to edit Track, N.I.O.S., Ustad, Allergy or print A4 Progress Card.', 'شعبہ، این آئی او ایس، استاد، الرجی یا A4 کارڈ کے لیے کسی بھی طالب علم کا 360 پروفائل کھولیں۔')) }
    );
    const pipeRows = waitlist.map((w) => renderAdmissionRow(w, state.editingAdmissionId, canEdit, h)).join('');
    const pipeCard = cardBox(
      esc(bi('10 Shawwal Admissions Stage Pipeline & Enrollment', '10 شوال داخلہ پائپ لائن اور منظوری')),
      badge(esc(waitlist.length), 'badge-gold'),
      dataTable([esc(bi('Applicant', 'امیدوار')), esc(bi('Track / NIOS', 'شعبہ / کلاس')), esc(bi('Father / Wali', 'والد / ولی')), esc(bi('Stage / Score', 'مرحلہ / نمبر')), esc(bi('Notes', 'نوٹس')), esc(bi('Pipeline Actions', 'کارروائی'))], pipeRows, 6, esc(bi('No admissions applications in waitlist.', 'ویٹ لسٹ میں کوئی داخلہ درخواست موجود نہیں۔'))),
      { tag: 'h2' }
    );
    return rosterCard + pipeCard;
  }

  /* ------------------ TAB 3: HANAFI ZAKAT FIREWALL, TREASURY & NEEDS MANAGER ------------------ */

  function renderNeedsManagerCard(ctx) {
    const { state, h } = ctx;
    const { esc, bi, fmtRupees } = h;
    const needs = (state.zakatData && state.zakatData.needsBoard) || [];
    const catOpts = optHtml(h, [
      { val: 'equipment', label: bi('Equipment (Lillah / Waqf Only)', 'سامان (صرف للہ / وقف)') },
      { val: 'library', label: bi('Kutub Khana Library (Lillah Only)', 'کتب خانہ (صرف للہ)') },
      { val: 'matbakh', label: bi('Communal Matbakh (Lillah Only)', 'عمومی مطبخ (صرف للہ)') },
      { val: 'student_welfare', label: bi('Mustahiq Student Welfare (Zakat Eligible)', 'مستحق طلبہ فلاح (زکوٰۃ جائز)') },
      { val: 'phase2_labs', label: bi('Phase 2 Labs (Waqf / Lillah)', 'فیز 2 لیبز (وقف / للہ)') }
    ]);
    const fundOpts = optHtml(h, [
      { val: 'lillah_only', label: bi('Lillah Only (Bank B)', 'صرف للہ (بینک B)') },
      { val: 'zakat_or_lillah', label: bi('Zakat or Lillah (Student Welfare Only)', 'زکوٰۃ یا للہ (صرف مستحق طلبہ)') },
      { val: 'waqf_only', label: bi('Waqf Only (Bank C)', 'صرف وقف (بینک C)') }
    ]);
    const addForm = state.showAddNeed
      ? `<form id="admAddNeedForm" class="form-grid" style="padding:14px;background:var(--surface-alt);border:1px solid var(--line);border-radius:12px;margin-bottom:14px;">${[
          inputField('ndTitleEn', 'titleEn', esc(bi('Need Title (English) *', 'ضرورت کا عنوان (انگریزی) *')), 'required minlength="3" placeholder="e.g. Solar Inverter Batteries"'),
          inputField('ndTitleUr', 'titleUr', esc(bi('Need Title (Urdu)', 'عنوان (اردو)')), 'dir="rtl" placeholder="سولر انورٹر بیٹریاں"', { inputCls: 'input urdu' }),
          selectField('ndCat', 'category', esc(bi('Category *', 'زمرہ *')), catOpts),
          selectField('ndFund', 'allowedFundHead', esc(bi('Allowed Shariah Fund Head *', 'مجاز شرعی فنڈ مد *')), fundOpts),
          numField('ndTarget', 'targetInr', esc(bi('Target Amount (INR) *', 'ہدف رقم (روپے) *')), 'required min="100" value="25000"'),
          inputField('ndDesc', 'descriptionEn', esc(bi('Description (EN)', 'تفصیل')), 'maxlength="300" placeholder="Short transparent description"'),
          submitBar(esc(bi('Publish Need Item (Hanafi Guarded)', 'ضرورت شائع کریں')))
        ].join('')}</form>`
      : '';

    const rows = needs.map((n) => {
      const stCls = n.status === 'fulfilled' ? 'badge-em' : (n.status === 'paused' ? 'badge-red' : 'badge-gold');
      const nid = esc(n.id);
      const btns = [
        n.status !== 'open' ? actionBtn(`style="min-height:44px;" data-adm-action="need-status" data-need-id="${nid}" data-next-status="open"`, esc(bi('Reopen', 'دوبارہ کھولیں')), 'btn-outline btn-sm') : '',
        n.status === 'open' ? actionBtn(`style="min-height:44px;" data-adm-action="need-status" data-need-id="${nid}" data-next-status="paused"`, esc(bi('Pause', 'روکیں')), 'btn-outline btn-sm') : '',
        n.status !== 'fulfilled' ? actionBtn(`style="min-height:44px;" data-adm-action="need-status" data-need-id="${nid}" data-next-status="fulfilled"`, esc(bi('Mark Fulfilled', 'مکمل نشان')), 'btn-emerald btn-sm') : ''
      ].join('');
      return `<tr><td><strong>${esc(n.title_en)}</strong>${urSub(esc, n.title_ur, 13.5)}</td><td>${badge(esc(n.category))}<div class="help-text">${esc(n.allowed_fund_head)}</div></td><td class="num"><strong>${esc(fmtRupees(n.fulfilledInr))}</strong> / ${esc(fmtRupees(n.targetInr))} (${esc(n.progressPct || 0)}%)</td><td>${badge(esc(n.status), stCls)}</td><td><div class="row">${btns}</div></td></tr>`;
    }).join('');
    return cardBox(
      esc(bi('Campus Needs Board Manager (Hanafi Fund Guard)', 'کیمپس ضروریات بورڈ منیجر (حنفی شرعی محافظ)')),
      actionBtn('data-adm-action="toggle-add-need"', esc(state.showAddNeed ? bi('Close Form', 'بند کریں') : bi('+ Add Need Item', '+ نئی ضرورت')), 'btn-emerald btn-sm'),
      addForm + dataTable([esc(bi('Need Item', 'ضرورت')), esc(bi('Category / Fund', 'زمرہ / فنڈ')), [esc(bi('Progress', 'پیشرفت')), 'num'], esc(bi('Status', 'حیثیت')), esc(bi('Controls', 'کنٹرول'))], rows, 5, esc(bi('No campus needs configured.', 'کوئی ضرورت درج نہیں ہے۔'))),
      { subHtml: esc(bi('Add transparent needs or pause/reopen/fulfill live board items.', 'شفاف ضروریات شامل کریں یا ان کی حیثیت تبدیل کریں۔')) }
    );
  }

  function buildZakatVerdictHtml(v, h) {
    if (!v) return '';
    const { esc, bi } = h;
    const urPart = v.reasonUr ? `<div class="urdu" lang="ur" style="margin-top:5px;font-weight:400;">${esc(v.reasonUr)}</div>` : '';
    const recTxt = `${bi('Recommended Route: ', 'تجویز کردہ کھاتہ: ')}${v.recommendedBucket || ''}`;
    const recPart = v.recommendedBucket ? `<div style="margin-top:6px;">${badge(esc(recTxt), 'badge-gold')}</div>` : '';
    const inner = `<div><div style="font-size:15px;font-weight:800;margin-bottom:4px;">${esc(v.title)}</div><div>${esc(v.reasonEn)}</div>${urPart}${recPart}</div>`;
    return shariahBanner(v.allowed ? 'allow' : 'block', inner, v.allowed ? 'status' : 'alert');
  }

  function renderZakatFirewallCard(ctx, students) {
    const { user, state, h } = ctx;
    const { esc, bi, isLeadershipFinance } = h;
    const zf = state.zakatForm;
    const verdictHtml = buildZakatVerdictHtml(state.zakatVerdict, h);
    const stuOpts = optHtml(h, students.map((s) => ({ val: s.id, label: `${s.gr_number} - ${s.full_name_en}${Number(s.is_sayyid_hashimi) === 1 ? ' [SAYYID - BLOCKED]' : ' [Eligible]'}` })), zf.beneficiaryStudentId);
    const catOpts = optHtml(h, [
      { val: 'mustahiq_student_welfare', label: 'mustahiq_student_welfare' },
      { val: 'salary', label: 'salary (BLOCKED)' },
      { val: 'construction', label: 'construction (BLOCKED)' },
      { val: 'projector', label: 'projector (BLOCKED)' },
      { val: 'electricity', label: 'electricity (BLOCKED)' }
    ], zf.expenseCategory);
    const exportsRow = `<div class="row">${btnRow([
      ['data-adm-action="export-csv" data-dataset="zakat"', esc(bi('Zakat Ledger CSV', 'زکوٰۃ کھاتہ CSV'))],
      ['data-adm-action="export-csv" data-dataset="lillah"', esc(bi('Lillah/Waqf CSV', 'للہ/وقف CSV'))]
    ])}</div>`;
    const presetsRow = `<div class="row" style="margin-bottom:14px;"><span class="help-text">${esc(bi('Firewall Test Presets:', 'فائر وال ٹیسٹ نمونے:'))}</span>${btnRow([
      ['data-adm-action="zakat-preset" data-preset="sayyid"', esc(bi('Test Sayyid Block', 'سادات بلاک ٹیسٹ'))],
      ['data-adm-action="zakat-preset" data-preset="salary"', esc(bi('Test Salary Block', 'تنخواہ بلاک ٹیسٹ'))],
      ['data-adm-action="zakat-preset" data-preset="valid"', esc(bi('Valid Tamleek Preset', 'درست تملیک نمونہ'))]
    ])}</div>`;
    const dryBtn = actionBtn('data-adm-action="zakat-dry-run"', esc(bi('Dry-Run Shariah Check', 'شرعی چیک (ڈرائی رن)')), 'btn-gold');
    const formHtml = `<form id="admZakatForm" class="form-grid">${[
      selectField('zkStudent', 'beneficiaryStudentId', esc(bi('Beneficiary Student *', 'مستحق طالب علم *')), stuOpts),
      selectField('zkCategory', 'expenseCategory', esc(bi('Expense Category *', 'خرچ کی مد *')), catOpts),
      numField('zkAmount', 'amountInr', esc(bi('Amount (INR) *', 'رقم (روپے) *')), `min="1" required value="${esc(zf.amountInr)}"`),
      inputField('zkDeed', 'deedNo', esc(bi('Tamleek Deed No.', 'تملیک سند نمبر')), `value="${esc(zf.deedNo)}"`, { inputCls: 'input ltr-keep' }),
      inputField('zkUrl', 'tamleekSignedUrl', esc(bi('Signed Tamleek Ownership Proof URL', 'دستخط شدہ تملیک ثبوت لنک')), `value="${esc(zf.tamleekSignedUrl)}"`, { full: true, inputCls: 'input ltr-keep' }),
      inputField('zkNotes', 'notes', esc(bi('Shariah Approval Notes', 'شرعی منظوری نوٹس')), `value="${esc(zf.notes)}"`, { full: true }),
      submitBar(esc(bi('Commit Zakat Disbursement', 'زکوٰۃ ادائیگی محفوظ کریں')), 'btn-emerald', dryBtn, !isLeadershipFinance(user))
    ].join('')}</form>`;
    return cardBox(
      esc(bi('LIVE Hanafi Zakat Tamleek Firewall & Treasury Exports', 'لائیو حنفی زکوٰۃ تملیک فائر وال اور CSV ایکسپورٹ')),
      exportsRow, presetsRow + verdictHtml + formHtml,
      { tag: 'h2', style: 'border:2px solid var(--emerald);', subHtml: esc(bi('Immutable SQLite triggers block Sayyid/Banu Hashim, salaries, construction, projector, electricity, and missing Tamleek deeds.', 'SQLite ٹرگرز سادات، تنخواہ، تعمیر، بجلی اور بغیر تملیک ادائیگی کو روک دیتے ہیں۔')) }
    );
  }

  function renderSafeerCard(state, safeer, h) {
    const { esc, bi, fmtMinor } = h;
    const fundOpts = optHtml(h, [
      { val: 'lillah', label: bi('Lillah (Bank B)', 'للہ (بینک B)') },
      { val: 'zakat', label: bi('Zakat (Bank A)', 'زکوٰۃ (بینک A)') },
      { val: 'sadaqah_fitr', label: bi('Sadaqah al-Fitr (Bank A)', 'صدقہ فطر (بینک A)') },
      { val: 'needs_board_item', label: bi('Needs Board Item (Bank B)', 'ضروریات بورڈ (بینک B)') }
    ]);
    const banner = state.officeReceiptResult
      ? shariahBanner('allow', `<div>${esc(bi('Issued receipt ', 'رسید جاری: '))}<strong>${esc(state.officeReceiptResult.receiptNo)}</strong></div>`)
      : '';
    const formHtml = `<form id="admSafeerForm" class="form-grid" style="margin-bottom:14px;">${[
      inputField('sfDonor', 'donorName', esc(bi('Donor / Well-Wisher Name *', 'معاون کا نام *')), 'required placeholder="Janab Tariq Ahmed"'),
      inputField('sfPhone', 'donorPhoneE164', esc(bi('WhatsApp Phone (+91...)', 'واٹس ایپ فون (+91...)')), 'placeholder="+919845112233"', { type: 'tel', inputCls: 'input ltr-keep' }),
      selectField('sfFund', 'fundType', esc(bi('Fund Type', 'فنڈ قسم')), fundOpts),
      numField('sfAmount', 'amountInr', esc(bi('Amount (INR) *', 'رقم (روپے) *')), 'required min="1" placeholder="2500"'),
      submitBar(esc(bi('Issue Office Receipt + SHA-256 QR', 'دفتر رسید جاری کریں')))
    ].join('')}</form>`;
    const rows = safeer.map((c) => {
      const done = c.deposited_status === 'verified_at_treasury';
      const actCell = done
        ? `<span class="help-text">${esc(c.verified_by_name_en || bi('Verified', 'مصدقہ'))}</span>`
        : actionBtn(`style="min-height:44px;" data-adm-action="verify-safeer" data-collection-id="${esc(c.id)}"`, esc(bi('Verify Deposit', 'تصدیق')), 'btn-emerald btn-sm');
      return `<tr><td class="ltr-keep"><code>${esc(c.receipt_no)}</code></td><td><strong>${esc(c.donor_name)}</strong><br /><span class="help-text ltr-keep">${esc(c.donor_phone_e164)}</span></td><td>${badge(esc(c.fund_type), 'badge-gold')}</td><td class="num"><strong>${esc(fmtMinor(c.amount_minor))}</strong></td><td>${badge(esc(c.deposited_status), done ? 'badge-em' : 'badge-gold')}</td><td>${actCell}</td></tr>`;
    }).join('');
    return cardBox(
      esc(bi('Voluntary Office / Safeer Receipts & Treasury Verification', 'دفتر / سفیر رسیدیں اور خزانہ تصدیق')), '',
      banner + formHtml + dataTable([esc(bi('Receipt', 'رسید')), esc(bi('Donor', 'معاون')), esc(bi('Fund', 'مد')), [esc(bi('Amount', 'رقم')), 'num'], esc(bi('Status', 'حیثیت')), esc(bi('Action', 'عمل'))], rows, 6, esc(bi('No office/Safeer receipts recorded.', 'کوئی دفتر / سفیر رسید درج نہیں۔')))
    );
  }

  function renderZakatSubtab(ctx) {
    const { state, h } = ctx;
    const { esc, bi, fmtMinor } = h;
    if (state.zakatError) return shariahBanner('block', `<div><strong>${esc(bi('Access Notice:', 'اطلاع:'))}</strong> ${esc(state.zakatError)}</div>`, 'alert');
    const z = state.zakatData;
    if (!z) return `<div class="card loading-state">${esc(bi('Loading Hanafi Zakat Firewall & Segregated Treasury...', 'حنفی زکوٰۃ فائر وال اور خزانہ لوڈ ہو رہا ہے...'))}</div>`;

    const bal = z.balances || {};
    const zRows = (z.zakatLedger || []).map((r) => `<tr><td class="ltr-keep"><code>${esc(r.receipt_no || r.deed_no || r.id)}</code></td><td>${badge(esc(r.entry_direction), r.entry_direction === 'tamleek_disbursement' ? 'badge-gold' : 'badge-em')}</td><td>${esc(r.student_name_en || r.donor_label || '-')}</td><td>${esc(r.expense_category)}</td><td class="num"><strong>${esc(fmtMinor(r.amount_minor))}</strong></td><td class="ltr-keep" style="font-size:12px;">${esc(r.deed_no || '-')}</td></tr>`).join('');
    const lRows = (z.lillahLedger || []).map((r) => `<tr><td class="ltr-keep"><code>${esc(r.receipt_no)}</code></td><td>${badge(esc(r.bank_bucket), r.bank_bucket === 'BANK_C_WAQF' ? 'badge-blue' : 'badge-gold')}</td><td>${esc(r.fund_bucket)}</td><td>${esc(r.donor_name)}</td><td class="num"><strong>${esc(fmtMinor(r.amount_minor))}</strong></td></tr>`).join('');
    const kpiRow = `<div class="kpi-grid">${[
      kpiBox(esc(bi('Bank A - Zakat Pool Balance', 'بینک A - زکوٰۃ بیلنس')), esc(fmtMinor(bal.zakatBalanceMinor)), esc(bi(`In: ${fmtMinor(bal.zakatReceiptsMinor)} | Out: ${fmtMinor(bal.zakatDisbursedMinor)}`, `آمد: ${fmtMinor(bal.zakatReceiptsMinor)} | خرچ: ${fmtMinor(bal.zakatDisbursedMinor)}`))),
      kpiBox(esc(bi('Bank B - Lillah & Matbakh', 'بینک B - للہ اور مطبخ')), esc(fmtMinor(bal.lillahMinor)), esc(bi('Utilities, teachers, 3 meals, fruit, equipment', 'بجلی، اساتذہ، طعام، پھل اور سامان')), 'gold'),
      kpiBox(esc(bi('Bank C - Waqf Endowment', 'بینک C - وقف اثاثہ')), esc(fmtMinor(bal.waqfMinor)), esc(bi('Permanent facilities & Phase 2 labs', 'مستقل عمارت اور فیز 2 لیبز')), 'blue')
    ].join('')}</div>`;
    const ledgers = `<div class="grid-2">${cardBox(esc(bi('Bank A Zakat Ledger (Immutable)', 'بینک A زکوٰۃ کھاتہ')), badge(esc(bi('Append-Only', 'ناقابلِ تبدیلی')), 'badge-em'), dataTable([esc(bi('Ref', 'حوالہ')), esc(bi('Type', 'نوعیت')), esc(bi('Party', 'نام')), esc(bi('Category', 'مد')), [esc(bi('Amount', 'رقم')), 'num'], esc(bi('Deed', 'سند'))], zRows, 6, esc(bi('No Bank A Zakat ledger entries yet.', 'بینک A زکوٰۃ کھاتے میں کوئی اندراج نہیں۔'))))}${cardBox(esc(bi('Bank B (Lillah) & Bank C (Waqf)', 'بینک B (للہ) اور C (وقف)')), badge(esc(bi('Segregated', 'الگ کھاتہ')), 'badge-gold'), dataTable([esc(bi('Receipt', 'رسید')), esc(bi('Bank', 'بینک')), esc(bi('Bucket', 'مد')), esc(bi('Donor', 'معاون')), [esc(bi('Amount', 'رقم')), 'num']], lRows, 5, esc(bi('No Bank B/C ledger entries yet.', 'بینک B / C کھاتے میں کوئی اندراج نہیں۔'))))}</div>`;
    return kpiRow + renderZakatFirewallCard(ctx, z.students || []) + renderNeedsManagerCard(ctx) + renderSafeerCard(state, z.safeerCollections || [], h) + ledgers;
  }

  /* ------------------ TAB 4: DARUL IQAMAH, MATBAKH, MEDICAL & WATCHMAN GATE ------------------ */

  function renderWatchmanAlertsBanner(ctx) {
    const { state, h } = ctx;
    const { esc, bi } = h;
    const hd = state.hostelData || {};
    const alerts = (hd.gateAlerts || []).filter((a) => !a.resolved_at);
    const otpRooms = (hd.rooms || []).filter((r) => Boolean(r.hasActiveOtp));
    if (alerts.length === 0 && otpRooms.length === 0) return '';
    const items = alerts.slice(0, 4).map((a) => {
      const loadBtn = a.student_id ? actionBtn(`style="min-height:44px;" data-adm-action="select-gate-student" data-student-id="${esc(a.student_id)}"`, esc(bi('Load in Gate Form', 'گیٹ فارم میں کھولیں')), 'btn-outline btn-sm') : '';
      return `<div class="row-between" style="padding:6px 0;border-bottom:1px dashed var(--gold-border);"><div>${badge(esc(a.alert_category), a.alert_category === 'parent_at_gate' ? 'badge-red' : 'badge-gold')} <strong>${esc(a.student_name_en || '')}</strong> ${esc(a.action_note)}</div>${loadBtn}</div>`;
    }).join('');
    const otpChips = otpRooms.map((r) => actionBtn(`style="min-height:44px;" data-adm-action="select-gate-student" data-student-id="${esc(r.student_id)}"`, esc(`${r.full_name_en} (${r.room_code}) - ${bi('OTP Active', 'او ٹی پی فعال')}`), 'btn-gold btn-sm')).join('');
    const title = esc(bi(`LIVE WATCHMAN & CARETAKER GATE ALERTS (${alerts.length + otpRooms.length})`, 'لائیو چوکیدار اور دارالاقامہ گیٹ الرٹس'));
    return shariahBanner('block', `<div style="font-size:15px;font-weight:800;">${title}</div>${items}${otpChips ? `<div class="row">${otpChips}</div>` : ''}`, 'status', 'flex-direction:column;gap:8px;margin-bottom:14px;');
  }

  function renderBedItem(b, h) {
    const { esc, bi, presenceBadge, beddingBadge } = h;
    const sid = esc(b.student_id);
    const otpTag = b.hasActiveOtp ? ` ${badge(esc(bi('OTP Pending', 'او ٹی پی فعال')), 'badge-gold')}` : '';
    const bedBtns = [
      ['clean_issued', bi('Clean', 'صاف'), bi(`Mark ${b.full_name_en} bedding Clean`, `${b.full_name_en} کا بستر صاف نشان لگائیں`)],
      ['laundry_in_progress', bi('Laundry', 'دھلائی'), bi(`Mark ${b.full_name_en} bedding Laundry`, `${b.full_name_en} کا بستر دھلائی میں`)],
      ['needs_wash', bi('Wash', 'دھلنا ہے'), bi(`Mark ${b.full_name_en} bedding Needs Wash`, `${b.full_name_en} کا بستر دھلائی درکار`)]
    ].map(([st, lbl, aria]) => actionBtn(`style="min-height:44px;min-width:44px;" data-adm-action="set-bedding" data-student-id="${sid}" data-bedding="${st}" aria-label="${esc(aria)}"`, esc(lbl), 'btn-outline btn-sm')).join('');
    return `<div style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-alt);"><div class="row-between"><div><strong>${esc(b.bed_code)}</strong> - ${esc(b.full_name_en)}${otpTag}</div>${presenceBadge(b.presence_state)}</div><div class="row-between" style="margin-top:8px;"><div>${beddingBadge(b.bedding_status)}</div><div class="row">${bedBtns}</div></div></div>`;
  }

  function renderHostelRoomsGrid(rooms, h) {
    const { esc, bi } = h;
    const grouped = {};
    rooms.forEach((r) => {
      const code = r.room_code || 'R01';
      if (!grouped[code]) grouped[code] = [];
      grouped[code].push(r);
    });
    const codes = Object.keys(grouped).sort();
    if (codes.length === 0) return `<div class="card empty-state">${esc(bi('No hostel beds configured.', 'کوئی کمرہ یا بستر درج نہیں۔'))}</div>`;
    const cards = codes.map((code) => {
      const beds = grouped[code];
      const countLbl = `${beds.length} ${bi('Beds', 'بستر')}`;
      return cardBox(esc(bi(`Room ${code}`, `کمرہ ${code}`)), badge(esc(countLbl), 'badge-em'), `<div class="stack">${beds.map((b) => renderBedItem(b, h)).join('')}</div>`, { style: 'margin-bottom:0;', headStyle: 'margin-bottom:10px;' });
    }).join('');
    return `<div class="grid-2">${cards}</div>`;
  }

  function renderGateAndMatbakhGrid(state, rooms, mat, h) {
    const { esc, bi } = h;
    const gf = state.gateForm;
    const gateOpts = optHtml(h, rooms.map((r) => ({ val: r.student_id, label: `${r.gr_number} - ${r.full_name_en} (${r.room_code})${r.hasActiveOtp ? ' [ACTIVE OTP]' : ''}` })), gf.studentId);
    const gateBanner = state.gateFeedback ? shariahBanner(state.gateFeedback.ok ? 'allow' : 'block', `<div>${esc(state.gateFeedback.message)}</div>`) : '';
    const retBtn = actionBtn('data-adm-action="gate-mark-returned"', esc(bi('Mark Safely Returned', 'بحفاظت واپسی درج')), 'btn-gold');
    const gateForm = `<form id="admGateOtpForm" class="form-grid">${[
      selectField('gtStudent', 'studentId', esc(bi('Select Student (Active OTP students are marked)', 'طالب علم منتخب کریں (فعال او ٹی پی نمایاں ہیں)')), gateOpts, { full: true }),
      inputField('gtOtp', 'otpCode', esc(bi('6-Digit Parent Gate OTP', 'والدین کا 6 ہندسوں کا گیٹ او ٹی پی')), `maxlength="10" value="${esc(gf.otpCode)}" placeholder="${esc(bi('Enter OTP shown by Wali', 'ولی کا بتایا او ٹی پی درج کریں'))}"`, { inputCls: 'input ltr-keep' }),
      inputField('gtCctv', 'cctvCamRef', esc(bi('CCTV Camera Ref', 'سی سی ٹی وی کیمرہ')), `value="${esc(gf.cctvCamRef)}"`, { inputCls: 'input ltr-keep' }),
      `<div class="form-actions field-full"><button type="submit" class="btn btn-emerald">${esc(bi('Verify Departure OTP', 'روانگی او ٹی پی تصدیق'))}</button>${retBtn}</div>`
    ].join('')}</form>`;

    const slotOpts = optHtml(h, [{ val: 'breakfast', label: bi('Breakfast', 'ناشتہ') }, { val: 'lunch', label: bi('Lunch', 'دوپہر') }, { val: 'evening_fruit', label: bi('Evening Fruit', 'شام کے پھل') }, { val: 'dinner', label: bi('Dinner', 'رات کا کھانا') }, { val: 'weekly_biryani', label: bi('Weekly Biryani', 'ہفتہ وار بریانی') }, { val: 'all_3_meals_and_fruit', label: bi('All 3 Meals + Fruit', 'تینوں وقت + پھل') }]);
    const kindOpts = optHtml(h, [{ val: 'daily_3meals_fruit_issue', label: bi('Daily Meal / Fruit Issue', 'روزانہ طعام / پھل') }, { val: 'weekly_biryani_issue', label: bi('Weekly Biryani Issue', 'ہفتہ وار بریانی') }, { val: 'purchase_in', label: bi('Ration Purchase In', 'راشن خریداری') }]);
    const hcLine = `${mat.liveStudentsToFeed || 0} ${bi('Students + ', 'طلبہ + ')}${mat.staffGuestCount || 8} ${bi('Staff = ', 'اساتذہ = ')}${mat.totalPlates || 0} ${bi('Plates', 'پلیٹیں')}`;
    const matForm = `<div class="no-student-banner" style="margin-bottom:12px;"><div><strong>${esc(bi('Auto-Synced Headcount:', 'خودکار تعداد:'))}</strong> ${esc(hcLine)}</div></div><form id="admMatbakhForm" class="form-grid">${[
      selectField('matSlot', 'mealSlot', esc(bi('Meal Slot', 'طعام کا وقت')), slotOpts),
      selectField('matKind', 'txnKind', esc(bi('Entry Kind', 'اندراج کی قسم')), kindOpts),
      inputField('matItem', 'itemNameEn', esc(bi('Menu / Item Description *', 'مینو / اشیاء تفصیل *')), `required placeholder="${esc(bi('Fresh Bananas, Apples & Dates', 'تازہ کیلے، سیب اور کھجور'))}"`, { full: true }),
      numField('matQty', 'quantityKgL', esc(bi('Quantity (kg / L)', 'مقدار (کلو / لیٹر)')), 'step="0.5" min="0" value="12"'),
      numField('matStaff', 'staffGuestCount', esc(bi('Staff / Guest Count', 'اساتذہ / مہمان تعداد')), `min="0" value="${esc(mat.staffGuestCount || 8)}"`),
      submitBar(esc(bi('Log Matbakh Entry', 'مطبخ اندراج محفوظ کریں')))
    ].join('')}</form>`;

    const gateTitle = esc(bi('24/7 Watchman CCTV Gate OTP Verification', '24/7 چوکیدار CCTV گیٹ او ٹی پی تصدیق'));
    const gateCard = cardBox(gateTitle, badge(esc(bi('CCTV Logged', 'CCTV لاگ')), 'badge-em'), gateBanner + gateForm, { tag: 'h2' });
    const matTitle = esc(bi('Matbakh 3 Meals + Fruit + Weekly Biryani', 'مطبخ: تین وقت طعام، پھل اور بریانی'));
    const platesLbl = esc(`${mat.totalPlates || 41} ${bi('Plates', 'پلیٹیں')}`);
    const matCard = cardBox(matTitle, badge(platesLbl, 'badge-gold'), matForm, { tag: 'h2' });
    return `<div class="grid-2">${gateCard}${matCard}</div>`;
  }

  function formatMedicalOption(r) {
    const hasAllergy = r.allergy_notes && r.allergy_notes.toLowerCase() !== 'none';
    const suffix = hasAllergy ? ` [ALLERGY: ${r.allergy_notes}]` : '';
    const label = `${r.gr_number} - ${r.full_name_en}${suffix}`;
    return { val: r.student_id, label };
  }

  function renderMedicalCard(rooms, medLogs, h) {
    const { esc, bi } = h;
    const allergyWatch = rooms.filter((r) => r.allergy_notes && String(r.allergy_notes).trim().toLowerCase() !== 'none');
    const medItems = rooms.map(formatMedicalOption);
    const sevOpts = optHtml(h, [{ val: 'campus_first_aid', label: bi('Campus First-Aid Bay', 'کیمپس ابتدائی طبی امداد') }, { val: 'monitor_rest', label: bi('Monitor & Rest in Sickbay', 'تیمارداری کمرے میں آرام') }, { val: 'madrasa_vehicle_clinic', label: bi('Dispatch Vehicle to Sulibele Clinic', 'مدرسہ گاڑی سولی بیلے کلینک') }, { val: 'hoskote_hospital_urgent', label: bi('Urgent Vehicle to Hoskote Hospital', 'ہنگامی گاڑی ہوسکوٹہ ہسپتال') }]);
    const allergyBanner = allergyWatch.length > 0
      ? shariahBanner('block', `<div><strong>${esc(bi('Active Allergy Watch:', 'الرجی انتباہ:'))}</strong> ${allergyWatch.map((a) => esc(`${a.full_name_en} (${a.room_code}): ${a.allergy_notes}`)).join(' | ')}</div>`, '', 'margin-bottom:14px;')
      : '';
    const medForm = `<form id="admMedicalForm" class="form-grid" style="margin-bottom:16px;">${[
      selectField('medStudent', 'studentId', esc(bi('Student *', 'طالب علم *')), optHtml(h, medItems)),
      selectField('medSeverity', 'severityLevel', esc(bi('Severity / Transport', 'شدت / گاڑی')), sevOpts),
      inputField('medSymptom', 'symptomSummary', esc(bi('Symptom Summary *', 'علامات *')), 'required placeholder="Mild fever 100.2 F"'),
      inputField('medCare', 'medicineGiven', esc(bi('Medicine / Care Given *', 'دوا / علاج *')), 'required placeholder="Paracetamol 500mg + warm fluids"'),
      inputField('medClinic', 'clinicName', esc(bi('Clinic / Hospital Name', 'کلینک / ہسپتال')), 'value="Sulibele Primary Health Clinic"'),
      submitBar(esc(bi('Log Care & Notify Parent', 'طبی اندراج اور والدین اطلاع')))
    ].join('')}</form>`;
    const medRows = medLogs.map((m) => {
      const outOnTrip = Number(m.vehicle_dispatched) === 1 && !m.vehicle_returned_at;
      const allergyTxt = `${bi('Allergy: ', 'الرجی: ')}${m.allergy_notes || 'None'}`;
      const vehHtml = Number(m.vehicle_dispatched) === 1
        ? badge(esc(m.vehicle_returned_at ? bi('Returned', 'واپس') : bi('Out in Vehicle', 'گاڑی میں')), m.vehicle_returned_at ? 'badge-em' : 'badge-gold')
        : `<span class="help-text">${esc(bi('Campus', 'کیمپس'))}</span>`;
      const actHtml = outOnTrip
        ? actionBtn(`style="min-height:44px;" data-adm-action="medical-return" data-student-id="${esc(m.student_id)}" data-medical-id="${esc(m.id)}"`, esc(bi('Mark Returned', 'واپسی درج')), 'btn-emerald btn-sm')
        : `<span class="help-text">${esc(bi('Done', 'مکمل'))}</span>`;
      return `<tr><td><strong>${esc(m.student_name_en)}</strong><br /><span class="help-text">${esc(allergyTxt)}</span></td><td>${esc(m.symptom_summary)}<div class="help-text">${esc(m.medicine_given)}</div></td><td>${badge(esc(m.severity_level), outOnTrip ? 'badge-red' : 'badge-blue')}<div class="help-text">${esc(m.clinic_name || '-')}</div></td><td>${vehHtml}</td><td>${actHtml}</td></tr>`;
    }).join('');
    return cardBox(esc(bi('Medical-Duty Ustad & Madrasa Vehicle Clinic Log', 'طبی نگران استاد اور کلینک لاگ')), badge(esc(bi('Auto-Notifies Parents', 'والدین کو خودکار اطلاع')), 'badge-red'), allergyBanner + medForm + dataTable([esc(bi('Student', 'طالب علم')), esc(bi('Symptom & Care', 'علامات و علاج')), esc(bi('Severity / Clinic', 'شدت / کلینک')), esc(bi('Vehicle', 'گاڑی')), esc(bi('Action', 'عمل'))], medRows, 5, esc(bi('No medical logs yet.', 'کوئی طبی اندراج موجود نہیں۔'))), { tag: 'h2' });
  }

  function renderHostelSubtab(ctx) {
    const { state, h } = ctx;
    const { esc, bi } = h;
    if (state.hostelError) return `<div class="error-text" role="alert">${esc(state.hostelError)}</div>`;
    const hd = state.hostelData;
    if (!hd) return `<div class="card loading-state">${esc(bi('Loading Darul Iqamah, Matbakh & 24/7 Watchman Gate...', 'دارالاقامہ، مطبخ اور گیٹ لوڈ ہو رہا ہے...'))}</div>`;

    const sum = hd.summary || {};
    const rooms = hd.rooms || [];
    const mat = hd.matbakh || {};
    const matLogs = mat.recentLogs || [];
    const headline = bi(`${sum.inHostel || 0} In-Hostel | ${sum.onLeave || 0} Leave | ${sum.clinicTrip || 0} Clinic | ${sum.laundryPending || 0} Laundry`, `${sum.inHostel || 0} دارالاقامہ میں | ${sum.onLeave || 0} رخصت | ${sum.clinicTrip || 0} کلینک | ${sum.laundryPending || 0} دھلائی`);
    const musterSub = state.musterResult
      ? `<div style="font-size:13px;color:#A7F3D0;">${esc(bi(`Last Isha Muster: ${state.musterResult.accountedCount} accounted at ${state.musterResult.completedAt}`, `آخری عشاء مسٹر: ${state.musterResult.accountedCount} طلبہ موجود`))}</div>`
      : `<div style="font-size:13px;color:#D1FAE5;">${esc(bi('Stamp Isha headcount and auto-sync Matbakh breakfast plates.', 'عشاء کے بعد حاضری ثبت کریں اور مطبخ کی پلیٹیں سنک کریں۔'))}</div>`;
    const musterCard = `<div class="card" style="background:linear-gradient(135deg, var(--emerald-dark) 0%, var(--emerald) 100%);color:#FFFFFF;"><div class="row-between"><div><span class="pill-gold">${esc(bi('Darul Iqamah Nightly Safety & Fire Muster', 'دارالاقامہ رات کا حفاظتی مسٹر'))}</span><h2 style="margin:6px 0 4px;">${esc(headline)}</h2>${musterSub}</div>${actionBtn('data-adm-action="run-night-muster"', esc(bi('1-Tap Nightly Isha Fire Muster', '1-ٹیپ عشاء فائر مسٹر')), 'btn-gold btn-lg')}</div></div>`;
    const matRows = matLogs.slice(0, 8).map((ml) => `<tr><td class="ltr-keep">${esc(ml.meal_date)}</td><td>${badge(esc(ml.meal_slot), 'badge-gold')}</td><td>${esc(ml.item_name_en)}</td><td class="ltr-keep">${esc(ml.quantity_kg_l)} kg/L</td><td>${esc(`${ml.students_fed_count} + ${ml.staff_guest_count}`)}</td></tr>`).join('');
    const matCard = cardBox(esc(bi('Recent Matbakh Meals & Stock Log', 'مطبخ کے حالیہ اندراجات')), badge(esc(matLogs.length), 'badge-gold'), dataTable([esc(bi('Date', 'تاریخ')), esc(bi('Slot', 'وقت')), esc(bi('Menu / Item', 'مینو')), esc(bi('Qty', 'مقدار')), esc(bi('Fed', 'تعداد'))], matRows, 5, esc(bi('No Matbakh logs recorded yet.', 'مطبخ کا کوئی اندراج موجود نہیں۔'))));
    const dormHead = `<div class="sec-head"><div><h2>${esc(bi('34-Bed Darul Iqamah Dormitory Grid (Rooms R01-R04)', 'دارالاقامہ 34 بستروں کا نقشہ (کمرے R01-R04)'))}</h2><p>${esc(bi('1-tap Caretaker bedding & laundry toggles (44px elder-friendly touch targets).', 'بستر اور دھلائی کی کیفیت کے 1-ٹیپ بٹن۔'))}</p></div></div>`;
    return renderWatchmanAlertsBanner(ctx) + musterCard + renderGateAndMatbakhGrid(state, rooms, mat, h) + renderMedicalCard(rooms, hd.medicalLogs || [], h) + matCard + dormHead + renderHostelRoomsGrid(rooms, h);
  }

  /* ------------------ TAB 5: TIMETABLE, EXAMS, LIBRARY, MUAFI, ROLLOVER & SANADS ------------------ */

  function renderMuafiRow(m, h) {
    const { esc, bi } = h;
    const isPending = String(m.status || '').toLowerCase() === 'pending';
    const mid = esc(m.id);
    const stCls = m.status === 'approved' ? 'badge-em' : (m.status === 'declined' ? 'badge-red' : 'badge-gold');
    const decidedTxt = `${bi('Decided by ', 'فیصلہ از ')}${m.reviewer_name_en || bi('Shura', 'شوریٰ')}`;
    const pendingBtns = btnRow([
      [`style="min-height:44px;" data-adm-action="review-muafi" data-muafi-id="${mid}" data-decision="approved" data-funding="lillah_waiver"`, esc(bi('Approve (Lillah)', 'منظور (للہ)')), 'btn-emerald btn-sm'],
      [`style="min-height:44px;" data-adm-action="review-muafi" data-muafi-id="${mid}" data-decision="approved" data-funding="zakat_tamleek"`, esc(bi('Approve (Zakat)', 'منظور (زکوٰۃ)')), 'btn-gold btn-sm'],
      [`style="min-height:44px;" data-adm-action="review-muafi" data-muafi-id="${mid}" data-decision="declined" data-funding=""`, esc(bi('Decline', 'مسترد')), 'btn-outline btn-sm']
    ]);
    const actCell = isPending ? `<div class="row">${pendingBtns}</div>` : `<span class="help-text">${esc(decidedTxt)}</span>`;
    const sayyidTag = Number(m.is_sayyid_hashimi) === 1 ? ' <span class="badge badge-red">Sayyid</span>' : '';
    const fundSub = m.funding_source ? `<div class="help-text">${esc(m.funding_source)}</div>` : '';
    return `<tr><td><strong>${esc(m.student_name_en)}</strong> (${esc(m.gr_number)})${sayyidTag}</td><td><strong>${esc(m.requested_waiver_pct)}%</strong></td><td style="max-width:280px;font-size:13px;">${esc(m.reason_private)}</td><td>${badge(esc(m.status), stCls)}${fundSub}</td><td>${actCell}</td></tr>`;
  }

  function renderMuafiCard(o, state, h) {
    const { esc, bi } = h;
    const rows = (o.muafiRequests || []).map((m) => renderMuafiRow(m, h)).join('');
    const body = o.muafiRestricted
      ? shariahBanner('block', `<div><strong>${esc(bi('Purdah Privacy Lock Active:', 'پردہ پرائیویسی فعال:'))}</strong> ${esc(bi('Confidential Fee Muafi Inbox is restricted strictly to Shariah Lead and Finance Admin.', 'خفیہ فیس معافی ان باکس صرف مہتمم اور ناظمِ مالیات کے لیے مخصوص ہے۔'))}</div>`)
      : dataTable([esc(bi('Student', 'طالب علم')), esc(bi('Waiver %', 'معافی %')), esc(bi('Private Hardship Note', 'خفیہ وجہ')), esc(bi('Status / Funding', 'حیثیت / فنڈ')), esc(bi('Decision', 'فیصلہ'))], rows, 5, esc(bi('No Fee Muafi requests on file.', 'فیس معافی کی کوئی درخواست نہیں۔')));
    const err = state.muafiError ? shariahBanner('block', `<div>${esc(state.muafiError)}</div>`, 'alert') : '';
    return cardBox(esc(bi('100% Confidential Fee Muafi Inbox (Purdah Protected)', '100 فیصد خفیہ فیس معافی ان باکس')), badge(esc(o.muafiRestricted ? bi('Purdah Locked', 'پردہ مقفل') : bi('Leadership Authorized', 'شوریٰ مجاز')), o.muafiRestricted ? 'badge-red' : 'badge-em'), err + body);
  }

  function renderSanadRow(sn, revokingId, h) {
    const { esc, bi } = h;
    const isRevoked = String(sn.status || '').toLowerCase() === 'revoked';
    const sid = esc(sn.id);
    const revokeBar = revokingId === sn.id && !isRevoked
      ? `<tr><td colspan="4" style="background:var(--danger-soft);padding:10px;"><form class="row adm-revoke-sanad-form" data-sanad-id="${sid}"><label for="admRevokeReason" class="field-label">${esc(bi('Revocation Reason *', 'منسوخی کی وجہ *'))}</label><input type="text" id="admRevokeReason" name="reason" class="input" style="flex:1 1 200px;" required placeholder="${esc(bi('e.g. Issued with typographical error', 'مثلاً املا کی غلطی'))}" /><button type="submit" class="btn btn-outline btn-sm" style="min-height:44px;">${esc(bi('Confirm Revoke', 'منسوخ کریں'))}</button>${actionBtn('style="min-height:44px;" data-adm-action="cancel-revoke-sanad"', esc(bi('Cancel', 'منسوخ')), 'btn-outline btn-sm')}</form></td></tr>`
      : '';
    const revBtn = !isRevoked ? actionBtn(`style="min-height:44px;" data-adm-action="start-revoke-sanad" data-sanad-id="${sid}" aria-label="${esc(bi(`Revoke Sanad ${sn.serial_no}`, `سند منسوخ کریں ${sn.serial_no}`))}"`, esc(bi('Revoke', 'منسوخ')), 'btn-outline btn-sm') : '';
    const printAria = esc(bi(`Print A4 Sanad ${sn.serial_no} for ${sn.holder_name_en}`, `A4 سند پرنٹ کریں ${sn.serial_no}`));
    return `<tr><td class="ltr-keep" style="font-size:12px;"><code>${esc(sn.serial_no)}</code>${isRevoked ? ` ${badge(esc(bi('Revoked', 'منسوخ')), 'badge-red')}` : ''}</td><td>${esc(sn.holder_name_en)}</td><td>${badge(esc(sn.credential_type))}</td><td><div class="row">${actionBtn(`style="min-height:44px;min-width:44px;" data-adm-action="print-sanad" data-sanad-id="${sid}" aria-label="${printAria}"`, 'A4', 'btn-outline btn-sm')}${revBtn}</div></td></tr>${revokeBar}`;
  }

  function renderSanadsAndRolloverRow(o, state, stuOptions, h) {
    const { esc, bi } = h;
    const rr = state.rolloverResult;
    const rollPreview = rr
      ? shariahBanner('allow', `<div><strong>${esc(bi(`Dry-Run Complete (${rr.rolloverId}): `, 'ڈرائی رن مکمل: '))}</strong>${esc(bi(`Promoted: ${rr.studentsPromoted} | Alumni: ${rr.alumniGraduated} | Blocked: ${rr.clearanceBlocked}`, `ترقی: ${rr.studentsPromoted} | فضلاء: ${rr.alumniGraduated} | رکاوٹ: ${rr.clearanceBlocked}`))}</div>`)
      : '';
    const rollRows = (o.rollovers || []).map((r) => `<tr><td class="ltr-keep">${esc(`${r.from_hijri_year} -> ${r.to_hijri_year}`)}</td><td>${esc(r.students_promoted)}</td><td>${esc(r.alumni_graduated)}</td><td>${esc(r.clearance_blocked)}</td><td>${badge(esc(r.run_status), r.run_status === 'committed' ? 'badge-em' : 'badge-gold')}</td></tr>`).join('');
    const credOpts = optHtml(h, [{ val: 'sanad_hifz_quran', label: bi('Sanad-e-Hifz-ul-Quran', 'سندِ حفظ القرآن') }, { val: 'sanad_tajweed', label: bi('Sanad-e-Tajweed', 'سندِ تجوید') }, { val: 'nios_progress_card', label: bi('N.I.O.S. Progress Card', 'این آئی او ایس رپورٹ کارڈ') }, { val: 'alumni_archive_cert', label: bi('Alumni Archive Certificate', 'فضلاء سرٹیفکیٹ') }]);
    const sanadBanner = state.sanadResult ? shariahBanner('allow', `<div>${esc(bi('Issued Sanad ', 'سند جاری: '))}<strong>${esc(state.sanadResult.serialNo)}</strong></div>`) : '';
    const sanadForm = `<form id="admSanadForm" class="form-grid" style="margin-bottom:12px;">${selectField('snStudent', 'studentId', esc(bi('Student', 'طالب علم')), stuOptions)}${selectField('snType', 'credentialType', esc(bi('Credential Type', 'سند کی قسم')), credOpts)}${submitBar(esc(bi('Issue Signed QR Sanad', 'QR سند جاری کریں')))}</form>`;
    const sanadRows = (o.sanads || []).slice(0, 8).map((sn) => renderSanadRow(sn, state.revokingSanadId, h)).join('');
    const rollCard = cardBox(esc(bi('10 Shawwal - 18 Ramadan Rollover Dry-Run', '10 شوال تا 18 رمضان سالانہ رول اوور')), actionBtn('data-adm-action="run-rollover"', esc(bi('Run 1447-1448 Dry-Run', 'ڈرائی رن چلائیں')), 'btn-gold btn-sm'), rollPreview + dataTable([esc(bi('Session', 'سال')), esc(bi('Promoted', 'ترقی')), esc(bi('Alumni', 'فضلاء')), esc(bi('Blocked', 'رکاوٹ')), esc(bi('Status', 'حیثیت'))], rollRows, 5, esc(bi('No rollover runs recorded.', 'کوئی رول اوور ریکارڈ نہیں۔'))));
    const sanadCard = cardBox(esc(bi('Issue & Manage QR Sanads (OpenBadge v3)', 'QR اسناد کا اجراء اور انتظام')), actionBtn('data-adm-action="print-admin-annual"', esc(bi('Print A4 Annual Report', 'A4 سالانہ رپورٹ')), 'btn-gold btn-sm'), sanadBanner + sanadForm + dataTable([esc(bi('Serial', 'سیریل')), esc(bi('Holder', 'نام')), esc(bi('Type', 'قسم')), esc(bi('Actions', 'اعمال'))], sanadRows, 4, esc(bi('No Sanads issued yet.', 'ابھی کوئی سند جاری نہیں ہوئی۔'))));
    return `<div class="grid-2">${rollCard}${sanadCard}</div>`;
  }

  function renderTimetableCard(timetable, ustads, state, h) {
    const { esc, bi, fmtMinToClock } = h;
    const tf = state.timetableForm;
    const roomOpts = optHtml(h, ['HALL-HIFZ', 'ROOM-NAZIRAH', 'HALL-NIOS', 'ROOM-TAJWEED', 'MASJID-MAIN'].map((rc) => ({ val: rc, label: rc })), tf.roomCode);
    const ustadOpts = optHtml(h, ustads.map((u) => ({ val: u.id, label: `${u.full_name_en} (${u.staff_code})` })), tf.ustadId);
    const dayOpts = optHtml(h, WEEKDAYS_EN.map((_w, idx) => ({ val: String(idx), label: dayLabel(h, idx) })), String(tf.weekdayNum));
    const clashBanner = state.timetableClashError ? shariahBanner('block', `<div><strong>HTTP 409 TIMETABLE_CLASH:</strong> ${esc(state.timetableClashError)}</div>`, 'alert') : '';
    const formHtml = `<form id="admTimetableForm" class="form-grid" style="margin-bottom:14px;">${[
      selectField('ttRoom', 'roomCode', esc(bi('Room Code', 'کمرہ کوڈ')), roomOpts),
      selectField('ttUstad', 'ustadId', esc(bi('Assigned Ustad', 'استاد')), ustadOpts),
      inputField('ttSubject', 'subjectLabel', esc(bi('Subject Label *', 'مضمون *')), `required value="${esc(tf.subjectLabel)}"`),
      selectField('ttDay', 'weekdayNum', esc(bi('Weekday', 'دن')), dayOpts),
      inputField('ttStart', 'startTime', esc(bi('Start Time', 'شروع وقت')), `required value="${esc(tf.startTime)}"`, { type: 'time', inputCls: 'input ltr-keep' }),
      inputField('ttEnd', 'endTime', esc(bi('End Time', 'اختتام وقت')), `required value="${esc(tf.endTime)}"`, { type: 'time', inputCls: 'input ltr-keep' }),
      submitBar(esc(bi('Add Timetable Slot', 'پیریڈ شامل کریں')))
    ].join('')}</form>`;
    const rows = timetable.map((t) => `<tr><td>${esc(dayLabel(h, t.weekday_num))}</td><td class="ltr-keep">${esc(`${fmtMinToClock(t.start_min)} - ${fmtMinToClock(t.end_min)}`)}</td><td>${badge(esc(t.room_code), 'badge-blue')}</td><td>${esc(t.ustad_name_en || t.ustad_id)}</td><td>${esc(t.subject_label)}</td></tr>`).join('');
    return cardBox(esc(bi('Timetable Clash-Free Scheduler (HTTP 409 Guard)', 'ٹائم ٹیبل ٹکراؤ محافظ (HTTP 409)')), actionBtn('data-adm-action="preset-clash"', esc(bi('Fill Clash Test', 'ٹکراؤ ٹیسٹ بھریں')), 'btn-outline btn-sm'), clashBanner + formHtml + dataTable([esc(bi('Day', 'دن')), esc(bi('Window', 'وقت')), esc(bi('Room', 'کمرہ')), esc(bi('Ustad', 'استاد')), esc(bi('Subject', 'مضمون'))], rows, 5, esc(bi('No timetable slots configured.', 'ٹائم ٹیبل میں کوئی پیریڈ موجود نہیں۔'))), { tag: 'h2' });
  }

  function renderExamsAndLibraryGrid(exams, library, stuOptions, state, h) {
    const { esc, bi } = h;
    const modeOpts = optHtml(h, [{ val: 'monthly_general_review', label: bi('Monthly Review', 'ماہانہ جائزہ') }, { val: 'half_yearly_oral_written', label: bi('Half-Yearly', 'ششماہی') }, { val: 'annual_exam_ramadan', label: bi('Annual (Ramadan)', 'سالانہ (رمضان)') }, { val: 'nios_board_mock', label: bi('N.I.O.S. Mock', 'این آئی او ایس') }]);
    const exBanner = state.examResult ? shariahBanner(state.examResult.anomalyFlag ? 'block' : 'allow', `<div>${esc(`${state.examResult.secretRollCode}: ${state.examResult.percentage}% (${state.examResult.gradeTier})`)}</div>`) : '';
    const exForm = `<form id="admExamForm" class="form-grid" style="margin-bottom:14px;">${[
      selectField('exStudent', 'studentId', esc(bi('Student (All 34 Active)', 'طالب علم')), stuOptions),
      selectField('exMode', 'examMode', esc(bi('Exam Mode', 'امتحان قسم')), modeOpts),
      inputField('exSubject', 'subjectTitle', esc(bi('Subject Title', 'مضمون')), 'required value="Hifz Oral & Tajweed"'),
      numField('exMarks', 'marksObtained', esc(bi('Marks (0-100)', 'نمبرات (0-100)')), 'required min="0" max="100" value="94"'),
      submitBar(esc(bi('Record Exam', 'امتحان محفوظ کریں')))
    ].join('')}</form>`;
    const examRows = exams.slice(0, 10).map((e) => `<tr><td class="ltr-keep"><code>${esc(e.secret_roll_code)}</code></td><td>${esc(e.student_name_en)}</td><td>${badge(esc(e.exam_mode))}<div class="help-text">${esc(e.subject_title)}</div></td><td><strong>${esc(`${e.marks_obtained}/${e.max_marks}`)}</strong> (${esc(e.grade_tier)})</td><td>${Number(e.anomaly_flag) === 1 ? badge('&gt;25%', 'badge-red') : badge('OK', 'badge-em')}</td></tr>`).join('');

    const libRows = library.map((b) => {
      const issued = Boolean(b.issued_to_student_id);
      const dueTxt = `${bi('Due ', 'واپسی ')}${b.due_date || '-'}`;
      const statusCell = issued ? `${badge(esc(b.borrower_name_en), 'badge-gold')}<div class="help-text">${esc(dueTxt)}</div>` : badge(esc(bi('Available', 'دستیاب')), 'badge-em');
      const aria = esc(issued ? bi(`Return book ${b.kitab_title_en}`, `کتاب واپس کریں ${b.kitab_title_en}`) : bi(`Checkout book ${b.kitab_title_en}`, `کتاب جاری کریں ${b.kitab_title_en}`));
      const actBtn = actionBtn(`style="min-height:44px;" data-adm-action="${issued ? 'lib-return' : 'lib-checkout'}" data-book-id="${esc(b.id)}" aria-label="${aria}"`, esc(issued ? bi('Return', 'واپسی') : bi('Checkout', 'اجراء')), issued ? 'btn-gold btn-sm' : 'btn-emerald btn-sm');
      return `<tr><td class="ltr-keep"><code>${esc(b.barcode_acc_no)}</code><br />${badge(esc(b.language_shelf))}</td><td><strong>${esc(b.kitab_title_en)}</strong>${urSub(esc, b.kitab_title_ur, 14)}</td><td>${statusCell}</td><td>${actBtn}</td></tr>`;
    }).join('');
    const libSel = `<div class="row"><label for="admLibStudentSelect" class="sr-only">${esc(bi('Select borrower student', 'مستعار طالب علم'))}</label><select id="admLibStudentSelect" class="select" style="width:auto;min-height:44px;padding:4px 8px;">${stuOptions}</select></div>`;
    const exCard = cardBox(esc(bi('Blind-Graded Exams & >25% Anomaly Guard', 'امتحانات اور 25 فیصد فرق محافظ')), '', exBanner + exForm + dataTable([esc(bi('Roll', 'رول')), esc(bi('Student', 'طالب علم')), esc(bi('Exam', 'امتحان')), esc(bi('Score', 'نمبر')), esc(bi('Guard', 'محافظ'))], examRows, 5, esc(bi('No exam records yet.', 'ابھی کوئی امتحانی ریکارڈ نہیں۔'))));
    const libCard = cardBox(esc(bi('Kutub Khana (Library Circulation)', 'کتب خانہ (اجراء و واپسی)')), libSel, dataTable([esc(bi('Code', 'کوڈ')), esc(bi('Kitab / Book', 'کتاب')), esc(bi('Status', 'حیثیت')), esc(bi('Action', 'عمل'))], libRows, 4, esc(bi('No Kutub Khana books on file.', 'کتب خانے میں کوئی کتاب درج نہیں۔'))));
    return `<div class="grid-2">${exCard}${libCard}</div>`;
  }

  function renderPhase2Tile(fm, on, h) {
    const { esc, bi } = h;
    const bg = on ? 'var(--emerald-soft)' : 'var(--surface-alt)';
    const stBadge = badge(esc(on ? bi('ENABLED', 'فعال') : bi('Planned', 'مجوزہ')), on ? 'badge-em' : '');
    const btnAttrs = `style="min-height:44px;" data-adm-action="toggle-phase2" data-flag-key="${esc(fm.key)}" data-next-val="${on ? '0' : '1'}"`;
    const btnLbl = esc(on ? bi('Disable Flag', 'غیر فعال کریں') : bi('Enable Flag', 'فعال کریں'));
    const btn = actionBtn(btnAttrs, btnLbl, on ? 'btn-outline btn-sm' : 'btn-emerald btn-sm');
    return `<div style="padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:${bg};"><div class="row-between" style="margin-bottom:6px;"><strong style="font-size:13.5px;">${esc(bi(fm.en, fm.ur))}</strong>${stBadge}</div>${btn}</div>`;
  }

  function renderOpsSubtab(ctx) {
    const { state, h } = ctx;
    const { esc, bi } = h;
    if (state.opsError) return shariahBanner('block', `<div><strong>${esc(bi('Access Notice:', 'اطلاع:'))}</strong> ${esc(state.opsError)}</div>`, 'alert');
    const o = state.opsData;
    if (!o) return `<div class="card loading-state">${esc(bi('Loading Timetable, Exams, Kutub Khana & Rollover Ops...', 'ٹائم ٹیبل، امتحانات اور کتب خانہ لوڈ ہو رہا ہے...'))}</div>`;

    const roster = (state.allActiveStudents && state.allActiveStudents.length > 0) ? state.allActiveStudents : ((state.studentsData && state.studentsData.students) || []);
    const stuOptions = optHtml(h, roster.map((s) => ({ val: s.id, label: `${s.gr_number} - ${s.full_name_en}` })), state.libraryCheckoutStudent);
    const flags = o.phase2Flags || {};
    const outbox = o.outbox || [];
    const phase2Items = PHASE2_META.map((fm) => renderPhase2Tile(fm, Boolean(flags[fm.key]), h)).join('');
    const outboxRows = outbox.slice(0, 12).map((w) => {
      const ok = w.delivery_state === 'delivered' || w.delivery_state === 'sent';
      return `<tr><td>${badge(esc(w.template_key))}</td><td class="ltr-keep">${esc(w.recipient_e164)}</td><td style="font-size:12.5px;max-width:420px;">${esc(String(w.message_en || '').slice(0, 140))}</td><td>${badge(esc(w.delivery_state), ok ? 'badge-em' : 'badge-gold')}</td></tr>`;
    }).join('');

    return renderTimetableCard(o.timetable || [], o.ustads || [], state, h) +
      renderExamsAndLibraryGrid(o.exams || [], o.library || [], stuOptions, state, h) +
      renderMuafiCard(o, state, h) +
      renderSanadsAndRolloverRow(o, state, stuOptions, h) +
      cardBox(esc(bi('Phase 2 Expansion Feature Flags', 'فیز 2 توسیعی فیچر فلیگز')), '', `<div class="grid-3">${phase2Items}</div>`) +
      cardBox(esc(bi('WhatsApp Cloud Outbox Monitor', 'واٹس ایپ کلاؤڈ آؤٹ باکس مانیٹر')), badge(esc(outbox.length), 'badge-blue'), dataTable([esc(bi('Template', 'ٹیمپلیٹ')), esc(bi('Recipient', 'وصول کنندہ')), esc(bi('Preview', 'پیغام')), esc(bi('State', 'حیثیت'))], outboxRows, 4, esc(bi('No WhatsApp outbox messages yet.', 'واٹس ایپ آؤٹ باکس میں کوئی پیغام نہیں۔'))));
  }

  /* ------------------ BILINGUAL A4 PRINT BUILDERS ------------------ */

  function buildProgressCardPrintHtml(ctx, student) {
    const { state, h } = ctx;
    const { esc, bi } = h;
    if (!student) return '';
    const exams = ((state.opsData && state.opsData.exams) || []).filter((e) => e.student_id === student.id);
    const examRows = exams.map((e) => `<tr><td>${esc(e.exam_mode)}</td><td>${esc(e.subject_title)}</td><td><strong>${esc(`${e.marks_obtained}/${e.max_marks}`)}</strong></td><td>${esc(e.grade_tier)}</td></tr>`).join('');
    const urName = student.full_name_ur ? ` <span class="urdu" lang="ur" style="margin-inline-start:8px;">${esc(student.full_name_ur)}</span>` : '';
    const metaTbl = kvTable([
      `<th>${esc(bi('GR Number', 'جی آر نمبر'))}</th><td class="ltr-keep"><strong>${esc(student.gr_number)}</strong></td><th>${esc(bi('Room / Bed', 'کمرہ / بستر'))}</th><td class="ltr-keep">${esc(`${student.room_code || '-'} / ${student.bed_code || '-'}`)}</td>`,
      `<th>${esc(bi('Student Name', 'طالب علم کا نام'))}</th><td colspan="3"><strong>${esc(student.full_name_en)}</strong>${urName}</td>`,
      `<th>${esc(bi('Deeni Track', 'دینی شعبہ'))}</th><td>${esc(student.program_track)}</td><th>${esc(bi('N.I.O.S. Class', 'این آئی او ایس کلاس'))}</th><td>Class ${esc(student.nios_class)}</td>`,
      `<th>${esc(bi('Current Para / Surah', 'موجودہ پارہ / سورۃ'))}</th><td>Para ${esc(student.current_para || 1)} (${esc(student.memorized_paras || 0)} ${esc(bi('memorized', 'حفظ شدہ'))}) - ${esc(student.current_surah || '-')}</td><th>${esc(bi('Assigned Ustad', 'متعین استاد'))}</th><td>${esc(student.ustad_name_en || '-')}</td>`
    ], 'margin-bottom:14px;');
    const examTbl = dataTable([esc(bi('Exam', 'امتحان')), esc(bi('Subject', 'مضمون')), esc(bi('Marks', 'نمبرات')), esc(bi('Grade', 'درجہ'))], examRows, 4, esc(bi('Continuous daily Hifz / Nazirah assessment active.', 'مسلسل روزانہ حفظ / ناظرہ جائزہ جاری ہے۔')));
    return printShell('sanad-frame', 'Madrasa Markazul Quran Was Sunnah', 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور', `<div style="font-weight:800;">${esc(bi('Official Bilingual Student Progress Report Card (1447-1448)', 'سرکاری دو لسانی تعلیمی کارکردگی رپورٹ کارڈ'))}</div>`, student.gr_number, metaTbl + examTbl, esc(bi('Assigned Ustad Signature', 'دستخط استادِ محترم')), esc(bi('Mohtamim / Nazim-e-Talimat', 'مہتمم / ناظمِ تعلیمات')));
  }

  function buildAdminAnnualReportPrintHtml(ctx) {
    const { state, h } = ctx;
    const { esc, bi, fmtRupees } = h;
    const ar = (state.opsData && state.opsData.annualReport) || {};
    const bt = ar.byTrack || {};
    const body = kvTable([
      `<th>${esc(bi('Active Residential Students', 'فعال اقامتی طلبہ'))}</th><td><strong>${esc(ar.activeStudents || 34)}</strong> (Hifz ${esc(bt.hifz || 0)}, Nazirah ${esc(bt.nazirah_qaida || 0)}, Tajweed ${esc(bt.tajweed || 0)})</td>`,
      `<th>${esc(bi('Exams Recorded & Average', 'امتحانات اور اوسط'))}</th><td>${esc(`${ar.examsRecorded || 0} exams | Avg ${ar.averageExamPct || 0}% | Mumtaz: ${ar.mumtazCount || 0}`)}</td>`,
      `<th>${esc(bi('Bank A - Zakat (Tamleek)', 'بینک A - زکوٰۃ تملیک'))}</th><td>${esc(`${bi('Received: ', 'موصول: ')}${fmtRupees(ar.zakatReceivedInr)} | ${bi('Disbursed: ', 'ادائیگی: ')}${fmtRupees(ar.zakatDisbursedInr)}`)}</td>`,
      `<th>${esc(bi('Bank B (Lillah) & Bank C (Waqf)', 'بینک B (للہ) اور C (وقف)'))}</th><td>Lillah ${esc(fmtRupees(ar.lillahTotalInr))} | Waqf ${esc(fmtRupees(ar.waqfTotalInr))}</td>`,
      `<th>${esc(bi('Kutub Khana & QR Sanads', 'کتب خانہ اور مصدقہ اسناد'))}</th><td>${esc(`${ar.libraryTotalBooks || 0} books (${ar.libraryIssuedBooks || 0} issued) | ${ar.sanadsIssuedCount || 0} QR credentials`)}</td>`
    ]);
    return printShell('receipt-sheet', esc(ar.institutionNameEn || 'Madrasa Markazul Quran Was Sunnah'), esc(ar.institutionNameUr || 'مدرسہ مرکز القرآن والسنہ'), `<div style="font-weight:800;">${esc(bi(`Shura Executive Annual Report (${ar.academicCalendar || '10 Shawwal - 18 Ramadan'})`, 'شوریٰ سالانہ تعلیمی و مالی رپورٹ'))}</div>`, 'MQWS-SHURA-ANNUAL-1447', body, esc(bi('Mohtamim / Shariah Lead', 'مہتمم / شوریٰ ذمہ دار')), esc(bi('Finance & Admin Lead', 'ناظمِ مالیات و انتظامیہ')));
  }

  function buildSanadPrintHtml(ctx, sn) {
    const { h } = ctx;
    const { esc, bi } = h;
    if (!sn) return '';
    const urHolder = sn.holder_name_ur ? ` <span class="urdu" lang="ur">${esc(sn.holder_name_ur)}</span>` : '';
    const body = kvTable([
      `<th>${esc(bi('Serial Number', 'سیریل نمبر'))}</th><td class="ltr-keep"><strong>${esc(sn.serial_no)}</strong></td>`,
      `<th>${esc(bi('Holder', 'نام'))}</th><td><strong>${esc(sn.holder_name_en)}</strong>${urHolder}</td>`,
      `<th>${esc(bi('Credential Type', 'سند قسم'))}</th><td>${esc(sn.credential_type)} (${esc(sn.status || 'valid')})</td>`,
      `<th>${esc(bi('Issued By', 'جاری کنندہ'))}</th><td>${esc(sn.issued_by_name)}</td>`,
      `<th>SHA-256 Digest</th><td class="ltr-keep" style="word-break:break-all;font-size:11.5px;"><code>${esc(sn.verify_hash)}</code></td>`
    ]);
    return printShell('sanad-frame', 'Madrasa Markazul Quran Was Sunnah', 'مدرسہ مرکز القرآن والسنہ، سولی بیلے، بنگلور', `<div class="help-text">${esc(bi('W3C OpenBadge v3 Cryptographically Signed Sanad', 'W3C OpenBadge v3 مصدقہ سند'))}</div>`, sn.serial_no, body, esc(bi('Mohtamim / Shariah Lead', 'مہتمم / شوریٰ ذمہ دار')), esc(bi('Nazim-e-Talimat', 'ناظمِ تعلیمات')));
  }

  global.MQWS_ADMIN_TABS = {
    renderAuthGate,
    renderAdminHeader,
    renderKpiSubtab,
    renderStudentsSubtab,
    renderZakatSubtab,
    renderHostelSubtab,
    renderOpsSubtab,
    buildStudent360DrawerHtml,
    buildProgressCardPrintHtml,
    buildAdminAnnualReportPrintHtml,
    buildSanadPrintHtml
  };
})(typeof window !== 'undefined' ? window : globalThis);
