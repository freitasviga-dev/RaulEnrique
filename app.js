import { db } from "./firebase-config.js";
import {
  collection,
  getDocs,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

const COLECAO = "exemplo";

export async function carregarDados() {
  const listaEl = document.getElementById("lista-itens");

  try {
    const querySnapshot = await getDocs(collection(db, COLECAO));
    if (listaEl) listaEl.innerHTML = "";

    querySnapshot.forEach((doc) => {
      const dados = doc.data();
      console.log(doc.id, "=>", dados);

      if (listaEl) {
        const li = document.createElement("li");
        li.textContent = dados.titulo ?? doc.id;
        listaEl.appendChild(li);
      }
    });
  } catch (error) {
    console.error("Erro ao buscar documentos:", error);
  }
}

carregarDados();
