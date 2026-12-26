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

export function buildCanonicalEventKey(title: string, startAt: number, lumaUrl?: string): string {
  if (lumaUrl?.trim()) {
    try {
      const u = new URL(lumaUrl.trim());
      return `url:${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
    } catch {
      // fall through to normalized title key
    }
  }
  const norm = normalizeEventTitle(title);
  return norm ? `title:${norm}::${eventDateBucket(startAt)}` : '';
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
  desc?: string;
  v?: string;
  tags?: string[];
  startAt?: number;
  lumaUrl?: string;
}

export type EventMatchReason = 'exact-id' | 'alias' | 'canonical' | 'fuzzy';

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

  // 2. Previously merged / aliased remote ID
  const aliased = events.find((e) => e.externalIds?.includes(incoming.id));
  if (aliased) return { event: aliased, reason: 'alias', score: 1 };

  // 3. Canonical key (same Luma URL or same normalized title + date bucket)
  const incTime = incoming.startAt ?? Date.now();
  const incKey = buildCanonicalEventKey(incoming.title, incTime, incoming.lumaUrl);
  const incNorm = normalizeEventTitle(incoming.title);
  if (incKey) {
    const canon = events.find((e) => {
      const eKey = e.canonicalKey || buildCanonicalEventKey(e.title, e.startAt, e.lumaUrl);
      if (eKey === incKey) return true;
      return (
        Boolean(incNorm) &&
        normalizeEventTitle(e.title) === incNorm &&
        Math.abs(e.startAt - incTime) <= 2 * DAY_MS
      );
    });
    if (canon) return { event: canon, reason: 'canonical', score: 1 };
  }

  // 4. Fuzzy match on nearby dates (handles typos like "Claude Code" vs "Cloud Code" / "Clot Code")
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

  return {
    description: richerDesc || '',
    venue: betterVenue || 'TBD',
    tags: mergedTags,
    externalIds: mergedAliases,
    canonicalKey: target.canonicalKey || buildCanonicalEventKey(target.title, target.startAt, target.lumaUrl),
    isActivePass: target.isActivePass || source.isActivePass,
    startAt: Math.min(target.startAt, source.startAt),
    endAt: Math.max(target.endAt, source.endAt),
  };
}
