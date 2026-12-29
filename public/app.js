/* TANVEER FAISAL & CO. — Core Practice Management Engine (app.js)
 * Auth, RBAC, Client Master + Excel/CSV Import & Duplicate Detection,
 * Configurable Pakistan Compliance Engine, QR Invoices + Recurring Billing, Receipts + Vouchers.
 */
window.TFCO = (function () {
  'use strict';

  const CURRENCIES = ['PKR', 'SAR', 'QAR', 'AED', 'USD', 'GBP', 'EUR'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ENTITIES = [
    ['private', 'Private limited company'],
    ['pub_unl', 'Public company (unlisted)'],
    ['listed', 'Public company (listed)'],
    ['npo', 'Section 42 not-for-profit'],
    ['aop', 'AOP / LLP'],
    ['individual', 'Individual / sole proprietor'],
    ['trust', 'Trust / society'],
    ['foreign', 'Foreign-based client (KSA, Qatar, UAE)']
  ];
  const SERVICES = [
    ['audit', 'Audit', 'Annual, interim and year-end'],
    ['secp', 'Advisory: SECP filings', 'AGM, annual return, director changes'],
    ['prop', 'Advisory: Proposals', 'Bid, draft, review, submit'],
    ['wht', 'Tax: Withholding', 'Monthly deposit and statement'],
    ['inc', 'Tax: Income tax', 'Advance tax, computation, return'],
    ['sales', 'Tax: Sales tax', 'Monthly return and reconciliation']
  ];
  const ENG_SERVICES = [
    'External Audit', 'Internal Audit', 'Taxation', 'Accounting and Bookkeeping',
    'Financial Reporting', 'Corporate Advisory', 'Business Registration',
    'Feasibility Studies', 'Management Consultancy'
  ];
  const ROLES = ['Administrator', 'Partner', 'Executive Director', 'Manager', 'HR Officer', 'Supervisor', 'Senior Associate', 'Associate', 'Accounts Officer'];
  const PAYMENT_MODES = ['Bank transfer', 'Raast / IBFT', 'Cheque', 'Cash', 'Online / mobile banking', 'Pay order', 'Other'];
  const TOKEN_KEY = 'tfco_auth_token_v2';

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: null,
    perms: [],
    db: { settings: { accounts: [], taxRules: [], complianceRules: [] }, users: [], clients: [], engagements: [], tasks: [], invoices: [], receipts: [], auditLogs: [] },
    ui: {
      tab: 'check',
      clientQuery: '', clientFilter: 'all', selectedClientId: null, clientDraft: null, clientDirty: false, openNotes: {},
      importRows: [],
      engQuery: '', engFilter: 'all', selectedEngId: null, engDraft: null, engDirty: false,
      taskQuery: '', taskFilter: 'all', selectedTaskId: null, taskDraft: null, taskDirty: false,
      invQuery: '', invFilter: 'all', selectedInvId: null, invDraft: null, invDirty: false,
      recQuery: '', selectedRecId: null, recDraft: null, recDirty: false,
      repTab: 'client-master', repFrom: `${new Date().getFullYear()}-01`, repTo: `${new Date().getFullYear()}-12`, repClientId: '',
      alrFilter: 'all', cachedAlerts: [],
      userDraft: null, logFilter: '',
      setDraft: null
    }
  };

  // --- Utilities ---
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid(p) { return `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
  function num(v) { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }
  function fmtNum(n) { return num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function toISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function todayISO() { return toISO(new Date()); }
  function parseISO(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function addMonths(d, n) {
    const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
  }
  function endOfMonth(y, m) { return new Date(y, m + 1, 0); }
  function prevWorkday(d) { const w = d.getDay(); return w === 6 ? addDays(d, -1) : (w === 0 ? addDays(d, -2) : d); }
  function diffDays(a, b) { return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000); }
  function fmtDate(iso) { const d = parseISO(iso); return d ? `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}` : ''; }
  function entityLabel(c) { const f = ENTITIES.find(e => e[0] === c); return f ? f[1] : c; }
  function truncate(s, m) { return s.length > m ? s.slice(0, m - 1) + '…' : s; }
  function can(perm) { return state.perms.includes(perm); }
  function clientName(id) { const c = state.db.clients.find(x => x.id === id); return c ? c.name : '(Unknown client)'; }
  function userName(id) { const u = state.db.users.find(x => x.id === id); return u ? u.fullName : '(Unassigned)'; }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
  }
  function showModal(html) { const m = document.getElementById('modal'); m.innerHTML = html; m.hidden = false; }
  function closeModal() { const m = document.getElementById('modal'); m.hidden = true; m.innerHTML = ''; }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function toCsv(headers, rows) {
    const cell = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    return [headers.map(cell).join(','), ...rows.map(r => r.map(cell).join(','))].join('\r\n');
  }
  function exportExcelWorkbook(filename, sheets) {
    const xmlEsc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = sheets.map(({ name, headers, rows }) => {
      const rowXml = arr => '<Row>' + arr.map(v => {
        const isNum = typeof v === 'number' && Number.isFinite(v);
        return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(v)}</Data></Cell>`;
      }).join('') + '</Row>';
      return `<Worksheet ss:Name="${xmlEsc(name.slice(0, 31))}"><Table>${rowXml(headers)}${rows.map(rowXml).join('')}</Table></Worksheet>`;
    }).join('');
    const wb = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${body}</Workbook>`;
    downloadFile(filename, wb, 'application/vnd.ms-excel');
  }

  // --- API Client ---
  async function api(path, opts) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (opts && opts.headers) || {});
    if (state.token) headers['X-Auth-Token'] = state.token;
    const res = await fetch(path, Object.assign({}, opts, { headers, cache: 'no-store' }));
    if (res.status === 401 && path !== '/api/auth/login') {
      logout(true);
      throw new Error('Session expired');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function toArr(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      if (Array.isArray(v.value)) return v.value;
      if (Object.keys(v).length > 0 && (v.id || v.number || v.code || v.username || v.name || v.label || v.desc || v.title)) return [v];
    }
    return [];
  }

  async function loadDb() {
    const d = await api('/api/db', { method: 'GET' });
    state.db = d || {};
    state.db.settings = state.db.settings || {};
    state.db.settings.accounts = toArr(state.db.settings.accounts);
    state.db.settings.taxRules = toArr(state.db.settings.taxRules);
    state.db.settings.complianceRules = toArr(state.db.settings.complianceRules);
    state.db.clients = toArr(state.db.clients).map(c => Object.assign(c, {
      extras: toArr(c.extras),
      customReqs: toArr(c.customReqs),
      tasks: (c.tasks && typeof c.tasks === 'object' && !Array.isArray(c.tasks)) ? c.tasks : {}
    }));
    state.db.engagements = toArr(state.db.engagements).map(e => Object.assign(e, {
      staffIds: toArr(e.staffIds),
      deliverables: toArr(e.deliverables)
    }));
    state.db.tasks = toArr(state.db.tasks).map(t => Object.assign(t, { workLogs: toArr(t.workLogs) }));
    state.db.invoices = toArr(state.db.invoices).map(i => Object.assign(i, {
      lines: toArr(i.lines),
      reminders: toArr(i.reminders)
    }));
    state.db.receipts = toArr(state.db.receipts);
    state.db.users = toArr(state.db.users);
    state.db.auditLogs = toArr(state.db.auditLogs);
    state.db.referralPartners = toArr(state.db.referralPartners);
    state.db.referralAgreements = toArr(state.db.referralAgreements);
    state.db.commissionLedger = toArr(state.db.commissionLedger).map(x => Object.assign({}, x));
    state.db.commissionPayments = toArr(state.db.commissionPayments).map(x => Object.assign(x, { ledgerIds: toArr(x.ledgerIds) }));
    state.db.clientOwners = toArr(state.db.clientOwners);
    state.db.ownershipHistory = toArr(state.db.ownershipHistory);
    state.db.calendarTasks = toArr(state.db.calendarTasks).map(x => Object.assign(x, { missingFields: toArr(x.missingFields) }));
    state.db.importHistory = toArr(state.db.importHistory);
    state.db.quotations = toArr(state.db.quotations).map(q => Object.assign(q, { lines: toArr(q.lines), versions: toArr(q.versions) }));
    state.db.quotationTemplates = toArr(state.db.quotationTemplates).map(q => Object.assign(q, { lines: toArr(q.lines) }));
    state.db.timeEntries = toArr(state.db.timeEntries);
    state.db.monthlyTimesheets = toArr(state.db.monthlyTimesheets);
    state.db.leaveApplications = toArr(state.db.leaveApplications);
    state.db.dailyPlanning = toArr(state.db.dailyPlanning);
    state.db.bankStatements = toArr(state.db.bankStatements);
    state.db.reconciliationLogs = toArr(state.db.reconciliationLogs);
    state.db.hrCorrectionRequests = toArr(state.db.hrCorrectionRequests);
    state.db.users = state.db.users.map(u => Object.assign(u, {
      supportingDocs: toArr(u.supportingDocs), hrChangeHistory: toArr(u.hrChangeHistory)
    }));
    state.db.googleSyncLogs = toArr(state.db.googleSyncLogs).map(l => Object.assign(l, {
      unmatchedEmployees: toArr(l.unmatchedEmployees), unmatchedClients: toArr(l.unmatchedClients), errors: toArr(l.errors)
    }));
    state.db.settings.googleSync = Object.assign({
      planningSheetId: '1YSiV09E5XzW_gWYaF9gbBwZ_bMD2od9tAoN6RuB8Gkg',
      timesheetFolderId: '1JC9JAqArA_fg4VqA9rhqSttt6xvFTXFy',
      syncTimePkt: '08:00', standardDailyHrs: 8, twoWaySyncEnabled: false
    }, state.db.settings.googleSync || {});
    state.db.settings.leavePolicy = Object.assign({
      annualEntitlement: 14, sickEntitlement: 8, casualEntitlement: 8,
      categories: ['Annual Leave','Sick Leave','Casual Leave','Emergency Leave','Unpaid Leave','Other']
    }, state.db.settings.leavePolicy || {});
    state.db.settings.quotationCategories = toArr(state.db.settings.quotationCategories);
    if (!state.db.settings.quotationCategories.length) {
      state.db.settings.quotationCategories = ['Statutory Audit','Internal Audit','Taxation Services','Accounting & Bookkeeping','Financial Reporting','Corporate Advisory','Business Advisory','Other Professional Assignments'];
    }
    state.db.settings.referralSettings = Object.assign({
      maxYears: 3, year1Pct: 20, year2Pct: 15, year3Pct: 10, expiryNotifyDays: 30,
      defaultBasis: 'Total Fee', excludeTax: true, excludeReimb: true, postExpiryReceipts: 'exclude'
    }, state.db.settings.referralSettings || {});
    state.db.settings.completenessConfig = Object.assign({
      company: ['name','ntn','secpRegNo','registeredAddress','contactName','contactEmail','ownerId','relationshipManager'],
      individual: ['name','ntn','registeredAddress','contactName','contactEmail','ownerId','relationshipManager'],
      aop: ['name','ntn','registeredAddress','contactName','contactEmail','ownerId','relationshipManager'],
      foreign: ['name','registeredAddress','contactName','contactEmail','ownerId','relationshipManager']
    }, state.db.settings.completenessConfig || {});
  }

  async function saveDb(auditAction, auditEntity, auditId, auditDetail) {
    const payload = clone(state.db);
    payload._auditAction = auditAction || 'UPDATE';
    payload._auditEntity = auditEntity || 'database';
    payload._auditId = auditId || '';
    payload._auditDetail = auditDetail || 'Updated records';
    await api('/api/db', { method: 'PUT', body: JSON.stringify(payload) });
    if (can('audit')) {
      try { const fresh = await api('/api/db', { method: 'GET' }); state.db.auditLogs = fresh.auditLogs || []; } catch (_) {}
    }
  }

  function logout(silent) {
    if (state.token && !silent) api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.token = ''; state.user = null; state.perms = [];
    localStorage.removeItem(TOKEN_KEY);
    document.getElementById('appShell').hidden = true;
    document.getElementById('authScreen').hidden = false;
  }

  // --- Compliance Engine (Preserved FBR/SECP + Admin Rules + Client-Specific Requirements) ---
  function buildChecklist(client) {
    const pe = parseISO(client.periodEnd) || endOfMonth(new Date().getFullYear(), client.fye ?? 5);
    const today = new Date();
    const curY = today.getFullYear(), curM = today.getMonth();
    const svc = client.services || {};
    const rules = state.db.settings.complianceRules || [];
    const ruleByCode = code => rules.find(r => r.code === code && r.active !== false);

    const agmRule = ruleByCode('SECP-AGM');
    const agmOffset = agmRule ? num(agmRule.offsetDays || 120) : 120;
    const agmDate = parseISO(client.agm) || prevWorkday(addDays(pe, agmOffset));
    const arRule = ruleByCode('SECP-FORM-A');
    const arOffset = arRule ? num(arRule.offsetDays || 30) : 30;
    const fsRule = ruleByCode('FS-IFRS');
    const fsOffset = fsRule ? num(fsRule.offsetDays || 45) : 45;
    const whtDay = (ruleByCode('FBR-WHT-M') || {}).fixedDay || 15;
    const stDay = (ruleByCode('FBR-STR-M') || {}).fixedDay || 15;

    const sections = [];
    sections.push({
      title: 'Client set-up',
      groups: [{
        name: 'Engagement',
        items: [
          { id: 'm1', label: 'Engagement letter signed and on file', due: null },
          { id: 'm2', label: 'Independence and conflict check cleared', due: null },
          { id: 'm3', label: 'Access owners recorded', hint: 'IRIS, SECP LEAP, bank portals: who holds the login and the 2FA device', due: null }
        ]
      }]
    });

    if (svc.audit) {
      const groups = [
        { name: 'Annual', items: [
          { id: 'a1', label: 'Engagement letter renewed, independence reconfirmed', due: prevWorkday(addDays(pe, -60)) },
          { id: 'a2', label: 'Planning memo, risk assessment and PBC list issued', due: prevWorkday(addDays(pe, -30)) }
        ]},
        { name: 'Interim', items: [
          { id: 'a3', label: 'Interim visit: controls walkthrough and early testing', due: prevWorkday(addMonths(pe, -6)) }
        ]}
      ];
      if (client.entity === 'listed') {
        groups.push({ name: 'Listed quarterly reviews', items: [
          { id: 'a4', label: 'First-quarter accounts reviewed', due: prevWorkday(addDays(addMonths(pe, -9), 30)) },
          { id: 'a5', label: 'Half-year review report issued', due: prevWorkday(addDays(addMonths(pe, -6), 60)) },
          { id: 'a6', label: 'Third-quarter accounts reviewed', due: prevWorkday(addDays(addMonths(pe, -3), 30)) }
        ]});
      }
      groups.push({ name: 'Year-end', items: [
        { id: 'a7', label: 'Stock count attended, bank confirmations sent', due: prevWorkday(addDays(pe, 7)) },
        { id: 'a8', label: 'Trial balance and PBC items received from client', hint: 'Mark Awaiting client if records are outstanding', due: prevWorkday(addDays(pe, 21)) },
        { id: 'a9', label: 'Fieldwork complete, draft financial statements and management letter', due: prevWorkday(addDays(pe, fsOffset)) },
        { id: 'a10', label: 'Manager and partner review done (EQCR where required)', due: prevWorkday(addDays(pe, 55)) },
        { id: 'a11', label: 'Representation letter signed, going-concern review done', due: prevWorkday(addDays(pe, 60)) },
        { id: 'a12', label: 'Signed report issued, accounts circulated 21 days before AGM', due: prevWorkday(addDays(agmDate, -21)) }
      ]});
      sections.push({ title: 'Audit', groups });
    }

    if (svc.secp || svc.prop) {
      const groups = [];
      if (svc.secp) {
        const secpItems = [
          { id: 's1', label: 'SECP LEAP access verified', due: null },
          { id: 's2', label: 'Registers and beneficial ownership reviewed for changes', due: agmDate },
          { id: 's3', label: 'AGM held and minutes recorded', hint: `Within ${agmOffset} days of year-end unless AGM date is entered`, due: agmDate },
          { id: 's4', label: 'Annual return and audited accounts filed with SECP', hint: `Within ${arOffset} days of the AGM`, due: prevWorkday(addDays(agmDate, arOffset)) }
        ];
        const dc = parseISO(client.dirChange);
        if (dc) secpItems.push({ id: 's5', label: 'Notice of director change filed', hint: 'Within 15 days of change (Form 29)', due: prevWorkday(addDays(dc, 15)) });
        groups.push({ name: 'SECP filings', items: secpItems });
      }
      if (svc.prop) {
        const pd = parseISO(client.propDeadline);
        const sfx = client.propName ? ` (${client.propName})` : '';
        groups.push({ name: 'Proposals', items: [
          { id: 'p1', label: `Bid or no-bid decision made${sfx}`, due: pd ? prevWorkday(addDays(pd, -14)) : null },
          { id: 'p2', label: 'Draft proposal complete', due: pd ? prevWorkday(addDays(pd, -5)) : null },
          { id: 'p3', label: 'Internal review and pricing sign-off done', due: pd ? prevWorkday(addDays(pd, -2)) : null },
          { id: 'p4', label: 'Proposal submitted', due: pd ? prevWorkday(pd) : null },
          { id: 'p5', label: 'Follow up on decision', due: pd ? prevWorkday(addDays(pd, 14)) : null }
        ]});
      }
      sections.push({ title: 'Advisory', groups });
    }

    if (svc.wht || svc.inc || svc.sales) {
      const groups = [];
      if (svc.wht) {
        groups.push({ name: 'Withholding', items: [
          { id: 'w1', label: 'Tax withheld in the month deposited', hint: `Due on the ${whtDay}th for the previous month`, due: prevWorkday(new Date(curY, curM, whtDay)) },
          { id: 'w2', label: 'Monthly withholding statement filed', hint: `Due on the ${whtDay}th for the previous month`, due: prevWorkday(new Date(curY, curM, whtDay)) },
          { id: 'w3', label: 'Annual withholding statement filed', due: prevWorkday(new Date(pe.getFullYear(), 7, 31)) }
        ]});
      }
      if (svc.inc) {
        const incItems = [];
        if (client.advance) {
          incItems.push({ id: 'i1', label: 'Advance tax instalment paid', hint: 'Quarterly instalments', due: prevWorkday(new Date(pe.getFullYear(), pe.getMonth() + 3, 25)) });
        }
        const indRule = ruleByCode('FBR-ITR-IND');
        const coRule = ruleByCode('FBR-ITR-CO');
        let returnDue;
        if (['individual', 'aop', 'trust'].includes(client.entity)) {
          returnDue = prevWorkday(new Date(pe.getFullYear(), ((indRule && indRule.fixedMonth) || 9) - 1, (indRule && indRule.fixedDay) || 30));
        } else if (pe.getMonth() === 11) {
          returnDue = prevWorkday(new Date(pe.getFullYear() + 1, 8, 30));
        } else {
          returnDue = prevWorkday(new Date(pe.getFullYear(), ((coRule && coRule.fixedMonth) || 12) - 1, (coRule && coRule.fixedDay) || 31));
        }
        incItems.push({ id: 'i2', label: 'Audited accounts and tax computation ready', hint: '30 days before the return is due', due: prevWorkday(addDays(returnDue, -30)) });
        incItems.push({ id: 'i3', label: 'Income tax return and wealth statement filed', due: returnDue });
        const nd = parseISO(client.noticeDate);
        if (client.hasNotice && nd) incItems.push({ id: 'i4', label: 'Response to tax notice filed', due: prevWorkday(nd) });
        groups.push({ name: 'Income tax', items: incItems });
      }
      if (svc.sales) {
        groups.push({ name: 'Sales tax', items: [
          { id: 'st1', label: 'Input and output tax reconciled', hint: 'Before filing each month', due: prevWorkday(new Date(curY, curM, Math.max(1, stDay - 3))) },
          { id: 'st2', label: 'Monthly sales tax return filed', hint: `Due on the ${stDay}th for the previous month`, due: prevWorkday(new Date(curY, curM, stDay)) }
        ]});
      }
      sections.push({ title: 'Tax', groups });
    }

    // Client-specific statutory requirements
    const customReqs = (client.customReqs || []).filter(r => r.label);
    if (customReqs.length > 0) {
      sections.push({
        title: 'Client-specific statutory requirements',
        groups: [{
          name: 'Custom obligations',
          items: customReqs.map((r, idx) => ({
            id: r.id || `cust_${idx}`,
            label: r.label,
            hint: r.authority || '',
            due: parseISO(r.dueDate)
          }))
        }]
      });
    }

    return sections;
  }

  function dueBadge(dueDate, status) {
    if (status === 'done') return { cls: 'done', text: dueDate ? `Done · ${fmtDate(toISO(dueDate))}` : 'Done', days: null };
    if (!dueDate) return { cls: '', text: 'No date', days: null };
    const d = diffDays(dueDate, parseISO(todayISO()));
    const label = fmtDate(toISO(dueDate));
    if (d < 0) return { cls: 'overdue', text: `Overdue ${Math.abs(d)} d · ${label}`, days: d };
    if (d === 0) return { cls: 'today', text: `Due today · ${label}`, days: 0 };
    if (d <= 3) return { cls: 'urgent', text: `In ${d} d · ${label}`, days: d };
    if (d <= 7) return { cls: 'prepare', text: `In ${d} d · ${label}`, days: d };
    if (d <= 30) return { cls: 'heads', text: `In ${d} d · ${label}`, days: d };
    return { cls: '', text: `In ${d} d · ${label}`, days: d };
  }

  function summarizeClient(client) {
    const sections = buildChecklist(client);
    const ts = client.tasks || {};
    let total = 0, done = 0, overdue = 0, soon = 0, awaitCount = 0, nextTask = null;
    for (const sec of sections) {
      for (const grp of sec.groups) {
        for (const item of grp.items) {
          total++;
          const st = (ts[item.id] && ts[item.id].status) || 'todo';
          if (st === 'done') { done++; continue; }
          if (st === 'await') awaitCount++;
          const b = dueBadge(item.due, st);
          if (b.days !== null) {
            if (b.days < 0) overdue++;
            else if (b.days <= 14) soon++;
            if (!nextTask || b.days < nextTask.badge.days) nextTask = { item, badge: b };
          }
        }
      }
    }
    return { sections, total, done, overdue, soon, awaitCount, pct: total ? Math.round((done / total) * 100) : 0, nextTask };
  }

  // --- Invoice Totals (supports Discounts + Configurable Pakistani Tax Rules) ---
  function invoiceTotals(inv) {
    const gross = (inv.lines || []).reduce((s, l) => s + num(l.qty) * num(l.rate), 0);
    const discVal = num(inv.discountValue);
    const discount = inv.discountType === 'percent' ? gross * (discVal / 100) : Math.min(gross, discVal);
    const subtotal = Math.max(0, gross - discount);
    const tax = subtotal * (num(inv.taxPct) / 100);
    const total = subtotal + tax;
    const linkedAll = state.db.receipts.filter(r => r.invoiceId === inv.id);
    // Accounting Control: ONLY Verified or Reconciled receipts count as confirmed cleared funds
    const linked = linkedAll.filter(r => !r.verificationStatus || r.verificationStatus === 'Verified' || r.verificationStatus === 'Reconciled');
    const pendingAmt = linkedAll.filter(r => r.verificationStatus === 'Pending Verification').reduce((s, r) => s + num(r.amount) + num(r.wht), 0);
    const receivedCash = linked.reduce((s, r) => s + num(r.amount), 0);
    const receivedWht = linked.reduce((s, r) => s + num(r.wht), 0);
    const settled = receivedCash + receivedWht;
    const balance = Math.max(0, total - settled);

    let stateStr = inv.status || 'unpaid';
    let daysOverdue = 0;
    if (stateStr !== 'draft' && stateStr !== 'cancelled') {
      if (balance <= 0.005 && total > 0) stateStr = 'paid';
      else if (settled > 0.005 && balance > 0.005) {
        const due = parseISO(inv.dueDate);
        const today = parseISO(todayISO());
        if (due && diffDays(today, due) > 0) { stateStr = 'overdue'; daysOverdue = diffDays(today, due); }
        else stateStr = 'partial';
      } else {
        const due = parseISO(inv.dueDate);
        const today = parseISO(todayISO());
        if (due && diffDays(today, due) > 0) { stateStr = 'overdue'; daysOverdue = diffDays(today, due); }
        else stateStr = 'unpaid';
      }
    }
    return { gross, discount, subtotal, tax, total, receivedCash, receivedWht, settled, pendingAmt, balance, state: stateStr, daysOverdue, linked, linkedAll };
  }

  function nextNumber(prefix, list, key) {
    const k = key || 'number';
    const year = new Date().getFullYear();
    const p = `${(prefix || 'DOC').trim()}-${year}-`;
    let max = 0;
    for (const item of list) {
      if (item[k] && item[k].startsWith(p)) {
        const n = parseInt(item[k].slice(p.length), 10);
        if (Number.isFinite(n) && n > max) max = n;
      }
    }
    return `${p}${String(max + 1).padStart(4, '0')}`;
  }

  function makeVerifyHash(inv, total) {
    const raw = `${inv.number}|${inv.date}|${inv.clientId}|${total.toFixed(2)}|${state.db.settings.ntn || ''}`;
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  // --- Draft Factories ---
  function newClientDraft() {
    return {
      id: null, name: '', ntn: '', strn: '', secpRegNo: '', entity: 'private', fye: 5,
      periodEnd: toISO(endOfMonth(new Date().getFullYear(), 5)), agm: '', risk: 'medium',
      partner: '', manager: '', contactName: '', contactPhone: '', contactEmail: '',
      services: { audit: true, secp: false, prop: false, wht: false, inc: true, sales: false },
      advance: false, hasNotice: false, noticeDate: '', dirChange: '', propName: '', propDeadline: '',
      billingEmail: '', address: '', registeredAddress: '', legalName: '', incorporationDate: '',
      businessSector: '', ownerId: '', relationshipManager: '', assignedEmployee: '', referringPartnerId: '',
      acquisitionDate: '', engagementStartDate: '', clientStatus: 'Active', remarks: '',
      creditDays: state.db.settings.terms ?? 30,
      currency: state.db.settings.currency || 'PKR', clientBank: '', extras: [], customReqs: [], tasks: {}
    };
  }

  function newInvoiceDraft(prefill) {
    const p = prefill || {};
    const cid = p.clientId || (state.db.clients[0] ? state.db.clients[0].id : '');
    const client = state.db.clients.find(c => c.id === cid);
    const invDate = todayISO();
    const creditDays = client ? num(client.creditDays ?? state.db.settings.terms) : num(state.db.settings.terms);
    const defTax = (state.db.settings.taxRules || []).find(t => t.id === state.db.settings.defaultTaxId) || (state.db.settings.taxRules || [])[0];
    return {
      id: null, number: nextNumber(state.db.settings.invPrefix || 'INV', state.db.invoices),
      clientId: cid, engagementId: p.engagementId || '', date: invDate, creditDays,
      dueDate: toISO(addDays(parseISO(invDate), creditDays)),
      currency: (client && client.currency) || state.db.settings.currency || 'PKR',
      discountType: 'amount', discountValue: 0,
      taxRuleId: defTax ? defTax.id : '', taxLabel: defTax ? defTax.name : 'Sales Tax on Services',
      taxPct: defTax ? num(defTax.rate) : num(state.db.settings.taxPct ?? 15),
      accountId: (state.db.settings.accounts[0] && state.db.settings.accounts[0].id) || '',
      recurringFreq: p.recurringFreq || 'None', nextRecurDate: '',
      status: 'unpaid', lines: p.lines || [{ desc: '', qty: 1, rate: 0 }],
      notes: '', sentDate: '', reminders: []
    };
  }

  function newReceiptDraft(p) {
    p = p || {};
    return {
      id: null, number: nextNumber(state.db.settings.rctPrefix || 'RCT', state.db.receipts),
      clientId: p.clientId || '', invoiceId: p.invoiceId || '', date: todayISO(),
      amount: p.amount !== undefined ? p.amount : '', wht: '',
      mode: 'Bank transfer', reference: '',
      sourceType: 'Payment Confirmation', verificationStatus: 'Pending Verification',
      recordedBy: state.user ? state.user.fullName : '', recordedDate: todayISO(),
      supportDocName: '',
      accountId: (state.db.settings.accounts[0] && state.db.settings.accounts[0].id) || '',
      currency: p.currency || state.db.settings.currency || 'PKR', notes: ''
    };
  }

  // --- Header & Role-Aware Nav ---
  function renderHeader() {
    const s = state.db.settings;
    const cur = s.currency || 'PKR';
    document.getElementById('appTitle').textContent = `${s.name || 'Tanveer Faisal & Co.'} — Practice Management`;
    const logoBox = document.getElementById('firmLogoBox');
    const logoSrc = s.logoDataUri || '/logo.png';
    if (logoSrc) {
      logoBox.innerHTML = `<img src="${esc(logoSrc)}" alt="Tanveer Faisal &amp; Co. Logo">`;
      logoBox.hidden = false;
    } else {
      logoBox.hidden = true;
    }
    if (state.user) {
      document.getElementById('userBadge').textContent = `${state.user.fullName} · ${state.user.role}`;
    }

    // Apply RBAC tab visibility (strictly enforces ACAT/HR/P/D/Admin access)
    document.querySelectorAll('#nav button[data-perm]').forEach(btn => {
      const p = btn.dataset.perm;
      const ok = can(p) || (p === 'reports' && (can('reports:ops') || can('reports:hr')));
      btn.hidden = !ok;
    });
    // Hide any grouped dropdown parent whose submenus are ALL hidden for this role
    document.querySelectorAll('#nav .nav-group').forEach(grp => {
      const visibleSubs = Array.from(grp.querySelectorAll('.nav-dropdown button[role="tab"]')).filter(b => !b.hidden);
      grp.hidden = visibleSubs.length === 0;
    });

    let overdueTasks = 0;
    for (const c of state.db.clients) overdueTasks += summarizeClient(c).overdue;
    const overdueStaffTasks = state.db.tasks.filter(t => t.status !== 'Approved' && t.dueDate && diffDays(parseISO(todayISO()), parseISO(t.dueDate)) > 0).length;

    let receivable = 0, overdueInv = 0, receivedMonth = 0;
    const showFinance = can('invoices') || can('reports');
    if (showFinance) {
      for (const inv of state.db.invoices) {
        const t = invoiceTotals(inv);
        if (t.state === 'unpaid' || t.state === 'overdue') {
          receivable += t.balance;
          if (t.state === 'overdue') overdueInv += t.balance;
        }
      }
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      receivedMonth = state.db.receipts.filter(r => (r.date || '').startsWith(ym)).reduce((acc, r) => acc + num(r.amount), 0);
    }

    const now = new Date();
    document.getElementById('tiles').innerHTML = `
      <div class="tile"><b>${state.db.clients.length}</b><span>Clients</span></div>
      <div class="tile"><b>${state.db.engagements.filter(e => e.status !== 'Completed').length}</b><span>Active engagements</span></div>
      <div class="tile crit"><b>${overdueTasks}</b><span>Overdue compliance</span></div>
      <div class="tile warn"><b>${overdueStaffTasks}</b><span>Overdue staff tasks</span></div>
      ${showFinance ? `
        <div class="tile info"><b>${fmtNum(receivable)}</b><span>Receivable (${esc(cur)})</span></div>
        <div class="tile crit"><b>${fmtNum(overdueInv)}</b><span>Overdue invoices (${esc(cur)})</span></div>
        <div class="tile good"><b>${fmtNum(receivedMonth)}</b><span>Received in ${MONTHS_SHORT[now.getMonth()]} (${esc(cur)})</span></div>
      ` : ''}
    `;

    if (window.TFCO_MOD && window.TFCO_MOD.computeAlerts) {
      const alerts = window.TFCO_MOD.computeAlerts();
      const badge = document.getElementById('alrBadge');
      badge.textContent = String(alerts.length);
      badge.hidden = alerts.length === 0;
    }
  }

  // --- Tab 1: Checklists & Client Master ---
  function renderChecklists() {
    renderClientList();
    if (!state.ui.clientDraft) {
      state.ui.clientDraft = newClientDraft();
      state.ui.selectedClientId = null;
      state.ui.clientDirty = false;
    }
    renderClientPanel();
  }

  function renderClientList() {
    const q = state.ui.clientQuery.trim().toLowerCase();
    const f = state.ui.clientFilter;
    const rows = state.db.clients.filter(c => {
      if (q && !`${c.name} ${c.ntn || ''} ${c.secpRegNo || ''} ${c.partner || ''} ${c.manager || ''}`.toLowerCase().includes(q)) return false;
      const s = summarizeClient(c);
      if (f === 'overdue') return s.overdue > 0;
      if (f === 'soon') return s.soon > 0;
      if (f === 'await') return s.awaitCount > 0;
      return true;
    });
    const el = document.getElementById('clist');
    if (!rows.length) { el.innerHTML = '<div class="empty">No matching clients.</div>'; return; }
    el.innerHTML = rows.map(c => {
      const s = summarizeClient(c);
      const active = state.ui.selectedClientId === c.id;
      const tags = SERVICES.filter(([k]) => c.services && c.services[k]).map(([, lbl]) => `<span class="tag">${esc(lbl.replace(/^(Advisory|Tax):\s*/, ''))}</span>`).join('');
      const nxHtml = s.nextTask
        ? `<span class="nx"><span>${esc(truncate(s.nextTask.item.label, 42))}</span><span class="due ${s.nextTask.badge.cls}">${esc(s.nextTask.badge.text)}</span></span>`
        : '<span class="meta">All dated tasks complete</span>';
      return `
        <button type="button" class="card" data-cid="${esc(c.id)}" aria-current="${active ? 'true' : 'false'}">
          ${s.overdue > 0 ? `<span class="pill crit" style="position:absolute;top:10px;right:10px">${s.overdue} overdue</span>` : ''}
          <span class="nm">${esc(c.name)}</span>
          <span class="meta">${esc(entityLabel(c.entity))} · FYE ${MONTHS_SHORT[c.fye ?? 5]}${c.ntn ? ` · NTN ${esc(c.ntn)}` : ''}</span>
          <span class="bar" aria-label="${s.pct}% done"><i style="width:${s.pct}%"></i></span>
          <span class="meta">${s.done} of ${s.total} tasks done</span>
          ${nxHtml}
          <span class="tags">${tags}</span>
        </button>`;
    }).join('');
  }

  function renderClientPanel() {
    const c = state.ui.clientDraft;
    const isNew = !c.id;
    const showDates = c.hasNotice || (c.services && (c.services.secp || c.services.prop));
    const showBilling = can('clients:write') || can('invoices');

    const extrasHtml = (c.extras || []).map((ex, idx) => `
      <div class="exrow">
        <input type="text" placeholder="Service description" data-ex="${idx}.name" value="${esc(ex.name || '')}">
        <input type="number" min="0" step="any" placeholder="Fee (PKR)" data-ex="${idx}.fee" value="${esc(ex.fee ?? '')}">
        <select data-ex="${idx}.freq">
          ${['Annual', 'Monthly', 'Quarterly', 'One-off'].map(fr => `<option${ex.freq === fr ? ' selected' : ''}>${fr}</option>`).join('')}
        </select>
        <button type="button" class="btn small danger" data-exdel="${idx}">×</button>
      </div>`).join('');

    const customReqHtml = (c.customReqs || []).map((r, idx) => `
      <div class="exrow">
        <input type="text" placeholder="Statutory requirement" data-creq="${idx}.label" value="${esc(r.label || '')}">
        <input type="text" placeholder="Authority (e.g. PSX/SBP/PRA)" data-creq="${idx}.authority" value="${esc(r.authority || '')}">
        <input type="date" data-creq="${idx}.dueDate" value="${esc(r.dueDate || '')}">
        <button type="button" class="btn small danger" data-creqdel="${idx}">×</button>
      </div>`).join('');

    const clientEngs = isNew ? [] : state.db.engagements.filter(e => e.clientId === c.id);
    const engHistHtml = isNew ? '' : `
      <fieldset>
        <legend>Engagement history (${clientEngs.length})</legend>
        ${clientEngs.length ? `<div class="scroll"><table class="tbl">
          <thead><tr><th>Code</th><th>Service</th><th>Title</th><th>Deadline</th><th>Status</th><th class="n">Progress</th></tr></thead>
          <tbody>${clientEngs.map(e => `<tr class="click" data-act="eng-jump" data-arg="${esc(e.id)}">
            <td class="mono">${esc(e.code)}</td><td>${esc(e.serviceType)}</td><td>${esc(e.title)}</td>
            <td>${fmtDate(e.deadline)}</td><td><span class="pill info">${esc(e.status)}</span></td><td class="n">${e.progressPct || 0}%</td>
          </tr>`).join('')}</tbody>
        </table></div>` : '<div class="meta">No engagements linked yet.</div>'}
      </fieldset>`;

    const enhBlock = (window.TFCO_ENH && window.TFCO_ENH.renderClientEnhancements) ? window.TFCO_ENH.renderClientEnhancements(c, isNew) : '';

    document.getElementById('panel').innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${isNew ? 'New client' : esc(c.name || 'Unnamed client')}</h2>
          <div class="sub">${isNew ? 'New record. Choose Submit to add it to the client list.' : `${esc(entityLabel(c.entity))} · Period end ${fmtDate(c.periodEnd)}${c.ntn ? ` · NTN ${esc(c.ntn)}` : ''}`}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${!isNew ? `<button type="button" class="btn small primary" data-act="cli-info-open" data-arg="${esc(c.id)}">Client Information (22)</button>` : ''}
          ${!isNew ? `<button type="button" class="btn small" data-act="aicomp-client-open" data-arg="${esc(c.id)}">Compliance Profile</button>` : ''}
          ${!isNew ? `<button type="button" class="btn small" data-act="cal-new-from" data-arg="client:${esc(c.id)}">+ Calendar task</button>` : ''}
          ${!isNew && can('invoices') ? `<button type="button" class="btn small" data-act="stmt-open" data-arg="${esc(c.id)}">Client statement</button>` : ''}
        </div>
      </div>
      <div class="body" id="formBody">
        ${enhBlock}
        <fieldset>
          <legend>Client profile &amp; statutory registration</legend>
          <div class="grid">
            <div class="fld"><label for="f_name">Client name</label><input id="f_name" type="text" data-f="name" value="${esc(c.name)}" autocomplete="off"></div>
            <div class="fld"><label for="f_legalName">Legal entity name</label><input id="f_legalName" type="text" data-f="legalName" value="${esc(c.legalName || '')}"></div>
            <div class="fld"><label for="f_ntn">NTN</label><input id="f_ntn" type="text" data-f="ntn" value="${esc(c.ntn || '')}" placeholder="e.g. 1234567-8"></div>
            <div class="fld"><label for="f_strn">STRN</label><input id="f_strn" type="text" data-f="strn" value="${esc(c.strn || '')}" placeholder="Sales Tax Reg No."></div>
            <div class="fld"><label for="f_secp">SECP Registration No.</label><input id="f_secp" type="text" data-f="secpRegNo" value="${esc(c.secpRegNo || '')}" placeholder="e.g. 0123456"></div>
            <div class="fld"><label for="f_incorp">Incorporation date</label><input id="f_incorp" type="date" data-f="incorporationDate" value="${esc(c.incorporationDate || '')}"></div>
            <div class="fld"><label for="f_sector">Business sector</label><input id="f_sector" type="text" data-f="businessSector" value="${esc(c.businessSector || '')}" placeholder="e.g. Manufacturing, IT, Trading"></div>
            <div class="fld"><label for="f_regAddr">Registered address</label><input id="f_regAddr" type="text" data-f="registeredAddress" value="${esc(c.registeredAddress || c.address || '')}"></div>
            <div class="fld">
              <label for="f_entity">Entity type</label>
              <select id="f_entity" data-f="entity">
                ${ENTITIES.map(([v, l]) => `<option value="${v}"${c.entity === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}
              </select>
            </div>
            <div class="fld">
              <label for="f_fye">Financial year ends</label>
              <select id="f_fye" data-fye="1">
                ${MONTHS.map((m, i) => `<option value="${i}"${Number(c.fye) === i ? ' selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
            <div class="fld">
              <label for="f_periodEnd">Current period end</label>
              <input id="f_periodEnd" type="date" data-f="periodEnd" value="${esc(c.periodEnd)}">
              <small>Every audit and tax date counts from here.</small>
            </div>
            <div class="fld"><label for="f_agm">AGM date (if fixed)</label><input id="f_agm" type="date" data-f="agm" value="${esc(c.agm || '')}"></div>
            <div class="fld">
              <label for="f_risk">Risk rating</label>
              <select id="f_risk" data-f="risk">
                ${[['low','Low'],['medium','Medium'],['high','High']].map(([v,l]) => `<option value="${v}"${c.risk === v ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label for="f_partner">Partner</label><input id="f_partner" type="text" data-f="partner" value="${esc(c.partner || '')}"></div>
            <div class="fld"><label for="f_manager">Assigned Manager</label><input id="f_manager" type="text" data-f="manager" value="${esc(c.manager || '')}"></div>
            <div class="fld"><label for="f_contactName">Client contact</label><input id="f_contactName" type="text" data-f="contactName" value="${esc(c.contactName || '')}"></div>
            <div class="fld"><label for="f_contactPhone">Contact phone</label><input id="f_contactPhone" type="tel" data-f="contactPhone" value="${esc(c.contactPhone || '')}"></div>
            <div class="fld"><label for="f_contactEmail">Contact email</label><input id="f_contactEmail" type="email" data-f="contactEmail" value="${esc(c.contactEmail || '')}"></div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Services engaged</legend>
          <div class="svc">
            ${SERVICES.map(([k, title, desc]) => `
              <label><input type="checkbox" data-svc="${k}"${c.services && c.services[k] ? ' checked' : ''}><span><b>${esc(title)}</b><span>${esc(desc)}</span></span></label>`).join('')}
          </div>
        </fieldset>

        <fieldset>
          <legend>Tax details</legend>
          <div class="checks">
            <label><input type="checkbox" data-c="advance"${c.advance ? ' checked' : ''}> Pays advance tax</label>
            <label><input type="checkbox" data-c="hasNotice"${c.hasNotice ? ' checked' : ''}> Open tax notice</label>
          </div>
        </fieldset>

        ${showDates ? `
        <fieldset>
          <legend>Dates that add tasks</legend>
          <div class="grid">
            ${c.hasNotice ? `<div class="fld"><label for="f_noticeDate">Notice response date</label><input id="f_noticeDate" type="date" data-f="noticeDate" value="${esc(c.noticeDate || '')}"></div>` : ''}
            ${c.services && c.services.secp ? `<div class="fld"><label for="f_dirChange">Latest director change (if any)</label><input id="f_dirChange" type="date" data-f="dirChange" value="${esc(c.dirChange || '')}"></div>` : ''}
            ${c.services && c.services.prop ? `
              <div class="fld"><label for="f_propName">Proposal for</label><input id="f_propName" type="text" data-f="propName" value="${esc(c.propName || '')}"></div>
              <div class="fld"><label for="f_propDeadline">Proposal submission deadline</label><input id="f_propDeadline" type="date" data-f="propDeadline" value="${esc(c.propDeadline || '')}"></div>` : ''}
          </div>
        </fieldset>` : ''}

        <fieldset>
          <legend>Client-specific statutory requirements</legend>
          ${customReqHtml}
          <button type="button" class="btn small" data-creqadd="1">Add statutory requirement</button>
        </fieldset>

        ${showBilling ? `
        <fieldset>
          <legend>Billing profile</legend>
          <div class="grid">
            <div class="fld"><label for="f_billingEmail">Billing email</label><input id="f_billingEmail" type="email" data-f="billingEmail" value="${esc(c.billingEmail || '')}"></div>
            <div class="fld"><label for="f_address">Billing address</label><input id="f_address" type="text" data-f="address" value="${esc(c.address || '')}"></div>
            <div class="fld"><label for="f_creditDays">Credit days</label><input id="f_creditDays" type="number" data-f="creditDays" value="${esc(c.creditDays ?? 30)}" min="0" step="1"></div>
            <div class="fld">
              <label for="f_currency">Invoice currency</label>
              <select id="f_currency" data-f="currency">${CURRENCIES.map(cur => `<option${c.currency === cur ? ' selected' : ''}>${cur}</option>`).join('')}</select>
            </div>
            <div class="fld"><label for="f_clientBank">Client bank details (for refunds)</label><input id="f_clientBank" type="text" data-f="clientBank" value="${esc(c.clientBank || '')}"></div>
          </div>
          <div class="lab" style="margin-top:14px">Additional services and standing fees</div>
          ${extrasHtml}
          <button type="button" class="btn small" data-exadd="1">Add a service</button>
          <div class="meta" style="margin-top:6px">Standing fees feed invoice lines and "not yet invoiced" alerts.</div>
        </fieldset>` : ''}

        ${engHistHtml}
        <div id="checklist"></div>
      </div>
      <div class="actions" id="actions"></div>
    `;

    renderChecklistBody();
    renderClientActions();
  }

  function renderChecklistBody() {
    const c = state.ui.clientDraft;
    const sum = summarizeClient(c);
    const ts = c.tasks || {};
    const nextHtml = sum.nextTask
      ? `<div><div class="t">Next task</div><div>${esc(sum.nextTask.item.label)}</div></div><span class="due ${sum.nextTask.badge.cls}">${esc(sum.nextTask.badge.text)}</span>`
      : `<div><div class="t">Next task</div><div>All dated tasks completed</div></div><span class="due done">Up to date</span>`;

    const secHtml = sum.sections.map(sec => {
      let sTotal = 0, sDone = 0;
      const groupsHtml = sec.groups.map(grp => {
        const itemsHtml = grp.items.map(item => {
          sTotal++;
          const stObj = ts[item.id] || { status: 'todo', note: '' };
          const st = stObj.status || 'todo';
          const note = stObj.note || '';
          if (st === 'done') sDone++;
          const b = dueBadge(item.due, st);
          const showNote = state.ui.openNotes[item.id] || note.length > 0;
          return `
            <div class="item${st === 'done' ? ' done' : ''}" data-item="${item.id}">
              <button type="button" class="tick" data-tick="${item.id}" aria-pressed="${st === 'done'}">✓</button>
              <div>
                <div class="il">${esc(item.label)}</div>
                ${item.hint ? `<div class="ih">${esc(item.hint)}</div>` : ''}
                ${!showNote ? `<button type="button" class="linkbtn" data-note="${item.id}">Add note</button>` : ''}
              </div>
              <select data-st="${item.id}">
                <option value="todo"${st === 'todo' ? ' selected' : ''}>Not started</option>
                <option value="progress"${st === 'progress' ? ' selected' : ''}>In progress</option>
                <option value="await"${st === 'await' ? ' selected' : ''}>Awaiting client</option>
                <option value="done"${st === 'done' ? ' selected' : ''}>Done</option>
              </select>
              <span class="due ${b.cls}">${esc(b.text)}</span>
              ${showNote ? `<div class="noterow"><input type="text" placeholder="Add a note..." data-notetxt="${item.id}" value="${esc(note)}"></div>` : ''}
            </div>`;
        }).join('');
        return `<div class="grp">${esc(grp.name)}</div>${itemsHtml}`;
      }).join('');
      return `<details class="sec" open><summary><h3>${esc(sec.title)}</h3><span class="cnt">${sDone} / ${sTotal}</span></summary>${groupsHtml}</details>`;
    }).join('');

    document.getElementById('checklist').innerHTML = `
      <div class="nextbox">${nextHtml}<div class="meta mono">${sum.done} of ${sum.total} done · ${sum.overdue} overdue · ${sum.awaitCount} awaiting client</div></div>
      ${secHtml}`;
  }

  function renderClientActions() {
    const c = state.ui.clientDraft;
    const isNew = !c.id;
    const stText = state.ui.clientDirty ? 'Unsaved changes' : (isNew ? 'Not yet submitted' : 'All changes saved');
    const stCls = state.ui.clientDirty ? 'dirty' : (isNew ? '' : 'ok');
    document.getElementById('actions').innerHTML = isNew
      ? `<span class="st ${stCls}" role="status">${stText}</span>
         <button type="button" class="btn" id="clear">Clear form</button>
         <button type="button" class="btn primary" id="saveBtn">Submit</button>`
      : `<span class="st ${stCls}" role="status">${stText}</span>
         ${can('clients:write') ? `<button type="button" class="btn danger" data-act="client-del" data-arg="${esc(c.id)}">Delete</button>` : ''}
         ${can('invoices:write') ? `<button type="button" class="btn" data-act="inv-for-client" data-arg="${esc(c.id)}">New invoice</button>` : ''}
         <button type="button" class="btn" id="roll">Roll to next period</button>
         <button type="button" class="btn primary" id="saveBtn">Update</button>`;
  }

  async function saveClient() {
    const c = state.ui.clientDraft;
    if (!c.name || !c.name.trim()) { showToast('Please enter a client name.'); return; }
    c.name = c.name.trim();
    const isNew = !c.id;
    // Duplicate check on new client
    if (isNew) {
      const dup = findDuplicateClient(c);
      if (dup && !confirm(`Possible duplicate client "${dup.name}" (NTN: ${dup.ntn || '-'}, SECP: ${dup.secpRegNo || '-'}). Save anyway?`)) return;
      c.id = uid(c.name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 6) || 'cli');
      state.db.clients.push(clone(c));
    } else {
      const idx = state.db.clients.findIndex(x => x.id === c.id);
      if (idx >= 0) state.db.clients[idx] = clone(c);
      else state.db.clients.push(clone(c));
    }
    state.ui.selectedClientId = c.id;
    state.ui.clientDirty = false;
    if (window.TFCO_ENH && window.TFCO_ENH.syncMissingInfoTasks) {
      window.TFCO_ENH.syncMissingInfoTasks(c);
    }
    await saveDb(isNew ? 'CLIENT_CREATED' : 'CLIENT_UPDATED', 'client', c.id, `${isNew ? 'Added' : 'Updated'} client ${c.name}`);
    renderHeader();
    renderChecklists();
    showToast(isNew ? `Client "${c.name}" added.` : `Client "${c.name}" updated.`);
  }

  // --- Client Excel / CSV Import & Duplicate Detection ---
  function normKey(s) { return String(s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function findDuplicateClient(row) {
    const rName = normKey(row.name), rNtn = normKey(row.ntn), rSecp = normKey(row.secpRegNo);
    return state.db.clients.find(c =>
      (rNtn && normKey(c.ntn) === rNtn) ||
      (rSecp && normKey(c.secpRegNo) === rSecp) ||
      (rName && normKey(c.name) === rName)
    ) || null;
  }

  function downloadClientTemplate() {
    const headers = ['Client Name','NTN','STRN','SECP Registration No','Entity Type','FYE Month','Contact Name','Contact Phone','Contact Email','Address','Assigned Manager','Partner'];
    const sample = ['Sample Manufacturing (Pvt.) Ltd.','4123456-7','3277876123456','0098765','private','June','Tariq Mahmood','0300-1234567','tariq@sample.pk','Plot 14, Industrial Area, Islamabad','Usman Tariq, ACA','Faisal Mehmood, FCA'];
    if (window.XLSX) {
      const ws = window.XLSX.utils.aoa_to_sheet([headers, sample]);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Clients');
      window.XLSX.writeFile(wb, 'TFCO-Client-Import-Template.xlsx');
    } else {
      downloadFile('TFCO-Client-Import-Template.csv', toCsv(headers, [sample]), 'text/csv;charset=utf-8');
    }
    showToast('Client import template downloaded.');
  }

  function parseCsvText(text) {
    const rows = []; let cur = [], val = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i], nx = text[i + 1];
      if (inQ) {
        if (ch === '"' && nx === '"') { val += '"'; i++; }
        else if (ch === '"') inQ = false;
        else val += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { cur.push(val); val = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && nx === '\n') i++;
          cur.push(val); val = '';
          if (cur.some(c => c.trim())) rows.push(cur);
          cur = [];
        } else val += ch;
      }
    }
    if (val || cur.length) { cur.push(val); if (cur.some(c => c.trim())) rows.push(cur); }
    return rows;
  }

  function openClientImportModal() {
    state.ui.importRows = [];
    showModal(`
      <div role="dialog" aria-modal="true">
        <h3>Import Clients (Excel XLSX / XLS / CSV)</h3>
        <p class="meta">Upload a spreadsheet with Client Name, NTN, STRN, SECP Registration No, Contact details, Address &amp; Assigned Manager. Duplicates are detected automatically by NTN, SECP No., or Name.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0">
          <input id="cliImportFile" type="file" accept=".xlsx,.xls,.csv,text/csv" style="flex:1">
          <button type="button" class="btn small" data-act="dl-cli-tpl">Download Excel template</button>
        </div>
        <div id="importPreview"></div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn" data-act="modal-close">Close</button>
          <button type="button" class="btn primary" id="commitImportBtn" data-act="cli-import-commit" disabled>Import selected rows</button>
        </div>
      </div>`);
  }

  async function handleClientImportFile(file) {
    let rawRows = [];
    if (window.XLSX && /\.(xlsx|xls)$/i.test(file.name)) {
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rawRows = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    } else {
      rawRows = parseCsvText(await file.text());
    }
    if (rawRows.length < 2) { showToast('No data rows found in file.'); return; }
    const hdr = rawRows[0].map(h => normKey(h));
    const col = (...keys) => { for (const k of keys) { const i = hdr.findIndex(h => h.includes(k)); if (i >= 0) return i; } return -1; };
    const iName = col('clientname', 'name', 'company'), iNtn = col('ntn'), iStrn = col('strn'), iSecp = col('secp', 'cuin', 'regno');
    const iEnt = col('entity', 'type'), iFye = col('fye', 'yearend'), iCName = col('contactname', 'contact'), iPhone = col('phone', 'mobile');
    const iEmail = col('email'), iAddr = col('address'), iMgr = col('manager'), iPart = col('partner');

    const seenKeys = new Set();
    const parsed = [];
    for (let r = 1; r < rawRows.length; r++) {
      const row = rawRows[r];
      const name = String(iName >= 0 ? row[iName] : row[0] || '').trim();
      if (!name) continue;
      const obj = {
        name,
        ntn: iNtn >= 0 ? String(row[iNtn] || '').trim() : '',
        strn: iStrn >= 0 ? String(row[iStrn] || '').trim() : '',
        secpRegNo: iSecp >= 0 ? String(row[iSecp] || '').trim() : '',
        entity: iEnt >= 0 && ENTITIES.some(e => e[0] === String(row[iEnt]).trim()) ? String(row[iEnt]).trim() : 'private',
        fye: iFye >= 0 ? Math.max(0, MONTHS.findIndex(m => m.toLowerCase().startsWith(String(row[iFye] || '').trim().toLowerCase().slice(0, 3)))) : 5,
        contactName: iCName >= 0 ? String(row[iCName] || '').trim() : '',
        contactPhone: iPhone >= 0 ? String(row[iPhone] || '').trim() : '',
        contactEmail: iEmail >= 0 ? String(row[iEmail] || '').trim() : '',
        address: iAddr >= 0 ? String(row[iAddr] || '').trim() : '',
        manager: iMgr >= 0 ? String(row[iMgr] || '').trim() : '',
        partner: iPart >= 0 ? String(row[iPart] || '').trim() : ''
      };
      const existing = findDuplicateClient(obj);
      const inFileDup = seenKeys.has(normKey(obj.name)) || (obj.ntn && seenKeys.has('ntn:' + normKey(obj.ntn)));
      seenKeys.add(normKey(obj.name));
      if (obj.ntn) seenKeys.add('ntn:' + normKey(obj.ntn));
      parsed.push({
        data: obj,
        duplicateOf: existing ? existing.id : null,
        dupReason: existing ? `Matches existing "${existing.name}"` : (inFileDup ? 'Duplicate row in file' : ''),
        action: existing || inFileDup ? 'skip' : 'import'
      });
    }
    state.ui.importRows = parsed;
    renderImportPreview();
  }

  function renderImportPreview() {
    const rows = state.ui.importRows;
    const dups = rows.filter(r => r.dupReason).length;
    document.getElementById('importPreview').innerHTML = `
      <div class="meta" style="margin-bottom:8px">Found <b>${rows.length}</b> rows · <b style="color:var(--warn)">${dups}</b> duplicate(s) detected.</div>
      <div class="scroll" style="max-height:320px">
        <table class="tbl">
          <thead><tr><th>Client</th><th>NTN</th><th>SECP</th><th>Manager</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${rows.map((r, i) => `<tr>
              <td><b>${esc(r.data.name)}</b></td><td class="mono">${esc(r.data.ntn)}</td><td class="mono">${esc(r.data.secpRegNo)}</td>
              <td>${esc(r.data.manager)}</td>
              <td>${r.dupReason ? `<span class="pill warn">${esc(r.dupReason)}</span>` : '<span class="pill good">New</span>'}</td>
              <td><select data-imp-act="${i}" style="min-height:28px;font-size:12px">
                <option value="import"${r.action === 'import' ? ' selected' : ''}>Import as new</option>
                ${r.duplicateOf ? `<option value="update"${r.action === 'update' ? ' selected' : ''}>Update existing</option>` : ''}
                <option value="skip"${r.action === 'skip' ? ' selected' : ''}>Skip</option>
              </select></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    const btn = document.getElementById('commitImportBtn');
    if (btn) btn.disabled = rows.length === 0;
  }

  async function commitClientImport() {
    let added = 0, updated = 0, skipped = 0;
    for (const r of state.ui.importRows) {
      if (r.action === 'skip') { skipped++; continue; }
      if (r.action === 'update' && r.duplicateOf) {
        const idx = state.db.clients.findIndex(c => c.id === r.duplicateOf);
        if (idx >= 0) {
          Object.assign(state.db.clients[idx], r.data);
          updated++;
        }
      } else {
        const c = Object.assign(newClientDraft(), r.data, {
          id: uid('cli'),
          periodEnd: toISO(endOfMonth(new Date().getFullYear(), r.data.fye ?? 5))
        });
        state.db.clients.push(c);
        added++;
      }
    }
    await saveDb('CLIENT_IMPORT', 'client', 'bulk', `Excel/CSV import: ${added} added, ${updated} updated, ${skipped} skipped`);
    closeModal();
    renderHeader();
    renderChecklists();
    showToast(`Import complete: ${added} added, ${updated} updated, ${skipped} skipped.`);
  }

  // --- Tab 4: Invoices (Discounts, Pakistani Tax Rules, Recurring, QR Code, PDF) ---
  function renderInvoices() { renderInvoiceList(); renderInvoicePanel(); }

  function renderInvoiceList() {
    const q = state.ui.invQuery.trim().toLowerCase();
    const f = state.ui.invFilter;
    const rows = state.db.invoices.filter(inv => {
      if (q && !`${inv.number} ${clientName(inv.clientId)}`.toLowerCase().includes(q)) return false;
      const t = invoiceTotals(inv);
      if (f === 'draft') return t.state === 'draft';
      if (f === 'open') return t.state === 'unpaid' || t.state === 'overdue';
      if (f === 'overdue') return t.state === 'overdue';
      if (f === 'paid') return t.state === 'paid';
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const el = document.getElementById('ilist');
    if (!rows.length) { el.innerHTML = '<div class="empty">No matching invoices.</div>'; return; }
    const pillMap = { draft:['Draft','mute'], unpaid:['Unpaid','info'], overdue:['Overdue','crit'], paid:['Paid','good'], cancelled:['Cancelled','mute'] };
    el.innerHTML = rows.map(inv => {
      const t = invoiceTotals(inv);
      const [lbl, pcls] = pillMap[t.state] || ['Unpaid','info'];
      return `
        <button type="button" class="card" data-act="inv-open" data-arg="${esc(inv.id)}" aria-current="${state.ui.selectedInvId === inv.id}">
          <span class="row2"><span class="nm">${esc(inv.number)}</span><span class="pill ${pcls}">${lbl}</span></span>
          <span>${esc(clientName(inv.clientId))}${inv.recurringFreq && inv.recurringFreq !== 'None' ? ` <span class="tag">${esc(inv.recurringFreq)}</span>` : ''}</span>
          <span class="row2"><span class="meta">Due ${fmtDate(inv.dueDate)}</span><span class="mono">${esc(inv.currency)} ${fmtNum(t.total)}</span></span>
          <span class="meta mono">Balance ${esc(inv.currency)} ${fmtNum(t.balance)}</span>
        </button>`;
    }).join('');
  }

  function renderInvoicePanel() {
    const panel = document.getElementById('ipanel');
    const inv = state.ui.invDraft;
    if (!inv) { panel.innerHTML = '<div class="empty" style="padding:48px 16px">Select an invoice on the left, or choose New invoice.</div>'; return; }
    const isNew = !inv.id;
    const t = invoiceTotals(inv);
    const taxRules = state.db.settings.taxRules || [];
    const linesHtml = (inv.lines || []).map((l, idx) => `
      <tr>
        <td><input type="text" data-il="${idx}.desc" value="${esc(l.desc || '')}" placeholder="Professional service description"></td>
        <td style="width:76px"><input type="number" min="0" step="any" data-il="${idx}.qty" value="${esc(l.qty ?? 1)}"></td>
        <td style="width:125px"><input type="number" min="0" step="any" data-il="${idx}.rate" value="${esc(l.rate ?? 0)}"></td>
        <td class="n" style="width:115px">${fmtNum(num(l.qty) * num(l.rate))}</td>
        <td style="width:34px"><button type="button" class="btn small danger" data-ildel="${idx}">×</button></td>
      </tr>`).join('');

    const paymentsHtml = t.linked.length === 0 ? '<span class="meta">None recorded yet.</span>'
      : t.linked.map(r => `<div class="meta mono">${esc(r.number)} · ${fmtDate(r.date)} · ${esc(r.currency)} ${fmtNum(r.amount)}${num(r.wht) > 0 ? ` (+ ${fmtNum(r.wht)} WHT)` : ''}</div>`).join('');

    panel.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${isNew ? 'New invoice' : esc(inv.number)}</h2>
          <div class="sub">${isNew ? 'Not saved yet' : `${esc(clientName(inv.clientId))} · Status: ${esc(t.state)}`}</div>
        </div>
      </div>
      <div class="body">
        <fieldset>
          <legend>Invoice details &amp; Pakistani tax rule</legend>
          <div class="grid">
            <div class="fld">
              <label for="i_client">Client</label>
              <select id="i_client" data-i="clientId">
                <option value="">Select client</option>
                ${state.db.clients.map(c => `<option value="${esc(c.id)}"${inv.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label for="i_num">Invoice number</label><input id="i_num" type="text" data-i="number" value="${esc(inv.number)}"></div>
            <div class="fld"><label for="i_date">Invoice date</label><input id="i_date" type="date" data-i="date" value="${esc(inv.date)}"></div>
            <div class="fld"><label for="i_cd">Credit days</label><input id="i_cd" type="number" min="0" step="1" data-i="creditDays" value="${esc(inv.creditDays ?? 30)}"></div>
            <div class="fld"><label for="i_due">Due date</label><input id="i_due" type="date" data-i="dueDate" value="${esc(inv.dueDate)}"></div>
            <div class="fld"><label for="i_cur">Currency</label><select id="i_cur" data-i="currency">${CURRENCIES.map(c => `<option${inv.currency === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
            <div class="fld">
              <label for="i_taxrule">Applicable tax rule</label>
              <select id="i_taxrule" data-i="taxRuleId">
                <option value="">Custom rate</option>
                ${taxRules.filter(r => r.active !== false).map(r => `<option value="${esc(r.id)}"${inv.taxRuleId === r.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label for="i_tax">Tax %</label><input id="i_tax" type="number" min="0" step="any" data-i="taxPct" value="${esc(inv.taxPct ?? 0)}"></div>
            <div class="fld">
              <label for="i_disct">Discount type</label>
              <select id="i_disct" data-i="discountType">
                <option value="amount"${inv.discountType !== 'percent' ? ' selected' : ''}>Fixed amount</option>
                <option value="percent"${inv.discountType === 'percent' ? ' selected' : ''}>Percentage (%)</option>
              </select>
            </div>
            <div class="fld"><label for="i_discv">Discount</label><input id="i_discv" type="number" min="0" step="any" data-i="discountValue" value="${esc(inv.discountValue ?? 0)}"></div>
            <div class="fld">
              <label for="i_acct">Pay into account</label>
              <select id="i_acct" data-i="accountId">
                <option value="">None</option>
                ${state.db.settings.accounts.map(a => `<option value="${esc(a.id)}"${inv.accountId === a.id ? ' selected' : ''}>${esc(a.label || a.bank)}</option>`).join('')}
              </select>
            </div>
            <div class="fld">
              <label for="i_recur">Recurring schedule</label>
              <select id="i_recur" data-i="recurringFreq">
                ${['None','Monthly','Quarterly','Annual'].map(f => `<option${(inv.recurringFreq || 'None') === f ? ' selected' : ''}>${f}</option>`).join('')}
              </select>
            </div>
            <div class="fld">
              <label for="i_status">Invoice status</label>
              <select id="i_status" data-i="status">
                <option value="draft"${inv.status === 'draft' ? ' selected' : ''}>Draft</option>
                <option value="unpaid"${inv.status === 'unpaid' ? ' selected' : ''}>Issued (Unpaid)</option>
                <option value="cancelled"${inv.status === 'cancelled' ? ' selected' : ''}>Cancelled</option>
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Service lines</legend>
          <div class="scroll"><table class="tbl lines">
            <thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th><th></th></tr></thead>
            <tbody>${linesHtml}</tbody>
          </table></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
            <button type="button" class="btn small" data-act="inv-addline">Add line</button>
            <button type="button" class="btn small" data-act="inv-standing">Add client's standing fees</button>
          </div>
          <div class="totals" style="margin-top:14px">
            <div>Gross</div><div>${fmtNum(t.gross)}</div>
            ${t.discount > 0 ? `<div>Discount</div><div>-${fmtNum(t.discount)}</div>` : ''}
            <div>Taxable subtotal</div><div>${fmtNum(t.subtotal)}</div>
            <div>${esc(inv.taxLabel || 'Tax')} (${num(inv.taxPct)}%)</div><div>${fmtNum(t.tax)}</div>
            <div class="big">Total (${esc(inv.currency)})</div><div class="big">${fmtNum(t.total)}</div>
            <div>Received / WHT</div><div>${fmtNum(t.settled)}</div>
            <div class="big">Balance</div><div class="big">${fmtNum(t.balance)}</div>
          </div>
        </fieldset>

        <fieldset><legend>Notes &amp; payment terms</legend><textarea data-i="notes">${esc(inv.notes || '')}</textarea></fieldset>

        ${!isNew ? `
        <fieldset>
          <legend>Tracking &amp; payments</legend>
          <div class="grid">
            <div class="fld"><label for="i_sent">Date sent to client</label><input id="i_sent" type="date" data-i="sentDate" value="${esc(inv.sentDate || '')}"></div>
            <div class="fld">
              <label>Reminders logged (${(inv.reminders || []).length})</label>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
                <button type="button" class="btn small" data-act="inv-rem-draft">Draft reminder text</button>
                <button type="button" class="btn small" data-act="inv-rem-log">Log reminder sent today</button>
              </div>
            </div>
          </div>
          <div style="margin-top:12px">
            <div class="lab">Payments received</div>${paymentsHtml}
            ${t.balance > 0.005 && inv.status !== 'cancelled' && can('receipts:write') ? `<div style="margin-top:8px"><button type="button" class="btn small" data-act="inv-pay">Record payment</button></div>` : ''}
          </div>
        </fieldset>` : ''}
      </div>
      <div class="actions">
        <span class="st ${state.ui.invDirty ? 'dirty' : ''}">${state.ui.invDirty ? 'Unsaved changes' : (isNew ? 'Not yet submitted' : 'All changes saved')}</span>
        ${!isNew ? `<button type="button" class="btn" data-act="inv-preview">Preview with QR</button>` : ''}
        ${!isNew ? `<button type="button" class="btn" data-act="inv-pdf">Download PDF</button>` : ''}
        ${!isNew && inv.status !== 'cancelled' && can('invoices:write') ? `<button type="button" class="btn danger" data-act="inv-cancel">Cancel invoice</button>` : ''}
        ${can('invoices:write') ? `<button type="button" class="btn primary" data-act="inv-save">${isNew ? 'Submit' : 'Update'}</button>` : ''}
      </div>`;
  }

  async function saveInvoice() {
    const inv = state.ui.invDraft;
    if (!inv.clientId) { showToast('Please select a client.'); return; }
    if (!inv.number || !inv.number.trim()) { showToast('Please enter an invoice number.'); return; }
    const t = invoiceTotals(inv);
    inv.verifyHash = makeVerifyHash(inv, t.total);
    if (inv.recurringFreq && inv.recurringFreq !== 'None' && !inv.nextRecurDate) {
      const d = parseISO(inv.date) || new Date();
      const months = inv.recurringFreq === 'Monthly' ? 1 : (inv.recurringFreq === 'Quarterly' ? 3 : 12);
      inv.nextRecurDate = toISO(addMonths(d, months));
    }
    const isNew = !inv.id;
    if (isNew) { inv.id = uid('inv'); state.db.invoices.push(clone(inv)); }
    else {
      const idx = state.db.invoices.findIndex(x => x.id === inv.id);
      if (idx >= 0) state.db.invoices[idx] = clone(inv); else state.db.invoices.push(clone(inv));
    }
    state.ui.selectedInvId = inv.id;
    state.ui.invDirty = false;
    await saveDb(isNew ? 'INVOICE_CREATED' : 'INVOICE_UPDATED', 'invoice', inv.id, `${inv.number} (${clientName(inv.clientId)}) ${inv.currency} ${fmtNum(t.total)}`);
    renderHeader();
    renderInvoices();
    showToast(isNew ? `Invoice ${inv.number} created.` : `Invoice ${inv.number} updated.`);
  }

  async function generateDueRecurringInvoices() {
    const today = todayISO();
    let created = 0;
    for (const src of clone(state.db.invoices)) {
      if (!src.recurringFreq || src.recurringFreq === 'None' || src.status === 'cancelled') continue;
      if (src.nextRecurDate && src.nextRecurDate <= today) {
        const months = src.recurringFreq === 'Monthly' ? 1 : (src.recurringFreq === 'Quarterly' ? 3 : 12);
        const newInv = clone(src);
        newInv.id = uid('inv');
        newInv.number = nextNumber(state.db.settings.invPrefix || 'INV', state.db.invoices);
        newInv.date = src.nextRecurDate;
        newInv.dueDate = toISO(addDays(parseISO(newInv.date), num(newInv.creditDays || 30)));
        newInv.nextRecurDate = toISO(addMonths(parseISO(newInv.date), months));
        newInv.status = 'unpaid';
        newInv.sentDate = '';
        newInv.reminders = [];
        newInv.verifyHash = makeVerifyHash(newInv, invoiceTotals(newInv).total);
        state.db.invoices.push(newInv);
        // Advance source schedule so it doesn't duplicate
        const orig = state.db.invoices.find(x => x.id === src.id);
        if (orig) orig.nextRecurDate = '';
        created++;
      }
    }
    if (!created) { showToast('No recurring invoices are due today.'); return; }
    await saveDb('RECURRING_INVOICES', 'invoice', 'batch', `Generated ${created} recurring invoice(s)`);
    renderHeader();
    renderInvoices();
    showToast(`Generated ${created} recurring invoice(s).`);
  }

  function openInvoicePreview(inv, autoPrint) {
    const s = state.db.settings;
    const c = state.db.clients.find(x => x.id === inv.clientId) || {};
    const t = invoiceTotals(inv);
    const acct = s.accounts.find(a => a.id === inv.accountId);
    const vHash = inv.verifyHash || makeVerifyHash(inv, t.total);
    const verifyPayload = `TFCO|INV:${inv.number}|DATE:${inv.date}|NTN:${s.ntn || ''}|CLIENT:${c.name || ''}|CNTN:${c.ntn || ''}|TOTAL:${inv.currency}${t.total.toFixed(2)}|TAX:${t.tax.toFixed(2)}|VER:${vHash}`;
    const verifyQrSvg = window.TFCO_QR.toSvg(verifyPayload, 118);
    let payQrHtml = '';
    if (acct && (acct.iban || acct.raastId)) {
      const payPayload = `PAY|TO:${acct.title || s.name}|BANK:${acct.bank}|IBAN:${acct.iban || acct.number}|RAAST:${acct.raastId || ''}|AMT:${inv.currency}${t.balance.toFixed(2)}|REF:${inv.number}`;
      payQrHtml = `<div class="qr-item">${window.TFCO_QR.toSvg(payPayload, 118)}<span>Payment / IBAN QR</span></div>`;
    }

    const nowTime = new Date().toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', hour12: true });
    const contactLine = [s.email, s.phone].filter(Boolean).join(' · ');
    const billMeta = [c.address, c.ntn ? `NTN: ${c.ntn}` : '', c.strn ? `STRN: ${c.strn}` : '', c.billingEmail || c.contactEmail].filter(Boolean).join(' · ');

    showModal(`
      <div role="dialog" aria-modal="true">
        <div class="inv-doc">
          <div class="row2">
            <div>
              <img src="${esc(s.logoDataUri || '/logo.png')}" alt="Tanveer Faisal &amp; Co." style="height:44px;max-width:260px;object-fit:contain;margin-bottom:6px;display:block">
              <div class="meta">${esc(s.address || '')}</div>
              <div class="meta"><b>NTN:</b> <span class="mono">${esc(s.ntn || '—')}</span></div>
              <div class="meta"><b>STRN (Sales Tax Registration Number):</b> <span class="mono">${esc(s.strn || '—')}</span></div>
              ${contactLine ? `<div class="meta">${esc(contactLine)}</div>` : ''}
            </div>
            <div style="text-align:right">
              <h2>TAX INVOICE</h2>
              <div class="mono"><b>${esc(inv.number)}</b></div>
              <div class="meta">Date: ${fmtDate(inv.date)} · Time: ${esc(nowTime)}</div>
              <div class="meta">Due: ${fmtDate(inv.dueDate)}</div>
              <div class="meta mono">Terms: ${num(inv.creditDays)} days · Ref: ${vHash}</div>
            </div>
          </div>
          <div style="margin:16px 0">
            <div class="lab">Bill to</div>
            <b>${esc(c.name || '')}</b>
            <div class="meta">${esc(billMeta)}</div>
          </div>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>#</th><th>Professional Service Description</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead>
            <tbody>${(inv.lines || []).map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.desc)}</td><td class="n">${esc(l.qty)}</td><td class="n">${fmtNum(l.rate)}</td><td class="n">${fmtNum(num(l.qty) * num(l.rate))}</td></tr>`).join('')}</tbody>
          </table></div>
          <div class="totals" style="margin-top:12px">
            <div>Gross</div><div>${fmtNum(t.gross)}</div>
            ${t.discount > 0 ? `<div>Discount</div><div>-${fmtNum(t.discount)}</div>` : ''}
            <div>Subtotal</div><div>${fmtNum(t.subtotal)}</div>
            <div>${esc(inv.taxLabel || 'Sales Tax')} (${num(inv.taxPct)}%)</div><div>${fmtNum(t.tax)}</div>
            <div class="big">Total Payable (${esc(inv.currency)})</div><div class="big">${fmtNum(t.total)}</div>
            ${t.settled > 0 ? `<div>Received / WHT</div><div>${fmtNum(t.settled)}</div><div class="big">Balance Due</div><div class="big">${fmtNum(t.balance)}</div>` : ''}
          </div>
          <div class="inv-qr-grid">
            <div>
              ${acct ? `<div style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--soft)">
                <div class="lab" style="margin-bottom:4px">Bank Details for Payment</div>
                <div class="meta"><b>${esc(acct.bank)}</b>${acct.branch ? ` (${esc(acct.branch)})` : ''}<br>
                Title: ${esc(acct.title)}<br>
                A/C: <span class="mono">${esc(acct.number)}</span>${acct.iban ? ` · IBAN: <span class="mono">${esc(acct.iban)}</span>` : ''}${acct.raastId ? `<br>Raast ID: <span class="mono">${esc(acct.raastId)}</span>` : ''}</div>
              </div>` : ''}
              ${inv.notes ? `<p class="meta" style="margin-top:10px">${esc(inv.notes)}</p>` : ''}
              <p class="meta" style="margin-top:8px">${esc(s.footer || '')}</p>
            </div>
            <div class="qr-box">
              <div class="qr-item">${verifyQrSvg}<span>Verify Invoice (${vHash})</span></div>
              ${payQrHtml}
            </div>
          </div>
        </div>
        <div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button>
          <button type="button" class="btn" data-act="modal-close">Close</button>
        </div>
      </div>`);
    if (autoPrint) setTimeout(() => window.print(), 180);
  }

  function openReminderModal(inv) {
    const c = state.db.clients.find(x => x.id === inv.clientId) || {};
    const t = invoiceTotals(inv);
    const duePhrase = t.state === 'overdue' ? `was due on ${fmtDate(inv.dueDate)}` : `is due on ${fmtDate(inv.dueDate)}`;
    const text = `Dear ${c.contactName || c.name || 'Client'},\n\nThis is a reminder that invoice ${inv.number} dated ${fmtDate(inv.date)} for ${inv.currency} ${fmtNum(t.total)} ${duePhrase}. The outstanding balance is ${inv.currency} ${fmtNum(t.balance)}.\n\nPlease arrange payment, or send us the transfer details if you have already paid.\n\nRegards,\n${state.db.settings.name}`;
    showModal(`
      <div role="dialog" aria-modal="true">
        <h3>Draft reminder</h3>
        <p class="meta">Review and edit before sending. Nothing is sent automatically from this page.</p>
        <textarea style="min-height:240px" id="remText">${esc(text)}</textarea>
        <div style="margin-top:8px"><button type="button" class="btn small" data-act="copy-rem">Copy text</button></div>
        <div style="margin-top:16px;text-align:right"><button type="button" class="btn" data-act="modal-close">Close</button></div>
      </div>`);
  }

  // --- Tab 5: Receipts & Official Receipt Vouchers ---
  function renderReceipts() { renderReceiptList(); renderReceiptPanel(); }

  function renderReceiptList() {
    const q = state.ui.recQuery.trim().toLowerCase();
    const rows = state.db.receipts.filter(r => !q || `${r.number} ${clientName(r.clientId)} ${r.reference}`.toLowerCase().includes(q))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const el = document.getElementById('rlist');
    if (!rows.length) { el.innerHTML = '<div class="empty">No receipts yet. Choose New receipt to record a payment.</div>'; return; }
    el.innerHTML = rows.map(r => {
      const inv = state.db.invoices.find(i => i.id === r.invoiceId);
      return `
        <button type="button" class="card" data-act="rec-open" data-arg="${esc(r.id)}" aria-current="${state.ui.selectedRecId === r.id}">
          <span class="row2"><span class="nm">${esc(r.number)}</span><span class="mono">${esc(r.currency)} ${fmtNum(r.amount)}</span></span>
          <span>${esc(clientName(r.clientId))}</span>
          <span class="row2"><span class="meta">${fmtDate(r.date)} · ${esc(r.mode)}</span><span class="meta">${inv ? esc(inv.number) : 'Advance / On account'}</span></span>
        </button>`;
    }).join('');
  }

  function renderReceiptPanel() {
    const panel = document.getElementById('rpanel');
    const r = state.ui.recDraft;
    if (!r) { panel.innerHTML = '<div class="empty" style="padding:48px 16px">Select a receipt on the left, or choose New receipt.</div>'; return; }
    const isNew = !r.id;
    const clientInvoices = state.db.invoices.filter(i => i.clientId === r.clientId && i.status !== 'cancelled');
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>${isNew ? 'New receipt' : esc(r.number)}</h2><div class="sub">${isNew ? 'Not saved yet' : `${esc(clientName(r.clientId))} · ${fmtDate(r.date)}`}</div></div>
      </div>
      <div class="body">
        <fieldset>
          <legend>Payment received</legend>
          <div class="grid">
            <div class="fld">
              <label for="r_client">Client</label>
              <select id="r_client" data-r="clientId">
                <option value="">Select client</option>
                ${state.db.clients.map(c => `<option value="${esc(c.id)}"${r.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="fld">
              <label for="r_inv">Against invoice</label>
              <select id="r_inv" data-r="invoiceId">
                <option value="">Advance / On account (not linked)</option>
                ${clientInvoices.map(i => `<option value="${esc(i.id)}"${r.invoiceId === i.id ? ' selected' : ''}>${esc(i.number)} (Bal ${esc(i.currency)} ${fmtNum(invoiceTotals(i).balance)})</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label for="r_date">Date received</label><input id="r_date" type="date" data-r="date" value="${esc(r.date)}"></div>
            <div class="fld"><label for="r_amt">Amount received</label><input id="r_amt" type="number" min="0" step="any" data-r="amount" value="${esc(r.amount)}"></div>
            <div class="fld"><label for="r_wht">Tax withheld by client (WHT)</label><input id="r_wht" type="number" min="0" step="any" data-r="wht" value="${esc(r.wht)}"><small>Counted as settled against the invoice.</small></div>
            <div class="fld"><label for="r_mode">Payment mode</label><select id="r_mode" data-r="mode">${PAYMENT_MODES.map(m => `<option${r.mode === m ? ' selected' : ''}>${m}</option>`).join('')}</select></div>
            <div class="fld"><label for="r_src">Receipt source</label><select id="r_src" data-r="sourceType"><option${(r.sourceType||'Payment Confirmation')==='Payment Confirmation'?' selected':''}>Payment Confirmation</option><option${r.sourceType==='Bank Statement'?' selected':''}>Bank Statement</option></select></div>
            <div class="fld"><label for="r_ver">Verification status</label><select id="r_ver" data-r="verificationStatus">${['Pending Verification','Verified','Reconciled','Rejected'].map(v=>`<option${(r.verificationStatus||'Verified')===v?' selected':''}>${v}</option>`).join('')}</select><small>Only Verified/Reconciled receipts update confirmed collections.</small></div>
            <div class="fld"><label for="r_ref">Reference (transaction, cheque or slip no.)</label><input id="r_ref" type="text" data-r="reference" value="${esc(r.reference || '')}"></div>
            <div class="fld">
              <label for="r_acct">Deposited into</label>
              <select id="r_acct" data-r="accountId">
                <option value="">Not recorded</option>
                ${state.db.settings.accounts.map(a => `<option value="${esc(a.id)}"${r.accountId === a.id ? ' selected' : ''}>${esc(a.label || a.bank)}</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label for="r_cur">Currency</label><select id="r_cur" data-r="currency">${CURRENCIES.map(cur => `<option${r.currency === cur ? ' selected' : ''}>${cur}</option>`).join('')}</select></div>
          </div>
        </fieldset>
        <fieldset><legend>Notes</legend><textarea data-r="notes">${esc(r.notes || '')}</textarea></fieldset>
      </div>
      <div class="actions">
        <span class="st ${state.ui.recDirty ? 'dirty' : ''}">${state.ui.recDirty ? 'Unsaved changes' : ''}${r.recordedBy ? ` · Recorded by ${esc(r.recordedBy)}` : ''}</span>
        ${!isNew ? `<button type="button" class="btn" data-act="rec-voucher">Receipt voucher (PDF)</button>` : ''}
        ${!isNew && can('receipts:write') && !(state.user && state.user.role === 'Accounts Officer' && r.verificationStatus === 'Reconciled') ? `<button type="button" class="btn danger" data-act="rec-del">Delete receipt</button>` : ''}
        ${can('receipts:write') ? `<button type="button" class="btn primary" data-act="rec-save">${isNew ? 'Submit' : 'Update'}</button>` : ''}
      </div>`;
  }

  async function saveReceipt() {
    const r = state.ui.recDraft;
    if (!r.clientId) { showToast('Please select a client.'); return; }
    if (num(r.amount) <= 0 && num(r.wht) <= 0) { showToast('Enter an amount received or tax withheld.'); return; }
    const isNew = !r.id;
    if (isNew) {
      r.id = uid('rct');
      r.number = r.number || nextNumber(state.db.settings.rctPrefix || 'RCT', state.db.receipts);
      state.db.receipts.push(clone(r));
    } else {
      const idx = state.db.receipts.findIndex(x => x.id === r.id);
      if (idx >= 0) state.db.receipts[idx] = clone(r); else state.db.receipts.push(clone(r));
    }
    state.ui.selectedRecId = r.id;
    state.ui.recDirty = false;
    let refNote = '';
    if (window.TFCO_ENH && window.TFCO_ENH.calculateCommissionForReceipt) {
      const commRes = window.TFCO_ENH.calculateCommissionForReceipt(r);
      if (commRes && commRes.created) refNote = ` · Referral commission accrued (${fmtNum(commRes.amount)})`;
    }
    await saveDb(isNew ? 'RECEIPT_CREATED' : 'RECEIPT_UPDATED', 'receipt', r.id, `${r.number} (${clientName(r.clientId)}) ${r.currency} ${fmtNum(num(r.amount) + num(r.wht))}${refNote}`);
    renderHeader();
    renderReceipts();
    showToast((isNew ? `Receipt ${r.number} recorded.` : `Receipt ${r.number} updated.`) + refNote);
  }

  function openReceiptVoucher(r) {
    const s = state.db.settings;
    const c = state.db.clients.find(x => x.id === r.clientId) || {};
    const inv = state.db.invoices.find(i => i.id === r.invoiceId);
    const acct = s.accounts.find(a => a.id === r.accountId);
    const qrSvg = window.TFCO_QR.toSvg(`TFCO|RCT:${r.number}|DATE:${r.date}|CLIENT:${c.name || ''}|AMT:${r.currency}${num(r.amount).toFixed(2)}|WHT:${num(r.wht).toFixed(2)}`, 100);
    showModal(`
      <div role="dialog" aria-modal="true">
        <div class="inv-doc">
          <div class="row2">
            <div>
              <img src="${esc(s.logoDataUri || '/logo.png')}" alt="Tanveer Faisal &amp; Co." style="height:40px;max-width:240px;object-fit:contain;margin-bottom:4px;display:block">
              <div class="meta">${esc(s.address)} · NTN: ${esc(s.ntn)}</div>
            </div>
            <div style="text-align:right"><h2>RECEIPT VOUCHER</h2><div class="mono"><b>${esc(r.number)}</b></div><div class="meta">Date: ${fmtDate(r.date)}</div></div>
          </div>
          <div style="margin:16px 0;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--soft)">
            <div class="row2"><span>Received from: <b>${esc(c.name || '')}</b></span><span>NTN: <span class="mono">${esc(c.ntn || '-')}</span></span></div>
            <div class="meta" style="margin-top:6px">Against: <b>${inv ? esc(inv.number) : 'Advance / On Account'}</b> · Mode: <b>${esc(r.mode)}</b>${r.reference ? ` · Ref: ${esc(r.reference)}` : ''}${acct ? ` · Bank: ${esc(acct.label)}` : ''}</div>
          </div>
          <div class="totals">
            <div>Amount received</div><div>${esc(r.currency)} ${fmtNum(r.amount)}</div>
            <div>Withholding tax deducted</div><div>${esc(r.currency)} ${fmtNum(r.wht)}</div>
            <div class="big">Total settled</div><div class="big">${esc(r.currency)} ${fmtNum(num(r.amount) + num(r.wht))}</div>
            ${inv ? `<div>Invoice balance remaining</div><div>${esc(inv.currency)} ${fmtNum(invoiceTotals(inv).balance)}</div>` : ''}
          </div>
          <div class="inv-qr-grid">
            <div>${r.notes ? `<p class="meta">${esc(r.notes)}</p>` : ''}<p class="meta" style="margin-top:24px">Authorized Signatory — ${esc(s.name)}</p></div>
            <div class="qr-item">${qrSvg}<span>Receipt Verification</span></div>
          </div>
        </div>
        <div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button>
          <button type="button" class="btn" data-act="modal-close">Close</button>
        </div>
      </div>`);
  }

  function openClientStatement(clientId) {
    const c = state.db.clients.find(x => x.id === clientId);
    if (!c) return;
    const s = state.db.settings;
    const entries = [];
    for (const inv of state.db.invoices.filter(i => i.clientId === clientId && i.status !== 'draft' && i.status !== 'cancelled')) {
      entries.push({ date: inv.date, ref: inv.number, desc: 'Invoice issued', debit: invoiceTotals(inv).total, credit: 0 });
    }
    for (const r of state.db.receipts.filter(x => x.clientId === clientId)) {
      entries.push({ date: r.date, ref: r.number, desc: `Payment (${r.mode}${num(r.wht) > 0 ? ' + WHT' : ''})`, debit: 0, credit: num(r.amount) + num(r.wht) });
    }
    entries.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    let bal = 0;
    const rowsHtml = entries.map(e => {
      bal += e.debit - e.credit;
      return `<tr><td>${fmtDate(e.date)}</td><td class="mono">${esc(e.ref)}</td><td>${esc(e.desc)}</td><td class="n">${e.debit ? fmtNum(e.debit) : ''}</td><td class="n">${e.credit ? fmtNum(e.credit) : ''}</td><td class="n">${fmtNum(bal)}</td></tr>`;
    }).join('');
    showModal(`
      <div role="dialog" aria-modal="true">
        <div class="inv-doc">
          <div class="row2">
            <div><h2>${esc(s.name)}</h2><div class="meta">${esc(s.address)}</div></div>
            <div style="text-align:right"><h2>CLIENT STATEMENT</h2><div class="meta">As of ${fmtDate(todayISO())}</div></div>
          </div>
          <div style="margin:12px 0"><b>${esc(c.name)}</b> <span class="meta">${c.ntn ? `· NTN ${esc(c.ntn)}` : ''}</span></div>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th class="n">Debit</th><th class="n">Credit</th><th class="n">Balance (${esc(c.currency || s.currency)})</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="6" class="empty">No transactions yet.</td></tr>'}</tbody>
            <tfoot><tr><td colspan="5">Closing Balance</td><td class="n">${fmtNum(bal)}</td></tr></tfoot>
          </table></div>
        </div>
        <div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button>
          <button type="button" class="btn" data-act="modal-close">Close</button>
        </div>
      </div>`);
  }

  // --- Navigation (13 Main Tabs, Expandable Dropdowns, Breadcrumbs & Refresh Persistence) ---
  const TAB_BREADCRUMBS = {
    dash: ['Dashboard'], eng: ['Engagements'], ref: ['Referrals'],
    check: ['Clients', 'Checklists'], import: ['Clients', 'Client Import'],
    aicomp: ['Compliances', 'AI Compliance'], taxcomp: ['Compliances', 'Tax Compliance'], corpcomp: ['Compliances', 'Corporate (SECP)'],
    aitrain: ['AI Training'],
    task: ['Planner', 'Tasks'], cal: ['Planner', 'Calendar'], plan: ['Planner', 'Planning'],
    quot: ['Finance', 'Quotations'], inv: ['Finance', 'Invoices'], rec: ['Finance', 'Receipts'], recon: ['Finance', 'Bank Recon'],
    staff: ['Staff & HR', 'Staff & Leave'], hratt: ['Staff & HR', 'Attendance'], rep: ['Reports'], alr: ['Alerts'], users: ['Users & Logs'], set: ['Settings & Data', 'Firm & Data Settings'], mobapp: ['Settings & Data', 'Mobile App']
  };

  function closeAllNavDropdowns() {
    document.querySelectorAll('#nav .nav-group.open').forEach(g => {
      g.classList.remove('open');
      const p = g.querySelector('.nav-parent');
      if (p) p.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', (e) => {
    const tgl = e.target.closest('[data-nav-toggle]');
    if (tgl) {
      e.preventDefault();
      e.stopPropagation();
      const grp = tgl.closest('.nav-group');
      const wasOpen = grp.classList.contains('open');
      closeAllNavDropdowns();
      if (!wasOpen) { grp.classList.add('open'); tgl.setAttribute('aria-expanded', 'true'); }
      return;
    }
    if (!e.target.closest('#nav')) closeAllNavDropdowns();
  });

  function switchTab(tab) {
    state.ui.tab = tab;
    try { sessionStorage.setItem('tfco_active_tab', tab); } catch {}
    closeAllNavDropdowns();
    document.querySelectorAll('#nav button[role="tab"]').forEach(btn => {
      btn.setAttribute('aria-selected', btn.dataset.arg === tab ? 'true' : 'false');
    });
    document.querySelectorAll('#nav .nav-group').forEach(grp => {
      const hasActive = !!grp.querySelector(`button[role="tab"][data-arg="${tab}"]`);
      const p = grp.querySelector('.nav-parent');
      if (p) p.setAttribute('aria-selected', hasActive ? 'true' : 'false');
    });
    const bc = document.getElementById('breadcrumbBar');
    if (bc) {
      const parts = TAB_BREADCRUMBS[tab] || [tab];
      bc.innerHTML = `<span class="bc-home">TFCO CRM</span>` + parts.map((p, i) => `<span class="bc-sep">›</span><span class="${i === parts.length - 1 ? 'bc-cur' : 'bc-parent'}">${esc(p)}</span>`).join('');
    }
    ['dash','check','aicomp','taxcomp','corpcomp','aitrain','import','eng','quot','task','cal','plan','staff','hratt','inv','rec','recon','ref','rep','alr','users','set','mobapp'].forEach(t => {
      const el = document.getElementById(`v-${t}`);
      if (el) el.hidden = (t !== tab);
    });
    if (tab === 'check') renderChecklists();
    if (tab === 'inv') renderInvoices();
    if (tab === 'rec') renderReceipts();
    if (window.TFCO_MOD) window.TFCO_MOD.renderTab(tab);
    if (window.TFCO_ENH) window.TFCO_ENH.renderTab(tab);
    if (window.TFCO_V4) window.TFCO_V4.renderTab(tab);
    if (window.TFCO_PLAN) window.TFCO_PLAN.renderTab(tab);
    if (window.TFCO_HRA) window.TFCO_HRA.renderTab(tab);
    if (window.TFCO_AICOMP) window.TFCO_AICOMP.renderTab(tab);
    if (window.TFCO_TAX) window.TFCO_TAX.renderTab(tab);
    if (window.TFCO_CORP) window.TFCO_CORP.renderTab(tab);
    if (window.TFCO_AIBOT) window.TFCO_AIBOT.renderTab(tab);
    if (window.TFCO_PLANNER) window.TFCO_PLANNER.renderTab(tab);
    if (window.TFCO_MOBILE_CRM) window.TFCO_MOBILE_CRM.renderTab(tab);
    if (window.TFCO_RBAC) window.TFCO_RBAC.renderTab(tab);
  }

  // --- Bootstrap Auth & Listeners ---
  async function startApp() {
    await loadDb();
    document.getElementById('authScreen').hidden = true;
    document.getElementById('appShell').hidden = false;
    renderHeader();
    if (window.TFCO_RBAC) await window.TFCO_RBAC.applyMyEffectiveNav();
    if (window.TFCO_AIBOT) window.TFCO_AIBOT.init();
    let savedTab = '';
    try { savedTab = sessionStorage.getItem('tfco_active_tab') || ''; } catch {}
    const savedBtn = savedTab ? document.querySelector(`#nav button[role="tab"][data-arg="${savedTab}"]`) : null;
    if (savedBtn && !savedBtn.hidden) switchTab(savedTab);
    else switchTab(can('dashboard') ? 'dash' : 'check');
  }

  const togglePassEl = document.getElementById('togglePass');
  if (togglePassEl) {
    togglePassEl.addEventListener('change', () => {
      document.getElementById('loginPass').type = togglePassEl.checked ? 'text' : 'password';
    });
  }

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('loginErr');
    errEl.hidden = true;
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: document.getElementById('loginUser').value.trim(),
          password: document.getElementById('loginPass').value
        })
      });
      state.token = res.token;
      state.user = res.user;
      state.perms = res.perms || [];
      localStorage.setItem(TOKEN_KEY, state.token);
      await startApp();
    } catch (err) {
      errEl.textContent = err.message || 'Sign in failed.';
      errEl.hidden = false;
    }
  });

  async function init() {
    if (state.token) {
      try {
        const me = await api('/api/auth/me', { method: 'GET' });
        state.user = me.user; state.perms = me.perms || [];
        await startApp();
        return;
      } catch (_) {
        localStorage.removeItem(TOKEN_KEY);
        state.token = '';
      }
    }
    document.getElementById('authScreen').hidden = false;
    document.getElementById('appShell').hidden = true;
  }

  // Expose API for modules.js & global event handlers
  return {
    CURRENCIES, MONTHS, MONTHS_SHORT, ENTITIES, SERVICES, ENG_SERVICES, ROLES, PAYMENT_MODES,
    state, clone, esc, uid, num, fmtNum, toISO, todayISO, parseISO, addDays, addMonths, endOfMonth,
    prevWorkday, diffDays, fmtDate, entityLabel, truncate, can, clientName, userName,
    showToast, showModal, closeModal, downloadFile, toCsv, exportExcelWorkbook,
    api, loadDb, saveDb, logout, buildChecklist, dueBadge, summarizeClient, invoiceTotals,
    nextNumber, newClientDraft, newInvoiceDraft, newReceiptDraft, renderHeader,
    renderChecklists, renderClientList, renderClientPanel, renderChecklistBody, renderClientActions, saveClient,
    downloadClientTemplate, openClientImportModal, handleClientImportFile, commitClientImport,
    renderInvoices, renderInvoiceList, renderInvoicePanel, saveInvoice, generateDueRecurringInvoices,
    openInvoicePreview, openReminderModal, renderReceipts, renderReceiptList, renderReceiptPanel,
    saveReceipt, openReceiptVoucher, openClientStatement, switchTab, init
  };
})();
