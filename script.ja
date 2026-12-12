// Jarvis voice add-on: speak to send, Jarvis voice reply, helmet avatar that animates while speaking
(() => {
  const HELMET_IMG = 'helmet.jpg';  // your helmet picture, same folder as index.html
  const ALWAYS_SPEAK = true;       // true = speak every reply, false = only when you used the mic
  const LANG_IN = 'en-IN';          // language you speak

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

  // ---------- Swap the sparkle logo for the helmet ----------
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
    if (on) talkTimer = setInterval(mark, 300); // re-marks if the chat redraws
  }

  // ---------- Voice ----------
  function speak(text) {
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
      mic.title = 'Voice input';
      mic.setAttribute('aria-label', 'Voice input');
      mic.style.cssText = 'padding:6px;font-size:18px;flex-shrink:0;cursor:pointer';
      form.insertBefore(mic, send);

      const rec = new SR();
      rec.lang = LANG_IN;
      mic.onclick = () => {
        speechSynthesis.cancel();
        setTalking(false);
        if (listening) return rec.stop();
        if (generating()) return;
        speechSynthesis.speak(new SpeechSynthesisUtterance('')); // unlock audio on phones
        rec.start();
      };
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

    form.addEventListener('submit', () => { speakReply = ALWAYS_SPEAK || fromMic; }, true);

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
