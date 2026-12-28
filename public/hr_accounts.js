/* TANVEER FAISAL & CO. — Dedicated HR Officer & Accounts Officer Modules (hr_accounts.js)
 * Module 1: HR Officer (Rehman Shafiq) — Staff HR Profiles, Field Change History, Missing Staff Info Dashboard & Reports
 * Module 2: Accounts Officer (Syed Naseer Ul Haq) — Accounts Dashboard, Receipt Verification & Bank Reconciliation
 */
window.TFCO_HRA = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, uid, num, fmtNum, todayISO, fmtDate, can, clientName, showToast, showModal, closeModal,
          exportExcelWorkbook, api, loadDb, saveDb, invoiceTotals, nextNumber } = T;

  // =========================================================================
  // 1. HR OFFICER: STAFF COMPLETENESS, PROFILE EDITOR & DASHBOARD
  // =========================================================================
  function staffCompleteness(u) {
    const req = [
      ['fullName','Name'], ['designation','Designation'], ['department','Department'],
      ['joiningDate','Joining Date'], ['mobile','Contact Number'], ['email','Email'],
      ['cnic','CNIC'], ['residentialAddress','Address'], ['emergencyContact','Emergency Contact']
    ];
    const missing = req.filter(([k]) => !u[k] || !String(u[k]).trim()).map(([, lbl]) => lbl);
    if (u.missingDocs && String(u.missingDocs).trim()) missing.push(`Docs: ${u.missingDocs}`);
    const pct = Math.round(((req.length - Math.min(req.length, missing.length)) / req.length) * 100);
    return { missing, pct, isComplete: missing.length === 0 };
  }

  function renderHrDashboard() {
    const db = state.db;
    const allStaff = (db.users || []).filter(u => !u.deleted);
    const activeStaff = allStaff.filter(u => u.active !== false);
    const inactiveStaff = allStaff.length - activeStaff.length;
    const yrPrefix = todayISO().slice(0, 4);
    const newJoiners = activeStaff.filter(u => (u.joiningDate || '').startsWith(yrPrefix)).length;
    const onProbation = activeStaff.filter(u => (u.employmentStatus || '') === 'Probation').length;
    const comps = activeStaff.map(u => ({ u, c: staffCompleteness(u) }));
    const incomplete = comps.filter(x => !x.c.isComplete).length;
    const missDocs = activeStaff.filter(u => (u.missingDocs && u.missingDocs.trim()) || !(u.supportingDocs || []).length).length;
    const pendingLv = (db.leaveApplications || []).filter(l => ['Submitted','Pending Approval'].includes(l.status)).length;
    const approvedLv = (db.leaveApplications || []).filter(l => l.status === 'Approved').length;
    const corrReqs = (db.hrCorrectionRequests || []).filter(r => r.status === 'Pending HR Review');

    document.getElementById('dashboard').innerHTML = `
      <div class="panel-head">
        <div><h2>Exclusive HR Management Dashboard — ${esc(state.user.fullName)}</h2><div class="sub">Exclusive custodian of Employee Joining Dates, Personal Records, Qualifications, Leave Balances &amp; Leave Approvals.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn primary small" data-act="go" data-arg="staff">Staff Master &amp; Leave Approvals</button>
          <button type="button" class="btn small" data-act="hr-missing-xlsx">Employee-Wise HR Report (Excel)</button>
          <button type="button" class="btn small" data-act="hr-dept-xlsx">Department-Wise Report (Excel)</button>
        </div>
      </div>
      <div class="body">
        <div class="cols">
          <div class="tile"><b>${allStaff.length}</b><span>Total Employees</span></div>
          <div class="tile good"><b>${activeStaff.length}</b><span>Active Employees</span></div>
          <div class="tile"><b>${inactiveStaff}</b><span>Inactive / Left</span></div>
          <div class="tile info"><b>${newJoiners}</b><span>New Joiners (${yrPrefix})</span></div>
          <div class="tile warn"><b>${onProbation}</b><span>On Probation</span></div>
          <div class="tile warn"><b>${incomplete}</b><span>Pending Staff Info</span></div>
          <div class="tile crit"><b>${pendingLv}</b><span>Leave Pending Approval</span></div>
          <div class="tile good"><b>${approvedLv}</b><span>Approved Leave</span></div>
          <div class="tile warn"><b>${missDocs}</b><span>Missing Documents</span></div>
          <div class="tile info"><b>${corrReqs.length}</b><span>Correction Requests</span></div>
        </div>

        ${corrReqs.length ? `
        <div class="dash-card">
          <h3>Employee Self-Service Correction Requests (${corrReqs.length})</h3>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Date</th><th>Employee</th><th>Field</th><th>Requested Value</th><th>Reason</th><th>Actions</th></tr></thead>
            <tbody>${corrReqs.map(r => `<tr>
              <td class="mono">${esc((r.createdAt||'').slice(0,10))}</td><td><b>${esc(r.employeeName)}</b> (${esc(r.staffId||'')})</td>
              <td class="mono">${esc(r.field)}</td><td><b>${esc(r.requestedValue)}</b></td><td class="meta">${esc(r.reason)}</td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small" data-act="hr-edit-modal" data-arg="${esc(r.employeeId)}">Edit Profile</button>
                <button type="button" class="btn small good" data-act="hr-corr-resolve" data-arg="${esc(r.id)}:Processed">Mark Processed</button>
                <button type="button" class="btn small danger" data-act="hr-corr-resolve" data-arg="${esc(r.id)}:Rejected">Reject</button>
              </td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>` : ''}

        <div class="dash-card">
          <h3>Employees with Missing Information (${incomplete})</h3>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Emp ID</th><th>Employee</th><th>Department</th><th class="n">Completeness</th><th>Missing Information</th><th>Actions</th></tr></thead>
            <tbody>${comps.filter(x => !x.c.isComplete).map(({ u, c }) => `<tr>
              <td class="mono">${esc(u.staffId || '')}</td><td><b>${esc(u.fullName)}</b></td><td>${esc(u.department || '')}</td>
              <td class="n">${c.pct}%</td><td class="meta">${esc(c.missing.join(', '))}</td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small" data-act="hr-edit-modal" data-arg="${esc(u.id)}">Edit HR Info</button>
                ${(u.empCategory === 'E' || u.empCategory === 'ACAT') ? `<button type="button" class="btn small" data-act="hr-doc-task" data-arg="${esc(u.id)}">Follow-Up</button>` : ''}
              </td>
            </tr>`).join('') || '<tr><td colspan="6" class="empty">All active employee profiles are 100% complete.</td></tr>'}</tbody>
          </table></div>
        </div>
      </div>`;
  }

  function openHrProfileModal(empId, readOnly) {
    const u = (state.db.users || []).find(x => x.id === empId);
    if (!u) return;
    const dis = readOnly ? ' disabled' : '';
    const docs = u.supportingDocs || [];
    const hist = u.hrChangeHistory || [];
    showModal(`<div role="dialog" aria-modal="true">
      <h3>${readOnly ? 'View Employee HR Profile (Read-Only)' : 'HR Employee Profile Custodian'} — ${esc(u.fullName)} (${esc(u.staffId || '')})</h3>
      <p class="meta">${readOnly ? 'Read-only view. Only the designated HR Officer (Rehman Shafiq) may modify employee HR records or leave balances.' : 'All modifications require a Reason for Change and are permanently recorded in the HR Audit Trail.'}</p>
      <div class="grid" style="margin-top:10px">
        <div class="fld"><label>Employee ID (Locked)</label><input value="${esc(u.staffId || '')}" disabled></div>
        <div class="fld"><label>Full Name</label><input id="hr_name" value="${esc(u.fullName || '')}"${dis}></div>
        <div class="fld"><label>Designation</label><input id="hr_des" value="${esc(u.designation || '')}"${dis}></div>
        <div class="fld"><label>Department</label><input id="hr_dept" value="${esc(u.department || '')}"${dis}></div>
        <div class="fld"><label>Joining Date</label><input id="hr_join" type="date" value="${esc(u.joiningDate || '')}"${dis}></div>
        <div class="fld"><label>Commencement Date</label><input id="hr_comm" type="date" value="${esc(u.commencementDate || '')}"${dis}></div>
        <div class="fld"><label>Probation Period</label><input id="hr_prob" placeholder="e.g. 3 months" value="${esc(u.probationPeriod || '')}"${dis}></div>
        <div class="fld"><label>Confirmation Date</label><input id="hr_conf" type="date" value="${esc(u.confirmationDate || '')}"${dis}></div>
        <div class="fld"><label>Employment Status</label><select id="hr_st"${dis}>${['Active','Probation','On Leave','NOC issued & Left','Resigned & Left'].map(s => `<option${(u.employmentStatus || 'Active') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="fld"><label>Reporting Manager</label><input id="hr_mgr" value="${esc(u.reportingManager || '')}"${dis}></div>
        <div class="fld"><label>Date of Birth</label><input id="hr_dob" type="date" value="${esc(u.dob || '')}"${dis}></div>
        <div class="fld"><label>CNIC Number</label><input id="hr_cnic" placeholder="XXXXX-XXXXXXX-X" value="${esc(u.cnic || '')}"${dis}></div>
        <div class="fld"><label>Contact Number</label><input id="hr_mob" value="${esc(u.mobile || '')}"${dis}></div>
        <div class="fld"><label>Email Address</label><input id="hr_email" type="email" value="${esc(u.email || '')}"${dis}></div>
        <div class="fld"><label>Emergency Contact</label><input id="hr_emerg" value="${esc(u.emergencyContact || '')}"${dis}></div>
        <div class="fld"><label>Educational Qualifications</label><input id="hr_edu" placeholder="e.g. B.Com / BS Accounting" value="${esc(u.educationalQual || '')}"${dis}></div>
        <div class="fld"><label>Professional Qualifications</label><input id="hr_prof" placeholder="e.g. CA Finalist / ACCA / ACA" value="${esc(u.professionalQual || '')}"${dis}></div>
        <div class="fld"><label>Professional Membership</label><input id="hr_mem" placeholder="e.g. ICAP CRN / Membership #" value="${esc(u.professionalMembership || '')}"${dis}></div>
        <div class="fld" style="grid-column:1/-1"><label>Residential Address</label><input id="hr_addr" value="${esc(u.residentialAddress || '')}"${dis}></div>
        <div class="fld" style="grid-column:1/-1"><label>Employment History</label><input id="hr_ehist" value="${esc(u.employmentHistory || '')}"${dis}></div>
      </div>
      <div class="lab" style="margin-top:12px">Leave Entitlements &amp; Balances (HR Controlled)</div>
      <div class="grid">
        <div class="fld"><label>Opening Balance</label><input id="hr_lo" type="number" step="0.5" value="${esc(u.leaveOpening ?? 0)}"${dis}></div>
        <div class="fld"><label>Annual Entitlement</label><input id="hr_la" type="number" step="0.5" value="${esc(u.leaveAnnual ?? 14)}"${dis}></div>
        <div class="fld"><label>Casual Entitlement</label><input id="hr_lc" type="number" step="0.5" value="${esc(u.leaveCasual ?? 8)}"${dis}></div>
        <div class="fld"><label>Sick Entitlement</label><input id="hr_ls" type="number" step="0.5" value="${esc(u.leaveSick ?? 8)}"${dis}></div>
        <div class="fld"><label>Carried Forward</label><input id="hr_lcf" type="number" step="0.5" value="${esc(u.leaveCarryForward ?? 0)}"${dis}></div>
        <div class="fld"><label>HR Leave Adjustment</label><input id="hr_ladj" type="number" step="0.5" value="${esc(u.leaveAdjustment ?? 0)}"${dis}></div>
      </div>
      <div class="grid" style="margin-top:10px">
        <div class="fld" style="grid-column:1/-1"><label>Missing Documents Notes</label><input id="hr_mdocs" value="${esc(u.missingDocs || '')}"${dis}></div>
        ${!readOnly ? `<div class="fld" style="grid-column:1/-1"><label>Upload Supporting HR Document</label><input id="hr_doc_up" type="file" accept=".pdf,.png,.jpg,.jpeg"><div class="meta" id="hr_doc_list">${docs.length ? `Uploaded (${docs.length}): ` + docs.map(d => esc(d.name)).join(', ') : 'None uploaded.'}</div></div>
        <div class="fld" style="grid-column:1/-1"><label>Reason for Change (Required for HR Audit Trail)</label><input id="hr_reason" placeholder="e.g. Updated joining date & CNIC per ICAP record"></div>` : ''}
      </div>
      ${hist.length ? `<div style="margin-top:12px"><div class="lab">HR Audit Trail (Latest ${Math.min(10, hist.length)})</div>
        <div class="scroll" style="max-height:140px"><table class="tbl"><thead><tr><th>When</th><th>By</th><th>Field</th><th>Old → New</th><th>Reason</th></tr></thead>
        <tbody>${hist.slice(0, 10).map(h => `<tr><td class="mono">${esc((h.timestamp||'').replace('T',' ').slice(0,16))}</td><td>${esc(h.changedBy)}</td><td class="mono">${esc(h.field)}</td><td class="meta">${esc(h.oldValue||'—')} → <b>${esc(h.newValue||'—')}</b></td><td class="meta">${esc(h.reason||'')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" data-act="modal-close">Close</button>
        ${!readOnly ? `<button type="button" class="btn primary" data-act="hr-save" data-arg="${esc(u.id)}">Save HR Record</button>` : ''}
      </div></div>`);
  }

  // =========================================================================
  // 2. ACCOUNTS OFFICER: ACCOUNTS DASHBOARD & BANK RECEIPT RECONCILIATION
  // =========================================================================
  function renderAccountsDashboard() {
    const db = state.db;
    const cur = db.settings.currency || 'PKR';
    const validInvs = db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled');
    const totalBilled = validInvs.reduce((s, i) => s + invoiceTotals(i).total, 0);
    const confirmedRec = db.receipts.filter(r => !r.verificationStatus || r.verificationStatus === 'Verified' || r.verificationStatus === 'Reconciled')
      .reduce((s, r) => s + num(r.amount), 0);
    const pendingRec = db.receipts.filter(r => r.verificationStatus === 'Pending Verification')
      .reduce((s, r) => s + num(r.amount), 0);
    const outstanding = validInvs.reduce((s, i) => s + invoiceTotals(i).balance, 0);
    const overdue = validInvs.filter(i => invoiceTotals(i).state === 'overdue').reduce((s, i) => s + invoiceTotals(i).balance, 0);
    const unmatchedBank = (db.bankStatements || []).filter(b => b.status === 'Unmatched').length;

    document.getElementById('dashboard').innerHTML = `
      <div class="panel-head">
        <div><h2>Accounts &amp; Billing Dashboard — ${esc(state.user.fullName)}</h2><div class="sub">Invoicing, Receipt Verification, Bank Reconciliation &amp; Receivables (${esc(cur)}).</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn primary small" data-act="go" data-arg="inv">Generate Invoice</button>
          <button type="button" class="btn small" data-act="go" data-arg="rec">Record Receipt</button>
          <button type="button" class="btn small" data-act="go" data-arg="recon">Bank Reconciliation</button>
          <button type="button" class="btn small" data-act="go" data-arg="rep">Accounts Reports</button>
        </div>
      </div>
      <div class="body">
        <div class="cols">
          <div class="tile info"><b>${fmtNum(totalBilled)}</b><span>Total Billed (${esc(cur)})</span></div>
          <div class="tile good"><b>${fmtNum(confirmedRec)}</b><span>Confirmed Collections</span></div>
          <div class="tile warn"><b>${fmtNum(pendingRec)}</b><span>Pending Bank Verification</span></div>
          <div class="tile"><b>${fmtNum(outstanding)}</b><span>Outstanding Receivables</span></div>
          <div class="tile crit"><b>${fmtNum(overdue)}</b><span>Overdue Receivables</span></div>
          <div class="tile warn"><b>${unmatchedBank}</b><span>Unmatched Bank Credits</span></div>
        </div>
      </div>`;
  }

  function renderBankRecon() {
    const db = state.db;
    const txs = (db.bankStatements || []).slice().sort((a, b) => (b.txDate || '').localeCompare(a.txDate || ''));
    const logs = (db.reconciliationLogs || []).slice().sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    const pendingRecs = db.receipts.filter(r => r.verificationStatus === 'Pending Verification');

    document.getElementById('reconPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Bank Receipt Reconciliation</h2><div class="sub">Import bank statements (Excel/CSV), verify payment confirmations, detect duplicates &amp; reconcile receipts.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small" data-act="recon-tpl">Download Bank Statement Template</button>
          <button type="button" class="btn primary small" data-act="recon-xlsx">Export Reconciliation Report (Excel)</button>
        </div>
      </div>
      <div class="body">
        <fieldset>
          <legend>Step 1: Import Bank Statement (Excel XLSX / XLS / CSV)</legend>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input type="file" id="bankStmtFile" accept=".xlsx,.xls,.csv,text/csv" style="max-width:420px">
            <span class="meta">Columns: Date, Description, Reference, Credit Amount, Bank Name. Duplicates are flagged automatically.</span>
          </div>
        </fieldset>

        ${pendingRecs.length ? `
        <fieldset>
          <legend>Receipts Pending Bank Verification (${pendingRecs.length})</legend>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Receipt #</th><th>Date</th><th>Client</th><th>Source</th><th>Reference</th><th class="n">Amount</th><th>Actions</th></tr></thead>
            <tbody>${pendingRecs.map(r => `<tr>
              <td class="mono"><b>${esc(r.number)}</b></td><td>${fmtDate(r.date)}</td><td>${esc(clientName(r.clientId))}</td>
              <td>${esc(r.sourceType || 'Payment Confirmation')}</td><td class="mono">${esc(r.reference || '—')}</td>
              <td class="n"><b>${fmtNum(r.amount)}</b></td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small good" data-act="rec-verify" data-arg="${esc(r.id)}:Verified">Verify</button>
                <button type="button" class="btn small primary" data-act="rec-verify" data-arg="${esc(r.id)}:Reconciled">Mark Reconciled</button>
                <button type="button" class="btn small danger" data-act="rec-verify" data-arg="${esc(r.id)}:Rejected">Reject</button>
              </td>
            </tr>`).join('')}</tbody>
          </table></div>
        </fieldset>` : ''}

        <fieldset>
          <legend>Imported Bank Statement Credits (${txs.length})</legend>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Date</th><th>Bank</th><th>Description</th><th>Reference</th><th class="n">Credit Amount</th><th>Status</th><th>Match / Reconcile</th></tr></thead>
            <tbody>${txs.length ? txs.map(b => `<tr>
              <td class="mono">${fmtDate(b.txDate)}</td><td>${esc(b.bankName || 'Bank')}</td><td>${esc(b.description)}</td>
              <td class="mono">${esc(b.reference || '—')}</td><td class="n"><b>${fmtNum(b.amount)}</b></td>
              <td><span class="pill ${b.status === 'Reconciled' ? 'good' : (b.status === 'Duplicate' ? 'crit' : 'warn')}">${esc(b.status)}</span></td>
              <td>${b.status === 'Unmatched' ? `<button type="button" class="btn small primary" data-act="recon-match-modal" data-arg="${esc(b.id)}">Match &amp; Reconcile</button>` : (b.matchedReceiptId ? `<span class="meta mono">Linked</span>` : '—')}</td>
            </tr>`).join('') : '<tr><td colspan="7" class="empty">No bank statement transactions imported yet. Upload an Excel or CSV bank statement above.</td></tr>'}</tbody>
          </table></div>
        </fieldset>

        <fieldset>
          <legend>Reconciliation Audit Trail (${logs.length})</legend>
          <div class="scroll" style="max-height:220px"><table class="tbl">
            <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th class="n">Amount</th><th>Details</th></tr></thead>
            <tbody>${logs.length ? logs.slice(0, 50).map(l => `<tr>
              <td class="mono">${esc((l.timestamp||'').replace('T',' ').slice(0,19))}</td><td>${esc(l.userName)}</td>
              <td class="mono">${esc(l.action)}</td><td class="n">${fmtNum(l.amount)}</td><td class="meta">${esc(l.details)}</td>
            </tr>`).join('') : '<tr><td colspan="5" class="empty">No reconciliations recorded yet.</td></tr>'}</tbody>
          </table></div>
        </fieldset>
      </div>`;
  }

  // =========================================================================
  // EVENTS
  // =========================================================================
  let pendingHrDoc = null;
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'hr_doc_up' && t.files && t.files[0]) {
      const f = t.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        pendingHrDoc = { name: f.name, uploadedAt: todayISO(), dataUri: reader.result };
        const el = document.getElementById('hr_doc_list');
        if (el) el.textContent = `Ready to attach: ${f.name}`;
      };
      reader.readAsDataURL(f);
      return;
    }
    if (t.id === 'bankStmtFile' && t.files && t.files[0]) {
      const file = t.files[0];
      try {
        let rows = [];
        if (/\.(xlsx|xls)$/i.test(file.name) && window.XLSX) {
          const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
          rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        } else {
          rows = (await file.text()).split(/\r?\n/).filter(Boolean).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '').trim()));
        }
        let added = 0, dups = 0;
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i]; if (!r || r.length < 4) continue;
          const dt = String(r[0] || '').trim(), desc = String(r[1] || '').trim(), ref = String(r[2] || '').trim();
          const amt = num(String(r[3] || '').replace(/,/g, ''));
          const bank = String(r[4] || 'UBL Current').trim();
          if (!dt || amt <= 0) continue;
          const isDup = (state.db.bankStatements || []).some(b => b.txDate === dt && Math.abs(num(b.amount) - amt) < 0.01 && b.reference === ref);
          state.db.bankStatements.push({ id: uid('btx'), importDate: todayISO(), bankName: bank, txDate: dt, description: desc, reference: ref, amount: amt, matchedReceiptId: '', status: isDup ? 'Duplicate' : 'Unmatched' });
          if (isDup) dups++; else added++;
        }
        await saveDb('BANK_STATEMENT_IMPORT', 'bankStatement', file.name, `Imported ${added} credit(s), ${dups} duplicate(s) from ${file.name}`);
        renderBankRecon();
        showToast(`Bank statement imported: ${added} unmatched credit(s), ${dups} duplicate(s).`);
      } catch (err) { showToast(`Bank import failed: ${err.message}`); }
      t.value = '';
    }
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !el.dataset.act) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';

    if (act === 'hr-edit-modal') { pendingHrDoc = null; openHrProfileModal(arg, false); }
    if (act === 'hr-view-modal') { openHrProfileModal(arg, true); }
    if (act === 'hr-corr-modal') {
      showModal(`<div role="dialog" aria-modal="true"><h3>Request Personal Information Correction</h3>
        <p class="meta">Employees cannot directly edit HR-controlled records. Your request will be sent to the HR Officer (Rehman Shafiq) for verification and update.</p>
        <div class="grid" style="margin-top:10px">
          <div class="fld"><label>Field to Update</label><select id="hc_field">${['Contact Number','Email Address','Residential Address','CNIC Number','Emergency Contact','Educational / Professional Qualifications','Joining Date / Other'].map(f=>`<option>${f}</option>`).join('')}</select></div>
          <div class="fld"><label>Requested New Value</label><input id="hc_val" placeholder="Enter corrected value"></div>
          <div class="fld" style="grid-column:1/-1"><label>Reason / Supporting Details</label><textarea id="hc_rsn"></textarea></div>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="hr-corr-submit">Submit to HR</button></div></div>`);
    }
    if (act === 'hr-corr-submit') {
      const val = document.getElementById('hc_val').value.trim();
      if (!val) { showToast('Enter the requested new value.'); return; }
      try {
        await api('/api/staff/correction-request', { method: 'POST', body: JSON.stringify({ field: document.getElementById('hc_field').value, requestedValue: val, reason: document.getElementById('hc_rsn').value.trim() }) });
        await loadDb(); closeModal(); showToast('Correction request submitted to HR Officer.');
      } catch (err) { showToast(err.message); }
    }
    if (act === 'hr-corr-resolve') {
      const [cid, st] = arg.split(':');
      try {
        await api('/api/staff/correction-request', { method: 'POST', body: JSON.stringify({ action: 'resolve', id: cid, status: st }) });
        await loadDb(); renderHrDashboard(); showToast(`Correction request marked ${st}.`);
      } catch (err) { showToast(err.message); }
    }
    if (act === 'hr-dept-xlsx') {
      const m = {};
      for (const u of (state.db.users || []).filter(x => !x.deleted)) {
        const d = u.department || 'Unassigned';
        if (!m[d]) m[d] = { tot:0, act:0, inact:0, miss:0 };
        m[d].tot++; if (u.active !== false) m[d].act++; else m[d].inact++;
        if (u.active !== false && !staffCompleteness(u).isComplete) m[d].miss++;
      }
      exportExcelWorkbook(`TFCO-Department-HR-Report-${todayISO()}.xls`, [{ name:'Department HR', headers:['Department','Total','Active','Inactive','Incomplete Profiles'], rows:Object.entries(m).map(([k,v])=>[k,v.tot,v.act,v.inact,v.miss]) }]);
      showToast('Department-Wise HR Report downloaded.');
    }
    if (act === 'hr-save') {
      const u = (state.db.users || []).find(x => x.id === arg);
      if (!u) return;
      const docs = (u.supportingDocs || []).slice();
      if (pendingHrDoc) { docs.push(pendingHrDoc); pendingHrDoc = null; }
      try {
        state.db.users = await api('/api/staff/profile', {
          method: 'POST',
          body: JSON.stringify({
            id: arg, fullName: document.getElementById('hr_name').value.trim(),
            designation: document.getElementById('hr_des').value.trim(),
            department: document.getElementById('hr_dept').value.trim(),
            joiningDate: document.getElementById('hr_join').value,
            commencementDate: document.getElementById('hr_comm').value,
            probationPeriod: document.getElementById('hr_prob').value.trim(),
            confirmationDate: document.getElementById('hr_conf').value,
            mobile: document.getElementById('hr_mob').value.trim(),
            email: document.getElementById('hr_email').value.trim(),
            dob: document.getElementById('hr_dob').value,
            cnic: document.getElementById('hr_cnic').value.trim(),
            emergencyContact: document.getElementById('hr_emerg').value.trim(),
            reportingManager: document.getElementById('hr_mgr').value.trim(),
            employmentStatus: document.getElementById('hr_st').value,
            residentialAddress: document.getElementById('hr_addr').value.trim(),
            employmentHistory: document.getElementById('hr_ehist').value.trim(),
            educationalQual: document.getElementById('hr_edu').value.trim(),
            professionalQual: document.getElementById('hr_prof').value.trim(),
            professionalMembership: document.getElementById('hr_mem').value.trim(),
            leaveOpening: num(document.getElementById('hr_lo').value),
            leaveAnnual: num(document.getElementById('hr_la').value),
            leaveCasual: num(document.getElementById('hr_lc').value),
            leaveSick: num(document.getElementById('hr_ls').value),
            leaveCarryForward: num(document.getElementById('hr_lcf').value),
            leaveAdjustment: num(document.getElementById('hr_ladj').value),
            missingDocs: document.getElementById('hr_mdocs').value.trim(),
            reason: document.getElementById('hr_reason').value.trim() || 'HR record update',
            supportingDocs: docs
          })
        });
        await loadDb();
        closeModal();
        if (state.ui.tab === 'dash') renderHrDashboard();
        if (state.ui.tab === 'staff' && window.TFCO_V4) window.TFCO_V4.renderTab('staff');
        showToast('Employee HR profile updated with audit trail.');
      } catch (err) { showToast(err.message); }
    }
    if (act === 'hr-missing-xlsx') {
      const rows = (state.db.users || []).filter(u => !u.deleted && u.active !== false).map(u => {
        const c = staffCompleteness(u);
        return [u.staffId || '', u.fullName, u.designation || '', u.department || '', u.mobile || '', u.email || '', u.cnic || '', c.pct, c.missing.join(', ') || 'Complete'];
      });
      exportExcelWorkbook(`TFCO-Missing-Staff-Info-${todayISO()}.xls`, [{ name: 'Missing Staff Info', headers: ['Emp ID','Name','Designation','Department','Mobile','Email','CNIC','Completeness %','Missing Fields'], rows }]);
      showToast('Missing Staff Info Excel downloaded.');
    }
    if (act === 'rec-verify') {
      const [rid, status] = arg.split(':');
      const r = state.db.receipts.find(x => x.id === rid);
      if (!r) return;
      r.verificationStatus = status;
      state.db.reconciliationLogs.unshift({ id: uid('rlog'), timestamp: new Date().toISOString(), userName: state.user.fullName, action: `RECEIPT_${status.toUpperCase()}`, bankTxId: '', receiptId: r.id, invoiceId: r.invoiceId || '', amount: num(r.amount), details: `${r.number} marked ${status}` });
      await saveDb('RECEIPT_VERIFIED', 'receipt', r.id, `${r.number} -> ${status}`);
      T.renderHeader(); renderBankRecon(); showToast(`Receipt ${r.number} marked ${status}.`);
    }
    if (act === 'recon-match-modal') {
      const b = (state.db.bankStatements || []).find(x => x.id === arg);
      if (!b) return;
      const openInvs = state.db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled' && invoiceTotals(i).balance > 0.005);
      const pendRecs = state.db.receipts.filter(r => r.verificationStatus === 'Pending Verification');
      showModal(`<div role="dialog" aria-modal="true"><h3>Match &amp; Reconcile Bank Credit</h3>
        <div class="meta" style="margin:8px 0"><b>${fmtDate(b.txDate)}</b> · ${esc(b.description)} · Ref: <span class="mono">${esc(b.reference || '—')}</span> · Amount: <b>${fmtNum(b.amount)}</b></div>
        <div class="grid">
          <div class="fld" style="grid-column:1/-1"><label>Option A: Match Existing Pending Receipt</label>
            <select id="rm_rec"><option value="">— Or allocate directly to an invoice below —</option>
              ${pendRecs.map(r => `<option value="${esc(r.id)}">${esc(r.number)} · ${esc(clientName(r.clientId))} · ${fmtNum(r.amount)}</option>`).join('')}
            </select>
          </div>
          <div class="fld" style="grid-column:1/-1"><label>Option B: Create Reconciled Receipt Against Invoice</label>
            <select id="rm_inv"><option value="">Select open invoice</option>
              ${openInvs.map(i => `<option value="${esc(i.id)}">${esc(i.number)} · ${esc(clientName(i.clientId))} (Bal ${fmtNum(invoiceTotals(i).balance)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn" data-act="modal-close">Cancel</button>
          <button type="button" class="btn primary" data-act="recon-commit" data-arg="${esc(b.id)}">Confirm Reconciliation</button>
        </div></div>`);
    }
    if (act === 'recon-commit') {
      const b = (state.db.bankStatements || []).find(x => x.id === arg);
      if (!b) return;
      const rid = document.getElementById('rm_rec').value, iid = document.getElementById('rm_inv').value;
      if (!rid && !iid) { showToast('Select either a pending receipt or an open invoice.'); return; }
      if (rid) {
        const r = state.db.receipts.find(x => x.id === rid);
        if (r) { r.verificationStatus = 'Reconciled'; b.matchedReceiptId = r.id; b.status = 'Reconciled'; }
      } else {
        const inv = state.db.invoices.find(x => x.id === iid);
        const nr = {
          id: uid('rct'), number: nextNumber(state.db.settings.rctPrefix || 'RCT', state.db.receipts),
          clientId: inv.clientId, invoiceId: inv.id, date: b.txDate, amount: num(b.amount), wht: 0,
          mode: 'Bank transfer', reference: b.reference, sourceType: 'Bank Statement',
          verificationStatus: 'Reconciled', recordedBy: state.user.fullName, recordedDate: todayISO(),
          accountId: (state.db.settings.accounts[0] && state.db.settings.accounts[0].id) || '',
          currency: inv.currency || state.db.settings.currency, notes: `Reconciled from bank statement: ${b.description}`
        };
        state.db.receipts.push(nr);
        if (window.TFCO_ENH && window.TFCO_ENH.calculateCommissionForReceipt) window.TFCO_ENH.calculateCommissionForReceipt(nr);
        b.matchedReceiptId = nr.id; b.status = 'Reconciled';
      }
      state.db.reconciliationLogs.unshift({ id: uid('rlog'), timestamp: new Date().toISOString(), userName: state.user.fullName, action: 'RECONCILED', bankTxId: b.id, receiptId: b.matchedReceiptId, invoiceId: iid || '', amount: num(b.amount), details: `Reconciled bank ref ${b.reference || b.description}` });
      await saveDb('BANK_RECONCILED', 'bankStatement', b.id, `Reconciled ${fmtNum(b.amount)}`);
      closeModal(); T.renderHeader(); renderBankRecon(); showToast('Bank credit reconciled.');
    }
    if (act === 'recon-tpl') {
      const h = ['Date','Description','Reference','Credit Amount','Bank Name'];
      const s = [todayISO(),'IBFT From ABC','FT-2026-9981',28750,'UBL Current'];
      if (window.XLSX) {
        const wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet([h, s]), 'BankStatement');
        window.XLSX.writeFile(wb, 'TFCO-Bank-Statement-Template.xlsx');
      }
      showToast('Bank statement template downloaded.');
    }
    if (act === 'recon-xlsx') {
      const rows = (state.db.bankStatements || []).map(b => [fmtDate(b.txDate), b.bankName, b.description, b.reference, num(b.amount), b.status]);
      exportExcelWorkbook(`TFCO-Bank-Reconciliation-${todayISO()}.xls`, [{ name: 'Bank Reconciliation', headers: ['Date','Bank','Description','Reference','Amount','Status'], rows }]);
      showToast('Bank Reconciliation Excel downloaded.');
    }
  });

  function renderTab(tab) { if (tab === 'recon') renderBankRecon(); }
  return { renderTab, renderHrDashboard, renderAccountsDashboard };
})();
