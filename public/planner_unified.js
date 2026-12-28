/* TANVEER FAISAL & CO. — Unified Planner: Reliable Task Management + Staff Meeting & Availability Calendar
 * Phase 5: Fixes Task Persistence (direct /api/tasks DB save, all 16 fields, 6 Task Views, filters, history)
 * Phase 6-7: Unified Staff Calendar (Confirmed Meetings vs Planned Workload vs Approved Leave) + Find Available Time
 */
window.TFCO_PLANNER = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api, loadDb, clientName } = T;

  const ui = {
    // Tasks state
    tasks: null,
    taskView: 'all', // 'all' | 'mine' | 'assignedByMe' | 'dept' | 'client' | 'eng'
    taskSearch: '',
    taskFilterStatus: 'All',
    taskFilterPriority: 'All',
    taskFilterEmp: '',
    selectedTaskId: null,
    // Calendar state
    calView: 'month', // 'month' | 'week' | 'day'
    calDate: new Date().toISOString().slice(0, 10),
    calEmpFilter: '',
    calData: null,
    availResult: null,
    availParticipants: [],
    availDuration: 60
  };

  // =========================================================================
  // 1. RELIABLE TASK MANAGEMENT (Planner -> Tasks)
  // =========================================================================
  async function loadTasks(force) {
    if (ui.tasks && !force) return ui.tasks;
    ui.tasks = await api('/api/tasks');
    return ui.tasks;
  }

  async function renderTasksTab() {
    const sec = document.getElementById('v-task');
    if (!sec) return;
    try { await loadTasks(true); } catch (err) {
      sec.innerHTML = `<div class="panel"><div class="body"><div class="banner err">Failed to load tasks: ${esc(err.message)}</div></div></div>`;
      return;
    }

    const all = ui.tasks || [];
    const users = (state.db && state.db.users) ? state.db.users.filter(u => u.active !== false) : [];
    const me = state.user || {};
    const q = (ui.taskSearch || '').trim().toLowerCase();

    const filtered = all.filter(t => {
      if (ui.taskView === 'mine' && t.assignedTo !== me.id) return false;
      if (ui.taskView === 'assignedByMe' && t.assignedBy !== me.id) return false;
      if (ui.taskView === 'dept' && me.department && t.department !== me.department) return false;
      if (ui.taskView === 'client' && !t.clientId) return false;
      if (ui.taskView === 'eng' && !t.engagementId) return false;
      if (ui.taskFilterStatus !== 'All' && t.status !== ui.taskFilterStatus) return false;
      if (ui.taskFilterPriority !== 'All' && t.priority !== ui.taskFilterPriority) return false;
      if (ui.taskFilterEmp && t.assignedTo !== ui.taskFilterEmp) return false;
      if (q) {
        const hay = `${t.id} ${t.title} ${t.description || ''} ${clientName(t.clientId)} ${t.assignedToName || ''} ${t.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const today = new Date().toISOString().slice(0, 10);
    const overdueCnt = all.filter(t => t.dueDate && t.dueDate < today && !['Completed', 'Approved'].includes(t.status)).length;
    const myCnt = all.filter(t => t.assignedTo === me.id).length;

    sec.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>Planner — Task Management (${all.length} Saved Tasks)</h2>
            <div class="sub">Direct database persistence · Duplicate prevention · Full audit history · Linked to Clients, Engagements &amp; Calendar</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn small primary" data-act="ptask-new-modal">+ New Task</button>
            <button type="button" class="btn small" data-act="ptask-refresh">Refresh List</button>
          </div>
        </div>
        <div class="body">
          <div class="cols" style="margin-bottom:12px">
            <div class="tile"><b>${all.length}</b><span>All Authorized Tasks</span></div>
            <div class="tile info"><b>${myCnt}</b><span>My Tasks</span></div>
            <div class="tile crit"><b>${overdueCnt}</b><span>Overdue Tasks</span></div>
            <div class="tile good"><b>${all.filter(t => ['Completed','Approved'].includes(t.status)).length}</b><span>Completed / Approved</span></div>
          </div>

          <div class="filters" style="margin-bottom:10px">
            ${[['all','All Authorized Tasks'],['mine','My Tasks'],['assignedByMe','Assigned by Me'],['dept','Department Tasks'],['client','Client Tasks'],['eng','Engagement Tasks']].map(([k, l]) => `
              <button type="button" class="chip" data-act="ptask-view" data-arg="${k}" aria-pressed="${ui.taskView === k ? 'true' : 'false'}">${l}</button>
            `).join('')}
          </div>

          <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <input type="search" id="ptaskSearch" value="${esc(ui.taskSearch)}" placeholder="Search tasks by title, ID, client, assignee..." style="flex:1;min-width:220px">
            <select id="ptaskEmpSel"><option value="">All Employees</option>${users.map(u => `<option value="${esc(u.id)}"${ui.taskFilterEmp === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}</select>
            <select id="ptaskPriSel">${['All','High','Medium','Low'].map(p => `<option value="${p}"${ui.taskFilterPriority === p ? ' selected' : ''}>Priority: ${p}</option>`).join('')}</select>
            <select id="ptaskStSel">${['All','Not Started','In Progress','Awaiting Client','Pending Review','Completed','Approved','Overdue'].map(s => `<option value="${s}"${ui.taskFilterStatus === s ? ' selected' : ''}>Status: ${s}</option>`).join('')}</select>
          </div>

          <div class="scroll"><table class="tbl">
            <thead><tr><th>Task ID &amp; Title</th><th>Client / Engagement</th><th>Assigned To / By</th><th>Dates (Start / Due)</th><th class="n">Hours (Bud / Act)</th><th>Priority &amp; Status</th><th>Action</th></tr></thead>
            <tbody>${filtered.length ? filtered.map(t => {
              const ov = t.dueDate && t.dueDate < today && !['Completed','Approved'].includes(t.status);
              return `<tr>
                <td><span class="mono meta">${esc(t.id)}</span><div><b>${esc(t.title)}</b></div><div class="meta">${esc((t.description || '').slice(0, 90))}</div></td>
                <td class="meta"><b>${esc(t.clientId ? clientName(t.clientId) : 'Internal / Firm')}</b><div>${esc(t.engagementId || 'General')}</div></td>
                <td class="meta"><b>${esc(t.assignedToName || t.assignedTo || '—')}</b><div>By: ${esc(t.assignedByName || t.assignedBy || '—')}</div></td>
                <td class="mono" style="font-size:12px">Start: ${esc(t.startDate || '—')}<div class="${ov ? 'crit' : ''}">Due: <b>${esc(t.dueDate || '—')}</b></div></td>
                <td class="n mono">${Number(t.budgetedHours || 0).toFixed(1)} / ${Number(t.actualHours || 0).toFixed(1)}</td>
                <td><span class="pill ${t.priority === 'High' ? 'crit' : t.priority === 'Medium' ? 'warn' : ''}">${esc(t.priority)}</span> <span class="pill ${['Completed','Approved'].includes(t.status) ? 'good' : 'info'}">${esc(t.status)}</span></td>
                <td style="white-space:nowrap">
                  <button type="button" class="btn small primary" data-act="ptask-edit-modal" data-arg="${esc(t.id)}">Edit / History</button>
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="7" class="empty">No tasks match your filters. Click <b>+ New Task</b> to create one.</td></tr>`}</tbody>
          </table></div>
        </div>
      </div>
    `;

    const sEl = document.getElementById('ptaskSearch');
    if (sEl) sEl.addEventListener('input', (e) => { ui.taskSearch = e.target.value; renderTasksTab(); const s2 = document.getElementById('ptaskSearch'); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } });
    document.getElementById('ptaskEmpSel').addEventListener('change', (e) => { ui.taskFilterEmp = e.target.value; renderTasksTab(); });
    document.getElementById('ptaskPriSel').addEventListener('change', (e) => { ui.taskFilterPriority = e.target.value; renderTasksTab(); });
    document.getElementById('ptaskStSel').addEventListener('change', (e) => { ui.taskFilterStatus = e.target.value; renderTasksTab(); });
  }

  function openTaskModal(taskId) {
    const existing = taskId ? (ui.tasks || []).find(t => t.id === taskId) : null;
    const t = existing || { title: '', description: '', clientId: '', engagementId: '', assignedTo: state.user ? state.user.id : '', startDate: new Date().toISOString().slice(0, 10), dueDate: '', priority: 'Medium', status: 'Not Started', budgetedHours: 0, actualHours: 0, completionPct: 0, remarks: '', history: [] };
    const clients = (state.db && state.db.clients) || [];
    const engs = (state.db && state.db.engagements) || [];
    const users = (state.db && state.db.users) ? state.db.users.filter(u => u.active !== false) : [];
    const hist = Array.isArray(t.history) ? [...t.history].reverse() : [];

    showModal(`
      <div style="max-width:780px;width:94vw">
        <h2 style="margin-top:0">${existing ? `Edit Task — ${esc(existing.id)}` : 'Create New Task'}</h2>
        <form id="ptaskForm">
          <div class="grid">
            <div class="fld" style="grid-column:1/-1"><label>Task Title *</label><input type="text" id="pt_title" value="${esc(t.title)}" required></div>
            <div class="fld"><label>Client (optional for internal tasks)</label><select id="pt_cid"><option value="">— Internal / Firm Task —</option>${clients.map(c => `<option value="${esc(c.id)}"${t.clientId === c.id ? ' selected' : ''}>${esc(c.name)} (${esc(c.id)})</option>`).join('')}</select></div>
            <div class="fld"><label>Engagement (optional)</label><select id="pt_eid"><option value="">— General —</option>${engs.map(e => `<option value="${esc(e.id)}"${t.engagementId === e.id ? ' selected' : ''}>${esc(e.code)} — ${esc(e.title)}</option>`).join('')}</select></div>
            <div class="fld"><label>Assigned Employee *</label><select id="pt_emp" required>${users.map(u => `<option value="${esc(u.id)}"${t.assignedTo === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}</select></div>
            <div class="fld"><label>Priority</label><select id="pt_pri">${['High','Medium','Low'].map(p => `<option${t.priority === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
            <div class="fld"><label>Start Date</label><input type="date" id="pt_start" value="${esc(t.startDate || '')}"></div>
            <div class="fld"><label>Due Date</label><input type="date" id="pt_due" value="${esc(t.dueDate || '')}"></div>
            <div class="fld"><label>Status</label><select id="pt_st">${['Not Started','In Progress','Awaiting Client','Pending Review','Completed','Approved'].map(s => `<option${t.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="fld"><label>Completion (%)</label><input type="number" min="0" max="100" id="pt_pct" value="${esc(t.completionPct || 0)}"></div>
            <div class="fld"><label>Budgeted Hours</label><input type="number" min="0" step="0.5" id="pt_bh" value="${esc(t.budgetedHours || 0)}"></div>
            <div class="fld"><label>Actual Hours</label><input type="number" min="0" step="0.25" id="pt_ah" value="${esc(t.actualHours || 0)}"></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Description</label><textarea id="pt_desc" rows="2">${esc(t.description || '')}</textarea></div>
          <div class="fld" style="margin-top:8px"><label>Remarks</label><input type="text" id="pt_rem" value="${esc(t.remarks || '')}"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="submit" class="btn primary" id="pt_submit_btn">${existing ? 'Save Changes' : 'Save Task to Database'}</button>
            <button type="button" class="btn" data-act="modal-close">Cancel</button>
          </div>
        </form>
        ${hist.length ? `<div class="dash-card" style="margin-top:12px"><h3>Task History (${hist.length})</h3><div class="scroll" style="max-height:150px"><table class="tbl"><thead><tr><th>Timestamp</th><th>User</th><th>Activity</th></tr></thead><tbody>${hist.map(h => `<tr><td class="mono">${esc((h.ts||'').slice(0,19).replace('T',' '))}</td><td>${esc(h.by)}</td><td class="meta">${esc(h.note)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      </div>
    `);

    document.getElementById('ptaskForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('pt_submit_btn');
      if (btn) btn.disabled = true;
      const payload = {
        title: document.getElementById('pt_title').value.trim(),
        clientId: document.getElementById('pt_cid').value,
        engagementId: document.getElementById('pt_eid').value,
        assignedTo: document.getElementById('pt_emp').value,
        priority: document.getElementById('pt_pri').value,
        startDate: document.getElementById('pt_start').value,
        dueDate: document.getElementById('pt_due').value,
        status: document.getElementById('pt_st').value,
        completionPct: Number(document.getElementById('pt_pct').value || 0),
        budgetedHours: Number(document.getElementById('pt_bh').value || 0),
        actualHours: Number(document.getElementById('pt_ah').value || 0),
        description: document.getElementById('pt_desc').value.trim(),
        remarks: document.getElementById('pt_rem').value.trim()
      };
      try {
        if (existing) {
          await api(`/api/tasks/${encodeURIComponent(existing.id)}`, { method: 'PUT', body: JSON.stringify(payload) });
          showToast('Task updated and saved permanently.');
        } else {
          await api('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
          showToast('Task created and saved permanently to database.');
        }
        closeModal();
        await loadDb();
        await renderTasksTab();
      } catch (err) {
        if (btn) btn.disabled = false;
        showToast(err.message || 'Failed to save task.', true);
      }
    });
  }

  // =========================================================================
  // 2. UNIFIED STAFF CALENDAR (MONTHLY / WEEKLY / DAILY) & FIND AVAILABLE TIME
  // =========================================================================
  function pad2(n) { return String(n).padStart(2, '0'); }
  function isoFromDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function dateFromIso(s) {
    const [y, m, d] = String(s || new Date().toISOString().slice(0, 10)).slice(0, 10).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function getCalendarRange() {
    const anchor = dateFromIso(ui.calDate);
    if (ui.calView === 'day') {
      const iso = isoFromDate(anchor);
      return { startDate: iso, endDate: iso, label: anchor.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), days: [anchor] };
    }
    if (ui.calView === 'week') {
      const dow = (anchor.getDay() + 6) % 7; // Monday = 0
      const mon = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - dow);
      const days = [];
      for (let i = 0; i < 7; i++) days.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
      const sun = days[6];
      return {
        startDate: isoFromDate(mon), endDate: isoFromDate(sun),
        label: `${mon.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${sun.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
        days
      };
    }
    // Monthly grid (Monday-start 35 or 42 cells)
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const last  = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const startDow = (first.getDay() + 6) % 7;
    const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - startDow);
    const totalCells = (startDow + last.getDate()) > 35 ? 42 : 35;
    const days = [];
    for (let i = 0; i < totalCells; i++) days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
    return {
      startDate: isoFromDate(days[0]), endDate: isoFromDate(days[days.length - 1]),
      label: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      monthIdx: first.getMonth(),
      days
    };
  }

  function buildDayBuckets(d, days) {
    const map = {};
    days.forEach(dt => { map[isoFromDate(dt)] = { meetings: [], leave: [], plan: [], tasks: [] }; });
    (d.meetings || []).forEach(m => { if (map[m.date]) map[m.date].meetings.push(m); });
    (d.plannedWorkload || []).forEach(p => { if (map[p.planDate]) map[p.planDate].plan.push(p); });
    (d.tasksDue || []).forEach(t => { if (map[t.dueDate]) map[t.dueDate].tasks.push(t); });
    (d.approvedLeave || []).forEach(l => {
      days.forEach(dt => {
        const iso = isoFromDate(dt);
        if (l.startDate <= iso && l.endDate >= iso) map[iso].leave.push(l);
      });
    });
    Object.values(map).forEach(b => b.meetings.sort((a, b2) => String(a.startTime || '').localeCompare(String(b2.startTime || ''))));
    return map;
  }

  async function renderUnifiedCalendarTab() {
    const host = document.getElementById('calPanel');
    if (!host) return;
    const range = getCalendarRange();
    try {
      const qs = new URLSearchParams({ startDate: range.startDate, endDate: range.endDate, employeeId: ui.calEmpFilter });
      ui.calData = await api(`/api/calendar/unified?${qs.toString()}`);
    } catch (err) {
      host.innerHTML = `<div class="body"><div class="banner err">Failed to load unified calendar: ${esc(err.message)}</div></div>`;
      return;
    }

    const d = ui.calData;
    const users = (state.db && state.db.users) ? state.db.users.filter(u => u.active !== false) : [];
    const mtgs = d.meetings || [];
    const leave = d.approvedLeave || [];
    const plan = d.plannedWorkload || [];
    const tasksDue = d.tasksDue || [];
    const sync = d.syncStatus || {};
    const buckets = buildDayBuckets(d, range.days);
    const todayIso = isoFromDate(new Date());

    let gridHtml = '';
    if (ui.calView === 'month') {
      gridHtml = `
        <div class="pcal-month-grid">
          ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w => `<div class="pcal-dow">${w}</div>`).join('')}
          ${range.days.map(dt => {
            const iso = isoFromDate(dt);
            const b = buckets[iso] || { meetings: [], leave: [], plan: [], tasks: [] };
            const isOut = dt.getMonth() !== range.monthIdx;
            const isToday = iso === todayIso;
            const isSel = iso === ui.calDate;
            return `<div class="pcal-cell ${isOut ? 'out' : ''} ${isToday ? 'today' : ''} ${isSel ? 'sel' : ''}" data-act="pcal-pick-day" data-arg="${iso}">
              <div class="pcal-cell-head"><span>${dt.getDate()}</span>${b.meetings.length ? `<span class="pcal-dot-cnt">${b.meetings.length} mtg</span>` : ''}</div>
              <div class="pcal-cell-items">
                ${b.meetings.slice(0, 3).map(m => `<div class="pcal-ev mtg" title="${esc(m.startTime)}-${esc(m.endTime)} ${esc(m.title)}">${esc(m.startTime)} ${esc(m.title)}</div>`).join('')}
                ${b.leave.slice(0, 2).map(l => `<div class="pcal-ev leave" title="Approved Leave: ${esc(l.employeeName || l.employeeId)}">Leave: ${esc(l.employeeName || l.employeeId)}</div>`).join('')}
                ${b.tasks.slice(0, 2).map(t => `<div class="pcal-ev task" title="Task Due: ${esc(t.title)}">Task: ${esc(t.title)}</div>`).join('')}
                ${b.plan.length ? `<div class="pcal-ev plan" title="${b.plan.length} planned assignment(s)">Plan: ${b.plan.length} staff (${b.plan.reduce((s, x) => s + Number(x.budgetedHours || 0), 0).toFixed(0)}h)</div>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>`;
    } else if (ui.calView === 'week') {
      gridHtml = `
        <div class="pcal-week-grid">
          ${range.days.map(dt => {
            const iso = isoFromDate(dt);
            const b = buckets[iso] || { meetings: [], leave: [], plan: [], tasks: [] };
            const isToday = iso === todayIso;
            return `<div class="pcal-week-col ${isToday ? 'today' : ''}">
              <div class="pcal-week-head" data-act="pcal-pick-day" data-arg="${iso}">
                <b>${dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
              </div>
              <div class="pcal-week-body">
                ${b.meetings.map(m => `<div class="pcal-wk-card mtg"><b>${esc(m.startTime)}–${esc(m.endTime)}</b><div>${esc(m.title)}</div><div class="meta">${esc((m.participantNames || []).join(', '))}</div></div>`).join('')}
                ${b.leave.map(l => `<div class="pcal-wk-card leave"><b>Unavailable (Leave)</b><div>${esc(l.employeeName || l.employeeId)} (${esc(l.leaveType)})</div></div>`).join('')}
                ${b.tasks.map(t => `<div class="pcal-wk-card task"><b>Task Due</b><div>${esc(t.title)}</div><div class="meta">${esc(t.assignedToName || '')}</div></div>`).join('')}
                ${b.plan.slice(0, 5).map(p => `<div class="pcal-wk-card plan"><b>Workload (${Number(p.budgetedHours || 0).toFixed(1)}h)</b><div>${esc(p.employeeName)} · ${esc(p.clientName)}</div></div>`).join('')}
                ${b.plan.length > 5 ? `<div class="meta">+${b.plan.length - 5} more planned</div>` : ''}
                ${!b.meetings.length && !b.leave.length && !b.tasks.length && !b.plan.length ? '<div class="meta" style="padding:6px">Open</div>' : ''}
              </div>
            </div>`;
          }).join('')}
        </div>`;
    }

    const dayB = buckets[ui.calDate] || { meetings: mtgs, leave, plan, tasks: tasksDue };

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Planner — Unified Staff Calendar &amp; Meeting Availability (PKT)</h2>
          <div class="sub">Monthly, Weekly &amp; Daily views · Confirmed Meetings (Busy) · Approved Leave (Unavailable) · Planned Workload (Tentative) · Private meetings masked</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small primary" data-act="pcal-avail-modal">Find Available Time &amp; Schedule Meeting</button>
          <button type="button" class="btn small" data-act="pcal-refresh">Refresh</button>
        </div>
      </div>
      <div class="body">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <div class="filters">
            <button type="button" class="chip" data-act="pcal-view" data-arg="month" aria-pressed="${ui.calView === 'month' ? 'true' : 'false'}">Monthly</button>
            <button type="button" class="chip" data-act="pcal-view" data-arg="week" aria-pressed="${ui.calView === 'week' ? 'true' : 'false'}">Weekly</button>
            <button type="button" class="chip" data-act="pcal-view" data-arg="day" aria-pressed="${ui.calView === 'day' ? 'true' : 'false'}">Daily</button>
          </div>
          <div style="display:flex;gap:4px;align-items:center">
            <button type="button" class="btn small" data-act="pcal-nav" data-arg="prev">◀ Prev</button>
            <button type="button" class="btn small" data-act="pcal-nav" data-arg="today">Today</button>
            <button type="button" class="btn small" data-act="pcal-nav" data-arg="next">Next ▶</button>
            <b style="margin-left:6px;font-size:14px">${esc(range.label)}</b>
          </div>
          <input type="date" id="pcalDateIn" value="${esc(ui.calDate)}" title="Jump to date">
          <select id="pcalEmpIn"><option value="">All Staff (${users.length})</option>${users.map(u => `<option value="${esc(u.id)}"${ui.calEmpFilter === u.id ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}</select>
          <span class="meta" style="margin-left:auto">Sync: <b>${esc(sync.lastSync || 'Local CRM Active')}</b></span>
        </div>

        <div class="cols" style="margin-bottom:12px">
          <div class="tile crit"><b>${mtgs.length}</b><span>Confirmed Meetings (${ui.calView})</span></div>
          <div class="tile warn"><b>${leave.length}</b><span>Approved Leave (${ui.calView})</span></div>
          <div class="tile info"><b>${plan.length}</b><span>Planned Workload (${ui.calView})</span></div>
          <div class="tile"><b>${tasksDue.length}</b><span>Tasks Due (${ui.calView})</span></div>
        </div>

        ${gridHtml}

        <div class="dash-card" style="margin-top:14px">
          <h3>Selected Day Agenda — ${esc(ui.calDate)} (PKT) · Click any calendar day above to inspect</h3>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Time / Category</th><th>Title &amp; Details</th><th>Staff / Participants</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${dayB.meetings.map(m => `<tr>
                <td class="mono"><b>${esc(m.startTime)}–${esc(m.endTime)}</b><div><span class="pill crit">Meeting</span></div></td>
                <td><b>${esc(m.title)}</b><div class="meta">${m.masked ? 'Confidential' : esc(m.locationOrLink || 'Office')}</div></td>
                <td class="meta">${esc((m.participantNames || []).join(', '))}</td>
                <td><span class="pill crit">Busy</span></td>
                <td>${!m.masked ? `<button type="button" class="btn small danger" data-act="pcal-mtg-cancel" data-arg="${esc(m.meetingId)}">Cancel</button>` : '—'}</td>
              </tr>`).join('')}
              ${dayB.leave.map(l => `<tr>
                <td><span class="pill warn">Approved Leave</span></td>
                <td><b>${esc(l.leaveType)}</b> (${esc(l.startDate)} to ${esc(l.endDate)})</td>
                <td><b>${esc(l.employeeName || l.employeeId)}</b></td>
                <td><span class="pill crit">Unavailable</span></td>
                <td>—</td>
              </tr>`).join('')}
              ${dayB.tasks.map(t => `<tr>
                <td><span class="pill info">Task Due</span></td>
                <td><b>${esc(t.title)}</b> <span class="meta">(${esc(t.clientId ? clientName(t.clientId) : 'Internal')})</span></td>
                <td>${esc(t.assignedToName || t.assignedTo || '—')}</td>
                <td><span class="pill info">${esc(t.status)}</span></td>
                <td>—</td>
              </tr>`).join('')}
              ${dayB.plan.slice(0, 12).map(p => `<tr>
                <td class="mono"><span class="pill">Workload ${Number(p.budgetedHours || 0).toFixed(1)}h</span></td>
                <td><b>${esc(p.clientName)}</b> — ${esc(p.assignment || p.department)}</td>
                <td>${esc(p.employeeName)}</td>
                <td><span class="pill warn">Tentatively Available</span></td>
                <td>—</td>
              </tr>`).join('')}
              ${!dayB.meetings.length && !dayB.leave.length && !dayB.tasks.length && !dayB.plan.length ? `<tr><td colspan="5" class="empty">No meetings, leave, tasks, or planned workload on ${esc(ui.calDate)}.</td></tr>` : ''}
            </tbody>
          </table></div>
        </div>
      </div>
    `;

    document.getElementById('pcalDateIn').addEventListener('change', (e) => { ui.calDate = e.target.value; renderUnifiedCalendarTab(); });
    document.getElementById('pcalEmpIn').addEventListener('change', (e) => { ui.calEmpFilter = e.target.value; renderUnifiedCalendarTab(); });
  }

  function openFindAvailableModal() {
    const users = (state.db && state.db.users) ? state.db.users.filter(u => u.active !== false) : [];
    const selSet = new Set(ui.availParticipants.length ? ui.availParticipants : (state.user ? [state.user.id] : []));
    const av = ui.availResult;

    showModal(`
      <div style="max-width:860px;width:95vw">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <div>
            <h2 style="margin:0">Find Available Time &amp; Schedule Staff Meeting (PKT)</h2>
            <div class="meta">Checks confirmed meetings (Busy), HR-approved leave (Unavailable), working hours (09:00–18:00 PKT), and planned workload (Tentatively Available).</div>
          </div>
          <button type="button" class="btn small" data-act="modal-close">Close</button>
        </div>

        <form id="findAvailForm">
          <div class="grid" style="margin-bottom:10px">
            <div class="fld"><label>Proposed Date (PKT)</label><input type="date" id="fa_date" value="${esc(ui.calDate)}" required></div>
            <div class="fld"><label>Duration</label><select id="fa_dur">${[30,45,60,90,120].map(m => `<option value="${m}"${ui.availDuration === m ? ' selected' : ''}>${m} minutes</option>`).join('')}</select></div>
          </div>
          <div class="fld" style="margin-bottom:10px">
            <label>Select Required Staff Participants</label>
            <div id="fa_parts" style="display:flex;flex-wrap:wrap;gap:8px;max-height:110px;overflow:auto;padding:8px;border:1px solid #cbd5e1;border-radius:8px">
              ${users.map(u => `<label style="font-size:12px;display:inline-flex;align-items:center;gap:4px"><input type="checkbox" value="${esc(u.id)}"${selSet.has(u.id) ? ' checked' : ''}>${esc(u.fullName)} (${esc(u.role)})</label>`).join('')}
            </div>
          </div>
          <button type="submit" class="btn small primary">Check Staff Availability</button>
        </form>

        ${av ? `
          <div class="dash-card" style="margin-top:12px">
            <h3>Participant Availability on ${esc(av.date)}</h3>
            <div class="scroll"><table class="tbl"><thead><tr><th>Staff</th><th>Role</th><th>Status</th></tr></thead>
              <tbody>${(av.participants || []).map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.role)}</td><td><span class="pill ${p.onApprovedLeave ? 'crit' : p.confirmedMeetings ? 'warn' : 'good'}">${esc(p.dayStatus)}</span></td></tr>`).join('')}</tbody>
            </table></div>
          </div>

          <div class="dash-card">
            <h3>Available Time Slots (${(av.suggestedSlots || []).length} found) — Click a slot to fill start/end time</h3>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
              ${(av.suggestedSlots || []).length ? av.suggestedSlots.slice(0, 14).map(s => `
                <button type="button" class="avail-slot ${s.status === 'Tentatively Available' ? 'tentative' : ''}" data-act="pcal-pick-slot" data-arg="${esc(s.startTime)}|${esc(s.endTime)}">
                  ${esc(s.startTime)}–${esc(s.endTime)} (${esc(s.status === 'Available' ? 'Available' : 'Tentative')})
                </button>
              `).join('') : '<div class="banner err">No conflict-free slots available for all selected participants on this date (leave or meeting conflict).</div>'}
            </div>

            <form id="confirmMtgForm">
              <div class="grid">
                <div class="fld"><label>Meeting Title *</label><input type="text" id="cm_title" placeholder="e.g. Audit Planning Meeting — ABC Ltd" required></div>
                <div class="fld"><label>Meeting Type</label><select id="cm_type">${['Client Meeting','Internal Meeting','Audit Planning Meeting','Tax Review Meeting','Management Meeting'].map(t => `<option>${t}</option>`).join('')}</select></div>
                <div class="fld"><label>Start Time (PKT) *</label><input type="time" id="cm_st" value="${esc((av.suggestedSlots[0] && av.suggestedSlots[0].startTime) || '10:00')}" required></div>
                <div class="fld"><label>End Time (PKT) *</label><input type="time" id="cm_en" value="${esc((av.suggestedSlots[0] && av.suggestedSlots[0].endTime) || '11:00')}" required></div>
                <div class="fld"><label>Location / Online Link</label><input type="text" id="cm_loc" placeholder="Conference Room / Google Meet / Zoom"></div>
                <div class="fld"><label>Privacy</label><select id="cm_priv"><option value="false">Standard (Visible to team)</option><option value="true">Private (Shows only 'Busy' to non-participants)</option></select></div>
              </div>
              <div class="fld" style="margin-top:8px"><label>Agenda</label><input type="text" id="cm_ag" placeholder="Key discussion points..."></div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
                <button type="submit" class="btn primary">Confirm &amp; Schedule Meeting</button>
              </div>
            </form>
          </div>
        ` : ''}
      </div>
    `);

    document.getElementById('findAvailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pids = Array.from(document.querySelectorAll('#fa_parts input[type="checkbox"]:checked')).map(c => c.value);
      if (!pids.length) { showToast('Select at least one participant.', true); return; }
      ui.calDate = document.getElementById('fa_date').value;
      ui.availDuration = Number(document.getElementById('fa_dur').value || 60);
      ui.availParticipants = pids;
      try {
        ui.availResult = await api('/api/meetings/find-available', { method: 'POST', body: JSON.stringify({ participantIds: pids, date: ui.calDate, durationMins: ui.availDuration }) });
        openFindAvailableModal();
      } catch (err) { showToast(err.message || 'Availability check failed.', true); }
    });

    const cmForm = document.getElementById('confirmMtgForm');
    if (cmForm) {
      cmForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/meetings', {
            method: 'POST',
            body: JSON.stringify({
              title: document.getElementById('cm_title').value.trim(),
              meetingType: document.getElementById('cm_type').value,
              date: ui.calDate,
              startTime: document.getElementById('cm_st').value,
              endTime: document.getElementById('cm_en').value,
              durationMins: ui.availDuration,
              participantIds: ui.availParticipants,
              locationOrLink: document.getElementById('cm_loc').value.trim(),
              isPrivate: document.getElementById('cm_priv').value === 'true',
              agenda: document.getElementById('cm_ag').value.trim()
            })
          });
          closeModal();
          ui.availResult = null;
          showToast('Meeting confirmed and added to Staff Calendar.');
          renderUnifiedCalendarTab();
        } catch (err) { showToast(err.message || 'Could not schedule meeting.', true); }
      });
    }
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'ptask-view') { ui.taskView = arg; renderTasksTab(); }
    else if (act === 'ptask-refresh') { renderTasksTab(); }
    else if (act === 'ptask-new-modal') { openTaskModal(''); }
    else if (act === 'ptask-edit-modal') { openTaskModal(arg); }
    else if (act === 'pcal-refresh') { renderUnifiedCalendarTab(); }
    else if (act === 'pcal-view') { ui.calView = arg; renderUnifiedCalendarTab(); }
    else if (act === 'pcal-pick-day') { ui.calDate = arg; renderUnifiedCalendarTab(); }
    else if (act === 'pcal-nav') {
      const cur = dateFromIso(ui.calDate);
      if (arg === 'today') { ui.calDate = isoFromDate(new Date()); }
      else {
        const dir = arg === 'next' ? 1 : -1;
        if (ui.calView === 'month') cur.setMonth(cur.getMonth() + dir);
        else if (ui.calView === 'week') cur.setDate(cur.getDate() + (7 * dir));
        else cur.setDate(cur.getDate() + dir);
        ui.calDate = isoFromDate(cur);
      }
      renderUnifiedCalendarTab();
    }
    else if (act === 'pcal-avail-modal') { ui.availResult = null; openFindAvailableModal(); }
    else if (act === 'pcal-pick-slot') {
      const [s, en] = arg.split('|');
      const sEl = document.getElementById('cm_st'), eEl = document.getElementById('cm_en');
      if (sEl) sEl.value = s; if (eEl) eEl.value = en;
      showToast(`Selected slot ${s}–${en} PKT.`);
    }
    else if (act === 'pcal-mtg-cancel') {
      if (!confirm('Cancel this meeting and free up staff availability?')) return;
      try {
        await api(`/api/meetings/${encodeURIComponent(arg)}`, { method: 'PUT', body: JSON.stringify({ status: 'Cancelled' }) });
        showToast('Meeting cancelled — staff availability updated.');
        renderUnifiedCalendarTab();
      } catch (err) { showToast(err.message || 'Cancel failed.', true); }
    }
  });

  function renderTab(tab) {
    if (tab === 'task') renderTasksTab();
    if (tab === 'cal') renderUnifiedCalendarTab();
  }

  return { renderTab, renderTasksTab, renderUnifiedCalendarTab };
})();
