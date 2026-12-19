// Jarvis add-on: voice typing, voice chat, ElevenLabs voice (falls back to browser voice), pictures, web search, camera, helmet avatar
(() => {
  // If something in this file ever breaks, show a small red message instead of failing silently
  window.addEventListener('error', e => {
    try {
      if (!e.filename || !/script\.js/.test(e.filename)) return;
      const b = document.createElement('div');
      b.textContent = 'Jarvis add-on error: ' + e.message + ' (line ' + e.lineno + ')';
      b.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:10050;background:#b91c1c;color:#fff;padding:10px 12px;border-radius:12px;font:13px system-ui,sans-serif';
      b.onclick = () => b.remove();
      document.body.appendChild(b);
      setTimeout(() => b.remove(), 12000);
    } catch (x) {}
  });

  const HELMET_IMG = 'helmet.jpg';   // your helmet picture, same folder as index.html
  const ALWAYS_SPEAK = true;         // true = speak every reply, false = only when you used the mic
  const LANG_IN = 'en-IN';           // default language you speak (change it in the voice-chat settings)
  const listenLang = () => store.get(LS_LANG) || LANG_IN;

  // ---------- ElevenLabs settings ----------
  // George (warm British). Other voices: open ElevenLabs > My Voices > ⋮ > "Copy voice ID"
  const DEFAULT_VOICE = 'JBFqnCBsd6RMkjVDRZzb';
  const EL_MODEL = 'eleven_flash_v2_5'; // fast and cheap. Use 'eleven_multilingual_v2' for best quality
  const MAX_CHARS = 1200;               // longer replies are cut to save your free credits
  const LS_KEY = 'jarvis_eleven_key';   // your API key is stored only in YOUR browser, never in this file
  const LS_VOICE = 'jarvis_eleven_voice';
  const LS_LANG = 'jarvis_listen_lang';

  const store = {
    get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // ---------- Shared keys: filled in for every visitor from keys.json ----------
  const SHARED_KEYS = { chat: 'jarvis_openrouter_api_key', model: 'jarvis_openrouter_model', search: 'jarvis_searchapi_key', horde: 'jarvis_horde_key' };
  let SHARED = {};
  let LIM = { chat: 80, voiceChars: 8000, search: 15 };   // per browser, per day, only while the shared keys are used (0 = no limit)

  // Fill a saved value only when it is empty or still the one we filled earlier (never overwrite a visitor's own key)
  function applyOne(lsKey, val) {
    if (!val) return false;
    const prevKey = 'jv_shared_prev_' + lsKey, prev = store.get(prevKey), cur = store.get(lsKey);
    if (cur && cur !== prev) return false;
    store.set(prevKey, val);
    if (cur === val) return false;
    store.set(lsKey, val);
    return true;
  }
  const usingShared = (lsKey, val) => !!val && store.get(lsKey) === val;
  function bumpUse(kind, n) {
    try {
      const k = 'jv_use_' + new Date().toISOString().slice(0, 10);
      Object.keys(localStorage).forEach(x => { if (x.indexOf('jv_use_') === 0 && x !== k) localStorage.removeItem(x); });
      const u = JSON.parse(store.get(k) || '{}');
      u[kind] = (u[kind] || 0) + n;
      store.set(k, JSON.stringify(u));
      return u[kind];
    } catch (e) { return 0; }
  }
  function refreshApiFields() {
    [['jv-el-key', LS_KEY, ''], ['jv-el-voice', LS_VOICE, DEFAULT_VOICE], ['jv-search-key', SHARED_KEYS.search, ''], ['jv-horde-key', SHARED_KEYS.horde, '0000000000']].forEach(([id, k, def]) => {
      const el = document.getElementById(id);
      if (el) el.value = store.get(k) || def;
    });
  }
  (async () => {
    try {
      const res = await fetch('keys.json', { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();
      SHARED = {
        openrouter: cfg.openrouter || '', model: cfg.model || '', eleven: cfg.eleven || '',
        elevenVoice: cfg.elevenVoice || '', searchapi: cfg.searchapi || '', horde: cfg.horde || ''
      };
      if (cfg.limits && typeof cfg.limits === 'object') LIM = Object.assign(LIM, cfg.limits);
      let reload = false;
      // OpenRouter keys start with sk-or-. Anything else (a Google key pasted by mistake, ...) would only give visitors an error.
      if (SHARED.openrouter && !/^sk-or-/.test(SHARED.openrouter)) {
        console.warn('keys.json: "openrouter" does not look like an OpenRouter key (it should start with sk-or-). Ignoring it.');
        SHARED.openrouter = '';
      }
      if (!SHARED.openrouter) {
        const pk = 'jv_shared_prev_' + SHARED_KEYS.chat, prevKey = store.get(pk);
        if (prevKey && store.get(SHARED_KEYS.chat) === prevKey) {   // remove a bad key we filled in earlier
          try { localStorage.removeItem(SHARED_KEYS.chat); localStorage.removeItem(pk); } catch (e) {}
          reload = true;
        }
      }
      if (applyOne(SHARED_KEYS.chat, SHARED.openrouter)) reload = true;
      if (applyOne(SHARED_KEYS.model, SHARED.model)) reload = true;
      applyOne(LS_KEY, SHARED.eleven);
      applyOne(LS_VOICE, SHARED.elevenVoice);
      applyOne(SHARED_KEYS.search, SHARED.searchapi);
      applyOne(SHARED_KEYS.horde, SHARED.horde);
      refreshApiFields();
      // The chat app reads its own key only when the page starts, so reload once when it changed
      if (reload) {
        try {
          const tag = SHARED.openrouter + '|' + SHARED.model;
          if (sessionStorage.getItem('jv_shared_reload') !== tag) {
            sessionStorage.setItem('jv_shared_reload', tag);
            sessionStorage.setItem('jv_skip_splash', '1');
            sessionStorage.setItem('jv_keep_chat', '1');
            location.reload();
          }
        } catch (e) {}
      }
    } catch (e) { console.warn('keys.json not loaded:', e); }
  })();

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
  let talkTimer = null, isTalking = false, onTalkChange = null, voiceSend = false;
  function setTalking(on) {
    const changed = isTalking !== on;
    isTalking = on;
    if (changed && onTalkChange) { try { onTalkChange(on); } catch (e) {} }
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

  // Make text nice to listen to: no links, emojis, logos or markdown symbols
  function cleanForSpeech(text) {
    return String(text || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')                 // images
      .replace(/\[([^\]]*)\]\((?:[^)]*)\)/g, '$1')            // [text](link) -> text
      .replace(/<https?:\/\/[^>\s]+>/gi, ' ')                 // <https://...>
      .replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>)\]]+/gi, ' ') // bare links
      .replace(/`+/g, '')                                     // inline code marks
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')                     // headings
      .replace(/^\s*>+\s?/gm, '')                             // quotes
      .replace(/^\s*[-*+•▪◦‣]\s+/gm, '')                      // bullet markers
      .replace(/^\s*([-*_=]\s*){3,}$/gm, ' ')                 // divider lines
      .replace(/[-=]+>|<[-=]+/g, ' ')                         // ascii arrows
      .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D\u20E3]/gu, ' ') // emojis, logos, flags
      .replace(/[\u2190-\u21FF\u2300-\u23FF\u2500-\u27BF\u2900-\u2BFF\u2022\u2023\u25CF\u25CB\u2605\u2606™®©]/g, ' ') // arrows, boxes, shapes, dingbats
      .replace(/[*_~^|\\<>{}\[\]]/g, ' ')                     // leftover markdown symbols
      .replace(/([^.!?:;,\s])[ \t]*\n+/g, '$1. ')               // new line = small pause
      .replace(/\(\s*\)/g, ' ')
      .replace(/\s+([.,!?;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  let warned = false, limitWarned = false;
  async function speak(text) {
    text = trimText(cleanForSpeech(text));
    if (!text) return;
    const key = store.get(LS_KEY);
    if (!key) return browserSpeak(text);
    if (usingShared(LS_KEY, SHARED.eleven) && LIM.voiceChars && bumpUse('voice', text.length) > LIM.voiceChars) {
      if (!limitWarned) { limitWarned = true; toast('Shared voice limit reached for today. Using the basic voice. Add your own ElevenLabs key in Settings for more.', 5000); }
      return browserSpeak(text);
    }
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
    if (/[?&]voice=/.test(location.search)) return;   // opened from the voice shortcut: go straight in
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
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
    micoff: '<line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" x2="12" y1="19" y2="22"/>',
    wave: '<line x1="4" x2="4" y1="10" y2="14"/><line x1="8" x2="8" y1="6" y2="18"/><line x1="12" x2="12" y1="3" y2="21"/><line x1="16" x2="16" y1="7" y2="17"/><line x1="20" x2="20" y1="10" y2="14"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    menu: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="14" y1="15" y2="15"/>',
    doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><line x1="8" x2="16" y1="13" y2="13"/><line x1="8" x2="16" y1="17" y2="17"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    plus: '<line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>'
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
  function toast(msg, ms) {
    const old = document.querySelector('.jv-toast');
    if (old) old.remove();
    const t = document.createElement('div');
    t.className = 'jv-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), ms || 1800);
  }
  function hideToast() { const old = document.querySelector('.jv-toast'); if (old) old.remove(); }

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
  const fullText = body => { const c = body.cloneNode(true); c.querySelectorAll('.think-block, .jv-chead').forEach(e => e.remove()); return (c.innerText || c.textContent || '').trim(); };
  const spokenText = body => { const c = body.cloneNode(true); c.querySelectorAll('.think-block, .jv-card, pre').forEach(e => e.remove()); return (c.textContent || '').trim(); };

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
      try { sessionStorage.setItem('jv_skip_splash', '1'); sessionStorage.setItem('jv_keep_chat', '1'); } catch (e) {}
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
      '<button type="button" data-a="note">' + svg('doc', 18) + '<span>Save to Notes</span></button>' +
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
      else if (b.dataset.a === 'note') saveReplyToNotes(wrapper, list);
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
        decorateCode(body);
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

  // ---------- Web search (SearchApi.io, Google results) ----------
  const LS_SKEY = 'jarvis_searchapi_key';
  const SEARCH_RE = /^\s*(?:\/search|web search|search(?: the web| online)?(?: for)?|google|look up)\b\s*[:,\-]?\s*(\S[\s\S]*)$/i;
  let pendingSearch = '';
  let searching = false;

  // To use a different search service later, only this function has to change.
  async function searchWeb(q) {
    const key = store.get(LS_SKEY).trim();
    if (!key) throw new Error('Add your SearchApi.io key in Settings first.');
    if (usingShared(LS_SKEY, SHARED.searchapi) && LIM.search && bumpUse('search', 1) > LIM.search) throw new Error('Daily search limit reached for the shared key. Add your own SearchApi key in Settings.');
    const url = 'https://www.searchapi.io/api/v1/search?engine=google&num=5&q=' + encodeURIComponent(q) +
      '&api_key=' + encodeURIComponent(key);
    let res;
    try { res = await fetch(url); } catch (e) { throw new Error('Could not reach SearchApi (check your internet, or the browser blocked the request).'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const m = data.error || data.message;
      throw new Error((typeof m === 'string' ? m : m && m.message) || ('HTTP ' + res.status));
    }
    return (data.organic_results || []).slice(0, 5).map(i => ({ title: i.title, url: i.link, snippet: i.snippet }));
  }

  function formatResults(q, results) {
    if (!results.length) return '[Web search for "' + q + '" returned no results. Say so, then answer from your own knowledge.]';
    return '[Live web search results for "' + q + '". Use them to answer the question above and mention the source names or links briefly.]\n' +
      results.map((r, i) => (i + 1) + '. ' + r.title + ' - ' + (r.snippet || '').replace(/\s+/g, ' ') + ' (' + r.url + ')').join('\n');
  }

  // Adds the search results to the message the chat model receives (the chat itself only shows what you typed)
  const FORMAT_HINT = '\n\nFormatting rule: only when the user asks for a ready-to-copy prompt, document or code, put that part inside a fenced code block (```text for prompts, ```markdown for documents with headings, or the right language for code). Keep every other answer as normal text.';
  const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (nativeFetch) window.fetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/openrouter\.ai\/api\/v1\/chat\/completions/.test(url) && init && typeof init.body === 'string') {
        if (usingShared(SHARED_KEYS.chat, SHARED.openrouter) && LIM.chat && bumpUse('chat', 1) > LIM.chat) {
          return Promise.resolve(new Response(JSON.stringify({ error: { message: 'Daily limit reached for the shared Jarvis key. Add your own OpenRouter key in Settings to keep chatting.' } }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }));
        }
        const body = JSON.parse(init.body);
        if (Array.isArray(body.messages)) {
          const sys = body.messages.find(m => m.role === 'system');
          if (sys && typeof sys.content === 'string') sys.content += FORMAT_HINT;
          else body.messages.unshift({ role: 'system', content: FORMAT_HINT.trim() });
          if (pendingSearch) {
            for (let i = body.messages.length - 1; i >= 0; i--) {
              if (body.messages[i].role === 'user') { body.messages[i].content += '\n\n' + pendingSearch; break; }
            }
            pendingSearch = '';
          }
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      }
    } catch (e) {}
    return nativeFetch(input, init);
  };

  // ---------- Settings: every API key lives in the Settings window ----------
  function injectApiSettings() {
    const form = document.getElementById('settings-form');
    if (!form || document.getElementById('jv-api-box')) return;
    const cls = 'w-full px-3.5 py-2.5 rounded-xl bg-[#f0f4f9] dark:bg-[#131314] border border-gray-200 dark:border-gray-700 text-sm outline-none focus:border-blue-500';
    const lab = 'block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1.5';
    const hint = 'text-[11px] text-gray-400 mt-1';
    const box = document.createElement('div');
    box.id = 'jv-api-box';
    box.className = 'space-y-4';
    box.innerHTML =
      '<div><div class="pt-1 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Jarvis app</div>' +
      '<button type="button" id="jv-install" style="display:none;margin-top:8px" class="px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white cursor-pointer">Install Jarvis on this phone</button>' +
      '<p class="text-[11px] text-gray-400 mt-1">Or use Chrome menu, Install app. Then press and hold the Jarvis icon for Chat with Jarvis.</p></div>' +
      '<div class="pt-1 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Voice, search and pictures</div>' +
      '<p class="text-[11px] text-gray-400">These may be filled in for you by the site owner. Type your own key to replace them.</p>' +
      '<div><label for="jv-el-key" class="' + lab + '">ElevenLabs API Key (Jarvis voice)</label>' +
      '<input id="jv-el-key" type="password" autocomplete="off" placeholder="sk_..." class="' + cls + '" />' +
      '<p class="' + hint + '">Leave empty to use the basic browser voice.</p></div>' +
      '<div><label for="jv-el-voice" class="' + lab + '">ElevenLabs Voice ID</label>' +
      '<input id="jv-el-voice" type="text" autocomplete="off" class="' + cls + '" />' +
      '<p class="' + hint + '">Default is George. Copy another from ElevenLabs: My Voices, tap the three dots, Copy voice ID.</p></div>' +
      '<div><label for="jv-search-key" class="' + lab + '">SearchApi.io API Key (web search)</label>' +
      '<input id="jv-search-key" type="password" autocomplete="off" placeholder="Your SearchApi key" class="' + cls + '" />' +
      '<p class="' + hint + '">In the chat, type e.g. "search latest cricket score".</p></div>' +
      '<div><label for="jv-horde-key" class="' + lab + '">AI Horde API Key (picture generation)</label>' +
      '<input id="jv-horde-key" type="text" autocomplete="off" placeholder="0000000000" class="' + cls + '" />' +
      '<p class="' + hint + '">Free key: 0000000000. In the chat, type e.g. "draw a red sports car".</p></div>';
    form.insertBefore(box, form.lastElementChild);
    box.querySelector('#jv-install').addEventListener('click', async () => {
      if (!installEvt) return;
      installEvt.prompt();
      try { await installEvt.userChoice; } catch (e) {}
      installEvt = null; refreshInstall();
    });
    refreshInstall();
    [['jv-el-key', LS_KEY, ''], ['jv-el-voice', LS_VOICE, DEFAULT_VOICE], ['jv-search-key', LS_SKEY, ''], ['jv-horde-key', LS_HORDE, DEFAULT_HORDE_KEY]].forEach(([id, k, def]) => {
      const el = box.querySelector('#' + id);
      el.value = store.get(k) || def;
      el.addEventListener('input', () => store.set(k, el.value.trim()));
    });
  }

  // ---------- Camera: recognise the owner (all on this device) ----------
  const LS_FACE = 'jarvis_face_v1';
  const FACE_CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15';
  const MATCH_DIST = 0.5;    // lower = stricter
  const FACE_TICK = 700;     // ms between camera checks
  const ENROLL_SAMPLES = 5;
  let faceReady = null, camState = null;

  const faceDist = (a, b) => { let t = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; t += d * d; } return Math.sqrt(t); };
  const averageVec = list => list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0) / list.length);
  const savedFace = () => { try { const f = JSON.parse(store.get(LS_FACE) || 'null'); return f && f.d && f.d.length === 128 ? f : null; } catch (e) { return null; } };

  function loadFaceApi() {
    if (faceReady) return faceReady;
    faceReady = (async () => {
      if (!window.faceapi) {
        await new Promise((ok, no) => {
          const sc = document.createElement('script');
          sc.src = FACE_CDN + '/dist/face-api.js';
          sc.onload = ok;
          sc.onerror = () => no(new Error('Could not load the face library.'));
          document.head.appendChild(sc);
        });
      }
      const url = FACE_CDN + '/model';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(url),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(url),
        faceapi.nets.faceRecognitionNet.loadFromUri(url)
      ]);
    })().catch(e => { faceReady = null; throw e; });
    return faceReady;
  }

  function closeCamera() {
    if (!camState) return;
    clearInterval(camState.timer);
    try { camState.stream && camState.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    camState.panel.remove();
    camState = null;
  }

  async function openCamera() {
    if (camState) { closeCamera(); return; }
    const panel = document.createElement('div');
    panel.id = 'jv-cam';
    panel.style.cssText = 'position:fixed;right:12px;bottom:130px;width:170px;background:#111;color:#fff;border-radius:16px;' +
      'padding:8px;z-index:9000;box-shadow:0 8px 30px rgba(0,0,0,.4);font:12px system-ui,sans-serif';
    panel.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>Camera</b>' +
      '<button type="button" data-a="close" style="background:none;border:0;color:#fff;font-size:16px;cursor:pointer">✕</button></div>' +
      '<video playsinline muted autoplay style="width:100%;border-radius:12px;background:#000;transform:scaleX(-1)"></video>' +
      '<div data-s style="margin:6px 0;min-height:30px"></div><div data-c></div>' +
      '<div style="opacity:.55;font-size:10px;margin-top:6px">Video never leaves your phone. Only a numeric face fingerprint is saved in this browser.</div>';
    document.body.appendChild(panel);
    const video = panel.querySelector('video'), statusEl = panel.querySelector('[data-s]'), ctl = panel.querySelector('[data-c]');
    const st = camState = { panel, stream: null, timer: null, owner: false, hits: 0, misses: 0, unknown: 0, noFace: 0, enroll: null, lastGreet: 0, busy: false };
    const setStatus = m => { statusEl.textContent = m; };
    const btn = 'width:100%;margin-top:4px;padding:7px;border:0;border-radius:10px;font:600 12px system-ui,sans-serif;cursor:pointer;';

    function renderControls() {
      const f = savedFace();
      ctl.innerHTML = f
        ? '<button type="button" data-a="forget" style="' + btn + 'background:#333;color:#fff">Forget my face</button>'
        : '<input data-n placeholder="Your name" maxlength="30" style="width:100%;box-sizing:border-box;padding:7px;border-radius:10px;border:0;margin-bottom:4px">' +
          '<button type="button" data-a="enroll" style="' + btn + 'background:#2563eb;color:#fff">Enroll my face</button>';
    }
    renderControls();
    panel.addEventListener('click', e => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'close') closeCamera();
      if (a.dataset.a === 'forget') { try { localStorage.removeItem(LS_FACE); } catch (er) {} st.owner = false; renderControls(); setStatus('Face forgotten.'); }
      if (a.dataset.a === 'enroll') {
        const nm = (panel.querySelector('[data-n]').value || '').trim() || 'sir';
        st.enroll = { name: nm, samples: [] };
        setStatus('Look at the camera and hold still... 0/' + ENROLL_SAMPLES);
      }
    });

    try {
      setStatus('Starting camera...');
      st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 } }, audio: false });
      if (camState !== st) { st.stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = st.stream;
      await video.play();
      setStatus('Loading face models (about 7 MB the first time)...');
      await loadFaceApi();
    } catch (err) {
      if (camState === st) setStatus((err && err.name === 'NotAllowedError') ? 'Camera blocked. Allow camera for this site.' : ('Camera problem: ' + ((err && err.message) || err)));
      return;
    }
    if (camState !== st) return;
    setStatus(savedFace() ? 'Looking for you...' : 'Type your name and tap Enroll.');

    const welcome = f => {
      const now = Date.now();
      if (now - st.lastGreet < 60000) return;
      st.lastGreet = now;
      toast('Welcome back, ' + f.name + '.', 3000);
      speak('Welcome back, ' + f.name + '.');
    };

    async function tick() {
      if (st.busy || camState !== st || video.readyState < 2) return;
      st.busy = true;
      try {
        const r = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
          .withFaceLandmarks(true).withFaceDescriptor();
        if (camState !== st) return;
        if (!r) {
          if (++st.noFace > 3) { st.owner = false; st.hits = 0; st.unknown = 0; if (!st.enroll) setStatus(savedFace() ? 'Looking for you...' : 'No face found.'); }
          return;
        }
        st.noFace = 0;
        const d = Array.from(r.descriptor);
        if (st.enroll) {
          st.enroll.samples.push(d);
          setStatus('Hold still... ' + st.enroll.samples.length + '/' + ENROLL_SAMPLES);
          if (st.enroll.samples.length >= ENROLL_SAMPLES) {
            const rec = { name: st.enroll.name, d: averageVec(st.enroll.samples) };
            store.set(LS_FACE, JSON.stringify(rec));
            st.enroll = null; st.owner = true; st.hits = 2;
            renderControls();
            setStatus('✅ Saved. Hello, ' + rec.name + '.');
            toast('Face saved for ' + rec.name, 2500);
            st.lastGreet = Date.now();
          }
          return;
        }
        const f = savedFace();
        if (!f) { setStatus('Face seen. Type your name and tap Enroll.'); return; }
        if (faceDist(d, f.d) < MATCH_DIST) {
          st.unknown = 0;
          if (++st.hits >= 2) { if (!st.owner) { st.owner = true; welcome(f); } setStatus('✅ ' + f.name + ' recognised'); }
        } else {
          st.hits = 0;
          if (++st.unknown >= 3) {
            if (st.owner || st.unknown === 3) toast("I don't recognise you.", 2500);
            st.owner = false;
            setStatus("❓ I don't recognise you");
          }
        }
      } catch (e) { /* ignore a bad frame */ } finally { st.busy = false; }
    }
    st.timer = setInterval(tick, FACE_TICK);
  }

  // ---------- Voice chat ("Chat with Jarvis" full screen) ----------
  const callCss = document.createElement('style');
  callCss.textContent = `
    .jv-iconbtn { background:none; border:0; padding:6px; border-radius:999px; color:#1f1f1f; display:inline-flex; cursor:pointer; flex-shrink:0; }
    .dark .jv-iconbtn { color:#e3e3e3; }
    .jv-iconbtn.jv-rec { color:#dc2626; animation:jv-recpulse 1s ease-in-out infinite; }
    @keyframes jv-recpulse { 50% { opacity:.45; } }
    .jv-callbtn { width:36px; height:36px; border-radius:999px; background:#2563eb; color:#fff; border:0; display:inline-flex;
      align-items:center; justify-content:center; flex-shrink:0; cursor:pointer; }
    .jv-callbtn:hover { background:#1d4ed8; }
    #jv-call { position:fixed; inset:0; z-index:9600; display:flex; flex-direction:column; align-items:center;
      background:linear-gradient(#fcfcfc,#f0f0f0); color:#111; font:15px system-ui,-apple-system,sans-serif;
      padding-top:env(safe-area-inset-top); }
    .dark #jv-call { background:linear-gradient(#0f0f10,#18191b); color:#eee; }
    #jv-call .jv-cbtn { width:54px; height:54px; border-radius:50%; border:0; background:#fff; color:#111; cursor:pointer;
      box-shadow:0 1px 8px rgba(0,0,0,.14); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; }
    .dark #jv-call .jv-cbtn { background:#2a2b2d; color:#eee; }
    #jv-call .jv-end { background:#111; color:#fff; }
    .dark #jv-call .jv-end { background:#fff; color:#111; }
    #jv-call .jv-c-menu { position:absolute; top:calc(16px + env(safe-area-inset-top)); left:16px; }
    #jv-call .jv-c-set { position:absolute; top:calc(16px + env(safe-area-inset-top)); right:16px; }
    #jv-call .jv-orbwrap { flex:1; width:100%; display:flex; align-items:center; justify-content:center; }
    #jv-call .jv-orb { width:min(62vw,290px); aspect-ratio:1; border-radius:50%; position:relative; overflow:hidden; cursor:pointer;
      background:linear-gradient(180deg,#3d6be6 0%,#5b84ee 36%,#9db9f7 68%,#bdd0fb 100%);
      box-shadow:0 24px 70px rgba(61,107,230,.28); animation:jv-breathe 4.5s ease-in-out infinite; transition:filter .4s; }
    #jv-call .jv-orb i { position:absolute; left:-25%; width:150%; height:55%; border-radius:50%; filter:blur(14px);
      background:radial-gradient(ellipse at center,rgba(255,255,255,.95) 0%,rgba(255,255,255,.6) 42%,rgba(255,255,255,0) 72%); }
    #jv-call .jv-orb i:nth-child(1) { bottom:-10%; animation:jv-cloud1 7s ease-in-out infinite alternate; }
    #jv-call .jv-orb i:nth-child(2) { bottom:14%; height:34%; opacity:.7; animation:jv-cloud2 9s ease-in-out infinite alternate; }
    #jv-call .jv-orb.think { animation:jv-breathe 1.4s ease-in-out infinite; }
    #jv-call .jv-orb.think i:nth-child(1) { animation-duration:2.2s; }
    #jv-call .jv-orb.think i:nth-child(2) { animation-duration:3s; }
    #jv-call .jv-orb.speak { animation:jv-speak .42s ease-in-out infinite alternate; }
    #jv-call .jv-orb.mute { filter:grayscale(.85) opacity(.7); }
    @keyframes jv-breathe { 0%,100% { transform:scale(1); } 50% { transform:scale(1.035); } }
    @keyframes jv-speak { from { transform:scale(1); } to { transform:scale(1.09); } }
    @keyframes jv-cloud1 { from { transform:translate(-8%,4%) rotate(-8deg); } to { transform:translate(8%,-6%) rotate(6deg); } }
    @keyframes jv-cloud2 { from { transform:translate(10%,3%) rotate(8deg); } to { transform:translate(-10%,-4%) rotate(-5deg); } }
    #jv-call .jv-cap { min-height:56px; max-width:92%; padding:0 14px 10px; text-align:center; color:#6b7280; font-size:15px; line-height:1.4; }
    .dark #jv-call .jv-cap { color:#9ca3af; }
    #jv-call .jv-cbar { display:flex; align-items:center; gap:10px; width:100%; box-sizing:border-box;
      padding:10px 16px calc(16px + env(safe-area-inset-bottom)); }
    #jv-call .jv-cbar input { flex:1; min-width:0; height:54px; border:0; border-radius:27px; padding:0 22px; font:17px system-ui,sans-serif;
      background:#fff; color:#111; box-shadow:0 1px 8px rgba(0,0,0,.14); outline:none; }
    .dark #jv-call .jv-cbar input { background:#2a2b2d; color:#eee; }
    #jv-call .jv-log, #jv-call .jv-pop { position:absolute; left:16px; right:16px; background:#fff; color:#111; border-radius:18px;
      box-shadow:0 8px 30px rgba(0,0,0,.2); padding:14px; box-sizing:border-box; }
    .dark #jv-call .jv-log, .dark #jv-call .jv-pop { background:#232426; color:#eee; }
    #jv-call .jv-log { top:calc(84px + env(safe-area-inset-top)); bottom:150px; overflow:auto; }
    #jv-call .jv-log p { margin:0 0 10px; line-height:1.45; }
    #jv-call .jv-pop { top:calc(84px + env(safe-area-inset-top)); left:auto; width:240px; }
    #jv-call .jv-pop select { width:100%; padding:9px; border-radius:10px; border:1px solid #ccc; font:15px system-ui,sans-serif; margin-top:6px; background:#fff; color:#111; }
    @media (prefers-reduced-motion: reduce) { #jv-call .jv-orb, #jv-call .jv-orb i { animation:none !important; } }`;
  document.head.appendChild(callCss);

  let call = null;

  function endCall() {
    if (!call) return;
    const st = call; call = null;
    st.ended = true;
    clearInterval(st.watch);
    try { st.rec && st.rec.abort(); } catch (e) {}
    onTalkChange = null;
    stopSpeaking();
    st.el.remove();
  }

  function startCall(ctx) {
    if (call) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Voice chat needs Chrome or Edge.', 4000); return; }
    unlockAudio();
    stopSpeaking();

    const el = document.createElement('div');
    el.id = 'jv-call';
    el.innerHTML =
      '<button type="button" class="jv-cbtn jv-c-menu" data-a="log" aria-label="Show conversation">' + svg('menu', 24) + '</button>' +
      '<button type="button" class="jv-cbtn jv-c-set" data-a="pop" aria-label="Voice settings">' + svg('sliders', 24) + '</button>' +
      '<div class="jv-orbwrap"><div class="jv-orb" data-orb aria-label="Jarvis"><i></i><i></i></div></div>' +
      '<div class="jv-cap" data-cap></div>' +
      '<div class="jv-log" data-log hidden></div>' +
      '<div class="jv-pop" data-pop hidden><label style="font-size:13px;font-weight:600">Listening language</label>' +
      '<select data-lang><option value="en-IN">English (India)</option><option value="en-US">English (US)</option>' +
      '<option value="en-GB">English (UK)</option><option value="hi-IN">Hindi</option></select></div>' +
      '<div class="jv-cbar"><input data-text placeholder="Ask Jarvis" autocomplete="off" aria-label="Type to Jarvis" />' +
      '<button type="button" class="jv-cbtn" data-a="mute" aria-label="Mute microphone">' + svg('mic', 24) + '</button>' +
      '<button type="button" class="jv-cbtn jv-end" data-a="end" aria-label="End voice chat">' + svg('close', 26) + '</button></div>';
    document.body.appendChild(el);

    const q = s => el.querySelector(s);
    const orb = q('[data-orb]'), cap = q('[data-cap]'), logEl = q('[data-log]'), pop = q('[data-pop]'),
      textIn = q('[data-text]'), muteBtn = q('[data-a=mute]'), langSel = q('[data-lang]');
    langSel.value = listenLang();
    const st = call = { el, ctx, state: 'idle', muted: false, rec: null, heard: '', interim: '', log: [], ended: false,
      sawGen: false, genEnd: 0, sentAt: 0, logged: true, watch: null };

    const CAPS = { listen: 'Listening...', think: 'Thinking...', speak: '', mute: 'Muted. Tap the mic to talk.', idle: '' };
    function setState(s) {
      st.state = s;
      orb.className = 'jv-orb ' + s;
      cap.textContent = CAPS[s] || '';
    }
    function renderLog() {
      logEl.innerHTML = st.log.length
        ? st.log.map(m => '<p><b>' + (m.who === 'You' ? 'You' : 'Jarvis') + ':</b> ' + m.text.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])) + '</p>').join('')
        : '<p style="opacity:.6">Your conversation will show up here.</p>';
      logEl.scrollTop = logEl.scrollHeight;
    }
    renderLog();

    function stopRec() { const r = st.rec; st.rec = null; if (r) { try { r.onend = null; r.abort(); } catch (e) {} } }

    function startRec() {
      if (st.ended || st.muted || st.rec || isTalking || st.state === 'think') return;
      const rec = new SR();
      rec.lang = listenLang();
      rec.interimResults = true;
      rec.continuous = false;
      st.heard = ''; st.interim = '';
      rec.onstart = () => setState('listen');
      rec.onresult = e => {
        let fin = '', inter = '';
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin += r[0].transcript; else inter += r[0].transcript;
        }
        st.heard = fin; st.interim = inter;
        cap.textContent = (fin || inter) || 'Listening...';
      };
      rec.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          toast('Microphone blocked. Allow it for this site.', 5000);
          endCall();
        }
      };
      rec.onend = () => {
        if (st.rec !== rec) return;
        st.rec = null;
        if (st.ended) return;
        const text = (st.heard || st.interim || '').trim();
        if (text && st.state === 'listen') { sendText(text); return; }
        if (st.state === 'listen' && !st.muted) setTimeout(startRec, 350);
      };
      st.rec = rec;
      try { rec.start(); } catch (e) { st.rec = null; }
    }

    function sendText(text) {
      stopRec();
      setState('think');
      st.log.push({ who: 'You', text }); renderLog();
      st.sawGen = false; st.genEnd = 0; st.sentAt = Date.now(); st.logged = false;
      ctx.input.value = text;
      ctx.input.dispatchEvent(new Event('input', { bubbles: true }));
      voiceSend = true;
      try { ctx.form.requestSubmit(); } finally { voiceSend = false; }
    }

    function resume() {
      if (st.ended) return;
      if (st.muted) { setState('mute'); return; }
      setState('listen');
      setTimeout(startRec, 450);
    }

    // Jarvis started / stopped talking
    onTalkChange = on => {
      if (call !== st) return;
      if (on) { stopRec(); setState('speak'); }
      else if (st.state === 'speak') resume();
    };

    // Keep track of the reply, and never get stuck if nothing gets spoken
    st.watch = setInterval(() => {
      if (call !== st) return;
      const gen = ctx.generating();
      if (gen) { st.sawGen = true; st.genEnd = 0; }
      if (st.state !== 'think') return;
      if (st.sawGen && !gen) {
        if (!st.genEnd) st.genEnd = Date.now();
        if (!st.logged) {
          const bodies = document.querySelectorAll('#messages-list .markdown-body');
          if (bodies.length) { st.log.push({ who: 'Jarvis', text: spokenText(bodies[bodies.length - 1]) || '...' }); renderLog(); }
          st.logged = true;
        }
        if (!isTalking && Date.now() - st.genEnd > 15000) resume();
      } else if (!st.sawGen && !gen && !searching && Date.now() - st.sentAt > 2500) {
        resume();   // nothing went to the chat model (picture request, error, ...)
      }
    }, 400);

    el.addEventListener('click', e => {
      unlockAudio();   // every tap on this screen lets the phone play Jarvis's voice
      if (e.target.closest('[data-pop], [data-log]')) return;
      const a = e.target.closest('[data-a]');
      const orbHit = e.target.closest('[data-orb]');
      if (orbHit) {
        if (st.state === 'idle') resume();
        else if (st.state === 'speak') stopSpeaking();
        else if (st.muted) toast('Tap the mic button to unmute.', 1800);
        return;
      }
      if (!a) { pop.hidden = true; return; }
      const act = a.dataset.a;
      if (act === 'end') endCall();
      else if (act === 'log') { logEl.hidden = !logEl.hidden; pop.hidden = true; }
      else if (act === 'pop') { pop.hidden = !pop.hidden; logEl.hidden = true; }
      else if (act === 'mute') {
        st.muted = !st.muted;
        muteBtn.innerHTML = svg(st.muted ? 'micoff' : 'mic', 24);
        if (st.muted) { stopRec(); if (st.state === 'listen') setState('mute'); }
        else if (st.state === 'mute' || st.state === 'idle') resume();
      }
    });
    langSel.addEventListener('change', () => { store.set(LS_LANG, langSel.value); stopRec(); if (st.state === 'listen') setTimeout(startRec, 200); });
    textIn.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const t = textIn.value.trim();
      if (!t) return;
      textIn.value = '';
      stopSpeaking();
      sendText(t);
    });

    if (ctx.waitForTap) { setState('idle'); cap.textContent = 'Tap the orb to start'; } else resume();
  }

  // ---------- Contacts: "call mom", "call friend" ----------
  const LS_CONTACTS = 'jarvis_contacts_v1';
  const CALL_RE = /^\s*(?:please\s+)?(?:call|phone|dial|ring)(?:\s+up)?\s+(.+?)[\s.!?]*$/i;
  const NOT_A_NAME = /^(me|us|you|him|her|them|it|that|this|a|an|for|about|back|in|on|at|off|out|over)\b/i;

  const readContacts = () => { try { const a = JSON.parse(store.get(LS_CONTACTS) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const saveContacts = a => store.set(LS_CONTACTS, JSON.stringify(a));
  const normName = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\b(my|the|to|up|please)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanNumber = n => { const t = String(n).trim(); return (t.startsWith('+') ? '+' : '') + t.replace(/\D/g, ''); };
  const looksLikeNumber = t => /^[+\d][\d\s\-().]{4,}$/.test(t.trim()) && t.replace(/\D/g, '').length >= 5;
  const titleCase = t => t.charAt(0).toUpperCase() + t.slice(1);

  function findContact(target) {
    const t = normName(target);
    if (!t) return null;
    let best = null, bestScore = 0;
    readContacts().forEach(c => {
      String(c.names).split(',').forEach(raw => {
        const n = normName(raw);
        if (!n) return;
        let score = 0;
        if (n === t) score = 100;
        else if (t.length >= 3 && (n.includes(t) || t.includes(n))) score = Math.max(1, 50 - Math.abs(n.length - t.length));
        if (score > bestScore) { bestScore = score; best = { name: titleCase(raw.trim()), number: c.number }; }
      });
    });
    return best;
  }

  function dialNumber(num) {
    const a = document.createElement('a');
    a.href = 'tel:' + num;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function showCallPrompt(name, number) {
    const old = document.getElementById('jv-callprompt');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'jv-callprompt';
    box.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(120px + env(safe-area-inset-bottom));z-index:9700;' +
      'display:flex;gap:8px;align-items:center;background:#16a34a;color:#fff;border-radius:999px;padding:6px 8px 6px 20px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.35);font:600 17px system-ui,sans-serif';
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = '📞 Call ' + name;
    go.style.cssText = 'background:none;border:0;color:#fff;font:inherit;padding:10px 4px;cursor:pointer';
    go.onclick = () => { box.remove(); dialNumber(number); };
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Dismiss');
    x.style.cssText = 'background:rgba(0,0,0,.2);border:0;color:#fff;border-radius:50%;width:34px;height:34px;cursor:pointer;font-size:15px';
    x.onclick = () => box.remove();
    box.appendChild(go); box.appendChild(x);
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 25000);
  }

  function handleCall(ask, hit) {
    const list = document.getElementById('messages-list');
    const els = makeGenEls('c' + Date.now().toString(36), ask, Date.now());
    placeGen(list, [els.user, els.bot], stateChildren(list).length);
    revealList();
    applyHelmet();
    let msg;
    if (!hit) {
      msg = 'I could not find that name in your contacts, sir. Add it in Settings, under Contacts for calling.';
      els.body.textContent = msg;
    } else {
      const active = !!(navigator.userActivation && navigator.userActivation.isActive);
      msg = active ? 'Calling ' + hit.name + ', sir.' : 'Calling ' + hit.name + ', sir. Tap the green button to dial.';
      els.body.textContent = msg;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '📞 Call ' + hit.name;
      btn.style.cssText = 'display:block;margin-top:8px;padding:10px 18px;border:0;border-radius:999px;background:#16a34a;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer';
      btn.onclick = () => dialNumber(hit.number);
      els.body.appendChild(btn);
      if (active) dialNumber(hit.number); else showCallPrompt(hit.name, hit.number);
    }
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    if (ALWAYS_SPEAK || voiceSend) speak(msg);
  }

  function injectContactsSettings() {
    const form = document.getElementById('settings-form');
    if (!form || document.getElementById('jv-contacts')) return;
    const cls = 'w-full px-3.5 py-2.5 rounded-xl bg-[#f0f4f9] dark:bg-[#131314] border border-gray-200 dark:border-gray-700 text-sm outline-none focus:border-blue-500';
    const btn = 'px-4 py-2 rounded-xl text-sm font-medium cursor-pointer ';
    const box = document.createElement('div');
    box.id = 'jv-contacts';
    box.className = 'space-y-2';
    box.innerHTML =
      '<div class="pt-1 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Contacts for calling</div>' +
      '<div data-list class="space-y-1"></div>' +
      '<input data-name type="text" autocomplete="off" placeholder="Name(s), e.g. mom, mother, amma" class="' + cls + '" />' +
      '<input data-num type="tel" autocomplete="off" placeholder="Number, e.g. +91 98765 43210" class="' + cls + '" />' +
      '<div class="flex gap-2"><button type="button" data-add class="' + btn + 'bg-blue-600 hover:bg-blue-700 text-white">Add contact</button>' +
      '<button type="button" data-pick style="display:none" class="' + btn + 'bg-gray-100 hover:bg-gray-200 dark:bg-[#282a2c] dark:hover:bg-[#333537]">Pick from phone</button></div>' +
      '<p class="text-[11px] text-gray-400">Then say or type "call mom". Jarvis opens your phone dialer with the number. Numbers stay in this browser only.</p>';
    form.insertBefore(box, form.lastElementChild);
    const list = box.querySelector('[data-list]'), nameIn = box.querySelector('[data-name]'), numIn = box.querySelector('[data-num]');

    const render = () => {
      const items = readContacts();
      list.innerHTML = '';
      if (!items.length) { const p = document.createElement('p'); p.className = 'text-[11px] text-gray-400'; p.textContent = 'No contacts yet.'; list.appendChild(p); return; }
      items.forEach((c, i) => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f0f4f9] dark:bg-[#131314] text-sm';
        const t = document.createElement('span');
        t.className = 'truncate';
        t.textContent = c.names + ' - ' + c.number;
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '✕';
        del.setAttribute('aria-label', 'Delete contact');
        del.className = 'px-2 cursor-pointer text-gray-500';
        del.onclick = () => { const a = readContacts(); a.splice(i, 1); saveContacts(a); render(); };
        row.appendChild(t); row.appendChild(del);
        list.appendChild(row);
      });
    };
    const add = () => {
      const names = nameIn.value.trim(), num = cleanNumber(numIn.value);
      if (!names || num.replace(/\D/g, '').length < 5) { toast('Enter a name and a valid number', 2500); return; }
      const items = readContacts();
      items.push({ names, number: num });
      saveContacts(items);
      nameIn.value = ''; numIn.value = '';
      render();
      toast('Contact saved', 1500);
    };
    box.querySelector('[data-add]').onclick = add;
    [nameIn, numIn].forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }));
    if (navigator.contacts && navigator.contacts.select && 'ContactsManager' in window) {
      const pick = box.querySelector('[data-pick]');
      pick.style.display = '';
      pick.onclick = async () => {
        try {
          const r = await navigator.contacts.select(['name', 'tel'], { multiple: false });
          if (r && r[0]) { nameIn.value = ((r[0].name && r[0].name[0]) || '').toLowerCase(); numIn.value = (r[0].tel && r[0].tel[0]) || ''; }
        } catch (e) {}
      };
    }
    render();
  }

  // ---------- "Thinking..." look, summary sheet and smooth motion ----------
  const uiCss = document.createElement('style');
  uiCss.textContent = `
    /* Thinking line instead of the old blue box */
    #messages-list .markdown-body details.think-block { background:none !important; border:0 !important; padding:0 !important;
      margin:2px 0 12px !important; font-size:inherit !important; }
    #messages-list .markdown-body details.think-block > div { display:none !important; }
    #messages-list .markdown-body details.think-block > summary { display:inline-flex; align-items:center; list-style:none; cursor:pointer;
      color:#8a8f98 !important; font-weight:400 !important; font-size:16px; padding:6px 0; user-select:none; -webkit-tap-highlight-color:transparent; }
    .dark #messages-list .markdown-body details.think-block > summary { color:#9ca3af !important; }
    #messages-list .markdown-body details.think-block > summary::-webkit-details-marker { display:none; }
    #messages-list .markdown-body details.think-block > summary::after { content:""; width:7px; height:7px; margin-left:9px;
      border-right:2px solid currentColor; border-top:2px solid currentColor; transform:rotate(45deg); opacity:.8; }
    #messages-list .markdown-body details.think-block[open] > summary::before { content:""; width:7px; height:7px; border-radius:50%;
      background:#d97757; box-shadow:13px 0 0 #d97757; margin-right:22px; animation:jv-think 1.1s ease-in-out infinite; }
    #messages-list .markdown-body.typing-cursor:empty { min-height:30px; }
    #messages-list .markdown-body.typing-cursor:empty::after { display:none; }
    #messages-list .markdown-body.typing-cursor:empty::before { content:"Thinking..."; color:#8a8f98; font-size:16px; line-height:30px;
      display:inline-block; padding-left:34px; background:radial-gradient(circle at 4px 50%, #d97757 3.5px, transparent 4.5px),
      radial-gradient(circle at 17px 50%, #d97757 3.5px, transparent 4.5px); background-repeat:no-repeat; animation:jv-think 1.4s ease-in-out infinite; }
    @keyframes jv-think { 0%,100% { opacity:.4; } 50% { opacity:1; } }

    /* Summary bottom sheet */
    #jv-sheet { position:fixed; inset:0; z-index:9800; }
    #jv-sheet .jv-sb { position:absolute; inset:0; background:rgba(0,0,0,.45); opacity:0; transition:opacity .32s ease; }
    #jv-sheet.on .jv-sb { opacity:1; }
    #jv-sheet .jv-sp { position:absolute; left:0; right:0; bottom:0; min-height:42vh; max-height:80vh; display:flex; flex-direction:column;
      background:#fff; color:#111; border-radius:28px 28px 0 0; padding-bottom:env(safe-area-inset-bottom);
      transform:translateY(100%); transition:transform .4s cubic-bezier(.22,1,.36,1); font-family:system-ui,-apple-system,sans-serif; }
    #jv-sheet.on .jv-sp { transform:none; }
    .dark #jv-sheet .jv-sp { background:#1f1f1f; color:#eee; }
    #jv-sheet .jv-grab { width:44px; height:5px; border-radius:3px; background:rgba(128,128,128,.55); margin:12px auto 4px; flex:none; }
    #jv-sheet .jv-sh { position:relative; display:flex; align-items:center; justify-content:center; height:56px; flex:none; font-weight:600; font-size:20px; }
    #jv-sheet .jv-sh button { position:absolute; left:14px; top:8px; width:40px; height:40px; border:0; background:none; color:inherit; cursor:pointer; border-radius:50%; }
    #jv-sheet .jv-sbody { overflow:auto; padding:10px 22px 28px; flex:1; }
    #jv-sheet .jv-title { display:flex; align-items:center; gap:14px; font-weight:600; font-size:19px; margin-bottom:6px; }
    #jv-sheet .jv-ico { width:34px; height:34px; border:1px solid rgba(128,128,128,.5); border-radius:9px; display:inline-flex; align-items:center; justify-content:center; }
    #jv-sheet .jv-tl { margin-left:16px; padding-left:24px; border-left:2px solid rgba(128,128,128,.35); }
    #jv-sheet .jv-it { position:relative; font-size:17px; line-height:1.5; padding:8px 0; }
    #jv-sheet .jv-it::before { content:""; position:absolute; left:-31px; top:17px; width:10px; height:10px; border-radius:50%; background:rgba(128,128,128,.75); }
    #jv-sheet .jv-it.live::before { background:#d97757; animation:jv-think 1.1s ease-in-out infinite; }

    /* Smooth menu, new chat and pop-ups */
    #sidebar { transition:transform .34s cubic-bezier(.22,1,.36,1) !important; will-change:transform; }
    @media (max-width:767px) {
      #sidebar-backdrop { transition:opacity .3s ease, visibility .3s; }
      #sidebar-backdrop.hidden { display:block !important; opacity:0; visibility:hidden; pointer-events:none; }
      #sidebar:not(.-translate-x-full) { box-shadow:10px 0 40px rgba(0,0,0,.2); }
    }
    #new-chat-btn { transition:transform .15s ease, background-color .2s ease; }
    #new-chat-btn:active { transform:scale(.96); }
    #chat-container.jv-swap { animation:jv-swapin .42s cubic-bezier(.22,1,.36,1); }
    @keyframes jv-swapin { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:none; } }
    #settings-modal.flex, #system-prompt-modal.flex, #rename-modal.flex { animation:jv-fade .22s ease; }
    #settings-modal.flex > div, #system-prompt-modal.flex > div, #rename-modal.flex > div { animation:jv-pop .32s cubic-bezier(.22,1,.36,1); }
    @keyframes jv-fade { from { opacity:0; } to { opacity:1; } }
    @keyframes jv-pop { from { opacity:0; transform:translateY(14px) scale(.97); } to { opacity:1; transform:none; } }
    @media (prefers-reduced-motion: reduce) {
      #sidebar, #chat-container.jv-swap, #jv-sheet .jv-sp, #jv-sheet .jv-sb, #settings-modal.flex, #settings-modal.flex > div { animation:none !important; transition:none !important; }
    }`;
  document.head.appendChild(uiCss);

  // Make the Settings window scroll (it is long now), with the title and Save buttons always visible
  const modalCss = document.createElement('style');
  modalCss.textContent = `
    #settings-modal > div, #system-prompt-modal > div, #rename-modal > div {
      max-height:calc(100vh - 32px); max-height:calc(100dvh - 32px);
      overflow-y:auto !important; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; }
    #settings-modal > div > div:first-child, #system-prompt-modal > div > div:first-child {
      position:sticky; top:0; z-index:2; background:#fff; }
    .dark #settings-modal > div > div:first-child, .dark #system-prompt-modal > div > div:first-child { background:#1e1f20; }
    #settings-form > div:last-child { position:sticky; bottom:0; z-index:2; background:#fff;
      margin:0 -20px -20px !important; padding:12px 20px 16px; border-top:1px solid rgba(128,128,128,.2); }
    .dark #settings-form > div:last-child { background:#1e1f20; }`;
  document.head.appendChild(modalCss);

  const NEW_CHAT_AFTER_MS = 5 * 60 * 1000;   // coming back after this long opens a new chat
  let sheet = null;

  function thinkText(details) {
    if (!details) return '';
    const d = Array.from(details.children).find(c => c.tagName === 'DIV');
    if (!d) return '';
    const c = d.cloneNode(true);
    c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    return (c.textContent || '').trim();
  }

  function closeThinkSheet() {
    if (!sheet) return;
    const sh = sheet; sheet = null;
    clearInterval(sh.timer);
    document.removeEventListener('keydown', sh.onKey);
    sh.el.classList.remove('on');
    setTimeout(() => sh.el.remove(), 380);
  }

  function openThinkSheet(idx) {
    closeThinkSheet();
    const list = document.getElementById('messages-list');
    const el = document.createElement('div');
    el.id = 'jv-sheet';
    el.innerHTML = '<div class="jv-sb"></div><div class="jv-sp"><div class="jv-grab"></div>' +
      '<div class="jv-sh"><button type="button" data-x aria-label="Close">' + svg('close', 22) + '</button><span>Summary</span></div>' +
      '<div class="jv-sbody"></div></div>';
    document.body.appendChild(el);
    const body = el.querySelector('.jv-sbody'), panel = el.querySelector('.jv-sp');
    const sh = sheet = { el, last: null, timer: null, onKey: e => { if (e.key === 'Escape') closeThinkSheet(); } };

    const render = () => {
      const d = list.querySelectorAll('.think-block')[idx];
      if (!d) return;
      const live = d.hasAttribute('open');
      const t = thinkText(d);
      const key = t + '|' + live;
      if (key === sh.last) return;
      sh.last = key;
      const nearEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
      const items = t.split(/\n+/).map(x => x.trim()).filter(Boolean);
      body.innerHTML = '<div class="jv-title"><span class="jv-ico">' + svg('search', 18) + '</span><span>' + (live ? 'Thinking...' : 'Thought process') + '</span></div><div class="jv-tl"></div>';
      const tl = body.querySelector('.jv-tl');
      items.forEach((x, i) => {
        const p = document.createElement('div');
        p.className = 'jv-it' + (live && i === items.length - 1 ? ' live' : '');
        p.textContent = x;
        tl.appendChild(p);
      });
      if (nearEnd) body.scrollTop = body.scrollHeight;
    };
    render();
    sh.timer = setInterval(render, 350);
    document.addEventListener('keydown', sh.onKey);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));

    el.addEventListener('click', e => { if (e.target.closest('[data-x]') || e.target.classList.contains('jv-sb')) closeThinkSheet(); });
    // drag the sheet down to close it
    let y0 = null, dy = 0;
    const head = el.querySelector('.jv-grab'), hdr = el.querySelector('.jv-sh');
    [head, hdr].forEach(h => {
      h.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; dy = 0; panel.style.transition = 'none'; }, { passive: true });
      h.addEventListener('touchmove', e => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); panel.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
      h.addEventListener('touchend', () => {
        if (y0 === null) return;
        panel.style.transition = ''; panel.style.transform = '';
        if (dy > 90) closeThinkSheet();
        y0 = null;
      });
    });
  }

  // ---------- Copy cards for prompts and code ----------
  const cardCss = document.createElement('style');
  cardCss.textContent = `
    .jv-card { margin:12px 0; border:1px solid rgba(128,128,128,.3); border-radius:18px; background:#f7f7f8; color:#1f1f1f; overflow:hidden; }
    .dark .jv-card { background:#1e1f20; color:#e3e3e3; border-color:rgba(255,255,255,.12); }
    .jv-chead { display:flex; align-items:center; justify-content:space-between; padding:8px 10px 2px 16px; font-size:15px; color:#8a8f98; }
    .jv-clabel { display:inline-flex; align-items:center; gap:8px; }
    .jv-cacts { display:inline-flex; gap:2px; }
    .jv-cacts button { background:none; border:0; color:#6b7280; padding:8px; border-radius:50%; cursor:pointer; display:inline-flex; line-height:0; }
    .dark .jv-cacts button { color:#9ca3af; }
    .jv-cacts button:hover { background:rgba(128,128,128,.18); }
    .markdown-body .jv-card pre { margin:0 !important; border:0 !important; border-radius:0 !important; background:transparent !important;
      color:inherit !important; padding:4px 16px 16px !important; }
    .jv-card.jv-prose pre, .jv-card.jv-prose pre code { white-space:pre-wrap; font-family:inherit; font-size:1rem; line-height:1.6; }
    .jv-card .jv-md { padding:2px 16px 14px; }
    .jv-snack { position:fixed; left:50%; transform:translateX(-50%); bottom:calc(110px + env(safe-area-inset-bottom)); z-index:10003;
      background:#1f1f1f; color:#fff; border-radius:999px; padding:6px 8px 6px 18px; display:flex; align-items:center; gap:12px;
      font:14px system-ui,sans-serif; box-shadow:0 6px 24px rgba(0,0,0,.35); }
    .jv-snack button { background:#2563eb; color:#fff; border:0; border-radius:999px; padding:8px 14px; font:600 14px system-ui,sans-serif; cursor:pointer; }`;
  document.head.appendChild(cardCss);

  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function safeHtml(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    t.content.querySelectorAll('script,iframe,object,embed,form,style,link').forEach(n => n.remove());
    t.content.querySelectorAll('*').forEach(n => {
      Array.from(n.attributes).forEach(a => {
        const nm = a.name.toLowerCase(), v = (a.value || '').toLowerCase().trim();
        if (nm.startsWith('on') || ((nm === 'href' || nm === 'src') && v.startsWith('javascript:'))) n.removeAttribute(a.name);
      });
      if (n.tagName === 'A') { n.target = '_blank'; n.rel = 'noopener noreferrer'; }
    });
    return t.innerHTML;
  }
  const renderMd = text => (typeof marked !== 'undefined' && marked.parse) ? safeHtml(marked.parse(text)) : '<p style="white-space:pre-wrap">' + esc(text) + '</p>';

  function snack(msg, label, fn) {
    const old = document.querySelector('.jv-snack');
    if (old) old.remove();
    const sn = document.createElement('div');
    sn.className = 'jv-snack';
    sn.innerHTML = '<span></span><button type="button"></button>';
    sn.firstChild.textContent = msg;
    sn.lastChild.textContent = label;
    sn.lastChild.onclick = () => { sn.remove(); fn(); };
    document.body.appendChild(sn);
    setTimeout(() => sn.remove(), 6000);
  }

  const LANG_NAMES = { js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', py: 'Python', python: 'Python', sh: 'Shell',
    bash: 'Shell', shell: 'Shell', html: 'HTML', css: 'CSS', json: 'JSON', java: 'Java', cpp: 'C++', c: 'C', cs: 'C#', go: 'Go', rust: 'Rust', sql: 'SQL', yaml: 'YAML', xml: 'XML' };
  const PROSE_LANGS = ['', 'text', 'txt', 'prompt', 'plaintext', 'plain'];
  const DOC_LANGS = ['markdown', 'md', 'writing', 'document', 'doc', 'note', 'notes'];

  function decorateCode(root) {
    root.querySelectorAll('pre').forEach(pre => {
      if (pre.closest('.jv-card')) return;
      const code = pre.querySelector('code');
      const raw = ((code || pre).textContent || '').replace(/\n$/, '');
      if (!raw.trim()) return;
      const cm = code && /language-([\w+#-]+)/.exec(code.className || '');
      const lang = cm ? cm[1].toLowerCase() : '';
      const isDoc = DOC_LANGS.includes(lang), isProse = PROSE_LANGS.includes(lang);
      const label = isDoc ? 'Writing' : isProse ? 'Prompt' : (LANG_NAMES[lang] || titleCase(lang));
      const card = document.createElement('div');
      card.className = 'jv-card' + (isProse ? ' jv-prose' : '');
      const head = document.createElement('div');
      head.className = 'jv-chead';
      head.innerHTML = '<span class="jv-clabel">' + svg(isDoc || isProse ? 'doc' : 'code', 18) + '<span>' + esc(label) + '</span></span><span class="jv-cacts"></span>';
      const acts = head.querySelector('.jv-cacts');
      const mk = (name, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = svg(name, 20);
        b.addEventListener('click', e => { e.stopPropagation(); fn(b); });
        acts.appendChild(b);
      };
      mk('copy', 'Copy', async b => {
        const ok = await copyText(raw);
        b.innerHTML = svg(ok ? 'check' : 'copy', 20);
        toast(ok ? 'Copied' : 'Could not copy');
        setTimeout(() => { b.innerHTML = svg('copy', 20); }, 1500);
      });
      mk('share', 'Share', async () => {
        if (navigator.share) { try { await navigator.share({ text: raw }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        toast((await copyText(raw)) ? 'Copied to share' : 'Could not share');
      });
      pre.parentNode.insertBefore(card, pre);
      card.appendChild(head);
      if (isDoc) {
        const md = document.createElement('div');
        md.className = 'jv-md';
        md.innerHTML = renderMd(raw);
        card.appendChild(md);
        pre.remove();
      } else card.appendChild(pre);
    });
  }

  // ---------- Notes ----------
  const LS_NOTES = 'jarvis_notes_v1', LS_NSORT = 'jarvis_notes_sort';
  const OPEN_NOTES_RE = /^\s*(?:please\s+)?(?:open|show|view|go to)\s+(?:my\s+)?notes?(?:\s+app)?\s*[.!]*$/i;
  const NOTE_DOWN_RE = /^\s*(?:please\s+)?(?:note\s+down|make\s+a\s+note(?:\s+(?:of|that))?|take\s+a\s+note(?:\s+(?:of|that))?|add\s+a\s+note)\s*[:,\-]?\s*(\S[\s\S]*)$/i;
  const SAVE_CLAUSE = /(?:[,;]?\s*(?:and|then|also)\s+)?(?:please\s+)?\b(?:save|store|put|add|keep)\s+(?:(?:it|this|that|them|these|all)\s+|the\s+(?:answer|result|results|list|reply|response)\s+)?(?:down\s+)?(?:in|to|into|on)\s+(?:my\s+|the\s+)?notes?(?:\s*app)?\b[.!?]*/i;
  const NOTE_RULES = '[Write the answer as a note that will be saved in the user\'s Notes app. Start with a short title line, then a clean numbered or bulleted list in logical order (rankings by rank, events oldest first) with one short line of detail per item. Use only the facts from the web results above when they are given. Do not put the note inside a code block and do not mention saving.]';
  let pendingNote = null;

  const readNotes = () => { try { const a = JSON.parse(store.get(LS_NOTES) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const writeNotes = a => store.set(LS_NOTES, JSON.stringify(a));
  const stripThink = t => String(t || '').replace(/<think>[\s\S]*?<\/think>\s*/gi, '').replace(/<think>[\s\S]*$/i, '').trim();
  function addNote(title, body) {
    const n = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: String(title || 'Untitled').slice(0, 80), body: body || '', created: Date.now(), updated: Date.now() };
    const a = readNotes(); a.push(n); writeNotes(a);
    return n;
  }
  function titleFromText(t) {
    const line = String(t).split('\n').map(x => x.replace(/^[#>*\-\s\d.)]+/, '').replace(/[*_`]/g, '').trim()).find(Boolean) || 'Note';
    return line.length > 60 ? line.slice(0, 57) + '...' : line;
  }
  function titleFromTopic(t) {
    const x = String(t).replace(/^\s*(?:please\s+)?(?:write|make|create|generate|give\s+me|give|list|find|show\s+me|tell\s+me|prepare|search\s+for|search)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:list\s+of\s+)?/i, '').replace(/[.!?]+$/, '').trim() || String(t).trim();
    return titleCase(x.length > 60 ? x.slice(0, 57) + '...' : x);
  }
  function lastReplyRaw() {
    try {
      const chats = JSON.parse(store.get('jarvis_chats_v1') || '[]');
      const chat = chats.find(c => c.id === store.get('jarvis_active_chat_id'));
      if (!chat) return null;
      for (let i = chat.messages.length - 1; i >= 0; i--) {
        const m = chat.messages[i];
        if (m.role === 'assistant' && !m.isError && m.content) return stripThink(m.content);
      }
    } catch (e) {}
    return null;
  }
  function replyRawAt(wrapper, list) {
    try {
      const chats = JSON.parse(store.get('jarvis_chats_v1') || '[]');
      const chat = chats.find(c => c.id === store.get('jarvis_active_chat_id'));
      const idx = stateChildren(list).indexOf(wrapper);
      const m = chat && chat.messages[idx];
      return m && m.content ? stripThink(m.content) : null;
    } catch (e) { return null; }
  }
  function saveReplyToNotes(wrapper, list) {
    const raw = replyRawAt(wrapper, list);
    if (!raw) { toast('Could not save this reply', 2500); return; }
    const n = addNote(titleFromText(raw), raw);
    snack('Saved to Notes', 'Open', () => openNotes(n.id));
  }

  const notesCss = document.createElement('style');
  notesCss.textContent = `
    #jv-notes { position:fixed; inset:0; z-index:9650; display:flex; flex-direction:column; background:#fafafa; color:#111;
      font-family:system-ui,-apple-system,sans-serif; opacity:0; transform:translateY(24px);
      transition:transform .36s cubic-bezier(.22,1,.36,1), opacity .26s ease; }
    #jv-notes.on { opacity:1; transform:none; }
    .dark #jv-notes { background:#131314; color:#e3e3e3; }
    #jv-notes .jv-ntop { display:flex; align-items:center; gap:6px; padding:calc(10px + env(safe-area-inset-top)) 12px 8px; }
    #jv-notes .jv-nbtn { border:0; background:none; color:inherit; padding:9px; border-radius:50%; cursor:pointer; display:inline-flex; line-height:0; font:600 14px system-ui,sans-serif; }
    #jv-notes .jv-nbtn.txt { border-radius:12px; padding:9px 12px; line-height:1.2; }
    #jv-notes .jv-nbtn:hover { background:rgba(128,128,128,.18); }
    #jv-notes .jv-nh { flex:1; font-weight:700; font-size:24px; }
    #jv-notes .jv-nsearch { margin:2px 16px 8px; padding:12px 16px; border:0; border-radius:14px; background:#fff; color:inherit; font:16px system-ui,sans-serif; outline:none; box-shadow:0 1px 6px rgba(0,0,0,.1); }
    .dark #jv-notes .jv-nsearch { background:#1e1f20; }
    #jv-notes .jv-nlist { flex:1; overflow:auto; padding-bottom:calc(28px + env(safe-area-inset-bottom)); }
    #jv-notes .jv-ngrp { padding:14px 20px 6px; font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:.07em; color:#8a8f98; }
    #jv-notes .jv-ncard { margin:6px 16px; padding:14px 16px; border-radius:16px; background:#fff; cursor:pointer; box-shadow:0 1px 6px rgba(0,0,0,.08); }
    .dark #jv-notes .jv-ncard { background:#1e1f20; }
    #jv-notes .jv-ncard b { display:block; font-size:17px; margin-bottom:3px; }
    #jv-notes .jv-ncard span { display:block; font-size:14px; color:#8a8f98; line-height:1.4; }
    #jv-notes .jv-nempty { padding:60px 28px; text-align:center; color:#8a8f98; line-height:1.5; }
    #jv-notes .jv-ntin { flex:1; min-width:0; border:0; background:none; color:inherit; font:700 20px system-ui,sans-serif; outline:none; }
    #jv-notes .jv-nbody { flex:1; overflow:auto; padding:8px 18px calc(28px + env(safe-area-inset-bottom)); }
    #jv-notes .jv-ntext { width:100%; min-height:62vh; border:0; background:none; color:inherit; font:16px/1.55 system-ui,sans-serif; outline:none; resize:none; }
    #jv-notes .jv-nmeta { font-size:12px; color:#8a8f98; padding:0 0 10px; }`;
  document.head.appendChild(notesCss);

  const dayLabel = ts => {
    const d = new Date(ts), t = new Date();
    const sd = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((sd(t) - sd(d)) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  const timeLabel = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  let notesUI = null;
  function openNotes(openId) {
    if (notesUI) { notesUI.open(openId || null); return; }
    const el = document.createElement('div');
    el.id = 'jv-notes';
    document.body.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    let q = '', delArmed = 0;
    const ui = notesUI = { el, open: null };
    const close = () => { notesUI = null; el.classList.remove('on'); setTimeout(() => el.remove(), 380); };

    function showList() {
      const sort = store.get(LS_NSORT) || 'new';
      el.innerHTML = '<div class="jv-ntop"><button type="button" class="jv-nbtn" data-a="close" aria-label="Close notes">' + svg('back', 24) + '</button>' +
        '<div class="jv-nh">Notes</div><button type="button" class="jv-nbtn txt" data-a="sort">' + (sort === 'old' ? 'Oldest first' : 'Newest first') + '</button>' +
        '<button type="button" class="jv-nbtn" data-a="new" aria-label="New note">' + svg('plus', 24) + '</button></div>' +
        '<input class="jv-nsearch" data-q placeholder="Search notes" autocomplete="off" /><div class="jv-nlist" data-list></div>';
      const qi = el.querySelector('[data-q]');
      qi.value = q;
      const fill = () => {
        const box = el.querySelector('[data-list]');
        const items = readNotes().filter(n => !q || (n.title + ' ' + n.body).toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) => sort === 'old' ? a.created - b.created : b.created - a.created);
        if (!items.length) {
          box.innerHTML = '<div class="jv-nempty">' + (q ? 'No notes match your search.' : 'No notes yet.<br>Try: "write top 10 universities and save it in notes".') + '</div>';
          return;
        }
        let html = '', lastDay = '';
        items.forEach(n => {
          const day = dayLabel(n.created);
          if (day !== lastDay) { html += '<div class="jv-ngrp">' + esc(day) + '</div>'; lastDay = day; }
          const prev = n.body.replace(/[#>*_`\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 110);
          html += '<div class="jv-ncard" data-id="' + n.id + '"><b>' + esc(n.title) + '</b><span>' + esc(prev) + '</span><span>' + esc(timeLabel(n.created)) + '</span></div>';
        });
        box.innerHTML = html;
      };
      fill();
      qi.addEventListener('input', () => { q = qi.value.trim(); fill(); });
    }

    function showNote(id, edit) {
      const note = readNotes().find(n => n.id === id);
      if (!note) { showList(); return; }
      delArmed = 0;
      el.innerHTML = '<div class="jv-ntop"><button type="button" class="jv-nbtn" data-a="list" aria-label="Back">' + svg('back', 24) + '</button>' +
        '<input class="jv-ntin" data-t placeholder="Title" />' +
        '<button type="button" class="jv-nbtn" data-a="mode" aria-label="Edit or read">' + svg(edit ? 'eye' : 'edit', 22) + '</button>' +
        '<button type="button" class="jv-nbtn" data-a="copy" aria-label="Copy note">' + svg('copy', 22) + '</button>' +
        '<button type="button" class="jv-nbtn" data-a="share" aria-label="Share note">' + svg('share', 22) + '</button>' +
        '<button type="button" class="jv-nbtn" data-a="del" aria-label="Delete note">' + svg('trash', 22) + '</button></div>' +
        '<div class="jv-nbody"><div class="jv-nmeta">' + esc(dayLabel(note.created) + ', ' + timeLabel(note.created)) + '</div><div data-c></div></div>';
      const ti = el.querySelector('[data-t]'), cbox = el.querySelector('[data-c]');
      ti.value = note.title;
      const save = patch => { const a = readNotes(), n = a.find(x => x.id === id); if (!n) return; Object.assign(n, patch, { updated: Date.now() }); writeNotes(a); };
      ti.addEventListener('input', () => save({ title: ti.value.slice(0, 80) }));
      if (edit) {
        cbox.innerHTML = '<textarea class="jv-ntext" data-b placeholder="Write here..."></textarea>';
        const ta = cbox.querySelector('[data-b]');
        ta.value = note.body;
        ta.addEventListener('input', () => save({ body: ta.value }));
        if (!note.body) ta.focus();
      } else {
        cbox.className = 'markdown-body';
        cbox.innerHTML = note.body.trim() ? renderMd(note.body) : '<p style="opacity:.6">Empty note. Tap the pencil to write.</p>';
        decorateCode(cbox);
      }
      el.dataset.note = id; el.dataset.edit = edit ? '1' : '';
    }

    ui.open = id => { if (id) showNote(id, false); else showList(); };

    el.addEventListener('click', async e => {
      const card = e.target.closest('[data-id]');
      if (card) { showNote(card.dataset.id, false); return; }
      const a = e.target.closest('[data-a]');
      if (!a) return;
      const act = a.dataset.a, id = el.dataset.note;
      if (act === 'close') close();
      else if (act === 'list') showList();
      else if (act === 'sort') { store.set(LS_NSORT, (store.get(LS_NSORT) || 'new') === 'old' ? 'new' : 'old'); showList(); }
      else if (act === 'new') { const n = addNote('Untitled', ''); showNote(n.id, true); }
      else if (act === 'mode') showNote(id, !el.dataset.edit);
      else if (act === 'copy' || act === 'share') {
        const n = readNotes().find(x => x.id === id);
        if (!n) return;
        const text = n.title + '\n\n' + n.body;
        if (act === 'share' && navigator.share) { try { await navigator.share({ title: n.title, text }); return; } catch (er) { if (er && er.name === 'AbortError') return; } }
        toast((await copyText(text)) ? 'Copied' : 'Could not copy');
      } else if (act === 'del') {
        if (Date.now() - delArmed > 3000) { delArmed = Date.now(); toast('Tap the bin again to delete', 2500); return; }
        writeNotes(readNotes().filter(n => n.id !== id));
        showList();
      }
    });

    if (openId) showNote(openId, false); else showList();
  }

  // ---------- Install Jarvis as an app + launch shortcuts ----------
  let installEvt = null;
  function refreshInstall() {
    const b = document.getElementById('jv-install');
    if (b) b.style.display = installEvt ? '' : 'none';
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; refreshInstall(); });
  window.addEventListener('appinstalled', () => { installEvt = null; refreshInstall(); toast('Jarvis installed', 2500); });

  function setupApp() {
    try {
      const add = (tag, attrs) => { const e = document.createElement(tag); Object.keys(attrs).forEach(k => e.setAttribute(k, attrs[k])); document.head.appendChild(e); };
      if (!document.querySelector('link[rel="manifest"]')) add('link', { rel: 'manifest', href: 'manifest.json' });
      if (!document.querySelector('meta[name="theme-color"]')) add('meta', { name: 'theme-color', content: '#0b0b0f' });
      if (!document.querySelector('link[rel="apple-touch-icon"]')) add('link', { rel: 'apple-touch-icon', href: 'icon-192.png' });
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) {}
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
    setupApp();
    restoreGen();
    injectApiSettings();
    injectContactsSettings();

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
    // "call mom" opens the phone dialer with the number you saved in Settings
    const tryCall = () => {
      const txt = input.value.trim();
      const m = CALL_RE.exec(txt);
      if (!m) return false;
      const target = m[1].trim();
      let hit = null;
      if (looksLikeNumber(target)) { const n = cleanNumber(target); hit = { name: n, number: n }; }
      else hit = findContact(target);
      const words = normName(target).split(' ').filter(Boolean);
      if (!hit && (!words.length || words.length > 2 || NOT_A_NAME.test(target))) return false;   // a normal sentence, e.g. "call me a taxi"
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      handleCall(txt, hit);
      return true;
    };

    // "search ..." looks things up on the web first, then sends your question with the results attached
    let bypass = false;
    const trySearch = () => {
      if (bypass) return false;
      const txt = input.value.trim();
      const m = SEARCH_RE.exec(txt);
      if (!m) return false;
      if (searching) return true;   // already searching: swallow repeated taps
      searching = true;
      (async () => {
        toast('🔎 Searching the web...', 20000);
        try {
          pendingSearch = formatResults(m[1].trim(), await searchWeb(m[1].trim()));
          hideToast();
        } catch (err) {
          searching = false;
          toast('Search failed: ' + ((err && err.message) || err), 6000);
          return;
        }
        searching = false;
        bypass = true;
        try { form.requestSubmit(); } finally { bypass = false; }
      })();
      return true;
    };
    // Notes: "write top 10 universities and save it in notes", "note down ...", "save it to notes", "open notes"
    const clearInput = () => { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); };
    const localReply = (ask, msg) => {
      const list2 = document.getElementById('messages-list');
      const els = makeGenEls('l' + Date.now().toString(36), ask, Date.now());
      placeGen(list2, [els.user, els.bot], stateChildren(list2).length);
      revealList(); applyHelmet();
      els.body.textContent = msg;
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      if (ALWAYS_SPEAK || voiceSend) speak(msg);
    };
    const runNoteSend = topic => {
      searching = true;
      (async () => {
        let ctxText = '';
        if (store.get(LS_SKEY).trim()) {
          toast('🔎 Searching the web...', 20000);
          try { ctxText = formatResults(topic, await searchWeb(topic)); hideToast(); }
          catch (err) { toast('Search failed, writing from memory: ' + ((err && err.message) || err), 4500); }
        }
        pendingSearch = (ctxText ? ctxText + '\n\n' : '') + NOTE_RULES;
        searching = false;
        bypass = true;
        try { form.requestSubmit(); } finally { bypass = false; }
      })();
    };
    const tryNote = () => {
      if (bypass) return false;
      const txt = input.value.trim();
      if (!txt) return false;
      if (OPEN_NOTES_RE.test(txt)) { clearInput(); openNotes(); return true; }
      let m = NOTE_DOWN_RE.exec(txt);
      if (m) {
        const body = m[1].trim();
        clearInput();
        const n = addNote(titleFromText(body), body);
        localReply(txt, 'Noted, sir. I saved it in Notes.');
        snack('Saved to Notes', 'Open', () => openNotes(n.id));
        return true;
      }
      if (!SAVE_CLAUSE.test(txt)) return false;
      if (searching) return true;   // already working on it: swallow repeated taps
      const topic = txt.replace(SAVE_CLAUSE, ' ').replace(/\s+/g, ' ').replace(/^(?:please\s+)/i, '').replace(/[\s,;]+$/, '').trim();
      if (topic.length < 3 || /^(?:this|that|it|these|them)$/i.test(topic)) {
        clearInput();
        const raw = lastReplyRaw();
        if (!raw) { localReply(txt, 'There is nothing to save yet, sir. Ask me something first.'); return true; }
        const n = addNote(titleFromText(raw), raw);
        localReply(txt, 'Done, sir. I saved my last answer in Notes.');
        snack('Saved to Notes', 'Open', () => openNotes(n.id));
        return true;
      }
      pendingNote = { title: titleFromTopic(topic), at: Date.now() };
      runNoteSend(titleFromTopic(topic));
      return true;
    };

    // Notes button in the side menu
    const settingsBtn = document.getElementById('sidebar-settings-btn');
    if (settingsBtn && !document.getElementById('jv-notes-btn')) {
      const nb = document.createElement('button');
      nb.type = 'button';
      nb.id = 'jv-notes-btn';
      nb.className = settingsBtn.className;
      nb.innerHTML = svg('doc', 16) + '<span>Notes</span>';
      nb.onclick = () => { const bd = document.getElementById('sidebar-backdrop'); if (bd) bd.click(); openNotes(); };
      settingsBtn.parentElement.insertBefore(nb, settingsBtn);
    }

    form.addEventListener('submit', e => { if (tryDraw() || tryCall() || tryNote() || trySearch()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (tryDraw() || tryCall() || tryNote() || trySearch())) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let speakReply = ALWAYS_SPEAK, busy = false;
    const generating = () => !stopIcon.classList.contains('hidden');

    // Camera button (recognise me)
    const camBtn = document.createElement('button');
    camBtn.type = 'button';
    camBtn.textContent = '📷';
    camBtn.title = 'Camera: recognise me';
    camBtn.setAttribute('aria-label', 'Camera: recognise me');
    camBtn.style.cssText = 'padding:6px;font-size:18px;flex-shrink:0;cursor:pointer';
    camBtn.onclick = () => { unlockAudio(); openCamera(); };
    form.insertBefore(camBtn, send);

    // Button 1: voice typing (speech to text into the message box)
    const micBtn = document.createElement('button');
    micBtn.type = 'button';
    micBtn.className = 'jv-iconbtn';
    micBtn.title = 'Voice typing';
    micBtn.setAttribute('aria-label', 'Voice typing');
    micBtn.innerHTML = svg('mic', 22);
    form.insertBefore(micBtn, send);

    let dict = null;
    micBtn.onclick = () => {
      unlockAudio();
      stopSpeaking();
      if (!SR) { toast('Voice typing needs Chrome or Edge.', 3500); return; }
      if (dict) { try { dict.stop(); } catch (e) {} return; }
      if (call) return;
      const rec = new SR();
      rec.lang = listenLang();
      rec.interimResults = true;
      rec.continuous = false;
      const base = input.value ? input.value.replace(/\s+$/, '') + ' ' : '';
      rec.onstart = () => micBtn.classList.add('jv-rec');
      rec.onresult = e => {
        let t = '';
        for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
        input.value = base + t;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Microphone blocked. Allow it for this site.', 4000); };
      rec.onend = () => { dict = null; micBtn.classList.remove('jv-rec'); };
      dict = rec;
      try { rec.start(); } catch (e) { dict = null; }
    };

    // Button 2: "Chat with Jarvis" (blue wave button, takes the place of Send while the box is empty)
    const callBtn = document.createElement('button');
    callBtn.type = 'button';
    callBtn.className = 'jv-callbtn';
    callBtn.title = 'Chat with Jarvis';
    callBtn.setAttribute('aria-label', 'Chat with Jarvis');
    callBtn.innerHTML = svg('wave', 18);
    form.insertBefore(callBtn, send);
    callBtn.onclick = () => { if (dict) { try { dict.stop(); } catch (e) {} } startCall({ form, input, generating }); };

    const refreshSwap = () => {
      const showSend = generating() || input.value.trim() !== '';
      send.style.display = showSend ? '' : 'none';
      callBtn.style.display = showSend ? 'none' : '';
    };
    input.addEventListener('input', refreshSwap);
    setInterval(refreshSwap, 200);
    refreshSwap();

    form.addEventListener('submit', () => {
      unlockAudio();
      stopSpeaking();
      speakReply = ALWAYS_SPEAK || voiceSend;
    }, true);

    // Tap "Thinking..." / "Thought process" to read the reasoning in a bottom sheet
    list.addEventListener('click', e => {
      const sm = e.target.closest('details.think-block > summary');
      if (!sm) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = Array.from(list.querySelectorAll('.think-block')).indexOf(sm.parentElement);
      if (idx >= 0) openThinkSheet(idx);
    }, true);

    // Smooth change when the chat switches (new chat, picking an old chat)
    const swap = () => {
      const m = document.getElementById('chat-container');
      if (!m) return;
      m.classList.remove('jv-swap');
      void m.offsetWidth;
      m.classList.add('jv-swap');
    };
    let lastChat = store.get('jarvis_active_chat_id');
    setInterval(() => { const c = store.get('jarvis_active_chat_id'); if (c !== lastChat) { lastChat = c; swap(); } }, 150);
    const newChatBtn = document.getElementById('new-chat-btn');
    if (newChatBtn) newChatBtn.addEventListener('click', swap);

    // Always open in a fresh chat (not after a page reload or when branching)
    const keepChat = (() => {
      try { if (sessionStorage.getItem('jv_keep_chat')) { sessionStorage.removeItem('jv_keep_chat'); return true; } } catch (e) {}
      try { const n = performance.getEntriesByType('navigation')[0]; return !!(n && n.type === 'reload'); } catch (e) {}
      return false;
    })();
    const startFresh = () => {
      if (newChatBtn) {
        newChatBtn.click();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // keep the keyboard closed
      }
    };
    if (!keepChat) startFresh();
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > NEW_CHAT_AFTER_MS && !generating() && !call) startFresh();
      hiddenAt = 0;
    });

    // Launch shortcuts: ...?voice=1 opens voice chat, ...?new=1 starts a fresh chat
    try {
      const params = new URLSearchParams(location.search);
      if (params.get('voice') || params.get('new')) {
        history.replaceState(null, '', location.pathname + location.hash);
        if (params.get('new')) { const nb = document.getElementById('new-chat-btn'); if (nb) nb.click(); }
        if (params.get('voice')) setTimeout(() => startCall({ form, input, generating, waitForTap: true }), 500);
      }
    } catch (e) {}

    // When the reply finishes streaming, speak it (the text stays on screen)
    new MutationObserver(() => {
      if (generating()) { busy = true; return; }
      if (!busy) return;
      busy = false;
      if (pendingNote) {
        const pn = pendingNote; pendingNote = null;
        const raw = Date.now() - pn.at < 5 * 60 * 1000 ? lastReplyRaw() : null;
        if (raw && raw.trim()) { const n = addNote(pn.title, raw); snack('Saved to Notes', 'Open', () => openNotes(n.id)); }
        else toast('Could not save the note', 2500);
      }
      if (!speakReply) return;
      const replies = list.querySelectorAll('.markdown-body');
      if (!replies.length) return;
      const copy = replies[replies.length - 1].cloneNode(true);
      copy.querySelectorAll('.think-block, .jv-card, pre').forEach(el => el.remove());
      speak(copy.textContent);
    }).observe(stopIcon, { attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
