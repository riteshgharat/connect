import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, MapPin, Nfc, QrCode, Share2, ShieldCheck, X } from 'lucide-react';
import { resolveProfileForEvent, type ConnectEvent, type UserProfile } from '../db/database';
import {
  buildDropUrl,
  decodeDropInput,
  encodeDropPayload,
  generateHandshakeId,
  type DropPayload,
} from '../lib/validation';
import { TicketButton } from './ui/TicketButton';
import { InfoTooltip } from './ui/InfoTooltip';
import { useCardTilt } from '../lib/useCardTilt';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateNfcDone } from '../lib/haptics';
import { shareProfileVCard } from '../lib/shareCard';

interface EventConnectModalProps {
  event: ConnectEvent | null;
  profile: UserProfile;
  sessionId: string;
  enableTilt?: boolean;
  onClose: () => void;
  onScanTheirQr: (handshakeId: string, event: ConnectEvent) => void;
  onNfcReceived: (payload: DropPayload, handshakeId: string, event: ConnectEvent) => void;
  onLogPendingSent: (handshakeId: string, event: ConnectEvent, label: string) => Promise<void>;
}

export function EventConnectModal({
  event,
  profile,
  sessionId,
  enableTilt = true,
  onClose,
  onScanTheirQr,
  onNfcReceived,
  onLogPendingSent,
}: EventConnectModalProps) {
  const { style: tiltStyle, onPointerMove, onPointerLeave } = useCardTilt(enableTilt, 6);
  const [handshakeId, setHandshakeId] = useState(() => generateHandshakeId());
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [nfcSupported] = useState(() => typeof window !== 'undefined' && 'NDEFReader' in window);
  const [nfcStatus, setNfcStatus] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [nfcBusy, setNfcBusy] = useState(false);

  useWakeLock(Boolean(event));
  const [sentLabel, setSentLabel] = useState('');
  const [pendingLogged, setPendingLogged] = useState(false);
  const nfcAbortRef = useRef<AbortController | null>(null);

  const stopNfcScan = () => {
    if (nfcAbortRef.current) {
      nfcAbortRef.current.abort();
      nfcAbortRef.current = null;
    }
  };

  useEffect(() => {
    stopNfcScan();
    if (event) {
      setHandshakeId(generateHandshakeId());
      setSentLabel('');
      setPendingLogged(false);
      setNfcStatus(null);
      setNfcBusy(false);
    }
    return () => stopNfcScan();
  }, [event?.id]);

  const effectiveProfile = useMemo(
    () => (event ? resolveProfileForEvent(profile, event) : profile),
    [profile, event]
  );

  const shareUrl = useMemo(() => {
    if (!event) return '';
    const token = encodeDropPayload(
      effectiveProfile,
      sessionId,
      {
        id: event.id,
        title: event.title,
        desc: event.description,
        v: event.venue,
        tags: event.tags,
      },
      { hs: handshakeId }
    );
    return buildDropUrl(token);
  }, [event, effectiveProfile, sessionId, handshakeId]);

  useEffect(() => {
    if (!shareUrl) return;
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

  if (!event) return null;

  const handleNfcTransmit = async () => {
    setNfcBusy(true);
    try {
      // @ts-expect-error Web NFC NDEFReader is Android Chrome experimental API
      const ndef = new window.NDEFReader();
      setNfcStatus('Hold phones together to transmit...');
      await ndef.write({ records: [{ recordType: 'url', data: shareUrl }] });
      vibrateNfcDone();
      setNfcStatus('Pass sent via NFC!');
    } catch {
      setNfcStatus('NFC unavailable — use QR.');
    } finally {
      setNfcBusy(false);
    }
  };

  const handleShareVcf = async () => {
    const res = await shareProfileVCard(effectiveProfile, event);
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

  const handleNfcRead = async () => {
    stopNfcScan();
    const controller = new AbortController();
    nfcAbortRef.current = controller;
    setNfcBusy(true);
    try {
      // @ts-expect-error Web NFC NDEFReader is Android Chrome experimental API
      const ndef = new window.NDEFReader();
      setNfcStatus('Hold phones together to read...');
      await ndef.scan({ signal: controller.signal });
      ndef.onreading = (readingEvent: { message?: { records?: Array<{ recordType: string; data: DataView }> } }) => {
        if (controller.signal.aborted) return;
        const records = readingEvent.message?.records || [];
        const decoder = new TextDecoder();
        for (const rec of records) {
          const text = decoder.decode(rec.data);
          const parsed = decodeDropInput(text);
          if (parsed) {
            stopNfcScan();
            vibrateNfcDone();
            setNfcStatus('NFC pass received!');
            setNfcBusy(false);
            onNfcReceived(parsed, handshakeId, event);
            return;
          }
        }
      };
    } catch {
      if (!controller.signal.aborted) {
        setNfcStatus('NFC read unavailable — use Scan QR.');
        setNfcBusy(false);
      }
    }
  };

  const handleSavePending = async () => {
    await onLogPendingSent(handshakeId, event, sentLabel.trim() || 'Pending Peer');
    setPendingLogged(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3"
      onClick={onClose}
    >
      {/* Main-screen die-cut Field Ticket pass card with event info */}
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        style={tiltStyle}
        className="w-full max-w-[360px] drop-shadow-2xl overflow-y-auto max-h-[92dvh]"
      >
        {/* Top Die-Cut Half */}
        <div
          style={{
            backgroundColor: 'var(--ft-card-bg)',
            color: 'var(--ft-card-fg)',
            borderColor: 'var(--ft-card-border)',
          }}
          className="ticket-top-cut rounded-t-3xl border-x border-t backdrop-blur-md px-5 pt-4 pb-5"
        >
          {/* Top Lanyard Slot Cutout */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1 text-[#1D4ED8]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <InfoTooltip
                label="How bi-directional connect works"
                text="Step 1: Have them scan your QR. Step 2: Scan theirs back. Details unlock only when both parties share."
              />
            </div>
            <div className="w-14 h-2 rounded-full bg-black/15 border border-black/10" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close connect card"
              className="p-1.5 rounded-full hover:bg-black/5 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Event Identity + Resolved Card */}
          <div className="text-center space-y-1">
            <h2 className="font-display text-3xl leading-tight tracking-tight">{event.title}</h2>
            <p className="text-sm opacity-80">{effectiveProfile.name}{effectiveProfile.headline ? ` · ${effectiveProfile.headline}` : ''}</p>
            {event.venue && event.venue !== 'TBD' && (
              <p className="text-xs opacity-70 inline-flex items-center justify-center gap-1">
                <MapPin className="w-3 h-3" /> {event.venue}
              </p>
            )}
          </div>

          {/* Tags */}
          {((event.tags && event.tags.length > 0) || effectiveProfile.interests.length > 0) && (
            <div className="flex flex-wrap justify-center gap-1.5 mt-3">
              {Array.from(new Set([...(event.tags || []), ...effectiveProfile.interests]))
                .slice(0, 5)
                .map((tag) => (
                  <span
                    key={tag}
                    style={{ backgroundColor: 'var(--ft-card-pill-bg)', borderColor: 'var(--ft-card-border)' }}
                    className="px-2 py-0.5 rounded-md border font-mono-tech text-[11px]"
                  >
                    {tag}
                  </span>
                ))}
            </div>
          )}

          {/* QR Code */}
          <div className="mt-4 flex justify-center">
            <div className="p-2.5 bg-white rounded-2xl border border-black/10 shadow-sm">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`QR for ${event.title}`} className="w-44 h-44 block" />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-neutral-400">
                  Generating QR...
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Perforated Tear Line centered directly between punched-out notches */}
        <div
          style={{ backgroundColor: 'var(--ft-card-bg)' }}
          className="relative z-10 h-0 flex items-center"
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
          className="ticket-bottom-cut rounded-b-3xl border-x border-b backdrop-blur-md px-5 pt-5 pb-5 space-y-2.5"
        >
          <TicketButton
            type="button"
            variant="cobalt"
            onClick={() => onScanTheirQr(handshakeId, event)}
            icon={<QrCode className="w-4 h-4" />}
          >
            Scan Their QR to Unlock
          </TicketButton>

          {nfcSupported && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={nfcBusy}
                onClick={handleNfcTransmit}
                className="h-10 rounded-xl border border-black/15 bg-white/80 text-[#141413] text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-white transition"
              >
                <Nfc className="w-4 h-4 text-[#1D4ED8]" />
                Send NFC
              </button>
              <button
                type="button"
                disabled={nfcBusy}
                onClick={handleNfcRead}
                className="h-10 rounded-xl border border-black/15 bg-white/80 text-[#141413] text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-white transition"
              >
                <Nfc className="w-4 h-4 text-emerald-600" />
                Read NFC
              </button>
            </div>
          )}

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

          <div className="pt-1">
            {pendingLogged ? (
              <p className="text-center text-xs font-mono-tech text-emerald-700 inline-flex items-center justify-center gap-1 w-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Tracked as pending
              </p>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sentLabel}
                  onChange={(e) => setSentLabel(e.target.value)}
                  placeholder="Track pending label..."
                  className="flex-1 h-9 px-3 rounded-xl bg-white/90 text-[#141413] border border-black/15 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSavePending}
                  className="h-9 px-3 rounded-xl bg-[#141413] text-white text-xs font-medium shrink-0"
                >
                  Track
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
