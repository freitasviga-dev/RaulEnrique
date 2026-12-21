/* =========================================================
   firebase-config.js
   Inicializa o Firebase (Auth + Firestore + Storage) para todo o site.
   Importado como módulo ES (<script type="module">) por app.js e admin.js.
   ========================================================= */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-storage.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-analytics.js";

// Configuração real do projeto "raulenrique-badec"
const firebaseConfig = {
  apiKey: "AIzaSyDKKAOOcuyNXL9m1Rpe_06l36FL7q748vQ",
  authDomain: "raulenrique-badec.firebaseapp.com",
  projectId: "raulenrique-badec",
  storageBucket: "raulenrique-badec.firebasestorage.app",
  messagingSenderId: "656940784815",
  appId: "1:656940784815:web:b26008d249c13a737cc85a",
  measurementId: "G-0QN184D1WN",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Mantém o usuário logado entre visitas
setPersistence(auth, browserLocalPersistence).catch(() => {});

// Analytics é opcional e só roda se o navegador suportar
isSupported()
  .then((ok) => { if (ok) getAnalytics(app); })
  .catch(() => {});

/* -------------------------------------------------------
   E-mails com acesso ao painel administrativo.
   IMPORTANTE: troque pelo(s) e-mail(s) que você vai usar
   para entrar em admin.html. Esse e-mail precisa existir em
   Firebase Console > Authentication > Users (crie-o lá,
   manualmente, uma única vez).
   ------------------------------------------------------- */
export const ADMIN_EMAILS = [
  "RaulEnrique10@gmail.com",
];
