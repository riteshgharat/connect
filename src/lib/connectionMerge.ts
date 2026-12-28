import type { Connection, SocialLinks } from '../db/database';
import { payloadToSocials, sanitizeExternalUrl, type DropPayload } from './validation.ts';

export type ExistingConnectionReason = 'handshake' | 'peer' | 'email';

export interface ExistingConnectionMatch {
  connection: Connection;
  reason: ExistingConnectionReason;
}

export interface ConnectionMergeField {
  key: 'name' | 'headline' | 'portfolio' | keyof SocialLinks | 'skills';
  label: string;
  value: string;
}

export interface ConnectionMergePlan {
  matched: string[];
  newFields: ConnectionMergeField[];
  patch: Partial<Connection>;
  hasNew: boolean;
}

const normalizeValue = (value?: string) => (value ?? '').trim().toLowerCase();

const normalizeUrl = (value?: string) =>
  (sanitizeExternalUrl(value) ?? '').trim().toLowerCase().replace(/\/+$/, '');

const pickBestConnection = (matches: Connection[]): Connection =>
  [...matches].sort((a, b) => {
    const aMutual = a.handshakeStatus === 'mutual' ? 1 : 0;
    const bMutual = b.handshakeStatus === 'mutual' ? 1 : 0;
    if (aMutual !== bMutual) return bMutual - aMutual;
    return b.createdAt - a.createdAt;
  })[0];

/**
 * Finds an existing saved/queued person profile for an incoming drop so the
 * same person is never duplicated across handshakes or events.
 */
export function findExistingConnection(
  connections: Connection[],
  payload: DropPayload,
  handshakeId?: string
): ExistingConnectionMatch | null {
  const hs = handshakeId?.trim() || payload.hs?.trim();
  if (hs) {
    const byHandshake = connections.filter((c) => c.handshakeId === hs);
    if (byHandshake.length > 0) {
      return { connection: pickBestConnection(byHandshake), reason: 'handshake' };
    }
  }

  const sid = payload.sid?.trim();
  if (sid) {
    const byPeer = connections.filter((c) => c.peerSid === sid);
    if (byPeer.length > 0) {
      return { connection: pickBestConnection(byPeer), reason: 'peer' };
    }
  }

  const email = normalizeValue(payload.s?.em);
  if (email) {
    const byEmail = connections.filter((c) => normalizeValue(c.socials.email) === email);
    if (byEmail.length > 0) {
      return { connection: pickBestConnection(byEmail), reason: 'email' };
    }
  }

  // Never auto-merge by bare display name alone — two different people can share a name.
  return null;
}

/**
 * Compares every incoming profile field against an existing connection and
 * returns the fields that already match plus a merge patch for anything new.
 */
export function planConnectionMerge(
  existing: Connection,
  payload: DropPayload
): ConnectionMergePlan {
  const matched: string[] = [];
  const newFields: ConnectionMergeField[] = [];
  const patch: Partial<Connection> = {};

  const addMatched = (label: string) => {
    if (!matched.includes(label)) matched.push(label);
  };

  const incomingName = (payload.n ?? '').trim();
  if (incomingName) {
    if (normalizeValue(existing.name).replace(/\s+/g, ' ') === normalizeValue(incomingName).replace(/\s+/g, ' ')) {
      addMatched('Name');
    } else {
      newFields.push({ key: 'name', label: 'Name', value: incomingName });
      patch.name = incomingName;
    }
  }

  const incomingHeadline = (payload.h ?? '').trim();
  if (incomingHeadline) {
    if (normalizeValue(existing.headline) === normalizeValue(incomingHeadline)) {
      addMatched('Role');
    } else {
      newFields.push({ key: 'headline', label: 'Role', value: incomingHeadline });
      patch.headline = incomingHeadline;
    }
  }

  const incomingPortfolio = sanitizeExternalUrl(payload.u) ?? '';
  if (incomingPortfolio) {
    if (normalizeUrl(existing.portfolioUrl) === normalizeUrl(incomingPortfolio)) {
      addMatched('Portfolio');
    } else {
      newFields.push({
        key: 'portfolio',
        label: 'Portfolio',
        value: incomingPortfolio.replace(/^https?:\/\//, ''),
      });
      patch.portfolioUrl = incomingPortfolio;
    }
  }

  const socialLabels: Array<[keyof SocialLinks, string]> = [
    ['github', 'GitHub'],
    ['x', 'X'],
    ['linkedin', 'LinkedIn'],
    ['email', 'Email'],
    ['whatsapp', 'WhatsApp'],
  ];
  const incomingSocials = payloadToSocials(payload.s);
  const socialsPatch: Partial<SocialLinks> = {};
  for (const [key, label] of socialLabels) {
    const incomingValue = (incomingSocials[key] ?? '').trim();
    if (!incomingValue) continue;
    const existingValue = (existing.socials[key] ?? '').trim();
    if (normalizeValue(existingValue) === normalizeValue(incomingValue)) {
      addMatched(label);
    } else {
      newFields.push({ key, label, value: incomingValue });
      socialsPatch[key] = incomingValue;
    }
  }
  if (Object.keys(socialsPatch).length > 0) {
    patch.socials = { ...existing.socials, ...socialsPatch };
  }

  const incomingSkills: string[] = [];
  const seenIncoming = new Set<string>();
  for (const raw of payload.t ?? []) {
    const skill = raw.trim();
    if (!skill) continue;
    const key = skill.toLowerCase();
    if (seenIncoming.has(key)) continue;
    seenIncoming.add(key);
    incomingSkills.push(skill);
  }
  if (incomingSkills.length > 0) {
    const existingKeys = new Set(existing.skills.map((s) => s.trim().toLowerCase()));
    const newSkills = incomingSkills.filter((s) => !existingKeys.has(s.toLowerCase()));
    if (newSkills.length === 0) {
      addMatched('Skills');
    } else {
      newFields.push({ key: 'skills', label: 'Skills', value: newSkills.join(', ') });
      patch.skills = [...existing.skills, ...newSkills].slice(0, 20);
    }
  }

  return { matched, newFields, patch, hasNew: newFields.length > 0 };
}
