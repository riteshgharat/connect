import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  connectionToVCard,
  decodeDropInput,
  encodeDropPayload,
  formatSocialUrl,
  maskName,
  parseBackupJson,
  profileToVCard,
  sanitizeExternalUrl,
} from '../src/lib/validation.ts';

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
