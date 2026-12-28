/* TANVEER FAISAL & CO. — Google Sheets Integration, Daily Resource Planning & Budget vs Actual (planning_sync.js) */
window.TFCO_PLAN = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, uid, num, fmtNum, toISO, todayISO, fmtDate, can, userName, showToast, showModal, closeModal, api, loadDb, saveDb } = T;

  const pui = {
    sub: 'daily', // daily | avail | bva | sync | dash
    dept: 'all',
    dateFilter: '',
    empFilter: '',
    bvaMode: 'emp' // emp | client | dept
  };

  function isOnApprovedLeave(empId, isoDate) {
    return (state.db.leaveApplications || []).some(l => l.employeeId === empId && l.status === 'Approved' && isoDate >= l.startDate && isoDate <= l.endDate);
  }

  function renderPlanning() {
    const db = state.db;
    const gs = db.settings.googleSync || {};
    const logs = db.googleSyncLogs || [];
    const lastLog = logs[0] || null;
    const allPlans = (db.dailyPlanning || []).slice().sort((a, b) => (b.planningDate || '').localeCompare(a.planningDate || ''));
    const canSync = ['Administrator','Partner','Executive Director','Manager','Supervisor'].includes(state.user && state.user.role);
    let body = '';

    if (pui.sub === 'daily') {
      const rows = allPlans.filter(p => {
        if (pui.dept !== 'all' && !(p.department || '').toLowerCase().includes(pui.dept.toLowerCase())) return false;
        if (pui.dateFilter && p.planningDate !== pui.dateFilter) return false;
        if (pui.empFilter && p.employeeId !== pui.empFilter) return false;
        return true;
      });
      body = `
        <div class="row2" style="flex-wrap:wrap;gap:10px">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <div class="filters">
              ${[['all','All Depts'],['Audit','Audit'],['Advisory','Advisory'],['Tax','Tax']]
                .map(([k, l]) => `<button type="button" class="chip" data-act="pl-dept" data-arg="${k}" aria-pressed="${pui.dept === k}">${l}</button>`).join('')}
            </div>
            <input type="date" id="plDateF" value="${esc(pui.dateFilter)}" style="width:auto;min-height:32px;font-size:13px">
            <select id="plEmpF" style="width:auto;min-height:32px;font-size:13px">
              <option value="">All Employees</option>
              ${(db.users || []).filter(u => u.active !== false).map(u => `<option value="${esc(u.id)}"${pui.empFilter === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
            ${pui.dateFilter || pui.empFilter ? '<button type="button" class="btn small" data-act="pl-clear">Clear</button>' : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${canSync ? '<button type="button" class="btn primary small" id="syncNowBtn" data-act="pl-sync-now">Sync Google Sheets Now</button>' : ''}
            ${canSync ? '<button type="button" class="btn small" data-act="pl-add-modal">+ Manual Plan</button>' : ''}
          </div>
        </div>
        <div class="meta">
          Last Sync: <b>${lastLog ? esc(lastLog.timestamp.replace('T', ' ').slice(0, 19)) + ' UTC (' + lastLog.added + ' added, ' + lastLog.updated + ' updated)' : 'Not synced yet'}</b>
          · Daily Auto-Sync: <b>${esc(gs.syncTimePkt || '08:00')} PKT</b> · Source: <span class="mono">${esc(gs.planningSheetId || '')}</span>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Date</th><th>Staff</th><th>Dept</th><th>Client</th><th>Today's Target / Deliverable</th><th class="n">Budget Hrs</th><th class="n">Actual Hrs</th><th>Bottlenecks / Notes</th><th>Status</th></tr></thead>
          <tbody>${rows.length ? rows.slice(0, 200).map(p => {
            const onLv = p.employeeId && isOnApprovedLeave(p.employeeId, p.planningDate);
            return `<tr>
              <td class="mono">${fmtDate(p.planningDate)}</td>
              <td><b>${esc(p.employeeName)}</b>${p.staffId ? `<div class="meta mono">${esc(p.staffId)}</div>` : '<div class="meta" style="color:var(--warn)">Unmatched</div>'}${onLv ? '<span class="pill crit">On Leave!</span>' : ''}</td>
              <td><span class="tag">${esc(p.department || p.sourceTab)}</span></td>
              <td>${esc(p.clientName || '—')}</td>
              <td>${esc(p.assignmentDesc || '')}${p.yesterdayActual && p.yesterdayActual !== p.assignmentDesc ? `<div class="meta">Prev: ${esc(p.yesterdayActual)}</div>` : ''}</td>
              <td class="n"><b>${num(p.budgetedHours).toFixed(1)}</b></td>
              <td class="n">${num(p.actualHours).toFixed(1)}</td>
              <td class="meta">${esc(p.remarks || '')}</td>
              <td><span class="pill ${String(p.status).toLowerCase() === 'closed' ? 'good' : 'info'}">${esc(p.status || 'Open')}</span></td>
            </tr>`;
          }).join('') : '<tr><td colspan="9" class="empty">No planning rows loaded yet. Click "Sync Google Sheets Now" to import live Audit & Advisory rows.</td></tr>'}</tbody>
        </table></div>`;
    } else if (pui.sub === 'avail') {
      const targetDate = pui.dateFilter || (allPlans[0] ? allPlans[0].planningDate : todayISO());
      const stdHrs = num(gs.standardDailyHrs || 8);
      const staff = (db.users || []).filter(u => u.active !== false && !u.deleted && u.role !== 'Administrator');
      const rows = staff.map(u => {
        const onLv = isOnApprovedLeave(u.id, targetDate);
        const avail = onLv ? 0 : stdHrs;
        const plans = allPlans.filter(p => p.planningDate === targetDate && (p.employeeId === u.id || (p.employeeName || '').toLowerCase() === (u.fullName || '').toLowerCase()));
        const bud = plans.reduce((s, p) => s + num(p.budgetedHours), 0);
        const unalloc = avail - bud;
        let badge = '<span class="pill mute">No Assignment</span>';
        if (onLv && plans.length > 0) badge = '<span class="pill crit">Assigned on Leave!</span>';
        else if (onLv) badge = '<span class="pill info">On Leave</span>';
        else if (bud > avail) badge = '<span class="pill crit">Overallocated</span>';
        else if (bud === avail && bud > 0) badge = '<span class="pill good">Fully Allocated</span>';
        else if (plans.length > 0) badge = '<span class="pill warn">Underutilized</span>';
        return { u, avail, bud, unalloc, plans, badge };
      });
      body = `
        <div class="row2">
          <div style="display:flex;gap:8px;align-items:center">
            <label class="meta"><b>Availability Date:</b></label>
            <input type="date" id="plDateF" value="${esc(targetDate)}" style="width:auto;min-height:32px">
          </div>
          <span class="meta">Standard daily working hours: <b>${stdHrs} hrs</b> (configurable in Sync Settings)</span>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Staff</th><th>Role</th><th class="n">Available Hrs</th><th class="n">Budgeted Hrs</th><th class="n">Unallocated</th><th>Assignments</th><th>Status</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td><b>${esc(r.u.fullName)}</b> <span class="meta mono">${esc(r.u.staffId || '')}</span></td>
            <td>${esc(r.u.role)}</td>
            <td class="n">${r.avail.toFixed(1)}</td><td class="n">${r.bud.toFixed(1)}</td>
            <td class="n" style="color:${r.unalloc < 0 ? 'var(--crit)' : 'inherit'}">${r.unalloc.toFixed(1)}</td>
            <td class="meta">${r.plans.map(p => esc(p.clientName || p.assignmentDesc)).join('; ') || '—'}</td>
            <td>${r.badge}</td>
          </tr>`).join('')}</tbody>
        </table></div>`;
    } else if (pui.sub === 'bva') {
      // Combine actuals from planning sheet Actual Hrs + CRM Time Entries (respecting server-filtered confidentiality!)
      const map = {};
      const addRec = (key, bud, act) => {
        if (!key) return;
        if (!map[key]) map[key] = { key, bud: 0, act: 0 };
        map[key].bud += num(bud); map[key].act += num(act);
      };
      for (const p of allPlans) {
        const k = pui.bvaMode === 'emp' ? (p.employeeName || 'Unassigned') : (pui.bvaMode === 'client' ? (p.clientName || 'Internal') : (p.department || 'General'));
        addRec(k, p.budgetedHours, p.actualHours);
      }
      for (const te of (db.timeEntries || [])) {
        const k = pui.bvaMode === 'emp' ? userName(te.employeeId) : (pui.bvaMode === 'client' ? (te.clientId ? T.clientName(te.clientId) : 'Internal') : 'Timesheet');
        addRec(k, 0, te.totalHours);
      }
      const rows = Object.values(map).sort((a, b) => (b.bud + b.act) - (a.bud + a.act));
      body = `
        <div class="filters">
          ${[['emp','Employee-Wise'],['client','Client-Wise'],['dept','Department-Wise']]
            .map(([k, l]) => `<button type="button" class="chip" data-act="pl-bva" data-arg="${k}" aria-pressed="${pui.bvaMode === k}">${l}</button>`).join('')}
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>${pui.bvaMode === 'emp' ? 'Employee' : (pui.bvaMode === 'client' ? 'Client' : 'Department')}</th><th class="n">Budgeted Hrs</th><th class="n">Actual Hrs</th><th class="n">Variance (Bud − Act)</th><th class="n">Budget Utilization %</th><th>Alert</th></tr></thead>
          <tbody>${rows.length ? rows.map(r => {
            const v = r.bud - r.act;
            const util = r.bud > 0 ? Math.round((r.act / r.bud) * 100) : (r.act > 0 ? 999 : 0);
            const alert = r.bud === 0 && r.act > 0 ? '<span class="pill warn">Unplanned Work</span>' : (v < 0 ? '<span class="pill crit">Budget Overrun</span>' : (r.bud > 0 && r.act === 0 ? '<span class="pill info">No Actuals Logged</span>' : '<span class="pill good">On Track</span>'));
            return `<tr>
              <td><b>${esc(r.key)}</b></td>
              <td class="n">${r.bud.toFixed(2)}</td><td class="n">${r.act.toFixed(2)}</td>
              <td class="n" style="color:${v < 0 ? 'var(--crit)' : 'var(--good)'}">${v.toFixed(2)}</td>
              <td class="n">${r.bud > 0 ? util + '%' : 'N/A'}</td>
              <td>${alert}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="6" class="empty">Sync Google Sheets or log time entries to view Budget vs Actual variance.</td></tr>'}</tbody>
        </table></div>`;
    } else {
      // Sync Logs & Configuration
      body = `
        <fieldset>
          <legend>Google Workspace Configuration (Read-Only One-Way Sync Default)</legend>
          <div class="grid">
            <div class="fld"><label>Audit &amp; Advisory Sheet ID</label><input id="gs_sheet" value="${esc(gs.planningSheetId || '')}"${!can('settings') ? ' disabled' : ''}></div>
            <div class="fld"><label>Tax Daily Tasksheet ID</label><input id="gs_taxsheet" value="${esc(gs.taxSheetId || '161rWAFjhYgdF8DFuRnIfH4OuZ834Pak2rMyWmI3Ckgk')}"${!can('settings') ? ' disabled' : ''}></div>
            <div class="fld"><label>Timesheets Drive Folder ID</label><input id="gs_folder" value="${esc(gs.timesheetFolderId || '')}"${!can('settings') ? ' disabled' : ''}></div>
            <div class="fld"><label>Daily Sync Time (PKT)</label><input id="gs_time" type="time" value="${esc(gs.syncTimePkt || '08:00')}"${!can('settings') ? ' disabled' : ''}></div>
            <div class="fld"><label>Standard Working Hrs / Day</label><input id="gs_std" type="number" min="1" max="16" step="0.5" value="${esc(gs.standardDailyHrs || 8)}"${!can('settings') ? ' disabled' : ''}></div>
          </div>
          ${can('settings') ? '<div style="margin-top:10px;display:flex;gap:8px"><button type="button" class="btn primary small" data-act="gs-save">Save Sync Settings</button><button type="button" class="btn small" data-act="pl-sync-now">Run Live Sync Now</button></div>' : ''}
        </fieldset>
        <fieldset>
          <legend>Import Employee Timesheet File from Google Drive (.xlsx / .csv)</legend>
          <div class="meta" style="margin-bottom:6px">Download any employee timesheet from your Drive folder and upload here to import actual hours with automatic duplicate detection (until Google Drive OAuth is connected).</div>
          <input type="file" id="tsDriveFile" accept=".xlsx,.xls,.csv" style="max-width:420px">
        </fieldset>
        <fieldset>
          <legend>Google Synchronization History (${logs.length})</legend>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Timestamp (UTC)</th><th>Source</th><th>Status</th><th class="n">Added</th><th class="n">Updated</th><th>Unmatched Staff / Clients</th></tr></thead>
            <tbody>${logs.length ? logs.map(l => `<tr>
              <td class="mono">${esc((l.timestamp || '').replace('T', ' ').slice(0, 19))}</td>
              <td>${esc(l.source)}</td>
              <td><span class="pill ${l.status === 'Success' ? 'good' : 'warn'}">${esc(l.status)}</span></td>
              <td class="n">${l.added}</td><td class="n">${l.updated}</td>
              <td class="meta">${(l.unmatchedEmployees||[]).length ? `Staff: ${esc(l.unmatchedEmployees.join(', '))} ` : ''}${(l.unmatchedClients||[]).length ? `Clients (${l.unmatchedClients.length}): ${esc(l.unmatchedClients.slice(0,4).join(', '))}` : 'All matched'}</td>
            </tr>`).join('') : '<tr><td colspan="6" class="empty">No sync runs logged yet.</td></tr>'}</tbody>
          </table></div>
        </fieldset>`;
    }

    document.getElementById('planPanel').innerHTML = `
      <div class="panel-head">
        <div><h2>Daily Resource Planning, Google Sync &amp; Budget vs Actual</h2><div class="sub">Live Google Sheets integration (Audit, Advisory, Tax), staff availability &amp; budgeted vs actual hours variance.</div></div>
        <div class="filters">
          ${[['daily','Daily Planning'],['avail','Staff Availability'],['bva','Budget vs Actual'],['sync','Google Sync & Logs']]
            .map(([k, l]) => `<button type="button" class="chip" data-act="pl-sub" data-arg="${k}" aria-pressed="${pui.sub === k}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="body">${body}</div>`;
  }

  const PLAN_REPORTS = {
    planning: [
      ['pl-daily', 'Daily Staff Planning'],
      ['pl-emp-bud', 'Employee-Wise Budgeted Hours'],
      ['pl-dept-bud', 'Department-Wise Budgeted Hours'],
      ['pl-bva-emp', 'Budget vs Actual (Employee)'],
      ['pl-bva-cli', 'Budget vs Actual (Client)'],
      ['pl-overalloc', 'Overallocated Staff'],
      ['pl-unmatched', 'Unmatched Clients / Staff'],
      ['pl-synclogs', 'Google Sync History']
    ]
  };

  function getPlanReportData(tab) {
    const db = state.db;
    const plans = db.dailyPlanning || [];
    if (tab === 'pl-daily') return { title:'Daily Staff Planning Report', headers:['Date','Staff','Dept','Client','Assignment','Budget Hrs','Actual Hrs','Status'], rows:plans.map(p=>[fmtDate(p.planningDate),p.employeeName,p.department,p.clientName,p.assignmentDesc,num(p.budgetedHours),num(p.actualHours),p.status]) };
    if (tab === 'pl-emp-bud' || tab === 'pl-bva-emp') {
      const m = {};
      for (const p of plans) { const k = p.employeeName || 'Unknown'; if (!m[k]) m[k] = { b:0, a:0 }; m[k].b += num(p.budgetedHours); m[k].a += num(p.actualHours); }
      return { title: tab === 'pl-emp-bud' ? 'Employee-Wise Budgeted Hours' : 'Employee Budget vs Actual Hours', headers:['Employee','Budgeted Hrs','Actual Hrs','Variance','Utilization %'],
        rows: Object.entries(m).map(([k, v]) => [k, v.b, v.a, v.b - v.a, v.b > 0 ? Math.round((v.a / v.b) * 100) : 0]) };
    }
    if (tab === 'pl-dept-bud') {
      const m = {};
      for (const p of plans) { const k = p.department || 'General'; if (!m[k]) m[k] = { b:0, a:0, c:0 }; m[k].b += num(p.budgetedHours); m[k].a += num(p.actualHours); m[k].c++; }
      return { title:'Department-Wise Budgeted Hours', headers:['Department','Assignments','Budgeted Hrs','Actual Hrs','Variance'], rows:Object.entries(m).map(([k,v])=>[k,v.c,v.b,v.a,v.b-v.a]) };
    }
    if (tab === 'pl-bva-cli') {
      const m = {};
      for (const p of plans) { const k = p.clientName || 'Internal'; if (!m[k]) m[k] = { b:0, a:0 }; m[k].b += num(p.budgetedHours); m[k].a += num(p.actualHours); }
      return { title:'Client-Wise Budget vs Actual Hours', headers:['Client','Budgeted Hrs','Actual Hrs','Variance'], rows:Object.entries(m).map(([k,v])=>[k,v.b,v.a,v.b-v.a]) };
    }
    if (tab === 'pl-overalloc') {
      const std = num((db.settings.googleSync || {}).standardDailyHrs || 8);
      const byDayEmp = {};
      for (const p of plans) { const k = `${p.planningDate}|${p.employeeName}`; byDayEmp[k] = (byDayEmp[k] || 0) + num(p.budgetedHours); }
      const rows = Object.entries(byDayEmp).filter(([, h]) => h > std).map(([k, h]) => { const [d, e] = k.split('|'); return [fmtDate(d), e, std, h, h - std]; });
      return { title:'Overallocated Staff Report', headers:['Date','Employee','Available Hrs','Budgeted Hrs','Excess Hrs'], rows };
    }
    if (tab === 'pl-unmatched') {
      const rows = plans.filter(p => !p.employeeId || (p.clientName && !p.clientId)).map(p => [fmtDate(p.planningDate), p.employeeName, p.employeeId ? 'Matched' : 'Unmatched', p.clientName, p.clientId ? 'Matched' : 'Unmatched']);
      return { title:'Unmatched Staff & Clients from Google Sheets', headers:['Date','Staff Name','Staff Match','Client Name','Client Match'], rows };
    }
    if (tab === 'pl-synclogs') {
      return { title:'Google Drive / Sheets Synchronization Report', headers:['Timestamp','Source','Status','Added','Updated','Errors'], rows:(db.googleSyncLogs||[]).map(l=>[l.timestamp,l.source,l.status,l.added,l.updated,(l.errors||[]).join('; ')]) };
    }
    return null;
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !el.dataset.act) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';

    if (act === 'pl-sub') { pui.sub = arg; renderPlanning(); }
    if (act === 'pl-dept') { pui.dept = arg; renderPlanning(); }
    if (act === 'pl-bva') { pui.bvaMode = arg; renderPlanning(); }
    if (act === 'pl-clear') { pui.dateFilter = ''; pui.empFilter = ''; renderPlanning(); }
    if (act === 'pl-sync-now') {
      el.disabled = true; el.textContent = 'Syncing...';
      try {
        const res = await api('/api/sync/google', { method: 'POST' });
        await loadDb();
        T.renderHeader(); renderPlanning();
        showToast(`Google Sheets synced: ${res.added || 0} added, ${res.updated || 0} updated.`);
      } catch (err) {
        showToast(`Sync failed: ${err.message}`);
        el.disabled = false; el.textContent = 'Sync Google Sheets Now';
      }
    }
    if (act === 'gs-save') {
      state.db.settings.googleSync = Object.assign({}, state.db.settings.googleSync, {
        planningSheetId: document.getElementById('gs_sheet').value.trim(),
        taxSheetId: document.getElementById('gs_taxsheet').value.trim(),
        timesheetFolderId: document.getElementById('gs_folder').value.trim(),
        syncTimePkt: document.getElementById('gs_time').value || '08:00',
        standardDailyHrs: num(document.getElementById('gs_std').value) || 8
      });
      await saveDb('GOOGLE_SYNC_CONFIG', 'settings', 'googleSync', 'Updated Google Sheets sync settings');
      showToast('Google Sync settings saved.');
    }
    if (act === 'pl-add-modal') {
      showModal(`<div role="dialog" aria-modal="true"><h3>Add Daily Planning Record</h3>
        <div class="grid" style="margin-top:10px">
          <div class="fld"><label>Planning Date</label><input id="mp_dt" type="date" value="${todayISO()}"></div>
          <div class="fld"><label>Employee</label><select id="mp_emp">${(state.db.users||[]).filter(u=>u.active!==false).map(u=>`<option value="${esc(u.id)}">${esc(u.fullName)} (${esc(u.staffId||'')})</option>`).join('')}</select></div>
          <div class="fld"><label>Department</label><select id="mp_dept"><option>Audit</option><option>Advisory</option><option>Tax</option></select></div>
          <div class="fld"><label>Client Name</label><input id="mp_cli" placeholder="Client name"></div>
          <div class="fld"><label>Budgeted Hours</label><input id="mp_bh" type="number" step="0.5" value="4"></div>
          <div class="fld"><label>Status</label><select id="mp_st"><option>Open</option><option>Closed</option></select></div>
          <div class="fld" style="grid-column:1/-1"><label>Assignment / Target Deliverable</label><input id="mp_desc"></div>
          <div class="fld" style="grid-column:1/-1"><label>Remarks / Bottlenecks</label><input id="mp_rem"></div>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-act="modal-close">Cancel</button><button type="button" class="btn primary" data-act="pl-add-save">Save Plan</button></div></div>`);
    }
    if (act === 'pl-add-save') {
      const empId = document.getElementById('mp_emp').value;
      const u = (state.db.users || []).find(x => x.id === empId) || {};
      state.db.dailyPlanning.unshift({
        id: uid('pln'), sourceKey: '', sourceTab: 'Manual',
        planningDate: document.getElementById('mp_dt').value, employeeId: empId, staffId: u.staffId || '',
        employeeName: u.fullName || '', department: document.getElementById('mp_dept').value,
        clientId: '', clientName: document.getElementById('mp_cli').value.trim(),
        assignmentDesc: document.getElementById('mp_desc').value.trim(),
        budgetedHours: num(document.getElementById('mp_bh').value), actualHours: 0,
        status: document.getElementById('mp_st').value, remarks: document.getElementById('mp_rem').value.trim()
      });
      await saveDb('PLANNING_ADDED', 'dailyPlanning', empId, `Added daily plan for ${u.fullName}`);
      closeModal(); renderPlanning(); showToast('Daily planning record saved.');
    }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'plDateF') { pui.dateFilter = t.value; renderPlanning(); return; }
    if (t.id === 'plEmpF') { pui.empFilter = t.value; renderPlanning(); return; }
    if (t.id === 'tsDriveFile' && t.files && t.files[0]) {
      const file = t.files[0];
      let rows = [];
      if (window.XLSX && /\.(xlsx|xls)$/i.test(file.name)) {
        const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      } else {
        rows = (await file.text()).split(/\r?\n/).filter(Boolean).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '').trim()));
      }
      let added = 0;
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i]; if (!r || r.length < 3) continue;
        const hrs = num(r[3] || r[4]); if (hrs <= 0) continue;
        state.db.timeEntries.push({
          id: uid('te'), employeeId: state.user ? state.user.id : '', workDate: todayISO(),
          clientId: '', engagementId: '', taskId: '', description: String(r[2] || r[1] || 'Imported timesheet entry'),
          startTime: '09:00', endTime: '17:00', breakMins: 0, totalHours: hrs, billable: true, remarks: `Imported from ${file.name}`
        });
        added++;
      }
      await saveDb('TIMESHEET_IMPORTED', 'timeEntry', file.name, `Imported ${added} row(s) from ${file.name}`);
      showToast(`Imported ${added} timesheet row(s) from ${file.name}.`);
      t.value = '';
    }
  });

  function renderTab(tab) { if (tab === 'plan') renderPlanning(); }
  return { renderTab, PLAN_REPORTS, getPlanReportData };
})();
