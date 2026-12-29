/* TANVEER FAISAL & CO. — TFCO MOBILE CRM INTEGRATION (mobile_hr_admin.js)
 * 1. Settings & Data -> Mobile App (Download Portal, QR Code, Version/Release History, Admin Geofence & Links)
 * 2. Staff & HR -> Attendance (HR KPI Dashboard, Filters, Private Photo Viewer, HR Approval/Rejection, CSV Export)
 */
window.TFCO_MOBILE_CRM = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api } = T;

  const ui = {
    attDate: new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10),
    attEmp: '',
    attDept: '',
    attLoc: '',
    attStatus: '',
    attAppr: '',
    attSubTab: '', // 'monitor' | 'request' | 'approvals'
    lastRecords: [],
    wlrData: null
  };

  // =========================================================================
  // 1. SETTINGS & DATA -> MOBILE APP (DOWNLOAD PORTAL + QR CODE + ADMIN)
  // =========================================================================
  async function renderMobilePortal() {
    const host = document.getElementById('mobileAppPortalView');
    if (!host) return;
    host.innerHTML = `<div class="body"><div class="meta">Loading TFCO Mobile portal...</div></div>`;
    let data;
    try { data = await api('/api/mobile/config'); }
    catch (err) { host.innerHTML = `<div class="body"><div class="banner err">${esc(err.message)}</div></div>`; return; }

    const c = data.config || {};
    const relHist = Array.isArray(c.releaseHistory) ? c.releaseHistory : (c.releaseHistory ? [c.releaseHistory] : []);
    const routerIps = Array.isArray(c.officeRouterIps) ? c.officeRouterIps : (c.officeRouterIps ? [c.officeRouterIps] : []);
    const dlUrl = c.downloadPageUrl || (window.location.origin + '/mobile/download');
    const pwaUrl = c.pwaUrl || (window.location.origin + '/mobile/');
    const recQrToken = c.receptionQrToken || 'TFCO-OFFICE-QR-2026';
    const recQrUrl = pwaUrl.replace(/\/?$/, '/') + '?qr=' + encodeURIComponent(recQrToken);

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${esc(c.appName || 'TFCO Mobile')}</h2>
          <div class="sub">${esc(c.tagline || 'Your TFCO CRM companion application.')} · Version <b>${esc(c.version || '1.0.0')}</b> · Released ${esc(c.releaseDate || '')}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="pill ${data.status === 'Online' ? 'good' : 'warn'}">Service: ${esc(data.status)}</span>
          <a href="${esc(pwaUrl)}" target="_blank" rel="noopener" class="btn small primary" style="text-decoration:none">Launch TFCO Mobile</a>
        </div>
      </div>
      <div class="body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">
          <div class="card" style="padding:16px;border:1px solid #e2e8f0;border-radius:10px;background:#fff">
            <h3 style="margin-top:0">1. App Install QR Code</h3>
            <div id="tfcoMobileQrBox" style="display:inline-block;padding:12px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;margin:6px 0"></div>
            <div class="meta" style="margin-top:6px">Staff scan once to install TFCO Mobile:<br><a href="${esc(dlUrl)}" target="_blank" rel="noopener"><b>${esc(dlUrl)}</b></a></div>
          </div>

          ${data.canAdmin ? `
          <div class="card" style="padding:16px;border:1px solid #0d9488;border-radius:10px;background:#f0fdfa">
            <h3 style="margin-top:0">2. Office Reception Attendance QR <span class="pill" style="font-size:10px">Admin &amp; HR Only</span></h3>
            <div id="tfcoReceptionQrBox" style="display:inline-block;padding:12px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;margin:6px 0"></div>
            <div class="meta" style="margin-top:6px">
              <b>Single QR for BOTH Check-In &amp; Check-Out</b> (place at office reception). Runs <b>4-Way Matching</b>: Employee ID + Reception QR + GPS + Office Router IP (${c.requireOfficeRouterIp ? '<span class="pill good">Wi-Fi Check ON</span>' : '<span class="pill warn">Wi-Fi Check OFF (Capture in Office)</span>'}).
            </div>
            <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn small primary" id="mcPrintRecQrBtn">🖨 Print Reception QR Poster</button>
              <button type="button" class="btn small" id="mcRegenQrBtn" title="Revokes old printed QR and generates a new one">↻ Regenerate QR</button>
            </div>
          </div>
          ` : ''}

          <div class="card" style="padding:16px;border:1px solid #e2e8f0;border-radius:10px;background:#fff">
            <h3 style="margin-top:0">Download &amp; Install</h3>
            <div style="margin-bottom:10px">
              <div style="font-weight:700;font-size:13px">Android Download</div>
              ${c.androidDownloadUrl
                ? `<a href="${esc(c.androidDownloadUrl)}" target="_blank" rel="noopener" class="btn small primary" style="margin-top:4px;text-decoration:none">Download for Android</a>`
                : `<div class="meta" style="margin-top:4px"><span class="pill good">PWA Ready</span> <a href="${esc(pwaUrl)}" target="_blank">Install Web App in Chrome</a> · Native APK: <span class="pill warn">Coming Soon</span></div>`}
            </div>
            <div style="margin-bottom:10px">
              <div style="font-weight:700;font-size:13px">iPhone Download</div>
              ${c.iphoneDownloadUrl
                ? `<a href="${esc(c.iphoneDownloadUrl)}" target="_blank" rel="noopener" class="btn small primary" style="margin-top:4px;text-decoration:none">Download for iPhone</a>`
                : `<div class="meta" style="margin-top:4px"><span class="pill good">Safari Ready</span> <a href="${esc(pwaUrl)}" target="_blank">Add to Home Screen in Safari</a> · App Store: <span class="pill warn">Coming Soon</span></div>`}
            </div>
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid #e2e8f0">
              <div style="font-weight:700;font-size:12px">Installation Instructions</div>
              <div class="meta" style="margin-top:4px;line-height:1.5">${esc(c.installInstructions)}</div>
              <div style="font-weight:700;font-size:12px;margin-top:8px">Support Information</div>
              <div class="meta" style="margin-top:4px">${esc(c.supportInfo)}</div>
            </div>
          </div>
        </div>

        <div style="margin-top:16px">
          <h3>Release History</h3>
          <table class="tbl">
            <thead><tr><th>Version</th><th>Release Date</th><th>Notes</th></tr></thead>
            <tbody>${relHist.slice().reverse().map(r => `<tr><td class="mono"><b>v${esc(r.version)}</b></td><td class="mono">${esc(r.date)}</td><td>${esc(r.notes)}</td></tr>`).join('')}</tbody>
          </table>
        </div>

        ${data.canAdmin ? `
          <div style="margin-top:20px;padding:16px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc">
            <h3 style="margin-top:0">Administrator &amp; HR Mobile Configuration</h3>
            <form id="mobCfgForm">
              <div class="grid">
                <div class="fld"><label>Office Name</label><input type="text" id="mc_offName" value="${esc(c.officeName || 'TFCO Head Office')}"></div>
                <div class="fld"><label>Office Latitude (GPS)</label><input type="text" id="mc_lat" value="${c.officeLat != null ? esc(c.officeLat) : ''}" placeholder="e.g., 33.6844"></div>
                <div class="fld"><label>Office Longitude (GPS)</label><input type="text" id="mc_lng" value="${c.officeLng != null ? esc(c.officeLng) : ''}" placeholder="e.g., 73.0479"></div>
                <div class="fld"><label>Office Geofence Radius (meters)</label><input type="number" id="mc_rad" value="${esc(c.officeRadiusMeters || 150)}" min="30" max="5000"></div>
                <div class="fld"><label>Late Arrival Threshold (PKT 24h)</label><input type="text" id="mc_late" value="${esc(c.lateAfterTime || '09:30')}" placeholder="09:30"></div>
                <div class="fld"><label>Photo Retention (days)</label><input type="number" id="mc_ret" value="${esc(c.photoRetentionDays || 90)}" min="7" max="1095"></div>
                <div class="fld"><label>App Version</label><input type="text" id="mc_ver" value="${esc(c.version || '1.0.0')}"></div>
                <div class="fld"><label>Release Date</label><input type="date" id="mc_rdate" value="${esc(c.releaseDate || '')}"></div>
                <div class="fld"><label>Android Native Link (blank = Coming Soon)</label><input type="url" id="mc_and" value="${esc(c.androidDownloadUrl || '')}" placeholder="https://..."></div>
                <div class="fld"><label>iPhone Native Link (blank = Coming Soon)</label><input type="url" id="mc_ios" value="${esc(c.iphoneDownloadUrl || '')}" placeholder="https://..."></div>
              </div>
              <div class="fld" style="margin-top:8px">
                <label>Allowed Office Router Public IPs (Nayatel &amp; PTCL — comma separated)</label>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <input type="text" id="mc_rips" value="${esc(routerIps.join(', '))}" placeholder="Sit in office, connect to Nayatel then PTCL, and click '+ Add Current Router IP'" style="flex:1;min-width:240px">
                  <button type="button" class="btn small" id="mcAddIpBtn">+ Add Current Router IP (Nayatel / PTCL)</button>
                </div>
              </div>
              <div class="fld" style="margin-top:8px"><label>Installation Instructions</label><textarea id="mc_inst" rows="2">${esc(c.installInstructions || '')}</textarea></div>
              <div class="fld" style="margin-top:8px"><label>Support Information</label><input type="text" id="mc_sup" value="${esc(c.supportInfo || '')}"></div>
              <div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
                <label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox" id="mc_en" ${c.serviceEnabled ? 'checked' : ''}> Mobile Attendance Service Enabled</label>
                <label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox" id="mc_reqIp" ${c.requireOfficeRouterIp ? 'checked' : ''}> Require Office Wi-Fi Router IP Match (4-Way Check)</label>
                <button type="button" class="btn small" id="mcUseGpsBtn">📍 Capture Office GPS from This Device</button>
                <button type="submit" class="btn primary">Save Mobile App Settings</button>
              </div>
            </form>
          </div>
        ` : ''}
      </div>
    `;

    // Render live QR codes using existing qrcode.js (window.TFCO_QR.toSvg)
    const qrBox = document.getElementById('tfcoMobileQrBox');
    if (qrBox && window.TFCO_QR && typeof window.TFCO_QR.toSvg === 'function') {
      qrBox.innerHTML = window.TFCO_QR.toSvg(dlUrl, 170);
    } else if (qrBox) {
      qrBox.textContent = dlUrl;
    }
    const recBox = document.getElementById('tfcoReceptionQrBox');
    if (recBox && window.TFCO_QR && typeof window.TFCO_QR.toSvg === 'function') {
      recBox.innerHTML = window.TFCO_QR.toSvg(recQrUrl, 170);
    } else if (recBox) {
      recBox.textContent = recQrUrl;
    }

    const printBtn = document.getElementById('mcPrintRecQrBtn');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        const svg = (window.TFCO_QR && window.TFCO_QR.toSvg) ? window.TFCO_QR.toSvg(recQrUrl, 320) : recQrUrl;
        const w = window.open('', '_blank', 'width=720,height=900');
        w.document.write(`<!DOCTYPE html><html><head><title>TFCO Office Attendance QR</title>
          <style>body{font-family:Segoe UI,Arial,sans-serif;text-align:center;padding:36px;color:#0f2942}
          .box{border:3px solid #0f2942;border-radius:16px;padding:32px;max-width:520px;margin:0 auto}
          img.logo{height:58px;margin-bottom:10px} h1{margin:6px 0;font-size:24px} p{color:#334155;font-size:14px;line-height:1.5}
          .qr{margin:20px auto;display:inline-block;padding:16px;border:2px solid #cbd5e1;border-radius:12px}
          .note{background:#f1f5f9;padding:12px;border-radius:8px;font-size:12px;margin-top:16px;text-align:left}</style></head>
          <body><div class="box"><img class="logo" src="/logo.png" alt="TFCO"><h1>Office Attendance Check-In &amp; Check-Out</h1>
          <p><b>${esc(c.officeName || 'Tanveer Faisal & Co., Chartered Accountants')}</b></p>
          <div class="qr">${svg}</div>
          <p><b>Scan this QR code with your phone camera upon arriving and leaving the office.</b></p>
          <div class="note"><b>4-Way Security Verification:</b><br>1. Employee CRM Login ID<br>2. Official Office Reception QR Code<br>3. Live Foreground GPS Location<br>4. Office Wi-Fi Network Verification (Nayatel / PTCL)</div>
          </div><script>window.onload=()=>setTimeout(()=>window.print(),300);<\/script></body></html>`);
        w.document.close();
      });
    }

    const regenBtn = document.getElementById('mcRegenQrBtn');
    if (regenBtn) {
      regenBtn.addEventListener('click', async () => {
        if (!confirm('Regenerate Reception QR Code? Any previously printed or copied QR code will immediately become invalid.')) return;
        try {
          await api('/api/mobile/config', { method: 'POST', body: JSON.stringify({ regenerateReceptionQr: true }) });
          showToast('New Reception QR Code generated! Please print the updated poster.');
          renderMobilePortal();
        } catch (err) { showToast(err.message || 'Regenerate failed.', true); }
      });
    }

    const addIpBtn = document.getElementById('mcAddIpBtn');
    if (addIpBtn) {
      addIpBtn.addEventListener('click', async () => {
        try {
          const r = await api('/api/mobile/my-ip');
          const el = document.getElementById('mc_rips');
          const existing = (el.value || '').split(',').map(x => x.trim()).filter(Boolean);
          if (r.ip && !existing.includes(r.ip)) existing.push(r.ip);
          el.value = existing.join(', ');
          showToast(`Detected current router IP: ${r.ip}. Click Save Mobile App Settings to apply.`);
        } catch (err) { showToast(err.message || 'Could not detect IP.', true); }
      });
    }

    const gpsBtn = document.getElementById('mcUseGpsBtn');
    if (gpsBtn) {
      gpsBtn.addEventListener('click', () => {
        if (!navigator.geolocation) { showToast('Geolocation not available in this browser.', true); return; }
        navigator.geolocation.getCurrentPosition(
          p => {
            document.getElementById('mc_lat').value = p.coords.latitude.toFixed(6);
            document.getElementById('mc_lng').value = p.coords.longitude.toFixed(6);
            showToast('Office GPS coordinates captured. Click Save to apply.');
          },
          err => showToast('GPS error: ' + err.message, true),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      });
    }

    const f = document.getElementById('mobCfgForm');
    if (f) {
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/mobile/config', {
            method: 'POST',
            body: JSON.stringify({
              officeName: document.getElementById('mc_offName').value.trim(),
              officeLat: document.getElementById('mc_lat').value.trim(),
              officeLng: document.getElementById('mc_lng').value.trim(),
              officeRadiusMeters: Number(document.getElementById('mc_rad').value || 150),
              lateAfterTime: document.getElementById('mc_late').value.trim(),
              photoRetentionDays: Number(document.getElementById('mc_ret').value || 90),
              version: document.getElementById('mc_ver').value.trim(),
              releaseDate: document.getElementById('mc_rdate').value,
              androidDownloadUrl: document.getElementById('mc_and').value.trim(),
              iphoneDownloadUrl: document.getElementById('mc_ios').value.trim(),
              installInstructions: document.getElementById('mc_inst').value.trim(),
              supportInfo: document.getElementById('mc_sup').value.trim(),
              serviceEnabled: document.getElementById('mc_en').checked,
              requireOfficeRouterIp: document.getElementById('mc_reqIp').checked,
              officeRouterIps: (document.getElementById('mc_rips').value || '').split(',').map(x => x.trim()).filter(Boolean)
            })
          });
          showToast('TFCO Mobile settings saved.');
          renderMobilePortal();
        } catch (err) { showToast(err.message || 'Save failed.', true); }
      });
    }
  }

  // =========================================================================
  // 2. STAFF & HR -> ATTENDANCE MONITORING, WORK LOCATION REQUEST & APPROVALS
  // =========================================================================
  function toArr(v) { return Array.isArray(v) ? v : (v ? [v] : []); }

  async function renderHrAttendance() {
    const host = document.getElementById('hrAttendanceView');
    if (!host) return;
    host.innerHTML = `<div class="body"><div class="meta">Loading attendance &amp; work location requests...</div></div>`;

    const qs = new URLSearchParams();
    if (ui.attDate) qs.set('date', ui.attDate);
    if (ui.attEmp) qs.set('employeeId', ui.attEmp);
    if (ui.attDept) qs.set('department', ui.attDept);
    if (ui.attLoc) qs.set('location', ui.attLoc);
    if (ui.attStatus) qs.set('status', ui.attStatus);
    if (ui.attAppr) qs.set('approval', ui.attAppr);

    let recData, sumData = null, wlrData;
    try {
      recData = await api('/api/attendance/records?' + qs.toString());
      wlrData = await api('/api/location-requests');
      if (recData.canViewAll) {
        sumData = await api('/api/attendance/summary?date=' + encodeURIComponent(ui.attDate || ''));
      }
    } catch (err) {
      host.innerHTML = `<div class="body"><div class="banner err">${esc(err.message)}</div></div>`;
      return;
    }

    ui.lastRecords = toArr(recData.records);
    wlrData.myRequests = toArr(wlrData.myRequests);
    wlrData.pendingApprovals = toArr(wlrData.pendingApprovals);
    wlrData.decidedByMe = toArr(wlrData.decidedByMe);
    wlrData.allRequests = toArr(wlrData.allRequests);
    ui.wlrData = wlrData;

    // Default subtab by role: HR/Management -> Attendance Monitoring; General Staff -> Work Location Request!
    if (!ui.attSubTab) {
      ui.attSubTab = recData.canViewAll ? 'monitor' : (wlrData.pendingApprovals.length > 0 ? 'approvals' : 'request');
    }
    if (ui.attSubTab === 'approvals' && !wlrData.isApprover && !recData.canViewAll) ui.attSubTab = 'request';

    const users = (state.db && state.db.users) || [];
    const depts = [...new Set(users.map(u => u.department).filter(Boolean))];
    const pendCount = wlrData.pendingApprovals.length;

    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${recData.canViewAll ? 'Staff Attendance Monitoring &amp; Work Location Requests (PKT)' : (recData.isSupervisor ? 'Team Attendance &amp; Work Location Requests (PKT)' : 'My Attendance &amp; Work Location Request (PKT)')}</h2>
          <div class="sub">${recData.canViewAll ? 'Firm-wide HR attendance tracking, 4-way office verification, and hierarchical work location approvals.' : 'Submit Client Site / Other Authorized Location requests and view your attendance records.'}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn small ${ui.attSubTab === 'request' ? 'primary' : ''}" data-act="att-subtab" data-arg="request">Work Location Request</button>
          ${(wlrData.isApprover || recData.canViewAll) ? `<button type="button" class="btn small ${ui.attSubTab === 'approvals' ? 'primary' : ''}" data-act="att-subtab" data-arg="approvals">${wlrData.isApprover ? `Pending Approvals (${pendCount})` : 'All Location Requests'}</button>` : ''}
          <button type="button" class="btn small ${ui.attSubTab === 'monitor' ? 'primary' : ''}" data-act="att-subtab" data-arg="monitor">${recData.canViewAll ? 'Attendance Monitoring' : (recData.isSupervisor ? 'My &amp; Team Attendance' : 'My Attendance')}</button>
          <a href="/mobile/" target="_blank" class="btn small" style="text-decoration:none">Open TFCO Mobile</a>
          ${ui.attSubTab === 'monitor' ? `<button type="button" class="btn small" id="attExportCsvBtn">Export CSV</button>` : ''}
          <button type="button" class="btn small" id="attRefreshBtn">Refresh</button>
        </div>
      </div>
      <div class="body" id="attSubBody"></div>
    `;

    document.getElementById('attRefreshBtn').addEventListener('click', renderHrAttendance);
    const expBtn = document.getElementById('attExportCsvBtn');
    if (expBtn) expBtn.addEventListener('click', exportAttendanceCsv);

    if (ui.attSubTab === 'request') renderWorkLocationRequestTab(wlrData);
    else if (ui.attSubTab === 'approvals') renderWorkLocationApprovalsTab(wlrData, recData.canViewAll);
    else renderAttendanceMonitorTab(recData, sumData, users, depts);
  }

  function renderWorkLocationRequestTab(wlrData) {
    const body = document.getElementById('attSubBody');
    if (!body) return;
    const clients = (state.db && state.db.clients) || [];
    const guide = wlrData.approverGuide || {};
    const dpNames = toArr(guide.directorsPartners).join(' or ') || 'Khalid or Tanveer';
    const isSup = state.user && state.user.role === 'Supervisor';

    body.innerHTML = `
      <div class="banner" style="margin-bottom:12px">
        <b>Work Location Request Routing:</b>
        Audit Assignment → <b>${esc(guide.auditSupervisor || 'Momina')}</b> ·
        Advisory Assignment → <b>${esc(guide.advisorySupervisor || 'Aitzaz')}</b> ·
        Supervisors &amp; Other Staff → <b>${esc(dpNames)}</b>.
        ${isSup ? ' <i>(As a Supervisor, your own requests are automatically routed to ' + esc(dpNames) + '.)</i>' : ''}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start">
        <div class="card" style="padding:14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc">
          <h3 style="margin-top:0">Submit New Work Location Request</h3>
          <form id="wlrForm">
            <div class="grid">
              <div class="fld">
                <label>Work Location Type</label>
                <select id="wlr_loc" required>
                  <option value="Client Site">Client Site</option>
                  <option value="Other Authorized Location">Other Authorized Location</option>
                </select>
              </div>
              <div class="fld">
                <label>Assignment Category</label>
                <select id="wlr_cat" required>
                  <option value="Audit Assignment">Audit Assignment (${isSup ? '→ ' + esc(dpNames) : '→ Supervisor 1: Momina'})</option>
                  <option value="Advisory Assignment">Advisory Assignment (${isSup ? '→ ' + esc(dpNames) : '→ Supervisor 2: Aitzaz'})</option>
                  <option value="Other / General">Other / General Staff (→ ${esc(dpNames)})</option>
                </select>
              </div>
              <div class="fld"><label>From Date (PKT)</label><input type="date" id="wlr_date" value="${esc(ui.attDate)}" required></div>
              <div class="fld"><label>To Date (Optional)</label><input type="date" id="wlr_end" value="${esc(ui.attDate)}"></div>
            </div>
            <div class="fld" id="wlrClientWrap" style="margin-top:8px">
              <label>Authorized Client (Required for Client Site)</label>
              <select id="wlr_client">
                <option value="">— Select Client —</option>
                ${clients.map(c => `<option value="${esc(c.id)}">${esc(c.code || c.id)} — ${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="fld" style="margin-top:8px"><label>Site Address / Location Detail</label><input type="text" id="wlr_addr" placeholder="e.g., Client Head Office, Blue Area Islamabad"></div>
            <div class="fld" style="margin-top:8px"><label>Reason / Purpose</label><textarea id="wlr_reason" rows="2" required placeholder="Briefly state the assignment or reason for working outside TFCO Office..."></textarea></div>
            <div style="margin-top:10px"><button type="submit" class="btn primary">Submit Work Location Request</button></div>
          </form>
        </div>

        <div>
          <h3 style="margin-top:0">My Work Location Requests (${wlrData.myRequests.length})</h3>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>ID &amp; Date</th><th>Location &amp; Category</th><th>Routed To</th><th>Status &amp; Remarks</th></tr></thead>
            <tbody>${wlrData.myRequests.map(r => `<tr>
              <td class="mono"><b>${esc(r.requestId)}</b><div class="meta">${esc(r.requestDate)}${r.endDate && r.endDate !== r.requestDate ? ' → ' + esc(r.endDate) : ''}</div></td>
              <td><b>${esc(r.workLocationType)}</b><div class="meta">${esc(r.assignmentCategory)}${r.clientName ? ' · ' + esc(r.clientName) : ''}</div></td>
              <td class="meta">${esc(toArr(r.routedApproverNames).join(' / '))}</td>
              <td>
                <span class="pill ${r.status === 'Approved' ? 'good' : (r.status === 'Rejected' ? 'err' : 'warn')}">${esc(r.status)}</span>
                ${r.decisionBy ? `<div class="meta">By ${esc(r.decisionBy)}</div>` : ''}
                ${r.decisionRemarks ? `<div class="meta">"${esc(r.decisionRemarks)}"</div>` : ''}
              </td>
            </tr>`).join('') || '<tr><td colspan="4" class="empty">No work location requests submitted yet.</td></tr>'}</tbody>
          </table></div>
        </div>
      </div>
    `;

    const locSel = document.getElementById('wlr_loc');
    const clWrap = document.getElementById('wlrClientWrap');
    locSel.addEventListener('change', () => { clWrap.hidden = (locSel.value !== 'Client Site'); });

    document.getElementById('wlrForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/location-requests', {
          method: 'POST',
          body: JSON.stringify({
            workLocationType: document.getElementById('wlr_loc').value,
            assignmentCategory: document.getElementById('wlr_cat').value,
            requestDate: document.getElementById('wlr_date').value,
            endDate: document.getElementById('wlr_end').value,
            clientId: document.getElementById('wlr_client').value,
            siteAddress: document.getElementById('wlr_addr').value.trim(),
            reason: document.getElementById('wlr_reason').value.trim()
          })
        });
        const routed = toArr(res.request && res.request.routedApproverNames).join(' / ');
        showToast(`Request ${res.request.requestId} submitted & routed to ${routed}.`);
        renderHrAttendance();
      } catch (err) { showToast(err.message || 'Could not submit request.', true); }
    });
  }

  function renderWorkLocationApprovalsTab(wlrData, canViewAll) {
    const body = document.getElementById('attSubBody');
    if (!body) return;
    body.innerHTML = `
      ${wlrData.isApprover ? `
        <h3 style="margin-top:0">Pending Work Location Approvals Routed to You (${wlrData.pendingApprovals.length})</h3>
        <div class="scroll" style="margin-bottom:18px"><table class="tbl">
          <thead><tr><th>Request ID &amp; Date</th><th>Employee</th><th>Location &amp; Client</th><th>Category &amp; Reason</th><th>Action</th></tr></thead>
          <tbody>${wlrData.pendingApprovals.map(r => `<tr>
            <td class="mono"><b>${esc(r.requestId)}</b><div class="meta">${esc(r.requestDate)}${r.endDate && r.endDate !== r.requestDate ? ' → ' + esc(r.endDate) : ''}</div></td>
            <td><b>${esc(r.employeeName)}</b><div class="meta">${esc(r.staffId)} · ${esc(r.employeeRole)}</div></td>
            <td><b>${esc(r.workLocationType)}</b>${r.clientName ? `<div class="meta">${esc(r.clientCode)} — ${esc(r.clientName)}</div>` : ''}${r.siteAddress ? `<div class="meta">${esc(r.siteAddress)}</div>` : ''}</td>
            <td><span class="pill">${esc(r.assignmentCategory)}</span><div class="meta">${esc(r.reason || '—')}</div></td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small good" data-act="wlr-decide" data-arg="${esc(r.requestId)}|Approved">Approve</button>
              <button type="button" class="btn small danger" data-act="wlr-decide" data-arg="${esc(r.requestId)}|Rejected">Reject</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="5" class="empty">No pending work location requests awaiting your approval.</td></tr>'}</tbody>
        </table></div>
      ` : ''}

      ${canViewAll ? `
        <h3>All Firm Work Location Requests (${wlrData.allRequests.length})</h3>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Request ID &amp; Date</th><th>Employee</th><th>Location &amp; Category</th><th>Routed Approver(s)</th><th>Status &amp; Decision</th></tr></thead>
          <tbody>${wlrData.allRequests.map(r => `<tr>
            <td class="mono"><b>${esc(r.requestId)}</b><div class="meta">${esc(r.requestDate)}</div></td>
            <td><b>${esc(r.employeeName)}</b><div class="meta">${esc(r.staffId)}</div></td>
            <td><b>${esc(r.workLocationType)}</b><div class="meta">${esc(r.assignmentCategory)}${r.clientName ? ' · ' + esc(r.clientName) : ''}</div></td>
            <td class="meta">${esc(toArr(r.routedApproverNames).join(' / '))}</td>
            <td><span class="pill ${r.status === 'Approved' ? 'good' : (r.status === 'Rejected' ? 'err' : 'warn')}">${esc(r.status)}</span>${r.decisionBy ? `<div class="meta">By ${esc(r.decisionBy)} (${esc(r.decisionAtPkt || '')})</div>` : ''}${r.decisionRemarks ? `<div class="meta">"${esc(r.decisionRemarks)}"</div>` : ''}</td>
          </tr>`).join('') || '<tr><td colspan="5" class="empty">No work location requests recorded yet.</td></tr>'}</tbody>
        </table></div>
      ` : ''}
    `;
  }

  function renderAttendanceMonitorTab(recData, sumData, users, depts) {
    const body = document.getElementById('attSubBody');
    if (!body) return;
    body.innerHTML = `
        ${sumData ? `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:14px">
            <div class="kpi"><div class="lbl">Present</div><div class="val" style="color:#15803d">${sumData.presentEmployees}</div></div>
            <div class="kpi"><div class="lbl">Absent</div><div class="val" style="color:#b91c1c">${sumData.absentEmployees}</div></div>
            <div class="kpi"><div class="lbl">Late Arrivals</div><div class="val" style="color:#b45309">${sumData.lateArrivals}</div></div>
            <div class="kpi"><div class="lbl">TFCO Office</div><div class="val">${sumData.officeAttendance}</div></div>
            <div class="kpi"><div class="lbl">Client Site</div><div class="val">${sumData.clientSiteAttendance}</div></div>
            <div class="kpi"><div class="lbl">Pending Verification</div><div class="val" style="color:#b45309">${sumData.pendingVerification}</div></div>
            <div class="kpi"><div class="lbl">Missing Check-Outs</div><div class="val" style="color:#b91c1c">${sumData.missingCheckOuts}</div></div>
          </div>
        ` : ''}

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:flex-end">
          <div class="fld" style="min-width:135px"><label>Date (PKT)</label><input type="date" id="af_date" value="${esc(ui.attDate)}"></div>
          ${recData.canViewAll ? `
            <div class="fld" style="min-width:150px"><label>Employee</label>
              <select id="af_emp"><option value="">All Employees</option>${users.map(u => `<option value="${esc(u.id)}"${ui.attEmp === u.id ? ' selected' : ''}>${esc(u.fullName)}</option>`).join('')}</select>
            </div>
            <div class="fld" style="min-width:130px"><label>Department</label>
              <select id="af_dept"><option value="">All Depts</option>${depts.map(d => `<option value="${esc(d)}"${ui.attDept === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select>
            </div>
          ` : ''}
          <div class="fld" style="min-width:135px"><label>Work Location</label>
            <select id="af_loc">
              <option value="">All Locations</option>
              <option value="TFCO Office"${ui.attLoc === 'TFCO Office' ? ' selected' : ''}>TFCO Office</option>
              <option value="Client Site"${ui.attLoc === 'Client Site' ? ' selected' : ''}>Client Site</option>
              <option value="Other Authorized Location"${ui.attLoc === 'Other Authorized Location' ? ' selected' : ''}>Other Authorized Location</option>
            </select>
          </div>
          <div class="fld" style="min-width:135px"><label>Verification</label>
            <select id="af_appr">
              <option value="">All</option>
              <option value="Approved"${ui.attAppr === 'Approved' ? ' selected' : ''}>Approved</option>
              <option value="Pending Verification"${ui.attAppr === 'Pending Verification' ? ' selected' : ''}>Pending Verification</option>
              <option value="Rejected"${ui.attAppr === 'Rejected' ? ' selected' : ''}>Rejected</option>
            </select>
          </div>
          <button type="button" class="btn small primary" id="afApplyBtn">Apply</button>
          <button type="button" class="btn small" id="afAllDatesBtn">All Dates</button>
        </div>

        <div class="scroll"><table class="tbl">
          <thead><tr>
            <th>Date &amp; Employee</th><th>Location / Request</th><th>Check-In / Out (PKT)</th><th>Method &amp; GPS</th><th>Flags &amp; Remarks</th><th>Status</th>${recData.canReview ? '<th>HR Action</th>' : ''}
          </tr></thead>
          <tbody>${ui.lastRecords.map(r => `
            <tr>
              <td><b>${esc(r.employeeName)}</b><div class="meta">${esc(r.staffId)} · ${esc(r.attendanceDate)}</div></td>
              <td>
                <b>${esc(r.workLocationType)}</b>
                ${r.clientName ? `<div class="meta">${esc(r.clientCode)} — ${esc(r.clientName)}</div>` : ''}
                ${r.locationRequestId ? `<div class="meta">Req: <b>${esc(r.locationRequestId)}</b> (${esc(r.locationRequestStatus || '')}${r.locationApprovedBy ? ' by ' + esc(r.locationApprovedBy) : ''})</div>` : ''}
              </td>
              <td class="mono">In: ${esc(r.checkInShortPkt)}<br>Out: ${esc(r.checkOutShortPkt || 'Missing')}<div class="meta">${esc(r.durationDisplay || '')}</div></td>
              <td>
                <span class="pill">${esc(r.verificationMethod)}</span>
                ${r.fourWaySummary ? `<div class="meta mono" style="margin-top:2px;color:#0f4c5c"><b>${esc(r.fourWaySummary)}</b></div>` : ''}
                ${r.gpsLatitude != null ? `<div class="meta mono">${r.gpsLatitude}, ${r.gpsLongitude}${r.distanceMeters != null ? ` (${r.distanceMeters}m)` : ''}</div>` : ''}
                ${r.photoReference ? `<button type="button" class="btn small" style="margin-top:4px;font-size:11px" data-act="att-view-photo" data-arg="${esc(r.photoReference)}">View Photo</button>` : ''}
              </td>
              <td class="meta">
                ${toArr(r.flags).length ? `<div style="color:#b45309">${esc(toArr(r.flags).join('; '))}</div>` : 'Clean'}
                ${r.explanation ? `<div>Staff: "${esc(r.explanation)}"</div>` : ''}
                ${r.hrRemarks ? `<div style="color:#0f2942">HR: "${esc(r.hrRemarks)}"</div>` : ''}
              </td>
              <td>
                <span class="pill ${r.attendanceStatus === 'Late' ? 'warn' : (r.attendanceStatus === 'Rejected' ? 'err' : 'good')}">${esc(r.attendanceStatus)}</span><br>
                <span class="pill ${r.approvalStatus === 'Approved' ? 'good' : (r.approvalStatus === 'Rejected' ? 'err' : 'warn')}" style="margin-top:3px">${esc(r.approvalStatus)}</span>
              </td>
              ${recData.canReview ? `<td style="white-space:nowrap">
                <button type="button" class="btn small good" data-act="att-review" data-arg="${esc(r.attendanceId)}|Approved">Approve</button>
                <button type="button" class="btn small danger" data-act="att-review" data-arg="${esc(r.attendanceId)}|Rejected">Reject</button>
              </td>` : ''}
            </tr>
          `).join('') || `<tr><td colspan="${recData.canReview ? 7 : 6}" class="empty">No attendance records match the selected filters.</td></tr>`}</tbody>
        </table></div>
    `;

    const applyFilters = () => {
      ui.attDate = document.getElementById('af_date').value;
      const e = document.getElementById('af_emp'); if (e) ui.attEmp = e.value;
      const d = document.getElementById('af_dept'); if (d) ui.attDept = d.value;
      ui.attLoc = document.getElementById('af_loc').value;
      ui.attAppr = document.getElementById('af_appr').value;
      renderHrAttendance();
    };
    document.getElementById('afApplyBtn').addEventListener('click', applyFilters);
    document.getElementById('afAllDatesBtn').addEventListener('click', () => { ui.attDate = ''; renderHrAttendance(); });
  }

  function exportAttendanceCsv() {
    const hdr = ['Attendance ID','Date','Staff ID','Employee Name','Department','Location','Client','Request ID','Assignment Category','Location Approved By','Check-In PKT','Check-Out PKT','Duration','Method','4-Way Check','Latitude','Longitude','Accuracy(m)','Distance(m)','Status','Approval','Approved By','Flags','Explanation','HR Remarks'];
    const rows = ui.lastRecords.map(r => [
      r.attendanceId, r.attendanceDate, r.staffId, r.employeeName, r.department, r.workLocationType, r.clientName,
      r.locationRequestId, r.assignmentCategory, r.locationApprovedBy,
      r.checkInTimePkt, r.checkOutTimePkt, r.durationDisplay, r.verificationMethod, r.fourWaySummary, r.gpsLatitude, r.gpsLongitude,
      r.locationAccuracy, r.distanceMeters, r.attendanceStatus, r.approvalStatus, r.approvedBy, toArr(r.flags).join('; '), r.explanation, r.hrRemarks
    ].map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[hdr.join(',')].concat(rows).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `TFCO_Attendance_${ui.attDate || 'All'}.csv`;
    a.click();
  }

  async function viewPrivatePhoto(fileName) {
    try {
      const token = sessionStorage.getItem('tfco_token') || localStorage.getItem('tfco_token') || (state.token || '');
      const res = await fetch('/api/attendance/photo/' + encodeURIComponent(fileName), {
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      if (!res.ok) throw new Error('Unable to load photograph (' + res.status + ')');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      showModal(`
        <div style="max-width:520px;width:90vw;text-align:center">
          <h3 style="margin-top:0">Attendance Verification Photo</h3>
          <img src="${url}" style="max-width:100%;border-radius:10px;border:1px solid #cbd5e1" alt="Verification Photo">
          <div style="margin-top:12px"><button type="button" class="btn primary" onclick="window.TFCO.closeModal()">Close</button></div>
        </div>
      `);
    } catch (err) { showToast(err.message || 'Could not load photo.', true); }
  }

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.getAttribute('data-act');
    const arg = el.getAttribute('data-arg') || '';
    if (act === 'att-view-photo') { viewPrivatePhoto(arg); }
    else if (act === 'att-subtab') { ui.attSubTab = arg; renderHrAttendance(); }
    else if (act === 'wlr-decide') {
      const [rid, dec] = arg.split('|');
      const remarks = prompt(dec === 'Rejected' ? `Mandatory reason for rejecting ${rid}:` : `Optional approval remarks for ${rid}:`);
      if (remarks === null) return;
      if (dec === 'Rejected' && !remarks.trim()) { showToast('Rejection remarks are required.', true); return; }
      try {
        await api(`/api/location-requests/${encodeURIComponent(rid)}/decide`, { method: 'POST', body: JSON.stringify({ decision: dec, remarks: remarks.trim() }) });
        showToast(`Work Location Request ${rid} ${dec}.`);
        renderHrAttendance();
      } catch (err) { showToast(err.message || 'Decision failed.', true); }
    }
    else if (act === 'att-review') {
      const [aid, dec] = arg.split('|');
      const remarks = prompt(`Enter HR remarks for marking ${aid} as "${dec}":`) || '';
      try {
        await api(`/api/attendance/${encodeURIComponent(aid)}/review`, { method: 'POST', body: JSON.stringify({ decision: dec, remarks }) });
        showToast(`Attendance ${aid} marked ${dec}.`);
        renderHrAttendance();
      } catch (err) { showToast(err.message || 'Review failed.', true); }
    }
  });

  function renderTab(tab) {
    if (tab === 'mobapp') renderMobilePortal();
    else if (tab === 'hratt') renderHrAttendance();
  }

  return { renderTab, renderMobilePortal, renderHrAttendance };
})();
