// Efeito 3D leve nos cards: inclinação ao passar o mouse (desktop) ou
// ao tocar (tablet/celular), seguindo a lógica de "profundidade" do
// tema grafite & ouro. Não depende de nenhuma biblioteca.

const MAX_TILT = 7; // graus

function applyTilt(card, clientX, clientY) {
  const rect = card.getBoundingClientRect();
  const px = (clientX - rect.left) / rect.width;
  const py = (clientY - rect.top) / rect.height;
  const rotateY = (px - 0.5) * MAX_TILT * 2;
  const rotateX = (0.5 - py) * MAX_TILT * 2;
  card.style.setProperty("--rx", `${rotateX}deg`);
  card.style.setProperty("--ry", `${rotateY}deg`);
  card.style.setProperty("--mx", `${px * 100}%`);
  card.style.setProperty("--my", `${py * 100}%`);
}

function resetTilt(card) {
  card.style.setProperty("--rx", "0deg");
  card.style.setProperty("--ry", "0deg");
}

export function initTilt() {
  document.querySelectorAll(".card").forEach((card) => {
    if (card.dataset.tiltInit) return;
    card.dataset.tiltInit = "1";

    // Mouse: segue o ponteiro continuamente.
    card.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      applyTilt(card, e.clientX, e.clientY);
    });
    card.addEventListener("pointerleave", () => resetTilt(card));

    // Toque: inclina rapidinho no ponto tocado e volta ao normal.
    card.addEventListener(
      "pointerdown",
      (e) => {
        if (e.pointerType !== "touch") return;
        applyTilt(card, e.clientX, e.clientY);
        setTimeout(() => resetTilt(card), 260);
      },
      { passive: true }
    );
  });
}

// As páginas já renderizam os cards no HTML antes deste módulo rodar,
// então uma chamada inicial basta. Se alguma tela montar cards depois
// (ex: listas carregadas via Firestore), ela pode chamar initTilt() de novo.
initTilt();
