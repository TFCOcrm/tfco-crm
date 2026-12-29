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
    subTab: 'accounts', // 'accounts' | 'hierarchy' | 'checklist' | 'bulk' | 'history' | 'holidays'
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
      { id:'accounts',  label:'User Accounts & Audit Logs' },
      { id:'hierarchy', label:'Roles & Hierarchy' },
      { id:'checklist', label:'Access Control Checklist' },
      { id:'bulk',      label:'Bulk Permissions' },
      { id:'history',   label:'Permission History' },
      { id:'holidays',  label:'Public Holidays' }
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
  // 2. THREE-STATE ACCESS CONTROL CHECKLIST TAB (13 TABS -> SUBMENUS -> ACTIONS)
  // =========================================================================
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

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Three-State Access Control Checklist</h2>
          <div class="sub">
            <span class="pill good">☑ Checked = Granted</span>
            <span class="pill">☐ Unchecked = Restricted</span>
            <span class="pill blue">☑ 🔒 Mandatory Access (Locked)</span>
            <span class="pill err">☐ 🔒 Prohibited Access (Locked)</span>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small" id="rbPreviewBtn">Preview User Access</button>
          <button type="button" class="btn small primary" id="rbSaveChkBtn" ${pendingCount === 0 ? 'disabled' : ''}>Review &amp; Save Changes (${pendingCount})</button>
        </div>
      </div>
      <div class="body">
        <div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;margin-bottom:14px;padding:12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc">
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

        <div class="scroll"><table class="tbl">
          <thead><tr>
            <th style="min-width:260px">13 Main CRM Tabs &amp; Submenus / Functions</th>
            ${allActions.map(a => `<th style="text-align:center;text-transform:capitalize">${a}</th>`).join('')}
          </tr></thead>
          <tbody>
            ${d.catalog.map(tab => {
              const isExp = !!ui.expandedTabs[tab.tabId];
              const subs = toArr(tab.submenus);
              return `
                <tr style="background:#e2e8f0;cursor:pointer" data-rbact="toggle-tab" data-arg="${esc(tab.tabId)}">
                  <td colspan="8"><b>${isExp ? '▾' : '▸'} ${tab.tabNum}. ${esc(tab.tabName)}</b> <span class="meta">(${subs.length} module${subs.length > 1 ? 's' : ''})</span></td>
                </tr>
                ${isExp ? subs.map(sm => {
                  const acts = toArr(sm.actions);
                  return `<tr>
                    <td style="padding-left:24px"><b>${esc(sm.name)}</b></td>
                    ${allActions.map(act => {
                      if (!acts.includes(act)) return `<td style="text-align:center;color:#94a3b8;font-size:11px">N/A</td>`;
                      const key = `${sm.id}:${act}`;
                      const p = eff.permissions[key] || { granted:false, state:'unchecked', locked:false, reason:'' };
                      const effVal = (key in ui.draftChanges) ? ui.draftChanges[key] : p.granted;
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

    const sEl = document.getElementById('rbUserSearch');
    if (sEl) sEl.addEventListener('input', (e) => { ui.userSearch = e.target.value; drawChecklistUI(host); const n = document.getElementById('rbUserSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    const uSel = document.getElementById('rbUserSel');
    if (uSel) uSel.addEventListener('change', async (e) => { ui.selectedUserId = e.target.value; await renderChecklistTab(host); });
    document.getElementById('rbPreviewBtn').addEventListener('click', openPreviewModal);
    document.getElementById('rbSaveChkBtn').addEventListener('click', openChangeSummaryModal);

    host.querySelectorAll('input[data-rbchk]').forEach(cb => {
      cb.addEventListener('change', () => {
        const k = cb.getAttribute('data-rbchk');
        const orig = !!(ui.effData.permissions[k] && ui.effData.permissions[k].granted);
        if (cb.checked === orig) delete ui.draftChanges[k];
        else ui.draftChanges[k] = cb.checked;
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
    showModal(`
      <div style="max-width:720px;width:94vw">
        <h2 style="margin-top:0">Effective Access Preview — ${esc(eff.fullName)}</h2>
        <div class="meta" style="margin-bottom:10px">${esc(eff.staffId)} · ${esc(eff.staffClassification)} · ${esc(eff.designation)} · Role Template: <b>${esc(eff.roleTemplate)}</b></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:12px">
          <div class="card" style="padding:10px;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:8px">
            <b>Visible Main Tabs (${toArr(p.visibleMainTabs).length})</b>
            <div style="margin-top:6px">${toArr(p.visibleMainTabs).map(t => `<span class="pill good" style="margin:2px">${esc(t)}</span>`).join('')}</div>
          </div>
          <div class="card" style="padding:10px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px">
            <b>Hidden / Restricted Main Tabs (${toArr(p.hiddenMainTabs).length})</b>
            <div style="margin-top:6px">${toArr(p.hiddenMainTabs).map(t => `<span class="pill err" style="margin:2px">${esc(t)}</span>`).join('') || '<span class="meta">None</span>'}</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:12px">
          <b>Approval Authority:</b> ${toArr(eff.approvalAuthority).length ? toArr(eff.approvalAuthority).join(' · ') : 'None'}
        </div>
        <div style="margin-top:10px;font-size:12px">
          <b>Locked Mandatory Permissions (${p.mandatoryCount || 0}):</b> All 8 basic self-service attendance permissions are guaranteed active.
        </div>
        <div style="margin-top:6px;font-size:12px">
          <b>Locked Prohibited Permissions (${p.prohibitedCount || 0}):</b>
          <div style="max-height:120px;overflow:auto;margin-top:4px">${toArr(p.prohibitedList).slice(0, 12).map(x => `<div class="meta">🔒 ${esc(x.tab)} → ${esc(x.submenu)} (${esc(x.action)})</div>`).join('') || '<span class="meta">None</span>'}</div>
        </div>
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
