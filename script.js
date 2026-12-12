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
  let talkTimer = null;
  function setTalking(on) {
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
    const key = prompt('Paste your ElevenLabs API key for the Jarvis voice.\n(Stored only in this browser. Cancel to use the basic voice.)', store.get(LS_KEY));
    if (key === null) return;
    store.set(LS_KEY, key.trim());
    if (force) {
      const v = prompt('Voice ID (leave as is for George):', store.get(LS_VOICE) || DEFAULT_VOICE);
      if (v !== null && v.trim()) store.set(LS_VOICE, v.trim());
    }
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

  // ---------- Wire everything up ----------
  function init() {
    const $ = id => document.getElementById(id);
    const form = $('chat-form'), input = $('message-input');
    const send = $('send-btn'), stopIcon = $('stop-icon'), list = $('messages-list');
    if (!form || !input || !send || !stopIcon || !list) return;

    applyHelmet();
    new MutationObserver(applyHelmet).observe(document.body, { childList: true, subtree: true });

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let listening = false, fromMic = false, speakReply = ALWAYS_SPEAK, busy = false;
    const generating = () => !stopIcon.classList.contains('hidden');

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
    
