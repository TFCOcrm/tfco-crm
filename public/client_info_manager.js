/* TANVEER FAISAL & CO. — Duplicate Client Verification & 22-Field Client Information Manager
 * Module 2: Real-time Duplicate Client Verification in Checklists -> New Client (with Reactivation & Permanent ID Protection)
 * Module 3: Dedicated Checklists -> Client Information (All 22 Existing Fields, Role Permissions & Field-Level Audit Trail)
 */
window.TFCO_CLI_INFO = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api, loadDb } = T;

  const ENTITY_OPTS = [
    ['private', 'Private Limited Company'],
    ['pub_unl', 'Public Unlisted Company'],
    ['listed', 'Public Listed Company'],
    ['npo', 'Section 42 / NPO'],
    ['aop', 'AOP / Partnership'],
    ['individual', 'Sole Proprietorship / Individual'],
    ['trust', 'Trust'],
    ['foreign', 'Foreign Company / Branch']
  ];
  const STATUS_OPTS = ['Active', 'Inactive', 'Closed', 'Prospect'];
  const ENG_TYPE_OPTS = ['Recurring', 'One-Off', 'Retainer', 'Project-Based'];

  const FIELDS_22 = [
    ['id', 'Client ID'], ['name', 'Client Name'], ['legalName', 'Legal Entity Name'], ['entity', 'Client Type'],
    ['ntn', 'NTN'], ['strn', 'STRN'], ['secpRegNo', 'SECP Registration Number'], ['incorporationDate', 'Incorporation Date'],
    ['registeredAddress', 'Registered Address'], ['address', 'Business Address'], ['contactName', 'Contact Person'],
    ['contactPhone', 'Mobile Number'], ['contactEmail', 'Email Address'], ['businessSector', 'Business Sector'],
    ['ownerName', 'Client Owner'], ['relationshipManager', 'Relationship Manager'], ['assignedEmployee', 'Assigned Employee'],
    ['referringPartnerName', 'Referring Person'], ['engagementType', 'Engagement Type'], ['engagementStartDate', 'Engagement Start Date'],
    ['clientStatus', 'Client Status'], ['remarks', 'Remarks']
  ];

  const dupState = {
    timer: null,
    matches: [],
    submitting: false
  };

  function entityLabel(code) {
    const f = ENTITY_OPTS.find(x => x[0] === code);
    return f ? f[1] : (code || '—');
  }

  // =========================================================================
  // MODULE 2: LIVE DUPLICATE CLIENT CHECK ON NEW CLIENT FORM
  // =========================================================================
  function attachNewClientDuplicateWatcher() {
    if (state.ui.selectedClientId) return; // Only on New Client form
    const formBody = document.getElementById('formBody');
    const nameEl = document.getElementById('f_name');
    const ntnEl  = document.getElementById('f_ntn');
    const secpEl = document.getElementById('f_secp');
    if (!formBody || !nameEl) return;

    if (!document.getElementById('dupCheckBox')) {
      const box = document.createElement('div');
      box.id = 'dupCheckBox';
      formBody.insertBefore(box, formBody.firstChild);
    }

    const triggerCheck = () => {
      clearTimeout(dupState.timer);
      const name = (nameEl.value || '').trim();
      const ntn  = ntnEl ? (ntnEl.value || '').trim() : '';
      const secp = secpEl ? (secpEl.value || '').trim() : '';
      if (name.length < 2 && !ntn && !secp) {
        dupState.matches = [];
        const b = document.getElementById('dupCheckBox');
        if (b) b.innerHTML = '';
        return;
      }
      dupState.timer = setTimeout(async () => {
        try {
          const qs = new URLSearchParams({ name, ntn, secp });
          const res = await api(`/api/clients/check-duplicate?${qs.toString()}`);
          dupState.matches = res.matches || [];
          renderDupWarningBox();
        } catch {}
      }, 220);
    };

    if (!nameEl.dataset.dupBound) {
      nameEl.dataset.dupBound = '1';
      nameEl.addEventListener('input', triggerCheck);
      if (ntnEl) ntnEl.addEventListener('input', triggerCheck);
      if (secpEl) secpEl.addEventListener('input', triggerCheck);
    }
  }

  function renderDupWarningBox() {
    const box = document.getElementById('dupCheckBox');
    if (!box) return;
    if (!dupState.matches.length) {
      box.innerHTML = '';
      return;
    }
    const canReactivate = state.user && ['Administrator', 'Partner', 'Executive Director', 'Manager'].includes(state.user.role);
    box.innerHTML = `
      <div class="dup-warn-box">
        <div style="font-weight:800;color:#92400e;font-size:14px;margin-bottom:4px">
          ⚠ Possible Existing Client Found (${dupState.matches.length} match${dupState.matches.length > 1 ? 'es' : ''})
        </div>
        <div class="meta" style="margin-bottom:8px">
          Do not create a duplicate record or regenerate a Client ID for a returning inactive client. Choose an existing client below, or confirm a genuinely different legal entity.
        </div>
        ${dupState.matches.map(m => `
          <div class="dup-match-row">
            <div>
              <div>
                <span class="mono" style="font-weight:700">${esc(m.id)}</span> · <b>${esc(m.name)}</b>
                <span class="pill ${m.clientStatus === 'Active' ? 'good' : 'warn'}">${esc(m.clientStatus)}</span>
                <span class="pill info">${m.matchConfidence}% (${esc(m.matchReason)})</span>
              </div>
              <div class="meta">${esc(entityLabel(m.entity))}${m.ntn ? ` · NTN: ${esc(m.ntn)}` : ''}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${m.canOpen ? `<button type="button" class="btn small" data-act="cli-dup-open" data-arg="${esc(m.id)}">Open Existing</button>` : ''}
              ${m.canOpen ? `<button type="button" class="btn small primary" data-act="cli-info-open" data-arg="${esc(m.id)}">Update Existing</button>` : ''}
              ${m.clientStatus !== 'Active' && canReactivate ? `<button type="button" class="btn small good" data-act="cli-dup-reactivate" data-arg="${esc(m.id)}">Reactivate (Keep ID)</button>` : ''}
            </div>
          </div>
        `).join('')}
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #f59e0b">
          <div style="font-weight:600;font-size:13px;margin-bottom:6px">Option D: Continue as Genuinely New Client (Separate Legal Entity)</div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-bottom:6px">
            <input type="checkbox" id="dupConfirmDiffChk"> I confirm this is a completely different legal entity (not an existing or returning inactive client).
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="text" id="dupOverrideReason" placeholder="Mandatory reason for creating separate client record..." style="flex:1;min-width:220px">
            <button type="button" class="btn small primary" data-act="cli-create-checked">Create New Client (Checked)</button>
          </div>
        </div>
      </div>
    `;
  }

  async function createCheckedNewClient() {
    if (dupState.submitting) return; // Prevent double-click duplicate creation!
    const name = (document.getElementById('f_name') && document.getElementById('f_name').value || '').trim();
    if (!name) { showToast('Client name is required.', true); return; }

    const confirmChk = document.getElementById('dupConfirmDiffChk');
    const reasonEl   = document.getElementById('dupOverrideReason');
    if (dupState.matches.length > 0 && (!confirmChk || !confirmChk.checked || !reasonEl || !reasonEl.value.trim())) {
      showToast('Possible duplicate found: open/reactivate the existing client OR confirm different legal entity with a reason.', true);
      return;
    }

    dupState.submitting = true;
    try {
      const payload = {
        name,
        legalName: (document.getElementById('f_legalName') || {}).value || '',
        entity: (document.getElementById('f_entity') || {}).value || 'private',
        ntn: (document.getElementById('f_ntn') || {}).value || '',
        strn: (document.getElementById('f_strn') || {}).value || '',
        secpRegNo: (document.getElementById('f_secp') || {}).value || '',
        incorporationDate: (document.getElementById('f_incorp') || {}).value || '',
        businessSector: (document.getElementById('f_sector') || {}).value || '',
        registeredAddress: (document.getElementById('f_regAddr') || {}).value || '',
        contactName: (document.getElementById('f_contactName') || {}).value || '',
        contactPhone: (document.getElementById('f_contactPhone') || {}).value || '',
        contactEmail: (document.getElementById('f_contactEmail') || {}).value || '',
        periodEnd: (document.getElementById('f_periodEnd') || {}).value || '',
        confirmDifferentEntity: !!(confirmChk && confirmChk.checked),
        duplicateOverrideReason: reasonEl ? reasonEl.value.trim() : ''
      };
      const created = await api('/api/clients/create-checked', { method: 'POST', body: JSON.stringify(payload) });
      await loadDb();
      dupState.matches = [];
      state.ui.selectedClientId = created.id;
      state.ui.clientDraft = null;
      if (T.renderChecklists) T.renderChecklists();
      showToast(`Created new client ${created.name} with permanent ID ${created.id}.`);
    } catch (err) {
      showToast(err.message || 'Could not create client.', true);
    } finally {
      dupState.submitting = false;
    }
  }

  // =========================================================================
  // MODULE 3: DEDICATED CHECKLIST -> CLIENT INFORMATION (ALL 22 FIELDS)
  // =========================================================================
  function canUserEditClient(c) {
    if (!state.user || !c) return false;
    const role = state.user.role;
    if (['Administrator', 'Partner', 'Executive Director'].includes(role)) return true;
    if (['HR Officer', 'Accounts Officer'].includes(role)) return false;
    if (role === 'Manager') return true;
    const un = state.user.fullName;
    if (c.assignedEmployee === state.user.id || c.assignedEmployee === un || c.manager === un || c.relationshipManager === un) return true;
    const engs = (state.db && state.db.engagements) || [];
    if (engs.some(e => e.clientId === c.id && (e.assignedTo === state.user.id || e.assignedTo === un))) return true;
    const tsks = (state.db && state.db.tasks) || [];
    if (tsks.some(t => t.clientId === c.id && (t.assignedTo === state.user.id || t.assignedTo === un))) return true;
    return false;
  }

  function openClientInfoModal(initialClientId) {
    const clients = (state.db && state.db.clients) || [];
    const selected = clients.find(c => c.id === initialClientId) || clients[0];
    renderClientInfoModal(selected ? selected.id : '', '', false);
  }

  function renderClientInfoModal(selectedId, searchText, showHistoryTab) {
    const clients = (state.db && state.db.clients) || [];
    const q = (searchText || '').trim().toLowerCase();
    const filtered = q ? clients.filter(c => `${c.id || ''} ${c.name || ''} ${c.legalName || ''} ${c.ntn || ''} ${c.secpRegNo || ''} ${(c.previousNames || []).join(' ')}`.toLowerCase().includes(q)) : clients;
    const c = clients.find(x => x.id === selectedId) || filtered[0] || null;
    const editable = c ? canUserEditClient(c) : false;

    const missing = [];
    if (c) {
      FIELDS_22.forEach(([k, lbl]) => {
        if (k === 'id' || k === 'remarks') return;
        const v = c[k];
        if (!v || !String(v).trim()) missing.push(lbl);
      });
    }
    const compPct = c ? Math.round(((20 - missing.length) / 20) * 100) : 0;
    const trail = (c && Array.isArray(c.infoAuditTrail)) ? [...c.infoAuditTrail].reverse() : [];
    const dis = editable ? '' : 'disabled';

    showModal(`
      <div style="max-width:980px;width:95vw">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px">
          <div>
            <h2 style="margin:0">Client Information — All 22 CRM Fields</h2>
            <div class="meta">Permanent Client ID is strictly read-only. Incomplete client information can be saved without filling all 22 fields.</div>
          </div>
          <button type="button" class="btn small" data-act="modal-close">Close</button>
        </div>

        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <input type="search" id="ci_search" value="${esc(searchText || '')}" placeholder="Search client by ID, Name, Partial Name, NTN, SECP Reg No..." style="flex:1;min-width:240px">
          <select id="ci_select" style="flex:1;min-width:260px">
            ${filtered.map(x => `<option value="${esc(x.id)}"${c && x.id === c.id ? ' selected' : ''}>${esc(x.id)} — ${esc(x.name)} (${esc(x.clientStatus || 'Active')})</option>`).join('')}
          </select>
        </div>

        ${c ? `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <span class="pill ${compPct >= 80 ? 'good' : 'warn'}">Completeness: ${compPct}% (${missing.length} missing)</span>
              <span class="meta">Last Updated: <b>${esc(c.infoUpdatedBy || '—')}</b> ${c.infoUpdatedAt ? `(${esc(c.infoUpdatedAt.slice(0, 16).replace('T', ' '))})` : ''}</span>
              ${!editable ? '<span class="pill crit">Read-Only for Your Role / Unassigned Client</span>' : '<span class="pill good">Authorized to Edit</span>'}
            </div>
            <div class="filters">
              <button type="button" class="chip" id="ciTabEdit" aria-pressed="${!showHistoryTab ? 'true' : 'false'}">Edit 22 Fields</button>
              <button type="button" class="chip" id="ciTabHist" aria-pressed="${showHistoryTab ? 'true' : 'false'}">Previous Information / Audit Trail (${trail.length})</button>
            </div>
          </div>

          ${missing.length && !showHistoryTab ? `<div class="banner warn" style="margin-bottom:10px;font-size:12px"><b>Missing Information (${missing.length}):</b> ${esc(missing.join(', '))}</div>` : ''}

          ${!showHistoryTab ? `
            <form id="clientInfo22Form">
              <fieldset>
                <legend>1. Identity &amp; Statutory Registration</legend>
                <div class="grid">
                  <div class="fld"><label>1. Client ID (Permanent — Read-Only)</label><input type="text" value="${esc(c.id)}" readonly style="background:#f3f4f6;font-weight:700"></div>
                  <div class="fld"><label>2. Client Name</label><input type="text" data-ci="name" value="${esc(c.name || '')}" ${dis} required></div>
                  <div class="fld"><label>3. Legal Entity Name</label><input type="text" data-ci="legalName" value="${esc(c.legalName || '')}" ${dis}></div>
                  <div class="fld"><label>4. Client Type</label><select data-ci="entity" ${dis}>${ENTITY_OPTS.map(([v, l]) => `<option value="${v}"${c.entity === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
                  <div class="fld"><label>5. NTN</label><input type="text" data-ci="ntn" value="${esc(c.ntn || '')}" ${dis}></div>
                  <div class="fld"><label>6. STRN</label><input type="text" data-ci="strn" value="${esc(c.strn || '')}" ${dis}></div>
                  <div class="fld"><label>7. SECP Registration Number</label><input type="text" data-ci="secpRegNo" value="${esc(c.secpRegNo || '')}" ${dis}></div>
                  <div class="fld"><label>8. Incorporation Date</label><input type="date" data-ci="incorporationDate" value="${esc((c.incorporationDate || '').slice(0, 10))}" ${dis}></div>
                </div>
              </fieldset>
              <fieldset>
                <legend>2. Addresses, Contact &amp; Business Sector</legend>
                <div class="grid">
                  <div class="fld"><label>9. Registered Address</label><input type="text" data-ci="registeredAddress" value="${esc(c.registeredAddress || '')}" ${dis}></div>
                  <div class="fld"><label>10. Business Address</label><input type="text" data-ci="address" value="${esc(c.address || '')}" ${dis}></div>
                  <div class="fld"><label>11. Contact Person</label><input type="text" data-ci="contactName" value="${esc(c.contactName || '')}" ${dis}></div>
                  <div class="fld"><label>12. Mobile Number</label><input type="text" data-ci="contactPhone" value="${esc(c.contactPhone || '')}" ${dis}></div>
                  <div class="fld"><label>13. Email Address</label><input type="email" data-ci="contactEmail" value="${esc(c.contactEmail || '')}" ${dis}></div>
                  <div class="fld"><label>14. Business Sector</label><input type="text" data-ci="businessSector" value="${esc(c.businessSector || '')}" ${dis}></div>
                </div>
              </fieldset>
              <fieldset>
                <legend>3. Ownership, Assignment &amp; Referral</legend>
                <div class="grid">
                  <div class="fld"><label>15. Client Owner</label><input type="text" data-ci="ownerName" value="${esc(c.ownerName || '')}" ${dis}></div>
                  <div class="fld"><label>16. Relationship Manager</label><input type="text" data-ci="relationshipManager" value="${esc(c.relationshipManager || c.manager || '')}" ${dis}></div>
                  <div class="fld"><label>17. Assigned Employee</label><input type="text" data-ci="assignedEmployee" value="${esc(c.assignedEmployee || '')}" ${dis}></div>
                  <div class="fld"><label>18. Referring Person</label><input type="text" data-ci="referringPartnerName" value="${esc(c.referringPartnerName || '')}" ${dis}></div>
                </div>
              </fieldset>
              <fieldset>
                <legend>4. Engagement, Client Status &amp; Remarks</legend>
                <div class="grid">
                  <div class="fld"><label>19. Engagement Type</label><select data-ci="engagementType" ${dis}><option value="">— Select —</option>${ENG_TYPE_OPTS.map(o => `<option value="${o}"${c.engagementType === o ? ' selected' : ''}>${o}</option>`).join('')}</select></div>
                  <div class="fld"><label>20. Engagement Start Date</label><input type="date" data-ci="engagementStartDate" value="${esc((c.engagementStartDate || '').slice(0, 10))}" ${dis}></div>
                  <div class="fld"><label>21. Client Status</label><select data-ci="clientStatus" ${dis}>${STATUS_OPTS.map(s => `<option value="${s}"${(c.clientStatus || 'Active') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
                  <div class="fld"><label>22. Remarks</label><input type="text" data-ci="remarks" value="${esc(c.remarks || '')}" ${dis}></div>
                </div>
              </fieldset>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
                ${editable ? '<button type="submit" class="btn primary">Save Changes</button>' : ''}
                <button type="button" class="btn" data-act="modal-close">Cancel Changes</button>
              </div>
            </form>
          ` : `
            <div class="scroll" style="max-height:55vh"><table class="tbl">
              <thead><tr><th>Date &amp; Time</th><th>Field Modified</th><th>Previous Value</th><th>Updated Value</th><th>Updated By</th></tr></thead>
              <tbody>${trail.length ? trail.map(t => `<tr>
                <td class="mono">${esc((t.updatedAt || '').slice(0, 19).replace('T', ' '))}</td>
                <td><b>${esc(t.fieldLabel || t.fieldKey)}</b></td>
                <td class="meta">${esc(t.previousValue || '(Blank)')}</td>
                <td><b>${esc(t.updatedValue || '(Blank)')}</b></td>
                <td>${esc(t.updatedBy || '')}</td>
              </tr>`).join('') : '<tr><td colspan="5" class="empty">No historical changes recorded yet for this client.</td></tr>'}</tbody>
            </table></div>
          `}
        ` : '<div class="empty">No matching client found.</div>'}
      </div>
    `);

    const sEl = document.getElementById('ci_search');
    if (sEl) sEl.addEventListener('input', (e) => {
      renderClientInfoModal(c ? c.id : '', e.target.value, showHistoryTab);
      const s2 = document.getElementById('ci_search');
      if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); }
    });
    const selEl = document.getElementById('ci_select');
    if (selEl) selEl.addEventListener('change', (e) => renderClientInfoModal(e.target.value, searchText, showHistoryTab));
    const tEd = document.getElementById('ciTabEdit');
    if (tEd) tEd.addEventListener('click', () => renderClientInfoModal(c.id, searchText, false));
    const tHi = document.getElementById('ciTabHist');
    if (tHi) tHi.addEventListener('click', () => renderClientInfoModal(c.id, searchText, true));

    const f22 = document.getElementById('clientInfo22Form');
    if (f22 && c && editable) {
      f22.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fields = {};
        f22.querySelectorAll('[data-ci]').forEach(el => { fields[el.dataset.ci] = el.value; });
        try {
          const res = await api(`/api/clients/${encodeURIComponent(c.id)}/info`, {
            method: 'POST',
            body: JSON.stringify({ expectedUpdatedAt: c.infoUpdatedAt || '', fields })
          });
          await loadDb();
          showToast(res.changedCount ? `Saved ${res.changedCount} updated field(s) on ${c.id} (audit trail recorded).` : 'No changes detected.');
          if (T.renderChecklists) T.renderChecklists();
          renderClientInfoModal(c.id, searchText, false);
        } catch (err) {
          showToast(err.message || 'Save failed.', true);
        }
      });
    }
  }

  // Global delegated click events
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'cli-info-open') {
      openClientInfoModal(arg || state.ui.selectedClientId || '');
    } else if (act === 'cli-dup-open') {
      state.ui.selectedClientId = arg;
      state.ui.clientDraft = null;
      if (T.renderChecklists) T.renderChecklists();
      showToast(`Opened existing client ${arg}.`);
    } else if (act === 'cli-dup-reactivate') {
      try {
        const res = await api(`/api/clients/${encodeURIComponent(arg)}/reactivate`, { method: 'POST' });
        await loadDb();
        state.ui.selectedClientId = res.id;
        state.ui.clientDraft = null;
        if (T.renderChecklists) T.renderChecklists();
        showToast(`Reactivated ${res.name} (${res.id}) — Permanent Client ID preserved!`);
      } catch (err) {
        showToast(err.message || 'Reactivation failed.', true);
      }
    } else if (act === 'cli-create-checked') {
      createCheckedNewClient();
    }
  });

  // Watch #panel renders to attach live duplicate check whenever New Client form is shown
  const panelEl = document.getElementById('panel');
  if (panelEl && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      if (!state.ui.selectedClientId && document.getElementById('f_name')) {
        attachNewClientDuplicateWatcher();
      }
    }).observe(panelEl, { childList: true });
  }

  return { openClientInfoModal, attachNewClientDuplicateWatcher };
})();
