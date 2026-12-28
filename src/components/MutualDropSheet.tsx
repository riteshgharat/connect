import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ExternalLink,
  GitMerge,
  Github,
  Globe,
  Linkedin,
  Lock,
  Mail,
  MessageCircle,
  X,
} from 'lucide-react';
import { XIcon } from './ui/XIcon';
import {
  DIRECT_EVENT_ID,
  DIRECT_EVENT_TITLE,
  resolveProfileForEvent,
  type ConnectEvent,
  type Connection,
  type UserProfile,
} from '../db/database';
import {
  buildDropUrl,
  encodeDropPayload,
  formatSocialUrl,
  generateHandshakeId,
  maskName,
  sanitizeExternalUrl,
  type DropPayload,
} from '../lib/validation';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateNfcDone } from '../lib/haptics';
import { findMatchingEvent } from '../lib/eventMatch';
import { findExistingConnection, planConnectionMerge } from '../lib/connectionMerge';
import { TicketButton } from './ui/TicketButton';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

interface MutualDropSheetProps {
  incoming: DropPayload | null;
  myProfile: UserProfile;
  events: ConnectEvent[];
  connections: Connection[];
  activeEvent?: ConnectEvent;
  sessionId: string;
  shareMode: 'qr' | 'nfc';
  expectedHandshakeId?: string;
  onClose: () => void;
  onQueueIncoming?: (payload: DropPayload, handshakeId: string, eventId?: string) => Promise<void>;
  onSetDefaultEvent?: (eventId: string) => void | Promise<void>;
  onMergeConnection: (existingId: string, payload: DropPayload) => Promise<void>;
  onSaveAndReciprocate: (
    note: string,
    quickTags: string[],
    handshakeId: string,
    eventId?: string
  ) => Promise<void>;
}

const QUICK_TOPICS = ['AI / Agents', 'Hardware', 'Hackathon Collab', 'Hiring / Gigs', 'Open Source'];

export function MutualDropSheet({
  incoming,
  myProfile,
  events,
  connections,
  activeEvent,
  sessionId,
  shareMode,
  expectedHandshakeId,
  onClose,
  onQueueIncoming,
  onSetDefaultEvent,
  onMergeConnection,
  onSaveAndReciprocate,
}: MutualDropSheetProps) {
  const [note, setNote] = useState('');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [unlocked, setUnlocked] = useState(false);
  const [returnQr, setReturnQr] = useState('');
  const [mergeStatus, setMergeStatus] = useState<'idle' | 'merging' | 'merged'>('idle');
  const drag = useExpandableSheet({ open: Boolean(incoming), onClose });
  const [eventSelection, setEventSelection] = useState<{ sheetKey: string; eventId: string }>({
    sheetKey: '',
    eventId: '',
  });

  const sheetKey = incoming
    ? `${incoming.sid}|${incoming.hs ?? ''}|${expectedHandshakeId ?? ''}`
    : '';
  // Keep one stable handshake ID per drop session when scanning a static QR
  // that carries no `hs`, so queue, Return QR, display, and save all agree.
  const fallbackHsRef = useRef<{ key: string; hs: string }>({ key: '', hs: '' });
  if (!incoming) {
    fallbackHsRef.current = { key: '', hs: '' };
  } else if (fallbackHsRef.current.key !== sheetKey) {
    fallbackHsRef.current = {
      key: sheetKey,
      hs: incoming.hs || expectedHandshakeId || generateHandshakeId(),
    };
  }
  const effectiveHs = incoming ? fallbackHsRef.current.hs : '';
  const pickedEventId = eventSelection.sheetKey === sheetKey ? eventSelection.eventId : '';

  // Capture connections from before this drop is auto-queued so the freshly
  // created pending record is never mistaken for a pre-existing profile.
  const preexistingConnectionsRef = useRef<{ key: string; list: Connection[] }>({
    key: '',
    list: [],
  });
  if (!incoming) {
    preexistingConnectionsRef.current = { key: '', list: [] };
  } else if (preexistingConnectionsRef.current.key !== sheetKey) {
    preexistingConnectionsRef.current = { key: sheetKey, list: connections };
  }
  const preexistingConnections =
    incoming && preexistingConnectionsRef.current.key === sheetKey
      ? preexistingConnectionsRef.current.list
      : connections;

  const existingMatch = useMemo(
    () =>
      incoming
        ? findExistingConnection(
            preexistingConnections,
            incoming,
            incoming.hs || expectedHandshakeId
          )
        : null,
    [incoming, preexistingConnections, expectedHandshakeId]
  );
  const existingConnection = useMemo(() => {
    if (!existingMatch) return null;
    return connections.find((c) => c.id === existingMatch.connection.id) ?? existingMatch.connection;
  }, [connections, existingMatch]);
  const mergePlan = useMemo(
    () => (incoming && existingConnection ? planConnectionMerge(existingConnection, incoming) : null),
    [incoming, existingConnection]
  );

  const matchedIncoming = useMemo(
    () => (incoming?.e ? findMatchingEvent(events, incoming.e) : null),
    [events, incoming?.e]
  );

  const defaultEventId = useMemo(() => {
    // 1. Prefer a smart match (exact ID, alias, canonical URL/key, or fuzzy title).
    if (matchedIncoming) return matchedIncoming.event.id;
    // 2. If sender shared an event and we have no match, default to adding/using their event
    //    rather than silently filing under an unrelated or stale local event.
    if (incoming?.e?.id) return incoming.e.id;
    // 3. Otherwise use our active local event if present; else explicit Direct Connection.
    const localIds = new Set(events.map((ev) => ev.id));
    if (activeEvent?.id && localIds.has(activeEvent.id)) return activeEvent.id;
    return DIRECT_EVENT_ID;
  }, [events, activeEvent?.id, incoming?.e?.id, matchedIncoming]);

  const pickedEventAvailable =
    Boolean(pickedEventId) &&
    (pickedEventId === DIRECT_EVENT_ID ||
      events.some((ev) => ev.id === pickedEventId) ||
      incoming?.e?.id === pickedEventId);
  const effectiveEventId = pickedEventAvailable ? pickedEventId : defaultEventId;

  const selectedLocalEvent = events.find((ev) => ev.id === effectiveEventId);
  const selectedEventContext = useMemo(() => {
    if (effectiveEventId === DIRECT_EVENT_ID) return undefined;
    if (selectedLocalEvent) {
      return {
        id: selectedLocalEvent.id,
        title: selectedLocalEvent.title,
        eventHash: selectedLocalEvent.eventHash,
        desc: selectedLocalEvent.description,
        v: selectedLocalEvent.venue,
        tags: selectedLocalEvent.tags,
        startAt: selectedLocalEvent.startAt,
        endAt: selectedLocalEvent.endAt,
        url: selectedLocalEvent.eventUrl ?? selectedLocalEvent.lumaUrl,
      };
    }
    if (incoming?.e?.id === effectiveEventId) return incoming.e;
    if (activeEvent?.id === effectiveEventId) {
      return {
        id: activeEvent.id,
        title: activeEvent.title,
        eventHash: activeEvent.eventHash,
        desc: activeEvent.description,
        v: activeEvent.venue,
        tags: activeEvent.tags,
        startAt: activeEvent.startAt,
        endAt: activeEvent.endAt,
        url: activeEvent.eventUrl ?? activeEvent.lumaUrl,
      };
    }
    return undefined;
  }, [selectedLocalEvent, incoming?.e, activeEvent, effectiveEventId]);

  const eventOptions = useMemo(() => {
    const list = events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      cardOverride: Boolean(ev.cardOverride),
    }));
    // Keep the incoming remote event selectable when it has no strong local match
    // (or when the user wants to split a fuzzy match into a separate event).
    if (
      incoming?.e?.id &&
      !list.some((ev) => ev.id === incoming.e!.id) &&
      (!matchedIncoming || matchedIncoming.reason === 'fuzzy')
    ) {
      list.unshift({
        id: incoming.e.id,
        title: `Add event: ${incoming.e.title}`,
        cardOverride: false,
      });
    }
    if (effectiveEventId && effectiveEventId !== DIRECT_EVENT_ID && !list.some((ev) => ev.id === effectiveEventId)) {
      const fallbackTitle =
        incoming?.e?.id === effectiveEventId
          ? `Add event: ${incoming.e.title}`
          : activeEvent?.id === effectiveEventId
            ? activeEvent.title
            : '';
      if (fallbackTitle) {
        list.unshift({
          id: effectiveEventId,
          title: fallbackTitle,
          cardOverride: Boolean(
            activeEvent?.id === effectiveEventId && activeEvent.cardOverride
          ),
        });
      }
    }
    list.push({
      id: DIRECT_EVENT_ID,
      title: DIRECT_EVENT_TITLE,
      cardOverride: false,
    });
    return list;
  }, [events, effectiveEventId, incoming?.e, activeEvent, matchedIncoming]);

  const effectiveProfile = useMemo(
    () =>
      incoming ? resolveProfileForEvent(myProfile, selectedLocalEvent ?? activeEvent) : myProfile,
    [incoming, myProfile, selectedLocalEvent, activeEvent]
  );

  useWakeLock(Boolean(incoming));

  useEffect(() => {
    setNote('');
    setSelectedTopics([]);
    setEventSelection({ sheetKey: '', eventId: '' });
    setMergeStatus('idle');
    if (!incoming) {
      setUnlocked(false);
      setReturnQr('');
      return;
    }

    // If this incoming QR already has ack=true matching an initiated handshake, unlock right away!
    const autoUnlocked = Boolean(incoming.ack && expectedHandshakeId && incoming.hs === expectedHandshakeId);
    setUnlocked(autoUnlocked);

    if (autoUnlocked) {
      vibrateNfcDone();
      onSaveAndReciprocate('', [], effectiveHs, defaultEventId || undefined).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.sid, incoming?.hs, expectedHandshakeId]);

  // Queue incoming pass locally right away so it is never lost, and keep the
  // pending record's event in sync when the user changes it in the sheet.
  useEffect(() => {
    if (!incoming) return;
    const autoUnlocked = Boolean(incoming.ack && expectedHandshakeId && incoming.hs === expectedHandshakeId);
    if (autoUnlocked) return;
    onQueueIncoming?.(incoming, effectiveHs, effectiveEventId || undefined).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.sid, incoming?.hs, expectedHandshakeId, effectiveEventId]);

  // Generate Person B's Return QR for the selected event so Person A can scan
  // back with zero taps; regenerates whenever the event selection changes.
  useEffect(() => {
    if (!incoming) {
      setReturnQr('');
      return;
    }
    let cancelled = false;
    const token = encodeDropPayload(
      effectiveProfile,
      sessionId,
      selectedEventContext,
      { hs: effectiveHs, ack: true },
      { compact: true }
    );
    QRCode.toDataURL(buildDropUrl(token), {
      scale: 6,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then((qr) => {
        if (!cancelled) setReturnQr(qr);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.sid, incoming?.hs, expectedHandshakeId, effectiveEventId, selectedEventContext, effectiveProfile]);

  if (!incoming) return null;

  const eventLabel =
    effectiveEventId === DIRECT_EVENT_ID
      ? DIRECT_EVENT_TITLE
      : selectedLocalEvent?.title ||
        (incoming.e?.id === effectiveEventId ? incoming.e.title : '') ||
        activeEvent?.title ||
        incoming.e?.title ||
        DIRECT_EVENT_TITLE;

  const existingPortfolio = existingConnection
    ? sanitizeExternalUrl(existingConnection.portfolioUrl)
    : undefined;
  const existingGithub = existingConnection
    ? formatSocialUrl('github', existingConnection.socials.github)
    : undefined;
  const existingX = existingConnection
    ? formatSocialUrl('x', existingConnection.socials.x)
    : undefined;
  const existingLinkedin = existingConnection
    ? formatSocialUrl('linkedin', existingConnection.socials.linkedin)
    : undefined;
  const existingEmail = existingConnection?.socials.email?.trim();
  const existingWhatsapp = existingConnection?.socials.whatsapp?.replace(/[^\d+]/g, '');
  const existingLastMeetAt = existingConnection
    ? existingConnection.unlockedAt ?? existingConnection.createdAt
    : 0;
  const existingLastMeetLabel = existingConnection
    ? new Date(existingLastMeetAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) => (prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]));
  };

  const handleReciprocateAndUnlock = async () => {
    await onSaveAndReciprocate(note.trim(), selectedTopics, effectiveHs, effectiveEventId || undefined);
    // Commit default active event only on explicit confirm, never while browsing the dropdown.
    if (effectiveEventId && effectiveEventId !== DIRECT_EVENT_ID && effectiveEventId === incoming.e?.id) {
      void onSetDefaultEvent?.(effectiveEventId);
    }
    vibrateNfcDone();
    setUnlocked(true);
  };

  const handleMergeNewDetails = async () => {
    if (!incoming || !existingConnection || !mergePlan?.hasNew || mergeStatus === 'merging') return;
    setMergeStatus('merging');
    try {
      await onMergeConnection(existingConnection.id, incoming);
      setMergeStatus('merged');
    } catch {
      setMergeStatus('idle');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center animate-ft-backdrop">
      <div
        ref={drag.sheetRef}
        style={{
          ...drag.panelStyle,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pb-5 pt-6 space-y-4 max-h-[92dvh] overflow-y-auto animate-ft-sheet-up"
      >
        <SheetGrabber drag={drag} />
        <div className="flex items-center justify-end">
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-full hover:bg-black/5">
            <X className="w-4 h-4" />
          </button>
        </div>

        {existingConnection ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: 'var(--ft-success-bg)',
                    color: 'var(--ft-success)',
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono-tech text-[10px]"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {existingConnection.handshakeStatus === 'mutual' ? 'Saved profile' : 'Pending profile'}
                </span>
                <span
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="font-mono-tech text-[10px] inline-flex items-center gap-1"
                >
                  <CalendarDays className="w-3 h-3" />
                  Last met · {existingConnection.eventTitle || eventLabel} · {existingLastMeetLabel}
                </span>
              </div>
              <h2 className="font-display text-3xl leading-tight break-words">
                {existingConnection.name}
              </h2>
              {existingConnection.headline && (
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-sm">
                  {existingConnection.headline}
                </p>
              )}
            </div>

            {existingConnection.note && (
              <div
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-accent)',
                }}
                className="rounded-xl border-l-2 px-3 py-2 text-xs leading-relaxed"
              >
                {existingConnection.note}
              </div>
            )}

            {existingConnection.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {existingConnection.skills.map((skill) => (
                  <span
                    key={skill}
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-2.5 py-1 rounded-md border font-mono-tech text-[11px]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            )}

            {(existingPortfolio ||
              existingGithub ||
              existingX ||
              existingLinkedin ||
              existingEmail ||
              existingWhatsapp) && (
              <div className="flex flex-wrap gap-2">
                {existingPortfolio && (
                  <a
                    href={existingPortfolio}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <Globe className="w-3.5 h-3.5" style={{ color: 'var(--ft-accent)' }} />
                    Website
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
                {existingGithub && (
                  <a
                    href={existingGithub}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <Github className="w-3.5 h-3.5" />
                    GitHub
                  </a>
                )}
                {existingX && (
                  <a
                    href={existingX}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <XIcon className="w-3.5 h-3.5" />
                    X
                  </a>
                )}
                {existingLinkedin && (
                  <a
                    href={existingLinkedin}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <Linkedin className="w-3.5 h-3.5" />
                    LinkedIn
                  </a>
                )}
                {existingEmail && (
                  <a
                    href={`mailto:${encodeURIComponent(existingEmail)}`}
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                )}
                {existingWhatsapp && (
                  <a
                    href={`https://wa.me/${existingWhatsapp.replace(/^\+/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                )}
              </div>
            )}

            {(mergePlan?.hasNew || mergeStatus === 'merged') && (
              <div
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                }}
                className="rounded-xl border p-3 space-y-2"
              >
                {mergePlan?.hasNew ? (
                  <>
                    <p
                      style={{ color: 'var(--ft-fg-muted)' }}
                      className="font-mono-tech text-[10px] uppercase tracking-wider"
                    >
                      New details in this drop
                    </p>
                    {mergePlan.newFields.map((field) => (
                      <p key={field.key} className="text-[11px] leading-snug break-words">
                        <span style={{ color: 'var(--ft-accent)' }} className="font-medium">
                          + {field.label}:
                        </span>{' '}
                        {field.value}
                      </p>
                    ))}
                    <button
                      type="button"
                      onClick={() => void handleMergeNewDetails()}
                      disabled={mergeStatus === 'merging'}
                      style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                      className="w-full h-9 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition disabled:opacity-60"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      {mergeStatus === 'merging' ? 'Merging...' : 'Merge new details'}
                    </button>
                  </>
                ) : (
                  <p style={{ color: 'var(--ft-success)' }} className="text-[11px] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    New details merged into saved profile.
                  </p>
                )}
              </div>
            )}

            {returnQr && (
              <div
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  color: 'var(--ft-fg)',
                  borderColor: 'var(--ft-line)',
                }}
                className="rounded-2xl border p-3.5 text-center space-y-2"
              >
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Your QR · Share your info with them
                </p>
                <div className="inline-block p-1.5 bg-white rounded-xl border border-black/10">
                  <img src={returnQr} alt="Your Return QR code" className="w-40 h-40 block" />
                </div>
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">
                  Let <strong style={{ color: 'var(--ft-fg)' }}>{existingConnection.name}</strong> scan this to save your details.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
              className="w-full h-10 rounded-xl text-sm font-medium hover:brightness-95 transition"
            >
              Done
            </button>
          </div>
        ) : !unlocked ? (
          <>
            {/* Instant Return QR for frictionless double-scan */}
            {returnQr && (
              <div
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  color: 'var(--ft-fg)',
                  borderColor: 'var(--ft-line)',
                }}
                className="rounded-2xl border p-3.5 text-center space-y-2"
              >
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Contact queued · Show this to scan back
                </p>
                <div className="inline-block p-1.5 bg-white rounded-xl border border-black/10">
                  <img src={returnQr} alt="Your Return QR code" className="w-40 h-40 block" />
                </div>
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">
                  Let <strong style={{ color: 'var(--ft-fg)' }}>{maskName(incoming.n)}</strong> scan this right away, then unlock details below.
                </p>
              </div>
            )}

            {/* Masked Preview  Details hidden until user shares back */}
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                color: 'var(--ft-fg)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-2xl border px-4 py-3 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  style={{
                    backgroundColor: 'var(--ft-warning-bg)',
                    borderColor: 'var(--ft-warning-border)',
                  }}
                  className="w-9 h-9 rounded-full border flex items-center justify-center shrink-0"
                >
                  <Lock style={{ color: 'var(--ft-warning)' }} className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl leading-tight truncate">{maskName(incoming.n)}</h2>
                  <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px]">
                    {shareMode.toUpperCase()} · {effectiveHs.slice(-8)}
                  </p>
                </div>
              </div>
              <span
                style={{
                  backgroundColor: 'var(--ft-warning-bg)',
                  color: 'var(--ft-warning)',
                }}
                className="font-mono-tech text-[10px] px-2 py-0.5 rounded-full shrink-0"
              >
                Queued
              </span>
            </div>

            {/* Event selector + quick 10s context note before unlocking */}
            <div className="space-y-2">
              {eventOptions.length > 0 && (
                <div className="relative">
                  <CalendarDays
                    style={{ color: 'var(--ft-accent)' }}
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <select
                    aria-label="Select event"
                    value={effectiveEventId}
                    onChange={(e) => {
                      const nextEventId = e.target.value;
                      setEventSelection({ sheetKey, eventId: nextEventId });
                    }}
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-fg)',
                    }}
                    className="w-full h-10 pl-9 pr-8 rounded-xl border text-xs font-mono-tech outline-none cursor-pointer"
                  >
                    {eventOptions.map((ev) => (
                      <option
                        key={ev.id}
                        value={ev.id}
                        style={{ color: 'var(--ft-fg)', backgroundColor: 'var(--ft-surface)' }}
                      >
                        {ev.title} {ev.cardOverride ? '• Custom' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {incoming.e &&
                !selectedLocalEvent &&
                effectiveEventId === incoming.e.id && (
                  <p style={{ color: 'var(--ft-accent)' }} className="font-mono-tech text-[10px] px-1">
                    New event &ldquo;{incoming.e.title}&rdquo; will be added automatically when you unlock.
                  </p>
                )}
              {incoming.e &&
                selectedLocalEvent &&
                matchedIncoming?.reason === 'fuzzy' &&
                effectiveEventId === matchedIncoming.event.id &&
                incoming.e.title.trim().toLowerCase() !== selectedLocalEvent.title.trim().toLowerCase() && (
                  <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px] px-1">
                    Matched &ldquo;{incoming.e.title}&rdquo; &rarr; &ldquo;{selectedLocalEvent.title}&rdquo; (no duplicate).
                  </p>
                )}
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[11px] uppercase tracking-wider"
              >
                Topic Discussed (optional)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TOPICS.map((t) => {
                  const active = selectedTopics.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTopic(t)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--ft-accent)',
                              color: 'var(--ft-bg)',
                              borderColor: 'var(--ft-accent)',
                            }
                          : {
                              backgroundColor: 'var(--ft-surface-raised)',
                              color: 'var(--ft-fg)',
                              borderColor: 'var(--ft-line)',
                            }
                      }
                      className="px-2.5 py-1 rounded-lg text-xs font-mono-tech border transition hover:brightness-95"
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Quick 1-line note (e.g. Met by stage, building AI tools)"
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  color: 'var(--ft-fg)',
                  borderColor: 'var(--ft-line)',
                }}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none placeholder:opacity-60"
              />
            </div>

            <TicketButton
              type="button"
              variant="cobalt"
              onClick={handleReciprocateAndUnlock}
              icon={<Check className="w-4 h-4" />}
            >
              Share Mine Back &amp; Unlock Details
            </TicketButton>
          </>
        ) : (
          <div className="space-y-4">
            <div
              style={{
                backgroundColor: 'var(--ft-success-bg)',
                color: 'var(--ft-success)',
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono-tech text-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Mutual connection unlocked
            </div>

            {/* Unlocked Full Details */}
            <div className="space-y-1">
              <h2 className="font-display text-3xl leading-tight">{incoming.n}</h2>
              {incoming.h && (
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-sm">
                  {incoming.h}
                </p>
              )}
              {incoming.u && (
                <a
                  href={incoming.u}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--ft-accent)' }}
                  className="inline-flex items-center gap-1 font-mono-tech text-xs hover:underline"
                >
                  {incoming.u.replace(/^https?:\/\//, '')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {/* 1-click follow-up pills */}
            <div className="flex flex-wrap gap-1.5">
              {incoming.u && (
                <a
                  href={incoming.u}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="px-2.5 py-1 rounded-full border text-xs flex items-center gap-1"
                >
                  <Globe className="w-3 h-3" /> Portfolio
                </a>
              )}
              {formatSocialUrl('x', incoming.s?.x) && (
                <a
                  href={formatSocialUrl('x', incoming.s?.x)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="px-2.5 py-1 rounded-full border text-xs flex items-center gap-1"
                >
                  <XIcon className="w-3 h-3" /> X
                </a>
              )}
              {formatSocialUrl('github', incoming.s?.gh) && (
                <a
                  href={formatSocialUrl('github', incoming.s?.gh)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="px-2.5 py-1 rounded-full border text-xs flex items-center gap-1"
                >
                  <Github className="w-3 h-3" /> GitHub
                </a>
              )}
              {formatSocialUrl('linkedin', incoming.s?.li) && (
                <a
                  href={formatSocialUrl('linkedin', incoming.s?.li)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="px-2.5 py-1 rounded-full border text-xs flex items-center gap-1"
                >
                  <Linkedin className="w-3 h-3" /> LinkedIn
                </a>
              )}
            </div>

            {/* Return QR so the other party also unlocks */}
            {returnQr && (
              <div
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  color: 'var(--ft-fg)',
                  borderColor: 'var(--ft-line)',
                }}
                className="rounded-2xl border p-3 text-center space-y-2"
              >
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">
                  Let <strong style={{ color: 'var(--ft-fg)' }}>{incoming.n}</strong> scan this Return QR to unlock your details too:
                </p>
                <div className="inline-block p-2 bg-white rounded-xl border border-black/10">
                  <img src={returnQr} alt="Return Handshake QR" className="w-36 h-36" />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
              className="w-full h-10 rounded-xl text-sm font-medium hover:brightness-95 transition"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
