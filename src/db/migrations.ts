import {
  db,
  DIRECT_EVENT_ID,
  DIRECT_EVENT_TITLE,
  getAppState,
  isDirectEventId,
  setAppState,
  type ConnectEvent,
  type Connection,
} from './database';
import { buildCanonicalEventKey, computeEventHash } from '../lib/eventMatch';

/**
 * Single source of truth for the IndexedDB schema generation.
 * Increment whenever a new Dexie version or forward-migration step is added.
 */
export const CURRENT_SCHEMA_VERSION = 7;

const APPLIED_VERSION_KEY = 'schema_version';
const BACKUP_KEY_PREFIX = 'schema_snapshot_v';

export interface IntegrityOptions {
  /** Force full table normalization even if schema version is already current (e.g. after backup restore). */
  force?: boolean;
  /** When true, keep unknown event IDs intact (safe for partial/connections-only backup restores). */
  preserveUnknownEvents?: boolean;
}

/**
 * Runs non-destructive, idempotent data integrity checks & forward migrations
 * after Dexie opens. Safe to execute on every app launch:
 * - Fast-paths out when `prevVersion === CURRENT_SCHEMA_VERSION` unless `force` is true.
 * - Saves a lightweight JSON snapshot in `appState` whenever upgrading from an older version.
 * - Normalizes legacy fields (`lumaUrl` -> `eventUrl`, `'evt-general'` -> `'direct'`, missing `meetings[]`, `externalIds`, `canonicalKey`).
 * - Never deletes user records.
 */
export async function ensureDatabaseIntegrity(options: IntegrityOptions = {}): Promise<void> {
  const prevVersion = (await getAppState<number>(APPLIED_VERSION_KEY)) ?? 0;
  const needsUpgrade = prevVersion < CURRENT_SCHEMA_VERSION;
  if (!needsUpgrade && !options.force) {
    return;
  }

  if (prevVersion > 0 && needsUpgrade) {
    try {
      const [profile, events, connections] = await Promise.all([
        db.profile.toArray(),
        db.events.toArray(),
        db.connections.toArray(),
      ]);
      await setAppState(`${BACKUP_KEY_PREFIX}${prevVersion}`, {
        schemaVersion: prevVersion,
        capturedAt: Date.now(),
        profile,
        events,
        connections,
      });
    } catch {
      // Never block app startup if snapshot capture fails due to tight quota.
    }
  }

  await db.transaction('rw', db.events, db.connections, async () => {
    const events = await db.events.toArray();
    const validEventIds = new Set(events.map((e) => e.id));

    for (const ev of events) {
      const patch: Partial<ConnectEvent> = {};
      if (!ev.eventUrl && ev.lumaUrl) {
        patch.eventUrl = ev.lumaUrl;
      }
      if (!ev.externalIds) {
        patch.externalIds = [];
      }
      if (!ev.tags) {
        patch.tags = [];
      }
      if (!ev.canonicalKey) {
        patch.canonicalKey = buildCanonicalEventKey(
          ev.title,
          ev.startAt,
          ev.eventUrl ?? ev.lumaUrl
        );
      }
      if (!ev.eventHash) {
        patch.eventHash = computeEventHash(
          ev.title,
          ev.startAt,
          ev.eventUrl ?? ev.lumaUrl
        );
      }
      if (Object.keys(patch).length > 0) {
        await db.events.update(ev.id, patch);
      }
    }

    const connections = await db.connections.toArray();
    for (const c of connections) {
      const patch: Partial<Connection> = {};
      const shouldMoveToDirect =
        isDirectEventId(c.eventId) ||
        (!options.preserveUnknownEvents && !validEventIds.has(c.eventId));
      if (shouldMoveToDirect) {
        if (c.eventId !== DIRECT_EVENT_ID) {
          patch.eventId = DIRECT_EVENT_ID;
        }
        if (!c.eventTitle || c.eventTitle === 'Event') {
          patch.eventTitle = DIRECT_EVENT_TITLE;
        }
      }
      if (!c.meetings || c.meetings.length === 0) {
        const eventId = patch.eventId ?? c.eventId;
        const eventTitle = patch.eventTitle ?? c.eventTitle;
        patch.meetings = [
          {
            eventId,
            eventTitle,
            note: c.note || undefined,
            shareMode: c.shareMode,
            metAt: c.createdAt,
          },
        ];
      }
      if (Object.keys(patch).length > 0) {
        await db.connections.update(c.id, patch);
      }
    }
  });

  if (needsUpgrade) {
    await setAppState(APPLIED_VERSION_KEY, CURRENT_SCHEMA_VERSION);
  }
}

/**
 * Wraps an exported backup with schema version metadata so future releases
 * can migrate older exports deterministically without data loss.
 */
export function buildVersionedBackup<T extends Record<string, unknown>>(payload: T) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    ...payload,
  };
}
