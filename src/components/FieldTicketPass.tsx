import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { CalendarDays, Download, Nfc, Pencil, QrCode, Share2 } from 'lucide-react';
import type { ConnectEvent, UserProfile } from '../db/database';
import { buildDropUrl, encodeDropPayload, generateHandshakeId } from '../lib/validation';
import { usePendulumPhysics } from '../lib/usePendulumPhysics';
import { usePwaInstall } from '../lib/usePwaInstall';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateNfcDone } from '../lib/haptics';
import { shareProfileVCard } from '../lib/shareCard';
import { TicketButton } from './ui/TicketButton';
import { LanyardBackHook, LanyardFrontClasp, LanyardRibbon } from './LanyardStrap';

interface FieldTicketPassProps {
  profile: UserProfile;
  events: ConnectEvent[];
  activeEvent?: ConnectEvent;
  sessionId: string;
  mutualCount: number;
  pendingCount: number;
  enableTilt: boolean;
  showStrap: boolean;
  onSelectEvent: (eventId: string) => void;
  onScanQr: () => void;
  onOpenEvents: () => void;
  onEditProfile: () => void;
}

export function FieldTicketPass({
  profile,
  events,
  activeEvent,
  sessionId,
  mutualCount,
  pendingCount,
  enableTilt,
  showStrap,
  onSelectEvent,
  onScanQr,
  onOpenEvents,
  onEditProfile,
}: FieldTicketPassProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [handshakeId] = useState(() => generateHandshakeId());
  const { state: physState, assemblyStyle, cardStyle, onPointerMove, onPointerLeave, flick } =
    usePendulumPhysics(enableTilt);
  const { canInstall, promptInstall } = usePwaInstall();
  const [nfcSupported] = useState(() => typeof window !== 'undefined' && 'NDEFReader' in window);
  const [nfcStatus, setNfcStatus] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  useWakeLock(true);

  const shareUrl = useMemo(() => {
    const token = encodeDropPayload(
      profile,
      sessionId,
      activeEvent
        ? {
            id: activeEvent.id,
            title: activeEvent.title,
            desc: activeEvent.description,
            v: activeEvent.venue,
            tags: activeEvent.tags,
          }
        : undefined,
      { hs: handshakeId }
    );
    return buildDropUrl(token);
  }, [profile, sessionId, activeEvent, handshakeId]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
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

  const handleNfcTap = async () => {
    try {
      // @ts-expect-error Web NFC NDEFReader is experimental Android Chrome API
      const ndef = new window.NDEFReader();
      setNfcStatus('Hold phones together to tap...');
      await ndef.write({ records: [{ recordType: 'url', data: shareUrl }] });
      vibrateNfcDone();
      setNfcStatus('Pass sent via NFC!');
      setTimeout(() => setNfcStatus(null), 2500);
    } catch {
      setNfcStatus('NFC unavailable or cancelled — use QR.');
      setTimeout(() => setNfcStatus(null), 2500);
    }
  };

  const handleShareVcf = async () => {
    const res = await shareProfileVCard(profile, activeEvent);
    if (res === 'shared') {
      setShareStatus('Contact card shared.');
    } else if (res === 'downloaded') {
      setShareStatus('Saved .vcf contact card.');
    } else if (res === 'error') {
      setShareStatus('Could not share card right now.');
    }
    if (res !== 'cancelled') {
      setTimeout(() => setShareStatus(null), 2200);
    }
  };

  return (
    <div className="w-full max-w-[338px] mx-auto px-2 pb-16 relative flex flex-col items-center">
      {/* UNIFIED HINGED ASSEMBLY: Moves STRAP + RIVET + D-RING + SWIVEL + CARD together from y=0 */}
      <div style={assemblyStyle} className="w-full flex flex-col items-center">
        {/* Upper Woven Ribbon + Rivet + Chrome D-Ring */}
        {showStrap && (
          <div className="relative z-20 mb-0 flex justify-center pointer-events-none">
            <LanyardRibbon />
          </div>
        )}

        {/* Suspended ID Card Assembly (pivots around the swivel barrel at y = -32px) */}
        <div
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, a, select, input')) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const dir = e.clientX < rect.left + rect.width / 2 ? 1 : -1;
            flick(dir);
          }}
          style={{
            ...cardStyle,
            transformOrigin: showStrap ? '50% -32px' : '50% 0%',
          }}
          className={`relative w-full drop-shadow-[0_18px_28px_rgba(0,0,0,0.22)] ${
            showStrap ? 'mt-[28px]' : 'mt-5'
          }`}
        >
          {/* BACK LAYER: Rear arc of chrome hook with 3D side-shift parallax inside the punch slot! */}
          {showStrap && (
            <div className="pointer-events-none absolute -top-[92px] left-1/2 -translate-x-1/2 z-0">
              <LanyardBackHook shiftX={physState.backHookShiftX} />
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
                  onClick={onEditProfile}
                  aria-label="Edit your profile"
                  className="p-1.5 rounded-full hover:bg-black/5 transition opacity-70 hover:opacity-100"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Identity */}
              <div className="text-center space-y-1">
                <h1 className="font-display text-3xl leading-tight tracking-tight">
                  {profile.name || 'Your Name'}
                </h1>
                <p className="text-sm opacity-80">{profile.headline || 'What you build or do'}</p>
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
                    <div className="w-40 h-40 flex items-center justify-center text-xs text-neutral-400">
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
          <div
            style={{ backgroundColor: 'var(--ft-card-bg)' }}
            className="relative z-20 h-0 flex items-center"
          >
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
                  className="h-11 rounded-xl border font-medium text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition"
                >
                  <Nfc className="w-4 h-4 text-[#1D4ED8]" />
                  Tap NFC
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

            {nfcStatus && (
              <p className="text-center font-mono-tech text-[11px] text-[#1D4ED8]">{nfcStatus}</p>
            )}

            <button
              type="button"
              onClick={handleShareVcf}
              style={{
                backgroundColor: 'var(--ft-card-pill-bg)',
                borderColor: 'var(--ft-card-border)',
                color: 'var(--ft-card-fg)',
              }}
              className="w-full h-9 px-3 rounded-xl border text-xs font-mono-tech flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition"
            >
              <Share2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
              Share via AirDrop / Quick Share
            </button>
            {shareStatus && (
              <p className="text-center font-mono-tech text-[10px] text-emerald-600">{shareStatus}</p>
            )}

            {/* Event Select Menu */}
            {events.length > 0 ? (
              <div className="relative">
                <CalendarDays className="w-3.5 h-3.5 text-[#1D4ED8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Select active event"
                  value={activeEvent?.id || ''}
                  onChange={(e) => onSelectEvent(e.target.value)}
                  style={{
                    backgroundColor: 'var(--ft-card-pill-bg)',
                    borderColor: 'var(--ft-card-border)',
                    color: 'var(--ft-card-fg)',
                  }}
                  className="w-full h-9 pl-8 pr-3 rounded-xl border text-xs font-mono-tech outline-none cursor-pointer"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id} className="text-[#141413] bg-[#F7F4EE]">
                      {ev.title} {ev.cardOverride ? '• Custom' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenEvents}
                style={{
                  backgroundColor: 'var(--ft-card-pill-bg)',
                  borderColor: 'var(--ft-card-border)',
                  color: 'var(--ft-card-fg)',
                }}
                className="w-full h-9 px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-mono-tech hover:opacity-90 transition"
              >
                <CalendarDays className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>
                  Add Event ({mutualCount} mutual{pendingCount > 0 ? ` · ${pendingCount} pending` : ''})
                </span>
              </button>
            )}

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
