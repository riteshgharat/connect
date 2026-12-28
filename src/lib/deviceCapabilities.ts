/**
 * Capability detection for device-specific features.
 * Used to show permission prompts and UI controls only on devices that
 * actually support them (e.g. Web NFC is Android-only).
 */
export interface DeviceCapabilities {
  notifications: boolean;
  camera: boolean;
  nfc: boolean;
}

type NdefReaderConstructor = new () => unknown;

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { notifications: false, camera: false, nfc: false };
  }

  const notifications =
    'Notification' in window &&
    typeof Notification !== 'undefined' &&
    typeof Notification.requestPermission === 'function';

  const camera = typeof navigator.mediaDevices?.getUserMedia === 'function';

  let nfc = false;
  const isAndroid = /Android/i.test(navigator.userAgent);
  if (isAndroid && window.isSecureContext) {
    const Ndef = (window as unknown as { NDEFReader?: NdefReaderConstructor }).NDEFReader;
    if (typeof Ndef === 'function') {
      try {
        // Some Android devices expose NDEFReader but reject construction when
        // no NFC adapter is present, so probe with a throwaway instance.
        new Ndef();
        nfc = true;
      } catch {
        nfc = false;
      }
    }
  }

  return { notifications, camera, nfc };
}
