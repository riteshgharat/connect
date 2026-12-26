import { useEffect } from 'react';

/**
 * Keeps the phone screen awake while a QR or NFC sharing screen is active.
 * Re-requests automatically when the user returns to the tab (`visibilitychange`).
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return;
    }

    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    const requestLock = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      try {
        if (sentinel && !sentinel.released) return;
        const lock = await navigator.wakeLock.request('screen');
        if (disposed) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        // Browsers reject on low battery, non-HTTPS, or backgrounded tabs
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestLock();
      }
    };

    requestLock();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel) {
        sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [active]);
}
