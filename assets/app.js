/* MetaWings CRM v3 — frontend (vanilla JS, no build step) */
'use strict';
(function () {
  const CFG = window.MW_CONFIG || {};
  const API_URL = CFG.API_URL;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const LS_TOKEN = 'mw_token';
  const LS_USER = 'mw_user';

  // ---------------------------------------------------------------
  // STATE
  // ---------------------------------------------------------------
  const S = {
    token: null, user: null, data: null, idx: null, lastSync: 0,
    leadFilter: 'QUEUE', leadQuery: '', leadLimit: 60,
    clientFilter: 'ACTIVE', clientQuery: '',
    expMonth: '', period: 'MONTH', from: '', to: '',
    feedFilter: 'ALL', feedLimit: 40,
    sheet: null
  };

  const ST = { NEW: 'New Lead', FOLLOW: 'Interested / Follow-up', NOPICK: 'Not Picked / Busy', NOTINT: 'Not Interested', DONE: 'Deal Done', RET: 'Handover Returned' };
  const STATUS_META = {
    [ST.NEW]: { tone: 't-info', icon: 'fa-circle-plus', label: 'Nayi lead', dot: '#2563eb' },
    [ST.FOLLOW]: { tone: 't-warn', icon: 'fa-clock-rotate-left', label: 'Follow-up', dot: '#d97706' },
    [ST.NOPICK]: { tone: 't-gray', icon: 'fa-phone-slash', label: 'Not picked', dot: '#64748b' },
    [ST.NOTINT]: { tone: 't-bad', icon: 'fa-circle-xmark', label: 'Not interested', dot: '#dc2626' },
    [ST.DONE]: { tone: 't-ok', icon: 'fa-circle-check', label: 'Deal done', dot: '#059669' },
    [ST.RET]: { tone: 't-violet', icon: 'fa-rotate-left', label: 'Ops ne wapas bheja', dot: '#7c3aed' }
  };
  const OUTCOME_TILES = [
    { value: ST.FOLLOW, label: 'Interested / Call back', sub: 'Follow-up date set hogi', icon: 'fa-clock-rotate-left', bg: 'var(--warn-bg)', fg: 'var(--warn)' },
    { value: ST.NOPICK, label: 'Call nahi utha / Busy', sub: 'Phir try karenge', icon: 'fa-phone-slash', bg: 'var(--gray-bg)', fg: 'var(--gray)' },
    { value: ST.NOTINT, label: 'Not interested', sub: 'Queue se hat jayegi', icon: 'fa-circle-xmark', bg: 'var(--bad-bg)', fg: 'var(--bad)' },
    { value: ST.DONE, label: 'Deal done', sub: 'Ops team ko jayega', icon: 'fa-handshake', bg: 'var(--ok-bg)', fg: 'var(--ok)' }
  ];
  const STAGE_META = {
    'New Handover': { tone: 't-info', icon: 'fa-inbox' },
    'Visit Scheduled': { tone: 't-violet', icon: 'fa-calendar-check' },
    'Shoot / Design': { tone: 't-warn', icon: 'fa-camera' },
    'Editing': { tone: 't-warn', icon: 'fa-film' },
    'Ads / Work Live': { tone: 't-ok', icon: 'fa-rocket' },
    'Completed': { tone: 't-gray', icon: 'fa-flag-checkered' }
  };
  const MODE_META = {
    'Pending Setup': { icon: 'fa-hourglass-half', label: 'Setup baaki' },
    'Online Work': { icon: 'fa-laptop', label: 'Online' },
    'On-Site Visit': { icon: 'fa-location-dot', label: 'On-site' }
  };
  const EXP_ICON = {
    'WiFi / Internet': 'fa-wifi', 'Office Rent / Electricity': 'fa-building', 'Food / Tea / Snacks': 'fa-mug-hot',
    'Travel / Petrol / Shoot': 'fa-gas-pump', 'Software / Tools': 'fa-laptop-code', 'Salary / Staff': 'fa-user-tie',
    'Marketing / Ads (Own)': 'fa-bullhorn', 'Other / Misc': 'fa-box'
  };
  const PAY_ICON = { 'UPI / PhonePe / GPay': 'fa-mobile-screen', 'Cash': 'fa-money-bill-wave', 'Bank Transfer / NEFT': 'fa-building-columns', 'Cheque': 'fa-money-check' };
  const PERMS = {
    addLead: ['ADMIN', 'SALES'], editLead: ['ADMIN', 'SALES'], logCall: ['ADMIN', 'SALES'], deleteLead: ['ADMIN'],
    updateClient: ['ADMIN', 'OPS'], returnToSales: ['ADMIN', 'OPS'], addPayment: ['ADMIN', 'OPS'], deletePayment: ['ADMIN'], addWorkLog: ['ADMIN', 'OPS'],
    deleteWorkLog: ['ADMIN', 'OPS'], addExpense: ['ADMIN', 'OPS'], deleteExpense: ['ADMIN', 'OPS']
  };
  const ROLE_LABEL = { ADMIN: 'Admin', SALES: 'Sales', OPS: 'Ops & Accounts' };
  const canDo = a => !!(S.user && PERMS[a] && PERMS[a].includes(S.user.role));

  // ---------------------------------------------------------------
  // UTILS
  // ---------------------------------------------------------------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = Number(String(v == null ? '' : v).replace(/[₹,\s]/g, '')); return isFinite(n) ? n : 0; };
  const sum = (arr, k) => arr.reduce((a, r) => a + num(k ? r[k] : r), 0);
  const pad = n => String(n).padStart(2, '0');
  const trim1 = x => (Math.round(x * 10) / 10).toString().replace(/\.0$/, '');
  const inr = n => { n = Math.round(num(n)); return (n < 0 ? '−₹' : '₹') + Math.abs(n).toLocaleString('en-IN'); };
  function inrShort(n) {
    n = num(n); const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (a >= 1e7) return s + '₹' + trim1(a / 1e7) + 'Cr';
    if (a >= 1e5) return s + '₹' + trim1(a / 1e5) + 'L';
    if (a >= 1e3) return s + '₹' + trim1(a / 1e3) + 'K';
    return s + '₹' + Math.round(a);
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const utc = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const isoOf = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const addDays = (iso, n) => isoOf(utc(iso) + n * 864e5);
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5); // b - a
  const localISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const today = () => (S.data && S.data.today) || localISO();
  function fmtDate(iso, withYear) {
    if (!isISO(iso)) return iso || '—';
    const [y, m, d] = iso.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]}` + (withYear || String(y) !== today().slice(0, 4) ? ` ${y}` : '');
  }
  const fmtDay = iso => isISO(iso) ? `${WD[new Date(utc(iso)).getUTCDay()]}, ${fmtDate(iso)}` : '—';
  function relDay(iso) {
    if (!isISO(iso)) return '—';
    const d = daysBetween(today(), iso);
    if (d === 0) return 'Aaj';
    if (d === 1) return 'Kal';
    if (d === -1) return 'Kal (beet gaya)';
    if (d < 0 && d > -8) return `${-d} din pehle`;
    if (d > 0 && d < 8) return `${d} din baad`;
    return fmtDate(iso);
  }
  function fmtStamp(s) {
    const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return isISO(s) ? fmtDate(s) : (s || '');
    let h = +m[2]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return `${fmtDate(m[1])}, ${h}:${m[3]} ${ap}`;
  }
  const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
  function shiftMonth(ym, n) { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; }
  const lastDayOf = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
  function normPhone(v) {
    let d = String(v || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d[0] === '0') d = d.slice(1);
    return d;
  }
  const validPhone = p => /^[6-9]\d{9}$/.test(p);
  const telHref = p => 'tel:+91' + normPhone(p);
  const waHref = (p, text) => `https://wa.me/91${normPhone(p)}` + (text ? `?text=${encodeURIComponent(text)}` : '');
  const fmtPhone = p => { const d = normPhone(p); return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : (p || ''); };
  const safeUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? u : '');
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const stampKey = r => r.Timestamp || ((r.Call_Date || r.Pay_Date || r.Work_Date || r.Exp_Date || r.Date || '') + ' 00:00');
  const byStampDesc = (a, b) => String(stampKey(b)).localeCompare(String(stampKey(a)));
  const metaLine = parts => parts.filter(Boolean).map(esc).join(' · ');
  const icon = (name, cls = 'fa-solid') => `<i class="${cls} ${name}" aria-hidden="true"></i>`;
  const badge = (tone, ic, text) => `<span class="badge ${tone}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
  const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0);

  // ---------------------------------------------------------------
  // DATA ACCESS
  // ---------------------------------------------------------------
  const D = {
    leads: () => (S.data && S.data.leads) || [],
    calls: () => (S.data && S.data.calls) || [],     // sirf asli calls
    returns: () => (S.data && S.data.returns) || [], // Ops ne deal wapas bheji (calls sheet mein event)
    clients: () => (S.data && S.data.clients) || [],
    payments: () => (S.data && S.data.payments) || [],
    work: () => (S.data && S.data.workLogs) || [],
    expenses: () => (S.data && S.data.expenses) || [],
    team: () => (S.data && S.data.team) || [],
    cfg: () => (S.data && S.data.config) || {}
  };
  const services = () => D.cfg().services || [];
  const svcByName = n => services().find(s => s.name === n);
  const svcShort = n => (svcByName(n) || {}).label || String(n || '').replace(/\s*\(.*\)\s*$/, '');
  const leadById = id => D.leads().find(l => l.Lead_ID === id);
  const clientById = id => D.clients().find(c => c.Client_ID === id);
  const isActive = l => l.Status !== ST.DONE && l.Status !== ST.NOTINT;
  const dueOf = l => (isISO(l.Next_Followup) ? l.Next_Followup : today());

  function setData(d) {
    ['leads', 'calls', 'clients', 'payments', 'workLogs', 'expenses', 'team'].forEach(k => { if (d[k] && !Array.isArray(d[k])) d[k] = []; });
    const all = d.calls || [];
    d.returns = all.filter(c => c.Outcome === ST.RET);
    d.calls = all.filter(c => c.Outcome !== ST.RET);
    S.data = d;
    S.lastSync = Date.now();
    const byLead = new Map(), byPhone = new Map();
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    (d.calls || []).forEach(c => {
      if (c.Lead_ID) push(byLead, c.Lead_ID, c);
      else { const ph = normPhone(c.Phone); if (ph) push(byPhone, ph, c); }
    });
    const retByLead = new Map();
    d.returns.forEach(r => { if (r.Lead_ID) push(retByLead, r.Lead_ID, r); });
    byLead.forEach(a => a.sort(byStampDesc));
    byPhone.forEach(a => a.sort(byStampDesc));
    retByLead.forEach(a => a.sort(byStampDesc));
    S.idx = { byLead, byPhone, retByLead };
  }
  const returnsOfLead = l => (l && S.idx.retByLead.get(l.Lead_ID)) || [];
  // Deal done ke baad Ops ne wapas bheja ho to wo deal ginti mein nahi aati
  const dealCancelled = c => !!c.Lead_ID && (S.idx.retByLead.get(c.Lead_ID) || []).some(r => stampKey(r) > stampKey(c));
  const isDeal = c => c.Outcome === ST.DONE && !dealCancelled(c);
  // Wapas aayi lead par Sales ne abhi tak call nahi kiya → reason dikhana hai
  function pendingReturn(l) {
    const r = returnsOfLead(l)[0];
    if (!r) return null;
    const c = callsOfLead(l)[0];
    return !c || stampKey(r) > stampKey(c) ? r : null;
  }
  const historyOfLead = l => callsOfLead(l).concat(returnsOfLead(l)).sort(byStampDesc);
  function callsOfLead(l) {
    const a = S.idx.byLead.get(l.Lead_ID) || [];
    const b = S.idx.byPhone.get(normPhone(l.Phone)) || [];
    return b.length ? a.concat(b).sort(byStampDesc) : a;
  }
  function callsOfClient(c) {
    const lead = c.Lead_ID && leadById(c.Lead_ID);
    if (lead) return callsOfLead(lead);
    const a = c.Lead_ID ? (S.idx.byLead.get(c.Lead_ID) || []) : [];
    const b = S.idx.byPhone.get(normPhone(c.Phone)) || [];
    return a.concat(b).sort(byStampDesc);
  }
  // Jis sales wale ne deal done ki (wapas bhejne par usi ka naam dikhana hai)
  const sellerOf = c => (callsOfClient(c).find(x => x.Outcome === ST.DONE) || {}).Called_By || 'Sales';
  function noPickStreak(l) {
    let n = 0;
    for (const c of callsOfLead(l)) { if (c.Outcome === ST.NOPICK) n++; else break; }
    return n;
  }
  function lastNote(l) {
    const c = callsOfLead(l).find(x => x.Notes && x.Notes !== '(Call nahi utha)');
    return c ? c.Notes : l.Remarks || '';
  }
  const PRIO = { [ST.FOLLOW]: 0, [ST.NEW]: 1, [ST.NOPICK]: 2 };
  function queueSort(a, b) {
    const da = dueOf(a), db = dueOf(b);
    if (da !== db) return da < db ? -1 : 1;
    const pa = PRIO[a.Status] == null ? 3 : PRIO[a.Status], pb = PRIO[b.Status] == null ? 3 : PRIO[b.Status];
    if (pa !== pb) return pa - pb;
    return num(a.Call_Count) - num(b.Call_Count);
  }
  const queueLeads = () => D.leads().filter(l => isActive(l) && dueOf(l) <= today()).sort(queueSort);

  const LEAD_FILTERS = [
    { id: 'QUEUE', label: 'Aaj due', fn: l => isActive(l) && dueOf(l) <= today() },
    { id: 'OVERDUE', label: 'Overdue', fn: l => isActive(l) && dueOf(l) < today() },
    { id: 'ACTIVE', label: 'Active', fn: isActive },
    { id: 'FOLLOW', label: 'Follow-up', fn: l => l.Status === ST.FOLLOW },
    { id: 'NOPICK', label: 'Not picked', fn: l => l.Status === ST.NOPICK },
    { id: 'NEW', label: 'Nayi', fn: l => !l.Status || l.Status === ST.NEW },
    { id: 'UPCOMING', label: 'Aage ki', fn: l => isActive(l) && dueOf(l) > today() },
    { id: 'DONE', label: 'Deal done', fn: l => l.Status === ST.DONE },
    { id: 'NOTINT', label: 'Not interested', fn: l => l.Status === ST.NOTINT },
    { id: 'ALL', label: 'Sab', fn: () => true }
  ];
  const STAGE_ORDER = ['New Handover', 'Visit Scheduled', 'Shoot / Design', 'Editing', 'Ads / Work Live', 'Completed'];
  const CLIENT_FILTERS = [
    { id: 'ACTIVE', label: 'Active', fn: c => c.Work_Status !== 'Completed' },
    { id: 'NEW', label: 'Naye handover', fn: c => c.Work_Status === 'New Handover' || c.Work_Mode === 'Pending Setup' },
    { id: 'PROGRESS', label: 'Kaam chal raha', fn: c => ['Visit Scheduled', 'Shoot / Design', 'Editing'].includes(c.Work_Status) },
    { id: 'LIVE', label: 'Live', fn: c => c.Work_Status === 'Ads / Work Live' },
    { id: 'DUES', label: 'Payment baaki', fn: c => num(c.Pending_Amount) > 0 },
    { id: 'VISITS', label: 'Visits', fn: c => c.Work_Mode === 'On-Site Visit' && isISO(c.Visit_Date) && c.Visit_Date >= today() },
    { id: 'DONE', label: 'Completed', fn: c => c.Work_Status === 'Completed' },
    { id: 'ALL', label: 'Sab', fn: () => true }
  ];

  // ---------------------------------------------------------------
  // API
  // ---------------------------------------------------------------
  let inflight = 0;
  function progress(d) { inflight = Math.max(0, inflight + d); $('#topProgress').hidden = inflight === 0; }

  async function api(action, payload = {}) {
    if (!API_URL) throw new Error('API URL set nahi hai (assets/config.js dekhein).');
    if (navigator.onLine === false) throw new Error('Internet connection nahi hai.');
    progress(1);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      let res;
      try {
        res = await fetch(API_URL, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, token: S.token, payload }), signal: ctrl.signal, redirect: 'follow'
        });
      } catch (e) {
        throw new Error(e.name === 'AbortError' ? 'Server ne time par jawab nahi diya. Dobara try karein.' : 'Server se connect nahi ho paya. Internet check karein.');
      }
      if (!res.ok) throw new Error('Server error (' + res.status + ')');
      let j;
      try { j = await res.json(); } catch (e) { throw new Error('Server ka jawab samajh nahi aaya. Apps Script deployment check karein.'); }
      if (j.code === 'AUTH') { authExpired(j.message); const e = new Error(j.message); e.code = 'AUTH'; throw e; }
      if (j.data) setData(j.data);
      if (!j.success) { const e = new Error(j.message || 'Kuch gadbad hui.'); e.res = j; throw e; }
      return j;
    } finally {
      clearTimeout(timer);
      progress(-1);
    }
  }

  // ---------------------------------------------------------------
  // AUTH / BOOT
  // ---------------------------------------------------------------
  function show(id) {
    ['boot', 'login', 'app'].forEach(x => { $('#' + x).hidden = x !== id; });
  }
  function showLogin(msg) {
    closeSheet(true);
    show('login');
    $('#loginError').textContent = msg || '';
    const pin = $('#pinInput');
    pin.value = '';
    setTimeout(() => pin.focus(), 50);
  }
  function clearSession() {
    S.token = null; S.user = null; S.data = null; S.idx = null;
    localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_USER);
  }
  function authExpired(msg) { clearSession(); showLogin(msg || 'Session khatam ho gaya. PIN dobara dalein.'); }
  function initDefaults() {
    const r = S.user.role;
    S.leadFilter = r === 'SALES' ? 'ACTIVE' : 'QUEUE';
    S.clientFilter = 'ACTIVE';
    S.expMonth = today().slice(0, 7);
    S.period = 'MONTH';
  }
  function enterApp() {
    show('app');
    $('#who').textContent = `${S.user.name} · ${ROLE_LABEL[S.user.role] || S.user.role}`;
    render();
  }

  async function boot() {
    const tok = localStorage.getItem(LS_TOKEN);
    let user = null;
    try { user = JSON.parse(localStorage.getItem(LS_USER) || 'null'); } catch (e) { user = null; }
    if (!tok || !user) { show('login'); showLogin(); return; }
    S.token = tok; S.user = user;
    show('app');
    $('#who').textContent = `${user.name} · ${ROLE_LABEL[user.role] || user.role}`;
    renderNav();
    $('#view').innerHTML = skeleton();
    try {
      await api('sync');
      initDefaults();
      enterApp();
    } catch (e) {
      if (e.code === 'AUTH') return;
      $('#view').innerHTML = `<div class="card error-box">${icon('fa-cloud-bolt')}
        <p><strong>Data load nahi hua</strong></p><p class="muted mt-8">${esc(e.message)}</p>
        <button class="btn btn-primary mt-16" data-act="retryBoot">${icon('fa-rotate')} Dobara try karein</button></div>`;
    }
  }

  async function onLogin(e) {
    e.preventDefault();
    const pin = $('#pinInput').value.replace(/\D/g, '');
    const err = $('#loginError');
    if (pin.length < 4) { err.textContent = 'PIN kam se kam 4 digit ka hota hai.'; return; }
    const btn = e.target.querySelector('[type=submit]');
    setBusy(btn, true, 'Khul raha hai…');
    err.textContent = '';
    try {
      const r = await api('login', { pin });
      S.token = r.token; S.user = r.user;
      localStorage.setItem(LS_TOKEN, r.token);
      localStorage.setItem(LS_USER, JSON.stringify(r.user));
      initDefaults();
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      enterApp();
    } catch (ex) {
      err.textContent = ex.message;
      $('#pinInput').select();
    } finally {
      setBusy(btn, false);
    }
  }

  function logout() {
    const tok = S.token;
    if (tok) api('logout').catch(() => {});
    clearSession();
    history.replaceState(null, '', location.pathname + location.search);
    showLogin();
  }

  async function syncNow(silent) {
    const b = $('#syncBtn');
    b.classList.add('spinning');
    try {
      await api('sync');
      render();
      if (S.sheet) refreshSheet();
      if (!silent) toast('Data update ho gaya', 'ok');
    } catch (e) {
      if (e.code !== 'AUTH' && !silent) toast(e.message, 'err');
    } finally {
      b.classList.remove('spinning');
    }
  }
  function updateSyncState() {
    const el = $('#syncState');
    if (!el || !S.lastSync) return;
    const m = Math.floor((Date.now() - S.lastSync) / 60000);
    el.textContent = m < 1 ? 'Abhi update' : `${m} min pehle`;
  }

  // ---------------------------------------------------------------
  // ROUTER / NAV
  // ---------------------------------------------------------------
  const NAV = {
    SALES: [
      { id: 'queue', label: 'Aaj', icon: 'fa-phone-volume', badge: () => queueLeads().length },
      { id: 'leads', label: 'Leads', icon: 'fa-address-book' },
      { id: 'addLead', label: 'Nayi lead', icon: 'fa-plus', action: true }
    ],
    OPS: [
      { id: 'today', label: 'Aaj', icon: 'fa-list-check' },
      { id: 'clients', label: 'Clients', icon: 'fa-briefcase' },
      { id: 'expenses', label: 'Kharcha', icon: 'fa-receipt' }
    ],
    ADMIN: [
      { id: 'dashboard', label: 'Dashboard', icon: 'fa-chart-simple' },
      { id: 'leads', label: 'Leads', icon: 'fa-address-book', badge: () => queueLeads().length },
      { id: 'clients', label: 'Clients', icon: 'fa-briefcase' },
      { id: 'expenses', label: 'Kharcha', icon: 'fa-receipt' }
    ]
  };
  const navItems = () => (S.user && NAV[S.user.role]) || [];
  const defaultView = () => (navItems()[0] || {}).id;
  function currentView() {
    const h = location.hash.slice(1);
    return navItems().some(n => n.id === h && !n.action) ? h : defaultView();
  }
  function go(id) {
    if (location.hash.slice(1) === id) { render(); window.scrollTo(0, 0); } else location.hash = id;
  }
  function renderNav() {
    const cur = S.data ? currentView() : '';
    $('#nav').innerHTML = navItems().map(n => {
      const b = S.data && n.badge ? n.badge() : 0;
      if (n.action) {
        return `<button type="button" class="nav-item nav-add" data-act="${n.id}"><span class="pill">${icon(n.icon)}</span><span>${esc(n.label)}</span></button>`;
      }
      return `<a class="nav-item" href="#${n.id}" ${n.id === cur ? 'aria-current="page"' : ''}>
        <span class="pill">${icon(n.icon)}</span><span>${esc(n.label)}</span>
        ${b ? `<span class="nav-badge" aria-label="${b} pending">${b > 99 ? '99+' : b}</span>` : ''}</a>`;
    }).join('');
  }

  const VIEWS = {
    queue: viewQueue, leads: viewLeads, today: viewOpsToday, clients: viewClients,
    expenses: viewExpenses, dashboard: viewDashboard
  };
  function render() {
    if (!S.data || !S.user) return;
    const view = $('#view');
    const active = document.activeElement;
    const key = active && view.contains(active) && active.dataset ? active.dataset.key : null;
    renderNav();
    const v = currentView();
    view.innerHTML = (VIEWS[v] || viewQueue)();
    if (key) { const el = view.querySelector(`[data-key="${CSS.escape(key)}"]`); if (el) el.focus({ preventScroll: true }); }
    updateSyncState();
  }

  // ---------------------------------------------------------------
  // SHARED PIECES
  // ---------------------------------------------------------------
  const skeleton = () => `<div class="page-head"><div class="skel" style="height:30px;width:180px"></div></div>
    <div class="stats">${'<div class="skel" style="height:92px"></div>'.repeat(4)}</div>
    <div class="list mt-16">${'<div class="skel" style="height:150px"></div>'.repeat(3)}</div>`;
  const section = (title, count, tone, inner, extra = '') =>
    `<section class="section"><div class="section-head"><h2 class="section-title">${esc(title)}${count != null ? ` <span class="count ${tone || ''}">${count}</span>` : ''}</h2>${extra}</div>${inner}</section>`;
  const emptyBox = (ic, title, text, extra = '') =>
    `<div class="card empty">${icon(ic)}<strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}${extra}</div>`;
  const chip = (act, val, label, n, on, key) =>
    `<button type="button" class="chip" data-act="${act}" data-val="${esc(val)}" data-key="${esc(key || act + ':' + val)}" aria-pressed="${on ? 'true' : 'false'}">${esc(label)}${n != null ? ` <span class="n">${n}</span>` : ''}</button>`;
  function stat(label, value, sub = '', opts = {}) {
    const tag = opts.act ? 'button' : 'div';
    const attrs = opts.act ? ` type="button" data-act="${opts.act}" data-val="${esc(opts.val || '')}"` : '';
    return `<${tag} class="card stat ${opts.hero ? 'hero' : ''}"${attrs}${opts.title ? ` title="${esc(opts.title)}"` : ''}>
      <span class="stat-label">${opts.icon ? icon(opts.icon) : ''}${esc(label)}</span>
      <span class="stat-value ${opts.tone || ''}">${value}</span>
      ${opts.meter != null ? `<span class="meter ${opts.meterTone || ''}" aria-hidden="true"><span style="width:${opts.meter}%"></span></span>` : ''}
      ${sub ? `<span class="stat-sub">${sub}</span>` : ''}</${tag}>`;
  }
  function waText(l) {
    const who = l.Client_Name ? ` ${l.Client_Name} ji` : '';
    return `Namaste${who}, main ${S.user.name}, MetaWings Digital (Patna) se. ${l.Business_Name} ke liye ${svcShort(l.Service)} ke baare mein baat karni thi.`;
  }

  function leadCard(l) {
    const t = today();
    const m = STATUS_META[l.Status] || STATUS_META[ST.NEW];
    const active = isActive(l);
    const due = dueOf(l);
    let label = m.label;
    if (l.Status === ST.NOPICK) { const s = noPickStreak(l); if (s > 1) label = `Not picked ×${s}`; }
    let dueB = '';
    if (active) {
      const d = daysBetween(t, due);
      dueB = d < 0 ? badge('t-bad', 'fa-triangle-exclamation', `${-d} din overdue`)
        : d === 0 ? badge('t-brand', 'fa-calendar-day', 'Aaj call')
          : badge('t-gray', 'fa-calendar', d === 1 ? 'Kal call' : fmtDate(due));
    }
    const doneToday = l.Last_Call_Date === t ? badge('t-ok', 'fa-check', 'Aaj baat hui') : '';
    const ret = pendingReturn(l);
    const note = ret ? `${ret.Called_By || 'Ops'}: ${ret.Notes || ''}` : lastNote(l);
    const id = esc(l.Lead_ID);
    const streak = noPickStreak(l);
    return `<article class="card item-card ${active && due < t ? 'accent-bad' : ''}">
      <div class="item-main">
        <div class="badges">${ret ? badge('t-violet', 'fa-rotate-left', 'Ops ne wapas bheja') : ''}${badge(m.tone, m.icon, label)}${dueB}${doneToday}</div>
        <h3 class="item-title"><button type="button" data-act="lead" data-id="${id}">${esc(l.Business_Name)}</button></h3>
        <p class="item-meta">${metaLine([l.Client_Name, l.Area, svcShort(l.Service), l.Budget && l.Budget !== 'Not Disclosed' ? l.Budget : ''])}</p>
        ${note ? `<p class="item-note">${icon(ret ? 'fa-rotate-left' : 'fa-comment', ret ? 'fa-solid' : 'fa-regular')}${esc(note)}</p>` : ''}
        ${active && streak >= 5 ? `<p class="hint">${icon('fa-lightbulb')} ${streak} baar call nahi utha — WhatsApp try karein ya "Not interested" karein.</p>` : ''}
      </div>
      <div class="item-actions">
        <a class="btn btn-soft" href="${telHref(l.Phone)}" aria-label="${esc(l.Business_Name)} ko call karein">${icon('fa-phone')} Call</a>
        <a class="btn btn-wa" href="${esc(waHref(l.Phone, waText(l)))}" target="_blank" rel="noopener" aria-label="${esc(l.Business_Name)} ko WhatsApp karein">${icon('fa-whatsapp', 'fa-brands')} WhatsApp</a>
        ${active && canDo('logCall')
          ? `<button type="button" class="btn btn-primary" data-act="logCall" data-id="${id}">${icon('fa-pen')} Result</button>`
          : `<button type="button" class="btn btn-ghost" data-act="lead" data-id="${id}">Details</button>`}
      </div>
    </article>`;
  }

  function clientCard(c) {
    const sm = STAGE_META[c.Work_Status] || STAGE_META['New Handover'];
    const mm = MODE_META[c.Work_Mode] || MODE_META['Pending Setup'];
    const billed = num(c.Billed_Amount), paid = num(c.Paid_Amount), pend = num(c.Pending_Amount), adv = num(c.Advance_Amount);
    const p = billed > 0 ? pct(paid, billed) : (paid > 0 ? 100 : 0);
    const billing = c.Billing_Type === 'Monthly' ? `${inr(c.Monthly_Fee)}/mahina` : `One-time ${inr(c.Deal_Amount)}`;
    const needsSetup = c.Work_Mode === 'Pending Setup' || (c.Billing_Type === 'One-time' && !num(c.Deal_Amount)) || (c.Billing_Type === 'Monthly' && !num(c.Monthly_Fee));
    const id = esc(c.Client_ID);
    const visit = c.Work_Mode === 'On-Site Visit' && isISO(c.Visit_Date)
      ? `<p class="item-meta">${icon('fa-location-dot')} Visit: <strong>${esc(relDay(c.Visit_Date))}</strong>${c.Location_Name ? ' · ' + esc(c.Location_Name) : ''}</p>` : '';
    const right = pend > 0 ? `<span>Baaki <strong class="due">${inr(pend)}</strong></span>`
      : adv > 0 ? `<span class="adv">Advance ${inr(adv)}</span>`
        : billed > 0 ? `<span class="adv">${icon('fa-check')} Clear</span>` : '<span>—</span>';
    const canOps = canDo('addPayment');
    return `<article class="card item-card ${needsSetup ? 'accent-brand' : ''}">
      <div class="item-main">
        <div class="badges">${badge(sm.tone, sm.icon, c.Work_Status)}${badge('t-gray', mm.icon, mm.label)}</div>
        <h3 class="item-title"><button type="button" data-act="client" data-id="${id}">${esc(c.Business_Name)}</button></h3>
        <p class="item-meta">${metaLine([c.Client_Name, svcShort(c.Service), billing])}</p>
        ${visit}
      </div>
      <div class="money">
        <div class="money-row"><span>Paid <strong>${inr(paid)}</strong> / ${inr(billed)}</span>${right}</div>
        <div class="meter ${pend <= 0 && billed > 0 ? 'ok' : ''}" role="img" aria-label="${p}% payment mila"><span style="width:${p}%"></span></div>
        ${c.Next_Bill_Date ? `<div class="money-row"><span>Agla bill</span><span>${esc(fmtDate(c.Next_Bill_Date))} · ${inr(c.Monthly_Fee)}</span></div>` : ''}
      </div>
      ${canOps ? `<div class="item-actions">
        <button type="button" class="btn btn-soft" data-act="pay" data-id="${id}">${icon('fa-indian-rupee-sign')} Payment</button>
        <button type="button" class="btn btn-soft" data-act="work" data-id="${id}">${icon('fa-plus')} Kaam</button>
        ${needsSetup ? `<button type="button" class="btn btn-primary" data-act="setup" data-id="${id}">${icon('fa-sliders')} Setup</button>`
          : `<button type="button" class="btn btn-ghost" data-act="client" data-id="${id}">Details</button>`}
      </div>` : ''}
      ${canDo('returnToSales') && c.Work_Status === 'New Handover' ? `<button type="button" class="card-return" data-act="returnClient" data-id="${id}">${icon('fa-rotate-left')} Deal nahi hua? ${esc(sellerOf(c))} ko wapas bhejo</button>` : ''}
    </article>`;
  }

  // ---------------------------------------------------------------
  // VIEW: SALES — AAJ KI CALLS
  // ---------------------------------------------------------------
  function viewQueue() {
    const t = today();
    const q = queueLeads();
    const overdue = q.filter(l => dueOf(l) < t);
    const dueToday = q.filter(l => dueOf(l) === t);
    const me = S.user.name;
    const myCalls = D.calls().filter(c => c.Call_Date === t && (!c.Called_By || c.Called_By === me || S.user.role === 'ADMIN')).length;
    const target = num(D.cfg().dailyCallTarget) || 40;
    const added = D.leads().filter(l => l.Date === t).length;
    const ym = t.slice(0, 7);
    const deals = D.calls().filter(c => isDeal(c) && String(c.Call_Date).startsWith(ym)).length;
    const tomorrow = D.leads().filter(l => isActive(l) && dueOf(l) === addDays(t, 1)).length;

    let body;
    if (!D.leads().some(isActive)) {
      body = emptyBox('fa-user-plus', 'Abhi call karne ke liye koi lead nahi', 'Nayi lead add karein — woh turant aaj ki calls mein aa jayegi.',
        `<div class="btn-row" style="max-width:420px;margin:14px auto 0">
          <button type="button" class="btn btn-primary" data-act="addLead">${icon('fa-plus')} Nayi lead add karein</button></div>`);
    } else if (!q.length) {
      body = emptyBox('fa-champagne-glasses', 'Aaj ki saari calls ho gayi!', tomorrow ? `Kal ke liye ${tomorrow} call set ${tomorrow === 1 ? 'hai' : 'hain'}.` : 'Aage ke liye abhi koi call set nahi hai.',
        `<div class="btn-row" style="max-width:420px;margin:14px auto 0">
          <button type="button" class="btn btn-primary" data-act="addLead">${icon('fa-plus')} Nayi lead</button>
          <button type="button" class="btn btn-ghost" data-act="pipe" data-val="UPCOMING">Aage ki calls</button></div>`);
    } else {
      body = (overdue.length ? section('Overdue', overdue.length, 'bad', `<div class="list">${overdue.map(leadCard).join('')}</div>`) : '')
        + section('Aaj ki calls', dueToday.length, '', dueToday.length ? `<div class="list">${dueToday.map(leadCard).join('')}</div>` : emptyBox('fa-check', 'Aaj ke liye kuch naya nahi', 'Upar wali overdue calls pehle kar lein.'));
    }
    return `<div class="page-head"><div><h1>Aaj ki calls</h1><p>${esc(fmtDay(t))} · Namaste ${esc(me)}</p></div></div>
      <div class="stats">
        ${stat('Calls pending', q.length, overdue.length ? `${overdue.length} overdue` : 'Koi overdue nahi', { hero: true, icon: 'fa-phone-volume' })}
        ${stat('Aaj ki calls', `${myCalls}<small class="muted" style="font-size:15px"> / ${target}</small>`, myCalls >= target ? 'Target poora!' : `${target - myCalls} aur`, { meter: pct(myCalls, target), meterTone: myCalls >= target ? 'ok' : '' })}
        ${stat('Aaj add ki', added, 'nayi leads')}
        ${stat(`Deals (${MONTHS[+ym.slice(5) - 1]})`, deals, `Kal: ${tomorrow} calls`, { tone: 'ok' })}
      </div>${body}`;
  }

  // ---------------------------------------------------------------
  // VIEW: LEADS
  // ---------------------------------------------------------------
  function viewLeads() {
    const leads = D.leads();
    const counts = {};
    LEAD_FILTERS.forEach(f => { counts[f.id] = leads.filter(f.fn).length; });
    return `<div class="page-head"><div><h1>Leads</h1><p>${leads.length} total · ${counts.ACTIVE} active · ${counts.QUEUE} aaj due</p></div>
        ${canDo('addLead') ? `<button type="button" class="btn btn-primary" data-act="addLead">${icon('fa-plus')} Nayi lead</button>` : ''}</div>
      <div class="toolbar">
        <div class="search">${icon('fa-magnifying-glass')}<input type="search" data-input="leadQuery" data-key="leadQuery" value="${esc(S.leadQuery)}" placeholder="Naam, number, area se dhoondhein" aria-label="Leads search karein" autocomplete="off"></div>
        <div class="chips" role="group" aria-label="Lead filter">${LEAD_FILTERS.map(f => chip('leadFilter', f.id, f.label, counts[f.id], S.leadFilter === f.id)).join('')}</div>
      </div>
      <div id="leadList">${leadListHTML()}</div>`;
  }
  function leadListHTML() {
    const f = LEAD_FILTERS.find(x => x.id === S.leadFilter) || LEAD_FILTERS[0];
    const q = S.leadQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    let list = D.leads().filter(f.fn);
    if (q) {
      list = list.filter(l => [l.Business_Name, l.Client_Name, l.Area, l.Service, l.Source, l.Remarks].join(' ').toLowerCase().includes(q)
        || (qDigits.length >= 3 && normPhone(l.Phone).includes(qDigits)));
    }
    if (['DONE', 'NOTINT'].includes(f.id)) list.sort((a, b) => String(b.Updated_At || b.Last_Call_Date).localeCompare(String(a.Updated_At || a.Last_Call_Date)));
    else if (f.id === 'ALL') list.sort((a, b) => String(b.Date).localeCompare(String(a.Date)));
    else list.sort(queueSort);
    if (!D.leads().length) return emptyBox('fa-address-book', 'Abhi koi lead nahi', canDo('addLead') ? 'Upar "Nayi lead" se pehli lead add karein.' : 'Sales team jo leads add karegi woh yahan dikhengi.');
    if (!list.length) return emptyBox('fa-magnifying-glass', q ? 'Koi lead nahi mili' : 'Is filter mein koi lead nahi', q ? 'Spelling ya number check karein.' : '');
    const shown = list.slice(0, S.leadLimit);
    return `<div class="list">${shown.map(leadCard).join('')}</div>
      ${list.length > shown.length ? `<div class="more-wrap"><button type="button" class="btn btn-ghost" data-act="moreLeads">Aur dikhayein (${list.length - shown.length})</button></div>` : ''}`;
  }

  // ---------------------------------------------------------------
  // VIEW: OPS — AAJ KA KAAM
  // ---------------------------------------------------------------
  function viewOpsToday() {
    const t = today(), ym = t.slice(0, 7);
    const cl = D.clients();
    const active = cl.filter(c => c.Work_Status !== 'Completed');
    const handover = active.filter(c => c.Work_Status === 'New Handover' || c.Work_Mode === 'Pending Setup');
    const visits = cl.filter(c => c.Work_Mode === 'On-Site Visit' && isISO(c.Visit_Date) && c.Work_Status !== 'Completed'
      && ((c.Visit_Date >= t && c.Visit_Date <= addDays(t, 7)) || (c.Visit_Date < t && c.Work_Status === 'Visit Scheduled')))
      .sort((a, b) => a.Visit_Date.localeCompare(b.Visit_Date));
    const bills = active.filter(c => c.Billing_Type === 'Monthly' && isISO(c.Next_Bill_Date) && c.Next_Bill_Date <= addDays(t, 7))
      .sort((a, b) => a.Next_Bill_Date.localeCompare(b.Next_Bill_Date));
    const dues = cl.filter(c => num(c.Pending_Amount) > 0).sort((a, b) => num(b.Pending_Amount) - num(a.Pending_Amount));
    const collected = sum(D.payments().filter(p => String(p.Pay_Date).startsWith(ym)), 'Amount');
    const spent = sum(D.expenses().filter(e => String(e.Exp_Date).startsWith(ym)), 'Amount');
    const row = (c, right, sub) => `<button type="button" class="row row-btn" data-act="client" data-id="${esc(c.Client_ID)}">
        <span class="row-main"><span class="row-title">${esc(c.Business_Name)}</span><span class="row-sub">${sub}</span></span>${right}
        ${icon('fa-chevron-right muted')}</button>`;

    return `<div class="page-head"><div><h1>Aaj ka kaam</h1><p>${esc(fmtDay(t))} · Namaste ${esc(S.user.name)}</p></div></div>
      <div class="stats">
        ${stat('Baaki payment', inr(sum(dues, 'Pending_Amount')), `${dues.length} clients se`, { hero: true, icon: 'fa-indian-rupee-sign' })}
        ${stat('Active clients', active.length, `${handover.length} setup baaki`)}
        ${stat(`Collection (${MONTHS[+ym.slice(5) - 1]})`, inr(collected), '', { tone: 'ok' })}
        ${stat(`Kharcha (${MONTHS[+ym.slice(5) - 1]})`, inr(spent), '')}
      </div>
      ${section('Naye handover — setup karein', handover.length, handover.length ? 'bad' : '', handover.length
        ? `<div class="list">${handover.map(clientCard).join('')}</div>` : emptyBox('fa-inbox', 'Koi naya handover nahi', 'Sales se deal aate hi yahan dikhega.'))}
      ${section('Visits (agle 7 din)', visits.length, '', visits.length ? `<div class="card rows">${visits.map(c => row(c,
        badge(c.Visit_Date < t ? 't-bad' : c.Visit_Date === t ? 't-brand' : 't-gray', 'fa-calendar', relDay(c.Visit_Date)),
        metaLine([c.Location_Name || 'Location set nahi', c.Work_Status]))).join('')}</div>` : emptyBox('fa-location-dot', 'Koi visit schedule nahi', ''))}
      ${section('Bill due (agle 7 din)', bills.length, '', bills.length ? `<div class="card rows">${bills.map(c => row(c,
        `<span class="row-amt">${inr(c.Monthly_Fee)}</span>`, `${esc(relDay(c.Next_Bill_Date))} · ${esc(svcShort(c.Service))}`)).join('')}</div>` : emptyBox('fa-file-invoice', 'Is hafte koi bill due nahi', ''))}
      ${section('Sabse zyada baaki', dues.length, '', dues.length ? `<div class="card rows">${dues.slice(0, 6).map(c => row(c,
        `<span class="row-amt out">${inr(c.Pending_Amount)}</span>`, `Paid ${inr(c.Paid_Amount)} / ${inr(c.Billed_Amount)}`)).join('')}</div>` : emptyBox('fa-circle-check', 'Sab payment clear hai', ''))}`;
  }

  // ---------------------------------------------------------------
  // VIEW: CLIENTS
  // ---------------------------------------------------------------
  function viewClients() {
    const cl = D.clients();
    const counts = {};
    CLIENT_FILTERS.forEach(f => { counts[f.id] = cl.filter(f.fn).length; });
    const dues = sum(cl, 'Pending_Amount');
    return `<div class="page-head"><div><h1>Clients</h1><p>${counts.ACTIVE} active · ${inr(dues)} baaki</p></div></div>
      <div class="toolbar">
        <div class="search">${icon('fa-magnifying-glass')}<input type="search" data-input="clientQuery" data-key="clientQuery" value="${esc(S.clientQuery)}" placeholder="Client, number, service se dhoondhein" aria-label="Clients search karein" autocomplete="off"></div>
        <div class="chips" role="group" aria-label="Client filter">${CLIENT_FILTERS.map(f => chip('clientFilter', f.id, f.label, counts[f.id], S.clientFilter === f.id)).join('')}</div>
      </div>
      <div id="clientList">${clientListHTML()}</div>`;
  }
  function clientListHTML() {
    const f = CLIENT_FILTERS.find(x => x.id === S.clientFilter) || CLIENT_FILTERS[0];
    const q = S.clientQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    let list = D.clients().filter(f.fn);
    if (q) list = list.filter(c => [c.Business_Name, c.Client_Name, c.Service, c.Location_Name, c.Work_Status].join(' ').toLowerCase().includes(q)
      || (qDigits.length >= 3 && normPhone(c.Phone).includes(qDigits)));
    if (f.id === 'DUES') list.sort((a, b) => num(b.Pending_Amount) - num(a.Pending_Amount));
    else if (f.id === 'VISITS') list.sort((a, b) => String(a.Visit_Date).localeCompare(String(b.Visit_Date)));
    else list.sort((a, b) => (STAGE_ORDER.indexOf(a.Work_Status) - STAGE_ORDER.indexOf(b.Work_Status)) || String(b.Deal_Date).localeCompare(String(a.Deal_Date)));
    if (!D.clients().length) return emptyBox('fa-briefcase', 'Abhi koi client nahi', 'Sales mein kisi lead par "Deal done" hote hi client yahan aa jayega.');
    if (!list.length) return emptyBox('fa-briefcase', q ? 'Koi client nahi mila' : 'Is filter mein koi client nahi', q ? '' : 'Upar dusra filter chun kar dekhein.');
    return `<div class="list">${list.map(clientCard).join('')}</div>`;
  }

  // ---------------------------------------------------------------
  // VIEW: EXPENSES
  // ---------------------------------------------------------------
  function viewExpenses() {
    const t = today(), cur = t.slice(0, 7);
    const ym = S.expMonth || cur;
    const inMonth = m => D.expenses().filter(e => String(e.Exp_Date).startsWith(m));
    const list = inMonth(ym).sort((a, b) => String(b.Exp_Date).localeCompare(String(a.Exp_Date)) || byStampDesc(a, b));
    const total = sum(list, 'Amount');
    const prev = sum(inMonth(shiftMonth(ym, -1)), 'Amount');
    const diff = total - prev;
    const cats = {};
    list.forEach(e => { cats[e.Category || 'Other / Misc'] = (cats[e.Category || 'Other / Misc'] || 0) + num(e.Amount); });
    const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
    const maxCat = catRows.length ? catRows[0][1] : 0;
    const groups = {};
    list.forEach(e => { (groups[e.Exp_Date] = groups[e.Exp_Date] || []).push(e); });

    const breakdown = catRows.length ? `<div class="card card-pad"><div class="panel-title">Category ke hisaab se</div><div class="mlist">${catRows.map(([c, v]) =>
      `<div class="mrow"><span class="name">${icon(EXP_ICON[c] || 'fa-box')} ${esc(c)}</span><span class="val">${inr(v)}</span>
        <span class="meter" aria-hidden="true"><span style="width:${pct(v, maxCat)}%"></span></span></div>`).join('')}</div></div>` : '';

    const rows = Object.keys(groups).map(d => `<div class="group-label">${esc(fmtDay(d))} · ${inr(sum(groups[d], 'Amount'))}</div>
      <div class="card rows">${groups[d].map(expenseRow).join('')}</div>`).join('');

    return `<div class="page-head"><div><h1>Office kharcha</h1><p>${esc(monthLabel(ym))}</p></div>
        ${canDo('addExpense') ? `<button type="button" class="btn btn-primary" data-act="addExpense">${icon('fa-plus')} Kharcha</button>` : ''}</div>
      <div class="row-between" style="margin-bottom:14px">
        <div class="month-switch">
          <button type="button" class="icon-btn" data-act="month" data-val="-1" aria-label="Pichhla mahina">${icon('fa-chevron-left')}</button>
          <strong>${esc(monthLabel(ym))}</strong>
          <button type="button" class="icon-btn" data-act="month" data-val="1" aria-label="Agla mahina" ${ym >= cur ? 'disabled' : ''}>${icon('fa-chevron-right')}</button>
        </div>
        ${S.user.role === 'ADMIN' ? `<button type="button" class="btn btn-ghost btn-sm" data-act="exportMonthExp">${icon('fa-download')} CSV</button>` : ''}
      </div>
      <div class="stats stats-3">
        ${stat('Is mahine total', inr(total), prev ? `${diff >= 0 ? '▲' : '▼'} ${inr(Math.abs(diff))} pichhle mahine se` : '', { hero: true })}
        ${stat('Entries', list.length, '')}
        ${stat('Sabse zyada', catRows.length ? esc(catRows[0][0].split(' / ')[0]) : '—', catRows.length ? inr(catRows[0][1]) : '')}
      </div>
      <div class="mt-16">${breakdown}</div>
      ${section('Entries', list.length, '', list.length ? rows : emptyBox('fa-receipt', 'Is mahine koi kharcha nahi', '', canDo('addExpense') ? `<button type="button" class="btn btn-primary" data-act="addExpense">${icon('fa-plus')} Kharcha add karein</button>` : ''))}`;
  }
  function canDeleteOwn(r) {
    if (S.user.role === 'ADMIN') return true;
    return r.Added_By === S.user.name && String(r.Timestamp || '').slice(0, 10) === today();
  }
  function expenseRow(e) {
    const del = canDo('deleteExpense') && canDeleteOwn(e) && e.Exp_ID;
    return `<div class="row"><span class="row-icon">${icon(EXP_ICON[e.Category] || 'fa-box')}</span>
      <span class="row-main"><span class="row-title">${esc(e.Description)}</span><span class="row-sub">${metaLine([e.Category, e.Added_By ? 'by ' + e.Added_By : ''])}</span></span>
      <span class="row-amt out">−${inr(e.Amount)}</span>
      ${del ? `<button type="button" class="icon-btn" data-act="delExpense" data-id="${esc(e.Exp_ID)}" aria-label="Ye kharcha hatayein">${icon('fa-trash-can')}</button>` : ''}</div>`;
  }

  // ---------------------------------------------------------------
  // VIEW: ADMIN DASHBOARD
  // ---------------------------------------------------------------
  const PERIODS = [['TODAY', 'Aaj'], ['WEEK', '7 din'], ['MONTH', 'Is mahine'], ['LASTMONTH', 'Pichhla mahina'], ['ALL', 'Sab'], ['CUSTOM', 'Custom']];
  function periodRange() {
    const t = today(), ym = t.slice(0, 7);
    switch (S.period) {
      case 'TODAY': return { from: t, to: t, label: 'Aaj' };
      case 'WEEK': return { from: addDays(t, -6), to: t, label: 'Pichhle 7 din' };
      case 'LASTMONTH': { const p = shiftMonth(ym, -1); return { from: p + '-01', to: lastDayOf(p), label: monthLabel(p) }; }
      case 'ALL': return { from: '', to: '', label: 'Shuru se ab tak' };
      case 'CUSTOM': return { from: S.from, to: S.to, label: `${S.from ? fmtDate(S.from) : 'Shuru'} – ${S.to ? fmtDate(S.to) : 'Aaj'}` };
      default: return { from: ym + '-01', to: t, label: monthLabel(ym) };
    }
  }
  function inPeriodFn() {
    const P = periodRange();
    return iso => { const d = String(iso || '').slice(0, 10); return !!d && (!P.from || d >= P.from) && (!P.to || d <= P.to); };
  }

  function viewDashboard() {
    const t = today();
    const P = periodRange();
    const inP = inPeriodFn();
    const leads = D.leads(), calls = D.calls(), clients = D.clients(), pays = D.payments(), exps = D.expenses();
    const pCalls = calls.filter(c => inP(c.Call_Date));
    const keyOf = c => c.Lead_ID || normPhone(c.Phone);
    const uniq = new Set(pCalls.map(keyOf)).size;
    const deals = new Set(pCalls.filter(isDeal).map(keyOf)).size;
    const newLeads = leads.filter(l => inP(l.Date)).length;
    const conv = uniq ? Math.round(deals / uniq * 100) : null;
    const collected = sum(pays.filter(p => inP(p.Pay_Date)), 'Amount');
    const spent = sum(exps.filter(e => inP(e.Exp_Date)), 'Amount');
    const net = collected - spent;
    const dues = sum(clients, 'Pending_Amount');
    const monthly = clients.filter(c => c.Billing_Type === 'Monthly' && c.Work_Status !== 'Completed' && (!c.End_Date || c.End_Date >= t));
    const mrr = sum(monthly, 'Monthly_Fee');
    const adsBal = sum(clients, 'Ads_Balance');
    const adsShort = clients.filter(c => num(c.Ads_Balance) < 0);
    const newClients = clients.filter(c => inP(c.Deal_Date)).length;

    const act = leads.filter(isActive);
    const pipe = [
      ['OVERDUE', 'Overdue', act.filter(l => dueOf(l) < t).length, '#dc2626'],
      ['QUEUE', 'Aaj due', act.filter(l => dueOf(l) <= t).length, '#4f46e5'],
      ['FOLLOW', 'Follow-up', leads.filter(l => l.Status === ST.FOLLOW).length, '#d97706'],
      ['NOPICK', 'Not picked', leads.filter(l => l.Status === ST.NOPICK).length, '#64748b'],
      ['NEW', 'Nayi', leads.filter(l => !l.Status || l.Status === ST.NEW).length, '#2563eb'],
      ['DONE', 'Deal done', leads.filter(l => l.Status === ST.DONE).length, '#059669']
    ];

    // 14-day series
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(addDays(t, -i));
    const callSeries = days.map(d => ({ iso: d, value: calls.filter(c => c.Call_Date === d).length }));
    const paySeries = days.map(d => ({ iso: d, value: sum(pays.filter(p => p.Pay_Date === d), 'Amount') }));

    const topDues = clients.filter(c => num(c.Pending_Amount) > 0).sort((a, b) => num(b.Pending_Amount) - num(a.Pending_Amount)).slice(0, 5);

    const sheetUrl = safeUrl(S.data && S.data.sheetUrl);
    return `<div class="page-head"><div><h1>Dashboard</h1><p>${esc(P.label)} · ${esc(fmtDay(t))}</p></div>
        ${sheetUrl ? `<a class="btn btn-ghost btn-sm" href="${esc(sheetUrl)}" target="_blank" rel="noopener">${icon('fa-table')} Google Sheet</a>` : ''}</div>
      <div class="period">
        <div class="chips" role="group" aria-label="Time period">${PERIODS.map(([id, label]) => chip('period', id, label, null, S.period === id)).join('')}</div>
        ${S.period === 'CUSTOM' ? `<div class="period-dates">
          <div class="field"><label for="pFrom">Se</label><input id="pFrom" type="date" data-change="from" value="${esc(S.from)}" max="${t}"></div>
          <div class="field"><label for="pTo">Tak</label><input id="pTo" type="date" data-change="to" value="${esc(S.to)}" max="${t}"></div></div>` : ''}
      </div>

      <h2 class="section-title" style="margin-bottom:10px">${icon('fa-indian-rupee-sign')} Paisa</h2>
      <div class="stats">
        ${stat('Collection', inr(collected), esc(P.label), { hero: true, title: 'Is period mein clients se mila payment' })}
        ${stat('Office kharcha', inr(spent), esc(P.label))}
        ${stat('Net (collection − kharcha)', inr(net), net >= 0 ? 'Profit' : 'Loss', { tone: net >= 0 ? 'ok' : 'bad' })}
        ${stat('Baaki dues (abhi)', inr(dues), `${clients.filter(c => num(c.Pending_Amount) > 0).length} clients`, { tone: dues > 0 ? 'bad' : '', act: 'go', val: 'clients' })}
      </div>
      <div class="stats stats-3 mt-12">
        ${stat('Monthly recurring (MRR)', inr(mrr), `${monthly.length} monthly clients`)}
        ${stat('Naye clients', newClients, esc(P.label))}
        ${stat('Ads wallet balance', inr(adsBal), adsShort.length ? `${adsShort.length} client ka spend zyada` : 'Client ka ad paisa − spend', { tone: adsBal < 0 ? 'bad' : '' })}
      </div>

      <h2 class="section-title" style="margin:26px 0 10px">${icon('fa-phone-volume')} Sales</h2>
      <div class="stats">
        ${stat('Nayi leads', newLeads, esc(P.label))}
        ${stat('Calls', pCalls.length, `${uniq} alag leads ko`)}
        ${stat('Deals', deals, esc(P.label), { tone: 'ok' })}
        ${stat('Conversion', conv == null ? '—' : conv + '%', 'Deals ÷ jinko call hua', { title: 'Is period mein jitni alag leads ko call hua, unmein se kitni Deal Done hui' })}
      </div>
      ${section('Abhi ki pipeline', null, '', `<div class="pipe">${pipe.map(([id, label, n, color]) =>
        `<button type="button" class="pipe-item" data-act="pipe" data-val="${id}"><b>${n}</b><span><i class="dot" style="background:${color}"></i>${esc(label)}</span></button>`).join('')}</div>`)}

      <div class="section" style="display:grid;gap:12px">
        ${columnChart({ title: 'Roz ki calls', series: callSeries, fmt: v => `${v} calls`, axis: v => String(v), minTop: 4, empty: 'Pichle 14 din mein koi call log nahi hui' })}
        ${columnChart({ title: 'Roz ki collection', series: paySeries, fmt: v => inr(v), axis: v => inrShort(v), minTop: 1000, empty: 'Pichle 14 din mein koi payment nahi aaya' })}
      </div>

      ${section('Team performance', null, '', teamTable(inP))}
      ${section('Sabse zyada baaki', topDues.length, '', topDues.length ? `<div class="card rows">${topDues.map(c => `<button type="button" class="row row-btn" data-act="client" data-id="${esc(c.Client_ID)}">
          <span class="row-main"><span class="row-title">${esc(c.Business_Name)}</span><span class="row-sub">${metaLine([svcShort(c.Service), c.Work_Status])}</span></span>
          <span class="row-amt out">${inr(c.Pending_Amount)}</span>${icon('fa-chevron-right muted')}</button>`).join('')}</div>` : emptyBox('fa-circle-check', 'Koi payment baaki nahi', ''))}
      ${section('Activity', null, '', activityFeed(inP), `<span class="muted small">${esc(P.label)}</span>`)}
      ${section('Data export (CSV)', null, '', `<div class="card card-pad"><p class="muted small" style="margin-bottom:10px">Excel / Google Sheets mein khulega. Calls, payments aur kharcha selected period ke hain.</p>
        <div class="btn-row">${[['leads', 'Leads'], ['calls', 'Calls'], ['clients', 'Clients'], ['payments', 'Payments'], ['expenses', 'Kharcha']].map(([k, l]) =>
          `<button type="button" class="btn btn-ghost btn-sm" data-act="exportCsv" data-val="${k}">${icon('fa-download')} ${l}</button>`).join('')}</div></div>`)}`;
  }

  function niceTop(v, minTop) {
    v = Math.max(v, minTop || 1);
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 4, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  function columnChart({ title, series, fmt, axis, minTop, empty }) {
    const vals = series.map(s => s.value);
    const max = Math.max(0, ...vals);
    const top = niceTop(max, minTop);
    const total = vals.reduce((a, b) => a + b, 0);
    const maxIdx = max > 0 ? vals.lastIndexOf(max) : -1;
    const n = series.length;
    const cap = `<figcaption class="chart-cap"><span class="chart-title">${esc(title)}</span>
        <span class="chart-total">${esc(fmtDate(series[0].iso))} – ${esc(fmtDate(series[n - 1].iso))} · Total ${esc(fmt(total))}</span></figcaption>`;
    if (!total) return `<figure class="card chart">${cap}<p class="chart-empty">${icon('fa-chart-column')} ${esc(empty || 'Is period mein koi data nahi')}</p></figure>`;
    const grid = [0, top / 2, top].map(v => `<div class="gridline" style="bottom:${(v / top) * 100}%"><span>${esc(axis(v))}</span></div>`).join('');
    const cols = series.map((s, i) => {
      const h = s.value > 0 ? Math.max(1.5, (s.value / top) * 100) : 0;
      const tip = `${fmtDay(s.iso)}: ${fmt(s.value)}`;
      return `<div class="col" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}">
        ${h ? `<div class="bar" style="height:${h}%"></div>` : ''}
        ${i === maxIdx ? `<span class="bar-label" style="bottom:calc(${h}% + 3px)">${esc(axis(s.value))}</span>` : ''}</div>`;
    }).join('');
    const xs = series.map((s, i) => `<span>${(n - 1 - i) % 2 === 0 ? +s.iso.slice(8) : ''}</span>`).join('');
    const table = `<details class="chart-table"><summary>Table dekhein</summary><div class="table-wrap"><table class="data">
      <thead><tr><th>Din</th><th class="num">${esc(title)}</th></tr></thead><tbody>
      ${series.slice().reverse().map(s => `<tr><td>${esc(fmtDay(s.iso))}</td><td class="num">${esc(fmt(s.value))}</td></tr>`).join('')}</tbody></table></div></details>`;
    return `<figure class="card chart">${cap}
      <div class="plot">${grid}<div class="cols">${cols}</div></div><div class="xaxis" aria-hidden="true">${xs}</div>${table}</figure>`;
  }

  function teamTable(inP) {
    const names = new Set(D.team().map(m => m.name));
    const roleOf = {};
    D.team().forEach(m => { roleOf[m.name] = m.role; });
    const add = n => { if (n) names.add(n); };
    D.calls().forEach(c => add(c.Called_By)); D.payments().forEach(p => add(p.Added_By)); D.work().forEach(w => add(w.Added_By));
    const rows = [...names].map(n => {
      const calls = D.calls().filter(c => c.Called_By === n && inP(c.Call_Date));
      return {
        n, role: ROLE_LABEL[roleOf[n]] || '—',
        calls: calls.length, deals: calls.filter(isDeal).length,
        leads: D.leads().filter(l => l.Added_By === n && inP(l.Date)).length,
        pay: sum(D.payments().filter(p => p.Added_By === n && inP(p.Pay_Date)), 'Amount'),
        work: D.work().filter(w => w.Added_By === n && inP(w.Work_Date)).length,
        exp: D.expenses().filter(e => e.Added_By === n && inP(e.Exp_Date)).length
      };
    });
    if (!rows.length) return emptyBox('fa-users', 'Team data nahi hai', '');
    return `<div class="card table-wrap"><table class="data"><thead><tr><th>Naam</th><th>Role</th><th class="num">Calls</th><th class="num">Deals</th>
      <th class="num">Leads add</th><th class="num">Payment (₹)</th><th class="num">Kaam log</th><th class="num">Kharcha entry</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><strong>${esc(r.n)}</strong></td><td>${esc(r.role)}</td><td class="num">${r.calls}</td><td class="num">${r.deals}</td>
        <td class="num">${r.leads}</td><td class="num">${inr(r.pay)}</td><td class="num">${r.work}</td><td class="num">${r.exp}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function activityFeed(inP) {
    const items = [];
    D.calls().forEach(c => { if (inP(c.Call_Date)) items.push({ k: stampKey(c), type: 'CALLS', tone: (STATUS_META[c.Outcome] || {}).tone || 't-gray', ic: 'fa-phone', title: c.Business_Name, sub: `${c.Called_By || 'Sales'} · ${(STATUS_META[c.Outcome] || {}).label || c.Outcome}`, body: c.Notes && c.Notes !== '(Call nahi utha)' ? c.Notes : '', act: c.Lead_ID ? ['lead', c.Lead_ID] : null }); });
    D.returns().forEach(r => { if (inP(r.Call_Date)) items.push({ k: stampKey(r), type: 'RET', tone: 't-violet', ic: 'fa-rotate-left', title: r.Business_Name, sub: `${r.Called_By || 'Ops'} · Sales ko wapas bheja`, body: r.Notes || '', act: r.Lead_ID ? ['lead', r.Lead_ID] : null }); });
    D.payments().forEach(p => { if (inP(p.Pay_Date)) items.push({ k: stampKey(p), type: 'PAY', tone: 't-ok', ic: 'fa-indian-rupee-sign', title: `${inr(p.Amount)} mila — ${p.Business_Name}`, sub: metaLine([p.Mode, p.Added_By]), raw: true, body: p.Note, act: ['client', p.Client_ID] }); });
    D.work().forEach(w => { if (inP(w.Work_Date)) items.push({ k: stampKey(w), type: 'WORK', tone: 't-info', ic: 'fa-screwdriver-wrench', title: w.Business_Name, sub: metaLine([w.Added_By, w.Status]), raw: true, body: w.Update_Text, act: ['client', w.Client_ID] }); });
    D.expenses().forEach(e => { if (inP(e.Exp_Date)) items.push({ k: stampKey(e), type: 'EXP', tone: 't-bad', ic: 'fa-receipt', title: `${inr(e.Amount)} kharcha — ${e.Description}`, sub: metaLine([e.Category, e.Added_By]), raw: true, body: '' }); });
    D.leads().forEach(l => { if (inP(l.Date)) items.push({ k: (l.Date || '') + ' 00:00', type: 'LEADS', tone: 't-brand', ic: 'fa-user-plus', title: `Nayi lead — ${l.Business_Name}`, sub: metaLine([l.Added_By, l.Source]), raw: true, body: '', act: ['lead', l.Lead_ID] }); });
    const F = [['ALL', 'Sab'], ['CALLS', 'Calls'], ['LEADS', 'Leads'], ['PAY', 'Payments'], ['WORK', 'Kaam'], ['EXP', 'Kharcha']];
    const counts = {}; F.forEach(([id]) => { counts[id] = id === 'ALL' ? items.length : items.filter(i => i.type === id).length; });
    const list = items.filter(i => S.feedFilter === 'ALL' || i.type === S.feedFilter).sort((a, b) => String(b.k).localeCompare(String(a.k)));
    const shown = list.slice(0, S.feedLimit);
    return `<div class="chips" role="group" aria-label="Activity filter" style="margin-bottom:10px">${F.map(([id, l]) => chip('feed', id, l, counts[id], S.feedFilter === id)).join('')}</div>
      ${shown.length ? `<div class="card card-pad"><ul class="timeline">${shown.map(i => `<li class="tl-item">
        <div class="tl-head">${badge(i.tone, i.ic, ({ CALLS: 'Call', RET: 'Deal wapas', PAY: 'Payment', WORK: 'Kaam', EXP: 'Kharcha' })[i.type] || 'Lead')}<span>${esc(fmtStamp(i.k.endsWith(' 00:00') ? i.k.slice(0, 10) : i.k))}</span></div>
        <div class="tl-body">${i.act ? `<button type="button" class="link-btn" style="font-size:15px;text-align:left" data-act="${i.act[0]}" data-id="${esc(i.act[1])}">${esc(i.title)}</button>` : esc(i.title)}</div>
        <div class="tl-foot">${i.raw ? i.sub : esc(i.sub)}${i.body ? ` — ${esc(i.body)}` : ''}</div></li>`).join('')}</ul>
        ${list.length > shown.length ? `<div class="more-wrap"><button type="button" class="btn btn-ghost btn-sm" data-act="moreFeed">Aur dikhayein (${list.length - shown.length})</button></div>` : ''}</div>`
        : emptyBox('fa-clock-rotate-left', 'Is period mein koi activity nahi', '')}`;
  }

  // ---------------------------------------------------------------
  // SHEET (dialog) HELPERS
  // ---------------------------------------------------------------
  function openSheet({ title, sub = '', body, onMount, ctx = null }) {
    const dlg = $('#sheet');
    // Detail sheet se form khula ho to save ke baad wapas detail par aana hai
    if (ctx && ctx.type === 'form') S.back = dlg.open && S.sheet && S.sheet.type !== 'form' ? S.sheet : null;
    else S.back = null;
    S.sheet = ctx;
    $('#sheetTitle').textContent = title;
    $('#sheetSub').textContent = sub;
    const b = $('#sheetBody');
    b.innerHTML = body;
    b.scrollTop = 0;
    if (!dlg.open) {
      dlg.showModal();
      history.pushState({ sheet: true }, '');
    }
    $('#sheetTitle').focus({ preventScroll: true });
    if (onMount) onMount(b);
  }
  function closeSheet(silent) {
    const dlg = $('#sheet');
    if (dlg.open) dlg.close();
    S.sheet = null;
    S.back = null;
    if (silent && history.state && history.state.sheet) history.replaceState(null, '');
  }
  function refreshSheet() {
    const c = S.sheet;
    if (!c) return;
    if (c.type === 'lead') { if (leadById(c.id)) sheetLead(c.id); else closeSheet(); }
    if (c.type === 'client') { if (clientById(c.id)) sheetClient(c.id, c.tab); else closeSheet(); }
  }
  function confirmBox(msg, { yes = 'Haan', no = 'Nahi', danger = true, title = 'Pakka?' } = {}) {
    return new Promise(resolve => {
      const d = $('#confirmDlg');
      $('#confirmTitle').textContent = title;
      $('#confirmMsg').textContent = msg;
      const y = $('#confirmYes'), n = $('#confirmNo');
      y.textContent = yes; n.textContent = no;
      y.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
      const done = v => { y.onclick = n.onclick = null; d.oncancel = null; if (d.open) d.close(); resolve(v); };
      y.onclick = () => done(true);
      n.onclick = () => done(false);
      d.oncancel = e => { e.preventDefault(); done(false); };
      d.showModal();
      n.focus();
    });
  }
  function toast(msg, type = 'ok') {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = `${icon(type === 'err' ? 'fa-circle-exclamation lead' : 'fa-circle-check lead')}<p>${esc(msg)}</p><button type="button" aria-label="Band karein">${icon('fa-xmark')}</button>`;
    el.querySelector('button').onclick = () => el.remove();
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), type === 'err' ? 7000 : 3500);
  }
  function setBusy(btn, on, text = 'Save ho raha hai…') {
    if (!btn) return;
    if (on) {
      btn.dataset.html = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(text)}</span>`;
    } else if (btn.dataset.html != null) {
      btn.disabled = false;
      btn.innerHTML = btn.dataset.html;
      delete btn.dataset.html;
    }
  }

  // form fields
  const fid = name => 'f_' + name;
  function fInput({ name, label, type = 'text', value = '', req = false, attrs = '', hint = '' }) {
    return `<div class="field" data-field="${name}"><label for="${fid(name)}">${esc(label)}${req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>
      <input id="${fid(name)}" name="${name}" type="${type}" value="${esc(value)}" ${req ? 'aria-required="true"' : ''} ${attrs}>
      ${hint ? `<p class="hint">${hint}</p>` : ''}<p class="err" data-err="${name}"></p></div>`;
  }
  function fSelect({ name, label, options, value = '', req = false, attrs = '' }) {
    const opts = options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
    return `<div class="field" data-field="${name}"><label for="${fid(name)}">${esc(label)}${req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>
      <select id="${fid(name)}" name="${name}" ${attrs}>${opts}</select><p class="err" data-err="${name}"></p></div>`;
  }
  function fText({ name, label, value = '', req = false, attrs = '', placeholder = '' }) {
    return `<div class="field" data-field="${name}"><label for="${fid(name)}">${esc(label)}${req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>
      <textarea id="${fid(name)}" name="${name}" rows="3" placeholder="${esc(placeholder)}" ${attrs}>${esc(value)}</textarea><p class="err" data-err="${name}"></p></div>`;
  }
  const formEnd = (label, cls = 'btn-primary') =>
    `<p class="form-error" role="alert"></p><div class="form-actions"><button type="submit" class="btn ${cls} btn-lg btn-block">${label}</button></div>`;
  function clearErrs(form) {
    $$('[data-err]', form).forEach(e => { e.textContent = ''; });
    $$('[aria-invalid]', form).forEach(e => e.removeAttribute('aria-invalid'));
    const fe = $('.form-error', form); if (fe) fe.textContent = '';
  }
  function fieldErr(form, name, msg) {
    const e = $(`[data-err="${name}"]`, form);
    if (e) e.textContent = msg;
    const inp = form.elements[name];
    const el = inp && (inp.length && !inp.tagName ? inp[0] : inp);
    if (el && el.setAttribute) { el.setAttribute('aria-invalid', 'true'); }
    return false;
  }
  function focusFirstErr(form) {
    const el = $('[aria-invalid="true"]', form);
    if (el) el.focus();
  }
  const vals = form => Object.fromEntries(new FormData(form).entries());

  async function submit(form, action, payload, { onDone } = {}) {
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      const r = await api(action, payload);
      const back = S.back;
      toast(r.message || 'Save ho gaya', 'ok');
      render();
      // close + turant reopen karne se history.back() race hota hai, isliye sheet khuli rakh kar content badlo
      if (back) { S.sheet = back; refreshSheet(); } else closeSheet();
      if (onDone) onDone(r);
      return r;
    } catch (e) {
      if (e.code === 'AUTH') return null;
      if (e.res && e.res.duplicate) throw e;
      const fe = $('.form-error', form);
      if (fe) { fe.textContent = e.message; fe.scrollIntoView({ block: 'nearest' }); } else toast(e.message, 'err');
      return null;
    } finally {
      if (form.isConnected) setBusy(btn, false);
    }
  }

  // ---------------------------------------------------------------
  // SHEETS: LEADS
  // ---------------------------------------------------------------
  function sheetLead(id) {
    const l = leadById(id);
    if (!l) return toast('Lead nahi mili.', 'err');
    const m = STATUS_META[l.Status] || STATUS_META[ST.NEW];
    const calls = callsOfLead(l);
    const active = isActive(l);
    const client = l.Status === ST.DONE ? D.clients().find(c => c.Lead_ID === l.Lead_ID) : null;
    const lid = esc(l.Lead_ID);
    const lastCallDate = [l.Last_Call_Date, calls[0] && calls[0].Call_Date].filter(isISO).sort().pop() || '';
    const history = historyOfLead(l);
    const ret = pendingReturn(l);
    const hist = history.length ? `<ul class="timeline">${history.map(c => {
      const cm = isDeal(c) || c.Outcome !== ST.DONE ? (STATUS_META[c.Outcome] || {}) : { tone: 't-gray', icon: 'fa-ban', label: 'Deal done — baad mein cancel hua' };
      return `<li class="tl-item ${cm.tone === 't-ok' ? 'ok' : cm.tone === 't-warn' ? 'warn' : cm.tone === 't-bad' ? 'bad' : ''}">
        <div class="tl-head">${badge(cm.tone || 't-gray', cm.icon, cm.label || c.Outcome)}<span>${esc(fmtStamp(c.Timestamp || c.Call_Date))}</span></div>
        <div class="tl-body">${esc(c.Notes || '—')}</div>
        <div class="tl-foot">${metaLine([c.Called_By ? 'by ' + c.Called_By : '', isISO(c.Next_Followup) ? 'Next: ' + fmtDate(c.Next_Followup) : ''])}</div></li>`;
    }).join('')}</ul>` : `<p class="muted">Abhi tak koi call log nahi hua.</p>`;

    openSheet({
      title: l.Business_Name,
      sub: metaLine([l.Client_Name, l.Area]),
      ctx: { type: 'lead', id },
      body: `${ret ? `<div class="callout t-violet" style="margin-bottom:12px">${icon('fa-rotate-left')}<span><strong>${esc(ret.Called_By || 'Ops')} ne wapas bheja · ${esc(relDay(ret.Call_Date))}:</strong> ${esc(ret.Notes || '')}</span></div>` : ''}
        <div class="badges" style="margin-bottom:14px">${badge(m.tone, m.icon, m.label)}${active ? badge(dueOf(l) < today() ? 't-bad' : 't-gray', 'fa-calendar', 'Next call: ' + relDay(dueOf(l))) : ''}</div>
        <div class="btn-row">
          <a class="btn btn-soft" href="${telHref(l.Phone)}">${icon('fa-phone')} ${esc(fmtPhone(l.Phone))}</a>
          <a class="btn btn-wa" href="${esc(waHref(l.Phone, waText(l)))}" target="_blank" rel="noopener">${icon('fa-whatsapp', 'fa-brands')} WhatsApp</a>
        </div>
        ${active && canDo('logCall') ? `<button type="button" class="btn btn-primary btn-lg btn-block mt-12" data-act="logCall" data-id="${lid}">${icon('fa-pen')} Call ka result likhein</button>` : ''}
        ${client ? `<button type="button" class="btn btn-ghost btn-block mt-12" data-act="client" data-id="${esc(client.Client_ID)}">${icon('fa-briefcase')} Client dekhein (${esc(client.Work_Status)})</button>` : ''}
        <div class="panel mt-16"><dl class="kv">
          <div><dt>Service</dt><dd>${esc(svcShort(l.Service))}</dd></div>
          <div><dt>Budget</dt><dd>${esc(l.Budget || '—')}</dd></div>
          <div><dt>Source</dt><dd>${esc(l.Source || '—')}</dd></div>
          <div><dt>Lead date</dt><dd>${esc(fmtDate(l.Date))}${l.Added_By ? ` <span class="muted small">by ${esc(l.Added_By)}</span>` : ''}</dd></div>
          <div><dt>Total calls</dt><dd>${Math.max(num(l.Call_Count), calls.length)}</dd></div>
          <div><dt>Last call</dt><dd>${esc(lastCallDate ? relDay(lastCallDate) : '—')}</dd></div>
          ${l.Remarks ? `<div class="full"><dt>Requirement / Note</dt><dd style="font-weight:500">${esc(l.Remarks)}</dd></div>` : ''}
        </dl></div>
        <h3 class="section-title" style="margin:20px 0 12px">Call history <span class="count">${history.length}</span></h3>
        ${hist}
        <div class="danger-zone btn-row">
          ${canDo('editLead') ? `<button type="button" class="btn btn-ghost" data-act="editLead" data-id="${lid}">${icon('fa-pen-to-square')} Details edit</button>` : ''}
          ${canDo('deleteLead') ? `<button type="button" class="btn btn-danger-ghost" data-act="deleteLead" data-id="${lid}">${icon('fa-trash-can')} Lead delete</button>` : ''}
        </div>`
    });
  }

  function sheetLeadForm(id) {
    const l = id ? leadById(id) : null;
    if (id && !l) return toast('Lead nahi mili.', 'err');
    const cfg = D.cfg();
    const t = today();
    const svcList = services().map(s => [s.name, s.label + (s.fee ? ` — ${inr(s.fee)}${s.billing === 'Monthly' ? '/mo' : ''}` : '')]);
    const svc = l ? l.Service : (services()[1] || services()[0] || {}).name;
    const budgets = cfg.budgets || [];
    const customBudget = l && l.Budget && !budgets.includes(l.Budget);
    const budgetVal = l ? (customBudget ? 'Custom Budget' : l.Budget) : ((svcByName(svc) || {}).budget || budgets[0]);
    const active = !l || isActive(l);
    openSheet({
      title: l ? 'Lead edit karein' : 'Nayi lead',
      sub: l ? l.Business_Name : 'Lead save hote hi call queue mein aa jayegi',
      ctx: { type: 'form' },
      body: `<form class="form" data-form="lead" novalidate ${l ? `data-id="${esc(l.Lead_ID)}"` : ''}>
        ${fInput({ name: 'businessName', label: 'Business / Shop ka naam', value: l ? l.Business_Name : '', req: true, attrs: 'maxlength="120" autocomplete="off" placeholder="jaise: Sharma Dental Clinic"' })}
        ${fInput({ name: 'phone', label: 'Mobile number', type: 'tel', value: l ? l.Phone : '', req: true, attrs: 'inputmode="numeric" maxlength="16" autocomplete="off" placeholder="10 digit"' })}
        <p class="form-warn" data-dup></p>
        <div class="grid-2">
          ${fInput({ name: 'clientName', label: 'Owner ka naam', value: l ? l.Client_Name : '', attrs: 'maxlength="80" autocomplete="off"' })}
          ${fInput({ name: 'area', label: 'Area / Locality', value: l ? l.Area : '', attrs: 'maxlength="80" autocomplete="off" placeholder="jaise: Boring Road"' })}
        </div>
        ${fSelect({ name: 'service', label: 'Service package', options: svcList, value: svc, req: true })}
        <div class="grid-2">
          ${fSelect({ name: 'budget', label: 'Client ka budget', options: budgets, value: budgetVal })}
          ${fSelect({ name: 'source', label: 'Lead kahan se aayi', options: cfg.sources || [], value: l ? l.Source : (cfg.sources || [])[0] })}
        </div>
        <div data-custom-budget ${customBudget ? '' : 'hidden'}>${fInput({ name: 'budgetCustom', label: 'Custom budget likhein', value: customBudget ? l.Budget : '', attrs: 'maxlength="60" placeholder="jaise: ₹15,000 / month"' })}</div>
        <div class="grid-2">
          ${l ? '' : fInput({ name: 'date', label: 'Lead date', type: 'date', value: t, attrs: `max="${t}"` })}
          ${active ? fInput({ name: 'nextFollowup', label: l ? 'Next call date' : 'Pehli call kab?', type: 'date', value: l ? dueOf(l) : t, attrs: `min="${t}"` }) : ''}
        </div>
        ${fText({ name: 'remarks', label: 'Requirement / note', value: l ? l.Remarks : '', attrs: 'maxlength="500"', placeholder: 'Client ko kya chahiye, kab free hai…' })}
        ${formEnd(l ? 'Changes save karein' : `${icon('fa-plus')} Lead save karein`)}
      </form>`,
      onMount(b) {
        const form = $('form', b);
        const dupBox = $('[data-dup]', form);
        const checkDup = () => {
          const ph = normPhone(form.elements.phone.value);
          const dup = validPhone(ph) && D.leads().find(x => normPhone(x.Phone) === ph && (!l || x.Lead_ID !== l.Lead_ID));
          dupBox.innerHTML = dup ? `${icon('fa-triangle-exclamation')} Ye number pehle se hai: <strong>${esc(dup.Business_Name)}</strong> (${esc((STATUS_META[dup.Status] || {}).label || dup.Status)})
            <button type="button" class="link-btn" data-act="lead" data-id="${esc(dup.Lead_ID)}">Wo lead kholein</button>` : '';
        };
        form.elements.phone.addEventListener('input', checkDup);
        checkDup();
        form.elements.service.addEventListener('change', () => {
          const s = svcByName(form.elements.service.value);
          if (s && s.budget && budgets.includes(s.budget)) { form.elements.budget.value = s.budget; toggleCustom(); }
        });
        const toggleCustom = () => { $('[data-custom-budget]', form).hidden = form.elements.budget.value !== 'Custom Budget'; };
        form.elements.budget.addEventListener('change', toggleCustom);
      }
    });
  }

  async function onLeadSubmit(form, force = false) {
    clearErrs(form);
    const v = vals(form);
    const id = form.dataset.id;
    const phone = normPhone(v.phone);
    let ok = true;
    if (!v.businessName.trim()) ok = fieldErr(form, 'businessName', 'Business ka naam likhein.');
    if (!validPhone(phone)) ok = fieldErr(form, 'phone', 'Sahi 10-digit mobile number dalein (6, 7, 8 ya 9 se shuru).');
    let budget = v.budget;
    if (budget === 'Custom Budget' && v.budgetCustom && v.budgetCustom.trim()) budget = v.budgetCustom.trim();
    if (v.nextFollowup && v.nextFollowup < today()) ok = fieldErr(form, 'nextFollowup', 'Aaj ya aage ki date chunein.');
    if (v.date && v.date > today()) ok = fieldErr(form, 'date', 'Aage ki date nahi ho sakti.');
    if (!ok) return focusFirstErr(form);
    const payload = {
      businessName: v.businessName.trim(), phone, clientName: (v.clientName || '').trim(), area: (v.area || '').trim(),
      service: v.service, budget, source: v.source, remarks: (v.remarks || '').trim(), nextFollowup: v.nextFollowup || '', date: v.date || ''
    };
    if (id) { payload.leadId = id; return submit(form, 'editLead', payload); }
    payload.forceAdd = force;
    try {
      await submit(form, 'addLead', payload);
    } catch (e) {
      if (e.res && e.res.duplicate) {
        const yes = await confirmBox(e.res.message + ' Kya phir bhi nayi lead add karni hai?', { yes: 'Haan, add karo', danger: false, title: 'Duplicate number' });
        if (yes) onLeadSubmit(form, true);
      }
    }
  }

  function sheetLogCall(id) {
    const l = leadById(id);
    if (!l) return toast('Lead nahi mili.', 'err');
    if (l.Status === ST.DONE) return toast('Ye lead pehle hi Deal Done hai.', 'err');
    const t = today();
    const ret = pendingReturn(l);
    const last = ret || callsOfLead(l)[0];
    const svc = svcByName(l.Service) || services()[0] || {};
    const quick = [['Aaj', 0], ['Kal', 1], ['2 din', 2], ['3 din', 3], ['1 hafta', 7]];
    openSheet({
      title: 'Call ka result',
      sub: `${l.Business_Name} · ${fmtPhone(l.Phone)}`,
      ctx: { type: 'form' },
      body: `<form class="form" data-form="logCall" data-id="${esc(l.Lead_ID)}" novalidate>
        ${last || l.Remarks ? `<div class="callout t-gray">${icon('fa-comment', 'fa-regular')}<div><strong>${ret ? esc(ret.Called_By || 'Ops') + ' ne wapas bheja' : 'Pichhli baat'}${last ? ' · ' + esc(relDay(last.Call_Date)) : ''}:</strong> ${esc(last && last.Notes ? last.Notes : l.Remarks)}</div></div>` : ''}
        <fieldset><legend>Client ne kya kaha? <span class="req" aria-hidden="true">*</span></legend>
          <div class="tiles">${OUTCOME_TILES.map(o => `<label class="tile"><input type="radio" name="outcome" value="${esc(o.value)}">
            <span><i class="fa-solid ${o.icon}" aria-hidden="true" style="background:${o.bg};color:${o.fg}"></i><span>${esc(o.label)}<small>${esc(o.sub)}</small></span></span></label>`).join('')}</div>
          <p class="err" data-err="outcome"></p></fieldset>
        <div class="field" data-show="next" hidden>
          <span class="label" id="nextLbl">Agli call kab karni hai?</span>
          <div class="chips" role="group" aria-labelledby="nextLbl">${quick.map(([lb, n]) => `<button type="button" class="chip chip-sm" data-quick="${addDays(t, n)}" aria-pressed="false">${lb}</button>`).join('')}</div>
          <input type="date" name="nextFollowup" min="${t}" value="${addDays(t, 1)}" aria-labelledby="nextLbl">
          <p class="err" data-err="nextFollowup"></p>
        </div>
        <div class="field"><label for="f_notes">Kya baat hui? <span class="req" data-notes-req aria-hidden="true">*</span></label>
          <textarea id="f_notes" name="notes" rows="3" maxlength="1000" placeholder="Client ne kya bola, kya bhejna hai, kab free hain…"></textarea>
          <p class="err" data-err="notes"></p></div>
        <div class="sub-box" data-show="deal" hidden>
          <p class="sub-box-title">${icon('fa-handshake')} Deal details — Ops team ko jayegi</p>
          ${fSelect({ name: 'dealService', label: 'Final service', options: services().map(s => [s.name, s.label]), value: svc.name })}
          <fieldset><legend>Billing</legend><div class="tiles cols-2-sm">
            <label class="tile"><input type="radio" name="billing" value="Monthly" ${svc.billing !== 'One-time' ? 'checked' : ''}><span>Har mahine</span></label>
            <label class="tile"><input type="radio" name="billing" value="One-time" ${svc.billing === 'One-time' ? 'checked' : ''}><span>Ek baar (one-time)</span></label></div></fieldset>
          <div class="grid-2">
            ${fInput({ name: 'dealAmount', label: svc.billing === 'One-time' ? 'Total deal amount (₹)' : 'Monthly fee (₹)', type: 'number', value: svc.fee || '', attrs: 'inputmode="numeric" min="0" step="1"' })}
            ${fInput({ name: 'dealStart', label: 'Kaam / billing start', type: 'date', value: t })}
          </div>
        </div>
        ${formEnd('Save karein')}
      </form>`,
      onMount(b) {
        const form = $('form', b);
        const btn = $('[type=submit]', form);
        const setDate = iso => {
          form.elements.nextFollowup.value = iso;
          $$('[data-quick]', form).forEach(c => c.setAttribute('aria-pressed', c.dataset.quick === iso ? 'true' : 'false'));
        };
        $$('[data-quick]', form).forEach(c => c.addEventListener('click', () => setDate(c.dataset.quick)));
        form.elements.nextFollowup.addEventListener('change', () => setDate(form.elements.nextFollowup.value));
        const sync = () => {
          const o = (form.querySelector('[name=outcome]:checked') || {}).value;
          $('[data-show=next]', form).hidden = !(o === ST.FOLLOW || o === ST.NOPICK);
          $('[data-show=deal]', form).hidden = o !== ST.DONE;
          $('[data-notes-req]', form).hidden = o === ST.NOPICK;
          btn.innerHTML = o === ST.DONE ? `${icon('fa-handshake')} Deal done — Ops ko bhejo` : o === ST.NOTINT ? 'Not interested mark karein' : 'Save karein';
        };
        $$('[name=outcome]', form).forEach(r => r.addEventListener('change', () => {
          sync();
          if (r.value === ST.FOLLOW || r.value === ST.NOPICK) setDate(addDays(t, 1));
        }));
        form.elements.dealService.addEventListener('change', () => {
          const s = svcByName(form.elements.dealService.value);
          if (!s) return;
          form.elements.billing.value = s.billing === 'One-time' ? 'One-time' : 'Monthly';
          if (s.fee) form.elements.dealAmount.value = s.fee;
          amtLabel();
        });
        const amtLabel = () => { $(`label[for="${fid('dealAmount')}"]`, form).textContent = form.elements.billing.value === 'One-time' ? 'Total deal amount (₹)' : 'Monthly fee (₹)'; };
        $$('[name=billing]', form).forEach(r => r.addEventListener('change', amtLabel));
        sync();
      }
    });
  }

  async function onCallSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    const o = v.outcome;
    let ok = true;
    if (!o) ok = fieldErr(form, 'outcome', 'Upar se call ka result chunein.');
    if (o && o !== ST.NOPICK && !(v.notes || '').trim()) ok = fieldErr(form, 'notes', 'Kya baat hui, wo short mein likhein.');
    if ((o === ST.FOLLOW || o === ST.NOPICK) && (!isISO(v.nextFollowup) || v.nextFollowup < today())) ok = fieldErr(form, 'nextFollowup', 'Aaj ya aage ki date chunein.');
    if (o === ST.DONE && !(num(v.dealAmount) > 0)) ok = fieldErr(form, 'dealAmount', 'Deal ka amount likhein.');
    if (!ok) { const first = $('[data-err]:not(:empty)', form); if (first) first.scrollIntoView({ block: 'center' }); return focusFirstErr(form); }
    const payload = { leadId: form.dataset.id, outcome: o, notes: (v.notes || '').trim(), nextFollowup: v.nextFollowup || '' };
    if (o === ST.DONE) payload.deal = { service: v.dealService, billing: v.billing, amount: num(v.dealAmount), startDate: v.dealStart };
    return submit(form, 'logCall', payload);
  }

  // ---------------------------------------------------------------
  // SHEETS: CLIENTS
  // ---------------------------------------------------------------
  function sheetClient(id, tab = 'overview') {
    const c = clientById(id);
    if (!c) return toast('Client nahi mila.', 'err');
    const pays = D.payments().filter(p => p.Client_ID === id).sort((a, b) => String(b.Pay_Date).localeCompare(String(a.Pay_Date)) || byStampDesc(a, b));
    const works = D.work().filter(w => w.Client_ID === id).sort((a, b) => String(b.Work_Date).localeCompare(String(a.Work_Date)) || byStampDesc(a, b));
    const calls = callsOfClient(c);
    const cid = esc(c.Client_ID);
    const ops = canDo('addPayment');
    const tabs = [['overview', 'Overview', null], ['payments', 'Payments', pays.length], ['work', 'Kaam', works.length], ['calls', 'Calls', calls.length]];
    let body = '';
    if (tab === 'overview') {
      const pend = num(c.Pending_Amount), adv = num(c.Advance_Amount);
      const maps = safeUrl(c.Maps_URL);
      const adsBal = num(c.Ads_Balance);
      const sm = STAGE_META[c.Work_Status] || STAGE_META['New Handover'];
      const mm = MODE_META[c.Work_Mode] || MODE_META['Pending Setup'];
      body = `<div class="stats stats-3">
          ${stat('Bill hua', inr(c.Billed_Amount), c.Billing_Type === 'Monthly' ? `${num(c.Cycles)} mahine` : 'One-time')}
          ${stat('Mila', inr(c.Paid_Amount), '', { tone: 'ok' })}
          ${pend > 0 ? stat('Baaki', inr(pend), '', { tone: 'bad' }) : stat(adv > 0 ? 'Advance' : 'Baaki', inr(adv), adv > 0 ? 'Agle bill mein adjust' : 'Clear', { tone: 'ok' })}
        </div>
        ${ops ? `<div class="btn-row mt-12">
          <button type="button" class="btn btn-success" data-act="pay" data-id="${cid}">${icon('fa-indian-rupee-sign')} Payment</button>
          <button type="button" class="btn btn-primary" data-act="work" data-id="${cid}">${icon('fa-plus')} Kaam</button>
          <button type="button" class="btn btn-ghost" data-act="setup" data-id="${cid}">${icon('fa-pen-to-square')} Edit</button></div>` : ''}
        <div class="panel mt-16"><div class="panel-title">${icon('fa-file-invoice')} Billing</div><dl class="kv">
          <div><dt>Type</dt><dd>${c.Billing_Type === 'Monthly' ? 'Har mahine' : 'One-time'}</dd></div>
          <div><dt>${c.Billing_Type === 'Monthly' ? 'Monthly fee' : 'Deal amount'}</dt><dd>${inr(c.Billing_Type === 'Monthly' ? c.Monthly_Fee : c.Deal_Amount)}</dd></div>
          ${c.Billing_Type === 'Monthly' ? `<div><dt>Start</dt><dd>${esc(fmtDate(c.Start_Date || c.Deal_Date, true))}</dd></div>
          <div><dt>Agla bill</dt><dd>${esc(c.Next_Bill_Date ? fmtDate(c.Next_Bill_Date, true) : (c.End_Date ? 'Band (' + fmtDate(c.End_Date) + ')' : '—'))}</dd></div>` : ''}
          <div><dt>Deal date</dt><dd>${esc(fmtDate(c.Deal_Date, true))}</dd></div>
          <div><dt>Client budget (sales)</dt><dd>${esc(c.Est_Budget || '—')}</dd></div>
        </dl></div>
        <div class="panel"><div class="panel-title">${icon('fa-screwdriver-wrench')} Kaam</div>
          <div class="badges" style="margin-bottom:10px">${badge(sm.tone, sm.icon, c.Work_Status)}${badge('t-gray', mm.icon, mm.label)}</div>
          <dl class="kv">
            ${c.Work_Mode === 'On-Site Visit' ? `<div><dt>Visit</dt><dd>${esc(isISO(c.Visit_Date) ? fmtDay(c.Visit_Date) : 'Date set nahi')}</dd></div>
            <div><dt>Location</dt><dd>${esc(c.Location_Name || '—')}</dd></div>` : ''}
            <div><dt>Service</dt><dd>${esc(svcShort(c.Service))}</dd></div>
            <div><dt>Last update</dt><dd>${esc(works[0] ? relDay(works[0].Work_Date) : '—')}</dd></div>
          </dl>
          ${maps ? `<a class="btn btn-ghost btn-sm mt-12" href="${esc(maps)}" target="_blank" rel="noopener">${icon('fa-map-location-dot')} Google Maps kholein</a>` : ''}
        </div>
        ${num(c.Ads_Client_Budget) || num(c.Ads_Actual_Spend) ? `<div class="panel"><div class="panel-title">${icon('fa-bullhorn')} Meta ads wallet</div><dl class="kv">
          <div><dt>Client ne ads ke liye diye</dt><dd>${inr(c.Ads_Client_Budget)}</dd></div>
          <div><dt>Meta par kharch</dt><dd>${inr(c.Ads_Actual_Spend)}</dd></div>
          <div class="full"><dt>Balance</dt><dd class="${adsBal < 0 ? 'amt-out' : ''}">${inr(adsBal)}</dd></div></dl>
          ${adsBal < 0 ? `<div class="callout t-bad mt-12">${icon('fa-triangle-exclamation')}<span>Spend budget se ${inr(-adsBal)} zyada hai — client se ads ka paisa lena hai.</span></div>` : ''}</div>` : ''}
        <div class="panel"><div class="panel-title">${icon('fa-address-card')} Contact</div>
          <p><strong>${esc(c.Client_Name || '—')}</strong> · ${esc(fmtPhone(c.Phone))}</p>
          <div class="btn-row mt-12"><a class="btn btn-soft btn-sm" href="${telHref(c.Phone)}">${icon('fa-phone')} Call</a>
            <a class="btn btn-wa btn-sm" href="${esc(waHref(c.Phone))}" target="_blank" rel="noopener">${icon('fa-whatsapp', 'fa-brands')} WhatsApp</a></div></div>
        ${canDo('returnToSales') ? `<div class="danger-zone"><p class="muted small" style="margin-bottom:10px">Client ne deal cancel kar di, ya galti se handover aa gaya?</p>
          <button type="button" class="btn btn-danger-ghost btn-block" data-act="returnClient" data-id="${cid}">${icon('fa-rotate-left')} Deal nahi hua — ${esc(sellerOf(c))} ko wapas bhejo</button></div>` : ''}`;
    } else if (tab === 'payments') {
      body = `<div class="row-between" style="margin-bottom:12px"><span class="muted">Total mila: <strong class="amt-in">${inr(sum(pays, 'Amount'))}</strong></span>
          ${ops ? `<button type="button" class="btn btn-success btn-sm" data-act="pay" data-id="${cid}">${icon('fa-plus')} Payment</button>` : ''}</div>
        ${pays.length ? `<div class="card rows">${pays.map(p => `<div class="row"><span class="row-icon">${icon(PAY_ICON[p.Mode] || 'fa-indian-rupee-sign')}</span>
          <span class="row-main"><span class="row-title">${inr(p.Amount)}</span><span class="row-sub">${metaLine([fmtDate(p.Pay_Date, true), p.Mode, p.Note, p.Added_By ? 'by ' + p.Added_By : ''])}</span></span>
          ${canDo('deletePayment') && p.Pay_ID ? `<button type="button" class="icon-btn" data-act="delPayment" data-id="${esc(p.Pay_ID)}" aria-label="Ye payment entry hatayein">${icon('fa-trash-can')}</button>` : ''}</div>`).join('')}</div>`
          : emptyBox('fa-indian-rupee-sign', 'Abhi tak koi payment nahi', '')}`;
    } else if (tab === 'work') {
      body = `${ops ? `<button type="button" class="btn btn-primary btn-block" data-act="work" data-id="${cid}" style="margin-bottom:16px">${icon('fa-plus')} Aaj ka kaam likhein</button>` : ''}
        ${works.length ? `<ul class="timeline">${works.map(w => {
          const sm = STAGE_META[w.Status] || null;
          const del = canDo('deleteWorkLog') && canDeleteOwn(w) && w.Log_ID;
          return `<li class="tl-item brand"><div class="tl-head"><strong style="color:var(--ink)">${esc(fmtDay(w.Work_Date))}</strong>${sm ? badge(sm.tone, sm.icon, w.Status) : ''}
            ${del ? `<button type="button" class="link-btn" style="color:var(--bad);margin-left:auto" data-act="delWork" data-id="${esc(w.Log_ID)}">Hatayein</button>` : ''}</div>
            <div class="tl-body">${esc(w.Update_Text)}</div><div class="tl-foot">${metaLine([w.Added_By ? 'by ' + w.Added_By : '', w.Timestamp ? fmtStamp(w.Timestamp) : ''])}</div></li>`;
        }).join('')}</ul>` : emptyBox('fa-screwdriver-wrench', 'Abhi tak koi kaam log nahi', '')}`;
    } else {
      body = calls.length ? `<ul class="timeline">${calls.map(x => {
        const cm = STATUS_META[x.Outcome] || {};
        return `<li class="tl-item"><div class="tl-head">${badge(cm.tone || 't-gray', cm.icon, cm.label || x.Outcome)}<span>${esc(fmtStamp(x.Timestamp || x.Call_Date))}</span></div>
          <div class="tl-body">${esc(x.Notes || '—')}</div><div class="tl-foot">${esc(x.Called_By ? 'by ' + x.Called_By : '')}</div></li>`;
      }).join('')}</ul>` : emptyBox('fa-phone', 'Sales call history nahi mili', 'Purane data mein lead link nahi thi.');
    }
    openSheet({
      title: c.Business_Name,
      sub: metaLine([c.Client_Name, svcShort(c.Service)]),
      ctx: { type: 'client', id, tab },
      body: `<div class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" class="tab" data-act="clientTab" data-val="${k}" data-id="${cid}" aria-selected="${k === tab}">${esc(l)}${n != null ? ` (${n})` : ''}</button>`).join('')}</div>${body}`
    });
  }

  function sheetSetup(id) {
    const c = clientById(id);
    if (!c) return toast('Client nahi mila.', 'err');
    const cfg = D.cfg();
    const t = today();
    const monthly = c.Billing_Type === 'Monthly';
    const svc = svcByName(c.Service) || {};
    const isNew = c.Work_Mode === 'Pending Setup';
    const svcOpts = services().map(s => [s.name, s.label + (s.fee ? ` — ${inr(s.fee)}${s.billing === 'Monthly' ? '/mo' : ''}` : '')]);
    if (c.Service && !svcByName(c.Service)) svcOpts.unshift([c.Service, c.Service]);
    openSheet({
      title: isNew ? 'Client setup' : 'Client edit karein',
      sub: c.Business_Name,
      ctx: { type: 'form' },
      body: `<form class="form" data-form="setup" data-id="${esc(c.Client_ID)}" novalidate>
        ${fSelect({ name: 'service', label: 'Service package', options: svcOpts, value: c.Service })}
        <div class="grid-2">
          ${fSelect({ name: 'workStatus', label: 'Kaam ka stage', options: cfg.workStages || STAGE_ORDER, value: c.Work_Status })}
          ${fSelect({ name: 'workMode', label: 'Kaam ka tareeka', options: (cfg.workModes || Object.keys(MODE_META)).map(m => [m, (MODE_META[m] || {}).label || m]), value: c.Work_Mode })}
        </div>
        <div class="sub-box" data-visit ${c.Work_Mode === 'On-Site Visit' ? '' : 'hidden'}>
          <p class="sub-box-title">${icon('fa-location-dot')} Site visit</p>
          <div class="grid-2">
            ${fInput({ name: 'visitDate', label: 'Visit date', type: 'date', value: isISO(c.Visit_Date) ? c.Visit_Date : '' })}
            ${fInput({ name: 'locationName', label: 'Location', value: c.Location_Name, attrs: 'maxlength="120" placeholder="jaise: Boring Road"' })}
          </div>
          ${fInput({ name: 'mapsUrl', label: 'Google Maps link', type: 'url', value: c.Maps_URL, attrs: 'placeholder="https://maps.app.goo.gl/…" inputmode="url"', hint: 'Maps app mein Share → Copy link' })}
        </div>
        <div class="sub-box">
          <p class="sub-box-title">${icon('fa-file-invoice')} Billing</p>
          <fieldset><legend class="sr-only">Billing type</legend><div class="tiles cols-2-sm">
            <label class="tile"><input type="radio" name="billingType" value="Monthly" ${monthly ? 'checked' : ''}><span>Har mahine</span></label>
            <label class="tile"><input type="radio" name="billingType" value="One-time" ${monthly ? '' : 'checked'}><span>Ek baar (one-time)</span></label></div></fieldset>
          <div data-monthly ${monthly ? '' : 'hidden'} class="form">
            <div class="grid-2">
              ${fInput({ name: 'monthlyFee', label: 'Monthly fee (₹)', type: 'number', value: num(c.Monthly_Fee) || svc.fee || '', attrs: 'inputmode="numeric" min="0"' })}
              ${fInput({ name: 'startDate', label: 'Billing start', type: 'date', value: isISO(c.Start_Date) ? c.Start_Date : (c.Deal_Date || t) })}
            </div>
            ${fInput({ name: 'endDate', label: 'Billing band (khali = chal raha hai)', type: 'date', value: isISO(c.End_Date) ? c.End_Date : '', hint: 'Har mahine start date wale din naya bill judta hai. Stage "Completed" karne par aaj ki date lag jayegi.' })}
          </div>
          <div data-onetime ${monthly ? 'hidden' : ''}>
            ${fInput({ name: 'dealAmount', label: 'Total deal amount (₹)', type: 'number', value: num(c.Deal_Amount) || '', attrs: 'inputmode="numeric" min="0"', hint: 'Payment add karne ke liye "+ Payment" use karein.' })}
          </div>
        </div>
        <div class="sub-box">
          <p class="sub-box-title">${icon('fa-bullhorn')} Meta ads wallet (agar hai)</p>
          <div class="grid-2">
            ${fInput({ name: 'adsBudget', label: 'Client ne ads ke liye diye (₹, total)', type: 'number', value: num(c.Ads_Client_Budget) || '', attrs: 'inputmode="numeric" min="0"' })}
            ${fInput({ name: 'adsSpend', label: 'Meta par kharch (₹, total)', type: 'number', value: num(c.Ads_Actual_Spend) || '', attrs: 'inputmode="numeric" min="0"' })}
          </div>
          <p class="hint">Ye paisa service fee se alag hai — collection mein nahi judta.</p>
        </div>
        ${formEnd(`${icon('fa-check')} ${isNew ? 'Setup save karein' : 'Changes save karein'}`)}
      </form>
      ${canDo('returnToSales') ? `<div class="danger-zone"><p class="muted small" style="margin-bottom:10px">Client ne deal cancel kar di, ya galti se handover aa gaya?</p>
        <button type="button" class="btn btn-danger-ghost btn-block" data-act="returnClient" data-id="${esc(c.Client_ID)}">${icon('fa-rotate-left')} Deal nahi hua — ${esc(sellerOf(c))} ko wapas bhejo</button></div>` : ''}`,
      onMount(b) {
        const form = $('form', b);
        form.elements.workMode.addEventListener('change', () => { $('[data-visit]', form).hidden = form.elements.workMode.value !== 'On-Site Visit'; });
        const toggle = () => {
          const m = form.elements.billingType.value === 'Monthly';
          $('[data-monthly]', form).hidden = !m;
          $('[data-onetime]', form).hidden = m;
        };
        $$('[name=billingType]', form).forEach(r => r.addEventListener('change', toggle));
        // Package badla to uski billing aur fee bhar do (baad mein haath se badal sakte hain)
        form.elements.service.addEventListener('change', () => {
          const s = svcByName(form.elements.service.value);
          if (!s) return;
          const m = s.billing !== 'One-time';
          $(`[name=billingType][value="${m ? 'Monthly' : 'One-time'}"]`, form).checked = true;
          if (s.fee) form.elements[m ? 'monthlyFee' : 'dealAmount'].value = s.fee;
          toggle();
        });
      }
    });
  }

  function onSetupSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    let ok = true;
    const onsite = v.workMode === 'On-Site Visit';
    if (onsite && v.mapsUrl && !safeUrl(v.mapsUrl.trim())) ok = fieldErr(form, 'mapsUrl', 'Link https:// se shuru hona chahiye.');
    if (v.billingType === 'Monthly') {
      if (!(num(v.monthlyFee) > 0)) ok = fieldErr(form, 'monthlyFee', 'Monthly fee likhein.');
      if (!isISO(v.startDate)) ok = fieldErr(form, 'startDate', 'Start date chunein.');
      if (v.endDate && v.startDate && v.endDate < v.startDate) ok = fieldErr(form, 'endDate', 'Start date se pehle nahi ho sakti.');
    } else if (!(num(v.dealAmount) > 0)) ok = fieldErr(form, 'dealAmount', 'Deal amount likhein.');
    ['monthlyFee', 'dealAmount', 'adsBudget', 'adsSpend'].forEach(k => { if (num(v[k]) < 0) ok = fieldErr(form, k, 'Minus amount nahi ho sakta.'); });
    if (!ok) return focusFirstErr(form);
    const c = clientById(form.dataset.id);
    return submit(form, 'updateClient', {
      clientId: form.dataset.id, service: v.service, workStatus: v.workStatus, workMode: v.workMode,
      visitDate: onsite ? v.visitDate : '', locationName: onsite ? (v.locationName || '').trim() : (c ? c.Location_Name : ''), mapsUrl: onsite ? (v.mapsUrl || '').trim() : '',
      billingType: v.billingType, monthlyFee: v.billingType === 'Monthly' ? num(v.monthlyFee) : 0,
      dealAmount: v.billingType === 'One-time' ? num(v.dealAmount) : 0,
      startDate: v.startDate || '', endDate: v.billingType === 'Monthly' ? (v.endDate || '') : '',
      adsBudget: num(v.adsBudget), adsSpend: num(v.adsSpend)
    });
  }

  function sheetReturn(id) {
    const c = clientById(id);
    if (!c) return toast('Client nahi mila.', 'err');
    const t = today();
    const pays = D.payments().filter(p => p.Client_ID === c.Client_ID);
    const seller = sellerOf(c);
    if (pays.length) {
      return openSheet({
        title: `${seller} ko wapas bhejo`, sub: c.Business_Name, ctx: { type: 'form' },
        body: `<div class="callout t-bad">${icon('fa-triangle-exclamation')}<span>Is client ki ${pays.length} payment entry hai (${inr(sum(pays, 'Amount'))}). Paisa aa chuka hai, isliye ise wapas nahi bhej sakte. Galti se entry hui hai to pehle Admin payment entry hataye, phir wapas bhejein.</span></div>
          <button type="button" class="btn btn-ghost btn-block mt-12" data-act="clientTab" data-val="payments" data-id="${esc(c.Client_ID)}">${icon('fa-indian-rupee-sign')} Payments dekhein</button>`
      });
    }
    const reasons = ['Client ne mana kar diya', 'Advance payment nahi diya', 'Abhi nahi, baad mein shuru karenge', 'Galti se Deal done laga tha'];
    const quick = [['Aaj', 0], ['Kal', 1], ['3 din', 3], ['1 hafta', 7], ['15 din', 15]];
    openSheet({
      title: `${seller} ko wapas bhejo`,
      sub: c.Business_Name,
      ctx: { type: 'form' },
      body: `<form class="form" data-form="returnSales" data-id="${esc(c.Client_ID)}" novalidate>
        <div class="callout t-violet">${icon('fa-rotate-left')}<span>Ye client list se hat jayega aur lead <strong>${esc(seller)}</strong> ke paas wapas chali jayegi. Deal unki ginti se bhi hat jayegi. Sheet mein purana record rahega.</span></div>
        <div class="field"><label for="f_reason">Deal kyun nahi hua? <span class="req" aria-hidden="true">*</span></label>
          <div class="chips chips-wrap" role="group" aria-label="Jaldi chunein">${reasons.map(r => `<button type="button" class="chip chip-sm" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}</div>
          <textarea id="f_reason" name="reason" rows="3" maxlength="500" placeholder="Client ne kya bola — ${esc(seller)} ko call se pehle pata hona chahiye"></textarea>
          <p class="err" data-err="reason"></p></div>
        <fieldset><legend>Ab Sales kya kare?</legend><div class="tiles cols-2-sm">
          <label class="tile"><input type="radio" name="leadAction" value="FOLLOW" checked><span>${icon('fa-phone')}<span>Dobara call kare<small>Call list mein aa jayegi</small></span></span></label>
          <label class="tile"><input type="radio" name="leadAction" value="NOTINT"><span>${icon('fa-circle-xmark')}<span>Lead band karo<small>Not interested mein jayegi</small></span></span></label>
        </div></fieldset>
        <div class="field" data-next>
          <span class="label" id="retNextLbl">Sales kab call kare?</span>
          <div class="chips" role="group" aria-labelledby="retNextLbl">${quick.map(([lb, n]) => `<button type="button" class="chip chip-sm" data-quick="${addDays(t, n)}" aria-pressed="${n === 0}">${lb}</button>`).join('')}</div>
          <input type="date" name="nextFollowup" min="${t}" value="${t}" aria-labelledby="retNextLbl">
          <p class="err" data-err="nextFollowup"></p>
        </div>
        ${formEnd(`${icon('fa-rotate-left')} ${esc(seller)} ko wapas bhejo`, 'btn-danger')}
      </form>`,
      onMount(b) {
        const form = $('form', b);
        const setDate = iso => {
          form.elements.nextFollowup.value = iso;
          $$('[data-quick]', form).forEach(x => x.setAttribute('aria-pressed', x.dataset.quick === iso ? 'true' : 'false'));
        };
        $$('[data-quick]', form).forEach(x => x.addEventListener('click', () => setDate(x.dataset.quick)));
        form.elements.nextFollowup.addEventListener('change', () => setDate(form.elements.nextFollowup.value));
        $$('[data-reason]', form).forEach(x => x.addEventListener('click', () => {
          const ta = form.elements.reason;
          ta.value = ta.value.trim() ? ta.value.trim() + '. ' + x.dataset.reason : x.dataset.reason;
          ta.focus();
        }));
        $$('[name=leadAction]', form).forEach(r => r.addEventListener('change', () => {
          $('[data-next]', form).hidden = form.elements.leadAction.value === 'NOTINT';
        }));
      }
    });
  }
  async function onReturnSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    const close = v.leadAction === 'NOTINT';
    let ok = true;
    if (!(v.reason || '').trim()) ok = fieldErr(form, 'reason', 'Deal kyun nahi hua, wo likhein.');
    if (!close && (!isISO(v.nextFollowup) || v.nextFollowup < today())) ok = fieldErr(form, 'nextFollowup', 'Aaj ya aage ki date chunein.');
    if (!ok) return focusFirstErr(form);
    const c = clientById(form.dataset.id);
    const yes = await confirmBox(`"${c ? c.Business_Name : 'Ye client'}" client list se hat jayega aur ${close ? 'lead band ho jayegi (Not interested)' : 'Sales ki call list mein wapas jayega'}.`, { yes: 'Haan, wapas bhejo', title: 'Pakka wapas bhejna hai?' });
    if (!yes) return null;
    return submit(form, 'returnToSales', { clientId: form.dataset.id, reason: v.reason.trim(), leadAction: close ? 'NOTINT' : 'FOLLOW', nextFollowup: close ? '' : v.nextFollowup });
  }

  function sheetPayment(id) {
    const c = clientById(id);
    if (!c) return toast('Client nahi mila.', 'err');
    const cfg = D.cfg();
    const t = today();
    const pend = num(c.Pending_Amount);
    const quick = [];
    if (pend > 0) quick.push(['Poora baaki', pend]);
    if (c.Billing_Type === 'Monthly' && num(c.Monthly_Fee) && num(c.Monthly_Fee) !== pend) quick.push(['1 mahina', num(c.Monthly_Fee)]);
    openSheet({
      title: 'Payment add karein',
      sub: `${c.Business_Name} · Baaki ${inr(pend)}`,
      ctx: { type: 'form' },
      body: `<form class="form" data-form="payment" data-id="${esc(c.Client_ID)}" novalidate>
        ${fInput({ name: 'amount', label: 'Kitna mila (₹)', type: 'number', req: true, attrs: 'inputmode="numeric" min="1" step="1" placeholder="jaise: 5000"' })}
        ${quick.length ? `<div class="chips" style="margin-top:-6px">${quick.map(([l, a]) => `<button type="button" class="chip chip-sm" data-amt="${a}">${esc(l)} ${inr(a)}</button>`).join('')}</div>` : ''}
        <p class="form-warn" data-over></p>
        <div class="grid-2">
          ${fInput({ name: 'payDate', label: 'Payment date', type: 'date', value: t, req: true, attrs: `max="${t}"` })}
          ${fSelect({ name: 'mode', label: 'Kaise mila', options: cfg.payModes || [], value: (cfg.payModes || [])[0] })}
        </div>
        ${fInput({ name: 'note', label: 'Note', attrs: 'maxlength="200" placeholder="jaise: Dec ka bill, advance, final…"' })}
        ${formEnd(`${icon('fa-check')} Payment save karein`, 'btn-success')}
      </form>`,
      onMount(b) {
        const form = $('form', b);
        const over = $('[data-over]', form);
        const check = () => {
          const a = num(form.elements.amount.value);
          over.textContent = a > pend && a > 0 ? `Ye baaki (${inr(pend)}) se ${inr(a - pend)} zyada hai — advance maana jayega.` : '';
        };
        form.elements.amount.addEventListener('input', check);
        $$('[data-amt]', form).forEach(btn => btn.addEventListener('click', () => { form.elements.amount.value = btn.dataset.amt; check(); }));
      }
    });
  }
  function onPaymentSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    let ok = true;
    if (!(num(v.amount) > 0)) ok = fieldErr(form, 'amount', 'Sahi amount likhein.');
    if (!isISO(v.payDate) || v.payDate > today()) ok = fieldErr(form, 'payDate', 'Aaj ya pehle ki date chunein.');
    if (!ok) return focusFirstErr(form);
    const id = form.dataset.id;
    return submit(form, 'addPayment', { clientId: id, amount: num(v.amount), payDate: v.payDate, mode: v.mode, note: (v.note || '').trim() });
  }

  function sheetWork(id) {
    const c = clientById(id);
    if (!c) return toast('Client nahi mila.', 'err');
    const cfg = D.cfg();
    const t = today();
    const stages = cfg.workStages || STAGE_ORDER;
    const next = c.Work_Status === 'New Handover' ? (c.Work_Mode === 'On-Site Visit' ? 'Visit Scheduled' : 'Shoot / Design') : c.Work_Status;
    openSheet({
      title: 'Aaj ka kaam',
      sub: c.Business_Name,
      ctx: { type: 'form' },
      body: `<form class="form" data-form="work" data-id="${esc(c.Client_ID)}" novalidate>
        ${fText({ name: 'updateText', label: 'Kya kaam hua?', req: true, attrs: 'maxlength="1000"', placeholder: 'jaise: Shop par 4 reels shoot hui, kal editing start hogi' })}
        <div class="grid-2">
          ${fInput({ name: 'workDate', label: 'Date', type: 'date', value: t, attrs: `max="${t}"` })}
          ${fSelect({ name: 'newStatus', label: 'Stage update', options: stages, value: next })}
        </div>
        ${formEnd(`${icon('fa-check')} Kaam save karein`)}
      </form>`
    });
  }
  function onWorkSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    let ok = true;
    if (!(v.updateText || '').trim()) ok = fieldErr(form, 'updateText', 'Kya kaam hua, wo likhein.');
    if (!isISO(v.workDate) || v.workDate > today()) ok = fieldErr(form, 'workDate', 'Aaj ya pehle ki date chunein.');
    if (!ok) return focusFirstErr(form);
    return submit(form, 'addWorkLog', { clientId: form.dataset.id, updateText: v.updateText.trim(), workDate: v.workDate, newStatus: v.newStatus });
  }

  function sheetExpense() {
    const cfg = D.cfg();
    const t = today();
    openSheet({
      title: 'Office kharcha',
      sub: 'Office / team ka kharcha (client ads ka paisa nahi)',
      ctx: { type: 'form' },
      body: `<form class="form" data-form="expense" novalidate>
        <div class="grid-2">
          ${fInput({ name: 'amount', label: 'Amount (₹)', type: 'number', req: true, attrs: 'inputmode="numeric" min="1" step="1" placeholder="jaise: 500"' })}
          ${fInput({ name: 'expDate', label: 'Date', type: 'date', value: t, attrs: `max="${t}"` })}
        </div>
        ${fSelect({ name: 'category', label: 'Category', options: cfg.expCategories || Object.keys(EXP_ICON), value: (cfg.expCategories || [])[0] })}
        ${fInput({ name: 'description', label: 'Kis liye?', req: true, attrs: 'maxlength="200" placeholder="jaise: JioFiber recharge, client visit petrol"' })}
        ${formEnd(`${icon('fa-check')} Kharcha save karein`)}
      </form>`
    });
  }
  function onExpenseSubmit(form) {
    clearErrs(form);
    const v = vals(form);
    let ok = true;
    if (!(num(v.amount) > 0)) ok = fieldErr(form, 'amount', 'Sahi amount likhein.');
    if (!(v.description || '').trim()) ok = fieldErr(form, 'description', 'Kis liye kharcha hua, wo likhein.');
    if (!isISO(v.expDate) || v.expDate > today()) ok = fieldErr(form, 'expDate', 'Aaj ya pehle ki date chunein.');
    if (!ok) return focusFirstErr(form);
    return submit(form, 'addExpense', { amount: num(v.amount), expDate: v.expDate, category: v.category, description: v.description.trim() },
      { onDone: () => { S.expMonth = v.expDate.slice(0, 7); render(); } });
  }

  async function del(action, payload, msg, after) {
    if (!(await confirmBox(msg, { yes: 'Haan, hatao' }))) return;
    try {
      const r = await api(action, payload);
      toast(r.message, 'ok');
      render();
      if (after) after(); else if (S.sheet) refreshSheet();
    } catch (e) {
      if (e.code !== 'AUTH') toast(e.message, 'err');
    }
  }

  // ---------------------------------------------------------------
  // CSV EXPORT
  // ---------------------------------------------------------------
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCSV(name, cols, rows) {
    const csv = '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `metawings-${name}-${today()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`${rows.length} rows download ho gayi`, 'ok');
  }
  function exportCsv(what) {
    const inP = inPeriodFn();
    if (what === 'leads') return downloadCSV('leads', ['Lead_ID', 'Date', 'Business_Name', 'Client_Name', 'Phone', 'Area', 'Service', 'Budget', 'Source', 'Status', 'Next_Followup', 'Last_Call_Date', 'Call_Count', 'Remarks', 'Added_By'], D.leads());
    if (what === 'calls') return downloadCSV('calls', ['Call_Date', 'Timestamp', 'Business_Name', 'Phone', 'Outcome', 'Notes', 'Next_Followup', 'Called_By'], D.calls().concat(D.returns()).filter(c => inP(c.Call_Date)).sort(byStampDesc));
    if (what === 'clients') return downloadCSV('clients', ['Client_ID', 'Deal_Date', 'Business_Name', 'Client_Name', 'Phone', 'Service', 'Billing_Type', 'Monthly_Fee', 'Deal_Amount', 'Start_Date', 'End_Date', 'Billed_Amount', 'Paid_Amount', 'Pending_Amount', 'Work_Status', 'Work_Mode', 'Ads_Client_Budget', 'Ads_Actual_Spend'], D.clients());
    if (what === 'payments') return downloadCSV('payments', ['Pay_Date', 'Business_Name', 'Amount', 'Mode', 'Note', 'Added_By'], D.payments().filter(p => inP(p.Pay_Date)).sort((a, b) => String(b.Pay_Date).localeCompare(String(a.Pay_Date))));
    if (what === 'expenses') return downloadCSV('kharcha', ['Exp_Date', 'Category', 'Description', 'Amount', 'Added_By'], D.expenses().filter(e => inP(e.Exp_Date)).sort((a, b) => String(b.Exp_Date).localeCompare(String(a.Exp_Date))));
  }

  // ---------------------------------------------------------------
  // EVENTS
  // ---------------------------------------------------------------
  const ACT = {
    retryBoot: () => boot(),
    go: el => go(el.dataset.val),
    addLead: () => sheetLeadForm(),
    lead: el => sheetLead(el.dataset.id),
    editLead: el => sheetLeadForm(el.dataset.id),
    logCall: el => sheetLogCall(el.dataset.id),
    deleteLead: el => del('deleteLead', { leadId: el.dataset.id }, 'Ye lead aur uski call history list se hat jayegi. Pakka?', () => closeSheet()),
    leadFilter: el => { S.leadFilter = el.dataset.val; S.leadLimit = 60; render(); },
    moreLeads: () => { S.leadLimit += 60; $('#leadList').innerHTML = leadListHTML(); },
    pipe: el => { S.leadFilter = el.dataset.val; S.leadQuery = ''; S.leadLimit = 60; go('leads'); },
    client: el => sheetClient(el.dataset.id),
    clientTab: el => {
      sheetClient(el.dataset.id, el.dataset.val);
      const t = $('#sheetBody [data-act="clientTab"][aria-selected="true"]');
      if (t) t.focus({ preventScroll: true });
    },
    clientFilter: el => { S.clientFilter = el.dataset.val; render(); },
    setup: el => sheetSetup(el.dataset.id),
    returnClient: el => sheetReturn(el.dataset.id),
    pay: el => sheetPayment(el.dataset.id),
    work: el => sheetWork(el.dataset.id),
    delPayment: el => del('deletePayment', { payId: el.dataset.id }, 'Ye payment entry hata di jayegi aur baaki amount dobara calculate hoga.'),
    delWork: el => del('deleteWorkLog', { logId: el.dataset.id }, 'Ye kaam entry hata di jayegi.'),
    delExpense: el => del('deleteExpense', { expId: el.dataset.id }, 'Ye kharcha entry hata di jayegi.'),
    addExpense: () => sheetExpense(),
    month: el => { const cur = today().slice(0, 7); const m = shiftMonth(S.expMonth || cur, +el.dataset.val); S.expMonth = m > cur ? cur : m; render(); },
    exportMonthExp: () => { const ym = S.expMonth || today().slice(0, 7); downloadCSV('kharcha-' + ym, ['Exp_Date', 'Category', 'Description', 'Amount', 'Added_By'], D.expenses().filter(e => String(e.Exp_Date).startsWith(ym))); },
    period: el => { S.period = el.dataset.val; S.feedLimit = 40; if (S.period === 'CUSTOM' && !S.from) { S.from = today().slice(0, 7) + '-01'; S.to = today(); } render(); },
    feed: el => { S.feedFilter = el.dataset.val; S.feedLimit = 40; render(); },
    moreFeed: () => { S.feedLimit += 40; render(); },
    exportCsv: el => exportCsv(el.dataset.val),
    closeSheet: () => closeSheet()
  };
  const FORMS = { lead: f => onLeadSubmit(f), logCall: onCallSubmit, setup: onSetupSubmit, returnSales: onReturnSubmit, payment: onPaymentSubmit, work: onWorkSubmit, expense: onExpenseSubmit };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = ACT[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('submit', e => {
    const form = e.target;
    if (form.id === 'loginForm') return onLogin(e);
    const fn = FORMS[form.dataset.form];
    if (fn) { e.preventDefault(); if (!form.querySelector('[type=submit]').disabled) fn(form); }
  });
  const onSearch = debounce(el => {
    if (el.dataset.input === 'leadQuery') { S.leadQuery = el.value; S.leadLimit = 60; const box = $('#leadList'); if (box) box.innerHTML = leadListHTML(); }
    if (el.dataset.input === 'clientQuery') { S.clientQuery = el.value; const box = $('#clientList'); if (box) box.innerHTML = clientListHTML(); }
  }, 120);
  document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.input) onSearch(e.target); });
  document.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.change;
    if (k === 'from' || k === 'to') { S[k] = e.target.value; render(); }
  });

  // chart tooltip
  const tip = $('#tip');
  function showTip(el) {
    const r = el.getBoundingClientRect();
    const bar = el.querySelector('.bar');
    const top = bar ? bar.getBoundingClientRect().top : r.bottom;
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const x = Math.max(70, Math.min(window.innerWidth - 70, r.left + r.width / 2));
    tip.style.left = x + 'px';
    tip.style.top = (top - 8) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  document.addEventListener('pointerover', e => { const c = e.target.closest && e.target.closest('.col[data-tip]'); if (c) showTip(c); });
  document.addEventListener('pointerout', e => { const c = e.target.closest && e.target.closest('.col[data-tip]'); if (c && !c.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('.col[data-tip]')) showTip(e.target); });
  document.addEventListener('focusout', e => { if (e.target.matches && e.target.matches('.col[data-tip]')) hideTip(); });
  window.addEventListener('scroll', hideTip, { passive: true });

  // sheet / history
  const sheetEl = $('#sheet');
  sheetEl.addEventListener('close', () => {
    S.sheet = null;
    if (history.state && history.state.sheet) history.back();
  });
  sheetEl.addEventListener('click', e => { if (e.target === sheetEl) closeSheet(); });
  window.addEventListener('popstate', () => { if (sheetEl.open) sheetEl.close(); });
  window.addEventListener('hashchange', () => { if (S.data) { render(); window.scrollTo(0, 0); } });

  $('#syncBtn').addEventListener('click', () => syncNow(false));
  $('#logoutBtn').addEventListener('click', async () => { if (await confirmBox('Logout karna hai?', { yes: 'Logout', danger: false })) logout(); });
  $('#pinInput').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); $('#loginError').textContent = ''; });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.token && S.data && Date.now() - S.lastSync > 60000 && !sheetEl.open) syncNow(true);
  });
  setInterval(updateSyncState, 30000);
  window.addEventListener('offline', () => toast('Internet chala gaya — save karne se pehle connection check karein.', 'err'));

  boot();
})();
