import { db } from "./firebase-config.js";
import { requireAuth } from "./nav.js";
import { calcDailyBudget, formatBRL, todayISO, firstDayOfMonthISO } from "./finance.js";
import { setupNotificationButton } from "./notifications.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  deleteDoc,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function formatarData(iso) {
  if (!iso) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

requireAuth(async (user) => {
  setupNotificationButton(document.getElementById("btn-notif"));

  async function loadAll() {
    const firstDay = firstDayOfMonthISO();

    const [profileSnap, debtsSnap, expensesSnap, incomesSnap, efSnap] = await Promise.all([
      getDoc(doc(db, "users", user.uid)),
      getDocs(collection(db, "users", user.uid, "debts")),
      getDocs(query(collection(db, "users", user.uid, "expenses"), where("spentAt", ">=", firstDay))),
      getDocs(query(collection(db, "users", user.uid, "incomes"), where("receivedAt", ">=", firstDay))),
      getDoc(doc(db, "users", user.uid, "emergencyFund", "main")),
    ]);

    const profile = profileSnap.data() || {};
    const debts = debtsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((d) => d.status !== "quitada");
    const spentThisMonth = expensesSnap.docs.reduce((s, d) => s + Number(d.data().amount), 0);
    const extraIncome = incomesSnap.docs.reduce((s, d) => s + Number(d.data().amount), 0);
    const ef = efSnap.data() || {};

    const fixedThisMonth = debts
      .filter((d) => d.type === "fixa")
      .reduce((s, d) => s + Number(d.installment_amount || 0), 0);

    const budget = calcDailyBudget({
      monthlyIncome: Number(profile.monthlyIncome || 0),
      extraIncomeThisMonth: extraIncome,
      fixedCommitmentsThisMonth: fixedThisMonth,
      spentSoFarThisMonth: spentThisMonth,
      monthEndGoal: Number(profile.monthEndGoal || 0),
    });

    const efCurrent = Number(ef.currentAmount || 0);
    const efGoal = Number(ef.goalAmount || 0);
    const efPct = efGoal > 0 ? Math.min((efCurrent / efGoal) * 100, 100) : 0;
    const debtRemaining = debts.reduce((s, d) => s + Number(d.remaining_amount), 0);

    document.getElementById("saudacao").textContent = profile.fullName
      ? `Olá, ${profile.fullName.split(" ")[0]} 👋`
      : "Olá 👋";

    const orcDia = document.getElementById("orcamento-dia");
    orcDia.textContent = formatBRL(budget.dailyBudget);
    orcDia.className = budget.isNegative ? "text-3xl text-danger" : "text-3xl text-primary";
    document.getElementById("orcamento-detalhe").textContent = budget.isNegative
      ? "Suas contas fixas e sua meta de sobra já superam sua renda este mês."
      : `Restam ${formatBRL(budget.remainingBudget)} para os próximos ${budget.daysLeft} dias.`;

    document.getElementById("renda-mes").textContent = formatBRL(budget.totalIncome);
    document.getElementById("gasto-mes").textContent = formatBRL(spentThisMonth);
    document.getElementById("dividas-total").textContent = formatBRL(debtRemaining);
    document.getElementById("reserva-pct").textContent = `${efPct.toFixed(0)}%`;

    document.getElementById("resumo-dividas").textContent =
      `${debts.length} em aberto · ${formatBRL(debtRemaining)} restantes`;
    document.getElementById("resumo-reserva").textContent =
      `${formatBRL(efCurrent)} de ${formatBRL(efGoal)} (${efPct.toFixed(0)}%)`;

    // Últimos lançamentos (gastos + renda deste mês), mais recentes primeiro.
    const lancamentos = [
      ...expensesSnap.docs.map((d) => ({
        id: d.id,
        kind: "gasto",
        description: d.data().description,
        amount: Number(d.data().amount),
        date: d.data().spentAt,
      })),
      ...incomesSnap.docs.map((d) => ({
        id: d.id,
        kind: "renda",
        description: d.data().description,
        amount: Number(d.data().amount),
        date: d.data().receivedAt,
      })),
    ]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 5);

    const container = document.getElementById("ultimos-lancamentos");
    if (lancamentos.length === 0) {
      container.innerHTML = `<p class="text-muted text-sm">Nenhum lançamento ainda.</p>`;
    } else {
      container.innerHTML = lancamentos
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
          await loadAll();
        });
      });
    }
  }

  document.getElementById("quick-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const kind = document.getElementById("quick-kind").value;
    const desc = document.getElementById("quick-desc").value;
    const amount = document.getElementById("quick-amount").value;
    if (!desc || !amount) return;

    const today = todayISO();
    if (kind === "gasto") {
      await addDoc(collection(db, "users", user.uid, "expenses"), {
        description: desc,
        amount: Number(amount),
        category: "outros",
        spentAt: today,
        createdAt: new Date().toISOString(),
      });
    } else {
      await addDoc(collection(db, "users", user.uid, "incomes"), {
        description: desc,
        amount: Number(amount),
        recurring: false,
        receivedAt: today,
        createdAt: new Date().toISOString(),
      });
    }
    document.getElementById("quick-desc").value = "";
    document.getElementById("quick-amount").value = "";
    await loadAll();
  });

  await loadAll();
});
