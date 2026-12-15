// Service worker do PWA. Escrito a mao (sem Workbox) para deixar as estrategias de cache explicitas.
// Troque a versao para descartar de vez os caches antigos em um novo deploy (os arquivos de _next/static tem hash no nome e nunca ficam velhos).
const VERSION = "v5";
const STATIC_CACHE = `static-${VERSION}`; // _next/static: o nome tem hash, entao nunca muda. Cache primeiro.
const ASSET_CACHE = `assets-${VERSION}`; // icones e telas de abertura: usa a copia e atualiza por tras.
const PAGES_CACHE = `pages-${VERSION}`; // ultima copia de cada tela: abre mesmo sem internet.
const OFFLINE_URL = "/offline.html";
// Com uma copia guardada, a tela espera a rede so este tempo (ms) antes de abrir a copia: internet ruim nao deixa o app em branco.
const NAVIGATION_WAIT = 3500;
// Quantos arquivos cada cache guarda (os mais antigos saem primeiro), para o cache nao crescer sem fim a cada versao nova do site.
const LIMITS = { [STATIC_CACHE]: 200, [ASSET_CACHE]: 60, [PAGES_CACHE]: 40 };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(ASSET_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // A rede ja comeca a buscar a tela enquanto o service worker acorda: abrir o app fica mais rapido.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => undefined);
      const keep = new Set([STATIC_CACHE, ASSET_CACHE, PAGES_CACHE]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// Quem quiser trocar de versao na hora manda "SKIP_WAITING".
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function trim(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - LIMITS[name]))) await cache.delete(key);
}

async function remember(name, request, response) {
  const cache = await caches.open(name);
  await cache.put(request, response);
  await trim(name);
}

/** Arquivos com hash no nome: se ja esta guardado, nunca vai a rede. */
async function cacheFirst(event, name) {
  const cached = await caches.match(event.request, { cacheName: name });
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(remember(name, event.request, response.clone()));
  return response;
}

/** Icones e telas de abertura: responde com a copia na hora e atualiza a copia por tras. */
async function staleWhileRevalidate(event, name) {
  const cached = await caches.match(event.request, { cacheName: name });
  const refresh = fetch(event.request).then((response) => {
    if (response.ok) event.waitUntil(remember(name, event.request, response.clone()));
    return response;
  });
  if (cached) {
    event.waitUntil(refresh.catch(() => undefined));
    return cached;
  }
  return refresh;
}

/**
 * Abrir uma tela: a rede manda (sempre a versao mais nova), e cada tela boa fica guardada. Sem internet abre a ultima copia (ou a tela
 * de "sem conexao"); com internet ruim, se ja ha copia, abre a copia depois de NAVIGATION_WAIT e a rede atualiza a copia para a proxima vez.
 */
async function openPage(event) {
  const { request } = event;
  const url = new URL(request.url);
  // A copia vale para o endereco sem a parte depois do "?": a tela e a mesma, so os dados mudam (e nao enche o cache).
  const key = new Request(url.origin + url.pathname);
  const network = (async () => (await event.preloadResponse) ?? fetch(request))();
  const fresh = network.then((response) => {
    if (response.ok && (response.headers.get("content-type") ?? "").includes("text/html")) event.waitUntil(remember(PAGES_CACHE, key, response.clone()));
    return response;
  });

  const copy = await caches.match(key, { cacheName: PAGES_CACHE });
  if (!copy) return fresh.catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error());

  event.waitUntil(fresh.catch(() => undefined));
  const answer = await Promise.race([fresh.catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), NAVIGATION_WAIT))]);
  // Resposta de erro do servidor (5xx) tambem cai na copia.
  return answer && answer.status < 500 ? answer : copy;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Firebase (Auth e Realtime Database) e outras origens passam direto: o SDK cuida de reconexao.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Rotas do servidor (/api: resumo, falhas...) nunca ficam guardadas no aparelho.
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(event, STATIC_CACHE));
  } else if (url.pathname.startsWith("/icons/") || url.pathname.startsWith("/splash/")) {
    event.respondWith(staleWhileRevalidate(event, ASSET_CACHE));
  } else if (request.mode === "navigate") {
    event.respondWith(openPage(event));
  }
});

// Ao tocar em uma notificacao, foca a aba aberta (ou abre uma nova) na tela relacionada.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data?.href ?? "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => "focus" in client);
      if (open) return open.navigate(href).then((client) => client?.focus());
      return self.clients.openWindow(href);
    }),
  );
});
