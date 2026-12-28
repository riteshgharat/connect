import { useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileUp,
  FlaskConical,
  GitMerge,
  Nfc,
  QrCode,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { isDirectEventId, type ConnectEvent, type Connection, type UserProfile } from '../db/database';
import { computeEventHash } from '../lib/eventMatch';
import {
  applyDemoProfile,
  buildSampleIcsContent,
  clearAllMockData,
  createMockDropPayload,
  DEMO_PROFILES,
  seedMockTestData,
  simulateActiveEventEndingNow,
  simulateSampleIcsImport,
} from '../lib/mockData';
import {
  buildDropUrl,
  decodeDropInput,
  encodeDropPayload,
  type DropPayload,
} from '../lib/validation';
import type { AppTab } from './BottomNav';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

interface TestDemoPanelProps {
  profile?: UserProfile;
  events: ConnectEvent[];
  connections: Connection[];
  notificationsCount: number;
  activeEvent?: ConnectEvent;
  onSimulateDrop: (payload: DropPayload, mode?: 'qr' | 'nfc') => void;
  onNavigateTab: (tab: AppTab) => void;
  onOpenWrapped: (ev: ConnectEvent) => void;
  onPreviewInviteToast: (payload: DropPayload) => void;
  onOpenNfcPreview?: () => void;
}

export function TestDemoPanel({
  profile,
  events,
  connections,
  notificationsCount,
  activeEvent,
  onSimulateDrop,
  onNavigateTab,
  onOpenWrapped,
  onPreviewInviteToast,
  onOpenNfcPreview,
}: TestDemoPanelProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [qrResult, setQrResult] = useState<string | null>(null);
  const drag = useExpandableSheet({ open, onClose: () => setOpen(false) });

  const directCount = connections.filter((c) => isDirectEventId(c.eventId)).length;
  const pendingCount = connections.filter((c) => c.handshakeStatus !== 'mutual').length;
  const pastEvent = events.find((e) => e.status === 'past');

  const flash = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus((cur) => (cur === msg ? null : cur)), 3200);
  };

  const runQrSelfTest = async () => {
    if (!profile) {
      setQrResult('Load mock data first to test QR encoding.');
      return;
    }
    try {
      const token = encodeDropPayload(
        profile,
        's-selftest',
        activeEvent
          ? {
              id: activeEvent.id,
              title: activeEvent.title,
              eventHash: activeEvent.eventHash,
              startAt: activeEvent.startAt,
              url: activeEvent.eventUrl,
            }
          : undefined,
        { hs: 'hs-selftest' },
        { compact: true }
      );
      const url = buildDropUrl(token);
      const canvas = document.createElement('canvas');
      await QRCode.toCanvas(canvas, url, {
        scale: 4,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#141413', light: '#FFFFFF' },
      });
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(img.data, img.width, img.height);
      const payload = decoded ? decodeDropInput(decoded.data) : null;
      const hash = activeEvent
        ? activeEvent.eventHash ||
          computeEventHash(activeEvent.title, activeEvent.startAt, activeEvent.eventUrl)
        : 'direct';
      if (payload) {
        setQrResult(
          `PASS · ${url.length} chars · ${canvas.width}px · event=${payload.e?.id ?? 'direct'} (local=${hash})`
        );
      } else {
        setQrResult(`FAIL · jsQR could not decode (${url.length} chars)`);
      }
    } catch (err) {
      setQrResult(`ERROR · ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const downloadSampleIcs = () => {
    const blob = new Blob([buildSampleIcsContent(12)], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'connect-demo-invite.ics';
    a.click();
    URL.revokeObjectURL(url);
    flash('Downloaded connect-demo-invite.ics');
  };

  const btnCls =
    'w-full px-3 py-2 rounded-xl border text-left text-xs font-medium flex items-center gap-2 hover:brightness-95 transition';
  const btnStyle = {
    backgroundColor: 'var(--ft-surface-raised)',
    borderColor: 'var(--ft-line)',
    color: 'var(--ft-fg)',
  };

  return (
    <>
      {/* Floating Demo Launcher (local test branch only) */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Test Demo UI"
        style={{
          backgroundColor: 'var(--ft-accent)',
          color: 'var(--ft-bg)',
        }}
        className="fixed bottom-20 right-3 z-40 h-9 px-3 rounded-full shadow-lg font-mono-tech text-[11px] font-medium inline-flex items-center gap-1.5 hover:brightness-110 transition"
      >
        <FlaskConical className="w-3.5 h-3.5" />
        Test UI
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-ft-backdrop"
          onClick={() => setOpen(false)}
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
            className="liquid-sheet relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pb-5 pt-6 space-y-4 max-h-[90dvh] overflow-y-auto animate-ft-sheet-up"
          >
            <SheetGrabber drag={drag} />
            <div
              className="flex items-start justify-between gap-2 touch-none select-none"
            >
              <div>
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Branch: test/live-demo-ui · Local only
                </p>
                <h2 className="font-display text-2xl leading-tight">Live Test Demo UI</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close test panel"
                className="p-1.5 rounded-full hover:bg-black/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Live DB Diagnostics */}
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-xl border p-3 font-mono-tech text-[10px] grid grid-cols-3 gap-2"
            >
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>Events</div>
                <div className="text-sm font-semibold">{events.length}</div>
              </div>
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>People</div>
                <div className="text-sm font-semibold">{connections.length}</div>
              </div>
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>Direct</div>
                <div className="text-sm font-semibold">{directCount}</div>
              </div>
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>Pending</div>
                <div className="text-sm font-semibold">{pendingCount}</div>
              </div>
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>Notifs</div>
                <div className="text-sm font-semibold">{notificationsCount}</div>
              </div>
              <div>
                <div style={{ color: 'var(--ft-fg-muted)' }}>Profile</div>
                <div className="text-sm font-semibold">{profile ? 'Ready' : 'Empty'}</div>
              </div>
            </div>

            {status && (
              <div
                style={{
                  backgroundColor: 'var(--ft-success-bg)',
                  color: 'var(--ft-success)',
                  borderColor: 'var(--ft-success-border)',
                }}
                className="rounded-xl border px-3 py-2 text-xs font-mono-tech"
              >
                {status}
              </div>
            )}

            {/* 1. Mock Data & Device Profile Switcher (2-device testing) */}
            <div className="space-y-2">
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider"
              >
                1 · Device Profile (for 2-device testing)
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_PROFILES.map((p) => {
                  const isActive = profile?.name === p.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={async () => {
                        await applyDemoProfile(p.name);
                        flash(`Switched this device to ${p.name}`);
                      }}
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--ft-accent-soft)',
                              borderColor: 'var(--ft-accent)',
                              color: 'var(--ft-fg)',
                            }
                          : btnStyle
                      }
                      className="px-2.5 py-2 rounded-xl border text-left transition hover:brightness-95"
                    >
                      <div className="text-xs font-semibold truncate">{p.name}</div>
                      <div
                        style={{ color: 'var(--ft-fg-muted)' }}
                        className="font-mono-tech text-[9px] truncate"
                      >
                        {p.socials.email}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[9px] leading-relaxed">
                Tip: Open <code className="opacity-90">?profile=ritesh</code> on Phone A and{' '}
                <code className="opacity-90">?profile=maya</code> on Phone B to switch instantly.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await seedMockTestData(profile?.name);
                    flash('Loaded full mock dataset!');
                    setOpen(false);
                  }}
                  style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                  className="h-10 px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition"
                >
                  <Database className="w-3.5 h-3.5" />
                  Load Mock Data
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await clearAllMockData();
                    flash('Database cleared (empty onboarding).');
                    setOpen(false);
                  }}
                  style={btnStyle}
                  className="h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#E14B32]" />
                  Reset Empty DB
                </button>
              </div>
            </div>

            {/* 2. Event Matching & Handshake Flows */}
            <div className="space-y-1.5">
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider"
              >
                2 · Simulate QR / NFC Drops
              </p>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('same-hash', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-success)' }} />
                Same Event (Tier 2 Hash Match)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('fuzzy-typo', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <GitMerge className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                Typo Event (&ldquo;AI Bilders Summet&rdquo; Fuzzy Match)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('uncreated-event', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <CalendarPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                Uncreated Event (defaults to Add event)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('direct', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                Direct Connection (no event)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('repeat-meeting', activeEvent), 'nfc');
                  setOpen(false);
                }}
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-success)' }} />
                Repeat Meeting (same person, 2nd event)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('name-collision', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-warning)' }} />
                Name Collision Guard (different &ldquo;Aarav&rdquo;)
              </button>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onSimulateDrop(createMockDropPayload('merge-new-details', activeEvent), 'qr');
                  setOpen(false);
                }}
              >
                <GitMerge className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                Update Saved Contact (Merge new details)
              </button>
            </div>

            {/* 3. .ics, Lifecycle & Invite Toast */}
            <div className="space-y-1.5">
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider"
              >
                3 · .ics, Lifecycle &amp; Onboarding Invite
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  style={btnStyle}
                  className={btnCls}
                  onClick={async () => {
                    const ev = await simulateSampleIcsImport();
                    onNavigateTab('events');
                    flash(ev ? `Imported: ${ev.title}` : 'Import failed');
                    setOpen(false);
                  }}
                >
                  <FileUp className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                  Import .ics
                </button>
                <button type="button" style={btnStyle} className={btnCls} onClick={downloadSampleIcs}>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Save .ics
                </button>
              </div>
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={async () => {
                  const ended = await simulateActiveEventEndingNow();
                  onNavigateTab('events');
                  flash(ended ? `Ended "${ended}" → Wrapped ready!` : 'No live event to end.');
                  setOpen(false);
                }}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-warning)' }} />
                End Active Event Now (test Wrapped + Rollover)
              </button>
              {onOpenNfcPreview && (
                <button
                  type="button"
                  style={btnStyle}
                  className={btnCls}
                  onClick={() => {
                    onOpenNfcPreview();
                    setOpen(false);
                  }}
                >
                  <Nfc className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                  <span>Preview NFC Tap Sheet (Beta Animation)</span>
                </button>
              )}
              <button
                type="button"
                style={btnStyle}
                className={btnCls}
                onClick={() => {
                  onPreviewInviteToast(createMockDropPayload('uncreated-event', activeEvent));
                  setOpen(false);
                }}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                Preview Incoming Invite Toast
              </button>
              {pastEvent && (
                <button
                  type="button"
                  style={btnStyle}
                  className={btnCls}
                  onClick={() => {
                    onOpenWrapped(pastEvent);
                    setOpen(false);
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-success)' }} />
                  Open Wrapped ({pastEvent.title})
                </button>
              )}
            </div>

            {/* 4. In-Browser QR Self-Test */}
            <div className="space-y-1.5">
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider"
              >
                4 · Live QR Encode / Decode Self-Test
              </p>
              <button type="button" style={btnStyle} className={btnCls} onClick={() => void runQrSelfTest()}>
                <QrCode className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                Run QRCode → jsQR → decodeDropInput
              </button>
              {qrResult && (
                <p
                  style={{
                    backgroundColor: 'var(--ft-surface)',
                    borderColor: qrResult.startsWith('PASS')
                      ? 'var(--ft-success-border)'
                      : 'var(--ft-warning-border)',
                    color: qrResult.startsWith('PASS') ? 'var(--ft-success)' : 'var(--ft-warning)',
                  }}
                  className="rounded-xl border px-3 py-2 font-mono-tech text-[10px] break-words"
                >
                  {qrResult}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
