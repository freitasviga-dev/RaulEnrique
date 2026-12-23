import { auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initTilt } from "./tilt.js";

const links = [
  { href: "dashboard.html", label: "Painel", icon: "📊" },
  { href: "extrato.html", label: "Extrato", icon: "🧾" },
  { href: "dividas.html", label: "Dívidas", icon: "💳" },
  { href: "reserva.html", label: "Reserva de emergência", icon: "🛟" },
  { href: "cartoes.html", label: "Cartões de crédito", icon: "🏦" },
  { href: "empresas.html", label: "Empresas", icon: "🏢" },
  { href: "assistente.html", label: "Assistente de IA", icon: "✨" },
  { href: "configuracoes.html", label: "Configurações", icon: "⚙️" },
];

function currentPage() {
  return location.pathname.split("/").pop() || "index.html";
}

export function renderNav() {
  const page = currentPage();

  const sidebar = document.createElement("aside");
  sidebar.className = "sidebar";
  sidebar.innerHTML = `
    <div class="brand">Gestão <span>Financeira</span></div>
    <nav class="nav-links">
      ${links
        .map(
          (l) => `
        <a href="${l.href}" class="nav-link ${l.href === page ? "active" : ""}">
          <span>${l.icon}</span><span>${l.label}</span>
        </a>`
        )
        .join("")}
    </nav>
    <button id="btn-sair" class="nav-link" style="width:100%;text-align:left;border:none;background:none;cursor:pointer">
      <span>🚪</span><span>Sair</span>
    </button>
  `;

  const mobileNav = document.createElement("nav");
  mobileNav.className = "mobile-nav";
  const mobileLinks = links.filter((l) => l.href !== "configuracoes.html");
  mobileNav.innerHTML = mobileLinks
    .map(
      (l) => `
    <a href="${l.href}" class="mobile-link ${l.href === page ? "active" : ""}">
      <span>${l.icon}</span>${l.label}
    </a>`
    )
    .join("");

  document.body.prepend(sidebar);
  document.body.appendChild(mobileNav);

  sidebar.querySelector("#btn-sair").addEventListener("click", async () => {
    await signOut(auth);
    location.href = "index.html";
  });
}

// Protege as páginas internas: redireciona para index.html se não estiver logado.
// Chame no topo de cada página interna: requireAuth(user => { ...inicializa a página... })
export function requireAuth(onReady) {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      location.href = "index.html";
      return;
    }
    renderNav();
    document.body.classList.add("ready");
    onReady(user);
  });
}
