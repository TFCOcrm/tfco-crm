/* TANVEER FAISAL & CO. — TFCO AI BOT (tfco_ai_bot.js)
 * Modules:
 *   1. Contextual Help (?) Button (Role-filtered)
 *   2. Universal Smart Search Box (Header, RBAC-enforced)
 *   3. Floating TFCO AI Chat Panel (Expandable Full-Screen, Typed + Voice + TTS + Feedback)
 *   4. Voice Assistant (Web Speech API, Configurable Activation Phrase "OK", Privacy Controls)
 *   5. TFCO Client Discussion Mode (Privacy Presentation Mode for Client Meetings)
 *   6. TFCO AI Training Center (Custom Commands, Knowledge Approval Lifecycle, Feedback Queue)
 */
window.TFCO_AIBOT = (function () {
  'use strict';
  const T = window.TFCO;
  const { state, esc, showToast, showModal, closeModal, api, loadDb } = T;

  const ui = {
    cfg: null,
    chatOpen: false,
    chatMinimized: false,
    chatExpanded: false,
    messages: [],
    ttsEnabled: false,
    voiceLang: 'en-US',
    listening: false,
    discussionListening: false,
    recognition: null,
    searchTimer: null,
    trainingTab: 'articles', // 'articles' | 'commands' | 'feedback' | 'settings' | 'provider'
    articles: null,
    commands: null,
    feedback: null,
    discussionArticle: null,
    selectedClientId: '',
    convState: null
  };

  async function ensureConfig(force) {
    if (ui.cfg && !force) return ui.cfg;
    try {
      ui.cfg = await api('/api/aibot/config');
      if (ui.cfg && ui.cfg.config) {
        ui.ttsEnabled = !!ui.cfg.config.ttsEnabled;
        ui.voiceLang = ui.cfg.config.voiceLanguage || 'en-US';
      }
      // Show AI Training tab only for Admin / Partner / Executive Director
      const trBtn = document.querySelector('#nav button[data-arg="aitrain"]');
      if (trBtn && ui.cfg && ui.cfg.permissions) {
        trBtn.hidden = !ui.cfg.permissions.canApproveKnowledge;
      }
    } catch {}
    return ui.cfg;
  }

  function speakText(text) {
    if (!ui.ttsEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || '').slice(0, 400));
      u.lang = ui.voiceLang || 'en-US';
      window.speechSynthesis.speak(u);
    } catch {}
  }

  // =========================================================================
  // 1. CONTEXTUAL HELP (?) MODAL (ROLE-FILTERED)
  // =========================================================================
  async function openContextualHelp(overrideTab) {
    await ensureConfig();
    const curTab = overrideTab || (state.ui && state.ui.tab) || 'check';
    const articles = (ui.cfg && ui.cfg.helpArticles) ? ui.cfg.helpArticles : [];
    const currentHelp = articles.find(a => a.tab === curTab) || articles[0];

    showModal(`
      <div style="max-width:860px;width:94vw">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <div>
            <h2 style="margin:0">TFCO CRM Contextual Help</h2>
            <div class="meta">Active Screen: <b>${esc(currentHelp ? currentHelp.title : curTab)}</b> · Role: <b>${esc(state.user ? state.user.role : '')}</b> (Role-Filtered)</div>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn small primary" data-act="aibot-open-from-help">Ask TFCO AI Bot</button>
            <button type="button" class="btn small" data-act="modal-close">Close</button>
          </div>
        </div>
        <div class="row" style="margin-bottom:12px">
          <input type="search" id="helpSearchInput" placeholder="Search help topics, instructions, FAQs, troubleshooting..." style="flex:1">
        </div>
        <div class="filters" style="margin-bottom:12px">
          ${articles.map(a => `<button type="button" class="chip" data-act="aibot-open-help" data-arg="${esc(a.tab)}" aria-pressed="${currentHelp && a.id === currentHelp.id ? 'true' : 'false'}">${esc(a.title)}</button>`).join('')}
        </div>
        <div id="helpArticleBody">
          ${currentHelp ? `
            <div class="dash-card">
              <h3>Step-by-Step Instructions — ${esc(currentHelp.title)}</h3>
              <ol style="margin:6px 0 0 18px;line-height:1.6">${(currentHelp.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
            </div>
            <div class="dash-card">
              <h3>Frequently Asked Questions</h3>
              <ul style="margin:6px 0 0 18px;line-height:1.6">${(currentHelp.faqs || []).map(f => `<li>${esc(f)}</li>`).join('')}</ul>
            </div>
            <div class="dash-card">
              <h3>Troubleshooting</h3>
              <div class="meta">${esc(currentHelp.troubleshooting || '')}</div>
            </div>
          ` : '<div class="meta">No help articles available for this screen.</div>'}
        </div>
      </div>
    `);

    const hIn = document.getElementById('helpSearchInput');
    if (hIn) {
      hIn.addEventListener('input', () => {
        const q = hIn.value.trim().toLowerCase();
        const box = document.getElementById('helpArticleBody');
        if (!box) return;
        if (!q) { openContextualHelp(curTab); return; }
        const matched = articles.filter(a => `${a.title} ${(a.steps||[]).join(' ')} ${(a.faqs||[]).join(' ')} ${a.troubleshooting}`.toLowerCase().includes(q));
        box.innerHTML = matched.length ? matched.map(a => `
          <div class="dash-card">
            <h3>${esc(a.title)}</h3>
            <ol style="margin:6px 0 0 18px">${(a.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
            <div class="meta" style="margin-top:6px"><b>Troubleshooting:</b> ${esc(a.troubleshooting)}</div>
          </div>`).join('') : '<div class="meta">No matching help articles. Click <b>Ask TFCO AI Bot</b> above.</div>';
      });
    }
  }

  // =========================================================================
  // 2. UNIVERSAL SMART SEARCH (HEADER)
  // =========================================================================
  function initUniversalSearch() {
    const inp = document.getElementById('globalSmartSearch');
    const dd  = document.getElementById('globalSearchDropdown');
    if (!inp || !dd) return;

    inp.addEventListener('input', () => {
      clearTimeout(ui.searchTimer);
      const q = inp.value.trim();
      if (q.length < 2) { dd.hidden = true; dd.innerHTML = ''; return; }
      ui.searchTimer = setTimeout(async () => {
        try {
          const res = await api(`/api/aibot/search?q=${encodeURIComponent(q)}&scope=all`);
          const items = res.results || [];
          dd.hidden = false;
          dd.innerHTML = `
            <div style="padding:8px 12px;border-bottom:1px solid var(--border,#e5e7eb);display:flex;justify-content:space-between;align-items:center">
              <span class="meta"><b>${items.length}</b> authorized match(es) for "${esc(q)}"</span>
              <button type="button" class="btn small primary" data-act="aibot-ask-from-search" data-arg="${esc(q)}">Ask TFCO AI Bot</button>
            </div>
            ${items.length ? items.map(it => `
              <div class="gs-item">
                <div style="flex:1">
                  <div><span class="pill info">${esc(it.category)}</span> <b>${esc(it.title)}</b></div>
                  <div class="meta" style="margin-top:2px">${esc(it.description || '').slice(0, 140)}</div>
                  <div class="meta" style="font-size:11px">Source: ${esc(it.source || '')}${it.lastUpdated ? ` · Updated ${esc(it.lastUpdated)}` : ''}</div>
                </div>
                <button type="button" class="btn small" data-act="${esc(it.openAction)}" data-arg="${esc(it.openArg)}">Open Record</button>
              </div>
            `).join('') : '<div style="padding:12px" class="meta">No direct matches found. Click <b>Ask TFCO AI Bot</b> to query further.</div>'}
          `;
        } catch (err) {
          dd.hidden = false;
          dd.innerHTML = `<div style="padding:10px" class="meta">Search error: ${esc(err.message)}</div>`;
        }
      }, 220);
    });

    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && inp.value.trim()) {
        e.preventDefault();
        dd.hidden = true;
        openChatAndAsk(inp.value.trim(), false);
      } else if (e.key === 'Escape') {
        dd.hidden = true;
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.global-search-wrap')) dd.hidden = true;
    });
  }

  // =========================================================================
  // 3. APPROVED KNOWLEDGE PROCEDURE VIEWER (10-SECTION CARD)
  // =========================================================================
  function renderArticleCardHtml(art, jurPrompt, isDiscussionMode) {
    if (!art) return '';
    return `
      <div class="aibot-proc-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
          <div>
            <span class="pill good">${esc(art.sourceType || 'Approved Internal Guidance')}</span>
            <span class="pill info">${esc(art.category || '')}</span>
            <h3 style="margin:6px 0 2px">${esc(art.title)}</h3>
            <div class="meta">ID: ${esc(art.articleId)} v${esc(art.version || '1.0')} · Authority: <b>${esc(art.authority || '')}</b> · Last Verified: <b>${esc(art.lastVerifiedDate || '—')}</b></div>
          </div>
          ${!isDiscussionMode ? `<button type="button" class="btn small" data-act="aibot-discussion-open" data-arg="${esc(art.articleId)}">Present in Discussion Mode</button>` : ''}
        </div>
        ${jurPrompt ? `<div class="banner warn" style="margin:10px 0">${esc(jurPrompt)}</div>` : ''}
        ${art.jurisdictionNote ? `<div class="banner info" style="margin:8px 0;font-size:12px"><b>Jurisdiction Note:</b> ${esc(art.jurisdictionNote)}</div>` : ''}
        <div class="aibot-proc-grid">
          <div><b>1. Procedure Overview</b><p>${esc(art.overview || '')}</p></div>
          <div><b>2. Eligibility &amp; Applicability</b><p>${esc(art.eligibility || '')}</p></div>
          <div><b>3. Required Documents</b><ul>${(art.requiredDocuments || []).map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>
          <div><b>4. Registration / Compliance Steps</b><ol>${(art.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
          <div><b>5. Official References</b><ul>${(art.officialReferences || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>
          <div><b>6. Estimated Processing Timeline</b><p>${esc(art.estimatedTimeline || 'Pending verification')}</p></div>
          <div><b>7. TFCO Service Checklist</b><ul>${(art.tfcoChecklist || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>
          <div><b>8. Related CRM Templates</b><ul>${(art.relatedTemplates || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--border,#e5e7eb)">
          <button type="button" class="btn small primary" data-act="aibot-create-eng-confirm" data-arg="${esc(art.title)}">+ Create Engagement (Requires Confirmation)</button>
          <button type="button" class="btn small" data-act="aibot-feedback" data-arg="${esc(art.articleId)}|Helpful Answer">Helpful</button>
          <button type="button" class="btn small" data-act="aibot-feedback" data-arg="${esc(art.articleId)}|Suggest Correction">Suggest Correction</button>
        </div>
      </div>
    `;
  }

  async function openArticleModal(articleId) {
    const arts = ui.articles || await api('/api/aibot/knowledge');
    ui.articles = arts;
    const art = arts.find(a => a.articleId === articleId);
    if (!art) { showToast('Knowledge article not found or not approved.', true); return; }
    showModal(`
      <div style="max-width:920px;width:94vw">
        <div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button type="button" class="btn small" data-act="modal-close">Close</button></div>
        ${renderArticleCardHtml(art, '', false)}
      </div>
    `);
  }

  // =========================================================================
  // 4. FLOATING TFCO AI CHAT PANEL + VOICE ASSISTANT
  // =========================================================================
  function renderChatWidget() {
    let dock = document.getElementById('tfcoAiDock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'tfcoAiDock';
      document.body.appendChild(dock);
    }
    const actPhrase = (ui.cfg && ui.cfg.config && ui.cfg.config.activationPhrase) || 'OK';
    dock.innerHTML = `
      ${!ui.chatOpen ? `
        <button type="button" class="aibot-fab" data-act="aibot-open" title="Open TFCO AI Bot (Chat & Voice)">
          <span class="aibot-dot"></span><span>TFCO AI Bot</span>
        </button>
      ` : `
        <div class="aibot-panel ${ui.chatExpanded ? 'expanded' : ''} ${ui.chatMinimized ? 'minimized' : ''}" role="dialog" aria-label="TFCO AI Bot">
          <div class="aibot-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <span class="aibot-dot"></span>
              <div style="min-width:0">
                <div style="font-weight:700;font-size:14px;display:flex;align-items:center;gap:6px">
                  <span>TFCO AI Bot</span>
                  <span class="aibot-status-pill">Online</span>
                </div>
                <div style="font-size:11px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Activation: "${esc(actPhrase)}" · Mic: ${ui.listening ? 'LISTENING' : 'Off'}</div>
              </div>
            </div>
            <div class="aibot-head-actions">
              <button type="button" class="aibot-icon-btn" data-act="aibot-clear" title="Start New Conversation">New</button>
              <button type="button" class="aibot-icon-btn" data-act="aibot-discussion-open" title="Client Discussion Mode">Meet</button>
              <button type="button" class="aibot-icon-btn" data-act="aibot-tts-toggle" title="Toggle Spoken Responses">${ui.ttsEnabled ? '🔊' : '🔇'}</button>
              <button type="button" class="aibot-icon-btn" data-act="aibot-minimize" title="${ui.chatMinimized ? 'Restore' : 'Minimize'}">${ui.chatMinimized ? '▴' : '–'}</button>
              <button type="button" class="aibot-icon-btn" data-act="aibot-expand" title="${ui.chatExpanded ? 'Restore Size' : 'Maximize'}">${ui.chatExpanded ? '❐' : '□'}</button>
              <button type="button" class="aibot-icon-btn aibot-close-btn" id="aibotCloseBtn" data-act="aibot-close" title="Close (preserves chat & stops mic)" aria-label="Close TFCO AI Bot">✕</button>
            </div>
          </div>
          ${ui.chatMinimized ? '' : `
          <div style="display:flex;align-items:center;gap:6px;padding:6px 10px;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:11px">
            <span style="font-weight:600;color:#475569;white-space:nowrap">Client Context:</span>
            <select id="aibotClientSel" style="flex:1;font-size:11px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px">
              <option value="">— General / No Specific Client —</option>
              ${((state.db && state.db.clients) || []).slice(0, 250).map(c => `<option value="${esc(c.id)}"${ui.selectedClientId === c.id ? ' selected' : ''}>${esc(c.code || c.id)} — ${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          ${ui.listening ? `<div class="aibot-listen-bar">🎙 Listening (${esc(ui.voiceLang)}) — Say "${esc(actPhrase)}, Sales Tax Registration" or click Stop. <button type="button" class="btn small danger" data-act="aibot-mic-stop">Stop Mic</button></div>` : ''}
          <div class="aibot-msgs" id="aibotMsgs">
            ${ui.messages.length ? ui.messages.map((m, idx) => m.role === 'user'
              ? `<div class="aibot-msg user"><b>You${m.isVoice ? ' (Voice)' : ''}:</b> ${esc(m.text)}</div>`
              : `<div class="aibot-msg bot">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                    <div style="display:flex;gap:4px;flex-wrap:wrap">
                      <span class="pill ${m.data.sourceType === 'Pending Verification' || m.data.sourceType === 'Access Control' ? 'warn' : 'good'}">${esc(m.data.sourceType || 'TFCO AI')}</span>
                      ${m.data.intent ? `<span class="pill" style="background:#e0f2fe;color:#0369a1">${esc(m.data.intent)}</span>` : ''}
                      ${m.data.providerUsed ? `<span class="pill" style="background:#f1f5f9;color:#475569">${esc(m.data.providerUsed)}</span>` : ''}
                    </div>
                    <span class="meta" style="font-size:11px">As at ${esc(m.data.asAtDate || '')}</span>
                  </div>
                  ${m.data.topicIdentified ? `<div style="font-weight:700;margin-bottom:4px">Topic Identified: ${esc(m.data.topicIdentified)}</div>` : ''}
                  <div style="white-space:pre-wrap">${esc(m.data.shortAnswer || '')}</div>
                  ${m.data.clarificationQuestion ? `<div class="banner warn" style="margin:6px 0;font-size:12px"><b>Clarification Required:</b> ${esc(m.data.clarificationQuestion)}</div>` : ''}
                  ${m.data.jurisdictionPrompt ? `<div class="banner warn" style="margin:6px 0;font-size:12px">${esc(m.data.jurisdictionPrompt)}</div>` : ''}
                  ${m.data.failoverNote ? `<div class="meta" style="margin-top:4px;font-size:11px;color:#b45309">⚠ ${esc(m.data.failoverNote)}</div>` : ''}
                  ${m.data.officialSource ? `<div class="meta" style="margin-top:4px;font-size:11px">Source: <b>${esc(m.data.officialSource)}</b>${m.data.lastVerifiedDate ? ` · Verified: ${esc(m.data.lastVerifiedDate)}` : ''}</div>` : ''}
                  ${(m.data.citations || []).length ? `<div style="margin-top:6px;border-top:1px solid #e2e8f0;padding-top:5px;font-size:11px">
                    <div style="font-weight:700;color:#334155;margin-bottom:3px">Grounded Sources (${m.data.citations.length}):</div>
                    ${m.data.citations.slice(0, 5).map(ct => `<div style="padding:3px 0;border-bottom:1px dashed #e2e8f0">
                      <b>${esc(ct.regulationReference || ct.title)}</b> — ${esc(ct.officialSource || '')}
                      <span class="meta"> | Eff: ${esc(ct.effectiveDate || '—')} | Verified: ${esc(ct.lastVerifiedDate || '—')} | <b>${esc(ct.applicabilityStatus || '')}</b></span>
                    </div>`).join('')}
                  </div>` : ''}
                  ${m.data.article ? `<div style="margin-top:6px"><button type="button" class="btn small primary" data-act="aibot-open-article" data-arg="${esc(m.data.article.articleId)}">Open Full Procedure</button> <button type="button" class="btn small" data-act="aibot-discussion-open" data-arg="${esc(m.data.article.articleId)}">Discussion Mode</button></div>` : ''}
                  ${(m.data.quickOptions || []).length ? `<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:5px">${m.data.quickOptions.map(qo => `<button type="button" class="btn small primary" style="font-size:11px" data-act="aibot-quick" data-arg="${esc(qo)}">${esc(qo)}</button>`).join('')}</div>` : ''}
                  ${(m.data.nextStepActions || []).length ? `<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:5px;padding-top:6px;border-top:1px solid #e2e8f0">${m.data.nextStepActions.map(ns => {
                    if (ns === 'Create a task') return `<button type="button" class="btn small good" style="font-size:11px" data-act="aibot-next-task" data-arg="${idx}">+ Create a task</button>`;
                    if (ns === 'Hand over to a reviewer') return `<button type="button" class="btn small warn" style="font-size:11px" data-act="aibot-next-handover" data-arg="${idx}">👤 Hand over to a reviewer</button>`;
                    return `<button type="button" class="btn small" style="font-size:11px" data-act="aibot-quick" data-arg="${esc(ns)}">${esc(ns)}</button>`;
                  }).join('')}</div>` : ''}
                  ${(m.data.multipleMatches || []).length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">${m.data.multipleMatches.map(mm => `<button type="button" class="btn small" data-act="aibot-open-article" data-arg="${esc(mm.articleId)}">${esc(mm.title)}</button>`).join('')}</div>` : ''}
                  ${(m.data.searchResults || []).length ? `<div style="margin-top:6px">${m.data.searchResults.slice(0, 4).map(sr => `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;border-top:1px solid #eee;font-size:12px"><span><b>${esc(sr.title)}</b> <span class="meta">(${esc(sr.category)})</span></span><button type="button" class="btn small" data-act="${esc(sr.openAction)}" data-arg="${esc(sr.openArg)}">Open</button></div>`).join('')}</div>` : ''}
                  ${(m.data.followUpSuggestions || []).length && !(m.data.quickOptions || []).length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">${m.data.followUpSuggestions.slice(0, 3).map(fu => `<button type="button" class="btn small" style="font-size:11px;background:#f8fafc" data-act="aibot-quick" data-arg="${esc(fu)}">↳ ${esc(fu)}</button>`).join('')}</div>` : ''}
                  <div style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap">
                    <button type="button" class="btn small" style="font-size:11px;padding:2px 6px" data-act="aibot-feedback" data-arg="${esc((m.data.article && m.data.article.articleId) || '')}|Helpful Answer|${idx}">Helpful</button>
                    <button type="button" class="btn small" style="font-size:11px;padding:2px 6px" data-act="aibot-feedback" data-arg="${esc((m.data.article && m.data.article.articleId) || '')}|Incorrect Answer|${idx}">Incorrect</button>
                    <button type="button" class="btn small" style="font-size:11px;padding:2px 6px" data-act="aibot-feedback" data-arg="${esc((m.data.article && m.data.article.articleId) || '')}|Missing Information|${idx}">Missing Info</button>
                  </div>
                </div>`
            ).join('') : `
              <div class="aibot-msg bot">
                <b>Hello, I'm the TFCO Assistant.</b> What can I help with? Pick a topic below or type your question in English, Urdu, or Roman Urdu.
                <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:5px">
                  <button type="button" class="btn small primary" data-act="aibot-quick" data-arg="SECP">SECP</button>
                  <button type="button" class="btn small primary" data-act="aibot-quick" data-arg="Tax">Tax</button>
                  <button type="button" class="btn small primary" data-act="aibot-quick" data-arg="Audit">Audit</button>
                  <button type="button" class="btn small primary" data-act="aibot-quick" data-arg="IFRS">IFRS</button>
                  <button type="button" class="btn small primary" data-act="aibot-quick" data-arg="Other compliance">Other compliance</button>
                </div>
              </div>
            `}
          </div>
          ${ui.convState && ui.convState.topic ? `
            <div style="display:flex;gap:6px;padding:4px 10px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;align-items:center;flex-wrap:wrap">
              <span class="meta">Topic: <b>${esc(ui.convState.topic)}${ui.convState.subTopic ? ' › ' + esc(ui.convState.subTopic) : ''}</b></span>
              <span style="flex:1"></span>
              <button type="button" class="btn small" style="font-size:10px;padding:2px 6px" data-act="aibot-quick" data-arg="back">← Back</button>
              <button type="button" class="btn small" style="font-size:10px;padding:2px 6px" data-act="aibot-quick" data-arg="change topic">Change topic</button>
              <button type="button" class="btn small" style="font-size:10px;padding:2px 6px" data-act="aibot-quick" data-arg="talk to a person">Talk to a person</button>
            </div>
          ` : ''}
          <form id="aibotChatForm" class="aibot-foot">
            <select id="aibotLangSel" title="Voice language" style="width:74px;font-size:11px">
              <option value="en-US"${ui.voiceLang === 'en-US' ? ' selected' : ''}>EN</option>
              <option value="ur-PK"${ui.voiceLang === 'ur-PK' ? ' selected' : ''}>UR/EN</option>
            </select>
            <button type="button" class="btn small ${ui.listening ? 'danger' : ''}" data-act="aibot-mic-toggle" title="Start/Stop Voice Input (Inactive by default)">${ui.listening ? 'Stop' : '🎙 Mic'}</button>
            <input type="text" id="aibotInput" placeholder="Ask TFCO AI or say '${esc(actPhrase)} ...'" style="flex:1" autocomplete="off">
            <button type="submit" class="btn small primary">Send</button>
          </form>
          `}
        </div>
      `}
    `;

    const form = document.getElementById('aibotChatForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = (document.getElementById('aibotInput').value || '').trim();
        if (!v) return;
        document.getElementById('aibotInput').value = '';
        sendChatMessage(v, false);
      });
    }
    const langSel = document.getElementById('aibotLangSel');
    if (langSel) langSel.addEventListener('change', (e) => { ui.voiceLang = e.target.value; });
    const clSel = document.getElementById('aibotClientSel');
    if (clSel) clSel.addEventListener('change', (e) => { ui.selectedClientId = e.target.value; });
    const msgsEl = document.getElementById('aibotMsgs');
    if (msgsEl) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  async function sendChatMessage(text, isVoice) {
    await ensureConfig();
    const historyPayload = ui.messages.slice(-6).map(m => ({
      role: m.role,
      text: m.role === 'user' ? m.text : ((m.data && m.data.shortAnswer) || '')
    }));
    ui.messages.push({ role: 'user', text, isVoice: !!isVoice });
    renderChatWidget();
    try {
      const ans = await api('/api/aibot/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          activeTab: state.ui ? state.ui.tab : '',
          isVoice: !!isVoice,
          clientId: ui.selectedClientId || '',
          history: historyPayload,
          convState: ui.convState
        })
      });
      if (ans && typeof ans.convState !== 'undefined') ui.convState = ans.convState;
      ui.messages.push({ role: 'bot', data: ans });
      if (ans.openModule && T.switchTab) T.switchTab(ans.openModule);
      if (ui.ttsEnabled && ans.shortAnswer) speakText(ans.shortAnswer);
      renderChatWidget();
      // If Discussion Mode is open and an article matched, display it immediately in Presentation Mode!
      if (ans.article && document.getElementById('tfcoDiscussionOverlay')) {
        ui.discussionArticle = ans.article;
        renderDiscussionOverlay(ans.jurisdictionPrompt || '');
      }
    } catch (err) {
      ui.messages.push({ role: 'bot', data: { sourceType: 'Error', shortAnswer: err.message || 'Unable to process request.' } });
      renderChatWidget();
    }
  }

  function openChatAndAsk(text, isVoice) {
    ui.chatOpen = true;
    renderChatWidget();
    sendChatMessage(text, isVoice);
  }

  // =========================================================================
  // 5. WEB SPEECH API VOICE RECOGNITION (PRIVACY-FIRST, OFF BY DEFAULT)
  // =========================================================================
  function startVoiceListening(forDiscussion) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast('Speech recognition is not supported in this browser. Please use Chrome/Edge or type your question.', true);
      return;
    }
    stopVoiceListening();
    try {
      const rec = new SR();
      rec.lang = ui.voiceLang || 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onstart = () => {
        ui.listening = !forDiscussion;
        ui.discussionListening = !!forDiscussion;
        renderChatWidget();
        if (forDiscussion) renderDiscussionOverlay('');
      };
      rec.onresult = (event) => {
        const transcript = (event.results && event.results[0] && event.results[0][0]) ? event.results[0][0].transcript : '';
        ui.listening = false; ui.discussionListening = false;
        if (transcript) {
          if (forDiscussion) {
            handleDiscussionSpoken(transcript);
          } else {
            sendChatMessage(transcript, true);
          }
        }
      };
      rec.onerror = (event) => {
        ui.listening = false; ui.discussionListening = false;
        const msg = event.error === 'not-allowed'
          ? 'Microphone permission denied. Please allow microphone access in your browser or use text input.'
          : `Speech recognition error (${event.error}). Please try again or type your question.`;
        showToast(msg, true);
        renderChatWidget();
        if (forDiscussion) renderDiscussionOverlay('');
      };
      rec.onend = () => {
        ui.listening = false; ui.discussionListening = false;
        renderChatWidget();
        if (forDiscussion && document.getElementById('tfcoDiscussionOverlay')) renderDiscussionOverlay('');
      };
      ui.recognition = rec;
      rec.start();
    } catch (err) {
      showToast('Could not start microphone: ' + (err.message || err), true);
    }
  }

  function stopVoiceListening() {
    try { if (ui.recognition) ui.recognition.stop(); } catch {}
    ui.recognition = null;
    ui.listening = false;
    ui.discussionListening = false;
  }

  // =========================================================================
  // 6. TFCO CLIENT DISCUSSION MODE (PRIVACY PRESENTATION MODE)
  // =========================================================================
  async function openDiscussionMode(articleId) {
    await ensureConfig();
    if (articleId) {
      const arts = ui.articles || await api('/api/aibot/knowledge');
      ui.articles = arts;
      ui.discussionArticle = arts.find(a => a.articleId === articleId) || null;
    }
    renderDiscussionOverlay('');
  }

  async function handleDiscussionSpoken(text) {
    try {
      const ans = await api('/api/aibot/chat', { method: 'POST', body: JSON.stringify({ message: text, activeTab: 'discussion', isVoice: true }) });
      if (ans.article) {
        ui.discussionArticle = ans.article;
        renderDiscussionOverlay(ans.jurisdictionPrompt || '', `Recognized: "${text}" → Topic Identified: ${ans.topicIdentified}`);
      } else {
        renderDiscussionOverlay('', `Heard: "${text}" — ${ans.shortAnswer}`);
      }
    } catch (err) {
      renderDiscussionOverlay('', 'Error: ' + err.message);
    }
  }

  function renderDiscussionOverlay(jurPrompt, statusNote) {
    let ov = document.getElementById('tfcoDiscussionOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'tfcoDiscussionOverlay';
      ov.className = 'aibot-disc-overlay';
      document.body.appendChild(ov);
    }
    const actPhrase = (ui.cfg && ui.cfg.config && ui.cfg.config.activationPhrase) || 'OK';
    ov.innerHTML = `
      <div class="aibot-disc-shell">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid #e5e7eb;padding-bottom:12px;margin-bottom:12px">
          <div>
            <h2 style="margin:0">TFCO Client Discussion Mode <span class="pill good">Presentation Privacy Active</span></h2>
            <div class="meta">All unrelated CRM records, other clients, and internal notifications are hidden. Obtain client notice &amp; consent before enabling microphone.</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="btn small ${ui.discussionListening ? 'danger' : 'primary'}" data-act="aibot-disc-mic">
              ${ui.discussionListening ? '🎙 Listening... (Click to Stop)' : `🎙 Enable Mic (Say "${esc(actPhrase)} ...")`}
            </button>
            <button type="button" class="btn small" data-act="aibot-disc-close">Exit Presentation Mode</button>
          </div>
        </div>
        <form id="discQuickForm" style="display:flex;gap:8px;margin-bottom:12px">
          <input type="text" id="discInput" placeholder='Type or speak: "${esc(actPhrase)}, you want to know about Sales Tax Registration"' style="flex:1">
          <button type="submit" class="btn small primary">Identify Topic</button>
        </form>
        ${statusNote ? `<div class="banner info" style="margin-bottom:10px">${esc(statusNote)}</div>` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK Sales Tax Registration">Sales Tax Registration</button>
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK NTN">NTN Registration</button>
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK Company Formation">Company Incorporation</button>
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK Audit">Audit Planning</button>
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK IFRS">IFRS / Accounting</button>
          <button type="button" class="chip" data-act="aibot-disc-quick" data-arg="OK SECP">SECP Filings</button>
        </div>
        ${ui.discussionArticle
          ? renderArticleCardHtml(ui.discussionArticle, jurPrompt, true)
          : '<div class="banner info">Enable the microphone or select a topic chip above to present an approved TFCO compliance procedure to the client.</div>'}
      </div>
    `;
    const f = document.getElementById('discQuickForm');
    if (f) f.addEventListener('submit', (e) => { e.preventDefault(); const v = document.getElementById('discInput').value.trim(); if (v) handleDiscussionSpoken(v); });
  }

  // =========================================================================
  // 7. TFCO AI TRAINING CENTER (COMMANDS, KNOWLEDGE APPROVAL, FEEDBACK)
  // =========================================================================
  async function renderTrainingCenter() {
    const host = document.getElementById('aitrainView');
    if (!host) return;
    await ensureConfig(true);
    const perm = (ui.cfg && ui.cfg.permissions) || {};
    if (!perm.canApproveKnowledge) {
      host.innerHTML = `<div class="body"><div class="banner err">Access denied: TFCO AI Training Center is restricted to Administrator, Partner, and Executive Director.</div></div>`;
      return;
    }
    const cfg = (ui.cfg && ui.cfg.config) || {};
    host.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>TFCO AI Training Center</h2>
          <div class="sub">Manage Approved Knowledge Articles, Custom Voice/Chat Activation Commands (Current Phrase: "${esc(cfg.activationPhrase || 'OK')}"), and User Feedback</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small ${ui.trainingTab === 'articles' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="articles">Knowledge Articles</button>
          <button type="button" class="btn small ${ui.trainingTab === 'commands' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="commands">Custom Commands</button>
          <button type="button" class="btn small ${ui.trainingTab === 'chats' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="chats">Chat Review</button>
          <button type="button" class="btn small ${ui.trainingTab === 'feedback' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="feedback">Feedback Queue</button>
          ${perm.canAdminBot ? `<button type="button" class="btn small ${ui.trainingTab === 'settings' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="settings">Bot Settings</button>` : ''}
          ${perm.canAdminBot ? `<button type="button" class="btn small ${ui.trainingTab === 'provider' ? 'primary' : ''}" data-act="aibot-tr-tab" data-arg="provider">AI Provider</button>` : ''}
        </div>
      </div>
      <div class="body" id="aitrainBody"></div>
    `;
    if (ui.trainingTab === 'commands') renderTrainingCommands(perm);
    else if (ui.trainingTab === 'chats') renderTrainingChatReview();
    else if (ui.trainingTab === 'feedback') renderTrainingFeedback();
    else if (ui.trainingTab === 'settings') renderTrainingSettings(cfg);
    else if (ui.trainingTab === 'provider') renderProviderConfig();
    else renderTrainingArticles(perm);
  }

  async function renderTrainingArticles(perm) {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    ui.articles = await api('/api/aibot/knowledge');
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div class="meta">Only <b>Approved</b> articles appear as authoritative guidance. Preparers cannot approve their own articles.</div>
        <button type="button" class="btn small primary" data-act="aibot-kb-new-modal">+ Add Knowledge Article</button>
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>ID</th><th>Title &amp; Category</th><th>Status &amp; Source Type</th><th>Trigger Phrases</th><th>Actions</th></tr></thead>
        <tbody>${(ui.articles || []).map(a => {
          const isSelf = state.user && a.preparerId === state.user.id;
          return `<tr>
            <td class="mono"><b>${esc(a.articleId)}</b></td>
            <td><b>${esc(a.title)}</b><div class="meta">${esc(a.category)} · Verified: ${esc(a.lastVerifiedDate || '—')} · Reviewer: <b>${esc(a.reviewedBy || 'Pending Named Reviewer Confirmation')}</b></div></td>
            <td><span class="pill ${a.status === 'Approved' ? 'good' : 'warn'}">${esc(a.status)}</span><div class="meta">${esc(a.sourceType)}</div></td>
            <td class="meta">${esc((a.triggerPhrases || []).join(', '))}</td>
            <td style="white-space:nowrap">
              <button type="button" class="btn small" data-act="aibot-open-article" data-arg="${esc(a.articleId)}">View</button>
              ${perm.canApproveKnowledge ? `<button type="button" class="btn small primary" data-act="aibot-kb-confirm-reviewer" data-arg="${esc(a.articleId)}" title="Confirm you reviewed this article and its form numbers">Confirm Reviewer</button>` : ''}
              ${a.status !== 'Approved' && perm.canApproveKnowledge && !isSelf ? `<button type="button" class="btn small good" data-act="aibot-kb-review" data-arg="${esc(a.articleId)}:Approved">Approve</button>` : ''}
              ${a.status === 'Approved' && perm.canApproveKnowledge ? `<button type="button" class="btn small danger" data-act="aibot-kb-review" data-arg="${esc(a.articleId)}:Archived">Archive</button>` : ''}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
    `;
  }

  async function renderTrainingCommands(perm) {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    ui.commands = await api('/api/aibot/commands');
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div class="meta">Configure spoken/typed activation triggers mapped to approved TFCO knowledge articles.</div>
        ${perm.canAdminBot ? `<button type="button" class="btn small primary" data-act="aibot-cmd-new-modal">+ Add Custom Command</button>` : ''}
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Trigger Phrase</th><th>Target Article / Action</th><th>Description</th><th>Action</th></tr></thead>
        <tbody>${(ui.commands || []).map(c => `<tr>
          <td><b>${esc(c.triggerPhrase)}</b></td>
          <td class="mono">${esc(c.targetId)} (${esc(c.actionType)})</td>
          <td class="meta">${esc(c.description || '')}</td>
          <td>${perm.canAdminBot ? `<button type="button" class="btn small danger" data-act="aibot-cmd-del" data-arg="${esc(c.commandId)}">Delete</button>` : '—'}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    `;
  }

  async function renderTrainingChatReview() {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    const logs = await api('/api/aibot/activity-logs');
    body.innerHTML = `
      <div class="meta" style="margin-bottom:10px">Weekly senior review: inspect real staff queries and mark wrong answers or needless questions so the underlying rule or flow can be fixed.</div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Date/Time</th><th>Staff</th><th>Topic &amp; Intent</th><th>Query</th><th>Provider</th><th>Review</th></tr></thead>
        <tbody>${(logs || []).map(l => `<tr>
          <td class="mono" style="white-space:nowrap">${esc((l.ts || '').replace('T',' ').slice(0,16))}</td>
          <td>${esc(l.userName || '')} <span class="meta">(${esc(l.role || '')})</span></td>
          <td><b>${esc(l.topic || '—')}</b><div class="meta">${esc(l.intent || '')}</div></td>
          <td>${esc(l.query || '')}</td>
          <td class="meta">${esc(l.provider || 'local')}</td>
          <td style="white-space:nowrap">
            <button type="button" class="btn small warn" style="font-size:11px" data-act="aibot-flag-chat" data-arg="Wrong Answer|${esc((l.query || '').replace(/\|/g,' '))}">Wrong Answer</button>
            <button type="button" class="btn small" style="font-size:11px" data-act="aibot-flag-chat" data-arg="Needless Question|${esc((l.query || '').replace(/\|/g,' '))}">Needless Q</button>
          </td>
        </tr>`).join('') || '<tr><td colspan="6" class="empty">No chat activity logged yet.</td></tr>'}</tbody>
      </table></div>
    `;
  }

  async function renderTrainingFeedback() {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    ui.feedback = await api('/api/aibot/feedback');
    body.innerHTML = `
      <div class="meta" style="margin-bottom:10px">Feedback is stored for human review. It never automatically alters approved regulatory knowledge or trains external models.</div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Date</th><th>User</th><th>Type</th><th>Article / Query</th><th>Comment</th></tr></thead>
        <tbody>${(ui.feedback || []).map(f => `<tr>
          <td class="mono">${esc((f.createdAt || '').slice(0, 10))}</td>
          <td>${esc(f.userName)} (${esc(f.role)})</td>
          <td><span class="pill ${f.feedbackType === 'Helpful Answer' ? 'good' : 'warn'}">${esc(f.feedbackType)}</span></td>
          <td class="meta">${esc(f.articleId || f.queryText || '—')}</td>
          <td class="meta">${esc(f.comment || '')}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="empty">No user feedback recorded yet.</td></tr>'}</tbody>
      </table></div>
    `;
  }

  function renderTrainingSettings(cfg) {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    body.innerHTML = `
      <form id="aibotSettingsForm" style="max-width:520px">
        <div class="fld"><label>Voice / Chat Activation Phrase</label><input type="text" id="abs_phrase" value="${esc(cfg.activationPhrase || 'OK')}" required></div>
        <div class="fld" style="margin-top:8px"><label>Default Voice Language</label>
          <select id="abs_lang"><option value="en-US"${cfg.voiceLanguage === 'en-US' ? ' selected' : ''}>English (en-US)</option><option value="ur-PK"${cfg.voiceLanguage === 'ur-PK' ? ' selected' : ''}>Urdu / Mixed (ur-PK)</option></select>
        </div>
        <div style="margin-top:12px"><button type="submit" class="btn primary">Save Bot Configuration</button></div>
      </form>
    `;
    document.getElementById('aibotSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/aibot/config', { method: 'POST', body: JSON.stringify({ activationPhrase: document.getElementById('abs_phrase').value.trim(), voiceLanguage: document.getElementById('abs_lang').value }) });
        await ensureConfig(true);
        renderChatWidget();
        showToast('TFCO AI Bot configuration saved.');
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });
  }

  async function renderProviderConfig() {
    const body = document.getElementById('aitrainBody');
    if (!body) return;
    body.innerHTML = `<div class="meta">Loading AI Provider configuration...</div>`;
    let pcfg;
    try { pcfg = await api('/api/aibot/provider-config'); }
    catch (err) { body.innerHTML = `<div class="banner err">${esc(err.message || 'Access denied.')}</div>`; return; }

    body.innerHTML = `
      <div class="banner" style="margin-bottom:12px">
        <b>Pluggable AI Backend (Single-Provider Enforced):</b> TFCO's Regulatory Knowledge DB &amp; deterministic Compliance Applicability Engine remain independent of the AI provider. API keys are encrypted at rest via <b>${esc(pcfg.encryptionMethod || 'DPAPI')}</b> and never returned to the browser. External providers receive only de-identified regulatory context after RBAC &amp; legal-applicability filtering.
      </div>
      <form id="aiProviderForm" style="max-width:680px">
        <div class="fld">
          <label>Active AI Backend Provider</label>
          <select id="aip_provider">
            <option value="local-zero-egress"${pcfg.provider === 'local-zero-egress' ? ' selected' : ''}>Local Zero-Egress RAG Engine (Default — No External API Calls)</option>
            <option value="google-gemini"${pcfg.provider === 'google-gemini' ? ' selected' : ''}>Google Gemini API (Recommended — Paid API Tier / Vertex AI)</option>
            <option value="microsoft-foundry"${pcfg.provider === 'microsoft-foundry' ? ' selected' : ''}>Microsoft Foundry / Azure OpenAI (Enterprise Data Residency)</option>
          </select>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">
          <div style="grid-column:1/-1;font-weight:700;font-size:13px">Google Gemini API Settings</div>
          <div class="fld">
            <label>Gemini Model <span class="meta">(Google points new projects to newer models)</span></label>
            <input type="text" id="aip_gmodel" list="geminiModelHints" value="${esc(pcfg.geminiModel || 'gemini-2.5-flash')}" placeholder="e.g., gemini-2.5-flash or newer model ID">
            <datalist id="geminiModelHints">
              <option value="gemini-2.5-flash"></option>
              <option value="gemini-2.5-pro"></option>
              <option value="gemini-3-flash-preview"></option>
              <option value="gemini-3.1-pro-preview"></option>
            </datalist>
          </div>
          <div class="fld">
            <label>Gemini API Key ${pcfg.hasGeminiKey ? '<span class="pill good">Stored (Encrypted)</span>' : '<span class="pill warn">Not Set</span>'}</label>
            <input type="password" id="aip_gkey" placeholder="${pcfg.hasGeminiKey ? 'Leave blank to keep stored key' : 'Enter paid Google AI / Gemini API key'}">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">
          <div style="grid-column:1/-1;font-weight:700;font-size:13px">Microsoft Foundry / Azure OpenAI Settings</div>
          <div class="fld" style="grid-column:1/-1">
            <label>Foundry Endpoint URL</label>
            <input type="text" id="aip_fep" value="${esc(pcfg.foundryEndpoint || '')}" placeholder="https://your-resource.openai.azure.com">
          </div>
          <div class="fld">
            <label>Deployment Name</label>
            <input type="text" id="aip_fdep" value="${esc(pcfg.foundryDeployment || '')}" placeholder="gpt-4o-mini">
          </div>
          <div class="fld">
            <label>API Version</label>
            <input type="text" id="aip_fver" value="${esc(pcfg.foundryApiVersion || '2024-10-21')}">
          </div>
          <div class="fld" style="grid-column:1/-1">
            <label>Foundry API Key ${pcfg.hasFoundryKey ? '<span class="pill good">Stored (Encrypted)</span>' : '<span class="pill warn">Not Set</span>'}</label>
            <input type="password" id="aip_fkey" placeholder="${pcfg.hasFoundryKey ? 'Leave blank to keep stored key' : 'Enter Azure AI Foundry API key'}">
          </div>
        </div>

        <div style="margin-top:12px;padding:10px;border:1px solid #fde68a;border-radius:8px;background:#fffbeb">
          <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer">
            <input type="checkbox" id="aip_approved" ${pcfg.writtenApprovalConfirmed ? 'checked' : ''} style="margin-top:2px">
            <span><b>TFCO Written Data-Terms Approval Confirmed:</b> Firm management has approved paid API terms (zero-training / enterprise data protection) before enabling any external AI provider.</span>
          </label>
          <div class="fld" style="margin-top:8px">
            <label>Approval Reference / Minute #</label>
            <input type="text" id="aip_ref" value="${esc(pcfg.approvalReference || '')}" placeholder="e.g., TFCO-PARTNERS-2026-01">
          </div>
        </div>

        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="submit" class="btn primary">Save Provider Configuration</button>
          <button type="button" class="btn" id="aipTestBtn">Test Active Provider</button>
          <span class="meta" style="font-size:11px">${pcfg.updatedAt ? `Last updated: ${esc(pcfg.updatedAt.slice(0,16))} by ${esc(pcfg.updatedBy || '')}` : ''}</span>
        </div>
        <div id="aipTestResult" style="margin-top:10px"></div>
      </form>
    `;

    document.getElementById('aiProviderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/aibot/provider-config', {
          method: 'POST',
          body: JSON.stringify({
            provider: document.getElementById('aip_provider').value,
            geminiModel: document.getElementById('aip_gmodel').value.trim(),
            geminiApiKey: document.getElementById('aip_gkey').value.trim(),
            foundryEndpoint: document.getElementById('aip_fep').value.trim(),
            foundryDeployment: document.getElementById('aip_fdep').value.trim(),
            foundryApiVersion: document.getElementById('aip_fver').value.trim(),
            foundryApiKey: document.getElementById('aip_fkey').value.trim(),
            writtenApprovalConfirmed: document.getElementById('aip_approved').checked,
            approvalReference: document.getElementById('aip_ref').value.trim()
          })
        });
        showToast('AI Provider configuration saved securely.');
        renderProviderConfig();
      } catch (err) { showToast(err.message || 'Save failed.', true); }
    });

    document.getElementById('aipTestBtn').addEventListener('click', async () => {
      const resBox = document.getElementById('aipTestResult');
      resBox.innerHTML = `<div class="meta">Testing active AI provider...</div>`;
      try {
        const r = await api('/api/aibot/provider-test', { method: 'POST', body: '{}' });
        resBox.innerHTML = `<div class="banner ${r.ok ? 'good' : 'warn'}"><b>${esc(r.provider)}:</b> ${esc(r.message)}</div>`;
      } catch (err) {
        resBox.innerHTML = `<div class="banner err">${esc(err.message || 'Test failed.')}</div>`;
      }
    });
  }

  function openNewKbModal() {
    showModal(`
      <div style="max-width:720px;width:92vw">
        <h2 style="margin-top:0">Add Knowledge Article (Enters as Pending Review)</h2>
        <form id="kbNewForm">
          <div class="grid">
            <div class="fld"><label>Title</label><input type="text" id="kbn_title" required></div>
            <div class="fld"><label>Category</label><input type="text" id="kbn_cat" value="Tax Registration" required></div>
            <div class="fld"><label>Authority</label><input type="text" id="kbn_auth" value="FBR / SECP"></div>
            <div class="fld"><label>Source Type</label><select id="kbn_st"><option>Approved Internal Guidance</option><option>Verified Official Requirement</option><option>Secondary Technical Commentary</option><option>Pending Verification</option></select></div>
          </div>
          <div class="fld" style="margin-top:8px"><label>Procedure Overview</label><textarea id="kbn_ov" rows="3" required></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Required Documents (one per line)</label><textarea id="kbn_docs" rows="2"></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Steps (one per line)</label><textarea id="kbn_steps" rows="2"></textarea></div>
          <div class="fld" style="margin-top:8px"><label>Keywords &amp; Trigger Phrases (comma separated)</label><input type="text" id="kbn_kw" placeholder="e.g. export rebate, OK Export Rebate"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="submit" class="btn primary">Submit for Approval</button><button type="button" class="btn" data-act="modal-close">Cancel</button></div>
        </form>
      </div>
    `);
    document.getElementById('kbNewForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/aibot/knowledge', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('kbn_title').value.trim(),
            category: document.getElementById('kbn_cat').value.trim(),
            authority: document.getElementById('kbn_auth').value.trim(),
            sourceType: document.getElementById('kbn_st').value,
            overview: document.getElementById('kbn_ov').value.trim(),
            requiredDocuments: document.getElementById('kbn_docs').value.split('\n').map(x => x.trim()).filter(Boolean),
            steps: document.getElementById('kbn_steps').value.split('\n').map(x => x.trim()).filter(Boolean),
            keywords: document.getElementById('kbn_kw').value.split(',').map(x => x.trim()).filter(Boolean),
            triggerPhrases: document.getElementById('kbn_kw').value.split(',').map(x => x.trim()).filter(Boolean),
            status: 'Pending Review'
          })
        });
        closeModal();
        showToast('Knowledge article submitted (Pending Review — requires another reviewer to approve).');
        renderTrainingCenter();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  function openNewCmdModal() {
    showModal(`
      <div style="max-width:560px;width:92vw">
        <h2 style="margin-top:0">Add Custom Voice / Chat Command</h2>
        <form id="cmdNewForm">
          <div class="fld"><label>Trigger Phrase (e.g. OK Export Rebate)</label><input type="text" id="cmn_tr" required></div>
          <div class="fld" style="margin-top:8px"><label>Target Article ID (e.g. KB-ST-REG)</label><input type="text" id="cmn_tgt" required></div>
          <div class="fld" style="margin-top:8px"><label>Description</label><input type="text" id="cmn_desc"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="submit" class="btn primary">Save Command</button><button type="button" class="btn" data-act="modal-close">Cancel</button></div>
        </form>
      </div>
    `);
    document.getElementById('cmdNewForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/aibot/commands', { method: 'POST', body: JSON.stringify({ triggerPhrase: document.getElementById('cmn_tr').value.trim(), targetId: document.getElementById('cmn_tgt').value.trim(), description: document.getElementById('cmn_desc').value.trim() }) });
        closeModal(); showToast('Custom command added.'); renderTrainingCenter();
      } catch (err) { showToast(err.message || 'Failed.', true); }
    });
  }

  // Global delegated click events
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg || '';
    if (act === 'aibot-open' || act === 'aibot-toggle') {
      if (act === 'aibot-toggle' && ui.chatOpen) {
        stopVoiceListening();
        ui.chatOpen = false;
      } else {
        ui.chatOpen = true;
        ui.chatMinimized = false;
        await ensureConfig();
      }
      renderChatWidget();
    }
    else if (act === 'aibot-close') {
      stopVoiceListening();
      if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch {} }
      ui.chatOpen = false;
      ui.chatMinimized = false;
      renderChatWidget();
    }
    else if (act === 'aibot-minimize') {
      ui.chatMinimized = !ui.chatMinimized;
      if (ui.chatMinimized) { ui.chatExpanded = false; stopVoiceListening(); }
      renderChatWidget();
    }
    else if (act === 'aibot-clear') {
      ui.messages = [];
      ui.convState = null;
      renderChatWidget();
      showToast('Started a new TFCO AI conversation.');
    }
    else if (act === 'aibot-next-task' || act === 'aibot-next-handover') {
      const mObj = ui.messages[Number(arg)];
      const isHandover = (act === 'aibot-next-handover');
      const topicLbl = (mObj && mObj.data && mObj.data.topicIdentified) || (ui.convState && ui.convState.topic) || 'Compliance Query';
      const factsTxt = (mObj && mObj.data && mObj.data.factsSummary) || (mObj && mObj.data && mObj.data.shortAnswer) || '';
      const title = isHandover ? `[Reviewer Handover] ${topicLbl}` : `[AI Follow-up] ${topicLbl}`;
      try {
        await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            title,
            description: factsTxt.slice(0, 600),
            clientId: ui.selectedClientId || '',
            assignedToId: state.user ? state.user.id : '',
            priority: isHandover ? 'High' : 'Medium',
            status: 'Not Started',
            dueDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
            category: 'Compliance'
          })
        });
        showToast(isHandover ? 'Logged reviewer handover task in Planner → Tasks.' : 'Created follow-up task in Planner → Tasks.');
        if (loadDb) await loadDb();
      } catch (err) {
        showToast(err.message || 'Could not create task automatically; opening Planner → Tasks.', true);
        if (T.switchTab) T.switchTab('tasks');
      }
    }
    else if (act === 'aibot-expand') { ui.chatMinimized = false; ui.chatExpanded = !ui.chatExpanded; renderChatWidget(); }
    else if (act === 'aibot-tts-toggle') { ui.ttsEnabled = !ui.ttsEnabled; renderChatWidget(); }
    else if (act === 'aibot-mic-toggle') { if (ui.listening) stopVoiceListening(); else startVoiceListening(false); }
    else if (act === 'aibot-mic-stop') { stopVoiceListening(); renderChatWidget(); }
    else if (act === 'aibot-quick') { sendChatMessage(arg, false); }
    else if (act === 'aibot-ask-from-search') { const dd = document.getElementById('globalSearchDropdown'); if (dd) dd.hidden = true; openChatAndAsk(arg, false); }
    else if (act === 'aibot-open-help') { openContextualHelp(arg || ''); }
    else if (act === 'aibot-open-from-help') { closeModal(); ui.chatOpen = true; await ensureConfig(); renderChatWidget(); }
    else if (act === 'aibot-open-article') { const dd = document.getElementById('globalSearchDropdown'); if (dd) dd.hidden = true; openArticleModal(arg); }
    else if (act === 'aibot-open-client') {
      const dd = document.getElementById('globalSearchDropdown'); if (dd) dd.hidden = true;
      if (T.switchTab) T.switchTab('check');
      const cl = (state.db && state.db.clients || []).find(c => c.id === arg);
      if (cl && T.state) { T.state.ui.selectedClientId = cl.id; if (T.renderChecklists) T.renderChecklists(); }
    }
    else if (act === 'aibot-discussion-open') { closeModal(); openDiscussionMode(arg || ''); }
    else if (act === 'aibot-disc-mic') { if (ui.discussionListening) { stopVoiceListening(); renderDiscussionOverlay(''); } else startVoiceListening(true); }
    else if (act === 'aibot-disc-quick') { handleDiscussionSpoken(arg); }
    else if (act === 'aibot-disc-close') { stopVoiceListening(); const ov = document.getElementById('tfcoDiscussionOverlay'); if (ov) ov.remove(); }
    else if (act === 'aibot-create-eng-confirm') {
      if (confirm(`Confirm: Open Engagements module to create a new "${arg}" engagement? (No record is created until you save it.)`)) {
        const ov = document.getElementById('tfcoDiscussionOverlay'); if (ov) ov.remove();
        closeModal();
        if (T.switchTab) T.switchTab('eng');
      }
    }
    else if (act === 'aibot-feedback') {
      const [aid, ftype] = arg.split('|');
      const comment = (ftype === 'Suggest Correction' || ftype === 'Incorrect Answer' || ftype === 'Missing Information')
        ? (prompt(`Enter details for "${ftype}" (stored for reviewer — never auto-changes approved rules):`) || '') : '';
      try {
        await api('/api/aibot/feedback', { method: 'POST', body: JSON.stringify({ articleId: aid, feedbackType: ftype, comment }) });
        showToast(`Feedback recorded (${ftype}). Thank you!`);
      } catch (err) { showToast(err.message || 'Feedback failed.', true); }
    }
    else if (act === 'aibot-tr-tab') { ui.trainingTab = arg; renderTrainingCenter(); }
    else if (act === 'aibot-kb-new-modal') { openNewKbModal(); }
    else if (act === 'aibot-kb-review') {
      const [aid, st] = arg.split(':');
      try { await api(`/api/aibot/knowledge/${encodeURIComponent(aid)}/review`, { method: 'POST', body: JSON.stringify({ status: st }) }); showToast(`Article ${aid} marked ${st}.`); renderTrainingCenter(); }
      catch (err) { showToast(err.message || 'Review failed.', true); }
    }
    else if (act === 'aibot-kb-confirm-reviewer') {
      try {
        const r = await api(`/api/aibot/knowledge/${encodeURIComponent(arg)}/confirm-reviewer`, { method: 'POST', body: '{}' });
        showToast(`Confirmed reviewer ${r.reviewedBy} (${r.lastVerifiedDate}) for ${arg}.`);
        renderTrainingCenter();
      } catch (err) { showToast(err.message || 'Confirm reviewer failed.', true); }
    }
    else if (act === 'aibot-flag-chat') {
      const [ftype, qtxt] = arg.split('|');
      const note = prompt(`Add review note for "${ftype}" on query: "${qtxt}"`) || '';
      try {
        await api('/api/aibot/feedback', { method: 'POST', body: JSON.stringify({ articleId: '', queryText: qtxt, feedbackType: ftype, comment: note }) });
        showToast(`Logged "${ftype}" to Feedback Queue.`);
      } catch (err) { showToast(err.message || 'Flag failed.', true); }
    }
    else if (act === 'aibot-cmd-new-modal') { openNewCmdModal(); }
    else if (act === 'aibot-cmd-del') {
      try { await api(`/api/aibot/commands/${encodeURIComponent(arg)}`, { method: 'DELETE' }); showToast('Command deleted.'); renderTrainingCenter(); }
      catch (err) { showToast(err.message || 'Delete failed.', true); }
    }
  });

  function init() {
    initUniversalSearch();
    ensureConfig().then(() => renderChatWidget());
  }

  function renderTab(tab) {
    if (tab === 'aitrain') renderTrainingCenter();
  }

  return { init, renderTab, openContextualHelp, openDiscussionMode };
})();
