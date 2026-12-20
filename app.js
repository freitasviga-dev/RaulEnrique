/* =========================================================
   app.js — lógica do site do cliente (index.html)
   ========================================================= */
import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, addDoc, collection,
  query, where, getDocs, runTransaction, serverTimestamp, arrayUnion,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

/* --------------------------- configurações / fallback --------------------------- */
const GOOGLE_REVIEW_URL = "https://share.google/83p4Nedt1tdauYiOr";
const WHATSAPP_NUMBER = "5583981370049";

const DEFAULT_SERVICES = [
  { id: "avaliacao", name: "Avaliação e Ajuste Completo", price: 150, description: "Anamnese, testes ortopédicos e ajuste vertebral padrão.", active: true },
  { id: "express", name: "Sessão Express de Manutenção", price: 110, description: "Foco em travamentos pontuais ou retornos rápidos, mantendo o giro da agenda.", active: true },
  { id: "protocolo", name: "Protocolo Integrado de Reabilitação", price: 220, description: "Maior tempo de sessão, exercícios combinados e acompanhamento do quadro clínico.", active: true },
];
const DEFAULT_SCHEDULE = {
  workDays: [1, 2, 3, 4, 5, 6],
  timeSlots: ["08:00", "09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00"],
  blockedDates: [],
};

/* --------------------------- estado --------------------------- */
let currentUser = null;
let currentProfile = null;
let services = DEFAULT_SERVICES;
let schedule = DEFAULT_SCHEDULE;
let selectedService = null;
let selectedDate = null;
let selectedTime = null;

const $ = (id) => document.getElementById(id);
const brl = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",");
const fmtDatePt = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

/* --------------------------- efeito 3D nos cartões estáticos --------------------------- */
if (window.UI) window.UI.attachTiltAll(".tilt");

/* --------------------------- tabs login/cadastro --------------------------- */
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    window.playSound && window.playSound("click");
    if (tab.dataset.tab === "login") {
      $("loginForm").classList.remove("hidden");
      $("registerForm").classList.add("hidden");
    } else {
      $("registerForm").classList.remove("hidden");
      $("loginForm").classList.add("hidden");
    }
  });
});

/* --------------------------- botões avaliar no Google --------------------------- */
["googleReviewBtnAuth", "googleReviewBtnDash", "googleReviewBtnFooter"].forEach((id) => {
  const el = $(id);
  if (el) el.addEventListener("click", () => {
    window.playSound && window.playSound("click");
    window.open(GOOGLE_REVIEW_URL, "_blank", "noopener");
  });
});

/* --------------------------- login --------------------------- */
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("loginSubmit");
  const spinner = btn.querySelector(".spinner");
  $("loginError").textContent = "";
  btn.disabled = true; spinner.classList.remove("hidden");
  try {
    await signInWithEmailAndPassword(auth, $("loginEmail").value.trim(), $("loginPassword").value);
    window.playSound && window.playSound("success");
    e.target.reset();
  } catch (err) {
    $("loginError").textContent = traduzErro(err);
    window.playSound && window.playSound("error");
  } finally {
    btn.disabled = false; spinner.classList.add("hidden");
  }
});

/* --------------------------- cadastro --------------------------- */
$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("registerSubmit");
  const spinner = btn.querySelector(".spinner");
  $("registerError").textContent = "";
  btn.disabled = true; spinner.classList.remove("hidden");
  try {
    const email = $("regEmail").value.trim();
    const cred = await createUserWithEmailAndPassword(auth, email, $("regPassword").value);
    await setDoc(doc(db, "users", cred.user.uid), {
      name: $("regName").value.trim(),
      height: Number($("regHeight").value),
      weight: Number($("regWeight").value),
      age: Number($("regAge").value),
      email,
      questionnaireDone: false,
      createdAt: serverTimestamp(),
    });
    window.playSound && window.playSound("success");
    e.target.reset();
  } catch (err) {
    $("registerError").textContent = traduzErro(err);
    window.playSound && window.playSound("error");
  } finally {
    btn.disabled = false; spinner.classList.add("hidden");
  }
});

function traduzErro(err) {
  const c = err.code || "";
  if (c.includes("email-already-in-use")) return "Este e-mail já está cadastrado. Tente entrar.";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "E-mail ou senha incorretos.";
  if (c.includes("weak-password")) return "A senha precisa ter pelo menos 6 caracteres.";
  if (c.includes("invalid-email")) return "E-mail inválido.";
  return "Não foi possível concluir. Tente novamente em instantes.";
}

/* --------------------------- logout --------------------------- */
$("logoutBtn").addEventListener("click", () => signOut(auth));

/* --------------------------- troca de view conforme login --------------------------- */
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user) {
    $("authView").classList.remove("hidden");
    $("dashView").classList.add("hidden");
    return;
  }
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) { await signOut(auth); return; }
  currentProfile = snap.data();

  $("authView").classList.add("hidden");
  $("dashView").classList.remove("hidden");
  $("welcomeName").textContent = (currentProfile.name || "").split(" ")[0] || "paciente";

  await Promise.all([loadServices(), loadSchedule(), loadPromotions()]);
  renderServices();

  if (!currentProfile.questionnaireDone) {
    UI.openModal($("questModal"));
  }
});

/* --------------------------- questionário (uma única vez) --------------------------- */
const q4 = $("q4");
q4.addEventListener("input", () => { $("q4Val").textContent = q4.value; });

$("questForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("questSubmit");
  const spinner = btn.querySelector(".spinner");
  $("questError").textContent = "";
  btn.disabled = true; spinner.classList.remove("hidden");
  try {
    const answers = {
      motivo: $("q1").value.trim(),
      onde: $("q2").value.trim(),
      principaisDores: $("q3").value.trim(),
      intensidade: Number($("q4").value),
      dificuldadeMovimento: $("q5").value.trim(),
      obs: $("qObs").value.trim(),
      respondidoEm: serverTimestamp(),
    };
    await setDoc(doc(db, "users", currentUser.uid), {
      questionnaire: answers,
      questionnaireDone: true,
    }, { merge: true });
    currentProfile.questionnaireDone = true;
    currentProfile.questionnaire = answers;
    UI.closeModal($("questModal"));
    UI.toast("Ficha salva. Agora é só escolher seu horário!", "ok");
  } catch (err) {
    $("questError").textContent = "Não foi possível salvar. Tente novamente.";
    window.playSound && window.playSound("error");
  } finally {
    btn.disabled = false; spinner.classList.add("hidden");
  }
});

/* --------------------------- carregar configs (serviços / agenda / promoções) --------------------------- */
async function loadServices() {
  try {
    const snap = await getDoc(doc(db, "config", "services"));
    services = (snap.exists() && Array.isArray(snap.data().list) && snap.data().list.length)
      ? snap.data().list.filter((s) => s.active !== false)
      : DEFAULT_SERVICES;
  } catch { services = DEFAULT_SERVICES; }
}

async function loadSchedule() {
  try {
    const snap = await getDoc(doc(db, "config", "schedule"));
    schedule = snap.exists() ? { ...DEFAULT_SCHEDULE, ...snap.data() } : DEFAULT_SCHEDULE;
  } catch { schedule = DEFAULT_SCHEDULE; }
}

async function loadPromotions() {
  const wrap = $("promoStrip");
  wrap.innerHTML = "";
  try {
    const snap = await getDoc(doc(db, "config", "promotions"));
    const list = snap.exists() ? (snap.data().list || []).filter((p) => p.active) : [];
    if (!list.length) return;
    list.forEach((p) => {
      const div = document.createElement("div");
      div.className = "glass pay-notice tilt";
      div.style.marginTop = "18px";
      div.innerHTML = `<b>${escapeHtml(p.title)}</b><br>${escapeHtml(p.description || "")}`;
      wrap.appendChild(div);
      UI.attachTilt(div, 3);
    });
  } catch { /* silencioso */ }
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

/* --------------------------- serviços --------------------------- */
function renderServices() {
  const grid = $("servicesGrid");
  grid.innerHTML = "";
  $("servicesCount").textContent = services.length + (services.length === 1 ? " serviço" : " serviços");
  services.forEach((s) => {
    const card = document.createElement("div");
    card.className = "glass service-card tilt";
    card.innerHTML = `
      <div class="glass-glint"></div>
      <h3>${escapeHtml(s.name)}</h3>
      <div class="price">${brl(s.price)}</div>
      <p>${escapeHtml(s.description || "")}</p>`;
    card.addEventListener("click", () => selectService(s, card));
    grid.appendChild(card);
    UI.attachTilt(card, 5);
  });
}

function selectService(service, cardEl) {
  selectedService = service;
  document.querySelectorAll(".service-card").forEach((c) => c.classList.remove("selected"));
  cardEl.classList.add("selected");
  window.playSound && window.playSound("click");
  $("bookingSectionTitle").classList.remove("hidden");
  $("bookingGrid").classList.remove("hidden");
  $("bookingGrid").scrollIntoView({ behavior: "smooth", block: "start" });
  selectedTime = null;
  renderSlots();
  updateSummary();
}

/* --------------------------- data e horários --------------------------- */
const dateInput = $("dateInput");
const today = new Date();
dateInput.min = today.toISOString().slice(0, 10);

dateInput.addEventListener("change", async () => {
  const val = dateInput.value;
  if (!val) return;
  const day = new Date(val + "T12:00:00").getDay();
  if (!schedule.workDays.includes(day)) {
    UI.toast("Não atendemos nesse dia da semana. Escolha outra data.", "err");
    dateInput.value = "";
    selectedDate = null;
    renderSlots();
    return;
  }
  if ((schedule.blockedDates || []).includes(val)) {
    UI.toast("Esta data não está disponível. Escolha outra.", "err");
    dateInput.value = "";
    selectedDate = null;
    renderSlots();
    return;
  }
  selectedDate = val;
  selectedTime = null;
  await renderSlots();
  updateSummary();
});

async function renderSlots() {
  const wrap = $("slotsWrap");
  wrap.innerHTML = "";
  if (!selectedDate) {
    wrap.innerHTML = '<p class="muted">Selecione uma data para ver os horários.</p>';
    return;
  }
  let taken = [];
  try {
    const availSnap = await getDoc(doc(db, "availability", selectedDate));
    taken = availSnap.exists() ? (availSnap.data().taken || []) : [];
  } catch { taken = []; }

  schedule.timeSlots.forEach((t) => {
    const btn = document.createElement("div");
    const isTaken = taken.includes(t);
    btn.className = "slot" + (isTaken ? " taken" : "");
    btn.textContent = t;
    if (!isTaken) {
      btn.addEventListener("click", () => {
        selectedTime = t;
        document.querySelectorAll(".slot").forEach((s) => s.classList.remove("selected"));
        btn.classList.add("selected");
        window.playSound && window.playSound("click");
        updateSummary();
      });
    }
    wrap.appendChild(btn);
  });
}

/* --------------------------- resumo + confirmação --------------------------- */
function updateSummary() {
  const box = $("summaryBox");
  const btn = $("confirmBookingBtn");
  if (!selectedService || !selectedDate || !selectedTime) {
    box.innerHTML = '<p class="muted">Selecione serviço, data e horário.</p>';
    btn.disabled = true;
    return;
  }
  const half = selectedService.price / 2;
  box.innerHTML = `
    <div class="summary-line"><span>Serviço</span><b>${escapeHtml(selectedService.name)}</b></div>
    <div class="summary-line"><span>Data</span><b>${fmtDatePt(selectedDate)}</b></div>
    <div class="summary-line"><span>Horário</span><b>${selectedTime}</b></div>
    <div class="summary-total"><span>Total</span><span class="amt">${brl(selectedService.price)}</span></div>
    <p class="hint" style="margin-top:10px;">Sinal para confirmar: ${brl(half)} (50%)</p>
  `;
  btn.disabled = false;
}

$("confirmBookingBtn").addEventListener("click", () => {
  if (!selectedService || !selectedDate || !selectedTime) return;
  window.playSound && window.playSound("open");
  const half = selectedService.price / 2;
  $("confirmModalTitle").textContent = "Revise seu agendamento";
  $("confirmModalBody").innerHTML = `
    <div class="summary-line"><span>Paciente</span><b>${escapeHtml(currentProfile.name)}</b></div>
    <div class="summary-line"><span>Serviço</span><b>${escapeHtml(selectedService.name)}</b></div>
    <div class="summary-line"><span>Data</span><b>${fmtDatePt(selectedDate)}</b></div>
    <div class="summary-line"><span>Horário</span><b>${selectedTime}</b></div>
    <div class="summary-total"><span>Valor total</span><span class="amt">${brl(selectedService.price)}</span></div>
    <div class="pay-notice">
      Para confirmar sua vaga é necessário o envio de <b>50% do valor (${brl(half)})</b> referente à consulta/plano contratado.
      Ao concluir, vamos preparar uma mensagem para você enviar no WhatsApp e combinar o pagamento diretamente.
    </div>
    <button class="btn btn-accent btn-block" id="finalConfirmBtn" style="margin-top:18px;">Concluir e abrir WhatsApp</button>
  `;
  UI.openModal($("confirmModal"));
  $("finalConfirmBtn").addEventListener("click", finalizeBooking);
});

$("confirmModalClose").addEventListener("click", () => UI.closeModal($("confirmModal")));

async function finalizeBooking() {
  const btn = $("finalConfirmBtn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Enviando...';
  try {
    // transação: garante que o horário não foi tomado por outra pessoa nesse meio tempo
    await runTransaction(db, async (tx) => {
      const availRef = doc(db, "availability", selectedDate);
      const availSnap = await tx.get(availRef);
      const taken = availSnap.exists() ? (availSnap.data().taken || []) : [];
      if (taken.includes(selectedTime)) throw new Error("SLOT_TAKEN");
      tx.set(availRef, { taken: arrayUnion(selectedTime) }, { merge: true });
    });

    const obs = $("bookingObs").value.trim();
    await addDoc(collection(db, "appointments"), {
      uid: currentUser.uid,
      userName: currentProfile.name,
      userEmail: currentProfile.email,
      service: selectedService.name,
      price: selectedService.price,
      date: selectedDate,
      time: selectedTime,
      obs,
      status: "pendente",
      createdAt: serverTimestamp(),
    });

    const half = selectedService.price / 2;
    const msg = `Olá! Gostaria de confirmar meu agendamento 🦴\n\n` +
      `*Serviço:* ${selectedService.name}\n` +
      `*Data:* ${fmtDatePt(selectedDate)}\n` +
      `*Horário:* ${selectedTime}\n` +
      `*Valor total:* ${brl(selectedService.price)}\n` +
      `*Sinal (50%):* ${brl(half)}\n\n` +
      `*Paciente:* ${currentProfile.name}\n` +
      `*E-mail:* ${currentProfile.email}\n` +
      (obs ? `*Observações:* ${obs}\n\n` : "\n") +
      `Aguardo as instruções para envio do pagamento. Obrigado!`;
    const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;

    window.playSound && window.playSound("success");
    $("confirmModalTitle").textContent = "Agendamento registrado! ✅";
    $("confirmModalBody").innerHTML = `
      <p>Falta pouco! Toque no botão abaixo para abrir o WhatsApp com a mensagem já pronta e combinar o pagamento do sinal.</p>
      <a class="btn btn-accent btn-block" href="${waUrl}" target="_blank" rel="noopener">Abrir WhatsApp</a>
      <button class="btn btn-ghost btn-block" id="closeAfterBooking" style="margin-top:10px;">Fechar</button>
    `;
    $("closeAfterBooking").addEventListener("click", () => {
      UI.closeModal($("confirmModal"));
      resetBookingSelection();
    });

    selectedService = null; selectedTime = null;
  } catch (err) {
    if (err.message === "SLOT_TAKEN") {
      UI.toast("Esse horário acabou de ser reservado. Escolha outro.", "err");
      UI.closeModal($("confirmModal"));
      renderSlots();
    } else {
      UI.toast("Não foi possível concluir o agendamento. Tente novamente.", "err");
      btn.disabled = false;
      btn.textContent = "Concluir e abrir WhatsApp";
    }
  }
}

function resetBookingSelection() {
  document.querySelectorAll(".service-card").forEach((c) => c.classList.remove("selected"));
  $("bookingSectionTitle").classList.add("hidden");
  $("bookingGrid").classList.add("hidden");
  $("dateInput").value = "";
  $("bookingObs").value = "";
  selectedDate = null; selectedTime = null;
  renderSlots();
  updateSummary();
}
