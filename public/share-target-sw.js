// Handles Android Web Share Target POST requests for `.ics` calendar files.
// Loaded via Workbox `importScripts` inside the generated service worker.
const MAX_ICS_BYTES = 1_000_000;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;
  const url = new URL(req.url);
  if (url.searchParams.get('action') !== 'import-ics') return;

  event.respondWith(
    (async () => {
      try {
        const formData = await req.formData();
        const file = formData.get('ics');
        if (file && typeof file.text === 'function' && file.size <= MAX_ICS_BYTES) {
          const text = await file.text();
          const cache = await caches.open('connect-share-target');
          await cache.put(
            '/shared-ics',
            new Response(text, {
              headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
            })
          );
          return Response.redirect('/?action=import-ics&shared=1', 303);
        }
      } catch {
        // Fall through to app root so user is never stuck on an error page.
      }
      return Response.redirect('/?action=events', 303);
    })()
  );
});
