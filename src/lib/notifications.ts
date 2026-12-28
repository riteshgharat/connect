import { db, type AppNotification } from '../db/database';

export async function showOsNotification(input: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(input.title, {
          body: input.body,
          icon: '/pwa-192x192.png',
          badge: '/badge-monochrome.png',
          tag: input.tag,
          data: { url: input.url ?? '/' },
        });
        return;
      }
    }
    const notif = new Notification(input.title, {
      body: input.body,
      icon: '/pwa-192x192.png',
      tag: input.tag,
    });
    if (input.url) {
      notif.onclick = () => {
        window.focus();
        window.location.href = input.url!;
      };
    }
  } catch {
    // Ignore OS notification errors on restricted browsers
  }
}

export async function pushAppNotification(input: {
  type: AppNotification['type'];
  title: string;
  body: string;
  eventId?: string;
}): Promise<void> {
  const existing = await db.notifications
    .where('type')
    .equals(input.type)
    .filter(
      (n) =>
        n.title === input.title &&
        n.body === input.body &&
        (n.eventId ?? '') === (input.eventId ?? '')
    )
    .first();

  if (existing) {
    await db.notifications.update(existing.id, {
      createdAt: Date.now(),
      read: false,
    });
    return;
  }

  const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.notifications.add({
    id,
    type: input.type,
    title: input.title,
    body: input.body,
    eventId: input.eventId,
    read: false,
    createdAt: Date.now(),
  });

  await showOsNotification({
    title: input.title,
    body: input.body,
    tag: input.eventId || id,
    url:
      input.type === 'wrapped_ready' || input.type === 'event_start'
        ? '/?action=events'
        : '/',
  });
}
