import { auth, db, storage, ADMIN_EMAILS } from "./firebase-config.js";
import {
  signInWithEmailAndPassword, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, addDoc, collection, getDocs, deleteDoc, query, orderBy, limit, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import {
  ref as storageRef, uploadBytes, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-storage.js";

const $ = (id) => document.getElementById(id);
const isAdminEmail = (email) => ADMIN_EMAILS.map(e => e.toLowerCase()).includes((email || "").toLowerCase());

const DEFAULT_SCHEDULE = { weekdayTimeSlots:{0:[],1:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],2:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],3:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],4:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],5:["08:00","09:00","10:00","11:00","14:00","15:00","16:00","17:00"],6:[]}, bufferMinutes:0, availableDates:{} };
const DEFAULT_SERVICES = [
  { id:"avaliacao", name:"Avaliação e Ajuste Completo", price:150, desc:"Anamnese, testes ortopédicos e ajuste vertebral padrão.", minSessions:0 },
  { id:"express", name:"Sessão Express de Manutenção", price:110, desc:"Foco em travamentos pontuais ou retornos rápidos.", minSessions:0 },
  { id:"reabilitacao", name:"Protocolo Integrado de Reabilitação", price:220, desc:"Maior tempo de sessão, exercícios combinados e acompanhamento.", minSessions:0 }
];
const STATUS_LABELS = { pendente:"Pendente", confirmado:"Confirmado", concluida:"Finalizada", cancelado:"Cancelado" };
const WEEKDAY_SHORT = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const WEEKDAY_FULL = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const MONTH_NAMES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];

let scheduleState = JSON.parse(JSON.stringify(DEFAULT_SCHEDULE));
let servicesState = JSON.parse(JSON.stringify(DEFAULT_SERVICES));
let discountsState = [];
let galleryState = [];
let aboutState = {};
let aboutPhotoFile = null;
let allClients = [];
let allAppointments = [];
let calWeekOffset = 0;
let logoDataUrl = null;
let activeWeekday = 1; // segunda por padrão

function toDateStr(d){ return d.toISOString().slice(0,10); }
function todayStr(){ return toDateStr(new Date()); }
function nowTimeStr(){ return new Date().toTimeString().slice(0,5); }
function fmtBR(dateStr){ const [y,m,d] = dateStr.split("-"); return `${d}/${m}/${y}`; }
function money(v){ return "R$ " + Number(v||0).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2}); }
function startOfWeek(dateObj){ const d = new Date(dateObj); d.setDate(d.getDate() - d.getDay()); d.setHours(0,0,0,0); return d; }
/* Comprime uma imagem no próprio navegador e devolve um data URL (base64) pequeno o
   bastante para ser salvo direto no Firestore — assim fotos funcionam SEM precisar
   do Storage/plano pago. Reduz a qualidade até caber no limite. */
function compressImageToDataUrl(file, maxDim = 1280, maxChars = 700000){
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      let { width, height } = img;
      if (width > height && width > maxDim){ height = Math.round(height * (maxDim/width)); width = maxDim; }
      else if (height > maxDim){ width = Math.round(width * (maxDim/height)); height = maxDim; }
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      let quality = 0.78;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > maxChars && quality > 0.3){
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length > maxChars){ reject(new Error("IMG_TOO_LARGE")); return; }
      resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error("IMG_READ_FAIL")); };
    img.src = objUrl;
  });
}

function isFutureSlot(dateStr, timeStr){
  if (!dateStr) return false;
  if (dateStr > todayStr()) return true;
  if (dateStr < todayStr()) return false;
  return (timeStr || "23:59") > nowTimeStr();
}

/* ======================= LOGIN ======================= */
$("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("adminLoginError").textContent = "";
  $("adminLoginBtn").disabled = true;
  try{
    await signInWithEmailAndPassword(auth, $("adminEmail").value.trim(), $("adminPassword").value);
  }catch(err){
    $("adminLoginError").textContent = "E-mail ou senha incorretos.";
    window.UI && window.UI.toast("E-mail ou senha incorretos.", "err");
  }finally{
    $("adminLoginBtn").disabled = false;
  }
});
$("adminLogoutBtn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user || !isAdminEmail(user.email)){
    $("adminLoginView").classList.remove("hidden");
    $("adminShell").classList.add("hidden");
    if (user && !isAdminEmail(user.email)){
      window.UI && window.UI.toast("Esse login não tem acesso ao painel admin.", "err");
      await signOut(auth);
    }
    return;
  }
  $("adminLoginView").classList.add("hidden");
  $("adminShell").classList.remove("hidden");
  await preloadLogo();
  await loadEverything();
  if (window.UI){ window.UI.attachTiltAll(".tilt"); window.UI.attachPasswordToggles(); }
});

async function preloadLogo(){
  try{
    const resp = await fetch("logo.png");
    const blob = await resp.blob();
    logoDataUrl = await new Promise((res) => { const r = new FileReader(); r.onloadend = () => res(r.result); r.readAsDataURL(blob); });
  }catch(e){ logoDataUrl = null; }
}

/* ======================= NAV ======================= */
document.querySelectorAll(".admin-nav [data-sec]").forEach(btn => {
  btn.addEventListener("click", () => {
    window.playSound && window.playSound("click");
    document.querySelectorAll(".admin-nav [data-sec]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".admin-section").forEach(s => s.classList.add("hidden"));
    $("sec-" + btn.dataset.sec).classList.remove("hidden");
  });
});

async function loadEverything(){
  await Promise.all([
    loadSchedule(), loadServices(), loadDiscounts(), loadPromotions(),
    loadGallery(), loadAbout(), loadClients(), loadAppointments(), loadReports(), loadNotifications()
  ]);
  renderAdminCalendar();
  renderOverview();
  renderFinance();
}

/* ======================= AGENDA (calendário por data + horários por dia da semana) ======================= */
async function loadSchedule(){
  try{
    const snap = await getDoc(doc(db,"config","schedule"));
    scheduleState = snap.exists() ? Object.assign({}, DEFAULT_SCHEDULE, snap.data()) : JSON.parse(JSON.stringify(DEFAULT_SCHEDULE));
    if (!scheduleState.availableDates) scheduleState.availableDates = {};
    if (!scheduleState.weekdayTimeSlots) scheduleState.weekdayTimeSlots = JSON.parse(JSON.stringify(DEFAULT_SCHEDULE.weekdayTimeSlots));
  }catch(e){ scheduleState = JSON.parse(JSON.stringify(DEFAULT_SCHEDULE)); }
  renderWeekdayTabs();
  renderSlotsChips();
  $("bufferMinutesInput").value = scheduleState.bufferMinutes || 0;
}

function renderAdminCalendar(){
  const base = new Date();
  base.setDate(base.getDate() + calWeekOffset * 7);
  const weekStart = startOfWeek(base);
  const grid = $("adminCalGrid");
  grid.innerHTML = "";
  const today = todayStr();
  const last = new Date(weekStart); last.setDate(last.getDate()+6);
  $("calWeekLabel").textContent = `${MONTH_NAMES[weekStart.getMonth()]}${weekStart.getMonth()!==last.getMonth() ? " / " + MONTH_NAMES[last.getMonth()] : ""}`;

  for (let i=0;i<7;i++){
    const d = new Date(weekStart); d.setDate(d.getDate()+i);
    const ds = toDateStr(d);
    const isPast = ds < today;
    const isOpen = !!scheduleState.availableDates[ds];
    const cell = document.createElement("div");
    cell.className = "cal-day " + (isPast ? "past" : (isOpen ? "admin-open" : "admin-closed"));
    cell.innerHTML = `<span class="wd">${WEEKDAY_SHORT[d.getDay()]}</span><span class="dn">${d.getDate()}</span><span class="st"></span>`;
    if (!isPast){
      cell.addEventListener("click", () => {
        window.playSound && window.playSound("click");
        scheduleState.availableDates[ds] = !isOpen;
        renderAdminCalendar();
      });
    }
    grid.appendChild(cell);
  }
}
$("calPrevBtn").addEventListener("click", () => { calWeekOffset--; renderAdminCalendar(); });
$("calNextBtn").addEventListener("click", () => { calWeekOffset++; renderAdminCalendar(); });

function renderWeekdayTabs(){
  const wrap = $("wdTabs");
  wrap.innerHTML = "";
  for (let i=0;i<7;i++){
    const count = (scheduleState.weekdayTimeSlots[i] || scheduleState.weekdayTimeSlots[String(i)] || []).length;
    const tab = document.createElement("div");
    tab.className = "wd-tab" + (activeWeekday === i ? " active" : "");
    tab.innerHTML = `${WEEKDAY_FULL[i]}<span class="cnt">(${count})</span>`;
    tab.addEventListener("click", () => {
      window.playSound && window.playSound("click");
      activeWeekday = i;
      renderWeekdayTabs();
      renderSlotsChips();
    });
    wrap.appendChild(tab);
  }
}

function getActiveDaySlots(){
  if (!scheduleState.weekdayTimeSlots[activeWeekday]) scheduleState.weekdayTimeSlots[activeWeekday] = scheduleState.weekdayTimeSlots[String(activeWeekday)] || [];
  return scheduleState.weekdayTimeSlots[activeWeekday];
}

function renderSlotsChips(){
  const wrap = $("timeSlotsWrap");
  wrap.innerHTML = "";
  getActiveDaySlots().slice().sort().forEach(t => {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `<span>${t}</span><button type="button" aria-label="Remover">&times;</button>`;
    chip.querySelector("button").addEventListener("click", () => {
      scheduleState.weekdayTimeSlots[activeWeekday] = getActiveDaySlots().filter(x => x !== t);
      renderSlotsChips();
      renderWeekdayTabs();
    });
    wrap.appendChild(chip);
  });
  if (!getActiveDaySlots().length){
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.style.fontSize = ".84rem";
    empty.textContent = `Nenhum horário cadastrado para ${WEEKDAY_FULL[activeWeekday].toLowerCase()}-feira ainda.`;
    wrap.appendChild(empty);
  }
}
$("addSlotBtn").addEventListener("click", () => {
  const v = $("newSlotInput").value;
  if (!v) return;
  const list = getActiveDaySlots();
  if (!list.includes(v)) list.push(v);
  scheduleState.weekdayTimeSlots[activeWeekday] = list;
  $("newSlotInput").value = "";
  renderSlotsChips();
  renderWeekdayTabs();
});

$("saveScheduleBtn").addEventListener("click", async () => {
  scheduleState.bufferMinutes = Number($("bufferMinutesInput").value || 0);
  try{
    await setDoc(doc(db,"config","schedule"), scheduleState);
    window.playSound && window.playSound("success");
    window.UI.toast("Agenda salva com sucesso.", "ok");
  }catch(e){ window.UI.toast("Erro ao salvar a agenda.", "err"); }
});

/* ======================= SERVIÇOS ======================= */
async function loadServices(){
  try{
    const snap = await getDoc(doc(db,"config","services"));
    servicesState = (snap.exists() && Array.isArray(snap.data().items) && snap.data().items.length) ? snap.data().items : JSON.parse(JSON.stringify(DEFAULT_SERVICES));
  }catch(e){ servicesState = JSON.parse(JSON.stringify(DEFAULT_SERVICES)); }
  renderServicesAdmin();
}
function renderServicesAdmin(){
  const wrap = $("servicesAdminList");
  wrap.innerHTML = "";
  servicesState.forEach((s, idx) => {
    const card = document.createElement("div");
    card.className = "glass panel";
    card.innerHTML = `
      <div class="field-row">
        <div class="field"><label>Nome</label><input data-f="name" value="${s.name || ""}"></div>
        <div class="field"><label>Preço (R$)</label><input data-f="price" type="number" step="0.01" value="${s.price || 0}"></div>
      </div>
      <div class="field"><label>Descrição</label><textarea data-f="desc">${s.desc || ""}</textarea></div>
      <div class="field" style="max-width:360px;">
        <label>Só libera a partir de quantas sessões concluídas?</label>
        <input data-f="minSessions" type="number" min="0" max="20" value="${s.minSessions || 0}">
        <p class="hint">0 = disponível desde a primeira consulta.</p>
      </div>
      <button type="button" class="btn btn-danger btn-sm" data-rm>Remover serviço</button>
    `;
    card.querySelectorAll("[data-f]").forEach(inp => {
      inp.addEventListener("input", () => { servicesState[idx][inp.dataset.f] = inp.type === "number" ? Number(inp.value) : inp.value; });
    });
    card.querySelector("[data-rm]").addEventListener("click", () => { servicesState.splice(idx,1); renderServicesAdmin(); });
    wrap.appendChild(card);
  });
}
$("addServiceBtn").addEventListener("click", () => {
  servicesState.push({ id:"servico-"+Date.now(), name:"Novo serviço", price:0, desc:"", minSessions:0 });
  renderServicesAdmin();
});
$("saveServicesBtn").addEventListener("click", async () => {
  try{
    await setDoc(doc(db,"config","services"), { items: servicesState });
    window.playSound && window.playSound("success");
    window.UI.toast("Serviços salvos.", "ok");
  }catch(e){ window.UI.toast("Erro ao salvar serviços.", "err"); }
});

/* ======================= DESCONTOS ======================= */
async function loadDiscounts(){
  try{
    const snap = await getDoc(doc(db,"config","discounts"));
    discountsState = (snap.exists() && Array.isArray(snap.data().tiers)) ? snap.data().tiers.slice(0,3) : [];
  }catch(e){ discountsState = []; }
  renderDiscounts();
}
function renderDiscounts(){
  const wrap = $("discountsList");
  wrap.innerHTML = "";
  discountsState.forEach((t, idx) => {
    const row = document.createElement("div");
    row.className = "inline-form glass panel";
    row.innerHTML = `
      <div class="field"><label>Sessão nº</label><input type="number" min="1" data-f="session" value="${t.session || 1}"></div>
      <div class="field"><label>Desconto (%)</label><input type="number" min="0" max="90" data-f="percent" value="${t.percent || 0}"></div>
      <div class="field"><label>Texto exibido</label><input type="text" data-f="label" value="${t.label || ""}" placeholder="Ex: Desconto de primeira consulta"></div>
      <button type="button" class="btn btn-danger btn-sm" data-rm>Remover</button>
    `;
    row.querySelectorAll("[data-f]").forEach(inp => {
      inp.addEventListener("input", () => { discountsState[idx][inp.dataset.f] = inp.type === "number" ? Number(inp.value) : inp.value; });
    });
    row.querySelector("[data-rm]").addEventListener("click", () => { discountsState.splice(idx,1); renderDiscounts(); });
    wrap.appendChild(row);
  });
  $("addDiscountBtn").disabled = discountsState.length >= 3;
  $("addDiscountBtn").textContent = discountsState.length >= 3 ? "Limite de 3 faixas atingido" : "+ Adicionar faixa";
}
$("addDiscountBtn").addEventListener("click", () => {
  if (discountsState.length >= 3) return;
  discountsState.push({ session: 1, percent: 10, label: "Desconto de primeira consulta" });
  renderDiscounts();
});
$("saveDiscountsBtn").addEventListener("click", async () => {
  try{
    await setDoc(doc(db,"config","discounts"), { tiers: discountsState.slice(0,3) });
    window.playSound && window.playSound("success");
    window.UI.toast("Descontos salvos.", "ok");
  }catch(e){ window.UI.toast("Erro ao salvar descontos.", "err"); }
});

/* ======================= PROMOÇÕES ======================= */
async function loadPromotions(){
  try{
    const snap = await getDoc(doc(db,"config","promotions"));
    $("promoTextInput").value = snap.exists() ? (snap.data().text || "") : "";
  }catch(e){ /* silencioso */ }
}
$("savePromotionsBtn").addEventListener("click", async () => {
  try{
    await setDoc(doc(db,"config","promotions"), { text: $("promoTextInput").value.trim() });
    window.playSound && window.playSound("success");
    window.UI.toast("Promoção salva.", "ok");
  }catch(e){ window.UI.toast("Erro ao salvar promoção.", "err"); }
});

/* ======================= SOBRE MIM ======================= */
async function loadAbout(){
  try{
    const snap = await getDoc(doc(db,"config","about"));
    aboutState = snap.exists() ? snap.data() : {};
  }catch(e){ aboutState = {}; }
  $("aboutBioInput").value = aboutState.bio || "";
  $("aboutExtendedInput").value = aboutState.bioExtended || "";
  $("aboutInstagramInput").value = aboutState.instagram || "";
  if (aboutState.photoUrl){
    $("aboutPhotoPreview").src = aboutState.photoUrl;
    $("aboutPhotoPreview").classList.remove("hidden");
  }
}
$("aboutPhotoInput").addEventListener("change", () => {
  const file = $("aboutPhotoInput").files[0];
  if (!file) return;
  aboutPhotoFile = file;
  $("aboutPhotoPreview").src = URL.createObjectURL(file);
  $("aboutPhotoPreview").classList.remove("hidden");
});
$("saveAboutBtn").addEventListener("click", async () => {
  try{
    $("aboutPhotoStatus").textContent = "";
    let photoUrl = aboutState.photoUrl || "";
    if (aboutPhotoFile){
      $("aboutPhotoStatus").textContent = "Preparando foto…";
      try{
        // comprime e guarda direto no banco — não precisa do Storage
        photoUrl = await compressImageToDataUrl(aboutPhotoFile, 700, 650000);
      }catch(imgErr){
        $("aboutPhotoStatus").textContent = "";
        window.UI.toast("Essa foto é muito grande/complexa. Tente outra foto, ou use o campo de caminho manual abaixo.", "err");
        return;
      }
    }
    const manualPath = $("aboutPhotoManualInput").value.trim();
    if (manualPath) photoUrl = manualPath;
    const data = {
      bio: $("aboutBioInput").value.trim(),
      bioExtended: $("aboutExtendedInput").value.trim(),
      instagram: $("aboutInstagramInput").value.trim(),
      photoUrl
    };
    await setDoc(doc(db,"config","about"), data);
    aboutState = data;
    aboutPhotoFile = null;
    $("aboutPhotoStatus").textContent = "";
    window.playSound && window.playSound("success");
    window.UI.toast("Informações salvas.", "ok");
  }catch(e){
    $("aboutPhotoStatus").textContent = "";
    window.UI.toast("Erro ao salvar.", "err");
  }
});

/* ======================= GALERIA ======================= */
async function loadGallery(){
  try{
    const snap = await getDoc(doc(db,"config","gallery"));
    galleryState = (snap.exists() && Array.isArray(snap.data().items)) ? snap.data().items : [];
  }catch(e){ galleryState = []; }
  renderGalleryAdmin();
}
function renderGalleryAdmin(){
  const wrap = $("galleryAdminGrid");
  wrap.innerHTML = "";
  if (!galleryState.length){ wrap.innerHTML = `<p class="muted">Nenhum item publicado ainda.</p>`; return; }
  galleryState.forEach((item, idx) => {
    const el = document.createElement("div");
    el.className = "gallery-admin-item";
    const media = item.type === "video" ? `<video src="${item.url}" muted></video>` : `<img src="${item.url}" alt="">`;
    el.innerHTML = `${media}<button class="rm" type="button" aria-label="Remover">&times;</button>${item.title ? `<div class="cap">${item.title}</div>` : ""}`;
    el.querySelector(".rm").addEventListener("click", () => deleteGalleryItem(idx));
    wrap.appendChild(el);
  });
}
async function deleteGalleryItem(idx){
  if (!window.confirm("Remover este item da galeria?")) return;
  const item = galleryState[idx];
  galleryState.splice(idx,1);
  try{ await setDoc(doc(db,"config","gallery"), { items: galleryState }); }catch(e){ window.UI.toast("Erro ao remover.", "err"); return; }
  if (item && item.path){ try{ await deleteObject(storageRef(storage, item.path)); }catch(e){ /* já pode ter sido removido */ } }
  renderGalleryAdmin();
  window.UI.toast("Item removido.", "ok");
}
$("galleryUploadBtn").addEventListener("click", async () => {
  const file = $("galleryFileInput").files[0];
  const status = $("galleryUploadStatus");
  if (!file){ window.UI.toast("Escolha um arquivo primeiro.", "err"); return; }
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");
  if (!isVideo && !isImage){ window.UI.toast("Envie uma imagem ou um vídeo.", "err"); return; }

  $("galleryUploadBtn").disabled = true;

  // FOTO: comprime e guarda direto no Firestore — funciona sem Storage/plano pago
  if (isImage){
    status.textContent = "Preparando foto…";
    try{
      const url = await compressImageToDataUrl(file, 1100, 700000);
      galleryState.push({
        id: "g"+Date.now(), type: "image", url, path: null,
        title: $("galleryTitleInput").value.trim(),
        testimonialText: $("galleryTestimonialInput").value.trim(),
        testimonialAuthor: $("galleryAuthorInput").value.trim()
      });
      await setDoc(doc(db,"config","gallery"), { items: galleryState });
      $("galleryFileInput").value = ""; $("galleryTitleInput").value = ""; $("galleryTestimonialInput").value = ""; $("galleryAuthorInput").value = "";
      status.textContent = "";
      window.playSound && window.playSound("success");
      window.UI.toast("Foto publicada na galeria.", "ok");
      renderGalleryAdmin();
    }catch(e){
      status.textContent = "";
      window.UI.toast("Essa foto é muito grande/complexa para esse método. Tente outra foto, ou suba-a no GitHub e use o bloco manual abaixo.", "err");
    }finally{
      $("galleryUploadBtn").disabled = false;
    }
    return;
  }

  // VÍDEO: precisa mesmo do Storage (Blaze) — essa parte do código só roda nesse caso
  const maxSize = 60*1024*1024;
  if (file.size > maxSize){ window.UI.toast("Vídeo muito grande (máx. 60MB).", "err"); $("galleryUploadBtn").disabled = false; return; }
  status.textContent = "Enviando vídeo…";
  try{
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
    const path = `gallery/${Date.now()}-${safeName}`;
    const sref = storageRef(storage, path);
    await uploadBytes(sref, file);
    const url = await getDownloadURL(sref);
    galleryState.push({
      id: "g"+Date.now(), type: "video", url, path,
      title: $("galleryTitleInput").value.trim(),
      testimonialText: $("galleryTestimonialInput").value.trim(),
      testimonialAuthor: $("galleryAuthorInput").value.trim()
    });
    await setDoc(doc(db,"config","gallery"), { items: galleryState });
    $("galleryFileInput").value = ""; $("galleryTitleInput").value = ""; $("galleryTestimonialInput").value = ""; $("galleryAuthorInput").value = "";
    status.textContent = "";
    window.playSound && window.playSound("success");
    window.UI.toast("Vídeo publicado na galeria.", "ok");
    renderGalleryAdmin();
  }catch(e){
    status.textContent = "";
    window.UI.toast("Vídeo precisa do Storage ativado (plano Blaze). Enquanto isso, suba o vídeo no GitHub e use o bloco manual abaixo.", "err");
  }finally{
    $("galleryUploadBtn").disabled = false;
  }
});

$("galleryManualAddBtn").addEventListener("click", async () => {
  const path = $("galleryManualPath").value.trim();
  if (!path){ window.UI.toast("Informe o caminho do arquivo ou um link direto.", "err"); return; }
  try{
    galleryState.push({
      id: "g"+Date.now(),
      type: $("galleryManualType").value,
      url: path,
      path: null,
      title: $("galleryManualTitle").value.trim(),
      testimonialText: $("galleryManualTestimonial").value.trim(),
      testimonialAuthor: $("galleryManualAuthor").value.trim()
    });
    await setDoc(doc(db,"config","gallery"), { items: galleryState });
    $("galleryManualPath").value = ""; $("galleryManualTitle").value = ""; $("galleryManualTestimonial").value = ""; $("galleryManualAuthor").value = "";
    window.playSound && window.playSound("success");
    window.UI.toast("Item adicionado à galeria.", "ok");
    renderGalleryAdmin();
  }catch(e){ window.UI.toast("Erro ao salvar. Confira se o firestore.rules foi publicado.", "err"); }
});

/* ======================= NOTIFICAÇÕES ======================= */
async function loadNotifications(){
  try{
    const qy = query(collection(db,"notifications"), orderBy("createdAt","desc"), limit(15));
    const snap = await getDocs(qy);
    window.__notifCache = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  }catch(e){ window.__notifCache = []; }
  renderNotifHistory();
}
function renderNotifHistory(){
  const list = window.__notifCache || [];
  const wrap = $("notifHistory");
  if (!list.length){ wrap.innerHTML = `<p class="muted">Nenhuma notificação enviada ainda.</p>`; return; }
  wrap.innerHTML = "";
  list.forEach(n => {
    const when = n.createdAt && n.createdAt.toDate ? n.createdAt.toDate().toLocaleString("pt-BR") : "—";
    const row = document.createElement("div");
    row.className = "notif-item";
    row.innerHTML = `<span>${n.text}</span><span class="when">${when}</span>`;
    wrap.appendChild(row);
  });
}
$("sendNotifBtn").addEventListener("click", async () => {
  const text = $("notifTextInput").value.trim();
  if (!text){ window.UI.toast("Escreva uma mensagem antes de enviar.", "err"); return; }
  try{
    await addDoc(collection(db,"notifications"), { text, createdAt: serverTimestamp() });
    $("notifTextInput").value = "";
    window.playSound && window.playSound("success");
    window.UI.toast("Notificação enviada para todos os clientes.", "ok");
    await loadNotifications();
  }catch(e){ window.UI.toast("Erro ao enviar notificação.", "err"); }
});

/* ======================= CLIENTES ======================= */
async function loadClients(){
  try{
    const snap = await getDocs(collection(db,"users"));
    allClients = snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(c => !c.blocked);
  }catch(e){ allClients = []; }
  renderClients(allClients);
}
function renderClients(list){
  $("clientCount").textContent = list.length;
  const tbody = $("clientsTable").querySelector("tbody");
  tbody.innerHTML = "";
  if (!list.length){ tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum cliente cadastrado ainda.</td></tr>`; return; }
  list.forEach(c => {
    const theirAppts = allAppointments.filter(a => a.uid === c.uid);
    const concluded = theirAppts.filter(a => a.status === "concluida");
    const totalSpent = concluded.reduce((sum,a) => sum + Number(a.finalPrice ?? a.price ?? 0), 0);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${c.name || "—"}</td>
      <td>${c.age ?? "—"}</td>
      <td>${c.height ?? "—"}cm / ${c.weight ?? "—"}kg</td>
      <td>${c.email || "—"}</td>
      <td>${concluded.length}</td>
      <td>${money(totalSpent)}</td>
      <td class="flex gap-8">
        <button type="button" class="btn btn-ghost btn-sm" data-dl>Baixar ficha</button>
        <button type="button" class="btn btn-danger btn-sm" data-del>Excluir</button>
      </td>
    `;
    tr.querySelector("[data-dl]").addEventListener("click", () => generateFichaPDF(c, theirAppts));
    tr.querySelector("[data-del]").addEventListener("click", () => deleteClient(c));
    tbody.appendChild(tr);
  });
}
$("clientSearch").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  renderClients(allClients.filter(c => (c.name || "").toLowerCase().includes(q)));
});
async function deleteClient(c){
  if (!window.confirm(`Excluir o cadastro de ${c.name || c.email}? O login dele para de funcionar agora mesmo. Se quiser liberar o MESMO e-mail para um cadastro novo, remova esse usuário também em Firebase Console → Authentication → Users (senão ele só consegue se cadastrar de novo com outro e-mail).`)) return;
  try{
    await setDoc(doc(db,"users", c.uid), { blocked:true, blockedAt: serverTimestamp() });
    allClients = allClients.filter(x => x.uid !== c.uid);
    renderClients(allClients);
    window.UI.toast("Cadastro removido. O login dele já não funciona mais.", "ok");
  }catch(e){ window.UI.toast("Erro ao excluir.", "err"); }
}

function generateFichaPDF(client, appts){
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit:"pt", format:"a4" });
  let y = 56;
  if (logoDataUrl){
    try{ pdf.addImage(logoDataUrl, "PNG", 40, y-28, 150, 63); }catch(e){}
  }
  pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(90,90,90);
  pdf.text("Ficha técnica do paciente", 400, y, { align:"right" });
  pdf.text(new Date().toLocaleDateString("pt-BR"), 400, y+14, { align:"right" });
  y += 70;
  pdf.setDrawColor(200,200,200); pdf.line(40, y, 555, y); y += 26;

  pdf.setFontSize(14); pdf.setTextColor(20,20,20); pdf.setFont("helvetica","bold");
  pdf.text(client.name || "—", 40, y); y += 22;
  pdf.setFont("helvetica","normal"); pdf.setFontSize(10.5); pdf.setTextColor(60,60,60);
  const infoLine = `Idade: ${client.age ?? "—"}   |   Altura: ${client.height ?? "—"}cm   |   Peso: ${client.weight ?? "—"}kg   |   E-mail: ${client.email || "—"}`;
  pdf.text(infoLine, 40, y); y += 26;

  if (client.questionnaire){
    const q = client.questionnaire;
    const localDor = Array.isArray(q.localDor) ? q.localDor.join(", ") : (q.localDor || "—");
    const dificuldade = Array.isArray(q.dificuldade) ? q.dificuldade.join(", ") : (q.dificuldade || "—");
    pdf.setFont("helvetica","bold"); pdf.setFontSize(12); pdf.text("Anamnese", 40, y); y += 18;
    pdf.setFont("helvetica","normal"); pdf.setFontSize(10);
    const lines = [
      ["Motivo do agendamento:", q.motivo],
      ["Local(is) da dor:", localDor],
      ["Intensidade da dor (0-10):", String(q.intensidade ?? "—")],
      ["Dificuldade(s) de movimento:", dificuldade],
      ["Observações:", q.obs || "—"]
    ];
    lines.forEach(([label, val]) => {
      pdf.setFont("helvetica","bold"); pdf.text(label, 40, y); y += 14;
      pdf.setFont("helvetica","normal");
      const split = pdf.splitTextToSize(val || "—", 500);
      pdf.text(split, 40, y); y += split.length * 13 + 8;
      if (y > 740){ pdf.addPage(); y = 56; }
    });
    y += 10;
  }

  pdf.setFont("helvetica","bold"); pdf.setFontSize(12); pdf.text("Serviços e sessões agendadas", 40, y); y += 16;
  if (y > 740){ pdf.addPage(); y = 56; }
  pdf.setFont("helvetica","normal"); pdf.setFontSize(9.5);
  if (!appts.length){
    pdf.text("Nenhum agendamento registrado ainda.", 40, y); y += 16;
  }else{
    appts.sort((a,b) => (a.date||"").localeCompare(b.date||"")).forEach(a => {
      if (y > 760){ pdf.addPage(); y = 56; }
      pdf.text(`${fmtBR(a.date)} ${a.time} — ${a.service} — ${STATUS_LABELS[a.status]||a.status} — ${money(a.finalPrice ?? a.price)}`, 40, y);
      y += 15;
    });
  }

  pdf.setFontSize(8); pdf.setTextColor(140,140,140);
  pdf.text("Raul Enrique Quiropraxia — documento gerado automaticamente e atualizado em tempo real.", 40, 812);
  pdf.save(`ficha-${(client.name || "cliente").replace(/\s+/g,"-").toLowerCase()}.pdf`);
}

/* ======================= AGENDAMENTOS ======================= */
async function loadAppointments(){
  try{
    const snap = await getDocs(collection(db,"appointments"));
    allAppointments = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  }catch(e){ allAppointments = []; }
  applyApptFilters();
}
function applyApptFilters(){
  const status = $("apptStatusFilter").value;
  const from = $("apptDateFrom").value;
  const to = $("apptDateTo").value;
  let list = allAppointments.slice();
  if (status) list = list.filter(a => a.status === status);
  if (from) list = list.filter(a => a.date >= from);
  if (to) list = list.filter(a => a.date <= to);
  list.sort((a,b) => (b.date||"").localeCompare(a.date||"") || (b.time||"").localeCompare(a.time||""));
  renderAppointments(list);
}
["apptStatusFilter","apptDateFrom","apptDateTo"].forEach(id => $(id).addEventListener("change", applyApptFilters));

function renderAppointments(list){
  const tbody = $("apptTable").querySelector("tbody");
  tbody.innerHTML = "";
  if (!list.length){ tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum agendamento encontrado.</td></tr>`; return; }
  list.forEach(a => {
    const tr = document.createElement("tr");
    const priceCell = (a.discountPercent) ? `<span class="price-struck">${money(a.price)}</span>${money(a.finalPrice)}` : money(a.finalPrice ?? a.price);
    let actions = "";
    if (a.status === "pendente") actions += `<button type="button" class="btn btn-accent btn-sm" data-confirm>Confirmar</button><button type="button" class="btn btn-ghost btn-sm" data-cancel>Cancelar</button>`;
    else if (a.status === "confirmado") actions += `<button type="button" class="btn btn-accent btn-sm" data-done>Marcar concluída</button><button type="button" class="btn btn-ghost btn-sm" data-cancel>Cancelar</button>`;
    actions += `<button type="button" class="btn btn-danger btn-sm" data-del>Excluir</button>`;
    tr.innerHTML = `
      <td>${a.clientName || "—"}</td>
      <td>${a.service || "—"}</td>
      <td>${fmtBR(a.date)}</td>
      <td>${a.time || "—"}</td>
      <td>${priceCell}</td>
      <td><span class="badge ${a.status}">${STATUS_LABELS[a.status] || a.status}</span></td>
      <td class="flex gap-8" style="flex-wrap:wrap;">${actions}</td>
    `;
    const confirmBtn = tr.querySelector("[data-confirm]");
    if (confirmBtn) confirmBtn.addEventListener("click", () => updateApptStatus(a, "confirmado"));
    const doneBtn = tr.querySelector("[data-done]");
    if (doneBtn) doneBtn.addEventListener("click", () => updateApptStatus(a, "concluida"));
    const cancelBtn = tr.querySelector("[data-cancel]");
    if (cancelBtn) cancelBtn.addEventListener("click", () => updateApptStatus(a, "cancelado"));
    tr.querySelector("[data-del]").addEventListener("click", () => deleteAppt(a));
    tbody.appendChild(tr);
  });
}

/* libera o horário na agenda (availability/{date}.taken), exceto se já passou */
async function freeSlotIfFuture(a){
  if (!a.date || !a.time) return;
  if (!isFutureSlot(a.date, a.time)) return;
  try{
    const ref = doc(db,"availability", a.date);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const taken = Array.isArray(snap.data().taken) ? snap.data().taken : [];
    const next = taken.filter(t => t !== a.time);
    if (next.length !== taken.length) await setDoc(ref, { taken: next }, { merge:true });
  }catch(e){ /* não bloqueia o fluxo principal se isso falhar */ }
}

async function updateApptStatus(a, status){
  try{
    await setDoc(doc(db,"appointments",a.id), { status }, { merge:true });
    a.status = status;
    if (status === "cancelado") await freeSlotIfFuture(a);
    applyApptFilters(); renderOverview(); renderFinance(); renderClients(allClients);
    window.playSound && window.playSound(status === "cancelado" ? "err" : "success");
    window.UI.toast(status === "cancelado" ? "Agendamento cancelado — horário liberado na agenda." : "Status atualizado.", "ok");
  }catch(e){ window.UI.toast("Erro ao atualizar.", "err"); }
}
async function deleteAppt(a){
  if (!window.confirm("Excluir este agendamento definitivamente? O horário será liberado na agenda (se ainda não tiver passado) e essa ação não pode ser desfeita.")) return;
  try{
    await freeSlotIfFuture(a);
    await deleteDoc(doc(db,"appointments",a.id));
    allAppointments = allAppointments.filter(x => x.id !== a.id);
    applyApptFilters(); renderOverview(); renderFinance(); renderClients(allClients);
    window.UI.toast("Agendamento excluído e horário liberado.", "ok");
  }catch(e){ window.UI.toast("Erro ao excluir.", "err"); }
}

/* ======================= VISÃO GERAL ======================= */
function renderOverview(){
  $("statClients").textContent = allClients.length;
  $("statPending").textContent = allAppointments.filter(a => a.status === "pendente").length;
  $("statConfirmed").textContent = allAppointments.filter(a => a.status === "confirmado").length;
  const monthPrefix = todayStr().slice(0,7);
  const monthRevenue = allAppointments.filter(a => a.status === "confirmado" && (a.date||"").startsWith(monthPrefix))
    .reduce((s,a) => s + Number(a.finalPrice ?? a.price ?? 0), 0);
  $("statMonthRevenue").textContent = money(monthRevenue);

  const tbody = $("overviewTable").querySelector("tbody");
  const recent = allAppointments.slice().sort((a,b) => (b.date||"").localeCompare(a.date||"")).slice(0,8);
  tbody.innerHTML = recent.length ? "" : `<tr><td colspan="5" class="empty-state">Nenhum agendamento ainda.</td></tr>`;
  recent.forEach(a => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${a.clientName||"—"}</td><td>${a.service||"—"}</td><td>${fmtBR(a.date)}</td><td>${a.time||"—"}</td><td><span class="badge ${a.status}">${STATUS_LABELS[a.status]||a.status}</span></td>`;
    tbody.appendChild(tr);
  });
}

/* ======================= FINANCEIRO ======================= */
function renderFinance(){
  const concluded = allAppointments.filter(a => a.status === "concluida");
  const totalConcluded = concluded.reduce((s,a) => s + Number(a.finalPrice ?? a.price ?? 0), 0);
  const monthPrefix = todayStr().slice(0,7);
  const totalMonth = concluded.filter(a => (a.date||"").startsWith(monthPrefix)).reduce((s,a) => s + Number(a.finalPrice ?? a.price ?? 0), 0);
  const pending = allAppointments.filter(a => a.status==="pendente"||a.status==="confirmado");
  const totalPending = pending.reduce((s,a) => s + Number(a.finalPrice ?? a.price ?? 0), 0);
  const avgTicket = concluded.length ? totalConcluded / concluded.length : 0;

  $("finTotalConcluded").textContent = money(totalConcluded);
  $("finTotalMonth").textContent = money(totalMonth);
  $("finTotalPending").textContent = money(totalPending);
  $("finAvgTicket").textContent = money(avgTicket);

  const byService = {};
  concluded.forEach(a => {
    const key = a.service || "—";
    if (!byService[key]) byService[key] = { count:0, total:0 };
    byService[key].count++;
    byService[key].total += Number(a.finalPrice ?? a.price ?? 0);
  });
  const tbody = $("finServiceTable").querySelector("tbody");
  const keys = Object.keys(byService);
  tbody.innerHTML = keys.length ? "" : `<tr><td colspan="3" class="empty-state">Ainda sem sessões finalizadas.</td></tr>`;
  keys.forEach(k => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${k}</td><td>${byService[k].count}</td><td>${money(byService[k].total)}</td>`;
    tbody.appendChild(tr);
  });
}

/* ======================= RELATÓRIOS SEMANAIS ======================= */
async function loadReports(){
  try{
    const qy = query(collection(db,"reports"), orderBy("generatedAt","desc"), limit(60));
    const snap = await getDocs(qy);
    window.__reportsCache = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  }catch(e){ window.__reportsCache = []; }
  renderReportsList();
}
function renderReportsList(){
  const list = window.__reportsCache || [];
  const monthFilter = $("reportMonthFilter").value;
  let filtered = monthFilter ? list.filter(r => (r.weekStart||"").startsWith(monthFilter)) : list.slice(0,4);
  const tbody = $("reportsTable").querySelector("tbody");
  tbody.innerHTML = "";
  if (!filtered.length){
    tbody.innerHTML = `<tr><td colspan="5" class="empty-state">${monthFilter ? "Esse mês ainda não tem relatórios gerados." : "Nenhum relatório gerado ainda."}</td></tr>`;
    return;
  }
  filtered.forEach(r => {
    const tr = document.createElement("tr");
    const gerado = r.generatedAt && r.generatedAt.toDate ? r.generatedAt.toDate().toLocaleDateString("pt-BR") : "—";
    tr.innerHTML = `<td>${fmtBR(r.weekStart)} a ${fmtBR(r.weekEnd)}</td><td>${gerado}</td><td>${money(r.total)}</td><td>${r.count}</td><td><a href="${r.url}" target="_blank" rel="noopener" class="link-btn">Baixar PDF</a></td>`;
    tbody.appendChild(tr);
  });
}
$("reportMonthFilter").addEventListener("change", renderReportsList);

$("genReportBtn").addEventListener("click", async () => {
  $("genReportBtn").disabled = true;
  try{
    const end = new Date(); const start = new Date(); start.setDate(start.getDate()-6);
    const weekStart = toDateStr(start), weekEnd = toDateStr(end);
    const inRange = allAppointments.filter(a => a.date >= weekStart && a.date <= weekEnd && (a.status==="confirmado"||a.status==="concluida"));
    const total = inRange.reduce((s,a) => s + Number(a.finalPrice ?? a.price ?? 0), 0);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit:"pt", format:"a4" });
    let y = 56;
    if (logoDataUrl){ try{ pdf.addImage(logoDataUrl, "PNG", 40, y-28, 150, 63); }catch(e){} }
    pdf.setFont("helvetica","bold"); pdf.setFontSize(14); pdf.setTextColor(20,20,20);
    pdf.text("Relatório semanal de agendamentos", 400, y, { align:"right" }); y += 16;
    pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(90,90,90);
    pdf.text(`Período: ${fmtBR(weekStart)} a ${fmtBR(weekEnd)}`, 400, y, { align:"right" }); y += 50;
    pdf.setDrawColor(200,200,200); pdf.line(40,y,555,y); y += 24;

    pdf.setFont("helvetica","bold"); pdf.setFontSize(12); pdf.setTextColor(20,20,20);
    pdf.text(`Total confirmado/finalizado: ${money(total)}`, 40, y); y += 16;
    pdf.text(`Quantidade de sessões: ${inRange.length}`, 40, y); y += 28;

    const cols = [["Data/Hora",40],["Cliente",150],["Serviço",300],["Status",430],["Valor",500]];
    pdf.setFontSize(9.5); pdf.setFont("helvetica","bold");
    cols.forEach(([label,x]) => pdf.text(label, x, y));
    y += 10; pdf.setDrawColor(220,220,220); pdf.line(40,y,555,y); y += 14;
    pdf.setFont("helvetica","normal");
    inRange.sort((a,b) => (a.date||"").localeCompare(b.date||"")).forEach(a => {
      if (y > 760){ pdf.addPage(); y = 56; }
      pdf.text(`${fmtBR(a.date)} ${a.time}`, 40, y);
      pdf.text(String(a.clientName||"—").slice(0,22), 150, y);
      pdf.text(String(a.service||"—").slice(0,26), 300, y);
      pdf.text(STATUS_LABELS[a.status]||a.status, 430, y);
      pdf.text(money(a.finalPrice ?? a.price), 500, y);
      y += 15;
    });

    pdf.setFontSize(8); pdf.setTextColor(140,140,140);
    pdf.text("Raul Enrique Quiropraxia — relatório gerado automaticamente pelo painel administrativo.", 40, 812);
    const blob = pdf.output("blob");

    const path = `reports/relatorio-${weekStart}-a-${weekEnd}.pdf`;
    const sref = storageRef(storage, path);
    await uploadBytes(sref, blob);
    const url = await getDownloadURL(sref);
    await addDoc(collection(db,"reports"), { weekStart, weekEnd, total, count: inRange.length, url, path, generatedAt: serverTimestamp() });

    window.playSound && window.playSound("success");
    window.UI.toast("Relatório gerado e salvo.", "ok");
    await loadReports();
  }catch(e){
    window.UI.toast("Erro ao gerar relatório.", "err");
  }finally{
    $("genReportBtn").disabled = false;
  }
});
