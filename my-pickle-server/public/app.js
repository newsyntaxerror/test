/* 내 AI 비서 — 프론트엔드 (외부 라이브러리 없음) */
'use strict';

(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    engine: localStorage.getItem('mps.engine') === 'codex' ? 'codex' : 'claude',
    conversationId: null,
    attachments: [],
    streaming: false,
    status: null,
    conversations: [],
    lastDraftPath: null,
    drawerTab: 'files',
    filePath: '',
    armedMode: null,
  };

  const el = {
    messages: $('#messages'),
    welcome: $('#welcome'),
    input: $('#input'),
    composer: $('#composer'),
    sendBtn: $('#sendBtn'),
    chips: $('#chips'),
    fileInput: $('#fileInput'),
    badges: $('#badges'),
    convList: $('#convList'),
    typingBar: $('#typingBar'),
    typingText: $('#typingText'),
    welcomeHint: $('#welcomeHint'),
    sidebar: $('#sidebar'),
    scrim: $('#scrim'),
    drawer: $('#drawer'),
    drawerBody: $('#drawerBody'),
    drawerTitle: $('#drawerTitle'),
    modal: $('#modal'),
    modalTitle: $('#modalTitle'),
    modalBody: $('#modalBody'),
    modalFoot: $('#modalFoot'),
    pinOverlay: $('#pinOverlay'),
    pinForm: $('#pinForm'),
    pinInput: $('#pinInput'),
    pinError: $('#pinError'),
    toast: $('#toast'),
  };

  /* ── 공통 유틸 ─────────────────────────────── */

  let toastTimer = null;
  function toast(text) {
    el.toast.textContent = text;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2600);
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: options.body && !(options.body instanceof Blob) ? { 'Content-Type': 'application/json' } : undefined,
      ...options,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (res.status === 401 && data && data.pinRequired) {
      showPin();
      throw new Error('PIN이 필요합니다.');
    }
    if (!res.ok || (data && data.ok === false)) {
      throw new Error((data && data.error) || `요청 실패 (${res.status})`);
    }
    return data;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function inlineMd(s) {
    return s
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  /** 아주 작은 마크다운 렌더러 (표·코드·인용·목록 지원) */
  function renderMarkdown(src) {
    const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;

    const closeList = (stack) => {
      while (stack.length) out.push(`</${stack.pop()}>`);
    };
    const listStack = [];

    while (i < lines.length) {
      const line = lines[i];

      if (/^```/.test(line)) {
        const lang = line.slice(3).trim();
        const buf = [];
        i += 1;
        while (i < lines.length && !/^```/.test(lines[i])) {
          buf.push(lines[i]);
          i += 1;
        }
        i += 1;
        closeList(listStack);
        out.push(
          `<pre><code${lang ? ` class="lang-${escapeHtml(lang)}"` : ''}>${escapeHtml(buf.join('\n'))}</code></pre>`
        );
        continue;
      }

      if (/^\s*$/.test(line)) {
        closeList(listStack);
        i += 1;
        continue;
      }

      if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
        closeList(listStack);
        out.push('<hr />');
        i += 1;
        continue;
      }

      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        closeList(listStack);
        const level = h[1].length;
        out.push(`<h${level}>${inlineMd(escapeHtml(h[2]))}</h${level}>`);
        i += 1;
        continue;
      }

      // 표: | a | b | 다음 줄이 |---|---|
      if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:-]+\|/.test(lines[i + 1])) {
        closeList(listStack);
        const header = line.split('|').slice(1, -1).map((c) => c.trim());
        i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim()));
          i += 1;
        }
        out.push('<table><thead><tr>' + header.map((c) => `<th>${inlineMd(escapeHtml(c))}</th>`).join('') + '</tr></thead><tbody>' +
          rows.map((r) => '<tr>' + r.map((c) => `<td>${inlineMd(escapeHtml(c))}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>');
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        closeList(listStack);
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        out.push(`<blockquote><p>${inlineMd(escapeHtml(buf.join(' ')))}</p></blockquote>`);
        continue;
      }

      const ul = line.match(/^\s*[-*+]\s+(.*)$/);
      const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul || ol) {
        const tag = ul ? 'ul' : 'ol';
        if (!listStack.length || listStack[listStack.length - 1] !== tag) {
          closeList(listStack);
          listStack.push(tag);
          out.push(`<${tag}>`);
        }
        out.push(`<li>${inlineMd(escapeHtml((ul || ol)[1]))}</li>`);
        i += 1;
        continue;
      }

      closeList(listStack);
      // 문단: 빈 줄 전까지 이어 붙인다
      const buf = [line];
      i += 1;
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^```/.test(lines[i]) &&
        !/^(#{1,4})\s/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*\|/.test(lines[i])
      ) {
        buf.push(lines[i]);
        i += 1;
      }
      out.push(`<p>${inlineMd(escapeHtml(buf.join('\n'))).replace(/\n/g, '<br />')}</p>`);
    }
    closeList(listStack);
    return out.join('\n');
  }

  /* ── 상태 배지 ─────────────────────────────── */

  function renderBadges() {
    const st = state.status;
    el.badges.innerHTML = '';
    if (!st) return;
    for (const eng of st.engines) {
      const cls = eng.ready ? 'ok' : eng.installed ? 'warn' : 'off';
      const label = eng.ready
        ? eng.auth.state === 'api-key'
          ? 'API 키'
          : '로그인됨'
        : eng.installed
          ? eng.auth.state === 'expired'
            ? '세션 만료'
            : '로그인 필요'
          : '미설치';
      const badge = document.createElement('button');
      badge.className = `badge ${cls}`;
      badge.type = 'button';
      badge.title = eng.ready ? `${eng.label} 사용 가능` : eng.hint || eng.label;
      badge.innerHTML = `<span class="dot"></span><span class="eng">${escapeHtml(eng.label)}</span><span class="lbl"> ${escapeHtml(label)}</span>`;
      badge.addEventListener('click', () => openTools());
      el.badges.appendChild(badge);
    }
    const ready = st.engines.filter((e) => e.ready).length;
    el.welcomeHint.textContent = ready
      ? `${st.engines.filter((e) => e.ready).map((e) => e.label).join(' · ')} 로 실제 모델이 응답합니다.`
      : '아직 CLI 로그인 전이라 데모 응답으로 동작합니다. 🧰 연결 상태에서 안내를 확인하세요.';
  }

  function renderEngine() {
    $$('.engine-btn').forEach((b) => b.classList.toggle('active', b.dataset.engine === state.engine));
  }

  /* ── 대화 목록 ─────────────────────────────── */

  async function loadConversations() {
    try {
      const data = await api('/api/conversations');
      state.conversations = data.conversations || [];
    } catch {
      state.conversations = [];
    }
    el.convList.innerHTML = '';
    for (const conv of state.conversations) {
      const item = document.createElement('button');
      item.className = 'conv-item' + (conv.id === state.conversationId ? ' active' : '');
      item.type = 'button';
      item.title = conv.title;
      item.innerHTML = `<span>${escapeHtml(conv.title || '새 대화')}</span>`;
      item.addEventListener('click', () => openConversation(conv.id));
      el.convList.appendChild(item);
    }
    if (!state.conversations.length) {
      const note = document.createElement('p');
      note.className = 'empty-note';
      note.style.padding = '10px';
      note.textContent = '아직 대화가 없습니다.';
      el.convList.appendChild(note);
    }
  }

  function clearMessages() {
    $$('.msg', el.messages).forEach((n) => n.remove());
    if (el.welcome) el.welcome.hidden = false;
  }

  function scrollDown(force) {
    const nearBottom = el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight < 160;
    if (force || nearBottom) el.messages.scrollTop = el.messages.scrollHeight;
  }

  function addUserMessage(text, attachments) {
    el.welcome.hidden = true;
    const wrap = document.createElement('div');
    wrap.className = 'msg user';
    const chips = (attachments || [])
      .map((a) => `<button class="art-chip" data-file="${escapeHtml(a.path)}">📎 ${escapeHtml(a.name)}</button>`)
      .join(' ');
    wrap.innerHTML = `<div class="body"><div class="who">나</div><div class="bubble">${escapeHtml(text)}</div><div class="msg-meta">${chips}</div></div>`;
    el.messages.appendChild(wrap);
    bindArtifacts(wrap);
    scrollDown(true);
  }

  function addAssistantPlaceholder(engineLabel, demo) {
    el.welcome.hidden = true;
    const wrap = document.createElement('div');
    wrap.className = 'msg assistant' + (demo ? ' demo' : '');
    wrap.innerHTML = `
      <div class="avatar">🥒</div>
      <div class="body">
        <div class="who">${escapeHtml(engineLabel || '비서')}${demo ? ' · 데모' : ''}</div>
        <div class="md caret"></div>
        <div class="msg-meta"></div>
      </div>`;
    el.messages.appendChild(wrap);
    scrollDown(true);
    return wrap;
  }

  function bindArtifacts(root) {
    $$('[data-file]', root).forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => previewFile(btn.dataset.file));
    });
  }

  function addArtifactChip(container, art) {
    const chip = document.createElement('button');
    chip.className = 'art-chip';
    chip.type = 'button';
    chip.dataset.file = art.path;
    chip.textContent = `${art.kind === 'draft' ? '📝' : '📄'} ${art.name || art.path}`;
    chip.addEventListener('click', () => previewFile(art.path));
    container.appendChild(chip);
    if (art.name && /\.md$/i.test(art.name)) state.lastDraftPath = art.path;
  }

  function renderMessage(msg) {
    if (msg.role === 'user') {
      addUserMessage(msg.content, msg.attachments || []);
      return null;
    }
    const wrap = document.createElement('div');
    wrap.className = 'msg assistant' + (msg.demo ? ' demo' : '');
    wrap.innerHTML = `
      <div class="avatar">🥒</div>
      <div class="body">
        <div class="who">${escapeHtml(msg.engine === 'codex' ? 'Codex' : 'Claude')}${msg.demo ? ' · 데모' : ''}</div>
        <div class="md"></div>
        ${msg.error ? `<div class="msg-meta" style="color:#f0616d">${escapeHtml(msg.error)}</div>` : ''}
      </div>`;
    $('.md', wrap).innerHTML = renderMarkdown(msg.content || '');
    el.messages.appendChild(wrap);
    return wrap;
  }

  async function openConversation(id) {
    if (state.streaming) return;
    try {
      const data = await api(`/api/conversations/${id}`);
      const conv = data.conversation;
      state.conversationId = conv.id;
      state.engine = conv.engine === 'codex' ? 'codex' : 'claude';
      renderEngine();
      clearMessages();
      for (const msg of conv.messages) renderMessage(msg);
      scrollDown(true);
      await loadConversations();
      closeSidebar();
    } catch (err) {
      toast(err.message);
    }
  }

  function newChat() {
    if (state.streaming) return;
    state.conversationId = null;
    state.attachments = [];
    renderChips();
    clearMessages();
    el.input.value = '';
    autosize();
    el.input.focus();
    loadConversations();
    closeSidebar();
  }

  /* ── 채팅 전송 ─────────────────────────────── */

  const MODE_LABEL = { blog: '📝 블로그 초안', shorts: '🎬 숏츠 대본' };

  function renderArmed() {
    const existing = $('#armedChip', el.chips);
    if (existing) existing.remove();
    if (!state.armedMode) return;
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.id = 'armedChip';
    chip.innerHTML = `<span>${MODE_LABEL[state.armedMode] || state.armedMode} · 주제를 입력하세요</span><button type="button" aria-label="취소">✕</button>`;
    $('button', chip).addEventListener('click', () => {
      state.armedMode = null;
      renderArmed();
      el.input.placeholder = '메시지를 입력하세요';
    });
    el.chips.prepend(chip);
  }

  function setStreaming(on, text) {
    state.streaming = on;
    el.sendBtn.disabled = on;
    el.typingBar.hidden = !on;
    if (text) el.typingText.textContent = text;
  }

  function handleSseChunk(chunk, handlers) {
    let event = 'message';
    const dataLines = [];
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    handlers(event, payload);
  }

  async function sendMessage(text, mode) {
    const content = String(text || '').trim();
    if ((!content && !state.attachments.length) || state.streaming) return;

    setStreaming(true, '비서를 깨우는 중…');
    el.typingBar.hidden = false;
    addUserMessage(content || '(첨부 파일)', state.attachments);
    const placeholder = addAssistantPlaceholder(state.engine === 'codex' ? 'Codex' : 'Claude', false);
    const md = $('.md', placeholder);
    let buffer = '';
    let raf = null;

    const paint = () => {
      raf = null;
      md.innerHTML = renderMarkdown(buffer);
      scrollDown(false);
    };

    const payload = {
      message: content,
      engine: state.engine,
      mode: mode || undefined,
      conversationId: state.conversationId || undefined,
      attachments: state.attachments.map((a) => ({ path: a.path, name: a.name, size: a.size })),
    };

    state.attachments = [];
    renderChips();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        showPin();
        throw new Error('PIN이 필요합니다.');
      }
      if (!res.ok || !res.body) {
        let msg = `요청 실패 (${res.status})`;
        try {
          const j = await res.json();
          if (j && j.error) msg = j.error;
        } catch {
          /* 무시 */
        }
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let metaSeen = false;

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          handleSseChunk(chunk, (event, data) => {
            if (event === 'meta') {
              metaSeen = true;
              state.conversationId = data.conversationId;
              if (data.demo) {
                placeholder.classList.add('demo');
                $('.who', placeholder).textContent = `${data.engineLabel} · 데모`;
              }
              el.typingBar.hidden = false;
              el.typingText.textContent = '응답을 쓰는 중…';
            } else if (event === 'status') {
              el.typingText.textContent = data.text || '작업 중…';
            } else if (event === 'delta') {
              buffer += data.text || '';
              el.typingBar.hidden = true;
              if (!raf) raf = requestAnimationFrame(paint);
            } else if (event === 'done') {
              // 스트림이 중간에 끊겨도 최종 텍스트로 맞춘다
              if (data.text && data.text.length > buffer.length) buffer = data.text;
              el.typingBar.hidden = true;
              if (!raf) raf = requestAnimationFrame(paint);
            } else if (event === 'artifact') {
              addArtifactChip($('.msg-meta', placeholder), data);
            } else if (event === 'error') {
              buffer += `\n\n> ⚠️ ${data.error}${data.hint ? `\n>\n> ${data.hint}` : ''}`;
              paint();
            }
          });
        }
      }

      if (raf) cancelAnimationFrame(raf);
      md.classList.remove('caret');
      md.innerHTML = renderMarkdown(buffer || '_(빈 응답)_');
      if (!metaSeen) {
        /* meta 없이 끝난 경우(네트워크 중단 등) */
        $('.who', placeholder).textContent = '비서';
      }
      scrollDown(false);
      await loadConversations();
    } catch (err) {
      md.classList.remove('caret');
      md.innerHTML = renderMarkdown(buffer + `\n\n> ⚠️ ${err.message}`);
      toast(err.message);
    } finally {
      setStreaming(false);
      el.typingBar.hidden = true;
    }
  }

  /* ── 첨부 ───────────────────────────────────── */

  function renderChips() {
    el.chips.innerHTML = '';
    for (const att of state.attachments) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      const isImg = /^image\//.test(att.mime || '');
      chip.innerHTML = `${isImg ? `<img src="${escapeHtml(att.url)}" alt="" />` : '📄'} <span>${escapeHtml(att.name)}</span><button type="button" aria-label="첨부 제거">✕</button>`;
      $('button', chip).addEventListener('click', () => {
        state.attachments = state.attachments.filter((a) => a.path !== att.path);
        renderChips();
      });
      el.chips.appendChild(chip);
    }
  }

  async function uploadFiles(fileList) {
    const items = Array.from(fileList || []).slice(0, 8);
    for (const file of items) {
      if (file.size > 40 * 1024 * 1024) {
        toast(`${file.name} — 40MB를 넘어 첨부하지 못했습니다.`);
        continue;
      }
      try {
        el.typingBar.hidden = false;
        el.typingText.textContent = `${file.name} 올리는 중…`;
        const res = await fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          credentials: 'same-origin',
          body: file,
        });
        if (res.status === 401) {
          showPin();
          throw new Error('PIN이 필요합니다.');
        }
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '업로드 실패');
        state.attachments.push(data);
        renderChips();
      } catch (err) {
        toast(err.message);
      } finally {
        el.typingBar.hidden = true;
      }
    }
  }

  /* ── 서랍: 파일 / 메모 / 자동화 ─────────────── */

  function openDrawer(tab) {
    state.drawerTab = tab || state.drawerTab;
    el.drawer.hidden = false;
    $$('.tab-btn', el.drawer).forEach((b) => b.classList.toggle('active', b.dataset.tab === state.drawerTab));
    if (state.drawerTab === 'files') loadFiles(state.filePath);
    else if (state.drawerTab === 'memory') loadMemory();
    else loadAutomation();
  }

  function closeDrawer() {
    el.drawer.hidden = true;
  }

  function formatSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  }

  async function loadFiles(path) {
    state.filePath = path || '';
    el.drawerTitle.textContent = '작업공간';
    el.drawerBody.innerHTML = '<p class="empty-note">불러오는 중…</p>';
    try {
      const params = new URLSearchParams({ path: state.filePath, depth: '1' });
      const data = await api(`/api/files?${params}`);
      const rows = [];
      rows.push(`<div class="crumb">📁 workspace${state.filePath ? `/${escapeHtml(state.filePath)}` : ''}</div>`);
      if (state.filePath) {
        const parent = state.filePath.split('/').slice(0, -1).join('/');
        rows.push(`<button class="file-row dir" data-path="${escapeHtml(parent)}"><span>↩</span><span class="fname">상위 폴더</span></button>`);
      }
      if (!data.entries.length) rows.push('<p class="empty-note">비어 있습니다.</p>');
      for (const entry of data.entries) {
        if (entry.type === 'dir') {
          rows.push(`<button class="file-row dir" data-path="${escapeHtml(entry.path)}"><span>📁</span><span class="fname">${escapeHtml(entry.name)}</span><span class="fmeta">${(entry.children || []).length}개</span></button>`);
        } else {
          rows.push(`<button class="file-row" data-path="${escapeHtml(entry.path)}"><span>${/\.(png|jpe?g|gif|webp)$/i.test(entry.name) ? '🖼️' : /\.(mp3|wav|m4a|mp4)$/i.test(entry.name) ? '🎧' : '📄'}</span><span class="fname">${escapeHtml(entry.name)}</span><span class="fmeta">${formatSize(entry.size)}</span></button>`);
        }
      }
      el.drawerBody.innerHTML = rows.join('');
      $$('.file-row', el.drawerBody).forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.path;
          const isDir = btn.classList.contains('dir');
          if (isDir) loadFiles(p);
          else previewFile(p);
        });
      });
    } catch (err) {
      el.drawerBody.innerHTML = `<p class="empty-note">${escapeHtml(err.message)}</p>`;
    }
  }

  async function previewFile(path) {
    el.modal.hidden = false;
    el.modalTitle.textContent = path.split('/').pop();
    el.modalBody.innerHTML = '<p class="empty-note">여는 중…</p>';
    el.modalFoot.innerHTML = `<a href="/files/${encodeURI(path)}" download>내려받기</a>`;
    try {
      const data = await api(`/api/file?path=${encodeURIComponent(path)}`);
      const file = data.file;
      if (file.binary) {
        if (/\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)) {
          el.modalBody.innerHTML = `<img src="${escapeHtml(file.url || `/files/${encodeURI(path)}`)}" alt="${escapeHtml(file.name)}" style="max-width:100%;border-radius:12px" />`;
        } else if (/\.(mp3|wav|m4a|ogg)$/i.test(file.name)) {
          el.modalBody.innerHTML = `<audio controls src="${escapeHtml(file.url || `/files/${encodeURI(path)}`)}" style="width:100%"></audio>`;
        } else if (/\.(mp4|webm|mov)$/i.test(file.name)) {
          el.modalBody.innerHTML = `<video controls src="${escapeHtml(file.url || `/files/${encodeURI(path)}`)}" style="width:100%;border-radius:12px"></video>`;
        } else {
          el.modalBody.innerHTML = `<p class="empty-note">미리보기를 지원하지 않는 형식입니다. 내려받아 확인하세요. (${formatSize(file.size)})</p>`;
        }
      } else {
        const text = file.truncated ? `${file.content}\n\n… (${formatSize(file.size)} 중 앞부분만 표시)` : file.content;
        if (/\.md$/i.test(file.name)) {
          const div = document.createElement('div');
          div.className = 'md';
          div.innerHTML = renderMarkdown(text);
          el.modalBody.innerHTML = '';
          el.modalBody.appendChild(div);
        } else {
          el.modalBody.innerHTML = `<pre>${escapeHtml(text)}</pre>`;
        }
        if (/drafts\//.test(path) && /\.md$/i.test(file.name)) {
          state.lastDraftPath = path;
        }
      }
    } catch (err) {
      el.modalBody.innerHTML = `<p class="empty-note">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadMemory() {
    el.drawerTitle.textContent = '비서 메모';
    el.drawerBody.innerHTML = '<p class="empty-note">불러오는 중…</p>';
    try {
      const data = await api('/api/memory');
      el.drawerBody.innerHTML = `
        <p class="empty-note" style="padding-top:0">이 내용은 모든 대화의 프롬프트에 함께 들어갑니다.</p>
        <textarea id="memoryText" spellcheck="false"></textarea>
        <button class="btn" id="saveMemory">저장</button>`;
      $('#memoryText', el.drawerBody).value = data.content || '';
      $('#saveMemory', el.drawerBody).addEventListener('click', async () => {
        try {
          await api('/api/memory', { method: 'PUT', body: JSON.stringify({ content: $('#memoryText', el.drawerBody).value }) });
          toast('메모를 저장했습니다.');
        } catch (err) {
          toast(err.message);
        }
      });
    } catch (err) {
      el.drawerBody.innerHTML = `<p class="empty-note">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadAutomation() {
    el.drawerTitle.textContent = '자동화';
    el.drawerBody.innerHTML = '<p class="empty-note">불러오는 중…</p>';
    try {
      const data = await api('/api/automation/status');
      const names = { 'edge-tts': 'edge-tts (TTS)', ffmpeg: 'FFmpeg', playwright: 'Playwright (네이버)', node: 'Node.js' };
      const toolRows = data.tools
        .filter((t) => names[t.id])
        .map((t) => `${t.found ? '✅' : '⚪'} ${names[t.id]}`)
        .join('　');
      el.drawerBody.innerHTML = `
        <p class="empty-note" style="padding-top:0">${toolRows}</p>
        <div class="auto-block">
          <h4>📝 네이버 블로그 임시저장</h4>
          <p>초안 파일을 읽어 사람 속도로 제목·본문·이미지를 입력합니다. 로그인 세션은 한 번만 만들어 두면 유지됩니다.</p>
          <label>초안 경로</label>
          <input type="text" id="draftPath" value="${escapeHtml(state.lastDraftPath || 'drafts/')}" />
          <label>블로그 ID (선택)</label>
          <input type="text" id="blogId" placeholder="네이버 아이디" />
          <button class="btn secondary" id="naverDry">미리보기 실행 (dry-run)</button>
          <div class="auto-out" id="naverOut" hidden></div>
        </div>
        <div class="auto-block">
          <h4>🎬 TTS · 자막 · 영상 합성</h4>
          <p>대본 파일에서 내레이션을 뽑아 음성(MP3)과 SRT를 만들고, 배경이 있으면 MP4까지 합칩니다.</p>
          <label>대본 경로</label>
          <input type="text" id="ttsPath" value="${escapeHtml(state.lastDraftPath || 'drafts/')}" />
          <button class="btn secondary" id="ttsRun">합성 실행</button>
          <div class="auto-out" id="ttsOut" hidden></div>
        </div>`;

      $('#naverDry', el.drawerBody).addEventListener('click', async () => {
        const out = $('#naverOut', el.drawerBody);
        out.hidden = false;
        out.textContent = '실행 중…';
        try {
          const res = await api('/api/automation/naver-draft', {
            method: 'POST',
            body: JSON.stringify({
              draftPath: $('#draftPath', el.drawerBody).value.trim(),
              blogId: $('#blogId', el.drawerBody).value.trim(),
              dryRun: true,
            }),
          });
          out.textContent = `${res.ok ? '✅ 완료' : '⚠️ 확인 필요'} (${Math.round(res.durationMs / 1000)}초)\n\n${res.output || ''}`;
        } catch (err) {
          out.textContent = `⚠️ ${err.message}`;
        }
      });

      $('#ttsRun', el.drawerBody).addEventListener('click', async () => {
        const out = $('#ttsOut', el.drawerBody);
        out.hidden = false;
        out.textContent = '실행 중… (음성 합성은 파일 길이에 따라 1~3분 걸립니다)';
        try {
          const res = await api('/api/automation/tts', {
            method: 'POST',
            body: JSON.stringify({ draftPath: $('#ttsPath', el.drawerBody).value.trim(), burnSubs: true }),
          });
          out.textContent = `${res.ok ? '✅ 완료' : '⚠️ 확인 필요'} (${Math.round(res.durationMs / 1000)}초)\n\n${res.output || ''}`;
        } catch (err) {
          out.textContent = `⚠️ ${err.message}`;
        }
      });
    } catch (err) {
      el.drawerBody.innerHTML = `<p class="empty-note">${escapeHtml(err.message)}</p>`;
    }
  }

  async function openTools() {
    el.drawer.hidden = false;
    state.drawerTab = 'auto';
    $$('.tab-btn', el.drawer).forEach((b) => b.classList.toggle('active', b.dataset.tab === 'auto'));
    el.drawerTitle.textContent = '연결 상태';
    el.drawerBody.innerHTML = '<p class="empty-note">확인 중…</p>';
    try {
      const st = await api('/api/status?refresh=1');
      state.status = st;
      renderBadges();
      const engineRows = st.engines
        .map(
          (e) => `<div class="auto-block">
            <h4>${e.ready ? '✅' : '⚪'} ${escapeHtml(e.label)} ${e.version ? `<span style="color:var(--text-faint);font-size:12px">${escapeHtml(e.version)}</span>` : ''}</h4>
            <p>${e.installed ? '설치됨' : '설치 안 됨'} · ${
              e.auth.state === 'logged-in'
                ? `로그인됨 (${escapeHtml(e.auth.source || '')})`
                : e.auth.state === 'api-key'
                  ? `API 키 (${escapeHtml(e.auth.source || '')})`
                  : e.auth.state === 'expired'
                    ? '세션 만료'
                    : '로그인 필요'
            }</p>
            ${e.ready ? '' : `<p style="color:var(--text-dim)">${escapeHtml(e.hint || '')}</p><pre class="auto-out" style="margin:0">${escapeHtml(e.installed ? e.loginHint : e.installHint)}</pre>`}
          </div>`
        )
        .join('');
      el.drawerBody.innerHTML = `
        <p class="empty-note" style="padding-top:0">서버 v${escapeHtml(st.version)} · Node ${escapeHtml(st.node)} · ${escapeHtml(st.platform)}<br />작업공간: ${escapeHtml(st.workspace)} · 대화 ${st.stats.conversations}개</p>
        ${engineRows}
        <div class="auto-block">
          <h4>도구</h4>
          <p style="line-height:2">${st.tools.map((t) => `${t.found ? '✅' : '⚪'} ${escapeHtml(t.label)}`).join('　')}</p>
        </div>
        <button class="btn secondary" id="refreshTools">다시 확인</button>`;
      $('#refreshTools', el.drawerBody).addEventListener('click', openTools);
    } catch (err) {
      el.drawerBody.innerHTML = `<p class="empty-note">${escapeHtml(err.message)}</p>`;
    }
  }

  /* ── PIN ───────────────────────────────────── */

  function showPin() {
    el.pinOverlay.hidden = false;
    setTimeout(() => el.pinInput.focus(), 60);
  }

  el.pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.pinError.textContent = '';
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ pin: el.pinInput.value.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        el.pinError.textContent = data.error || 'PIN이 맞지 않습니다.';
        return;
      }
      el.pinOverlay.hidden = true;
      el.pinInput.value = '';
      await boot({ forceReload: true });
    } catch (err) {
      el.pinError.textContent = err.message;
    }
  });

  /* ── 사이드바 / 테마 / 이벤트 ───────────────── */

  function openSidebar() {
    el.sidebar.classList.add('open');
    el.scrim.hidden = false;
  }
  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.scrim.hidden = true;
  }

  function applyTheme() {
    const saved = localStorage.getItem('mps.theme') || 'auto';
    document.documentElement.dataset.theme = saved;
    $('#themeToggle').textContent = saved === 'dark' ? '🌙' : saved === 'light' ? '☀️' : '◐';
  }

  function autosize() {
    el.input.style.height = 'auto';
    el.input.style.height = `${Math.min(el.input.scrollHeight, 160)}px`;
  }

  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = el.input.value;
    if (!text.trim() && !state.attachments.length) return;
    const mode = state.armedMode;
    state.armedMode = null;
    renderArmed();
    el.input.value = '';
    el.input.placeholder = '메시지를 입력하세요';
    autosize();
    sendMessage(text, mode);
  });

  el.input.addEventListener('input', autosize);
  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      el.composer.requestSubmit();
    }
  });

  el.input.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []).filter((i) => i.kind === 'file');
    if (!items.length) return;
    const files = items.map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) {
      e.preventDefault();
      uploadFiles(files);
    }
  });

  $('#attachBtn').addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', () => {
    uploadFiles(el.fileInput.files);
    el.fileInput.value = '';
  });

  $$('.engine-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.engine = btn.dataset.engine;
      localStorage.setItem('mps.engine', state.engine);
      renderEngine();
    });
  });

  $$('.quick-card').forEach((card) => {
    card.addEventListener('click', () => {
      const kind = card.dataset.quick;
      if (kind === 'files') {
        openDrawer('files');
        return;
      }
      state.armedMode = kind;
      renderArmed();
      el.input.placeholder = kind === 'blog' ? '주제를 입력하세요 (예: 주말 홈카페 시작하기)' : '주제를 입력하세요 (예: 3분 아침 스트레칭)';
      el.input.focus();
      el.input.scrollIntoView({ block: 'nearest' });
    });
  });

  $('#newChat').addEventListener('click', newChat);
  $('#openFiles').addEventListener('click', () => openDrawer('files'));
  $('#closeDrawer').addEventListener('click', closeDrawer);
  $('#closeModal').addEventListener('click', () => {
    el.modal.hidden = true;
  });
  $('#openMemory').addEventListener('click', () => openDrawer('memory'));
  $('#openTools').addEventListener('click', openTools);
  $('#openSidebar').addEventListener('click', openSidebar);
  $('#closeSidebar').addEventListener('click', closeSidebar);
  el.scrim.addEventListener('click', closeSidebar);
  $('#themeToggle').addEventListener('click', () => {
    const order = ['auto', 'dark', 'light'];
    const cur = localStorage.getItem('mps.theme') || 'auto';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    localStorage.setItem('mps.theme', next);
    applyTheme();
  });

  $$('.tab-btn', el.drawer).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.drawerTab = btn.dataset.tab;
      $$('.tab-btn', el.drawer).forEach((b) => b.classList.toggle('active', b === btn));
      if (state.drawerTab === 'files') loadFiles(state.filePath);
      else if (state.drawerTab === 'memory') loadMemory();
      else loadAutomation();
    });
  });

  el.modal.addEventListener('click', (e) => {
    if (e.target === el.modal) el.modal.hidden = true;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      el.modal.hidden = true;
      closeDrawer();
      closeSidebar();
    }
  });

  /* ── 시작 ─────────────────────────────────── */

  let booted = false;
  async function boot({ forceReload = false } = {}) {
    try {
      const st = await api('/api/status');
      state.status = st;
      renderBadges();
      if (st.pinRequired && !st.authed) {
        showPin();
        return;
      }
      if (booted && !forceReload) return;
      booted = true;
      state.engine = state.engine || 'claude';
      renderEngine();
      await loadConversations();
    } catch (err) {
      el.welcomeHint.textContent = `서버 상태를 읽지 못했습니다: ${err.message}`;
    }
  }

  applyTheme();
  renderEngine();
  boot();
  setInterval(() => {
    // CLI 로그인 상태를 주기적으로 갱신 (5분)
    if (!state.streaming && el.pinOverlay.hidden) {
      api('/api/status').then((st) => {
        state.status = st;
        renderBadges();
      }).catch(() => {});
    }
  }, 300000);
})();
