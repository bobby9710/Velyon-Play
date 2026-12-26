const CACHE = "velyon-shell-v5";
const IMAGES = "velyon-images-v5";
const IMAGE_LIMIT = 80;
let imageWrites = Promise.resolve();

function cacheable(response) {
  return response.ok && !/\b(?:no-store|private)\b/i.test(response.headers.get("cache-control") ?? "");
}

const base = new URL(self.registration.scope);
const shell = base.href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const response = await fetch(shell, { cache: "reload" });
    if (!cacheable(response)) throw new Error("Shell unavailable");
    const html = await response.clone().text();
    const assets = Array.from(html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g), match =>
      new URL(match[1], shell).href
    );
    await Promise.all([...assets, new URL("favicon.svg", base).href].map(async url => {
      if (new URL(url).origin !== base.origin) return;
      const asset = await fetch(url, { cache: "reload" });
      if (!asset.ok) throw new Error("Shell asset unavailable");
      if (cacheable(asset)) await cache.put(url, asset);
    }));
    await cache.put(shell, response);
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => (key.startsWith("velyon-shell-") || key.startsWith("velyon-images-")) && key !== CACHE && key !== IMAGES)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== base.origin ||
      !request.url.startsWith(shell) || ("/" + new URL(request.url).pathname.slice(base.pathname.length)).startsWith("/api/") ||
      request.headers.has("range")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(shell)) || Response.error();
    }));
  } else if (["script", "style", "image", "font"].includes(request.destination)) {
    event.respondWith((async () => {
      const image = request.destination === "image";
      const cache = await caches.open(image ? IMAGES : CACHE);
      const cached = await cache.match(request, {
        ignoreVary: !image && request.url.startsWith(new URL("assets/", base).href),
      });
      if (cached && !/\bno-cache\b/i.test(cached.headers.get("cache-control") ?? "")) return cached;
      let response;
      try {
        response = await fetch(request);
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
      if (cacheable(response)) {
        const copy = response.clone();
        if (image) {
          imageWrites = imageWrites.then(async () => {
            await cache.put(request, copy);
            const keys = await cache.keys();
            await Promise.all(keys.slice(0, Math.max(0, keys.length - IMAGE_LIMIT)).map(key => cache.delete(key)));
          }).catch(() => {});
          await imageWrites;
        } else await cache.put(request, copy).catch(() => {});
      }
      return response;
    })());
  }
});
