import { Dexie, type EntityTable } from 'dexie';

export interface SocialLinks {
  github?: string;
  x?: string;
  linkedin?: string;
  email?: string;
  whatsapp?: string;
}

export interface UserProfile {
  id: string; // "me"
  name: string;
  headline: string;
  bio: string;
  portfolioUrl: string;
  avatarDataUrl?: string;
  socials: SocialLinks;
  interests: string[];
  updatedAt: number;
}

export type EventStatus = 'upcoming' | 'live' | 'past';

export interface EventCardOverride {
  headline?: string;
  portfolioUrl?: string;
  interests?: string[];
  theme?: 'auto' | 'paper' | 'obsidian';
}

export interface ConnectEvent {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  cardOverride?: EventCardOverride;
  canonicalKey?: string;
  externalIds?: string[];
  startAt: number;
  endAt: number;
  venue: string;
  host?: string;
  lumaUrl?: string;
  coverUrl?: string;
  status: EventStatus;
  isActivePass: boolean;
  notifyOnStart: boolean;
}

/**
 * Resolves the effective profile card for a given event.
 * Keeps the main card untouched while allowing event-specific overrides.
 */
export function resolveProfileForEvent(
  mainProfile: UserProfile,
  event?: ConnectEvent
): UserProfile {
  const ov = event?.cardOverride;
  if (!ov) return mainProfile;
  return {
    ...mainProfile,
    headline: ov.headline?.trim() ? ov.headline.trim() : mainProfile.headline,
    portfolioUrl: ov.portfolioUrl?.trim() ? ov.portfolioUrl.trim() : mainProfile.portfolioUrl,
    interests: ov.interests && ov.interests.length > 0 ? ov.interests : mainProfile.interests,
  };
}

export type HandshakeStatus = 'pending_theirs' | 'pending_mine' | 'mutual';

export interface Connection {
  id: string;
  eventId: string;
  eventTitle: string;
  peerSid?: string;
  handshakeId?: string;
  handshakeStatus: HandshakeStatus;
  direction?: 'sent' | 'received' | 'both';
  name: string;
  headline: string;
  portfolioUrl?: string;
  socials: SocialLinks;
  skills: string[];
  note: string;
  shareMode: 'qr' | 'nfc' | 'radar' | 'manual';
  followedUp: boolean;
  createdAt: number;
  unlockedAt?: number;
}

export interface AppNotification {
  id: string;
  type: 'event_start' | 'radar_drop' | 'wrapped_ready';
  title: string;
  body: string;
  eventId?: string;
  read: boolean;
  createdAt: number;
}

export interface CustomBackground {
  id: string;
  name: string;
  dataUrl: string;
  isDark: boolean;
  createdAt: number;
}

export const db = new Dexie('ConnectDatabase') as Dexie & {
  profile: EntityTable<UserProfile, 'id'>;
  events: EntityTable<ConnectEvent, 'id'>;
  connections: EntityTable<Connection, 'id'>;
  notifications: EntityTable<AppNotification, 'id'>;
  customBackgrounds: EntityTable<CustomBackground, 'id'>;
};

db.version(1).stores({
  profile: 'id',
  events: 'id, status, startAt, endAt, lumaUrl',
  connections: 'id, eventId, createdAt, *skills',
  notifications: 'id, read, createdAt, type',
  customBackgrounds: 'id, createdAt',
});

db.version(2)
  .stores({
    profile: 'id',
    events: 'id, status, startAt, endAt, *tags',
    connections: 'id, eventId, handshakeId, handshakeStatus, createdAt, *skills',
    notifications: 'id, read, createdAt, type',
    customBackgrounds: 'id, createdAt',
  })
  .upgrade((tx) => {
    return Promise.all([
      tx
        .table('events')
        .toCollection()
        .modify((ev: ConnectEvent) => {
          if (!ev.tags) ev.tags = [];
          if (ev.description == null) ev.description = '';
        }),
      tx
        .table('connections')
        .toCollection()
        .modify((c: Connection) => {
          if (!c.handshakeStatus) c.handshakeStatus = 'mutual';
          if (!c.direction) c.direction = 'both';
        }),
    ]);
  });

db.version(3)
  .stores({
    profile: 'id',
    events: 'id, status, startAt, endAt, canonicalKey, *tags, *externalIds',
    connections: 'id, eventId, handshakeId, handshakeStatus, createdAt, *skills',
    notifications: 'id, read, createdAt, type',
    customBackgrounds: 'id, createdAt',
  })
  .upgrade((tx) => {
    return tx
      .table('events')
      .toCollection()
      .modify((ev: ConnectEvent) => {
        if (!ev.externalIds) ev.externalIds = [];
      });
  });

export function computeEventStatus(startAt: number, endAt: number, now = Date.now()): EventStatus {
  if (now < startAt) return 'upcoming';
  if (now <= endAt) return 'live';
  return 'past';
}

export async function syncEventLifecycles(): Promise<void> {
  await db.transaction('rw', db.events, db.notifications, async () => {
    const all = await db.events.toArray();
    const now = Date.now();
    for (const ev of all) {
      const nextStatus = computeEventStatus(ev.startAt, ev.endAt, now);
      if (nextStatus !== ev.status) {
        await db.events.update(ev.id, { status: nextStatus });
        if (ev.status === 'live' && nextStatus === 'past') {
          await db.notifications.put({
            id: `notif-wrap-${ev.id}`,
            type: 'wrapped_ready',
            title: `${ev.title} Wrapped Ready`,
            body: 'Your event ended — view detailed insights, people met & 9:16 Wrapped.',
            eventId: ev.id,
            read: false,
            createdAt: now,
          });
        }
        if (ev.status === 'upcoming' && nextStatus === 'live' && ev.notifyOnStart) {
          await db.notifications.put({
            id: `notif-start-${ev.id}`,
            type: 'event_start',
            title: `${ev.title} is Live Now`,
            body: 'Your Connect Card is ready for QR & Radar sharing.',
            eventId: ev.id,
            read: false,
            createdAt: now,
          });
        }
      }
    }
  });
}
