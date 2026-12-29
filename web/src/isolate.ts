// Asks for a page that is closed off from others, so that the physics may use several cores: see public/isolate.js. Where that file is missing, or in a frame of another page, everything stays as it is.
/** Resolves once it is settled; if the page has to be loaded anew for it, that happens first. Only on the first visit. */
export async function isolate(): Promise<void> {
  if (globalThis.crossOriginIsolated || !('serviceWorker' in navigator) || !isSecureContext || top !== self || !/^https?:$/.test(location.protocol)) return;
  try {
    if (sessionStorage.getItem('isolated')) return; // it has been tried in this tab, and did not help
    const there = await fetch('isolate.js', { cache: 'no-cache' }); if (!there.ok || !/javascript/.test(there.headers.get('content-type') ?? '')) return;
    await navigator.serviceWorker.register('isolate.js'); await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(no, 3000))]);
    sessionStorage.setItem('isolated', '1'); location.reload(); await new Promise(() => { /* until it is gone */ });
  } catch { /* on one core, then */ }
}
