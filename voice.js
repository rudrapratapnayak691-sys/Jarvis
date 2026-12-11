// Jarvis voice add-on: speak to send, hear the reply
(() => {
  function init() {
    const $ = id => document.getElementById(id);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const form = $('chat-form'), input = $('message-input');
    const send = $('send-btn'), stopIcon = $('stop-icon');
    if (!SR || !window.speechSynthesis || !form || !input || !send || !stopIcon) return;

    const mic = document.createElement('button');
    mic.type = 'button';
    mic.textContent = '🎤';
    mic.title = 'Voice input';
    mic.setAttribute('aria-label', 'Voice input');
    mic.style.cssText = 'padding:6px;font-size:18px;flex-shrink:0;cursor:pointer';
    form.insertBefore(mic, send);

    const rec = new SR();
    rec.lang = 'en-IN'; // language you speak
    let listening = false, fromMic = false, speakReply = false, busy = false;
    const generating = () => !stopIcon.classList.contains('hidden');

    // British butler style voice, depending on what the device has
    function speak(text) {
      const voices = speechSynthesis.getVoices();
      const british = voices.filter(v => /en[-_]GB/i.test(v.lang));
      const names = ['Ryan', 'Google UK English Male', 'Daniel', 'George'];
      const voice = names.map(n => british.find(v => v.name.includes(n))).find(Boolean) || british[0];
      speechSynthesis.cancel();
      // Short chunks stop some browsers cutting off long replies
      (text.match(/[^.!?\n]+[.!?]*/g) || []).forEach(part => {
        if (!part.trim()) return;
        const u = new SpeechSynthesisUtterance(part.trim());
        if (voice) u.voice = voice;
        u.lang = 'en-GB';
        u.pitch = 0.85;
        speechSynthesis.speak(u);
      });
    }

    mic.onclick = () => {
      speechSynthesis.cancel();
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

    form.addEventListener('submit', () => { speakReply = fromMic; }, true);

    new MutationObserver(() => {
      if (generating()) { busy = true; return; }
      if (!busy) return;
      busy = false;
      if (!speakReply) return;
      const replies = document.querySelectorAll('#messages-list .markdown-body');
      if (!replies.length) return;
      const copy = replies[replies.length - 1].cloneNode(true);
      copy.querySelectorAll('.think-block, pre').forEach(el => el.remove());
      speak(copy.textContent);
    }).observe(stopIcon, { attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
