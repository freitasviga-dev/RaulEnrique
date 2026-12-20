/* =========================================================
   ui.js — utilitários de interface compartilhados
   (efeito 3D "tilt", toasts e abertura/fechamento de modais)
   ========================================================= */
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function attachTilt(el, intensity) {
    if (reduceMotion || !el) return;
    const strength = intensity || 7;
    function onMove(e) {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(1000px) rotateX(${(-py * strength).toFixed(2)}deg) rotateY(${(px * strength).toFixed(2)}deg) translateZ(4px)`;
    }
    function onLeave() { el.style.transform = 'perspective(1000px) rotateX(0) rotateY(0)'; }
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
  }

  function attachTiltAll(selector, intensity) {
    document.querySelectorAll(selector).forEach((el) => attachTilt(el, intensity));
  }

  let toastWrap = null;
  function toast(message, kind) {
    if (!toastWrap) {
      toastWrap = document.createElement('div');
      toastWrap.className = 'toast-wrap';
      document.body.appendChild(toastWrap);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = message;
    toastWrap.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    if (window.playSound) window.playSound(kind === 'err' ? 'error' : kind === 'ok' ? 'success' : 'notify');
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 350);
    }, 3600);
  }

  function openModal(backdropEl) {
    if (!backdropEl) return;
    backdropEl.classList.remove('hidden');
    requestAnimationFrame(() => backdropEl.classList.add('open'));
    if (window.playSound) window.playSound('open');
  }
  function closeModal(backdropEl) {
    if (!backdropEl) return;
    backdropEl.classList.remove('open');
    setTimeout(() => backdropEl.classList.add('hidden'), 250);
  }

  window.UI = { attachTilt, attachTiltAll, toast, openModal, closeModal };
})();
