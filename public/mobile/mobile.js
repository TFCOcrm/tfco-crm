/* TFCO MOBILE v1.0 — GPS-First Attendance & Live Camera Verification
 * Connected directly to the single shared TFCO CRM backend (/api/auth/*, /api/mobile/*, /api/attendance/*)
 * Privacy-first: foreground-only GPS on active Check-In / Check-Out; live camera only (no gallery upload).
 */
(function () {
  'use strict';

  const TOKEN_KEY = 'tfco_mobile_token';
  const QR_KEY = 'tfco_scanned_qr';
  const urlQr = new URLSearchParams(window.location.search).get('qr') || '';
  if (urlQr) {
    try { sessionStorage.setItem(QR_KEY, urlQr); } catch {}
    try { window.history.replaceState({}, '', '/mobile/'); } catch {}
  }
  const app = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    scannedQr: urlQr || (function () { try { return sessionStorage.getItem(QR_KEY) || ''; } catch { return ''; } })(),
    qrAutoRouted: false,
    boot: null,
    view: 'home', // 'home' | 'checkin' | 'checkout' | 'request' | 'history'
    locType: 'TFCO Office',
    assignCat: 'Audit Assignment',
    verMethod: 'GPS', // 'GPS' | 'Camera'
    myWlrs: [],
    clientId: '',
    clientSearch: '',
    engagementId: '',
    explanation: '',
    gps: null, // { lat, lng, accuracy, capturedAt }
    gpsErr: '',
    gpsBusy: false,
    camStream: null,
    qrScanning: false,
    qrScanTimer: null,
    photoDataUrl: '',
    busy: false,
    msg: null, // { type: 'good'|'warn'|'err', text }
    deferredInstallPrompt: null
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.deferredInstallPrompt = e;
    render();
  });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }

  async function api(path, opts = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (app.token) headers['Authorization'] = 'Bearer ' + app.token;
    const res = await fetch(path, Object.assign({}, opts, { headers }));
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      app.token = '';
      localStorage.removeItem(TOKEN_KEY);
      app.boot = null;
      render();
      throw new Error(data.error || 'Session expired. Please sign in again.');
    }
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  }

  function stopCamera() {
    if (app.qrScanTimer) { clearInterval(app.qrScanTimer); app.qrScanTimer = null; }
    app.qrScanning = false;
    if (app.camStream) {
      try { app.camStream.getTracks().forEach(t => t.stop()); } catch {}
      app.camStream = null;
    }
  }

  function extractQrToken(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      if (s.includes('qr=')) {
        const u = new URL(s.startsWith('http') ? s : ('https://crm.tanveerfaisalco.com/' + s.replace(/^\/+/, '')));
        const q = u.searchParams.get('qr');
        if (q) return q.trim();
      }
    } catch {}
    return s;
  }

  async function startQrScanner() {
    stopCamera();
    app.msg = null;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      app.msg = { type: 'err', text: 'Camera QR scanning requires HTTPS in Chrome or Safari. You can also scan the Reception QR using your phone camera app directly.' };
      render(); return;
    }
    try {
      app.camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      app.qrScanning = true;
      render();
      const vid = document.getElementById('mQrVideo');
      if (vid) { vid.srcObject = app.camStream; await vid.play().catch(() => {}); }
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const detector = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

      app.qrScanTimer = setInterval(async () => {
        const v = document.getElementById('mQrVideo');
        if (!v || !v.videoWidth || !app.qrScanning) return;
        let found = '';
        try {
          if (detector) {
            const codes = await detector.detect(v);
            if (codes && codes.length) found = codes[0].rawValue || '';
          }
          if (!found && window.jsQR) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
            if (code && code.data) found = code.data;
          }
        } catch {}
        if (found) {
          const tok = extractQrToken(found);
          stopCamera();
          app.scannedQr = tok;
          try { sessionStorage.setItem(QR_KEY, tok); } catch {}
          app.locType = 'TFCO Office';
          app.verMethod = 'GPS';
          const hasOpen = !!(app.boot && app.boot.activeSession);
          app.view = hasOpen ? 'checkout' : 'checkin';
          app.msg = {
            type: 'good',
            text: hasOpen
              ? '✓ Office Reception QR Scanned — Ready for Check-Out (4-Way Verification Active).'
              : '✓ Office Reception QR Scanned — Ready for Office Check-In (4-Way Verification Active).'
          };
          requestGps();
          render();
        }
      }, 280);
    } catch (err) {
      app.qrScanning = false;
      app.msg = { type: 'err', text: 'Camera permission denied or unavailable: ' + (err.message || '') };
      render();
    }
  }

  async function loadBootstrap() {
    if (!app.token) { render(); return; }
    try {
      const b = await api('/api/mobile/bootstrap');
      const toArr = v => Array.isArray(v) ? v : (v ? [v] : []);
      b.recentHistory = toArr(b.recentHistory);
      b.clients = toArr(b.clients);
      b.engagements = toArr(b.engagements);
      b.modules = toArr(b.modules);
      app.boot = b;
      try {
        const w = await api('/api/location-requests');
        app.myWlrs = toArr(w.myRequests);
      } catch {}
      // Smart Single-QR Routing: if employee scanned the Office Reception QR, auto-open Check-In or Check-Out!
      if (app.scannedQr && !app.qrAutoRouted) {
        app.qrAutoRouted = true;
        app.locType = 'TFCO Office';
        app.verMethod = 'GPS';
        app.view = b.activeSession ? 'checkout' : 'checkin';
        app.msg = {
          type: 'good',
          text: b.activeSession
            ? '✓ Office Reception QR detected — Ready for Check-Out (4-Way Check Active).'
            : '✓ Office Reception QR detected — Ready for Office Check-In (4-Way Check Active).'
        };
        requestGps();
      }
    } catch (err) {
      app.msg = { type: 'err', text: err.message };
    }
    render();
  }

  function requestGps() {
    if (!navigator.geolocation) {
      app.gpsErr = 'GPS is unavailable on this browser/device. You can switch to Live Camera verification or submit an exception.';
      render();
      return;
    }
    app.gpsBusy = true;
    app.gpsErr = '';
    render();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        app.gpsBusy = false;
        app.gps = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
          capturedAt: Date.now()
        };
        render();
      },
      (err) => {
        app.gpsBusy = false;
        const map = {
          1: 'Location permission was denied. Enable foreground location or use Live Camera verification.',
          2: 'GPS position is currently unavailable. Try again or use Live Camera verification.',
          3: 'GPS request timed out. Try again or use Live Camera verification.'
        };
        app.gpsErr = map[err.code] || 'Could not determine GPS location.';
        render();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function startLiveCamera() {
    stopCamera();
    app.photoDataUrl = '';
    app.msg = null;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      app.msg = { type: 'err', text: 'Live camera is not supported on this browser. Please open TFCO Mobile over HTTPS in Chrome or Safari.' };
      render();
      return;
    }
    try {
      app.camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      render();
      const vid = document.getElementById('mCamVideo');
      if (vid) { vid.srcObject = app.camStream; vid.play().catch(() => {}); }
    } catch (err) {
      app.msg = { type: 'err', text: 'Camera permission denied or unavailable: ' + (err.message || '') };
      render();
    }
  }

  function captureLiveFrame() {
    const vid = document.getElementById('mCamVideo');
    if (!vid || !vid.videoWidth) return;
    const canvas = document.createElement('canvas');
    const maxW = 640;
    const scale = Math.min(1, maxW / vid.videoWidth);
    canvas.width = Math.round(vid.videoWidth * scale);
    canvas.height = Math.round(vid.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    app.photoDataUrl = canvas.toDataURL('image/jpeg', 0.8);
    stopCamera();
    render();
  }

  async function submitCheckIn() {
    if (app.busy) return;
    if (app.locType === 'Client Site' && !app.clientId) {
      app.msg = { type: 'warn', text: 'Please select a client before checking in at a Client Site.' };
      render(); return;
    }
    if (app.verMethod === 'Camera' && !app.photoDataUrl) {
      app.msg = { type: 'warn', text: 'Please capture a live camera photograph first.' };
      render(); return;
    }
    app.busy = true; app.msg = null; render();
    try {
      const coordAgeSec = app.gps ? Math.round((Date.now() - app.gps.capturedAt) / 1000) : null;
      const payload = {
        requestId: 'CI-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        workLocationType: app.locType,
        assignmentCategory: app.assignCat,
        verificationMethod: app.verMethod,
        clientId: app.locType === 'Client Site' ? app.clientId : '',
        engagementId: app.locType === 'Client Site' ? app.engagementId : '',
        latitude: app.gps ? app.gps.lat : null,
        longitude: app.gps ? app.gps.lng : null,
        accuracy: app.gps ? app.gps.accuracy : null,
        coordAgeSec,
        photoDataUrl: app.photoDataUrl || '',
        liveCameraCaptured: !!app.photoDataUrl,
        receptionQrToken: app.scannedQr || '',
        explanation: app.explanation.trim(),
        exceptionReason: (!app.gps && app.verMethod === 'GPS') ? (app.gpsErr || 'GPS Unavailable') : ''
      };
      const r = await api('/api/attendance/check-in', { method: 'POST', body: JSON.stringify(payload) });
      app.photoDataUrl = '';
      app.explanation = '';
      app.gps = null;
      app.scannedQr = '';
      try { sessionStorage.removeItem(QR_KEY); } catch {}
      const flagsTxt = (r.record && r.record.flags && r.record.flags.length) ? (' (' + r.record.flags.join('; ') + ')') : '';
      app.msg = {
        type: (r.record && r.record.approvalStatus === 'Approved') ? 'good' : 'warn',
        text: `Checked in at ${r.record.checkInShortPkt} PKT — Status: ${r.record.approvalStatus}${flagsTxt}`
      };
      app.view = 'home';
      await loadBootstrap();
    } catch (err) {
      app.msg = { type: 'err', text: err.message };
    } finally {
      app.busy = false; render();
    }
  }

  async function submitCheckOut() {
    if (app.busy) return;
    app.busy = true; app.msg = null; render();
    try {
      const payload = {
        latitude: app.gps ? app.gps.lat : null,
        longitude: app.gps ? app.gps.lng : null,
        accuracy: app.gps ? app.gps.accuracy : null,
        photoDataUrl: app.photoDataUrl || '',
        liveCameraCaptured: !!app.photoDataUrl,
        receptionQrToken: app.scannedQr || '',
        explanation: app.explanation.trim()
      };
      const r = await api('/api/attendance/check-out', { method: 'POST', body: JSON.stringify(payload) });
      app.photoDataUrl = '';
      app.explanation = '';
      app.gps = null;
      app.scannedQr = '';
      try { sessionStorage.removeItem(QR_KEY); } catch {}
      app.msg = {
        type: 'good',
        text: `Checked out at ${r.record.checkOutShortPkt} PKT. Total attendance duration: ${r.record.durationDisplay}. (Not automatically billed as timesheet hours.)`
      };
      app.view = 'home';
      await loadBootstrap();
    } catch (err) {
      app.msg = { type: 'err', text: err.message };
    } finally {
      app.busy = false; render();
    }
  }

  function renderLogin() {
    return `
      <div class="m-top">
        <div class="m-brand">
          <img src="/logo.png" alt="TFCO">
          <div><h1>TFCO Mobile</h1><small>Version 1.0 · Tanveer Faisal &amp; Co.</small></div>
        </div>
      </div>
      <div class="m-body">
        ${app.deferredInstallPrompt ? `<div class="m-banner good" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>Install TFCO Mobile on your home screen.</span><button class="m-btn small primary" id="mInstallBtn">Install</button></div>` : ''}
        <div class="m-card" style="margin-top:12px">
          <h2>Employee Sign In</h2>
          <p class="m-meta" style="margin:0 0 14px">Sign in with your existing <b>TFCO CRM</b> username and password.</p>
          ${app.msg ? `<div class="m-banner ${app.msg.type}">${esc(app.msg.text)}</div>` : ''}
          <form id="mLoginForm">
            <div class="m-fld"><label>CRM Username</label><input type="text" id="mlUser" required autocomplete="username" placeholder="e.g., admin or your staff username"></div>
            <div class="m-fld"><label>Password</label><input type="password" id="mlPass" required autocomplete="current-password" placeholder="Enter your CRM password"></div>
            <button type="submit" class="m-btn primary" ${app.busy ? 'disabled' : ''}>${app.busy ? 'Signing in...' : 'Sign In to TFCO Mobile'}</button>
          </form>
        </div>
        <div class="m-meta" style="text-align:center;margin-top:12px">
          Connected securely via HTTPS to <b>crm.tanveerfaisalco.com</b><br>
          <a href="/mobile/download" style="color:var(--navy)">Installation Guide &amp; QR Code</a> · <a href="/" style="color:var(--navy)">Open Desktop CRM</a>
        </div>
      </div>
    `;
  }

  function renderHome() {
    const b = app.boot;
    const emp = b.employee;
    const act = b.activeSession;
    const tod = b.todayAttendance;
    return `
      <div class="m-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <div>
            <div class="m-meta">Welcome,</div>
            <h2 style="margin:2px 0">${esc(emp.fullName)}</h2>
            <div class="m-meta">${esc(emp.staffId)} · ${esc(emp.designation)}${emp.department ? ' · ' + esc(emp.department) : ''}</div>
          </div>
          <span class="m-pill blue">v${esc(b.appVersion)}</span>
        </div>
        <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
          <div class="m-meta">Today's Attendance Status (${esc(b.serverPktDate)} · PKT)</div>
          ${act ? `
            <div style="margin:6px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="m-pill good">Checked In · ${esc(act.checkInShortPkt)}</span>
              <span class="m-pill ${act.approvalStatus === 'Approved' ? 'good' : 'warn'}">${esc(act.approvalStatus)}</span>
              <span class="m-meta">${esc(act.workLocationType)}${act.clientName ? ' (' + esc(act.clientName) + ')' : ''}</span>
            </div>
            <button class="m-btn primary" data-mact="scan-qr" style="margin-top:8px">📷 Scan Office Reception QR (Check Out)</button>
            <button class="m-btn warn" data-mact="go-checkout" style="margin-top:6px">Check Out Manually</button>
          ` : tod ? `
            <div style="margin:6px 0">
              <span class="m-pill good">Completed</span>
              <span class="m-meta">In: ${esc(tod.checkInShortPkt)} · Out: ${esc(tod.checkOutShortPkt)} · Duration: <b>${esc(tod.durationDisplay)}</b></span>
            </div>
            <button class="m-btn primary" data-mact="scan-qr" style="margin-top:8px">📷 Scan Office Reception QR</button>
            <button class="m-btn" data-mact="go-checkin" style="margin-top:6px">Start New Check-In</button>
          ` : `
            <div style="margin:6px 0"><span class="m-pill warn">Not Checked In Yet</span></div>
            <button class="m-btn primary" data-mact="scan-qr" style="margin-top:8px">📷 Scan Office Reception QR (Check In)</button>
            <button class="m-btn good" data-mact="go-checkin" style="margin-top:6px">Check In (GPS / Client Site / Camera)</button>
          `}
        </div>
      </div>

      <div class="m-card">
        <h3>Available Modules</h3>
        <div class="m-grid" style="margin-top:8px">
          ${(b.modules || []).map(m => `
            <div class="m-mod ${m.status === 'Active' ? 'active' : 'soon'}" ${m.status === 'Active' ? `data-mact="go-checkin"` : ''}>
              <div class="m-mod-title">${esc(m.name)}</div>
              <div><span class="m-pill ${m.status === 'Active' ? 'good' : ''}">${esc(m.status)}</span></div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderCheckIn() {
    const b = app.boot;
    const filteredClients = (b.clients || []).filter(c => {
      if (!app.clientSearch.trim()) return true;
      const q = app.clientSearch.trim().toLowerCase();
      return (c.name || '').toLowerCase().includes(q) || (c.code || '').toLowerCase().includes(q);
    }).slice(0, 60);
    const clientEngs = (b.engagements || []).filter(e => e.clientId === app.clientId);

    return `
      <div class="m-card">
        <h2>Mark Attendance — Check In</h2>
        <div class="m-meta" style="margin-bottom:10px">${esc(b.employee.fullName)} · ${esc(b.serverPktFull)}</div>

        <div class="m-fld">
          <label>Work Location</label>
          <select id="mLocType">
            <option value="TFCO Office"${app.locType === 'TFCO Office' ? ' selected' : ''}>TFCO Office (${esc(b.officeName)})</option>
            <option value="Client Site"${app.locType === 'Client Site' ? ' selected' : ''}>Client Site</option>
            <option value="Other Authorized Location"${app.locType === 'Other Authorized Location' ? ' selected' : ''}>Other Authorized Location</option>
          </select>
        </div>

        ${app.locType === 'TFCO Office' ? `
          <div style="margin-bottom:10px">
            ${app.scannedQr
              ? `<div class="m-banner good">✓ <b>Office Reception QR Verified</b> · Ready for 4-Way Check-In</div>`
              : `<button type="button" class="m-btn primary" data-mact="scan-qr">📷 Scan Office Reception QR Code</button>`}
          </div>
        ` : ''}

        ${app.locType !== 'TFCO Office' ? `
          <div class="m-fld">
            <label>Assignment Category (Routes Approval Automatically)</label>
            <select id="mAssignCat">
              <option value="Audit Assignment"${app.assignCat === 'Audit Assignment' ? ' selected' : ''}>Audit Assignment (→ Supervisor 1: Momina)</option>
              <option value="Advisory Assignment"${app.assignCat === 'Advisory Assignment' ? ' selected' : ''}>Advisory Assignment (→ Supervisor 2: Aitzaz)</option>
              <option value="Other / General"${app.assignCat === 'Other / General' ? ' selected' : ''}>Other / General (→ Director/Partner: Khalid / Tanveer)</option>
            </select>
          </div>
        ` : ''}

        ${app.locType === 'Client Site' ? `
          <div class="m-fld">
            <label>Search Authorized Client (Client ID or Name)</label>
            <input type="text" id="mClientSearch" value="${esc(app.clientSearch)}" placeholder="Type client name or TFCO ID...">
          </div>
          <div class="m-fld">
            <label>Select Client (${filteredClients.length} matches)</label>
            <select id="mClientId">
              <option value="">— Select Client —</option>
              ${filteredClients.map(c => `<option value="${esc(c.id)}"${app.clientId === c.id ? ' selected' : ''}>${esc(c.code)} — ${esc(c.name)}${c.hasSiteCoords ? ' ✓ GPS' : ''}</option>`).join('')}
            </select>
          </div>
          ${clientEngs.length ? `
            <div class="m-fld">
              <label>Engagement (Optional)</label>
              <select id="mEngId">
                <option value="">— Select Engagement —</option>
                ${clientEngs.map(e => `<option value="${esc(e.id)}"${app.engagementId === e.id ? ' selected' : ''}>${esc(e.serviceType)} (${esc(e.status || '')})</option>`).join('')}
              </select>
            </div>
          ` : ''}
        ` : ''}

        <div class="m-fld">
          <label>Verification Method (GPS Preferred)</label>
          <select id="mVerMethod">
            <option value="GPS"${app.verMethod === 'GPS' ? ' selected' : ''}>GPS Location Verification (Recommended)</option>
            <option value="Camera"${app.verMethod === 'Camera' ? ' selected' : ''}>Live Camera Alternative (HR Verification Required)</option>
          </select>
        </div>

        ${app.verMethod === 'GPS' ? `
          <div class="m-banner">
            <b>Verify Current Location (No Continuous Tracking):</b> Your foreground GPS location is captured only when you tap Verify Location / Check In. TFCO Mobile never tracks your location in the background.
          </div>
          <button type="button" class="m-btn" data-mact="get-gps" ${app.gpsBusy ? 'disabled' : ''}>
            ${app.gpsBusy ? 'Capturing GPS Coordinates...' : (app.gps ? '↻ Refresh GPS Coordinates' : '📍 Verify Current Location (GPS)')}
          </button>
          ${app.gps ? `<div class="m-banner good" style="margin-top:8px">GPS Captured: <b>${app.gps.lat}, ${app.gps.lng}</b> · Accuracy: <b>±${app.gps.accuracy}m</b></div>` : ''}
          ${app.gpsErr ? `<div class="m-banner warn" style="margin-top:8px">${esc(app.gpsErr)}</div>` : ''}
        ` : `
          <div class="m-banner warn">
            <b>Verify Attendance Using Camera:</b> Only a live camera photograph is accepted (gallery uploads are disabled). Do not photograph client documents or confidential data. Photo-only attendance is submitted for HR verification.
          </div>
          ${!app.camStream && !app.photoDataUrl ? `<button type="button" class="m-btn" data-mact="start-cam">📷 Open Live Camera</button>` : ''}
          ${app.camStream ? `
            <div class="m-cam-box"><video id="mCamVideo" autoplay playsinline muted></video></div>
            <button type="button" class="m-btn primary" data-mact="snap-cam">Capture Live Photograph</button>
          ` : ''}
          ${app.photoDataUrl ? `
            <div class="m-cam-box"><img src="${app.photoDataUrl}" alt="Live Capture"></div>
            <button type="button" class="m-btn small" data-mact="start-cam">Retake Photo</button>
          ` : ''}
        `}

        <div class="m-fld" style="margin-top:10px">
          <label>Explanation / Remarks (Required if outside geofence or GPS unavailable)</label>
          <textarea id="mExplanation" rows="2" placeholder="Optional note for HR / Manager...">${esc(app.explanation)}</textarea>
        </div>

        <button type="button" class="m-btn good" data-mact="submit-checkin" ${app.busy ? 'disabled' : ''}>
          ${app.busy ? 'Submitting Check-In...' : '✓ Confirm Check In'}
        </button>
      </div>
    `;
  }

  function renderCheckOut() {
    const act = app.boot.activeSession;
    if (!act) {
      return `<div class="m-card"><h2>Check Out</h2><p class="m-meta">No active Check-In session found for today.</p><button class="m-btn primary" data-mact="go-checkin">Go to Check In</button></div>`;
    }
    return `
      <div class="m-card">
        <h2>Check Out</h2>
        <div class="m-row"><span class="m-meta">Check-In Time</span><b>${esc(act.checkInTimePkt)}</b></div>
        <div class="m-row"><span class="m-meta">Work Location</span><b>${esc(act.workLocationType)}${act.clientName ? ' (' + esc(act.clientName) + ')' : ''}</b></div>
        <div class="m-row"><span class="m-meta">Verification</span><span class="m-pill ${act.approvalStatus === 'Approved' ? 'good' : 'warn'}">${esc(act.verificationMethod)} · ${esc(act.approvalStatus)}</span></div>

        <div style="margin-top:12px;display:flex;flex-direction:column;gap:8px">
          ${app.scannedQr
            ? `<div class="m-banner good">✓ <b>Office Reception QR Verified</b> · Ready for 4-Way Check-Out</div>`
            : `<button type="button" class="m-btn primary" data-mact="scan-qr">📷 Scan Office Reception QR Code</button>`}
          <button type="button" class="m-btn" data-mact="get-gps" ${app.gpsBusy ? 'disabled' : ''}>
            ${app.gpsBusy ? 'Capturing GPS...' : (app.gps ? '✓ GPS Ready (' + app.gps.lat + ', ' + app.gps.lng + ')' : '📍 Capture Check-Out GPS (Optional)')}
          </button>
        </div>
        <div class="m-fld" style="margin-top:10px">
          <label>Check-Out Remarks (Optional)</label>
          <textarea id="mExplanation" rows="2" placeholder="Optional closing note...">${esc(app.explanation)}</textarea>
        </div>
        <div class="m-banner">Attendance duration is recorded for HR monitoring and is <b>not</b> automatically treated as billable timesheet hours.</div>
        <button type="button" class="m-btn warn" data-mact="submit-checkout" ${app.busy ? 'disabled' : ''}>
          ${app.busy ? 'Recording Check-Out...' : '✓ Confirm Check Out'}
        </button>
      </div>
    `;
  }

  function renderRequest() {
    const b = app.boot;
    const clients = (b && b.clients) || [];
    const list = app.myWlrs || [];
    return `
      <div class="m-card">
        <h2>Work Location Request</h2>
        <p class="m-meta" style="margin:0 0 10px">Request approval before working at a <b>Client Site</b> or <b>Other Authorized Location</b>.</p>
        <form id="mWlrForm">
          <div class="m-fld">
            <label>Work Location Type</label>
            <select id="mw_loc">
              <option value="Client Site">Client Site</option>
              <option value="Other Authorized Location">Other Authorized Location</option>
            </select>
          </div>
          <div class="m-fld">
            <label>Assignment Category</label>
            <select id="mw_cat">
              <option value="Audit Assignment">Audit Assignment (→ Momina)</option>
              <option value="Advisory Assignment">Advisory Assignment (→ Aitzaz)</option>
              <option value="Other / General">Other / General (→ Khalid / Tanveer)</option>
            </select>
          </div>
          <div class="m-fld">
            <label>Date (PKT)</label>
            <input type="date" id="mw_date" value="${esc(b.serverPktDate)}" required>
          </div>
          <div class="m-fld" id="mwClientBox">
            <label>Client (Required for Client Site)</label>
            <select id="mw_client">
              <option value="">— Select Authorized Client —</option>
              ${clients.slice(0, 120).map(c => `<option value="${esc(c.id)}">${esc(c.code)} — ${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="m-fld">
            <label>Reason / Site Details</label>
            <textarea id="mw_reason" rows="2" required placeholder="State assignment or site location..."></textarea>
          </div>
          <button type="submit" class="m-btn primary" ${app.busy ? 'disabled' : ''}>${app.busy ? 'Submitting...' : 'Submit Work Location Request'}</button>
        </form>
      </div>
      <div class="m-card">
        <h3>My Requests (${list.length})</h3>
        ${list.slice(0, 10).map(r => `
          <div class="m-row" style="flex-direction:column;align-items:stretch">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>${esc(r.requestDate)} · ${esc(r.workLocationType)}</b>
              <span class="m-pill ${r.status === 'Approved' ? 'good' : (r.status === 'Rejected' ? 'err' : 'warn')}">${esc(r.status)}</span>
            </div>
            <div class="m-meta">${esc(r.assignmentCategory)}${r.clientName ? ' · ' + esc(r.clientName) : ''}</div>
            <div class="m-meta">Routed to: ${esc((Array.isArray(r.routedApproverNames) ? r.routedApproverNames : [r.routedApproverNames]).filter(Boolean).join(' / '))}</div>
          </div>
        `).join('') || '<div class="m-meta">No work location requests yet.</div>'}
      </div>
    `;
  }

  function renderHistory() {
    const hist = (app.boot && app.boot.recentHistory) || [];
    return `
      <div class="m-card">
        <h2>My Recent Attendance (PKT)</h2>
        ${hist.length ? hist.map(r => `
          <div class="m-row" style="flex-direction:column;align-items:stretch">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>${esc(r.attendanceDate)} — ${esc(r.workLocationType)}</b>
              <span class="m-pill ${r.approvalStatus === 'Approved' ? 'good' : (r.approvalStatus === 'Rejected' ? 'err' : 'warn')}">${esc(r.approvalStatus)}</span>
            </div>
            <div class="m-meta">In: ${esc(r.checkInShortPkt)} · Out: ${esc(r.checkOutShortPkt || 'Pending')} · Duration: <b>${esc(r.durationDisplay || '—')}</b> · ${esc(r.verificationMethod)}</div>
            ${r.clientName ? `<div class="m-meta">Client: ${esc(r.clientCode)} — ${esc(r.clientName)}</div>` : ''}
            ${r.hrRemarks ? `<div class="m-meta" style="color:var(--navy)">HR Note: ${esc(r.hrRemarks)}</div>` : ''}
          </div>
        `).join('') : '<div class="m-meta">No attendance records recorded yet.</div>'}
      </div>
    `;
  }

  function render() {
    const root = document.getElementById('mobileApp');
    if (!app.token || !app.boot) {
      root.innerHTML = renderLogin();
      bindEvents();
      return;
    }
    const content = app.view === 'checkin' ? renderCheckIn()
                  : app.view === 'checkout' ? renderCheckOut()
                  : app.view === 'request' ? renderRequest()
                  : app.view === 'history' ? renderHistory()
                  : renderHome();
    root.innerHTML = `
      <div class="m-top">
        <div class="m-brand">
          <img src="/logo.png" alt="TFCO">
          <div><h1>TFCO Mobile</h1><small>${esc(app.boot.employee.fullName)}</small></div>
        </div>
        <button class="m-btn small" data-mact="logout" style="background:rgba(255,255,255,.15);color:#fff;border-color:rgba(255,255,255,.3)">Logout</button>
      </div>
      <div class="m-body">
        ${app.msg ? `<div class="m-banner ${app.msg.type}">${esc(app.msg.text)}</div>` : ''}
        ${app.qrScanning ? `
          <div class="m-card" style="border:2px solid var(--navy)">
            <h2>Scan Office Reception QR</h2>
            <p class="m-meta" style="margin:0 0 8px">Point your camera at the printed TFCO Office Reception QR poster.</p>
            <div class="m-cam-box"><video id="mQrVideo" autoplay playsinline muted></video></div>
            <button type="button" class="m-btn warn" data-mact="stop-qr">Cancel Scanner</button>
          </div>
        ` : content}
      </div>
      <div class="m-nav">
        <button class="${app.view === 'home' ? 'on' : ''}" data-mact="nav" data-arg="home">Home</button>
        <button class="${app.view === 'checkin' ? 'on' : ''}" data-mact="nav" data-arg="checkin">Check In</button>
        <button class="${app.view === 'checkout' ? 'on' : ''}" data-mact="nav" data-arg="checkout">Check Out</button>
        <button class="${app.view === 'request' ? 'on' : ''}" data-mact="nav" data-arg="request">Request</button>
        <button class="${app.view === 'history' ? 'on' : ''}" data-mact="nav" data-arg="history">History</button>
      </div>
    `;
    bindEvents();
    if (app.camStream) {
      const vid = document.getElementById(app.qrScanning ? 'mQrVideo' : 'mCamVideo');
      if (vid && !vid.srcObject) { vid.srcObject = app.camStream; vid.play().catch(() => {}); }
    }
  }

  function bindEvents() {
    const lf = document.getElementById('mLoginForm');
    if (lf) {
      lf.addEventListener('submit', async (e) => {
        e.preventDefault();
        const uVal = (document.getElementById('mlUser').value || '').trim();
        const pVal = document.getElementById('mlPass').value || '';
        if (!uVal || !pVal) { app.msg = { type: 'warn', text: 'Please enter both username and password.' }; render(); return; }
        app.busy = true; app.msg = null; render();
        try {
          const r = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username: uVal, password: pVal })
          });
          app.token = r.token;
          localStorage.setItem(TOKEN_KEY, r.token);
          app.busy = false;
          await loadBootstrap();
        } catch (err) {
          app.busy = false;
          app.msg = { type: 'err', text: err.message };
          render();
          const uEl = document.getElementById('mlUser');
          if (uEl) uEl.value = uVal;
        }
      });
    }
    const ib = document.getElementById('mInstallBtn');
    if (ib && app.deferredInstallPrompt) {
      ib.addEventListener('click', async () => {
        app.deferredInstallPrompt.prompt();
        await app.deferredInstallPrompt.userChoice;
        app.deferredInstallPrompt = null;
        render();
      });
    }
    const loc = document.getElementById('mLocType');
    if (loc) loc.addEventListener('change', (e) => { app.locType = e.target.value; render(); });
    const ac = document.getElementById('mAssignCat');
    if (ac) ac.addEventListener('change', (e) => { app.assignCat = e.target.value; });
    const mwLoc = document.getElementById('mw_loc');
    if (mwLoc) mwLoc.addEventListener('change', () => { const b = document.getElementById('mwClientBox'); if (b) b.hidden = (mwLoc.value !== 'Client Site'); });
    const mwForm = document.getElementById('mWlrForm');
    if (mwForm) {
      mwForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          workLocationType: document.getElementById('mw_loc').value,
          assignmentCategory: document.getElementById('mw_cat').value,
          requestDate: document.getElementById('mw_date').value,
          clientId: document.getElementById('mw_client').value,
          reason: document.getElementById('mw_reason').value.trim()
        };
        app.busy = true; app.msg = null; render();
        try {
          const r = await api('/api/location-requests', { method: 'POST', body: JSON.stringify(payload) });
          const names = (Array.isArray(r.request.routedApproverNames) ? r.request.routedApproverNames : [r.request.routedApproverNames]).filter(Boolean).join(' / ');
          app.msg = { type: 'good', text: `Request ${r.request.requestId} sent to ${names}.` };
          app.busy = false;
          await loadBootstrap();
        } catch (err) {
          app.busy = false; app.msg = { type: 'err', text: err.message }; render();
        }
      });
    }
    const vm = document.getElementById('mVerMethod');
    if (vm) vm.addEventListener('change', (e) => { stopCamera(); app.verMethod = e.target.value; render(); });
    const cs = document.getElementById('mClientSearch');
    if (cs) cs.addEventListener('input', (e) => { app.clientSearch = e.target.value; render(); const n = document.getElementById('mClientSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    const cid = document.getElementById('mClientId');
    if (cid) cid.addEventListener('change', (e) => { app.clientId = e.target.value; app.engagementId = ''; render(); });
    const eid = document.getElementById('mEngId');
    if (eid) eid.addEventListener('change', (e) => { app.engagementId = e.target.value; });
    const exp = document.getElementById('mExplanation');
    if (exp) exp.addEventListener('input', (e) => { app.explanation = e.target.value; });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mact]');
    if (!btn) return;
    const act = btn.getAttribute('data-mact');
    const arg = btn.getAttribute('data-arg') || '';
    if (act === 'nav') { stopCamera(); app.msg = null; app.view = arg; render(); }
    else if (act === 'go-checkin') { stopCamera(); app.msg = null; app.view = 'checkin'; render(); }
    else if (act === 'go-checkout') { stopCamera(); app.msg = null; app.view = 'checkout'; render(); }
    else if (act === 'get-gps') { requestGps(); }
    else if (act === 'scan-qr') { startQrScanner(); }
    else if (act === 'stop-qr') { stopCamera(); render(); }
    else if (act === 'start-cam') { startLiveCamera(); }
    else if (act === 'snap-cam') { captureLiveFrame(); }
    else if (act === 'submit-checkin') { submitCheckIn(); }
    else if (act === 'submit-checkout') { submitCheckOut(); }
    else if (act === 'logout') {
      stopCamera();
      api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
      app.token = ''; app.boot = null; localStorage.removeItem(TOKEN_KEY);
      render();
    }
  });

  loadBootstrap();
})();
