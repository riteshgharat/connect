import type { ConnectEvent } from '../db/database';

const FILLER_WORDS = new Set([
  'the',
  'and',
  'for',
  'at',
  'in',
  'on',
  'of',
  'to',
  'a',
  'an',
  'event',
  'events',
  'meetup',
  'meet',
  'email',
  'session',
  'day',
  'night',
  'vol',
]);

export function normalizeEventTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned
    .split(' ')
    .filter((tok) => tok.length > 0 && !FILLER_WORDS.has(tok) && !/^\d{4}$/.test(tok));
  return (tokens.length > 0 ? tokens : cleaned.split(' ')).join(' ');
}

export function eventDateBucket(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildCanonicalEventKey(title: string, startAt: number, eventUrl?: string): string {
  if (eventUrl?.trim()) {
    try {
      const u = new URL(eventUrl.trim());
      return `url:${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
    } catch {
      // fall through to normalized title key
    }
  }
  const norm = normalizeEventTitle(title);
  return norm ? `title:${norm}::${eventDateBucket(startAt)}` : '';
}

/**
 * Deterministic short hash (`e-xxxxxxxxxx`, ~52-bit dual FNV-1a in base36)
 * derived from an event's canonical identity (URL or normalized title + local date).
 * Lets QR codes identify events cleanly in ~12 chars instead of embedding full
 * descriptions, venues, tags, URLs, and timestamps.
 */
export function computeEventHash(title: string, startAt: number, eventUrl?: string): string {
  const key = buildCanonicalEventKey(title, startAt, eventUrl) || title.trim().toLowerCase();
  if (!key) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < key.length; i += 1) {
    const ch = key.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const a = (h1 >>> 0).toString(36).padStart(6, '0').slice(-6);
  const b = (h2 >>> 0).toString(36).padStart(4, '0').slice(-4);
  return `e-${a}${b}`;
}

function bigrams(str: string): Map<string, number> {
  const map = new Map<string, number>();
  const s = str.replace(/\s+/g, ' ');
  if (s.length < 2) {
    if (s) map.set(s, 1);
    return map;
  }
  for (let i = 0; i < s.length - 1; i += 1) {
    const bg = s.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }
  return map;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const mapA = bigrams(a);
  const mapB = bigrams(b);
  let totalA = 0;
  let totalB = 0;
  let overlap = 0;
  mapA.forEach((v) => { totalA += v; });
  mapB.forEach((v) => { totalB += v; });
  mapA.forEach((countA, bg) => {
    const countB = mapB.get(bg) ?? 0;
    overlap += Math.min(countA, countB);
  });
  return totalA + totalB === 0 ? 0 : (2 * overlap) / (totalA + totalB);
}

/**
 * Returns similarity between two event titles in [0, 1].
 * Resilient to casing, punctuation, typos ("Claude Code" vs "Cloud Code" / "Clot Code"),
 * and filler words ("Event", "Meetup", year).
 */
export function eventTitleSimilarity(titleA: string, titleB: string): number {
  const normA = normalizeEventTitle(titleA);
  const normB = normalizeEventTitle(titleB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const charDice = diceSimilarity(normA, normB);
  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));
  let sharedTokens = 0;
  setA.forEach((t) => {
    if (setB.has(t)) sharedTokens += 1;
  });
  const tokenJaccard = sharedTokens / (setA.size + setB.size - sharedTokens);

  // Also check if one normalized title starts with / contains the other meaningfully
  const containsBonus =
    normA.length >= 5 && normB.length >= 5 && (normA.includes(normB) || normB.includes(normA))
      ? 0.72
      : 0;

  return Math.max(charDice * 0.75 + tokenJaccard * 0.25, containsBonus);
}

export interface IncomingEventRef {
  id: string;
  title: string;
  eventHash?: string;
  desc?: string;
  v?: string;
  tags?: string[];
  startAt?: number;
  endAt?: number;
  eventUrl?: string;
  url?: string;
}

export type EventMatchReason = 'exact-id' | 'hash' | 'alias' | 'canonical' | 'fuzzy';

export interface EventMatchResult {
  event: ConnectEvent;
  reason: EventMatchReason;
  score: number;
}

const FUZZY_THRESHOLD = 0.48;
const DAY_MS = 24 * 3600_000;

export function findMatchingEvent(
  events: ConnectEvent[],
  incoming: IncomingEventRef
): EventMatchResult | null {
  if (events.length === 0) return null;

  // 1. Exact ID match
  const exact = events.find((e) => e.id === incoming.id);
  if (exact) return { event: exact, reason: 'exact-id', score: 1 };

  // 2. Deterministic event hash match (works from compact QR codes with zero extra metadata)
  const incHash = incoming.eventHash || (incoming.id.startsWith('e-') ? incoming.id : '');
  if (incHash) {
    const byHash = events.find((e) => {
      const localHash =
        e.eventHash || computeEventHash(e.title, e.startAt, e.eventUrl ?? e.lumaUrl);
      return localHash === incHash;
    });
    if (byHash) return { event: byHash, reason: 'hash', score: 1 };
  }

  // 3. Previously merged / aliased remote ID
  const aliased = events.find((e) => e.externalIds?.includes(incoming.id));
  if (aliased) return { event: aliased, reason: 'alias', score: 1 };

  // 4. Canonical key (same event URL or same normalized title + date bucket)
  const incTime = incoming.startAt ?? Date.now();
  const incUrl = incoming.eventUrl ?? incoming.url;
  const incKey = buildCanonicalEventKey(incoming.title, incTime, incUrl);
  const incNorm = normalizeEventTitle(incoming.title);
  if (incKey) {
    const canon = events.find((e) => {
      const eUrl = e.eventUrl ?? e.lumaUrl;
      const eKey = e.canonicalKey || buildCanonicalEventKey(e.title, e.startAt, eUrl);
      if (eKey === incKey) return true;
      return (
        Boolean(incNorm) &&
        normalizeEventTitle(e.title) === incNorm &&
        Math.abs(e.startAt - incTime) <= 2 * DAY_MS
      );
    });
    if (canon) return { event: canon, reason: 'canonical', score: 1 };
  }

  // 5. Fuzzy match on nearby dates (handles typos like "Claude Code" vs "Cloud Code" / "Clot Code")
  let best: EventMatchResult | null = null;
  for (const ev of events) {
    if (Math.abs(ev.startAt - incTime) > 3 * DAY_MS) continue;
    const score = eventTitleSimilarity(ev.title, incoming.title);
    if (score >= FUZZY_THRESHOLD && (!best || score > best.score)) {
      best = { event: ev, reason: 'fuzzy', score };
    }
  }
  return best;
}

export interface DuplicateEventPair {
  primary: ConnectEvent;
  duplicate: ConnectEvent;
  score: number;
}

/**
 * Finds likely duplicate event pairs already stored locally so the user can merge them in 1 tap.
 */
export function findDuplicateEventPairs(events: ConnectEvent[]): DuplicateEventPair[] {
  const pairs: DuplicateEventPair[] = [];
  for (let i = 0; i < events.length; i += 1) {
    for (let j = i + 1; j < events.length; j += 1) {
      const a = events[i];
      const b = events[j];
      if (Math.abs(a.startAt - b.startAt) > 3 * DAY_MS) continue;
      const score = eventTitleSimilarity(a.title, b.title);
      if (score >= FUZZY_THRESHOLD) {
        // Prefer keeping the active pass or the older/richer event as primary
        const aWins =
          a.isActivePass !== b.isActivePass
            ? a.isActivePass
            : (a.description?.length ?? 0) !== (b.description?.length ?? 0)
              ? (a.description?.length ?? 0) > (b.description?.length ?? 0)
              : a.startAt <= b.startAt;
        pairs.push({
          primary: aWins ? a : b,
          duplicate: aWins ? b : a,
          score,
        });
      }
    }
  }
  return pairs;
}

/**
 * Computes the merged event fields when folding `source` into `target`.
 * Pure helper so merging rules can be unit tested directly without IndexedDB.
 */
export function computeMergedEventFields(
  source: ConnectEvent,
  target: ConnectEvent
): Partial<ConnectEvent> {
  const mergedTags = Array.from(new Set([...(target.tags || []), ...(source.tags || [])])).slice(0, 16);
  const mergedAliases = Array.from(
    new Set([
      ...(target.externalIds || []),
      source.id,
      ...(source.externalIds || []),
    ])
  ).filter((id) => id !== target.id);

  const richerDesc =
    (target.description?.trim().length ?? 0) >= (source.description?.trim().length ?? 0)
      ? target.description
      : source.description;
  const betterVenue =
    target.venue && target.venue !== 'TBD' && target.venue !== 'Shared via QR'
      ? target.venue
      : source.venue || target.venue;
  const resolvedEventUrl =
    target.eventUrl || source.eventUrl || target.lumaUrl || source.lumaUrl;

  return {
    description: richerDesc || '',
    venue: betterVenue || 'TBD',
    eventUrl: resolvedEventUrl,
    eventHash:
      target.eventHash || computeEventHash(target.title, target.startAt, resolvedEventUrl),
    tags: mergedTags,
    externalIds: mergedAliases,
    canonicalKey:
      target.canonicalKey ||
      buildCanonicalEventKey(target.title, target.startAt, resolvedEventUrl),
    isActivePass: target.isActivePass || source.isActivePass,
    startAt: Math.min(target.startAt, source.startAt),
    endAt: Math.max(target.endAt, source.endAt),
  };
}

export interface MeetingLike {
  eventId: string;
  eventTitle: string;
  note?: string;
  shareMode: 'qr' | 'nfc' | 'radar' | 'manual';
  metAt: number;
}

/**
 * Returns true if a connection belongs to `eventId` either as its primary event
 * or via any recorded repeat meeting in `meetings[]`.
 */
export function connectionBelongsToEvent(
  connection: { eventId: string; meetings?: MeetingLike[] },
  eventId: string
): boolean {
  if (connection.eventId === eventId) return true;
  return Boolean(connection.meetings?.some((m) => m.eventId === eventId));
}

/**
 * Rewrites `meetings[]` when an event is merged, reassigned, or deleted so meeting
 * history never keeps stale/deleted event IDs or duplicate entries for the same event.
 */
export function rewriteConnectionMeetings(
  meetings: MeetingLike[] | undefined,
  fromEventId: string | null,
  toEventId: string,
  toEventTitle: string
): MeetingLike[] | undefined {
  if (!meetings || meetings.length === 0) return meetings;
  const deduped = new Map<string, MeetingLike>();
  for (const m of meetings) {
    const shouldReplace = fromEventId === null || m.eventId === fromEventId;
    const next: MeetingLike = shouldReplace
      ? { ...m, eventId: toEventId, eventTitle: toEventTitle }
      : m;
    const prev = deduped.get(next.eventId);
    if (!prev || next.metAt < prev.metAt) {
      deduped.set(next.eventId, next);
    }
  }
  return Array.from(deduped.values()).sort((a, b) => a.metAt - b.metAt);
}
