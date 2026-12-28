import { db, type UserProfile } from '../db/database';
import type { DropPayload } from './validation';

const TEMP_PROFILE_KEY = 'connect.temp_profile.v1';
const TEMP_PENDING_DROP_KEY = 'connect.temp_pending_drop.v1';

export function saveTempProfile(profile: UserProfile): void {
  try {
    window.localStorage.setItem(TEMP_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export function loadTempProfile(): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(TEMP_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed?.name || typeof parsed.name !== 'string') return null;
    return {
      ...parsed,
      id: 'me',
      socials: parsed.socials ?? {},
      interests: Array.isArray(parsed.interests) ? parsed.interests : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearTempProfile(): void {
  try {
    window.localStorage.removeItem(TEMP_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function saveTempPendingDrop(payload: DropPayload): void {
  try {
    window.localStorage.setItem(TEMP_PENDING_DROP_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function loadTempPendingDrop(): DropPayload | null {
  try {
    const raw = window.localStorage.getItem(TEMP_PENDING_DROP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DropPayload;
    if (!parsed?.n || !parsed?.sid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearTempPendingDrop(): void {
  try {
    window.localStorage.removeItem(TEMP_PENDING_DROP_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Persists a temporary localStorage profile into IndexedDB once the mutual
 * QR/NFC handshake completes, then clears the temporary localStorage entry.
 */
export async function commitTempProfileToDb(
  fallback?: UserProfile | null
): Promise<UserProfile | null> {
  const candidate = loadTempProfile() ?? fallback ?? null;
  if (!candidate) return null;
  const record: UserProfile = {
    ...candidate,
    id: 'me',
    updatedAt: Date.now(),
  };
  await db.profile.put(record);
  clearTempProfile();
  return record;
}
