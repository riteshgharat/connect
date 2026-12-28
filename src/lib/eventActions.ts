import {
  computeEventStatus,
  db,
  DIRECT_EVENT_ID,
  DIRECT_EVENT_TITLE,
  isDirectEventId,
  type ConnectEvent,
} from '../db/database';
import {
  buildCanonicalEventKey,
  computeEventHash,
  computeMergedEventFields,
  findMatchingEvent,
  rewriteConnectionMeetings,
} from './eventMatch';
import { isEventEnded, pickNextActivePassEvent } from './eventWrap';
import { parseIcsEvent } from './ics';
import { pushAppNotification } from './notifications';
import { sanitizeExternalUrl, type DropPayload } from './validation';

/** Maximum `.ics` file size accepted by file picker and Android Share Target (1 MB). */
export const MAX_ICS_BYTES = 1_000_000;

/**
 * Generates a collision-safe event ID (safe even for rapid/batch imports within the same ms).
 */
export function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `evt-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function enrichEventFromIncoming(
  target: ConnectEvent,
  evCtx: NonNullable<DropPayload['e']>,
  recordAlias: boolean
): Promise<void> {
  const updates: Partial<ConnectEvent> = {};
  if (recordAlias) {
    if (!target.description && evCtx.desc) updates.description = evCtx.desc;
    if ((!target.venue || target.venue === 'TBD' || target.venue === 'Shared via QR') && evCtx.v) {
      updates.venue = evCtx.v;
    }
    if (!target.eventUrl && evCtx.url) {
      updates.eventUrl = sanitizeExternalUrl(evCtx.url);
    }
    if (evCtx.tags?.length) {
      const mergedTags = Array.from(new Set([...(target.tags || []), ...evCtx.tags])).slice(0, 12);
      if (mergedTags.length > (target.tags?.length ?? 0)) updates.tags = mergedTags;
    }
    if (evCtx.id && evCtx.id !== target.id && !target.externalIds?.includes(evCtx.id)) {
      updates.externalIds = [...(target.externalIds || []), evCtx.id];
    }
  }
  if (!target.canonicalKey) {
    updates.canonicalKey = buildCanonicalEventKey(
      target.title,
      target.startAt,
      target.eventUrl ?? target.lumaUrl ?? evCtx.url
    );
  }
  if (!target.eventHash) {
    updates.eventHash = computeEventHash(
      target.title,
      target.startAt,
      target.eventUrl ?? target.lumaUrl ?? evCtx.url
    );
  }
  if (Object.keys(updates).length > 0) {
    await db.events.update(target.id, updates);
  }
}

export interface SyncIncomingEventOptions {
  /** Only write `externalIds` aliases and enrich metadata on explicit user confirmation. */
  recordAlias?: boolean;
  /** Only create a brand-new local event when explicitly allowed (e.g. on Unlock, never on background queue). */
  allowCreate?: boolean;
}

/**
 * Resolves an incoming event from a QR/NFC drop against local IndexedDB events.
 * Never creates a fake row for `DIRECT_EVENT_ID`, and never creates an event unless `allowCreate` is true.
 */
export async function syncIncomingEventInDb(
  evCtx?: DropPayload['e'],
  chosenEventId?: string,
  options: SyncIncomingEventOptions = {}
): Promise<string | undefined> {
  if (chosenEventId === DIRECT_EVENT_ID) return DIRECT_EVENT_ID;
  if (!evCtx?.id || !evCtx?.title) return chosenEventId;

  const recordAlias = options.recordAlias ?? false;
  const allowCreate = options.allowCreate ?? false;
  const allEvents = await db.events.toArray();
  const matched = findMatchingEvent(allEvents, evCtx);

  // 1. User explicitly chose an existing local event
  if (chosenEventId) {
    const localChosen = allEvents.find((e) => e.id === chosenEventId);
    if (localChosen) {
      if (recordAlias) {
        await enrichEventFromIncoming(localChosen, evCtx, true);
      }
      return localChosen.id;
    }
  }

  // 2. Match by exact ID, alias externalIds, canonical URL/key, or fuzzy title
  if (matched && !(chosenEventId === evCtx.id && matched.reason === 'fuzzy')) {
    if (recordAlias || matched.reason === 'exact-id' || matched.reason === 'alias') {
      await enrichEventFromIncoming(matched.event, evCtx, recordAlias);
    }
    return matched.event.id;
  }

  // 3. Do not write a new event on background auto-queue before user confirms Unlock
  if (!allowCreate) {
    return chosenEventId ?? evCtx.id;
  }

  if (allEvents.length > 0 && chosenEventId !== evCtx.id) {
    const now = Date.now();
    const fallback =
      allEvents.find((e) => e.isActivePass && !isEventEnded(e, now)) ||
      pickNextActivePassEvent(allEvents, now) ||
      allEvents[0];
    return fallback.id;
  }

  const now = Date.now();
  const startAt = evCtx.startAt ?? now;
  const endAt = evCtx.endAt && evCtx.endAt >= startAt ? evCtx.endAt : startAt + 24 * 3600_000;
  const cleanUrl = sanitizeExternalUrl(evCtx.url);
  const status = computeEventStatus(startAt, endAt, now);
  const hasActive = allEvents.some((ev) => ev.isActivePass && !isEventEnded(ev, now));

  await db.events.put({
    id: evCtx.id,
    title: evCtx.title,
    description: evCtx.desc || '',
    venue: evCtx.v || 'TBD',
    eventUrl: cleanUrl,
    tags: evCtx.tags || [],
    canonicalKey: buildCanonicalEventKey(evCtx.title, startAt, cleanUrl),
    eventHash: evCtx.id.startsWith('e-')
      ? evCtx.id
      : computeEventHash(evCtx.title, startAt, cleanUrl),
    externalIds: [],
    startAt,
    endAt,
    status,
    isActivePass: !hasActive && status !== 'past',
    notifyOnStart: false,
  });
  return evCtx.id;
}

/**
 * Reassigns connections (and keeps their `meetings[]` history aligned) to a target event
 * or back to `Direct Connection`.
 */
export async function assignConnectionsInDb(
  connectionIds: string[],
  targetEventId: string
): Promise<void> {
  if (connectionIds.length === 0) return;
  const isDirect = isDirectEventId(targetEventId);
  const targetEvent = isDirect ? undefined : await db.events.get(targetEventId);
  if (!isDirect && !targetEvent) return;

  const finalId = isDirect ? DIRECT_EVENT_ID : targetEvent!.id;
  const finalTitle = isDirect ? DIRECT_EVENT_TITLE : targetEvent!.title;

  await db.transaction('rw', db.connections, async () => {
    const rows = await db.connections.bulkGet(connectionIds);
    await Promise.all(
      rows.map(async (c) => {
        if (!c) return;
        await db.connections.update(c.id, {
          eventId: finalId,
          eventTitle: finalTitle,
          meetings: rewriteConnectionMeetings(c.meetings, c.eventId, finalId, finalTitle),
        });
      })
    );
  });
}

/**
 * Folds `sourceId` into `targetId` atomically, updating both primary event fields
 * and every matching entry in `meetings[]`.
 */
export async function mergeEventsInDb(sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) return;
  await db.transaction('rw', db.events, db.connections, db.notifications, async () => {
    const source = await db.events.get(sourceId);
    const target = await db.events.get(targetId);
    if (!source || !target) return;

    const merged = computeMergedEventFields(source, target);
    const now = Date.now();
    const mergedStart = merged.startAt ?? target.startAt;
    const mergedEnd = merged.endAt ?? target.endAt;
    const mergedStatus = computeEventStatus(mergedStart, mergedEnd, now);
    await db.events.update(target.id, {
      ...merged,
      status: mergedStatus,
      isActivePass: Boolean(merged.isActivePass) && mergedStatus !== 'past',
    });

    const allConns = await db.connections.toArray();
    const affected = allConns.filter(
      (c) => c.eventId === sourceId || Boolean(c.meetings?.some((m) => m.eventId === sourceId))
    );
    await Promise.all(
      affected.map((c) =>
        db.connections.update(c.id, {
          eventId: c.eventId === sourceId ? target.id : c.eventId,
          eventTitle: c.eventId === sourceId ? target.title : c.eventTitle,
          meetings: rewriteConnectionMeetings(c.meetings, sourceId, target.id, target.title),
        })
      )
    );

    await db.notifications.where('eventId').equals(sourceId).delete();
    await db.events.delete(sourceId);

    const remaining = await db.events.toArray();
    const hasCurrentActive = remaining.some(
      (ev) => ev.isActivePass && !isEventEnded(ev, now)
    );
    if (!hasCurrentActive) {
      const next = pickNextActivePassEvent(remaining, now);
      if (next) await db.events.update(next.id, { isActivePass: true });
    }
  });
}

/**
 * Deletes an event safely by moving all affected connections (and matching `meetings[]`
 * entries) to `Direct Connection` inside the same transaction.
 */
export async function deleteEventInDb(eventId: string): Promise<void> {
  await db.transaction('rw', db.events, db.connections, db.notifications, async () => {
    const target = await db.events.get(eventId);
    const allConns = await db.connections.toArray();
    const affected = allConns.filter(
      (c) => c.eventId === eventId || Boolean(c.meetings?.some((m) => m.eventId === eventId))
    );
    await Promise.all(
      affected.map((c) =>
        db.connections.update(c.id, {
          eventId: c.eventId === eventId ? DIRECT_EVENT_ID : c.eventId,
          eventTitle: c.eventId === eventId ? DIRECT_EVENT_TITLE : c.eventTitle,
          meetings: rewriteConnectionMeetings(
            c.meetings,
            eventId,
            DIRECT_EVENT_ID,
            DIRECT_EVENT_TITLE
          ),
        })
      )
    );
    await db.notifications.where('eventId').equals(eventId).delete();
    await db.events.delete(eventId);
    if (target?.isActivePass) {
      const remaining = await db.events.toArray();
      const next = pickNextActivePassEvent(remaining, Date.now());
      if (next) await db.events.update(next.id, { isActivePass: true });
    }
  });
}

/**
 * Imports raw `.ics` text directly into IndexedDB, deduplicating against existing events.
 */
export async function importIcsIntoDb(rawText: string): Promise<ConnectEvent | null> {
  if (rawText.length > MAX_ICS_BYTES) return null;
  const parsed = parseIcsEvent(rawText);
  if (!parsed) return null;

  const allEvents = await db.events.toArray();
  const matched = findMatchingEvent(allEvents, {
    id: parsed.uid || `ics-${parsed.startAt}`,
    title: parsed.title,
    startAt: parsed.startAt,
    endAt: parsed.endAt,
    eventUrl: parsed.eventUrl,
  });

  if (matched) {
    const now = Date.now();
    // Never promote an ended event to the active card.
    if (!isEventEnded(matched.event, now)) {
      await db.events.toCollection().modify({ isActivePass: false });
      await db.events.update(matched.event.id, { isActivePass: true });
    }
    await pushAppNotification({
      type: 'event_start',
      title: `Event Opened: ${matched.event.title}`,
      body: 'Matched an existing event — no duplicate created.',
      eventId: matched.event.id,
    });
    return matched.event;
  }

  const now = Date.now();
  const id = generateEventId();
  const status = computeEventStatus(parsed.startAt, parsed.endAt, now);
  const hasActive = allEvents.some((ev) => ev.isActivePass && !isEventEnded(ev, now));
  const created: ConnectEvent = {
    id,
    title: parsed.title,
    description: parsed.description || '',
    venue: parsed.venue || 'TBD',
    eventUrl: parsed.eventUrl,
    host: parsed.host,
    tags: parsed.tags,
    canonicalKey: buildCanonicalEventKey(parsed.title, parsed.startAt, parsed.eventUrl),
    eventHash: computeEventHash(parsed.title, parsed.startAt, parsed.eventUrl),
    externalIds: parsed.uid ? [parsed.uid] : [],
    startAt: parsed.startAt,
    endAt: parsed.endAt,
    status,
    isActivePass: !hasActive && status !== 'past',
    notifyOnStart: false,
  };
  await db.events.put(created);
  await pushAppNotification({
    type: 'event_start',
    title: `Imported: ${parsed.title}`,
    body: parsed.venue ? `Auto-filled from .ics (${parsed.venue}).` : 'Auto-filled from .ics invite.',
    eventId: id,
  });
  return created;
}
