// Jarvis add-on: mic input, ElevenLabs voice (falls back to browser voice), helmet avatar that animates while speaking
(() => {
  const HELMET_IMG = 'helmet.jpg';   // your helmet picture, same folder as index.html
  const ALWAYS_SPEAK = true;         // true = speak every reply, false = only when you used the mic
  const LANG_IN = 'en-IN';           // language you speak

  // ---------- ElevenLabs settings ----------
  // George (warm British). Other voices: open ElevenLabs > My Voices > ⋮ > "Copy voice ID"
  const DEFAULT_VOICE = 'JBFqnCBsd6RMkjVDRZzb';
  const EL_MODEL = 'eleven_flash_v2_5'; // fast and cheap. Use 'eleven_multilingual_v2' for best quality
  const MAX_CHARS = 1200;               // longer replies are cut to save your free credits
  const LS_KEY = 'jarvis_eleven_key';   // your API key is stored only in YOUR browser, never in this file
  const LS_VOICE = 'jarvis_eleven_voice';
  const LS_ASKED = 'jarvis_eleven_asked';

  const store = {
    get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // ---------- Avatar styles ----------
  const style = document.createElement('style');
  style.textContent = `
    .jv-avatar { overflow:hidden !important; background:#a8232b !important; position:relative; }
    .jv-avatar img { width:100%; height:100%; object-fit:cover; object-position:50% 40%;
      transform:scale(1.15); display:block; }
    .jv-avatar.jv-live { animation: jv-glow 0.5s ease-in-out infinite alternate; }
    .jv-avatar.jv-live img { animation: jv-talk 0.32s ease-in-out infinite alternate; }
    @keyframes jv-glow {
      from { box-shadow:0 0 0 0 rgba(255,200,80,.0); }
      to   { box-shadow:0 0 14px 5px rgba(255,200,80,.85); }
    }
    @keyframes jv-talk {
      from { transform:scale(1.15) translateY(0);   filter:brightness(1); }
      to   { transform:scale(1.24) translateY(1px); filter:brightness(1.3); }
    }
    @media (prefers-reduced-motion: reduce) {
      .jv-avatar.jv-live, .jv-avatar.jv-live img { animation:none; }
    }`;
  document.head.appendChild(style);

  function applyHelmet() {
    document.querySelectorAll('#messages-list .bg-gradient-to-tr, header .bg-gradient-to-tr').forEach(el => {
      if (el.classList.contains('jv-avatar')) return;
      el.classList.add('jv-avatar');
      el.innerHTML = '';
      const img = document.createElement('img');
      img.src = HELMET_IMG;
      img.alt = 'Jarvis';
      el.appendChild(img);
    });
  }

  // ---------- Animate while speaking ----------
  let talkTimer = null, isTalking = false;
  function setTalking(on) {
    isTalking = on;
    clearInterval(talkTimer);
    const mark = () => {
      document.querySelectorAll('.jv-live').forEach(e => e.classList.remove('jv-live'));
      if (!on) return;
      const msgs = document.querySelectorAll('#messages-list .jv-avatar');
      if (msgs.length) msgs[msgs.length - 1].classList.add('jv-live');
      const head = document.querySelector('header .jv-avatar');
      if (head) head.classList.add('jv-live');
    };
    mark();
    if (on) talkTimer = setInterval(mark, 300);
  }

  // ---------- Audio player (unlocked by a tap so phones allow autoplay) ----------
  const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  const player = new Audio();
  let unlocked = false, fetchCtl = null, lastUrl = null;
  player.onplaying = () => setTalking(true);
  player.onended = player.onpause = player.onerror = () => setTalking(false);

  function unlockAudio() {
    if (unlocked) return;
    player.src = SILENT;
    player.play().then(() => { unlocked = true; }).catch(() => {});
  }

  function stopSpeaking() {
    if (fetchCtl) { try { fetchCtl.abort(); } catch (e) {} fetchCtl = null; }
    try { player.pause(); } catch (e) {}
    speechSynthesis.cancel();
    setTalking(false);
  }

  // ---------- Voices ----------
  function trimText(text) {
    if (text.length <= MAX_CHARS) return text;
    const cut = text.slice(0, MAX_CHARS);
    const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return last > 200 ? cut.slice(0, last + 1) : cut;
  }

  function browserSpeak(text) {
    const voices = speechSynthesis.getVoices();
    const british = voices.filter(v => /en[-_]GB/i.test(v.lang));
    const names = ['Ryan', 'Google UK English Male', 'Daniel', 'George'];
    const voice = names.map(n => british.find(v => v.name.includes(n))).find(Boolean) || british[0];
    speechSynthesis.cancel();
    const parts = (text.match(/[^.!?\n]+[.!?]*/g) || []).map(p => p.trim()).filter(Boolean);
    if (!parts.length) return;
    let remaining = parts.length;
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voice) u.voice = voice;
      u.lang = 'en-GB';
      u.pitch = 0.85;
      if (i === 0) u.onstart = () => setTalking(true);
      const done = () => { if (--remaining <= 0) setTalking(false); };
      u.onend = done;
      u.onerror = done;
      speechSynthesis.speak(u);
    });
  }

  function askForKey(force) {
    if (!force && store.get(LS_ASKED)) return;
    store.set(LS_ASKED, '1');
    openKeyDialog();
  }

  function openKeyDialog() {
    if (document.getElementById('jv-key-dlg')) return;
    const d = document.createElement('div');
    d.id = 'jv-key-dlg';
    d.style.cssText = 'position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55)';
    const inp = 'width:100%;box-sizing:border-box;padding:10px;margin:4px 0 12px;border:1px solid #ccc;border-radius:10px;font:14px system-ui,sans-serif;background:#fff;color:#1f1f1f';
    const btn = 'padding:9px 14px;border:0;border-radius:10px;font:600 14px system-ui,sans-serif;cursor:pointer;';
    d.innerHTML =
      '<div style="width:100%;max-width:380px;background:#fff;color:#1f1f1f;border-radius:16px;padding:18px;font:14px system-ui,sans-serif">' +
      '<div style="font-weight:600;font-size:16px;margin-bottom:12px">Jarvis voice (ElevenLabs)</div>' +
      '<label>API key</label><input id="jv-k" type="password" autocomplete="off" placeholder="sk_..." style="' + inp + '">' +
      '<label>Voice ID</label><input id="jv-v" type="text" autocomplete="off" style="' + inp + '">' +
      '<div style="font-size:12px;color:#666;margin-bottom:12px">Saved only in this browser. Leave the key empty to use the basic voice.</div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end">' +
      '<button id="jv-cancel" type="button" style="' + btn + 'background:#eee;color:#222">Cancel</button>' +
      '<button id="jv-save" type="button" style="' + btn + 'background:#2563eb;color:#fff">Save</button></div></div>';
    document.body.appendChild(d);
    d.querySelector('#jv-k').value = store.get(LS_KEY);
    d.querySelector('#jv-v').value = store.get(LS_VOICE) || DEFAULT_VOICE;
    const close = () => d.remove();
    d.querySelector('#jv-cancel').onclick = close;
    d.querySelector('#jv-save').onclick = () => {
      store.set(LS_KEY, d.querySelector('#jv-k').value.trim());
      store.set(LS_VOICE, d.querySelector('#jv-v').value.trim() || DEFAULT_VOICE);
      close();
    };
  }

  async function elevenSpeak(text, key) {
    stopSpeaking();
    fetchCtl = new AbortController();
    const voiceId = store.get(LS_VOICE) || DEFAULT_VOICE;
    const res = await fetch(
      'https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voiceId) + '?output_format=mp3_44100_128',
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: EL_MODEL }),
        signal: fetchCtl.signal
      }
    );
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const j = await res.json(); msg = (j.detail && (j.detail.message || j.detail)) || msg; } catch (e) {}
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    const blob = await res.blob();
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    player.src = lastUrl;
    await player.play();
  }

  let warned = false;
  async function speak(text) {
    text = trimText(text.replace(/\s+/g, ' ').trim());
    if (!text) return;
    askForKey(false);
    const key = store.get(LS_KEY);
    if (!key) return browserSpeak(text);
    try {
      await elevenSpeak(text, key);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.warn('ElevenLabs failed:', err);
      if (!warned) { warned = true; alert('ElevenLabs voice failed (' + err.message + '). Using the basic voice instead.'); }
      browserSpeak(text);
    }
  }

  // ---------- Entry splash screen (helmet) ----------
  const SPLASH_MS = 2200; // how long it shows; tap it to skip
  function splash() {
    if (!document.body) return;
    try { if (sessionStorage.getItem('jv_skip_splash')) { sessionStorage.removeItem('jv_skip_splash'); return; } } catch (e) {}
    const css = document.createElement('style');
    css.textContent = `
      #jv-splash { position:fixed; inset:0; z-index:10000; display:flex; flex-direction:column;
        align-items:center; justify-content:center; gap:26px;
        background:radial-gradient(circle at 50% 40%, #2a0b0e 0%, #0b0b0f 70%);
        transition:opacity .6s ease; }
      #jv-splash.jv-out { opacity:0; pointer-events:none; }
      #jv-splash .jv-card { width:140px; height:200px; border-radius:24px; overflow:hidden;
        background:#a8232b; animation:jv-pulse 1.6s ease-in-out infinite alternate; }
      #jv-splash .jv-card img { width:100%; height:100%; object-fit:cover; display:block; }
      #jv-splash .jv-title { color:#f5c76a; font:600 14px system-ui,-apple-system,sans-serif;
        letter-spacing:.45em; padding-left:.45em; animation:jv-fade 1.6s ease-in-out infinite alternate; }
      #jv-splash .jv-bar { width:120px; height:2px; background:rgba(255,255,255,.15); overflow:hidden; border-radius:2px; }
      #jv-splash .jv-bar span { display:block; width:40%; height:100%; background:#f5c76a;
        animation:jv-slide 1.1s ease-in-out infinite; }
      @keyframes jv-pulse {
        from { box-shadow:0 0 18px 2px rgba(255,200,80,.30); transform:scale(1); }
        to   { box-shadow:0 0 55px 12px rgba(255,200,80,.85); transform:scale(1.05); }
      }
      @keyframes jv-fade { from { opacity:.55; } to { opacity:1; } }
      @keyframes jv-slide { from { transform:translateX(-100%); } to { transform:translateX(300%); } }
      @media (prefers-reduced-motion: reduce) {
        #jv-splash .jv-card, #jv-splash .jv-title, #jv-splash .jv-bar span { animation:none; }
      }`;
    document.head.appendChild(css);

    const box = document.createElement('div');
    box.id = 'jv-splash';
    box.innerHTML = '<div class="jv-card"><img src="' + HELMET_IMG + '" alt=""></div>' +
      '<div class="jv-title">J.A.R.V.I.S</div><div class="jv-bar"><span></span></div>';
    document.body.appendChild(box);

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      box.classList.add('jv-out');
      setTimeout(() => box.remove(), 700);
    };
    box.addEventListener('click', close);
    setTimeout(close, SPLASH_MS);
  }
  splash();

  // ---------- Action row under each Jarvis reply ----------
  const ICONS = {
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    up: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
    down: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
    speak: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
    more: '<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>',
    branch: '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'
  };
  const svg = (name, size) => '<svg width="' + (size || 20) + '" height="' + (size || 20) +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';

  const actionCss = document.createElement('style');
  actionCss.textContent = `
    .jv-actions { display:flex; align-items:center; gap:4px; margin-top:10px; }
    .jv-actions button { background:none; border:0; padding:8px; border-radius:999px; cursor:pointer;
      color:#6b7280; display:inline-flex; line-height:0; }
    .dark .jv-actions button { color:#9ca3af; }
    .jv-actions button:hover { background:rgba(128,128,128,.18); }
    .jv-actions button.jv-on { color:#2563eb; }
    .dark .jv-actions button.jv-on { color:#60a5fa; }
    .jv-actions button.jv-on svg { fill:currentColor; fill-opacity:.2; }
    .jv-menu { position:fixed; z-index:10002; min-width:220px; background:#fff; color:#1f1f1f;
      border:1px solid rgba(0,0,0,.1); border-radius:14px; box-shadow:0 8px 30px rgba(0,0,0,.18); padding:6px;
      font:14px system-ui,-apple-system,sans-serif; }
    .dark .jv-menu { background:#1e1f20; color:#e3e3e3; border-color:rgba(255,255,255,.1); }
    .jv-menu button { display:flex; align-items:center; gap:10px; width:100%; background:none; border:0;
      color:inherit; text-align:left; padding:11px 12px; border-radius:10px; cursor:pointer; font:inherit; }
    .jv-menu button:hover { background:rgba(128,128,128,.18); }
    .jv-toast { position:fixed; left:50%; bottom:110px; transform:translateX(-50%); z-index:10003;
      background:#1f1f1f; color:#fff; padding:9px 16px; border-radius:999px; font:13px system-ui,sans-serif;
      box-shadow:0 4px 16px rgba(0,0,0,.3); }`;
  document.head.appendChild(actionCss);

  let toastTimer = null;
  function toast(msg) {
    const old = document.querySelector('.jv-toast');
    if (old) old.remove();
    const t = document.createElement('div');
    t.className = 'jv-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 1800);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  const hash = str => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const fullText = body => { const c = body.cloneNode(true); c.querySelectorAll('.think-block').forEach(e => e.remove()); return (c.innerText || c.textContent || '').trim(); };
  const spokenText = body => { const c = body.cloneNode(true); c.querySelectorAll('.think-block, pre').forEach(e => e.remove()); return (c.textContent || '').trim(); };

  function closeMenu() { const m = document.querySelector('.jv-menu'); if (m) m.remove(); }

  function branchFrom(wrapper, list) {
    try {
      const chats = JSON.parse(localStorage.getItem('jarvis_chats_v1') || '[]');
      const activeId = localStorage.getItem('jarvis_active_chat_id');
      const chat = chats.find(c => c.id === activeId);
      const idx = Array.from(list.children).filter(c => !c.classList.contains('jv-gen')).indexOf(wrapper);
      if (!chat || idx < 0 || !chat.messages || !chat.messages[idx]) throw new Error('no chat');
      const title = 'Branch: ' + (chat.title || 'Chat');
      const copy = {
        id: 'chat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
        title: title.length > 40 ? title.slice(0, 40) + '...' : title,
        systemPrompt: chat.systemPrompt || '',
        messages: chat.messages.slice(0, idx + 1).map(m => ({ role: m.role, content: m.content })),
        updatedAt: Date.now()
      };
      chats.unshift(copy);
      localStorage.setItem('jarvis_chats_v1', JSON.stringify(chats));
      localStorage.setItem('jarvis_active_chat_id', copy.id);
      try { sessionStorage.setItem('jv_skip_splash', '1'); } catch (e) {}
      location.reload();
    } catch (e) {
      toast('Could not branch this chat');
    }
  }

  function questionFor(wrapper, fallback) {
    let p = wrapper.previousElementSibling;
    while (p) {
      if (!p.querySelector('.markdown-body')) { const t = (p.textContent || '').trim(); if (t) return t; }
      p = p.previousElementSibling;
    }
    return fallback;
  }

  function openMenu(btn, wrapper, body, list) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'jv-menu';
    m.innerHTML = '<button type="button" data-a="branch">' + svg('branch', 18) + '<span>Branch in new chat</span></button>' +
      '<button type="button" data-a="search">' + svg('search', 18) + '<span>Search the web</span></button>';
    document.body.appendChild(m);
    const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    let top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    let left = Math.min(r.right - mw, window.innerWidth - mw - 8);
    m.style.top = top + 'px';
    m.style.left = Math.max(8, left) + 'px';
    m.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      closeMenu();
      if (b.dataset.a === 'branch') branchFrom(wrapper, list);
      else {
        const q = questionFor(wrapper, fullText(body)).replace(/\s+/g, ' ').slice(0, 200);
        window.open('https://www.google.com/search?q=' + encodeURIComponent(q), '_blank', 'noopener');
      }
    });
    setTimeout(() => {
      const off = e => { if (!m.contains(e.target)) { closeMenu(); document.removeEventListener('click', off, true); } };
      document.addEventListener('click', off, true);
    }, 0);
  }

  function buildActions(wrapper, body, list) {
    const row = document.createElement('div');
    row.className = 'jv-actions';
    const key = 'jv_fb_' + hash(fullText(body));
    const mk = (name, label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = svg(name);
      b.addEventListener('click', e => { e.stopPropagation(); fn(b); });
      row.appendChild(b);
      return b;
    };

    mk('copy', 'Copy', async b => {
      const ok = await copyText(fullText(body));
      b.innerHTML = svg(ok ? 'check' : 'copy');
      toast(ok ? 'Copied' : 'Could not copy');
      setTimeout(() => { b.innerHTML = svg('copy'); }, 1500);
    });

    const up = mk('up', 'Good response', () => setFb(up.dataset.v === '1' ? '' : 'up'));
    const down = mk('down', 'Bad response', () => setFb(down.dataset.v === '1' ? '' : 'down'));
    function setFb(v) {
      store.set(key, v);
      up.classList.toggle('jv-on', v === 'up'); up.dataset.v = v === 'up' ? '1' : '';
      down.classList.toggle('jv-on', v === 'down'); down.dataset.v = v === 'down' ? '1' : '';
      if (v) toast(v === 'up' ? 'Thanks for the feedback' : 'Feedback noted');
    }
    const saved = store.get(key);
    up.classList.toggle('jv-on', saved === 'up'); up.dataset.v = saved === 'up' ? '1' : '';
    down.classList.toggle('jv-on', saved === 'down'); down.dataset.v = saved === 'down' ? '1' : '';

    mk('share', 'Share', async () => {
      const text = fullText(body);
      if (navigator.share) {
        try { await navigator.share({ title: 'Jarvis', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      toast((await copyText(text)) ? 'Copied to share' : 'Could not share');
    });

    const more = mk('more', 'More', b => openMenu(b, wrapper, body, list));
    return row;
  }

  let actionsQueued = false;
  function addActions(list) {
    if (actionsQueued) return;
    actionsQueued = true;
    requestAnimationFrame(() => {
      actionsQueued = false;
      Array.from(list.children).forEach(wrapper => {
        const body = wrapper.querySelector('.markdown-body');
        if (!body || body.classList.contains('typing-cursor') || body.classList.contains('text-red-600')) return;
        const holder = body.parentElement;
        if (holder.querySelector('.jv-actions') || !body.textContent.trim()) return;
        holder.appendChild(buildActions(wrapper, body, list));
      });
    });
  }

  // ---------- Picture generation (AI Horde) ----------
  const LS_HORDE = 'jarvis_horde_key';
  const LS_GEN = 'jarvis_gen_v1';
  const HORDE = 'https://aihorde.net/api/v2/generate';
  const DEFAULT_HORDE_KEY = '0000000000';
  // Triggers: "draw a cat", "imagine a castle", "/image a dragon", "generate an image of a robot" ...
  const DRAW_RE = /^\s*(?:\/(?:image|draw|imagine)|draw(?: me)?|imagine|paint|(?:generate|create|make)(?: me)?(?: an?)? (?:image|picture|photo)(?: of)?)\b\s*[:,\-]?\s*(\S[\s\S]*)$/i;

  const hordeKey = () => store.get(LS_HORDE).trim() || DEFAULT_HORDE_KEY;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const activeChatId = () => store.get('jarvis_active_chat_id');
  const stateChildren = list => Array.from(list.children).filter(c => !c.classList.contains('jv-gen'));

  let genCache = null;
  function readGen() {
    if (!genCache) { try { genCache = JSON.parse(localStorage.getItem(LS_GEN) || '[]'); } catch (e) { genCache = []; } }
    return genCache;
  }
  function writeGen(arr) {
    arr = arr.slice(-8);
    while (arr.length) {
      try { localStorage.setItem(LS_GEN, JSON.stringify(arr)); break; } catch (e) { arr.shift(); }
    }
    genCache = arr;
  }

  function makeGenEls(id, ask, t) {
    const user = document.createElement('div');
    user.className = 'jv-gen flex justify-end';
    user.dataset.gid = id; user.dataset.t = t;
    const bub = document.createElement('div');
    bub.className = 'max-w-[85%] sm:max-w-[75%] px-4 py-3 rounded-3xl rounded-br-md bg-[#f0f4f9] dark:bg-[#282a2c] text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words';
    bub.textContent = ask;
    user.appendChild(bub);

    const bot = document.createElement('div');
    bot.className = 'jv-gen flex items-start gap-3 sm:gap-4 justify-start';
    bot.dataset.gid = id; bot.dataset.t = t;
    const av = document.createElement('div');
    av.className = 'w-7 h-7 rounded-full bg-gradient-to-tr from-blue-500 via-indigo-500 to-purple-500 text-white flex items-center justify-center shrink-0 mt-0.5';
    const wrap = document.createElement('div');
    wrap.className = 'flex-1 min-w-0';
    const head = document.createElement('div');
    head.className = 'text-xs font-medium text-gray-500 dark:text-gray-400 mb-1';
    head.textContent = 'Jarvis';
    const body = document.createElement('div');
    body.className = 'jv-imgbody text-[#1f1f1f] dark:text-[#e3e3e3] text-[15px] leading-relaxed';
    wrap.appendChild(head); wrap.appendChild(body);
    bot.appendChild(av); bot.appendChild(wrap);
    return { user, bot, body };
  }

  function showImage(body, rec) {
    body.innerHTML = '';
    const intro = document.createElement('div');
    intro.textContent = 'Here is your picture, sir.';
    intro.style.marginBottom = '8px';
    const img = document.createElement('img');
    img.src = rec.src;
    img.alt = rec.prompt;
    img.style.cssText = 'max-width:100%;width:340px;border-radius:14px;display:block';
    const cap = document.createElement('div');
    cap.textContent = rec.prompt;
    cap.style.cssText = 'font-size:12px;opacity:.65;margin:6px 0';
    const dl = document.createElement('a');
    dl.textContent = 'Save image';
    dl.href = rec.src;
    dl.download = 'jarvis-image.webp';
    dl.target = '_blank';
    dl.rel = 'noopener';
    dl.style.cssText = 'font-size:13px;text-decoration:underline;color:#2563eb';
    body.appendChild(intro); body.appendChild(img); body.appendChild(cap); body.appendChild(dl);
  }

  // Put the picture blocks after the Nth real chat message so they survive the app redrawing the chat
  function placeGen(list, els, after) {
    const real = stateChildren(list);
    const ref = after > 0 ? real[Math.min(after, real.length) - 1] : null;
    let next = ref ? ref.nextElementSibling : list.firstElementChild;
    while (next && next.classList.contains('jv-gen')) next = next.nextElementSibling;
    els.forEach(el => list.insertBefore(el, next));
  }

  function revealList() {
    const list = document.getElementById('messages-list');
    if (list) list.classList.remove('hidden');
    const es = document.getElementById('empty-state');
    if (es) es.classList.add('hidden');
  }

  function restoreGen() {
    const list = document.getElementById('messages-list');
    if (!list) return;
    const chat = activeChatId();
    const recs = readGen().filter(r => r.chat === chat);
    if (!recs.length) return;
    let added = false;
    recs.slice().sort((a, b) => a.t - b.t).forEach(rec => {
      if (list.querySelector('[data-gid="' + rec.id + '"]')) return;
      const els = makeGenEls(rec.id, rec.ask, rec.t);
      showImage(els.body, rec);
      placeGen(list, [els.user, els.bot], rec.after);
      added = true;
    });
    if (added) { revealList(); applyHelmet(); }
  }

  async function drawImage(ask, prompt) {
    const list = document.getElementById('messages-list');
    const id = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const t = Date.now();
    const after = stateChildren(list).length;
    const els = makeGenEls(id, ask, t);
    placeGen(list, [els.user, els.bot], after);
    revealList();
    applyHelmet();
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    const say = m => { els.body.textContent = m; };
    say('🎨 Sending your request to AI Horde...');
    const rec = { id, t, chat: activeChatId(), after, ask, prompt, src: '' };

    try {
      const headers = { 'Content-Type': 'application/json', 'apikey': hordeKey(), 'Client-Agent': 'Jarvis:1.0:github' };
      const res = await fetch(HORDE + '/async', {
        method: 'POST', headers,
        body: JSON.stringify({
          prompt,
          params: { width: 512, height: 512, steps: 25, cfg_scale: 7, n: 1 },
          nsfw: false, censor_nsfw: true, r2: true
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) throw new Error(data.message || ('HTTP ' + res.status));

      const t0 = Date.now();
      while (Date.now() - t0 < 6 * 60 * 1000) {
        await sleep(2500);
        const c = await (await fetch(HORDE + '/check/' + data.id)).json();
        if (c.faulted) throw new Error('The horde could not make this picture. Please try again.');
        if (c.done) break;
        say('🎨 Drawing... ' + (c.processing ? 'being made now' : (c.queue_position != null ? 'queue position ' + c.queue_position : 'waiting')) +
          (c.wait_time ? ' · about ' + c.wait_time + 's' : ''));
      }
      const st = await (await fetch(HORDE + '/status/' + data.id)).json();
      const g = st.generations && st.generations[0];
      if (!g || !g.img) throw new Error('Timed out waiting for the horde. Please try again later.');
      if (g.censored) throw new Error('The safety filter blocked this prompt.');

      let src = g.img;
      if (!/^(data:|https?:)/.test(src)) src = 'data:image/webp;base64,' + src;
      rec.src = src;
      showImage(els.body, rec);

      // Try to keep a permanent copy (the horde's links expire after a while)
      try {
        const blob = await (await fetch(src)).blob();
        rec.src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
      } catch (e) {}
      writeGen(readGen().concat([rec]));
    } catch (err) {
      const msg = (err && err.message) || 'Something went wrong.';
      els.body.textContent = 'Sorry, sir. ' + msg;
      els.body.style.color = '#dc2626';
      toast('Picture failed');
    }
  }

  function injectHordeSetting() {
    const form = document.getElementById('settings-form');
    if (!form || document.getElementById('jv-horde-key')) return;
    const box = document.createElement('div');
    box.innerHTML =
      '<label for="jv-horde-key" class="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1.5">AI Horde API Key (picture generation)</label>' +
      '<input id="jv-horde-key" type="text" autocomplete="off" placeholder="0000000000" ' +
      'class="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f4f9] dark:bg-[#131314] border border-gray-200 dark:border-gray-700 text-sm outline-none focus:border-blue-500" />' +
      '<p class="text-[11px] text-gray-400 mt-1">Free key: 0000000000. In the chat, type e.g. "draw a red sports car".</p>';
    const last = form.lastElementChild;
    form.insertBefore(box, last);
    const inp = box.querySelector('#jv-horde-key');
    inp.value = store.get(LS_HORDE) || DEFAULT_HORDE_KEY;
    inp.addEventListener('input', () => store.set(LS_HORDE, inp.value.trim()));
  }

  // ---------- Wire everything up ----------
  function init() {
    const $ = id => document.getElementById(id);
    const form = $('chat-form'), input = $('message-input');
    const send = $('send-btn'), stopIcon = $('stop-icon'), list = $('messages-list');
    if (!form || !input || !send || !stopIcon || !list) return;

    applyHelmet();
    new MutationObserver(applyHelmet).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(() => { restoreGen(); addActions(list); }).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    addActions(list);
    restoreGen();
    injectHordeSetting();

    // "draw ..." messages go to the picture maker instead of the chat model
    const tryDraw = () => {
      const txt = input.value.trim();
      const m = DRAW_RE.exec(txt);
      if (!m) return false;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      drawImage(txt, m[1].trim());
      return true;
    };
    form.addEventListener('submit', e => { if (tryDraw()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && tryDraw()) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let listening = false, fromMic = false, speakReply = ALWAYS_SPEAK, busy = false;
    const generating = () => !stopIcon.classList.contains('hidden');

    const keyBtn = document.createElement('button');
    keyBtn.type = 'button';
    keyBtn.textContent = '🔑';
    keyBtn.title = 'ElevenLabs voice key';
    keyBtn.setAttribute('aria-label', 'ElevenLabs voice key');
    keyBtn.style.cssText = 'padding:6px;font-size:18px;flex-shrink:0;cursor:pointer';
    keyBtn.onclick = openKeyDialog;
    form.insertBefore(keyBtn, send);

    if (SR) {
      const mic = document.createElement('button');
      mic.type = 'button';
      mic.textContent = '🎤';
      mic.title = 'Voice input (hold to change ElevenLabs key/voice)';
      mic.setAttribute('aria-label', 'Voice input');
      mic.style.cssText = 'padding:6px;font-size:18px;flex-shrink:0;cursor:pointer';
      form.insertBefore(mic, send);

      const rec = new SR();
      rec.lang = LANG_IN;
      mic.onclick = () => {
        unlockAudio();
        stopSpeaking();
        if (listening) return rec.stop();
        if (generating()) return;
        rec.start();
      };
      mic.addEventListener('contextmenu', e => { e.preventDefault(); askForKey(true); }); // long-press
      rec.onstart = () => { listening = true; mic.textContent = '🔴'; };
      rec.onend = () => { listening = false; mic.textContent = '🎤'; };
      rec.onresult = e => {
        input.value = e.results[0][0].transcript;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fromMic = true;
        form.requestSubmit();
        fromMic = false;
      };
    }

    form.addEventListener('submit', () => {
      unlockAudio();
      stopSpeaking();
      speakReply = ALWAYS_SPEAK || fromMic;
    }, true);

    // When the reply finishes streaming, speak it (the text stays on screen)
    new MutationObserver(() => {
      if (generating()) { busy = true; return; }
      if (!busy) return;
      busy = false;
      if (!speakReply) return;
      const replies = list.querySelectorAll('.markdown-body');
      if (!replies.length) return;
      const copy = replies[replies.length - 1].cloneNode(true);
      copy.querySelectorAll('.think-block, pre').forEach(el => el.remove());
      speak(copy.textContent);
    }).observe(stopIcon, { attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
