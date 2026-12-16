#!/usr/bin/env node
/**
 * Local test server — asli apps-script/Code.gs ko Node mein chalata hai
 * (Google Sheet ki jagah ek nakli in-memory sheet, jo dev/.data.json mein save hoti hai).
 *
 *   node dev/server.js            → http://localhost:8787 (pichla local data hi chalega)
 *   node dev/server.js --fresh    → sab saaf: khaali CRM, sirf 3 team members (testing shuru se)
 *   node dev/server.js --seed     → sab saaf karke demo data (22 leads, 5 clients...) bana do
 *
 * Demo PINs:  Manish (ADMIN) 111111 · Keshav (SALES) 222222 · Arjun (OPS) 333333
 * Ye sirf local testing ke liye hai — production mein Google Apps Script chalta hai.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA_FILE = process.env.MW_DATA ? path.resolve(process.env.MW_DATA) : path.join(__dirname, '.data.json');
const PORT = Number(process.env.PORT || 8787);
const TZ = 'Asia/Kolkata';
const TZ_OFFSET_MIN = 330; // IST = UTC+5:30 (no DST)

// ---------------- fake Google Sheet ----------------
function istDate(y, m, d, hh = 0, mm = 0) {
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - TZ_OFFSET_MIN * 60000);
}
/** Sheets jaise: '... text, date-jaisi string → Date, number-jaisi → Number */
function parseInput(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  let m;
  if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return istDate(+m[1], +m[2], +m[3]);
  if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/))) return istDate(+m[1], +m[2], +m[3], +m[4], +m[5]);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^(TRUE|FALSE)$/i.test(v)) return /^TRUE$/i.test(v);
  return v;
}

class FakeSheet {
  constructor(name, rows = []) { this.name = name; this.rows = rows; }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.rows.length - 1; i >= 0; i--) if ((this.rows[i] || []).some(v => v !== '' && v != null)) return i + 1;
    return 0;
  }
  getLastColumn() {
    let max = 0;
    this.rows.forEach(r => { for (let j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] != null) { max = Math.max(max, j + 1); break; } });
    return max;
  }
  getRange(r, c, nr = 1, nc = 1) { return new FakeRange(this, r, c, nr, nc); }
  setFrozenRows() { return this; }
  get(r, c) { const row = this.rows[r - 1]; return row && row[c - 1] != null ? row[c - 1] : ''; }
  set(r, c, v) {
    while (this.rows.length < r) this.rows.push([]);
    const row = this.rows[r - 1];
    while (row.length < c) row.push('');
    row[c - 1] = parseInput(v);
  }
}
class FakeRange {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j)); out.push(row); }
    return out;
  }
  setValues(vals) { vals.forEach((row, i) => row.forEach((v, j) => this.sh.set(this.r + i, this.c + j, v))); return this; }
  setValue(v) { this.sh.set(this.r, this.c, v); return this; }
}
class FakeSpreadsheet {
  constructor() { this.sheets = []; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  getUrl() { return ''; } // local mein asli Sheet nahi hai
  insertSheet(n) { const s = new FakeSheet(n); this.sheets.push(s); return s; }
  getSpreadsheetTimeZone() { return TZ; }
  toJSON() {
    return this.sheets.map(s => ({ name: s.name, rows: s.rows.map(r => r.map(v => (v instanceof Date ? { $d: v.toISOString() } : v))) }));
  }
  static fromJSON(arr) {
    const ss = new FakeSpreadsheet();
    ss.sheets = arr.map(s => new FakeSheet(s.name, s.rows.map(r => r.map(v => (v && v.$d ? new Date(v.$d) : v)))));
    return ss;
  }
}

const FRESH = process.argv.includes('--fresh');
const SEED = process.argv.includes('--seed');
let SS = fs.existsSync(DATA_FILE) && !FRESH && !SEED
  ? FakeSpreadsheet.fromJSON(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')))
  : null;
const needInit = !SS;
if (!SS) SS = new FakeSpreadsheet();
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(SS.toJSON()));

// ---------------- Apps Script globals ----------------
function formatDate(date, tz, fmt) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz || TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(p => [p.type, p.value]));
  return fmt.replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
    .replace('HH', parts.hour).replace('mm', parts.minute).replace('ss', parts.second);
}
const cacheStore = new Map();
const scriptCache = {
  get(k) { const e = cacheStore.get(k); if (!e) return null; if (e.exp < Date.now()) { cacheStore.delete(k); return null; } return e.v; },
  put(k, v, ttl = 600) { cacheStore.set(k, { v: String(v), exp: Date.now() + Math.min(ttl, 21600) * 1000 }); },
  remove(k) { cacheStore.delete(k); }
};
const sandbox = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => SS, openById: () => SS, flush() {} },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
  CacheService: { getScriptCache: () => scriptCache },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: s => ({ content: s, setMimeType() { return this; }, getContent() { return this.content; } })
  },
  Utilities: { formatDate, getUuid: () => crypto.randomUUID() },
  Logger: { log: (...a) => console.log('[Logger]', ...a) },
  Session: { getScriptTimeZone: () => TZ }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
const resetMemo = () => { sandbox._memo = { sheets: {}, maps: {}, tables: {} }; };

// ---------------- khaali CRM / demo data ----------------
const PIN_NOTE = 'PINs → Manish 111111 (ADMIN) · Keshav 222222 (SALES) · Arjun 333333 (OPS)';

// Sab sheets khaali (sirf header) + Team mein fixed local PINs
function initEmpty() {
  SS.sheets = [];
  SS.insertSheet('Team').rows = [['Name', 'PIN', 'Role', 'Active'], ['Manish', '111111', 'ADMIN', true], ['Keshav', '222222', 'SALES', true], ['Arjun', '333333', 'OPS', true]];
  resetMemo();
  const log = console.log; console.log = () => {}; // setup ki report yahan zaroori nahi
  try { sandbox.setup(); } finally { console.log = log; }
  resetMemo();
}

function seed() {
  initEmpty();

  const S = sandbox;
  const today = S.today_();
  const ago = n => S.addDays_(today, -n);
  const stampAgo = (n, h = 11, m = 0) => `${ago(n)} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const svc = S.CONFIG.SERVICES;
  let phone = 9000000100;

  const L = [
    ['Sharma Dental Clinic', 'Dr. Rakesh Sharma', 'Boring Road', 1, 'Meta Ad', 'Interested / Follow-up', 0, 3],
    ['Patna Fitness Hub', 'Vikash Kumar', 'Kankarbagh', 1, 'Instagram DM', 'Not Picked / Busy', -2, 2],
    ['Royal Biryani House', 'Imran Ali', 'Fraser Road', 0, 'Cold Call / Field Visit', 'New Lead', 0, 0],
    ['Glow Skin & Hair Studio', 'Priya Singh', 'Rajendra Nagar', 1, 'Meta Ad', 'Interested / Follow-up', -1, 2],
    ['Bihar Coaching Point', 'Sanjay Jha', 'Ashok Rajpath', 2, 'Referral', 'New Lead', 0, 0],
    ['Shree Ganesh Jewellers', 'Mukesh Agarwal', 'Bakarganj', 2, 'Google / GMB', 'Interested / Follow-up', 3, 4],
    ['Kumar Electronics', 'Ajay Kumar', 'Patliputra', 0, 'Meta Ad', 'Not Interested', null, 2],
    ['New Lifeline Hospital', 'Dr. Neha Verma', 'Bailey Road', 2, 'Referral', 'Deal Done', null, 4],
    ['Urban Cafe', 'Rohit Raj', 'SK Puri', 1, 'Instagram DM', 'Deal Done', null, 3],
    ['Maa Tara Sweets', 'Ramesh Gupta', 'Danapur', 0, 'Cold Call / Field Visit', 'Not Picked / Busy', 0, 5],
    ['Sai Car Accessories', 'Deepak Yadav', 'Anisabad', 3, 'Meta Ad', 'New Lead', 0, 0],
    ['Pinnacle IIT Academy', 'Amit Mishra', 'Saguna More', 1, 'Meta Ad', 'Deal Done', null, 5],
    ['Little Angels Play School', 'Kavita Sinha', 'Kankarbagh', 0, 'Google / GMB', 'Interested / Follow-up', 2, 1],
    ['Desi Rasoi Restaurant', 'Manoj Tiwari', 'Exhibition Road', 0, 'Meta Ad', 'Not Interested', null, 3],
    ['Sunrise Diagnostics', 'Dr. Alok Ranjan', 'Rajendra Nagar', 1, 'Referral', 'Deal Done', null, 3],
    ['Metro Furniture Mall', 'Suresh Prasad', 'Gola Road', 2, 'Cold Call / Field Visit', 'Interested / Follow-up', -3, 3],
    ['Anand Opticals', 'Anand Kumar', 'Boring Canal Road', 0, 'Meta Ad', 'New Lead', 1, 0],
    ['Vivah Bridal Studio', 'Pooja Kumari', 'Kadamkuan', 1, 'Instagram DM', 'Not Picked / Busy', 1, 1],
    ['Fit & Fine Gym', 'Rahul Singh', 'Phulwari', 1, 'Meta Ad', 'Deal Done', null, 2],
    ['Green Leaf Pharmacy', 'Shyam Sundar', 'Patna City', 0, 'Google / GMB', 'New Lead', 0, 0],
    ['Patna Property Point', 'Nitin Choudhary', 'Bailey Road', 2, 'Referral', 'Interested / Follow-up', 0, 2],
    ['Krishna Homeo Clinic', 'Dr. K. P. Singh', 'Lohanipur', 0, 'Meta Ad', 'Not Picked / Busy', 0, 3]
  ];
  const notes = {
    'Interested / Follow-up': ['Rate list WhatsApp pe bheji, kal call karna hai', 'Owner ne bola partner se baat karke batayenge', 'Demo reel dikhani hai, interested hain'],
    'Not Picked / Busy': ['', '', 'Busy bola, shaam ko call karna'],
    'Not Interested': ['Abhi budget nahi hai', 'Already dusri agency ke saath hain'],
    'Deal Done': ['Package final, advance dene ko ready', 'Deal final — onboarding call kal']
  };
  const leadRows = [];
  L.forEach((r, i) => {
    const [biz, owner, area, svcIdx, source, status, nextIn, calls] = r;
    const added = 3 + ((i * 7) % 26);
    const lead = {
      Lead_ID: 'L' + (1000 + i), Date: ago(added), Area: area, Business_Name: biz, Client_Name: owner, Phone: String(phone++),
      Service: svc[svcIdx].name, Budget: svc[svcIdx].budget, Source: source, Remarks: i % 3 === 0 ? 'Instagram + Google dono chahiye' : '',
      Status: status, Next_Followup: nextIn === null ? '' : S.addDays_(today, nextIn), Last_Call_Date: calls ? ago(Math.max(0, (i % 4))) : '',
      Call_Count: calls, Added_By: 'Keshav', Updated_At: stampAgo(i % 4), Deleted: false
    };
    S.appendRow_('leads', lead);
    leadRows.push(lead);
    for (let c = 0; c < calls; c++) {
      const isLast = c === calls - 1;
      const out = isLast ? status : (c % 2 ? 'Interested / Follow-up' : 'Not Picked / Busy');
      const pool = notes[out] || [''];
      const dAgo = Math.min(added, Math.max(0, (i % 4) + (calls - 1 - c) * 3));
      S.appendRow_('calls', {
        Call_ID: `C${i}_${c}`, Lead_ID: lead.Lead_ID, Call_Date: ago(dAgo), Business_Name: biz, Client_Name: owner, Phone: lead.Phone,
        Service: lead.Service, Outcome: out, Notes: pool[(i + c) % pool.length] || '(Call nahi utha)', Next_Followup: '', Called_By: 'Keshav',
        Timestamp: stampAgo(dAgo, 10 + (c % 7), (i * 13) % 60)
      });
    }
  });
  // Extra calls over the last 14 days (for the chart)
  for (let d = 0; d < 14; d++) {
    const n = [6, 9, 4, 11, 8, 0, 7, 12, 10, 5, 9, 13, 7, 3][d];
    for (let k = 0; k < n; k++) {
      const lead = leadRows[(d * 5 + k) % leadRows.length];
      S.appendRow_('calls', {
        Call_ID: `CX${d}_${k}`, Lead_ID: lead.Lead_ID, Call_Date: ago(d), Business_Name: lead.Business_Name, Client_Name: lead.Client_Name,
        Phone: lead.Phone, Service: lead.Service, Outcome: k % 3 ? 'Not Picked / Busy' : 'Interested / Follow-up',
        Notes: k % 3 ? '(Call nahi utha)' : 'Baat hui, follow-up', Next_Followup: '', Called_By: 'Keshav', Timestamp: stampAgo(d, 10 + (k % 8), (k * 7) % 60)
      });
    }
  }

  const deals = leadRows.filter(l => l.Status === 'Deal Done');
  const setups = [
    { mode: 'On-Site Visit', stage: 'Ads / Work Live', start: 75, visit: -6, loc: 'Bailey Road, near Hartali More', ads: [15000, 11200] },
    { mode: 'Online Work', stage: 'Editing', start: 40, ads: [5000, 3100] },
    { mode: 'On-Site Visit', stage: 'Visit Scheduled', start: 12, visit: 2, loc: 'Saguna More, Danapur' },
    { mode: 'Pending Setup', stage: 'New Handover', start: 1 },
    { mode: 'Online Work', stage: 'Shoot / Design', start: 20, oneTime: 18000 }
  ];
  deals.forEach((l, i) => {
    const st = setups[i % setups.length];
    const sv = svc.find(s => s.name === l.Service);
    const client = {
      Client_ID: 'CL' + (500 + i), Lead_ID: l.Lead_ID, Deal_Date: ago(st.start), Business_Name: l.Business_Name, Client_Name: l.Client_Name, Phone: l.Phone,
      Service: l.Service, Est_Budget: l.Budget, Billing_Type: st.oneTime ? 'One-time' : 'Monthly', Deal_Amount: st.oneTime || 0,
      Monthly_Fee: st.oneTime ? 0 : sv.fee, Start_Date: ago(st.start), End_Date: '', Work_Mode: st.mode, Work_Status: st.stage,
      Visit_Date: st.visit !== undefined ? S.addDays_(today, st.visit) : '', Location_Name: st.loc || l.Area, Maps_URL: st.loc ? 'https://maps.google.com/?q=' + encodeURIComponent(st.loc + ', Patna') : '',
      Ads_Client_Budget: st.ads ? st.ads[0] : 0, Ads_Actual_Spend: st.ads ? st.ads[1] : 0, Paid_Amount: 0, Pending_Amount: 0, Updated_At: stampAgo(1), Deleted: false
    };
    S.appendRow_('clients', client);
    const pays = { 0: [[72, 10000], [44, 10000], [14, 6000]], 1: [[40, 5000], [9, 5000]], 2: [[12, 25000]], 4: [[20, 9000], [3, 4000]] }[i % 5] || [];
    pays.forEach(([d, amt], k) => S.appendRow_('payments', {
      Pay_ID: `P${i}_${k}`, Client_ID: client.Client_ID, Business_Name: client.Business_Name, Pay_Date: ago(d), Amount: amt,
      Mode: k % 2 ? 'Cash' : 'UPI / PhonePe / GPay', Note: k === 0 ? 'Advance' : 'Monthly installment', Added_By: 'Arjun', Timestamp: stampAgo(d, 16), Deleted: false
    }));
    const works = [[st.start - 1, 'New Handover', 'Onboarding call kiya, requirements note kiye'], [Math.max(0, st.start - 5), 'Shoot / Design', 'Shop par 4 reels shoot hui'], [Math.max(0, st.start - 9), st.stage, 'Editing ke baad client ko preview bheja']];
    works.slice(0, 1 + (i % 3)).forEach(([d, s, t], k) => S.appendRow_('work', {
      Log_ID: `W${i}_${k}`, Client_ID: client.Client_ID, Business_Name: client.Business_Name, Work_Date: ago(d), Status: s, Update_Text: t,
      Added_By: 'Arjun', Timestamp: stampAgo(d, 18), Deleted: false
    }));
  });

  const exps = [[0, 120, 'Food / Tea / Snacks', 'Chai nashta team'], [1, 450, 'Travel / Petrol / Shoot', 'Bailey Road shoot petrol'], [2, 999, 'WiFi / Internet', 'JioFiber monthly'],
    [4, 1499, 'Software / Tools', 'Canva Pro'], [6, 8000, 'Office Rent / Electricity', 'Office rent'], [8, 300, 'Food / Tea / Snacks', 'Client meeting snacks'],
    [11, 650, 'Travel / Petrol / Shoot', 'Danapur visit'], [15, 2200, 'Office Rent / Electricity', 'Bijli bill'], [33, 8000, 'Office Rent / Electricity', 'Office rent'],
    [36, 999, 'WiFi / Internet', 'JioFiber monthly'], [40, 2500, 'Other / Misc', 'Visiting cards print']];
  exps.forEach(([d, amt, cat, desc], k) => S.appendRow_('expenses', {
    Exp_ID: 'E' + k, Exp_Date: ago(d), Amount: amt, Category: cat, Description: desc, Added_By: 'Arjun', Timestamp: stampAgo(d, 13), Deleted: false
  }));
  resetMemo();
  S.syncAllClientTotals_();
  save();
  console.log('Demo data ready. ' + PIN_NOTE);
}

if (needInit && SEED) seed();
else if (needInit) { initEmpty(); save(); console.log('Khaali CRM ready (koi lead/client nahi). ' + PIN_NOTE); }
else console.log('Pichla local data load hua. ' + PIN_NOTE);

// ---------------- HTTP ----------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      resetMemo();
      let out;
      try { out = sandbox.doPost({ postData: { contents: body } }).getContent(); }
      catch (e) { out = JSON.stringify({ success: false, message: 'Dev server error: ' + e.message }); }
      save();
      // Apps Script jaisa thoda delay, taaki loading states dikh sakein
      setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out); }, 250);
    });
    return;
  }
  if (url.pathname === '/assets/config.js') {
    res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
    res.end("window.MW_CONFIG = { API_URL: '/api', ENV: 'local' };");
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.resolve(ROOT, '.' + p);
  if (!file.startsWith(ROOT + path.sep) || file.includes(`${path.sep}dev${path.sep}`) || file.includes(`${path.sep}.git`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`MetaWings CRM local: http://localhost:${PORT}`));
