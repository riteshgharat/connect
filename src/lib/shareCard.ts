import type { ConnectEvent, UserProfile } from '../db/database';
import { profileToVCard } from './validation';

export type ShareCardResult = 'shared' | 'downloaded' | 'cancelled' | 'error';

/**
 * Shares a generated .vcf contact card via Web Share API (AirDrop / Quick Share),
 * falling back cleanly to a local .vcf download where file sharing is unsupported.
 */
export async function shareProfileVCard(
  profile: UserProfile,
  activeEvent?: ConnectEvent
): Promise<ShareCardResult> {
  try {
    const vcard = profileToVCard(profile, activeEvent?.title);
    const safeSlug = (profile.name || 'connect-card')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'connect-card';
    const fileName = `${safeSlug}.vcf`;
    const file = new File([vcard], fileName, { type: 'text/vcard' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: `${profile.name} — Connect`,
        text: activeEvent?.title
          ? `Connect card from ${activeEvent.title}`
          : 'Connect contact card',
        files: [file],
      });
      return 'shared';
    }

    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return 'downloaded';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'error';
  }
}
