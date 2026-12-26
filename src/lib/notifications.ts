import { db, type AppNotification } from '../db/database';

export async function pushAppNotification(input: {
  type: AppNotification['type'];
  title: string;
  body: string;
  eventId?: string;
}): Promise<void> {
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
          tag: input.eventId || id,
        });
        return;
      }
    }
    new Notification(input.title, {
      body: input.body,
      icon: '/pwa-192x192.png',
    });
  } catch {
    // Ignore OS notification errors on restricted browsers
  }
}
