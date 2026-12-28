/**
 * Subtle tactile feedback helpers. Safe no-op on iOS Safari and desktops.
 */
export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore restricted vibration calls
  }
}

/** Light tactile tap for primary buttons and navigation. */
export const vibrateTap = () => vibrate(12);

/** Quick single buzz when a QR code locks on. */
export const vibrateQrLock = () => vibrate([50]);

/** Double pulse when an NFC transfer or mutual unlock completes. */
export const vibrateNfcDone = () => vibrate([80, 50, 80]);
