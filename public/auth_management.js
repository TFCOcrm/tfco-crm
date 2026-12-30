/* TANVEER FAISAL & CO. — ADMIN-ONLY USER LOGIN & PASSWORD MANAGEMENT + SELF-SERVICE CHANGE PASSWORD
 * Mounted under: Users & Logs -> User Login & Password Management / Authentication History
 * Self-Service: Header -> Change Password (for all authenticated staff, own account only)
 */
window.TFCO_AUTH_MGMT = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api } = T;

  const ui = {
    search: '',
    deptFilter: '',
    roleFilter: '',
    statusFilter: '',
    users: [],
    histEmp: '',
    histAct: ''
  };

  function toArr(v) { return Array.isArray(v) ? v : (v ? [v] : []); }

  // =========================================================================
  // 1. SELF-SERVICE "CHANGE PASSWORD" IN HEADER (ALL AUTHENTICATED USERS)
  // =========================================================================
  function ensureSelfChangePasswordBtn() {
    if (!state.user) return;
    if (document.getElementById('selfChangePassBtn')) return;
    const logoutBtn = document.querySelector('[data-act="logout"]') || document.getElementById('logoutBtn');
    if (!logoutBtn || !logoutBtn.parentElement) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'selfChangePassBtn';
    btn.className = 'btn small';
    btn.textContent = 'Change Password';
    btn.title = 'My Profile -> Change Your Own Password (Web CRM & TFCO Mobile)';
    btn.addEventListener('click', openSelfChangePasswordModal);
    logoutBtn.parentElement.insertBefore(btn, logoutBtn);
  }

  function openSelfChangePasswordModal() {
    showModal(`
      <div style="max-width:460px;width:92vw">
        <h2 style="margin-top:0">My Profile — Change Password</h2>
        <div class="meta" style="margin-bottom:10px">Signed in as <b>${esc(state.user.fullName)}</b> (${esc(state.user.username)}). Applies to both TFCO Web CRM and TFCO Mobile.</div>
        <form id="selfPwdForm">
          <div class="fld"><label>Current Password</label><input type="password" id="sp_cur" required autocomplete="current-password"></div>
          <div class="fld" style="margin-top:8px"><label>New Password (Min 8 chars: A-Z, a-z, 0-9, symbol)</label><input type="password" id="sp_new" required autocomplete="new-password"></div>
          <div class="fld" style="margin-top:8px"><label>Confirm New Password</label><input type="password" id="sp_cnf" required autocomplete="new-password"></div>
          <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
            <button type="button" class="btn" onclick="window.TFCO.closeModal()">Cancel</button>
            <button type="submit" class="btn primary">Update My Password</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('selfPwdForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: document.getElementById('sp_cur').value,
            newPassword: document.getElementById('sp_new').value,
            confirmPassword: document.getElementById('sp_cnf').value
          })
        });
        closeModal();
        showToast(res.message || 'Password updated successfully.');
      } catch (err) { showToast(err.message || 'Could not update password.', true); }
    });
  }

  // =========================================================================
  // 2. ADMIN-ONLY USER LOGIN & PASSWORD MANAGEMENT DASHBOARD
  // =========================================================================
  async function renderLoginMgmtTab(host) {
    if (!state.user || state.user.role !== 'Administrator') {
      host.innerHTML = `<div class="body"><div class="banner err">Prohibited Access: User Login &amp; Password Management is strictly restricted to CRM Administrator.</div></div>`;
      return;
    }
    const res = await api('/api/admin/users');
    ui.users = toArr(res.users);
    drawLoginMgmtUI(host);
  }

  function drawLoginMgmtUI(host) {
    const depts = [...new Set(ui.users.map(u => u.department).filter(Boolean))];
    const roles = [...new Set(ui.users.map(u => u.role).filter(Boolean))];
    const filtered = ui.users.filter(u => {
      if (ui.deptFilter && u.department !== ui.deptFilter) return false;
      if (ui.roleFilter && u.role !== ui.roleFilter) return false;
      if (ui.statusFilter && u.accountStatus !== ui.statusFilter) return false;
      if (ui.search.trim()) {
        const q = ui.search.trim().toLowerCase();
        return (u.staffId || '').toLowerCase().includes(q) || (u.fullName || '').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q);
      }
      return true;
    });

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>User Login &amp; Password Management <span class="pill err" style="font-size:10px">Administrator Only</span></h2>
          <div class="sub">Create user logins, send single-use password setup/reset links, manage account status &amp; revoke sessions. Existing passwords are never stored in plaintext or displayed.</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small primary" id="amCreateUserBtn">+ Create User Login</button>
          <button type="button" class="btn small" id="amRefreshBtn">Refresh</button>
        </div>
      </div>
      <div class="body">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:flex-end">
          <div class="fld" style="min-width:200px"><label>Search Employee / Username</label><input type="text" id="amSearch" value="${esc(ui.search)}" placeholder="Staff ID, Name, Username, Email..."></div>
          <div class="fld"><label>Department</label><select id="amDept"><option value="">All Depts</option>${depts.map(d => `<option value="${esc(d)}"${ui.deptFilter === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
          <div class="fld"><label>CRM Role</label><select id="amRole"><option value="">All Roles</option>${roles.map(r => `<option value="${esc(r)}"${ui.roleFilter === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
          <div class="fld"><label>Account Status</label><select id="amStat"><option value="">All Statuses</option>${['Active','Pending Setup','Suspended','Inactive'].map(s => `<option value="${s}"${ui.statusFilter === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
        </div>

        <div class="scroll"><table class="tbl">
          <thead><tr>
            <th>Employee ID &amp; Class</th><th>Employee Name</th><th>Username &amp; Email</th><th>CRM Role</th><th>Account Status</th><th>Password Status</th><th>Last Login (PKT)</th><th>Actions</th>
          </tr></thead>
          <tbody>${filtered.map(u => `<tr>
            <td><span class="mono"><b>${esc(u.staffId)}</b></span><div class="meta">${esc(u.staffPrefix)} · ${esc(u.staffClassification)}</div></td>
            <td><b>${esc(u.fullName)}</b><div class="meta">${esc(u.department || '—')}</div></td>
            <td><span class="mono"><b>${esc(u.username)}</b></span><div class="meta">${esc(u.email || 'No email')}</div></td>
            <td><span class="pill blue">${esc(u.role)}</span><div class="meta">Tpl: ${esc(u.roleTemplate)}</div></td>
            <td><span class="pill ${u.accountStatus === 'Active' ? 'good' : (u.accountStatus === 'Pending Setup' ? 'warn' : 'err')}">${esc(u.accountStatus)}</span>${u.activeSessions ? `<div class="meta">${u.activeSessions} active session(s)</div>` : ''}</td>
            <td>
              <span class="pill ${u.passwordStatus === 'Active' ? 'good' : 'warn'}">${esc(u.passwordStatus)}</span>
              ${u.activeToken ? `<div class="meta">Link active (${esc(u.activeToken.purpose)})</div>` : ''}
            </td>
            <td class="mono" style="font-size:11px">${esc(u.lastLoginPkt || 'Never')}</td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small primary" data-amact="manage" data-arg="${esc(u.id)}">Manage Account</button>
              <button type="button" class="btn small warn" data-amact="reset" data-arg="${esc(u.id)}">Reset Password</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="8" class="empty">No matching user accounts.</td></tr>'}</tbody>
        </table></div>
      </div>
    `;

    const sEl = document.getElementById('amSearch');
    if (sEl) sEl.addEventListener('input', (e) => { ui.search = e.target.value; drawLoginMgmtUI(host); const n = document.getElementById('amSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    document.getElementById('amDept').addEventListener('change', (e) => { ui.deptFilter = e.target.value; drawLoginMgmtUI(host); });
    document.getElementById('amRole').addEventListener('change', (e) => { ui.roleFilter = e.target.value; drawLoginMgmtUI(host); });
    document.getElementById('amStat').addEventListener('change', (e) => { ui.statusFilter = e.target.value; drawLoginMgmtUI(host); });
    document.getElementById('amRefreshBtn').addEventListener('click', () => renderLoginMgmtTab(host));
    document.getElementById('amCreateUserBtn').addEventListener('click', openCreateUserLoginModal);
  }

  function showGeneratedLinkModal(title, link, expiresAtPkt, email, note) {
    showModal(`
      <div style="max-width:600px;width:92vw">
        <h2 style="margin-top:0">${esc(title)}</h2>
        <div class="banner good" style="margin-bottom:10px"><b>Single-Use Secure Link Generated</b> (Expires: ${esc(expiresAtPkt)}).<br>${esc(note || 'Send this link privately to the employee via their verified email or corporate channel. The link is shown once and cannot be retrieved later.')}</div>
        ${email ? `<div class="meta" style="margin-bottom:6px">Verified Email: <b>${esc(email)}</b></div>` : ''}
        <div class="fld"><label>One-Time Password Link</label><input type="text" id="amOneTimeLink" value="${esc(link)}" readonly></div>
        <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn primary" id="amCopyLinkBtn">Copy Link</button>
          <button type="button" class="btn" onclick="window.TFCO.closeModal()">Done</button>
        </div>
      </div>
    `);
    document.getElementById('amCopyLinkBtn').addEventListener('click', () => {
      const inp = document.getElementById('amOneTimeLink');
      inp.select();
      try { navigator.clipboard.writeText(inp.value); } catch { document.execCommand('copy'); }
      showToast('Single-use setup/reset link copied to clipboard.');
    });
  }

  function openCreateUserLoginModal() {
    const roles = ['Associate','Senior Associate','Supervisor','HR Officer','Accounts Officer','Executive Director','Partner','Administrator'];
    const tpls = ['Associate','Senior Associate','Audit Supervisor','Advisory Supervisor','Tax Supervisor','ACAT','Trainee','Employee','HR Officer','Accounts Officer','Director','Partner','Administrator'];
    showModal(`
      <div style="max-width:600px;width:92vw">
        <h2 style="margin-top:0">+ Create User Login (Single-Use Setup Link)</h2>
        <div class="meta" style="margin-bottom:10px">Enter the employee's permanent Staff ID (P / D / ACAT / T / E) and a unique username. No plaintext password is created — a single-use 24-hour setup link will be generated.</div>
        <form id="amNewUserForm">
          <div class="grid">
            <div class="fld"><label>Permanent Employee ID *</label><input type="text" id="amu_sid" required placeholder="e.g., ACAT19, T001, E005"></div>
            <div class="fld"><label>Employee Full Name *</label><input type="text" id="amu_name" required placeholder="Full Name"></div>
            <div class="fld"><label>Unique CRM Username *</label><input type="text" id="amu_user" required placeholder="e.g., ahmed.ali"></div>
            <div class="fld"><label>Registered Email *</label><input type="email" id="amu_email" required placeholder="employee@tanveerfaisalco.com"></div>
            <div class="fld"><label>Department</label><input type="text" id="amu_dept" value="Audit & Assurance"></div>
            <div class="fld"><label>Professional Designation</label><input type="text" id="amu_desig" value="Associate"></div>
            <div class="fld"><label>CRM Role</label><select id="amu_role">${roles.map(r => `<option>${r}</option>`).join('')}</select></div>
            <div class="fld"><label>Permission Template</label><select id="amu_tpl">${tpls.map(t => `<option>${t}</option>`).join('')}</select></div>
          </div>
          <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
            <button type="button" class="btn" onclick="window.TFCO.closeModal()">Cancel</button>
            <button type="submit" class="btn primary">Create Account &amp; Generate Setup Link</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('amNewUserForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/admin/users/create', {
          method: 'POST',
          body: JSON.stringify({
            staffId: document.getElementById('amu_sid').value.trim(),
            fullName: document.getElementById('amu_name').value.trim(),
            username: document.getElementById('amu_user').value.trim(),
            email: document.getElementById('amu_email').value.trim(),
            department: document.getElementById('amu_dept').value.trim(),
            designation: document.getElementById('amu_desig').value.trim(),
            role: document.getElementById('amu_role').value,
            roleTemplate: document.getElementById('amu_tpl').value,
            baseUrl: window.location.origin
          })
        });
        closeModal();
        showGeneratedLinkModal('User Login Created — Password Setup Link', res.setupLink, res.expiresAtPkt, document.getElementById('amu_email').value.trim(), 'Account is Pending Setup until the employee opens this link, confirms their username/Staff ID, and creates their own password.');
        renderLoginMgmtTab(document.getElementById('rbacSubHost'));
      } catch (err) { showToast(err.message || 'Create failed.', true); }
    });
  }

  function openResetConfirmModal(uid) {
    const u = ui.users.find(x => x.id === uid);
    if (!u) return;
    showModal(`
      <div style="max-width:520px;width:92vw">
        <h2 style="margin-top:0">Reset Password for Selected User?</h2>
        <div class="card" style="padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;margin-bottom:10px;font-size:13px">
          <div><b>Employee Name:</b> ${esc(u.fullName)}</div>
          <div><b>Employee ID:</b> <span class="mono">${esc(u.staffId)}</span></div>
          <div><b>Username:</b> <span class="mono">${esc(u.username)}</span></div>
          <div><b>Registered Email:</b> ${esc(u.email || 'Not set')}</div>
        </div>
        <div class="grid">
          <div class="fld"><label>Link Type</label><select id="amr_purp"><option value="reset">Standard Password Reset Link</option><option value="setup">Resend Initial Password Setup Link</option><option value="assisted-recovery">Administrator-Assisted Recovery (No Email Access)</option></select></div>
          <div class="fld"><label>Expiration (Hours)</label><input type="number" id="amr_hrs" value="2" min="1" max="72"></div>
        </div>
        <label id="amrIdWrap" style="display:none;align-items:center;gap:6px;margin-top:8px;font-size:12px;color:#b45309">
          <input type="checkbox" id="amr_idver"> <b>Identity Verified:</b> I have verified this employee's identity in person / via official TFCO channel.
        </label>
        <div class="fld" style="margin-top:8px"><label>Reason (Audit Log)</label><input type="text" id="amr_reason" value="User requested password reset"></div>
        <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn" onclick="window.TFCO.closeModal()">Cancel</button>
          <button type="button" class="btn primary" id="amrSendBtn">Send Reset Link</button>
        </div>
      </div>
    `);
    const pSel = document.getElementById('amr_purp');
    pSel.addEventListener('change', () => { document.getElementById('amrIdWrap').style.display = (pSel.value === 'assisted-recovery') ? 'flex' : 'none'; });
    document.getElementById('amrSendBtn').addEventListener('click', async () => {
      try {
        const res = await api(`/api/admin/users/${encodeURIComponent(u.id)}/reset-link`, {
          method: 'POST',
          body: JSON.stringify({
            purpose: pSel.value,
            expiryHours: Number(document.getElementById('amr_hrs').value || 2),
            identityVerified: document.getElementById('amr_idver').checked,
            reason: document.getElementById('amr_reason').value.trim(),
            baseUrl: window.location.origin
          })
        });
        closeModal();
        showGeneratedLinkModal('Single-Use Password Reset Link Ready', res.link, res.expiresAtPkt, res.email, 'Existing password remains unchanged until the employee completes verification and sets a new password via this single-use link.');
        renderLoginMgmtTab(document.getElementById('rbacSubHost'));
      } catch (err) { showToast(err.message || 'Reset failed.', true); }
    });
  }

  function openManageAccountModal(uid) {
    const u = ui.users.find(x => x.id === uid);
    if (!u) return;
    showModal(`
      <div style="max-width:560px;width:92vw">
        <h2 style="margin-top:0">Manage User Account</h2>
        <div class="card" style="padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;margin-bottom:12px;font-size:13px">
          <div><b>Employee:</b> ${esc(u.fullName)} (<span class="mono">${esc(u.staffId)}</span> · <span class="mono">${esc(u.username)}</span>)</div>
          <div><b>Account:</b> <span class="pill ${u.accountStatus === 'Active' ? 'good' : 'warn'}">${esc(u.accountStatus)}</span> · <b>Password:</b> <span class="pill">${esc(u.passwordStatus)}</span></div>
          <div><b>Last Login:</b> ${esc(u.lastLoginPkt || 'Never')} · <b>Active Sessions:</b> ${u.activeSessions || 0}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn small primary" id="ammResetBtn">Reset Password / Setup Link</button>
          ${u.activeToken ? `<button type="button" class="btn small warn" id="ammRevTokBtn">Revoke Unused Link</button>` : `<button type="button" class="btn small" disabled>No Unused Link Active</button>`}
          ${u.accountStatus !== 'Active' ? `<button type="button" class="btn small good" data-amstat="activate">Activate / Reactivate Account</button>` : `<button type="button" class="btn small warn" data-amstat="suspend">Suspend Account</button>`}
          ${u.accountStatus !== 'Inactive' ? `<button type="button" class="btn small danger" data-amstat="deactivate">Deactivate Account</button>` : `<button type="button" class="btn small good" data-amstat="reactivate">Reactivate Account</button>`}
          <button type="button" class="btn small" data-amstat="requireReset">Require Password Reset</button>
          <button type="button" class="btn small" data-amstat="revokeSessions">Revoke Active Sessions</button>
          <button type="button" class="btn small" id="ammPermsBtn">View Permissions</button>
          <button type="button" class="btn small" id="ammHistBtn">View Login History</button>
        </div>
        <div style="margin-top:12px;text-align:right"><button type="button" class="btn" onclick="window.TFCO.closeModal()">Close</button></div>
      </div>
    `);
    document.getElementById('ammResetBtn').addEventListener('click', () => { closeModal(); openResetConfirmModal(u.id); });
    const rt = document.getElementById('ammRevTokBtn');
    if (rt) rt.addEventListener('click', async () => {
      await api(`/api/admin/users/${encodeURIComponent(u.id)}/revoke-token`, { method:'POST', body:'{}' });
      closeModal(); showToast('Unused password link revoked.'); renderLoginMgmtTab(document.getElementById('rbacSubHost'));
    });
    document.querySelectorAll('[data-amstat]').forEach(btn => btn.addEventListener('click', async () => {
      const action = btn.getAttribute('data-amstat');
      const reason = prompt(`Enter reason for "${action}" on ${u.fullName}:`) || `Admin action: ${action}`;
      try {
        const r = await api(`/api/admin/users/${encodeURIComponent(u.id)}/status`, { method:'POST', body:JSON.stringify({ action, reason }) });
        closeModal();
        showToast(`Account updated (${r.accountStatus}; ${r.revokedSessions} session(s) revoked).`);
        renderLoginMgmtTab(document.getElementById('rbacSubHost'));
      } catch (err) { showToast(err.message || 'Action failed.', true); }
    }));
    document.getElementById('ammPermsBtn').addEventListener('click', () => {
      closeModal();
      const btn = document.querySelector('#rbacSubNavBar button[data-rbtab="checklist"]');
      if (btn) btn.click();
    });
    document.getElementById('ammHistBtn').addEventListener('click', () => {
      closeModal();
      ui.histEmp = u.id;
      const btn = document.querySelector('#rbacSubNavBar button[data-rbtab="authhist"]');
      if (btn) btn.click();
    });
  }

  // =========================================================================
  // 3. AUTHENTICATION HISTORY AUDIT LOG TAB
  // =========================================================================
  async function renderAuthHistoryTab(host) {
    if (!state.user || state.user.role !== 'Administrator') {
      host.innerHTML = `<div class="body"><div class="banner err">Administrator access required.</div></div>`;
      return;
    }
    const qs = new URLSearchParams();
    if (ui.histEmp) qs.set('employeeId', ui.histEmp);
    if (ui.histAct) qs.set('action', ui.histAct);
    const res = await api('/api/admin/auth-history?' + qs.toString());
    const list = toArr(res.history);
    host.innerHTML = `
      <div class="panel-head">
        <div><h2>Authentication History <span class="pill err" style="font-size:10px">Administrator Only</span></h2><div class="sub">Permanent audit trail of account creation, setup/reset links, status changes, session revocations, and logins. Passwords and raw tokens are never logged.</div></div>
        <button type="button" class="btn small" id="amHistClearBtn">Show All</button>
      </div>
      <div class="body"><div class="scroll"><table class="tbl">
        <thead><tr><th>Date &amp; Time (PKT)</th><th>Employee ID &amp; Username</th><th>Action</th><th>Initiated By</th><th>Result</th><th>Reason</th></tr></thead>
        <tbody>${list.map(h => `<tr>
          <td class="mono" style="white-space:nowrap">${esc(h.dateTimePkt)}</td>
          <td><span class="mono"><b>${esc(h.staffId || '')}</b></span> · ${esc(h.username)}</td>
          <td><span class="pill ${h.action.includes('FAILED') || h.action.includes('SUSPEND') || h.action.includes('DEACT') ? 'err' : 'good'}">${esc(h.action)}</span></td>
          <td>${esc(h.initiatedBy)}</td>
          <td>${esc(h.result)}</td>
          <td class="meta">${esc(h.reason || '—')}</td>
        </tr>`).join('') || '<tr><td colspan="6" class="empty">No authentication events recorded yet.</td></tr>'}</tbody>
      </table></div></div>
    `;
    document.getElementById('amHistClearBtn').addEventListener('click', () => { ui.histEmp = ''; ui.histAct = ''; renderAuthHistoryTab(host); });
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-amact]');
    if (!el) return;
    const act = el.getAttribute('data-amact');
    const arg = el.getAttribute('data-arg') || '';
    if (act === 'manage') openManageAccountModal(arg);
    else if (act === 'reset') openResetConfirmModal(arg);
  });

  return { renderLoginMgmtTab, renderAuthHistoryTab, ensureSelfChangePasswordBtn };
})();
