// Runs even when Delta is closed: rings, opens the right page, and says so when the network is gone.

const SHARED = "delta-partage";
/** What the pages keep: small models that run on the device. */
const KEPT = [SHARED, "delta-modeles"];

// A new version waits for the application to be closed (no skipWaiting): taking over at once would
// cut the page being loaded through the older one, and that page would never open.

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // An earlier application at this address may have left something.
      for (const key of await caches.keys()) if (!KEPT.includes(key)) await caches.delete(key);
      await self.clients.claim();
    })()
  );
});

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(notice.title || "Delta", {
      body: notice.body || "",
      tag: notice.tag || "delta",
      renotify: true,
      icon: "/icones/delta-192.png",
      badge: "/icones/marque-96.png",
      lang: "fr",
      data: { url: notice.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only pages of this site.
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  const path = url.origin === self.location.origin ? url.pathname + url.search : "/";
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!open) return self.clients.openWindow(path);
      // The page changes by itself: reloading it would cut a conversation.
      open.postMessage({ delta: "ouvrir", path });
      return open.focus();
    })()
  );
});

const OFFLINE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Delta</title>
<style>html{background:#05070b;color:#eaf0f6;font:1rem/1.5 system-ui,sans-serif}body{min-height:100dvh;margin:0;display:grid;place-content:center;justify-items:center;text-align:center;padding:0 1.5rem}
svg{width:7rem;color:#9cdcff;opacity:.55}h1{font:400 1.9rem/1.2 Georgia,serif;margin:1.5rem 0 .4rem}p{color:#94a3b5;margin:0 0 1.5rem;max-width:22rem}button{font:inherit;border:0;border-radius:10px;background:#9cdcff;color:#05070b;padding:.7rem 1.4rem}</style>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=".8" stroke-linejoin="round"><path d="M12 3.5 21 19.5H3ZM12 3.5 13.9 14.7 3 19.5M13.9 14.7 21 19.5"/></svg>
<h1>Pas de réseau</h1><p>Delta a besoin de la connexion pour penser et parler. La page reviendra dès que le réseau sera là.</p><button onclick="location.reload()">Réessayer</button>
<script>const back=()=>fetch("/icon.svg",{method:"HEAD",cache:"no-store"}).then(()=>location.reload(),()=>{});addEventListener("online",back);setInterval(back,4000)</script></html>`;

// Another application shares something with Delta: keep it at hand, and open the console.
async function shared(request) {
  try {
    const form = await request.formData();
    const word = (name) => String(form.get(name) ?? "").slice(0, 20000);
    const files = form.getAll("fichiers").filter((f) => typeof f !== "string" && f.size);
    await caches.delete(SHARED);
    const cache = await caches.open(SHARED);
    await Promise.all(files.map((f, i) => cache.put(`/partage/fichier-${i}`, new Response(f, { headers: { "Content-Type": f.type || "application/octet-stream" } }))));
    const words = { titre: word("titre"), texte: word("texte"), lien: word("lien"), fichiers: files.map((f) => ({ name: f.name, type: f.type })) };
    await cache.put("/partage/mots", new Response(JSON.stringify(words), { headers: { "Content-Type": "application/json" } }));
    return Response.redirect("/?partage=1", 303);
  } catch {
    return Response.redirect("/", 303);
  }
}

self.addEventListener("fetch", (event) => {
  if (event.request.method === "POST" && new URL(event.request.url).pathname === "/partage") return event.respondWith(shared(event.request));
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
