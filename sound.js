/* =========================================================
   sound.js — efeitos sonoros sintetizados (sem arquivos de áudio)
   Som "gostoso de ouvir", desbloqueado a partir do 1º toque em
   QUALQUER lugar do site (capture-phase, document-level).
   ========================================================= */
(function(){
  let ctx = null;
  let master = null;
  let unlocked = false;

  function ensureCtx(){
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    return ctx;
  }

  function silentBlip(){
    try{
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
    }catch(e){ /* ignore */ }
  }

  function unlock(){
    const c = ensureCtx();
    if (!c) return;
    if (c.state === "suspended"){
      c.resume().then(() => { unlocked = true; silentBlip(); });
    }else{
      unlocked = true; silentBlip();
    }
  }

  ["pointerdown","touchstart","mousedown","keydown"].forEach(evt => {
    document.addEventListener(evt, unlock, { capture:true, passive:true });
  });

  function tone(freq, duration, type, startGain, opts){
    const c = ensureCtx();
    if (!c) return;
    const run = () => {
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (opts && opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(startGain, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain); gain.connect(master);
      osc.start(now); osc.stop(now + duration + 0.05);
    };
    if (c.state === "suspended"){ c.resume().then(run); } else { run(); }
  }

  const PRESETS = {
    click:   () => tone(760, 0.10, "sine", 0.10),
    select:  () => { tone(620, 0.09, "sine", 0.09); setTimeout(() => tone(880, 0.12, "sine", 0.08), 55); },
    open:    () => tone(520, 0.16, "sine", 0.09, { glideTo: 720 }),
    success: () => { tone(660, 0.1, "sine", 0.1); setTimeout(() => tone(990, 0.18, "sine", 0.1), 90); },
    err:     () => tone(220, 0.22, "sine", 0.1, { glideTo: 160 })
  };

  window.playSound = function(name){
    const fn = PRESETS[name] || PRESETS.click;
    try{ fn(); }catch(e){ /* áudio indisponível neste dispositivo */ }
  };

  /* clique discreto em botões genéricos que não disparam um som próprio
     (evita tocar duas vezes em elementos que já chamam playSound manualmente) */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, .tab");
    if (el && !el.dataset.sound) window.playSound("click");
  }, false);
})();
