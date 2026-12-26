import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '../db/database';

const UPDATE_NOTIF_ID = 'notif-pwa-update';

export function usePwaUpdate() {
  const intervalRef = useRef<number | null>(null);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      intervalRef.current = window.setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);
    },
  });

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!needRefresh) return;
    // Fixed ID guarantees only ONE Update Available notification ever exists
    db.notifications
      .put({
        id: UPDATE_NOTIF_ID,
        type: 'event_start',
        title: 'Update Available',
        body: 'Tap the download icon in the top bar to reload with the latest Connect version.',
        read: false,
        createdAt: Date.now(),
      })
      .catch(() => {});
  }, [needRefresh]);

  return {
    updateAvailable: needRefresh,
    applyUpdate: async () => {
      await db.notifications.delete(UPDATE_NOTIF_ID).catch(() => {});
      updateServiceWorker(true);
    },
    dismissUpdate: () => setNeedRefresh(false),
  };
}
