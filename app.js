import { db } from './firebase-config.js';
import { collection, getDocs, addDoc } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

async function carregarDados() {
  try {
    const querySnapshot = await getDocs(collection(db, "exemplo"));
    querySnapshot.forEach((doc) => {
      console.log(doc.id, " => ", doc.data());
    });
  } catch (error) {
    console.error("Erro ao buscar documentos: ", error);
  }
}

carregarDados();
