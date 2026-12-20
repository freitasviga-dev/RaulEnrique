/* =========================================================
   admin.js — lógica do painel administrativo (admin.html)
   ========================================================= */
import { auth, db, ADMIN_EMAILS } from "./firebase-config.js";
import {
  signInWithEmailAndPassword, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs,
  query, where, orderBy, limit,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const brl = (n) => "R$ " + Number(n || 0).toFixed(2).replace(".", ",");
const fmtDatePt = (iso) => { if (!iso) return "—"; const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
const escapeHtml = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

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

let scheduleState = null;
let servicesState = null;
let promotionsState = null;
let allClients = [];
let allAppointments = [];

/* --------------------------- efeito 3D nos cartões estáticos --------------------------- */
if (window.UI) window.UI.attachTiltAll(".tilt");

/* --------------------------- login --------------------------- */
$("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("adminLoginSubmit");
  const spinner = btn.querySelector(".spinner");
  $("adminLoginError").textContent = "";
  btn.disabled = true; spinner.classList.remove("hidden");
  try {
    await signInWithEmailAndPassword(auth, $("adminEmail").value.trim(), $("adminPassword").value);
  } catch (err) {
    $("adminLoginError").textContent = "E-mail ou senha incorretos.";
    window.playSound && window.playSound("error");
  } finally {
    btn.disabled = false; spinner.classList.add("hidden");
  }
});
$("adminLogoutBtn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    $("adminShell").classList.add("hidden");
    $("adminLoginView").classList.remove("hidden");
    return;
  }
  const emailOk = ADMIN_EMAILS.map((e) => e.toLowerCase()).includes((user.email || "").toLowerCase());
  if (!emailOk) {
    $("adminLoginError").textContent = "Este e-mail não tem acesso ao painel administrativo.";
    await signOut(auth);
    return;
  }
  $("adminLoginView").classList.add("hidden");
  $("adminShell").classList.remove("hidden");
  window.playSound && window.playSound("success");
  await loadEverything();
});

/* --------------------------- navegação entre seções --------------------------- */
document.querySelectorAll(".admin-nav button[data-sec]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".admin-nav button[data-sec]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".admin-section").forEach((s) => s.classList.add("hidden"));
    $("sec-" + btn.dataset.sec).classList.remove("hidden");
    window.playSound && window.playSound("click");
  });
});

/* --------------------------- carregar tudo --------------------------- */
async function loadEverything() {
  await Promise.all([loadSchedule(), loadServices(), loadPromotions(), loadClients(), loadAppointments()]);
  renderOverview();
}

/* =========================================================
   AGENDA
   ========================================================= */
async function loadSchedule() {
  const snap = await getDoc(doc(db, "config", "schedule"));
  scheduleState = snap.exists() ? { ...DEFAULT_SCHEDULE, ...snap.data() } : { ...DEFAULT_SCHEDULE };
  renderSchedule();
}

function renderSchedule() {
  const wd = $("workDaysWrap");
  wd.innerHTML = "";
  WEEKDAYS.forEach((label, idx) => {
    const chip = document.createElement("div");
    const active = scheduleState.workDays.includes(idx);
    chip.className = "chip";
    chip.style.cursor = "pointer";
    chip.style.borderColor = active ? "var(--accent-border)" : "";
    chip.style.color = active ? "var(--accent)" : "";
    chip.textContent = label;
    chip.addEventListener("click", () => {
      scheduleState.workDays = active
        ? scheduleState.workDays.filter((d) => d !== idx)
        : [...scheduleState.workDays, idx];
      renderSchedule();
    });
    wd.appendChild(chip);
  });

  const slotsWrap = $("timeSlotsWrap");
  slotsWrap.innerHTML = "";
  [...scheduleState.timeSlots].sort().forEach((t) => {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `<span>${t}</span>`;
    const rm = document.createElement("button");
    rm.type = "button"; rm.innerHTML = "&times;";
    rm.addEventListener("click", () => {
      scheduleState.timeSlots = scheduleState.timeSlots.filter((s) => s !== t);
      renderSchedule();
    });
    chip.appendChild(rm);
    slotsWrap.appendChild(chip);
  });

  const blockedWrap = $("blockedDatesWrap");
  blockedWrap.innerHTML = "";
  if (!scheduleState.blockedDates.length) blockedWrap.innerHTML = '<p class="muted">Nenhuma data bloqueada.</p>';
  [...scheduleState.blockedDates].sort().forEach((d) => {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `<span>${fmtDatePt(d)}</span>`;
    const rm = document.createElement("button");
    rm.type = "button"; rm.innerHTML = "&times;";
    rm.addEventListener("click", () => {
      scheduleState.blockedDates = scheduleState.blockedDates.filter((x) => x !== d);
      renderSchedule();
    });
    chip.appendChild(rm);
    blockedWrap.appendChild(chip);
  });
}

$("addSlotBtn").addEventListener("click", () => {
  const v = $("newSlotInput").value;
  if (!v) return;
  if (!scheduleState.timeSlots.includes(v)) scheduleState.timeSlots.push(v);
  $("newSlotInput").value = "";
  renderSchedule();
});
$("addBlockedBtn").addEventListener("click", () => {
  const v = $("newBlockedInput").value;
  if (!v) return;
  if (!scheduleState.blockedDates.includes(v)) scheduleState.blockedDates.push(v);
  $("newBlockedInput").value = "";
  renderSchedule();
});
$("saveScheduleBtn").addEventListener("click", async () => {
  try {
    await setDoc(doc(db, "config", "schedule"), scheduleState);
    UI.toast("Agenda salva com sucesso.", "ok");
  } catch { UI.toast("Não foi possível salvar a agenda.", "err"); }
});

/* =========================================================
   SERVIÇOS
   ========================================================= */
async function loadServices() {
  const snap = await getDoc(doc(db, "config", "services"));
  servicesState = snap.exists() && Array.isArray(snap.data().list) && snap.data().list.length
    ? snap.data().list
    : DEFAULT_SERVICES.map((s) => ({ ...s }));
  renderServices();
}

function renderServices() {
  const wrap = $("servicesList");
  wrap.innerHTML = "";
  servicesState.forEach((s, idx) => {
    const card = document.createElement("div");
    card.className = "glass panel";
    card.innerHTML = `
      <div class="inline-form">
        <div class="field" style="flex:2;"><label>Nome</label><input data-f="name" type="text" value="${escapeHtml(s.name)}"></div>
        <div class="field"><label>Preço (R$)</label><input data-f="price" type="number" step="0.01" value="${s.price}"></div>
        <div class="field" style="display:flex;align-items:center;gap:8px;flex:0 0 auto;">
          <label style="margin:0;"><input data-f="active" type="checkbox" ${s.active !== false ? "checked" : ""}> Ativo</label>
        </div>
        <button class="btn btn-danger btn-sm" type="button" data-rm>Remover</button>
      </div>
      <div class="field" style="margin-top:12px;"><label>Descrição</label><textarea data-f="description">${escapeHtml(s.description)}</textarea></div>
    `;
    card.querySelector("[data-f='name']").addEventListener("input", (e) => s.name = e.target.value);
    card.querySelector("[data-f='price']").addEventListener("input", (e) => s.price = Number(e.target.value));
    card.querySelector("[data-f='active']").addEventListener("change", (e) => s.active = e.target.checked);
    card.querySelector("[data-f='description']").addEventListener("input", (e) => s.description = e.target.value);
    card.querySelector("[data-rm]").addEventListener("click", () => {
      servicesState.splice(idx, 1);
      renderServices();
    });
    wrap.appendChild(card);
  });
}
$("addServiceBtn").addEventListener("click", () => {
  servicesState.push({ id: "serv_" + Date.now(), name: "Novo serviço", price: 0, description: "", active: true });
  renderServices();
});
$("saveServicesBtn").addEventListener("click", async () => {
  try {
    await setDoc(doc(db, "config", "services"), { list: servicesState });
    UI.toast("Serviços salvos com sucesso.", "ok");
  } catch { UI.toast("Não foi possível salvar os serviços.", "err"); }
});

/* =========================================================
   PROMOÇÕES
   ========================================================= */
async function loadPromotions() {
  const snap = await getDoc(doc(db, "config", "promotions"));
  promotionsState = snap.exists() && Array.isArray(snap.data().list) ? snap.data().list : [];
  renderPromotions();
}
function renderPromotions() {
  const wrap = $("promotionsList");
  wrap.innerHTML = "";
  if (!promotionsState.length) wrap.innerHTML = '<p class="muted">Nenhuma promoção cadastrada.</p>';
  promotionsState.forEach((p, idx) => {
    const card = document.createElement("div");
    card.className = "glass panel";
    card.innerHTML = `
      <div class="inline-form">
        <div class="field" style="flex:2;"><label>Título</label><input data-f="title" type="text" value="${escapeHtml(p.title)}"></div>
        <div class="field" style="display:flex;align-items:center;gap:8px;flex:0 0 auto;">
          <label style="margin:0;"><input data-f="active" type="checkbox" ${p.active ? "checked" : ""}> Ativa</label>
        </div>
        <button class="btn btn-danger btn-sm" type="button" data-rm>Remover</button>
      </div>
      <div class="field" style="margin-top:12px;"><label>Descrição</label><textarea data-f="description">${escapeHtml(p.description)}</textarea></div>
    `;
    card.querySelector("[data-f='title']").addEventListener("input", (e) => p.title = e.target.value);
    card.querySelector("[data-f='active']").addEventListener("change", (e) => p.active = e.target.checked);
    card.querySelector("[data-f='description']").addEventListener("input", (e) => p.description = e.target.value);
    card.querySelector("[data-rm]").addEventListener("click", () => { promotionsState.splice(idx, 1); renderPromotions(); });
    wrap.appendChild(card);
  });
}
$("addPromoBtn").addEventListener("click", () => {
  promotionsState.push({ title: "Nova promoção", description: "", active: true });
  renderPromotions();
});
$("savePromotionsBtn").addEventListener("click", async () => {
  try {
    await setDoc(doc(db, "config", "promotions"), { list: promotionsState });
    UI.toast("Promoções salvas com sucesso.", "ok");
  } catch { UI.toast("Não foi possível salvar as promoções.", "err"); }
});

/* =========================================================
   CLIENTES
   ========================================================= */
async function loadClients() {
  const snap = await getDocs(collection(db, "users"));
  allClients = [];
  snap.forEach((d) => allClients.push({ uid: d.id, ...d.data() }));
  renderClients(allClients);
}
function renderClients(list) {
  $("clientsCountLabel").textContent = `${list.length} cliente${list.length === 1 ? "" : "s"} cadastrado${list.length === 1 ? "" : "s"}`;
  const tbody = $("clientsTable").querySelector("tbody");
  tbody.innerHTML = "";
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">Nenhum cliente encontrado.</div></td></tr>`;
    return;
  }
  list.forEach((c) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><b>${escapeHtml(c.name)}</b></td>
      <td>${c.age || "—"}</td>
      <td>${c.height ? c.height + "cm" : "—"} / ${c.weight ? c.weight + "kg" : "—"}</td>
      <td>${escapeHtml(c.email)}</td>
      <td>${c.createdAt && c.createdAt.toDate ? c.createdAt.toDate().toLocaleDateString("pt-BR") : "—"}</td>
      <td class="flex gap-8">
        <button class="btn btn-sm btn-ghost" data-pdf>Baixar ficha</button>
        <button class="btn btn-sm btn-danger" data-del>Excluir</button>
      </td>
    `;
    tr.querySelector("[data-pdf]").addEventListener("click", (e) => generateFichaPDF(c, e.target));
    tr.querySelector("[data-del]").addEventListener("click", () => deleteClient(c));
    tbody.appendChild(tr);
  });
}
async function deleteClient(c) {
  const ok = window.confirm(
    `Remover o cadastro de "${c.name}" (${c.email})?\n\n` +
    `Isso apaga a ficha/prontuário salvo no site. O login dele no Firebase ` +
    `Authentication NÃO é apagado por aqui — se quiser bloquear o acesso ` +
    `dele também, remova em Authentication > Users no Firebase Console.`
  );
  if (!ok) return;
  try {
    await deleteDoc(doc(db, "users", c.uid));
    allClients = allClients.filter((x) => x.uid !== c.uid);
    renderClients(allClients.filter((x) => (x.name || "").toLowerCase().includes($("clientSearch").value.trim().toLowerCase())));
    renderOverview();
    UI.toast("Cadastro removido.", "ok");
  } catch {
    UI.toast("Não foi possível remover. Verifique as regras do Firestore.", "err");
  }
}

$("clientSearch").addEventListener("input", (e) => {
  const term = e.target.value.trim().toLowerCase();
  renderClients(allClients.filter((c) => (c.name || "").toLowerCase().includes(term)));
});

/* =========================================================
   AGENDAMENTOS
   ========================================================= */
async function loadAppointments() {
  const snap = await getDocs(query(collection(db, "appointments"), orderBy("createdAt", "desc"), limit(300)));
  allAppointments = [];
  snap.forEach((d) => allAppointments.push({ id: d.id, ...d.data() }));
  renderAppointments(allAppointments);
}
function renderAppointments(list) {
  const tbody = $("apptTable").querySelector("tbody");
  tbody.innerHTML = "";
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">Nenhum agendamento ainda.</div></td></tr>`;
    return;
  }
  list.forEach((a) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><b>${escapeHtml(a.userName)}</b><br><span class="muted">${escapeHtml(a.userEmail)}</span></td>
      <td>${escapeHtml(a.service)}</td>
      <td>${fmtDatePt(a.date)}</td>
      <td>${a.time}</td>
      <td>${brl(a.price)}</td>
      <td><span class="badge ${a.status}">${a.status}</span></td>
      <td class="flex gap-8">
        ${a.status !== "confirmado" ? '<button class="btn btn-sm btn-accent" data-act="confirmado">Confirmar</button>' : ""}
        ${a.status !== "cancelado" ? '<button class="btn btn-sm btn-danger" data-act="cancelado">Cancelar</button>' : ""}
      </td>
    `;
    tr.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "appointments", a.id), { status: btn.dataset.act });
          a.status = btn.dataset.act;
          renderAppointments(list);
          renderOverview();
          UI.toast("Status atualizado.", "ok");
        } catch { UI.toast("Não foi possível atualizar.", "err"); }
      });
    });
    tbody.appendChild(tr);
  });
}
$("apptStatusFilter").addEventListener("change", (e) => {
  const v = e.target.value;
  renderAppointments(v ? allAppointments.filter((a) => a.status === v) : allAppointments);
});

/* =========================================================
   VISÃO GERAL
   ========================================================= */
function renderOverview() {
  $("statClients").textContent = allClients.length;
  const pending = allAppointments.filter((a) => a.status === "pendente");
  const confirmed = allAppointments.filter((a) => a.status === "confirmado");
  $("statPending").textContent = pending.length;
  $("statConfirmed").textContent = confirmed.length;
  const revenue = [...pending, ...confirmed].reduce((sum, a) => sum + Number(a.price || 0), 0);
  $("statRevenue").textContent = brl(revenue);

  const tbody = $("recentApptTable").querySelector("tbody");
  tbody.innerHTML = "";
  allAppointments.slice(0, 8).forEach((a) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${escapeHtml(a.userName)}</td><td>${escapeHtml(a.service)}</td><td>${fmtDatePt(a.date)}</td><td>${a.time}</td><td><span class="badge ${a.status}">${a.status}</span></td>`;
    tbody.appendChild(tr);
  });
}

/* =========================================================
   GERAÇÃO DE FICHA EM PDF
   ========================================================= */
function imageUrlToDataURL(url) {
  return fetch(url)
    .then((r) => r.blob())
    .then((blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }))
    .catch(() => null);
}

async function generateFichaPDF(client, triggerBtn) {
  const originalLabel = triggerBtn.textContent;
  triggerBtn.textContent = "Gerando...";
  triggerBtn.disabled = true;
  try {
    const apptSnap = await getDocs(query(collection(db, "appointments"), where("uid", "==", client.uid)));
    const appts = [];
    apptSnap.forEach((d) => appts.push(d.data()));
    appts.sort((a, b) => (a.date || "").localeCompare(b.date || ""));

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = pdf.internal.pageSize.getWidth();
    let y = 50;

    const logoData = await imageUrlToDataURL("logo.png");
    if (logoData) {
      try { pdf.addImage(logoData, "PNG", 40, y - 20, 60, 60); } catch { /* formato não suportado, segue sem logo */ }
    }
    pdf.setFont("times", "bold"); pdf.setFontSize(18);
    pdf.text("Raul Enrique Quiropraxia", 112, y);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(90);
    pdf.text("Ficha técnica do paciente — gerada em " + new Date().toLocaleString("pt-BR"), 112, y + 16);
    pdf.setTextColor(0);
    y += 60;

    pdf.setDrawColor(200); pdf.line(40, y, pageW - 40, y); y += 24;

    pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.text("Dados do paciente", 40, y); y += 20;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(11);
    const infoLines = [
      `Nome: ${client.name || "—"}`,
      `E-mail: ${client.email || "—"}`,
      `Idade: ${client.age || "—"}    Altura: ${client.height ? client.height + " cm" : "—"}    Peso: ${client.weight ? client.weight + " kg" : "—"}`,
    ];
    infoLines.forEach((l) => { pdf.text(l, 40, y); y += 18; });
    y += 8;

    const q = client.questionnaire;
    if (q) {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.text("Anamnese / ficha de avaliação", 40, y); y += 20;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(11);
      const qa = [
        ["Motivo do agendamento", q.motivo],
        ["Local da dor", q.onde],
        ["Principais dores/sintomas", q.principaisDores],
        ["Intensidade da dor (0-10)", String(q.intensidade)],
        ["Maior dificuldade de movimento", q.dificuldadeMovimento],
        ["Observações", q.obs || "—"],
      ];
      qa.forEach(([label, value]) => {
        pdf.setFont("helvetica", "bold");
        pdf.text(label + ":", 40, y); y += 15;
        pdf.setFont("helvetica", "normal");
        const split = pdf.splitTextToSize(String(value || "—"), pageW - 80);
        pdf.text(split, 40, y); y += split.length * 14 + 8;
        if (y > 740) { pdf.addPage(); y = 50; }
      });
      y += 6;
    }

    pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.text("Serviços agendados", 40, y); y += 20;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(11);
    if (!appts.length) {
      pdf.text("Nenhum agendamento registrado até o momento.", 40, y); y += 18;
    } else {
      appts.forEach((a) => {
        if (y > 740) { pdf.addPage(); y = 50; }
        pdf.text(`${fmtDatePt(a.date)} às ${a.time} — ${a.service} — ${brl(a.price)} — status: ${a.status}`, 40, y);
        y += 16;
      });
    }

    pdf.setFontSize(9); pdf.setTextColor(140);
    pdf.text("Documento confidencial — uso exclusivo da clínica Raul Enrique Quiropraxia.", 40, 810);

    pdf.save(`ficha-${(client.name || "paciente").replace(/\s+/g, "_").toLowerCase()}.pdf`);
    UI.toast("Ficha gerada com sucesso.", "ok");
  } catch (err) {
    UI.toast("Não foi possível gerar a ficha.", "err");
  } finally {
    triggerBtn.textContent = originalLabel;
    triggerBtn.disabled = false;
  }
}
