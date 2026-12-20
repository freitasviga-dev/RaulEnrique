/* =========================================================
   sound.js — efeitos sonoros sintetizados (Web Audio API)
   Nenhum arquivo de áudio externo é necessário.
   Uso: playSound('click' | 'success' | 'error' | 'open' | 'notify')
   ========================================================= */
(function () {
  let ctx = null;
  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type, gainPeak, slideTo) {
    const c = getCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, c.currentTime + start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
    gain.gain.setValueAtTime(0.0001, c.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.18, c.currentTime + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(c.currentTime + start);
    osc.stop(c.currentTime + start + dur + 0.05);
  }

  const presets = {
    click: () => tone(720, 0, 0.07, 'sine', 0.12, 520),
    open: () => { tone(420, 0, 0.14, 'sine', 0.1, 680); tone(840, 0.03, 0.12, 'sine', 0.05); },
    success: () => { tone(520, 0, 0.12, 'sine', 0.14, 620); tone(780, 0.1, 0.16, 'sine', 0.14, 980); },
    error: () => { tone(220, 0, 0.18, 'sawtooth', 0.09, 140); },
    notify: () => { tone(900, 0, 0.09, 'triangle', 0.1); tone(1200, 0.09, 0.09, 'triangle', 0.08); },
  };

  window.playSound = function (name) {
    try {
      const fn = presets[name] || presets.click;
      fn();
    } catch (e) { /* ambiente sem áudio disponível — ignora silenciosamente */ }
  };

  // libera o AudioContext no primeiro gesto do usuário (política dos navegadores)
  const unlock = () => {
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume();
  };
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, unlock, { passive: true });
  });
})();
