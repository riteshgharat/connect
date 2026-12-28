import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '../db/database';
import { showOsNotification } from './notifications';
import { prefetchOfflineAssets } from './offlineCache';

export const UPDATE_NOTIF_ID = 'notif-pwa-update';
const UPDATE_NOTIF_TAG = 'connect-pwa-update';
const BG_SYNC_TAG = 'connect-check-updates';
const PERIODIC_SYNC_TAG = 'connect-bg-check';
// Poll every 30s while the app is open & online so live updates appear promptly.
const ACTIVE_UPDATE_CHECK_MS = 30 * 1000;

interface SyncManagerLike {
  register: (tag: string) => Promise<void>;
}

interface PeriodicSyncManagerLike {
  register: (tag: string, options: { minInterval: number }) => Promise<void>;
}

type ExtendedRegistration = ServiceWorkerRegistration & {
  sync?: SyncManagerLike;
  periodicSync?: PeriodicSyncManagerLike;
};

async function registerOneShotSync(reg: ServiceWorkerRegistration): Promise<void> {
  try {
    const syncMgr = (reg as ExtendedRegistration).sync;
    if (syncMgr?.register) {
      await syncMgr.register(BG_SYNC_TAG);
    }
  } catch {
    // Unsupported (e.g. Firefox / iOS Safari) or blocked.
  }
}

async function registerBackgroundChecks(reg: ServiceWorkerRegistration): Promise<void> {
  await registerOneShotSync(reg);
  try {
    const periodicMgr = (reg as ExtendedRegistration).periodicSync;
    if (!periodicMgr?.register) return;

    let granted = true;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({
          name: 'periodic-background-sync' as PermissionName,
        });
        granted = status.state === 'granted';
      } catch {
        // Some browsers throw for periodic-background-sync permission query; try registering directly.
      }
    }
    if (granted) {
      await periodicMgr.register(PERIODIC_SYNC_TAG, {
        minInterval: 12 * 60 * 60 * 1000,
      });
    }
  } catch {
    // Requires installed PWA & site engagement on Android Chrome / Edge.
  }
}

export function usePwaUpdate() {
  const intervalRef = useRef<number | null>(null);
  const regRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadingRef = useRef(false);
  const notifiedUpdateRef = useRef(false);
  const [updating, setUpdating] = useState(false);
  const [swError, setSwError] = useState(false);

  const reloadOnce = useCallback(() => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    window.location.reload();
  }, []);

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      regRef.current = registration;

      // If a newer worker was already waiting before JS attached (e.g. after reload
      // or from another tab), surface the Update Available button immediately.
      if (registration.waiting) {
        setNeedRefresh(true);
      } else {
        // Clear any stale "Update Available" notification from an already-applied build.
        void db.notifications.delete(UPDATE_NOTIF_ID).catch(() => {});
      }

      // Register background reconnect sync + periodic background check when supported.
      void registerBackgroundChecks(registration);

      // Gently warm optional `.webp` backgrounds in the background once online.
      window.setTimeout(() => {
        void prefetchOfflineAssets(false);
      }, 2500);

      // Watch for any newly discovered SW while the user is actively using the app.
      const watchInstalling = (worker: ServiceWorker | null) => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            setNeedRefresh(true);
          }
        });
      };
      watchInstalling(registration.installing);
      registration.addEventListener('updatefound', () => {
        watchInstalling(registration.installing);
      });

      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      intervalRef.current = window.setInterval(() => {
        if (!navigator.onLine) return;
        registration
          .update()
          .then(() => {
            if (registration.waiting) setNeedRefresh(true);
          })
          .catch(() => {});
      }, ACTIVE_UPDATE_CHECK_MS);
    },
    onRegisterError() {
      setSwError(true);
    },
  });

  // Clear the polling interval only on unmount so a failed/offline update tap
  // never kills background update checks for the rest of the session.
  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  // Listen for waiting SW activation & also check for updates when online, offline, or visible.
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    const onControllerChange = () => {
      if (updating) reloadOnce();
    };
    const checkUpdate = () => {
      if (navigator.onLine && regRef.current) {
        regRef.current
          .update()
          .then(() => {
            if (regRef.current?.waiting) setNeedRefresh(true);
          })
          .catch(() => {});
      }
    };
    const onOffline = () => {
      // Queue one-shot background sync so the OS wakes the SW as soon as connectivity returns.
      if (regRef.current) {
        void registerOneShotSync(regRef.current);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkUpdate();
    };
    sw?.addEventListener('controllerchange', onControllerChange);
    window.addEventListener('online', checkUpdate);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', checkUpdate);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      sw?.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('online', checkUpdate);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', checkUpdate);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [updating, reloadOnce, setNeedRefresh]);

  useEffect(() => {
    if (!needRefresh) {
      notifiedUpdateRef.current = false;
      return;
    }
    // Fixed ID guarantees only ONE Update Available notification ever exists
    db.notifications
      .put({
        id: UPDATE_NOTIF_ID,
        type: 'system_update',
        title: 'Update Available',
        body: 'Tap the download icon in the top bar to reload with the latest Connect version.',
        read: false,
        createdAt: Date.now(),
      })
      .catch(() => {});

    if (!notifiedUpdateRef.current) {
      notifiedUpdateRef.current = true;
      void showOsNotification({
        title: 'Connect Update Ready',
        body: 'Tap to update and reload Connect.',
        tag: UPDATE_NOTIF_TAG,
        url: '/?action=update',
      });
    }
  }, [needRefresh]);

  const applyUpdate = useCallback(async () => {
    if (updating) return;
    setUpdating(true);
    notifiedUpdateRef.current = false;
    await db.notifications.delete(UPDATE_NOTIF_ID).catch(() => {});

    try {
      const reg =
        regRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);

      const activateWorker = (worker: ServiceWorker) => {
        navigator.serviceWorker?.addEventListener('controllerchange', reloadOnce, { once: true });
        worker.postMessage({ type: 'SKIP_WAITING' });
        void updateServiceWorker(true).catch(() => {});
        // Safety fallback if controllerchange never fires on older WebViews.
        window.setTimeout(reloadOnce, 1200);
      };

      // 1. If a worker is already waiting, activate it immediately via SKIP_WAITING
      //    (works reliably even after reloads/other tabs, and even while offline).
      if (reg?.waiting) {
        activateWorker(reg.waiting);
        return;
      }

      // 2. No waiting worker in memory yet — check the network for a fresh build.
      if (reg && navigator.onLine) {
        await reg.update().catch(() => {});
        const updatedReg =
          (await navigator.serviceWorker?.getRegistration().catch(() => undefined)) ?? reg;
        if (updatedReg.waiting) {
          activateWorker(updatedReg.waiting);
          return;
        }
        if (updatedReg.installing) {
          const installing = updatedReg.installing;
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 6000);
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' || installing.state === 'redundant') {
                window.clearTimeout(timeout);
                resolve();
              }
            });
          });
          const afterInstall =
            (await navigator.serviceWorker?.getRegistration().catch(() => undefined)) ?? updatedReg;
          if (afterInstall.waiting) {
            activateWorker(afterInstall.waiting);
            return;
          }
        }
        // Already up to date on server — reload cleanly so the user gets fresh state.
        reloadOnce();
        return;
      }

      // 3. Offline with no waiting worker downloaded — fall back to workbox helper cleanly.
      if (!navigator.onLine) {
        setUpdating(false);
        return;
      }

      await updateServiceWorker(true);
      window.setTimeout(reloadOnce, 1200);
    } catch {
      setUpdating(false);
    }
  }, [updating, reloadOnce, updateServiceWorker]);

  return {
    offlineReady,
    swError,
    updating,
    updateAvailable: needRefresh,
    applyUpdate,
    dismissOfflineReady: () => setOfflineReady(false),
    dismissUpdate: () => setNeedRefresh(false),
  };
}
