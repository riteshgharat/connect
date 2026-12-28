// Background update check, offline-to-online sync, periodic event-wrap alerts,
// and notification click routing. Loaded via Workbox `importScripts`.

const BG_SYNC_TAG = 'connect-check-updates';
const PERIODIC_SYNC_TAG = 'connect-bg-check';
const UPDATE_TAG = 'connect-pwa-update';

function notifyIfPermitted(title, body, tag, url) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return Promise.resolve();
  }
  return self.registration.showNotification(title, {
    body,
    icon: '/pwa-192x192.png',
    badge: '/badge-monochrome.png',
    tag,
    data: { url },
  });
}

function openConnectDbLatest() {
  return new Promise((resolve) => {
    try {
      // Omit version so this never triggers VersionError after future Dexie upgrades.
      const req = indexedDB.open('ConnectDatabase');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function checkEndedAndLiveEventsInBg() {
  const db = await openConnectDbLatest();
  if (!db) return;
  try {
    if (!db.objectStoreNames.contains('events') || !db.objectStoreNames.contains('notifications')) {
      return;
    }
    const now = Date.now();
    const tx = db.transaction(['events', 'notifications'], 'readwrite');
    const eventsStore = tx.objectStore('events');
    const notifsStore = tx.objectStore('notifications');

    const events = await new Promise((resolve) => {
      const r = eventsStore.getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => resolve([]);
    });

    const existingNotifs = await new Promise((resolve) => {
      const r = notifsStore.getAllKeys();
      r.onsuccess = () => resolve(new Set(r.result || []));
      r.onerror = () => resolve(new Set());
    });

    const pendingAlerts = [];
    for (const ev of events) {
      if (!ev || !ev.id) continue;
      if (typeof ev.endAt === 'number' && now > ev.endAt && !ev.wrappedAt) {
        if (ev.status !== 'past' || ev.isActivePass) {
          eventsStore.put(
            Object.assign({}, ev, {
              status: 'past',
              isActivePass: false,
            })
          );
        }
        // Leave `wrappedAt` unset so `syncEventLifecycles()` in the foreground app
        // computes the real mutual count & top skill and upgrades this notification.
        const notifId = `notif-wrap-${ev.id}`;
        if (!existingNotifs.has(notifId)) {
          const title = `${ev.title} Wrapped Ready`;
          const body = 'Your event ended — tap to view your Event Wrapped recap.';
          notifsStore.put({
            id: notifId,
            type: 'wrapped_ready',
            title,
            body,
            eventId: ev.id,
            read: false,
            createdAt: now,
          });
          pendingAlerts.push({ title, body, tag: notifId, url: '/?action=events' });
        }
      } else if (ev.status === 'upcoming' && ev.notifyOnStart && now >= ev.startAt && now <= ev.endAt) {
        const updated = Object.assign({}, ev, { status: 'live' });
        eventsStore.put(updated);
        const notifId = `notif-start-${ev.id}`;
        const title = `${ev.title} is Live Now`;
        const body = 'Your Connect card is ready for QR & NFC sharing.';
        notifsStore.put({
          id: notifId,
          type: 'event_start',
          title,
          body,
          eventId: ev.id,
          read: false,
          createdAt: now,
        });
        pendingAlerts.push({ title, body, tag: notifId, url: '/' });
      }
    }

    await new Promise((resolve) => {
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    });

    for (const alert of pendingAlerts) {
      await notifyIfPermitted(alert.title, alert.body, alert.tag, alert.url);
    }
  } catch {
    // Never fail background sync silently with unhandled rejections.
  } finally {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
}

async function checkForSwUpdateInBg() {
  try {
    await self.registration.update();
    if (!self.registration.waiting && self.registration.installing) {
      const installing = self.registration.installing;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 8000);
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' || installing.state === 'redundant') {
            clearTimeout(timer);
            resolve();
          }
        });
      });
    }
    if (self.registration.waiting) {
      await notifyIfPermitted(
        'Connect Update Ready',
        'A new version is downloaded — tap to update now.',
        UPDATE_TAG,
        '/?action=update'
      );
    }
  } catch {
    // Offline or network unavailable — browser will retry next sync.
  }
}

async function runBackgroundChecks() {
  await Promise.all([checkEndedAndLiveEventsInBg(), checkForSwUpdateInBg()]);
}

self.addEventListener('sync', (event) => {
  if (event.tag === BG_SYNC_TAG) {
    event.waitUntil(runBackgroundChecks());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === PERIODIC_SYNC_TAG) {
    event.waitUntil(runBackgroundChecks());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/') || '/';

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore navigation restrictions
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
