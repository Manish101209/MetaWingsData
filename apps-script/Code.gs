/**
 * MetaWings CRM v3 — Google Apps Script backend
 * ------------------------------------------------------------
 * Ye file Google Sheet ke Apps Script editor (Extensions → Apps Script) mein
 * paste karein. Setup steps README.md mein hain.
 *
 *  - Har request PIN ya session token se verify hoti hai (pehle write APIs
 *    bina kisi check ke khule the).
 *  - Galat PIN par lockout (brute-force se bachav).
 *  - Har role ko sirf uska data milta hai.
 *  - Columns header ke naam se padhe jaate hain, isliye purani sheet ka
 *    column order badla ho to bhi data sahi padha jayega.
 *  - Paid / Pending hamesha Payments sheet se calculate hota hai.
 *  - Monthly retainer clients ka bill har mahine apne aap judta hai.
 */

// ============================================================
// CONFIG — yahan apne hisaab se badlein
// ============================================================
var CONFIG = {
  APP_VERSION: '3.0.0',
  // Script Sheet ke andar hai (Extensions → Apps Script) to khali chhodein.
  // Alag (standalone) script hai to Sheet ke URL ka /d/ ke baad wala ID yahan dalein.
  SPREADSHEET_ID: '',
  TZ: 'Asia/Kolkata',
  SESSION_SECONDS: 6 * 60 * 60,      // 6 ghante idle ke baad dobara PIN
  MAX_LOGIN_FAILS: 10,               // itne galat PIN ke baad...
  LOCK_MINUTES: 15,                  // ...itne minute login band
  DAILY_CALL_TARGET: 40,

  // Pehla naam jo sheet mein mil jaaye wahi use hoga (case/space ignore).
  // Koi na mile to pehle naam se nayi sheet ban jaayegi.
  SHEETS: {
    team:     ['Team', 'Users', 'Staff'],
    leads:    ['Leads', 'Lead', 'Leads_DB', 'Sales_Leads'],
    calls:    ['Calls', 'Call_Logs', 'Call_Log', 'CallLogs', 'Calls_Log'],
    clients:  ['Clients', 'Active_Clients', 'Client'],
    payments: ['Payments', 'Client_Payments', 'Installments', 'Payment_Logs'],
    work:     ['Work_Logs', 'WorkLogs', 'Work_Log', 'Client_Work_Logs', 'Daily_Work'],
    expenses: ['Expenses', 'Office_Expenses', 'Office_Expense', 'OfficeExpenses']
  },

  SERVICES: [
    { name: 'AI Video + Ad Pack (₹5k/mo)', label: 'AI Video + Ad Pack', fee: 5000, billing: 'Monthly', budget: '₹5,000 / month' },
    { name: 'Lead Generation Pack (₹10k/mo)', label: 'Lead Generation Pack', fee: 10000, billing: 'Monthly', budget: '₹10,000 / month' },
    { name: '360° Brand Growth Partner (₹50k/mo)', label: '360° Brand Growth Partner', fee: 50000, billing: 'Monthly', budget: '₹50,000 / month' },
    { name: 'Custom / Single Service', label: 'Custom / Single Service', fee: 0, billing: 'One-time', budget: 'Custom Budget' }
  ],
  BUDGETS: ['₹5,000 / month', '₹10,000 / month', '₹50,000 / month', 'Custom Budget', 'Not Disclosed'],
  SOURCES: ['Meta Ad', 'Cold Call / Field Visit', 'Instagram DM', 'Google / GMB', 'Referral', 'Website', 'Other'],
  WORK_STAGES: ['New Handover', 'Visit Scheduled', 'Shoot / Design', 'Editing', 'Ads / Work Live', 'Completed'],
  WORK_MODES: ['Pending Setup', 'Online Work', 'On-Site Visit'],
  PAY_MODES: ['UPI / PhonePe / GPay', 'Cash', 'Bank Transfer / NEFT', 'Cheque'],
  EXP_CATEGORIES: ['WiFi / Internet', 'Office Rent / Electricity', 'Food / Tea / Snacks', 'Travel / Petrol / Shoot', 'Software / Tools', 'Salary / Staff', 'Marketing / Ads (Own)', 'Other / Misc']
};

var LEAD = {
  NEW: 'New Lead',
  FOLLOW: 'Interested / Follow-up',
  NOPICK: 'Not Picked / Busy',
  NOTINT: 'Not Interested',
  DONE: 'Deal Done'
};
var OUTCOMES = [LEAD.FOLLOW, LEAD.NOPICK, LEAD.NOTINT, LEAD.DONE];
// Calls sheet mein ye "call" nahi, ek event hai: Ops ne deal wapas Sales ko bheji (reason Notes mein)
var RETURNED = 'Handover Returned';
var ROLES = ['ADMIN', 'SALES', 'OPS'];

var SCHEMA = {
  team:     ['Name', 'PIN', 'Role', 'Active'],
  leads:    ['Lead_ID', 'Date', 'Area', 'Business_Name', 'Client_Name', 'Phone', 'Service', 'Budget', 'Source', 'Remarks', 'Status', 'Next_Followup', 'Last_Call_Date', 'Call_Count', 'Added_By', 'Updated_At', 'Deleted'],
  calls:    ['Call_ID', 'Lead_ID', 'Call_Date', 'Business_Name', 'Client_Name', 'Phone', 'Service', 'Outcome', 'Notes', 'Next_Followup', 'Called_By', 'Timestamp'],
  clients:  ['Client_ID', 'Lead_ID', 'Deal_Date', 'Business_Name', 'Client_Name', 'Phone', 'Service', 'Est_Budget', 'Billing_Type', 'Deal_Amount', 'Monthly_Fee', 'Start_Date', 'End_Date', 'Work_Mode', 'Work_Status', 'Visit_Date', 'Location_Name', 'Maps_URL', 'Ads_Client_Budget', 'Ads_Actual_Spend', 'Paid_Amount', 'Pending_Amount', 'Updated_At', 'Deleted'],
  payments: ['Pay_ID', 'Client_ID', 'Business_Name', 'Pay_Date', 'Amount', 'Mode', 'Note', 'Added_By', 'Timestamp', 'Deleted'],
  work:     ['Log_ID', 'Client_ID', 'Business_Name', 'Work_Date', 'Status', 'Update_Text', 'Added_By', 'Timestamp', 'Deleted'],
  expenses: ['Exp_ID', 'Exp_Date', 'Amount', 'Category', 'Description', 'Added_By', 'Timestamp', 'Deleted']
};
var ID_FIELD = { leads: 'Lead_ID', calls: 'Call_ID', clients: 'Client_ID', payments: 'Pay_ID', work: 'Log_ID', expenses: 'Exp_ID' };
var ID_PREFIX = { leads: 'L', calls: 'C', clients: 'CL', payments: 'P', work: 'W', expenses: 'E' };

var DATE_COLS = toSet_(['Date', 'Next_Followup', 'Last_Call_Date', 'Call_Date', 'Deal_Date', 'Start_Date', 'End_Date', 'Visit_Date', 'Pay_Date', 'Work_Date', 'Exp_Date']);
var STAMP_COLS = toSet_(['Timestamp', 'Updated_At']);
var NUM_COLS = toSet_(['Call_Count', 'Deal_Amount', 'Monthly_Fee', 'Ads_Client_Budget', 'Ads_Actual_Spend', 'Paid_Amount', 'Pending_Amount', 'Amount']);
var BOOL_COLS = toSet_(['Deleted', 'Active']);

// ============================================================
// HTTP ENTRY POINTS
// ============================================================
function doGet() {
  return json_({ success: true, app: 'MetaWings CRM', version: CONFIG.APP_VERSION });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = route_(req);
  } catch (err) {
    out = { success: false, message: err && err.userMessage ? err.userMessage : 'Server error: ' + (err && err.message ? err.message : err) };
    if (!(err && err.userMessage)) console.error(err && err.stack ? err.stack : err);
  }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  var action = String(req.action || '');
  var p = req.payload || {};

  if (action === 'login') return login_(p);

  var user = getSession_(req.token);
  if (!user) return { success: false, code: 'AUTH', message: 'Session khatam ho gaya. PIN dobara dalein.' };

  if (action === 'logout') {
    CacheService.getScriptCache().remove('sess_' + req.token);
    return { success: true, message: 'Logout ho gaye.' };
  }
  if (action === 'sync') {
    return { success: true, user: user, data: buildData_(user) };
  }

  var h = HANDLERS[action];
  if (!h) fail_('Unknown action: ' + action);
  if (h.roles.indexOf(user.role) === -1) fail_('Aapke role (' + user.role + ') ko ye karne ki permission nahi hai.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var result;
  try {
    result = h.fn(p, user);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  if (result && result.duplicate) {
    return { success: false, duplicate: true, message: result.message, leadId: result.leadId };
  }
  var res = { success: true, message: typeof result === 'string' ? result : (result && result.message) || 'Saved.' };
  if (result && typeof result === 'object') {
    for (var k in result) if (k !== 'message') res[k] = result[k];
  }
  res.data = buildData_(user);
  return res;
}

var HANDLERS = {
  addLead:       { roles: ['ADMIN', 'SALES'], fn: addLead_ },
  editLead:      { roles: ['ADMIN', 'SALES'], fn: editLead_ },
  logCall:       { roles: ['ADMIN', 'SALES'], fn: logCall_ },
  deleteLead:    { roles: ['ADMIN'], fn: deleteLead_ },
  updateClient:  { roles: ['ADMIN', 'OPS'], fn: updateClient_ },
  returnToSales: { roles: ['ADMIN', 'OPS'], fn: returnToSales_ },
  addPayment:    { roles: ['ADMIN', 'OPS'], fn: addPayment_ },
  deletePayment: { roles: ['ADMIN'], fn: deletePayment_ },
  addWorkLog:    { roles: ['ADMIN', 'OPS'], fn: addWorkLog_ },
  deleteWorkLog: { roles: ['ADMIN', 'OPS'], fn: deleteWorkLog_ },
  addExpense:    { roles: ['ADMIN', 'OPS'], fn: addExpense_ },
  deleteExpense: { roles: ['ADMIN', 'OPS'], fn: deleteExpense_ }
};

// ============================================================
// AUTH
// ============================================================
function login_(p) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('login_fails') || 0);
  if (fails >= CONFIG.MAX_LOGIN_FAILS) {
    return { success: false, message: 'Bahut zyada galat PIN try hue. ' + CONFIG.LOCK_MINUTES + ' minute baad try karein.' };
  }
  var pin = String(p.pin || '').replace(/\D/g, '');
  if (pin.length < 4 || pin.length > 8) return { success: false, message: 'PIN 4 se 8 digit ka hota hai.' };

  var member = findMemberByPin_(pin);
  if (!member) {
    cache.put('login_fails', String(fails + 1), CONFIG.LOCK_MINUTES * 60);
    var left = CONFIG.MAX_LOGIN_FAILS - fails - 1;
    return { success: false, message: 'Galat PIN.' + (left <= 3 ? ' ' + Math.max(left, 0) + ' try bache hain.' : '') };
  }
  var user = { name: member.Name, role: member.Role };
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('sess_' + token, JSON.stringify(user), CONFIG.SESSION_SECONDS);
  return { success: true, token: token, user: user, data: buildData_(user) };
}

/** Purane app ke role naam (KESHAV / ARJUN) bhi chalein. */
function normRole_(r) {
  r = String(r || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (r === 'KESHAV' || r === 'SALES' || r === 'CALLER' || r === 'TELECALLER') return 'SALES';
  if (r === 'ARJUN' || r === 'OPS' || r === 'OPERATIONS' || r === 'ACCOUNTS' || r === 'OPSACCOUNTS') return 'OPS';
  if (r === 'ADMIN' || r === 'OWNER') return 'ADMIN';
  return r;
}

function findMemberByPin_(pin) {
  var team = readTable_('team');
  for (var i = 0; i < team.length; i++) {
    var m = team[i];
    if (!m.Name || !isActive_(m.Active)) continue;
    var stored = String(m.PIN || '').replace(/\D/g, '');
    if (!stored) continue;
    if (stored === pin || padLeft_(stored, pin.length) === pin) {
      m.Role = normRole_(m.Role);
      if (ROLES.indexOf(m.Role) === -1) continue;
      return m;
    }
  }
  return null;
}

function getSession_(token) {
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) return null;
  var cache = CacheService.getScriptCache();
  var raw = cache.get('sess_' + token);
  if (!raw) return null;
  var user;
  try { user = JSON.parse(raw); } catch (e) { return null; }
  // Team sheet mein member abhi bhi active hai? (Manish kisi ka access turant band kar sakta hai)
  var team = readTable_('team');
  var still = team.filter(function (m) {
    return m.Name === user.name && isActive_(m.Active) && normRole_(m.Role) === user.role;
  })[0];
  if (!still) { cache.remove('sess_' + token); return null; }
  cache.put('sess_' + token, raw, CONFIG.SESSION_SECONDS); // sliding expiry
  return user;
}

function isActive_(v) {
  if (v === '' || v === null || v === undefined) return true; // khali = active
  return isTrue_(v);
}

// ============================================================
// DATA FOR EACH ROLE
// ============================================================
function buildData_(user) {
  var today = today_();
  var role = user.role;
  var d = { today: today, me: user, config: publicConfig_() };

  if (role === 'ADMIN' || role === 'SALES') {
    var leads = readTable_('leads').filter(live_);
    var liveIds = toSet_(leads.map(function (l) { return l.Lead_ID; }));
    d.leads = leads.map(strip_);
    d.calls = readTable_('calls').filter(function (c) { return !c.Lead_ID || liveIds[c.Lead_ID]; }).map(strip_);
  }
  if (role === 'ADMIN' || role === 'OPS') {
    var payments = readTable_('payments').filter(live_);
    d.clients = readTable_('clients').filter(live_).map(function (c) { return strip_(enrichClient_(c, payments, today)); });
    d.payments = payments.map(strip_);
    d.workLogs = readTable_('work').filter(live_).map(strip_);
    d.expenses = readTable_('expenses').filter(live_).map(strip_);
    if (role === 'OPS') {
      var leadIds = toSet_(d.clients.map(function (c) { return c.Lead_ID; }).filter(String));
      var phones = toSet_(d.clients.map(function (c) { return normPhone_(c.Phone); }).filter(String));
      d.calls = readTable_('calls').filter(function (c) {
        return c.Lead_ID ? !!leadIds[c.Lead_ID] : !!phones[normPhone_(c.Phone)];
      }).map(strip_);
    }
  }
  if (role === 'ADMIN') {
    d.sheetUrl = ss_().getUrl();
    d.team = readTable_('team').filter(function (m) { return m.Name; }).map(function (m) {
      return { name: m.Name, role: normRole_(m.Role), active: isActive_(m.Active) };
    });
  }
  return d;
}

function publicConfig_() {
  return {
    services: CONFIG.SERVICES, budgets: CONFIG.BUDGETS, sources: CONFIG.SOURCES,
    workStages: CONFIG.WORK_STAGES, workModes: CONFIG.WORK_MODES, payModes: CONFIG.PAY_MODES,
    expCategories: CONFIG.EXP_CATEGORIES, outcomes: OUTCOMES, leadStatus: LEAD,
    dailyCallTarget: CONFIG.DAILY_CALL_TARGET, version: CONFIG.APP_VERSION
  };
}

/** Paid/Pending payments se calculate; monthly clients ka bill har cycle judta hai. */
function enrichClient_(c, payments, today) {
  var paid = 0;
  for (var i = 0; i < payments.length; i++) {
    if (payments[i].Client_ID === c.Client_ID) paid += num_(payments[i].Amount);
  }
  var billing = c.Billing_Type === 'Monthly' ? 'Monthly' : 'One-time';
  var billed = 0, cycles = 0, nextBill = '';
  if (billing === 'Monthly') {
    var start = c.Start_Date || c.Deal_Date;
    var until = c.End_Date && c.End_Date < today ? c.End_Date : today;
    cycles = start ? cyclesStarted_(start, until) : 0;
    billed = num_(c.Monthly_Fee) * cycles;
    if (start && (!c.End_Date || c.End_Date > today)) {
      nextBill = addMonths_(start, cycles);
      if (c.End_Date && nextBill > c.End_Date) nextBill = '';
    }
  } else {
    billed = num_(c.Deal_Amount);
  }
  c.Billing_Type = billing;
  c.Paid_Amount = paid;
  c.Billed_Amount = billed;
  c.Pending_Amount = Math.max(0, billed - paid);
  c.Advance_Amount = Math.max(0, paid - billed);
  c.Cycles = cycles;
  c.Next_Bill_Date = nextBill;
  c.Ads_Client_Budget = num_(c.Ads_Client_Budget);
  c.Ads_Actual_Spend = num_(c.Ads_Actual_Spend);
  c.Ads_Balance = c.Ads_Client_Budget - c.Ads_Actual_Spend;
  if (!c.Work_Status) c.Work_Status = 'New Handover';
  if (!c.Work_Mode) c.Work_Mode = 'Pending Setup';
  return c;
}

// ============================================================
// LEAD HANDLERS (Sales)
// ============================================================
function addLead_(p, user) {
  var today = today_();
  var lead = cleanLead_(p);
  var leads = readTable_('leads').filter(live_);
  var dup = findDupLead_(leads, lead.Phone, null);
  if (dup && !p.forceAdd) {
    return { duplicate: true, leadId: dup.Lead_ID, message: 'Ye number pehle se "' + dup.Business_Name + '" (' + (dup.Status || LEAD.NEW) + ') ke naam se hai.' };
  }
  var date = validDate_(p.date) || today;
  if (date > today) date = today;
  var next = validDate_(p.nextFollowup) || today;
  if (next < today) next = today;
  lead.Lead_ID = newId_('leads');
  lead.Date = date;
  lead.Status = LEAD.NEW;
  lead.Next_Followup = next;
  lead.Last_Call_Date = '';
  lead.Call_Count = 0;
  lead.Added_By = user.name;
  lead.Updated_At = stamp_();
  lead.Deleted = false;
  appendRow_('leads', lead);
  return { message: 'Lead save ho gayi. ' + (next === today ? 'Aaj ki call queue mein hai.' : 'Call date: ' + next), leadId: lead.Lead_ID };
}

function editLead_(p, user) {
  var lead = findRow_('leads', p.leadId);
  if (!lead) fail_('Lead nahi mili (shayad delete ho gayi).');
  var clean = cleanLead_(p);
  var dup = findDupLead_(readTable_('leads').filter(live_), clean.Phone, lead.Lead_ID);
  if (dup) fail_('Ye number "' + dup.Business_Name + '" lead mein pehle se hai.');
  var patch = clean;
  var active = lead.Status !== LEAD.DONE && lead.Status !== LEAD.NOTINT;
  var next = validDate_(p.nextFollowup);
  if (active && next) {
    if (next < today_()) fail_('Next call date aaj ya aage ki honi chahiye.');
    patch.Next_Followup = next;
  }
  patch.Updated_At = stamp_();
  updateRow_('leads', lead._row, patch);

  // Deal ho chuka hai to client card par bhi naam/number update karo
  var client = readTable_('clients').filter(live_).filter(function (c) { return c.Lead_ID && c.Lead_ID === lead.Lead_ID; })[0];
  if (client) {
    updateRow_('clients', client._row, { Business_Name: clean.Business_Name, Client_Name: clean.Client_Name, Phone: clean.Phone, Updated_At: stamp_() });
  }
  return 'Lead details update ho gayi.';
}

function logCall_(p, user) {
  var today = today_();
  var lead = findRow_('leads', p.leadId);
  if (!lead) fail_('Lead nahi mili (shayad delete ho gayi).');
  var outcome = String(p.outcome || '');
  if (OUTCOMES.indexOf(outcome) === -1) fail_('Call ka result chunein.');
  if (lead.Status === LEAD.DONE) fail_('Ye lead pehle hi Deal Done hai — client Ops team ke paas hai.');

  var notes = text_(p.notes, 1000);
  if (!notes && outcome !== LEAD.NOPICK) fail_('Client se kya baat hui, wo note likhein.');

  var next = '';
  if (outcome === LEAD.FOLLOW || outcome === LEAD.NOPICK) {
    next = validDate_(p.nextFollowup) || addDays_(today, 1);
    if (next < today) fail_('Next call date aaj ya aage ki honi chahiye.');
  }

  var deal = null;
  if (outcome === LEAD.DONE) deal = cleanDeal_(p.deal || {}, lead, today);

  updateRow_('leads', lead._row, {
    Status: outcome,
    Last_Call_Date: today,
    Call_Count: num_(lead.Call_Count) + 1,
    Next_Followup: next,
    Updated_At: stamp_()
  });
  appendRow_('calls', {
    Call_ID: newId_('calls'), Lead_ID: lead.Lead_ID, Call_Date: today,
    Business_Name: lead.Business_Name, Client_Name: lead.Client_Name, Phone: lead.Phone, Service: lead.Service,
    Outcome: outcome, Notes: notes || '(Call nahi utha)', Next_Followup: next, Called_By: user.name, Timestamp: stamp_()
  });

  if (outcome === LEAD.DONE) {
    var existing = readTable_('clients').filter(live_).filter(function (c) {
      return (c.Lead_ID && c.Lead_ID === lead.Lead_ID) || (!c.Lead_ID && normPhone_(c.Phone) === normPhone_(lead.Phone));
    })[0];
    if (!existing) {
      var clientId = newId_('clients');
      appendRow_('clients', {
        Client_ID: clientId, Lead_ID: lead.Lead_ID, Deal_Date: today,
        Business_Name: lead.Business_Name, Client_Name: lead.Client_Name, Phone: lead.Phone,
        Service: deal.service, Est_Budget: lead.Budget,
        Billing_Type: deal.billing, Deal_Amount: deal.billing === 'One-time' ? deal.amount : 0,
        Monthly_Fee: deal.billing === 'Monthly' ? deal.amount : 0, Start_Date: deal.start, End_Date: '',
        Work_Mode: 'Pending Setup', Work_Status: 'New Handover', Visit_Date: '', Location_Name: lead.Area || '', Maps_URL: '',
        Ads_Client_Budget: 0, Ads_Actual_Spend: 0, Paid_Amount: 0, Pending_Amount: 0, Updated_At: stamp_(), Deleted: false
      });
      syncClientTotals_(clientId);
    }
    return 'Deal Done! Client Ops team (Arjun) ke paas forward ho gaya.';
  }
  if (outcome === LEAD.NOTINT) return 'Lead "Not Interested" mein chali gayi.';
  return 'Call save ho gayi. Next call: ' + next;
}

function deleteLead_(p, user) {
  var lead = findRow_('leads', p.leadId);
  if (!lead) fail_('Lead nahi mili.');
  updateRow_('leads', lead._row, { Deleted: true, Updated_At: stamp_() });
  return 'Lead delete ho gayi.';
}

function cleanLead_(p) {
  var biz = text_(p.businessName, 120);
  if (!biz) fail_('Business / Shop ka naam zaroori hai.');
  var phone = normPhone_(p.phone);
  if (!/^[6-9]\d{9}$/.test(phone)) fail_('Sahi 10-digit mobile number dalein (6/7/8/9 se shuru).');
  var service = pick_(p.service, CONFIG.SERVICES.map(function (s) { return s.name; }), CONFIG.SERVICES[1].name);
  var budget = text_(p.budget, 60) || 'Not Disclosed';
  return {
    Business_Name: biz,
    Client_Name: text_(p.clientName, 80),
    Phone: phone,
    Area: text_(p.area, 80),
    Service: service,
    Budget: budget,
    Source: pick_(p.source, CONFIG.SOURCES, CONFIG.SOURCES[0]),
    Remarks: text_(p.remarks, 500)
  };
}

function cleanDeal_(d, lead, today) {
  var svc = serviceByName_(d.service || lead.Service) || serviceByName_(lead.Service);
  var service = svc ? svc.name : (lead.Service || CONFIG.SERVICES[3].name);
  var billing = d.billing === 'One-time' ? 'One-time' : (d.billing === 'Monthly' ? 'Monthly' : (svc ? svc.billing : 'One-time'));
  var amount = num_(d.amount);
  if (!(amount > 0) && svc) amount = svc.fee;
  if (amount < 0 || amount > 1e8) fail_('Deal amount sahi nahi hai.');
  var start = validDate_(d.startDate) || today;
  return { service: service, billing: billing, amount: amount, start: start };
}

function findDupLead_(leads, phone, exceptId) {
  for (var i = 0; i < leads.length; i++) {
    if (leads[i].Lead_ID !== exceptId && normPhone_(leads[i].Phone) === phone) return leads[i];
  }
  return null;
}

// ============================================================
// CLIENT / PAYMENT / WORK HANDLERS (Ops)
// ============================================================
function updateClient_(p, user) {
  var today = today_();
  var c = findRow_('clients', p.clientId);
  if (!c) fail_('Client nahi mila.');
  var patch = {};
  if (p.service) patch.Service = pick_(p.service, CONFIG.SERVICES.map(function (s) { return s.name; }), c.Service);
  patch.Work_Mode = pick_(p.workMode, CONFIG.WORK_MODES, c.Work_Mode || 'Pending Setup');
  patch.Work_Status = pick_(p.workStatus, CONFIG.WORK_STAGES, c.Work_Status || 'New Handover');
  patch.Visit_Date = p.visitDate ? (validDate_(p.visitDate) || fail_('Visit date sahi nahi hai.')) : '';
  patch.Location_Name = text_(p.locationName, 120);
  var url = String(p.mapsUrl || '').trim();
  if (url && !/^https:\/\/[^\s"'<>]+$/i.test(url)) fail_('Google Maps link https:// se shuru hona chahiye.');
  patch.Maps_URL = url;

  patch.Billing_Type = p.billingType === 'Monthly' ? 'Monthly' : 'One-time';
  patch.Deal_Amount = money_(p.dealAmount, 'Deal amount');
  patch.Monthly_Fee = money_(p.monthlyFee, 'Monthly fee');
  patch.Start_Date = p.startDate ? (validDate_(p.startDate) || fail_('Start date sahi nahi hai.')) : (c.Start_Date || c.Deal_Date || today);
  patch.End_Date = p.endDate ? (validDate_(p.endDate) || fail_('End date sahi nahi hai.')) : '';
  if (patch.End_Date && patch.End_Date < patch.Start_Date) fail_('End date, start date se pehle nahi ho sakti.');
  if (patch.Billing_Type === 'Monthly' && !(patch.Monthly_Fee > 0)) fail_('Monthly client ke liye monthly fee dalein.');
  if (patch.Work_Status === 'Completed' && patch.Billing_Type === 'Monthly' && !patch.End_Date) patch.End_Date = today;

  patch.Ads_Client_Budget = money_(p.adsBudget, 'Ads budget');
  patch.Ads_Actual_Spend = money_(p.adsSpend, 'Ads spend');
  patch.Updated_At = stamp_();
  updateRow_('clients', c._row, patch);
  syncClientTotals_(c.Client_ID);
  return 'Client details save ho gayi.';
}

/**
 * Deal nahi hua: client list se hatao (soft delete) aur lead ko Sales ki queue mein wapas bhejo.
 * Payment aa chuka ho to mana — pehle Admin payment entry hataye (paisa ka record galti se na mite).
 */
function returnToSales_(p, user) {
  var today = today_();
  var c = findRow_('clients', p.clientId);
  if (!c) fail_('Client nahi mila (shayad pehle hi wapas bhej diya gaya).');
  var pays = readTable_('payments').filter(live_).filter(function (x) { return x.Client_ID === c.Client_ID; });
  if (pays.length) {
    var total = pays.reduce(function (a, x) { return a + num_(x.Amount); }, 0);
    fail_('Is client ki ' + pays.length + ' payment entry hai (₹' + inr_(total) + '). Pehle Admin se payment entry hatwayein, phir Sales ko wapas bhejein.');
  }
  var reason = text_(p.reason, 500);
  if (!reason) fail_('Deal kyun nahi hua, wo likhein — Sales ko pata hona chahiye.');
  var close = p.leadAction === 'NOTINT';
  var next = '';
  if (!close) {
    next = validDate_(p.nextFollowup) || today;
    if (next < today) fail_('Call date aaj ya aage ki honi chahiye.');
  }
  var status = close ? LEAD.NOTINT : LEAD.FOLLOW;

  // Lead dhoondo: pehle Lead_ID se, phir phone se. Na mile (purana data) to nayi bana do.
  var lead = (c.Lead_ID && findRow_('leads', c.Lead_ID)) || findDupLead_(readTable_('leads').filter(live_), normPhone_(c.Phone), null);
  if (lead) {
    updateRow_('leads', lead._row, { Status: status, Next_Followup: next, Updated_At: stamp_() });
  } else {
    lead = {
      Lead_ID: newId_('leads'), Date: today, Area: c.Location_Name || '', Business_Name: c.Business_Name, Client_Name: c.Client_Name,
      Phone: normPhone_(c.Phone), Service: c.Service, Budget: c.Est_Budget || 'Not Disclosed', Source: 'Other', Remarks: '',
      Status: status, Next_Followup: next, Last_Call_Date: '', Call_Count: 0, Added_By: user.name, Updated_At: stamp_(), Deleted: false
    };
    appendRow_('leads', lead);
  }
  appendRow_('calls', {
    Call_ID: newId_('calls'), Lead_ID: lead.Lead_ID, Call_Date: today,
    Business_Name: c.Business_Name, Client_Name: c.Client_Name, Phone: c.Phone, Service: c.Service,
    Outcome: RETURNED, Notes: reason, Next_Followup: next, Called_By: user.name, Timestamp: stamp_()
  });
  updateRow_('clients', c._row, { Lead_ID: lead.Lead_ID, Work_Status: 'Returned to Sales', Updated_At: stamp_(), Deleted: true });
  if (close) return '"' + c.Business_Name + '" client list se hat gaya aur lead "Not Interested" mein chali gayi.';
  return '"' + c.Business_Name + '" Sales ko wapas bhej diya. Call date: ' + (next === today ? 'aaj' : next) + '.';
}

function addPayment_(p, user) {
  var today = today_();
  var c = findRow_('clients', p.clientId);
  if (!c) fail_('Client nahi mila.');
  var amount = num_(p.amount);
  if (!(amount > 0) || amount > 1e8) fail_('Sahi payment amount dalein.');
  var date = validDate_(p.payDate) || today;
  if (date > today) fail_('Aage ki date ka payment nahi ho sakta.');
  appendRow_('payments', {
    Pay_ID: newId_('payments'), Client_ID: c.Client_ID, Business_Name: c.Business_Name, Pay_Date: date,
    Amount: amount, Mode: pick_(p.mode, CONFIG.PAY_MODES, CONFIG.PAY_MODES[0]), Note: text_(p.note, 200),
    Added_By: user.name, Timestamp: stamp_(), Deleted: false
  });
  var t = syncClientTotals_(c.Client_ID);
  return '₹' + inr_(amount) + ' payment save ho gaya. Ab pending: ₹' + inr_(t ? t.Pending_Amount : 0);
}

function deletePayment_(p, user) {
  var pay = findRow_('payments', p.payId);
  if (!pay) fail_('Payment entry nahi mili.');
  updateRow_('payments', pay._row, { Deleted: true });
  syncClientTotals_(pay.Client_ID);
  return 'Payment entry hata di gayi.';
}

function addWorkLog_(p, user) {
  var today = today_();
  var c = findRow_('clients', p.clientId);
  if (!c) fail_('Client nahi mila.');
  var txt = text_(p.updateText, 1000);
  if (!txt) fail_('Aaj kya kaam hua, wo likhein.');
  var date = validDate_(p.workDate) || today;
  if (date > today) fail_('Aage ki date ka kaam log nahi ho sakta.');
  var status = p.newStatus ? pick_(p.newStatus, CONFIG.WORK_STAGES, '') : '';
  appendRow_('work', {
    Log_ID: newId_('work'), Client_ID: c.Client_ID, Business_Name: c.Business_Name, Work_Date: date,
    Status: status || c.Work_Status, Update_Text: txt, Added_By: user.name, Timestamp: stamp_(), Deleted: false
  });
  if (status && status !== c.Work_Status) {
    var patch = { Work_Status: status, Updated_At: stamp_() };
    if (status === 'Completed' && c.Billing_Type === 'Monthly' && !c.End_Date) patch.End_Date = today;
    updateRow_('clients', c._row, patch);
  }
  return 'Work update save ho gaya.';
}

function deleteWorkLog_(p, user) {
  var w = findRow_('work', p.logId);
  if (!w) fail_('Work entry nahi mili.');
  assertCanDeleteOwn_(w, user);
  updateRow_('work', w._row, { Deleted: true });
  return 'Work entry hata di gayi.';
}

// ============================================================
// EXPENSES
// ============================================================
function addExpense_(p, user) {
  var today = today_();
  var amount = num_(p.amount);
  if (!(amount > 0) || amount > 1e8) fail_('Sahi kharcha amount dalein.');
  var desc = text_(p.description, 200);
  if (!desc) fail_('Kharcha kis liye hua, wo likhein.');
  var date = validDate_(p.expDate) || today;
  if (date > today) fail_('Aage ki date ka kharcha nahi ho sakta.');
  appendRow_('expenses', {
    Exp_ID: newId_('expenses'), Exp_Date: date, Amount: amount,
    Category: pick_(p.category, CONFIG.EXP_CATEGORIES, 'Other / Misc'), Description: desc,
    Added_By: user.name, Timestamp: stamp_(), Deleted: false
  });
  return '₹' + inr_(amount) + ' kharcha save ho gaya.';
}

function deleteExpense_(p, user) {
  var e = findRow_('expenses', p.expId);
  if (!e) fail_('Kharcha entry nahi mili.');
  assertCanDeleteOwn_(e, user);
  updateRow_('expenses', e._row, { Deleted: true });
  return 'Kharcha entry hata di gayi.';
}

/** Admin sab hata sakta hai; baaki log sirf apni aaj ki entry. */
function assertCanDeleteOwn_(row, user) {
  if (user.role === 'ADMIN') return;
  var sameDay = String(row.Timestamp || '').slice(0, 10) === today_();
  if (row.Added_By !== user.name || !sameDay) fail_('Sirf apni aaj ki entry hata sakte hain. Purani entry ke liye Admin se kahein.');
}

// ============================================================
// CLIENT TOTALS (sheet mein dekhne ke liye likh dete hain)
// ============================================================
function syncClientTotals_(clientId) {
  var c = findRow_('clients', clientId);
  if (!c) return null;
  var e = enrichClient_(c, readTable_('payments').filter(live_), today_());
  updateRow_('clients', c._row, { Paid_Amount: e.Paid_Amount, Pending_Amount: e.Pending_Amount });
  return e;
}

function syncAllClientTotals_() {
  var payments = readTable_('payments').filter(live_);
  var today = today_();
  readTable_('clients').filter(live_).forEach(function (c) {
    var paid = c.Paid_Amount, pend = c.Pending_Amount;
    var e = enrichClient_(c, payments, today);
    if (num_(paid) !== e.Paid_Amount || num_(pend) !== e.Pending_Amount) {
      updateRow_('clients', c._row, { Paid_Amount: e.Paid_Amount, Pending_Amount: e.Pending_Amount });
    }
  });
}

// ============================================================
// ONE-TIME SETUP — Apps Script editor se "setup" run karein
// ============================================================
function setup() {
  var report = ['Main Google Sheet (yahi data save hota hai): ' + ss_().getUrl()];
  Object.keys(SCHEMA).forEach(function (key) {
    var sh = sheet_(key);
    var map = colMap_(key);
    report.push(key + ' → sheet "' + sh.getName() + '" (' + Math.max(sh.getLastRow() - 1, 0) + ' rows)');
    // Purani rows mein ID nahi hai to bhar do (delete/edit ke liye zaroori)
    var idField = ID_FIELD[key];
    if (idField) {
      readTable_(key).forEach(function (r) {
        if (!r[idField]) updateRow_(key, r._row, objOf_(idField, newId_(key)));
      });
    }
  });

  // Purane clients ko unki lead se jodo (phone se)
  var leads = readTable_('leads');
  readTable_('clients').forEach(function (c) {
    if (c.Lead_ID) return;
    var match = leads.filter(function (l) { return normPhone_(l.Phone) && normPhone_(l.Phone) === normPhone_(c.Phone); })[0];
    if (match) updateRow_('clients', c._row, { Lead_ID: match.Lead_ID });
  });
  // Khali status wali leads = New Lead
  readTable_('leads').forEach(function (l) {
    if (!l.Status) updateRow_('leads', l._row, { Status: LEAD.NEW, Next_Followup: l.Next_Followup || today_() });
  });

  // Team sheet khali hai to 3 members random 6-digit PIN ke saath
  var team = readTable_('team').filter(function (m) { return m.Name; });
  if (team.length === 0) {
    [['Manish', 'ADMIN'], ['Keshav', 'SALES'], ['Arjun', 'OPS']].forEach(function (m) {
      var pin = String(100000 + Math.floor(Math.random() * 900000));
      appendRow_('team', { Name: m[0], PIN: pin, Role: m[1], Active: true });
      report.push('PIN ' + m[0] + ' (' + m[1] + '): ' + pin);
    });
    report.push('Ye PINs Team sheet mein bhi hain — wahan se badal sakte hain.');
  } else {
    team.forEach(function (m) {
      if (String(m.PIN || '').replace(/\D/g, '').length < 6) report.push('WARNING: ' + m.Name + ' ka PIN 6 digit se chhota hai — 6 digit rakhein.');
    });
  }
  syncAllClientTotals_();
  SpreadsheetApp.flush();
  Logger.log(report.join('\n'));
  return report;
}

// ============================================================
// SHEET HELPERS (header ke naam se padhna/likhna)
// ============================================================
var _memo = { sheets: {}, maps: {}, tables: {} };

function ss_() {
  var ss = CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) fail_('Google Sheet nahi mili. Script ko Sheet ke andar (Extensions → Apps Script) rakhein, ya CONFIG.SPREADSHEET_ID bharein.');
  return ss;
}

function normKey_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sheet_(key) {
  if (_memo.sheets[key]) return _memo.sheets[key];
  var ss = ss_();
  var names = CONFIG.SHEETS[key];
  var byNorm = {};
  ss.getSheets().forEach(function (s) { byNorm[normKey_(s.getName())] = s; });
  var sh = null;
  for (var i = 0; i < names.length && !sh; i++) sh = byNorm[normKey_(names[i])] || null;
  if (!sh) {
    sh = ss.insertSheet(names[0]);
    sh.getRange(1, 1, 1, SCHEMA[key].length).setValues([SCHEMA[key]]);
    sh.setFrozenRows(1);
  }
  _memo.sheets[key] = sh;
  return sh;
}

/** canonical column name → 1-based column index. Missing columns end mein add ho jaate hain. */
function colMap_(key) {
  if (_memo.maps[key]) return _memo.maps[key];
  var sh = sheet_(key);
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var hdr = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  var normToCanon = {};
  SCHEMA[key].forEach(function (c) { normToCanon[normKey_(c)] = c; });
  hdr.forEach(function (h, i) {
    var canon = normToCanon[normKey_(h)];
    if (canon && !map[canon]) map[canon] = i + 1;
  });
  var missing = SCHEMA[key].filter(function (c) { return !map[c]; });
  if (missing.length) {
    var start = hdr.filter(function (h) { return String(h).trim() !== ''; }).length ? lastCol + 1 : 1;
    if (start === 1) { map = {}; missing = SCHEMA[key]; }
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
    missing.forEach(function (c, i) { map[c] = start + i; });
  }
  _memo.maps[key] = map;
  return map;
}

function readTable_(key) {
  if (_memo.tables[key]) return _memo.tables[key].map(function (r) { return shallow_(r); });
  var sh = sheet_(key);
  var map = colMap_(key);
  var last = sh.getLastRow();
  var width = 0;
  for (var k in map) width = Math.max(width, map[k]);
  var rows = [];
  if (last >= 2) {
    var tz = ss_().getSpreadsheetTimeZone() || CONFIG.TZ;
    var vals = sh.getRange(2, 1, last - 1, width).getValues();
    for (var i = 0; i < vals.length; i++) {
      var o = { _row: i + 2 };
      var any = false;
      for (var col in map) {
        var v = normCell_(col, vals[i][map[col] - 1], tz);
        if (v !== '' && v !== 0 && v !== false) any = true;
        o[col] = v;
      }
      if (any) rows.push(o);
    }
  }
  _memo.tables[key] = rows;
  return rows.map(function (r) { return shallow_(r); });
}

function normCell_(col, v, tz) {
  if (NUM_COLS[col]) {
    if (v === '' || v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[₹,\s]/g, ''));
    return isFinite(n) ? n : 0;
  }
  if (BOOL_COLS[col]) {
    if (v === '' || v === null || v === undefined) return '';
    return isTrue_(v);
  }
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    if (DATE_COLS[col]) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm');
  }
  if (v === null || v === undefined) return '';
  var s = String(v).trim();
  if (DATE_COLS[col]) return validDate_(s) || s;
  return s;
}

function appendRow_(key, obj) {
  var sh = sheet_(key);
  var map = colMap_(key);
  var width = 0;
  for (var k in map) width = Math.max(width, map[k]);
  var row = [];
  for (var i = 0; i < width; i++) row.push('');
  for (var col in map) row[map[col] - 1] = toCell_(col, obj[col]);
  sh.getRange(sh.getLastRow() + 1, 1, 1, width).setValues([row]);
  delete _memo.tables[key];
}

function updateRow_(key, rowNum, patch) {
  var sh = sheet_(key);
  var map = colMap_(key);
  for (var col in patch) {
    if (!map[col]) continue;
    sh.getRange(rowNum, map[col]).setValue(toCell_(col, patch[col]));
  }
  delete _memo.tables[key];
}

function findRow_(key, id) {
  if (!id) return null;
  var idField = ID_FIELD[key];
  var rows = readTable_(key);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idField]) === String(id) && !isTrue_(rows[i].Deleted)) return rows[i];
  }
  return null;
}

/** Sheets ko auto-convert (date/formula) se bachane ke liye text ke aage apostrophe. */
function toCell_(col, v) {
  if (NUM_COLS[col]) return num_(v);
  if (BOOL_COLS[col]) return v === '' ? '' : !!v;
  if (v === null || v === undefined || v === '') return '';
  var s = String(v);
  if (DATE_COLS[col]) return validDate_(s) || '';
  if (STAMP_COLS[col]) return s;
  return "'" + s;
}

// ============================================================
// SMALL UTILS
// ============================================================
function fail_(msg) {
  var e = new Error(msg);
  e.userMessage = msg;
  throw e;
}
function today_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd'); }
function stamp_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd HH:mm'); }
function newId_(key) {
  return ID_PREFIX[key] + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}
function live_(r) { return !isTrue_(r.Deleted); }
function isTrue_(v) { return v === true || /^(true|yes|1|y)$/i.test(String(v).trim()); }
function num_(v) {
  var n = Number(String(v === undefined || v === null ? '' : v).replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : 0;
}
function money_(v, label) {
  var n = num_(v);
  if (n < 0 || n > 1e8) fail_(label + ' sahi nahi hai.');
  return Math.round(n * 100) / 100;
}
function text_(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max || 500);
}
function pick_(v, list, fallback) { return list.indexOf(v) !== -1 ? v : fallback; }
function normPhone_(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
  return d;
}
function padLeft_(s, n) { s = String(s); while (s.length < n) s = '0' + s; return s; }
function validDate_(s) {
  s = String(s || '').trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    var m2 = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); // dd/mm/yyyy
    if (!m2) return '';
    m = [null, m2[3], padLeft_(m2[2], 2), padLeft_(m2[1], 2)];
  }
  var y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth_(y, mo)) return '';
  return m[1] + '-' + padLeft_(mo, 2) + '-' + padLeft_(d, 2);
}
function daysInMonth_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function addDays_(iso, n) {
  var p = iso.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + padLeft_(d.getUTCMonth() + 1, 2) + '-' + padLeft_(d.getUTCDate(), 2);
}
function addMonths_(iso, n) {
  var p = iso.split('-').map(Number);
  var t = (p[1] - 1) + n;
  var y = p[0] + Math.floor(t / 12);
  var m = ((t % 12) + 12) % 12 + 1;
  var d = Math.min(p[2], daysInMonth_(y, m));
  return y + '-' + padLeft_(m, 2) + '-' + padLeft_(d, 2);
}
/** Start date se 'until' tak kitne billing cycle shuru ho chuke (start wala mahina bhi gina). */
function cyclesStarted_(start, until) {
  if (!start || !until || until < start) return 0;
  var s = start.split('-').map(Number), u = until.split('-').map(Number);
  var months = (u[0] - s[0]) * 12 + (u[1] - s[1]);
  if (u[2] < Math.min(s[2], daysInMonth_(u[0], u[1]))) months -= 1;
  return months + 1;
}
function serviceByName_(name) {
  for (var i = 0; i < CONFIG.SERVICES.length; i++) if (CONFIG.SERVICES[i].name === name) return CONFIG.SERVICES[i];
  return null;
}
function inr_(n) {
  n = Math.round(num_(n));
  var s = String(Math.abs(n));
  var last3 = s.slice(-3), rest = s.slice(0, -3);
  if (rest) last3 = ',' + last3;
  return (n < 0 ? '-' : '') + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + last3;
}
function toSet_(arr) { var o = {}; arr.forEach(function (x) { o[x] = true; }); return o; }
function objOf_(k, v) { var o = {}; o[k] = v; return o; }
function shallow_(r) { var o = {}; for (var k in r) o[k] = r[k]; return o; }
function strip_(r) { var o = shallow_(r); delete o._row; return o; }
