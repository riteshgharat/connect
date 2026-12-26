import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
  computeMergedEventFields,
  eventDateBucket,
  eventTitleSimilarity,
  findDuplicateEventPairs,
  findMatchingEvent,
  normalizeEventTitle,
} from '../src/lib/eventMatch.ts';
import { mergeUniqueTags } from '../src/lib/useTagChips.ts';
import {
  findExistingConnection,
  planConnectionMerge,
} from '../src/lib/connectionMerge.ts';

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
    assert.equal(result.events?.[0].lumaUrl, undefined);
    assert.equal(result.events?.[0].cardOverride?.portfolioUrl, 'https://example.com/demo');
    assert.equal(result.connections?.[0].portfolioUrl, undefined);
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
      findMatchingEvent(local, { id: 'evt-new', title: 'claude code meetup' })?.reason,
      'canonical'
    );
    const fuzzy = findMatchingEvent(local, { id: 'evt-typo', title: 'Cloud Code Email' });
    assert.equal(fuzzy?.reason, 'fuzzy');
    assert.equal(fuzzy?.event.id, 'evt-a');
    assert.equal(findMatchingEvent(local, { id: 'evt-x', title: 'Web3 Founders Brunch' }), null);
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

  it('finds an existing person by handshake, peer id, or name', () => {
    const conns = [makeConnection()];
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-other', hs: 'hs-1', n: 'Someone' }, 'hs-1')?.reason,
      'handshake'
    );
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-peer', hs: 'hs-2', n: 'Renamed' }, 'hs-2')?.reason,
      'peer'
    );
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-new', hs: 'hs-3', n: '  aarav   SHARMA ' }, 'hs-3')?.reason,
      'name'
    );
    assert.equal(
      findExistingConnection(conns, { v: 1, sid: 's-new', hs: 'hs-4', n: 'Different Person' }, 'hs-4'),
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
