/* TANVEER FAISAL & CO. — CRM Enhancements (Modules 1-6)
 * Module 1: Referral Fee & 3-Year Commission Management (Total Fee & Net Profit, Ledger, Payments, Vouchers)
 * Module 2: Client Ownership & Relationship Management (Master, Transfers, History)
 * Module 3: Calendar, Reminders & Staff Follow-Ups (Month/Week/Day/Employee/Client/Overdue, Drag-and-Drop, .ics)
 * Module 4: Dedicated Client Import (22-field Mapping, Merge/Update/Skip, History) & Completeness Tracking
 * Module 5: Integrated Management Dashboard with Multi-Dimensional Filters
 * Module 6: All Referral, Ownership, Calendar & Missing Information Reports (Excel, CSV, PDF)
 */
window.TFCO_ENH = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, clone, uid, num, fmtNum, toISO, todayISO, parseISO, addDays, addMonths, diffDays, fmtDate,
          can, clientName, userName, showToast, showModal, closeModal, downloadFile, toCsv, exportExcelWorkbook,
          saveDb, invoiceTotals, nextNumber } = T;

  const CAL_CATEGORIES = [
    'Client Follow-Up','Document Collection','Payment Follow-Up','Tax Compliance','SECP Compliance',
    'Audit Assignment','Financial Reporting','Client Meeting','Internal Review','Missing Information','Other'
  ];
  const CAL_STATUSES = ['Not Started','In Progress','Awaiting Client','Follow-Up Required','Completed','Overdue','Cancelled'];

  const IMPORT_FIELDS = [
    ['id','Client ID'], ['name','Client Name'], ['legalName','Legal Entity Name'], ['entity','Client Type'],
    ['ntn','NTN'], ['strn','STRN'], ['secpRegNo','SECP Registration Number'], ['incorporationDate','Incorporation Date'],
    ['registeredAddress','Registered Address'], ['address','Business Address'], ['contactName','Contact Person'],
    ['contactPhone','Mobile Number'], ['contactEmail','Email Address'], ['businessSector','Business Sector'],
    ['ownerName','Client Owner'], ['relationshipManager','Relationship Manager'], ['assignedEmployee','Assigned Employee'],
    ['referringPartnerName','Referring Person'], ['engagementType','Engagement Type'], ['engagementStartDate','Engagement Start Date'],
    ['clientStatus','Client Status'], ['remarks','Remarks']
  ];

  const FIELD_LABELS = {
    name:'Client Name', ntn:'NTN', strn:'STRN', secpRegNo:'SECP Registration No.',
    registeredAddress:'Registered Address', address:'Business Address', contactName:'Contact Person',
    contactPhone:'Mobile Number', contactEmail:'Contact Email', ownerId:'Client Owner',
    relationshipManager:'Relationship Manager', assignedEmployee:'Assigned Employee', businessSector:'Business Sector'
  };

  const eui = {
    refTab: 'partners', // partners | agreements | ledger | payments | owners
    calView: 'month',   // month | week | day | employee | client | overdue
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    calEmpFilter: '',
    calClientFilter: '',
    impFileName: '',
    impRawHeaders: [],
    impRawRows: [],
    impMapping: {},
    impPreview: [],
    dashFilter: { from: '', to: '', clientId: '', ownerId: '', empId: '', partnerId: '', taskStatus: '' },
    repGroup: 'core'    // core | referral | ownership | calendar | missing
  };

  // =========================================================================
  // HELPERS: OWNERS, REFERRAL PARTNERS, COMPLETENESS
  // =========================================================================
  function ownerObj(id) { return (state.db.clientOwners || []).find(o => o.id === id) || null; }
  function ownerName(id) { const o = ownerObj(id); return o ? o.name : 'Unassigned'; }
  function partnerObj(id) { return (state.db.referralPartners || []).find(p => p.id === id) || null; }
  function partnerName(id) { const p = partnerObj(id); return p ? p.name : '—'; }

  function clientCompleteness(c) {
    const cfg = state.db.settings.completenessConfig || {};
    let group = 'company';
    if (c.entity === 'individual') group = 'individual';
    else if (c.entity === 'aop' || c.entity === 'trust') group = 'aop';
    else if (c.entity === 'foreign') group = 'foreign';
    const required = cfg[group] || ['name','ntn','registeredAddress','contactName','contactEmail','ownerId','relationshipManager'];
    const missing = [];
    for (const f of required) {
      let val = c[f];
      if (f === 'registeredAddress') val = c.registeredAddress || c.address;
      if (f === 'relationshipManager') val = c.relationshipManager || c.manager;
      if (!val || !String(val).trim()) missing.push(f);
    }
    const pct = required.length ? Math.round(((required.length - missing.length) / required.length) * 100) : 100;
    return { required, missing, missingLabels: missing.map(k => FIELD_LABELS[k] || k), pct, isComplete: missing.length === 0 };
  }

  function agreementExpiryDate(ag) {
    const start = parseISO(ag.commencementDate);
    if (!start) return null;
    const yrs = Math.max(1, num(ag.maxYears || 3));
    return addDays(new Date(start.getFullYear() + yrs, start.getMonth(), start.getDate()), -1);
  }

  function getReferralYear(ag, refDateISO) {
    const start = parseISO(ag.commencementDate);
    const refD = parseISO(refDateISO) || parseISO(todayISO());
    if (!start || !refD || refD < start) return 0;
    const maxY = Math.max(1, num(ag.maxYears || 3));
    for (let y = 1; y <= maxY; y++) {
      const end = new Date(start.getFullYear() + y, start.getMonth(), start.getDate());
      if (refD < end) return y;
    }
    return maxY + 1; // Expired (Year 4+)
  }

  function getRateForYear(ag, yr) {
    if (yr === 1) return num(ag.year1Pct ?? 20);
    if (yr === 2) return num(ag.year2Pct ?? 15);
    if (yr === 3) return num(ag.year3Pct ?? 10);
    return 0; // Year 4 onward = 0%
  }

  function partnerTotals(partnerId) {
    const entries = (state.db.commissionLedger || []).filter(l => l.partnerId === partnerId && l.status !== 'Expired');
    const earned = entries.reduce((s, l) => s + num(l.commissionEarned), 0);
    const paid = entries.reduce((s, l) => s + num(l.commissionPaid), 0);
    const outstanding = Math.max(0, earned - paid);
    const clients = new Set((state.db.referralAgreements || []).filter(a => a.partnerId === partnerId).map(a => a.clientId));
    return { earned, paid, outstanding, clientCount: clients.size };
  }

  // =========================================================================
  // MODULE 1.4: AUTOMATIC RECEIPT -> REFERRAL COMMISSION CALCULATION
  // =========================================================================
  function calculateCommissionForReceipt(receipt) {
    if (!receipt || !receipt.clientId) return null;
    const agreements = (state.db.referralAgreements || []).filter(a => a.clientId === receipt.clientId && a.status === 'Active');
    if (!agreements.length) return null;

    let totalCreated = 0, createdCount = 0;
    const inv = state.db.invoices.find(i => i.id === receipt.invoiceId);
    const receiptSettled = num(receipt.amount) + num(receipt.wht);
    if (receiptSettled <= 0) return null;

    for (const ag of agreements) {
      // Prevent duplicate calculation for same receipt + agreement
      const exists = (state.db.commissionLedger || []).some(l => l.receiptId === receipt.id && l.agreementId === ag.id && !l.isReversal);
      if (exists) continue;

      const refYear = getReferralYear(ag, receipt.date);
      const maxY = num(ag.maxYears || 3);
      if (refYear === 0) continue; // Receipt before agreement commencement
      if (refYear > maxY) {
        // Post-expiry receipt: log 0% expired record for auditability
        state.db.commissionLedger.push({
          id: uid('cl'), date: receipt.date, clientId: receipt.clientId, partnerId: ag.partnerId,
          agreementId: ag.id, invoiceId: receipt.invoiceId || '', receiptId: receipt.id,
          clientPaymentReceived: receiptSettled, eligibleBase: 0, referralYear: refYear,
          ratePct: 0, commissionEarned: 0, commissionPaid: 0, status: 'Expired',
          note: `Receipt after ${maxY}-year referral expiry (Year ${refYear} = 0%).`, isReversal: false, parentId: ''
        });
        continue;
      }

      const ratePct = getRateForYear(ag, refYear);
      let eligibleBase = receiptSettled;
      let status = 'Accrued';
      let note = '';

      if (ag.basis === 'Net Profit') {
        const eng = inv && inv.engagementId
          ? state.db.engagements.find(e => e.id === inv.engagementId)
          : state.db.engagements.find(e => e.clientId === receipt.clientId);
        const hasCosts = eng && (num(eng.directCosts) > 0 || num(eng.allocatedCosts) > 0);
        if (!eng || !hasCosts) {
          eligibleBase = 0;
          status = 'Pending Calculation';
          note = 'Net Profit basis requires supporting engagement direct/allocated cost records.';
        } else {
          const invTot = inv ? invoiceTotals(inv) : { subtotal: num(eng.feeAmount), total: num(eng.feeAmount) };
          const revBase = ag.includeTax ? invTot.total : invTot.subtotal;
          const costs = (ag.deductDirectCosts !== false ? num(eng.directCosts) : 0) + (ag.deductAllocatedCosts !== false ? num(eng.allocatedCosts) : 0);
          const netProfit = Math.max(0, revBase - costs);
          const ratio = invTot.total > 0 ? Math.min(1, receiptSettled / invTot.total) : 1;
          eligibleBase = netProfit * ratio;
          note = `Net Profit basis: Revenue ${fmtNum(revBase)} - Costs ${fmtNum(costs)} × ${(ratio * 100).toFixed(1)}% receipt ratio.`;
        }
      } else {
        // Method A: Total Professional Fee (excludes tax by default)
        if (inv) {
          const t = invoiceTotals(inv);
          if (!ag.includeTax && t.total > 0) {
            eligibleBase = receiptSettled * (t.subtotal / t.total);
            note = 'Total Fee basis (tax excluded proportionately on actual receipt).';
          } else {
            eligibleBase = receiptSettled;
            note = 'Total Fee basis (tax included per agreement).';
          }
        }
      }

      const earned = Math.round(eligibleBase * (ratePct / 100) * 100) / 100;
      state.db.commissionLedger.push({
        id: uid('cl'), date: receipt.date, clientId: receipt.clientId, partnerId: ag.partnerId,
        agreementId: ag.id, invoiceId: receipt.invoiceId || '', receiptId: receipt.id,
        clientPaymentReceived: receiptSettled, eligibleBase: Math.round(eligibleBase * 100) / 100,
        referralYear: refYear, ratePct, commissionEarned: earned, commissionPaid: 0,
        status, note, isReversal: false, parentId: ''
      });
      totalCreated += earned;
      createdCount++;
    }
    return { created: createdCount > 0, amount: totalCreated };
  }

  // =========================================================================
  // MODULE 2 + 4.4: CLIENT PROFILE ENHANCEMENTS (OWNERSHIP & COMPLETENESS)
  // =========================================================================
  function renderClientEnhancements(c, isNew) {
    const comp = clientCompleteness(c);
    const owner = ownerObj(c.ownerId);
    const hist = isNew ? [] : (state.db.ownershipHistory || []).filter(h => h.clientId === c.id);
    const barColor = comp.pct >= 90 ? 'var(--good)' : (comp.pct >= 60 ? 'var(--warn)' : 'var(--crit)');

    const showOwnership = can('ownership:manage') || can('invoices') || ['Administrator','Partner','Executive Director','Manager','Accounts Officer'].includes(state.user && state.user.role);
    return `
      <div class="comp-box">
        <div style="flex:1;min-width:220px">
          <div class="row2">
            <span class="lab" style="margin:0">Client Information Completeness</span>
            <b class="mono" style="color:${barColor}">${comp.pct}%</b>
          </div>
          <div class="bar" style="margin:6px 0"><i style="width:${comp.pct}%;background:${barColor}"></i></div>
          <div class="meta">${comp.isComplete
            ? '<span style="color:var(--good)">All applicable mandatory fields are complete.</span>'
            : `Missing (${comp.missing.length}): <b>${esc(comp.missingLabels.join(', '))}</b>`}</div>
        </div>
        ${!isNew && !comp.isComplete ? `<button type="button" class="btn small" data-act="missing-task" data-arg="${esc(c.id)}">Create missing-info task</button>` : ''}
      </div>

      ${showOwnership ? `<fieldset>
        <legend>Client Ownership &amp; Relationship Management</legend>
        <div class="grid">
          <div class="fld">
            <label for="f_ownerId">Client Owner (Mandatory)</label>
            <select id="f_ownerId" data-f="ownerId"${!isNew && !can('ownership:manage') ? ' disabled' : ''}>
              <option value="">Select Client Owner</option>
              ${(state.db.clientOwners || []).filter(o => o.active !== false).map(o => `<option value="${esc(o.id)}"${c.ownerId === o.id ? ' selected' : ''}>${esc(o.name)} (${esc(o.category)})</option>`).join('')}
            </select>
          </div>
          <div class="fld">
            <label>Ownership Category</label>
            <input type="text" value="${esc(owner ? owner.category : 'Not assigned')}" disabled>
          </div>
          <div class="fld">
            <label for="f_rm">Relationship Manager</label>
            <input id="f_rm" type="text" data-f="relationshipManager" value="${esc(c.relationshipManager || c.manager || '')}" placeholder="Manager / Supervisor">
          </div>
          <div class="fld">
            <label for="f_emp">Assigned Employee</label>
            <select id="f_emp" data-f="assignedEmployee">
              <option value="">Unassigned</option>
              ${(state.db.users || []).filter(u => u.active !== false).map(u => `<option value="${esc(u.id)}"${c.assignedEmployee === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}
            </select>
          </div>
          <div class="fld">
            <label for="f_refp">Referring Person / Partner</label>
            <select id="f_refp" data-f="referringPartnerId">
              <option value="">Direct / No Referral</option>
              ${(state.db.referralPartners || []).map(p => `<option value="${esc(p.id)}"${c.referringPartnerId === p.id ? ' selected' : ''}>${esc(p.name)} (${esc(p.code)})</option>`).join('')}
            </select>
            <small>Separate from Client Ownership.</small>
          </div>
          <div class="fld"><label for="f_acq">Date of Client Acquisition</label><input id="f_acq" type="date" data-f="acquisitionDate" value="${esc(c.acquisitionDate || '')}"></div>
          <div class="fld"><label for="f_engStart">Engagement Start Date</label><input id="f_engStart" type="date" data-f="engagementStartDate" value="${esc(c.engagementStartDate || '')}"></div>
          <div class="fld">
            <label for="f_cstatus">Client Status</label>
            <select id="f_cstatus" data-f="clientStatus">
              ${['Active','Inactive','On Hold','Closed'].map(st => `<option${(c.clientStatus || 'Active') === st ? ' selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
        </div>
        ${!isNew && can('ownership:manage') ? `
        <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
          <button type="button" class="btn small" data-act="own-transfer-modal" data-arg="${esc(c.id)}">Transfer client ownership</button>
          <span class="meta">${hist.length} transfer record(s)</span>
        </div>` : ''}
      </fieldset>` : ''}`;
  }

  function syncMissingInfoTasks(client) {
    const comp = clientCompleteness(client);
    for (const ct of (state.db.calendarTasks || [])) {
      if (ct.clientId === client.id && ct.category === 'Missing Information' && ct.status !== 'Completed' && ct.status !== 'Cancelled') {
        const stillMissing = (ct.missingFields || []).filter(f => comp.missing.includes(f));
        if (stillMissing.length === 0) {
          ct.status = 'Completed';
          ct.completionDate = todayISO();
          ct.followUpNotes = (ct.followUpNotes ? ct.followUpNotes + ' | ' : '') + 'All requested client fields completed.';
        } else if (stillMissing.length < (ct.missingFields || []).length) {
          ct.missingFields = stillMissing;
          ct.description = `Remaining missing fields: ${stillMissing.map(f => FIELD_LABELS[f] || f).join(', ')}`;
        }
      }
    }
  }

  // =========================================================================
  // MODULE 1 UI: REFERRALS, AGREEMENTS, LEDGER, PAYMENTS & OWNERSHIP MASTER
  // =========================================================================
  function renderReferrals() {
    const db = state.db;
    const cur = db.settings.currency || 'PKR';
    const sub = eui.refTab;
    let body = '';

    if (sub === 'partners') {
      const rows = db.referralPartners || [];
      body = `
        <div class="row2"><h3 style="font-size:15px">Referral Partner Master (${rows.length})</h3>
          ${can('referrals:write') ? '<button type="button" class="btn primary small" data-act="rp-modal">+ New Referral Partner</button>' : ''}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>ID</th><th>Partner Name</th><th>Type</th><th>Mobile / Email</th><th>NTN</th><th>Agreement</th><th>Status</th><th class="n">Clients</th><th class="n">Earned</th><th class="n">Paid</th><th class="n">Outstanding</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map(p => {
            const pt = partnerTotals(p.id);
            return `<tr>
              <td class="mono">${esc(p.code)}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.type)}</td>
              <td>${esc(p.mobile || '')}<div class="meta">${esc(p.email || '')}</div></td>
              <td class="mono">${esc(p.ntn || '')}</td>
              <td>${fmtDate(p.agreementDate)}<div class="meta">${esc(p.agreementRef || '')}</div></td>
              <td><span class="pill ${p.status === 'Active' ? 'good' : 'mute'}">${esc(p.status)}</span></td>
              <td class="n">${pt.clientCount}</td><td class="n">${fmtNum(pt.earned)}</td><td class="n">${fmtNum(pt.paid)}</td><td class="n"><b>${fmtNum(pt.outstanding)}</b></td>
              <td>${can('referrals:write') ? `<button type="button" class="btn small" data-act="rp-modal" data-arg="${esc(p.id)}">Edit</button>` : ''}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="12" class="empty">No referral partners added yet. Click "+ New Referral Partner" to begin.</td></tr>'}</tbody>
        </table></div>`;
    } else if (sub === 'agreements') {
      const rows = db.referralAgreements || [];
      const today = parseISO(todayISO());
      body = `
        <div class="row2"><h3 style="font-size:15px">3-Year Referral Agreements (${rows.length})</h3>
          ${can('referrals:write') ? '<button type="button" class="btn primary small" data-act="ra-modal">+ New Referral Agreement</button>' : ''}
        </div>
        <div class="meta">Three-year maximum enforced automatically (Year 4+ = 0%) unless formally amended by Administrator.</div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Partner</th><th>Client</th><th>Basis</th><th>Commencement</th><th>Expiry Date</th><th>Current Yr</th><th>Rates (Y1/Y2/Y3)</th><th>Status</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map(a => {
            const exp = agreementExpiryDate(a);
            const yr = getReferralYear(a, todayISO());
            const daysLeft = exp ? diffDays(exp, today) : 0;
            const stBadge = yr > num(a.maxYears || 3) ? '<span class="pill mute">Expired</span>' : (daysLeft <= 30 ? `<span class="pill warn">Expiring (${daysLeft}d)</span>` : `<span class="pill good">${esc(a.status)}</span>`);
            return `<tr>
              <td><b>${esc(partnerName(a.partnerId))}</b></td><td>${esc(clientName(a.clientId))}</td>
              <td>${esc(a.basis)}</td><td>${fmtDate(a.commencementDate)}</td><td>${exp ? fmtDate(toISO(exp)) : ''}</td>
              <td class="mono">${yr > num(a.maxYears || 3) ? 'Yr 4+ (0%)' : `Year ${yr}`}</td>
              <td class="mono">${num(a.year1Pct)}% / ${num(a.year2Pct)}% / ${num(a.year3Pct)}%</td>
              <td>${stBadge}</td>
              <td>${can('referrals:write') ? `<button type="button" class="btn small" data-act="ra-modal" data-arg="${esc(a.id)}">Edit</button>` : ''}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="9" class="empty">No referral agreements yet.</td></tr>'}</tbody>
        </table></div>`;
    } else if (sub === 'ledger') {
      const rows = (db.commissionLedger || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const totE = rows.reduce((s, r) => s + num(r.commissionEarned), 0);
      const totP = rows.reduce((s, r) => s + num(r.commissionPaid), 0);
      body = `
        <div class="row2"><h3 style="font-size:15px">Referral Commission Ledger (${rows.length})</h3>
          <div class="meta mono">Earned: ${cur} ${fmtNum(totE)} · Paid: ${cur} ${fmtNum(totP)} · Payable: <b>${cur} ${fmtNum(Math.max(0, totE - totP))}</b></div>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Date</th><th>Client</th><th>Partner</th><th>Inv / Rct</th><th class="n">Paid Rcvd</th><th class="n">Base</th><th>Yr / %</th><th class="n">Earned</th><th class="n">Paid</th><th class="n">Outst.</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${rows.length ? rows.map(l => {
            const inv = db.invoices.find(i => i.id === l.invoiceId);
            const rct = db.receipts.find(r => r.id === l.receiptId);
            const out = Math.max(0, num(l.commissionEarned) - num(l.commissionPaid));
            return `<tr>
              <td>${fmtDate(l.date)}</td><td>${esc(clientName(l.clientId))}</td><td><b>${esc(partnerName(l.partnerId))}</b></td>
              <td class="mono">${esc(inv ? inv.number : '—')}<div class="meta">${esc(rct ? rct.number : '—')}</div></td>
              <td class="n">${fmtNum(l.clientPaymentReceived)}</td><td class="n">${fmtNum(l.eligibleBase)}</td>
              <td class="mono">Y${l.referralYear} · ${num(l.ratePct)}%</td>
              <td class="n">${fmtNum(l.commissionEarned)}</td><td class="n">${fmtNum(l.commissionPaid)}</td><td class="n"><b>${fmtNum(out)}</b></td>
              <td><span class="pill ${l.status === 'Paid' ? 'good' : (l.status === 'Reversed' || l.status === 'On Hold' ? 'crit' : 'info')}">${esc(l.status)}</span></td>
              <td style="white-space:nowrap">
                ${can('referrals:approve') && l.status === 'Accrued' ? `<button type="button" class="btn small" data-act="cl-status" data-arg="${esc(l.id)}:Approved">Approve</button> ` : ''}
                ${can('referrals:approve') && !l.isReversal && l.status !== 'Reversed' && l.status !== 'Expired' ? `<button type="button" class="btn small danger" data-act="cl-reverse" data-arg="${esc(l.id)}">Reverse</button>` : ''}
              </td>
            </tr>`;
          }).join('') : '<tr><td colspan="12" class="empty">Commission entries appear automatically when client receipts are recorded for clients with active referral agreements.</td></tr>'}</tbody>
        </table></div>`;
    } else if (sub === 'payments') {
      const rows = (db.commissionPayments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      body = `
        <div class="row2"><h3 style="font-size:15px">Commission Payments &amp; Vouchers (${rows.length})</h3>
          ${can('referrals:write') ? '<button type="button" class="btn primary small" data-act="cp-modal">+ Record Commission Payment</button>' : ''}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Voucher #</th><th>Date</th><th>Referral Partner</th><th class="n">Gross</th><th class="n">WHT</th><th class="n">Net Paid</th><th>Method / Ref</th><th>Approved By</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map(p => `<tr>
            <td class="mono"><b>${esc(p.voucherNo)}</b></td><td>${fmtDate(p.date)}</td><td>${esc(partnerName(p.partnerId))}</td>
            <td class="n">${fmtNum(p.grossCommission)}</td><td class="n">${fmtNum(p.whtAmount)}</td><td class="n"><b>${fmtNum(p.netPaid)}</b></td>
            <td>${esc(p.method)}<div class="meta">${esc(p.bankRef || '')}</div></td><td>${esc(p.approvedBy || '')}</td>
            <td><button type="button" class="btn small" data-act="cp-voucher" data-arg="${esc(p.id)}">Voucher PDF</button></td>
          </tr>`).join('') : '<tr><td colspan="9" class="empty">No commission payments recorded yet.</td></tr>'}</tbody>
        </table></div>`;
    } else {
      // Ownership Master & Transfer History
      const owners = db.clientOwners || [];
      const hist = (db.ownershipHistory || []).slice().sort((a, b) => (b.transferDate || '').localeCompare(a.transferDate || ''));
      body = `
        <div class="row2"><h3 style="font-size:15px">Client Ownership Master (${owners.length})</h3>
          ${can('ownership:manage') ? '<button type="button" class="btn primary small" data-act="own-modal">+ Add Owner</button>' : ''}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Owner ID</th><th>Owner Name</th><th>Category</th><th>Designation</th><th class="n">Clients Owned</th><th>Status</th></tr></thead>
          <tbody>${owners.map(o => {
            const cnt = db.clients.filter(c => c.ownerId === o.id).length;
            return `<tr><td class="mono">${esc(o.code)}</td><td><b>${esc(o.name)}</b></td><td><span class="pill info">${esc(o.category)}</span></td><td>${esc(o.designation)}</td><td class="n">${cnt}</td><td><span class="pill ${o.active !== false ? 'good' : 'mute'}">${o.active !== false ? 'Active' : 'Inactive'}</span></td></tr>`;
          }).join('')}</tbody>
        </table></div>
        <h3 style="font-size:15px;margin-top:8px">Ownership Transfer History (${hist.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Date</th><th>Client</th><th>From Owner</th><th>To Owner</th><th>Reason</th><th>Recorded By</th></tr></thead>
          <tbody>${hist.length ? hist.map(h => `<tr>
            <td>${fmtDate(h.transferDate)}</td><td><b>${esc(clientName(h.clientId))}</b></td>
            <td>${esc(ownerName(h.fromOwnerId))}</td><td>${esc(ownerName(h.toOwnerId))}</td>
            <td>${esc(h.reason)}</td><td>${esc(h.changedBy)}</td>
          </tr>`).join('') : '<tr><td colspan="6" class="empty">No ownership transfers recorded yet.</td></tr>'}</tbody>
        </table></div>`;
    }

    document.getElementById('refPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Referral Fee, Commission &amp; Ownership Management</h2><div class="sub">3-year referral agreements, receipt-linked commissions, WHT payment vouchers &amp; client ownership governance.</div></div>
        <div class="filters">
          ${[['partners','Referral Partners'],['agreements','Agreements (3-Yr)'],['ledger','Commission Ledger'],['payments','Payments & Vouchers'],['owners','Ownership Master']]
            .map(([k, l]) => `<button type="button" class="chip" data-act="ref-tab" data-arg="${k}" aria-pressed="${sub === k}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="body">${body}</div>`;
  }

  // =========================================================================
  // MODULE 3 UI: CALENDAR, REMINDERS & STAFF FOLLOW-UPS (DRAG & DROP + .ICS)
  // =========================================================================
  function renderCalendar() {
    const db = state.db;
    const today = todayISO();
    const all = (db.calendarTasks || []).filter(t => {
      if (eui.calEmpFilter && t.assignedTo !== eui.calEmpFilter) return false;
      if (eui.calClientFilter && t.clientId !== eui.calClientFilter) return false;
      return true;
    });

    let viewHtml = '';
    if (eui.calView === 'month') {
      const y = eui.calYear, m = eui.calMonth;
      const first = new Date(y, m, 1);
      const startDay = first.getDay();
      const startCell = new Date(y, m, 1 - startDay);
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const d = addDays(startCell, i);
        const iso = toISO(d);
        const isOther = d.getMonth() !== m;
        const dayTasks = all.filter(t => t.dueDate === iso);
        const pills = dayTasks.map(t => {
          const isOv = t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today;
          const cls = t.status === 'Completed' ? 'done' : (isOv || t.priority === 'High' ? 'high' : (t.status === 'Awaiting Client' ? 'warn' : ''));
          return `<button type="button" class="cal-pill ${cls}" draggable="true" data-drag-cal="${esc(t.id)}" data-act="cal-edit" data-arg="${esc(t.id)}" title="${esc(t.title)} (${esc(clientName(t.clientId))})">${esc(t.dueTime ? t.dueTime + ' ' : '')}${esc(t.title)}</button>`;
        }).join('');
        cells.push(`<div class="cal-cell${isOther ? ' other' : ''}${iso === today ? ' today' : ''}" data-drop-date="${iso}"><div class="cal-day"><span>${d.getDate()}</span></div>${pills}</div>`);
      }
      viewHtml = `
        <div class="row2">
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="btn small" data-act="cal-prev">← Prev</button>
            <b>${T.MONTHS[m]} ${y}</b>
            <button type="button" class="btn small" data-act="cal-next">Next →</button>
          </div>
          <span class="meta">Drag and drop any task onto another date to reschedule.</span>
        </div>
        <div class="cal-grid">
          ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => `<div class="cal-hdr">${d}</div>`).join('')}
          ${cells.join('')}
        </div>`;
    } else {
      let filtered = all.slice();
      if (eui.calView === 'day') filtered = filtered.filter(t => t.dueDate === today);
      else if (eui.calView === 'week') {
        const wkEnd = toISO(addDays(parseISO(today), 7));
        filtered = filtered.filter(t => t.dueDate >= today && t.dueDate <= wkEnd);
      } else if (eui.calView === 'overdue') {
        filtered = filtered.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today);
      }
      filtered.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
      viewHtml = `
        <div class="scroll"><table class="tbl">
          <thead><tr><th>ID</th><th>Due Date / Time</th><th>Client</th><th>Task &amp; Category</th><th>Assigned To</th><th>Priority</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${filtered.length ? filtered.map(t => {
            const ov = t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate < today;
            return `<tr>
              <td class="mono">${esc(t.taskCode)}</td>
              <td class="mono">${fmtDate(t.dueDate)} ${esc(t.dueTime || '')}${ov ? ' <span class="pill crit">Overdue</span>' : ''}</td>
              <td>${t.clientId ? esc(clientName(t.clientId)) : '—'}</td>
              <td><b>${esc(t.title)}</b><div class="meta">${esc(t.category)}${t.reminderDate ? ` · Reminder ${fmtDate(t.reminderDate)}` : ''}</div></td>
              <td>${esc(userName(t.assignedTo))}</td>
              <td><span class="pill ${t.priority === 'High' ? 'crit' : (t.priority === 'Medium' ? 'warn' : 'mute')}">${esc(t.priority)}</span></td>
              <td><span class="pill ${t.status === 'Completed' ? 'good' : 'info'}">${esc(t.status)}</span></td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small" data-act="cal-edit" data-arg="${esc(t.id)}">Edit</button>
                <button type="button" class="btn small" data-act="cal-ics" data-arg="${esc(t.id)}" title="Download Outlook .ics">ICS</button>
              </td>
            </tr>`;
          }).join('') : '<tr><td colspan="8" class="empty">No tasks in this view.</td></tr>'}</tbody>
        </table></div>`;
    }

    document.getElementById('calPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Calendar, Reminders &amp; Staff Follow-Ups</h2><div class="sub">Schedule client follow-ups, missing-info requests &amp; deadlines with drag-and-drop and Outlook (.ics) export.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn primary small" data-act="cal-new-from" data-arg="manual:">+ New Calendar Task</button>
          <button type="button" class="btn small" data-act="cal-ics-all">Export Outlook (.ics)</button>
        </div>
      </div>
      <div class="body">
        <div class="row2" style="flex-wrap:wrap;gap:10px">
          <div class="filters">
            ${[['month','Monthly'],['week','Weekly'],['day','Daily'],['employee','Employee-Wise'],['client','Client-Wise'],['overdue','Overdue']]
              .map(([k, l]) => `<button type="button" class="chip" data-act="cal-view" data-arg="${k}" aria-pressed="${eui.calView === k}">${l}</button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <select id="calEmpSel" style="width:auto;min-height:32px;font-size:13px">
              <option value="">All Employees</option>
              ${(db.users || []).filter(u => u.active !== false).map(u => `<option value="${esc(u.id)}"${eui.calEmpFilter === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
            <select id="calCliSel" style="width:auto;min-height:32px;font-size:13px">
              <option value="">All Clients</option>
              ${(db.clients || []).map(c => `<option value="${esc(c.id)}"${eui.calClientFilter === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        ${viewHtml}
      </div>`;
  }

  function exportIcs(tasks) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tanveer Faisal & Co.//CRM_TFCO//EN'];
    for (const t of tasks) {
      const dt = (t.dueDate || todayISO()).replace(/-/g, '');
      const tm = (t.dueTime || '09:00').replace(':', '') + '00';
      lines.push('BEGIN:VEVENT', `UID:${t.id}@tfco.pk`, `DTSTART:${dt}T${tm}`, `SUMMARY:${(t.title || '').replace(/[,;]/g, ' ')}`,
        `DESCRIPTION:${(clientName(t.clientId) + ' - ' + (t.description || '')).replace(/\r?\n/g, ' ')}`, 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    downloadFile(`TFCO-Calendar-${todayISO()}.ics`, lines.join('\r\n'), 'text/calendar;charset=utf-8');
    showToast('Outlook / Calendar (.ics) file downloaded.');
  }

  // =========================================================================
  // MODULE 4 UI: DEDICATED CLIENT IMPORT (MAPPING + INCOMPLETE SUPPORT + HISTORY)
  // =========================================================================
  function renderClientImportTab() {
    const hist = (state.db.importHistory || []).slice().sort((a, b) => (b.importDate || '').localeCompare(a.importDate || ''));
    const hasFile = eui.impRawHeaders.length > 0;

    const mapHtml = hasFile ? `
      <fieldset>
        <legend>Step 2: Map Spreadsheet Columns (Auto-Suggested — Editable)</legend>
        <div class="grid">
          ${IMPORT_FIELDS.map(([key, label]) => `
            <div class="fld">
              <label>${esc(label)}</label>
              <select data-imp-map="${key}">
                <option value="-1">— Not mapped —</option>
                ${eui.impRawHeaders.map((h, idx) => `<option value="${idx}"${eui.impMapping[key] === idx ? ' selected' : ''}>${esc(h || `Col ${idx + 1}`)}</option>`).join('')}
              </select>
            </div>`).join('')}
        </div>
        <div style="margin-top:10px"><button type="button" class="btn small primary" data-act="imp-build-preview">Generate Preview &amp; Detect Duplicates</button></div>
      </fieldset>` : '';

    const prevHtml = eui.impPreview.length ? `
      <fieldset>
        <legend>Step 3: Preview (${eui.impPreview.length} rows — Incomplete records are allowed &amp; highlighted)</legend>
        <div class="scroll" style="max-height:320px"><table class="tbl">
          <thead><tr><th>Client Name</th><th>NTN</th><th>SECP</th><th>Completeness</th><th>Missing Fields</th><th>Duplicate Check</th><th>Action</th></tr></thead>
          <tbody>${eui.impPreview.map((r, idx) => `<tr>
            <td><b>${esc(r.client.name)}</b></td><td class="mono">${esc(r.client.ntn || '')}</td><td class="mono">${esc(r.client.secpRegNo || '')}</td>
            <td class="mono">${r.comp.pct}%</td>
            <td class="meta">${r.comp.missingLabels.length ? esc(r.comp.missingLabels.slice(0, 4).join(', ')) : '<span style="color:var(--good)">Complete</span>'}</td>
            <td>${r.dupName ? `<span class="pill warn">Matches "${esc(r.dupName)}"</span>` : '<span class="pill good">New</span>'}</td>
            <td><select data-imp2-act="${idx}" style="min-height:28px;font-size:12px">
              <option value="import"${r.action === 'import' ? ' selected' : ''}>Import New</option>
              ${r.dupId ? `<option value="merge"${r.action === 'merge' ? ' selected' : ''}>Merge (Fill Blanks)</option>` : ''}
              ${r.dupId ? `<option value="update"${r.action === 'update' ? ' selected' : ''}>Update Existing</option>` : ''}
              <option value="skip"${r.action === 'skip' ? ' selected' : ''}>Skip</option>
            </select></td>
          </tr>`).join('')}</tbody>
        </table></div>
        <div style="margin-top:12px"><button type="button" class="btn primary" data-act="imp-commit">Commit Import to Client Database</button></div>
      </fieldset>` : '';

    document.getElementById('importPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Client Database Import &amp; Missing Information Tracking</h2><div class="sub">Upload XLSX, XLS or CSV files. Incomplete client records are imported cleanly and tracked for follow-up.</div></div>
        <button type="button" class="btn small" data-act="imp-tpl-22">Download 22-Field Excel Template</button>
      </div>
      <div class="body">
        <fieldset>
          <legend>Step 1: Upload Excel / CSV File</legend>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input type="file" id="impTabFile" accept=".xlsx,.xls,.csv,text/csv" style="max-width:420px">
            <span class="meta">${eui.impFileName ? `Loaded: <b>${esc(eui.impFileName)}</b> (${eui.impRawRows.length} rows)` : 'Choose a spreadsheet to map columns and preview.'}</span>
          </div>
        </fieldset>
        ${mapHtml}
        ${prevHtml}
        <fieldset>
          <legend>Import History (${hist.length})</legend>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Date</th><th>File Name</th><th>User</th><th class="n">Added</th><th class="n">Merged</th><th class="n">Updated</th><th class="n">Skipped</th><th class="n">Errors</th></tr></thead>
            <tbody>${hist.length ? hist.map(h => `<tr>
              <td class="mono">${esc((h.importDate || '').replace('T', ' ').slice(0, 16))}</td><td>${esc(h.fileName)}</td><td>${esc(h.userName)}</td>
              <td class="n">${h.added}</td><td class="n">${h.merged}</td><td class="n">${h.updated}</td><td class="n">${h.skipped}</td><td class="n">${h.errors}</td>
            </tr>`).join('') : '<tr><td colspan="8" class="empty">No imports recorded yet.</td></tr>'}</tbody>
          </table></div>
        </fieldset>
      </div>`;
  }

  // =========================================================================
  // MODULE 5: INTEGRATED MANAGEMENT DASHBOARD WITH MULTI-FILTERS
  // =========================================================================
  function renderIntegratedDashboard() {
    if (window.TFCO_V4 && window.TFCO_V4.renderRoleDashboard) {
      const handled = window.TFCO_V4.renderRoleDashboard();
      if (handled) return;
    }
    const db = state.db;
    const cur = db.settings.currency || 'PKR';
    const f = eui.dashFilter;
    const today = todayISO();
    const wkEnd = toISO(addDays(parseISO(today), 7));

    // Apply filters
    const clients = db.clients.filter(c => {
      if (f.clientId && c.id !== f.clientId) return false;
      if (f.ownerId && c.ownerId !== f.ownerId) return false;
      if (f.empId && c.assignedEmployee !== f.empId) return false;
      if (f.partnerId && c.referringPartnerId !== f.partnerId) return false;
      return true;
    });
    const cIds = new Set(clients.map(c => c.id));
    const invs = db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled' && cIds.has(i.clientId) &&
      (!f.from || i.date >= f.from) && (!f.to || i.date <= f.to));
    const recs = db.receipts.filter(r => cIds.has(r.clientId) && (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to));
    const ledger = (db.commissionLedger || []).filter(l => cIds.has(l.clientId) && (!f.partnerId || l.partnerId === f.partnerId) &&
      (!f.from || l.date >= f.from) && (!f.to || l.date <= f.to) && l.status !== 'Expired');
    const cTasks = (db.calendarTasks || []).filter(t => (!t.clientId || cIds.has(t.clientId)) &&
      (!f.empId || t.assignedTo === f.empId) && (!f.taskStatus || t.status === f.taskStatus));

    const totBilling = invs.reduce((s, i) => s + invoiceTotals(i).total, 0);
    const totColl = recs.reduce((s, r) => s + num(r.amount), 0);
    const totOut = invs.reduce((s, i) => s + invoiceTotals(i).balance, 0);

    // Referral KPIs
    const refEarned = ledger.reduce((s, l) => s + num(l.commissionEarned), 0);
    const refPaid = ledger.reduce((s, l) => s + num(l.commissionPaid), 0);
    const refOut = Math.max(0, refEarned - refPaid);
    const expSoon = (db.referralAgreements || []).filter(a => {
      const exp = agreementExpiryDate(a);
      const d = exp ? diffDays(exp, parseISO(today)) : 999;
      return a.status === 'Active' && d >= 0 && d <= 30;
    }).length;

    // Ownership KPIs
    const byCat = { Partner: 0, 'Executive Director': 0, Firm: 0, Unassigned: 0 };
    for (const c of clients) { const o = ownerObj(c.ownerId); byCat[o ? o.category : 'Unassigned']++; }

    // Calendar & Staff Tasks KPIs
    const dueToday = cTasks.filter(t => t.dueDate === today && t.status !== 'Completed').length;
    const dueWeek = cTasks.filter(t => t.dueDate >= today && t.dueDate <= wkEnd && t.status !== 'Completed').length;
    const ovCal = cTasks.filter(t => t.dueDate < today && t.status !== 'Completed' && t.status !== 'Cancelled').length;
    const awaitCli = cTasks.filter(t => t.status === 'Awaiting Client').length;

    // Completeness KPIs
    const compList = clients.map(c => ({ c, comp: clientCompleteness(c) }));
    const completeCnt = compList.filter(x => x.comp.isComplete).length;
    const incompleteCnt = clients.length - completeCnt;

    document.getElementById('dashboard').innerHTML = `
      <div class="panel-head">
        <div><h2>Integrated Management Dashboard</h2><div class="sub">Billing, Referral Commissions, Client Ownership, Staff Follow-Ups &amp; Database Completeness.</div></div>
        <button type="button" class="btn primary small" data-act="cal-new-from" data-arg="manual:">+ Quick Calendar Task</button>
      </div>
      <div class="body">
        <div class="filter-bar">
          <div class="fld"><label>From</label><input type="date" data-df="from" value="${esc(f.from)}"></div>
          <div class="fld"><label>To</label><input type="date" data-df="to" value="${esc(f.to)}"></div>
          <div class="fld"><label>Client</label><select data-df="clientId"><option value="">All Clients</option>${db.clients.map(c => `<option value="${esc(c.id)}"${f.clientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="fld"><label>Owner (Partner/ED/Firm)</label><select data-df="ownerId"><option value="">All Owners</option>${(db.clientOwners || []).map(o => `<option value="${esc(o.id)}"${f.ownerId === o.id ? ' selected' : ''}>${esc(o.name)} (${esc(o.category)})</option>`).join('')}</select></div>
          <div class="fld"><label>Employee</label><select data-df="empId"><option value="">All Staff</option>${(db.users || []).filter(u => u.active !== false).map(u => `<option value="${esc(u.id)}"${f.empId === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}</select></div>
          ${can('referrals') ? `<div class="fld"><label>Referral Partner</label><select data-df="partnerId"><option value="">All Partners</option>${(db.referralPartners || []).map(p => `<option value="${esc(p.id)}"${f.partnerId === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>` : ''}
          <button type="button" class="btn small" data-act="dash-clear">Reset</button>
        </div>

        <div class="dash-grid">
          ${can('invoices') ? `
          <div class="dash-card">
            <h3>Financial Overview (${esc(cur)})</h3>
            <div class="cols">
              <div class="tile info"><b>${fmtNum(totBilling)}</b><span>Total Billing</span></div>
              <div class="tile good"><b>${fmtNum(totColl)}</b><span>Collections</span></div>
              <div class="tile warn"><b>${fmtNum(totOut)}</b><span>Receivables</span></div>
            </div>
          </div>` : ''}

          ${can('referrals') ? `
          <div class="dash-card">
            <h3>Referral Fee Dashboard (${esc(cur)})</h3>
            <div class="cols">
              <div class="tile info"><b>${fmtNum(refEarned)}</b><span>Commission Earned</span></div>
              <div class="tile good"><b>${fmtNum(refPaid)}</b><span>Commission Paid</span></div>
              <div class="tile warn"><b>${fmtNum(refOut)}</b><span>Outstanding Payable</span></div>
              <div class="tile crit"><b>${expSoon}</b><span>Expiring (≤30d)</span></div>
            </div>
          </div>` : ''}

          <div class="dash-card">
            <h3>Client Ownership Portfolio</h3>
            <div class="cols">
              <div class="tile"><b>${byCat.Partner}</b><span>Partner-Owned</span></div>
              <div class="tile"><b>${byCat['Executive Director']}</b><span>Exec. Director</span></div>
              <div class="tile info"><b>${byCat.Firm}</b><span>Firm-Owned</span></div>
              <div class="tile warn"><b>${byCat.Unassigned}</b><span>Unassigned</span></div>
            </div>
          </div>

          <div class="dash-card">
            <h3>Staff Calendar &amp; Follow-Ups</h3>
            <div class="cols">
              <div class="tile info"><b>${dueToday}</b><span>Due Today</span></div>
              <div class="tile"><b>${dueWeek}</b><span>Due This Week</span></div>
              <div class="tile crit"><b>${ovCal}</b><span>Overdue Follow-Ups</span></div>
              <div class="tile warn"><b>${awaitCli}</b><span>Awaiting Client</span></div>
            </div>
          </div>

          <div class="dash-card">
            <h3>Client Database Completeness</h3>
            <div class="cols">
              <div class="tile"><b>${clients.length}</b><span>Total Clients</span></div>
              <div class="tile good"><b>${completeCnt}</b><span>Complete Profiles</span></div>
              <div class="tile warn"><b>${incompleteCnt}</b><span>Incomplete Profiles</span></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  // =========================================================================
  // MODULE 6: ALL ENHANCED REPORTS (REFERRAL + OWNERSHIP + CALENDAR + MISSING)
  // =========================================================================
  const EXTRA_REPORTS = {
    referral: [
      ['ref-partners', 'Referral Partner Master'],
      ['ref-client', 'Client-Wise Commission'],
      ['ref-partner-wise', 'Partner-Wise Commission'],
      ['ref-year-wise', 'Year-Wise Commission'],
      ['ref-expiring', 'Agreements Expiring (≤60d)'],
      ['ref-expired', 'Agreements Expired'],
      ['ref-recon', 'Commission Reconciliation']
    ],
    ownership: [
      ['own-partner', 'Partner-Wise Clients'],
      ['own-ed', 'Exec. Director-Wise Clients'],
      ['own-firm', 'Firm-Owned Clients'],
      ['own-finance', 'Owner-Wise Billing & Collections'],
      ['own-ops', 'Owner-Wise Engagements & Tasks'],
      ['own-history', 'Ownership Transfer History']
    ],
    calendar: [
      ['cal-emp', 'Employee-Wise Pending Tasks'],
      ['cal-client', 'Client-Wise Pending Tasks'],
      ['cal-overdue', 'Overdue Follow-Ups'],
      ['cal-done', 'Completed Tasks'],
      ['cal-await', 'Tasks Awaiting Client'],
      ['cal-upcoming', 'Upcoming Deadlines (14d)'],
      ['cal-mgr', 'Manager-Wise Task Summary']
    ],
    missing: [
      ['mis-client', 'Client-Wise Missing Info'],
      ['mis-emp', 'Employee-Wise Missing Info'],
      ['mis-overall', 'Overall Database Completeness'],
      ['mis-partner', 'Partner-Wise Missing Info']
    ]
  };

  function getExtraReportData(tab) {
    const db = state.db;
    const today = todayISO();
    const validInvs = db.invoices.filter(i => i.status !== 'draft' && i.status !== 'cancelled');

    if (tab === 'ref-partners') {
      return { title:'Referral Partner Master List', headers:['ID','Name','Type','Mobile','Email','NTN','Status','Clients','Earned','Paid','Outstanding'],
        rows:(db.referralPartners||[]).map(p => { const t = partnerTotals(p.id); return [p.code,p.name,p.type,p.mobile||'',p.email||'',p.ntn||'',p.status,t.clientCount,t.earned,t.paid,t.outstanding]; }) };
    }
    if (tab === 'ref-client') {
      return { title:'Client-Wise Referral Commission', headers:['Client','Referral Partner','Earned','Paid','Outstanding'],
        rows:db.clients.map(c => {
          const ls = (db.commissionLedger||[]).filter(l => l.clientId === c.id && l.status !== 'Expired');
          const e = ls.reduce((s,x)=>s+num(x.commissionEarned),0), p = ls.reduce((s,x)=>s+num(x.commissionPaid),0);
          return [c.name, partnerName(c.referringPartnerId), e, p, Math.max(0, e-p)];
        }) };
    }
    if (tab === 'ref-partner-wise') {
      return { title:'Referral Partner-Wise Commission', headers:['Partner','Earned','Paid','Outstanding'],
        rows:(db.referralPartners||[]).map(p => { const t = partnerTotals(p.id); return [p.name,t.earned,t.paid,t.outstanding]; }) };
    }
    if (tab === 'ref-year-wise') {
      return { title:'Year-Wise Referral Commission', headers:['Referral Year','Entries','Eligible Base','Commission Earned','Commission Paid','Outstanding'],
        rows:[1,2,3].map(y => {
          const ls = (db.commissionLedger||[]).filter(l => l.referralYear === y);
          const b = ls.reduce((s,x)=>s+num(x.eligibleBase),0), e = ls.reduce((s,x)=>s+num(x.commissionEarned),0), p = ls.reduce((s,x)=>s+num(x.commissionPaid),0);
          return [`Year ${y}`, ls.length, b, e, p, Math.max(0, e-p)];
        }) };
    }
    if (tab === 'ref-expiring' || tab === 'ref-expired') {
      const isExp = tab === 'ref-expired';
      const rows = (db.referralAgreements||[]).filter(a => {
        const exp = agreementExpiryDate(a);
        const d = exp ? diffDays(exp, parseISO(today)) : 999;
        return isExp ? d < 0 : (d >= 0 && d <= 60);
      }).map(a => [partnerName(a.partnerId), clientName(a.clientId), a.basis, fmtDate(a.commencementDate), fmtDate(toISO(agreementExpiryDate(a))), a.status]);
      return { title: isExp ? 'Expired Referral Agreements' : 'Referral Agreements Expiring Within 60 Days', headers:['Partner','Client','Basis','Commencement','Expiry Date','Status'], rows };
    }
    if (tab === 'ref-recon') {
      return { title:'Referral Commission Reconciliation', headers:['Date','Client','Partner','Receipt','Base','Yr','Rate %','Earned','Paid','Outstanding','Status'],
        rows:(db.commissionLedger||[]).map(l => {
          const r = db.receipts.find(x => x.id === l.receiptId);
          return [fmtDate(l.date), clientName(l.clientId), partnerName(l.partnerId), r ? r.number : '', num(l.eligibleBase), `Y${l.referralYear}`, num(l.ratePct), num(l.commissionEarned), num(l.commissionPaid), Math.max(0, num(l.commissionEarned)-num(l.commissionPaid)), l.status];
        }) };
    }
    if (tab === 'own-partner' || tab === 'own-ed' || tab === 'own-firm') {
      const cat = tab === 'own-partner' ? 'Partner' : (tab === 'own-ed' ? 'Executive Director' : 'Firm');
      return { title:`${cat}-Wise Client List`, headers:['Owner','Client','Entity','Relationship Manager','Assigned Employee','Status'],
        rows:db.clients.filter(c => { const o = ownerObj(c.ownerId); return o && o.category === cat; })
          .map(c => [ownerName(c.ownerId), c.name, T.entityLabel(c.entity), c.relationshipManager||c.manager||'', userName(c.assignedEmployee), c.clientStatus||'Active']) };
    }
    if (tab === 'own-finance') {
      return { title:'Owner-Wise Billing, Collections & Receivables', headers:['Owner','Category','Clients','Total Billing','Collections','Outstanding Receivables'],
        rows:(db.clientOwners||[]).map(o => {
          const cs = db.clients.filter(c => c.ownerId === o.id); const ids = new Set(cs.map(c=>c.id));
          const b = validInvs.filter(i=>ids.has(i.clientId)).reduce((s,i)=>s+invoiceTotals(i).total,0);
          const col = db.receipts.filter(r=>ids.has(r.clientId)).reduce((s,r)=>s+num(r.amount),0);
          const out = validInvs.filter(i=>ids.has(i.clientId)).reduce((s,i)=>s+invoiceTotals(i).balance,0);
          return [o.name, o.category, cs.length, b, col, out];
        }) };
    }
    if (tab === 'own-ops') {
      return { title:'Owner-Wise Engagements & Pending Tasks', headers:['Owner','Category','Active Engagements','Pending Staff Tasks','Open Calendar Follow-Ups'],
        rows:(db.clientOwners||[]).map(o => {
          const ids = new Set(db.clients.filter(c => c.ownerId === o.id).map(c=>c.id));
          const engs = db.engagements.filter(e => ids.has(e.clientId) && e.status !== 'Completed').length;
          const tsks = db.tasks.filter(t => ids.has(t.clientId) && t.status !== 'Approved').length;
          const cals = (db.calendarTasks||[]).filter(t => ids.has(t.clientId) && t.status !== 'Completed' && t.status !== 'Cancelled').length;
          return [o.name, o.category, engs, tsks, cals];
        }) };
    }
    if (tab === 'own-history') {
      return { title:'Client Ownership Transfer History', headers:['Transfer Date','Client','From Owner','To Owner','Reason','Recorded By'],
        rows:(db.ownershipHistory||[]).map(h => [fmtDate(h.transferDate), clientName(h.clientId), ownerName(h.fromOwnerId), ownerName(h.toOwnerId), h.reason, h.changedBy]) };
    }
    if (tab.startsWith('cal-')) {
      const cts = db.calendarTasks || [];
      if (tab === 'cal-emp') {
        return { title:'Employee-Wise Pending Calendar Tasks', headers:['Employee','Role','Pending','Overdue','Awaiting Client','Completed'],
          rows:(db.users||[]).filter(u=>u.active!==false).map(u => {
            const ts = cts.filter(t => t.assignedTo === u.id);
            return [u.fullName, u.role, ts.filter(t=>t.status!=='Completed'&&t.status!=='Cancelled').length, ts.filter(t=>t.dueDate<today&&t.status!=='Completed').length, ts.filter(t=>t.status==='Awaiting Client').length, ts.filter(t=>t.status==='Completed').length];
          }) };
      }
      if (tab === 'cal-mgr') {
        return { title:'Manager-Wise Task Summary', headers:['Assigned By','Total Assigned','Pending','Overdue','Completed'],
          rows:(db.users||[]).filter(u=>['Administrator','Partner','Manager','Supervisor'].includes(u.role)).map(u => {
            const ts = cts.filter(t => t.assignedBy === u.id);
            return [u.fullName, ts.length, ts.filter(t=>t.status!=='Completed'&&t.status!=='Cancelled').length, ts.filter(t=>t.dueDate<today&&t.status!=='Completed').length, ts.filter(t=>t.status==='Completed').length];
          }) };
      }
      let list = cts;
      if (tab === 'cal-client') list = cts.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled');
      if (tab === 'cal-overdue') list = cts.filter(t => t.dueDate < today && t.status !== 'Completed' && t.status !== 'Cancelled');
      if (tab === 'cal-done') list = cts.filter(t => t.status === 'Completed');
      if (tab === 'cal-await') list = cts.filter(t => t.status === 'Awaiting Client');
      if (tab === 'cal-upcoming') { const d14 = toISO(addDays(parseISO(today), 14)); list = cts.filter(t => t.dueDate >= today && t.dueDate <= d14 && t.status !== 'Completed'); }
      return { title:'Calendar & Follow-Up Tasks Report', headers:['Code','Due Date','Client','Title','Category','Assigned To','Priority','Status'],
        rows:list.map(t => [t.taskCode, fmtDate(t.dueDate), t.clientId ? clientName(t.clientId) : '—', t.title, t.category, userName(t.assignedTo), t.priority, t.status]) };
    }
    if (tab === 'mis-client') {
      return { title:'Client-Wise Missing Information Report', headers:['Client','Client Owner','Assigned Employee','Completeness %','Missing Fields','Follow-Up Status'],
        rows:db.clients.map(c => {
          const comp = clientCompleteness(c);
          const ft = (db.calendarTasks||[]).find(t => t.clientId === c.id && t.category === 'Missing Information' && t.status !== 'Completed');
          return [c.name, ownerName(c.ownerId), userName(c.assignedEmployee), comp.pct, comp.missingLabels.join(', ') || 'None', ft ? `${ft.status} (Due ${fmtDate(ft.dueDate)})` : (comp.isComplete ? 'Complete' : 'No task yet')];
        }) };
    }
    if (tab === 'mis-emp') {
      return { title:'Employee-Wise Missing Information Report', headers:['Employee','Assigned Clients','Clients Incomplete','Pending Info Tasks','Overdue Info Tasks'],
        rows:(db.users||[]).filter(u=>u.active!==false).map(u => {
          const cs = db.clients.filter(c => c.assignedEmployee === u.id);
          const inc = cs.filter(c => !clientCompleteness(c).isComplete).length;
          const ts = (db.calendarTasks||[]).filter(t => t.assignedTo === u.id && t.category === 'Missing Information' && t.status !== 'Completed');
          return [u.fullName, cs.length, inc, ts.length, ts.filter(t => t.dueDate < today).length];
        }) };
    }
    if (tab === 'mis-overall') {
      const freq = {};
      let compCnt = 0;
      for (const c of db.clients) {
        const comp = clientCompleteness(c);
        if (comp.isComplete) compCnt++;
        for (const l of comp.missingLabels) freq[l] = (freq[l] || 0) + 1;
      }
      const top = Object.entries(freq).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} (${v})`).join(', ') || 'None';
      const pct = db.clients.length ? Math.round((compCnt / db.clients.length) * 100) : 100;
      return { title:'Overall Client Database Completeness', headers:['Total Clients','Complete Profiles','Incomplete Profiles','Overall Completion %','Most Frequently Missing Fields'],
        rows:[[db.clients.length, compCnt, db.clients.length - compCnt, pct, top]] };
    }
    if (tab === 'mis-partner') {
      return { title:'Partner-Wise Missing Information Report', headers:['Owner','Category','Total Clients','Complete','Incomplete','Open Info Requests'],
        rows:(db.clientOwners||[]).map(o => {
          const cs = db.clients.filter(c => c.ownerId === o.id);
          const comp = cs.filter(c => clientCompleteness(c).isComplete).length;
          const ids = new Set(cs.map(c=>c.id));
          const reqs = (db.calendarTasks||[]).filter(t => ids.has(t.clientId) && t.category === 'Missing Information' && t.status !== 'Completed').length;
          return [o.name, o.category, cs.length, comp, cs.length - comp, reqs];
        }) };
    }
    return null;
  }

  let coreGetReport = null, coreTabs = [];
  function renderAllReports(getCoreData, baseTabs) {
    if (getCoreData) coreGetReport = getCoreData;
    if (baseTabs) coreTabs = baseTabs;

    const role = (state.user && state.user.role) || '';
    const isRestrictedFin = !can('invoices') && !can('reports');
    const safeCore = isRestrictedFin ? coreTabs.filter(([k]) => !['inv-register','rec-register','outstanding','client-stmt','revenue'].includes(k)) : coreTabs;
    const groups = [
      ...(safeCore.length ? [['core', `Core Practice (${safeCore.length})`]] : []),
      ...(can('referrals') ? [['referral', 'Referral Reports (7)']] : []),
      ...(!isRestrictedFin ? [['ownership', 'Ownership Reports (6)']] : []),
      ['calendar', 'Calendar & Tasks (7)'],
      ['missing', 'Missing Information (4)'],
      ['timesheet', 'Timesheet Reports (8)'],
      ['leave', 'Leave Reports (6)'],
      ...(can('planning') ? [['planning', 'Planning & Budget vs Actual (8)']] : [])
    ];
    if (!groups.some(([k]) => k === eui.repGroup)) eui.repGroup = groups[0][0];
    const v4Tabs = (window.TFCO_V4 && window.TFCO_V4.V4_REPORTS && window.TFCO_V4.V4_REPORTS[eui.repGroup]) || null;
    const planTabs = (window.TFCO_PLAN && window.TFCO_PLAN.PLAN_REPORTS && window.TFCO_PLAN.PLAN_REPORTS[eui.repGroup]) || null;
    const tabs = eui.repGroup === 'core' ? safeCore : (planTabs || v4Tabs || EXTRA_REPORTS[eui.repGroup] || []);
    if (!tabs.some(([k]) => k === state.ui.repTab)) state.ui.repTab = tabs[0][0];

    const rep = (window.TFCO_PLAN && window.TFCO_PLAN.getPlanReportData(state.ui.repTab)) || (window.TFCO_V4 && window.TFCO_V4.getV4ReportData(state.ui.repTab)) || getExtraReportData(state.ui.repTab) || (coreGetReport ? coreGetReport() : { title: '', headers: [], rows: [] });
    window._lastActiveReport = rep;

    document.getElementById('reports').innerHTML = `
      <div class="panel-head">
        <div><h2>Management &amp; Practice Reports</h2><div class="sub">All Core, Referral, Ownership, Calendar &amp; Missing-Info reports — exportable to Excel, CSV, or PDF.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small primary" data-act="enh-rep-xlsx">Download Excel</button>
          <button type="button" class="btn small" data-act="enh-rep-csv">Download CSV</button>
          <button type="button" class="btn small" data-act="enh-rep-pdf">Print / PDF</button>
        </div>
      </div>
      <div class="body">
        <div class="filters">
          ${groups.map(([k, l]) => `<button type="button" class="chip" data-act="rep-grp" data-arg="${k}" aria-pressed="${eui.repGroup === k}">${esc(l)}</button>`).join('')}
        </div>
        <div class="filters">
          ${tabs.map(([k, l]) => `<button type="button" class="chip" data-act="enh-rep-tab" data-arg="${k}" aria-pressed="${state.ui.repTab === k}">${esc(l)}</button>`).join('')}
        </div>
        <h3 style="font-size:15px">${esc(rep.title)}</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr>${rep.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${rep.rows.length ? rep.rows.map(r => `<tr>${r.map(v => typeof v === 'number' ? `<td class="n">${Number.isInteger(v) ? v : fmtNum(v)}</td>` : `<td>${esc(v)}</td>`).join('')}</tr>`).join('')
            : `<tr><td colspan="${rep.headers.length}" class="empty">No records for this report.</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }

  function appendEnhancementAlerts(alerts) {
    const today = todayISO();
    if (can('referrals')) {
      for (const a of (state.db.referralAgreements || [])) {
        if (a.status !== 'Active') continue;
        const exp = agreementExpiryDate(a);
        if (!exp) continue;
        const d = diffDays(exp, parseISO(today));
        if (d >= 0 && d <= 30) {
          alerts.push({ sev:'s2', cat:'billing', pill:'Ref Expiring', pillCls:'warn',
            title:`Referral agreement expiring in ${d} d: ${partnerName(a.partnerId)} → ${clientName(a.clientId)}`,
            sub:`Expires ${fmtDate(toISO(exp))} (3-year max period)`, go:{ tab:'ref' } });
        }
      }
    }
    for (const ct of (state.db.calendarTasks || [])) {
      if (ct.status === 'Completed' || ct.status === 'Cancelled') continue;
      if (ct.dueDate && ct.dueDate < today) {
        alerts.push({ sev:'s1', cat:'task', pill:'Escalated', pillCls:'crit',
          title:`Overdue follow-up: ${ct.title}`,
          sub:`${ct.clientId ? clientName(ct.clientId) + ' · ' : ''}Assigned to ${userName(ct.assignedTo)} · Due ${fmtDate(ct.dueDate)}`,
          go:{ tab:'cal' } });
      } else if (ct.reminderDate && ct.reminderDate <= today) {
        alerts.push({ sev:'s2', cat:'task', pill:'Reminder', pillCls:'warn',
          title:`Reminder: ${ct.title}`,
          sub:`Due ${fmtDate(ct.dueDate)} · ${userName(ct.assignedTo)}`, go:{ tab:'cal' } });
      }
    }
  }

  // =========================================================================
  // MODALS FOR REFERRALS, OWNERSHIP TRANSFER, PAYMENTS & CALENDAR TASKS
  // =========================================================================
  function openPartnerModal(id) {
    const p = id ? clone(partnerObj(id)) : { id:'', code: nextNumber('RP', state.db.referralPartners, 'code'), name:'', type:'Individual', mobile:'', email:'', ntn:'', bankDetails:'', agreementDate:todayISO(), agreementRef:'', status:'Active', notes:'' };
    showModal(`<div role="dialog" aria-modal="true">
      <h3>${p.id ? 'Edit' : 'New'} Referral Partner</h3>
      <div class="grid" style="margin-top:12px">
        <div class="fld"><label>Partner ID</label><input id="rp_code" type="text" value="${esc(p.code)}"></div>
        <div class="fld"><label>Partner Name</label><input id="rp_name" type="text" value="${esc(p.name)}"></div>
        <div class="fld"><label>Type</label><select id="rp_type"><option${p.type==='Individual'?' selected':''}>Individual</option><option${p.type==='Company'?' selected':''}>Company</option></select></div>
        <div class="fld"><label>Mobile</label><input id="rp_mob" type="text" value="${esc(p.mobile)}"></div>
        <div class="fld"><label>Email</label><input id="rp_email" type="email" value="${esc(p.email)}"></div>
        <div class="fld"><label>NTN</label><input id="rp_ntn" type="text" value="${esc(p.ntn)}"></div>
        <div class="fld"><label>Agreement Date</label><input id="rp_adate" type="date" value="${esc(p.agreementDate)}"></div>
        <div class="fld"><label>Agreement Ref</label><input id="rp_aref" type="text" value="${esc(p.agreementRef)}"></div>
        <div class="fld"><label>Status</label><select id="rp_st"><option${p.status==='Active'?' selected':''}>Active</option><option${p.status==='Inactive'?' selected':''}>Inactive</option></select></div>
        <div class="fld" style="grid-column:1/-1"><label>Bank Account Details</label><input id="rp_bank" type="text" value="${esc(p.bankDetails)}"></div>
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" data-act="modal-close">Cancel</button>
        <button type="button" class="btn primary" data-act="rp-save" data-arg="${esc(p.id)}">Save Partner</button>
      </div></div>`);
  }

  function openAgreementModal(id) {
    const rs = state.db.settings.referralSettings || {};
    const a = id ? clone((state.db.referralAgreements||[]).find(x=>x.id===id)) : { id:'', partnerId:'', clientId:'', basis:rs.defaultBasis||'Total Fee', commencementDate:todayISO(), maxYears:rs.maxYears||3, year1Pct:rs.year1Pct||20, year2Pct:rs.year2Pct||15, year3Pct:rs.year3Pct||10, includeTax:false, includeReimb:false, deductDirectCosts:true, deductAllocatedCosts:true, status:'Active', amendmentNote:'' };
    showModal(`<div role="dialog" aria-modal="true">
      <h3>${a.id ? 'Edit' : 'New'} Referral Agreement (3-Year Max)</h3>
      <div class="grid" style="margin-top:12px">
        <div class="fld"><label>Referral Partner</label><select id="ra_p"><option value="">Select</option>${(state.db.referralPartners||[]).map(p=>`<option value="${esc(p.id)}"${a.partnerId===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>Client</label><select id="ra_c"><option value="">Select</option>${state.db.clients.map(c=>`<option value="${esc(c.id)}"${a.clientId===c.id?' selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>Calculation Method</label><select id="ra_b"><option${a.basis==='Total Fee'?' selected':''}>Total Fee</option><option${a.basis==='Net Profit'?' selected':''}>Net Profit</option></select></div>
        <div class="fld"><label>Commencement Date</label><input id="ra_d" type="date" value="${esc(a.commencementDate)}"></div>
        <div class="fld"><label>Max Years (Default 3)</label><input id="ra_my" type="number" min="1" max="${can('referrals:approve')?10:3}" value="${esc(a.maxYears)}"${!can('referrals:approve')?' disabled':''}></div>
        <div class="fld"><label>Year 1 Rate (%)</label><input id="ra_y1" type="number" step="any" value="${esc(a.year1Pct)}"></div>
        <div class="fld"><label>Year 2 Rate (%)</label><input id="ra_y2" type="number" step="any" value="${esc(a.year2Pct)}"></div>
        <div class="fld"><label>Year 3 Rate (%)</label><input id="ra_y3" type="number" step="any" value="${esc(a.year3Pct)}"></div>
        <div class="fld"><label>Status</label><select id="ra_st">${['Active','Expired','Terminated'].map(s=>`<option${a.status===s?' selected':''}>${s}</option>`).join('')}</select></div>
        <div class="fld" style="grid-column:1/-1"><label>Amendment / Approval Note</label><input id="ra_note" type="text" value="${esc(a.amendmentNote||'')}"></div>
      </div>
      <div class="checks" style="margin-top:10px">
        <label><input type="checkbox" id="ra_itax"${a.includeTax?' checked':''}> Include sales tax in fee base</label>
        <label><input type="checkbox" id="ra_ddc"${a.deductDirectCosts!==false?' checked':''}> Deduct direct costs (Net Profit)</label>
        <label><input type="checkbox" id="ra_dac"${a.deductAllocatedCosts!==false?' checked':''}> Deduct allocated costs (Net Profit)</label>
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" data-act="modal-close">Cancel</button>
        <button type="button" class="btn primary" data-act="ra-save" data-arg="${esc(a.id)}">Save Agreement</button>
      </div></div>`);
  }

  function openCommPaymentModal() {
    const payable = (state.db.commissionLedger||[]).filter(l => ['Accrued','Approved','Partially Paid'].includes(l.status) && num(l.commissionEarned) - num(l.commissionPaid) > 0.005);
    const vNo = nextNumber('CPV', state.db.commissionPayments || [], 'voucherNo');
    showModal(`<div role="dialog" aria-modal="true">
      <h3>Record Referral Commission Payment</h3>
      <div class="grid" style="margin-top:10px">
        <div class="fld"><label>Voucher Number</label><input id="cp_vno" type="text" value="${esc(vNo)}"></div>
        <div class="fld"><label>Payment Date</label><input id="cp_dt" type="date" value="${todayISO()}"></div>
        <div class="fld"><label>Commission Entry</label><select id="cp_lid">
          <option value="">Select payable commission</option>
          ${payable.map(l => `<option value="${esc(l.id)}">${esc(partnerName(l.partnerId))} · ${esc(clientName(l.clientId))} · Outst: ${fmtNum(num(l.commissionEarned)-num(l.commissionPaid))}</option>`).join('')}
        </select></div>
        <div class="fld"><label>Gross Amount to Pay</label><input id="cp_gross" type="number" min="0" step="any" placeholder="Partial or full amount"></div>
        <div class="fld"><label>Withholding Tax (%)</label><input id="cp_whtp" type="number" min="0" step="any" value="12"></div>
        <div class="fld"><label>Payment Method</label><select id="cp_meth">${T.PAYMENT_MODES.map(m=>`<option>${m}</option>`).join('')}</select></div>
        <div class="fld"><label>Bank Reference</label><input id="cp_ref" type="text"></div>
        <div class="fld"><label>Approved By</label><input id="cp_app" type="text" value="${esc(state.user ? state.user.fullName : '')}"></div>
        <div class="fld" style="grid-column:1/-1"><label>Remarks</label><input id="cp_rem" type="text"></div>
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" data-act="modal-close">Cancel</button>
        <button type="button" class="btn primary" data-act="cp-save">Record Payment</button>
      </div></div>`);
  }

  function openCommVoucherPdf(id) {
    const p = (state.db.commissionPayments||[]).find(x=>x.id===id);
    if (!p) return;
    const s = state.db.settings, rp = partnerObj(p.partnerId) || {};
    const qr = window.TFCO_QR.toSvg(`TFCO|CPV:${p.voucherNo}|DATE:${p.date}|TO:${rp.name||''}|NET:${p.netPaid.toFixed(2)}`, 100);
    showModal(`<div role="dialog" aria-modal="true"><div class="inv-doc">
      <div class="row2">
        <div><img src="${esc(s.logoDataUri || '/logo.png')}" alt="Logo" style="height:40px;object-fit:contain;margin-bottom:4px;display:block"><div class="meta">${esc(s.address)}</div></div>
        <div style="text-align:right"><h2>COMMISSION PAYMENT VOUCHER</h2><div class="mono"><b>${esc(p.voucherNo)}</b></div><div class="meta">Date: ${fmtDate(p.date)}</div></div>
      </div>
      <div style="margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--soft)">
        <div>Paid to: <b>${esc(rp.name || '')}</b> (${esc(rp.code || '')}) · NTN: <span class="mono">${esc(rp.ntn || '—')}</span></div>
        <div class="meta" style="margin-top:4px">Method: <b>${esc(p.method)}</b> · Bank Ref: ${esc(p.bankRef || '—')} · Approved by: ${esc(p.approvedBy || '')}</div>
      </div>
      <div class="totals">
        <div>Gross Commission</div><div>${esc(s.currency)} ${fmtNum(p.grossCommission)}</div>
        <div>Withholding Tax (${num(p.whtPct)}%)</div><div>-${esc(s.currency)} ${fmtNum(p.whtAmount)}</div>
        <div class="big">Net Amount Paid</div><div class="big">${esc(s.currency)} ${fmtNum(p.netPaid)}</div>
      </div>
      <div class="inv-qr-grid"><div><p class="meta">${esc(p.remarks || '')}</p><p class="meta" style="margin-top:20px">Authorized Signatory — ${esc(s.name)}</p></div><div class="qr-item">${qr}<span>Voucher Verification</span></div></div>
    </div><div class="no-print" style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button><button type="button" class="btn" data-act="modal-close">Close</button></div></div>`);
  }

  function openCalTaskModal(task, preset) {
    const t = task ? clone(task) : Object.assign({
      id:'', taskCode: nextNumber('CAL', state.db.calendarTasks||[], 'taskCode'),
      clientId:'', sourceType:'manual', sourceId:'', title:'', description:'',
      assignedTo: state.user ? state.user.id : '', assignedBy: state.user ? state.user.id : '',
      createdDate: todayISO(), dueDate: toISO(addDays(new Date(), 3)), dueTime: '10:00',
      priority: 'Medium', category: 'Client Follow-Up', status: 'Not Started',
      reminderDate: toISO(addDays(new Date(), 2)), recurring: 'None', followUpNotes: '', missingFields: []
    }, preset || {});
    showModal(`<div role="dialog" aria-modal="true">
      <h3>${t.id ? 'Edit Calendar Task' : 'New Calendar Task / Follow-Up'} (${esc(t.taskCode)})</h3>
      <div class="grid" style="margin-top:10px">
        <div class="fld" style="grid-column:1/-1"><label>Task Title</label><input id="ct_title" type="text" value="${esc(t.title)}"></div>
        <div class="fld"><label>Client</label><select id="ct_cli"><option value="">Internal / General</option>${state.db.clients.map(c=>`<option value="${esc(c.id)}"${t.clientId===c.id?' selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>Assigned Employee</label><select id="ct_emp">${window.TFCO_V4 ? window.TFCO_V4.buildGroupedAssigneeOptions(t.assignedTo, 'all') : (state.db.users||[]).filter(u=>u.active!==false).map(u=>`<option value="${esc(u.id)}"${t.assignedTo===u.id?' selected':''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}</select></div>
        <div class="fld"><label>Category</label><select id="ct_cat">${CAL_CATEGORIES.map(c=>`<option${t.category===c?' selected':''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="fld"><label>Priority</label><select id="ct_pri">${['High','Medium','Low'].map(p=>`<option${t.priority===p?' selected':''}>${p}</option>`).join('')}</select></div>
        <div class="fld"><label>Due Date</label><input id="ct_due" type="date" value="${esc(t.dueDate)}"></div>
        <div class="fld"><label>Due Time</label><input id="ct_time" type="time" value="${esc(t.dueTime||'10:00')}"></div>
        <div class="fld"><label>Reminder Date</label><input id="ct_rem" type="date" value="${esc(t.reminderDate||'')}"></div>
        <div class="fld"><label>Recurring</label><select id="ct_rec">${['None','Daily','Weekly','Monthly'].map(r=>`<option${t.recurring===r?' selected':''}>${r}</option>`).join('')}</select></div>
        <div class="fld"><label>Status</label><select id="ct_st">${CAL_STATUSES.map(s=>`<option${t.status===s?' selected':''}>${s}</option>`).join('')}</select></div>
        <div class="fld" style="grid-column:1/-1"><label>Description</label><textarea id="ct_desc">${esc(t.description||'')}</textarea></div>
        <div class="fld" style="grid-column:1/-1"><label>Follow-Up Notes</label><textarea id="ct_notes">${esc(t.followUpNotes||'')}</textarea></div>
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
        ${t.id ? `<button type="button" class="btn danger" data-act="cal-del" data-arg="${esc(t.id)}">Delete</button>` : ''}
        <button type="button" class="btn" data-act="modal-close">Cancel</button>
        <button type="button" class="btn primary" data-act="cal-save" data-arg="${esc(t.id)}" data-mf="${esc(JSON.stringify(t.missingFields||[]))}">Save Task</button>
      </div></div>`);
  }

  // =========================================================================
  // EVENTS: CLICK, CHANGE, DRAG-AND-DROP
  // =========================================================================
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !el.dataset.act) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';

    switch (act) {
      case 'ref-tab': eui.refTab = arg; renderReferrals(); break;
      case 'rp-modal': openPartnerModal(arg); break;
      case 'rp-save': {
        const name = document.getElementById('rp_name').value.trim();
        if (!name) { showToast('Partner name is required.'); break; }
        const obj = { id: arg || uid('rp'), code: document.getElementById('rp_code').value.trim(), name,
          type: document.getElementById('rp_type').value, mobile: document.getElementById('rp_mob').value.trim(),
          email: document.getElementById('rp_email').value.trim(), ntn: document.getElementById('rp_ntn').value.trim(),
          bankDetails: document.getElementById('rp_bank').value.trim(), agreementDate: document.getElementById('rp_adate').value,
          agreementRef: document.getElementById('rp_aref').value.trim(), status: document.getElementById('rp_st').value };
        const idx = state.db.referralPartners.findIndex(x => x.id === obj.id);
        if (idx >= 0) state.db.referralPartners[idx] = obj; else state.db.referralPartners.push(obj);
        await saveDb('REFERRAL_PARTNER_SAVED', 'referralPartner', obj.id, obj.name);
        closeModal(); renderReferrals(); showToast('Referral partner saved.'); break;
      }
      case 'ra-modal': openAgreementModal(arg); break;
      case 'ra-save': {
        const pid = document.getElementById('ra_p').value, cid = document.getElementById('ra_c').value;
        if (!pid || !cid) { showToast('Select both Referral Partner and Client.'); break; }
        const obj = { id: arg || uid('ra'), partnerId: pid, clientId: cid, basis: document.getElementById('ra_b').value,
          commencementDate: document.getElementById('ra_d').value, maxYears: num(document.getElementById('ra_my').value) || 3,
          year1Pct: num(document.getElementById('ra_y1').value), year2Pct: num(document.getElementById('ra_y2').value),
          year3Pct: num(document.getElementById('ra_y3').value), includeTax: document.getElementById('ra_itax').checked,
          deductDirectCosts: document.getElementById('ra_ddc').checked, deductAllocatedCosts: document.getElementById('ra_dac').checked,
          status: document.getElementById('ra_st').value, amendmentNote: document.getElementById('ra_note').value.trim(),
          amendedBy: state.user ? state.user.fullName : '' };
        const idx = state.db.referralAgreements.findIndex(x => x.id === obj.id);
        if (idx >= 0) state.db.referralAgreements[idx] = obj; else state.db.referralAgreements.push(obj);
        // Link client's referringPartnerId if unset
        const cli = state.db.clients.find(c => c.id === cid);
        if (cli && !cli.referringPartnerId) cli.referringPartnerId = pid;
        await saveDb('REFERRAL_AGREEMENT_SAVED', 'referralAgreement', obj.id, `${partnerName(pid)} -> ${clientName(cid)} (${obj.basis})`);
        closeModal(); renderReferrals(); showToast('Referral agreement saved.'); break;
      }
      case 'cl-status': {
        const [lid, st] = arg.split(':');
        const l = state.db.commissionLedger.find(x => x.id === lid);
        if (!l) break;
        l.status = st;
        await saveDb('COMMISSION_STATUS', 'commissionLedger', lid, `Set status to ${st}`);
        renderReferrals(); showToast(`Commission marked ${st}.`); break;
      }
      case 'cl-reverse': {
        const orig = state.db.commissionLedger.find(x => x.id === arg);
        if (!orig || !confirm('Create a reversal entry preserving original transaction history?')) break;
        orig.status = 'Reversed';
        state.db.commissionLedger.push({
          id: uid('cl'), date: todayISO(), clientId: orig.clientId, partnerId: orig.partnerId,
          agreementId: orig.agreementId, invoiceId: orig.invoiceId, receiptId: orig.receiptId,
          clientPaymentReceived: -num(orig.clientPaymentReceived), eligibleBase: -num(orig.eligibleBase),
          referralYear: orig.referralYear, ratePct: orig.ratePct,
          commissionEarned: -num(orig.commissionEarned), commissionPaid: 0,
          status: 'Reversed', note: `Reversal of ${orig.id}`, isReversal: true, parentId: orig.id
        });
        await saveDb('COMMISSION_REVERSED', 'commissionLedger', orig.id, `Reversed commission ${fmtNum(orig.commissionEarned)}`);
        renderReferrals(); showToast('Commission reversal logged.'); break;
      }
      case 'cp-modal': openCommPaymentModal(); break;
      case 'cp-save': {
        const lid = document.getElementById('cp_lid').value;
        const l = state.db.commissionLedger.find(x => x.id === lid);
        if (!l) { showToast('Select a payable commission entry.'); break; }
        const rem = Math.max(0, num(l.commissionEarned) - num(l.commissionPaid));
        const gross = num(document.getElementById('cp_gross').value) || rem;
        if (gross <= 0 || gross > rem + 0.01) { showToast(`Amount must be between 0.01 and ${fmtNum(rem)}.`); break; }
        const whtPct = num(document.getElementById('cp_whtp').value);
        const whtAmt = Math.round(gross * (whtPct / 100) * 100) / 100;
        const netPaid = Math.round((gross - whtAmt) * 100) / 100;
        const pay = {
          id: uid('cp'), voucherNo: document.getElementById('cp_vno').value.trim(), date: document.getElementById('cp_dt').value,
          partnerId: l.partnerId, ledgerIds: [l.id], grossCommission: gross, whtPct, whtAmount: whtAmt, netPaid,
          method: document.getElementById('cp_meth').value, bankRef: document.getElementById('cp_ref').value.trim(),
          approvedBy: document.getElementById('cp_app').value.trim(), remarks: document.getElementById('cp_rem').value.trim()
        };
        state.db.commissionPayments.push(pay);
        l.commissionPaid = Math.round((num(l.commissionPaid) + gross) * 100) / 100;
        l.status = (num(l.commissionEarned) - l.commissionPaid <= 0.005) ? 'Paid' : 'Partially Paid';
        await saveDb('COMMISSION_PAID', 'commissionPayment', pay.id, `${pay.voucherNo} ${partnerName(l.partnerId)} Net ${fmtNum(netPaid)}`);
        closeModal(); renderReferrals(); showToast(`Payment ${pay.voucherNo} recorded.`); break;
      }
      case 'cp-voucher': openCommVoucherPdf(arg); break;
      case 'own-modal':
        showModal(`<div role="dialog" aria-modal="true"><h3>Add Client Owner</h3><div class="grid" style="margin-top:10px">
          <div class="fld"><label>Owner ID</label><input id="ow_code" value="${nextNumber('OWN', state.db.clientOwners||[], 'code')}"></div>
          <div class="fld"><label>Owner Name</label><input id="ow_name"></div>
          <div class="fld"><label>Category</label><select id="ow_cat"><option>Partner</option><option>Executive Director</option><option>Firm</option></select></div>
          <div class="fld"><label>Designation</label><input id="ow_des"></div>
        </div><div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="own-save">Save Owner</button></div></div>`);
        break;
      case 'own-save': {
        const name = document.getElementById('ow_name').value.trim();
        if (!name) { showToast('Owner name required.'); break; }
        state.db.clientOwners.push({ id: uid('own'), code: document.getElementById('ow_code').value.trim(), name, category: document.getElementById('ow_cat').value, designation: document.getElementById('ow_des').value.trim(), active: true });
        await saveDb('OWNER_ADDED', 'clientOwner', name, name);
        closeModal(); renderReferrals(); showToast('Client owner added.'); break;
      }
      case 'own-transfer-modal': {
        const c = state.db.clients.find(x => x.id === arg);
        if (!c) break;
        showModal(`<div role="dialog" aria-modal="true"><h3>Transfer Client Ownership — ${esc(c.name)}</h3>
          <p class="meta">Past financial records remain untouched. Transfer history is logged permanently.</p>
          <div class="grid" style="margin-top:10px">
            <div class="fld"><label>Current Owner</label><input value="${esc(ownerName(c.ownerId))}" disabled></div>
            <div class="fld"><label>New Owner</label><select id="tr_to">${(state.db.clientOwners||[]).filter(o=>o.active!==false).map(o=>`<option value="${esc(o.id)}"${c.ownerId===o.id?' selected':''}>${esc(o.name)} (${esc(o.category)})</option>`).join('')}</select></div>
            <div class="fld"><label>Transfer Date</label><input id="tr_dt" type="date" value="${todayISO()}"></div>
            <div class="fld" style="grid-column:1/-1"><label>Reason for Transfer</label><input id="tr_rsn" placeholder="e.g. Portfolio rebalancing / Partner rotation"></div>
          </div><div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="own-transfer-save" data-arg="${esc(c.id)}">Confirm Transfer</button></div></div>`);
        break;
      }
      case 'own-transfer-save': {
        const c = state.db.clients.find(x => x.id === arg);
        const toId = document.getElementById('tr_to').value;
        if (!c || !toId) break;
        state.db.ownershipHistory.push({ id: uid('oh'), clientId: c.id, fromOwnerId: c.ownerId || '', toOwnerId: toId, transferDate: document.getElementById('tr_dt').value || todayISO(), reason: document.getElementById('tr_rsn').value.trim(), changedBy: state.user ? state.user.fullName : '' });
        c.ownerId = toId;
        if (state.ui.clientDraft && state.ui.clientDraft.id === c.id) state.ui.clientDraft.ownerId = toId;
        await saveDb('OWNERSHIP_TRANSFER', 'client', c.id, `Transferred ${c.name} to ${ownerName(toId)}`);
        closeModal(); T.renderClientPanel(); showToast('Client ownership transferred.'); break;
      }
      case 'missing-task': {
        const c = state.db.clients.find(x => x.id === arg);
        if (!c) break;
        const comp = clientCompleteness(c);
        openCalTaskModal(null, {
          clientId: c.id, sourceType: 'missing-info', sourceId: c.id,
          title: `Collect missing client info: ${c.name}`,
          description: `Missing fields: ${comp.missingLabels.join(', ')}`,
          assignedTo: c.assignedEmployee || (state.user ? state.user.id : ''),
          category: 'Missing Information', status: 'Awaiting Client', priority: 'High',
          missingFields: comp.missing
        });
        break;
      }
      case 'cal-view': eui.calView = arg; renderCalendar(); break;
      case 'cal-prev': eui.calMonth--; if (eui.calMonth < 0) { eui.calMonth = 11; eui.calYear--; } renderCalendar(); break;
      case 'cal-next': eui.calMonth++; if (eui.calMonth > 11) { eui.calMonth = 0; eui.calYear++; } renderCalendar(); break;
      case 'cal-new-from': {
        const [srcType, srcId] = arg.split(':');
        openCalTaskModal(null, { sourceType: srcType || 'manual', sourceId: srcId || '', clientId: srcType === 'client' ? srcId : '' });
        break;
      }
      case 'cal-edit': { const t = (state.db.calendarTasks||[]).find(x=>x.id===arg); if (t) openCalTaskModal(t); break; }
      case 'cal-save': {
        const title = document.getElementById('ct_title').value.trim();
        if (!title) { showToast('Task title is required.'); break; }
        const st = document.getElementById('ct_st').value;
        let mf = []; try { mf = JSON.parse(el.dataset.mf || '[]'); } catch (_) {}
        const obj = {
          id: arg || uid('cal'),
          taskCode: arg ? ((state.db.calendarTasks.find(x=>x.id===arg)||{}).taskCode || nextNumber('CAL', state.db.calendarTasks, 'taskCode')) : nextNumber('CAL', state.db.calendarTasks, 'taskCode'),
          clientId: document.getElementById('ct_cli').value, title,
          description: document.getElementById('ct_desc').value.trim(),
          assignedTo: document.getElementById('ct_emp').value,
          assignedBy: state.user ? state.user.id : '',
          createdDate: todayISO(), dueDate: document.getElementById('ct_due').value,
          dueTime: document.getElementById('ct_time').value, priority: document.getElementById('ct_pri').value,
          category: document.getElementById('ct_cat').value, status: st,
          reminderDate: document.getElementById('ct_rem').value, recurring: document.getElementById('ct_rec').value,
          followUpNotes: document.getElementById('ct_notes').value.trim(),
          completionDate: st === 'Completed' ? todayISO() : '', missingFields: mf
        };
        const idx = state.db.calendarTasks.findIndex(x => x.id === obj.id);
        if (idx >= 0) state.db.calendarTasks[idx] = obj; else state.db.calendarTasks.push(obj);
        await saveDb('CALENDAR_TASK_SAVED', 'calendarTask', obj.id, `${obj.taskCode} ${obj.title}`);
        closeModal(); T.renderHeader(); if (state.ui.tab === 'cal') renderCalendar(); showToast('Calendar task saved.'); break;
      }
      case 'cal-del':
        if (!confirm('Delete this calendar task?')) break;
        state.db.calendarTasks = state.db.calendarTasks.filter(x => x.id !== arg);
        await saveDb('CALENDAR_TASK_DELETED', 'calendarTask', arg, 'Deleted calendar task');
        closeModal(); T.renderHeader(); renderCalendar(); break;
      case 'cal-ics': { const t = (state.db.calendarTasks||[]).find(x=>x.id===arg); if (t) exportIcs([t]); break; }
      case 'cal-ics-all': exportIcs(state.db.calendarTasks || []); break;
      case 'imp-tpl-22': {
        const h = IMPORT_FIELDS.map(x => x[1]);
        const s = ['','Sample Client (Pvt.) Ltd.','Sample Client (Private) Limited','private','4123456-7','','0098765','2020-01-15','Blue Area, Islamabad','','Ali Khan','0300-1234567','ali@sample.pk','Services','Faisal Noman','Momina Abid','','','External Audit','2026-07-01','Active',''];
        if (window.XLSX) {
          const wb = window.XLSX.utils.book_new();
          window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet([h, s]), 'Clients');
          window.XLSX.writeFile(wb, 'TFCO-22-Field-Client-Template.xlsx');
        } else downloadFile('TFCO-22-Field-Client-Template.csv', toCsv(h, [s]), 'text/csv;charset=utf-8');
        showToast('22-field client template downloaded.'); break;
      }
      case 'imp-build-preview':
        buildImportPreview();
        renderClientImportTab();
        showToast(`Preview ready: ${eui.impPreview.length} client row(s) detected.`);
        break;
      case 'imp-commit': {
        let added = 0, merged = 0, updated = 0, skipped = 0;
        for (const r of eui.impPreview) {
          if (r.action === 'skip') { skipped++; continue; }
          if ((r.action === 'merge' || r.action === 'update') && r.dupId) {
            const target = state.db.clients.find(x => x.id === r.dupId);
            if (target) {
              for (const [k, v] of Object.entries(r.client)) {
                if (k === 'id' || k === 'tasks' || k === 'services') continue;
                if (r.action === 'update' && v) target[k] = v;
                if (r.action === 'merge' && v && !target[k]) target[k] = v;
              }
              if (r.action === 'merge') merged++; else updated++;
            }
          } else {
            r.client.id = uid('cli');
            state.db.clients.push(r.client);
            added++;
          }
        }
        state.db.importHistory.push({ id: uid('imp'), fileName: eui.impFileName || 'upload', importDate: new Date().toISOString(), userName: state.user ? state.user.fullName : '', added, merged, updated, skipped, errors: 0 });
        await saveDb('CLIENT_EXCEL_IMPORT', 'client', 'batch', `${eui.impFileName}: ${added} added, ${merged} merged, ${updated} updated, ${skipped} skipped`);
        eui.impPreview = []; eui.impRawHeaders = []; eui.impRawRows = []; eui.impFileName = '';
        T.renderHeader(); renderClientImportTab();
        showToast(`Import complete: ${added} added, ${merged} merged, ${updated} updated, ${skipped} skipped.`); break;
      }
      case 'dash-clear': eui.dashFilter = { from:'', to:'', clientId:'', ownerId:'', empId:'', partnerId:'', taskStatus:'' }; renderIntegratedDashboard(); break;
      case 'rep-grp': eui.repGroup = arg; renderAllReports(); break;
      case 'enh-rep-tab': state.ui.repTab = arg; renderAllReports(); break;
      case 'enh-rep-csv': { const r = window._lastActiveReport; if (r) { downloadFile(`${state.ui.repTab}-${todayISO()}.csv`, toCsv(r.headers, r.rows), 'text/csv;charset=utf-8'); showToast('CSV downloaded.'); } break; }
      case 'enh-rep-xlsx': { const r = window._lastActiveReport; if (r) { exportExcelWorkbook(`${state.ui.repTab}-${todayISO()}.xls`, [{ name: r.title, headers: r.headers, rows: r.rows }]); showToast('Excel downloaded.'); } break; }
      case 'enh-rep-pdf': {
        const r = window._lastActiveReport; if (!r) break;
        const s = state.db.settings;
        showModal(`<div role="dialog" aria-modal="true"><div class="inv-doc">
          <div class="row2"><div><img src="${esc(s.logoDataUri||'/logo.png')}" style="height:36px;object-fit:contain"></div><div style="text-align:right"><h2>${esc(r.title)}</h2><div class="meta">Generated ${fmtDate(todayISO())}</div></div></div>
          <div class="scroll" style="margin-top:12px"><table class="tbl"><thead><tr>${r.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(row=>`<tr>${row.map(v=>typeof v==='number'?`<td class="n">${Number.isInteger(v)?v:fmtNum(v)}</td>`:`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        </div><div class="no-print" style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn primary" data-act="modal-print">Print / Save PDF</button><button type="button" class="btn" data-act="modal-close">Close</button></div></div>`);
        setTimeout(() => window.print(), 180); break;
      }
    }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'calEmpSel') { eui.calEmpFilter = t.value; renderCalendar(); return; }
    if (t.id === 'calCliSel') { eui.calClientFilter = t.value; renderCalendar(); return; }
    if (t.dataset.df) { eui.dashFilter[t.dataset.df] = t.value; renderIntegratedDashboard(); return; }
    if (t.dataset.impMap) { eui.impMapping[t.dataset.impMap] = Number(t.value); return; }
    if (t.dataset.imp2Act !== undefined) { eui.impPreview[Number(t.dataset.imp2Act)].action = t.value; return; }
    if (t.id === 'impTabFile' && t.files && t.files[0]) {
      const file = t.files[0];
      eui.impFileName = file.name;
      try {
        let rows = [];
        if (/\.(xlsx|xls)$/i.test(file.name)) {
          if (!window.XLSX) throw new Error('Excel parser not loaded. Refresh the page (Ctrl+F5) and try again.');
          const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
          rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        } else {
          // Proper RFC-4180 CSV parser (handles quoted commas)
          const txt = await file.text();
          let cur = [], val = '', inQ = false;
          for (let i = 0; i < txt.length; i++) {
            const ch = txt[i], nx = txt[i + 1];
            if (inQ) {
              if (ch === '"' && nx === '"') { val += '"'; i++; }
              else if (ch === '"') inQ = false;
              else val += ch;
            } else {
              if (ch === '"') inQ = true;
              else if (ch === ',') { cur.push(val.trim()); val = ''; }
              else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && nx === '\n') i++;
                cur.push(val.trim()); val = '';
                if (cur.some(x => x)) rows.push(cur);
                cur = [];
              } else val += ch;
            }
          }
          if (val || cur.length) { cur.push(val.trim()); if (cur.some(x => x)) rows.push(cur); }
        }
        // Auto-detect header row (skip blank or single-cell title banners)
        let hdrIdx = rows.findIndex(r => r.filter(c => String(c || '').trim()).length >= 2);
        if (hdrIdx < 0) hdrIdx = 0;
        eui.impRawHeaders = (rows[hdrIdx] || []).map(h => String(h || '').trim());
        eui.impRawRows = rows.slice(hdrIdx + 1).filter(r => r.some(c => String(c || '').trim()));
        eui.impMapping = {};
        const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const [k, lbl] of IMPORT_FIELDS) {
          const nk = norm(lbl);
          let idx = eui.impRawHeaders.findIndex(h => norm(h) === nk);
          if (idx < 0 && k !== 'id') idx = eui.impRawHeaders.findIndex(h => norm(h).includes(nk) || (nk.length >= 4 && nk.includes(norm(h)) && norm(h).length >= 3));
          eui.impMapping[k] = idx;
        }
        // Fallback: if Client Name wasn't matched, use first non-empty column
        if (eui.impMapping.name < 0 && eui.impMapping.legalName < 0 && eui.impRawHeaders.length > 0) {
          eui.impMapping.name = 0;
        }
        buildImportPreview();
        renderClientImportTab();
        showToast(`Loaded "${file.name}": ${eui.impPreview.length} client row(s) ready to import.`);
      } catch (err) {
        showToast(`Import read failed: ${err.message}`);
      }
      t.value = '';
    }
  });

  function buildImportPreview() {
    const preview = [];
    for (const row of eui.impRawRows) {
      const get = k => { const i = eui.impMapping[k]; return (i !== undefined && i >= 0) ? String(row[i] || '').trim() : ''; };
      const name = get('name') || get('legalName');
      if (!name) continue;
      const ownStr = get('ownerName').toLowerCase();
      const matchedOwner = ownStr ? (state.db.clientOwners || []).find(o => o.name.toLowerCase().includes(ownStr)) : null;
      const c = Object.assign(T.newClientDraft(), {
        name, legalName: get('legalName'), ntn: get('ntn'), strn: get('strn'), secpRegNo: get('secpRegNo'),
        incorporationDate: get('incorporationDate'), registeredAddress: get('registeredAddress') || get('address'),
        address: get('address') || get('registeredAddress'), contactName: get('contactName'),
        contactPhone: get('contactPhone'), contactEmail: get('contactEmail'), businessSector: get('businessSector'),
        ownerId: matchedOwner ? matchedOwner.id : '', relationshipManager: get('relationshipManager'),
        engagementStartDate: get('engagementStartDate'), clientStatus: get('clientStatus') || 'Active', remarks: get('remarks')
      });
      const dup = state.db.clients.find(x => (c.ntn && x.ntn && x.ntn.toLowerCase() === c.ntn.toLowerCase()) || x.name.toLowerCase() === c.name.toLowerCase());
      preview.push({ client: c, comp: clientCompleteness(c), dupId: dup ? dup.id : null, dupName: dup ? dup.name : '', action: dup ? 'merge' : 'import' });
    }
    eui.impPreview = preview;
  }

  // Drag-and-drop rescheduling on Monthly Calendar
  let draggedCalId = null;
  document.addEventListener('dragstart', (e) => {
    const p = e.target.closest('[data-drag-cal]');
    if (p) draggedCalId = p.dataset.dragCal;
  });
  document.addEventListener('dragover', (e) => {
    const cell = e.target.closest('[data-drop-date]');
    if (cell && draggedCalId) { e.preventDefault(); cell.classList.add('dragover'); }
  });
  document.addEventListener('dragleave', (e) => {
    const cell = e.target.closest('[data-drop-date]');
    if (cell) cell.classList.remove('dragover');
  });
  document.addEventListener('drop', async (e) => {
    const cell = e.target.closest('[data-drop-date]');
    if (!cell || !draggedCalId) return;
    e.preventDefault();
    cell.classList.remove('dragover');
    const t = (state.db.calendarTasks || []).find(x => x.id === draggedCalId);
    draggedCalId = null;
    if (t && t.dueDate !== cell.dataset.dropDate) {
      t.dueDate = cell.dataset.dropDate;
      await saveDb('CALENDAR_RESCHEDULED', 'calendarTask', t.id, `Moved ${t.taskCode} to ${t.dueDate}`);
      renderCalendar();
      showToast(`Task rescheduled to ${fmtDate(t.dueDate)}.`);
    }
  });

  function renderTab(tab) {
    if (tab === 'ref') renderReferrals();
    if (tab === 'cal') renderCalendar();
    if (tab === 'import') renderClientImportTab();
  }

  return {
    renderTab, renderClientEnhancements, syncMissingInfoTasks, calculateCommissionForReceipt,
    renderIntegratedDashboard, renderAllReports, appendEnhancementAlerts
  };
})();
