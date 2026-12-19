import { db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";
import { carregarDados } from "./app.js";

const COLECAO = "exemplo";
const form = document.getElementById("form-item");
const inputTitulo = document.getElementById("campo-titulo");
const statusEl = document.getElementById("status-admin");

if (form && inputTitulo) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const titulo = inputTitulo.value.trim();
    if (!titulo) return;

    try {
      await addDoc(collection(db, COLECAO), {
        titulo,
        criadoEm: serverTimestamp(),
      });
      inputTitulo.value = "";
      if (statusEl) statusEl.textContent = "Salvo com sucesso.";
      await carregarDados();
    } catch (error) {
      console.error("Erro ao salvar:", error);
      if (statusEl) statusEl.textContent = "Erro ao salvar. Veja o console.";
    }
  });
}
