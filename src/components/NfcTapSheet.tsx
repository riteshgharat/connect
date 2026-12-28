import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, X } from 'lucide-react';
import { type Connection } from '../db/database';
import { decodeDropInput, type DropPayload } from '../lib/validation';
import { vibrateNfcDone, vibrateTap } from '../lib/haptics';
import { useWakeLock } from '../lib/useWakeLock';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

type NfcPhase = 'searching' | 'sent_listening' | 'received' | 'unsupported' | 'error';

interface NdefRecordLike {
  recordType?: string;
  data?: DataView | BufferSource | string;
}

interface NdefReadingEventLike extends Event {
  message?: {
    records?: NdefRecordLike[];
  };
}

interface NdefReaderLike extends EventTarget {
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  write: (
    message: { records: Array<{ recordType: string; data: string }> },
    options?: { signal?: AbortSignal }
  ) => Promise<void>;
}

interface NfcTapSheetProps {
  open: boolean;
  shareUrl: string;
  simulateMode?: boolean;
  onClose: () => void;
  onDecoded: (payload: DropPayload) => Promise<Connection | null> | void;
  onFallbackToQr: () => void;
  onSimulateReceive?: () => Promise<Connection | null> | void;
  onOpenConnection?: (conn: Connection) => void;
}

function decodeNdefRecord(record: NdefRecordLike): string | null {
  if (!record.data) return null;
  if (typeof record.data === 'string') return record.data;
  try {
    return new TextDecoder().decode(record.data);
  } catch {
    return null;
  }
}

const PEER_POSITIONS = [
  { id: 0, x: 52, y: 26, rotate: -7, path: 'M140 94 Q108 72 86 68' }, // upper-left
  { id: 1, x: 244, y: 22, rotate: 9, path: 'M186 92 Q218 68 238 64' }, // upper-right
  { id: 2, x: 256, y: 112, rotate: 11, path: 'M186 122 Q222 126 248 134' }, // lower-right
  { id: 3, x: 34, y: 116, rotate: -11, path: 'M138 124 Q102 128 72 138' }, // lower-left
] as const;

export function NfcTapSheet({
  open,
  shareUrl,
  simulateMode = false,
  onClose,
  onDecoded,
  onFallbackToQr,
  onSimulateReceive,
  onOpenConnection,
}: NfcTapSheetProps) {
  const [phase, setPhase] = useState<NfcPhase>('searching');
  const [activePeer, setActivePeer] = useState(0);
  const [mouthOpen, setMouthOpen] = useState(true);
  const [hasWritten, setHasWritten] = useState(false);
  const [receivedConn, setReceivedConn] = useState<Connection | null>(null);

  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;
  const drag = useExpandableSheet({ open, onClose });
  useWakeLock(open);

  // Cycle the playful peer phone highlight & O-mouth/smile animation while open.
  useEffect(() => {
    if (!open || phase === 'received') return;
    const stepTimer = window.setInterval(() => {
      setActivePeer((prev) => (prev + 1) % 4);
      setMouthOpen((prev) => !prev);
    }, 1050);
    return () => window.clearInterval(stepTimer);
  }, [open, phase]);

  // Real single-tap Web NFC transmit (write) + receive (scan) session.
  useEffect(() => {
    if (!open) return;
    setPhase('searching');
    setHasWritten(false);
    setReceivedConn(null);
    setActivePeer(0);
    setMouthOpen(true);

    if (simulateMode) {
      return;
    }

    const NdefCtor = (window as unknown as { NDEFReader?: new () => NdefReaderLike }).NDEFReader;
    if (typeof NdefCtor !== 'function') {
      setPhase('unsupported');
      return;
    }

    const ac = new AbortController();
    let closed = false;
    let ndef: NdefReaderLike;

    try {
      ndef = new NdefCtor();
    } catch {
      setPhase('error');
      return;
    }

    const onReading = (ev: Event) => {
      if (closed) return;
      const reading = ev as NdefReadingEventLike;
      const records = reading.message?.records ?? [];
      for (const rec of records) {
        if (rec.recordType !== 'url' && rec.recordType !== 'text') continue;
        const raw = decodeNdefRecord(rec);
        if (!raw) continue;
        const parsed = decodeDropInput(raw);
        if (parsed) {
          closed = true;
          setPhase('received');
          vibrateNfcDone();
          Promise.resolve(onDecodedRef.current(parsed)).then((saved) => {
            if (saved) setReceivedConn(saved);
          });
          return;
        }
      }
      setPhase('error');
    };

    const onReadingError = () => {
      if (closed) return;
      setPhase('error');
    };

    ndef.addEventListener('reading', onReading);
    ndef.addEventListener('readingerror', onReadingError);

    // Start listening first so if the other phone taps first we catch their card,
    // and write our card simultaneously so one tap exchanges both ways.
    const startSession = async () => {
      const scanPromise = ndef.scan({ signal: ac.signal }).catch(() => {
        // Some devices throw if scan isn't granted yet; write still proceeds.
      });

      try {
        await ndef.write(
          { records: [{ recordType: 'url', data: shareUrl }] },
          { signal: ac.signal }
        );
        if (closed) return;
        setHasWritten(true);
        setPhase('sent_listening');
        setMouthOpen(false);
        vibrateNfcDone();
      } catch (err) {
        if (closed) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        ac.abort();
        setPhase('error');
      }

      await scanPromise;
    };

    void startSession();

    return () => {
      closed = true;
      ac.abort();
      ndef.removeEventListener('reading', onReading);
      ndef.removeEventListener('readingerror', onReadingError);
    };
  }, [open, shareUrl, simulateMode]);

  if (!open) return null;

  const heading =
    phase === 'received'
      ? 'Card received!'
      : phase === 'sent_listening'
        ? 'Card sent!'
        : phase === 'unsupported'
          ? 'NFC not supported'
          : phase === 'error'
            ? 'NFC error'
            : 'Looking for phones';

  const subheading =
    phase === 'received'
      ? 'Opening their Connect card to unlock…'
      : phase === 'sent_listening'
        ? 'Hold close so their card comes back in the same tap.'
        : phase === 'unsupported'
          ? 'This browser or device does not support Web NFC. Share with QR instead.'
          : phase === 'error'
            ? 'Enable NFC on Android Chrome, or share with QR instead.'
            : 'Hold two phones close to transmit & receive in one tap.';

  const isUnsupported = phase === 'unsupported';
  const isError = phase === 'error';
  const isSending = phase === 'sent_listening';
  const isReceiving = phase === 'received';
  const isSuccess = isSending || isReceiving;
  const isBadState = isError || isUnsupported;
  const phoneAnimClass = isReceiving
    ? 'ft-nfc-receiving'
    : isSending
      ? 'ft-nfc-sending'
      : isError
        ? 'ft-nfc-shake'
        : isUnsupported
          ? ''
          : 'ft-nfc-bob';
  const strokeAccent = isSuccess
    ? 'var(--ft-success)'
    : isUnsupported
      ? 'var(--ft-fg-muted)'
      : isError
        ? 'var(--ft-warning)'
        : 'var(--ft-accent)';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center animate-ft-backdrop"
      onClick={onClose}
    >
      <div
        ref={drag.sheetRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...drag.panelStyle,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet relative w-full max-w-md rounded-t-[28px] border-t border-x shadow-2xl px-6 pt-5 pb-6 animate-ft-sheet-up"
      >
        <SheetGrabber drag={drag} />

        {/* Top row: BETA badge + close button */}
        <div className="flex items-center justify-between pt-2 mb-1">
          <span
            style={{
              backgroundColor: 'var(--ft-accent-soft)',
              color: 'var(--ft-accent)',
              borderColor: 'color-mix(in srgb, var(--ft-accent) 30%, transparent)',
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono-tech text-[9px] font-semibold uppercase tracking-wider"
          >
            NFC · Beta
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close NFC sheet"
            className="p-1.5 -mr-1.5 rounded-full hover:bg-black/5 transition"
          >
            <X className="w-4 h-4 opacity-70" />
          </button>
        </div>

        {/* Playful Animated Discovery Illustration (Connect theme tokens) */}
        <div className="w-full flex items-center justify-center py-2 select-none">
          <svg
            viewBox="0 0 326 205"
            className="w-full max-w-[300px] h-auto overflow-visible"
            aria-hidden="true"
          >
            {/* Warm organic blob behind the central phone */}
            <path
              className="ft-nfc-blob"
              d="M126 70 C156 50, 210 56, 218 96 C226 138, 198 176, 152 174 C108 172, 92 140, 98 104 C102 82, 112 78, 126 70 Z"
              fill={
                isSuccess
                  ? 'var(--ft-success)'
                  : isUnsupported
                    ? 'var(--ft-line)'
                    : isError
                      ? 'var(--ft-warning)'
                      : '#E85D3F'
              }
              fillOpacity={isUnsupported ? 0.5 : 0.88}
            />

            {/* Dotted curved connection paths */}
            {PEER_POSITIONS.map((peer) => {
              const lit = isSuccess || (!isBadState && activePeer === peer.id);
              const flowClass = isSending
                ? 'ft-nfc-flow-out'
                : isReceiving
                  ? 'ft-nfc-flow-in'
                  : '';
              return (
                <path
                  key={`line-${peer.id}`}
                  d={peer.path}
                  fill="none"
                  stroke={strokeAccent}
                  strokeWidth={lit ? 2.2 : 1.5}
                  strokeDasharray="2 5"
                  strokeLinecap="round"
                  opacity={isUnsupported ? 0.25 : lit ? 0.95 : 0.45}
                  className={flowClass}
                  style={{ transition: 'opacity 260ms ease, stroke-width 260ms ease' }}
                />
              );
            })}

            {/* Surrounding 4 tilted phone outlines */}
            {PEER_POSITIONS.map((peer) => {
              const lit = isSuccess || (!isBadState && activePeer === peer.id);
              return (
                <g
                  key={`peer-${peer.id}`}
                  transform={`translate(${peer.x}, ${peer.y}) rotate(${peer.rotate}, 18, 30)`}
                >
                  <rect
                    width="36"
                    height="58"
                    rx="7"
                    fill={lit ? 'var(--ft-surface-raised)' : 'transparent'}
                    stroke={strokeAccent}
                    strokeWidth={lit ? 2.4 : 1.6}
                    strokeDasharray={lit ? 'none' : '4 3.5'}
                    opacity={isUnsupported ? 0.35 : lit ? 1 : 0.65}
                    style={{ transition: 'all 260ms ease' }}
                  />
                  {lit && (
                    <>
                      <rect
                        x="12"
                        y="6"
                        width="12"
                        height="2.2"
                        rx="1.1"
                        fill={strokeAccent}
                      />
                      <rect
                        x="11"
                        y="50"
                        width="14"
                        height="2.2"
                        rx="1.1"
                        fill={strokeAccent}
                        opacity="0.6"
                      />
                    </>
                  )}
                </g>
              );
            })}

            {/* Outer positioning wrapper so CSS keyframes never override translate(132, 68) */}
            <g transform="translate(132, 68)">
              <g className={phoneAnimClass}>
                {/* Side grips / ears */}
                <circle cx="0" cy="30" r="4" fill={strokeAccent} />
                <circle cx="62" cy="30" r="4" fill={strokeAccent} />

                {/* Phone body */}
                <rect
                  x="1"
                  y="0"
                  width="60"
                  height="92"
                  rx="13"
                  fill="var(--ft-surface-raised)"
                  stroke={strokeAccent}
                  strokeWidth="3.2"
                  strokeDasharray={isUnsupported ? '6 4' : 'none'}
                />

                {/* Top speaker bar */}
                <rect
                  x="23"
                  y="8"
                  width="16"
                  height="3.2"
                  rx="1.6"
                  fill={strokeAccent}
                />

                {/* Cute dot eyes */}
                <circle cx="22" cy="35" r="2.6" fill="var(--ft-fg)" opacity={isUnsupported ? 0.45 : 1} />
                <circle cx="40" cy="35" r="2.6" fill="var(--ft-fg)" opacity={isUnsupported ? 0.45 : 1} />

                {/* Mouth: state-specific expression */}
                {isBadState ? (
                  <path
                    d="M25 49 Q31 43 37 49"
                    fill="none"
                    stroke="var(--ft-fg)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    opacity={isUnsupported ? 0.55 : 1}
                  />
                ) : isSuccess || !mouthOpen ? (
                  <path
                    d="M25 44 Q31 51 37 44"
                    fill="none"
                    stroke="var(--ft-fg)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                ) : (
                  <ellipse cx="31" cy="46" rx="3" ry="3.8" fill="var(--ft-fg)" />
                )}

                {/* Bottom status badge (wrapped so animation never overrides translate) */}
                <g transform="translate(31, 74)">
                  {isReceiving ? (
                    <g className="ft-nfc-check">
                      <circle r="9" fill="var(--ft-success)" />
                      <path
                        d="M-3.8 0.2 L-1.2 3 L4 -3"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ) : isSending ? (
                    <g className="ft-nfc-check">
                      <circle r="9" fill="var(--ft-accent)" />
                      <path
                        d="M0 4 V-3.5 M-3.5 0 L0 -3.5 L3.5 0"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ) : isUnsupported ? (
                    <g>
                      <circle r="9" fill="none" stroke="var(--ft-fg-muted)" strokeWidth="2.2" />
                      <line x1="-6" y1="6" x2="6" y2="-6" stroke="var(--ft-fg-muted)" strokeWidth="2.2" strokeLinecap="round" />
                    </g>
                  ) : isError ? (
                    <g className="ft-nfc-check">
                      <circle r="9" fill="var(--ft-warning)" />
                      <line x1="0" y1="-4" x2="0" y2="1.2" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
                      <circle cx="0" cy="4.4" r="1.2" fill="#FFFFFF" />
                    </g>
                  ) : (
                    <path
                      d="M-5 0 H5 M0 -5 V5"
                      stroke="#E14B32"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  )}
                </g>
              </g>
            </g>
          </svg>
        </div>

        {/* Heading, Subheading & Beta note */}
        <div className="text-center space-y-1.5 mt-1">
          <h2
            style={{ color: isSuccess ? 'var(--ft-success)' : 'var(--ft-accent)' }}
            className="font-display text-2xl leading-tight tracking-tight"
          >
            {heading}
          </h2>
          <p
            style={{ color: 'var(--ft-fg-muted)' }}
            className="text-xs leading-relaxed max-w-[260px] mx-auto"
          >
            {subheading}
          </p>
        </div>

        {/* Status pills showing both Transmit & Receive progress in a single tap */}
        {!isBadState && (
          <div className="flex items-center justify-center gap-2 mt-3">
            <span
              style={{
                backgroundColor:
                  hasWritten || isSuccess ? 'var(--ft-success-bg)' : 'var(--ft-surface-raised)',
                borderColor:
                  hasWritten || isSuccess ? 'var(--ft-success-border)' : 'var(--ft-line)',
                color: hasWritten || isSuccess ? 'var(--ft-success)' : 'var(--ft-fg-muted)',
              }}
              className="px-2.5 py-1 rounded-full border font-mono-tech text-[10px]"
            >
              {hasWritten || isSuccess ? '✓ Sent' : '↑ Send ready'}
            </span>
            <span
              style={{
                backgroundColor:
                  phase === 'received' ? 'var(--ft-success-bg)' : 'var(--ft-surface-raised)',
                borderColor:
                  phase === 'received' ? 'var(--ft-success-border)' : 'var(--ft-line)',
                color: phase === 'received' ? 'var(--ft-success)' : 'var(--ft-fg-muted)',
              }}
              className="px-2.5 py-1 rounded-full border font-mono-tech text-[10px]"
            >
              {phase === 'received' ? '✓ Received' : '↓ Listening'}
            </span>
          </div>
        )}

        {/* Minimal received connection card (integrated right in NFC sheet — no QR step) */}
        {phase === 'received' && receivedConn && (
          <button
            type="button"
            onClick={() => onOpenConnection?.(receivedConn)}
            style={{
              backgroundColor: 'var(--ft-surface-raised)',
              borderColor: 'var(--ft-success-border)',
              color: 'var(--ft-fg)',
            }}
            className="mt-4 w-full rounded-2xl border p-3.5 text-left flex items-center justify-between gap-3 hover:brightness-[0.98] active:scale-[0.99] transition"
          >
            <div className="min-w-0 flex items-center gap-2.5">
              <span
                style={{
                  backgroundColor: 'var(--ft-success-bg)',
                  color: 'var(--ft-success)',
                }}
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-lg leading-tight truncate">{receivedConn.name}</p>
                <p
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="text-xs truncate mt-0.5"
                >
                  {receivedConn.headline || receivedConn.eventTitle}
                </p>
              </div>
            </div>
            <span
              style={{ color: 'var(--ft-accent)' }}
              className="text-xs font-medium inline-flex items-center gap-0.5 shrink-0"
            >
              View
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>
        )}

        {/* Demo preview controls (only visible when launched from Test UI — styled to match app theme) */}
        {simulateMode && (
          <div className="grid grid-cols-3 gap-2 mt-4">
            <button
              type="button"
              onClick={() => {
                vibrateNfcDone();
                setHasWritten(true);
                setReceivedConn(null);
                setPhase('sent_listening');
              }}
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="h-9 rounded-xl border text-xs font-medium hover:brightness-95 active:scale-[0.99] transition"
            >
              Send
            </button>
            <button
              type="button"
              onClick={async () => {
                vibrateNfcDone();
                setHasWritten(true);
                setPhase('received');
                if (onSimulateReceive) {
                  const saved = await Promise.resolve(onSimulateReceive());
                  if (saved) setReceivedConn(saved);
                }
              }}
              style={{
                backgroundColor: 'var(--ft-accent)',
                borderColor: 'var(--ft-accent)',
                color: 'var(--ft-bg)',
              }}
              className="h-9 rounded-xl border text-xs font-medium hover:brightness-95 active:scale-[0.99] transition"
            >
              Receive
            </button>
            <button
              type="button"
              onClick={() => {
                setReceivedConn(null);
                setPhase('error');
              }}
              style={{
                backgroundColor: 'var(--ft-warning-bg)',
                borderColor: 'var(--ft-warning-border)',
                color: 'var(--ft-warning)',
              }}
              className="h-9 rounded-xl border text-xs font-medium hover:brightness-95 active:scale-[0.99] transition"
            >
              Error
            </button>
          </div>
        )}

        {/* Underlined Action Link matching the reference card */}
        <div className="text-center mt-4 pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onClick={() => {
              vibrateTap();
              onFallbackToQr();
            }}
            style={{ color: 'var(--ft-accent)' }}
            className="text-xs font-medium underline decoration-[#E14B32] decoration-2 underline-offset-4 hover:opacity-80 transition"
          >
            Friend doesn&apos;t have NFC? Use QR
          </button>
        </div>
      </div>
    </div>
  );
}
