import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, addDoc, collection, query, where, getDocs,
  runTransaction, serverTimestamp, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

/* ---------------- defaults (usados até o admin salvar configs reais) ---------------- */
const DEFAULT_SERVICES = [
  { id:"avaliacao", name:"Avaliação e Ajuste Completo", price:150, desc:"Anamnese, testes ortopédicos e ajuste vertebral padrão.", minSessions:0 },
  { id:"express", name:"Sessão Express de Manutenção", price:110, desc:"Foco em travamentos pontuais ou retornos rápidos.", minSessions:0 },
  { id:"reabilitacao", name:"Protocolo Integrado de Reabilitação", price:220, desc:"Maior tempo de sessão, exercícios combinados e acompanhamento.", minSessions:0 }
];
const DEFAULT_SCHEDULE = { weekdayTimeSlots:{0:[],1:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],2:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],3:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],4:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],5:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],6:[]}, bufferMinutes:0, availableDates:{} };
const STATUS_LABELS = { pendente:"Pendente", confirmado:"Confirmado", concluida:"Finalizada", cancelado:"Cancelado" };
const WEEKDAY_SHORT = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const MONTH_NAMES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];

export const PAIN_LOCATIONS = ["Cervical/pescoço","Torácica/costa","Lombar","Sacro","Ombro","Tálus/tornozelo","Punho","Cotovelo"];
export const MOVEMENT_DIFFICULTIES = ["Abaixar","Virar o pescoço","Levantar os braços","Andar/correr"];

let currentUser = null;
let servicesState = DEFAULT_SERVICES;
let scheduleState = DEFAULT_SCHEDULE;
let discountTiers = [];
let selectedService = null;
let selectedDate = null;
let selectedTime = null;
let takenForDate = [];
let concludedCount = 0;
let cliWeekOffset = 0;
let selectedPainLocations = new Set();
let selectedDifficulties = new Set();

const $ = (id) => document.getElementById(id);
function toDateStr(d){ return d.toISOString().slice(0,10); }
function todayStr(){ return toDateStr(new Date()); }
function fmtBR(dateStr){ const [y,m,d] = dateStr.split("-"); return `${d}/${m}/${y}`; }
function money(v){ return "R$ " + Number(v||0).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2}); }

/* altura: aceita "1,70", "1.70" ou "170" e devolve sempre em centímetros */
function parseHeightToCm(raw){
  if (raw == null) return null;
  const cleaned = String(raw).trim().replace(",", ".");
  const n = parseFloat(cleaned);
  if (!isFinite(n) || n <= 0) return null;
  return n <= 3 ? Math.round(n * 100) : Math.round(n);
}

/* ======================= TABS / AUTH FORMS ======================= */
$("tabLogin").addEventListener("click", () => switchTab("login"));
$("tabRegister").addEventListener("click", () => switchTab("register"));
$("goRegister").addEventListener("click", () => switchTab("register"));
function switchTab(which){
  const isLogin = which === "login";
  $("tabLogin").classList.toggle("active", isLogin);
  $("tabRegister").classList.toggle("active", !isLogin);
  $("loginForm").classList.toggle("hidden", !isLogin);
  $("registerForm").classList.toggle("hidden", isLogin);
  $("authSwitchHint").innerHTML = isLogin
    ? `Ainda não tem conta? <span class="link-btn" id="goRegister2">Criar conta</span>`
    : `Já tem conta? <span class="link-btn" id="goLogin2">Entrar</span>`;
  const g2 = $("goRegister2"); if (g2) g2.addEventListener("click", () => switchTab("register"));
  const l2 = $("goLogin2"); if (l2) l2.addEventListener("click", () => switchTab("login"));
}

function traduzErro(code){
  const map = {
    "auth/invalid-email":"E-mail inválido.",
    "auth/user-not-found":"Não encontramos uma conta com esse e-mail.",
    "auth/wrong-password":"Senha incorreta.",
    "auth/invalid-credential":"E-mail ou senha incorretos.",
    "auth/email-already-in-use":"Já existe uma conta com esse e-mail.",
    "auth/weak-password":"A senha precisa ter pelo menos 6 caracteres.",
    "auth/too-many-requests":"Muitas tentativas. Tente novamente em instantes."
  };
  return map[code] || "Ocorreu um erro. Tente novamente.";
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginError").textContent = "";
  const email = $("loginEmail").value.trim();
  const pass = $("loginPassword").value;
  $("loginSubmitBtn").disabled = true;
  try{
    await signInWithEmailAndPassword(auth, email, pass);
    $("loginForm").reset();
  }catch(err){
    $("loginError").textContent = traduzErro(err.code);
    window.UI && window.UI.toast(traduzErro(err.code), "err");
  }finally{
    $("loginSubmitBtn").disabled = false;
  }
});

$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("registerError").textContent = "";
  const name = $("regName").value.trim();
  const age = Number($("regAge").value);
  const height = parseHeightToCm($("regHeight").value);
  const weight = Number($("regWeight").value);
  const email = $("regEmail").value.trim();
  const pass = $("regPassword").value;
  if (!height){
    $("registerError").textContent = "Informe sua altura (ex: 1,70 ou 170).";
    window.UI && window.UI.toast("Altura inválida. Use algo como 1,70 ou 170.", "err");
    return;
  }
  $("registerSubmitBtn").disabled = true;
  try{
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    await setDoc(doc(db, "users", cred.user.uid), {
      name, age, height, weight, email,
      questionnaireDone:false,
      blocked:false,
      createdAt: serverTimestamp()
    });
    $("registerForm").reset();
  }catch(err){
    $("registerError").textContent = traduzErro(err.code);
    window.UI && window.UI.toast(traduzErro(err.code), "err");
  }finally{
    $("registerSubmitBtn").disabled = false;
  }
});

$("logoutBtn").addEventListener("click", () => signOut(auth));

/* Galeria/depoimentos e "sobre mim" são públicos — precisam aparecer já na tela de
   login/cadastro, para quem ainda nem criou conta (ex: visitante vindo do Instagram).
   Por isso são carregados aqui, fora do login, assim que o site abre. */
loadPublicConfig();

/* ======================= AUTH STATE ======================= */
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user){
    $("authView").classList.remove("hidden");
    $("dashView").classList.add("hidden");
    return;
  }

  const snap = await getDoc(doc(db, "users", user.uid));
  const data = snap.exists() ? snap.data() : {};

  if (data.blocked){
    window.UI && window.UI.toast("Esse cadastro foi removido pelo administrador. Crie uma nova conta para continuar.", "err");
    await signOut(auth);
    return;
  }

  $("authView").classList.add("hidden");
  $("dashView").classList.remove("hidden");
  $("clientFirstName").textContent = (data.name || "").split(" ")[0] || "paciente";

  if (!data.questionnaireDone){
    openQuestionnaireModal(null);
  }

  await Promise.all([ loadServices(), loadSchedule(), loadDiscounts(), loadPublicConfig(), loadHistory(), loadNotification() ]);
  renderClientCalendar();
  if (window.UI){ window.UI.attachTiltAll(".tilt"); window.UI.attachPasswordToggles(); }
});

/* ======================= QUESTIONÁRIO (editável) ======================= */
const q3 = $("q3");
q3.addEventListener("input", () => { $("q3Val").textContent = q3.value; });

function renderChoiceGroup(containerId, options, selectedSet){
  const wrap = $(containerId);
  wrap.innerHTML = "";
  options.forEach(opt => {
    const chip = document.createElement("div");
    chip.className = "choice-chip" + (selectedSet.has(opt) ? " picked" : "");
    chip.textContent = opt;
    chip.addEventListener("click", () => {
      window.playSound && window.playSound("click");
      if (selectedSet.has(opt)) selectedSet.delete(opt); else selectedSet.add(opt);
      chip.classList.toggle("picked");
    });
    wrap.appendChild(chip);
  });
}

function openQuestionnaireModal(existing){
  selectedPainLocations = new Set(existing && Array.isArray(existing.localDor) ? existing.localDor : []);
  selectedDifficulties = new Set(existing && Array.isArray(existing.dificuldade) ? existing.dificuldade : []);
  renderChoiceGroup("q2Group", PAIN_LOCATIONS, selectedPainLocations);
  renderChoiceGroup("q4Group", MOVEMENT_DIFFICULTIES, selectedDifficulties);
  $("q1").value = existing ? (existing.motivo || "") : "";
  $("q3").value = existing ? (existing.intensidade ?? 5) : 5;
  $("q3Val").textContent = $("q3").value;
  $("q5").value = existing ? (existing.obs || "") : "";
  $("q2Error").textContent = ""; $("q4Error").textContent = "";
  window.UI && window.UI.openModal("questModal");
}

$("editQuestBtn").addEventListener("click", async () => {
  if (!currentUser) return;
  try{
    const snap = await getDoc(doc(db,"users",currentUser.uid));
    const data = snap.exists() ? snap.data() : {};
    openQuestionnaireModal(data.questionnaire || null);
  }catch(e){ window.UI.toast("Não foi possível carregar suas respostas.", "err"); }
});

$("questForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  $("q2Error").textContent = ""; $("q4Error").textContent = "";
  if (!selectedPainLocations.size){ $("q2Error").textContent = "Marque ao menos um local de dor."; window.UI.toast("Marque ao menos um local de dor.", "err"); return; }
  if (!selectedDifficulties.size){ $("q4Error").textContent = "Marque ao menos uma dificuldade."; window.UI.toast("Marque ao menos uma dificuldade de movimento.", "err"); return; }

  $("questSubmitBtn").disabled = true;
  try{
    await setDoc(doc(db, "users", currentUser.uid), {
      questionnaireDone: true,
      questionnaire: {
        motivo: $("q1").value.trim(),
        localDor: Array.from(selectedPainLocations),
        intensidade: Number($("q3").value),
        dificuldade: Array.from(selectedDifficulties),
        obs: $("q5").value.trim(),
        respondidoEm: serverTimestamp()
      }
    }, { merge:true });
    window.UI && window.UI.closeModal("questModal");
    window.UI && window.UI.toast("Obrigado! Suas informações foram registradas.", "ok");
  }catch(err){
    window.UI && window.UI.toast("Não foi possível salvar. Tente novamente.", "err");
  }finally{
    $("questSubmitBtn").disabled = false;
  }
});

/* ======================= SERVIÇOS / PROMOÇÕES ======================= */
async function loadServices(){
  try{
    const snap = await getDoc(doc(db,"config","services"));
    servicesState = (snap.exists() && Array.isArray(snap.data().items) && snap.data().items.length) ? snap.data().items : DEFAULT_SERVICES;
  }catch(e){ servicesState = DEFAULT_SERVICES; }
  renderServices();

  try{
    const promoSnap = await getDoc(doc(db,"config","promotions"));
    const promo = promoSnap.exists() ? promoSnap.data() : null;
    $("promoLine").textContent = (promo && promo.text) ? "🎁 " + promo.text : "";
  }catch(e){ /* silencioso */ }
}

function priceForService(svc){
  const sessionNumber = concludedCount + 1;
  const tier = getDiscountTier(sessionNumber);
  const original = svc.price;
  const final = tier ? +(original * (1 - tier.percent/100)).toFixed(2) : original;
  return { sessionNumber, tier, original, final };
}

function renderServices(){
  const wrap = $("servicesGrid");
  wrap.innerHTML = "";
  servicesState.forEach(s => {
    const locked = (s.minSessions || 0) > concludedCount;
    const priced = priceForService(s);
    const card = document.createElement("div");
    card.className = "glass service-card tilt" + (selectedService && selectedService.id === s.id ? " selected" : "") + (locked ? " locked" : "");
    card.setAttribute("data-tilt","");
    card.innerHTML = `<div class="glass-glint"></div><h3>${s.name}</h3><div class="price">${money(s.price)}</div><p>${s.desc || ""}</p>` +
      (locked ? `<p class="lock-note">🔒 Disponível a partir da ${(s.minSessions)+1}ª sessão (você já tem ${concludedCount} concluída${concludedCount===1?"":"s"})</p>` : "") +
      (!locked && priced.tier ? `<div class="svc-discount">🎉 ${priced.tier.label || priced.tier.percent + "% off"} na sua ${priced.sessionNumber}ª sessão</div>` : "");
    card.addEventListener("click", () => {
      if (locked){
        window.playSound && window.playSound("err");
        window.UI.toast(`Esse serviço libera a partir da ${(s.minSessions)+1}ª sessão.`, "err");
        return;
      }
      selectedService = s;
      window.playSound && window.playSound("select");
      renderServices();
      updateSummary();
    });
    wrap.appendChild(card);
  });
  if (window.UI) window.UI.attachTiltAll(".service-card.tilt");
}

/* ======================= AGENDA (admin-controlled) ======================= */
async function loadSchedule(){
  try{
    const snap = await getDoc(doc(db,"config","schedule"));
    scheduleState = snap.exists() ? Object.assign({}, DEFAULT_SCHEDULE, snap.data()) : DEFAULT_SCHEDULE;
    if (!scheduleState.weekdayTimeSlots) scheduleState.weekdayTimeSlots = DEFAULT_SCHEDULE.weekdayTimeSlots;
  }catch(e){ scheduleState = DEFAULT_SCHEDULE; }
}

async function loadDiscounts(){
  try{
    const snap = await getDoc(doc(db,"config","discounts"));
    discountTiers = (snap.exists() && Array.isArray(snap.data().tiers)) ? snap.data().tiers.slice(0,3) : [];
  }catch(e){ discountTiers = []; }
}

function getDiscountTier(sessionNumber){
  return discountTiers.find(t => Number(t.session) === sessionNumber) || null;
}

/* ======================= NOTIFICAÇÃO DO ADMIN ======================= */
async function loadNotification(){
  try{
    const qy = query(collection(db,"notifications"), orderBy("createdAt","desc"), limit(1));
    const snap = await getDocs(qy);
    if (snap.empty) return;
    const d = snap.docs[0];
    const data = d.data();
    const dismissedId = localStorage.getItem("dismissedNotifId");
    if (dismissedId === d.id) return;
    $("noticeText").textContent = data.text || "";
    $("noticeBanner").classList.remove("hidden");
    $("noticeCloseBtn").onclick = () => {
      try{ localStorage.setItem("dismissedNotifId", d.id); }catch(e){}
      $("noticeBanner").classList.add("hidden");
    };
  }catch(e){ /* silencioso */ }
}

/* ---- calendário do cliente: azul = disponível, verde = selecionado, vermelho = indisponível ---- */
function startOfWeek(dateObj){
  const d = new Date(dateObj);
  const day = d.getDay(); // 0=domingo
  d.setDate(d.getDate() - day);
  d.setHours(0,0,0,0);
  return d;
}

function renderClientCalendar(){
  const base = new Date();
  base.setDate(base.getDate() + cliWeekOffset * 7);
  const weekStart = startOfWeek(base);
  const grid = $("cliCalGrid");
  grid.innerHTML = "";
  const today = todayStr();

  const last = new Date(weekStart); last.setDate(last.getDate()+6);
  $("cliCalLabel").textContent = `${MONTH_NAMES[weekStart.getMonth()]}${weekStart.getMonth()!==last.getMonth() ? " / " + MONTH_NAMES[last.getMonth()] : ""}`;

  for (let i=0;i<7;i++){
    const d = new Date(weekStart); d.setDate(d.getDate()+i);
    const ds = toDateStr(d);
    const isPast = ds < today;
    const isAvailable = !!scheduleState.availableDates[ds];
    const cell = document.createElement("div");
    cell.className = "cal-day";
    if (isPast){ cell.classList.add("past"); }
    else if (selectedDate === ds){ cell.classList.add("cli-selected"); }
    else if (isAvailable){ cell.classList.add("cli-available"); }
    else { cell.classList.add("cli-unavailable"); }
    cell.innerHTML = `<span class="wd">${WEEKDAY_SHORT[d.getDay()]}</span><span class="dn">${d.getDate()}</span><span class="st"></span>`;
    cell.addEventListener("click", () => onClientDayClick(ds, isAvailable, isPast, cell));
    grid.appendChild(cell);
  }
}
$("cliCalPrev").addEventListener("click", () => { cliWeekOffset--; renderClientCalendar(); });
$("cliCalNext").addEventListener("click", () => { cliWeekOffset++; renderClientCalendar(); });

async function onClientDayClick(ds, isAvailable, isPast, cellEl){
  if (isPast) return;
  if (!isAvailable){
    window.playSound && window.playSound("err");
    window.UI && window.UI.toast("Dia indisponível. Escolha outra data destacada em azul.", "err");
    cellEl.classList.add("shake");
    setTimeout(() => cellEl.classList.remove("shake"), 450);
    return;
  }
  window.playSound && window.playSound("select");
  selectedDate = ds;
  selectedTime = null;
  renderClientCalendar();
  await renderSlots();
  updateSummary();
}

function slotsForDate(ds){
  const dow = new Date(ds + "T00:00:00").getDay();
  const map = scheduleState.weekdayTimeSlots || {};
  return map[dow] || map[String(dow)] || [];
}

async function renderSlots(){
  const wrap = $("slotsWrap");
  if (!selectedDate){ wrap.innerHTML = `<p class="muted">Selecione uma data primeiro.</p>`; return; }
  wrap.innerHTML = `<p class="muted">Carregando horários…</p>`;
  try{
    const snap = await getDoc(doc(db,"availability",selectedDate));
    takenForDate = (snap.exists() && Array.isArray(snap.data().taken)) ? snap.data().taken : [];
  }catch(e){ takenForDate = []; }

  const slots = slotsForDate(selectedDate);
  wrap.innerHTML = "";
  if (!slots.length){ wrap.innerHTML = `<p class="muted">Nenhum horário configurado para esse dia da semana.</p>`; return; }
  slots.slice().sort().forEach(t => {
    const isTaken = takenForDate.includes(t);
    const el = document.createElement("div");
    el.className = "slot" + (isTaken ? " taken" : "") + (selectedTime === t ? " selected" : "");
    el.textContent = t;
    if (!isTaken){
      el.addEventListener("click", () => {
        window.playSound && window.playSound("select");
        selectedTime = t;
        renderSlots();
        updateSummary();
      });
    }
    wrap.appendChild(el);
  });
}

/* ======================= RESUMO / PREÇO COM DESCONTO ======================= */
function computeBookingPrice(){
  if (!selectedService) return null;
  return priceForService(selectedService);
}

function updateSummary(){
  $("sumService").textContent = selectedService ? selectedService.name : "—";
  $("sumDate").textContent = selectedDate ? fmtBR(selectedDate) : "—";
  $("sumTime").textContent = selectedTime || "—";

  const priced = computeBookingPrice();
  const badge = $("sumDiscountBadge");
  const struck = $("sumPriceStruck");
  if (priced){
    $("sumSessionNum").textContent = priced.sessionNumber + "ª sessão";
    $("sumTotal").textContent = money(priced.final);
    if (priced.tier){
      struck.textContent = money(priced.original);
      struck.classList.remove("hidden");
      badge.textContent = `🎉 ${priced.tier.label || (priced.tier.percent + "% de desconto")}`;
      badge.classList.remove("hidden");
    }else{
      struck.classList.add("hidden");
      badge.classList.add("hidden");
    }
  }else{
    $("sumSessionNum").textContent = "—";
    $("sumTotal").textContent = "R$ 0";
    struck.classList.add("hidden");
    badge.classList.add("hidden");
  }
}

/* ======================= CONFIRMAR AGENDAMENTO ======================= */
$("confirmBookingBtn").addEventListener("click", () => {
  if (!selectedService){ window.playSound && window.playSound("err"); window.UI.toast("Escolha um serviço primeiro.", "err"); return; }
  if (!selectedDate){ window.playSound && window.playSound("err"); window.UI.toast("Escolha uma data para a sessão.", "err"); return; }
  if (!selectedTime){ window.playSound && window.playSound("err"); window.UI.toast("Falta escolher o horário.", "err"); return; }

  const priced = computeBookingPrice();
  $("cfService").textContent = selectedService.name;
  $("cfDate").textContent = fmtBR(selectedDate);
  $("cfTime").textContent = selectedTime;
  $("cfTotal").textContent = money(priced.final);
  window.playSound && window.playSound("open");
  window.UI.openModal("confirmModal");
});
$("closeConfirmModal").addEventListener("click", () => window.UI.closeModal("confirmModal"));

$("goWhatsBtn").addEventListener("click", async () => {
  $("goWhatsBtn").disabled = true;
  try{
    await finalizeBooking();
  }catch(err){
    if (err && err.message === "SLOT_TAKEN"){
      window.UI.toast("Esse horário acabou de ser reservado por outra pessoa. Escolha outro.", "err");
      await renderSlots();
    }else{
      window.UI.toast("Não foi possível concluir o agendamento. Tente novamente.", "err");
    }
  }finally{
    $("goWhatsBtn").disabled = false;
  }
});

async function finalizeBooking(){
  const priced = computeBookingPrice();
  const availRef = doc(db, "availability", selectedDate);

  await runTransaction(db, async (tx) => {
    const availSnap = await tx.get(availRef);
    const taken = (availSnap.exists() && Array.isArray(availSnap.data().taken)) ? availSnap.data().taken : [];
    if (taken.includes(selectedTime)) throw new Error("SLOT_TAKEN");
    tx.set(availRef, { taken: [...taken, selectedTime] }, { merge:true });
  });

  const snap = await getDoc(doc(db, "users", currentUser.uid));
  const udata = snap.exists() ? snap.data() : {};

  await addDoc(collection(db,"appointments"), {
    uid: currentUser.uid,
    clientName: udata.name || "",
    clientEmail: udata.email || currentUser.email,
    service: selectedService.name,
    serviceId: selectedService.id,
    date: selectedDate,
    time: selectedTime,
    status: "pendente",
    price: priced.original,
    finalPrice: priced.final,
    discountPercent: priced.tier ? priced.tier.percent : 0,
    discountLabel: priced.tier ? (priced.tier.label || "") : "",
    sessionNumber: priced.sessionNumber,
    createdAt: serverTimestamp()
  });

  const buffer = Number(scheduleState.bufferMinutes || 0);
  let janelaTxt = selectedTime;
  if (buffer > 0){
    const [hh,mm] = selectedTime.split(":").map(Number);
    const end = new Date(2000,0,1,hh,mm + buffer);
    const endStr = end.toTimeString().slice(0,5);
    janelaTxt = `entre ${selectedTime} e ${endStr}`;
  }

  const sinal = money(+(priced.final/2).toFixed(2));
  let msg = `Olá! Gostaria de confirmar meu agendamento:\n\n` +
    `*Serviço:* ${selectedService.name}\n` +
    `*Data:* ${fmtBR(selectedDate)}\n` +
    `*Horário:* ${janelaTxt}\n` +
    `*Sessão:* ${priced.sessionNumber}ª sessão\n`;
  if (priced.tier){
    msg += `*Desconto aplicado:* ${priced.tier.label || priced.tier.percent + "%"} 🎉\n` +
      `*Valor original:* ${money(priced.original)}\n`;
  }
  msg += `*Valor total:* ${money(priced.final)}\n` +
    `*Sinal (50%) a enviar:* ${sinal}\n\n` +
    `Nome: ${udata.name || ""}\n\n` +
    `Atenção: por favor, responda por este número de WhatsApp para eu confirmar certinho seu horário.`;

  const waUrl = `https://wa.me/5583981370049?text=${encodeURIComponent(msg)}`;
  window.playSound && window.playSound("success");
  window.UI.closeModal("confirmModal");
  window.UI.toast("Agendamento registrado como pendente! Abrindo WhatsApp para confirmar…", "ok");
  window.open(waUrl, "_blank");

  selectedService = null; selectedDate = null; selectedTime = null;
  renderServices(); renderClientCalendar(); await renderSlots(); updateSummary(); await loadHistory();
}

/* ======================= HISTÓRICO DO CLIENTE ======================= */
async function loadHistory(){
  if (!currentUser) return;
  try{
    const qy = query(collection(db,"appointments"), where("uid","==",currentUser.uid), orderBy("createdAt","desc"));
    const snap = await getDocs(qy);
    const list = snap.docs.map(d => d.data());
    concludedCount = list.filter(a => a.status === "concluida").length;
    renderHistory(list);
    renderServices();
  }catch(e){
    renderHistory([]);
  }
}

function renderHistory(list){
  const wrap = $("historyList");
  if (!list.length){ wrap.innerHTML = `<p class="muted">Nenhuma consulta no histórico ainda.</p>`; return; }
  wrap.innerHTML = "";
  list.forEach(a => {
    const row = document.createElement("div");
    row.className = "history-item glass";
    const label = a.sessionNumber === 1 ? "1ª vez" : `${a.sessionNumber || "?"}ª sessão (manutenção)`;
    row.innerHTML = `
      <div class="hi-main">
        <b>${a.service || ""} — ${label}</b>
        <span>${fmtBR(a.date)} às ${a.time} · <span class="badge ${a.status}">${STATUS_LABELS[a.status] || a.status}</span></span>
      </div>
      <div class="hi-price">${money(a.finalPrice ?? a.price ?? 0)}</div>
    `;
    wrap.appendChild(row);
  });
}

/* ======================= SOBRE MIM / INSTAGRAM / GALERIA ======================= */
/* tenta de novo uma vez após uma pequena pausa — ajuda em navegadores/redes mais
   instáveis (ex: navegador interno do Instagram), onde a 1ª leitura às vezes falha */
async function withRetry(fn, retries = 2, delayMs = 1400){
  let lastErr;
  for (let i = 0; i <= retries; i++){
    try{ return await fn(); }
    catch(e){ lastErr = e; if (i < retries) await new Promise(r => setTimeout(r, delayMs)); }
  }
  throw lastErr;
}

let publicConfigLoaded = false;
async function loadPublicConfig(){
  try{
    const snap = await withRetry(() => getDoc(doc(db,"config","about")));
    const about = snap.exists() ? snap.data() : {};
    $("aboutBioText").textContent = about.bio || "Quiropraxista dedicado a cuidar da sua coluna e qualidade de vida.";
    $("aboutExtraText").textContent = about.bioExtended || "";
    if (about.photoUrl){
      const img = $("aboutPhoto");
      img.src = about.photoUrl;
      img.classList.remove("hidden");
    }
    if (about.instagram){
      [ "instaBtnAuth","instaBtnDash","instaBtnFooter" ].forEach(id => {
        const el = $(id);
        el.href = about.instagram;
        el.classList.remove("hidden");
      });
    }
  }catch(e){ /* silencioso */ }

  try{
    const gsnap = await withRetry(() => getDoc(doc(db,"config","gallery")));
    const items = (gsnap.exists() && Array.isArray(gsnap.data().items)) ? gsnap.data().items : [];
    renderGallery(items);
    publicConfigLoaded = true;
  }catch(e){
    renderGallery([], true);
  }
}

$("aboutToggleBtn").addEventListener("click", () => {
  const extra = $("aboutExtraText");
  const open = extra.classList.toggle("open");
  $("aboutToggleBtn").textContent = open ? "Ler menos" : "Ler biografia completa";
  window.playSound && window.playSound("click");
});

function renderGallery(items, failed){
  [ ["galleryGridAuth", items], ["galleryGridDash", items] ].forEach(([id, data]) => {
    const wrap = $(id);
    if (!wrap) return;
    if (failed){
      wrap.innerHTML = `<div class="gallery-empty glass">Não conseguimos carregar as fotos agora. <button type="button" class="link-btn" id="retryGallery_${id}">Tentar de novo</button></div>`;
      const btn = document.getElementById(`retryGallery_${id}`);
      if (btn) btn.addEventListener("click", () => loadPublicConfig());
      return;
    }
    if (!data.length){ wrap.innerHTML = `<div class="gallery-empty glass">Em breve, fotos e depoimentos de atendimentos.</div>`; return; }
    wrap.innerHTML = "";
    data.forEach(item => {
      const card = document.createElement("div");
      card.className = "glass gallery-card tilt";
      card.setAttribute("data-tilt","");
      // preload="none": o vídeo só baixa quando a pessoa aperta o play — várias páginas
      // tentando baixar vídeos inteiros de uma vez trava navegadores mais fracos (ex: Instagram)
      const media = item.type === "video"
        ? `<video class="gallery-media" src="${item.url}" controls playsinline preload="none"></video>`
        : `<img class="gallery-media" src="${item.url}" alt="${item.title || ''}" loading="lazy">`;
      card.innerHTML = `
        <div class="glass-glint"></div>
        ${media}
        <div class="gallery-body">
          ${item.title ? `<h4>${item.title}</h4>` : ""}
          ${item.testimonialText ? `<p class="gallery-quote">${item.testimonialText}</p>` : ""}
          ${item.testimonialAuthor ? `<p class="gallery-author">— ${item.testimonialAuthor}</p>` : ""}
        </div>
      `;
      wrap.appendChild(card);
    });
    if (window.UI) window.UI.attachTiltAll(".gallery-card.tilt");
  });
}
