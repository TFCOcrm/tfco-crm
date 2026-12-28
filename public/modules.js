/* TANVEER FAISAL & CO. — Practice Management Modules & Event Controller (modules.js)
 * Dashboard, Engagements, Employee Tasks, 10 Excel/PDF Reports, Alerts, Users & Audit Logs, Settings.
 */
window.TFCO_MOD = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, clone, uid, num, fmtNum, toISO, todayISO, parseISO, addDays, endOfMonth, diffDays, fmtDate,
          can, clientName, userName, showToast, showModal, closeModal, downloadFile, toCsv, exportExcelWorkbook,
          api, saveDb, summarizeClient, invoiceTotals, nextNumber } = T;

  // =========================================================================
  // 1. FINANCIAL & PRACTICE DASHBOARD
  // =========================================================================
  function renderDashboard() {
    const db = state.db;
    const cur = db.settings.currency || 'PKR';
    const validInvs = db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled');
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const totalBilling = validInvs.reduce((s, i) => s + invoiceTotals(i).total, 0);
    const monthlyBilling = validInvs.filter(i => (i.date || '').startsWith(ym)).reduce((s, i) => s + invoiceTotals(i).total, 0);
    const totalCollections = db.receipts.reduce((s, r) => s + num(r.amount), 0);
    const totalWht = db.receipts.reduce((s, r) => s + num(r.wht), 0);
    let outstanding = 0, overdueAmt = 0, overdueCnt = 0;
    for (const i of validInvs) {
      const t = invoiceTotals(i);
      outstanding += t.balance;
      if (t.state === 'overdue') { overdueAmt += t.balance; overdueCnt++; }
    }

    // Client-wise revenue
    const byClient = {};
    for (const i of validInvs) {
      const n = clientName(i.clientId);
      byClient[n] = (byClient[n] || 0) + invoiceTotals(i).total;
    }
    const clientRev = Object.entries(byClient).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const maxClientRev = Math.max(1, ...clientRev.map(x => x[1]));

    // Service-wise revenue (from engagements & invoice lines)
    const byService = {};
    for (const e of db.engagements) {
      byService[e.serviceType] = (byService[e.serviceType] || 0) + num(e.feeAmount);
    }
    const svcRev = Object.entries(byService).sort((a, b) => b[1] - a[1]);
    const maxSvcRev = Math.max(1, ...svcRev.map(x => x[1]));

    // Employee workload
    const workload = db.users.filter(u => u.active !== false).map(u => {
      const tasks = db.tasks.filter(t => t.assignedTo === u.id);
      const open = tasks.filter(t => t.status !== 'Approved').length;
      const done = tasks.filter(t => t.status === 'Approved').length;
      return { name: u.fullName, role: u.role, total: tasks.length, open, done };
    }).sort((a, b) => b.open - a.open);
    const maxWork = Math.max(1, ...workload.map(w => w.total));

    const showFin = can('invoices') || can('reports');
    document.getElementById('dashboard').innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Practice &amp; Financial Dashboard</h2>
          <div class="sub">Real-time overview for ${esc(db.settings.name)} · Reporting currency: ${esc(cur)}</div>
        </div>
      </div>
      <div class="body">
        ${showFin ? `
        <div class="cols">
          <div class="tile info"><b>${fmtNum(totalBilling)}</b><span>Total Billing (${esc(cur)})</span></div>
          <div class="tile"><b>${fmtNum(monthlyBilling)}</b><span>Monthly Billing (${T.MONTHS_SHORT[now.getMonth()]})</span></div>
          <div class="tile good"><b>${fmtNum(totalCollections)}</b><span>Total Collections (${esc(cur)})</span></div>
          <div class="tile"><b>${fmtNum(totalWht)}</b><span>Tax Withheld (${esc(cur)})</span></div>
          <div class="tile warn"><b>${fmtNum(outstanding)}</b><span>Outstanding Receivables</span></div>
          <div class="tile crit"><b>${fmtNum(overdueAmt)}</b><span>Overdue Invoices (${overdueCnt})</span></div>
        </div>` : ''}

        <div class="dash-grid">
          ${showFin ? `
          <div class="dash-card">
            <h3>Client-wise Revenue (${esc(cur)})</h3>
            ${clientRev.length ? clientRev.map(([name, val]) => `
              <div class="bar-row">
                <span title="${esc(name)}">${esc(T.truncate(name, 20))}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${Math.round((val / maxClientRev) * 100)}%"></div></div>
                <span class="mono" style="text-align:right">${fmtNum(val)}</span>
              </div>`).join('') : '<div class="empty">No invoiced revenue yet.</div>'}
          </div>
          <div class="dash-card">
            <h3>Service-wise Engagement Fees (${esc(cur)})</h3>
            ${svcRev.length ? svcRev.map(([svc, val]) => `
              <div class="bar-row">
                <span title="${esc(svc)}">${esc(T.truncate(svc, 20))}</span>
                <div class="bar-track"><div class="bar-fill good" style="width:${Math.round((val / maxSvcRev) * 100)}%"></div></div>
                <span class="mono" style="text-align:right">${fmtNum(val)}</span>
              </div>`).join('') : '<div class="empty">No engagements recorded yet.</div>'}
          </div>` : ''}
          <div class="dash-card">
            <h3>Employee Workload (Assigned Tasks)</h3>
            ${workload.length ? workload.map(w => `
              <div class="bar-row">
                <span title="${esc(w.role)}">${esc(T.truncate(w.name, 20))}</span>
                <div class="bar-track"><div class="bar-fill warn" style="width:${Math.round((w.total / maxWork) * 100)}%"></div></div>
                <span class="mono" style="text-align:right">${w.open} open / ${w.done} done</span>
              </div>`).join('') : '<div class="empty">No staff accounts.</div>'}
          </div>
        </div>
      </div>`;
  }

  // =========================================================================
  // 2. PROFESSIONAL ENGAGEMENT MANAGEMENT (9 SERVICE LINES)
  // =========================================================================
  function newEngDraft() {
    return {
      id: null, code: nextNumber('ENG', state.db.engagements, 'code'),
      clientId: state.db.clients[0] ? state.db.clients[0].id : '',
      serviceType: 'External Audit', title: '', partner: '', manager: '',
      staffIds: [], startDate: todayISO(), deadline: toISO(addDays(new Date(), 60)),
      billingType: 'One-time', feeAmount: 0, currency: state.db.settings.currency || 'PKR',
      status: 'Planning', progressPct: 0, deliverables: [{ title: '', done: false }], notes: ''
    };
  }

  function renderEngagements() { renderEngList(); renderEngPanel(); }

  function renderEngList() {
    const q = state.ui.engQuery.trim().toLowerCase();
    const f = state.ui.engFilter;
    const rows = state.db.engagements.filter(e => {
      if (q && !`${e.code} ${e.title} ${e.serviceType} ${clientName(e.clientId)}`.toLowerCase().includes(q)) return false;
      if (f !== 'all' && e.status !== f) return false;
      return true;
    });
    const el = document.getElementById('elist');
    if (!rows.length) { el.innerHTML = '<div class="empty">No matching engagements.</div>'; return; }
    el.innerHTML = rows.map(e => `
      <button type="button" class="card" data-act="eng-open" data-arg="${esc(e.id)}" aria-current="${state.ui.selectedEngId === e.id}">
        <span class="row2"><span class="nm">${esc(e.code)}</span><span class="pill info">${esc(e.status)}</span></span>
        <span><b>${esc(e.title || e.serviceType)}</b></span>
        <span class="meta">${esc(clientName(e.clientId))} · ${esc(e.serviceType)}</span>
        <span class="bar"><i style="width:${e.progressPct || 0}%"></i></span>
        <span class="row2"><span class="meta">Due ${fmtDate(e.deadline)}</span><span class="mono">${esc(e.currency)} ${fmtNum(e.feeAmount)}</span></span>
      </button>`).join('');
  }

  function renderEngPanel() {
    const panel = document.getElementById('epanel');
    const e = state.ui.engDraft;
    if (!e) { panel.innerHTML = '<div class="empty" style="padding:48px 16px">Select an engagement on the left, or choose New.</div>'; return; }
    const isNew = !e.id;
    const delivHtml = (e.deliverables || []).map((d, idx) => `
      <div class="row2" style="gap:8px;margin-bottom:6px;align-items:center">
        <input type="checkbox" data-edchk="${idx}"${d.done ? ' checked' : ''}>
        <input type="text" data-edtxt="${idx}" value="${esc(d.title)}" placeholder="Deliverable description" style="flex:1">
        <button type="button" class="btn small danger" data-eddel="${idx}">×</button>
      </div>`).join('');

    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>${isNew ? 'New engagement' : esc(e.code)}</h2><div class="sub">${isNew ? 'Not saved yet' : `${esc(clientName(e.clientId))} · ${esc(e.serviceType)}`}</div></div>
        ${!isNew && can('invoices:write') ? `<button type="button" class="btn small" data-act="eng-invoice" data-arg="${esc(e.id)}">Generate invoice</button>` : ''}
      </div>
      <div class="body">
        <fieldset>
          <legend>Engagement details</legend>
          <div class="grid">
            <div class="fld"><label>Engagement code</label><input type="text" data-e="code" value="${esc(e.code)}"></div>
            <div class="fld"><label>Client</label><select data-e="clientId">
              <option value="">Select client</option>
              ${state.db.clients.map(c => `<option value="${esc(c.id)}"${e.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Service line</label><select data-e="serviceType">
              ${T.ENG_SERVICES.map(s => `<option${e.serviceType === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Engagement title</label><input type="text" data-e="title" value="${esc(e.title)}" placeholder="e.g. Statutory Audit FY 2026"></div>
            <div class="fld"><label>Partner</label><input type="text" data-e="partner" value="${esc(e.partner || '')}"></div>
            <div class="fld"><label>Manager</label><input type="text" data-e="manager" value="${esc(e.manager || '')}"></div>
            <div class="fld"><label>Start date</label><input type="date" data-e="startDate" value="${esc(e.startDate || '')}"></div>
            <div class="fld"><label>Deadline</label><input type="date" data-e="deadline" value="${esc(e.deadline || '')}"></div>
            <div class="fld"><label>Fee structure</label><select data-e="billingType">
              ${['One-time','Monthly Retainer','Quarterly','Annual'].map(b => `<option${e.billingType === b ? ' selected' : ''}>${b}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Agreed fee (${esc(e.currency)})</label><input type="number" min="0" step="any" data-e="feeAmount" value="${esc(e.feeAmount)}"></div>
            <div class="fld"><label>Direct engagement costs</label><input type="number" min="0" step="any" data-e="directCosts" value="${esc(e.directCosts || 0)}"></div>
            <div class="fld"><label>Allocated costs</label><input type="number" min="0" step="any" data-e="allocatedCosts" value="${esc(e.allocatedCosts || 0)}"></div>
            <div class="fld"><label>Status</label><select data-e="status">
              ${['Planning','In Progress','Under Review','Completed','On Hold'].map(s => `<option${e.status === s ? ' selected' : ''}>${s}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Progress (%)</label><input type="number" min="0" max="100" data-e="progressPct" value="${esc(e.progressPct || 0)}"></div>
          </div>
        </fieldset>
        <fieldset>
          <legend>Assigned staff</legend>
          <div class="checks">
            ${state.db.users.filter(u => u.active !== false).map(u => `
              <label><input type="checkbox" data-estaff="${esc(u.id)}"${(e.staffIds || []).includes(u.id) ? ' checked' : ''}> ${esc(u.fullName)} (${esc(u.role)})</label>`).join('')}
          </div>
        </fieldset>
        <fieldset>
          <legend>Deliverables</legend>
          ${delivHtml}
          <button type="button" class="btn small" data-act="eng-add-deliv">Add deliverable</button>
        </fieldset>
        <fieldset><legend>Notes</legend><textarea data-e="notes">${esc(e.notes || '')}</textarea></fieldset>
      </div>
      <div class="actions">
        <span class="st ${state.ui.engDirty ? 'dirty' : ''}">${state.ui.engDirty ? 'Unsaved changes' : ''}</span>
        ${!isNew && can('engagements:write') ? `<button type="button" class="btn danger" data-act="eng-del">Delete</button>` : ''}
        ${can('engagements:write') ? `<button type="button" class="btn primary" data-act="eng-save">${isNew ? 'Submit' : 'Update'}</button>` : ''}
      </div>`;
  }

  async function saveEngagement() {
    const e = state.ui.engDraft;
    if (!e.clientId || !e.title.trim()) { showToast('Client and engagement title are required.'); return; }
    const isNew = !e.id;
    if (isNew) { e.id = uid('eng'); state.db.engagements.push(clone(e)); }
    else {
      const idx = state.db.engagements.findIndex(x => x.id === e.id);
      if (idx >= 0) state.db.engagements[idx] = clone(e); else state.db.engagements.push(clone(e));
    }
    state.ui.selectedEngId = e.id; state.ui.engDirty = false;
    await saveDb(isNew ? 'ENGAGEMENT_CREATED' : 'ENGAGEMENT_UPDATED', 'engagement', e.id, `${e.code} ${e.title}`);
    T.renderHeader(); renderEngagements();
    showToast(`Engagement ${e.code} saved.`);
  }

  // =========================================================================
  // 3. EMPLOYEE TASK MANAGEMENT (DAILY LOGS + MANAGER REVIEW/APPROVAL)
  // =========================================================================
  function newTaskDraft() {
    return {
      id: null, clientId: state.db.clients[0] ? state.db.clients[0].id : '', engagementId: '',
      title: '', description: '', assignedTo: state.user ? state.user.id : '',
      assignedBy: state.user ? state.user.id : '', priority: 'Medium',
      dueDate: toISO(addDays(new Date(), 7)), status: 'Not Started', completionPct: 0,
      workLogs: [], reviewerId: '', reviewNotes: '', reviewedAt: ''
    };
  }

  function renderTasks() { renderTaskList(); renderTaskPanel(); }

  function renderTaskList() {
    const q = state.ui.taskQuery.trim().toLowerCase();
    const f = state.ui.taskFilter;
    const today = parseISO(todayISO());
    const rows = state.db.tasks.filter(t => {
      if (q && !`${t.title} ${clientName(t.clientId)} ${userName(t.assignedTo)}`.toLowerCase().includes(q)) return false;
      if (f === 'mine' && state.user && t.assignedTo !== state.user.id) return false;
      if (f === 'review' && t.status !== 'Pending Review') return false;
      if (f === 'overdue' && !(t.status !== 'Approved' && t.dueDate && diffDays(today, parseISO(t.dueDate)) > 0)) return false;
      return true;
    });
    const el = document.getElementById('tlist');
    if (!rows.length) { el.innerHTML = '<div class="empty">No matching tasks.</div>'; return; }
    const pCls = { High: 'crit', Medium: 'warn', Low: 'mute' };
    el.innerHTML = rows.map(t => {
      const ov = t.status !== 'Approved' && t.dueDate && diffDays(today, parseISO(t.dueDate)) > 0;
      return `
        <button type="button" class="card" data-act="task-open" data-arg="${esc(t.id)}" aria-current="${state.ui.selectedTaskId === t.id}">
          <span class="row2"><span class="nm">${esc(T.truncate(t.title, 34))}</span><span class="pill ${pCls[t.priority] || 'mute'}">${esc(t.priority)}</span></span>
          <span class="meta">${esc(clientName(t.clientId))} · ${esc(userName(t.assignedTo))}</span>
          <span class="bar"><i style="width:${t.completionPct || 0}%"></i></span>
          <span class="row2"><span class="meta">${esc(t.status)} (${t.completionPct || 0}%)</span><span class="due ${ov ? 'overdue' : ''}">${fmtDate(t.dueDate) || 'No date'}</span></span>
        </button>`;
    }).join('');
  }

  function renderTaskPanel() {
    const panel = document.getElementById('tpanel');
    const t = state.ui.taskDraft;
    if (!t) { panel.innerHTML = '<div class="empty" style="padding:48px 16px">Select a task on the left, or choose New task.</div>'; return; }
    const isNew = !t.id;
    const clientEngs = state.db.engagements.filter(e => e.clientId === t.clientId);
    const logs = t.workLogs || [];
    const totalHours = logs.reduce((s, l) => s + num(l.hours), 0);

    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>${isNew ? 'New employee task' : esc(t.title)}</h2><div class="sub">${isNew ? 'Assign to staff' : `${esc(clientName(t.clientId))} · Status: ${esc(t.status)}`}</div></div>
        ${!isNew && t.status !== 'Pending Review' && t.status !== 'Approved' ? `<button type="button" class="btn small" data-act="task-submit-review">Submit for Manager Review</button>` : ''}
      </div>
      <div class="body">
        <fieldset>
          <legend>Task assignment &amp; progress</legend>
          <div class="grid">
            <div class="fld" style="grid-column:1/-1"><label>Task title</label><input type="text" data-t="title" value="${esc(t.title)}"></div>
            <div class="fld"><label>Client</label><select data-t="clientId">
              <option value="">Select client</option>
              ${state.db.clients.map(c => `<option value="${esc(c.id)}"${t.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Engagement</label><select data-t="engagementId">
              <option value="">General / Non-engagement</option>
              ${clientEngs.map(e => `<option value="${esc(e.id)}"${t.engagementId === e.id ? ' selected' : ''}>${esc(e.code)} — ${esc(e.title)}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Assigned employee</label><select data-t="assignedTo">
              ${window.TFCO_V4 ? window.TFCO_V4.buildGroupedAssigneeOptions(t.assignedTo, 'audit') : state.db.users.filter(u => u.active !== false).map(u => `<option value="${esc(u.id)}"${t.assignedTo === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}
            </select></div>
            <div class="fld"><label>Priority</label><select data-t="priority">
              ${['High','Medium','Low'].map(p => `<option${t.priority === p ? ' selected' : ''}>${p}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Due date</label><input type="date" data-t="dueDate" value="${esc(t.dueDate || '')}"></div>
            <div class="fld"><label>Status</label><select data-t="status">
              ${['Not Started','In Progress','Pending Review','Approved','Revision Requested'].map(s => `<option${t.status === s ? ' selected' : ''}>${s}</option>`).join('')}
            </select></div>
            <div class="fld"><label>Completion (%)</label><input type="number" min="0" max="100" data-t="completionPct" value="${esc(t.completionPct || 0)}"></div>
          </div>
          <div class="fld" style="margin-top:10px"><label>Instructions / description</label><textarea data-t="description">${esc(t.description || '')}</textarea></div>
        </fieldset>

        ${!isNew ? `
        <fieldset>
          <legend>Daily work tracking (${totalHours.toFixed(1)} hrs logged)</legend>
          <div class="exrow">
            <input type="date" id="wlDate" value="${todayISO()}">
            <input type="number" id="wlHrs" min="0.25" step="0.25" placeholder="Hours" value="1">
            <input type="text" id="wlNote" placeholder="Work performed today...">
            <button type="button" class="btn small primary" data-act="task-add-log">Log work</button>
          </div>
          ${logs.length ? `<div class="scroll"><table class="tbl">
            <thead><tr><th>Date</th><th>Staff</th><th class="n">Hours</th><th>Work Note</th></tr></thead>
            <tbody>${logs.map(l => `<tr><td>${fmtDate(l.date)}</td><td>${esc(l.user)}</td><td class="n">${num(l.hours).toFixed(2)}</td><td>${esc(l.note)}</td></tr>`).join('')}</tbody>
          </table></div>` : '<div class="meta">No daily work entries logged yet.</div>'}
        </fieldset>

        <fieldset>
          <legend>Manager review &amp; approval</legend>
          <div class="fld"><label>Review notes</label><textarea id="revNotes" data-t="reviewNotes" placeholder="Manager / Partner review comments...">${esc(t.reviewNotes || '')}</textarea></div>
          ${t.reviewedAt ? `<div class="meta" style="margin-top:4px">Last reviewed: ${fmtDate(t.reviewedAt.slice(0, 10))} by ${esc(userName(t.reviewerId))}</div>` : ''}
          ${can('tasks:approve') ? `
          <div style="display:flex;gap:8px;margin-top:8px">
            <button type="button" class="btn small good" data-act="task-approve">Approve task (100%)</button>
            <button type="button" class="btn small danger" data-act="task-revise">Request revision</button>
          </div>` : ''}
        </fieldset>` : ''}
      </div>
      <div class="actions">
        <span class="st ${state.ui.taskDirty ? 'dirty' : ''}">${state.ui.taskDirty ? 'Unsaved changes' : ''}</span>
        ${!isNew && can('tasks:approve') ? `<button type="button" class="btn danger" data-act="task-del">Delete</button>` : ''}
        <button type="button" class="btn primary" data-act="task-save">${isNew ? 'Submit' : 'Update'}</button>
      </div>`;
  }

  async function saveTask(auditAct) {
    const t = state.ui.taskDraft;
    if (!t.clientId || !t.title.trim()) { showToast('Client and task title are required.'); return; }
    const isNew = !t.id;
    if (isNew) { t.id = uid('tsk'); state.db.tasks.push(clone(t)); }
    else {
      const idx = state.db.tasks.findIndex(x => x.id === t.id);
      if (idx >= 0) state.db.tasks[idx] = clone(t); else state.db.tasks.push(clone(t));
    }
    state.ui.selectedTaskId = t.id; state.ui.taskDirty = false;
    await saveDb(auditAct || (isNew ? 'TASK_CREATED' : 'TASK_UPDATED'), 'task', t.id, `${t.title} (${t.status}, ${t.completionPct}%)`);
    T.renderHeader(); renderTasks();
    showToast('Task saved.');
  }

  // =========================================================================
  // 4. REPORTS (ALL 10 DOWNLOADABLE EXCEL & PDF REPORTS)
  // =========================================================================
  const REPORT_TABS = [
    ['client-master', 'Client Master List'],
    ['eng-register', 'Engagement Register'],
    ['compliance-status', 'Compliance Status'],
    ['task-perf', 'Task Performance'],
    ['inv-register', 'Invoice Register'],
    ['rec-register', 'Receipt Register'],
    ['outstanding', 'Outstanding Receivables'],
    ['client-stmt', 'Client Statements'],
    ['revenue', 'Revenue Analysis'],
    ['emp-perf', 'Employee Performance']
  ];

  function getReportData() {
    const db = state.db;
    const tab = state.ui.repTab;
    const cur = db.settings.currency || 'PKR';
    const validInvs = db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled');
    const today = parseISO(todayISO());

    if (tab === 'client-master') {
      return {
        title: 'Client Master List',
        headers: ['Client Name','NTN','STRN','SECP Reg No','Entity','FYE','Manager','Partner','Contact','Email','Address'],
        rows: db.clients.map(c => [c.name, c.ntn||'', c.strn||'', c.secpRegNo||'', T.entityLabel(c.entity), T.MONTHS[c.fye??5], c.manager||'', c.partner||'', c.contactName||'', c.contactEmail||'', c.address||''])
      };
    }
    if (tab === 'eng-register') {
      return {
        title: 'Engagement Register',
        headers: ['Code','Client','Service Type','Title','Manager','Deadline','Billing Type','Fee','Status','Progress %'],
        rows: db.engagements.map(e => [e.code, clientName(e.clientId), e.serviceType, e.title, e.manager||'', fmtDate(e.deadline), e.billingType, num(e.feeAmount), e.status, e.progressPct||0])
      };
    }
    if (tab === 'compliance-status') {
      return {
        title: 'Compliance Status Report',
        headers: ['Client','Entity','Period End','Done','Total','Completion %','Overdue','Awaiting Client','Next Due Task'],
        rows: db.clients.map(c => {
          const s = summarizeClient(c);
          return [c.name, T.entityLabel(c.entity), fmtDate(c.periodEnd), s.done, s.total, s.pct, s.overdue, s.awaitCount, s.nextTask ? `${s.nextTask.item.label} (${s.nextTask.badge.text})` : 'Up to date'];
        })
      };
    }
    if (tab === 'task-perf') {
      return {
        title: 'Task Performance Report',
        headers: ['Task','Client','Employee','Priority','Due Date','Status','Completion %','Hours Logged'],
        rows: db.tasks.map(t => [t.title, clientName(t.clientId), userName(t.assignedTo), t.priority, fmtDate(t.dueDate), t.status, t.completionPct||0, (t.workLogs||[]).reduce((a,b)=>a+num(b.hours),0)])
      };
    }
    if (tab === 'inv-register') {
      return {
        title: 'Invoice Register',
        headers: ['Invoice #','Client','Date','Due Date','Status','Currency','Gross','Discount','Tax','Total','Settled','Balance'],
        rows: db.invoices.map(i => {
          const t = invoiceTotals(i);
          return [i.number, clientName(i.clientId), fmtDate(i.date), fmtDate(i.dueDate), t.state, i.currency, t.gross, t.discount, t.tax, t.total, t.settled, t.balance];
        })
      };
    }
    if (tab === 'rec-register') {
      return {
        title: 'Receipt Register',
        headers: ['Receipt #','Client','Against Invoice','Date','Currency','Amount Received','WHT','Total Settled','Mode','Reference'],
        rows: db.receipts.map(r => {
          const inv = db.invoices.find(i => i.id === r.invoiceId);
          return [r.number, clientName(r.clientId), inv ? inv.number : 'Advance / On Account', fmtDate(r.date), r.currency, num(r.amount), num(r.wht), num(r.amount)+num(r.wht), r.mode, r.reference||''];
        })
      };
    }
    if (tab === 'outstanding') {
      const open = validInvs.map(i => ({ i, t: invoiceTotals(i) })).filter(x => x.t.balance > 0.005);
      return {
        title: `Outstanding Receivables & Aging (${cur})`,
        headers: ['Invoice #','Client','Invoice Date','Due Date','Days Overdue','Aging Bucket','Total','Settled','Balance'],
        rows: open.map(({ i, t }) => {
          const bucket = t.daysOverdue <= 0 ? 'Current' : (t.daysOverdue <= 30 ? '1-30 days' : (t.daysOverdue <= 60 ? '31-60 days' : (t.daysOverdue <= 90 ? '61-90 days' : 'Over 90 days')));
          return [i.number, clientName(i.clientId), fmtDate(i.date), fmtDate(i.dueDate), t.daysOverdue, bucket, t.total, t.settled, t.balance];
        })
      };
    }
    if (tab === 'client-stmt') {
      const cid = state.ui.repClientId || (db.clients[0] ? db.clients[0].id : '');
      const entries = [];
      for (const inv of validInvs.filter(i => i.clientId === cid)) entries.push({ date: inv.date, ref: inv.number, desc: 'Invoice issued', dr: invoiceTotals(inv).total, cr: 0 });
      for (const r of db.receipts.filter(x => x.clientId === cid)) entries.push({ date: r.date, ref: r.number, desc: `Receipt (${r.mode})`, dr: 0, cr: num(r.amount) + num(r.wht) });
      entries.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      let bal = 0;
      return {
        title: `Client Statement — ${clientName(cid)}`,
        headers: ['Date','Reference','Description','Debit','Credit','Running Balance'],
        rows: entries.map(e => { bal += e.dr - e.cr; return [fmtDate(e.date), e.ref, e.desc, e.dr, e.cr, bal]; })
      };
    }
    if (tab === 'revenue') {
      return {
        title: `Revenue Analysis (${cur})`,
        headers: ['Client','Invoices Count','Total Invoiced','Cash Received','WHT Deducted','Outstanding Balance'],
        rows: db.clients.map(c => {
          const invs = validInvs.filter(i => i.clientId === c.id);
          const recs = db.receipts.filter(r => r.clientId === c.id);
          const invSum = invs.reduce((s, i) => s + invoiceTotals(i).total, 0);
          const recSum = recs.reduce((s, r) => s + num(r.amount), 0);
          const whtSum = recs.reduce((s, r) => s + num(r.wht), 0);
          const balSum = invs.reduce((s, i) => s + invoiceTotals(i).balance, 0);
          return [c.name, invs.length, invSum, recSum, whtSum, balSum];
        })
      };
    }
    // Employee Performance
    return {
      title: 'Employee Performance Report',
      headers: ['Employee','Role','Tasks Assigned','Approved','Pending Review','Overdue','Avg Completion %','Total Hours Logged'],
      rows: db.users.map(u => {
        const ts = db.tasks.filter(t => t.assignedTo === u.id);
        const app = ts.filter(t => t.status === 'Approved').length;
        const rev = ts.filter(t => t.status === 'Pending Review').length;
        const ov = ts.filter(t => t.status !== 'Approved' && t.dueDate && diffDays(today, parseISO(t.dueDate)) > 0).length;
        const avg = ts.length ? Math.round(ts.reduce((s, t) => s + num(t.completionPct), 0) / ts.length) : 0;
        const hrs = ts.reduce((s, t) => s + (t.workLogs || []).reduce((a, b) => a + num(b.hours), 0), 0);
        return [u.fullName, u.role, ts.length, app, rev, ov, avg, hrs];
      })
    };
  }

  function renderReports() {
    const rep = getReportData();
    const isStmt = state.ui.repTab === 'client-stmt';
    const cid = state.ui.repClientId || (state.db.clients[0] ? state.db.clients[0].id : '');

    document.getElementById('reports').innerHTML = `
      <div class="panel-head">
        <div><h2>Reports</h2><div class="sub">10 practice management &amp; financial reports — export to Excel, CSV, or PDF.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small primary" data-act="rep-xlsx">Download Excel</button>
          <button type="button" class="btn small" data-act="rep-csv">Download CSV</button>
          <button type="button" class="btn small" data-act="rep-pdf">Print / PDF</button>
        </div>
      </div>
      <div class="body">
        <div class="filters">
          ${REPORT_TABS.map(([k, lbl]) => `<button type="button" class="chip" data-act="rep-tab" data-arg="${k}" aria-pressed="${state.ui.repTab === k}">${esc(lbl)}</button>`).join('')}
        </div>
        ${isStmt ? `<div class="fld" style="max-width:300px"><label>Select client</label><select id="repClientSel">
          ${state.db.clients.map(c => `<option value="${esc(c.id)}"${cid === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select></div>` : ''}
        <h3 style="font-size:15px">${esc(rep.title)}</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr>${rep.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rep.rows.length ? rep.rows.map(r => `<tr>${r.map(v => typeof v === 'number' ? `<td class="n">${Number.isInteger(v) ? v : fmtNum(v)}</td>` : `<td>${esc(v)}</td>`).join('')}</tr>`).join('')
              : `<tr><td colspan="${rep.headers.length}" class="empty">No records for this report.</td></tr>`}
          </tbody>
        </table></div>
      </div>`;
  }

  function printReportPdf() {
    const rep = getReportData();
    const s = state.db.settings;
    showModal(`
      <div role="dialog" aria-modal="true">
        <div class="inv-doc">
          <div class="row2">
            <div><h2>${esc(s.name)}</h2><div class="meta">${esc(s.address)}</div></div>
            <div style="text-align:right"><h2>${esc(rep.title)}</h2><div class="meta">Generated ${fmtDate(todayISO())}</div></div>
          </div>
          <div class="scroll" style="margin-top:14px"><table class="tbl">
            <thead><tr>${rep.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${rep.rows.map(r => `<tr>${r.map(v => typeof v === 'number' ? `<td class="n">${Number.isInteger(v) ? v : fmtNum(v)}</td>` : `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table></div>
        </div>
        <div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button>
          <button type="button" class="btn" data-act="modal-close">Close</button>
        </div>
      </div>`);
    setTimeout(() => window.print(), 180);
  }

  // =========================================================================
  // 5. LIVE ALERTS ENGINE
  // =========================================================================
  function computeAlerts() {
    const alerts = [];
    const today = parseISO(todayISO());

    if (can('invoices')) {
      for (const inv of state.db.invoices) {
        const t = invoiceTotals(inv);
        if (t.state === 'overdue') {
          alerts.push({ sev:'s1', cat:'invoice', pill:'Act now', pillCls:'crit', title:`${inv.number} (${clientName(inv.clientId)}): Overdue ${t.daysOverdue} d`, sub:`Balance ${inv.currency} ${fmtNum(t.balance)} · Due ${fmtDate(inv.dueDate)}`, go:{ tab:'inv', id:inv.id } });
        }
      }
    }
    for (const c of state.db.clients) {
      const s = summarizeClient(c);
      if (s.overdue > 0) {
        alerts.push({ sev:'s1', cat:'compliance', pill:'Act now', pillCls:'crit', title:`${c.name}: ${s.overdue} overdue compliance task${s.overdue === 1 ? '' : 's'}`, sub: s.nextTask ? `Next: ${s.nextTask.item.label} (${s.nextTask.badge.text})` : '', go:{ tab:'check', id:c.id } });
      }
      const extras = (c.extras || []).filter(e => e.name && num(e.fee) > 0);
      if (extras.length && can('invoices')) {
        const yr = String(new Date().getFullYear());
        if (!state.db.invoices.some(i => i.clientId === c.id && i.status !== 'cancelled' && (i.date || '').startsWith(yr))) {
          alerts.push({ sev:'s2', cat:'billing', pill:'Not invoiced', pillCls:'warn', title:`${c.name}: Standing fees not yet invoiced`, sub:`${extras.length} standing fee service(s) configured`, go:{ tab:'check', id:c.id } });
        }
      }
    }
    for (const t of state.db.tasks) {
      if (t.status !== 'Approved' && t.dueDate && diffDays(today, parseISO(t.dueDate)) > 0) {
        alerts.push({ sev:'s1', cat:'task', pill:'Task overdue', pillCls:'crit', title:`Task overdue: ${t.title}`, sub:`${clientName(t.clientId)} · Assigned to ${userName(t.assignedTo)} · Due ${fmtDate(t.dueDate)}`, go:{ tab:'task', id:t.id } });
      } else if (t.status === 'Pending Review' && can('tasks:approve')) {
        alerts.push({ sev:'s2', cat:'task', pill:'Needs review', pillCls:'warn', title:`Pending approval: ${t.title}`, sub:`Submitted by ${userName(t.assignedTo)} (${clientName(t.clientId)})`, go:{ tab:'task', id:t.id } });
      }
    }
    if (can('receipts')) {
      for (const r of state.db.receipts) {
        if (!r.invoiceId) alerts.push({ sev:'s3', cat:'receipt', pill:'Advance', pillCls:'info', title:`${r.number} (${clientName(r.clientId)}): Unlinked advance receipt`, sub:`${r.currency} ${fmtNum(num(r.amount)+num(r.wht))} received ${fmtDate(r.date)}`, go:{ tab:'rec', id:r.id } });
      }
    }
    if (window.TFCO_ENH && window.TFCO_ENH.appendEnhancementAlerts) {
      window.TFCO_ENH.appendEnhancementAlerts(alerts);
    }
    const ord = { s1: 0, s2: 1, s3: 2 };
    alerts.sort((a, b) => ord[a.sev] - ord[b.sev]);
    state.ui.cachedAlerts = alerts;
    return alerts;
  }

  function renderAlerts() {
    const all = computeAlerts();
    const list = state.ui.alrFilter === 'all' ? all : all.filter(a => a.cat === state.ui.alrFilter);
    document.getElementById('alerts').innerHTML = `
      <div class="panel-head">
        <div><h2>Alerts</h2><div class="sub">Recalculated from your records each time the page opens or data changes.</div></div>
        <div class="filters">
          ${[['all','All'],['invoice','Invoices'],['compliance','Compliance'],['task','Tasks'],['billing','Billing'],['receipt','Receipts']]
            .map(([k, l]) => `<button type="button" class="chip" data-act="alr-filter" data-arg="${k}" aria-pressed="${state.ui.alrFilter === k}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="body"><div class="stack">
        ${list.length ? list.map(a => `
          <button type="button" class="alert ${a.sev}" data-act="alr-go" data-arg="${all.indexOf(a)}">
            <i></i><span><b>${esc(a.title)}</b><span class="meta">${esc(a.sub)}</span></span><span class="pill ${a.pillCls}">${esc(a.pill)}</span>
          </button>`).join('') : '<div class="empty">No alerts in this category.</div>'}
      </div></div>`;
  }

  // =========================================================================
  // 6. USER MANAGEMENT (6 ROLES) & AUDIT LOGS
  // =========================================================================
  function renderUsersAndLogs() {
    const users = state.db.users || [];
    const logs = (state.db.auditLogs || []).filter(l => {
      const q = state.ui.logFilter.trim().toLowerCase();
      return !q || `${l.userName} ${l.action} ${l.entity} ${l.details}`.toLowerCase().includes(q);
    });
    const ud = state.ui.userDraft || { id: '', username: '', fullName: '', email: '', role: 'Associate', password: '', active: true };

    document.getElementById('usersPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Users, Role Permissions &amp; Audit Logs</h2><div class="sub">Manage 15–20+ staff logins with 6-role RBAC and immutable server-side audit trails.</div></div>
      </div>
      <div class="body">
        ${can('users:manage') ? `<fieldset>
          <legend>${ud.id ? `Edit user: ${esc(ud.username)}` : 'Add / Edit Employee Account (Administrator Only)'}</legend>
          <div class="grid">
            <div class="fld"><label>Username</label><input type="text" data-u="username" value="${esc(ud.username)}"${ud.id ? ' disabled' : ''}></div>
            <div class="fld"><label>Full name</label><input type="text" data-u="fullName" value="${esc(ud.fullName)}"></div>
            <div class="fld"><label>Email</label><input type="email" data-u="email" value="${esc(ud.email || '')}"></div>
            <div class="fld"><label>Role</label><select data-u="role">${T.ROLES.map(r => `<option${ud.role === r ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
            <div class="fld"><label>${ud.id ? 'Reset password (optional)' : 'Password'}</label><input type="password" data-u="password" value="${esc(ud.password || '')}" placeholder="${ud.id ? 'Leave blank to keep' : 'Set password'}"></div>
            <div class="fld"><label>Status</label><select data-u="active"><option value="true"${ud.active !== false ? ' selected' : ''}>Active</option><option value="false"${ud.active === false ? ' selected' : ''}>Inactive</option></select></div>
          </div>
          <div style="margin-top:10px;display:flex;gap:8px">
            <button type="button" class="btn primary small" data-act="user-save">${ud.id ? 'Update user' : 'Create user'}</button>
            ${ud.id ? `<button type="button" class="btn small" data-act="user-reset">New user</button>` : ''}
          </div>
        </fieldset>` : '<div class="banner">User creation, role changes, deactivation, and password resets are reserved for the Administrator.</div>'}

        <fieldset>
          <legend>Staff Directory (${users.filter(u => u.active !== false).length} active CRM logins / ${users.length} total records)</legend>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Staff ID</th><th>Username</th><th>Full Name</th><th>Designation</th><th>CRM Role</th><th>Mobile</th><th>Email</th><th>Joining</th><th>Completion</th><th>Status</th><th></th></tr></thead>
            <tbody>${users.map(u => `<tr>
              <td class="mono">${esc(u.staffId || '')}</td>
              <td class="mono">${esc(u.username)}</td><td><b>${esc(u.fullName)}</b></td>
              <td>${esc(u.designation || '')}</td>
              <td><span class="pill info">${esc(u.role)}</span></td>
              <td class="mono">${esc(u.mobile || '')}</td>
              <td>${esc(u.email || '')}</td>
              <td>${fmtDate(u.joiningDate) || ''}</td>
              <td>${fmtDate(u.completionDate) || ''}</td>
              <td><span class="pill ${u.active !== false ? 'good' : 'mute'}">${esc(u.employmentStatus || (u.active !== false ? 'Active' : 'Inactive'))}</span></td>
              <td><button type="button" class="btn small" data-act="user-edit" data-arg="${esc(u.id)}">Edit</button></td>
            </tr>`).join('')}</tbody>
          </table></div>
        </fieldset>

        <fieldset>
          <legend>Audit Logs (latest ${logs.length})</legend>
          <div class="row2" style="margin-bottom:8px">
            <input type="search" id="logSearch" placeholder="Filter audit logs..." value="${esc(state.ui.logFilter)}" style="max-width:300px">
            <button type="button" class="btn small" data-act="dl-audit-csv">Export Audit Log (CSV)</button>
          </div>
          <div class="scroll" style="max-height:300px"><table class="tbl">
            <thead><tr><th>Timestamp (UTC)</th><th>User</th><th>Role</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>${logs.slice(0, 100).map(l => `<tr>
              <td class="mono">${esc((l.timestamp || '').replace('T', ' ').slice(0, 19))}</td>
              <td>${esc(l.userName)}</td><td>${esc(l.userRole)}</td>
              <td class="mono">${esc(l.action)}</td><td>${esc(l.entity)}</td><td>${esc(l.details)}</td>
            </tr>`).join('')}</tbody>
          </table></div>
        </fieldset>
      </div>`;
  }

  // =========================================================================
  // 7. SETTINGS, LOGO, PAKISTANI TAX RULES, COMPLIANCE RULES & BACKUP
  // =========================================================================
  function renderSettings() {
    if (!state.ui.setDraft) state.ui.setDraft = clone(state.db.settings);
    const s = state.ui.setDraft;
    const acctsHtml = (s.accounts || []).map((a, i) => `
      <div class="acct"><div class="grid">
        <div class="fld"><label>Label</label><input type="text" data-sa="${i}.label" value="${esc(a.label)}"></div>
        <div class="fld"><label>Bank</label><input type="text" data-sa="${i}.bank" value="${esc(a.bank)}"></div>
        <div class="fld"><label>Account title</label><input type="text" data-sa="${i}.title" value="${esc(a.title)}"></div>
        <div class="fld"><label>Account number</label><input type="text" data-sa="${i}.number" value="${esc(a.number)}"></div>
        <div class="fld"><label>IBAN</label><input type="text" data-sa="${i}.iban" value="${esc(a.iban)}"></div>
        <div class="fld"><label>Raast ID (for Payment QR)</label><input type="text" data-sa="${i}.raastId" value="${esc(a.raastId || '')}"></div>
        <div class="fld"><label>Branch</label><input type="text" data-sa="${i}.branch" value="${esc(a.branch)}"></div>
      </div><div style="margin-top:8px"><button type="button" class="btn small danger" data-act="set-delacct" data-arg="${i}">Remove account</button></div></div>`).join('');

    const taxHtml = (s.taxRules || []).map((r, i) => `
      <div class="exrow">
        <input type="text" data-stax="${i}.name" value="${esc(r.name)}" placeholder="Tax rule name">
        <input type="text" data-stax="${i}.authority" value="${esc(r.authority || '')}" placeholder="Authority (FBR/PRA/SRB)">
        <input type="number" min="0" step="any" data-stax="${i}.rate" value="${esc(r.rate)}" placeholder="Rate %">
        <button type="button" class="btn small danger" data-act="set-deltax" data-arg="${i}">×</button>
      </div>`).join('');

    const crHtml = (s.complianceRules || []).map((r, i) => `
      <div class="exrow">
        <input type="text" data-scr="${i}.label" value="${esc(r.label)}" placeholder="Compliance rule">
        <input type="text" data-scr="${i}.code" value="${esc(r.code)}" placeholder="Rule code">
        <input type="number" data-scr="${i}.${r.ruleType === 'monthly_day' || r.ruleType === 'fixed_month_day' ? 'fixedDay' : 'offsetDays'}" value="${esc(r.ruleType === 'monthly_day' || r.ruleType === 'fixed_month_day' ? r.fixedDay : r.offsetDays)}" title="Day or Offset Days">
        <button type="button" class="btn small danger" data-act="set-delcr" data-arg="${i}">×</button>
      </div>`).join('');

    document.getElementById('settings').innerHTML = `
      <div class="panel-head"><div><h2>Settings &amp; Data</h2><div class="sub">Firm logo, Pakistani tax rules, compliance deadlines, bank accounts &amp; database backups.</div></div></div>
      <div class="body">
        <fieldset>
          <legend>Firm details &amp; logo (printed on invoices &amp; vouchers)</legend>
          <div class="grid">
            <div class="fld"><label>Firm name</label><input type="text" data-s="name" value="${esc(s.name)}"></div>
            <div class="fld"><label>Address</label><input type="text" data-s="address" value="${esc(s.address)}"></div>
            <div class="fld"><label>NTN</label><input type="text" data-s="ntn" value="${esc(s.ntn)}"></div>
            <div class="fld"><label>STRN (Sales Tax Reg No.)</label><input type="text" data-s="strn" value="${esc(s.strn || '')}"></div>
            <div class="fld"><label>Email</label><input type="email" data-s="email" value="${esc(s.email)}"></div>
            <div class="fld"><label>Phone</label><input type="tel" data-s="phone" value="${esc(s.phone)}"></div>
            <div class="fld"><label>Reporting currency</label><select data-s="currency">${T.CURRENCIES.map(c => `<option${s.currency === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
            <div class="fld"><label>Invoice prefix</label><input type="text" data-s="invPrefix" value="${esc(s.invPrefix)}"></div>
            <div class="fld"><label>Receipt prefix</label><input type="text" data-s="rctPrefix" value="${esc(s.rctPrefix)}"></div>
            <div class="fld"><label>Default credit days</label><input type="number" data-s="terms" value="${esc(s.terms)}"></div>
            <div class="fld"><label>Firm Logo (PNG / JPG / SVG)</label><input type="file" id="logoUpload" accept="image/*"></div>
            <div class="fld" style="grid-column:1/-1"><label>Invoice footer</label><input type="text" data-s="footer" value="${esc(s.footer)}"></div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Configurable Pakistani Tax Rules (FBR / PRA / SRB / KPRA)</legend>
          ${taxHtml}
          <button type="button" class="btn small" data-act="set-addtax">Add tax rule</button>
        </fieldset>

        <fieldset>
          <legend>Configurable Compliance Deadline Rules (Day of month / Offset days)</legend>
          ${crHtml}
          <button type="button" class="btn small" data-act="set-addcr">Add compliance rule</button>
        </fieldset>

        <fieldset>
          <legend>Bank accounts for receiving payments</legend>
          ${acctsHtml}
          <button type="button" class="btn small" data-act="set-addacct">Add bank account</button>
        </fieldset>

        <div><button type="button" class="btn primary" data-act="set-save">Save settings</button></div>

        <fieldset>
          <legend>Your database</legend>
          <div class="meta" style="margin-bottom:10px">${state.db.clients.length} clients · ${state.db.engagements.length} engagements · ${state.db.tasks.length} tasks · ${state.db.invoices.length} invoices · ${state.db.receipts.length} receipts</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <button type="button" class="btn primary" data-act="dl-xlsx">Download full database (Excel)</button>
            <button type="button" class="btn" data-act="dl-json">Download backup (JSON)</button>
            <button type="button" class="btn" data-act="dl-cli-tpl">Client Import Template</button>
          </div>
        </fieldset>

        <fieldset>
          <legend>Restore from a backup</legend>
          <div class="fld"><label for="restoreFile">Choose a JSON backup downloaded from this system</label><input id="restoreFile" type="file" accept=".json,application/json"></div>
          <div id="restoreMsg" class="meta" style="margin-top:8px"></div>
        </fieldset>
      </div>`;
  }

  function renderTab(tab) {
    if (tab === 'dash') {
      if (window.TFCO_ENH && window.TFCO_ENH.renderIntegratedDashboard) window.TFCO_ENH.renderIntegratedDashboard();
      else renderDashboard();
    }
    if (tab === 'eng') renderEngagements();
    if (tab === 'task') renderTasks();
    if (tab === 'rep') {
      if (window.TFCO_ENH && window.TFCO_ENH.renderAllReports) window.TFCO_ENH.renderAllReports(getReportData, REPORT_TABS);
      else renderReports();
    }
    if (tab === 'alr') renderAlerts();
    if (tab === 'users') renderUsersAndLogs();
    if (tab === 'set') { state.ui.setDraft = clone(state.db.settings); renderSettings(); }
  }

  // =========================================================================
  // 8. GLOBAL EVENT DELEGATION (UNIFIED FOR ALL MODULES)
  // =========================================================================
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button, tr.click, #modal');
    if (!el) return;
    if (el.id === 'modal' && e.target === el) { closeModal(); return; }

    // Client card
    const cidCard = e.target.closest('.card[data-cid]');
    if (cidCard) {
      const found = state.db.clients.find(c => c.id === cidCard.dataset.cid);
      if (found) { state.ui.selectedClientId = found.id; state.ui.clientDraft = clone(found); state.ui.clientDirty = false; state.ui.openNotes = {}; T.renderClientList(); T.renderClientPanel(); }
      return;
    }
    if (el.matches('#filters .chip')) {
      state.ui.clientFilter = el.dataset.filter;
      document.querySelectorAll('#filters .chip').forEach(c => c.setAttribute('aria-pressed', c === el ? 'true' : 'false'));
      T.renderClientList(); return;
    }
    if (el.id === 'newBtn') { state.ui.selectedClientId = null; state.ui.clientDraft = T.newClientDraft(); state.ui.clientDirty = false; T.renderChecklists(); return; }
    if (el.id === 'clear') { state.ui.clientDraft = T.newClientDraft(); state.ui.clientDirty = false; T.renderClientPanel(); return; }
    if (el.id === 'saveBtn') { await T.saveClient(); return; }
    if (el.id === 'roll') {
      const pe = parseISO(state.ui.clientDraft.periodEnd);
      if (pe) state.ui.clientDraft.periodEnd = toISO(new Date(pe.getFullYear() + 1, pe.getMonth(), pe.getDate()));
      state.ui.clientDraft.agm = ''; state.ui.clientDraft.tasks = {}; state.ui.clientDirty = true;
      T.renderClientPanel(); showToast('Rolled forward to next period. Click Update to save.'); return;
    }
    if (el.dataset.tick) {
      const id = el.dataset.tick;
      const cur = (state.ui.clientDraft.tasks[id] && state.ui.clientDraft.tasks[id].status) || 'todo';
      state.ui.clientDraft.tasks[id] = Object.assign({}, state.ui.clientDraft.tasks[id], { status: cur === 'done' ? 'todo' : 'done' });
      state.ui.clientDirty = true; T.renderChecklistBody(); T.renderClientActions(); return;
    }
    if (el.dataset.note) { state.ui.openNotes[el.dataset.note] = true; T.renderChecklistBody(); return; }
    if (el.dataset.exadd) { state.ui.clientDraft.extras = state.ui.clientDraft.extras || []; state.ui.clientDraft.extras.push({ name:'', fee:'', freq:'Annual' }); state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (el.dataset.exdel !== undefined) { state.ui.clientDraft.extras.splice(Number(el.dataset.exdel), 1); state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (el.dataset.creqadd) { state.ui.clientDraft.customReqs = state.ui.clientDraft.customReqs || []; state.ui.clientDraft.customReqs.push({ id: uid('creq'), label:'', authority:'', dueDate:'' }); state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (el.dataset.creqdel !== undefined) { state.ui.clientDraft.customReqs.splice(Number(el.dataset.creqdel), 1); state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (el.dataset.ildel !== undefined) {
      state.ui.invDraft.lines.splice(Number(el.dataset.ildel), 1);
      if (!state.ui.invDraft.lines.length) state.ui.invDraft.lines.push({ desc:'', qty:1, rate:0 });
      state.ui.invDirty = true; T.renderInvoicePanel(); return;
    }
    if (el.dataset.eddel !== undefined) { state.ui.engDraft.deliverables.splice(Number(el.dataset.eddel), 1); state.ui.engDirty = true; renderEngPanel(); return; }

    const act = el.dataset.act, arg = el.dataset.arg;
    if (!act) return;

    switch (act) {
      case 'logout': T.logout(); break;
      case 'go': T.switchTab(arg); break;
      case 'cli-import-modal': T.openClientImportModal(); break;
      case 'dl-cli-tpl': T.downloadClientTemplate(); break;
      case 'cli-import-commit': await T.commitClientImport(); break;
      case 'stmt-open': T.openClientStatement(arg); break;
      case 'client-del':
        if (!confirm(`Delete client "${state.ui.clientDraft.name}"?`)) return;
        state.db.clients = state.db.clients.filter(x => x.id !== arg);
        state.ui.selectedClientId = null; state.ui.clientDraft = T.newClientDraft();
        await saveDb('CLIENT_DELETED', 'client', arg, 'Deleted client');
        T.renderHeader(); T.renderChecklists(); showToast('Client deleted.'); break;
      case 'inv-for-client':
        state.ui.selectedInvId = null; state.ui.invDraft = T.newInvoiceDraft({ clientId: arg }); state.ui.invDirty = true; T.switchTab('inv'); break;
      case 'eng-new': state.ui.selectedEngId = null; state.ui.engDraft = newEngDraft(); state.ui.engDirty = true; renderEngagements(); break;
      case 'eng-filter':
        state.ui.engFilter = arg;
        document.querySelectorAll('#efilters .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.arg === arg ? 'true' : 'false'));
        renderEngList(); break;
      case 'eng-open':
      case 'eng-jump': {
        const f = state.db.engagements.find(x => x.id === arg);
        if (f) { state.ui.selectedEngId = f.id; state.ui.engDraft = clone(f); state.ui.engDirty = false; if (act === 'eng-jump') T.switchTab('eng'); else renderEngagements(); }
        break;
      }
      case 'eng-add-deliv': state.ui.engDraft.deliverables.push({ title:'', done:false }); state.ui.engDirty = true; renderEngPanel(); break;
      case 'eng-save': await saveEngagement(); break;
      case 'eng-del':
        if (!confirm(`Delete engagement ${state.ui.engDraft.code}?`)) return;
        state.db.engagements = state.db.engagements.filter(x => x.id !== state.ui.engDraft.id);
        state.ui.selectedEngId = null; state.ui.engDraft = null;
        await saveDb('ENGAGEMENT_DELETED', 'engagement', arg || '', 'Deleted engagement');
        T.renderHeader(); renderEngagements(); showToast('Engagement deleted.'); break;
      case 'eng-invoice': {
        const eng = state.db.engagements.find(x => x.id === arg);
        if (!eng) break;
        state.ui.selectedInvId = null;
        state.ui.invDraft = T.newInvoiceDraft({
          clientId: eng.clientId, engagementId: eng.id,
          recurringFreq: eng.billingType === 'Monthly Retainer' ? 'Monthly' : (eng.billingType === 'Quarterly' ? 'Quarterly' : (eng.billingType === 'Annual' ? 'Annual' : 'None')),
          lines: [{ desc: `${eng.serviceType} — ${eng.title}`, qty: 1, rate: num(eng.feeAmount) }]
        });
        state.ui.invDirty = true; T.switchTab('inv'); break;
      }
      case 'task-new': state.ui.selectedTaskId = null; state.ui.taskDraft = newTaskDraft(); state.ui.taskDirty = true; renderTasks(); break;
      case 'task-filter':
        state.ui.taskFilter = arg;
        document.querySelectorAll('#tfilters .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.arg === arg ? 'true' : 'false'));
        renderTaskList(); break;
      case 'task-open': {
        const f = state.db.tasks.find(x => x.id === arg);
        if (f) { state.ui.selectedTaskId = f.id; state.ui.taskDraft = clone(f); state.ui.taskDirty = false; renderTasks(); }
        break;
      }
      case 'task-save': await saveTask(); break;
      case 'task-del':
        if (!confirm('Delete this task?')) return;
        state.db.tasks = state.db.tasks.filter(x => x.id !== state.ui.taskDraft.id);
        state.ui.selectedTaskId = null; state.ui.taskDraft = null;
        await saveDb('TASK_DELETED', 'task', '', 'Deleted task'); T.renderHeader(); renderTasks(); break;
      case 'task-add-log': {
        const dt = document.getElementById('wlDate').value || todayISO();
        const hrs = num(document.getElementById('wlHrs').value);
        const note = document.getElementById('wlNote').value.trim();
        if (!note || hrs <= 0) { showToast('Enter hours and work note.'); break; }
        state.ui.taskDraft.workLogs = state.ui.taskDraft.workLogs || [];
        state.ui.taskDraft.workLogs.unshift({ date: dt, hours: hrs, note, user: state.user ? state.user.fullName : '' });
        if (state.ui.taskDraft.status === 'Not Started') state.ui.taskDraft.status = 'In Progress';
        await saveTask('TASK_WORK_LOGGED'); break;
      }
      case 'task-submit-review':
        state.ui.taskDraft.status = 'Pending Review'; await saveTask('TASK_SUBMITTED_REVIEW'); break;
      case 'task-approve':
        state.ui.taskDraft.status = 'Approved'; state.ui.taskDraft.completionPct = 100;
        state.ui.taskDraft.reviewerId = state.user.id; state.ui.taskDraft.reviewedAt = new Date().toISOString();
        await saveTask('TASK_APPROVED'); break;
      case 'task-revise':
        state.ui.taskDraft.status = 'Revision Requested';
        state.ui.taskDraft.reviewerId = state.user.id; state.ui.taskDraft.reviewedAt = new Date().toISOString();
        await saveTask('TASK_REVISION_REQUESTED'); break;
      case 'inv-new': state.ui.selectedInvId = null; state.ui.invDraft = T.newInvoiceDraft(); state.ui.invDirty = true; T.renderInvoices(); break;
      case 'inv-run-recurring': await T.generateDueRecurringInvoices(); break;
      case 'inv-filter':
        state.ui.invFilter = arg;
        document.querySelectorAll('#ifilters .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.arg === arg ? 'true' : 'false'));
        T.renderInvoiceList(); break;
      case 'inv-open': {
        const f = state.db.invoices.find(i => i.id === arg);
        if (f) { state.ui.selectedInvId = f.id; state.ui.invDraft = clone(f); state.ui.invDirty = false; T.renderInvoices(); }
        break;
      }
      case 'inv-addline': state.ui.invDraft.lines.push({ desc:'', qty:1, rate:0 }); state.ui.invDirty = true; T.renderInvoicePanel(); break;
      case 'inv-standing': {
        const c = state.db.clients.find(x => x.id === state.ui.invDraft.clientId);
        const ex = (c && c.extras || []).filter(x => x.name);
        if (!ex.length) { showToast('No standing fees on this client.'); break; }
        state.ui.invDraft.lines = state.ui.invDraft.lines.filter(l => l.desc || num(l.rate) > 0);
        for (const x of ex) state.ui.invDraft.lines.push({ desc: x.name, qty: 1, rate: num(x.fee) });
        state.ui.invDirty = true; T.renderInvoicePanel(); break;
      }
      case 'inv-save': await T.saveInvoice(); break;
      case 'inv-cancel': if (confirm(`Cancel invoice ${state.ui.invDraft.number}?`)) { state.ui.invDraft.status = 'cancelled'; await T.saveInvoice(); } break;
      case 'inv-preview': T.openInvoicePreview(state.ui.invDraft, false); break;
      case 'inv-pdf': T.openInvoicePreview(state.ui.invDraft, true); break;
      case 'inv-rem-draft': T.openReminderModal(state.ui.invDraft); break;
      case 'inv-rem-log': state.ui.invDraft.reminders = state.ui.invDraft.reminders || []; state.ui.invDraft.reminders.push(todayISO()); await T.saveInvoice(); break;
      case 'inv-pay': {
        const t = invoiceTotals(state.ui.invDraft);
        state.ui.selectedRecId = null;
        state.ui.recDraft = T.newReceiptDraft({ clientId: state.ui.invDraft.clientId, invoiceId: state.ui.invDraft.id, amount: Number(t.balance.toFixed(2)), currency: state.ui.invDraft.currency });
        state.ui.recDirty = true; T.switchTab('rec'); break;
      }
      case 'copy-rem': navigator.clipboard.writeText(document.getElementById('remText').value).then(() => showToast('Reminder copied.')); break;
      case 'modal-print': window.print(); break;
      case 'modal-close': closeModal(); break;
      case 'rec-new': state.ui.selectedRecId = null; state.ui.recDraft = T.newReceiptDraft(); state.ui.recDirty = true; T.renderReceipts(); break;
      case 'rec-open': {
        const f = state.db.receipts.find(x => x.id === arg);
        if (f) { state.ui.selectedRecId = f.id; state.ui.recDraft = clone(f); state.ui.recDirty = false; T.renderReceipts(); }
        break;
      }
      case 'rec-save': await T.saveReceipt(); break;
      case 'rec-voucher': T.openReceiptVoucher(state.ui.recDraft); break;
      case 'rec-del':
        if (!confirm(`Delete receipt ${state.ui.recDraft.number}?`)) return;
        state.db.receipts = state.db.receipts.filter(x => x.id !== state.ui.recDraft.id);
        state.ui.selectedRecId = null; state.ui.recDraft = null;
        await saveDb('RECEIPT_DELETED', 'receipt', '', 'Deleted receipt'); T.renderHeader(); T.renderReceipts(); break;
      case 'rep-tab': state.ui.repTab = arg; renderReports(); break;
      case 'rep-csv': { const r = getReportData(); downloadFile(`${state.ui.repTab}-${todayISO()}.csv`, toCsv(r.headers, r.rows), 'text/csv;charset=utf-8'); showToast('Report CSV downloaded.'); break; }
      case 'rep-xlsx': { const r = getReportData(); exportExcelWorkbook(`${state.ui.repTab}-${todayISO()}.xls`, [{ name: r.title, headers: r.headers, rows: r.rows }]); showToast('Report Excel downloaded.'); break; }
      case 'rep-pdf': printReportPdf(); break;
      case 'alr-filter': state.ui.alrFilter = arg; renderAlerts(); break;
      case 'alr-go': {
        const a = state.ui.cachedAlerts[Number(arg)];
        if (!a || !a.go) break;
        if (a.go.tab === 'check') { const c = state.db.clients.find(x => x.id === a.go.id); if (c) { state.ui.selectedClientId = c.id; state.ui.clientDraft = clone(c); } T.switchTab('check'); }
        else if (a.go.tab === 'inv') { const i = state.db.invoices.find(x => x.id === a.go.id); if (i) { state.ui.selectedInvId = i.id; state.ui.invDraft = clone(i); } T.switchTab('inv'); }
        else if (a.go.tab === 'rec') { const r = state.db.receipts.find(x => x.id === a.go.id); if (r) { state.ui.selectedRecId = r.id; state.ui.recDraft = clone(r); } T.switchTab('rec'); }
        else if (a.go.tab === 'task') { const t = state.db.tasks.find(x => x.id === a.go.id); if (t) { state.ui.selectedTaskId = t.id; state.ui.taskDraft = clone(t); } T.switchTab('task'); }
        break;
      }
      case 'user-edit': { const u = state.db.users.find(x => x.id === arg); if (u) { state.ui.userDraft = Object.assign({ password:'' }, clone(u)); renderUsersAndLogs(); } break; }
      case 'user-reset': state.ui.userDraft = null; renderUsersAndLogs(); break;
      case 'user-save': {
        const ud = state.ui.userDraft || {};
        try {
          state.db.users = await api('/api/users', { method: 'POST', body: JSON.stringify(ud) });
          state.ui.userDraft = null;
          await T.loadDb();
          renderUsersAndLogs();
          showToast('User account saved.');
        } catch (err) { showToast(err.message); }
        break;
      }
      case 'dl-audit-csv':
        downloadFile(`audit-logs-${todayISO()}.csv`, toCsv(['Timestamp','User','Role','Action','Entity','EntityID','Details'], (state.db.auditLogs||[]).map(l => [l.timestamp,l.userName,l.userRole,l.action,l.entity,l.entityId,l.details])), 'text/csv;charset=utf-8');
        showToast('Audit log CSV downloaded.'); break;
      case 'set-addacct': state.ui.setDraft.accounts.push({ id: uid('acct'), label:'', bank:'', title:'', number:'', iban:'', raastId:'', branch:'' }); renderSettings(); break;
      case 'set-delacct': state.ui.setDraft.accounts.splice(Number(arg), 1); renderSettings(); break;
      case 'set-addtax': state.ui.setDraft.taxRules.push({ id: uid('tax'), name:'', authority:'', rate:0, notes:'', active:true }); renderSettings(); break;
      case 'set-deltax': state.ui.setDraft.taxRules.splice(Number(arg), 1); renderSettings(); break;
      case 'set-addcr': state.ui.setDraft.complianceRules.push({ id: uid('cr'), category:'Custom', code:'CUST', label:'', hint:'', ruleType:'offset_pe', offsetDays:30, fixedMonth:0, fixedDay:0, active:true }); renderSettings(); break;
      case 'set-delcr': state.ui.setDraft.complianceRules.splice(Number(arg), 1); renderSettings(); break;
      case 'set-save':
        state.db.settings = clone(state.ui.setDraft);
        await saveDb('SETTINGS_UPDATED', 'settings', 'firm', 'Updated firm settings, tax rules & compliance deadlines');
        T.renderHeader(); renderSettings(); showToast('Settings saved.'); break;
      case 'dl-xlsx': {
        const origTab = state.ui.repTab;
        const sheets = ['client-master','eng-register','compliance-status','task-perf','inv-register','rec-register'].map(k => { state.ui.repTab = k; const r = getReportData(); return { name: r.title, headers: r.headers, rows: r.rows }; });
        state.ui.repTab = origTab;
        exportExcelWorkbook(`TFCO-Database-${todayISO()}.xls`, sheets);
        showToast('Full Excel database downloaded.'); break;
      }
      case 'dl-json':
        downloadFile(`TFCO-Backup-${todayISO()}.json`, JSON.stringify(state.db, null, 2), 'application/json');
        showToast('JSON backup downloaded.'); break;
    }
  });

  // --- Input & Change Listeners ---
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'q') { state.ui.clientQuery = t.value; T.renderClientList(); return; }
    if (t.id === 'eq') { state.ui.engQuery = t.value; renderEngList(); return; }
    if (t.id === 'tq') { state.ui.taskQuery = t.value; renderTaskList(); return; }
    if (t.id === 'iq') { state.ui.invQuery = t.value; T.renderInvoiceList(); return; }
    if (t.id === 'rq') { state.ui.recQuery = t.value; T.renderReceiptList(); return; }
    if (t.id === 'logSearch') { state.ui.logFilter = t.value; renderUsersAndLogs(); return; }

    if (t.dataset.f && state.ui.clientDraft) {
      state.ui.clientDraft[t.dataset.f] = t.type === 'number' ? num(t.value) : t.value;
      state.ui.clientDirty = true; T.renderClientActions();
      if (['periodEnd','agm','noticeDate','dirChange','propName','propDeadline'].includes(t.dataset.f)) T.renderChecklistBody();
      return;
    }
    if (t.dataset.ex && state.ui.clientDraft) { const [i, k] = t.dataset.ex.split('.'); state.ui.clientDraft.extras[Number(i)][k] = k === 'fee' ? num(t.value) : t.value; state.ui.clientDirty = true; T.renderClientActions(); return; }
    if (t.dataset.creq && state.ui.clientDraft) { const [i, k] = t.dataset.creq.split('.'); state.ui.clientDraft.customReqs[Number(i)][k] = t.value; state.ui.clientDirty = true; T.renderChecklistBody(); T.renderClientActions(); return; }
    if (t.dataset.notetxt && state.ui.clientDraft) { const id = t.dataset.notetxt; state.ui.clientDraft.tasks[id] = Object.assign({ status:'todo' }, state.ui.clientDraft.tasks[id], { note: t.value }); state.ui.clientDirty = true; T.renderClientActions(); return; }

    if (t.dataset.e && state.ui.engDraft) { state.ui.engDraft[t.dataset.e] = t.type === 'number' ? num(t.value) : t.value; state.ui.engDirty = true; return; }
    if (t.dataset.edtxt !== undefined && state.ui.engDraft) { state.ui.engDraft.deliverables[Number(t.dataset.edtxt)].title = t.value; state.ui.engDirty = true; return; }
    if (t.dataset.t && state.ui.taskDraft) { state.ui.taskDraft[t.dataset.t] = t.type === 'number' ? num(t.value) : t.value; state.ui.taskDirty = true; return; }

    if (t.dataset.i && state.ui.invDraft) {
      const k = t.dataset.i;
      state.ui.invDraft[k] = t.type === 'number' ? num(t.value) : t.value;
      if (k === 'date' || k === 'creditDays') {
        const d = parseISO(state.ui.invDraft.date);
        if (d) { state.ui.invDraft.dueDate = toISO(addDays(d, num(state.ui.invDraft.creditDays))); const de = document.getElementById('i_due'); if (de) de.value = state.ui.invDraft.dueDate; }
      }
      state.ui.invDirty = true;
      if (['taxPct','currency','discountType','discountValue'].includes(k)) T.renderInvoicePanel();
      return;
    }
    if (t.dataset.il && state.ui.invDraft) {
      const [i, k] = t.dataset.il.split('.');
      state.ui.invDraft.lines[Number(i)][k] = k === 'desc' ? t.value : num(t.value);
      state.ui.invDirty = true;
      const tr = t.closest('tr');
      if (tr) { const l = state.ui.invDraft.lines[Number(i)]; const td = tr.querySelector('td.n'); if (td) td.textContent = fmtNum(num(l.qty) * num(l.rate)); }
      return;
    }
    if (t.dataset.r && state.ui.recDraft) { state.ui.recDraft[t.dataset.r] = t.type === 'number' ? (t.value === '' ? '' : num(t.value)) : t.value; state.ui.recDirty = true; return; }
    if (t.dataset.u) {
      if (!state.ui.userDraft) state.ui.userDraft = { id:'', username:'', fullName:'', email:'', role:'Associate', password:'', active:true };
      state.ui.userDraft[t.dataset.u] = t.dataset.u === 'active' ? (t.value === 'true') : t.value; return;
    }
    if (t.dataset.s && state.ui.setDraft) { state.ui.setDraft[t.dataset.s] = t.type === 'number' ? num(t.value) : t.value; return; }
    if (t.dataset.sa && state.ui.setDraft) { const [i, k] = t.dataset.sa.split('.'); state.ui.setDraft.accounts[Number(i)][k] = t.value; return; }
    if (t.dataset.stax && state.ui.setDraft) { const [i, k] = t.dataset.stax.split('.'); state.ui.setDraft.taxRules[Number(i)][k] = k === 'rate' ? num(t.value) : t.value; return; }
    if (t.dataset.scr && state.ui.setDraft) { const [i, k] = t.dataset.scr.split('.'); state.ui.setDraft.complianceRules[Number(i)][k] = (k === 'fixedDay' || k === 'offsetDays') ? num(t.value) : t.value; return; }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'cliImportFile' && t.files && t.files[0]) { await T.handleClientImportFile(t.files[0]); return; }
    if (t.dataset.impAct !== undefined) { state.ui.importRows[Number(t.dataset.impAct)].action = t.value; return; }
    if (t.id === 'repClientSel') { state.ui.repClientId = t.value; renderReports(); return; }
    if (t.id === 'logoUpload' && t.files && t.files[0]) {
      const reader = new FileReader();
      reader.onload = () => { state.ui.setDraft.logoDataUri = reader.result; showToast('Logo loaded. Click Save settings to apply.'); };
      reader.readAsDataURL(t.files[0]); return;
    }
    if (t.dataset.fye && state.ui.clientDraft) {
      const m = Number(t.value); state.ui.clientDraft.fye = m;
      const pe = parseISO(state.ui.clientDraft.periodEnd);
      state.ui.clientDraft.periodEnd = toISO(endOfMonth(pe ? pe.getFullYear() : new Date().getFullYear(), m));
      state.ui.clientDirty = true; T.renderClientPanel(); return;
    }
    if (t.id === 'f_entity' && state.ui.clientDraft) { state.ui.clientDraft.entity = t.value; state.ui.clientDirty = true; T.renderChecklistBody(); return; }
    if (t.dataset.svc && state.ui.clientDraft) { state.ui.clientDraft.services[t.dataset.svc] = t.checked; state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (t.dataset.c && state.ui.clientDraft) { state.ui.clientDraft[t.dataset.c] = t.checked; state.ui.clientDirty = true; T.renderClientPanel(); return; }
    if (t.dataset.st && state.ui.clientDraft) { state.ui.clientDraft.tasks[t.dataset.st] = Object.assign({}, state.ui.clientDraft.tasks[t.dataset.st], { status: t.value }); state.ui.clientDirty = true; T.renderChecklistBody(); T.renderClientActions(); return; }
    if (t.dataset.estaff && state.ui.engDraft) {
      const ids = new Set(state.ui.engDraft.staffIds || []);
      if (t.checked) ids.add(t.dataset.estaff); else ids.delete(t.dataset.estaff);
      state.ui.engDraft.staffIds = [...ids]; state.ui.engDirty = true; return;
    }
    if (t.dataset.edchk !== undefined && state.ui.engDraft) {
      state.ui.engDraft.deliverables[Number(t.dataset.edchk)].done = t.checked;
      const d = state.ui.engDraft.deliverables;
      state.ui.engDraft.progressPct = d.length ? Math.round((d.filter(x => x.done).length / d.length) * 100) : 0;
      state.ui.engDirty = true; renderEngPanel(); return;
    }
    if (t.dataset.t === 'clientId' && state.ui.taskDraft) { state.ui.taskDraft.clientId = t.value; state.ui.taskDraft.engagementId = ''; renderTaskPanel(); return; }
    if (t.id === 'i_taxrule' && state.ui.invDraft) {
      const rule = (state.db.settings.taxRules || []).find(r => r.id === t.value);
      if (rule) { state.ui.invDraft.taxRuleId = rule.id; state.ui.invDraft.taxLabel = rule.name; state.ui.invDraft.taxPct = num(rule.rate); }
      else { state.ui.invDraft.taxRuleId = ''; state.ui.invDraft.taxLabel = 'Sales Tax'; }
      state.ui.invDirty = true; T.renderInvoicePanel(); return;
    }
    if (t.id === 'i_client' && state.ui.invDraft) {
      const c = state.db.clients.find(x => x.id === t.value);
      if (c) { state.ui.invDraft.creditDays = num(c.creditDays ?? state.db.settings.terms); state.ui.invDraft.currency = c.currency || state.db.settings.currency; const d = parseISO(state.ui.invDraft.date); if (d) state.ui.invDraft.dueDate = toISO(addDays(d, state.ui.invDraft.creditDays)); T.renderInvoicePanel(); }
      return;
    }
    if (t.id === 'r_client' && state.ui.recDraft) { state.ui.recDraft.clientId = t.value; state.ui.recDraft.invoiceId = ''; T.renderReceiptPanel(); return; }
    if (t.id === 'restoreFile' && t.files && t.files[0]) {
      try {
        const parsed = JSON.parse(await t.files[0].text());
        await api('/api/restore', { method: 'POST', body: JSON.stringify(parsed) });
        await T.loadDb();
        T.renderHeader(); renderSettings();
        document.getElementById('restoreMsg').textContent = `Restored ${state.db.clients.length} clients & ${state.db.invoices.length} invoices.`;
        showToast('Backup restored successfully.');
      } catch (err) { showToast(`Restore failed: ${err.message}`); }
      t.value = '';
    }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.getElementById('modal').hidden) closeModal(); });

  // Kick off app
  T.init();

  return { renderTab, computeAlerts };
})();
