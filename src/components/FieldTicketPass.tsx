import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Nfc, Pencil, QrCode } from 'lucide-react';
import type { ConnectEvent, UserProfile } from '../db/database';
import { buildDropUrl, encodeDropPayload, generateHandshakeId } from '../lib/validation';
import { usePendulumPhysics } from '../lib/usePendulumPhysics';
import { usePwaInstall } from '../lib/usePwaInstall';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateTap } from '../lib/haptics';
import { TicketButton } from './ui/TicketButton';
import { LanyardBackHook, LanyardFrontClasp, LanyardRibbon } from './LanyardStrap';

interface FieldTicketPassProps {
  profile: UserProfile;
  activeEvent?: ConnectEvent;
  sessionId: string;
  mutualCount: number;
  pendingCount: number;
  enableTilt: boolean;
  showStrap: boolean;
  strapColor?: string;
  nfcSupported: boolean;
  handshakeNonce?: number;
  onScanQr: () => void;
  onOpenNfc: (shareUrl: string) => void;
  onOpenEvents: () => void;
  onEditProfile: () => void;
}

export function FieldTicketPass({
  profile,
  activeEvent,
  sessionId,
  enableTilt,
  showStrap,
  strapColor,
  nfcSupported,
  handshakeNonce = 0,
  onScanQr,
  onOpenNfc,
  onEditProfile,
}: FieldTicketPassProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const handshakeId = useMemo(() => generateHandshakeId(), [handshakeNonce]);
  const { assemblyRef, cardRef, backHookRef, onPointerMove, onPointerLeave, flick } =
    usePendulumPhysics(enableTilt);
  const { canInstall, promptInstall } = usePwaInstall();

  useWakeLock(true);

  // Single unified payload for both QR and NFC so both share the exact same profile card
  // (using deterministic eventHash + short title to keep QR crisp and NFC fast).
  const shareUrl = useMemo(() => {
    const token = encodeDropPayload(
      profile,
      sessionId,
      activeEvent
        ? {
            id: activeEvent.id,
            title: activeEvent.title,
            eventHash: activeEvent.eventHash,
            startAt: activeEvent.startAt,
            url: activeEvent.eventUrl ?? activeEvent.lumaUrl,
          }
        : undefined,
      { hs: handshakeId },
      { compact: true }
    );
    return buildDropUrl(token);
  }, [profile, sessionId, activeEvent, handshakeId]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      scale: 6,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleNfcTap = () => {
    vibrateTap();
    onOpenNfc(shareUrl);
  };

  return (
    <div className="w-full max-w-[338px] mx-auto px-2 pb-16 relative flex flex-col items-center">
      {/* UNIFIED HINGED ASSEMBLY: Moves STRAP + RIVET + D-RING + SWIVEL + CARD together from y=0 */}
      <div
        ref={assemblyRef}
        style={{ transformOrigin: '50% 0%', willChange: 'transform', backfaceVisibility: 'hidden' }}
        className="w-full flex flex-col items-center"
      >
        {/* Upper Woven Ribbon + Rivet + Chrome D-Ring */}
        {showStrap && (
          <div className="relative z-20 mb-0 flex justify-center pointer-events-none">
            <LanyardRibbon accentColor={strapColor} />
          </div>
        )}

        {/* Suspended ID Card Assembly (pivots around the swivel barrel at y = -32px) */}
        <div
          ref={cardRef}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, a, select, input')) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const dir = e.clientX < rect.left + rect.width / 2 ? 1 : -1;
            flick(dir);
          }}
          style={{
            transformOrigin: showStrap ? '50% -32px' : '50% 0%',
            willChange: 'transform',
            backfaceVisibility: 'hidden',
          }}
          className={`relative w-full touch-pan-y drop-shadow-[0_18px_28px_rgba(0,0,0,0.22)] ${
            showStrap ? 'mt-[28px]' : 'mt-5'
          }`}
        >
          {/* BACK LAYER: Rear arc of chrome hook with 3D side-shift parallax inside the punch slot! */}
          {showStrap && (
            <div className="pointer-events-none absolute -top-[92px] left-1/2 -translate-x-1/2 z-0">
              <div ref={backHookRef} style={{ willChange: 'transform' }}>
                <LanyardBackHook />
              </div>
            </div>
          )}

        {/* MIDDLE LAYER: Real Die-Cut Card Body with True Transparent Punch Slot Hole */}
        <div className="relative z-10">
          {/* Slot Outer Mask Wrapper (punches exact 62×14px hole at y=18px straight to the background!) */}
          <div className="ticket-slot-mask overflow-hidden rounded-t-3xl">
            <div
              style={{
                backgroundColor: 'var(--ft-card-bg)',
                color: 'var(--ft-card-fg)',
                borderColor: 'var(--ft-card-border)',
              }}
              className="ticket-top-cut rounded-t-3xl border-x border-t backdrop-blur-md px-5 pt-3.5 pb-4 relative"
            >
              {/* Edit Icon Row (slot space sits cleanly centered at y=18..32px) */}
              <div className="flex items-center justify-between mb-4 h-6">
                <div className="w-7" />
                <div className="w-16" />
                <button
                  type="button"
                  onClick={() => {
                    vibrateTap();
                    onEditProfile();
                  }}
                  aria-label="Edit your profile"
                  className="p-1.5 rounded-full hover:bg-black/5 transition"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Identity */}
              <div className="text-center space-y-1">
                <h1 className="font-display text-3xl leading-tight tracking-tight">
                  {profile.name || 'Your Name'}
                </h1>
                <p
                  style={{ color: 'var(--ft-card-fg)' }}
                  className="text-sm"
                >
                  {profile.headline || 'What you build or do'}
                </p>
                {profile.portfolioUrl && (
                  <a
                    href={profile.portfolioUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--ft-card-accent)' }}
                    className="inline-block font-mono-tech text-xs hover:underline"
                  >
                    {profile.portfolioUrl.replace(/^https?:\/\//, '')}
                  </a>
                )}
              </div>

              {/* Interest / Skill Tags */}
              {profile.interests.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 mt-3">
                  {profile.interests.slice(0, 5).map((tag) => (
                    <span
                      key={tag}
                      style={{
                        backgroundColor: 'var(--ft-card-pill-bg)',
                        borderColor: 'var(--ft-card-border)',
                      }}
                      className="px-2 py-0.5 rounded-md border font-mono-tech text-[11px]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* QR Code */}
              <div className="mt-3 flex justify-center">
                <div className="p-2 bg-white rounded-2xl border border-black/10 shadow-sm">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Your Field Ticket QR" className="w-40 h-40 block" />
                  ) : (
                    <div
                      style={{ color: 'var(--ft-card-muted)' }}
                      className="w-40 h-40 flex items-center justify-center text-xs"
                    >
                      Generating QR...
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Crisp PVC-bevel recessed border ring tracing the transparent 62×14px punch slot */}
          <div
            aria-hidden="true"
            style={{ borderColor: 'var(--ft-card-border)' }}
            className="pointer-events-none absolute top-[18px] left-1/2 -translate-x-1/2 w-[62px] h-[14px] rounded-full border shadow-[inset_0_2px_4px_rgba(0,0,0,0.34),0_1px_0_rgba(255,255,255,0.22)] z-10"
          />

          {/* Perforated Tear Line centered directly between punched-out notches */}
          <div className="relative z-20 h-0 flex items-center">
            <div className="w-full ticket-perforation" />
          </div>

          {/* Bottom Die-Cut Half */}
          <div
            style={{
              backgroundColor: 'var(--ft-card-bg)',
              color: 'var(--ft-card-fg)',
              borderColor: 'var(--ft-card-border)',
            }}
            className="ticket-bottom-cut rounded-b-3xl border-x border-b backdrop-blur-md px-5 pt-4 pb-4 space-y-2"
          >
            <div className={`grid gap-2 ${nfcSupported ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {nfcSupported && (
                <button
                  type="button"
                  onClick={handleNfcTap}
                  style={{
                    backgroundColor: 'var(--ft-card-pill-bg)',
                    borderColor: 'var(--ft-card-border)',
                    color: 'var(--ft-card-fg)',
                  }}
                  className="h-11 rounded-xl border font-medium text-xs flex items-center justify-center gap-1.5 hover:opacity-90 transition"
                >
                  <Nfc style={{ color: 'var(--ft-card-accent)' }} className="w-4 h-4 shrink-0" />
                  <span>Tap NFC</span>
                  <span
                    style={{
                      backgroundColor: 'var(--ft-accent-soft)',
                      color: 'var(--ft-card-accent)',
                    }}
                    className="px-1.5 py-0.5 rounded font-mono-tech text-[8px] font-semibold uppercase leading-none"
                  >
                    Beta
                  </span>
                </button>
              )}
              <TicketButton
                type="button"
                variant="cobalt"
                onClick={onScanQr}
                icon={<QrCode className="w-4 h-4" />}
                className={nfcSupported ? 'h-11 pl-3.5 text-xs' : ''}
              >
                Scan QR
              </TicketButton>
            </div>

            {canInstall && (
              <TicketButton
                type="button"
                onClick={promptInstall}
                icon={<Download className="w-4 h-4" />}
                className="h-10 pl-4 text-xs"
              >
                Install App (PWA)
              </TicketButton>
            )}
          </div>
        </div>

        {/* FRONT LAYER: Swivel collar + thumb lever + front hook entering slot from above! */}
        {showStrap && (
          <div className="pointer-events-none absolute -top-[92px] left-1/2 -translate-x-1/2 z-20">
            <LanyardFrontClasp />
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
