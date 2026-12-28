import type { ConnectEvent, Connection, EventWrapSummary } from '../db/database';
import { connectionBelongsToEvent } from './eventMatch.ts';

/**
 * A real event is considered ended once its end timestamp has passed or its
 * lifecycle status has already been synced to `past`.
 */
export function isEventEnded(
  event: Pick<ConnectEvent, 'status' | 'endAt'>,
  now = Date.now()
): boolean {
  return event.status === 'past' || now > event.endAt;
}

/**
 * Rolls up the connections from an ended event into the snapshot stored on the
 * event when its Event Wrapped is generated. Only mutual connections count,
 * matching what the Wrapped page displays.
 */
export function computeEventWrapSummary(
  connections: Connection[],
  eventId: string,
  now = Date.now()
): EventWrapSummary {
  const eventConns = connections.filter(
    (c) => c.handshakeStatus === 'mutual' && connectionBelongsToEvent(c, eventId)
  );
  const skillCounts = new Map<string, { label: string; count: number }>();
  eventConns.forEach((c) => {
    c.skills.forEach((skill) => {
      const clean = skill.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const prev = skillCounts.get(key);
      if (prev) prev.count += 1;
      else skillCounts.set(key, { label: clean, count: 1 });
    });
  });
  const topSkills = Array.from(skillCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 3)
    .map((entry) => entry.label);

  return {
    generatedAt: now,
    peopleMet: eventConns.length,
    followedUp: eventConns.filter((c) => c.followedUp).length,
    topSkills,
  };
}

export function buildEventWrapNotificationBody(
  summary: Pick<EventWrapSummary, 'peopleMet' | 'topSkills'>
): string {
  if (summary.peopleMet <= 0) {
    return "Your event ended and your Wrapped is ready. Open it from the event's ⋯ menu.";
  }
  const people = `${summary.peopleMet} builder${summary.peopleMet === 1 ? '' : 's'}`;
  const skill = summary.topSkills[0] ? ` · top skill: ${summary.topSkills[0]}` : '';
  return `You met ${people}${skill}. Open Wrapped from the event's ⋯ menu.`;
}

/**
 * Chooses the best non-ended event to carry the active card: a currently live
 * event first, otherwise the soonest upcoming one. Ended events are never
 * eligible.
 */
export function pickNextActivePassEvent<
  T extends Pick<ConnectEvent, 'id' | 'status' | 'endAt' | 'startAt'>,
>(events: T[], now = Date.now()): T | undefined {
  const candidates = events.filter((ev) => !isEventEnded(ev, now));
  const live = candidates
    .filter((ev) => ev.startAt <= now)
    .sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id));
  if (live.length > 0) return live[0];
  return candidates
    .filter((ev) => ev.startAt > now)
    .sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id))[0];
}

/**
 * Returns the next timestamp at which a lifecycle sync is needed so the app
 * can schedule an exact timer instead of waiting for the polling interval.
 */
export function getNextLifecycleBoundary(
  events: ConnectEvent[],
  now = Date.now()
): number | null {
  let next: number | null = null;
  const consider = (ts: number) => {
    if (ts >= now && (next === null || ts < next)) next = ts;
  };
  for (const ev of events) {
    if (ev.endAt >= now) consider(ev.endAt);
    if (ev.notifyOnStart && ev.startAt >= now && ev.startAt <= ev.endAt) {
      consider(ev.startAt);
    }
  }
  return next;
}
