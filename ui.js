/* =========================================================
   ui.js — tilt 3D, toasts, modais e campos de senha com olho
   ========================================================= */
(function(){
  const EYE_OPEN = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const EYE_CLOSED = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3l18 18"/><path d="M10.6 5.2A10.6 10.6 0 0 1 12 5c7 0 11 7 11 7a18 18 0 0 1-4 4.6M6.5 6.9A18 18 0 0 0 1 12s4 7 11 7c1.4 0 2.7-.2 3.9-.6"/><path d="M9.5 9.8a3 3 0 0 0 4.2 4.2"/></svg>`;

  /* ---------- TILT 3D ---------- */
  function attachTilt(el){
    if (!el || el.dataset.tiltBound) return;
    el.dataset.tiltBound = "1";
    const strength = 7;
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-py*strength).toFixed(2)}deg) rotateY(${(px*strength).toFixed(2)}deg) translateZ(0)`;
    });
    el.addEventListener("mouseleave", () => { el.style.transform = ""; });
  }
  function attachTiltAll(selector){
    document.querySelectorAll(selector || ".tilt").forEach(attachTilt);
  }

  /* ---------- TOAST ---------- */
  function toast(message, kind){
    const wrap = document.getElementById("toastWrap");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.textContent = message;
    wrap.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 350);
    }, 3600);
  }

  /* ---------- MODAL ---------- */
  function openModal(id){
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add("open");
  }
  function closeModal(id){
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("open");
  }
  document.addEventListener("click", (e) => {
    if (e.target.classList && e.target.classList.contains("modal-backdrop")){
      e.target.classList.remove("open");
    }
  });

  /* ---------- PASSWORD TOGGLE (olho) ---------- */
  function attachPasswordToggles(){
    document.querySelectorAll('input[type="password"]').forEach(input => {
      if (input.dataset.pwToggled) return;
      input.dataset.pwToggled = "1";
      let wrap = input.parentElement;
      if (!wrap || !wrap.classList.contains("pw-wrap")){
        wrap = document.createElement("div");
        wrap.className = "pw-wrap";
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pw-toggle";
      btn.setAttribute("aria-label","Mostrar senha");
      btn.innerHTML = EYE_CLOSED;
      wrap.appendChild(btn);
      btn.addEventListener("click", () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.innerHTML = show ? EYE_OPEN : EYE_CLOSED;
        btn.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
        window.playSound && window.playSound("click");
      });
    });
  }

  window.UI = { attachTilt, attachTiltAll, toast, openModal, closeModal, attachPasswordToggles };
})();
