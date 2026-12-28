import { sanitizeExternalUrl } from './validation.ts';

export interface ParsedIcsEvent {
  title: string;
  description?: string;
  venue?: string;
  eventUrl?: string;
  host?: string;
  tags: string[];
  startAt: number;
  endAt: number;
  uid?: string;
}

/**
 * Unfolds RFC 5545 folded lines (CRLF/LF followed by a single space or tab).
 */
function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalized.replace(/\n[ \t]/g, '');
  return unfolded.split('\n');
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/**
 * Parses an iCalendar date/datetime value into a Unix timestamp (ms).
 * Supports:
 *  - UTC: `20261228T103000Z`
 *  - Floating local: `20261228T103000`
 *  - All-day DATE: `20261228` (with VALUE=DATE or 8-digit value)
 *  - TZID param: tries Intl.DateTimeFormat offset adjustment when supported
 */
function parseIcsDateTime(rawValue: string, params: string): number | null {
  const value = rawValue.trim();
  const isDateOnly = /VALUE=DATE(?!-TIME)/i.test(params) || /^\d{8}$/.test(value);

  if (isDateOnly) {
    const m = value.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;

  if (m[7]?.toUpperCase() === 'Z') {
    return Date.UTC(year, month, day, hour, minute, second);
  }

  const tzMatch = params.match(/TZID=([^;:]+)/i);
  if (tzMatch) {
    const tz = tzMatch[1].replace(/^"|"$/g, '').trim();
    try {
      // Convert wall-clock time in `tz` to UTC ms using Intl offset probing.
      const approxUtc = Date.UTC(year, month, day, hour, minute, second);
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const parts = formatter.formatToParts(new Date(approxUtc));
      const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      const tzHour = get('hour') === 24 ? 0 : get('hour');
      const renderedAsUtc = Date.UTC(
        get('year'),
        get('month') - 1,
        get('day'),
        tzHour,
        get('minute'),
        get('second')
      );
      const offsetMs = renderedAsUtc - approxUtc;
      return approxUtc - offsetMs;
    } catch {
      // Unknown TZID — fall back to local wall-clock time below.
    }
  }

  const local = new Date(year, month, day, hour, minute, second, 0);
  return Number.isNaN(local.getTime()) ? null : local.getTime();
}

/**
 * Parses a minimal ISO-8601 duration used in iCalendar DURATION (e.g. PT2H30M, P1D).
 */
function parseIcsDurationMs(raw: string): number | null {
  const m = raw.trim().match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const weeks = Number(m[1] ?? 0);
  const days = Number(m[2] ?? 0);
  const hours = Number(m[3] ?? 0);
  const minutes = Number(m[4] ?? 0);
  const seconds = Number(m[5] ?? 0);
  const total = (((weeks * 7 + days) * 24 + hours) * 60 + minutes) * 60 + seconds;
  return total > 0 ? total * 1000 : null;
}

function extractOrganizerName(rawValue: string, params: string): string | undefined {
  const cnMatch = params.match(/CN=([^;:]+)/i);
  if (cnMatch) {
    const clean = cnMatch[1].replace(/^"|"$/g, '').trim();
    if (clean) return unescapeIcsText(clean);
  }
  const value = rawValue.replace(/^mailto:/i, '').trim();
  return value ? unescapeIcsText(value) : undefined;
}

function extractFirstUrlFromText(text?: string): string | undefined {
  if (!text) return undefined;
  const match = text.match(/https?:\/\/[^\s<>"')]+/i);
  return match ? sanitizeExternalUrl(match[0]) : undefined;
}

/**
 * Parses an RFC 5545 `.ics` file and extracts the first VEVENT (or returns null if invalid).
 * Safe against untrusted inputs: sanitizes URLs and enforces sensible field limits.
 */
export function parseIcsEvent(rawText: string): ParsedIcsEvent | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const lines = unfoldIcsLines(rawText);

  let inEvent = false;
  let title = '';
  let description = '';
  let venue = '';
  let eventUrl: string | undefined;
  let host: string | undefined;
  let uid: string | undefined;
  let startAt: number | null = null;
  let endAt: number | null = null;
  let durationMs: number | null = null;
  let endIsDateOnly = false;
  const tags: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^BEGIN:VEVENT$/i.test(line)) {
      inEvent = true;
      continue;
    }
    if (/^END:VEVENT$/i.test(line)) {
      if (inEvent) break;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const semiIdx = left.indexOf(';');
    const propName = (semiIdx === -1 ? left : left.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? '' : left.slice(semiIdx + 1);

    switch (propName) {
      case 'SUMMARY':
        title = unescapeIcsText(value).slice(0, 160);
        break;
      case 'DESCRIPTION':
        description = unescapeIcsText(value).slice(0, 1000);
        break;
      case 'LOCATION':
        venue = unescapeIcsText(value).slice(0, 200);
        break;
      case 'URL':
        eventUrl = sanitizeExternalUrl(unescapeIcsText(value));
        break;
      case 'ORGANIZER':
        if (!host) host = extractOrganizerName(value, params)?.slice(0, 160);
        break;
      case 'UID':
        uid = unescapeIcsText(value).slice(0, 120);
        break;
      case 'CATEGORIES': {
        unescapeIcsText(value)
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .forEach((t) => {
            if (!tags.some((x) => x.toLowerCase() === t.toLowerCase()) && tags.length < 8) {
              tags.push(t.slice(0, 40));
            }
          });
        break;
      }
      case 'DTSTART':
        startAt = parseIcsDateTime(value, params);
        break;
      case 'DTEND':
        endIsDateOnly = /VALUE=DATE(?!-TIME)/i.test(params) || /^\d{8}$/.test(value.trim());
        endAt = parseIcsDateTime(value, params);
        break;
      case 'DURATION':
        durationMs = parseIcsDurationMs(value);
        break;
      default:
        break;
    }
  }

  if (!inEvent || !title) return null;

  const now = Date.now();
  const resolvedStart = startAt ?? now;
  let resolvedEnd = endAt;
  if (resolvedEnd === null) {
    resolvedEnd = resolvedStart + (durationMs ?? 2 * 3600_000);
  } else if (endIsDateOnly && resolvedEnd > resolvedStart) {
    // Per RFC 5545, all-day DTEND is exclusive (e.g., 20261229 means through end of Dec 28).
    resolvedEnd -= 1000;
  }
  if (resolvedEnd < resolvedStart) {
    resolvedEnd = resolvedStart + 2 * 3600_000;
  }

  // Some calendar invites only embed the event page URL inside DESCRIPTION or LOCATION.
  if (!eventUrl) {
    eventUrl = extractFirstUrlFromText(venue) || extractFirstUrlFromText(description);
  }

  return {
    title,
    description: description || undefined,
    venue: venue || undefined,
    eventUrl,
    host,
    tags,
    startAt: resolvedStart,
    endAt: resolvedEnd,
    uid,
  };
}

/**
 * Formats a timestamp (ms) for an HTML `<input type="datetime-local" />` value in local time.
 */
export function toDateTimeLocalValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Parses an HTML `<input type="datetime-local" />` value as local time ms.
 */
export function fromDateTimeLocalValue(value: string): number | null {
  if (!value) return null;
  const ts = new Date(value).getTime();
  return Number.isNaN(ts) ? null : ts;
}
