/* Service worker mínimo — só existe para permitir "instalar" o site
   (cliente e painel admin) como app no celular/computador.
   Não guarda dados sensíveis, não funciona offline de verdade:
   o site sempre busca a versão mais nova quando há internet. */
const CACHE_NAME = "re-quiro-shell-v1";
const SHELL_FILES = ["style.css","ui.js","sound.js","logo.png","logo-icon.png"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
