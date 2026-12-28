import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  Camera,
  Check,
  Download,
  Loader2,
  Nfc,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DeviceCapabilities } from '../lib/deviceCapabilities';
import { vibrateTap } from '../lib/haptics';
import { usePwaInstall } from '../lib/usePwaInstall';
import { TicketButton } from './ui/TicketButton';

interface PermissionsStepCardProps {
  capabilities: DeviceCapabilities;
  onNfcAvailabilityChange?: (available: boolean) => void;
  onDone: () => void;
}

type PermissionState =
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'requesting'
  | 'unavailable';

interface PermissionRowProps {
  icon: ReactNode;
  title: string;
  description: string;
  state: PermissionState;
  onAllow: () => void;
}

function PermissionRow({ icon, title, description, state, onAllow }: PermissionRowProps) {
  const busy = state === 'requesting';

  return (
    <div
      style={{
        backgroundColor: 'var(--ft-surface-raised)',
        borderColor: 'var(--ft-line)',
      }}
      className="flex items-center gap-3 rounded-2xl border px-3 py-2.5"
    >
      <span
        style={{
          backgroundColor: 'var(--ft-accent-soft)',
          color: 'var(--ft-accent)',
        }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight">{title}</p>
        <p
          style={{ color: 'var(--ft-fg-muted)' }}
          className="mt-0.5 text-[11px] leading-snug"
        >
          {description}
        </p>
      </div>

      {state === 'granted' ? (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-emerald-700"
          style={{ backgroundColor: 'var(--ft-success-bg, rgba(16,185,129,0.14))' }}
        >
          <Check className="h-3 w-3" /> Ready
        </span>
      ) : state === 'denied' ? (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E14B32]/10 px-2 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-[#B91C1C]"
          title="Blocked in your browser settings"
        >
          <X className="h-3 w-3" /> Blocked
        </span>
      ) : state === 'unavailable' ? (
        <span
          style={{ color: 'var(--ft-fg-muted)' }}
          className="shrink-0 font-mono-tech text-[10px] uppercase tracking-wider opacity-70"
        >
          Unavailable
        </span>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onAllow}
          style={{
            backgroundColor: busy ? 'var(--ft-surface)' : 'var(--ft-accent)',
            color: busy ? 'var(--ft-fg-muted)' : 'var(--ft-bg)',
            borderColor: 'var(--ft-line)',
          }}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 font-mono-tech text-[10px] uppercase tracking-wider transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {busy ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" /> Asking
            </>
          ) : (
            'Allow'
          )}
        </button>
      )}
    </div>
  );
}

export function PermissionsStepCard({
  capabilities,
  onNfcAvailabilityChange,
  onDone,
}: PermissionsStepCardProps) {
  const [notifications, setNotifications] = useState<PermissionState>(() => {
    if (!capabilities.notifications) return 'unavailable';
    return Notification.permission === 'default' ? 'prompt' : Notification.permission;
  });
  const [camera, setCamera] = useState<PermissionState>(() =>
    capabilities.camera ? 'prompt' : 'unavailable'
  );
  // NFC can always be checked from this permissions step. If the device
  // doesn't support it, the check reports unavailable and the main app hides
  // all NFC controls.
  const [nfc, setNfc] = useState<PermissionState>('prompt');
  const [showCamera, setShowCamera] = useState(capabilities.camera);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const { canInstall, promptInstall } = usePwaInstall();

  // Reflect permission states already granted/denied in earlier sessions.
  useEffect(() => {
    const permissions = navigator.permissions;
    if (!permissions?.query) return;
    let active = true;
    const statusHandlers: Array<() => void> = [];

    const watch = (
      name: string,
      apply: (state: PermissionState) => void,
      after?: (state: PermissionState) => void
    ) => {
      permissions
        .query({ name: name as PermissionName })
        .then((status) => {
          if (!active) return;
          apply(status.state);
          after?.(status.state);
          const onChange = () => {
            if (!active) return;
            apply(status.state);
            after?.(status.state);
          };
          status.addEventListener('change', onChange);
          statusHandlers.push(() => status.removeEventListener('change', onChange));
        })
        .catch(() => {});
    };

    if (capabilities.notifications) watch('notifications', setNotifications);
    if (capabilities.camera) watch('camera', setCamera);
    watch('nfc', setNfc, (state) => {
      if (state === 'granted') onNfcAvailabilityChange?.(true);
      else if (state === 'denied') onNfcAvailabilityChange?.(false);
    });

    return () => {
      active = false;
      statusHandlers.forEach((off) => off());
    };
  }, [
    capabilities.notifications,
    capabilities.camera,
    capabilities.nfc,
    onNfcAvailabilityChange,
  ]);

  const requestNotifications = async () => {
    if (!capabilities.notifications || notifications === 'requesting') return;
    vibrateTap();
    setNotifications('requesting');
    try {
      const result = await Notification.requestPermission();
      setNotifications(result === 'default' ? 'prompt' : result);
    } catch {
      setNotifications('denied');
    }
  };

  const requestCamera = async () => {
    if (!capabilities.camera || camera === 'requesting') return;
    vibrateTap();
    setCamera('requesting');
    setCameraNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((track) => track.stop());
      setCamera('granted');
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCamera('denied');
      } else if (name === 'NotFoundError' || name === 'NotSupportedError' || name === 'OverconstrainedError') {
        // No camera hardware on this device — remove the row entirely.
        setShowCamera(false);
        setCameraNote('No camera found on this device. QR image upload still works.');
      } else {
        setCamera('denied');
      }
    }
  };

  const requestNfc = async () => {
    if (nfc === 'requesting') return;
    vibrateTap();
    setNfc('requesting');
    try {
      const Ndef = (window as unknown as {
        NDEFReader?: new () => { scan: (options: { signal: AbortSignal }) => Promise<void> };
      }).NDEFReader;
      if (!Ndef) {
        setNfc('unavailable');
        onNfcAvailabilityChange?.(false);
        return;
      }
      const controller = new AbortController();
      try {
        await new Ndef().scan({ signal: controller.signal });
        setNfc('granted');
        onNfcAvailabilityChange?.(true);
      } finally {
        controller.abort();
      }
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'AbortError') {
        setNfc('granted');
        onNfcAvailabilityChange?.(true);
      } else if (name === 'NotAllowedError' || name === 'SecurityError') {
        setNfc('denied');
        onNfcAvailabilityChange?.(false);
      } else {
        // NFC adapter missing or Web NFC unsupported — remove NFC from the app.
        setNfc('unavailable');
        onNfcAvailabilityChange?.(false);
      }
    }
  };

  const availableCount =
    Number(capabilities.notifications && notifications !== 'unavailable') +
    Number(showCamera) +
    Number(nfc !== 'unavailable');

  return (
    <div className="mx-auto w-full max-w-[368px] px-3 pt-3 pb-8">
      <div
        style={{
          backgroundColor: 'color-mix(in srgb, var(--ft-surface) 86%, transparent)',
          borderColor: 'var(--ft-line)',
          color: 'var(--ft-fg)',
        }}
        className="relative overflow-hidden rounded-3xl border px-5 py-4 shadow-[0_20px_44px_rgba(20,20,19,0.12)] backdrop-blur-xl backdrop-saturate-150"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, color-mix(in srgb, var(--ft-surface-raised) 55%, transparent) 0%, transparent 50%, var(--ft-accent-soft) 100%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-center">
          <div
            style={{
              backgroundColor: 'var(--ft-bg)',
              borderColor: 'var(--ft-line)',
            }}
            className="h-2.5 w-14 rounded-full border shadow-[inset_0_2px_4px_rgba(0,0,0,0.18)]"
          />
        </div>

        <div className="relative z-10 mt-2 text-center">
          <span
            style={{
              backgroundColor: 'var(--ft-accent-soft)',
              color: 'var(--ft-accent)',
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono-tech text-[10px] uppercase tracking-[0.16em]"
          >
            <ShieldCheck className="h-3 w-3" /> Step 2 · Permissions
          </span>
          <h1 className="mt-1.5 font-display text-3xl leading-tight">
            Only what your phone supports
          </h1>
          <p
            style={{ color: 'var(--ft-fg-muted)' }}
            className="mx-auto mt-1 max-w-[280px] text-[11px] leading-snug"
          >
            Connect only asks when you tap Allow. Nothing is enabled silently, and QR sharing
            works without any of these.
          </p>
        </div>

        <div className="relative z-10 mt-3 space-y-2">
          {capabilities.notifications && (
            <PermissionRow
              icon={<Bell className="h-4 w-4" />}
              title="Notifications"
              description="Event reminders and when a connection unlocks."
              state={notifications}
              onAllow={requestNotifications}
            />
          )}

          <PermissionRow
            icon={<Nfc className="h-4 w-4" />}
            title="NFC tap sharing"
            description={
              nfc === 'unavailable'
                ? 'Not supported on this device. QR sharing is used instead.'
                : 'Tap phones together to swap cards on Android.'
            }
            state={nfc}
            onAllow={requestNfc}
          />

          {showCamera && (
            <PermissionRow
              icon={<Camera className="h-4 w-4" />}
              title="Camera"
              description="Scan someone's QR card with your camera."
              state={camera}
              onAllow={requestCamera}
            />
          )}

          {availableCount === 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg-muted)',
              }}
              className="rounded-2xl border px-3 py-3 text-center text-xs leading-relaxed"
            >
              No extra permissions are needed on this device. QR sharing is ready to go.
            </div>
          )}

          {cameraNote && (
            <p
              style={{ color: 'var(--ft-fg-muted)' }}
              className="px-1 text-center font-mono-tech text-[10px] leading-snug"
            >
              {cameraNote}
            </p>
          )}

          {canInstall && (
            <div
              style={{
                backgroundColor: 'var(--ft-accent-soft)',
                borderColor: 'var(--ft-line)',
              }}
              className="flex items-center gap-3 rounded-2xl border px-3 py-2.5"
            >
              <span
                style={{
                  backgroundColor: 'var(--ft-surface)',
                  color: 'var(--ft-accent)',
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              >
                <Download className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-tight">Install Connect</p>
                <p
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="mt-0.5 text-[11px] leading-snug"
                >
                  Better experience: full screen, quick launch, offline ready.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  vibrateTap();
                  void promptInstall();
                }}
                style={{
                  backgroundColor: 'var(--ft-accent)',
                  color: 'var(--ft-bg)',
                  borderColor: 'var(--ft-line)',
                }}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 font-mono-tech text-[10px] uppercase tracking-wider transition hover:brightness-95"
              >
                Install
              </button>
            </div>
          )}
        </div>

        <div className="relative z-10 mt-3 space-y-2">
          <TicketButton type="button" variant="cobalt" onClick={onDone}>
            Continue to Connect
          </TicketButton>
          <button
            type="button"
            onClick={() => {
              vibrateTap();
              onDone();
            }}
            style={{ color: 'var(--ft-fg-muted)' }}
            className="mx-auto block cursor-pointer rounded-md px-3 py-1 font-mono-tech text-[11px] underline-offset-4 transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
