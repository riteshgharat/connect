import { Dexie, type EntityTable } from 'dexie';
import {
  buildEventWrapNotificationBody,
  computeEventWrapSummary,
  isEventEnded,
  pickNextActivePassEvent,
} from '../lib/eventWrap';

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

export const DIRECT_EVENT_ID = 'direct';
export const DIRECT_EVENT_TITLE = 'Direct Connection';

export function isDirectEventId(id?: string): boolean {
  return !id || id === DIRECT_EVENT_ID || id === 'evt-general';
}

export interface EventWrapSummary {
  generatedAt: number;
  peopleMet: number;
  followedUp: number;
  topSkills: string[];
}

export interface ConnectEvent {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  cardOverride?: EventCardOverride;
  canonicalKey?: string;
  eventHash?: string;
  externalIds?: string[];
  startAt: number;
  endAt: number;
  venue: string;
  host?: string;
  eventUrl?: string;
  /** @deprecated Legacy alias kept only for backwards compatibility with older exports/records. */
  lumaUrl?: string;
  coverUrl?: string;
  status: EventStatus;
  isActivePass: boolean;
  notifyOnStart: boolean;
  /** Set when the event has ended and its Event Wrapped summary is generated. */
  wrappedAt?: number;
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

export interface ConnectionMeeting {
  eventId: string;
  eventTitle: string;
  note?: string;
  shareMode: 'qr' | 'nfc' | 'radar' | 'manual';
  metAt: number;
}

export interface Connection {
  id: string;
  eventId: string;
  eventTitle: string;
  meetings?: ConnectionMeeting[];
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
  type: 'event_start' | 'radar_drop' | 'wrapped_ready' | 'system_update';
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

export interface AppStateEntry {
  key: string;
  value: unknown;
  updatedAt: number;
}

export const db = new Dexie('ConnectDatabase') as Dexie & {
  profile: EntityTable<UserProfile, 'id'>;
  events: EntityTable<ConnectEvent, 'id'>;
  connections: EntityTable<Connection, 'id'>;
  notifications: EntityTable<AppNotification, 'id'>;
  customBackgrounds: EntityTable<CustomBackground, 'id'>;
  appState: EntityTable<AppStateEntry, 'key'>;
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

db.version(4)
  .stores({
    profile: 'id',
    events: 'id, status, startAt, endAt, canonicalKey, eventUrl, *tags, *externalIds',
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
          if (!ev.eventUrl && ev.lumaUrl) ev.eventUrl = ev.lumaUrl;
          delete ev.lumaUrl;
        }),
      tx
        .table('connections')
        .toCollection()
        .modify((c: Connection) => {
          if (isDirectEventId(c.eventId)) {
            c.eventId = DIRECT_EVENT_ID;
            if (!c.eventTitle || c.eventTitle === 'Event') {
              c.eventTitle = DIRECT_EVENT_TITLE;
            }
          }
          if (!c.meetings) {
            c.meetings = [
              {
                eventId: c.eventId,
                eventTitle: c.eventTitle,
                note: c.note || undefined,
                shareMode: c.shareMode,
                metAt: c.createdAt,
              },
            ];
          }
        }),
    ]);
  });

db.version(5).stores({
  profile: 'id',
  events: 'id, status, startAt, endAt, canonicalKey, eventUrl, *tags, *externalIds',
  connections: 'id, eventId, handshakeId, handshakeStatus, createdAt, *skills',
  notifications: 'id, read, createdAt, type',
  customBackgrounds: 'id, createdAt',
  appState: 'key',
});

db.version(6).stores({
  profile: 'id',
  events: 'id, status, startAt, endAt, canonicalKey, eventHash, eventUrl, *tags, *externalIds',
  connections: 'id, eventId, handshakeId, handshakeStatus, createdAt, *skills',
  notifications: 'id, read, createdAt, type',
  customBackgrounds: 'id, createdAt',
  appState: 'key',
});

db.version(7).stores({
  profile: 'id',
  events: 'id, status, startAt, endAt, canonicalKey, eventHash, eventUrl, *tags, *externalIds',
  connections: 'id, eventId, handshakeId, handshakeStatus, createdAt, *skills',
  notifications: 'id, read, createdAt, type, eventId',
  customBackgrounds: 'id, createdAt',
  appState: 'key',
});

// Release this tab's IndexedDB connection cleanly when another tab upgrades or deletes the DB.
db.on('versionchange', () => {
  db.close();
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
});

export async function getAppState<T>(key: string): Promise<T | undefined> {
  try {
    const entry = await db.appState.get(key);
    return entry?.value as T | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Writes a key-value entry into IndexedDB `appState`.
 * Returns `true` when persisted so callers never delete legacy fallbacks on failure.
 */
export async function setAppState<T>(key: string, value: T): Promise<boolean> {
  try {
    await db.appState.put({ key, value, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

export async function deleteAppState(key: string): Promise<void> {
  try {
    await db.appState.delete(key);
  } catch {
    // ignore storage errors
  }
}

export function computeEventStatus(startAt: number, endAt: number, now = Date.now()): EventStatus {
  if (now < startAt) return 'upcoming';
  if (now <= endAt) return 'live';
  return 'past';
}

export async function syncEventLifecycles(now = Date.now()): Promise<void> {
  await db.transaction('rw', db.events, db.notifications, db.connections, async () => {
    const all = await db.events.toArray();
    // Only scan all connections when at least one ended event actually needs a wrap notification.
    let allConnections: Connection[] | null = null;
    const endedIds = new Set<string>();
    for (const ev of all) {
      const nextStatus = computeEventStatus(ev.startAt, ev.endAt, now);
      const patch: Partial<ConnectEvent> = {};
      if (nextStatus !== ev.status) patch.status = nextStatus;

      if (nextStatus === 'past') {
        endedIds.add(ev.id);
        // Ended events can never be the active card; clear the flag so another
        // non-ended event can take over below.
        if (ev.isActivePass) patch.isActivePass = false;
        // Generate the wrapped notification exactly once, even if the event was created
        // already ended or the app was closed across the end time.
        if (!ev.wrappedAt) {
          if (allConnections === null) {
            allConnections = await db.connections.toArray();
          }
          const summary = computeEventWrapSummary(allConnections, ev.id, now);
          patch.wrappedAt = summary.generatedAt;
          await db.notifications.put({
            id: `notif-wrap-${ev.id}`,
            type: 'wrapped_ready',
            title: `${ev.title} Wrapped Ready`,
            body: buildEventWrapNotificationBody(summary),
            eventId: ev.id,
            read: false,
            createdAt: now,
          });
        }
      } else if (ev.wrappedAt) {
        // Editing an ended event back into the future clears its stale wrap so
        // a fresh one is generated if it ends again.
        patch.wrappedAt = undefined;
        await db.notifications.delete(`notif-wrap-${ev.id}`);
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

      if (Object.keys(patch).length > 0) {
        await db.events.update(ev.id, patch);
      }
    }

    const hasCurrentActive = all.some(
      (ev) => ev.isActivePass && !endedIds.has(ev.id) && !isEventEnded(ev, now)
    );
    if (!hasCurrentActive) {
      const next = pickNextActivePassEvent(all, now);
      if (next && !next.isActivePass) {
        await db.events.update(next.id, { isActivePass: true });
      }
    }
  });
}
