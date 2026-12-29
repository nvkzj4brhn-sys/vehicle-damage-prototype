// Closes the page off from other pages (COOP and COEP), which browsers ask for before several workers may use the same memory: the physics needs that to run on several cores.
// A server can say so itself; GitHub Pages cannot, so this service worker adds it to the page on its way in. It keeps nothing, and always asks for the newest page.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => fetch(e.request)).then(r => {
    if (!r.ok || r.type === 'opaqueredirect') return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
  }));
});
