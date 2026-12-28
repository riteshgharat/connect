import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  connectionToVCard,
  decodeDropInput,
  encodeDropPayload,
  formatSocialUrl,
  maskName,
  normalizeSocialInput,
  parseBackupJson,
  profileToVCard,
  sanitizeExternalUrl,
} from '../src/lib/validation.ts';
import {
  buildCanonicalEventKey,
  computeEventHash,
  computeMergedEventFields,
  connectionBelongsToEvent,
  eventDateBucket,
  eventTitleSimilarity,
  findDuplicateEventPairs,
  findMatchingEvent,
  normalizeEventTitle,
  rewriteConnectionMeetings,
} from '../src/lib/eventMatch.ts';
import { mergeUniqueTags } from '../src/lib/useTagChips.ts';
import {
  findExistingConnection,
  planConnectionMerge,
} from '../src/lib/connectionMerge.ts';
import { parseIcsEvent } from '../src/lib/ics.ts';
import {
  buildEventWrapNotificationBody,
  computeEventWrapSummary,
  getNextLifecycleBoundary,
  isEventEnded,
} from '../src/lib/eventWrap.ts';
import {
  buildPaletteFromImage,
  contrastRatio,
  hslToRgb,
  rgbToHsl,
} from '../src/lib/themePalette.ts';
import { OPTIONAL_OFFLINE_ASSETS } from '../src/lib/offlineCache.ts';
import {
  getMovableClusterIds,
  getNodeCollisionRadius,
  mergeNodePositions,
  resolveNodeCollisions,
  sanitizeNodePositions,
} from '../src/lib/graphLayout.ts';

describe('sanitizeExternalUrl', () => {
  it('blocks javascript: and data: schemes', () => {
    assert.equal(sanitizeExternalUrl('javascript:alert(1)'), undefined);
    assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), undefined);
  });

  it('normalizes bare domains and keeps safe protocols', () => {
    assert.equal(sanitizeExternalUrl('riteshgharat.me'), 'https://riteshgharat.me/');
    assert.equal(sanitizeExternalUrl('http://example.com/a'), 'http://example.com/a');
    assert.equal(sanitizeExternalUrl('mailto:hi@example.com'), 'mailto:hi@example.com');
  });
});

describe('formatSocialUrl', () => {
  it('handles both handles and full URLs without doubling prefixes', () => {
    assert.equal(formatSocialUrl('github', '@octocat'), 'https://github.com/octocat');
    assert.equal(formatSocialUrl('github', 'https://github.com/octocat'), 'https://github.com/octocat');
    assert.equal(formatSocialUrl('x', '@builder'), 'https://x.com/builder');
    assert.equal(formatSocialUrl('linkedin', 'jane-doe'), 'https://linkedin.com/in/jane-doe');
    assert.equal(
      formatSocialUrl('linkedin', 'https://linkedin.com/in/jane-doe'),
      'https://linkedin.com/in/jane-doe'
    );
    assert.equal(formatSocialUrl('github', 'javascript:alert(1)'), undefined);
  });
});

describe('maskName', () => {
  it('masks multi-word names and handles empty strings', () => {
    assert.equal(maskName('Aarav Mehta'), 'A•••• M••••');
    assert.equal(maskName('X'), 'X');
    assert.equal(maskName('   '), '••••');
  });
});

describe('encodeDropPayload / decodeDropInput', () => {
  it('round-trips a profile and strips unsafe URLs', () => {
    const token = encodeDropPayload(
      {
        id: 'me',
        name: 'Ritesh',
        headline: 'Builder',
        bio: '',
        portfolioUrl: 'javascript:alert(1)',
        socials: { github: 'ritesh', x: 'ritesh_x' },
        interests: ['AI', 'Hardware'],
        updatedAt: 1,
      },
      's-abc123',
      { id: 'evt-1', title: 'Hackathon', v: 'Hall A', tags: ['AI'] },
      { hs: 'hs-1', ack: true }
    );
    const decoded = decodeDropInput(`https://example.com/#drop=${token}`);
    assert.ok(decoded);
    assert.equal(decoded.n, 'Ritesh');
    assert.equal(decoded.h, 'Builder');
    assert.equal(decoded.u, undefined);
    assert.equal(decoded.ack, true);
    assert.equal(decoded.e?.title, 'Hackathon');
  });

  it('round-trips event startAt, endAt, and sanitized general event url', () => {
    const startAt = Date.parse('2026-12-28T09:00:00Z');
    const endAt = Date.parse('2026-12-28T17:00:00Z');
    const token = encodeDropPayload(
      {
        id: 'me',
        name: 'Ritesh',
        headline: 'Builder',
        bio: '',
        portfolioUrl: '',
        socials: {},
        interests: [],
        updatedAt: 1,
      },
      's-xyz',
      {
        id: 'evt-conf',
        title: 'DevConf',
        startAt,
        endAt,
        url: 'https://devconf.example/2026',
      }
    );
    const decoded = decodeDropInput(`https://example.com/#drop=${token}`);
    assert.ok(decoded?.e);
    assert.equal(decoded.e.startAt, startAt);
    assert.equal(decoded.e.endAt, endAt);
    assert.equal(decoded.e.url, 'https://devconf.example/2026');
  });

  it('uses deterministic eventHash only in compact QR mode (drops bulky metadata)', () => {
    const startAt = Date.parse('2026-12-28T09:00:00Z');
    const eventUrl = 'https://devconf.example/2026';
    const expectedHash = computeEventHash('DevConf 2026', startAt, eventUrl);
    const compactToken = encodeDropPayload(
      {
        id: 'me',
        name: 'Ritesh',
        headline: 'Builder',
        bio: '',
        portfolioUrl: '',
        socials: { github: 'ritesh' },
        interests: ['AI'],
        updatedAt: 1,
      },
      's-xyz',
      {
        id: 'evt-local-1',
        title: 'DevConf 2026',
        desc: 'A very long event description that should never bloat the QR code grid.',
        v: 'Grand Convention Center Hall 4',
        tags: ['AI', 'Systems', 'Web'],
        startAt,
        endAt: startAt + 3600_000,
        url: eventUrl,
      },
      { hs: 'hs-1' },
      { compact: true }
    );
    const decoded = decodeDropInput(`https://example.com/#drop=${compactToken}`);
    assert.ok(decoded?.e);
    assert.equal(decoded.e.id, expectedHash);
    assert.equal(decoded.e.title, 'DevConf 2026');
    assert.equal(decoded.e.desc, undefined);
    assert.equal(decoded.e.v, undefined);
    assert.equal(decoded.e.tags, undefined);
    assert.equal(decoded.e.startAt, undefined);
    assert.equal(decoded.e.endAt, undefined);
    assert.equal(decoded.e.url, undefined);

    // Hash matches the local event even with zero other event fields on the wire.
    const match = findMatchingEvent(
      [
        {
          id: 'evt-other-device',
          title: 'Different Display Title',
          venue: 'Main Hall',
          eventUrl,
          eventHash: expectedHash,
          startAt: startAt + 10 * 86400_000,
          endAt: startAt + 10 * 86400_000 + 3600_000,
          status: 'live',
          isActivePass: false,
          notifyOnStart: false,
        },
      ],
      { id: decoded.e.id, title: decoded.e.title }
    );
    assert.equal(match?.reason, 'hash');
    assert.equal(match?.event.id, 'evt-other-device');
  });

  it('rejects malformed payloads', () => {
    assert.equal(decodeDropInput('not-a-valid-token'), null);
    assert.equal(decodeDropInput('{"v":99}'), null);
  });
});

describe('connectionToVCard', () => {
  it('strips CR/LF from every vCard field to prevent injection', () => {
    const vcard = connectionToVCard({
      id: 'c1',
      eventId: 'e1',
      eventTitle: 'Conf\r\nTEL:+19999999999',
      handshakeStatus: 'mutual',
      name: 'Alice\nORG:Evil',
      headline: 'Dev\r\nEMAIL:evil@x.com',
      portfolioUrl: 'https://alice.dev',
      socials: {
        email: 'a@b.com\r\nURL:https://evil.example',
        whatsapp: '+1234\nNOTE:Injected',
      },
      skills: [],
      note: 'Met at booth\r\nFN:Spoofed',
      shareMode: 'qr',
      followedUp: false,
      createdAt: 1,
    });
    const lines = vcard.split('\r\n');
    assert.equal(lines.filter((l) => l.startsWith('TEL:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('EMAIL:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('FN:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('URL:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('ORG:')).length, 0);
  });

  it('builds a clean vCard from a user profile for Web Share', () => {
    const vcard = profileToVCard(
      {
        id: 'me',
        name: 'Ritesh\r\nORG:Injected',
        headline: 'Builder',
        bio: '',
        portfolioUrl: 'javascript:alert(1)',
        socials: { email: 'me@example.com' },
        interests: ['AI', 'NFC'],
        updatedAt: 1,
      },
      'Builders Meetup'
    );
    const lines = vcard.split('\r\n');
    assert.ok(lines.includes('BEGIN:VCARD'));
    assert.ok(lines.includes('END:VCARD'));
    assert.equal(lines.filter((l) => l.startsWith('ORG:')).length, 0);
    assert.equal(lines.filter((l) => l.startsWith('URL:')).length, 0);
    assert.ok(lines.some((l) => l.startsWith('NOTE:Shared via Connect at Builders Meetup')));
  });
});

describe('parseBackupJson', () => {
  it('accepts valid backups and sanitizes unsafe URLs', () => {
    const raw = JSON.stringify({
      profile: [{ id: 'me', name: 'Test', portfolioUrl: 'javascript:alert(1)' }],
      events: [
        {
          id: 'e1',
          title: 'Demo Day',
          startAt: 100,
          endAt: 200,
          lumaUrl: 'javascript:evil()',
          cardOverride: { portfolioUrl: 'example.com/demo' },
        },
      ],
      connections: [
        {
          id: 'c1',
          eventId: 'e1',
          name: 'Bob',
          portfolioUrl: 'data:text/html,hi',
          createdAt: 150,
        },
      ],
    });
    const result = parseBackupJson(raw);
    assert.ok(result);
    assert.equal(result.profile?.portfolioUrl, '');
    assert.equal(result.events?.[0].eventUrl, undefined);
    assert.equal(result.events?.[0].cardOverride?.portfolioUrl, 'https://example.com/demo');
    assert.equal(result.connections?.[0].portfolioUrl, undefined);
  });

  it('migrates legacy lumaUrl, evt-general, and accepts versioned backup envelopes', () => {
    const raw = JSON.stringify({
      schemaVersion: 5,
      exportedAt: '2026-12-28T10:00:00.000Z',
      events: [
        {
          id: 'e1',
          title: 'Global Summit',
          startAt: 100,
          endAt: 200,
          lumaUrl: 'https://summit.example.org/2026',
        },
      ],
      connections: [
        {
          id: 'c1',
          eventId: 'evt-general',
          eventTitle: 'Event',
          name: 'Alex',
          createdAt: 150,
        },
      ],
    });
    const result = parseBackupJson(raw);
    assert.ok(result);
    assert.equal(result.schemaVersion, 5);
    assert.equal(result.events?.[0].eventUrl, 'https://summit.example.org/2026');
    assert.equal(result.connections?.[0].eventId, 'direct');
    assert.equal(result.connections?.[0].eventTitle, 'Direct Connection');
  });

  it('rejects invalid JSON or wrong shapes', () => {
    assert.equal(parseBackupJson('{bad'), null);
    assert.equal(parseBackupJson(JSON.stringify({ events: 'not-an-array' })), null);
  });
});

describe('event deduplication and matching', () => {
  const baseTime = Date.parse('2026-12-26T10:00:00Z');
  const makeEvent = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
    id,
    title,
    venue: 'Main Hall',
    startAt: baseTime,
    endAt: baseTime + 4 * 3600_000,
    status: 'live' as const,
    isActivePass: false,
    notifyOnStart: false,
    ...extra,
  });

  it('normalizes filler words, punctuation, and years', () => {
    assert.equal(normalizeEventTitle('Claude Code Event 2026!'), 'claude code');
    assert.equal(normalizeEventTitle('The Claude-Code Meetup'), 'claude code');
  });

  it('builds deterministic canonical keys from title+date or Luma URL', () => {
    const a = buildCanonicalEventKey('Claude Code Event', baseTime);
    const b = buildCanonicalEventKey('claude code meetup', baseTime + 3600_000);
    assert.equal(a, b);
    assert.equal(
      buildCanonicalEventKey('Any Title', baseTime, 'https://www.lu.ma/cc-26/'),
      'url:lu.ma/cc-26'
    );
  });

  it('matches similar event names without matching unrelated events', () => {
    const simCloud = eventTitleSimilarity('Claude Code Event', 'Cloud Code Event');
    const simClot = eventTitleSimilarity('Claude Code Event', 'Clot Code');
    const simOther = eventTitleSimilarity('Claude Code Event', 'Robotics Hardware Expo');
    assert.ok(simCloud >= 0.48, `Expected >= 0.48 for Cloud Code, got ${simCloud}`);
    assert.ok(simClot >= 0.48, `Expected >= 0.48 for Clot Code, got ${simClot}`);
    assert.ok(simOther < 0.4, `Expected < 0.4 for unrelated event, got ${simOther}`);
  });

  it('resolves exact ID, alias externalIds, canonical key, and fuzzy match', () => {
    const local = [
      makeEvent('evt-a', 'Claude Code Event', { isActivePass: true, externalIds: ['evt-old'] }),
      makeEvent('evt-b', 'Hardware Night'),
    ];
    assert.equal(findMatchingEvent(local, { id: 'evt-a', title: 'Anything' })?.reason, 'exact-id');
    assert.equal(findMatchingEvent(local, { id: 'evt-old', title: 'Anything' })?.reason, 'alias');
    assert.equal(
      findMatchingEvent(local, { id: 'evt-new', title: 'claude code meetup', startAt: baseTime })?.reason,
      'canonical'
    );
    const fuzzy = findMatchingEvent(local, { id: 'evt-typo', title: 'Cloud Code Email', startAt: baseTime });
    assert.equal(fuzzy?.reason, 'fuzzy');
    assert.equal(fuzzy?.event.id, 'evt-a');
    assert.equal(
      findMatchingEvent(local, { id: 'evt-x', title: 'Web3 Founders Brunch', startAt: baseTime }),
      null
    );
  });

  it('detects duplicate event pairs preferring the active pass as primary', () => {
    const pairs = findDuplicateEventPairs([
      makeEvent('evt-1', 'Cloud Code Event', { isActivePass: false }),
      makeEvent('evt-2', 'Claude Code Event', { isActivePass: true }),
      makeEvent('evt-3', 'Indie Hackers Summit', { isActivePass: false }),
    ]);
    assert.equal(pairs.length, 1);
    assert.equal(pairs[0].primary.id, 'evt-2');
    assert.equal(pairs[0].duplicate.id, 'evt-1');
  });

  it('uses local time for event date buckets', () => {
    const d = new Date(2026, 11, 27, 1, 0, 0); // Dec 27, 2026 01:00 local time
    assert.equal(eventDateBucket(d.getTime()), '2026-12-27');
  });

  it('computes merged event fields without losing aliases, tags, or fuller metadata', () => {
    const source = makeEvent('evt-dup', 'Cloud Code Event', {
      description: 'Full community description for builders.',
      venue: 'Main Auditorium',
      tags: ['AI', 'Claude'],
      externalIds: ['evt-older'],
      startAt: baseTime - 3600_000,
      endAt: baseTime + 6 * 3600_000,
      isActivePass: true,
    });
    const target = makeEvent('evt-main', 'Claude Code Event', {
      description: '',
      venue: 'TBD',
      tags: ['AI', 'Agents'],
      externalIds: [],
      isActivePass: false,
    });
    const merged = computeMergedEventFields(source, target);
    assert.equal(merged.description, 'Full community description for builders.');
    assert.equal(merged.venue, 'Main Auditorium');
    assert.deepEqual(merged.tags, ['AI', 'Agents', 'Claude']);
    assert.deepEqual(merged.externalIds, ['evt-dup', 'evt-older']);
    assert.equal(merged.isActivePass, true);
    assert.equal(merged.startAt, baseTime - 3600_000);
    assert.equal(merged.endAt, baseTime + 6 * 3600_000);
  });
});

describe('normalizeSocialInput and mergeUniqueTags', () => {
  it('validates and normalizes GitHub, X, and LinkedIn handles and URLs', () => {
    assert.deepEqual(normalizeSocialInput('github', '@octo-cat'), { valid: true, value: 'octo-cat' });
    assert.deepEqual(normalizeSocialInput('github', 'https://github.com/octo-cat/repo'), {
      valid: true,
      value: 'octo-cat',
    });
    assert.equal(normalizeSocialInput('github', 'https://evil.com/octocat').valid, false);
    assert.deepEqual(normalizeSocialInput('x', 'https://twitter.com/@builder_1'), {
      valid: true,
      value: 'builder_1',
    });
    assert.equal(normalizeSocialInput('x', 'this_handle_is_way_too_long').valid, false);
    assert.deepEqual(normalizeSocialInput('linkedin', 'https://www.linkedin.com/in/jane-doe/'), {
      valid: true,
      value: 'jane-doe',
    });
    assert.equal(normalizeSocialInput('linkedin', 'https://example.com/in/jane').valid, false);
  });

  it('deduplicates tags case-insensitively and enforces max limit', () => {
    assert.deepEqual(mergeUniqueTags(['AI'], 'ai, Rust, Design, Extra', 3), ['AI', 'Rust', 'Design']);
  });
});

describe('connection merge matching', () => {
  const makeConnection = (overrides: Record<string, unknown> = {}) => ({
    id: 'conn-1',
    eventId: 'evt-1',
    eventTitle: 'Claude Code',
    peerSid: 's-peer',
    handshakeId: 'hs-1',
    handshakeStatus: 'mutual' as const,
    name: 'Aarav Sharma',
    headline: 'AI founder',
    portfolioUrl: 'https://aarav.dev/',
    socials: { github: 'aarav', x: 'aarav_x' },
    skills: ['AI', 'Rust'],
    note: '',
    shareMode: 'qr' as const,
    followedUp: false,
    createdAt: 100,
    ...overrides,
  });

  it('finds an existing person by handshake, peer id, or email without merging bare names', () => {
    const conns = [makeConnection({ socials: { github: 'aarav', x: 'aarav_x', email: 'aarav@example.com' } })];
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-other', hs: 'hs-1', n: 'Someone' }, 'hs-1')?.reason,
      'handshake'
    );
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-peer', hs: 'hs-2', n: 'Renamed' }, 'hs-2')?.reason,
      'peer'
    );
    assert.equal(
      findExistingConnection(
        conns,
        { v: 1, sid: 's-new', hs: 'hs-3', n: 'Different Label', s: { em: ' AARAV@example.com ' } },
        'hs-3'
      )?.reason,
      'email'
    );
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-new', hs: 'hs-4', n: 'Aarav Sharma' }, 'hs-4'),
      null
    );
  });

  it('reports all matching content with nothing to merge', () => {
    const existing = makeConnection();
    const plan = planConnectionMerge(existing, {
      v: 1,
      sid: 's-peer',
      n: 'Aarav Sharma',
      h: 'AI founder',
      u: 'https://aarav.dev',
      s: { gh: 'aarav', x: 'aarav_x' },
      t: ['AI', 'Rust'],
    });
    assert.equal(plan.hasNew, false);
    assert.deepEqual(plan.newFields, []);
    assert.deepEqual(plan.patch, {});
    assert.ok(plan.matched.includes('Name'));
    assert.ok(plan.matched.includes('Role'));
    assert.ok(plan.matched.includes('Portfolio'));
    assert.ok(plan.matched.includes('Skills'));
    assert.ok(plan.matched.includes('GitHub'));
  });

  it('builds a merge patch for new details while preserving existing values', () => {
    const existing = makeConnection();
    const plan = planConnectionMerge(existing, {
      v: 1,
      sid: 's-peer',
      n: 'Aarav Sharma',
      h: 'AI systems founder',
      u: 'https://aarav.dev',
      s: { gh: 'aarav', li: 'aarav-sharma' },
      t: ['AI', 'Rust', 'ESP32'],
    });
    assert.equal(plan.hasNew, true);
    assert.equal(plan.patch.headline, 'AI systems founder');
    assert.equal(plan.patch.portfolioUrl, undefined);
    assert.deepEqual(plan.patch.socials, { github: 'aarav', x: 'aarav_x', linkedin: 'aarav-sharma' });
    assert.deepEqual(plan.patch.skills, ['AI', 'Rust', 'ESP32']);
    assert.ok(plan.newFields.some((f) => f.label === 'Role'));
    assert.ok(plan.newFields.some((f) => f.label === 'LinkedIn'));
    assert.ok(plan.newFields.some((f) => f.label === 'Skills' && f.value === 'ESP32'));
    assert.ok(plan.matched.includes('Name'));
  });
});

describe('parseIcsEvent', () => {
  it('parses RFC 5545 UTC VEVENT with folded lines, escaped text, URL, and categories', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:conf-2026@example.org',
      'SUMMARY:AI Builders\\, Summit 2026',
      'DESCRIPTION:Line one\\nJoin us for demos',
      '  and lightning talks.',
      'LOCATION:Hall A\\, Bengaluru',
      'URL:https://aibuilders.example.org/summit',
      'ORGANIZER;CN="Builders Guild":mailto:hi@example.org',
      'CATEGORIES:AI,Agents,Hardware',
      'DTSTART:20261228T043000Z',
      'DTEND:20261228T083000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const ev = parseIcsEvent(ics);
    assert.ok(ev);
    assert.equal(ev.title, 'AI Builders, Summit 2026');
    assert.equal(ev.description, 'Line one\nJoin us for demos and lightning talks.');
    assert.equal(ev.venue, 'Hall A, Bengaluru');
    assert.equal(ev.eventUrl, 'https://aibuilders.example.org/summit');
    assert.equal(ev.host, 'Builders Guild');
    assert.deepEqual(ev.tags, ['AI', 'Agents', 'Hardware']);
    assert.equal(ev.startAt, Date.UTC(2026, 11, 28, 4, 30, 0));
    assert.equal(ev.endAt, Date.UTC(2026, 11, 28, 8, 30, 0));
    assert.equal(ev.uid, 'conf-2026@example.org');
  });

  it('handles all-day DATE, DURATION, and URL extraction from DESCRIPTION', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Open Source Day',
      'DESCRIPTION:Details at https://osday.example.com/info',
      'DTSTART;VALUE=DATE:20261228',
      'DURATION:P1D',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const ev = parseIcsEvent(ics);
    assert.ok(ev);
    assert.equal(ev.eventUrl, 'https://osday.example.com/info');
    assert.equal(ev.endAt - ev.startAt, 24 * 3600_000);
  });

  it('sanitizes unsafe URLs and rejects invalid .ics content', () => {
    const badUrl = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Unsafe',
      'URL:javascript:alert(1)',
      'DTSTART:20261228T100000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const ev = parseIcsEvent(badUrl);
    assert.ok(ev);
    assert.equal(ev.eventUrl, undefined);
    assert.equal(parseIcsEvent('not an ics file'), null);
  });

  it('converts TZID timestamps accurately and subtracts exclusive all-day DTEND', () => {
    const tzIcs = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:IST Meetup',
      'DTSTART;TZID=Asia/Kolkata:20261228T183000',
      'DTEND;TZID=Asia/Kolkata:20261228T203000',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const tzEv = parseIcsEvent(tzIcs);
    assert.ok(tzEv);
    assert.equal(tzEv.startAt, Date.UTC(2026, 11, 28, 13, 0, 0));
    assert.equal(tzEv.endAt, Date.UTC(2026, 11, 28, 15, 0, 0));

    const multiDay = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Two Day Conf',
      'DTSTART;VALUE=DATE:20261228',
      'DTEND;VALUE=DATE:20261230',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const mdEv = parseIcsEvent(multiDay);
    assert.ok(mdEv);
    const expectedStart = new Date(2026, 11, 28, 0, 0, 0, 0).getTime();
    const expectedEnd = new Date(2026, 11, 30, 0, 0, 0, 0).getTime() - 1000;
    assert.equal(mdEv.startAt, expectedStart);
    assert.equal(mdEv.endAt, expectedEnd);
  });
});

describe('meeting history helpers', () => {
  it('checks membership across primary event and repeat meetings', () => {
    const conn = {
      eventId: 'evt-1',
      meetings: [
        { eventId: 'evt-1', eventTitle: 'First', shareMode: 'qr' as const, metAt: 100 },
        { eventId: 'evt-2', eventTitle: 'Second', shareMode: 'nfc' as const, metAt: 200 },
      ],
    };
    assert.equal(connectionBelongsToEvent(conn, 'evt-1'), true);
    assert.equal(connectionBelongsToEvent(conn, 'evt-2'), true);
    assert.equal(connectionBelongsToEvent(conn, 'evt-3'), false);
  });

  it('rewrites and deduplicates meetings when merging or deleting events', () => {
    const meetings = [
      { eventId: 'evt-old', eventTitle: 'Old Conf', shareMode: 'qr' as const, metAt: 100 },
      { eventId: 'evt-target', eventTitle: 'Main Conf', shareMode: 'nfc' as const, metAt: 200 },
      { eventId: 'evt-other', eventTitle: 'Other', shareMode: 'qr' as const, metAt: 300 },
    ];
    const merged = rewriteConnectionMeetings(meetings, 'evt-old', 'evt-target', 'Main Conf');
    assert.ok(merged);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].eventId, 'evt-target');
    assert.equal(merged[0].metAt, 100);
    assert.equal(merged[1].eventId, 'evt-other');
  });
});

describe('event wrap generation helpers', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const makeEvent = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: 'Wrapped Test',
    venue: 'Hall',
    startAt: now - 3600_000,
    endAt: now + 3600_000,
    status: 'live' as const,
    isActivePass: false,
    notifyOnStart: false,
    ...extra,
  });
  const makeConnection = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    eventId: 'evt-1',
    eventTitle: 'Wrapped Test',
    handshakeStatus: 'mutual' as const,
    name: id,
    headline: '',
    socials: {},
    skills: [] as string[],
    note: '',
    shareMode: 'qr' as const,
    followedUp: false,
    createdAt: now,
    ...extra,
  });

  it('summarizes only mutual connections that belong to the event', () => {
    const summary = computeEventWrapSummary(
      [
        makeConnection('c1', { skills: ['AI', 'Rust'], followedUp: true }),
        makeConnection('c2', {
          eventId: 'direct',
          meetings: [
            { eventId: 'evt-1', eventTitle: 'Wrapped Test', shareMode: 'qr', metAt: now },
          ],
          skills: ['AI', 'Hardware'],
        }),
        makeConnection('c3', { handshakeStatus: 'pending_mine', skills: ['Design'] }),
        makeConnection('c4', { eventId: 'evt-other', skills: ['AI'] }),
      ],
      'evt-1',
      now
    );
    assert.equal(summary.generatedAt, now);
    assert.equal(summary.peopleMet, 2);
    assert.equal(summary.followedUp, 1);
    assert.deepEqual(summary.topSkills, ['AI', 'Hardware', 'Rust']);
  });

  it('counts skills case-insensitively while keeping the first-seen casing', () => {
    const summary = computeEventWrapSummary(
      [
        makeConnection('c1', { skills: ['AI', 'Rust'] }),
        makeConnection('c2', { skills: ['ai', 'Design'] }),
      ],
      'evt-1',
      now
    );
    assert.equal(summary.topSkills[0], 'AI');
  });

  it('builds a wrap notification mentioning people and top skill', () => {
    assert.equal(
      buildEventWrapNotificationBody({ peopleMet: 0, topSkills: [] }),
      "Your event ended and your Wrapped is ready. Open it from the event's ⋯ menu."
    );
    assert.equal(
      buildEventWrapNotificationBody({ peopleMet: 1, topSkills: ['AI'] }),
      "You met 1 builder · top skill: AI. Open Wrapped from the event's ⋯ menu."
    );
    assert.equal(
      buildEventWrapNotificationBody({ peopleMet: 3, topSkills: ['AI', 'Rust'] }),
      "You met 3 builders · top skill: AI. Open Wrapped from the event's ⋯ menu."
    );
  });

  it('detects ended events from status or end time', () => {
    assert.equal(isEventEnded(makeEvent('a', { endAt: now - 1 }), now), true);
    assert.equal(isEventEnded(makeEvent('b', { status: 'past' }), now), true);
    assert.equal(isEventEnded(makeEvent('c', { endAt: now + 1 }), now), false);
  });

  it('finds the next lifecycle boundary across event ends and starts', () => {
    const events = [
      makeEvent('past', { status: 'past', startAt: now - 7200_000, endAt: now - 3600_000 }),
      makeEvent('ending', { endAt: now + 5_000 }),
      makeEvent('live', { endAt: now + 60_000 }),
      makeEvent('upcoming', {
        status: 'upcoming',
        startAt: now + 1_000,
        endAt: now + 120_000,
        notifyOnStart: true,
      }),
    ];
    assert.equal(getNextLifecycleBoundary(events, now), now + 1_000);
    assert.equal(
      getNextLifecycleBoundary(events.map((ev) => ({ ...ev, notifyOnStart: false })), now),
      now + 5_000
    );
    assert.equal(getNextLifecycleBoundary([events[0]], now), null);
  });
});

describe('themePalette color math', () => {
  const fillPixels = (r: number, g: number, b: number, a = 255, count = 16) => {
    const arr = new Uint8ClampedArray(count * 4);
    for (let i = 0; i < count; i += 1) {
      arr[i * 4] = r;
      arr[i * 4 + 1] = g;
      arr[i * 4 + 2] = b;
      arr[i * 4 + 3] = a;
    }
    return arr;
  };
  const parseRgb = (css: string) => {
    const m = css.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
    assert.ok(m, `Expected rgb(...) string, got ${css}`);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  };

  it('round-trips RGB/HSL and returns null for fully transparent images', () => {
    const hsl = rgbToHsl(29, 78, 216);
    const back = hslToRgb(hsl.h, hsl.s, hsl.l);
    assert.ok(Math.abs(back.r - 29) <= 2);
    assert.ok(Math.abs(back.g - 78) <= 2);
    assert.ok(Math.abs(back.b - 216) <= 2);
    assert.equal(buildPaletteFromImage(fillPixels(0, 0, 0, 0)), null);
  });

  it('derives dark/light palettes with readable >= 4.5:1 accent contrast', () => {
    const dark = buildPaletteFromImage(fillPixels(18, 42, 60));
    assert.ok(dark);
    assert.equal(dark.isDark, true);
    assert.ok(contrastRatio(parseRgb(dark.cardAccent), parseRgb(dark.appBg)) >= 4.5);

    const light = buildPaletteFromImage(fillPixels(245, 228, 198));
    assert.ok(light);
    assert.equal(light.isDark, false);
    assert.ok(contrastRatio(parseRgb(light.cardAccent), parseRgb(light.appBg)) >= 4.5);

    const gray = buildPaletteFromImage(fillPixels(220, 220, 220));
    assert.ok(gray);
    assert.equal(gray.isDark, false);
    assert.ok(contrastRatio(parseRgb(gray.cardAccent), parseRgb(gray.appBg)) >= 4.5);
  });
});

describe('offlineCache helpers', () => {
  it('lists valid optional background URLs', () => {
    assert.ok(OPTIONAL_OFFLINE_ASSETS.length >= 6);
    assert.ok(OPTIONAL_OFFLINE_ASSETS.every((u) => u.startsWith('/backgrounds/') && u.endsWith('.webp')));
  });
});

describe('graphLayout helpers', () => {
  it('moves event core together with connected person leaves without pulling other events', () => {
    const nodes = new Map([
      ['ev:a', { id: 'ev:a', kind: 'event' as const }],
      ['ev:b', { id: 'ev:b', kind: 'event' as const }],
      ['p:1', { id: 'p:1', kind: 'person' as const }],
      ['p:2', { id: 'p:2', kind: 'person' as const }],
      ['p:3', { id: 'p:3', kind: 'person' as const }],
    ]);
    const edges = [
      { sourceId: 'ev:a', targetId: 'p:1', kind: 'event' as const },
      { sourceId: 'ev:a', targetId: 'p:2', kind: 'event' as const },
      { sourceId: 'ev:b', targetId: 'p:3', kind: 'event' as const },
    ];

    assert.deepEqual(
      getMovableClusterIds('ev:a', nodes, edges, true).sort(),
      ['ev:a', 'p:1', 'p:2']
    );
    assert.deepEqual(getMovableClusterIds('ev:a', nodes, edges, false), ['ev:a']);
    assert.deepEqual(getMovableClusterIds('p:1', nodes, edges, true), ['p:1']);
  });

  it('prevents collisions while keeping pinned dragged clusters fixed and avoiding NaN at zero distance', () => {
    const nodes = [
      { id: 'ev:a', kind: 'event' as const, degree: 2, x: 0, y: 0 },
      { id: 'p:1', kind: 'person' as const, degree: 1, x: 10, y: 0 },
      { id: 'p:2', kind: 'person' as const, degree: 1, x: 0, y: 0 },
    ];
    const resolved = resolveNodeCollisions(nodes, new Set(['ev:a']), 16, 4);
    assert.deepEqual(resolved['ev:a'], { x: 0, y: 0 });
    for (const pos of Object.values(resolved)) {
      assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y));
    }

    const rEv = getNodeCollisionRadius(nodes[0]) + 2;
    const rP = getNodeCollisionRadius(nodes[1]) + 2;
    assert.ok(
      Math.hypot(resolved['p:1'].x - resolved['ev:a'].x, resolved['p:1'].y - resolved['ev:a'].y) >=
        rEv + rP - 0.5
    );
    assert.ok(
      Math.hypot(resolved['p:2'].x - resolved['ev:a'].x, resolved['p:2'].y - resolved['ev:a'].y) >=
        rEv + rP - 0.5
    );
    assert.ok(
      Math.hypot(resolved['p:1'].x - resolved['p:2'].x, resolved['p:1'].y - resolved['p:2'].y) >=
        rP + rP - 0.5
    );
  });

  it('preserves relative spacing of two pinned nodes inside a dragged cluster', () => {
    const nodes = [
      { id: 'ev:a', kind: 'event' as const, degree: 1, x: 100, y: 100 },
      { id: 'p:1', kind: 'person' as const, degree: 1, x: 112, y: 100 },
      { id: 'p:2', kind: 'person' as const, degree: 1, x: 105, y: 100 },
    ];
    const resolved = resolveNodeCollisions(nodes, new Set(['ev:a', 'p:1']), 12, 4);
    assert.deepEqual(resolved['ev:a'], { x: 100, y: 100 });
    assert.deepEqual(resolved['p:1'], { x: 112, y: 100 });
    assert.ok(
      Math.hypot(resolved['p:2'].x - resolved['ev:a'].x, resolved['p:2'].y - resolved['ev:a'].y) >=
        getNodeCollisionRadius(nodes[0]) + getNodeCollisionRadius(nodes[2]) + 3.5
    );
  });

  it('escapes collinear squeezes when an unpinned node is trapped between two pinned cluster nodes', () => {
    const nodes = [
      { id: 'ev:live', kind: 'event' as const, degree: 1, x: 120, y: 0 },
      { id: 'p:leaf', kind: 'person' as const, degree: 1, x: 200, y: 0 },
      { id: 'ev:past', kind: 'event' as const, degree: 1, x: 180, y: 0 },
    ];
    const resolved = resolveNodeCollisions(nodes, new Set(['ev:live', 'p:leaf']));
    assert.deepEqual(resolved['ev:live'], { x: 120, y: 0 });
    assert.deepEqual(resolved['p:leaf'], { x: 200, y: 0 });
    const distLive = Math.hypot(
      resolved['ev:past'].x - resolved['ev:live'].x,
      resolved['ev:past'].y - resolved['ev:live'].y
    );
    const distLeaf = Math.hypot(
      resolved['ev:past'].x - resolved['p:leaf'].x,
      resolved['ev:past'].y - resolved['p:leaf'].y
    );
    assert.ok(distLive >= getNodeCollisionRadius(nodes[0]) + getNodeCollisionRadius(nodes[2]) + 3.5);
    assert.ok(distLeaf >= getNodeCollisionRadius(nodes[1]) + getNodeCollisionRadius(nodes[2]) + 3.5);
  });

  it('sanitizes and merges saved positions without dropping filtered-out nodes', () => {
    const cleaned = sanitizeNodePositions({
      'ev:a': { x: 12.345, y: -6.789 },
      bad: { x: Number.NaN, y: 5 },
      worse: 'nope',
    });
    assert.deepEqual(cleaned, { 'ev:a': { x: 12.345, y: -6.789 } });

    const merged = mergeNodePositions(
      { 'ev:hidden': { x: 200, y: -100 }, 'ev:a': { x: 0, y: 0 } },
      { 'ev:a': { x: 12.3456, y: -6.7891 } }
    );
    assert.deepEqual(merged, {
      'ev:hidden': { x: 200, y: -100 },
      'ev:a': { x: 12.35, y: -6.79 },
    });
  });
});

describe('bg-sw.js background worker smoke test', () => {
  it('registers sync, periodicsync, and notificationclick and leaves wrappedAt unset for ended events', async () => {
    const listeners = new Map();
    const writtenEvents = [];
    const writtenNotifs = [];
    const osAlerts = [];

    const eventsStore = {
      getAll() {
        const r = { result: [{ id: 'ev-1', title: 'Summit', status: 'live', isActivePass: true, startAt: 1, endAt: 2 }], onsuccess: null, onerror: null };
        queueMicrotask(() => r.onsuccess && r.onsuccess());
        return r;
      },
      put(val) {
        writtenEvents.push(val);
      },
    };
    const notifsStore = {
      getAllKeys() {
        const r = { result: [], onsuccess: null, onerror: null };
        queueMicrotask(() => r.onsuccess && r.onsuccess());
        return r;
      },
      put(val) {
        writtenNotifs.push(val);
      },
    };

    const fakeDb = {
      objectStoreNames: { contains: (name) => name === 'events' || name === 'notifications' },
      transaction() {
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: (name) => (name === 'events' ? eventsStore : notifsStore),
        };
        setTimeout(() => tx.oncomplete && tx.oncomplete(), 10);
        return tx;
      },
      close() {},
    };

    const sandbox = {
      Date,
      Set,
      Map,
      Promise,
      Object,
      setTimeout,
      clearTimeout,
      Notification: { permission: 'granted' },
      indexedDB: {
        open() {
          const req = { result: fakeDb, onsuccess: null, onerror: null, onblocked: null };
          queueMicrotask(() => req.onsuccess && req.onsuccess());
          return req;
        },
      },
      self: {
        registration: {
          update: async () => {},
          waiting: null,
          installing: null,
          showNotification: async (title, opts) => {
            osAlerts.push({ title, opts });
          },
        },
        clients: {
          matchAll: async () => [],
          openWindow: async () => {},
        },
        addEventListener(type, fn) {
          listeners.set(type, fn);
        },
      },
    };

    const source = fs.readFileSync(new URL('../public/bg-sw.js', import.meta.url), 'utf8');
    vm.runInNewContext(source, sandbox, { filename: 'bg-sw.js' });

    assert.ok(listeners.has('sync'));
    assert.ok(listeners.has('periodicsync'));
    assert.ok(listeners.has('notificationclick'));

    let pending;
    listeners.get('sync')({
      tag: 'connect-check-updates',
      waitUntil: (p) => {
        pending = p;
      },
    });
    await pending;

    assert.equal(writtenEvents.length, 1);
    assert.equal(writtenEvents[0].status, 'past');
    assert.equal(writtenEvents[0].isActivePass, false);
    assert.equal(writtenEvents[0].wrappedAt, undefined);
    assert.equal(writtenNotifs.length, 1);
    assert.equal(writtenNotifs[0].id, 'notif-wrap-ev-1');
    assert.equal(osAlerts.length, 1);
  });
});
