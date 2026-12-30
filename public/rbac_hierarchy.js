/* TANVEER FAISAL & CO. — CENTRALIZED ROLES, HIERARCHY & THREE-STATE ACCESS CONTROL UI
 * Mounted under: Users & Logs -> Roles & Hierarchy / Access Control / Bulk Permissions / Permission History / Public Holidays
 * Visual States:
 *   - Checked (☑): Configurable granted
 *   - Unchecked (☐): Configurable restricted
 *   - Mandatory (☑ 🔒 Mandatory Access): Locked enabled (e.g., 8 Basic Attendance items)
 *   - Prohibited (☐ 🔒 Prohibited Access): Locked disabled (e.g., HR/Accounts Compliances, ACAT HR Admin, Non-HR Public Holidays)
 */
window.TFCO_RBAC = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api } = T;

  const ui = {
    subTab: 'loginmgmt', // 'loginmgmt' | 'hierarchy' | 'checklist' | 'bulk' | 'history' | 'authhist' | 'holidays' | 'accounts'
    catData: null,
    selectedUserId: '',
    userSearch: '',
    effData: null,
    draftChanges: {}, // key -> boolean (pending edits before Confirm Summary)
    expandedTabs: { dash:true, clients:true, compliances:true, staffhr:true, finance:true, users:true },
    bulkSelectedIds: new Set(),
    histEmpFilter: ''
  };

  function toArr(v) { return Array.isArray(v) ? v : (v ? [v] : []); }

  function ensureNavBar() {
    const sec = document.getElementById('v-users');
    if (!sec) return;
    let bar = document.getElementById('rbacSubNavBar');
    let host = document.getElementById('rbacSubHost');
    const origPanel = sec.querySelector(':scope > .panel:not(#rbacSubHost)');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rbacSubNavBar';
      bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;padding:10px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:12px;align-items:center';
      sec.insertBefore(bar, sec.firstChild);
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'rbacSubHost';
      host.className = 'panel';
      host.hidden = true;
      sec.appendChild(host);
    }

    const isAdmin = state.user && state.user.role === 'Administrator';
    if (!isAdmin) { bar.hidden = true; host.hidden = true; if (origPanel) origPanel.hidden = false; return; }
    bar.hidden = false;

    const tabs = [
      { id:'loginmgmt', label:'User Login & Password Management' },
      { id:'hierarchy', label:'Roles & Hierarchy' },
      { id:'checklist', label:'Access Control Checklist' },
      { id:'bulk',      label:'Bulk Permissions' },
      { id:'history',   label:'Permission History' },
      { id:'authhist',  label:'Authentication History' },
      { id:'holidays',  label:'Public Holidays' },
      { id:'accounts',  label:'Legacy Accounts & Audit Logs' }
    ];
    bar.innerHTML = `<span style="font-weight:700;font-size:12px;color:#0f2942;margin-right:6px">Users &amp; Logs:</span>` +
      tabs.map(t => `<button type="button" class="btn small ${ui.subTab === t.id ? 'primary' : ''}" data-rbtab="${t.id}">${esc(t.label)}</button>`).join('');

    if (origPanel) origPanel.hidden = (ui.subTab !== 'accounts');
    host.hidden = (ui.subTab === 'accounts');
  }

  async function loadCatalog(force) {
    if (ui.catData && !force) return ui.catData;
    const d = await api('/api/rbac/catalog');
    d.catalog = toArr(d.catalog);
    d.users = toArr(d.users);
    d.classifications = toArr(d.classifications);
    d.hierarchyLevels = toArr(d.hierarchyLevels);
    d.departments = toArr(d.departments);
    ui.catData = d;
    if (!ui.selectedUserId && d.users.length) ui.selectedUserId = d.users[0].id;
    return d;
  }

  async function renderActiveSubTab() {
    ensureNavBar();
    if (ui.subTab === 'accounts') return;
    const host = document.getElementById('rbacSubHost');
    if (!host) return;
    host.innerHTML = `<div class="body"><div class="meta">Loading...</div></div>`;
    try {
      if (ui.subTab === 'loginmgmt' && window.TFCO_AUTH_MGMT) { await window.TFCO_AUTH_MGMT.renderLoginMgmtTab(host); return; }
      if (ui.subTab === 'authhist' && window.TFCO_AUTH_MGMT) { await window.TFCO_AUTH_MGMT.renderAuthHistoryTab(host); return; }
      await loadCatalog(false);
      if (ui.subTab === 'hierarchy') renderHierarchyTab(host);
      else if (ui.subTab === 'checklist') await renderChecklistTab(host);
      else if (ui.subTab === 'bulk') renderBulkTab(host);
      else if (ui.subTab === 'history') await renderHistoryTab(host);
      else if (ui.subTab === 'holidays') await renderHolidaysTab(host);
    } catch (err) {
      host.innerHTML = `<div class="body"><div class="banner err">${esc(err.message || 'Failed to load RBAC module.')}</div></div>`;
    }
  }

  // =========================================================================
  // 1. ROLES & HIERARCHY TAB
  // =========================================================================
  function renderHierarchyTab(host) {
    const d = ui.catData;
    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Roles &amp; Professional Hierarchy</h2>
          <div class="sub">Standardized Staff ID Classifications (P, D, ACAT, T, E) · Professional Hierarchy: <b>Associate → Senior Associate → Supervisor → Manager (Vacant) → Director / Partner</b></div>
        </div>
        <button type="button" class="btn small" id="rbRefreshCatBtn">Refresh</button>
      </div>
      <div class="body">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          ${d.classifications.map(c => `<span class="pill"><b>${esc(c.prefix)}</b> = ${esc(c.label)}</span>`).join('')}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr>
            <th>Staff ID &amp; Classification</th><th>Employee Name</th><th>Designation &amp; Dept</th><th>Reporting Supervisor</th><th>CRM Role Template</th><th>Approval Authority</th><th>Action</th>
          </tr></thead>
          <tbody>${d.users.map(u => `<tr>
            <td><span class="mono"><b>${esc(u.staffId)}</b></span><div class="meta">${esc(u.staffPrefix)} · ${esc(u.staffClassification)}</div></td>
            <td><b>${esc(u.fullName)}</b><div class="meta">${esc(u.username)} ${u.active ? '' : '<span class="pill err">Inactive</span>'}</div></td>
            <td><b>${esc(u.designation)}</b><div class="meta">${esc(u.department || '—')}</div></td>
            <td>${esc(u.reportingSupervisor || '—')}</td>
            <td><span class="pill blue">${esc(u.roleTemplate)}</span><div class="meta">Base: ${esc(u.role)}</div></td>
            <td class="meta">${toArr(u.approvalAuthority).length ? toArr(u.approvalAuthority).map(a => `<div>• ${esc(a)}</div>`).join('') : 'None'}</td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small" data-rbact="edit-hier" data-arg="${esc(u.id)}">Edit Hierarchy</button>
              <button type="button" class="btn small primary" data-rbact="open-chk" data-arg="${esc(u.id)}">Permissions</button>
            </td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
    document.getElementById('rbRefreshCatBtn').addEventListener('click', async () => { await loadCatalog(true); renderActiveSubTab(); });
  }

  function openEditHierarchyModal(uid) {
    const d = ui.catData;
    const u = d.users.find(x => x.id === uid);
    if (!u) return;
    const tplNames = Object.keys(d.roleTemplates || {});
    showModal(`
      <div style="max-width:560px;width:92vw">
        <h2 style="margin-top:0">Edit Hierarchy &amp; Role Template</h2>
        <div class="meta" style="margin-bottom:10px"><b>${esc(u.fullName)}</b> (${esc(u.staffId)} — ${esc(u.staffClassification)}). Staff ID is permanent and preserved.</div>
        <form id="rbHierForm">
          <div class="grid">
            <div class="fld"><label>Professional Designation</label>
              <select id="rbh_desig">${d.hierarchyLevels.map(l => `<option value="${esc(l)}"${u.designation === l ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
            </div>
            <div class="fld"><label>Department</label>
              <select id="rbh_dept">${d.departments.map(dep => `<option value="${esc(dep)}"${u.department === dep ? ' selected' : ''}>${esc(dep)}</option>`).join('')}</select>
            </div>
            <div class="fld"><label>Reporting Supervisor</label>
              <select id="rbh_sup">
                <option value="">— Managing Partner / Board —</option>
                ${d.users.filter(x => x.id !== u.id).map(x => `<option value="${esc(x.id)}"${u.reportingSupervisorId === x.id ? ' selected' : ''}>${esc(x.fullName)} (${esc(x.designation)})</option>`).join('')}
              </select>
            </div>
            <div class="fld"><label>CRM Role Template</label>
              <select id="rbh_tpl">${tplNames.map(t => `<option value="${esc(t)}"${u.roleTemplate === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12px">
            <input type="checkbox" id="rbh_reset"> Reset existing custom permission overrides to the selected template's defaults
          </label>
          <div class="fld" style="margin-top:8px"><label>Reason for Change (Audit Trail)</label><input type="text" id="rbh_reason" required placeholder="e.g., Annual designation review / reporting line update"></div>
          <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
            <button type="button" class="btn" onclick="window.TFCO.closeModal()">Cancel</button>
            <button type="submit" class="btn primary">Save Hierarchy</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('rbHierForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/rbac/users/${encodeURIComponent(u.id)}/profile`, {
          method: 'POST',
          body: JSON.stringify({
            designation: document.getElementById('rbh_desig').value,
            department: document.getElementById('rbh_dept').value,
            reportingSupervisorId: document.getElementById('rbh_sup').value,
            roleTemplate: document.getElementById('rbh_tpl').value,
            resetOverrides: document.getElementById('rbh_reset').checked,
            reason: document.getElementById('rbh_reason').value.trim()
          })
        });
        closeModal();
        showToast(`Hierarchy updated for ${u.fullName}.`);
        await loadCatalog(true);
        renderActiveSubTab();
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });
  }

  // =========================================================================
  // 2. THREE-STATE ACCESS CONTROL CHECKLIST TAB (MAIN TAB -> SUBMENU -> FUNCTION)
  // =========================================================================
  const SENSITIVE_ACTIONS = new Set(['approve', 'administer', 'delete', 'export']);

  function getEffVal(key) {
    const p = (ui.effData && ui.effData.permissions && ui.effData.permissions[key]) || { granted:false, state:'unchecked', locked:false };
    if (p.locked) return !!p.granted;
    return (key in ui.draftChanges) ? !!ui.draftChanges[key] : !!p.granted;
  }

  function setDraftVal(key, val) {
    const p = (ui.effData && ui.effData.permissions && ui.effData.permissions[key]) || null;
    if (!p || p.locked) return false;
    if (!!val === !!p.granted) { delete ui.draftChanges[key]; }
    else { ui.draftChanges[key] = !!val; }
    return true;
  }

  function calcSubmenuState(sm) {
    const acts = toArr(sm.actions);
    let confTotal = 0, confOn = 0, mandCount = 0, prohCount = 0;
    for (const act of acts) {
      const k = `${sm.id}:${act}`;
      const p = (ui.effData.permissions && ui.effData.permissions[k]) || { granted:false, state:'unchecked', locked:false };
      if (p.locked && p.state === 'mandatory') { mandCount++; continue; }
      if (p.locked && p.state === 'prohibited') { prohCount++; continue; }
      confTotal++;
      if (getEffVal(k)) confOn++;
    }
    const anyOn = (confOn > 0 || mandCount > 0);
    if (confTotal === 0 && mandCount > 0) return { state:'mandatory', checked:true, indeterminate:false, anyOn:true, eligible:true, confTotal, confOn, mandCount, prohCount };
    if (confTotal === 0 && prohCount > 0) return { state:'prohibited', checked:false, indeterminate:false, anyOn:false, eligible:false, confTotal, confOn, mandCount, prohCount };
    if (confOn === confTotal && confTotal > 0) return { state:'checked', checked:true, indeterminate:false, anyOn:true, eligible:true, confTotal, confOn, mandCount, prohCount };
    if (confOn === 0 && mandCount === 0) return { state:'unchecked', checked:false, indeterminate:false, anyOn:false, eligible:true, confTotal, confOn, mandCount, prohCount };
    return { state:'partial', checked:false, indeterminate:true, anyOn, eligible:true, confTotal, confOn, mandCount, prohCount };
  }

  function calcTabState(tab) {
    const subs = toArr(tab.submenus);
    let confTotal = 0, confOn = 0, mandCount = 0, prohCount = 0;
    let eligibleSubs = 0, enabledSubs = 0;
    for (const sm of subs) {
      const ss = calcSubmenuState(sm);
      confTotal += ss.confTotal; confOn += ss.confOn;
      mandCount += ss.mandCount; prohCount += ss.prohCount;
      if (ss.eligible) eligibleSubs++;
      if (ss.anyOn) enabledSubs++;
    }
    if (confTotal === 0 && mandCount > 0) return { state:'mandatory', checked:true, indeterminate:false, eligibleSubs, enabledSubs, confTotal, confOn, mandCount, prohCount };
    if (confTotal === 0 && prohCount > 0) return { state:'prohibited', checked:false, indeterminate:false, eligibleSubs, enabledSubs, confTotal, confOn, mandCount, prohCount };
    if (confOn === confTotal && confTotal > 0) return { state:'checked', checked:true, indeterminate:false, eligibleSubs, enabledSubs, confTotal, confOn, mandCount, prohCount };
    if (confOn === 0 && mandCount === 0) return { state:'unchecked', checked:false, indeterminate:false, eligibleSubs, enabledSubs, confTotal, confOn, mandCount, prohCount };
    return { state:'partial', checked:false, indeterminate:true, eligibleSubs, enabledSubs, confTotal, confOn, mandCount, prohCount };
  }

  function previewTabToggle(tab, wantEnable) {
    const subs = toArr(tab.submenus);
    const affectedSubs = [];
    let affectedPerms = 0, mandPreserved = 0, prohUnaffected = 0, sensitiveSkipped = 0;
    const keysToChange = [];
    for (const sm of subs) {
      let smChanged = false;
      for (const act of toArr(sm.actions)) {
        const k = `${sm.id}:${act}`;
        const p = (ui.effData.permissions && ui.effData.permissions[k]) || { granted:false, state:'unchecked', locked:false };
        if (p.locked && p.state === 'mandatory') { mandPreserved++; continue; }
        if (p.locked && p.state === 'prohibited') { prohUnaffected++; continue; }
        if (wantEnable && SENSITIVE_ACTIONS.has(act)) { sensitiveSkipped++; continue; }
        const cur = getEffVal(k);
        if (cur !== wantEnable) { keysToChange.push(k); affectedPerms++; smChanged = true; }
      }
      if (smChanged) affectedSubs.push(sm.name);
    }
    return { affectedSubs, affectedPerms, mandPreserved, prohUnaffected, sensitiveSkipped, keysToChange };
  }

  function confirmParentTabToggle(tabId, wantEnable) {
    const tab = ui.catData.catalog.find(t => t.tabId === tabId);
    if (!tab) return;
    const plan = previewTabToggle(tab, wantEnable);
    if (plan.affectedPerms === 0) {
      showToast(wantEnable ? `All configurable non-sensitive permissions under ${tab.tabName} are already enabled.` : `All configurable permissions under ${tab.tabName} are already disabled.`);
      drawChecklistUI(document.getElementById('rbacSubHost'));
      return;
    }
    const isStaffHrDisable = (!wantEnable && tab.tabId === 'staffhr' && plan.mandPreserved > 0);
    showModal(`
      <div style="max-width:560px;width:92vw">
        <h2 style="margin-top:0">${wantEnable ? 'Enable' : 'Disable'} ${esc(tab.tabName)} Access?</h2>
        <p class="meta" style="margin:0 0 10px">This action will ${wantEnable ? 'enable' : 'disable'} <b>${plan.affectedPerms}</b> configurable permission(s) across <b>${plan.affectedSubs.length}</b> submenu(s):</p>
        <ul style="margin:0 0 10px;padding-left:20px;font-size:13px">${plan.affectedSubs.map(s => `<li><b>${esc(s)}</b></li>`).join('')}</ul>
        ${isStaffHrDisable ? `<div class="banner warn" style="margin-bottom:8px;font-size:12px"><b>Mandatory Attendance Exception:</b> Advanced Staff &amp; HR access has been disabled. Mandatory employee attendance functions remain available.</div>` : ''}
        ${plan.mandPreserved > 0 ? `<div class="meta">🔒 Mandatory permissions preserved: <b>${plan.mandPreserved}</b></div>` : ''}
        ${plan.prohUnaffected > 0 ? `<div class="meta">🔒 Prohibited permissions unaffected: <b>${plan.prohUnaffected}</b></div>` : ''}
        ${wantEnable && plan.sensitiveSkipped > 0 ? `<div class="meta">ℹ Sensitive actions (Approve / Delete / Export / Administer) are not auto-granted (${plan.sensitiveSkipped} skipped — grant individually if authorized).</div>` : ''}
        <div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn" id="rbTabCancelBtn">Cancel</button>
          <button type="button" class="btn primary" id="rbTabConfirmBtn">Confirm</button>
        </div>
      </div>
    `);
    document.getElementById('rbTabCancelBtn').addEventListener('click', () => { closeModal(); drawChecklistUI(document.getElementById('rbacSubHost')); });
    document.getElementById('rbTabConfirmBtn').addEventListener('click', () => {
      plan.keysToChange.forEach(k => setDraftVal(k, wantEnable));
      closeModal();
      if (isStaffHrDisable) showToast('Advanced Staff & HR access has been disabled. Mandatory employee attendance functions remain available.');
      else showToast(`Staged ${wantEnable ? 'enable' : 'disable'} for ${tab.tabName} (${plan.affectedPerms} permissions). Click Review & Save Changes to apply.`);
      drawChecklistUI(document.getElementById('rbacSubHost'));
    });
  }

  async function renderChecklistTab(host) {
    const d = ui.catData;
    if (!ui.selectedUserId && d.users.length) ui.selectedUserId = d.users[0].id;
    ui.effData = await api(`/api/rbac/users/${encodeURIComponent(ui.selectedUserId)}/effective`);
    ui.draftChanges = {};
    drawChecklistUI(host);
  }

  function drawChecklistUI(host) {
    const d = ui.catData;
    const eff = ui.effData;
    const filteredUsers = d.users.filter(u => {
      if (!ui.userSearch.trim()) return true;
      const q = ui.userSearch.trim().toLowerCase();
      return (u.fullName || '').toLowerCase().includes(q) || (u.staffId || '').toLowerCase().includes(q) || (u.department || '').toLowerCase().includes(q);
    });
    const allActions = ['view','create','edit','delete','approve','export','administer'];
    const pendingCount = Object.keys(ui.draftChanges).length;
    const tabStates = {};
    const subStates = {};
    d.catalog.forEach(tab => {
      tabStates[tab.tabId] = calcTabState(tab);
      toArr(tab.submenus).forEach(sm => { subStates[sm.id] = calcSubmenuState(sm); });
    });

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Hierarchical Access Control Checklist (Main Tab → Submenu → Function)</h2>
          <div class="sub">
            <span class="pill good">☑ Checked = Enabled</span>
            <span class="pill">☐ Unchecked = Disabled</span>
            <span class="pill warn">◩ Partial = Some Submenus</span>
            <span class="pill blue">☑ 🔒 Mandatory</span>
            <span class="pill err">☐ 🔒 Prohibited</span>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small" id="rbPreviewBtn">Preview User Access</button>
          ${pendingCount > 0 ? `<button type="button" class="btn small" id="rbCancelDraftBtn">Cancel</button>` : ''}
          <button type="button" class="btn small primary" id="rbSaveChkBtn" ${pendingCount === 0 ? 'disabled' : ''}>Save Changes (${pendingCount})</button>
        </div>
      </div>
      <div class="body">
        <div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;margin-bottom:10px;padding:12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc">
          <div>
            <div class="fld"><label>Search Employee</label><input type="text" id="rbUserSearch" value="${esc(ui.userSearch)}" placeholder="Name, Staff ID, Dept..."></div>
            <div class="fld" style="margin-top:6px"><label>Select Employee (${filteredUsers.length})</label>
              <select id="rbUserSel">${filteredUsers.map(u => `<option value="${esc(u.id)}"${u.id === ui.selectedUserId ? ' selected' : ''}>${esc(u.staffId)} — ${esc(u.fullName)} (${esc(u.roleTemplate)})</option>`).join('')}</select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:12px">
            <div><span class="meta">Employee ID:</span><br><b class="mono">${esc(eff.staffId)}</b></div>
            <div><span class="meta">Staff Classification:</span><br><b>${esc(eff.staffPrefix)} — ${esc(eff.staffClassification)}</b></div>
            <div><span class="meta">Professional Designation:</span><br><b>${esc(eff.designation)}</b></div>
            <div><span class="meta">Department:</span><br><b>${esc(eff.department || '—')}</b></div>
            <div><span class="meta">Reporting Supervisor:</span><br><b>${esc(eff.reportingSupervisor)}</b></div>
            <div><span class="meta">Assigned CRM Role:</span><br><span class="pill blue">${esc(eff.roleTemplate)}</span></div>
          </div>
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <button type="button" class="btn small" id="rbExpandAllBtn">Expand All</button>
          <button type="button" class="btn small" id="rbCollapseAllBtn">Collapse All</button>
          <button type="button" class="btn small" id="rbEnableAllBtn">Enable All Configurable Access</button>
          <button type="button" class="btn small" id="rbDisableAllBtn">Disable All Configurable Access</button>
          <button type="button" class="btn small" id="rbResetRoleBtn">Reset to Role Defaults</button>
        </div>

        <div class="scroll"><table class="tbl">
          <thead><tr>
            <th style="min-width:300px">13 Main CRM Tabs → Submenus → Functions</th>
            ${allActions.map(a => `<th style="text-align:center;text-transform:capitalize">${a}</th>`).join('')}
          </tr></thead>
          <tbody>
            ${d.catalog.map(tab => {
              const isExp = !!ui.expandedTabs[tab.tabId];
              const subs = toArr(tab.submenus);
              const ts = tabStates[tab.tabId];
              const tabBadge = ts.state === 'prohibited'
                ? `<span class="pill err" style="font-size:10px">🔒 Prohibited Access</span>`
                : ts.state === 'mandatory'
                  ? `<span class="pill blue" style="font-size:10px">🔒 Mandatory Access</span>`
                  : `<span class="meta">(${ts.enabledSubs} of ${ts.eligibleSubs} submenus enabled${ts.state === 'partial' ? ' · Partial' : ''})</span>`;
              return `
                <tr style="background:${ts.state === 'prohibited' ? '#fef2f2' : '#e2e8f0'}">
                  <td colspan="8">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <input type="checkbox" data-rbtabchk="${esc(tab.tabId)}" ${ts.checked ? 'checked' : ''} ${(ts.state === 'prohibited' || ts.state === 'mandatory') ? 'disabled' : ''} style="width:17px;height:17px;cursor:${(ts.state === 'prohibited' || ts.state === 'mandatory') ? 'not-allowed' : 'pointer'}" title="${ts.state === 'prohibited' ? 'Prohibited Access for this role' : 'Toggle all configurable access under ' + esc(tab.tabName)}">
                      <span style="cursor:pointer;font-weight:700;flex:1" data-rbact="toggle-tab" data-arg="${esc(tab.tabId)}">${isExp ? '▾' : '▸'} ${tab.tabNum}. ${esc(tab.tabName)} ${tabBadge}</span>
                    </div>
                  </td>
                </tr>
                ${isExp ? subs.map(sm => {
                  const acts = toArr(sm.actions);
                  const ss = subStates[sm.id];
                  return `<tr>
                    <td style="padding-left:22px">
                      <label style="display:inline-flex;align-items:center;gap:7px;cursor:${(ss.state === 'prohibited' || ss.state === 'mandatory') ? 'not-allowed' : 'pointer'}">
                        <input type="checkbox" data-rbsubchk="${esc(sm.id)}" ${ss.checked ? 'checked' : ''} ${(ss.state === 'prohibited' || ss.state === 'mandatory') ? 'disabled' : ''} style="width:15px;height:15px">
                        <span><b>${esc(sm.name)}</b> ${ss.state === 'mandatory' ? '<span style="font-size:10px;color:#1d4ed8">🔒 Mandatory</span>' : (ss.state === 'prohibited' ? '<span style="font-size:10px;color:#b91c1c">🔒 Prohibited</span>' : '')}</span>
                      </label>
                    </td>
                    ${allActions.map(act => {
                      if (!acts.includes(act)) return `<td style="text-align:center;color:#94a3b8;font-size:11px">N/A</td>`;
                      const key = `${sm.id}:${act}`;
                      const p = eff.permissions[key] || { granted:false, state:'unchecked', locked:false, reason:'' };
                      const effVal = getEffVal(key);
                      const isDirty = (key in ui.draftChanges) && (ui.draftChanges[key] !== p.granted);
                      if (p.locked && p.state === 'mandatory') {
                        return `<td style="text-align:center;background:#eff6ff" title="${esc(p.reason)}">
                          <label style="cursor:not-allowed;display:inline-flex;flex-direction:column;align-items:center;gap:1px">
                            <input type="checkbox" checked disabled>
                            <span style="font-size:9px;font-weight:700;color:#1d4ed8">🔒 Mandatory</span>
                          </label>
                        </td>`;
                      }
                      if (p.locked && p.state === 'prohibited') {
                        return `<td style="text-align:center;background:#fef2f2" title="${esc(p.reason)}">
                          <label style="cursor:not-allowed;display:inline-flex;flex-direction:column;align-items:center;gap:1px">
                            <input type="checkbox" disabled>
                            <span style="font-size:9px;font-weight:700;color:#b91c1c">🔒 Prohibited</span>
                          </label>
                        </td>`;
                      }
                      return `<td style="text-align:center;${isDirty ? 'background:#fef9c3;' : ''}" title="${esc(p.source + ': ' + p.reason)}">
                        <input type="checkbox" data-rbchk="${esc(key)}" ${effVal ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer">
                      </td>`;
                    }).join('')}
                  </tr>`;
                }).join('') : ''}
              `;
            }).join('')}
          </tbody>
        </table></div>
      </div>
    `;

    // Set true HTML indeterminate state on partially checked Main Tabs & Submenus!
    host.querySelectorAll('input[data-rbtabchk]').forEach(cb => {
      const tid = cb.getAttribute('data-rbtabchk');
      if (tabStates[tid] && tabStates[tid].indeterminate) cb.indeterminate = true;
      cb.addEventListener('change', () => confirmParentTabToggle(tid, cb.checked));
    });
    host.querySelectorAll('input[data-rbsubchk]').forEach(cb => {
      const sid = cb.getAttribute('data-rbsubchk');
      if (subStates[sid] && subStates[sid].indeterminate) cb.indeterminate = true;
      cb.addEventListener('change', () => {
        let smObj = null;
        d.catalog.forEach(t => toArr(t.submenus).forEach(s => { if (s.id === sid) smObj = s; }));
        if (!smObj) return;
        toArr(smObj.actions).forEach(act => {
          if (cb.checked && SENSITIVE_ACTIONS.has(act)) return;
          setDraftVal(`${smObj.id}:${act}`, cb.checked);
        });
        drawChecklistUI(host);
      });
    });

    const sEl = document.getElementById('rbUserSearch');
    if (sEl) sEl.addEventListener('input', (e) => { ui.userSearch = e.target.value; drawChecklistUI(host); const n = document.getElementById('rbUserSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    const uSel = document.getElementById('rbUserSel');
    if (uSel) uSel.addEventListener('change', async (e) => { ui.selectedUserId = e.target.value; await renderChecklistTab(host); });
    document.getElementById('rbPreviewBtn').addEventListener('click', openPreviewModal);
    document.getElementById('rbSaveChkBtn').addEventListener('click', openChangeSummaryModal);
    const canBtn = document.getElementById('rbCancelDraftBtn');
    if (canBtn) canBtn.addEventListener('click', () => { ui.draftChanges = {}; drawChecklistUI(host); showToast('Discarded unsaved checklist changes.'); });

    document.getElementById('rbExpandAllBtn').addEventListener('click', () => { d.catalog.forEach(t => { ui.expandedTabs[t.tabId] = true; }); drawChecklistUI(host); });
    document.getElementById('rbCollapseAllBtn').addEventListener('click', () => { ui.expandedTabs = {}; drawChecklistUI(host); });
    document.getElementById('rbEnableAllBtn').addEventListener('click', () => {
      if (!confirm(`Enable all configurable non-sensitive permissions for ${eff.fullName}? Prohibited & sensitive approval/admin actions will remain protected.`)) return;
      d.catalog.forEach(t => toArr(t.submenus).forEach(sm => toArr(sm.actions).forEach(act => {
        if (!SENSITIVE_ACTIONS.has(act)) setDraftVal(`${sm.id}:${act}`, true);
      })));
      drawChecklistUI(host);
      showToast('Staged Enable All Configurable Access. Click Save Changes to apply.');
    });
    document.getElementById('rbDisableAllBtn').addEventListener('click', () => {
      if (!confirm(`Disable all configurable permissions for ${eff.fullName}? Mandatory basic attendance functions will remain available.`)) return;
      d.catalog.forEach(t => toArr(t.submenus).forEach(sm => toArr(sm.actions).forEach(act => setDraftVal(`${sm.id}:${act}`, false))));
      drawChecklistUI(host);
      showToast('Advanced configurable access disabled. Mandatory employee attendance functions remain available.');
    });
    document.getElementById('rbResetRoleBtn').addEventListener('click', async () => {
      if (!confirm(`Reset ${eff.fullName} back to "${eff.roleTemplate}" role defaults?`)) return;
      try {
        await api('/api/rbac/bulk', { method:'POST', body:JSON.stringify({ userIds:[eff.userId], mode:'resetDefaults', reason:'Reset to Role Defaults from Access Control Checklist' }) });
        showToast(`Reset ${eff.fullName} to ${eff.roleTemplate} defaults.`);
        await renderChecklistTab(host);
      } catch (err) { showToast(err.message || 'Reset failed.', true); }
    });

    host.querySelectorAll('input[data-rbchk]').forEach(cb => {
      cb.addEventListener('change', () => {
        const k = cb.getAttribute('data-rbchk');
        setDraftVal(k, cb.checked);
        drawChecklistUI(host);
      });
    });
  }

  function openChangeSummaryModal() {
    const eff = ui.effData;
    const keys = Object.keys(ui.draftChanges);
    if (!keys.length) return;
    const granted = keys.filter(k => ui.draftChanges[k] === true);
    const removed = keys.filter(k => ui.draftChanges[k] === false);
    showModal(`
      <div style="max-width:640px;width:92vw">
        <h2 style="margin-top:0">Permission Change Summary</h2>
        <div class="meta" style="margin-bottom:10px">Employee: <b>${esc(eff.fullName)}</b> (${esc(eff.staffId)}) · Access Granted: <b>${granted.length}</b> · Access Removed: <b>${removed.length}</b></div>
        <div class="scroll" style="max-height:260px"><table class="tbl">
          <thead><tr><th>Permission</th><th>Previous Value</th><th>Proposed Value</th></tr></thead>
          <tbody>${keys.map(k => {
            const prev = (eff.permissions[k] && eff.permissions[k].granted) ? 'Granted' : 'Restricted';
            const next = ui.draftChanges[k] ? 'Granted' : 'Restricted';
            return `<tr><td class="mono">${esc(k)}</td><td>${prev}</td><td><span class="pill ${ui.draftChanges[k] ? 'good' : 'warn'}">${next}</span></td></tr>`;
          }).join('')}</tbody>
        </table></div>
        <div class="banner" style="margin-top:10px;font-size:12px">Locked Mandatory (${eff.preview.mandatoryCount}) and Prohibited (${eff.preview.prohibitedCount}) permissions remain untouched.</div>
        <div class="fld" style="margin-top:8px"><label>Reason for Permission Change (Required for Audit Trail)</label><input type="text" id="rbSaveReason" required placeholder="e.g., Granted temporary reporting access for Q2 audit"></div>
        <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn" onclick="window.TFCO.closeModal()">Cancel</button>
          <button type="button" class="btn primary" id="rbConfirmSaveBtn">Confirm Changes</button>
        </div>
      </div>
    `);
    document.getElementById('rbConfirmSaveBtn').addEventListener('click', async () => {
      const reason = (document.getElementById('rbSaveReason').value || '').trim();
      if (!reason) { showToast('Please enter a reason for the audit trail.', true); return; }
      const changes = keys.map(k => ({ key: k, granted: ui.draftChanges[k] }));
      try {
        const res = await api(`/api/rbac/users/${encodeURIComponent(eff.userId)}/permissions`, {
          method: 'POST', body: JSON.stringify({ changes, reason })
        });
        closeModal();
        showToast(`Saved ${res.appliedCount} permission change(s) for ${eff.fullName}.`);
        await renderChecklistTab(document.getElementById('rbacSubHost'));
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });
  }

  function openPreviewModal() {
    const eff = ui.effData;
    const p = eff.preview || {};
    const enabledTabs = [], partialTabs = [], disabledTabs = [], enabledSubs = [];
    ui.catData.catalog.forEach(tab => {
      const ts = calcTabState(tab);
      if (ts.state === 'checked' || ts.state === 'mandatory') enabledTabs.push(tab.tabName);
      else if (ts.state === 'partial') partialTabs.push(`${tab.tabName} (${ts.enabledSubs}/${ts.eligibleSubs})`);
      else disabledTabs.push(tab.tabName);
      toArr(tab.submenus).forEach(sm => { if (calcSubmenuState(sm).anyOn) enabledSubs.push(`${tab.tabName} → ${sm.name}`); });
    });
    showModal(`
      <div style="max-width:740px;width:94vw">
        <h2 style="margin-top:0">Effective Access Preview — ${esc(eff.fullName)}</h2>
        <div class="meta" style="margin-bottom:10px">${esc(eff.staffId)} · ${esc(eff.staffClassification)} · ${esc(eff.designation)} · Role Template: <b>${esc(eff.roleTemplate)}</b></div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;font-size:12px">
          <div class="card" style="padding:10px;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:8px">
            <b>Enabled Main Tabs (${enabledTabs.length})</b>
            <div style="margin-top:6px">${enabledTabs.map(t => `<span class="pill good" style="margin:2px">${esc(t)}</span>`).join('') || '<span class="meta">None</span>'}</div>
          </div>
          <div class="card" style="padding:10px;border:1px solid #fde68a;background:#fffbeb;border-radius:8px">
            <b>Partially Enabled Tabs (${partialTabs.length})</b>
            <div style="margin-top:6px">${partialTabs.map(t => `<span class="pill warn" style="margin:2px">${esc(t)}</span>`).join('') || '<span class="meta">None</span>'}</div>
          </div>
          <div class="card" style="padding:10px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px">
            <b>Disabled Main Tabs (${disabledTabs.length})</b>
            <div style="margin-top:6px">${disabledTabs.map(t => `<span class="pill err" style="margin:2px">${esc(t)}</span>`).join('') || '<span class="meta">None</span>'}</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:12px"><b>Enabled Submenus (${enabledSubs.length}):</b> <span class="meta">${esc(enabledSubs.slice(0, 12).join(', '))}${enabledSubs.length > 12 ? ' ...' : ''}</span></div>
        <div style="margin-top:6px;font-size:12px"><b>Approval Authority:</b> ${toArr(eff.approvalAuthority).length ? toArr(eff.approvalAuthority).join(' · ') : 'None'}</div>
        <div style="margin-top:6px;font-size:12px"><b>Locked Mandatory Permissions (${p.mandatoryCount || 0}):</b> All 8 basic self-service attendance permissions remain enabled.</div>
        <div style="margin-top:6px;font-size:12px"><b>Locked Prohibited Permissions (${p.prohibitedCount || 0}):</b> ${toArr(p.prohibitedList).slice(0, 8).map(x => `${x.tab}→${x.submenu}(${x.action})`).join(', ') || 'None'}</div>
        <div style="margin-top:12px;text-align:right"><button type="button" class="btn primary" onclick="window.TFCO.closeModal()">Close Preview</button></div>
      </div>
    `);
  }

  // =========================================================================
  // 3. BULK PERMISSION MANAGEMENT TAB
  // =========================================================================
  function renderBulkTab(host) {
    const d = ui.catData;
    const tplNames = Object.keys(d.roleTemplates || {});
    const allPermKeys = [];
    d.catalog.forEach(t => toArr(t.submenus).forEach(sm => toArr(sm.actions).forEach(a => allPermKeys.push({ key:`${sm.id}:${a}`, label:`${t.tabName} → ${sm.name} (${a})` }))));

    host.innerHTML = `
      <div class="panel-head">
        <div><h2>Bulk Permission Management</h2><div class="sub">Apply role templates, grant/restrict permissions, or reset defaults across multiple staff. Locked mandatory &amp; prohibited permissions are never overridden.</div></div>
      </div>
      <div class="body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
          <div>
            <h3 style="margin-top:0">1. Select Employees (${ui.bulkSelectedIds.size} selected)</h3>
            <div style="max-height:340px;overflow:auto;border:1px solid #cbd5e1;border-radius:8px;padding:8px">
              ${d.users.map(u => `<label style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #f1f5f9;font-size:12px;cursor:pointer">
                <input type="checkbox" data-rbbulk="${esc(u.id)}" ${ui.bulkSelectedIds.has(u.id) ? 'checked' : ''}>
                <span class="mono"><b>${esc(u.staffId)}</b></span> ${esc(u.fullName)} <span class="meta">(${esc(u.roleTemplate)})</span>
              </label>`).join('')}
            </div>
          </div>
          <div>
            <h3 style="margin-top:0">2. Choose Bulk Action</h3>
            <div class="fld"><label>Action Mode</label>
              <select id="rbb_mode">
                <option value="applyTemplate">Apply Role Template</option>
                <option value="grant">Grant Selected Permission</option>
                <option value="restrict">Restrict Selected Permission</option>
                <option value="resetDefaults">Reset to Role Defaults</option>
              </select>
            </div>
            <div class="fld" id="rbbTplWrap" style="margin-top:8px"><label>Role Template</label>
              <select id="rbb_tpl">${tplNames.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
            </div>
            <div class="fld" id="rbbPermWrap" style="margin-top:8px" hidden><label>Permission Key</label>
              <select id="rbb_perm">${allPermKeys.map(p => `<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('')}</select>
            </div>
            <div class="fld" style="margin-top:8px"><label>Reason (Audit Trail)</label><input type="text" id="rbb_reason" placeholder="e.g., Standardized Audit Trainee permissions"></div>
            <div style="margin-top:12px"><button type="button" class="btn primary" id="rbbRunBtn">Preview &amp; Confirm Bulk Update</button></div>
          </div>
        </div>
      </div>
    `;

    host.querySelectorAll('input[data-rbbulk]').forEach(cb => cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-rbbulk');
      if (cb.checked) ui.bulkSelectedIds.add(id); else ui.bulkSelectedIds.delete(id);
      renderBulkTab(host);
    }));
    const mSel = document.getElementById('rbb_mode');
    mSel.addEventListener('change', () => {
      document.getElementById('rbbTplWrap').hidden = (mSel.value !== 'applyTemplate');
      document.getElementById('rbbPermWrap').hidden = !(mSel.value === 'grant' || mSel.value === 'restrict');
    });
    document.getElementById('rbbRunBtn').addEventListener('click', async () => {
      const ids = Array.from(ui.bulkSelectedIds);
      if (!ids.length) { showToast('Select at least one employee.', true); return; }
      const mode = mSel.value;
      const reason = (document.getElementById('rbb_reason').value || '').trim() || `Bulk ${mode}`;
      if (!confirm(`Confirm bulk action "${mode}" for ${ids.length} selected employee(s)? Locked mandatory & prohibited permissions will be preserved.`)) return;
      try {
        const res = await api('/api/rbac/bulk', {
          method: 'POST',
          body: JSON.stringify({
            userIds: ids, mode,
            roleTemplate: document.getElementById('rbb_tpl').value,
            permissionKeys: [document.getElementById('rbb_perm').value],
            reason
          })
        });
        showToast(`Bulk update complete: ${res.affectedEmployees} employee(s), ${res.totalChanges} change(s).`);
        await loadCatalog(true);
        renderBulkTab(host);
      } catch (err) { showToast(err.message || 'Bulk update failed.', true); }
    });
  }

  // =========================================================================
  // 4. PERMISSION HISTORY AUDIT TRAIL TAB
  // =========================================================================
  async function renderHistoryTab(host) {
    const qs = ui.histEmpFilter ? ('?employeeId=' + encodeURIComponent(ui.histEmpFilter)) : '';
    const res = await api('/api/rbac/history' + qs);
    const list = toArr(res.history);
    host.innerHTML = `
      <div class="panel-head">
        <div><h2>Permission History (Permanent Audit Trail)</h2><div class="sub">Records every permission grant, restriction, hierarchy update, and bulk change.</div></div>
        <select id="rbHistEmp" style="min-width:200px">
          <option value="">All Employees</option>
          ${ui.catData.users.map(u => `<option value="${esc(u.id)}"${ui.histEmpFilter === u.id ? ' selected' : ''}>${esc(u.staffId)} — ${esc(u.fullName)}</option>`).join('')}
        </select>
      </div>
      <div class="body"><div class="scroll"><table class="tbl">
        <thead><tr><th>Date &amp; Time (PKT)</th><th>Employee</th><th>Permission</th><th>Previous → Updated</th><th>Changed By</th><th>Reason</th></tr></thead>
        <tbody>${list.map(h => `<tr>
          <td class="mono" style="white-space:nowrap">${esc(h.changedAtPkt)}</td>
          <td><b>${esc(h.employeeName)}</b><div class="meta">${esc(h.staffId)}</div></td>
          <td class="mono">${esc(h.permission)}</td>
          <td>${esc(h.previousValue)} → <b>${esc(h.updatedValue)}</b></td>
          <td>${esc(h.changedBy)}</td>
          <td class="meta">${esc(h.reason)}</td>
        </tr>`).join('') || '<tr><td colspan="6" class="empty">No permission changes recorded yet.</td></tr>'}</tbody>
      </table></div></div>
    `;
    document.getElementById('rbHistEmp').addEventListener('change', (e) => { ui.histEmpFilter = e.target.value; renderHistoryTab(host); });
  }

  // =========================================================================
  // 5. PUBLIC HOLIDAYS MANAGEMENT TAB (HR & ADMIN ONLY!)
  // =========================================================================
  async function renderHolidaysTab(host) {
    const res = await api('/api/public-holidays');
    const hols = toArr(res.holidays);
    host.innerHTML = `
      <div class="panel-head"><div><h2>Public Holidays</h2><div class="sub">Strictly managed by HR Officer and Administrator only. Prohibited for all other roles.</div></div></div>
      <div class="body">
        ${res.canManage ? `
          <form id="holForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:flex-end">
            <div class="fld"><label>Date</label><input type="date" id="hol_date" required></div>
            <div class="fld" style="min-width:220px"><label>Holiday Name</label><input type="text" id="hol_name" required placeholder="e.g., Pakistan Day / Eid-ul-Fitr"></div>
            <div class="fld"><label>Category</label><select id="hol_cat"><option>Gazetted Holiday</option><option>Provincial Holiday</option><option>Firm Holiday</option></select></div>
            <button type="submit" class="btn primary">Add Public Holiday</button>
          </form>
        ` : ''}
        <table class="tbl">
          <thead><tr><th>Date</th><th>Holiday Name</th><th>Category</th><th>Added By</th>${res.canManage ? '<th>Action</th>' : ''}</tr></thead>
          <tbody>${hols.map(h => `<tr>
            <td class="mono"><b>${esc(h.date)}</b></td><td><b>${esc(h.name)}</b></td><td>${esc(h.category)}</td><td class="meta">${esc(h.createdBy || '')}</td>
            ${res.canManage ? `<td><button type="button" class="btn small danger" data-rbact="del-hol" data-arg="${esc(h.id)}">Remove</button></td>` : ''}
          </tr>`).join('') || `<tr><td colspan="${res.canManage ? 5 : 4}" class="empty">No public holidays configured yet.</td></tr>`}</tbody>
        </table>
      </div>
    `;
    const hf = document.getElementById('holForm');
    if (hf) hf.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/public-holidays', { method:'POST', body:JSON.stringify({ date:document.getElementById('hol_date').value, name:document.getElementById('hol_name').value.trim(), category:document.getElementById('hol_cat').value }) });
        showToast('Public holiday saved.');
        renderHolidaysTab(host);
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });
  }

  document.addEventListener('click', async (e) => {
    const tBtn = e.target.closest('[data-rbtab]');
    if (tBtn) { ui.subTab = tBtn.getAttribute('data-rbtab'); renderActiveSubTab(); return; }
    const aBtn = e.target.closest('[data-rbact]');
    if (!aBtn) return;
    const act = aBtn.getAttribute('data-rbact');
    const arg = aBtn.getAttribute('data-arg') || '';
    if (act === 'edit-hier') openEditHierarchyModal(arg);
    else if (act === 'open-chk') { ui.selectedUserId = arg; ui.subTab = 'checklist'; renderActiveSubTab(); }
    else if (act === 'toggle-tab') { ui.expandedTabs[arg] = !ui.expandedTabs[arg]; drawChecklistUI(document.getElementById('rbacSubHost')); }
    else if (act === 'del-hol') {
      if (!confirm('Remove this public holiday?')) return;
      try { await api('/api/public-holidays/' + encodeURIComponent(arg), { method:'DELETE' }); showToast('Holiday removed.'); renderHolidaysTab(document.getElementById('rbacSubHost')); }
      catch (err) { showToast(err.message || 'Delete failed.', true); }
    }
  });

  // Apply effective RBAC permissions to main nav (hides Compliances for HR/Accounts, applies user overrides!)
  async function applyMyEffectiveNav() {
    if (window.TFCO_AUTH_MGMT) window.TFCO_AUTH_MGMT.ensureSelfChangePasswordBtn();
    try {
      const eff = await api('/api/rbac/my-effective');
      state.effectiveRbac = eff;
      const navAllowed = eff.navAllowed || {};
      // Enforce prohibited Compliances for HR Officer & Accounts Officer + user overrides
      ['aicomp','taxcomp','corpcomp','dash','eng','ref','check','import','aitrain','task','cal','plan','quot','inv','rec','recon','staff','hratt','rep','alr','users','set','mobapp'].forEach(arg => {
        const btn = document.querySelector(`#nav button[role="tab"][data-arg="${arg}"]`);
        if (btn && typeof navAllowed[arg] !== 'undefined') {
          if (!navAllowed[arg]) btn.hidden = true;
        } else if (btn && (arg === 'aicomp' || arg === 'taxcomp' || arg === 'corpcomp') && !navAllowed[arg]) {
          btn.hidden = true;
        }
      });
      document.querySelectorAll('#nav .nav-group').forEach(grp => {
        const vis = Array.from(grp.querySelectorAll('.nav-dropdown button[role="tab"]')).filter(b => !b.hidden);
        grp.hidden = (vis.length === 0);
      });
    } catch {}
  }

  function renderTab(tab) {
    if (tab === 'users') renderActiveSubTab();
  }

  return { renderTab, applyMyEffectiveNav };
})();
