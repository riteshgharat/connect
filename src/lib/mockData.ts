import {
  db,
  DIRECT_EVENT_ID,
  DIRECT_EVENT_TITLE,
  syncEventLifecycles,
  type AppNotification,
  type ConnectEvent,
  type Connection,
  type UserProfile,
} from '../db/database';
import { buildCanonicalEventKey, computeEventHash } from './eventMatch';
import { importIcsIntoDb } from './eventActions';
import type { DropPayload } from './validation';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/**
 * Generates a realistic RFC 5545 `.ics` invite for testing both in-app import
 * and real file picker / Android Share Target flows.
 */
export function buildSampleIcsContent(offsetHours = 24): string {
  const start = new Date(Date.now() + offsetHours * HOUR);
  const end = new Date(start.getTime() + 3 * HOUR);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Connect Demo//Event Invite//EN',
    'BEGIN:VEVENT',
    `UID:demo-ics-${Math.floor(start.getTime() / 60_000)}@connect.local`,
    'SUMMARY:Local-First Builders Night',
    'DESCRIPTION:Hands-on demos covering IndexedDB\\, CRDTs\\, offline PWAs\\, and peer-to-peer apps.',
    'LOCATION:Studio 42\\, Indiranagar',
    'URL:https://buildersnight.example.org/2026',
    'ORGANIZER;CN="Connect Demo Host":mailto:host@example.org',
    'CATEGORIES:Local-First,PWA,Web',
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export const DEMO_PROFILES: UserProfile[] = [
  {
    id: 'me',
    name: 'Ritesh Gharat',
    headline: 'Builder · Offline-first PWAs & AI tools',
    bio: 'Building Connect for frictionless peer-to-peer event networking.',
    portfolioUrl: 'https://riteshgharat.me',
    socials: {
      github: 'riteshgharat',
      x: 'ritesh_dev',
      linkedin: 'ritesh-gharat',
    },
    interests: ['AI', 'PWA', 'Local-First', 'Hardware', 'Design'],
    updatedAt: 0,
  },
  {
    id: 'me',
    name: 'Aarav Sharma',
    headline: 'Founding Engineer · Local-First AI',
    bio: 'Shipping fast offline-first developer tools and agent workflows.',
    portfolioUrl: 'https://aarav.dev',
    socials: {
      github: 'aaravsharma',
      x: 'aarav_ai',
      linkedin: 'aarav-sharma',
    },
    interests: ['AI', 'Agents', 'Rust', 'Sync', 'CLI'],
    updatedAt: 0,
  },
  {
    id: 'me',
    name: 'Maya Verma',
    headline: 'Product Designer · Design Systems',
    bio: 'Crafting tactile mobile interfaces, motion tokens, and glass systems.',
    portfolioUrl: 'https://maya.design',
    socials: {
      github: 'mayaverma',
      x: 'maya_ui',
      linkedin: 'maya-verma',
    },
    interests: ['Design', 'Figma', 'AI', 'Motion', 'Web'],
    updatedAt: 0,
  },
  {
    id: 'me',
    name: 'Kabir Nair',
    headline: 'Embedded Systems · Hardware & WebNFC',
    bio: 'Prototyping ESP32 badges, NFC passes, and connected hardware.',
    portfolioUrl: 'https://kabir.io',
    socials: {
      github: 'kabirnair',
      x: 'kabir_hw',
      linkedin: 'kabir-nair',
    },
    interests: ['Hardware', 'ESP32', 'NFC', 'PCB', 'Robotics'],
    updatedAt: 0,
  },
];

/**
 * Switches this device's active profile to a preset demo identity for real
 * two-device QR/NFC testing without erasing existing events or connections.
 */
export async function applyDemoProfile(name: string): Promise<UserProfile | null> {
  const chosen = DEMO_PROFILES.find((p) => p.name === name);
  if (!chosen) return null;
  const next: UserProfile = {
    ...chosen,
    socials: { ...chosen.socials },
    interests: [...chosen.interests],
    updatedAt: Date.now(),
  };
  await db.profile.put(next);
  return next;
}

/**
 * Matches `?profile=ritesh|aarav|maya|kabir` (or full name) for instant
 * two-device testing by opening a different URL on each phone.
 */
export async function applyDemoProfileBySlug(slug: string): Promise<UserProfile | null> {
  const q = slug.trim().toLowerCase();
  if (!q) return null;
  const match = DEMO_PROFILES.find(
    (p) => p.name.toLowerCase() === q || p.name.toLowerCase().startsWith(q)
  );
  return match ? applyDemoProfile(match.name) : null;
}

export async function seedMockTestData(profileName?: string): Promise<void> {
  const now = Date.now();
  const baseProfile =
    DEMO_PROFILES.find((p) => p.name === profileName) ?? DEMO_PROFILES[0];
  const profile: UserProfile = {
    ...baseProfile,
    socials: { ...baseProfile.socials },
    interests: [...baseProfile.interests],
    updatedAt: now,
  };

  const liveStart = now - 2 * HOUR;
  const liveEnd = now + 4 * HOUR;
  const liveUrl = 'https://aibuilders.example.org/summit-2026';
  const liveHash = computeEventHash('AI Builders Summit 2026', liveStart, liveUrl);

  const upcomingStart = now + 2 * DAY;
  const upcomingEnd = upcomingStart + 6 * HOUR;
  const upcomingUrl = 'https://hackday.example.org/winter';

  const pastStart = now - 4 * DAY;
  const pastEnd = pastStart + 5 * HOUR;
  const pastUrl = 'https://indieconf.example.org/2026';

  const dupStart = now - 1 * HOUR;
  const dupEnd = now + 3 * HOUR;

  const events: ConnectEvent[] = [
    {
      id: 'evt-mock-live',
      title: 'AI Builders Summit 2026',
      description: 'Keynotes, live agent demos, and hallway networking with builders.',
      venue: 'Main Auditorium, Bengaluru',
      eventUrl: liveUrl,
      host: 'Builders Guild',
      tags: ['AI', 'Agents', 'Hackathon'],
      canonicalKey: buildCanonicalEventKey('AI Builders Summit 2026', liveStart, liveUrl),
      eventHash: liveHash,
      externalIds: [],
      startAt: liveStart,
      endAt: liveEnd,
      status: 'live',
      isActivePass: true,
      notifyOnStart: true,
    },
    {
      id: 'evt-mock-dup',
      title: 'AI Bilders Summet',
      description: 'Near-duplicate title created with typos to test the Merge banner.',
      venue: 'TBD',
      tags: ['AI', 'Networking'],
      canonicalKey: buildCanonicalEventKey('AI Bilders Summet', dupStart),
      eventHash: computeEventHash('AI Bilders Summet', dupStart),
      externalIds: [],
      startAt: dupStart,
      endAt: dupEnd,
      status: 'live',
      isActivePass: false,
      notifyOnStart: false,
    },
    {
      id: 'evt-mock-upcoming',
      title: 'Winter Hardware Hackday',
      description: 'ESP32, WebNFC, robotics, and rapid prototyping.',
      venue: 'Maker Lab, Koramangala',
      eventUrl: upcomingUrl,
      host: 'Hardware Collective',
      tags: ['Hardware', 'ESP32', 'NFC'],
      cardOverride: {
        headline: 'Hardware & WebNFC Tinkerer',
        interests: ['ESP32', 'NFC', 'Hardware', 'PCB'],
      },
      canonicalKey: buildCanonicalEventKey('Winter Hardware Hackday', upcomingStart, upcomingUrl),
      eventHash: computeEventHash('Winter Hardware Hackday', upcomingStart, upcomingUrl),
      externalIds: [],
      startAt: upcomingStart,
      endAt: upcomingEnd,
      status: 'upcoming',
      isActivePass: false,
      notifyOnStart: true,
    },
    {
      id: 'evt-mock-past',
      title: 'Indie Conf 2026',
      description: 'Independent software makers sharing real launches and lessons.',
      venue: 'Town Hall Studio',
      eventUrl: pastUrl,
      host: 'Indie Makers',
      tags: ['Indie', 'Design', 'SaaS'],
      canonicalKey: buildCanonicalEventKey('Indie Conf 2026', pastStart, pastUrl),
      eventHash: computeEventHash('Indie Conf 2026', pastStart, pastUrl),
      externalIds: [],
      startAt: pastStart,
      endAt: pastEnd,
      status: 'past',
      isActivePass: false,
      notifyOnStart: false,
      wrappedAt: now - 3 * DAY,
    },
  ];

  const connections: Connection[] = [
    {
      id: 'conn-mock-aarav',
      eventId: 'evt-mock-live',
      eventTitle: 'AI Builders Summit 2026',
      meetings: [
        {
          eventId: 'evt-mock-past',
          eventTitle: 'Indie Conf 2026',
          note: 'First met at Indie Conf lighting talks',
          shareMode: 'qr',
          metAt: pastStart + HOUR,
        },
        {
          eventId: 'evt-mock-live',
          eventTitle: 'AI Builders Summit 2026',
          note: 'Reconnected by the demo booths!',
          shareMode: 'nfc',
          metAt: liveStart + HOUR,
        },
      ],
      peerSid: 's-peer-aarav',
      handshakeId: 'hs-mock-aarav',
      handshakeStatus: 'mutual',
      direction: 'both',
      name: 'Aarav Sharma',
      headline: 'Founding Engineer · Local-First AI',
      portfolioUrl: 'https://aarav.dev',
      socials: { github: 'aaravsharma', x: 'aarav_ai' },
      skills: ['AI', 'Agents', 'Rust'],
      note: 'Interested in collaborating on offline agent sync.',
      shareMode: 'qr',
      followedUp: true,
      createdAt: liveStart + HOUR,
      unlockedAt: liveStart + HOUR,
    },
    {
      id: 'conn-mock-maya',
      eventId: 'evt-mock-live',
      eventTitle: 'AI Builders Summit 2026',
      meetings: [
        {
          eventId: 'evt-mock-live',
          eventTitle: 'AI Builders Summit 2026',
          note: 'Discussed liquid glass motion tokens',
          shareMode: 'qr',
          metAt: liveStart + 90 * 60_000,
        },
      ],
      peerSid: 's-peer-maya',
      handshakeId: 'hs-mock-maya',
      handshakeStatus: 'mutual',
      direction: 'both',
      name: 'Maya Verma',
      headline: 'Product Designer · Design Systems',
      portfolioUrl: 'https://maya.design',
      socials: { x: 'maya_ui', linkedin: 'maya-verma' },
      skills: ['ai', 'Design', 'Figma'], // lowercase 'ai' tests case-insensitive top skill counting!
      note: 'Follow up with Figma prototype link.',
      shareMode: 'qr',
      followedUp: false,
      createdAt: liveStart + 90 * 60_000,
      unlockedAt: liveStart + 90 * 60_000,
    },
    {
      id: 'conn-mock-pending',
      eventId: 'evt-mock-live',
      eventTitle: 'AI Builders Summit 2026',
      meetings: [
        {
          eventId: 'evt-mock-live',
          eventTitle: 'AI Builders Summit 2026',
          shareMode: 'qr',
          metAt: now - 15 * 60_000,
        },
      ],
      peerSid: 's-peer-kabir',
      handshakeId: 'hs-mock-pending',
      handshakeStatus: 'pending_mine',
      direction: 'received',
      name: 'Kabir Nair',
      headline: 'Embedded Systems Engineer',
      portfolioUrl: 'https://kabir.io',
      socials: { github: 'kabirnair' },
      skills: ['Hardware', 'ESP32'],
      note: '',
      shareMode: 'qr',
      followedUp: false,
      createdAt: now - 15 * 60_000,
    },
    {
      id: 'conn-mock-past',
      eventId: 'evt-mock-past',
      eventTitle: 'Indie Conf 2026',
      meetings: [
        {
          eventId: 'evt-mock-past',
          eventTitle: 'Indie Conf 2026',
          note: 'Loved her talk on shipping PWAs fast',
          shareMode: 'qr',
          metAt: pastStart + 2 * HOUR,
        },
      ],
      peerSid: 's-peer-zoya',
      handshakeId: 'hs-mock-zoya',
      handshakeStatus: 'mutual',
      direction: 'both',
      name: 'Zoya Khan',
      headline: 'Indie Maker · Mobile PWAs',
      portfolioUrl: 'https://zoya.app',
      socials: { x: 'zoyabuilds', github: 'zoyakhan' },
      skills: ['PWA', 'Design', 'AI'],
      note: 'Ask about Android WebAPK testing checklist.',
      shareMode: 'qr',
      followedUp: true,
      createdAt: pastStart + 2 * HOUR,
      unlockedAt: pastStart + 2 * HOUR,
    },
    {
      id: 'conn-mock-direct-1',
      eventId: DIRECT_EVENT_ID,
      eventTitle: DIRECT_EVENT_TITLE,
      meetings: [
        {
          eventId: DIRECT_EVENT_ID,
          eventTitle: DIRECT_EVENT_TITLE,
          note: 'Met at coffee shop outside venue',
          shareMode: 'qr',
          metAt: now - 3 * HOUR,
        },
      ],
      peerSid: 's-peer-dev',
      handshakeId: 'hs-mock-dev',
      handshakeStatus: 'mutual',
      direction: 'both',
      name: 'Dev Patel',
      headline: 'Full-Stack Developer',
      portfolioUrl: 'https://devpatel.co',
      socials: { github: 'devpatel', linkedin: 'dev-patel' },
      skills: ['TypeScript', 'Rust'],
      note: 'No event selected — test Move / Move all into an event.',
      shareMode: 'qr',
      followedUp: false,
      createdAt: now - 3 * HOUR,
      unlockedAt: now - 3 * HOUR,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-wrap-evt-mock-past',
      type: 'wrapped_ready',
      title: 'Indie Conf 2026 Wrapped Ready',
      body: "You met 2 builders · top skill: AI. Open Wrapped from the event's ⋯ menu.",
      eventId: 'evt-mock-past',
      read: false,
      createdAt: now - 3 * DAY,
    },
    {
      id: 'notif-start-evt-mock-live',
      type: 'event_start',
      title: 'AI Builders Summit 2026 is Live Now',
      body: 'Your Connect Card is ready for QR & NFC sharing.',
      eventId: 'evt-mock-live',
      read: false,
      createdAt: liveStart,
    },
    {
      id: 'notif-mock-drop',
      type: 'radar_drop',
      title: 'Connected with Aarav Sharma',
      body: 'Mutual card unlocked for AI Builders Summit 2026.',
      eventId: 'evt-mock-live',
      read: true,
      createdAt: liveStart + HOUR,
    },
  ];

  await db.transaction(
    'rw',
    db.profile,
    db.events,
    db.connections,
    db.notifications,
    async () => {
      await Promise.all([
        db.profile.clear(),
        db.events.clear(),
        db.connections.clear(),
        db.notifications.clear(),
      ]);
      await db.profile.put(profile);
      await db.events.bulkPut(events);
      await db.connections.bulkPut(connections);
      await db.notifications.bulkPut(notifications);
    }
  );
}

export async function clearAllMockData(): Promise<void> {
  await db.transaction(
    'rw',
    db.profile,
    db.events,
    db.connections,
    db.notifications,
    db.appState,
    async () => {
      await Promise.all([
        db.profile.clear(),
        db.events.clear(),
        db.connections.clear(),
        db.notifications.clear(),
        db.appState.clear(),
      ]);
    }
  );
}

/**
 * Ends the currently active live event right now and triggers `syncEventLifecycles()`
 * so you can verify Past transition, Wrapped generation, and active-card rollover live.
 */
export async function simulateActiveEventEndingNow(): Promise<string | null> {
  const events = await db.events.toArray();
  const active = events.find((e) => e.isActivePass) ?? events.find((e) => e.status === 'live');
  if (!active) return null;
  await db.events.update(active.id, {
    startAt: Math.min(active.startAt, Date.now() - 2 * HOUR),
    endAt: Date.now() - 1000,
    wrappedAt: undefined,
  });
  await syncEventLifecycles();
  return active.title;
}

export async function simulateSampleIcsImport(): Promise<ConnectEvent | null> {
  return importIcsIntoDb(buildSampleIcsContent(12));
}

export function createMockDropPayload(
  scenario:
    | 'same-hash'
    | 'fuzzy-typo'
    | 'uncreated-event'
    | 'direct'
    | 'repeat-meeting'
    | 'name-collision'
    | 'merge-new-details',
  activeEvent?: ConnectEvent
): DropPayload {
  const hs = `hs-demo-${Date.now().toString(36)}`;
  const activeHash =
    activeEvent?.eventHash ||
    (activeEvent
      ? computeEventHash(activeEvent.title, activeEvent.startAt, activeEvent.eventUrl)
      : 'e-demo000000');

  switch (scenario) {
    case 'same-hash':
      return {
        v: 1,
        sid: `s-demo-hash-${Date.now()}`,
        hs,
        n: 'Priya Menon',
        h: 'Staff Engineer · Distributed Systems',
        u: 'https://priya.dev',
        s: { gh: 'priyamenon', x: 'priya_sys' },
        t: ['AI', 'Systems', 'Rust'],
        e: {
          id: activeHash,
          title: activeEvent?.title ?? 'AI Builders Summit 2026',
        },
      };
    case 'fuzzy-typo':
      return {
        v: 1,
        sid: `s-demo-fuzzy-${Date.now()}`,
        hs,
        n: 'Rohan Joshi',
        h: 'Applied AI Engineer',
        u: 'https://rohan.codes',
        s: { gh: 'rohanjoshi' },
        t: ['AI', 'Agents'],
        e: {
          id: 'e-typo999999',
          title: 'AI Bilders Summet',
        },
      };
    case 'uncreated-event':
      return {
        v: 1,
        sid: `s-demo-new-${Date.now()}`,
        hs,
        n: 'Sneha Rao',
        h: 'Design Engineer',
        u: 'https://sneha.design',
        s: { x: 'sneharao', li: 'sneha-rao' },
        t: ['Design', 'Motion', 'CSS'],
        e: {
          id: computeEventHash('Design Systems Conf 2026', Date.now()),
          title: 'Design Systems Conf 2026',
        },
      };
    case 'direct':
      return {
        v: 1,
        sid: `s-demo-direct-${Date.now()}`,
        hs,
        n: 'Vikram Iyer',
        h: 'Independent Consultant',
        u: 'https://vikram.io',
        s: { li: 'vikram-iyer' },
        t: ['Strategy', 'Product'],
      };
    case 'repeat-meeting':
      return {
        v: 1,
        sid: 's-peer-aarav',
        hs,
        n: 'Aarav Sharma',
        h: 'Founding Engineer · Local-First AI',
        u: 'https://aarav.dev',
        s: { gh: 'aaravsharma', x: 'aarav_ai' },
        t: ['AI', 'Agents', 'Rust'],
        e: {
          id: computeEventHash('Winter Hardware Hackday', Date.now() + 2 * DAY, 'https://hackday.example.org/winter'),
          title: 'Winter Hardware Hackday',
        },
      };
    case 'name-collision':
      return {
        v: 1,
        sid: `s-demo-other-aarav-${Date.now()}`,
        hs,
        n: 'Aarav Sharma',
        h: 'Robotics Researcher (DIFFERENT person!)',
        u: 'https://aarav-robotics.example.com',
        s: { gh: 'aarav-robotics' },
        t: ['Robotics', 'ROS2'],
        e: {
          id: activeHash,
          title: activeEvent?.title ?? 'AI Builders Summit 2026',
        },
      };
    case 'merge-new-details':
      return {
        v: 1,
        sid: 's-peer-maya',
        hs,
        n: 'Maya Verma',
        h: 'Lead Product Designer · Design Systems',
        u: 'https://maya.design',
        s: { x: 'maya_ui', li: 'maya-verma', gh: 'mayaverma' },
        t: ['Design', 'Figma', 'Tokens', 'WebGL'],
        e: {
          id: activeHash,
          title: activeEvent?.title ?? 'AI Builders Summit 2026',
        },
      };
  }
}
