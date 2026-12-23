/* Service worker — Raul Enrique · Quiropraxista (versão 261223.8f40b6)
   • Páginas, scripts e estilos: SEMPRE tenta a internet primeiro (você publica e o site novo aparece na hora);
     sem internet, usa a última cópia guardada.
   • Imagens, fontes e ícones: usa a cópia guardada e atualiza em segundo plano (abre rápido).
   • Nunca interfere no Firebase (login, banco de dados) nem em vídeos.
   • Se algo parecer estranho: abra o site com  ?nosw  no final do endereço para desligar este recurso. */
const VER = "261223.8f40b6";
const SHELL = "re-shell-" + VER;
const RUNTIME = "re-assets-v1";
const PRECACHE = [
  "offline.html", "offline.js?v=" + VER, "style.css?v=" + VER,
  "font-instrument-serif-400.woff", "font-instrument-sans-400.woff", "font-instrument-sans-700.woff",
  "img-logo.webp", "img-emblema-sm.webp", "icon-192.png", "favicon-32.png"
];
const MAX_RUNTIME = 140;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // um arquivo ausente não pode impedir a instalação
    await Promise.allSettled(PRECACHE.map((u) => cache.add(new Request(u, { cache: "reload" }))));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => { if (event.data === "SKIP_WAITING") self.skipWaiting(); });

const isDoc = (req) => req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
const isCode = (u) => /\.(js|css|json|webmanifest)$/i.test(u.pathname);
const okToStore = (res) => res && res.status === 200 && res.type === "basic";

function withTimeout(req, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(req, { signal: ctl.signal }).finally(() => clearTimeout(t));
}

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await withTimeout(req, req.mode === "navigate" ? 6000 : 9000);
    if (okToStore(res)) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) || (req.mode === "navigate" ? await cache.match(req, { ignoreSearch: true }) : undefined);
    if (hit) return hit;
    if (req.mode === "navigate") { const off = await cache.match("offline.html"); if (off) return off; }
    return Response.error();
  }
}

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => { if (okToStore(res)) { cache.put(req, res.clone()).then(() => trim(cache, MAX_RUNTIME)); } return res; }).catch(() => null);
  if (hit) return hit;
  return (await net) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // Firebase, fontes externas etc.: direto na internet
  if (req.headers.has("range")) return;                     // vídeos (trechos)
  if (/\.(mp4|webm|mov|m4v|mp3)$/i.test(url.pathname)) return;
  if (url.pathname.endsWith("/sw.js")) return;
  if (isDoc(req) || isCode(url)) { event.respondWith(networkFirst(req)); return; }
  event.respondWith(staleWhileRevalidate(req));
});
