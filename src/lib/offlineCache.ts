export const OPTIONAL_OFFLINE_ASSETS = [
  '/backgrounds/bg-02-indigo-check.webp',
  '/backgrounds/bg-03-warm-wash.webp',
  '/backgrounds/bg-04-dither-horizon.webp',
  '/backgrounds/bg-05-stipple-nebula.webp',
  '/backgrounds/bg-06-aurora-grain.webp',
  '/backgrounds/bg-07-ascii-glow.webp',
];

/**
 * Warms optional `.webp` backgrounds into `connect-backgrounds-v1` while online
 * so switching themes works smoothly even with zero signal at a venue.
 */
export async function prefetchOfflineAssets(force = false): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window) || !navigator.onLine) {
    return 0;
  }
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  if (!force && (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g')) {
    return 0;
  }

  let cached = 0;
  try {
    const cache = await caches.open('connect-backgrounds-v1');
    for (const url of OPTIONAL_OFFLINE_ASSETS) {
      try {
        const existing = await cache.match(url);
        if (existing) {
          cached += 1;
          continue;
        }
        const resp = await fetch(url, { credentials: 'same-origin' });
        if (resp.ok) {
          await cache.put(url, resp.clone());
          cached += 1;
        }
      } catch {
        // Ignore individual offline/transient fetch failures.
      }
    }
  } catch {
    // Ignore restricted Cache API errors.
  }
  return cached;
}

/**
 * Deletes Connect runtime/share-target caches during a full data reset.
 */
export async function clearRuntimeCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((n) => n.startsWith('connect-') || n.startsWith('google-fonts-'))
        .map((n) => caches.delete(n))
    );
  } catch {
    // Ignore Cache API errors.
  }
}
