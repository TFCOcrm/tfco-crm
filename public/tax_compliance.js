/* TANVEER FAISAL & CO. — Tax Compliance Module (Phase 2)
 * Step 2: Tax Registration Profile (NTN, Federal STRN, FBR-ICT Services, Multi-Province PRA/SRB/KPRA/BRA,
 *         Special/Transitional Tax Years, ATL, WHT Agent, Exemptions) & Read-Only Tax Registration Gap Report.
 * Security: IRIS/provincial portal passwords, PINs, and OTPs are strictly prohibited (enforced client & server).
 */
window.TFCO_TAX = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, exportExcelWorkbook, api, loadDb } = T;

  const ui = {
    subtab: 'dashboard', // 'dashboard' | 'registrations' | 'gap' | 'obligations' | 'calendar' | 'extensions' | 'notices' | 'updates'
    statusFilter: 'Active',
    search: '',
    oblFilterType: 'All',
    oblFilterDuty: 'All',
    meta: null,
    gapReport: null,
    obligations: null,
    calendarItems: null,
    extensions: null,
    notices: null,
    dashboard: null,
    aiAns: null,
    dashFilterJur: 'All',
    dashFilterType: 'All',
    calClientId: '',
    calTaxYear: 2027
  };

  const REVIEWER_ROLES = ['Administrator', 'Partner', 'Executive Director', 'Manager'];
  const TAXPAYER_CATS = ['Individual', 'AOP / Partnership', 'Private Limited', 'Single Member Company', 'Public Unlisted', 'Public Listed', 'NPO / Section 42', 'Trust', 'Foreign Company / Branch'];
  const PROV_AUTHORITIES = ['PRA (Punjab)', 'SRB (Sindh)', 'KPRA (KP)', 'BRA (Balochistan)'];

  function isReviewer() { return !!(state.user && REVIEWER_ROLES.includes(state.user.role)); }

  async function ensureMeta(force) {
    if (ui.meta && !force) return ui.meta;
    ui.meta = await api('/api/tax/meta');
    return ui.meta;
  }

  async function ensureGap(force) {
    if (ui.gapReport && !force) return ui.gapReport;
    ui.gapReport = await api('/api/tax/gap-report');
    return ui.gapReport;
  }

  function renderMain() {
    const host = document.getElementById('taxcompView');
    if (!host) return;
    if (!ui.meta) {
      host.innerHTML = `<div class="panel-head"><div><h2>Tax Compliance Module — Phase 2 (Pakistan)</h2><div class="sub">Loading tax sources and registration metadata...</div></div></div>`;
      ensureMeta().then(() => renderMain()).catch(err => {
        host.innerHTML = `<div class="body"><div class="banner err">Failed to load Tax Compliance metadata: ${esc(err.message)}</div></div>`;
      });
      return;
    }

    const counts = ui.meta.counts || {};
    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Tax Compliance Module — Phase 2 (FBR, ICT &amp; Provincial Authorities)</h2>
          <div class="sub">${counts.sources || 9} Official Tax Sources (Rank 1 Statute/Gazette) · ${counts.obligations || 0} Obligations · ${counts.notices || 0} Notices · Portal Passwords/PINs/OTPs Strictly Prohibited</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small ${ui.subtab === 'dashboard' ? 'primary' : ''}" data-act="tax-tab" data-arg="dashboard">Tax Dashboard</button>
          <button type="button" class="btn small ${ui.subtab === 'registrations' ? 'primary' : ''}" data-act="tax-tab" data-arg="registrations">Registrations</button>
          <button type="button" class="btn small ${ui.subtab === 'gap' ? 'primary' : ''}" data-act="tax-tab" data-arg="gap">Gap Report</button>
          <button type="button" class="btn small ${ui.subtab === 'obligations' ? 'primary' : ''}" data-act="tax-tab" data-arg="obligations">Obligations (${counts.obligations || 20})</button>
          <button type="button" class="btn small ${ui.subtab === 'calendar' ? 'primary' : ''}" data-act="tax-tab" data-arg="calendar">Calendar &amp; Tasks</button>
          <button type="button" class="btn small ${ui.subtab === 'extensions' ? 'primary' : ''}" data-act="tax-tab" data-arg="extensions">Extensions</button>
          <button type="button" class="btn small ${ui.subtab === 'notices' ? 'primary' : ''}" data-act="tax-tab" data-arg="notices">Notices &amp; Appeals</button>
          <button type="button" class="btn small ${ui.subtab === 'updates' ? 'primary' : ''}" data-act="tax-tab" data-arg="updates">Updates &amp; AI</button>
        </div>
      </div>
      <div class="body" id="taxcompBody"></div>
    `;

    if (ui.subtab === 'dashboard') renderTaxDashboard();
    else if (ui.subtab === 'gap') renderTaxGapReport();
    else if (ui.subtab === 'obligations') renderObligationCatalogue();
    else if (ui.subtab === 'calendar') renderTaxCalendar();
    else if (ui.subtab === 'extensions') renderExtensions();
    else if (ui.subtab === 'notices') renderNotices();
    else if (ui.subtab === 'updates') renderUpdatesAndAssistant();
    else renderRegistrationsDirectory();
  }

  function renderRegistrationsDirectory() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    const all = (state.db && state.db.clients) ? state.db.clients : [];
    const q = (ui.search || '').trim().toLowerCase();

    const filtered = all.filter(c => {
      const st = (c.clientStatus || '').trim() || '(Blank)';
      if (q) {
        const tp = c.taxProfile || {};
        const hay = `${c.id || ''} ${c.name || ''} ${c.ntn || ''} ${tp.ntn || ''} ${tp.federalStrn || ''} ${tp.taxpayerCategory || ''} ${st}`.toLowerCase();
        return hay.includes(q);
      }
      if (ui.statusFilter === 'All') return true;
      return st === ui.statusFilter;
    });

    const activeCnt = all.filter(c => c.clientStatus === 'Active').length;
    const inactiveCnt = all.filter(c => c.clientStatus === 'Inactive').length;
    const ntnCount = all.filter(c => (c.taxProfile && c.taxProfile.ntn) || c.ntn).length;
    const strnCount = all.filter(c => (c.taxProfile && c.taxProfile.federalStrn) || c.strn).length;

    body.innerHTML = `
      <div class="banner warn" style="margin-bottom:12px">
        <b>Security Rule:</b> Never enter IRIS or provincial tax portal passwords, PINs, or one-time codes anywhere in the CRM. Registrations are never inferred from legal form alone.
      </div>
      <div class="cols" style="margin-bottom:12px">
        <div class="tile"><b>${all.length}</b><span>Total Clients</span></div>
        <div class="tile good"><b>${activeCnt}</b><span>Active (Default)</span></div>
        <div class="tile warn"><b>${inactiveCnt}</b><span>Inactive (Searchable)</span></div>
        <div class="tile info"><b>${ntnCount}</b><span>NTN Recorded</span></div>
        <div class="tile"><b>${strnCount}</b><span>Federal STRN Recorded</span></div>
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center">
        <input type="search" id="taxSearch" value="${esc(ui.search)}" placeholder="Search all clients (Active, Inactive & Closed) by name, ID, NTN, STRN..." style="flex:1;min-width:260px">
        <div class="filters">
          ${['Active', 'Inactive', 'Closed', 'All'].map(st => `
            <button type="button" class="chip" data-act="tax-status" data-arg="${st}" aria-pressed="${ui.statusFilter === st && !q ? 'true' : 'false'}">${st}</button>
          `).join('')}
        </div>
      </div>

      <div class="scroll"><table class="tbl">
        <thead><tr><th>Client ID</th><th>Client Name</th><th>Status</th><th>NTN</th><th>Federal STRN</th><th>ICT / Provincial</th><th>Tax Year / ATL / WHT</th><th>Action</th></tr></thead>
        <tbody>
          ${filtered.length ? filtered.map(c => {
            const tp = c.taxProfile || {};
            const ntn = tp.ntn || c.ntn || '';
            const strn = tp.federalStrn || c.strn || '';
            const provList = (tp.provincialRegs || []).map(p => `${p.authority}: ${p.regNo}`);
            if (tp.ictServicesReg) provList.unshift(`FBR-ICT: ${tp.ictServicesReg}`);
            const st = c.clientStatus || '(Blank)';
            return `<tr>
              <td class="mono">${esc(c.id)}</td>
              <td><b>${esc(c.name)}</b><div class="meta">${esc(tp.taxpayerCategory || 'Category Unknown')}</div></td>
              <td><span class="pill ${st === 'Active' ? 'good' : 'warn'}">${esc(st)}</span></td>
              <td class="mono">${ntn ? esc(ntn) : '<span class="meta">Unknown</span>'}</td>
              <td class="mono">${strn ? esc(strn) : '<span class="meta">Unknown</span>'}</td>
              <td class="meta">${provList.length ? esc(provList.join(' · ')) : 'None / Unknown'}</td>
              <td class="meta">
                ${esc(tp.taxYearType || 'Unknown')} · ATL: <b>${esc(tp.atlStatus || 'Unknown')}</b> · WHT: <b>${esc(tp.withholdingAgent || 'Unknown')}</b>
                ${tp.verified ? ' <span class="pill good">Verified</span>' : (tp.enteredAt ? ' <span class="pill warn">Unverified</span>' : '')}
              </td>
              <td><button type="button" class="btn small primary" data-act="tax-profile-open" data-arg="${esc(c.id)}">Tax Profile</button></td>
            </tr>`;
          }).join('') : `<tr><td colspan="8" class="empty">No clients match this filter.</td></tr>`}
        </tbody>
      </table></div>
    `;

    const el = document.getElementById('taxSearch');
    if (el) {
      el.addEventListener('input', (e) => {
        ui.search = e.target.value;
        renderRegistrationsDirectory();
        const el2 = document.getElementById('taxSearch');
        if (el2) { el2.focus(); el2.setSelectionRange(el2.value.length, el2.value.length); }
      });
    }
  }

  function renderTaxGapReport() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.gapReport) {
      body.innerHTML = `<div class="meta">Running live read-only Tax Registration Data Gap Report...</div>`;
      ensureGap().then(() => renderTaxGapReport()).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load Tax Gap Report: ${esc(err.message)}</div>`;
      });
      return;
    }
    const r = ui.gapReport, s = r.summary || {}, mc = r.missingCounts || {}, duties = r.likelyDuties || [], gaps = r.clientGaps || [];
    body.innerHTML = `
      <div class="banner info" style="margin-bottom:12px">
        <b>Read-Only Tax Audit (0 records modified automatically):</b> Generated ${esc(r.generatedAt || '')}. Registrations are never inferred from legal form alone; likely duties to register are flagged below for human verification.
      </div>
      <div class="cols" style="margin-bottom:14px">
        <div class="tile"><b>${s.totalClients || 0}</b><span>Total Clients</span></div>
        <div class="tile info"><b>${s.taxEngagedClients || 0}</b><span>Tax Engaged</span></div>
        <div class="tile crit"><b>${s.missingNtn || 0}</b><span>Missing NTN</span></div>
        <div class="tile warn"><b>${s.missingFederalStrn || 0}</b><span>Missing Federal STRN</span></div>
        <div class="tile warn"><b>${s.missingProvOrIct || 0}</b><span>Missing Prov/ICT Reg</span></div>
        <div class="tile crit"><b>${s.likelyDutyFlagsCount || 0}</b><span>Likely Duty Flags</span></div>
      </div>

      <div class="dash-card">
        <h3>1. Missing Tax Registration Fields</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Field</th><th class="n">Missing Count</th><th class="n">% Missing</th></tr></thead>
          <tbody>${Object.entries(mc).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${v}</td><td class="n">${s.totalClients ? Math.round((v / s.totalClients) * 100) : 0}%</td></tr>`).join('')}</tbody>
        </table></div>
      </div>

      <div class="dash-card">
        <h3>2. Flagged Likely Duties to Register (${duties.length})</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Client ID</th><th>Client Name</th><th>Status</th><th>Flag</th><th>Action</th></tr></thead>
          <tbody>${duties.length ? duties.map(d => `<tr>
            <td class="mono">${esc(d.clientId)}</td><td><b>${esc(d.clientName)}</b></td><td>${esc(d.clientStatus)}</td>
            <td class="meta">${esc(d.flag)}</td>
            <td><button type="button" class="btn small" data-act="tax-profile-open" data-arg="${esc(d.clientId)}">Update</button></td>
          </tr>`).join('') : `<tr><td colspan="5" class="empty">No likely registration duty conflicts flagged yet (populate client services &amp; supply types to detect).</td></tr>`}</tbody>
        </table></div>
      </div>

      <div class="dash-card">
        <h3>3. Client-Wise Tax Registration Gaps (${gaps.length})</h3>
        <div class="scroll" style="max-height:320px"><table class="tbl"><thead><tr><th>ID</th><th>Client</th><th>Status</th><th class="n">Completeness</th><th>Missing Fields</th><th>Action</th></tr></thead>
          <tbody>${gaps.map(g => `<tr>
            <td class="mono">${esc(g.clientId)}</td><td><b>${esc(g.clientName)}</b></td><td>${esc(g.clientStatus)}</td>
            <td class="n">${g.completenessPct}%</td><td class="meta">${esc((g.missingFields || []).join(', '))}</td>
            <td><button type="button" class="btn small" data-act="tax-profile-open" data-arg="${esc(g.clientId)}">Tax Profile</button></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  function openTaxProfileModal(clientId) {
    const c = (state.db.clients || []).find(x => x.id === clientId);
    if (!c) { showToast('Client not found.', true); return; }
    const tp = c.taxProfile || {};
    const provRegs = Array.isArray(tp.provincialRegs) ? tp.provincialRegs : [];
    const provMap = {};
    provRegs.forEach(p => { provMap[p.authority] = p; });
    const isSelf = tp.enteredBy && state.user && tp.enteredBy === state.user.id;

    showModal(`
      <div style="max-width:900px;width:94vw">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px">
          <div>
            <h2 style="margin:0">Tax Registration Profile — ${esc(c.name)}</h2>
            <div class="meta">Permanent Client ID: <b>${esc(c.id)}</b> · ${tp.verified ? `<span class="pill good">Verified by ${esc(tp.verifiedByName || '')}</span>` : '<span class="pill warn">Unverified</span>'}</div>
          </div>
          <div style="display:flex;gap:6px">
            ${isReviewer() && tp.enteredAt && !tp.verified && !isSelf ? `<button type="button" class="btn small good" data-act="tax-profile-verify" data-arg="${esc(c.id)}">Verify Tax Profile</button>` : ''}
            <button type="button" class="btn small" data-act="modal-close">Close</button>
          </div>
        </div>
        <div class="banner warn" style="margin-bottom:10px;font-size:12px">
          <b>PROHIBITED:</b> Do NOT enter IRIS or provincial portal passwords, PINs, or OTPs. Server automatically rejects credentials.
        </div>
        <form id="taxProfileForm">
          <fieldset>
            <legend>Federal &amp; ICT Registrations (with Effective Dates &amp; Evidence)</legend>
            <div class="grid">
              <div class="fld"><label>NTN</label><input type="text" id="tp_ntn" value="${esc(tp.ntn || c.ntn || '')}" placeholder="e.g. 1234567-8"></div>
              <div class="fld"><label>NTN Effective From</label><input type="date" id="tp_ntn_from" value="${esc(tp.ntnEffectiveFrom || '')}"></div>
              <div class="fld"><label>NTN Evidence Ref</label><input type="text" id="tp_ntn_ev" value="${esc(tp.ntnEvidenceRef || '')}" placeholder="IRIS Reg Cert / NTN Cert"></div>
              <div class="fld"><label>Federal STRN (Sales Tax Act 1990)</label><input type="text" id="tp_strn" value="${esc(tp.federalStrn || c.strn || '')}" placeholder="Leave blank if not registered"></div>
              <div class="fld"><label>STRN Effective From</label><input type="date" id="tp_strn_from" value="${esc(tp.strnEffectiveFrom || '')}"></div>
              <div class="fld"><label>STRN Evidence Ref</label><input type="text" id="tp_strn_ev" value="${esc(tp.strnEvidenceRef || '')}"></div>
              <div class="fld"><label>ICT Sales Tax on Services (FBR-administered)</label><input type="text" id="tp_ict" value="${esc(tp.ictServicesReg || '')}" placeholder="ICT Ord. 2001 Reg No."></div>
              <div class="fld"><label>ICT Effective From</label><input type="date" id="tp_ict_from" value="${esc(tp.ictEffectiveFrom || '')}"></div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Provincial Sales Tax Registrations (Multi-Province Supported)</legend>
            <div class="grid">
              ${PROV_AUTHORITIES.map((auth, idx) => {
                const pr = provMap[auth] || {};
                return `
                  <div class="fld"><label>${esc(auth)} Reg No.</label><input type="text" data-prov-auth="${esc(auth)}" id="tp_prov_no_${idx}" value="${esc(pr.regNo || '')}" placeholder="Leave blank if not registered"></div>
                  <div class="fld"><label>${esc(auth)} Effective From</label><input type="date" id="tp_prov_from_${idx}" value="${esc(pr.effectiveFrom || '')}"></div>
                  <div class="fld"><label>${esc(auth)} Evidence Ref</label><input type="text" id="tp_prov_ev_${idx}" value="${esc(pr.evidenceRef || '')}"></div>
                `;
              }).join('')}
            </div>
          </fieldset>

          <fieldset>
            <legend>Taxpayer Category, Tax Year, ATL, Withholding &amp; Exemptions</legend>
            <div class="grid">
              <div class="fld"><label>Taxpayer Category</label>
                <select id="tp_cat"><option value="">— Unknown —</option>${TAXPAYER_CATS.map(ct => `<option value="${esc(ct)}"${tp.taxpayerCategory === ct ? ' selected' : ''}>${esc(ct)}</option>`).join('')}</select>
              </div>
              <div class="fld"><label>Business Activities</label><input type="text" id="tp_act" value="${esc(tp.businessActivities || '')}" placeholder="e.g. Manufacturing, IT Services"></div>
              <div class="fld"><label>Operating Locations (Provinces / ICT)</label><input type="text" id="tp_loc" value="${esc(tp.operatingLocations || '')}" placeholder="e.g. Punjab, Sindh, ICT"></div>
              <div class="fld"><label>Tax Year Type</label>
                <select id="tp_tytype">
                  ${['', 'Normal', 'Special', 'Transitional'].map(v => `<option value="${v}"${(tp.taxYearType || '') === v ? ' selected' : ''}>${v || '— Unknown —'}</option>`).join('')}
                </select>
              </div>
              <div class="fld"><label>Tax Year Start</label><input type="date" id="tp_tystart" value="${esc(tp.taxYearStart || '')}"></div>
              <div class="fld"><label>Tax Year End / Accounting Year-End</label><input type="date" id="tp_tyend" value="${esc(tp.taxYearEnd || c.periodEnd || '')}"></div>
              <div class="fld"><label>Special Tax Year FBR Approval Ref</label><input type="text" id="tp_syref" value="${esc(tp.specialYearApproval || '')}" placeholder="Commissioner order ref (if Special)"></div>
              <div class="fld"><label>Active Taxpayer List (ATL) Status</label>
                <select id="tp_atl">${['Unknown', 'Active', 'Inactive'].map(v => `<option value="${v}"${(tp.atlStatus || 'Unknown') === v ? ' selected' : ''}>${v}</option>`).join('')}</select>
              </div>
              <div class="fld"><label>ATL Checked As-At Date</label><input type="date" id="tp_atldate" value="${esc(tp.atlAsAtDate || '')}"></div>
              <div class="fld"><label>Withholding Agent Status</label>
                <select id="tp_wht">${['Unknown', 'Yes', 'No'].map(v => `<option value="${v}"${(tp.withholdingAgent || 'Unknown') === v ? ' selected' : ''}>${v}</option>`).join('')}</select>
              </div>
              <div class="fld"><label>Withholding Section Basis</label><input type="text" id="tp_whtsec" value="${esc(tp.whtSectionBasis || '')}" placeholder="e.g. s.153(7), s.149"></div>
              <div class="fld"><label>Exemptions / Reduced Rates / Final Tax Regimes</label><input type="text" id="tp_exemp" value="${esc(tp.exemptionsNote || '')}" placeholder="Clause / Exemption Certificate Ref & Dates"></div>
            </div>
          </fieldset>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Save Tax Profile</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);

    document.getElementById('taxProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const provList = [];
      PROV_AUTHORITIES.forEach((auth, idx) => {
        const regNo = (document.getElementById(`tp_prov_no_${idx}`).value || '').trim();
        if (regNo) {
          provList.push({
            authority: auth,
            regNo,
            effectiveFrom: document.getElementById(`tp_prov_from_${idx}`).value || '',
            evidenceRef: (document.getElementById(`tp_prov_ev_${idx}`).value || '').trim()
          });
        }
      });
      const payload = {
        ntn: document.getElementById('tp_ntn').value.trim(),
        ntnEffectiveFrom: document.getElementById('tp_ntn_from').value,
        ntnEvidenceRef: document.getElementById('tp_ntn_ev').value.trim(),
        federalStrn: document.getElementById('tp_strn').value.trim(),
        strnEffectiveFrom: document.getElementById('tp_strn_from').value,
        strnEvidenceRef: document.getElementById('tp_strn_ev').value.trim(),
        ictServicesReg: document.getElementById('tp_ict').value.trim(),
        ictEffectiveFrom: document.getElementById('tp_ict_from').value,
        provincialRegs: provList,
        taxpayerCategory: document.getElementById('tp_cat').value,
        businessActivities: document.getElementById('tp_act').value.trim(),
        operatingLocations: document.getElementById('tp_loc').value.trim(),
        taxYearType: document.getElementById('tp_tytype').value,
        taxYearStart: document.getElementById('tp_tystart').value,
        taxYearEnd: document.getElementById('tp_tyend').value,
        specialYearApproval: document.getElementById('tp_syref').value.trim(),
        atlStatus: document.getElementById('tp_atl').value,
        atlAsAtDate: document.getElementById('tp_atldate').value,
        withholdingAgent: document.getElementById('tp_wht').value,
        whtSectionBasis: document.getElementById('tp_whtsec').value.trim(),
        exemptionsNote: document.getElementById('tp_exemp').value.trim()
      };
      try {
        await api(`/api/tax/clients/${encodeURIComponent(c.id)}/profile`, { method: 'POST', body: JSON.stringify(payload) });
        await loadDb();
        ui.gapReport = null;
        closeModal();
        showToast('Tax registration profile saved (marked Unverified pending reviewer confirmation).');
        renderMain();
      } catch (err) {
        showToast(err.message || 'Failed to save tax profile.', true);
      }
    });
  }

  function renderObligationCatalogue() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.obligations) {
      body.innerHTML = `<div class="meta">Loading tax obligation catalogue...</div>`;
      api('/api/tax/obligations').then(res => { ui.obligations = res; renderObligationCatalogue(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load obligations: ${esc(err.message)}</div>`;
      });
      return;
    }
    const all = ui.obligations || [];
    const types = ['All', 'Income Tax', 'Sales Tax', 'ICT Services Tax', 'Provincial Sales Tax', 'FED'];
    const duties = ['All', 'Filing', 'Payment', 'Statement'];
    const filtered = all.filter(o =>
      (ui.oblFilterType === 'All' || o.taxType === ui.oblFilterType) &&
      (ui.oblFilterDuty === 'All' || o.dutyType === ui.oblFilterDuty)
    );
    const approvedCnt = all.filter(o => o.isApprovedActive).length;
    const pendingCnt = all.filter(o => o.approvalStatus === 'Pending technical review').length;

    body.innerHTML = `
      <div class="banner warn" style="margin-bottom:12px">
        <b>Approval Gate:</b> Only <b>Approved</b> obligations (backed by Rank 1 Statute/Gazette or Rank 2 Official Provision — never Secondary Commentary) may create calendar deadlines or tasks. All unapproved obligations display <b>Due Date Pending Verification</b>. Responsible staff sit on client tasks, not on obligation rules.
      </div>
      <div class="cols" style="margin-bottom:12px">
        <div class="tile"><b>${all.length}</b><span>Total Obligations</span></div>
        <div class="tile good"><b>${approvedCnt}</b><span>Approved Active</span></div>
        <div class="tile warn"><b>${pendingCnt}</b><span>Pending Technical Review</span></div>
        <div class="tile info"><b>${all.filter(o => o.firstWave).length}</b><span>First Wave to Verify</span></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <div class="filters">
          ${types.map(t => `<button type="button" class="chip" data-act="tax-obl-type" data-arg="${esc(t)}" aria-pressed="${ui.oblFilterType === t ? 'true' : 'false'}">${esc(t)}</button>`).join('')}
        </div>
        <button type="button" class="btn small primary" data-act="tax-obl-propose-modal">+ Propose Obligation / Version</button>
      </div>
      <div class="filters" style="margin-bottom:12px">
        ${duties.map(d => `<button type="button" class="chip" data-act="tax-obl-duty" data-arg="${esc(d)}" aria-pressed="${ui.oblFilterDuty === d ? 'true' : 'false'}">${esc(d)}</button>`).join('')}
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Obligation ID / Ver</th><th>Duty &amp; Title</th><th>Authority / Jurisdiction</th><th>Due Date Status</th><th>Approval &amp; Legal Provision</th><th>Action</th></tr></thead>
        <tbody>${filtered.map(o => {
          const isSelf = state.user && o.preparerId === state.user.id;
          const stCls = o.approvalStatus === 'Approved' ? 'good' : o.approvalStatus === 'Pending technical review' ? 'warn' : '';
          return `<tr>
            <td class="mono"><b>${esc(o.obligationId)}</b> v${esc(o.version)}${o.firstWave ? '<div><span class="pill info">1st Wave</span></div>' : ''}</td>
            <td><span class="pill">${esc(o.dutyType)}</span> <b>${esc(o.title)}</b><div class="meta">${esc(o.taxType)} · ${esc(o.frequency)} · ${esc(o.taxPeriodRule || '')}</div></td>
            <td><b>${esc(o.authority)}</b> (${esc(o.jurisdiction)})<div class="meta">Source: ${esc(o.sourceId || '—')} (Rank ${o.sourceRank || 1})</div></td>
            <td>
              ${o.isApprovedActive ? `<span class="pill good">${esc(o.dueDateDisplay)}</span>` : `<span class="pill warn">Due Date Pending Verification</span>`}
              ${o.startingDateToVerify ? `<div class="meta" style="margin-top:3px">To verify: ${esc(o.startingDateToVerify)}</div>` : ''}
            </td>
            <td class="meta">
              <span class="pill ${stCls}">${esc(o.approvalStatus)}</span>
              <div>${o.legalProvision ? `<b>${esc(o.legalProvision)}</b>` : 'Provision not yet verified'}</div>
              ${o.reviewerName ? `<div>By ${esc(o.reviewerName)} (${esc(o.reviewDate || '')})</div>` : ''}
            </td>
            <td style="white-space:nowrap">
              ${o.approvalStatus === 'Pending technical review' && isReviewer()
                ? (isSelf ? '<span class="meta">Self-entry</span>' : `<button type="button" class="btn small good" data-act="tax-obl-review-modal" data-arg="${esc(o.id)}">Verify &amp; Approve</button>`)
                : `<button type="button" class="btn small" data-act="tax-obl-propose-modal" data-arg="${esc(o.obligationId)}">New Version</button>`}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
    `;
  }

  function openOblReviewModal(recId) {
    const o = (ui.obligations || []).find(x => x.id === recId);
    if (!o) { showToast('Obligation not found.', true); return; }
    showModal(`
      <div style="max-width:700px;width:92vw">
        <h2 style="margin-top:0">Verify &amp; Approve Tax Obligation — ${esc(o.obligationId)} (v${esc(o.version)})</h2>
        <div class="meta" style="margin-bottom:10px"><b>${esc(o.title)}</b> · ${esc(o.authority)} (${esc(o.jurisdiction)}) · Duty: ${esc(o.dutyType)} · Starting date to verify: <b>${esc(o.startingDateToVerify || 'None')}</b></div>
        <form id="taxOblReviewForm">
          <div class="grid">
            <div class="fld"><label>Verified Legal Provision (Mandatory for Approval)</label><input type="text" id="tor_prov" value="${esc(o.legalProvision || '')}" placeholder="e.g. Income Tax Ordinance 2001 s.118(2)"></div>
            <div class="fld"><label>Evidence Reference / Gazette Citation (Mandatory)</label><input type="text" id="tor_ev" value="${esc(o.evidenceRef || '')}" placeholder="e.g. ITO 2001 s.118 / Finance Act 2026"></div>
            <div class="fld"><label>Source Authority Rank</label>
              <select id="tor_rank">
                <option value="1"${o.sourceRank == 1 ? ' selected' : ''}>Rank 1 — Statute / Gazette Notification (Allowed)</option>
                <option value="2"${o.sourceRank == 2 ? ' selected' : ''}>Rank 2 — Official FBR/Provincial Guidance (Allowed)</option>
                <option value="3"${o.sourceRank == 3 ? ' selected' : ''}>Rank 3 — Secondary Commentary (Blocked from Approval)</option>
              </select>
            </div>
            <div class="fld"><label>Holiday Shift Rule (ONLY if cited provision allows)</label><input type="text" id="tor_hol" value="${esc(o.holidayRule || '')}" placeholder="e.g. General Clauses Act s.10 (Next Working Day) or blank"></div>
            <div class="fld"><label>Penalty Provision (Verified section, optional)</label><input type="text" id="tor_pen" value="${esc(o.penaltyProvision || '')}" placeholder="e.g. ITO 2001 s.182"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Reviewer Technical Note</label><textarea id="tor_note" rows="2">${esc(o.reviewNote || '')}</textarea></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button type="button" class="btn danger" data-act="tax-obl-decide" data-arg="${esc(o.id)}:Rejected">Reject</button>
            <button type="button" class="btn primary" data-act="tax-obl-decide" data-arg="${esc(o.id)}:Approved">Approve Obligation</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
  }

  function openOblProposeModal(existingId) {
    const prev = existingId ? (ui.obligations || []).find(x => x.obligationId === existingId && !x.supersededBy) : null;
    showModal(`
      <div style="max-width:720px;width:92vw">
        <h2 style="margin-top:0">${prev ? `Propose New Version of ${esc(prev.obligationId)}` : 'Propose New Tax Obligation'}</h2>
        <form id="taxOblProposeForm">
          <div class="grid">
            <div class="fld"><label>Obligation ID</label><input type="text" id="top_id" value="${esc(prev ? prev.obligationId : '')}" ${prev ? 'readonly' : ''} placeholder="e.g. TAX-IT-SUPER" required></div>
            <div class="fld"><label>Tax Type</label><input type="text" id="top_type" value="${esc(prev ? prev.taxType : 'Income Tax')}" required></div>
            <div class="fld"><label>Duty Type</label><select id="top_duty">${['Filing','Payment','Statement','Record Keeping'].map(d => `<option${prev && prev.dutyType === d ? ' selected' : ''}>${d}</option>`).join('')}</select></div>
            <div class="fld"><label>Authority</label><input type="text" id="top_auth" value="${esc(prev ? prev.authority : 'FBR')}" required></div>
            <div class="fld"><label>Jurisdiction</label><input type="text" id="top_jur" value="${esc(prev ? prev.jurisdiction : 'Federal')}" required></div>
            <div class="fld"><label>Frequency</label><select id="top_freq">${['Monthly','Quarterly','Annual','Event-Based'].map(f => `<option${prev && prev.frequency === f ? ' selected' : ''}>${f}</option>`).join('')}</select></div>
            <div class="fld" style="grid-column:span 2"><label>Title</label><input type="text" id="top_title" value="${esc(prev ? prev.title : '')}" required></div>
            <div class="fld"><label>Due Date Formula Code</label><input type="text" id="top_form" value="${esc(prev ? prev.dueDateFormula : '')}" placeholder="e.g. MONTHLY_FOLLOWING_15"></div>
            <div class="fld"><label>Starting Date Note to Verify</label><input type="text" id="top_note" value="${esc(prev ? prev.startingDateToVerify : '')}"></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button type="submit" class="btn primary">Submit Proposal (Pending Review)</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('taxOblProposeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/tax/obligations/propose', {
          method: 'POST',
          body: JSON.stringify({
            obligationId: document.getElementById('top_id').value.trim(),
            taxType: document.getElementById('top_type').value.trim(),
            dutyType: document.getElementById('top_duty').value,
            authority: document.getElementById('top_auth').value.trim(),
            jurisdiction: document.getElementById('top_jur').value.trim(),
            frequency: document.getElementById('top_freq').value,
            title: document.getElementById('top_title').value.trim(),
            dueDateFormula: document.getElementById('top_form').value.trim(),
            startingDateToVerify: document.getElementById('top_note').value.trim()
          })
        });
        closeModal();
        ui.obligations = null; ui.meta = null;
        showToast('Tax obligation proposed (Pending technical review).');
        renderMain();
      } catch (err) { showToast(err.message || 'Proposal failed.', true); }
    });
  }

  function renderTaxCalendar() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.calendarItems) {
      body.innerHTML = `<div class="meta">Loading tax compliance calendar...</div>`;
      api('/api/tax/calendar').then(res => { ui.calendarItems = res; renderTaxCalendar(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load calendar: ${esc(err.message)}</div>`;
      });
      return;
    }
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const items = (ui.calendarItems || []).filter(i => !ui.calClientId || i.clientId === ui.calClientId);

    body.innerHTML = `
      <div class="dash-card" style="margin-bottom:12px">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <select id="tcal_client" style="min-width:240px">
            <option value="">All Clients (${clients.length})</option>
            ${clients.map(c => `<option value="${esc(c.id)}"${ui.calClientId === c.id ? ' selected' : ''}>${esc(c.name)} (${esc(c.id)})</option>`).join('')}
          </select>
          <input type="number" id="tcal_year" value="${ui.calTaxYear}" min="2024" max="2035" style="width:110px" title="Tax Year">
          <label style="font-size:13px"><input type="checkbox" id="tcal_sync" checked> Sync in-scope items to CRM Tasks</label>
          <button type="button" class="btn small primary" data-act="tax-cal-gen">Generate / Refresh Calendar</button>
        </div>
        <div class="meta" style="margin-top:6px">Only <b>Approved</b> tax obligations generate deadlines. Regeneration is idempotent (never duplicates tasks and never alters already-filed periods). Obligations outside TFCO's tax engagement scope are labelled <b>Not in TFCO scope</b>.</div>
      </div>

      <div class="scroll"><table class="tbl">
        <thead><tr><th>Client &amp; Duty</th><th>Period / Type</th><th>Dates (Statutory / Extended / Target)</th><th>Status (Applicability / Due / Work)</th><th>Staff &amp; Evidence</th><th>Actions</th></tr></thead>
        <tbody>${items.length ? items.map(it => {
          const dueCls = it.dueStatus === 'Overdue' || it.dueStatus === 'Filed Late' ? 'crit' : it.dueStatus === 'Due Today' ? 'warn' : 'good';
          const wkCls = it.workStatus === 'Completed' ? 'good' : it.workStatus === 'Filed or Paid' ? 'info' : 'warn';
          return `<tr>
            <td>
              <b>${esc(it.clientName)}</b> <span class="mono meta">(${esc(it.clientId)})</span>
              <div><span class="pill">${esc(it.dutyType)}</span> ${esc(it.title)}</div>
              <div class="meta">${esc(it.authority)} (${esc(it.jurisdiction)}) · ${it.inTfcoScope ? '<span class="pill info">In TFCO Scope</span>' : '<span class="pill">Not in TFCO scope</span>'} ${it.calendarConfirmedBy ? '<span class="pill good">Confirmed</span>' : '<span class="pill warn">Unconfirmed</span>'}</div>
            </td>
            <td class="mono"><b>${esc(it.taxPeriod)}</b><div><span class="pill">${esc(it.returnType)}</span></div></td>
            <td class="mono" style="font-size:12px">
              <div>Statutory: <b>${esc(it.statutoryDueDate || '—')}</b></div>
              ${it.extendedDueDate ? `<div>Extended: <b>${esc(it.extendedDueDate)}</b> (${esc(it.extensionRef || '')})</div>` : ''}
              <div>Target: ${esc(it.internalTargetDate || '—')}</div>
            </td>
            <td style="font-size:12px">
              <div>${esc(it.applicability)}</div>
              <div><span class="pill ${dueCls}">${esc(it.dueStatus)}</span></div>
              <div style="margin-top:2px"><span class="pill ${wkCls}">${esc(it.workStatus)}</span></div>
            </td>
            <td class="meta" style="font-size:12px">
              <div>Staff: <b>${esc(it.assignedEmployeeName || 'Unassigned')}</b></div>
              ${it.filingReferenceNo ? `<div>${esc(it.receiptType)}: <b>${esc(it.filingReferenceNo)}</b> (${esc(it.filedOrPaidDate)})</div>` : '<div>No filing evidence yet</div>'}
            </td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small primary" data-act="tax-cal-edit-modal" data-arg="${esc(it.calendarId)}">Update / File</button>
              ${isReviewer() && !it.calendarConfirmedBy ? `<button type="button" class="btn small good" data-act="tax-cal-confirm" data-arg="${esc(it.calendarId)}">Confirm</button>` : ''}
              ${it.returnType === 'Original' ? `<button type="button" class="btn small" data-act="tax-cal-variant" data-arg="${esc(it.calendarId)}:Revised">+ Revised</button> <button type="button" class="btn small" data-act="tax-cal-variant" data-arg="${esc(it.calendarId)}:Nil">+ Nil</button>` : ''}
            </td>
          </tr>`;
        }).join('') : `<tr><td colspan="6" class="empty">No calendar items generated yet. Approve at least one obligation in Obligation Catalogue, select a client, and click Generate Calendar.</td></tr>`}</tbody>
      </table></div>
    `;

    const sel = document.getElementById('tcal_client');
    if (sel) sel.addEventListener('change', (e) => { ui.calClientId = e.target.value; renderTaxCalendar(); });
  }

  function openCalUpdateModal(calId) {
    const it = (ui.calendarItems || []).find(x => x.calendarId === calId);
    if (!it) return;
    const staff = (state.db.users || []).filter(u => u.active !== false);
    showModal(`
      <div style="max-width:660px;width:92vw">
        <h2 style="margin-top:0">Update Tax Task — ${esc(it.obligationId)} (${esc(it.taxPeriod)})</h2>
        <div class="meta" style="margin-bottom:10px"><b>${esc(it.clientName)}</b> · ${esc(it.title)} (${esc(it.returnType)})</div>
        <form id="tcalUpdateForm">
          <div class="grid">
            <div class="fld"><label>Work Status</label>
              <select id="tcu_status">${['Not Started','In Progress','Pending Client Information','Pending Review','Filed or Paid','Completed'].map(s => `<option value="${s}"${it.workStatus === s ? ' selected' : ''}>${s}</option>`).join('')}</select>
            </div>
            <div class="fld"><label>Responsible Staff (on Task)</label>
              <select id="tcu_emp"><option value="">— Unassigned —</option>${staff.map(u => `<option value="${esc(u.id)}"${it.assignedEmployeeId === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}</select>
            </div>
            <div class="fld"><label>Internal Target Date</label><input type="date" id="tcu_target" value="${esc(it.internalTargetDate || '')}"></div>
            <div class="fld"><label>TFCO Engagement Scope</label><select id="tcu_scope"><option value="true"${it.inTfcoScope ? ' selected' : ''}>In TFCO Scope</option><option value="false"${!it.inTfcoScope ? ' selected' : ''}>Not in TFCO scope</option></select></div>
          </div>
          <fieldset style="margin-top:10px">
            <legend>Filing / Payment Evidence (Mandatory for "Filed or Paid")</legend>
            <div class="grid">
              <div class="fld"><label>Receipt Type</label><select id="tcu_rtype"><option value="">— Select —</option><option value="Acknowledgement"${it.receiptType === 'Acknowledgement' ? ' selected' : ''}>Acknowledgement (Filing)</option><option value="CPR"${it.receiptType === 'CPR' ? ' selected' : ''}>CPR (Payment Receipt)</option></select></div>
              <div class="fld"><label>Reference Number</label><input type="text" id="tcu_ref" value="${esc(it.filingReferenceNo || '')}" placeholder="IRIS Bar Code / CPR No."></div>
              <div class="fld"><label>Filed / Paid Date</label><input type="date" id="tcu_fdate" value="${esc(it.filedOrPaidDate || '')}"></div>
              <div class="fld"><label>Supporting Evidence File Ref</label><input type="text" id="tcu_file" value="${esc(it.evidenceFileRef || '')}" placeholder="Document / PDF reference"></div>
            </div>
          </fieldset>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Save Update</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('tcalUpdateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/tax/calendar/${encodeURIComponent(calId)}/update`, {
          method: 'POST',
          body: JSON.stringify({
            workStatus: document.getElementById('tcu_status').value,
            assignedEmployeeId: document.getElementById('tcu_emp').value,
            internalTargetDate: document.getElementById('tcu_target').value,
            inTfcoScope: document.getElementById('tcu_scope').value === 'true',
            receiptType: document.getElementById('tcu_rtype').value,
            filingReferenceNo: document.getElementById('tcu_ref').value.trim(),
            filedOrPaidDate: document.getElementById('tcu_fdate').value,
            evidenceFileRef: document.getElementById('tcu_file').value.trim()
          })
        });
        closeModal();
        ui.calendarItems = null;
        showToast('Tax calendar item updated.');
        renderTaxCalendar();
      } catch (err) { showToast(err.message || 'Update failed.', true); }
    });
  }

  function renderExtensions() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.extensions) {
      body.innerHTML = `<div class="meta">Loading tax extensions register...</div>`;
      api('/api/tax/extensions').then(res => { ui.extensions = res; renderExtensions(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load extensions: ${esc(err.message)}</div>`;
      });
      return;
    }
    const exts = ui.extensions || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>Extensions Scope Control:</b> Every extension records its official circular/order reference, covered classes, covered periods, and optional single-client ID. Extensions are never applied beyond their defined scope.</div>
        ${isReviewer() ? `<button type="button" class="btn small primary" data-act="tax-ext-new-modal" style="margin-left:8px">+ Add Extension</button>` : ''}
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Reference &amp; Authority</th><th>Obligations &amp; Periods</th><th>Scope (Classes / Client)</th><th>Extended Due Date</th><th>Approved By</th></tr></thead>
        <tbody>${exts.length ? exts.map(x => `<tr>
          <td><b>${esc(x.referenceNo)}</b><div class="meta">${esc(x.authority)} (${esc(x.jurisdiction)}) · ${esc(x.evidenceRef)}</div></td>
          <td class="mono">${esc((x.obligationIds || []).join(', '))}<div class="meta">${esc((x.taxPeriods || []).join(', '))}</div></td>
          <td>${x.clientId ? `<span class="pill warn">Single Client: ${esc(x.clientId)}</span>` : `<span class="pill info">General: ${esc(x.taxpayerCategories)}</span>`}</td>
          <td class="mono"><b>${esc(x.extendedDueDate)}</b></td>
          <td class="meta">${esc(x.approvedBy || '')}</td>
        </tr>`).join('') : `<tr><td colspan="5" class="empty">No extensions recorded yet.</td></tr>`}</tbody>
      </table></div>
    `;
  }

  function openNewExtensionModal() {
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Record Statutory or Single-Client Extension</h2>
        <form id="taxExtForm">
          <div class="grid">
            <div class="fld"><label>Circular / Order Reference</label><input type="text" id="te_ref" placeholder="e.g. FBR Circular 04/2026" required></div>
            <div class="fld"><label>Authority</label><input type="text" id="te_auth" value="FBR" required></div>
            <div class="fld"><label>Jurisdiction</label><input type="text" id="te_jur" value="Federal" required></div>
            <div class="fld"><label>Extended Due Date</label><input type="date" id="te_date" required></div>
            <div class="fld"><label>Obligation IDs (comma separated)</label><input type="text" id="te_obls" placeholder="e.g. TAX-IT-RET-SPEC" required></div>
            <div class="fld"><label>Tax Periods (comma separated)</label><input type="text" id="te_pers" placeholder="e.g. TY-2027" required></div>
            <div class="fld"><label>Taxpayer Categories (| separated or All)</label><input type="text" id="te_cats" value="All"></div>
            <div class="fld"><label>Single Client ID (optional — leave blank for General)</label><input type="text" id="te_cid" placeholder="Restrict to 1 client only"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Evidence Reference</label><input type="text" id="te_ev" placeholder="Official FBR circular / Commissioner approval letter" required></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Save Extension</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('taxExtForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/tax/extensions', {
          method: 'POST',
          body: JSON.stringify({
            referenceNo: document.getElementById('te_ref').value.trim(),
            authority: document.getElementById('te_auth').value.trim(),
            jurisdiction: document.getElementById('te_jur').value.trim(),
            extendedDueDate: document.getElementById('te_date').value,
            obligationIds: document.getElementById('te_obls').value.split(',').map(s => s.trim()).filter(Boolean),
            taxPeriods: document.getElementById('te_pers').value.split(',').map(s => s.trim()).filter(Boolean),
            taxpayerCategories: document.getElementById('te_cats').value.trim(),
            clientId: document.getElementById('te_cid').value.trim(),
            evidenceRef: document.getElementById('te_ev').value.trim()
          })
        });
        closeModal();
        ui.extensions = null;
        showToast('Extension recorded.');
        renderExtensions();
      } catch (err) { showToast(err.message || 'Failed to save extension.', true); }
    });
  }

  function renderTaxDashboard() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.dashboard) {
      body.innerHTML = `<div class="meta">Loading Tax Compliance Dashboard...</div>`;
      const qs = new URLSearchParams({ jurisdiction: ui.dashFilterJur, taxType: ui.dashFilterType });
      api(`/api/tax/dashboard?${qs.toString()}`).then(res => { ui.dashboard = res; renderTaxDashboard(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load dashboard: ${esc(err.message)}</div>`;
      });
      return;
    }
    const d = ui.dashboard, m = d.metrics || {};
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div class="meta">As at <b>${esc(d.asAtDate || '')}</b> · Filter by Jurisdiction &amp; Tax Type:</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <select id="td_jur">${['All','Federal','ICT','Punjab','Sindh','KP','Balochistan'].map(j => `<option${ui.dashFilterJur === j ? ' selected' : ''}>${j}</option>`).join('')}</select>
          <select id="td_type">${['All','Income Tax','Sales Tax','ICT Services Tax','Provincial Sales Tax','FED'].map(t => `<option${ui.dashFilterType === t ? ' selected' : ''}>${t}</option>`).join('')}</select>
          <button type="button" class="btn small" data-act="tax-gap-xlsx">Export Tax Gap (Excel)</button>
        </div>
      </div>
      ${m.failedSourceChecks ? `<div class="banner err" style="margin-bottom:12px"><b>Reviewer Alert:</b> ${m.failedSourceChecks} official tax source check(s) failed. Open <b>Updates &amp; AI</b> to verify manually.</div>` : ''}
      <div class="cols" style="margin-bottom:14px">
        <div class="tile info"><b>${m.clientsWithTaxEngagements || 0}</b><span>Clients w/ Tax Engagements</span></div>
        <div class="tile good"><b>${m.upcomingFilingsPayments || 0}</b><span>Upcoming Filings/Payments</span></div>
        <div class="tile crit"><b>${m.overdueFilingsPayments || 0}</b><span>Overdue Filings/Payments</span></div>
        <div class="tile good"><b>${m.filedOrPaidReturns || 0}</b><span>Filed / Paid Returns</span></div>
        <div class="tile crit"><b>${m.openNotices || 0}</b><span>Open Notices / Appeals</span></div>
        <div class="tile warn"><b>${m.pendingClientInfo || 0}</b><span>Pending Client Info</span></div>
        <div class="tile warn"><b>${m.pendingReviews || 0}</b><span>Pending Reviews</span></div>
        <div class="tile info"><b>${m.newNotifications || 0}</b><span>New Notifications</span></div>
        <div class="tile warn"><b>${m.unverifiedObligations || 0}</b><span>Unverified Obligations</span></div>
      </div>
      <div class="dash-card">
        <h3>Open Notices &amp; Appeals (${(d.openNoticeList || []).length})</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Notice ID</th><th>Client</th><th>Authority / Section</th><th>Deadline</th><th>Escalation</th></tr></thead>
          <tbody>${(d.openNoticeList || []).map(n => `<tr><td class="mono">${esc(n.noticeId)}</td><td><b>${esc(n.clientName)}</b></td><td>${esc(n.authority)} ${esc(n.sectionRef)}</td><td class="mono">${esc(n.responseDeadline)}</td><td><span class="pill warn">${esc(n.escalation || n.status)}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No open notices.</td></tr>'}</tbody>
        </table></div>
      </div>
    `;
    document.getElementById('td_jur').addEventListener('change', (e) => { ui.dashFilterJur = e.target.value; ui.dashboard = null; renderTaxDashboard(); });
    document.getElementById('td_type').addEventListener('change', (e) => { ui.dashFilterType = e.target.value; ui.dashboard = null; renderTaxDashboard(); });
  }

  function renderNotices() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    if (!ui.notices) {
      body.innerHTML = `<div class="meta">Loading notices and proceedings register...</div>`;
      api('/api/tax/notices').then(res => { ui.notices = res; renderNotices(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load notices: ${esc(err.message)}</div>`;
      });
      return;
    }
    const list = ui.notices || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>Notices, Assessments, Audits, Recovery &amp; Appeals:</b> Every response/appeal deadline must be confirmed by an authorized reviewer against the actual notice. Approaching and missed dates are escalated automatically.</div>
        <button type="button" class="btn small primary" data-act="tax-notice-new-modal" style="margin-left:8px">+ Log Notice / Proceeding</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Notice ID &amp; Type</th><th>Client</th><th>Authority / Section / TY</th><th class="n">Amount (PKR)</th><th>Served &amp; Deadline</th><th>Owner &amp; Escalation</th><th>Action</th></tr></thead>
        <tbody>${list.length ? list.map(n => `<tr>
          <td class="mono"><b>${esc(n.noticeId)}</b><div><span class="pill">${esc(n.noticeType)}</span></div></td>
          <td><b>${esc(n.clientName)}</b></td>
          <td><b>${esc(n.authority)}</b> · ${esc(n.sectionRef || '—')}<div class="meta">Tax Year: ${esc(n.taxYear || '—')}</div></td>
          <td class="n">${Number(n.amountPkr || 0).toLocaleString()}</td>
          <td class="mono">Served: ${esc(n.dateServed)}<div>Due: <b>${esc(n.responseDeadline)}</b> ${n.deadlineConfirmedBy ? '<span class="pill good">Confirmed</span>' : '<span class="pill warn">Unconfirmed</span>'}</div></td>
          <td><div>${esc(n.ownerName || '')}</div><span class="pill ${String(n.escalation || '').includes('ESCALATE') ? 'crit' : 'info'}">${esc(n.escalation || n.status)}</span></td>
          <td>${isReviewer() && !n.deadlineConfirmedBy ? `<button type="button" class="btn small good" data-act="tax-notice-confirm" data-arg="${esc(n.noticeId)}">Confirm Deadline</button>` : '<span class="meta">—</span>'}</td>
        </tr>`).join('') : `<tr><td colspan="7" class="empty">No tax notices or proceedings logged yet.</td></tr>`}</tbody>
      </table></div>
    `;
  }

  function openNewNoticeModal() {
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const staff = (state.db && state.db.users) ? state.db.users.filter(u => u.active !== false) : [];
    showModal(`
      <div style="max-width:680px;width:92vw">
        <h2 style="margin-top:0">Log Tax Notice / Assessment / Appeal</h2>
        <form id="taxNoticeForm">
          <div class="grid">
            <div class="fld"><label>Client</label><select id="tn_cid" required><option value="">— Select Client —</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('')}</select></div>
            <div class="fld"><label>Proceeding Type</label><select id="tn_type">${['Notice','Assessment Order','Audit','Recovery Action','Rectification','Appeal'].map(t => `<option>${t}</option>`).join('')}</select></div>
            <div class="fld"><label>Authority</label><input type="text" id="tn_auth" value="FBR" placeholder="FBR / PRA / SRB / CIR(A) / ATIR" required></div>
            <div class="fld"><label>Section</label><input type="text" id="tn_sec" placeholder="e.g. s.122(9) / s.161 / s.177"></div>
            <div class="fld"><label>Tax Year</label><input type="text" id="tn_ty" placeholder="e.g. TY-2026"></div>
            <div class="fld"><label>Amount Involved (PKR)</label><input type="number" id="tn_amt" value="0" min="0" step="any"></div>
            <div class="fld"><label>Date Served</label><input type="date" id="tn_served" required></div>
            <div class="fld"><label>Response / Appeal Deadline</label><input type="date" id="tn_due" required></div>
            <div class="fld"><label>Responsible Owner</label><select id="tn_owner">${staff.map(u => `<option value="${esc(u.id)}">${esc(u.fullName)}</option>`).join('')}</select></div>
            <div class="fld"><label>Evidence / Notice Ref</label><input type="text" id="tn_ev" placeholder="IRIS Bar Code / Notice No."></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Log Notice</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('taxNoticeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/tax/notices', {
          method: 'POST',
          body: JSON.stringify({
            clientId: document.getElementById('tn_cid').value,
            noticeType: document.getElementById('tn_type').value,
            authority: document.getElementById('tn_auth').value.trim(),
            sectionRef: document.getElementById('tn_sec').value.trim(),
            taxYear: document.getElementById('tn_ty').value.trim(),
            amountPkr: Number(document.getElementById('tn_amt').value || 0),
            dateServed: document.getElementById('tn_served').value,
            responseDeadline: document.getElementById('tn_due').value,
            ownerId: document.getElementById('tn_owner').value,
            evidenceRef: document.getElementById('tn_ev').value.trim()
          })
        });
        closeModal();
        ui.notices = null; ui.dashboard = null;
        showToast('Tax notice logged (pending reviewer deadline confirmation).');
        renderNotices();
      } catch (err) { showToast(err.message || 'Failed to log notice.', true); }
    });
  }

  function renderUpdatesAndAssistant() {
    const body = document.getElementById('taxcompBody');
    if (!body) return;
    const sources = (ui.meta && ui.meta.taxSources) ? ui.meta.taxSources : [];
    const clients = (state.db && state.db.clients) ? state.db.clients : [];
    const ans = ui.aiAns;

    body.innerHTML = `
      <div class="dash-card">
        <h3>1. Zero-Egress Tax Compliance AI Assistant (Strictly Stored &amp; Cited Records)</h3>
        <div class="meta" style="margin-bottom:8px">States as-at date, separates Confirmed Requirements from Recommendations, never sends client tax data to external models, and rejects portal passwords/PINs/OTPs.</div>
        <form id="taxAiForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <select id="tai_cid" style="min-width:200px"><option value="">All Clients</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
          <input type="text" id="tai_q" placeholder="e.g. What tax filings are due? / Which withholding obligations apply? / What is the legal basis for this deadline?" style="flex:1;min-width:260px" required>
          <button type="submit" class="btn small primary">Ask Tax Assistant</button>
        </form>
        ${ans ? `
          <div class="banner ${ans.grounded ? 'info' : 'warn'}"><b>As at ${esc(ans.asAtDate)}:</b> ${esc(ans.answer)}</div>
          ${(ans.confirmedRequirements || []).length ? `<div style="margin-top:8px"><b>Confirmed Requirements:</b><ul>${ans.confirmedRequirements.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
          ${(ans.recommendations || []).length ? `<div style="margin-top:8px"><b>Recommendations / Pending Verification:</b><ul>${ans.recommendations.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        ` : ''}
      </div>

      <div class="dash-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h3 style="margin:0">2. Official Tax Sources &amp; Regulatory Update Monitoring (${sources.length})</h3>
          <button type="button" class="btn small primary" data-act="tax-notif-manual-modal">+ Log Manual Tax Notification / SRO</button>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Source ID &amp; Rank</th><th>Law / Authority</th><th>Jurisdiction</th><th>Status &amp; Last Checked</th><th>Action</th></tr></thead>
          <tbody>${sources.map(s => `<tr>
            <td class="mono"><b>${esc(s.sourceId)}</b><div><span class="pill good">Rank ${s.sourceRank}</span></div></td>
            <td><b>${esc(s.lawName)}</b><div class="meta"><a href="${esc(s.officialUrl)}" target="_blank" rel="noopener">${esc(s.officialUrl)}</a></div></td>
            <td>${esc(s.authority)} (${esc(s.jurisdiction)})</td>
            <td><span class="pill ${String(s.status || '').includes('Failed') ? 'crit' : 'good'}">${esc(s.status || 'Active')}</span><div class="meta">${esc((s.lastCheckedAt || 'Never').slice(0, 16))}</div></td>
            <td><button type="button" class="btn small" data-act="tax-src-check" data-arg="${esc(s.sourceId)}">Check Now</button></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;

    document.getElementById('taxAiForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        ui.aiAns = await api('/api/tax/ai/ask', { method: 'POST', body: JSON.stringify({ question: document.getElementById('tai_q').value, clientId: document.getElementById('tai_cid').value }) });
        renderUpdatesAndAssistant();
      } catch (err) { showToast(err.message || 'Query failed.', true); }
    });
  }

  function openManualNotifModal() {
    showModal(`
      <div style="max-width:620px;width:92vw">
        <h2 style="margin-top:0">Log Manual FBR / Provincial Tax Notification (SRO / Circular)</h2>
        <form id="taxNotifForm">
          <div class="grid">
            <div class="fld"><label>Source ID</label><input type="text" id="tnf_sid" value="FBR-SRO" required></div>
            <div class="fld"><label>Effective Date</label><input type="date" id="tnf_eff"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Notification / SRO Title</label><input type="text" id="tnf_title" placeholder="e.g. SRO 123(I)/2026 — Sales Tax Extension" required></div>
          <div class="fld" style="margin-top:8px"><label>Summary &amp; Affected Provisions</label><textarea id="tnf_sum" rows="3" required></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Official Gazette / URL Reference</label><input type="url" id="tnf_url" placeholder="https://www.fbr.gov.pk/..."></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary">Submit for Technical Review</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('taxNotifForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/tax/notifications/manual', {
          method: 'POST',
          body: JSON.stringify({
            sourceId: document.getElementById('tnf_sid').value.trim(),
            effectiveDate: document.getElementById('tnf_eff').value,
            title: document.getElementById('tnf_title').value.trim(),
            summary: document.getElementById('tnf_sum').value.trim(),
            evidenceUrl: document.getElementById('tnf_url').value.trim()
          })
        });
        closeModal();
        ui.dashboard = null;
        showToast(`Logged ${res.proposalId} for technical review.`);
        renderUpdatesAndAssistant();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  async function exportTaxGapExcel() {
    const r = await ensureGap();
    exportExcelWorkbook(`TFCO_Tax_Registration_Gap_Report_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: 'Summary', rows: Object.entries(r.summary || {}).map(([Metric, Count]) => ({ Metric, Count })) },
      { name: 'Likely Duties', rows: (r.likelyDuties || []).map(d => ({ 'Client ID': d.clientId, 'Client Name': d.clientName, 'Status': d.clientStatus, 'Flag': d.flag })) },
      { name: 'Client Gaps', rows: (r.clientGaps || []).map(g => ({ 'Client ID': g.clientId, 'Client Name': g.clientName, 'Status': g.clientStatus, 'NTN': g.ntn, 'Federal STRN': g.federalStrn, 'Completeness %': g.completenessPct, 'Missing Fields': (g.missingFields || []).join(', ') })) }
    ]);
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'tax-tab') { ui.subtab = arg; renderMain(); }
    else if (act === 'tax-status') { ui.statusFilter = arg; ui.search = ''; renderRegistrationsDirectory(); }
    else if (act === 'tax-profile-open') { openTaxProfileModal(arg); }
    else if (act === 'tax-profile-verify') {
      try {
        await api(`/api/tax/clients/${encodeURIComponent(arg)}/verify`, { method: 'POST' });
        await loadDb();
        ui.gapReport = null;
        closeModal();
        showToast('Tax registration profile verified.');
        renderMain();
      } catch (err) { showToast(err.message || 'Verification failed.', true); }
    }
    else if (act === 'tax-obl-type') { ui.oblFilterType = arg; renderObligationCatalogue(); }
    else if (act === 'tax-obl-duty') { ui.oblFilterDuty = arg; renderObligationCatalogue(); }
    else if (act === 'tax-obl-review-modal') { openOblReviewModal(arg); }
    else if (act === 'tax-obl-propose-modal') { openOblProposeModal(arg); }
    else if (act === 'tax-obl-decide') {
      const idx = arg.lastIndexOf(':');
      const recId = arg.slice(0, idx), decision = arg.slice(idx + 1);
      try {
        await api(`/api/tax/obligations/${encodeURIComponent(recId)}/review`, {
          method: 'POST',
          body: JSON.stringify({
            decision,
            legalProvision: document.getElementById('tor_prov').value.trim(),
            evidenceRef: document.getElementById('tor_ev').value.trim(),
            sourceRank: Number(document.getElementById('tor_rank').value),
            holidayRule: document.getElementById('tor_hol').value.trim(),
            penaltyProvision: document.getElementById('tor_pen').value.trim(),
            reviewNote: document.getElementById('tor_note').value.trim()
          })
        });
        closeModal();
        ui.obligations = null; ui.meta = null;
        showToast(`Tax obligation ${decision}.`);
        renderMain();
      } catch (err) { showToast(err.message || 'Review failed.', true); }
    }
    else if (act === 'tax-cal-gen') {
      const cid = document.getElementById('tcal_client').value;
      const ty = Number(document.getElementById('tcal_year').value || 2027);
      const sync = document.getElementById('tcal_sync').checked;
      if (!cid) { showToast('Please select a specific client to generate their tax calendar.', true); return; }
      ui.calClientId = cid; ui.calTaxYear = ty;
      try {
        const res = await api('/api/tax/calendar/generate', { method: 'POST', body: JSON.stringify({ clientId: cid, taxYear: ty, syncCrmTasks: sync }) });
        ui.calendarItems = null;
        await loadDb();
        showToast(`Calendar TY-${ty}: +${res.added} added, ${res.updated} updated, ${res.preservedFiled} filed preserved (${res.approvedOblsUsed} approved obligations).`);
        renderTaxCalendar();
      } catch (err) { showToast(err.message || 'Calendar generation failed.', true); }
    }
    else if (act === 'tax-cal-edit-modal') { openCalUpdateModal(arg); }
    else if (act === 'tax-cal-confirm') {
      try {
        await api(`/api/tax/calendar/${encodeURIComponent(arg)}/confirm`, { method: 'POST' });
        ui.calendarItems = null;
        showToast('Calendar item confirmed.');
        renderTaxCalendar();
      } catch (err) { showToast(err.message || 'Confirm failed.', true); }
    }
    else if (act === 'tax-cal-variant') {
      const idx = arg.lastIndexOf(':');
      const cid = arg.slice(0, idx), rt = arg.slice(idx + 1);
      try {
        await api(`/api/tax/calendar/${encodeURIComponent(cid)}/variant`, { method: 'POST', body: JSON.stringify({ returnType: rt }) });
        ui.calendarItems = null;
        showToast(`Created separate ${rt} return record.`);
        renderTaxCalendar();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    }
    else if (act === 'tax-ext-new-modal') { openNewExtensionModal(); }
    else if (act === 'tax-notice-new-modal') { openNewNoticeModal(); }
    else if (act === 'tax-notice-confirm') {
      try {
        await api(`/api/tax/notices/${encodeURIComponent(arg)}/confirm`, { method: 'POST' });
        ui.notices = null; ui.dashboard = null;
        showToast('Notice deadline confirmed against actual notice.');
        renderNotices();
      } catch (err) { showToast(err.message || 'Confirm failed.', true); }
    }
    else if (act === 'tax-src-check') {
      try {
        const res = await api(`/api/tax/sources/${encodeURIComponent(arg)}/check`, { method: 'POST' });
        ui.meta = null; ui.dashboard = null;
        showToast(`${arg}: ${res.status}`, !!res.failed);
        await ensureMeta(true);
        renderUpdatesAndAssistant();
      } catch (err) { showToast(err.message || 'Check failed.', true); }
    }
    else if (act === 'tax-notif-manual-modal') { openManualNotifModal(); }
    else if (act === 'tax-gap-xlsx') { exportTaxGapExcel(); }
  });

  function renderTab(tab) { if (tab === 'taxcomp') renderMain(); }
  return { renderTab, openTaxProfileModal };
})();
