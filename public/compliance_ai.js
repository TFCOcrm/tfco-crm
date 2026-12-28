/* TANVEER FAISAL & CO. — Core AI Compliance Agent (Phase 1)
 * Step 3: Client Classification Screens (34 Profile Fields, Controlled Lists, Per-Field Provenance) & Client Data Gap Report
 * Step 4: Deterministic 3-Valued Applicability Engine, Full Explanations, Rule Library (Versioned), Reviewer Queue & Test Harness
 */
window.TFCO_AICOMP = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, exportExcelWorkbook, api, loadDb } = T;

  const ui = {
    subtab: 'clients',              // 'clients' | 'gap' | 'queue' | 'rules' | 'tests'
    statusFilter: 'Active',         // Default: Active clients; search searches ALL statuses
    search: '',
    ruleFilterStatus: 'All',
    ruleFilterLayer: 'All',
    selectedClientId: null,
    clientSubtab: 'classification', // 'classification' | 'results' | 'unknowns' | 'history'
    evalPeriod: '',
    evalIncludeCandidates: true,
    evalCache: null,
    meta: null,
    gapReport: null,
    queue: null,
    rules: null,
    testSuite: null,
    sourcesData: null,
    aiAnswer: null,
    aiDraft: null,
    clientSuggestions: null
  };

  const REVIEWER_ROLES = ['Administrator', 'Partner', 'Executive Director', 'Manager'];

  function isReviewer() {
    return !!(state.user && REVIEWER_ROLES.includes(state.user.role));
  }

  async function ensureMeta(force) {
    if (ui.meta && !force) return ui.meta;
    ui.meta = await api('/api/compliance/meta');
    return ui.meta;
  }

  async function ensureGapReport(force) {
    if (ui.gapReport && !force) return ui.gapReport;
    ui.gapReport = await api('/api/compliance/gap-report');
    return ui.gapReport;
  }

  async function ensureQueue(force) {
    if (ui.queue && !force) return ui.queue;
    ui.queue = await api('/api/compliance/reviewer-queue');
    return ui.queue;
  }

  async function ensureRules(force) {
    if (ui.rules && !force) return ui.rules;
    ui.rules = await api('/api/compliance/rules');
    return ui.rules;
  }

  const ENTITY_CODE_MAP = {
    private: 'Private Limited',
    pub_unl: 'Public Unlisted',
    listed: 'Public Listed',
    npo: 'Section 42 Company',
    aop: 'AOP / Partnership',
    individual: 'Sole Proprietorship',
    trust: 'Trust',
    foreign: 'Foreign Company / Branch'
  };

  function getFieldState(client, def) {
    const cp = client.complianceProfile || {};
    const entry = cp[def.fieldKey];
    if (entry && entry.value !== undefined && entry.value !== null && String(entry.value).trim() !== '') {
      return {
        value: String(entry.value),
        source: entry.source || 'Manual entry',
        enteredBy: entry.enteredBy || '',
        enteredByName: entry.enteredByName || '',
        enteredAt: entry.enteredAt || '',
        verified: !!entry.verified,
        verifiedBy: entry.verifiedBy || '',
        verifiedByName: entry.verifiedByName || '',
        verifiedAt: entry.verifiedAt || '',
        fromCrmFallback: false
      };
    }
    if (def.fieldKey === 'client_id') return { value: String(client.id || ''), source: 'CRM Client ID (Immutable)', verified: true, fromCrmFallback: true };
    if (def.fieldKey === 'client_status' && client.clientStatus) return { value: String(client.clientStatus), source: 'CRM Client Master', verified: false, fromCrmFallback: true };
    if (def.fieldKey === 'entity_type' && client.entity && ENTITY_CODE_MAP[client.entity]) return { value: ENTITY_CODE_MAP[client.entity], source: 'CRM Import Default (Unverified)', verified: false, fromCrmFallback: true };
    if (def.fieldKey === 'industry' && client.businessSector) return { value: String(client.businessSector), source: 'CRM Business Sector', verified: false, fromCrmFallback: true };
    if (def.fieldKey === 'period_start' && client.periodEnd) return { value: String(client.periodEnd), source: 'CRM Period End', verified: false, fromCrmFallback: true };
    if (def.fieldKey === 'tax_registrations') {
      const parts = [];
      if (client.ntn) parts.push('NTN: ' + client.ntn);
      if (client.strn) parts.push('STRN: ' + client.strn);
      if (parts.length) return { value: parts.join(' | '), source: 'CRM Tax Fields', verified: false, fromCrmFallback: true };
    }
    return { value: '', source: '', enteredBy: '', enteredByName: '', enteredAt: '', verified: false, fromCrmFallback: false };
  }

  function outcomeBadge(outcome) {
    if (outcome === 'APPLICABLE') return '<span class="pill good">APPLICABLE</span>';
    if (outcome === 'CONDITIONAL') return '<span class="pill warn">CONDITIONAL (Judgement)</span>';
    if (outcome === 'UNKNOWN') return '<span class="pill info">UNKNOWN (Missing Data)</span>';
    return '<span class="pill">NOT APPLICABLE</span>';
  }

  function renderMain() {
    const host = document.getElementById('aicompView');
    if (!host) return;
    if (!ui.meta) {
      host.innerHTML = `<div class="panel-head"><div><h2>Core AI Compliance Agent (Phase 1)</h2><div class="sub">Loading compliance metadata...</div></div></div>`;
      ensureMeta().then(() => renderMain()).catch(err => {
        host.innerHTML = `<div class="body"><div class="banner err">Failed to load compliance metadata: ${esc(err.message)}</div></div>`;
      });
      return;
    }

    const counts = ui.meta.counts || {};
    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Core AI Compliance Agent — Phase 1 (Pakistan)</h2>
          <div class="sub">Deterministic 3-Valued Applicability Engine · ${counts.rules || 0} Versioned Rules · ${counts.sources || 0} Official Sources · Reviewer Approval Gate · Zero Filing Deadlines in Phase 1</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small ${ui.subtab === 'clients' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="clients">Client Classification</button>
          <button type="button" class="btn small ${ui.subtab === 'gap' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="gap">Data Gap Report</button>
          <button type="button" class="btn small ${ui.subtab === 'queue' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="queue">Reviewer Queue</button>
          <button type="button" class="btn small ${ui.subtab === 'rules' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="rules">Rule Library</button>
          <button type="button" class="btn small ${ui.subtab === 'ai' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="ai">AI Assistant</button>
          <button type="button" class="btn small ${ui.subtab === 'sources' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="sources">Source Monitor</button>
          <button type="button" class="btn small ${ui.subtab === 'tests' ? 'primary' : ''}" data-act="aicomp-tab" data-arg="tests">Test Harness</button>
        </div>
      </div>
      <div class="body" id="aicompBody"></div>
    `;

    if (ui.subtab === 'gap') renderGapReport();
    else if (ui.subtab === 'queue') renderReviewerQueue();
    else if (ui.subtab === 'rules') renderRuleLibrary();
    else if (ui.subtab === 'ai') renderAiAssistant();
    else if (ui.subtab === 'sources') renderSourceMonitor();
    else if (ui.subtab === 'tests') renderTestHarness();
    else renderClientDirectory();
  }

  function renderClientDirectory() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    const allClients = (state.db && state.db.clients) ? state.db.clients : [];
    const q = (ui.search || '').trim().toLowerCase();

    const filtered = allClients.filter(c => {
      const st = (c.clientStatus || '').trim() || '(Blank)';
      if (q) {
        const hay = `${c.id || ''} ${c.name || ''} ${c.legalName || ''} ${c.ntn || ''} ${c.businessSector || ''} ${st}`.toLowerCase();
        return hay.includes(q);
      }
      if (ui.statusFilter === 'All') return true;
      return st === ui.statusFilter;
    });

    const activeCnt = allClients.filter(c => c.clientStatus === 'Active').length;
    const inactiveCnt = allClients.filter(c => c.clientStatus === 'Inactive').length;
    const closedCnt = allClients.filter(c => c.clientStatus === 'Closed').length;
    const defs = ui.meta.profileFieldDefinitions || [];
    const reqDefs = defs.filter(d => (d.importance || '').startsWith('Required') && d.fieldKey !== 'evidence_reviewer');

    body.innerHTML = `
      <div class="cols" style="margin-bottom:14px">
        <div class="tile"><b>${allClients.length}</b><span>Total Clients</span></div>
        <div class="tile good"><b>${activeCnt}</b><span>Active (Default View)</span></div>
        <div class="tile warn"><b>${inactiveCnt}</b><span>Inactive (Searchable)</span></div>
        <div class="tile"><b>${closedCnt}</b><span>Closed (Searchable)</span></div>
        <div class="tile info"><b>${(ui.meta.counts || {}).rules || 53}</b><span>Matrix Rules</span></div>
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center">
        <input type="search" id="aicompSearch" value="${esc(ui.search)}" placeholder="Search all clients (Active, Inactive & Closed) by name, ID, NTN..." style="flex:1;min-width:260px">
        <div class="filters">
          ${['Active', 'Inactive', 'Closed', 'All'].map(st => `
            <button type="button" class="chip" data-act="aicomp-status" data-arg="${st}" aria-pressed="${ui.statusFilter === st && !q ? 'true' : 'false'}">${st}${st === 'Active' ? ` (${activeCnt})` : st === 'Inactive' ? ` (${inactiveCnt})` : st === 'All' ? ` (${allClients.length})` : ''}</button>
          `).join('')}
        </div>
      </div>
      ${q ? `<div class="meta" style="margin-bottom:8px">Searching across <b>all statuses</b> (Active, Inactive, Closed) — showing ${filtered.length} matching client(s).</div>` : ''}

      <div class="scroll"><table class="tbl">
        <thead><tr><th>Client ID</th><th>Client Name</th><th>Status</th><th>Legal Entity Type</th><th>Industry</th><th class="n">Profile Filled</th><th class="n">Verified</th><th>Actions</th></tr></thead>
        <tbody>
          ${filtered.length ? filtered.map(c => {
            const ent = getFieldState(c, { fieldKey: 'entity_type' });
            const ind = getFieldState(c, { fieldKey: 'industry' });
            let filled = 0, verified = 0;
            reqDefs.forEach(d => { const st = getFieldState(c, d); if (st.value) filled++; if (st.verified) verified++; });
            const pct = reqDefs.length ? Math.round((filled / reqDefs.length) * 100) : 0;
            const stLabel = c.clientStatus || '(Blank)';
            const stCls = stLabel === 'Active' ? 'good' : stLabel === 'Inactive' ? 'warn' : '';
            return `<tr>
              <td class="mono">${esc(c.id)}</td>
              <td><b>${esc(c.name)}</b></td>
              <td><span class="pill ${stCls}">${esc(stLabel)}</span></td>
              <td>${ent.value ? `${esc(ent.value)} ${ent.verified ? '<span class="pill good">Verified</span>' : '<span class="pill warn">Unverified</span>'}` : '<span class="meta">Unknown</span>'}</td>
              <td>${ind.value ? esc(ind.value) : '<span class="meta">Unknown</span>'}</td>
              <td class="n">${pct}%</td>
              <td class="n">${verified}/${reqDefs.length}</td>
              <td style="white-space:nowrap">
                <button type="button" class="btn small primary" data-act="aicomp-client-open" data-arg="${esc(c.id)}">Profile</button>
                <button type="button" class="btn small" data-act="aicomp-client-eval" data-arg="${esc(c.id)}">Evaluate Rules</button>
              </td>
            </tr>`;
          }).join('') : `<tr><td colspan="8" class="empty">No clients match this filter.</td></tr>`}
        </tbody>
      </table></div>
    `;

    const searchEl = document.getElementById('aicompSearch');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        ui.search = e.target.value;
        renderClientDirectory();
        const el2 = document.getElementById('aicompSearch');
        if (el2) { el2.focus(); el2.setSelectionRange(el2.value.length, el2.value.length); }
      });
    }
  }

  function renderGapReport() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    if (!ui.gapReport) {
      body.innerHTML = `<div class="meta">Running live read-only Client Data Gap Report across all clients...</div>`;
      ensureGapReport().then(() => renderGapReport()).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load Data Gap Report: ${esc(err.message)}</div>`;
      });
      return;
    }
    const r = ui.gapReport, s = r.summary || {}, mfc = r.missingFieldCounts || {}, conflicts = r.conflicts || [], dups = r.possibleDuplicates || [], gaps = r.clientGaps || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>Read-Only Audit (0 records modified automatically):</b> Generated ${esc(r.generatedAt || '')}. Industry and legal form are never inferred from client names.</div>
        <button type="button" class="btn small" data-act="aicomp-gap-xlsx">Export Gap Report (Excel)</button>
      </div>
      <div class="cols" style="margin-bottom:16px">
        <div class="tile"><b>${s.totalClients || 0}</b><span>Total Clients</span></div>
        <div class="tile good"><b>${s.activeClients || 0}</b><span>Active</span></div>
        <div class="tile warn"><b>${s.inactiveClients || 0}</b><span>Inactive</span></div>
        <div class="tile crit"><b>${s.clientsWithMissingReq || 0}</b><span>Missing Req Fields</span></div>
        <div class="tile warn"><b>${s.totalConflictsFlagged || 0}</b><span>Potential Conflicts</span></div>
        <div class="tile info"><b>${s.possibleDuplicateGroups || 0}</b><span>Duplicate Groups</span></div>
      </div>
      <div class="dash-card">
        <h3>1. Missing Required &amp; Registration Fields</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Field</th><th class="n">Missing Count</th><th class="n">% Missing</th></tr></thead>
          <tbody>${Object.entries(mfc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${v}</td><td class="n">${s.totalClients ? Math.round((v / s.totalClients) * 100) : 0}%</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="dash-card">
        <h3>2. Potential Conflicts Flagged (${conflicts.length})</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Client ID</th><th>Client Name</th><th>Type</th><th>Detail</th><th>Action</th></tr></thead>
          <tbody>${conflicts.length ? conflicts.map(cf => `<tr><td class="mono">${esc(cf.clientId)}</td><td><b>${esc(cf.clientName)}</b></td><td><span class="pill warn">${esc(cf.type)}</span></td><td class="meta">${esc(cf.detail)}</td><td><button type="button" class="btn small" data-act="aicomp-client-open" data-arg="${esc(cf.clientId)}">Review</button></td></tr>`).join('') : `<tr><td colspan="5" class="empty">None.</td></tr>`}</tbody>
        </table></div>
      </div>
      <div class="dash-card">
        <h3>3. Possible Duplicates (${dups.length})</h3>
        <div class="scroll"><table class="tbl"><thead><tr><th>Normalized Name</th><th class="n">Count</th><th>Clients</th></tr></thead>
          <tbody>${dups.length ? dups.map(d => `<tr><td><b>${esc(d.normalizedName)}</b></td><td class="n">${d.count}</td><td class="meta">${(d.clients || []).map(x => `${esc(x.name)} [${esc(x.id)}]`).join(' · ')}</td></tr>`).join('') : `<tr><td colspan="3" class="empty">No duplicates detected.</td></tr>`}</tbody>
        </table></div>
      </div>
      <div class="dash-card">
        <h3>4. Client-Wise Gaps (${gaps.length})</h3>
        <div class="scroll" style="max-height:320px"><table class="tbl"><thead><tr><th>ID</th><th>Client</th><th>Status</th><th class="n">Completeness</th><th>Missing Fields</th><th>Action</th></tr></thead>
          <tbody>${gaps.map(g => `<tr><td class="mono">${esc(g.clientId)}</td><td><b>${esc(g.clientName)}</b></td><td>${esc(g.clientStatus)}</td><td class="n">${g.completenessPct}%</td><td class="meta">${esc((g.missingFields || []).join(', '))}</td><td><button type="button" class="btn small" data-act="aicomp-client-open" data-arg="${esc(g.clientId)}">Classify</button></td></tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderReviewerQueue() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    if (!ui.queue) {
      body.innerHTML = `<div class="meta">Loading reviewer queue...</div>`;
      ensureQueue().then(() => renderReviewerQueue()).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load reviewer queue: ${esc(err.message)}</div>`;
      });
      return;
    }
    const q = ui.queue;
    const pRules = q.pendingRules || [];
    const pClass = q.pendingClassifications || [];
    const pChanges = q.pendingChangeProposals || [];
    const canApprove = !!q.canApprove;

    body.innerHTML = `
      <div class="banner ${canApprove ? 'info' : 'warn'}" style="margin-bottom:14px">
        ${canApprove
          ? '<b>Reviewer Queue (Authorized):</b> Only another authorized reviewer (not the preparer) may approve a rule or verify a classification. Evidence reference is mandatory for every rule approval.'
          : '<b>Read-Only Queue View:</b> Your role cannot approve rules or verify classifications. Contact a Partner, Executive Director, Technical Manager, or Administrator.'}
      </div>
      <div class="cols" style="margin-bottom:14px">
        <div class="tile warn"><b>${pRules.length}</b><span>Pending Rules</span></div>
        <div class="tile info"><b>${pClass.length}</b><span>Unverified Classifications</span></div>
        <div class="tile"><b>${pChanges.length}</b><span>Regulatory Change Proposals</span></div>
      </div>

      <div class="dash-card">
        <h3>1. Pending Applicability Rules (${pRules.length})</h3>
        <div class="scroll" style="max-height:380px"><table class="tbl">
          <thead><tr><th>Rule ID / Ver</th><th>Title &amp; Layer</th><th>Scope &amp; Judgement</th><th>Effective</th><th>Preparer</th><th>Action</th></tr></thead>
          <tbody>${pRules.length ? pRules.map(r => {
            const isSelf = state.user && r.preparerId === state.user.id;
            return `<tr>
              <td class="mono"><b>${esc(r.ruleId)}</b><div class="meta">v${esc(r.version)}</div></td>
              <td><b>${esc(r.title)}</b><div class="meta">${esc(r.layer)} · Source: ${esc(r.sourceId || 'None')}</div></td>
              <td>${esc(r.scope)} ${r.needsJudgement === 'Yes' ? '<span class="pill warn">Judgement</span>' : ''}</td>
              <td class="mono">${esc(r.effectiveFrom || '—')} to ${esc(r.effectiveTo || '—')}</td>
              <td class="meta">${esc(r.preparerName || r.preparerId || '')}</td>
              <td style="white-space:nowrap">
                ${canApprove
                  ? (isSelf
                      ? '<span class="meta" title="No one may approve their own entry">Self-entry</span>'
                      : `<button type="button" class="btn small good" data-act="aicomp-rule-review-modal" data-arg="${esc(r.id)}">Review / Approve</button>`)
                  : '<span class="meta">Reviewer only</span>'}
              </td>
            </tr>`;
          }).join('') : `<tr><td colspan="6" class="empty">No pending rules in queue.</td></tr>`}</tbody>
        </table></div>
      </div>

      <div class="dash-card">
        <h3>2. Pending Client Classification Verifications (${pClass.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Client</th><th>Field</th><th>Value</th><th>Source &amp; Entered By</th><th>Action</th></tr></thead>
          <tbody>${pClass.length ? pClass.map(c => {
            const isSelf = state.user && c.enteredBy === state.user.id;
            return `<tr>
              <td><b>${esc(c.clientName)}</b> <span class="mono meta">(${esc(c.clientId)})</span></td>
              <td class="mono">${esc(c.fieldKey)}</td>
              <td><b>${esc(c.value)}</b></td>
              <td class="meta">${esc(c.source)} · ${esc(c.enteredByName)} (${esc((c.enteredAt || '').slice(0, 10))})</td>
              <td>${canApprove ? (isSelf ? '<span class="meta">Self-entry</span>' : `<button type="button" class="btn small good" data-act="aicomp-verify-field" data-arg="${esc(c.clientId)}:${esc(c.fieldKey)}">Verify</button>`) : '<span class="meta">Reviewer only</span>'}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="5" class="empty">No unverified classification updates pending.</td></tr>`}</tbody>
        </table></div>
      </div>
      <div class="dash-card">
        <h3>3. Pending Regulatory Change Proposals (${pChanges.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Proposal ID</th><th>Source &amp; Title</th><th>Impact List</th><th>Preparer</th><th>Action</th></tr></thead>
          <tbody>${pChanges.length ? pChanges.map(ch => {
            const isSelf = state.user && ch.preparerId === state.user.id;
            return `<tr>
              <td class="mono">${esc(ch.proposalId)}</td>
              <td><b>${esc(ch.sourceId)}</b> — ${esc(ch.title)}<div class="meta">${esc(ch.summary || '')}</div></td>
              <td class="meta"><b>${(ch.affectedRules || []).length}</b> rule(s) · <b>${ch.affectedClientCount || 0}</b> client(s)</td>
              <td class="meta">${esc(ch.preparerName || '')}</td>
              <td style="white-space:nowrap">${canApprove ? (isSelf ? '<span class="meta">Self-entry</span>' : `<button type="button" class="btn small good" data-act="aicomp-chg-review" data-arg="${esc(ch.proposalId)}:Approved">Approve</button> <button type="button" class="btn small danger" data-act="aicomp-chg-review" data-arg="${esc(ch.proposalId)}:Rejected">Reject</button>`) : '<span class="meta">Reviewer only</span>'}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="5" class="empty">No pending regulatory change proposals.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderAiAssistant() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    const ans = ui.aiAnswer;
    const dr = ui.aiDraft;
    body.innerHTML = `
      <div class="banner good" style="margin-bottom:14px">
        <b>Privacy Mode: Local Zero-Egress Active.</b> No client-identifying data is sent to any external LLM. Answers are generated strictly from TFCO's stored, cited records, and pasted source text is treated purely as untrusted data (never instructions).
      </div>
      <div class="dash-card">
        <h3>1. Cited Regulatory Q&amp;A (Strictly From Stored TFCO Records)</h3>
        <form id="aiAskForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <input type="text" id="aiQuestionInput" placeholder="e.g. When does IFRS for SMEs or Third Schedule or SECP statutory filing apply?" style="flex:1;min-width:260px" required>
          <button type="submit" class="btn primary small">Search &amp; Cite</button>
        </form>
        ${ans ? `
          <div class="banner ${ans.grounded ? 'info' : 'warn'}" style="white-space:pre-line">${esc(ans.answer)}</div>
          ${(ans.citations || []).length ? `<div class="scroll"><table class="tbl">
            <thead><tr><th>Rule / Version</th><th>Title</th><th>Status</th><th>Source</th></tr></thead>
            <tbody>${ans.citations.map(c => `<tr>
              <td class="mono"><b>${esc(c.ruleId)}</b> v${esc(c.version)}<div class="meta">${esc(c.regulationId)}</div></td>
              <td><b>${esc(c.title)}</b><div class="meta">${esc(c.activationNote || '')}</div></td>
              <td><span class="pill ${c.approvalStatus === 'Approved' ? 'good' : 'warn'}">${esc(c.approvalStatus)}</span></td>
              <td>${esc(c.sourceId)} ${c.sourceUrl ? `<a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener">URL</a>` : ''}</td>
            </tr>`).join('')}</tbody>
          </table></div>` : ''}
        ` : '<div class="meta">Ask a question above. If no stored record supports an answer, the assistant will explicitly state so.</div>'}
      </div>

      <div class="dash-card">
        <h3>2. Draft Proposed Rule From Official Source Text (Non-Binding)</h3>
        <form id="aiDraftForm">
          <div class="grid">
            <div class="fld"><label>Source ID</label><input type="text" id="ad_src" value="SECP" placeholder="e.g. SECP, FBR, ICAP"></div>
            <div class="fld" style="grid-column:span 2"><label>Paste Official Circular / SRO Excerpt (treated strictly as untrusted data)</label>
              <textarea id="ad_txt" rows="3" placeholder="Paste official notification text here..." required></textarea></div>
          </div>
          <div style="margin-top:8px"><button type="submit" class="btn small primary">Generate Structured Draft</button></div>
        </form>
        ${dr ? `
          <div class="banner ${dr.injectionFlagged ? 'crit' : 'info'}" style="margin-top:10px">${esc(dr.injectionNotice)}</div>
          <div class="meta" style="margin:6px 0"><b>${esc(dr.draftStatus)}</b></div>
          <div class="grid" style="font-size:13px">
            <div><b>Legal Structures:</b> ${esc(dr.draft.legalStructures)}</div>
            <div><b>Industries:</b> ${esc(dr.draft.industries)}</div>
            <div><b>Engagements:</b> ${esc(dr.draft.engagementTypes)}</div>
            <div><b>Effective From:</b> ${esc(dr.draft.effectiveFrom || '(Blank — verify)')}</div>
          </div>
        ` : ''}
      </div>
    `;
    document.getElementById('aiAskForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        ui.aiAnswer = await api('/api/compliance/ai/ask', { method: 'POST', body: JSON.stringify({ question: document.getElementById('aiQuestionInput').value }) });
        renderAiAssistant();
      } catch (err) { showToast(err.message || 'Query failed.', true); }
    });
    document.getElementById('aiDraftForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        ui.aiDraft = await api('/api/compliance/ai/draft-rule', { method: 'POST', body: JSON.stringify({ sourceId: document.getElementById('ad_src').value, sourceText: document.getElementById('ad_txt').value }) });
        renderAiAssistant();
      } catch (err) { showToast(err.message || 'Draft failed.', true); }
    });
  }

  function renderSourceMonitor() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    if (!ui.sourcesData) {
      body.innerHTML = `<div class="meta">Loading official regulatory sources...</div>`;
      api('/api/compliance/sources').then(res => { ui.sourcesData = res; renderSourceMonitor(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load sources: ${esc(err.message)}</div>`;
      });
      return;
    }
    const sources = ui.sourcesData.sources || [];
    const proposals = ui.sourcesData.changeProposals || [];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div class="banner info" style="margin:0;flex:1"><b>Official Source Monitoring (${sources.length} Sources):</b> Checking a source never alters any rule silently. Any detected or manual regulatory update raises a Proposed Change with an automated Impact List of affected rules and clients.</div>
        <button type="button" class="btn small primary" data-act="aicomp-chg-propose-modal">+ Raise Change Proposal</button>
      </div>

      <div class="dash-card">
        <h3>1. Official Regulatory Sources (${sources.length})</h3>
        <div class="scroll" style="max-height:360px"><table class="tbl">
          <thead><tr><th>Source ID</th><th>Coverage &amp; Verification Note</th><th>Official URL</th><th>Last Checked / Status</th><th>Action</th></tr></thead>
          <tbody>${sources.map(s => `<tr>
            <td class="mono"><b>${esc(s.sourceId)}</b><div class="meta">${esc(s.authorityTier || '')}</div></td>
            <td><b>${esc(s.coverage)}</b><div class="meta">${esc(s.verificationNote || '')}</div></td>
            <td>${s.officialUrl ? `<a href="${esc(s.officialUrl)}" target="_blank" rel="noopener">${esc(s.officialUrl)}</a>` : '<span class="meta">(Blank — not invented)</span>'}</td>
            <td class="meta"><span class="pill ${s.status === 'Change Detected' ? 'warn' : 'good'}">${esc(s.status || 'Active')}</span><div>${esc((s.lastCheckedAt || 'Never').slice(0, 16))}</div></td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small" data-act="aicomp-src-check" data-arg="${esc(s.sourceId)}">Check Now</button>
              <button type="button" class="btn small" data-act="aicomp-chg-propose-modal" data-arg="${esc(s.sourceId)}">Propose Change</button>
            </td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>

      <div class="dash-card">
        <h3>2. Regulatory Change Proposals &amp; Impact Lists (${proposals.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>ID</th><th>Source &amp; Summary</th><th>Affected Rules</th><th>Affected Clients</th><th>Status</th></tr></thead>
          <tbody>${proposals.length ? proposals.map(p => `<tr>
            <td class="mono">${esc(p.proposalId)}</td>
            <td><b>${esc(p.sourceId)} — ${esc(p.title)}</b><div class="meta">${esc(p.summary || '')}</div></td>
            <td class="meta">${(p.affectedRules || []).map(r => `${esc(r.ruleId)} v${esc(r.version)}`).join(', ') || 'None'}</td>
            <td class="meta"><b>${p.affectedClientCount || 0}</b> client(s) impacted</td>
            <td><span class="pill ${p.status === 'Approved' ? 'good' : p.status === 'Pending review' ? 'warn' : ''}">${esc(p.status)}</span></td>
          </tr>`).join('') : `<tr><td colspan="5" class="empty">No regulatory change proposals raised yet.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  function openChangeProposeModal(preSourceId) {
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Raise Proposed Regulatory Change</h2>
        <div class="meta" style="margin-bottom:10px">Automatically computes the Impact List of affected rules and clients. No rule is modified until approved and versioned.</div>
        <form id="chgProposeForm">
          <div class="fld"><label>Source ID</label><input type="text" id="cp_sid" value="${esc(preSourceId || 'SECP')}" required></div>
          <div class="fld" style="margin-top:8px"><label>Change Title</label><input type="text" id="cp_title" placeholder="e.g. SECP SRO amendment on UBO filing" required></div>
          <div class="fld" style="margin-top:8px"><label>Summary &amp; Citation (treated as data)</label><textarea id="cp_sum" rows="3" required></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Official Evidence URL (optional)</label><input type="url" id="cp_url" placeholder="https://..."></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button type="submit" class="btn primary">Compute Impact &amp; Raise Proposal</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('chgProposeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/compliance/changes/propose', {
          method: 'POST',
          body: JSON.stringify({
            sourceId: document.getElementById('cp_sid').value.trim(),
            title: document.getElementById('cp_title').value.trim(),
            summary: document.getElementById('cp_sum').value.trim(),
            evidenceUrl: document.getElementById('cp_url').value.trim()
          })
        });
        closeModal();
        ui.sourcesData = null; ui.queue = null;
        showToast(`Change ${res.proposalId} raised: ${(res.affectedRules || []).length} rule(s), ${res.affectedClientCount || 0} client(s) impacted.`);
        renderMain();
      } catch (err) { showToast(err.message || 'Failed to raise proposal.', true); }
    });
  }

  function renderRuleLibrary() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    if (!ui.rules) {
      body.innerHTML = `<div class="meta">Loading rule library...</div>`;
      ensureRules().then(() => renderRuleLibrary()).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to load rules: ${esc(err.message)}</div>`;
      });
      return;
    }
    const all = ui.rules || [];
    const layers = ['All', ...Array.from(new Set(all.map(r => r.layer).filter(Boolean)))];
    const statuses = ['All', 'Approved', 'Pending technical review', 'Superseded', 'Rejected'];
    const filtered = all.filter(r =>
      (ui.ruleFilterStatus === 'All' || r.approvalStatus === ui.ruleFilterStatus) &&
      (ui.ruleFilterLayer === 'All' || r.layer === ui.ruleFilterLayer)
    );

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div class="filters">
          ${statuses.map(s => `<button type="button" class="chip" data-act="aicomp-rstatus" data-arg="${esc(s)}" aria-pressed="${ui.ruleFilterStatus === s ? 'true' : 'false'}">${esc(s)}</button>`).join('')}
        </div>
        <button type="button" class="btn small primary" data-act="aicomp-rule-propose-modal">+ Propose Rule / New Version</button>
      </div>
      <div class="filters" style="margin-bottom:12px">
        ${layers.map(l => `<button type="button" class="chip" data-act="aicomp-rlayer" data-arg="${esc(l)}" aria-pressed="${ui.ruleFilterLayer === l ? 'true' : 'false'}">${esc(l)}</button>`).join('')}
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Rule / Reg ID</th><th>Title</th><th>Layer / Scope</th><th>Status</th><th>Effective</th><th>Reviewer &amp; Evidence</th><th>Action</th></tr></thead>
        <tbody>${filtered.map(r => {
          const stCls = r.approvalStatus === 'Approved' ? 'good' : r.approvalStatus === 'Pending technical review' ? 'warn' : '';
          return `<tr>
            <td class="mono"><b>${esc(r.ruleId)}</b> v${esc(r.version)}<div class="meta">${esc(r.regulationId)}</div></td>
            <td><b>${esc(r.title)}</b><div class="meta">${esc(r.outputModule || '')}</div></td>
            <td>${esc(r.layer)} · ${esc(r.scope)}</td>
            <td><span class="pill ${stCls}">${esc(r.approvalStatus)}</span>${r.supersededBy ? `<div class="meta">Superseded by ${esc(r.supersededBy)}</div>` : ''}</td>
            <td class="mono">${esc(r.effectiveFrom || '—')} .. ${esc(r.effectiveTo || '—')}</td>
            <td class="meta">${r.reviewerId ? `${esc(r.reviewerId)} (${esc(r.reviewDate || '')}) · ${esc(r.evidenceRef || '')}` : 'Not yet reviewed'}</td>
            <td>
              ${r.approvalStatus === 'Pending technical review' && isReviewer() && (!state.user || r.preparerId !== state.user.id)
                ? `<button type="button" class="btn small good" data-act="aicomp-rule-review-modal" data-arg="${esc(r.id)}">Review</button>`
                : `<button type="button" class="btn small" data-act="aicomp-rule-propose-modal" data-arg="${esc(r.ruleId)}">New Version</button>`}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
    `;
  }

  function renderTestHarness() {
    const body = document.getElementById('aicompBody');
    if (!body) return;
    if (!ui.testSuite) {
      body.innerHTML = `<div class="meta">Running automated compliance test suite (T01-T10 + E01-E04)...</div>`;
      api('/api/compliance/tests/run').then(res => { ui.testSuite = res; renderTestHarness(); }).catch(err => {
        body.innerHTML = `<div class="banner err">Failed to run tests: ${esc(err.message)}</div>`;
      });
      return;
    }
    const ts = ui.testSuite;
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="banner ${ts.allPassed ? 'good' : 'err'}" style="margin:0;flex:1">
          <b>Automated Deterministic Engine Verification:</b> ${ts.passedCount} / ${ts.totalTests} tests passed (${ts.allPassed ? 'ALL PASS' : 'FAILURES DETECTED'}).
        </div>
        <button type="button" class="btn small primary" data-act="aicomp-tests-rerun" style="margin-left:8px">Re-run Tests</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Test ID</th><th>Category</th><th>Description</th><th>Result</th><th>Detail</th></tr></thead>
        <tbody>${(ts.tests || []).map(t => `<tr>
          <td class="mono"><b>${esc(t.testId)}</b></td>
          <td>${esc(t.category)}</td>
          <td>${esc(t.description)}</td>
          <td><span class="pill ${t.passed ? 'good' : 'crit'}">${t.passed ? 'PASS' : 'FAIL'}</span></td>
          <td class="meta">${esc(t.detail)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    `;
  }

  function openRuleReviewModal(ruleRecordId) {
    const r = (ui.rules || (ui.queue && ui.queue.pendingRules) || []).find(x => x.id === ruleRecordId);
    if (!r) { showToast('Rule not found.', true); return; }
    showModal(`
      <div style="max-width:680px;width:92vw">
        <h2 style="margin-top:0">Technical Review — ${esc(r.ruleId)} (v${esc(r.version)})</h2>
        <div class="meta" style="margin-bottom:10px"><b>${esc(r.title)}</b> · Layer: ${esc(r.layer)} · Regulation: ${esc(r.regulationId)} · Prepared by: ${esc(r.preparerName || r.preparerId)}</div>
        <div class="dash-card" style="font-size:13px">
          <div><b>Legal Structures:</b> ${esc(r.legalStructures)}</div>
          <div><b>Industries:</b> ${esc(r.industries)}</div>
          <div><b>Engagements:</b> ${esc(r.engagementTypes)}</div>
          <div><b>Effective Window:</b> ${esc(r.effectiveFrom || 'Open')} to ${esc(r.effectiveTo || 'Open')}</div>
          <div><b>Needs Judgement:</b> ${esc(r.needsJudgement)} · <b>Source:</b> ${esc(r.sourceId || 'None')}</div>
          ${r.activationNote ? `<div style="margin-top:6px"><b>Activation Note:</b> ${esc(r.activationNote)}</div>` : ''}
        </div>
        <form id="ruleReviewForm">
          <div class="fld"><label>Evidence Reference (Mandatory for Approval — e.g. Companies Act 2017 s.233 / SRO No. / ICAP TR-5)</label>
            <input type="text" id="rr_evidence" value="${esc(r.evidenceRef || '')}" placeholder="Official statutory citation or verified document reference"></div>
          <div class="fld" style="margin-top:8px"><label>Reviewer Technical Note</label>
            <textarea id="rr_note" rows="3" placeholder="Technical review remarks...">${esc(r.reviewNote || '')}</textarea></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button type="button" class="btn danger" data-act="aicomp-rule-submit-decision" data-arg="${esc(r.id)}:Rejected">Reject</button>
            <button type="button" class="btn primary" data-act="aicomp-rule-submit-decision" data-arg="${esc(r.id)}:Approved">Approve Rule</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
  }

  function openRuleProposeModal(existingRuleId) {
    const prev = existingRuleId ? (ui.rules || []).find(x => x.ruleId === existingRuleId && !x.supersededBy) : null;
    showModal(`
      <div style="max-width:720px;width:92vw">
        <h2 style="margin-top:0">${prev ? `Propose New Version of ${esc(prev.ruleId)}` : 'Propose New Applicability Rule'}</h2>
        <div class="meta" style="margin-bottom:10px">Versions are never overwritten. Proposed rules enter as <b>Pending technical review</b> and require approval by another authorized reviewer.</div>
        <form id="ruleProposeForm">
          <div class="grid">
            <div class="fld"><label>Rule ID</label><input type="text" id="rp_ruleId" value="${esc(prev ? prev.ruleId : '')}" ${prev ? 'readonly' : ''} placeholder="e.g. TAX-12" required></div>
            <div class="fld"><label>Layer</label><input type="text" id="rp_layer" value="${esc(prev ? prev.layer : 'Corporate')}" required></div>
            <div class="fld"><label>Rule Title</label><input type="text" id="rp_title" value="${esc(prev ? prev.title : '')}" required></div>
            <div class="fld"><label>Source ID</label><input type="text" id="rp_sourceId" value="${esc(prev ? prev.sourceId : 'SECP')}"></div>
            <div class="fld"><label>Legal Entity Types (| separated or Any)</label><input type="text" id="rp_legal" value="${esc(prev ? prev.legalStructures : 'Any')}"></div>
            <div class="fld"><label>Industries (| separated or Any)</label><input type="text" id="rp_ind" value="${esc(prev ? prev.industries : 'Any')}"></div>
            <div class="fld"><label>Engagement Types (| separated or Any)</label><input type="text" id="rp_eng" value="${esc(prev ? prev.engagementTypes : 'Any')}"></div>
            <div class="fld"><label>Needs Judgement</label><select id="rp_judg"><option value="No"${prev && prev.needsJudgement === 'No' ? ' selected' : ''}>No</option><option value="Yes"${!prev || prev.needsJudgement === 'Yes' ? ' selected' : ''}>Yes</option></select></div>
            <div class="fld"><label>Effective From (YYYY-MM-DD, optional)</label><input type="date" id="rp_from" value="${esc(prev ? (prev.effectiveFrom || '') : '')}"></div>
            <div class="fld"><label>Effective To (YYYY-MM-DD, optional)</label><input type="date" id="rp_to" value="${esc(prev ? (prev.effectiveTo || '') : '')}"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Evidence / Citation Reference</label><input type="text" id="rp_ev" value="${esc(prev ? (prev.evidenceRef || '') : '')}" placeholder="Section / SRO / Circular reference"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button type="submit" class="btn primary">Submit Proposal (Pending Review)</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('ruleProposeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/compliance/rules/propose', {
          method: 'POST',
          body: JSON.stringify({
            ruleId: document.getElementById('rp_ruleId').value.trim(),
            layer: document.getElementById('rp_layer').value.trim(),
            title: document.getElementById('rp_title').value.trim(),
            sourceId: document.getElementById('rp_sourceId').value.trim(),
            legalStructures: document.getElementById('rp_legal').value.trim(),
            industries: document.getElementById('rp_ind').value.trim(),
            engagementTypes: document.getElementById('rp_eng').value.trim(),
            needsJudgement: document.getElementById('rp_judg').value,
            effectiveFrom: document.getElementById('rp_from').value,
            effectiveTo: document.getElementById('rp_to').value,
            evidenceRef: document.getElementById('rp_ev').value.trim()
          })
        });
        closeModal();
        ui.rules = null; ui.queue = null; ui.meta = null;
        showToast('New rule version proposed (Pending technical review).');
        renderMain();
      } catch (err) { showToast(err.message || 'Proposal failed.', true); }
    });
  }

  async function openClientComplianceProfile(clientId, initialTab) {
    await ensureMeta();
    const client = (state.db.clients || []).find(c => c.id === clientId);
    if (!client) { showToast('Client not found.', true); return; }
    ui.selectedClientId = clientId;
    ui.clientSubtab = initialTab || 'classification';
    ui.evalCache = null;
    ui.clientSuggestions = null;
    if (ui.clientSubtab === 'results') {
      await loadClientEvaluation(client);
    } else if (ui.clientSubtab === 'classification') {
      try { ui.clientSuggestions = await api(`/api/compliance/clients/${encodeURIComponent(clientId)}/suggestions`); } catch {}
    }
    renderClientComplianceModal(client);
  }

  async function loadClientEvaluation(client) {
    const qs = new URLSearchParams();
    if (ui.evalPeriod) qs.set('periodStart', ui.evalPeriod);
    if (ui.evalIncludeCandidates && isReviewer()) qs.set('includeCandidates', 'true');
    ui.evalCache = await api(`/api/compliance/clients/${encodeURIComponent(client.id)}/evaluate?${qs.toString()}`);
  }

  function renderFieldInput(def, val, lists) {
    const id = `cp_${def.fieldKey}`;
    if (def.fieldKey === 'client_id') return `<input type="text" id="${id}" data-cp-key="${esc(def.fieldKey)}" value="${esc(val)}" readonly style="background:#f3f4f6">`;
    if (def.dataType === 'Multi') {
      const listName = def.fieldKey === 'engagement' ? 'Engagement' : (def.fieldKey === 'secondary_activity' ? 'Industry' : def.listName);
      const opts = (lists && lists[listName]) ? lists[listName] : [];
      const selected = new Set(String(val || '').split('|').map(x => x.trim()).filter(Boolean));
      return `<div class="cp-multi" data-cp-multi="${esc(def.fieldKey)}" style="display:flex;flex-wrap:wrap;gap:6px;max-height:110px;overflow:auto;padding:6px;border:1px solid var(--border,#ddd);border-radius:6px">
        ${opts.map(o => `<label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap"><input type="checkbox" value="${esc(o)}"${selected.has(o) ? ' checked' : ''}>${esc(o)}</label>`).join('')}
      </div>`;
    }
    if (def.dataType === 'List' && def.listName && lists && lists[def.listName]) {
      return `<select id="${id}" data-cp-key="${esc(def.fieldKey)}"><option value="">— Unknown / Not Set —</option>${lists[def.listName].map(o => `<option value="${esc(o)}"${val === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    }
    if (def.dataType === 'Number') return `<input type="number" step="any" id="${id}" data-cp-key="${esc(def.fieldKey)}" value="${esc(val)}" placeholder="Leave blank if Unknown">`;
    if (def.dataType === 'Date') return `<input type="date" id="${id}" data-cp-key="${esc(def.fieldKey)}" value="${esc(String(val || '').slice(0, 10))}">`;
    return `<input type="text" id="${id}" data-cp-key="${esc(def.fieldKey)}" value="${esc(val)}" placeholder="Leave blank if Unknown">`;
  }

  function renderEvalList(items, isCandidateGroup) {
    if (!items.length) return `<div class="meta">None in this category.</div>`;
    return `<div class="scroll" style="max-height:38vh"><table class="tbl">
      <thead><tr><th>Rule / Version</th><th>Outcome</th><th>Source &amp; Review</th><th>Explanation Trace (Inputs &amp; Gates)</th></tr></thead>
      <tbody>${items.map(r => `<tr>
        <td style="min-width:170px">
          <b>${esc(r.ruleId)}</b> <span class="mono meta">v${esc(r.ruleVersion)}</span>
          <div>${esc(r.title)}</div>
          <div class="meta">${esc(r.layer)} · ${esc(r.regulationId)}</div>
          ${isCandidateGroup ? '<span class="pill warn">CANDIDATE (Pending Review)</span>' : '<span class="pill good">APPROVED</span>'}
        </td>
        <td>${outcomeBadge(r.outcome)}${r.missingFields && r.missingFields.length ? `<div class="meta" style="margin-top:4px">Missing: ${esc(r.missingFields.join(', '))}</div>` : ''}</td>
        <td class="meta" style="min-width:150px">
          <div>Source: <b>${esc(r.sourceId || '—')}</b></div>
          ${r.sourceUrl ? `<div><a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">Official Source</a></div>` : ''}
          ${r.reviewerId ? `<div>Reviewed: ${esc(r.reviewerId)} (${esc(r.reviewDate || '')})</div><div>Ref: ${esc(r.evidenceRef || '')}</div>` : '<div>Unreviewed candidate</div>'}
        </td>
        <td style="font-size:12px">
          <details>
            <summary style="cursor:pointer">Show ${(r.gatesTrace || []).length} gate(s) &amp; inputs</summary>
            <div style="margin-top:6px">
              ${(r.gatesTrace || []).map(g => `<div><span class="pill ${g.status === 'PASS' ? 'good' : g.status === 'FAIL' ? 'crit' : 'info'}">${esc(g.status)}</span> <b>${esc(g.gate)}:</b> <code>${esc(g.expr)}</code> (actual: <b>${esc(g.actual)}</b>)</div>`).join('')}
            </div>
          </details>
        </td>
      </tr>`).join('')}</tbody>
    </table></div>`;
  }

  function renderClientComplianceModal(client) {
    const defs = ui.meta.profileFieldDefinitions || [];
    const lists = ui.meta.complianceLists || {};
    const canReview = isReviewer();
    const unknowns = defs.filter(d => d.fieldKey !== 'evidence_reviewer' && !getFieldState(client, d).value);

    const rowsHtml = defs.filter(d => d.fieldKey !== 'evidence_reviewer').map(def => {
      const st = getFieldState(client, def);
      const isSelf = st.enteredBy && state.user && st.enteredBy === state.user.id;
      const provText = st.enteredByName ? `${esc(st.source || 'Manual')} · by ${esc(st.enteredByName)} (${esc((st.enteredAt || '').slice(0, 10))})` : (st.source ? esc(st.source) : 'Not recorded');
      const verifyBadge = st.verified ? `<span class="pill good">Verified</span>` : (st.value ? `<span class="pill warn">Unverified</span>` : `<span class="meta">Unknown</span>`);
      const verifyBtn = (canReview && st.value && !st.verified && !st.fromCrmFallback && def.fieldKey !== 'client_id')
        ? (isSelf ? `<span class="meta">Self-entry</span>` : `<button type="button" class="btn small good" data-act="aicomp-verify-field" data-arg="${esc(client.id)}:${esc(def.fieldKey)}">Verify</button>`)
        : '';
      return `<tr>
        <td><b>${esc(def.fieldLabel)}</b><div class="meta">${esc(def.importance || '')}${def.rulesUsage ? ` · ${esc(def.rulesUsage)}` : ''}</div></td>
        <td style="min-width:220px">${renderFieldInput(def, st.value, lists)}</td>
        <td style="font-size:12px"><div>${verifyBadge} ${verifyBtn}</div><div class="meta" style="margin-top:3px">${provText}</div></td>
      </tr>`;
    }).join('');

    let resultsHtml = '';
    if (ui.clientSubtab === 'results') {
      if (!ui.evalCache) {
        resultsHtml = `<div class="meta">Evaluating deterministic applicability rules...</div>`;
      } else {
        const ev = ui.evalCache, sm = ev.summary || {};
        resultsHtml = `
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
            <label style="font-size:13px">Reporting Period Start: <input type="date" id="evalPeriodInput" value="${esc(ui.evalPeriod || ev.periodStart || '')}"></label>
            ${canReview ? `<label style="font-size:13px"><input type="checkbox" id="evalCandChk"${ui.evalIncludeCandidates ? ' checked' : ''}> Show Pending Candidates (Reviewer View)</label>` : ''}
            <button type="button" class="btn small primary" data-act="aicomp-eval-refresh">Re-evaluate as at Period</button>
          </div>
          <div class="cols" style="margin-bottom:10px">
            <div class="tile good"><b>${sm.applicable || 0}</b><span>Applicable</span></div>
            <div class="tile warn"><b>${sm.conditional || 0}</b><span>Conditional</span></div>
            <div class="tile info"><b>${sm.unknown || 0}</b><span>Unknown (Missing Data)</span></div>
            <div class="tile"><b>${sm.notApplicable || 0}</b><span>Not Applicable</span></div>
            <div class="tile"><b>${sm.approvedTotal || 0}</b><span>Approved Rules</span></div>
          </div>
          <div class="dash-card">
            <h3>Approved Rules (${(ev.approvedResults || []).length})</h3>
            ${renderEvalList(ev.approvedResults || [], false)}
          </div>
          ${canReview && ui.evalIncludeCandidates ? `
          <div class="dash-card">
            <h3>Candidate Rules — Pending Technical Review (${(ev.candidateResults || []).length}) <span class="meta">(Not binding; create no tasks or deadlines)</span></h3>
            ${renderEvalList(ev.candidateResults || [], true)}
          </div>` : ''}
        `;
      }
    }

    showModal(`
      <div style="max-width:1020px;width:95vw">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px">
          <div>
            <h2 style="margin:0">Compliance Profile — ${esc(client.name)}</h2>
            <div class="meta">Immutable Client ID: <b>${esc(client.id)}</b> · Jurisdiction: <b>Pakistan</b> · Open Unknowns: <b>${unknowns.length}</b></div>
          </div>
          <button type="button" class="btn small" data-act="modal-close">Close</button>
        </div>

        <div class="filters" style="margin-bottom:12px">
          <button type="button" class="chip" data-act="aicomp-ctab" data-arg="classification" aria-pressed="${ui.clientSubtab === 'classification' ? 'true' : 'false'}">Classification (34 Fields)</button>
          <button type="button" class="chip" data-act="aicomp-ctab" data-arg="results" aria-pressed="${ui.clientSubtab === 'results' ? 'true' : 'false'}">Applicability Results</button>
          <button type="button" class="chip" data-act="aicomp-ctab" data-arg="unknowns" aria-pressed="${ui.clientSubtab === 'unknowns' ? 'true' : 'false'}">Open Unknowns (${unknowns.length})</button>
          <button type="button" class="chip" data-act="aicomp-ctab" data-arg="history" aria-pressed="${ui.clientSubtab === 'history' ? 'true' : 'false'}">Review History</button>
        </div>

        ${ui.clientSubtab === 'classification' ? `
          ${ui.clientSuggestions && (ui.clientSuggestions.suggestions || []).length ? `
          <div class="dash-card" style="margin-bottom:10px;padding:10px">
            <div style="font-weight:600;margin-bottom:4px">AI Classification Suggestions (Non-Binding — Zero Effect Until Accepted)</div>
            <div class="meta" style="margin-bottom:6px">${esc(ui.clientSuggestions.policyNotice || '')}</div>
            ${ui.clientSuggestions.suggestions.map(sg => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-top:1px solid var(--border,#eee)">
                <div><b>${esc(sg.fieldLabel)}:</b> <code>${esc(sg.suggestedValue)}</code> <span class="meta">(${esc(sg.evidence)})</span></div>
                <button type="button" class="btn small" data-act="aicomp-accept-sug" data-arg="${esc(client.id)}|${esc(sg.fieldKey)}|${esc(sg.suggestedValue)}|${esc(sg.evidence)}">Accept Suggestion</button>
              </div>`).join('')}
          </div>` : ''}
          <form id="aicompProfileForm">
            <div class="fld" style="margin-bottom:10px">
              <label>Evidence / Source Reference for this update</label>
              <input type="text" id="cp_source_note" placeholder="e.g. SECP Form A / Audited FS 2026 / Client Confirmation" required>
            </div>
            <div class="scroll" style="max-height:50vh"><table class="tbl">
              <thead><tr><th>Profile Field</th><th>Value (Controlled Vocabulary)</th><th>Provenance &amp; Verification</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table></div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;flex-wrap:wrap">
              <div class="meta">Missing fields stay blank (<code>Unknown</code>). Only another authorized reviewer may verify your entry.</div>
              <div style="display:flex;gap:8px"><button type="submit" class="btn primary">Save Classification</button><button type="button" class="btn" data-act="modal-close">Close</button></div>
            </div>
          </form>
        ` : ui.clientSubtab === 'results' ? resultsHtml
          : ui.clientSubtab === 'unknowns' ? `
            <div class="scroll" style="max-height:55vh"><table class="tbl"><thead><tr><th>Field</th><th>Importance</th><th>Rules Usage</th></tr></thead>
              <tbody>${unknowns.map(u => `<tr><td><b>${esc(u.fieldLabel)}</b></td><td>${esc(u.importance || '')}</td><td class="meta">${esc(u.rulesUsage || '')}</td></tr>`).join('')}</tbody>
            </table></div>`
          : `<div class="scroll" style="max-height:55vh"><table class="tbl"><thead><tr><th>Field</th><th>Value</th><th>Entered By</th><th>Verified By</th></tr></thead>
              <tbody>${Object.entries(client.complianceProfile || {}).map(([k, v]) => `<tr><td class="mono">${esc(k)}</td><td><b>${esc(v.value || '')}</b></td><td class="meta">${esc(v.enteredByName || '')} (${esc((v.enteredAt || '').slice(0, 10))}) · ${esc(v.source || '')}</td><td class="meta">${v.verified ? `${esc(v.verifiedByName || '')} (${esc((v.verifiedAt || '').slice(0, 10))})` : 'Pending verification'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No updates yet.</td></tr>'}</tbody>
            </table></div>`}
      </div>
    `);

    const form = document.getElementById('aicompProfileForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const sourceNote = (document.getElementById('cp_source_note').value || '').trim();
        if (!sourceNote) { showToast('Please enter a source/evidence reference.', true); return; }
        const updates = {};
        form.querySelectorAll('[data-cp-key]').forEach(el => { if (el.dataset.cpKey !== 'client_id') updates[el.dataset.cpKey] = el.value; });
        form.querySelectorAll('[data-cp-multi]').forEach(box => {
          updates[box.dataset.cpMulti] = Array.from(box.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value).join('|');
        });
        try {
          await api(`/api/compliance/clients/${encodeURIComponent(client.id)}/profile`, { method: 'POST', body: JSON.stringify({ source: sourceNote, fields: updates }) });
          await loadDb();
          ui.gapReport = null; ui.queue = null; ui.evalCache = null;
          showToast('Classification saved with provenance.');
          const updated = (state.db.clients || []).find(x => x.id === client.id);
          if (updated) renderClientComplianceModal(updated);
          if (state.ui.tab === 'aicomp') renderMain();
        } catch (err) { showToast(err.message || 'Save failed.', true); }
      });
    }
  }

  async function verifyField(arg) {
    const [clientId, fieldKey] = String(arg).split(':');
    try {
      await api(`/api/compliance/clients/${encodeURIComponent(clientId)}/verify`, { method: 'POST', body: JSON.stringify({ fieldKey }) });
      await loadDb();
      ui.gapReport = null; ui.queue = null;
      showToast(`Verified ${fieldKey}.`);
      const updated = (state.db.clients || []).find(x => x.id === clientId);
      if (updated && ui.selectedClientId === clientId && !document.getElementById('modal').hidden) renderClientComplianceModal(updated);
      if (state.ui.tab === 'aicomp') renderMain();
    } catch (err) { showToast(err.message || 'Verification failed.', true); }
  }

  async function submitRuleDecision(arg) {
    const idx = String(arg).lastIndexOf(':');
    const ruleId = String(arg).slice(0, idx);
    const decision = String(arg).slice(idx + 1);
    const evidenceRef = (document.getElementById('rr_evidence').value || '').trim();
    const reviewNote = (document.getElementById('rr_note').value || '').trim();
    if (decision === 'Approved' && !evidenceRef) { showToast('Evidence reference is mandatory to approve a rule.', true); return; }
    try {
      await api(`/api/compliance/rules/${encodeURIComponent(ruleId)}/review`, { method: 'POST', body: JSON.stringify({ decision, evidenceRef, reviewNote }) });
      closeModal();
      ui.rules = null; ui.queue = null; ui.evalCache = null;
      showToast(`Rule ${decision}.`);
      renderMain();
    } catch (err) { showToast(err.message || 'Review failed.', true); }
  }

  async function exportGapExcel() {
    const r = await ensureGapReport();
    exportExcelWorkbook(`TFCO_Client_Data_Gap_Report_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: 'Summary', rows: Object.entries(r.summary || {}).map(([Metric, Count]) => ({ Metric, Count })) },
      { name: 'Missing Fields', rows: (r.clientGaps || []).map(g => ({ 'Client ID': g.clientId, 'Client Name': g.clientName, 'Status': g.clientStatus, 'Completeness %': g.completenessPct, 'Missing Fields': (g.missingFields || []).join(', ') })) },
      { name: 'Conflicts', rows: (r.conflicts || []).map(c => ({ 'Client ID': c.clientId, 'Client Name': c.clientName, 'Type': c.type, 'Detail': c.detail })) },
      { name: 'Duplicates', rows: (r.possibleDuplicates || []).map(d => ({ 'Normalized Name': d.normalizedName, 'Count': d.count, 'Clients': (d.clients || []).map(x => `${x.name} [${x.id}]`).join('; ') })) }
    ]);
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'aicomp-tab') { ui.subtab = arg; renderMain(); }
    else if (act === 'aicomp-status') { ui.statusFilter = arg; ui.search = ''; renderClientDirectory(); }
    else if (act === 'aicomp-rstatus') { ui.ruleFilterStatus = arg; renderRuleLibrary(); }
    else if (act === 'aicomp-rlayer') { ui.ruleFilterLayer = arg; renderRuleLibrary(); }
    else if (act === 'aicomp-client-open') { openClientComplianceProfile(arg, 'classification'); }
    else if (act === 'aicomp-client-eval') { openClientComplianceProfile(arg, 'results'); }
    else if (act === 'aicomp-ctab') {
      ui.clientSubtab = arg;
      const c = (state.db.clients || []).find(x => x.id === ui.selectedClientId);
      if (c) {
        if (arg === 'results' && !ui.evalCache) await loadClientEvaluation(c);
        renderClientComplianceModal(c);
      }
    }
    else if (act === 'aicomp-eval-refresh') {
      const pEl = document.getElementById('evalPeriodInput');
      const cEl = document.getElementById('evalCandChk');
      ui.evalPeriod = pEl ? pEl.value : '';
      ui.evalIncludeCandidates = cEl ? cEl.checked : false;
      const c = (state.db.clients || []).find(x => x.id === ui.selectedClientId);
      if (c) { await loadClientEvaluation(c); renderClientComplianceModal(c); }
    }
    else if (act === 'aicomp-verify-field') { verifyField(arg); }
    else if (act === 'aicomp-rule-review-modal') { await ensureRules(); openRuleReviewModal(arg); }
    else if (act === 'aicomp-rule-submit-decision') { submitRuleDecision(arg); }
    else if (act === 'aicomp-rule-propose-modal') { await ensureRules(); openRuleProposeModal(arg); }
    else if (act === 'aicomp-tests-rerun') { ui.testSuite = null; renderTestHarness(); }
    else if (act === 'aicomp-src-check') {
      try {
        const res = await api(`/api/compliance/sources/${encodeURIComponent(arg)}/check`, { method: 'POST' });
        ui.sourcesData = null;
        showToast(`${arg}: ${res.status}`);
        renderSourceMonitor();
      } catch (err) { showToast(err.message || 'Source check failed.', true); }
    }
    else if (act === 'aicomp-chg-propose-modal') { openChangeProposeModal(arg); }
    else if (act === 'aicomp-chg-review') {
      const idx = arg.lastIndexOf(':');
      const pid = arg.slice(0, idx), dec = arg.slice(idx + 1);
      try {
        await api(`/api/compliance/changes/${encodeURIComponent(pid)}/review`, { method: 'POST', body: JSON.stringify({ decision: dec }) });
        ui.queue = null; ui.sourcesData = null;
        showToast(`Change proposal ${pid} ${dec}.`);
        renderMain();
      } catch (err) { showToast(err.message || 'Review failed.', true); }
    }
    else if (act === 'aicomp-accept-sug') {
      const [cid, fk, val, evText] = arg.split('|');
      try {
        const fields = {}; fields[fk] = val;
        await api(`/api/compliance/clients/${encodeURIComponent(cid)}/profile`, { method: 'POST', body: JSON.stringify({ source: `Accepted AI Suggestion: ${evText}`, fields }) });
        await loadDb();
        ui.gapReport = null; ui.queue = null;
        showToast(`Accepted ${fk} = ${val} (marked Unverified pending reviewer check).`);
        openClientComplianceProfile(cid, 'classification');
      } catch (err) { showToast(err.message || 'Accept failed.', true); }
    }
    else if (act === 'aicomp-gap-xlsx') { exportGapExcel(); }
  });

  function renderTab(tab) { if (tab === 'aicomp') renderMain(); }
  return { renderTab, openClientComplianceProfile };
})();
