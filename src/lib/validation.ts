import { z } from 'zod';
import LZString from 'lz-string';
import type { ConnectEvent, Connection, SocialLinks, UserProfile } from '../db/database';
import { computeEventHash } from './eventMatch.ts';

export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const withProto = /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Returns the public base URL used inside QR/NFC links.
 * Uses VITE_PUBLIC_URL when set at deploy time; otherwise derives dynamically
 * from the current hosted origin + pathname (supports subpaths & custom domains).
 */
export function getShareBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_URL
      ? String(import.meta.env.VITE_PUBLIC_URL).trim()
      : '';
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const cleanPath = window.location.pathname.replace(/\/index\.html$/i, '').replace(/\/+$/, '');
    return `${window.location.origin}${cleanPath}`;
  }
  return '';
}

export function buildDropUrl(token: string): string {
  const base = getShareBaseUrl();
  return `${base}/#drop=${token}`;
}

export const DropPayloadSchema = z.object({
  v: z.literal(1),
  sid: z.string().min(1).max(64),
  hs: z.string().max(64).optional(),
  ack: z.boolean().optional(),
  n: z.string().min(1).max(80),
  h: z.string().max(120).default(''),
  u: z.string().max(200).optional(),
  s: z
    .object({
      gh: z.string().max(60).optional(),
      x: z.string().max(60).optional(),
      li: z.string().max(120).optional(),
      em: z.string().max(120).optional(),
      wa: z.string().max(40).optional(),
    })
    .optional(),
  t: z.array(z.string().max(32)).max(10).default([]),
  e: z
    .object({
      id: z.string().max(80),
      title: z.string().max(120),
      desc: z.string().max(220).optional(),
      v: z.string().max(100).optional(),
      tags: z.array(z.string().max(28)).max(6).optional(),
      startAt: z.number().finite().optional(),
      endAt: z.number().finite().optional(),
      url: z.string().max(240).optional(),
    })
    .optional(),
});

export type DropPayload = z.infer<typeof DropPayloadSchema>;

export function generateHandshakeId(): string {
  return `hs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface DropEventContext {
  id: string;
  title: string;
  eventHash?: string;
  desc?: string;
  v?: string;
  tags?: string[];
  startAt?: number;
  endAt?: number;
  url?: string;
}

export function encodeDropPayload(
  profile: UserProfile,
  sessionId: string,
  activeEvent?: DropEventContext,
  handshake?: { hs?: string; ack?: boolean },
  options?: { compact?: boolean }
): string {
  const compact = Boolean(options?.compact);
  const cleanSocials = {
    gh: profile.socials.github?.trim() ? profile.socials.github.trim().slice(0, 60) : undefined,
    x: profile.socials.x?.trim() ? profile.socials.x.trim().slice(0, 60) : undefined,
    li: profile.socials.linkedin?.trim() ? profile.socials.linkedin.trim().slice(0, 120) : undefined,
    em: profile.socials.email?.trim() ? profile.socials.email.trim().slice(0, 120) : undefined,
    wa: profile.socials.whatsapp?.trim() ? profile.socials.whatsapp.trim().slice(0, 40) : undefined,
  };
  const hasSocials = Object.values(cleanSocials).some(Boolean);

  const sanitizedEventUrl = activeEvent ? sanitizeExternalUrl(activeEvent.url) : undefined;
  const resolvedEventHash = activeEvent
    ? activeEvent.eventHash ||
      (activeEvent.id.startsWith('e-')
        ? activeEvent.id
        : computeEventHash(activeEvent.title, activeEvent.startAt ?? Date.now(), sanitizedEventUrl))
    : undefined;

  const payload: DropPayload = {
    v: 1,
    sid: sessionId.slice(0, 64),
    hs: handshake?.hs?.slice(0, 64),
    ack: handshake?.ack || undefined,
    n: profile.name.slice(0, 80),
    h: profile.headline.slice(0, compact ? 80 : 120),
    u: sanitizeExternalUrl(profile.portfolioUrl),
    s: hasSocials ? cleanSocials : undefined,
    t: profile.interests.slice(0, compact ? 5 : 10),
    e: activeEvent
      ? compact
        ? {
            // Compact QR mode: deterministic event hash + short title only (zero desc/venue/tags/url/dates).
            id: (resolvedEventHash || activeEvent.id).slice(0, 80),
            title: activeEvent.title.slice(0, 48),
          }
        : {
            id: (resolvedEventHash || activeEvent.id).slice(0, 80),
            title: activeEvent.title.slice(0, 120),
            desc: activeEvent.desc?.trim() ? activeEvent.desc.trim().slice(0, 220) : undefined,
            v: activeEvent.v?.trim() ? activeEvent.v.trim().slice(0, 100) : undefined,
            tags:
              activeEvent.tags && activeEvent.tags.length > 0
                ? activeEvent.tags.slice(0, 6)
                : undefined,
            startAt: activeEvent.startAt,
            endAt: activeEvent.endAt,
            url: sanitizedEventUrl?.slice(0, 240),
          }
      : undefined,
  };
  return LZString.compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeDropInput(rawText: string): DropPayload | null {
  try {
    let token = rawText.trim();
    if (token.includes('#drop=')) {
      token = token.split('#drop=')[1].split('&')[0].trim().replace(/\/+$/, '');
    } else if (token.includes('drop=')) {
      token = (new URL(token).searchParams.get('drop') || token).trim().replace(/\/+$/, '');
    }

    let jsonStr = LZString.decompressFromEncodedURIComponent(token);
    if (!jsonStr && token.startsWith('{')) {
      jsonStr = token;
    }
    if (!jsonStr) return null;

    const parsed = DropPayloadSchema.safeParse(JSON.parse(jsonStr));
    if (!parsed.success) return null;
    return {
      ...parsed.data,
      u: sanitizeExternalUrl(parsed.data.u),
      e: parsed.data.e
        ? {
            ...parsed.data.e,
            url: sanitizeExternalUrl(parsed.data.e.url),
          }
        : undefined,
    };
  } catch {
    return null;
  }
}

export function payloadToSocials(s?: DropPayload['s']): SocialLinks {
  if (!s) return {};
  return {
    github: s.gh,
    x: s.x,
    linkedin: s.li,
    email: s.em,
    whatsapp: s.wa,
  };
}

function cleanVCardValue(raw?: string): string {
  return (raw ?? '').replace(/[\r\n]+/g, ' ').trim();
}

export interface SocialValidationResult {
  valid: boolean;
  /** Normalized handle (username/slug) when valid, or undefined when empty */
  value?: string;
  /** Error message when invalid */
  error?: string;
}

/**
 * Accepts either a plain username (with or without leading @) OR a full URL
 * for GitHub, X/Twitter, or LinkedIn. Rejects malformed values or wrong domains.
 */
export function normalizeSocialInput(
  platform: 'github' | 'x' | 'linkedin',
  raw?: string
): SocialValidationResult {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { valid: true, value: undefined };

  const label = platform === 'github' ? 'GitHub' : platform === 'x' ? 'X' : 'LinkedIn';
  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.)?(?:github\.com|x\.com|twitter\.com|linkedin\.com)\//i.test(trimmed) ||
    trimmed.includes('://') ||
    trimmed.includes('.');

  if (looksLikeUrl) {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withProto);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { valid: false, error: `Invalid ${label} URL.` };
      }
      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      const parts = parsed.pathname.split('/').filter(Boolean);

      if (platform === 'github') {
        if (host !== 'github.com' || parts.length === 0) {
          return { valid: false, error: 'Enter a valid GitHub username or github.com URL.' };
        }
        const user = parts[0];
        if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(user)) {
          return { valid: false, error: 'Invalid GitHub username in URL.' };
        }
        return { valid: true, value: user };
      }

      if (platform === 'x') {
        if ((host !== 'x.com' && host !== 'twitter.com') || parts.length === 0) {
          return { valid: false, error: 'Enter a valid X handle or x.com URL.' };
        }
        const user = parts[0].replace(/^@+/, '');
        if (!/^[a-zA-Z0-9_]{1,15}$/.test(user)) {
          return { valid: false, error: 'Invalid X handle in URL.' };
        }
        return { valid: true, value: user };
      }

      // linkedin
      if (host !== 'linkedin.com' || parts.length === 0) {
        return { valid: false, error: 'Enter a valid LinkedIn username or linkedin.com URL.' };
      }
      const slug = (parts[0] === 'in' || parts[0] === 'company') ? parts[1] : parts[0];
      if (!slug || !/^[a-zA-Z0-9][a-zA-Z0-9_%-]{0,99}$/.test(slug)) {
        return { valid: false, error: 'Invalid LinkedIn profile URL.' };
      }
      return { valid: true, value: slug };
    } catch {
      return { valid: false, error: `Invalid ${label} username or URL.` };
    }
  }

  // Plain username / handle
  const handle = trimmed.replace(/^@+/, '').trim();
  if (!handle) {
    return { valid: false, error: `Invalid ${label} username.` };
  }

  if (platform === 'github') {
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(handle)) {
      return { valid: false, error: 'Invalid GitHub username (letters, numbers, hyphens).' };
    }
    return { valid: true, value: handle };
  }

  if (platform === 'x') {
    if (!/^[a-zA-Z0-9_]{1,15}$/.test(handle)) {
      return { valid: false, error: 'Invalid X handle (1–15 letters, numbers, or _).' };
    }
    return { valid: true, value: handle };
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_%-]{1,99}$/.test(handle)) {
    return { valid: false, error: 'Invalid LinkedIn handle or URL.' };
  }
  return { valid: true, value: handle };
}

export function formatSocialUrl(platform: 'github' | 'x' | 'linkedin', raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return /^https?:\/\//i.test(trimmed) ? sanitizeExternalUrl(trimmed) : undefined;
  }
  const handle = trimmed.replace(/^@+/, '').replace(/^\/+/, '');
  if (!handle) return undefined;
  if (platform === 'github') return sanitizeExternalUrl(`https://github.com/${handle}`);
  if (platform === 'x') return sanitizeExternalUrl(`https://x.com/${handle}`);
  return sanitizeExternalUrl(`https://linkedin.com/in/${handle}`);
}

export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '••••';
  return parts
    .map((p) => (p.length <= 1 ? p : `${p[0]}${'•'.repeat(Math.min(4, p.length - 1))}`))
    .join(' ');
}

export function connectionToVCard(c: Connection): string {
  const portfolio = sanitizeExternalUrl(c.portfolioUrl);
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${cleanVCardValue(c.name)}`,
    `TITLE:${cleanVCardValue(c.headline)}`,
    portfolio ? `URL:${cleanVCardValue(portfolio)}` : '',
    c.socials.email ? `EMAIL:${cleanVCardValue(c.socials.email)}` : '',
    c.socials.whatsapp ? `TEL:${cleanVCardValue(c.socials.whatsapp)}` : '',
    `NOTE:Met at ${cleanVCardValue(c.eventTitle)}${c.note ? `  ${cleanVCardValue(c.note)}` : ''}`,
    'END:VCARD',
  ].filter(Boolean);
  return lines.join('\r\n');
}

export function profileToVCard(profile: UserProfile, eventTitle?: string): string {
  const portfolio = sanitizeExternalUrl(profile.portfolioUrl);
  const noteParts = [
    eventTitle ? `Shared via Connect at ${cleanVCardValue(eventTitle)}` : 'Shared via Connect',
    profile.interests.length > 0 ? `Tags: ${profile.interests.map(cleanVCardValue).join(', ')}` : '',
  ].filter(Boolean);
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${cleanVCardValue(profile.name)}`,
    profile.headline ? `TITLE:${cleanVCardValue(profile.headline)}` : '',
    portfolio ? `URL:${cleanVCardValue(portfolio)}` : '',
    profile.socials.email ? `EMAIL:${cleanVCardValue(profile.socials.email)}` : '',
    profile.socials.whatsapp ? `TEL:${cleanVCardValue(profile.socials.whatsapp)}` : '',
    `NOTE:${noteParts.join(' · ')}`,
    'END:VCARD',
  ].filter(Boolean);
  return lines.join('\r\n');
}

const SocialLinksSchema = z.object({
  github: z.string().max(160).optional(),
  x: z.string().max(160).optional(),
  linkedin: z.string().max(200).optional(),
  email: z.string().max(160).optional(),
  whatsapp: z.string().max(40).optional(),
});

export function safeSlug(raw: string, fallback: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  );
}

export function downloadConnectionVcf(c: Connection): void {
  const blob = new Blob([connectionToVCard(c)], { type: 'text/vcard' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSlug(c.name, 'contact')}.vcf`;
  a.click();
  URL.revokeObjectURL(url);
}

const BackupProfileSchema = z.object({
  id: z.literal('me').default('me'),
  name: z.string().min(1).max(120),
  headline: z.string().max(160).default(''),
  bio: z.string().max(500).default(''),
  portfolioUrl: z.string().max(300).default(''),
  avatarDataUrl: z.string().max(500_000).optional(),
  socials: SocialLinksSchema.default({}),
  interests: z.array(z.string().max(40)).max(20).default([]),
  updatedAt: z.number().finite().default(() => Date.now()),
});

const BackupEventSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(160),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  canonicalKey: z.string().max(240).optional(),
  eventHash: z.string().max(32).optional(),
  externalIds: z.array(z.string().max(120)).max(50).optional(),
  cardOverride: z
    .object({
      headline: z.string().max(160).optional(),
      portfolioUrl: z.string().max(300).optional(),
      interests: z.array(z.string().max(40)).max(20).optional(),
      theme: z.enum(['auto', 'paper', 'obsidian']).optional(),
    })
    .optional(),
  startAt: z.number().finite(),
  endAt: z.number().finite(),
  venue: z.string().max(200).default('TBD'),
  host: z.string().max(160).optional(),
  eventUrl: z.string().max(300).optional(),
  lumaUrl: z.string().max(300).optional(),
  coverUrl: z.string().max(300).optional(),
  status: z.enum(['upcoming', 'live', 'past']).default('live'),
  isActivePass: z.boolean().default(false),
  notifyOnStart: z.boolean().default(false),
  wrappedAt: z.number().finite().optional(),
});

const BackupConnectionSchema = z.object({
  id: z.string().min(1).max(120),
  eventId: z.string().min(1).max(120),
  eventTitle: z.string().max(160).default('Direct Connection'),
  meetings: z
    .array(
      z.object({
        eventId: z.string().min(1).max(120),
        eventTitle: z.string().max(160),
        note: z.string().max(1000).optional(),
        shareMode: z.enum(['qr', 'nfc', 'radar', 'manual']).default('qr'),
        metAt: z.number().finite(),
      })
    )
    .max(50)
    .optional(),
  peerSid: z.string().max(80).optional(),
  handshakeId: z.string().max(80).optional(),
  handshakeStatus: z.enum(['pending_theirs', 'pending_mine', 'mutual']).default('mutual'),
  direction: z.enum(['sent', 'received', 'both']).optional(),
  name: z.string().min(1).max(120),
  headline: z.string().max(160).default(''),
  portfolioUrl: z.string().max(300).optional(),
  socials: SocialLinksSchema.default({}),
  skills: z.array(z.string().max(40)).max(20).default([]),
  note: z.string().max(1000).default(''),
  shareMode: z.enum(['qr', 'nfc', 'radar', 'manual']).default('qr'),
  followedUp: z.boolean().default(false),
  createdAt: z.number().finite(),
  unlockedAt: z.number().finite().optional(),
});

export const BackupDumpSchema = z.object({
  schemaVersion: z.number().int().min(1).optional(),
  exportedAt: z.union([z.number().finite(), z.string().max(64)]).optional(),
  profile: z.array(BackupProfileSchema).max(5).optional(),
  events: z.array(BackupEventSchema).max(500).optional(),
  connections: z.array(BackupConnectionSchema).max(5000).optional(),
});

export interface SanitizedBackupDump {
  schemaVersion?: number;
  profile?: UserProfile;
  events?: ConnectEvent[];
  connections?: Connection[];
}

export function parseBackupJson(rawText: string): SanitizedBackupDump | null {
  try {
    const parsed = BackupDumpSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) return null;
    const rawProfile = parsed.data.profile?.[0];
    const profile: UserProfile | undefined = rawProfile
      ? {
          ...rawProfile,
          portfolioUrl: sanitizeExternalUrl(rawProfile.portfolioUrl) || '',
        }
      : undefined;
    const events: ConnectEvent[] | undefined = parsed.data.events?.map((ev) => {
      const { lumaUrl: legacyUrl, ...rest } = ev;
      return {
        ...rest,
        eventUrl: sanitizeExternalUrl(ev.eventUrl || legacyUrl),
        coverUrl: sanitizeExternalUrl(ev.coverUrl),
        cardOverride: ev.cardOverride
          ? {
              ...ev.cardOverride,
              portfolioUrl: sanitizeExternalUrl(ev.cardOverride.portfolioUrl),
            }
          : undefined,
      };
    });
    const connections: Connection[] | undefined = parsed.data.connections?.map((c) => {
      const normalizedEventId = !c.eventId || c.eventId === 'evt-general' ? 'direct' : c.eventId;
      const normalizedTitle =
        normalizedEventId === 'direct' && (!c.eventTitle || c.eventTitle === 'Event')
          ? 'Direct Connection'
          : c.eventTitle;
      return {
        ...c,
        eventId: normalizedEventId,
        eventTitle: normalizedTitle,
        portfolioUrl: sanitizeExternalUrl(c.portfolioUrl),
      };
    });
    return { schemaVersion: parsed.data.schemaVersion, profile, events, connections };
  } catch {
    return null;
  }
}
