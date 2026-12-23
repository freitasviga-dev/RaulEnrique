/* =====================================================================
   CONFIGURAÇÕES DO SITE — este é o único arquivo que você pode editar à mão.
   (Preços, horários, endereço, textos etc. são editados pelo painel admin.)
   ===================================================================== */
window.SITE_CONFIG = {
  // Conexão com o Firebase (projeto raulenrique-badec) — não mude, a menos que troque de projeto.
  firebase: {
    apiKey: "AIzaSyDKKAOOcuyNXL9m1Rpe_06l36FL7q748vQ",
    authDomain: "raulenrique-badec.firebaseapp.com",
    projectId: "raulenrique-badec",
    storageBucket: "raulenrique-badec.firebasestorage.app",
    messagingSenderId: "656940784815",
    appId: "1:656940784815:web:b26008d249c13a737cc85a",
    measurementId: "G-0QN184D1WN"
  },

  // E-mail(s) com acesso ao painel admin. Se mudar aqui, mude também em firestore.rules (função isAdmin).
  adminEmails: ["raulenrique10@gmail.com"],

  // Endereço do site (usado nos links de compartilhamento).
  siteUrl: "https://freitasviga-dev.github.io/RaulEnrique/",

  // Fuso horário de Brasília (sem horário de verão). Só altere se o atendimento for em outro fuso.
  tzOffsetHours: -3,

  // Valores iniciais — depois de salvar "Site e contato" no painel, os dados do painel valem mais que estes.
  defaults: {
    whatsapp: "5583981370049",
    googleReviewUrl: "https://share.google/83p4Nedt1tdauYiOr"
  }
};
