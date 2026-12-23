import { db } from "./firebase-config.js";
import { requireAuth } from "./nav.js";
import { formatBRL, firstDayOfMonthISO } from "./finance.js";
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

requireAuth(async (user) => {
  let todos = []; // { id, kind, description, amount, date }
  let filtro = "mes";

  async function carregar() {
    const [expensesSnap, incomesSnap] = await Promise.all([
      getDocs(collection(db, "users", user.uid, "expenses")),
      getDocs(collection(db, "users", user.uid, "incomes")),
    ]);

    const gastos = expensesSnap.docs.map((d) => ({
      id: d.id,
      kind: "gasto",
      description: d.data().description,
      amount: Number(d.data().amount),
      date: d.data().spentAt,
    }));
    const rendas = incomesSnap.docs.map((d) => ({
      id: d.id,
      kind: "renda",
      description: d.data().description,
      amount: Number(d.data().amount),
      date: d.data().receivedAt,
    }));

    todos = [...gastos, ...rendas].sort((a, b) => (a.date < b.date ? 1 : -1));
    render();
  }

  function filtrados() {
    const primeiroDiaMes = firstDayOfMonthISO();
    return todos.filter((l) => {
      if (filtro === "mes" && l.date < primeiroDiaMes) return false;
      if (filtro === "gasto" && l.kind !== "gasto") return false;
      if (filtro === "renda" && l.kind !== "renda") return false;
      return true;
    });
  }

  function render() {
    const lista = filtrados();
    const container = document.getElementById("lista-lancamentos");
    const vazio = document.getElementById("vazio-msg");

    const totalGastos = lista.filter((l) => l.kind === "gasto").reduce((s, l) => s + l.amount, 0);
    const totalRendas = lista.filter((l) => l.kind === "renda").reduce((s, l) => s + l.amount, 0);
    document.getElementById("total-gastos").textContent = formatBRL(totalGastos);
    document.getElementById("total-rendas").textContent = formatBRL(totalRendas);

    if (lista.length === 0) {
      container.innerHTML = "";
      container.appendChild(vazio);
      vazio.classList.remove("hidden");
      return;
    }

    container.innerHTML = lista
      .map(
        (l) => `
      <div class="lancamento-item" data-id="${l.id}" data-kind="${l.kind}">
        <div class="lancamento-info">
          <span class="lancamento-desc">${escapeHtml(l.description || "(sem descrição)")}</span>
          <span class="lancamento-meta">${formatarData(l.date)} · ${l.kind === "gasto" ? "Gasto" : "Renda"}</span>
        </div>
        <div class="row" style="align-items:center;gap:0.5rem">
          <span class="lancamento-valor ${l.kind}">${l.kind === "gasto" ? "-" : "+"} ${formatBRL(l.amount)}</span>
          <button class="lancamento-del" title="Apagar" data-id="${l.id}" data-kind="${l.kind}">🗑️</button>
        </div>
      </div>`
      )
      .join("");

    container.querySelectorAll(".lancamento-del").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { id, kind } = btn.dataset;
        if (!confirm("Apagar este lançamento?")) return;
        const colecao = kind === "gasto" ? "expenses" : "incomes";
        await deleteDoc(doc(db, "users", user.uid, colecao, id));
        await carregar();
      });
    });
  }

  function formatarData(iso) {
    if (!iso) return "";
    const [ano, mes, dia] = iso.split("-");
    return `${dia}/${mes}/${ano}`;
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  document.querySelectorAll(".filter-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      filtro = tab.dataset.filter;
      render();
    });
  });

  await carregar();
});
