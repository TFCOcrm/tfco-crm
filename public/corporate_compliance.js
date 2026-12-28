/* TANVEER FAISAL & CO. — Corporate Compliance Module (Phase 3 — SECP / Companies Act 2017)
 * Step 2: Corporate Profile (with Dedicated UBO Register, Reconciliation vs Filed Return,
 *         Third Schedule Company Size Classification, eZfile Secret Blocker) & Read-Only Gap Report.
 */
window.TFCO_CORP = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, exportExcelWorkbook, api, loadDb } = T;

  const ui = {
    subtab: 'dashboard', // 'dashboard' | 'profiles' | 'gap' | 'obligations' | 'events' | 'calendar' | 'notices' | 'updates'
    statusFilter: 'Active',
    search: '',
    meta: null,
    gapReport: null,
    obligations: null,
    events: null,
    calendarItems: null,
    notices: null,
    dashboard: null,
    aiAns: null,
    calClientId: '',
    calFinYear: 2026,
    oblCat: 'All'
  };

  const REVIEWER_ROLES = ['Administrator', 'Partner', 'Executive Director', 'Manager'];
  const LEGAL_STRUCTURES = ['Private Limited', 'Single Member Company', 'Public Unlisted', 'Public Listed', 'Section 42 Company', 'Foreign Company / Branch', 'LLP'];

  function isReviewer() { return !!(state.user && REVIEWER_ROLES.includes(state.user.role)); }

  async function ensureMeta(force) {
    if (ui.meta && !force) return ui.meta;
    ui.meta = await api('/api/corporate/meta');
    return ui.meta;
  }

  async function ensureGap(force) {
    if (ui.gapReport && !force) return ui.gapReport;
    ui.gapReport = await api('/api/corporate/gap-report');
    return ui.gapReport;
  }

  function renderMain() {
    const host = document.getElementById('corpcompView');
    if (!host) return;
    if (!ui.meta) {
      host.innerHTML = `<div class="panel-head"><div><h2>Corporate Compliance Module — Phase 3 (SECP / Companies Act 2017)</h2><div class="sub">Loading SECP sources and corporate metadata...</div></div></div>`;
      ensureMeta().then(() => renderMain()).catch(err => {
        host.innerHTML = `<div class="body"><div class="banner err">Failed to load Corporate Compliance metadata: ${esc(err.message)}</div></div>`;
      });
      return;
    }
    const counts = ui.meta.counts || {};
    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Corporate Compliance Module — Phase 3 (SECP / Companies Act 2017 &amp; CR 2024)</h2>
          <div class="sub">${counts.sources || 8} Official SECP Sources · ${counts.obligations || 0} Corporate Rules · ${counts.events || 0} Events · eZfile Passwords/PINs/OTPs Strictly Prohibited · Zero Automatic SECP Submission</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small ${ui.subtab === 'dashboard' ? 'primary' : ''}" data-act="corp-tab" data-arg="dashboard">Dashboard</button>
          <button type="button" class="btn small ${ui.subtab === 'profiles' ? 'primary' : ''}" data-act="corp-tab" data-arg="profiles">Profiles &amp; Size</button>
          <button type="button" class="btn small ${ui.subtab === 'gap' ? 'primary' : ''}" data-act="corp-tab" data-arg="gap">Gap Report</button>
          <button type="button" class="btn small ${ui.subtab === 'obligations' ? 'primary' : ''}" data-act="corp-tab" data-arg="obligations">Rules (${counts.obligations || 18})</button>
          <button type="button" class="btn small ${ui.subtab === 'events' ? 'primary' : ''}" data-act="corp-tab" data-arg="events">Events</button>
          <button type="button" class="btn small ${ui.subtab === 'calendar' ? 'primary' : ''}" data-act="corp-tab" data-arg="calendar">Calendar &amp; Tasks</button>
          <button type="button" class="btn small ${ui.subtab === 'notices' ? 'primary' : ''}" data-act="corp-tab" data-arg="notices">SECP Notices</button>
          <button type="button" class="btn small ${ui.subtab === 'updates' ? 'primary' : ''}" data-act="corp-tab" data-arg="updates">Updates &amp; AI</button>
        </div>
      </div>
      <div class="body" id="corpcompBody"></div>
    `;
    if (ui.subtab === 'dashboard') renderDashboard();
    else if (ui.subtab === 'gap') renderGapReport();
    else if (ui.subtab === 'obligations') renderObligations();
    else if (ui.subtab === 'events') renderEvents();
    else if (ui.subtab === 'calendar') renderCalendar();
    else if (ui.subtab === 'notices') renderNotices();
    else if (ui.subtab === 'updates') renderUpdatesAndAi();
    else renderProfilesDirectory();
  }

  function renderProfilesDirectory() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    const all = (state.db && state.db.clients) ? state.db.clients : [];
    const q = (ui.search || '').trim().toLowerCase();

    const filtered = all.filter(c => {
      const st = (c.clientStatus || '').trim() || '(Blank)';
      if (q) {
        const cp = c.corporateProfile || {};
        const hay = `${c.id || ''} ${c.name || ''} ${c.secpRegNo || ''} ${cp.incorporationNo || ''} ${cp.legalStructure || ''} ${st}`.toLowerCase();
        return hay.includes(q);
      }
      if (ui.statusFilter === 'All') return true;
      return st === ui.statusFilter;
    });

    const activeCnt = all.filter(c => c.clientStatus === 'Active').length;
    const inactiveCnt = all.filter(c => c.clientStatus === 'Inactive').length;

    body.innerHTML = `
      <div class="banner warn" style="margin-bottom:12px">
        <b>Security &amp; Classification Rules:</b> Never store eZfile passwords, PINs, or one-time codes in the CRM. Companies are never classified by name or industry — incomplete or unverified rules display <b>Company Size Classification Pending Verification</b>.
      </div>
      <div class="cols" style="margin-bottom:12px">
        <div class="tile"><b>${all.length}</b><span>Total Clients</span></div>
        <div class="tile good"><b>${activeCnt}</b><span>Active (Default)</span></div>
        <div class="tile warn"><b>${inactiveCnt}</b><span>Inactive (Searchable)</span></div>
        <div class="tile info"><b>${(ui.meta.counts || {}).sources || 8}</b><span>SECP Sources</span></div>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center">
        <input type="search" id="corpSearch" value="${esc(ui.search)}" placeholder="Search all clients (Active, Inactive & Closed) by name, ID, CUIN..." style="flex:1;min-width:260px">
        <div class="filters">
          ${['Active','Inactive','Closed','All'].map(st => `<button type="button" class="chip" data-act="corp-status" data-arg="${st}" aria-pressed="${ui.statusFilter === st && !q ? 'true' : 'false'}">${st}</button>`).join('')}
        </div>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Client ID</th><th>Company / Entity</th><th>CUIN &amp; Structure</th><th>Third Schedule Size Class</th><th>UBO / Last AGM</th><th>Action</th></tr></thead>
        <tbody>${filtered.length ? filtered.map(c => {
          const cp = c.corporateProfile || {};
          const cuin = cp.incorporationNo || c.secpRegNo || '';
          const sz = (cp.sizeEvaluation && cp.sizeEvaluation.classification) || cp.sizeClass || 'Company Size Classification Pending Verification';
          const szPending = sz.includes('Pending');
          const ubos = Array.isArray(cp.beneficialOwners) ? cp.beneficialOwners.length : 0;
          return `<tr>
            <td class="mono">${esc(c.id)}</td>
            <td><b>${esc(c.name)}</b> <span class="pill ${c.clientStatus === 'Active' ? 'good' : 'warn'}">${esc(c.clientStatus || '(Blank)')}</span></td>
            <td class="meta"><span class="mono">${cuin ? esc(cuin) : 'CUIN Unknown'}</span><div>${esc(cp.legalStructure || 'Structure Unverified')}</div></td>
            <td><span class="pill ${szPending ? 'warn' : 'good'}">${esc(sz)}</span></td>
            <td class="meta">UBOs: <b>${ubos}</b> · AGM: ${esc(cp.lastAgmDate || c.agm || '—')}${cp.verified ? ' <span class="pill good">Verified</span>' : ''}</td>
            <td><button type="button" class="btn small primary" data-act="corp-profile-open" data-arg="${esc(c.id)}">Corporate Profile</button></td>
          </tr>`;
        }).join('') : `<tr><td colspan="6" class="empty">No clients match this filter.</td></tr>`}</tbody>
      </table></div>
    `;
    const el = document.getElementById('corpSearch');
    if (el) el.addEventListener('input', (e) => { ui.search = e.target.value; renderProfilesDirectory(); const e2 = document.getElementById('corpSearch'); if (e2) { e2.focus(); e2.setSelectionRange(e2.value.length, e2.value.length); } });
  }

  function renderGapReport() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.gapReport) {
      body.innerHTML = `<div class="meta">Running live read-only Corporate Data Gap Report...</div>`;
      ensureGap().then(() => renderGapReport()).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const r = ui.gapReport, mc = r.missingCounts || {}, gaps = r.clientGaps || [], tot = (r.summary && r.summary.totalClients) || 0;
    body.innerHTML = `
      <div class="banner info" style="margin-bottom:12px"><b>Read-Only Corporate Audit (0 records modified automatically):</b> Generated ${esc(r.generatedAt || '')}.</div>
      <div class="dash-card">
        <h3>Missing Corporate &amp; SECP Profile Fields (Across ${tot} Clients)</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Field</th><th class="n">Missing Count</th><th class="n">% Missing</th></tr></thead>
          <tbody>${Object.entries(mc).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${v}</td><td class="n">${tot ? Math.round((v / tot) * 100) : 0}%</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="dash-card">
        <h3>Client-Wise Corporate Gaps (${gaps.length})</h3>
        <div class="scroll" style="max-height:340px"><table class="tbl"><thead><tr><th>ID</th><th>Client</th><th>Status</th><th class="n">Completeness</th><th>Missing Fields</th><th>Action</th></tr></thead>
          <tbody>${gaps.map(g => `<tr><td class="mono">${esc(g.clientId)}</td><td><b>${esc(g.clientName)}</b></td><td>${esc(g.clientStatus)}</td><td class="n">${g.completenessPct}%</td><td class="meta">${esc((g.missingFields || []).join(', '))}</td><td><button type="button" class="btn small" data-act="corp-profile-open" data-arg="${esc(g.clientId)}">Edit</button></td></tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  function openCorporateProfileModal(clientId) {
    const c = (state.db.clients || []).find(x => x.id === clientId);
    if (!c) { showToast('Client not found.', true); return; }
    const cp = c.corporateProfile || {};
    const sz = cp.sizeEvaluation || { classification: 'Company Size Classification Pending Verification', ruleVersion: 'Third Schedule (Pending Verification)', criterionMet: 'Enter verified metrics & verify Third Schedule rule.' };
    const diffs = cp.reconciliationDiffs || [];
    const ubos = Array.isArray(cp.beneficialOwners) ? cp.beneficialOwners : [];
    const isSelf = cp.enteredBy && state.user && cp.enteredBy === state.user.id;

    showModal(`
      <div style="max-width:940px;width:95vw">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px">
          <div>
            <h2 style="margin:0">Corporate (SECP) Profile — ${esc(c.name)}</h2>
            <div class="meta">Permanent Client ID: <b>${esc(c.id)}</b> · ${cp.verified ? `<span class="pill good">Verified by ${esc(cp.verifiedByName || '')}</span>` : '<span class="pill warn">Unverified</span>'}</div>
          </div>
          <div style="display:flex;gap:6px">
            ${isReviewer() && cp.enteredAt && !cp.verified && !isSelf ? `<button type="button" class="btn small good" data-act="corp-profile-verify" data-arg="${esc(c.id)}">Verify Corporate Profile</button>` : ''}
            <button type="button" class="btn small" data-act="modal-close">Close</button>
          </div>
        </div>

        <div class="banner ${sz.isPending !== false ? 'warn' : 'good'}" style="margin-bottom:10px;font-size:13px">
          <b>Third Schedule Size Classification:</b> ${esc(sz.classification)}<br>
          <span class="meta">Rule: ${esc(sz.ruleVersion || '')} · Reason: ${esc(sz.criterionMet || '')}</span>
        </div>

        ${diffs.length ? `
        <div class="banner err" style="margin-bottom:10px;font-size:12px">
          <b>Reconciliation Differences vs Latest Filed Return (Not Auto-Overwritten):</b>
          ${diffs.map(d => `<div>• <b>${esc(d.field)}:</b> Profile = <code>${esc(d.profileValue)}</code> vs Filed Return = <code>${esc(d.filedValue)}</code></div>`).join('')}
        </div>` : ''}

        <div class="banner warn" style="margin-bottom:10px;font-size:12px"><b>PROHIBITED:</b> Never enter eZfile passwords, PINs, or one-time codes.</div>

        <form id="corpProfileForm">
          <fieldset>
            <legend>Incorporation, Legal Structure &amp; Capital / Size Metrics</legend>
            <div class="grid">
              <div class="fld"><label>CUIN / Incorporation No.</label><input type="text" id="cp_cuin" value="${esc(cp.incorporationNo || c.secpRegNo || '')}" placeholder="e.g. 0123456"></div>
              <div class="fld"><label>Incorporation Date</label><input type="date" id="cp_incdate" value="${esc(cp.incorporationDate || c.incorporationDate || '')}"></div>
              <div class="fld"><label>Legal Structure</label><select id="cp_struct"><option value="">— Unknown —</option>${LEGAL_STRUCTURES.map(s => `<option value="${esc(s)}"${cp.legalStructure === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
              <div class="fld"><label>Listed Status</label><select id="cp_listed">${['Unknown','Listed','Unlisted','Not applicable'].map(v => `<option value="${v}"${(cp.listedStatus || 'Unknown') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="fld"><label>Public Interest / SOE Status</label><select id="cp_pic">${['Unknown','Yes','No'].map(v => `<option value="${v}"${(cp.publicInterestStatus || 'Unknown') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="fld"><label>Financial Year-End</label><input type="date" id="cp_ye" value="${esc(cp.yearEnd || c.periodEnd || '')}"></div>
              <div class="fld"><label>Authorized Capital (PKR)</label><input type="number" step="any" id="cp_authcap" value="${esc(cp.authorizedCapitalPkr ?? '')}"></div>
              <div class="fld"><label>Paid-Up Capital (PKR)</label><input type="number" step="any" id="cp_paidcap" value="${esc(cp.paidUpCapitalPkr ?? '')}" placeholder="Used for Rs 3M / Rs 10M & Third Schedule"></div>
              <div class="fld"><label>Annual Turnover (PKR)</label><input type="number" step="any" id="cp_turn" value="${esc(cp.turnoverPkr ?? '')}"></div>
              <div class="fld"><label>Total Assets (PKR)</label><input type="number" step="any" id="cp_assets" value="${esc(cp.totalAssetsPkr ?? '')}"></div>
              <div class="fld"><label>Employee Count</label><input type="number" step="1" id="cp_emps" value="${esc(cp.employeeCount ?? '')}"></div>
              <div class="fld"><label>TFCO Corporate Engagement Scope</label><select id="cp_scope"><option value="true"${cp.inTfcoCorporateScope ? ' selected' : ''}>In TFCO Corporate Scope</option><option value="false"${!cp.inTfcoCorporateScope ? ' selected' : ''}>Not in TFCO scope</option></select></div>
              <div class="fld" style="grid-column:span 2"><label>Registered Office Address</label><input type="text" id="cp_office" value="${esc(cp.registeredOffice || c.registeredAddress || '')}"></div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Officers, Auditor, AGM, Licences &amp; Charges</legend>
            <div class="grid">
              <div class="fld"><label>Chief Executive</label><input type="text" id="cp_ceo" value="${esc(cp.chiefExecutive || '')}"></div>
              <div class="fld"><label>Company Secretary</label><input type="text" id="cp_sec" value="${esc(cp.companySecretary || '')}"></div>
              <div class="fld"><label>External Auditor</label><input type="text" id="cp_aud" value="${esc(cp.auditor || '')}"></div>
              <div class="fld"><label>Directors / LLP Partners (comma separated)</label><input type="text" id="cp_dirs" value="${esc((cp.directors || []).join(', '))}"></div>
              <div class="fld"><label>Last AGM Date</label><input type="date" id="cp_agm" value="${esc(cp.lastAgmDate || c.agm || '')}"></div>
              <div class="fld"><label>Last Annual Return Date</label><input type="date" id="cp_aret" value="${esc(cp.lastAnnualReturnDate || '')}"></div>
              <div class="fld"><label>No Change Since Last Annual Return?</label><select id="cp_nochg">${['Unknown','Yes','No'].map(v => `<option value="${v}"${(cp.noChangeSinceLastReturn || 'Unknown') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="fld"><label>SECP Licences (e.g. Section 42 conditions)</label><input type="text" id="cp_lic" value="${esc(cp.secpLicencesNote || '')}"></div>
              <div class="fld"><label>Charges &amp; Mortgages Summary</label><input type="text" id="cp_chg" value="${esc(cp.chargesNote || '')}"></div>
              <div class="fld"><label>Evidence Reference (Form A / COI / Form 9)</label><input type="text" id="cp_ev" value="${esc(cp.evidenceRef || '')}" required></div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Dedicated Beneficial Ownership (UBO) Register — Form 19 (${ubos.length} recorded)</legend>
            <div class="fld"><label>Beneficial Owners (one per line: Name | Ownership % | Declaration Date YYYY-MM-DD | Form 19 Status)</label>
              <textarea id="cp_ubos" rows="2" placeholder="e.g. Mr. Ahmed Khan | 40% | 2026-07-15 | Form 19 Filed">${esc(ubos.map(u => `${u.name || ''} | ${u.ownershipPct || ''} | ${u.declarationDate || ''} | ${u.form19Status || ''}`).join('\n'))}</textarea>
            </div>
          </fieldset>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Save Corporate Profile</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);

    document.getElementById('corpProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const uboLines = (document.getElementById('cp_ubos').value || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const [name, ownershipPct, declarationDate, form19Status] = l.split('|').map(x => (x || '').trim());
        return { name, ownershipPct, declarationDate, form19Status };
      });
      const payload = {
        incorporationNo: document.getElementById('cp_cuin').value.trim(),
        incorporationDate: document.getElementById('cp_incdate').value,
        legalStructure: document.getElementById('cp_struct').value,
        listedStatus: document.getElementById('cp_listed').value,
        publicInterestStatus: document.getElementById('cp_pic').value,
        yearEnd: document.getElementById('cp_ye').value,
        authorizedCapitalPkr: document.getElementById('cp_authcap').value,
        paidUpCapitalPkr: document.getElementById('cp_paidcap').value,
        turnoverPkr: document.getElementById('cp_turn').value,
        totalAssetsPkr: document.getElementById('cp_assets').value,
        employeeCount: document.getElementById('cp_emps').value,
        inTfcoCorporateScope: document.getElementById('cp_scope').value === 'true',
        registeredOffice: document.getElementById('cp_office').value.trim(),
        chiefExecutive: document.getElementById('cp_ceo').value.trim(),
        companySecretary: document.getElementById('cp_sec').value.trim(),
        auditor: document.getElementById('cp_aud').value.trim(),
        directors: document.getElementById('cp_dirs').value.split(',').map(x => x.trim()).filter(Boolean),
        lastAgmDate: document.getElementById('cp_agm').value,
        lastAnnualReturnDate: document.getElementById('cp_aret').value,
        noChangeSinceLastReturn: document.getElementById('cp_nochg').value,
        secpLicencesNote: document.getElementById('cp_lic').value.trim(),
        chargesNote: document.getElementById('cp_chg').value.trim(),
        evidenceRef: document.getElementById('cp_ev').value.trim(),
        beneficialOwners: uboLines
      };
      try {
        await api(`/api/corporate/clients/${encodeURIComponent(c.id)}/profile`, { method: 'POST', body: JSON.stringify(payload) });
        await loadDb();
        ui.gapReport = null;
        closeModal();
        showToast('Corporate profile saved (Unverified pending reviewer check).');
        renderMain();
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });
  }

  function renderObligations() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.obligations) {
      body.innerHTML = `<div class="meta">Loading SECP corporate obligation rules...</div>`;
      api('/api/corporate/obligations').then(res => { ui.obligations = res; renderObligations(); }).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const all = ui.obligations || [];
    const cats = ['All', 'Annual', 'Event', 'Governance', 'Foreign-Exit'];
    const filtered = all.filter(o => ui.oblCat === 'All' || o.category === ui.oblCat);
    body.innerHTML = `
      <div class="banner warn" style="margin-bottom:12px">
        <b>SECP Approval Gate:</b> Only <b>Approved</b> rules backed by a <b>Binding</b> statutory source may create confirmed corporate deadlines or tasks. Draft &amp; Guidance sources are blocked from approval. Internal actions (e.g. holding an AGM) are separated from SECP filings.
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <div class="filters">${cats.map(c => `<button type="button" class="chip" data-act="corp-obl-cat" data-arg="${esc(c)}" aria-pressed="${ui.oblCat === c ? 'true' : 'false'}">${esc(c)}</button>`).join('')}</div>
        <button type="button" class="btn small primary" data-act="corp-obl-propose-modal">+ Propose Rule / New Version</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Rule ID / Ver</th><th>Category / Action &amp; Title</th><th>Versioned Form &amp; Trigger</th><th>Deadline Status</th><th>Approval &amp; Source</th><th>Action</th></tr></thead>
        <tbody>${filtered.map(o => {
          const isSelf = state.user && o.preparerId === state.user.id;
          const stCls = o.approvalStatus === 'Approved' ? 'good' : o.approvalStatus === 'Pending technical review' ? 'warn' : '';
          return `<tr>
            <td class="mono"><b>${esc(o.obligationId)}</b> v${esc(o.version)}${o.isStarter ? '<div><span class="pill info">Starter</span></div>' : ''}</td>
            <td><span class="pill">${esc(o.category)}</span> <span class="pill info">${esc(o.actionType)}</span> <b>${esc(o.title)}</b><div class="meta">${esc(o.exemptionsNote || '')}</div></td>
            <td class="meta"><b>${esc(o.formName || '—')}</b> (${esc(o.formVersion || '')})<div>Trigger: ${esc(o.triggerEvent || '')}</div></td>
            <td>${o.isApprovedActive ? `<span class="pill good">${esc(o.dueDateDisplay)}</span>` : `<span class="pill warn">Due Date Pending Verification</span>`}${o.startingPosition ? `<div class="meta" style="margin-top:3px">To verify: ${esc(o.startingPosition)}</div>` : ''}</td>
            <td class="meta"><span class="pill ${stCls}">${esc(o.approvalStatus)}</span><div>${esc(o.sourceId)} (${esc(o.sourceBindingType)})</div><div>${o.legalProvision ? `<b>${esc(o.legalProvision)}</b>` : 'Provision not yet verified'}</div></td>
            <td style="white-space:nowrap">
              ${o.approvalStatus === 'Pending technical review' && isReviewer()
                ? (isSelf ? '<span class="meta">Self-entry</span>' : `<button type="button" class="btn small good" data-act="corp-obl-review-modal" data-arg="${esc(o.id)}">Verify &amp; Approve</button>`)
                : `<button type="button" class="btn small" data-act="corp-obl-propose-modal" data-arg="${esc(o.obligationId)}">New Version</button>`}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
    `;
  }

  function openOblReviewModal(recId) {
    const o = (ui.obligations || []).find(x => x.id === recId);
    if (!o) return;
    showModal(`
      <div style="max-width:700px;width:92vw">
        <h2 style="margin-top:0">Verify &amp; Approve Corporate Rule — ${esc(o.obligationId)} (v${esc(o.version)})</h2>
        <div class="meta" style="margin-bottom:10px"><b>${esc(o.title)}</b> · Form: ${esc(o.formName)} · Starting position: ${esc(o.startingPosition || 'None')}</div>
        <form id="corpOblRevForm">
          <div class="grid">
            <div class="fld"><label>Verified Legal Provision (Mandatory)</label><input type="text" id="cor_prov" value="${esc(o.legalProvision || '')}" placeholder="e.g. Companies Act 2017 s.132 / CR 2024 Reg.27"></div>
            <div class="fld"><label>Evidence Reference (Mandatory)</label><input type="text" id="cor_ev" value="${esc(o.evidenceRef || '')}" placeholder="Consolidated Act / Gazette / SRO citation"></div>
            <div class="fld"><label>Source Binding Classification</label>
              <select id="cor_bind">
                <option value="Binding"${o.sourceBindingType === 'Binding' ? ' selected' : ''}>Binding (Statute / Regulations / SRO — Allowed)</option>
                <option value="Guidance"${o.sourceBindingType === 'Guidance' ? ' selected' : ''}>Guidance (Blocked from Approval)</option>
                <option value="Draft"${o.sourceBindingType === 'Draft' ? ' selected' : ''}>Draft (Blocked from Approval)</option>
              </select>
            </div>
            <div class="fld"><label>Current Form &amp; Version</label><input type="text" id="cor_form" value="${esc(o.formName || '')}"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Reviewer Technical Note</label><textarea id="cor_note" rows="2">${esc(o.reviewNote || '')}</textarea></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="button" class="btn danger" data-act="corp-obl-decide" data-arg="${esc(o.id)}:Rejected">Reject</button>
            <button type="button" class="btn primary" data-act="corp-obl-decide" data-arg="${esc(o.id)}:Approved">Approve Rule</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
  }

  function openOblProposeModal(existingId) {
    const prev = existingId ? (ui.obligations || []).find(x => x.obligationId === existingId && !x.supersededBy) : null;
    showModal(`
      <div style="max-width:700px;width:92vw">
        <h2 style="margin-top:0">${prev ? `Propose New Version of ${esc(prev.obligationId)}` : 'Propose New Corporate Rule'}</h2>
        <form id="corpOblPropForm">
          <div class="grid">
            <div class="fld"><label>Obligation ID</label><input type="text" id="cop_id" value="${esc(prev ? prev.obligationId : '')}" ${prev ? 'readonly' : ''} placeholder="e.g. CORP-EVT-AUDIT" required></div>
            <div class="fld"><label>Category</label><select id="cop_cat">${['Annual','Event','Governance','Foreign-Exit'].map(c => `<option${prev && prev.category === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
            <div class="fld"><label>Action Type</label><select id="cop_act">${['SECP Filing','Internal Action'].map(a => `<option${prev && prev.actionType === a ? ' selected' : ''}>${a}</option>`).join('')}</select></div>
            <div class="fld"><label>Form Name</label><input type="text" id="cop_form" value="${esc(prev ? prev.formName : '')}" placeholder="e.g. Form 9"></div>
            <div class="fld" style="grid-column:span 2"><label>Title</label><input type="text" id="cop_title" value="${esc(prev ? prev.title : '')}" required></div>
            <div class="fld"><label>Deadline Formula</label><input type="text" id="cop_formula" value="${esc(prev ? prev.deadlineFormula : '')}"></div>
            <div class="fld"><label>Starting Position to Verify</label><input type="text" id="cop_pos" value="${esc(prev ? prev.startingPosition : '')}"></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Submit Proposal (Pending Review)</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('corpOblPropForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/corporate/obligations/propose', {
          method: 'POST',
          body: JSON.stringify({
            obligationId: document.getElementById('cop_id').value.trim(),
            category: document.getElementById('cop_cat').value,
            actionType: document.getElementById('cop_act').value,
            formName: document.getElementById('cop_form').value.trim(),
            title: document.getElementById('cop_title').value.trim(),
            deadlineFormula: document.getElementById('cop_formula').value.trim(),
            startingPosition: document.getElementById('cop_pos').value.trim()
          })
        });
        closeModal();
        ui.obligations = null; ui.meta = null;
        showToast('Corporate rule proposed (Pending technical review).');
        renderMain();
      } catch (err) { showToast(err.message || 'Proposal failed.', true); }
    });
  }

  function renderEvents() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.events) {
      body.innerHTML = `<div class="meta">Loading corporate event intake register...</div>`;
      api('/api/corporate/events').then(res => { ui.events = res; renderEvents(); }).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const list = ui.events || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>Corporate Event Intake:</b> Record actual AGM dates, officer/auditor changes (Form 9), UBO declarations (Form 19), registered office, capital, and charge events. Late discoveries (&gt; 15 days after event) are flagged automatically. Extracted suggestions have zero effect until confirmed.</div>
        <button type="button" class="btn small primary" data-act="corp-evt-new-modal" style="margin-left:8px">+ Record Corporate Event</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Event ID &amp; Type</th><th>Client</th><th>Event Date &amp; Told Date</th><th>Flags &amp; Status</th><th>Evidence</th><th>Action</th></tr></thead>
        <tbody>${list.length ? list.map(ev => `<tr>
          <td class="mono"><b>${esc(ev.eventId)}</b><div><span class="pill info">${esc(ev.eventType)}</span></div></td>
          <td><b>${esc(ev.clientName)}</b></td>
          <td class="mono">Event: <b>${esc(ev.eventDate)}</b><div>Told TFCO: ${esc(ev.dateTfcoTold)}</div></td>
          <td>
            ${ev.lateDiscoveryFlag ? '<span class="pill crit">LATE DISCOVERY (Past Deadline)</span> ' : ''}
            ${ev.isSuggestion ? '<span class="pill warn">Unconfirmed Suggestion</span>' : '<span class="pill good">Confirmed</span>'}
          </td>
          <td class="meta">${esc(ev.evidenceRef || '—')}</td>
          <td>${ev.isSuggestion ? `<button type="button" class="btn small good" data-act="corp-evt-confirm" data-arg="${esc(ev.eventId)}">Confirm Event</button>` : '<span class="meta">Active</span>'}</td>
        </tr>`).join('') : `<tr><td colspan="6" class="empty">No corporate events recorded yet.</td></tr>`}</tbody>
      </table></div>
    `;
  }

  function openNewEventModal() {
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const types = ['Actual AGM Held','Officer / Auditor Change','UBO Change Declaration','Registered Office Change','Share Allotment / Capital Change','Charge / Mortgage Event','Name / Constitution Change','LLP Partner Change','Winding-Up / Easy Exit'];
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Record Corporate Event</h2>
        <form id="corpEvtForm">
          <div class="grid">
            <div class="fld"><label>Client</label><select id="ce_cid" required><option value="">— Select Client —</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('')}</select></div>
            <div class="fld"><label>Event Type</label><select id="ce_type">${types.map(t => `<option>${t}</option>`).join('')}</select></div>
            <div class="fld"><label>Actual Event Date</label><input type="date" id="ce_edate" required></div>
            <div class="fld"><label>Date TFCO Was Informed</label><input type="date" id="ce_tdate" value="${new Date().toISOString().slice(0,10)}" required></div>
            <div class="fld" style="grid-column:span 2"><label>Evidence Reference (Board Resolution / Form 18 / Resignation Letter)</label><input type="text" id="ce_ev" required></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Record Event</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('corpEvtForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/corporate/events', {
          method: 'POST',
          body: JSON.stringify({
            clientId: document.getElementById('ce_cid').value,
            eventType: document.getElementById('ce_type').value,
            eventDate: document.getElementById('ce_edate').value,
            dateTfcoTold: document.getElementById('ce_tdate').value,
            evidenceRef: document.getElementById('ce_ev').value.trim()
          })
        });
        closeModal();
        ui.events = null;
        showToast(res.lateDiscoveryFlag ? `Event ${res.eventId} logged — LATE DISCOVERY FLAGGED!` : `Event ${res.eventId} recorded.`);
        renderEvents();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  function renderCalendar() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.calendarItems) {
      body.innerHTML = `<div class="meta">Loading corporate compliance calendar...</div>`;
      api('/api/corporate/calendar').then(res => { ui.calendarItems = res; renderCalendar(); }).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const items = (ui.calendarItems || []).filter(i => !ui.calClientId || i.clientId === ui.calClientId);
    body.innerHTML = `
      <div class="dash-card" style="margin-bottom:12px">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <select id="ccal_cid" style="min-width:220px"><option value="">All Clients</option>${clients.map(c => `<option value="${esc(c.id)}"${ui.calClientId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          <input type="number" id="ccal_fy" value="${ui.calFinYear}" min="2024" max="2035" style="width:100px" title="Financial Year">
          <label style="font-size:13px"><input type="checkbox" id="ccal_sync" checked> Sync in-scope to CRM Tasks</label>
          <button type="button" class="btn small primary" data-act="corp-cal-gen">Generate / Refresh Calendar</button>
        </div>
        <div class="meta" style="margin-top:6px">Only <b>Approved Binding</b> SECP rules create deadlines. Dependent dates (Annual Return / Financial Statements) show as <b>Provisional</b> until the actual AGM date is logged, then recalculate automatically.</div>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Client &amp; Filing / Form</th><th>Period / Event</th><th>Dates (Statutory / Extended)</th><th>Status &amp; Scope</th><th>SECP Evidence</th><th>Action</th></tr></thead>
        <tbody>${items.length ? items.map(it => `<tr>
          <td><b>${esc(it.clientName)}</b><div><span class="pill">${esc(it.formName || it.actionType)}</span> ${esc(it.title)}</div></td>
          <td class="mono">${esc(it.periodOrEventId)}${it.isProvisional ? '<div><span class="pill warn">Provisional (Pending AGM)</span></div>' : ''}</td>
          <td class="mono" style="font-size:12px">Statutory: <b>${esc(it.statutoryDueDate)}</b>${it.extendedDueDate ? `<div>Extended: <b>${esc(it.extendedDueDate)}</b> (${esc(it.extensionRef)})</div>` : ''}</td>
          <td style="font-size:12px"><span class="pill ${it.dueStatus === 'Overdue' ? 'crit' : 'good'}">${esc(it.dueStatus)}</span> <span class="pill info">${esc(it.workStatus)}</span><div>${it.inTfcoScope ? 'In TFCO Scope' : '<span class="pill">Not in TFCO scope</span>'}</div></td>
          <td class="meta" style="font-size:12px">${it.acknowledgementRef ? `Ack/Challan: <b>${esc(it.acknowledgementRef)}</b> (${esc(it.filingDate)})` : 'No filing evidence yet'}</td>
          <td><button type="button" class="btn small primary" data-act="corp-cal-edit-modal" data-arg="${esc(it.calendarId)}">Update / File</button></td>
        </tr>`).join('') : `<tr><td colspan="6" class="empty">No corporate calendar items generated yet. Approve SECP rules in Obligation Rules, select a client, and click Generate Calendar.</td></tr>`}</tbody>
      </table></div>
    `;
    const sel = document.getElementById('ccal_cid');
    if (sel) sel.addEventListener('change', (e) => { ui.calClientId = e.target.value; renderCalendar(); });
  }

  function openCalEditModal(calId) {
    const it = (ui.calendarItems || []).find(x => x.calendarId === calId);
    if (!it) return;
    const staff = (state.db.users || []).filter(u => u.active !== false);
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Update SECP Filing — ${esc(it.obligationId)} (${esc(it.periodOrEventId)})</h2>
        <form id="ccalEditForm">
          <div class="grid">
            <div class="fld"><label>Work Status</label><select id="ccu_st">${['Not Started','In Progress','Pending Client Documents','Pending Management Review','Filed','Rejected by SECP','Resubmitted','Completed'].map(s => `<option value="${s}"${it.workStatus === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="fld"><label>Assigned Staff</label><select id="ccu_emp"><option value="">— Unassigned —</option>${staff.map(u => `<option value="${esc(u.id)}"${it.assignedEmployeeId === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}</select></div>
            <div class="fld"><label>SECP Acknowledgement / Challan Ref (Mandatory for Filed/Resubmitted)</label><input type="text" id="ccu_ack" value="${esc(it.acknowledgementRef || '')}"></div>
            <div class="fld"><label>Filing Date</label><input type="date" id="ccu_fdate" value="${esc(it.filingDate || '')}"></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Save Update</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('ccalEditForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/corporate/calendar/${encodeURIComponent(calId)}/update`, {
          method: 'POST',
          body: JSON.stringify({
            workStatus: document.getElementById('ccu_st').value,
            assignedEmployeeId: document.getElementById('ccu_emp').value,
            acknowledgementRef: document.getElementById('ccu_ack').value.trim(),
            filingDate: document.getElementById('ccu_fdate').value
          })
        });
        closeModal();
        ui.calendarItems = null;
        showToast('Corporate filing updated.');
        renderCalendar();
      } catch (err) { showToast(err.message || 'Update failed.', true); }
    });
  }

  function renderDashboard() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.dashboard) {
      body.innerHTML = `<div class="meta">Loading Corporate Compliance Dashboard...</div>`;
      api('/api/corporate/dashboard').then(res => { ui.dashboard = res; renderDashboard(); }).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const d = ui.dashboard, m = d.metrics || {};
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div class="meta">As at <b>${esc(d.asAtDate || '')}</b> · SECP &amp; Companies Act 2017 Overview</div>
        <button type="button" class="btn small" data-act="corp-gap-xlsx">Export Corporate Gap (Excel)</button>
      </div>
      ${m.failedSourceChecks ? `<div class="banner err" style="margin-bottom:10px"><b>Reviewer Alert:</b> ${m.failedSourceChecks} SECP source check(s) failed.</div>` : ''}
      <div class="cols" style="margin-bottom:14px">
        <div class="tile info"><b>${m.totalCorporateClients || 0}</b><span>Corporate Clients</span></div>
        <div class="tile good"><b>${m.upcomingFilings || 0}</b><span>Upcoming SECP Filings</span></div>
        <div class="tile crit"><b>${m.overdueFilings || 0}</b><span>Overdue Filings</span></div>
        <div class="tile warn"><b>${m.pendingDocuments || 0}</b><span>Pending Client Docs</span></div>
        <div class="tile good"><b>${m.completedFilings || 0}</b><span>Completed Filings</span></div>
        <div class="tile crit"><b>${m.openNotices || 0}</b><span>Open SECP Notices</span></div>
        <div class="tile info"><b>${m.newSecpUpdates || 0}</b><span>New SECP Updates</span></div>
        <div class="tile warn"><b>${m.pendingApprovals || 0}</b><span>Pending Rule Approvals</span></div>
        <div class="tile warn"><b>${m.incompleteProfiles || 0}</b><span>Incomplete Profiles</span></div>
      </div>
    `;
  }

  function renderNotices() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    if (!ui.notices) {
      body.innerHTML = `<div class="meta">Loading SECP notices and show-cause register...</div>`;
      api('/api/corporate/notices').then(res => { ui.notices = res; renderNotices(); }).catch(err => { body.innerHTML = `<div class="banner err">${esc(err.message)}</div>`; });
      return;
    }
    const list = ui.notices || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>SECP Notices, Show-Cause Proceedings, Orders &amp; Appeals:</b> Every response deadline must be confirmed by a reviewer against the actual notice.</div>
        <button type="button" class="btn small primary" data-act="corp-notice-new-modal" style="margin-left:8px">+ Log SECP Notice</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Notice ID &amp; Type</th><th>Client</th><th>Authority / Section</th><th>Served &amp; Deadline</th><th>Escalation</th><th>Action</th></tr></thead>
        <tbody>${list.length ? list.map(n => `<tr>
          <td class="mono"><b>${esc(n.noticeId)}</b><div><span class="pill">${esc(n.proceedingType)}</span></div></td>
          <td><b>${esc(n.clientName)}</b></td>
          <td>${esc(n.authority)} · ${esc(n.sectionRef || '—')}</td>
          <td class="mono">Served: ${esc(n.dateServed)}<div>Due: <b>${esc(n.responseDeadline)}</b> ${n.deadlineConfirmedBy ? '<span class="pill good">Confirmed</span>' : '<span class="pill warn">Unconfirmed</span>'}</div></td>
          <td><span class="pill ${String(n.escalation || '').includes('ESCALATE') ? 'crit' : 'info'}">${esc(n.escalation || n.status)}</span></td>
          <td>${isReviewer() && !n.deadlineConfirmedBy ? `<button type="button" class="btn small good" data-act="corp-notice-confirm" data-arg="${esc(n.noticeId)}">Confirm</button>` : '—'}</td>
        </tr>`).join('') : `<tr><td colspan="6" class="empty">No SECP notices or show-cause proceedings logged yet.</td></tr>`}</tbody>
      </table></div>
    `;
  }

  function openNewNoticeModal() {
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Log SECP Notice / Show-Cause / Appeal</h2>
        <form id="corpNtcForm">
          <div class="grid">
            <div class="fld"><label>Client</label><select id="cn_cid" required><option value="">— Select Client —</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
            <div class="fld"><label>Proceeding Type</label><select id="cn_type">${['Show-Cause','Notice','Order','Appeal'].map(t => `<option>${t}</option>`).join('')}</select></div>
            <div class="fld"><label>Authority</label><input type="text" id="cn_auth" value="SECP"></div>
            <div class="fld"><label>Section</label><input type="text" id="cn_sec" placeholder="e.g. CA 2017 s.132 / s.479"></div>
            <div class="fld"><label>Date Served</label><input type="date" id="cn_served" required></div>
            <div class="fld"><label>Response / Appeal Deadline</label><input type="date" id="cn_due" required></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Evidence / Notice Ref</label><input type="text" id="cn_ev"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="submit" class="btn primary">Log Notice</button><button type="button" class="btn" data-act="modal-close">Cancel</button></div>
        </form>
      </div>
    `);
    document.getElementById('corpNtcForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/corporate/notices', { method: 'POST', body: JSON.stringify({ clientId: document.getElementById('cn_cid').value, proceedingType: document.getElementById('cn_type').value, authority: document.getElementById('cn_auth').value.trim(), sectionRef: document.getElementById('cn_sec').value.trim(), dateServed: document.getElementById('cn_served').value, responseDeadline: document.getElementById('cn_due').value, evidenceRef: document.getElementById('cn_ev').value.trim() }) });
        closeModal(); ui.notices = null; ui.dashboard = null; showToast('SECP notice logged.'); renderNotices();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  function renderUpdatesAndAi() {
    const body = document.getElementById('corpcompBody');
    if (!body) return;
    const sources = (ui.meta && ui.meta.corporateSources) ? ui.meta.corporateSources : [];
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const ans = ui.aiAns;
    body.innerHTML = `
      <div class="dash-card">
        <h3>1. Zero-Egress Corporate (SECP) AI Assistant</h3>
        <div class="meta" style="margin-bottom:8px">Answers only from stored &amp; cited SECP records, states as-at date, separates Binding Requirements from Guidance/Pending, and blocks eZfile passwords/PINs/OTPs.</div>
        <form id="corpAiForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <select id="cai_cid" style="min-width:200px"><option value="">All Clients</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
          <input type="text" id="cai_q" placeholder="e.g. Which SECP filings apply? / What is the applicable company classification? / Which documents are required?" style="flex:1;min-width:260px" required>
          <button type="submit" class="btn small primary">Ask Corporate AI</button>
        </form>
        ${ans ? `
          <div class="banner ${ans.grounded ? 'info' : 'warn'}"><b>As at ${esc(ans.asAtDate)}:</b> ${esc(ans.answer)}</div>
          ${(ans.bindingRequirements || []).length ? `<div style="margin-top:8px"><b>Binding Approved Requirements:</b><ul>${ans.bindingRequirements.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
          ${(ans.guidanceOrPending || []).length ? `<div style="margin-top:8px"><b>Guidance / Pending Verification:</b><ul>${ans.guidanceOrPending.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        ` : ''}
      </div>
      <div class="dash-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h3 style="margin:0">2. Official SECP Sources &amp; Update Monitoring (${sources.length})</h3>
          <button type="button" class="btn small primary" data-act="corp-notif-manual-modal">+ Log Manual SECP Notification</button>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Source ID &amp; Label</th><th>Legislation / Publication</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${sources.map(s => `<tr>
            <td class="mono"><b>${esc(s.sourceId)}</b><div><span class="pill ${s.bindingType === 'Binding' ? 'good' : 'warn'}">${esc(s.bindingType)}</span></div></td>
            <td><b>${esc(s.lawName)}</b><div class="meta"><a href="${esc(s.officialUrl)}" target="_blank" rel="noopener">${esc(s.officialUrl)}</a></div></td>
            <td><span class="pill ${String(s.status || '').includes('Failed') ? 'crit' : 'good'}">${esc(s.status || 'Active')}</span></td>
            <td><button type="button" class="btn small" data-act="corp-src-check" data-arg="${esc(s.sourceId)}">Check Now</button></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
    document.getElementById('corpAiForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        ui.aiAns = await api('/api/corporate/ai/ask', { method: 'POST', body: JSON.stringify({ question: document.getElementById('cai_q').value, clientId: document.getElementById('cai_cid').value }) });
        renderUpdatesAndAi();
      } catch (err) { showToast(err.message || 'Query failed.', true); }
    });
  }

  function openManualNotifModal() {
    showModal(`
      <div style="max-width:600px;width:92vw">
        <h2 style="margin-top:0">Log Manual SECP SRO / Circular / Amendment</h2>
        <form id="corpNotifForm">
          <div class="grid">
            <div class="fld"><label>Source ID</label><input type="text" id="cnf_sid" value="SECP-SRO" required></div>
            <div class="fld"><label>Effective Date</label><input type="date" id="cnf_eff"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>SRO / Circular Title</label><input type="text" id="cnf_title" required></div>
          <div class="fld" style="margin-top:8px"><label>Summary &amp; Affected Provisions</label><textarea id="cnf_sum" rows="3" required></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Official SECP URL</label><input type="url" id="cnf_url"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="submit" class="btn primary">Submit for Review</button><button type="button" class="btn" data-act="modal-close">Cancel</button></div>
        </form>
      </div>
    `);
    document.getElementById('corpNotifForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/corporate/notifications/manual', { method: 'POST', body: JSON.stringify({ sourceId: document.getElementById('cnf_sid').value.trim(), effectiveDate: document.getElementById('cnf_eff').value, title: document.getElementById('cnf_title').value.trim(), summary: document.getElementById('cnf_sum').value.trim(), evidenceUrl: document.getElementById('cnf_url').value.trim() }) });
        closeModal(); ui.dashboard = null; showToast(`Logged ${res.proposalId} for technical review.`); renderUpdatesAndAi();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  async function exportGapExcel() {
    const r = await ensureGap();
    exportExcelWorkbook(`TFCO_Corporate_Data_Gap_Report_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: 'Missing Fields', rows: Object.entries(r.missingCounts || {}).map(([Field, Missing]) => ({ Field, Missing })) },
      { name: 'Client Gaps', rows: (r.clientGaps || []).map(g => ({ 'Client ID': g.clientId, 'Client Name': g.clientName, 'Status': g.clientStatus, 'CUIN': g.cuin, 'Size Class': g.sizeClass, 'Completeness %': g.completenessPct, 'Missing Fields': (g.missingFields || []).join(', ') })) }
    ]);
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'corp-tab') { ui.subtab = arg; renderMain(); }
    else if (act === 'corp-status') { ui.statusFilter = arg; ui.search = ''; renderProfilesDirectory(); }
    else if (act === 'corp-profile-open') { openCorporateProfileModal(arg); }
    else if (act === 'corp-profile-verify') {
      try {
        await api(`/api/corporate/clients/${encodeURIComponent(arg)}/verify`, { method: 'POST' });
        await loadDb();
        ui.gapReport = null;
        closeModal();
        showToast('Corporate profile verified.');
        renderMain();
      } catch (err) { showToast(err.message || 'Verification failed.', true); }
    }
    else if (act === 'corp-obl-cat') { ui.oblCat = arg; renderObligations(); }
    else if (act === 'corp-obl-review-modal') { openOblReviewModal(arg); }
    else if (act === 'corp-obl-propose-modal') { openOblProposeModal(arg); }
    else if (act === 'corp-obl-decide') {
      const idx = arg.lastIndexOf(':');
      const recId = arg.slice(0, idx), decision = arg.slice(idx + 1);
      try {
        await api(`/api/corporate/obligations/${encodeURIComponent(recId)}/review`, {
          method: 'POST',
          body: JSON.stringify({
            decision,
            legalProvision: document.getElementById('cor_prov').value.trim(),
            evidenceRef: document.getElementById('cor_ev').value.trim(),
            sourceBindingType: document.getElementById('cor_bind').value,
            formName: document.getElementById('cor_form').value.trim(),
            reviewNote: document.getElementById('cor_note').value.trim()
          })
        });
        closeModal();
        ui.obligations = null; ui.meta = null;
        showToast(`Corporate rule ${decision}.`);
        renderMain();
      } catch (err) { showToast(err.message || 'Review failed.', true); }
    }
    else if (act === 'corp-evt-new-modal') { openNewEventModal(); }
    else if (act === 'corp-evt-confirm') {
      try { await api(`/api/corporate/events/${encodeURIComponent(arg)}/confirm`, { method: 'POST' }); ui.events = null; showToast('Event confirmed.'); renderEvents(); }
      catch (err) { showToast(err.message || 'Confirm failed.', true); }
    }
    else if (act === 'corp-cal-gen') {
      const cid = document.getElementById('ccal_cid').value;
      const fy = Number(document.getElementById('ccal_fy').value || 2026);
      const sync = document.getElementById('ccal_sync').checked;
      if (!cid) { showToast('Select a client first.', true); return; }
      ui.calClientId = cid; ui.calFinYear = fy;
      try {
        const res = await api('/api/corporate/calendar/generate', { method: 'POST', body: JSON.stringify({ clientId: cid, finYear: fy, syncCrmTasks: sync }) });
        ui.calendarItems = null; await loadDb();
        showToast(`FY-${fy} Calendar: +${res.added} added, ${res.updated} updated, ${res.preservedFiled} filed preserved.`);
        renderCalendar();
      } catch (err) { showToast(err.message || 'Generation failed.', true); }
    }
    else if (act === 'corp-cal-edit-modal') { openCalEditModal(arg); }
    else if (act === 'corp-notice-new-modal') { openNewNoticeModal(); }
    else if (act === 'corp-notice-confirm') {
      try { await api(`/api/corporate/notices/${encodeURIComponent(arg)}/confirm`, { method: 'POST' }); ui.notices = null; ui.dashboard = null; showToast('SECP notice deadline confirmed.'); renderNotices(); }
      catch (err) { showToast(err.message || 'Confirm failed.', true); }
    }
    else if (act === 'corp-src-check') {
      try { const res = await api(`/api/corporate/sources/${encodeURIComponent(arg)}/check`, { method: 'POST' }); ui.meta = null; ui.dashboard = null; showToast(`${arg}: ${res.status}`, !!res.failed); await ensureMeta(true); renderUpdatesAndAi(); }
      catch (err) { showToast(err.message || 'Check failed.', true); }
    }
    else if (act === 'corp-notif-manual-modal') { openManualNotifModal(); }
    else if (act === 'corp-gap-xlsx') { exportGapExcel(); }
  });

  function renderTab(tab) { if (tab === 'corpcomp') renderMain(); }
  return { renderTab, openCorporateProfileModal };
})();
