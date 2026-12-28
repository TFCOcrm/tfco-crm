/* TANVEER FAISAL & CO. — PMS v4 Modules (pms_v4.js)
 * Module 1: Hierarchical Task Dropdowns & Role Dashboards (Admin, P/D, HR-E, ACAT)
 * Module 2: Quotation Management (Templates, Versions, PDF/Excel, Convert to Engagement)
 * Module 3: Staff Master, Task-Based Time Entries (No Overlap) & Automated Monthly Timesheets
 * Module 4: Leave Applications & Partner/Executive Director Approval Workflow + Calendar/Timesheet Sync
 * Module 5: 14 Timesheet & Leave Reports (Excel, CSV, PDF)
 */
window.TFCO_V4 = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, clone, uid, num, fmtNum, toISO, todayISO, parseISO, addDays, diffDays, fmtDate,
          can, clientName, userName, showToast, showModal, closeModal, downloadFile, toCsv, exportExcelWorkbook,
          saveDb, nextNumber } = T;

  const vui = {
    staffTab: 'master', // master | entries | timesheet | leave | approvals
    tsMonth: todayISO().slice(0, 7),
    tsEmpId: '',
    quotFilter: 'all'
  };

  function userCat(u) {
    if (!u) return 'ACAT';
    if (u.empCategory) return u.empCategory;
    const s = String(u.staffId || '').toUpperCase();
    if (s.startsWith('ADMIN') || s.startsWith('SYS') || u.role === 'Administrator') return 'ADMIN';
    if (s.startsWith('P-') || /^P\d/.test(s) || u.role === 'Partner') return 'P';
    if (s.startsWith('D-') || /^D\d/.test(s) || u.role === 'Executive Director') return 'D';
    if (s.startsWith('E-') || /^E\d/.test(s) || u.role === 'HR Officer') return 'E';
    return 'ACAT';
  }

  // Dynamic Grouped Employee Dropdown respecting exact Task Assignment Hierarchy
  function buildGroupedAssigneeOptions(selectedId, taskScope) {
    const me = state.user || {};
    const myCat = userCat(me);
    const activeUsers = (state.db.users || []).filter(u => u.active !== false && !u.deleted);

    let allowedCats = [];
    if (myCat === 'ADMIN' || myCat === 'P' || myCat === 'D') {
      allowedCats = taskScope === 'audit' ? ['ACAT'] : ['P', 'D', 'E', 'ACAT'];
    } else if (myCat === 'E') {
      allowedCats = ['E', 'ACAT']; // HR can only assign HR tasks to E and ACAT (never P or D)
    } else {
      // ACAT cannot delegate to others; only self
      const selfU = activeUsers.find(u => u.id === me.id);
      return selfU ? `<option value="${esc(selfU.id)}" selected>${esc(selfU.fullName)} (${esc(selfU.staffId || selfU.role)})</option>` : '';
    }

    const groups = [
      ['ACAT', 'Audit / Professional Staff'],
      ['E', 'HR / Administration Staff'],
      ['P', 'Partners'],
      ['D', 'Executive Directors']
    ];
    let html = '<option value="">Select Employee</option>';
    for (const [cat, label] of groups) {
      if (!allowedCats.includes(cat)) continue;
      const members = activeUsers.filter(u => userCat(u) === cat && userCat(u) !== 'ADMIN');
      if (!members.length) continue;
      html += `<optgroup label="${label}">${members.map(u => `<option value="${esc(u.id)}"${selectedId === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.staffId || u.role)})</option>`).join('')}</optgroup>`;
    }
    return html;
  }

  // =========================================================================
  // MODULE 2: QUOTATION MANAGEMENT
  // =========================================================================
  function quotTotals(q) {
    const sub = (q.lines || []).reduce((s, l) => s + num(l.qty) * num(l.rate), 0);
    const tax = sub * (num(q.taxPct) / 100);
    return { subtotal: sub, tax, total: sub + tax };
  }

  function renderQuotations() {
    const db = state.db;
    const rows = (db.quotations || []).filter(q => vui.quotFilter === 'all' || q.status === vui.quotFilter)
      .sort((a, b) => (b.quotationDate || '').localeCompare(a.quotationDate || ''));
    const cur = db.settings.currency || 'PKR';

    document.getElementById('quotPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Quotation Management</h2><div class="sub">Professional proposals with templates, version history, PDF/Excel export &amp; one-click engagement conversion.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${can('quotations:write') ? '<button type="button" class="btn primary small" data-act="q-modal">+ New Quotation</button>' : ''}
          <button type="button" class="btn small" data-act="q-excel">Export Excel</button>
        </div>
      </div>
      <div class="body">
        <div class="filters">
          ${['all','Draft','Under Review','Approved','Sent to Client','Accepted','Rejected','Expired']
            .map(s => `<button type="button" class="chip" data-act="q-filter" data-arg="${s}" aria-pressed="${vui.quotFilter === s}">${s === 'all' ? 'All' : s}</button>`).join('')}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Quote #</th><th>Ver</th><th>Date / Valid Till</th><th>Client</th><th>Assignment</th><th class="n">Fee (${esc(cur)})</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${rows.length ? rows.map(q => {
            const t = quotTotals(q);
            const pCls = q.status === 'Accepted' ? 'good' : (q.status === 'Rejected' || q.status === 'Expired' ? 'crit' : (q.status === 'Approved' ? 'info' : 'warn'));
            return `<tr>
              <td class="mono"><b>${esc(q.number)}</b></td>
              <td class="mono">v${q.version || 1}</td>
              <td>${fmtDate(q.quotationDate)}<div class="meta">Valid: ${fmtDate(q.validityDate) || '—'}</div></td>
              <td><b>${esc(q.clientName)}</b><div class="meta">${esc(q.contactPerson || '')}</div></td>
              <td>${esc(q.assignmentType)}</td>
              <td class="n"><b>${fmtNum(t.total)}</b></td>
              <td><span class="pill ${pCls}">${esc(q.status)}</span></td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small" data-act="q-pdf" data-arg="${esc(q.id)}">PDF</button>
                ${can('quotations:write') ? `<button type="button" class="btn small" data-act="q-modal" data-arg="${esc(q.id)}">Edit</button>` : ''}
                ${can('quotations:write') ? `<button type="button" class="btn small" data-act="q-dup" data-arg="${esc(q.id)}">Duplicate</button>` : ''}
                ${can('quotations:approve') && (q.status === 'Draft' || q.status === 'Under Review') ? `<button type="button" class="btn small good" data-act="q-approve" data-arg="${esc(q.id)}">Approve</button>` : ''}
                ${q.status === 'Accepted' && !q.engagementId && can('engagements:write') ? `<button type="button" class="btn small primary" data-act="q-convert" data-arg="${esc(q.id)}">→ Engagement</button>` : ''}
              </td>
            </tr>`;
          }).join('') : '<tr><td colspan="8" class="empty">No quotations created yet. Click "+ New Quotation" to start.</td></tr>'}</tbody>
        </table></div>
      </div>`;
  }

  function openQuotationModal(id) {
    const db = state.db;
    const defTax = (db.settings.taxRules || [])[0];
    const q = id ? clone(db.quotations.find(x => x.id === id)) : {
      id: '', number: nextNumber('QT', db.quotations || [], 'number'), version: 1,
      quotationDate: todayISO(), validityDate: toISO(addDays(new Date(), 30)),
      clientId: '', clientName: '', clientAddress: '', contactPerson: '',
      assignmentType: (db.settings.quotationCategories || ['Statutory Audit'])[0],
      scopeOfWork: '', deliverables: '', expectedTimeline: '4–6 weeks',
      lines: [{ desc: 'Professional Services Fee', qty: 1, rate: 0 }],
      taxRuleId: defTax ? defTax.id : '', taxPct: defTax ? num(defTax.rate) : 15,
      paymentTerms: '50% advance on engagement letter, 50% on delivery of draft report.',
      conditions: 'Subject to timely provision of complete records and management representations.',
      status: 'Draft', preparedBy: state.user ? state.user.fullName : '', reviewedBy: '', approvedBy: '',
      versions: [], remarks: ''
    };
    const templates = db.quotationTemplates || [];
    showModal(`<div role="dialog" aria-modal="true">
      <h3>${q.id ? `Edit Quotation ${esc(q.number)} (v${q.version || 1})` : 'New Professional Quotation'}</h3>
      ${!q.id && templates.length ? `<div class="fld" style="margin:8px 0"><label>Load from Saved Template</label><select id="q_tpl_sel"><option value="">— Blank Quotation —</option>${templates.map(t => `<option value="${esc(t.id)}">${esc(t.templateName)} (${esc(t.assignmentType)})</option>`).join('')}</select></div>` : ''}
      <div class="grid" style="margin-top:10px">
        <div class="fld"><label>Quotation Number</label><input id="q_num" value="${esc(q.number)}"></div>
        <div class="fld"><label>Quotation Date</label><input id="q_dt" type="date" value="${esc(q.quotationDate)}"></div>
        <div class="fld"><label>Validity Date</label><input id="q_val" type="date" value="${esc(q.validityDate)}"></div>
        <div class="fld"><label>Existing Client (Optional)</label><select id="q_cid"><option value="">Prospect / New Client</option>${db.clients.map(c => `<option value="${esc(c.id)}"${q.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>Client Name</label><input id="q_cname" value="${esc(q.clientName)}"></div>
        <div class="fld"><label>Contact Person</label><input id="q_cp" value="${esc(q.contactPerson)}"></div>
        <div class="fld" style="grid-column:1/-1"><label>Client Address</label><input id="q_caddr" value="${esc(q.clientAddress)}"></div>
        <div class="fld"><label>Assignment Type</label><select id="q_type">${(db.settings.quotationCategories || []).map(c => `<option${q.assignmentType === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="fld"><label>Expected Timeline</label><input id="q_time" value="${esc(q.expectedTimeline)}"></div>
        <div class="fld"><label>Tax %</label><input id="q_tax" type="number" step="any" value="${esc(q.taxPct)}"></div>
        <div class="fld"><label>Status</label><select id="q_st">${['Draft','Under Review','Approved','Sent to Client','Accepted','Rejected','Expired'].map(s => `<option${q.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="fld" style="grid-column:1/-1"><label>Scope of Work</label><textarea id="q_scope">${esc(q.scopeOfWork)}</textarea></div>
        <div class="fld" style="grid-column:1/-1"><label>Deliverables</label><textarea id="q_deliv">${esc(q.deliverables)}</textarea></div>
        <div class="fld" style="grid-column:1/-1"><label>Fee Schedule (One line per service: Description | Fee)</label>
          <textarea id="q_lines" placeholder="Statutory Audit Fee | 150000&#10;Tax Return Filing | 50000">${(q.lines || []).map(l => `${l.desc} | ${num(l.rate)}`).join('\n')}</textarea>
        </div>
        <div class="fld" style="grid-column:1/-1"><label>Payment Terms</label><input id="q_terms" value="${esc(q.paymentTerms)}"></div>
        <div class="fld" style="grid-column:1/-1"><label>Engagement Conditions</label><textarea id="q_cond">${esc(q.conditions)}</textarea></div>
        <div class="fld"><label>Prepared By</label><input id="q_prep" value="${esc(q.preparedBy)}"></div>
        <div class="fld"><label>Reviewed By</label><input id="q_rev" value="${esc(q.reviewedBy)}"></div>
        <div class="fld"><label>Approved By</label><input id="q_app" value="${esc(q.approvedBy)}"></div>
        <div class="fld"><label>Remarks</label><input id="q_rem" value="${esc(q.remarks)}"></div>
      </div>
      ${q.versions && q.versions.length ? `<div class="meta" style="margin-top:8px">Version History: ${q.versions.length} prior approved version(s) preserved.</div>` : ''}
      <div style="margin-top:16px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small" data-act="q-save-tpl">Save as Template</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn" data-act="modal-close">Cancel</button>
          <button type="button" class="btn primary" data-act="q-save" data-arg="${esc(q.id)}">Save Quotation</button>
        </div>
      </div></div>`);
  }

  function openQuotationPdf(id) {
    const q = (state.db.quotations || []).find(x => x.id === id);
    if (!q) return;
    const s = state.db.settings, t = quotTotals(q);
    showModal(`<div role="dialog" aria-modal="true"><div class="inv-doc">
      <div class="row2">
        <div>
          <img src="${esc(s.logoDataUri || '/logo.png')}" alt="Tanveer Faisal &amp; Co." style="height:44px;object-fit:contain;margin-bottom:6px;display:block">
          <div class="meta">${esc(s.address || '')}</div>
          <div class="meta"><b>NTN:</b> <span class="mono">${esc(s.ntn || '—')}</span> · <b>STRN:</b> <span class="mono">${esc(s.strn || '—')}</span></div>
        </div>
        <div style="text-align:right">
          <h2>QUOTATION</h2>
          <div class="mono"><b>${esc(q.number)} (v${q.version || 1})</b></div>
          <div class="meta">Date: ${fmtDate(q.quotationDate)}</div>
          <div class="meta">Valid Until: ${fmtDate(q.validityDate) || '—'}</div>
        </div>
      </div>
      <div style="margin:14px 0"><div class="lab">Prepared For</div><b>${esc(q.clientName)}</b><div class="meta">${esc(q.contactPerson || '')}${q.clientAddress ? ` · ${esc(q.clientAddress)}` : ''}</div></div>
      <div style="margin:10px 0"><b>Assignment:</b> ${esc(q.assignmentType)} · <b>Timeline:</b> ${esc(q.expectedTimeline)}</div>
      ${q.scopeOfWork ? `<div style="margin:10px 0"><div class="lab">Scope of Work</div><div>${esc(q.scopeOfWork).replace(/\n/g, '<br>')}</div></div>` : ''}
      ${q.deliverables ? `<div style="margin:10px 0"><div class="lab">Deliverables</div><div>${esc(q.deliverables).replace(/\n/g, '<br>')}</div></div>` : ''}
      <table class="tbl" style="margin-top:12px"><thead><tr><th>#</th><th>Professional Service</th><th class="n">Fee (${esc(s.currency)})</th></tr></thead>
        <tbody>${(q.lines || []).map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.desc)}</td><td class="n">${fmtNum(num(l.qty) * num(l.rate))}</td></tr>`).join('')}</tbody>
      </table>
      <div class="totals" style="margin-top:10px">
        <div>Professional Fee</div><div>${fmtNum(t.subtotal)}</div>
        <div>Applicable Tax (${num(q.taxPct)}%)</div><div>${fmtNum(t.tax)}</div>
        <div class="big">Total (${esc(s.currency)})</div><div class="big">${fmtNum(t.total)}</div>
      </div>
      <div style="margin-top:12px" class="meta"><b>Payment Terms:</b> ${esc(q.paymentTerms)}<br><b>Conditions:</b> ${esc(q.conditions)}<br>Prepared by: ${esc(q.preparedBy)} ${q.approvedBy ? `· Approved by: ${esc(q.approvedBy)}` : ''}</div>
    </div><div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button><button type="button" class="btn" data-act="modal-close">Close</button></div></div>`);
  }

  // =========================================================================
  // MODULE 3 & 4: STAFF MASTER, TIME ENTRIES, AUTOMATED TIMESHEETS & LEAVE
  // =========================================================================
  function calcHours(start, end, breakMins) {
    if (!start || !end) return 0;
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const mins = (eh * 60 + em) - (sh * 60 + sm) - num(breakMins);
    return Math.max(0, Math.round((mins / 60) * 100) / 100);
  }

  function leaveBalanceFor(empId) {
    const u = (state.db.users || []).find(x => x.id === empId) || {};
    const pol = state.db.settings.leavePolicy || { annualEntitlement: 14, sickEntitlement: 8, casualEntitlement: 8 };
    const opening = num(u.leaveOpening || 0);
    const annual = num(u.leaveAnnual !== undefined ? u.leaveAnnual : (pol.annualEntitlement || 14));
    const carry = num(u.leaveCarryForward || 0);
    const adj = num(u.leaveAdjustment || 0);
    const apps = (state.db.leaveApplications || []).filter(l => l.employeeId === empId);
    const taken = apps.filter(l => l.status === 'Approved' && l.leaveType !== 'Unpaid Leave').reduce((s, l) => s + num(l.leaveDays), 0);
    const pending = apps.filter(l => ['Submitted','Pending Approval'].includes(l.status) && l.leaveType !== 'Unpaid Leave').reduce((s, l) => s + num(l.leaveDays), 0);
    return { opening, annual, carry, adj, taken, pending, remaining: Math.max(0, opening + annual + carry + adj - taken) };
  }

  function calcWorkingDays(startISO, endISO) {
    const s = parseISO(startISO), e = parseISO(endISO);
    if (!s || !e || e < s) return 0;
    let cnt = 0;
    for (let d = new Date(s); d <= e; d = addDays(d, 1)) {
      if (d.getDay() !== 0 && d.getDay() !== 6) cnt++;
    }
    return cnt;
  }

  function renderStaffHub() {
    const db = state.db;
    const me = state.user || {};
    const canSeeAllStaff = can('staff') || can('staff:hr') || can('timesheets:approve');
    const canApproveLeave = can('leave:approve') || can('leave:approve:hr-exception'); // HR Officer for all staff; Partner/Admin for HR exception only
    const sub = vui.staffTab;
    const curMonth = vui.tsMonth || todayISO().slice(0, 7);
    const empId = vui.tsEmpId || me.id;
    let body = '';

    if (sub === 'master') {
      const list = (db.users || []).filter(u => !u.deleted && (canSeeAllStaff || u.id === me.id));
      body = `
        <h3 style="font-size:15px">Staff Master Directory (${list.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Emp ID</th><th>Name &amp; Category</th><th>Designation / Dept</th><th>Contact</th><th>Joining</th><th class="n">Leave Bal.</th><th>Timesheet (${curMonth})</th><th>Missing HR Docs</th><th>Actions</th></tr></thead>
          <tbody>${list.map(u => {
            const lb = leaveBalanceFor(u.id);
            const ts = (db.monthlyTimesheets || []).find(x => x.employeeId === u.id && x.monthYm === curMonth);
            return `<tr>
              <td class="mono">${esc(u.staffId || '')}</td>
              <td><b>${esc(u.fullName)}</b><div class="meta">${esc(u.role)} (${userCat(u)})</div></td>
              <td>${esc(u.designation || '')}<div class="meta">${esc(u.department || '')}</div></td>
              <td>${esc(u.mobile || '')}<div class="meta">${esc(u.email || '')}</div></td>
              <td>${fmtDate(u.joiningDate) || '—'}</td>
              <td class="n"><b>${lb.remaining} d</b></td>
              <td><span class="pill ${ts && ts.status === 'Approved' ? 'good' : 'info'}">${esc(ts ? ts.status : 'Draft')}</span></td>
              <td class="meta">${esc(u.missingDocs || 'Complete')}</td>
              <td>
                ${can('staff:hr') ? `<button type="button" class="btn small" data-act="hr-edit-modal" data-arg="${esc(u.id)}">Edit HR</button> ` : (can('staff:hr:view') || u.id === me.id ? `<button type="button" class="btn small" data-act="hr-view-modal" data-arg="${esc(u.id)}">View</button> ` : '')}
                ${u.id === me.id && !can('staff:hr') ? `<button type="button" class="btn small" data-act="hr-corr-modal">Request Correction</button> ` : ''}
                ${can('staff:hr') && userCat(u) !== 'P' && userCat(u) !== 'D' ? `<button type="button" class="btn small" data-act="hr-doc-task" data-arg="${esc(u.id)}">Follow-Up</button>` : ''}
              </td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>`;
    } else if (sub === 'entries') {
      const myEntries = (db.timeEntries || []).filter(e => canSeeAllStaff ? (!vui.tsEmpId || e.employeeId === vui.tsEmpId) : e.employeeId === me.id)
        .sort((a, b) => (b.workDate || '').localeCompare(a.workDate || ''));
      body = `
        <div class="row2"><h3 style="font-size:15px">Task-Based Time Entries (${myEntries.length})</h3>
          <button type="button" class="btn primary small" data-act="te-modal">+ Log Time Entry</button>
        </div>
        <div class="meta">Actual hours recorded here automatically populate your Monthly Timesheet. Overlapping intervals are blocked.</div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Date</th><th>Employee</th><th>Client / Engagement</th><th>Work Description</th><th>Time</th><th class="n">Break</th><th class="n">Hours</th><th>Billable</th><th></th></tr></thead>
          <tbody>${myEntries.length ? myEntries.map(e => `<tr>
            <td class="mono">${fmtDate(e.workDate)}</td><td>${esc(userName(e.employeeId))}</td>
            <td>${e.clientId ? esc(clientName(e.clientId)) : 'Internal'}</td>
            <td>${esc(e.description)}</td>
            <td class="mono">${esc(e.startTime)}–${esc(e.endTime)}</td>
            <td class="n">${num(e.breakMins)}m</td><td class="n"><b>${num(e.totalHours).toFixed(2)}</b></td>
            <td><span class="pill ${e.billable ? 'good' : 'mute'}">${e.billable ? 'Billable' : 'Non-Billable'}</span></td>
            <td>${e.employeeId === me.id || can('timesheets:approve') ? `<button type="button" class="btn small danger" data-act="te-del" data-arg="${esc(e.id)}">×</button>` : ''}</td>
          </tr>`).join('') : '<tr><td colspan="9" class="empty">No time entries logged yet. Click "+ Log Time Entry" to record actual hours worked.</td></tr>'}</tbody>
        </table></div>`;
    } else if (sub === 'timesheet') {
      const targetEmp = canSeeAllStaff ? empId : me.id;
      const entries = (db.timeEntries || []).filter(e => e.employeeId === targetEmp && (e.workDate || '').startsWith(curMonth))
        .sort((a, b) => (a.workDate || '').localeCompare(b.workDate || ''));
      const totalH = entries.reduce((s, e) => s + num(e.totalHours), 0);
      const billH = entries.filter(e => e.billable).reduce((s, e) => s + num(e.totalHours), 0);
      const nonBillH = Math.max(0, totalH - billH);
      const tsRec = (db.monthlyTimesheets || []).find(x => x.employeeId === targetEmp && x.monthYm === curMonth) || { status: 'Draft', locked: false };

      // Check missing weekdays in month (excluding approved leave days)
      const [yy, mm] = curMonth.split('-').map(Number);
      const daysInM = new Date(yy, mm, 0).getDate();
      const entryDates = new Set(entries.map(e => e.workDate));
      const approvedLeaves = (db.leaveApplications || []).filter(l => l.employeeId === targetEmp && l.status === 'Approved');
      const isLeaveDay = iso => approvedLeaves.some(l => iso >= l.startDate && iso <= l.endDate);
      const missingDays = [];
      for (let d = 1; d <= daysInM; d++) {
        const dt = new Date(yy, mm - 1, d);
        const iso = toISO(dt);
        if (iso > todayISO()) break;
        if (dt.getDay() !== 0 && dt.getDay() !== 6 && !entryDates.has(iso) && !isLeaveDay(iso)) missingDays.push(fmtDate(iso));
      }

      body = `
        <div class="row2" style="flex-wrap:wrap;gap:10px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <input type="month" id="tsMonthSel" value="${esc(curMonth)}" style="width:auto">
            ${canSeeAllStaff ? `<select id="tsEmpSel" style="width:auto">${(db.users||[]).filter(u=>u.active!==false).map(u=>`<option value="${esc(u.id)}"${targetEmp===u.id?' selected':''}>${esc(u.fullName)} (${esc(u.staffId||'')})</option>`).join('')}</select>` : ''}
            <span class="pill ${tsRec.status==='Approved'?'good':(tsRec.status==='Returned for Correction'?'crit':'info')}">${esc(tsRec.status)}${tsRec.locked?' 🔒':''}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${targetEmp === me.id && !tsRec.locked ? `<button type="button" class="btn primary small" data-act="ts-submit" data-arg="${esc(targetEmp)}:${curMonth}">Confirm &amp; Submit Timesheet</button>` : ''}
            ${can('timesheets:approve') && tsRec.status === 'Submitted' ? `<button type="button" class="btn good small" data-act="ts-decide" data-arg="${esc(targetEmp)}:${curMonth}:Approved">Approve &amp; Lock</button><button type="button" class="btn danger small" data-act="ts-decide" data-arg="${esc(targetEmp)}:${curMonth}:Returned for Correction">Return</button>` : ''}
            ${can('users:manage') && tsRec.locked ? `<button type="button" class="btn small" data-act="ts-unlock" data-arg="${esc(targetEmp)}:${curMonth}">Admin Unlock</button>` : ''}
          </div>
        </div>
        <div class="cols">
          <div class="tile info"><b>${totalH.toFixed(2)}</b><span>Total Hours</span></div>
          <div class="tile good"><b>${billH.toFixed(2)}</b><span>Billable Hours</span></div>
          <div class="tile"><b>${nonBillH.toFixed(2)}</b><span>Non-Billable Hours</span></div>
          <div class="tile ${missingDays.length?'warn':'good'}"><b>${missingDays.length}</b><span>Missing Workdays</span></div>
        </div>
        ${missingDays.length ? `<div class="banner">Missing timesheet entries on: <b>${esc(missingDays.slice(0, 10).join(', '))}${missingDays.length > 10 ? '…' : ''}</b></div>` : ''}
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Date</th><th>Client</th><th>Work Description</th><th class="n">Hours</th><th>Type</th></tr></thead>
          <tbody>${entries.length ? entries.map(e => `<tr><td class="mono">${fmtDate(e.workDate)}</td><td>${e.clientId ? esc(clientName(e.clientId)) : 'Internal'}</td><td>${esc(e.description)}</td><td class="n"><b>${num(e.totalHours).toFixed(2)}</b></td><td>${e.billable?'Billable':'Non-Billable'}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">No hours recorded for this month.</td></tr>'}</tbody>
        </table></div>`;
    } else if (sub === 'leave') {
      const lb = leaveBalanceFor(me.id);
      const myApps = (db.leaveApplications || []).filter(l => (canSeeAllStaff || can('staff:hr')) ? true : l.employeeId === me.id)
        .sort((a, b) => (b.applicationDate || '').localeCompare(a.applicationDate || ''));
      body = `
        <div class="row2"><h3 style="font-size:15px">Leave Applications &amp; Balance</h3>
          <button type="button" class="btn primary small" data-act="lv-modal">+ Apply for Leave</button>
        </div>
        <div class="cols">
          <div class="tile"><b>${lb.opening}</b><span>Opening Balance</span></div>
          <div class="tile info"><b>${lb.annual}</b><span>Annual Entitlement</span></div>
          <div class="tile warn"><b>${lb.taken}</b><span>Leave Taken</span></div>
          <div class="tile"><b>${lb.pending}</b><span>Pending Approval</span></div>
          <div class="tile good"><b>${lb.remaining}</b><span>Remaining Days</span></div>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>App #</th><th>Employee</th><th>Leave Type</th><th>Dates</th><th class="n">Days</th><th>Reason</th><th>Status</th><th>Approver</th></tr></thead>
          <tbody>${myApps.length ? myApps.map(l => `<tr>
            <td class="mono">${esc(l.appNumber)}</td><td><b>${esc(userName(l.employeeId))}</b></td><td>${esc(l.leaveType)}</td>
            <td class="mono">${fmtDate(l.startDate)} → ${fmtDate(l.endDate)}</td><td class="n">${num(l.leaveDays)}</td>
            <td>${esc(l.reason)}</td>
            <td><span class="pill ${l.status==='Approved'?'good':(l.status==='Rejected'?'crit':'warn')}">${esc(l.status)}</span></td>
            <td>${l.approverId ? esc(userName(l.approverId)) : '—'}</td>
          </tr>`).join('') : '<tr><td colspan="8" class="empty">No leave applications submitted yet.</td></tr>'}</tbody>
        </table></div>`;
    } else {
      // Exclusive HR Officer Leave Approval Queue (+ HR-Officer Exception Queue for Partner/Admin)
      const isHr = can('leave:approve');
      const pending = (db.leaveApplications || []).filter(l => {
        if (!['Submitted','Pending Approval'].includes(l.status)) return false;
        const appU = (db.users || []).find(u => u.id === l.employeeId);
        const isHrOwn = appU && appU.role === 'HR Officer';
        return isHr ? !isHrOwn : isHrOwn;
      });
      body = `
        <h3 style="font-size:15px">${isHr ? 'Leave Approval Queue (Exclusive HR Officer Authority)' : 'HR Officer Leave Exception Queue (Partner / Administrator Only)'}</h3>
        <div class="meta">${isHr ? 'Only the designated HR Officer (Rehman Shafiq) may approve, reject, or cancel employee leave. Self-approval is blocked.' : 'Routine employee leave is approved exclusively by the HR Officer. Only the HR Officer\'s own leave appears here for exception approval.'}</div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>App #</th><th>Employee</th><th>Type</th><th>Dates</th><th class="n">Days</th><th>Reason</th><th>Actions</th></tr></thead>
          <tbody>${pending.length ? pending.map(l => `<tr>
            <td class="mono">${esc(l.appNumber)}</td><td><b>${esc(userName(l.employeeId))}</b></td><td>${esc(l.leaveType)}</td>
            <td class="mono">${fmtDate(l.startDate)} → ${fmtDate(l.endDate)}</td><td class="n">${num(l.leaveDays)}</td><td>${esc(l.reason)}</td>
            <td style="white-space:nowrap">
              ${l.employeeId === me.id ? '<span class="meta">Cannot self-approve</span>' : `
                <button type="button" class="btn small good" data-act="lv-decide" data-arg="${esc(l.id)}:Approved">Approve</button>
                <button type="button" class="btn small danger" data-act="lv-decide" data-arg="${esc(l.id)}:Rejected">Reject</button>
                <button type="button" class="btn small" data-act="lv-decide" data-arg="${esc(l.id)}:Cancelled">Cancel</button>`}
            </td>
          </tr>`).join('') : '<tr><td colspan="7" class="empty">No pending leave applications in your queue.</td></tr>'}</tbody>
        </table></div>`;
    }

    document.getElementById('staffPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Staff Management, Timesheets &amp; Leave</h2><div class="sub">Employee directory, task-based time logging, automated monthly timesheets &amp; Partner/ED leave approvals.</div></div>
        <div class="filters">
          ${[['master','Staff Master'],['entries','Time Entries'],['timesheet','Monthly Timesheet'],['leave','Leave Applications'], ...(canApproveLeave ? [['approvals', can('leave:approve') ? 'Leave Approvals (HR)' : 'HR Leave Exception']] : [])]
            .map(([k, l]) => `<button type="button" class="chip" data-act="st-tab" data-arg="${k}" aria-pressed="${sub === k}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="body">${body}</div>`;
  }

  // =========================================================================
  // MODULE 5: ROLE-TAILORED INTEGRATED DASHBOARD (ACAT / HR / P&D / ADMIN)
  // =========================================================================
  function renderRoleDashboard() {
    const me = state.user || {};
    const cat = userCat(me);
    const db = state.db;
    const today = todayISO();

    if (cat === 'ACAT' && !can('invoices')) {
      // Strict Audit Staff Dashboard — ZERO financial or client ownership widgets!
      const myTasks = (db.tasks || []).filter(t => t.assignedTo === me.id);
      const myCal = (db.calendarTasks || []).filter(t => t.assignedTo === me.id && t.status !== 'Completed');
      const myHrs = (db.timeEntries || []).filter(e => e.employeeId === me.id && (e.workDate || '').startsWith(today.slice(0, 7))).reduce((s, e) => s + num(e.totalHours), 0);
      const lb = leaveBalanceFor(me.id);
      document.getElementById('dashboard').innerHTML = `
        <div class="panel-head"><div><h2>My Audit Workspace — ${esc(me.fullName)}</h2><div class="sub">${esc(me.role)} · Assigned clients, tasks, calendar, timesheet &amp; leave.</div></div>
          <div style="display:flex;gap:8px"><button type="button" class="btn primary small" data-act="te-modal">+ Log Hours</button><button type="button" class="btn small" data-act="lv-modal">+ Apply Leave</button></div>
        </div>
        <div class="body">
          <div class="cols">
            <div class="tile"><b>${db.clients.length}</b><span>Accessible Clients</span></div>
            <div class="tile info"><b>${myTasks.filter(t => t.status !== 'Approved').length}</b><span>My Open Tasks</span></div>
            <div class="tile warn"><b>${myCal.length}</b><span>My Calendar Follow-Ups</span></div>
            <div class="tile good"><b>${myHrs.toFixed(1)} hrs</b><span>My Hours (${today.slice(0, 7)})</span></div>
            <div class="tile"><b>${lb.remaining} d</b><span>Leave Balance</span></div>
          </div>
          <div class="dash-card"><h3>My Upcoming Tasks &amp; Follow-Ups</h3>
            ${myCal.length ? myCal.slice(0, 8).map(t => `<div class="row2" style="padding:6px 0;border-bottom:1px solid var(--line)"><span><b>${esc(t.title)}</b> <span class="meta">(${esc(t.category)})</span></span><span class="due">${fmtDate(t.dueDate)}</span></div>`).join('') : '<div class="empty">No pending calendar follow-ups.</div>'}
          </div>
        </div>`;
      return true;
    }

    if (cat === 'E' && me.role === 'HR Officer') {
      if (window.TFCO_HRA && window.TFCO_HRA.renderHrDashboard) { window.TFCO_HRA.renderHrDashboard(); return true; }
    }
    if (me.role === 'Accounts Officer') {
      if (window.TFCO_HRA && window.TFCO_HRA.renderAccountsDashboard) { window.TFCO_HRA.renderAccountsDashboard(); return true; }
    }
    return false; // Admin / Partner / ED uses full Integrated Management Dashboard
  }

  // =========================================================================
  // 14 NEW TIMESHEET & LEAVE REPORTS (EXCEL / CSV / PDF)
  // =========================================================================
  const V4_REPORTS = {
    timesheet: [
      ['ts-monthly', 'Employee-Wise Monthly Timesheets'],
      ['ts-client', 'Client-Wise Hours'],
      ['ts-eng', 'Engagement-Wise Hours'],
      ['ts-bill', 'Billable Hours'],
      ['ts-nonbill', 'Non-Billable Hours'],
      ['ts-missing', 'Missing Timesheet Entries'],
      ['ts-pending', 'Pending Timesheet Approvals'],
      ['ts-util', 'Employee Utilization']
    ],
    leave: [
      ['lv-register', 'Employee-Wise Leave Register'],
      ['lv-monthly', 'Monthly Leave Report'],
      ['lv-balance', 'Leave Balance Report'],
      ['lv-pending', 'Pending Leave Applications'],
      ['lv-approved', 'Approved Leave Applications'],
      ['lv-calendar', 'Employee Absence Calendar']
    ]
  };

  function getV4ReportData(tab) {
    const db = state.db;
    const entries = db.timeEntries || [];
    const leaves = db.leaveApplications || [];
    const ym = todayISO().slice(0, 7);

    if (tab === 'ts-monthly') {
      return { title:`Employee-Wise Monthly Timesheets (${ym})`, headers:['Employee','Role','Total Hours','Billable','Non-Billable','Status'],
        rows:(db.users||[]).filter(u=>u.active!==false).map(u => {
          const es = entries.filter(e=>e.employeeId===u.id && (e.workDate||'').startsWith(ym));
          const tot = es.reduce((s,e)=>s+num(e.totalHours),0), bill = es.filter(e=>e.billable).reduce((s,e)=>s+num(e.totalHours),0);
          const rec = (db.monthlyTimesheets||[]).find(x=>x.employeeId===u.id && x.monthYm===ym);
          return [u.fullName, u.role, tot, bill, Math.max(0, tot-bill), rec ? rec.status : 'Draft'];
        }) };
    }
    if (tab === 'ts-client') {
      return { title:'Client-Wise Hours Report', headers:['Client','Entries','Billable Hours','Non-Billable Hours','Total Hours'],
        rows:db.clients.map(c => {
          const es = entries.filter(e=>e.clientId===c.id);
          const b = es.filter(e=>e.billable).reduce((s,e)=>s+num(e.totalHours),0), nb = es.filter(e=>!e.billable).reduce((s,e)=>s+num(e.totalHours),0);
          return [c.name, es.length, b, nb, b+nb];
        }) };
    }
    if (tab === 'ts-eng') {
      return { title:'Engagement-Wise Hours Report', headers:['Code','Engagement','Client','Total Hours'],
        rows:db.engagements.map(g => [g.code, g.title, clientName(g.clientId), entries.filter(e=>e.engagementId===g.id).reduce((s,e)=>s+num(e.totalHours),0)]) };
    }
    if (tab === 'ts-bill' || tab === 'ts-nonbill') {
      const wantBill = tab === 'ts-bill';
      return { title: wantBill ? 'Billable Hours Register' : 'Non-Billable Hours Register', headers:['Date','Employee','Client','Description','Hours'],
        rows:entries.filter(e => Boolean(e.billable) === wantBill).map(e => [fmtDate(e.workDate), userName(e.employeeId), e.clientId ? clientName(e.clientId) : 'Internal', e.description, num(e.totalHours)]) };
    }
    if (tab === 'ts-missing') {
      return { title:`Missing Timesheet Entries (${ym})`, headers:['Employee','Staff ID','Entries This Month','Status'],
        rows:(db.users||[]).filter(u=>u.active!==false).map(u => {
          const cnt = entries.filter(e=>e.employeeId===u.id && (e.workDate||'').startsWith(ym)).length;
          return [u.fullName, u.staffId||'', cnt, cnt === 0 ? 'No entries logged' : 'Active'];
        }) };
    }
    if (tab === 'ts-pending') {
      return { title:'Pending Timesheet Approvals', headers:['Month','Employee','Total Hours','Billable Hours','Status'],
        rows:(db.monthlyTimesheets||[]).filter(x=>x.status==='Submitted').map(x => [x.monthYm, userName(x.employeeId), num(x.totalHours), num(x.billableHours), x.status]) };
    }
    if (tab === 'ts-util') {
      return { title:`Employee Utilization Report (${ym})`, headers:['Employee','Role','Billable Hrs','Total Hrs','Utilization %'],
        rows:(db.users||[]).filter(u=>u.active!==false).map(u => {
          const es = entries.filter(e=>e.employeeId===u.id && (e.workDate||'').startsWith(ym));
          const tot = es.reduce((s,e)=>s+num(e.totalHours),0), bill = es.filter(e=>e.billable).reduce((s,e)=>s+num(e.totalHours),0);
          return [u.fullName, u.role, bill, tot, tot > 0 ? Math.round((bill/tot)*100) : 0];
        }) };
    }
    if (tab === 'lv-register' || tab === 'lv-monthly' || tab === 'lv-pending' || tab === 'lv-approved' || tab === 'lv-calendar') {
      let list = leaves;
      if (tab === 'lv-monthly') list = leaves.filter(l => (l.startDate||'').startsWith(ym));
      if (tab === 'lv-pending') list = leaves.filter(l => ['Submitted','Pending Approval'].includes(l.status));
      if (tab === 'lv-approved' || tab === 'lv-calendar') list = leaves.filter(l => l.status === 'Approved');
      return { title: (V4_REPORTS.leave.find(([k])=>k===tab)||['','Leave Report'])[1],
        headers:['App #','Employee','Leave Type','Start Date','End Date','Days','Status','Approved By'],
        rows:list.map(l => [l.appNumber, userName(l.employeeId), l.leaveType, fmtDate(l.startDate), fmtDate(l.endDate), num(l.leaveDays), l.status, l.approverId ? userName(l.approverId) : '—']) };
    }
    if (tab === 'lv-balance') {
      return { title:'Employee Leave Balance Report', headers:['Staff ID','Employee','Role','Opening','Annual Entitlement','Taken','Pending','Remaining'],
        rows:(db.users||[]).filter(u=>u.active!==false).map(u => { const b = leaveBalanceFor(u.id); return [u.staffId||'', u.fullName, u.role, b.opening, b.annual, b.taken, b.pending, b.remaining]; }) };
    }
    return null;
  }

  // =========================================================================
  // EVENTS: QUOTATIONS, TIME ENTRIES, TIMESHEETS, LEAVE, HR TASKS
  // =========================================================================
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !el.dataset.act) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';

    switch (act) {
      case 'q-filter': vui.quotFilter = arg; renderQuotations(); break;
      case 'q-modal': openQuotationModal(arg); break;
      case 'q-pdf': openQuotationPdf(arg); break;
      case 'q-excel': {
        const rows = (state.db.quotations||[]).map(q => { const t = quotTotals(q); return [q.number,`v${q.version||1}`,fmtDate(q.quotationDate),q.clientName,q.assignmentType,t.subtotal,t.tax,t.total,q.status]; });
        exportExcelWorkbook(`TFCO-Quotations-${todayISO()}.xls`, [{ name:'Quotations', headers:['Quote #','Ver','Date','Client','Assignment','Fee','Tax','Total','Status'], rows }]);
        showToast('Quotations Excel downloaded.'); break;
      }
      case 'q-save': {
        const cname = document.getElementById('q_cname').value.trim();
        if (!cname) { showToast('Client name is required.'); break; }
        const lines = document.getElementById('q_lines').value.split(/\r?\n/).filter(Boolean).map(l => {
          const [desc, rate] = l.split('|'); return { desc: (desc || '').trim(), qty: 1, rate: num(rate) };
        });
        const existing = arg ? state.db.quotations.find(x => x.id === arg) : null;
        const obj = {
          id: arg || uid('qt'), number: document.getElementById('q_num').value.trim(),
          version: existing ? (existing.version || 1) : 1,
          quotationDate: document.getElementById('q_dt').value, validityDate: document.getElementById('q_val').value,
          clientId: document.getElementById('q_cid').value, clientName: cname,
          clientAddress: document.getElementById('q_caddr').value.trim(), contactPerson: document.getElementById('q_cp').value.trim(),
          assignmentType: document.getElementById('q_type').value, scopeOfWork: document.getElementById('q_scope').value.trim(),
          deliverables: document.getElementById('q_deliv').value.trim(), expectedTimeline: document.getElementById('q_time').value.trim(),
          lines: lines.length ? lines : [{ desc:'Professional Fee', qty:1, rate:0 }],
          taxPct: num(document.getElementById('q_tax').value), paymentTerms: document.getElementById('q_terms').value.trim(),
          conditions: document.getElementById('q_cond').value.trim(), status: document.getElementById('q_st').value,
          preparedBy: document.getElementById('q_prep').value.trim(), reviewedBy: document.getElementById('q_rev').value.trim(),
          approvedBy: document.getElementById('q_app').value.trim(), remarks: document.getElementById('q_rem').value.trim(),
          engagementId: existing ? (existing.engagementId || '') : '', versions: existing ? clone(existing.versions || []) : []
        };
        if (existing && existing.status === 'Approved') {
          obj.versions.push({ version: existing.version || 1, savedAt: new Date().toISOString(), lines: existing.lines, scopeOfWork: existing.scopeOfWork });
          obj.version = (existing.version || 1) + 1;
        }
        const idx = state.db.quotations.findIndex(x => x.id === obj.id);
        if (idx >= 0) state.db.quotations[idx] = obj; else state.db.quotations.push(obj);
        await saveDb('QUOTATION_SAVED', 'quotation', obj.id, `${obj.number} v${obj.version} (${obj.clientName})`);
        closeModal(); renderQuotations(); showToast(`Quotation ${obj.number} saved.`); break;
      }
      case 'q-save-tpl': {
        const name = prompt('Template name (e.g. Standard Statutory Audit):');
        if (!name) break;
        const lines = document.getElementById('q_lines').value.split(/\r?\n/).filter(Boolean).map(l => { const [d, r] = l.split('|'); return { desc:(d||'').trim(), qty:1, rate:num(r) }; });
        state.db.quotationTemplates.push({ id: uid('qtpl'), templateName: name, assignmentType: document.getElementById('q_type').value, scopeOfWork: document.getElementById('q_scope').value, deliverables: document.getElementById('q_deliv').value, paymentTerms: document.getElementById('q_terms').value, conditions: document.getElementById('q_cond').value, lines });
        await saveDb('QUOTATION_TEMPLATE_SAVED', 'quotationTemplate', name, name);
        showToast(`Template "${name}" saved.`); break;
      }
      case 'q-dup': {
        const src = state.db.quotations.find(x => x.id === arg);
        if (!src) break;
        const copy = clone(src);
        copy.id = uid('qt'); copy.number = nextNumber('QT', state.db.quotations, 'number');
        copy.version = 1; copy.versions = []; copy.status = 'Draft'; copy.engagementId = ''; copy.quotationDate = todayISO();
        state.db.quotations.push(copy);
        await saveDb('QUOTATION_DUPLICATED', 'quotation', copy.id, `Duplicated from ${src.number}`);
        renderQuotations(); showToast(`Duplicated as ${copy.number}.`); break;
      }
      case 'q-approve': {
        const q = state.db.quotations.find(x => x.id === arg);
        if (!q) break;
        q.status = 'Approved'; q.approvedBy = state.user ? state.user.fullName : '';
        await saveDb('QUOTATION_APPROVED', 'quotation', q.id, `${q.number} approved`);
        renderQuotations(); showToast(`${q.number} approved.`); break;
      }
      case 'q-convert': {
        const q = state.db.quotations.find(x => x.id === arg);
        if (!q) break;
        let cid = q.clientId;
        if (!cid) {
          const nc = Object.assign(T.newClientDraft(), { id: uid('cli'), name: q.clientName, address: q.clientAddress, contactName: q.contactPerson });
          state.db.clients.push(nc); cid = nc.id; q.clientId = cid;
        }
        const t = quotTotals(q);
        const eng = {
          id: uid('eng'), code: nextNumber('ENG', state.db.engagements, 'code'), clientId: cid,
          serviceType: q.assignmentType, title: `${q.assignmentType} (Ref ${q.number})`,
          partner: '', manager: '', staffIds: [], startDate: todayISO(), deadline: toISO(addDays(new Date(), 60)),
          billingType: 'One-time', feeAmount: t.subtotal, directCosts: 0, allocatedCosts: 0,
          currency: state.db.settings.currency || 'PKR', status: 'Planning', progressPct: 0,
          deliverables: (q.deliverables || '').split(/\r?\n/).filter(Boolean).map(d => ({ title: d.trim(), done: false })),
          notes: `Converted from accepted quotation ${q.number} (v${q.version || 1}).`
        };
        state.db.engagements.push(eng);
        q.engagementId = eng.id;
        await saveDb('QUOTATION_CONVERTED', 'engagement', eng.id, `Converted ${q.number} -> ${eng.code}`);
        T.renderHeader(); renderQuotations(); showToast(`Converted ${q.number} into Engagement ${eng.code}!`); break;
      }
      case 'st-tab': vui.staffTab = arg; renderStaffHub(); break;
      case 'te-modal': {
        const me = state.user || {};
        showModal(`<div role="dialog" aria-modal="true"><h3>Log Actual Work Time</h3>
          <div class="grid" style="margin-top:10px">
            <div class="fld"><label>Work Date</label><input id="te_dt" type="date" value="${todayISO()}"></div>
            <div class="fld"><label>Client</label><select id="te_cli"><option value="">Internal / Firm</option>${state.db.clients.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
            <div class="fld"><label>Engagement</label><select id="te_eng"><option value="">General</option>${state.db.engagements.map(g=>`<option value="${esc(g.id)}">${esc(g.code)} — ${esc(g.title)}</option>`).join('')}</select></div>
            <div class="fld"><label>Start Time</label><input id="te_st" type="time" value="09:00"></div>
            <div class="fld"><label>End Time</label><input id="te_en" type="time" value="13:00"></div>
            <div class="fld"><label>Break (mins)</label><input id="te_br" type="number" min="0" value="0"></div>
            <div class="fld"><label>Billable?</label><select id="te_bill"><option value="true">Billable</option><option value="false">Non-Billable</option></select></div>
            <div class="fld" style="grid-column:1/-1"><label>Work Description</label><input id="te_desc" placeholder="e.g. Bank reconciliation & audit working papers"></div>
            <div class="fld" style="grid-column:1/-1"><label>Remarks</label><input id="te_rem"></div>
          </div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="te-save">Save Time Entry</button></div></div>`);
        break;
      }
      case 'te-save': {
        const me = state.user || {};
        const dt = document.getElementById('te_dt').value, st = document.getElementById('te_st').value, en = document.getElementById('te_en').value;
        const desc = document.getElementById('te_desc').value.trim();
        const hrs = calcHours(st, en, document.getElementById('te_br').value);
        if (!dt || !desc || hrs <= 0) { showToast('Enter valid date, time range, and work description.'); break; }
        // Lock check on approved timesheet
        const tsLock = (state.db.monthlyTimesheets || []).find(x => x.employeeId === me.id && x.monthYm === dt.slice(0, 7) && x.locked);
        if (tsLock) { showToast('This month\'s timesheet is approved and locked.'); break; }
        // Overlap check
        const overlap = (state.db.timeEntries || []).some(x => x.employeeId === me.id && x.workDate === dt && !(en <= x.startTime || st >= x.endTime));
        if (overlap) { showToast('Overlapping time entry detected on this date!'); break; }
        state.db.timeEntries.push({
          id: uid('te'), employeeId: me.id, workDate: dt, clientId: document.getElementById('te_cli').value,
          engagementId: document.getElementById('te_eng').value, taskId: '', description: desc,
          startTime: st, endTime: en, breakMins: num(document.getElementById('te_br').value),
          totalHours: hrs, billable: document.getElementById('te_bill').value === 'true', remarks: document.getElementById('te_rem').value.trim()
        });
        await saveDb('TIME_ENTRY_ADDED', 'timeEntry', me.id, `${dt} ${hrs}h: ${desc}`);
        closeModal(); if (state.ui.tab === 'staff') renderStaffHub(); else if (state.ui.tab === 'dash') renderRoleDashboard();
        showToast(`Logged ${hrs.toFixed(2)} hours.`); break;
      }
      case 'te-del':
        state.db.timeEntries = state.db.timeEntries.filter(x => x.id !== arg);
        await saveDb('TIME_ENTRY_DELETED', 'timeEntry', arg, 'Deleted time entry');
        renderStaffHub(); break;
      case 'ts-submit': {
        const [empId, ym] = arg.split(':');
        const es = (state.db.timeEntries||[]).filter(e => e.employeeId === empId && (e.workDate||'').startsWith(ym));
        const tot = es.reduce((s,e)=>s+num(e.totalHours),0), bill = es.filter(e=>e.billable).reduce((s,e)=>s+num(e.totalHours),0);
        let rec = state.db.monthlyTimesheets.find(x => x.employeeId === empId && x.monthYm === ym);
        if (!rec) { rec = { id: uid('mts'), employeeId: empId, monthYm: ym }; state.db.monthlyTimesheets.push(rec); }
        Object.assign(rec, { totalHours: tot, billableHours: bill, nonBillableHours: Math.max(0, tot-bill), status: 'Submitted', employeeConfirmed: true, locked: false });
        await saveDb('TIMESHEET_SUBMITTED', 'monthlyTimesheet', rec.id, `${userName(empId)} ${ym} (${tot.toFixed(2)}h)`);
        renderStaffHub(); showToast('Monthly timesheet confirmed & submitted for review.'); break;
      }
      case 'ts-decide': {
        const [empId, ym, decision] = arg.split(':');
        const rec = state.db.monthlyTimesheets.find(x => x.employeeId === empId && x.monthYm === ym);
        if (!rec) break;
        rec.status = decision; rec.locked = (decision === 'Approved'); rec.reviewerId = state.user.id;
        await saveDb('TIMESHEET_REVIEWED', 'monthlyTimesheet', rec.id, `${userName(empId)} ${ym}: ${decision}`);
        renderStaffHub(); showToast(`Timesheet ${decision}.`); break;
      }
      case 'ts-unlock': {
        const [empId, ym] = arg.split(':');
        const rec = state.db.monthlyTimesheets.find(x => x.employeeId === empId && x.monthYm === ym);
        if (!rec) break;
        rec.locked = false; rec.status = 'Returned for Correction';
        await saveDb('TIMESHEET_UNLOCKED', 'monthlyTimesheet', rec.id, `Admin unlocked ${ym}`);
        renderStaffHub(); showToast('Timesheet unlocked.'); break;
      }
      case 'lv-modal': {
        const cats = (state.db.settings.leavePolicy && state.db.settings.leavePolicy.categories) || ['Annual Leave','Sick Leave','Casual Leave','Emergency Leave','Unpaid Leave','Other'];
        showModal(`<div role="dialog" aria-modal="true"><h3>Apply for Leave</h3>
          <div class="grid" style="margin-top:10px">
            <div class="fld"><label>Leave Type</label><select id="lv_type">${cats.map(c=>`<option>${esc(c)}</option>`).join('')}</select></div>
            <div class="fld"><label>Start Date</label><input id="lv_s" type="date" value="${todayISO()}"></div>
            <div class="fld"><label>End Date</label><input id="lv_e" type="date" value="${todayISO()}"></div>
            <div class="fld" style="grid-column:1/-1"><label>Reason for Leave</label><textarea id="lv_rsn"></textarea></div>
          </div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="lv-save">Submit Leave Application</button></div></div>`);
        break;
      }
      case 'lv-save': {
        const me = state.user || {};
        const s = document.getElementById('lv_s').value, en = document.getElementById('lv_e').value, rsn = document.getElementById('lv_rsn').value.trim();
        const days = calcWorkingDays(s, en);
        if (!s || !en || days <= 0 || !rsn) { showToast('Enter valid dates (at least 1 working day) and reason.'); break; }
        const overlap = (state.db.leaveApplications || []).some(l => l.employeeId === me.id && ['Submitted','Pending Approval','Approved'].includes(l.status) && !(en < l.startDate || s > l.endDate));
        if (overlap) { showToast('Overlapping leave request already exists for these dates.'); break; }
        const app = { id: uid('lv'), appNumber: nextNumber('LV', state.db.leaveApplications || [], 'appNumber'), employeeId: me.id, leaveType: document.getElementById('lv_type').value, startDate: s, endDate: en, leaveDays: days, reason: rsn, applicationDate: todayISO(), status: 'Pending Approval', approverId: '', decidedAt: '' };
        state.db.leaveApplications.push(app);
        await saveDb('LEAVE_APPLIED', 'leaveApplication', app.id, `${app.appNumber} (${me.fullName}, ${days}d)`);
        closeModal(); if (state.ui.tab === 'staff') renderStaffHub(); showToast(`Leave application ${app.appNumber} submitted for Partner/ED approval.`); break;
      }
      case 'lv-decide': {
        const [lid, dec] = arg.split(':');
        try {
          await T.api('/api/leave/decide', { method: 'POST', body: JSON.stringify({ id: lid, decision: dec, notes: '' }) });
          await T.loadDb();
          renderStaffHub();
          showToast(`Leave ${dec} (logged in HR audit trail).`);
        } catch (err) {
          showToast(err.message);
        }
        break;
      }
      case 'hr-doc-task': {
        const u = (state.db.users || []).find(x => x.id === arg);
        if (!u) break;
        state.db.calendarTasks.push({
          id: uid('cal'), taskCode: nextNumber('CAL', state.db.calendarTasks, 'taskCode'),
          clientId: '', sourceType: 'hr-doc', sourceId: u.id,
          title: `HR Staff Information Request: ${u.fullName}`,
          description: `Please submit missing HR documents / details.`,
          assignedTo: u.id, assignedBy: state.user.id, createdDate: todayISO(),
          dueDate: toISO(addDays(new Date(), 5)), dueTime: '11:00', priority: 'Medium',
          category: 'Document Collection', status: 'Not Started', reminderDate: toISO(addDays(new Date(), 4)),
          recurring: 'None', followUpNotes: '', missingFields: []
        });
        await saveDb('HR_FOLLOWUP_CREATED', 'calendarTask', u.id, `HR follow-up assigned to ${u.fullName}`);
        showToast(`HR document follow-up assigned to ${u.fullName}.`); break;
      }
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'tsMonthSel') { vui.tsMonth = t.value; renderStaffHub(); return; }
    if (t.id === 'tsEmpSel') { vui.tsEmpId = t.value; renderStaffHub(); return; }
    if (t.id === 'q_cid') {
      const c = state.db.clients.find(x => x.id === t.value);
      if (c) {
        document.getElementById('q_cname').value = c.name || '';
        document.getElementById('q_caddr').value = c.registeredAddress || c.address || '';
        document.getElementById('q_cp').value = c.contactName || '';
      }
      return;
    }
    if (t.id === 'q_tpl_sel') {
      const tpl = (state.db.quotationTemplates || []).find(x => x.id === t.value);
      if (tpl) {
        document.getElementById('q_type').value = tpl.assignmentType;
        document.getElementById('q_scope').value = tpl.scopeOfWork || '';
        document.getElementById('q_deliv').value = tpl.deliverables || '';
        document.getElementById('q_terms').value = tpl.paymentTerms || '';
        document.getElementById('q_cond').value = tpl.conditions || '';
        document.getElementById('q_lines').value = (tpl.lines || []).map(l => `${l.desc} | ${num(l.rate)}`).join('\n');
      }
    }
  });

  function renderTab(tab) {
    if (tab === 'quot') renderQuotations();
    if (tab === 'staff') renderStaffHub();
  }

  return { renderTab, renderRoleDashboard, buildGroupedAssigneeOptions, V4_REPORTS, getV4ReportData, userCat };
})();
