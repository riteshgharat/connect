import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Ellipsis,
  ExternalLink,
  FolderInput,
  GitMerge,
  Link2,
  Lock,
  MapPin,
  Network,
  Pencil,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  db,
  DIRECT_EVENT_TITLE,
  isDirectEventId,
  type ConnectEvent,
  type Connection,
} from '../db/database';
import { maskName, sanitizeExternalUrl } from '../lib/validation';
import { connectionBelongsToEvent, findDuplicateEventPairs } from '../lib/eventMatch';
import { deleteEventInDb } from '../lib/eventActions';
import { isEventEnded } from '../lib/eventWrap';
import { AddEventModal } from './AddEventModal';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

function formatEventRange(startAt: number, endAt: number): string {
  const start = new Date(startAt);
  const end = new Date(endAt);
  const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const sameDay =
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === end.getDate();
  if (sameDay) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)} – ${timeFmt.format(end)}`;
  }
  return `${dateFmt.format(start)} ${timeFmt.format(start)} – ${dateFmt.format(end)} ${timeFmt.format(end)}`;
}

interface EventsTimelineViewProps {
  events: ConnectEvent[];
  connections: Connection[];
  onSetActivePass: (eventId: string) => void;
  onEditEventCard: (event: ConnectEvent) => void;
  onCompletePending: (conn: Connection) => void;
  onSelectConnection: (conn: Connection) => void;
  onMergeEvents: (sourceId: string, targetId: string) => Promise<void>;
  onAssignConnections: (connectionIds: string[], targetEventId: string) => Promise<void>;
  onOpenWrapped: (event: ConnectEvent) => void;
  onViewInGraph: (eventId: string) => void;
  focusEventId?: string | null;
  onFocusEventHandled?: () => void;
}

export function EventsTimelineView({
  events,
  connections,
  onSetActivePass,
  onEditEventCard,
  onCompletePending,
  onSelectConnection,
  onMergeEvents,
  onAssignConnections,
  onOpenWrapped,
  onViewInGraph,
  focusEventId = null,
  onFocusEventHandled,
}: EventsTimelineViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [expandDirect, setExpandDirect] = useState(false);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<ConnectEvent | null>(null);
  const [actionEvent, setActionEvent] = useState<ConnectEvent | null>(null);
  const [confirmDeleteConn, setConfirmDeleteConn] = useState<Connection | null>(null);
  const [mergeSourceEvent, setMergeSourceEvent] = useState<ConnectEvent | null>(null);
  const [confirmMerge, setConfirmMerge] = useState<{ source: ConnectEvent; target: ConnectEvent } | null>(null);
  const [assignPicker, setAssignPicker] = useState<{ ids: string[]; label: string } | null>(null);
  const [recentCreatedEvent, setRecentCreatedEvent] = useState<ConnectEvent | null>(null);
  const [eventView, setEventView] = useState<'upcoming' | 'past'>('upcoming');
  const actionDrag = useExpandableSheet({
    open: Boolean(actionEvent),
    onClose: () => setActionEvent(null),
  });
  const mergeDrag = useExpandableSheet({
    open: Boolean(mergeSourceEvent),
    onClose: () => setMergeSourceEvent(null),
  });
  const assignDrag = useExpandableSheet({
    open: Boolean(assignPicker),
    onClose: () => setAssignPicker(null),
  });

  useEffect(() => {
    if (!actionEvent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionEvent(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actionEvent]);

  useEffect(() => {
    if (!focusEventId) return;
    const focused = events.find((e) => e.id === focusEventId);
    if (!focused) {
      onFocusEventHandled?.();
      return;
    }
    // Make sure the focused event's tab is visible before expanding/scrolling.
    setEventView(isEventEnded(focused) ? 'past' : 'upcoming');
    setExpandedEventId(focusEventId);
    const timer = window.setTimeout(() => {
      const el = document.querySelector(`[data-event-card="${focusEventId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onFocusEventHandled?.();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusEventId, events, onFocusEventHandled]);

  const duplicatePairs = useMemo(() => findDuplicateEventPairs(events), [events]);
  const directConnections = useMemo(
    () => connections.filter((c) => isDirectEventId(c.eventId)),
    [connections]
  );

  const sortedEvents = [...events].sort((a, b) => {
    const aEnded = isEventEnded(a);
    const bEnded = isEventEnded(b);
    // Ended events live in the Past section below active/upcoming events.
    if (aEnded !== bEnded) return aEnded ? 1 : -1;
    if (!aEnded) {
      if (a.isActivePass && !b.isActivePass) return -1;
      if (!a.isActivePass && b.isActivePass) return 1;
    }
    return b.startAt - a.startAt;
  });
  const upcomingEvents = sortedEvents.filter((ev) => !isEventEnded(ev));
  const pastEvents = sortedEvents.filter((ev) => isEventEnded(ev));
  const visibleEvents = eventView === 'past' ? pastEvents : upcomingEvents;
  const actionEventEnded = actionEvent ? isEventEnded(actionEvent) : false;

  const openAddModal = () => setShowAddModal(true);

  const handleDeleteEvent = deleteEventInDb;

  return (
    <div
      style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
      className="min-h-[calc(100dvh-3.25rem)] px-4 pb-24 transition-colors duration-200"
    >
      <div className="max-w-md mx-auto space-y-4">
        <div
          style={{ backgroundColor: 'var(--ft-bg)' }}
          className="sticky top-[52px] z-20 -mx-4 px-4 pt-4 pb-3 space-y-3.5"
        >
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-3xl leading-none">Events</h1>
          {sortedEvents.length > 0 && (
            <button
              type="button"
              onClick={openAddModal}
              aria-label="Add event"
              style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
              className="h-9 px-3 rounded-full text-xs font-mono-tech flex items-center gap-1.5 shrink-0 hover:brightness-95 transition"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Add Event
            </button>
          )}
        </div>

        {/* Upcoming / Past timeline tabs */}
        {sortedEvents.length > 0 && (
          <div
            role="tablist"
            aria-label="Event timeline"
            style={{
              backgroundColor: 'var(--ft-surface)',
              borderColor: 'var(--ft-line)',
            }}
            className="grid grid-cols-2 gap-1 p-1 rounded-2xl border"
          >
            {(
              [
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'past', label: 'Past' },
              ] as const
            ).map((tab) => {
              const active = eventView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setEventView(tab.id)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--ft-surface-raised)',
                          borderColor: 'var(--ft-line)',
                          color: 'var(--ft-fg)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent',
                          color: 'var(--ft-fg-muted)',
                        }
                  }
                  className="h-9 rounded-xl border text-xs font-medium transition hover:brightness-95"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
        </div>

        {/* Assign Direct Connections Banner after creating an event */}
        {recentCreatedEvent && directConnections.length > 0 && (
          <div
            style={{
              backgroundColor: 'var(--ft-surface)',
              borderColor: 'var(--ft-accent)',
            }}
            className="rounded-2xl border p-3 flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p
                style={{ color: 'var(--ft-accent)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider flex items-center gap-1"
              >
                <FolderInput className="w-3 h-3 shrink-0" /> Assign Direct Connections
              </p>
              <p className="text-xs truncate mt-0.5">
                Move {directConnections.length} direct contact{directConnections.length === 1 ? '' : 's'} into &ldquo;{recentCreatedEvent.title}&rdquo;?
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await onAssignConnections(
                    directConnections.map((c) => c.id),
                    recentCreatedEvent.id
                  );
                  setRecentCreatedEvent(null);
                }}
                style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                className="h-8 px-3 rounded-xl text-xs font-medium hover:brightness-95 transition"
              >
                Move
              </button>
              <button
                type="button"
                onClick={() => setRecentCreatedEvent(null)}
                aria-label="Dismiss"
                className="p-1.5 rounded-lg hover:bg-black/5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Similar / Duplicate Events Banner */}
        {duplicatePairs.length > 0 && (
          <div
            style={{
              backgroundColor: 'var(--ft-surface)',
              borderColor: 'var(--ft-accent)',
            }}
            className="rounded-2xl border p-3 flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p
                style={{ color: 'var(--ft-accent)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider flex items-center gap-1"
              >
                <GitMerge className="w-3 h-3 shrink-0" /> Similar events found
              </p>
              <p className="text-xs truncate mt-0.5">
                &ldquo;{duplicatePairs[0].duplicate.title}&rdquo; &rarr; &ldquo;{duplicatePairs[0].primary.title}&rdquo;
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfirmMerge({
                  source: duplicatePairs[0].duplicate,
                  target: duplicatePairs[0].primary,
                })
              }
              style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
              className="h-8 px-3 rounded-xl text-xs font-medium shrink-0 hover:brightness-95 transition"
            >
              Merge
            </button>
          </div>
        )}

        {/* Event Cards */}
        <div className="space-y-3">
          {visibleEvents.map((ev) => {
            const evConns = connections.filter((c) => c.eventId === ev.id);
            const mutualConns = evConns.filter((c) => c.handshakeStatus === 'mutual');
            const pendingConns = evConns.filter((c) => c.handshakeStatus !== 'mutual');
            const isExpanded = expandedEventId === ev.id;
            const ended = isEventEnded(ev);

            return (
              <div
                key={ev.id}
                data-event-card={ev.id}
                onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                style={{
                  backgroundColor: 'var(--ft-surface)',
                  borderColor: 'var(--ft-line)',
                }}
                className={`rounded-2xl border p-4 shadow-xs transition-[filter] ${
                  isExpanded ? '' : 'cursor-pointer hover:brightness-[0.995]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {ended && (
                        <span
                          style={{
                            backgroundColor: 'var(--ft-surface-raised)',
                            borderColor: 'var(--ft-line)',
                            color: 'var(--ft-fg)',
                          }}
                          className="px-2 py-0.5 rounded-full border font-mono-tech text-[10px] font-medium uppercase tracking-wider inline-flex items-center gap-1"
                        >
                          <span
                            aria-hidden
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: 'var(--ft-fg-muted)' }}
                          />
                          Ended
                        </span>
                      )}
                      {ev.isActivePass && !ended && (
                        <span
                          style={{
                            backgroundColor: 'var(--ft-success-bg)',
                            color: 'var(--ft-success)',
                          }}
                          className="px-2 py-0.5 rounded-full font-mono-tech text-[10px] inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-2.5 h-2.5" /> Active Card
                        </span>
                      )}
                      {ev.cardOverride && (
                        <span
                          style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
                          className="px-2 py-0.5 rounded-full font-mono-tech text-[10px]"
                        >
                          Custom Card
                        </span>
                      )}
                      <span style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px]">
                        {mutualConns.length} mutual · {pendingConns.length} pending
                      </span>
                    </div>
                    <h2 className="font-display text-2xl leading-tight text-balance">{ev.title}</h2>
                    <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs flex items-center gap-1.5">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>
                        {ended && <span className="font-medium" style={{ color: 'var(--ft-fg)' }}>Ended · </span>}
                        {formatEventRange(ev.startAt, ev.endAt)}
                      </span>
                    </p>
                    <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs flex items-start gap-1.5 min-w-0">
                      <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                      <span className={isExpanded ? 'break-words' : 'truncate'}>{ev.venue}</span>
                    </p>
                    {!isExpanded && ev.description && (
                      <p
                        style={{ color: 'var(--ft-fg-muted)' }}
                        className="text-xs leading-relaxed line-clamp-2 text-pretty pt-0.5"
                      >
                        {ev.description.replace(/\s+/g, ' ').trim()}
                      </p>
                    )}
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setActionEvent(ev)}
                      aria-label={`Event actions for ${ev.title}`}
                      aria-haspopup="menu"
                      style={{ color: 'var(--ft-fg-muted)' }}
                      className="p-2 rounded-full hover:bg-black/5 hover:text-[var(--ft-fg)] transition"
                    >
                      <Ellipsis className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {!isExpanded && (
                  <div className="mt-3 pt-2.5 border-t border-dashed" style={{ borderColor: 'var(--ft-line)' }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedEventId(ev.id);
                      }}
                      aria-expanded={false}
                      aria-label={`View details for ${ev.title}`}
                      style={{ color: 'var(--ft-accent)' }}
                      className="w-full flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-wider hover:opacity-80 transition"
                    >
                      <span className="inline-flex items-center gap-1">
                        View details
                        <ChevronDown className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  </div>
                )}

                {isExpanded && (
                  <div
                    className="mt-3 pt-3 border-t border-dashed space-y-3"
                    style={{ borderColor: 'var(--ft-line)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {ev.description && (
                      <div>
                        <p
                          style={{ color: 'var(--ft-fg-muted)' }}
                          className="font-mono-tech text-[10px] uppercase tracking-wider mb-1.5"
                        >
                          About this event
                        </p>
                        <p className="event-description-scroll text-xs leading-relaxed whitespace-pre-line break-words max-h-72 overflow-y-auto pr-2 select-text">
                          {ev.description}
                        </p>
                      </div>
                    )}

                    {(ev.eventUrl || ev.lumaUrl) && sanitizeExternalUrl(ev.eventUrl || ev.lumaUrl) && (
                      <a
                        href={sanitizeExternalUrl(ev.eventUrl || ev.lumaUrl)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--ft-accent)' }}
                        className="text-xs inline-flex items-center gap-1.5 hover:underline min-w-0 max-w-full"
                      >
                        <Link2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {(ev.eventUrl || ev.lumaUrl || '').replace(/^https?:\/\/(www\.)?/, '')}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                      </a>
                    )}

                    {ev.tags && ev.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {ev.tags.map((tag) => (
                          <span
                            key={tag}
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                              color: 'var(--ft-fg)',
                            }}
                            className="px-2 py-0.5 rounded-md border font-mono-tech text-[10px] inline-flex items-center gap-1"
                          >
                            <Tag style={{ color: 'var(--ft-accent)' }} className="w-2.5 h-2.5" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Event actions live in the card's 3-dot menu; keep connection graph shortcut here */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onViewInGraph(ev.id)}
                        aria-label="View event in connection graph"
                        style={{
                          backgroundColor: 'var(--ft-surface-raised)',
                          borderColor: 'var(--ft-line)',
                          color: 'var(--ft-fg)',
                        }}
                        className="h-9 px-2.5 rounded-xl border text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
                      >
                        <Network className="w-3.5 h-3.5" />
                        View in Connection Graph
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedEventId(null)}
                      style={{
                        backgroundColor: 'var(--ft-surface-raised)',
                        borderColor: 'var(--ft-line)',
                        color: 'var(--ft-fg-muted)',
                      }}
                      className="w-full h-9 rounded-xl border font-mono-tech text-[10px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      Show less
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Direct Connections Bucket (people connected without an event) */}
          {eventView === 'upcoming' && directConnections.length > 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-2xl border border-dashed p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      style={{
                        backgroundColor: 'var(--ft-accent-soft)',
                        color: 'var(--ft-accent)',
                      }}
                      className="px-2 py-0.5 rounded-full font-mono-tech text-[10px] inline-flex items-center gap-1"
                    >
                      <Users className="w-2.5 h-2.5" /> No Event
                    </span>
                    <span style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px]">
                      {directConnections.length} contact{directConnections.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl leading-tight">{DIRECT_EVENT_TITLE}</h2>
                  <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">
                    People connected without selecting an event. Move them into an event anytime.
                  </p>
                </div>
                {sortedEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAssignPicker({
                        ids: directConnections.map((c) => c.id),
                        label: `all ${directConnections.length} Direct Connection${directConnections.length === 1 ? '' : 's'}`,
                      })
                    }
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-fg)',
                    }}
                    className="h-8 px-2.5 rounded-xl border text-[11px] font-mono-tech inline-flex items-center gap-1 shrink-0 hover:brightness-95 transition"
                  >
                    <FolderInput className="w-3 h-3" />
                    Move all
                  </button>
                )}
              </div>

              <div style={{ borderColor: 'var(--ft-line)' }} className="pt-2 border-t border-dashed">
                <button
                  type="button"
                  onClick={() => setExpandDirect((v) => !v)}
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="w-full text-left font-mono-tech text-[11px] hover:opacity-80 flex items-center justify-between"
                >
                  <span>
                    {expandDirect ? 'Hide' : 'Show'} direct connections ({directConnections.length})
                  </span>
                  <span>{expandDirect ? '−' : '+'}</span>
                </button>

                {expandDirect && (
                  <div className="mt-2 space-y-1.5">
                    {directConnections.map((c) => {
                      const isMutual = c.handshakeStatus === 'mutual';
                      return (
                        <div
                          key={c.id}
                          onClick={() => {
                            if (isMutual) onSelectConnection(c);
                          }}
                          style={{
                            backgroundColor: 'var(--ft-surface-raised)',
                            borderColor: 'var(--ft-line)',
                          }}
                          className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                            isMutual ? 'cursor-pointer hover:brightness-[0.98] transition' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate flex items-center gap-1.5">
                              {isMutual ? (
                                <CheckCircle2 style={{ color: 'var(--ft-success)' }} className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Lock style={{ color: 'var(--ft-warning)' }} className="w-3.5 h-3.5 shrink-0" />
                              )}
                              {isMutual ? c.name : `${maskName(c.name)} (Locked)`}
                            </p>
                            <p
                              style={{ color: 'var(--ft-fg-muted)' }}
                              className="font-mono-tech text-[10px] truncate"
                            >
                              {isMutual ? c.headline || c.note || DIRECT_EVENT_TITLE : 'Awaiting mutual share'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {sortedEvents.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAssignPicker({
                                    ids: [c.id],
                                    label: isMutual ? c.name : maskName(c.name),
                                  });
                                }}
                                aria-label="Move to event"
                                style={{
                                  backgroundColor: 'var(--ft-accent-soft)',
                                  color: 'var(--ft-accent)',
                                }}
                                className="px-2 py-1 rounded-lg font-mono-tech text-[10px] inline-flex items-center gap-1"
                              >
                                <FolderInput className="w-3 h-3" />
                                Move
                              </button>
                            )}
                            {!isMutual && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCompletePending(c);
                                }}
                                style={{
                                  backgroundColor: 'var(--ft-warning-bg)',
                                  color: 'var(--ft-warning)',
                                  borderColor: 'var(--ft-warning-border)',
                                }}
                                className="px-2 py-1 rounded-lg border font-mono-tech text-[10px] inline-flex items-center gap-1"
                              >
                                <Clock className="w-3 h-3" />
                                Unlock
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {sortedEvents.length > 0 && visibleEvents.length === 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-3xl border px-5 py-6 text-center shadow-xs"
            >
              <span
                style={{
                  backgroundColor: 'var(--ft-accent-soft)',
                  color: 'var(--ft-accent)',
                }}
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
              >
                {eventView === 'past' ? (
                  <Clock className="h-5 w-5" />
                ) : (
                  <CalendarPlus className="h-5 w-5" />
                )}
              </span>
              <p className="mt-3 font-display text-2xl leading-tight">
                {eventView === 'past' ? 'No past events yet' : 'No upcoming events'}
              </p>
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="mx-auto mt-1.5 max-w-[270px] text-xs leading-relaxed text-pretty"
              >
                {eventView === 'past'
                  ? 'Events move here automatically once they end, along with their Wrapped recap.'
                  : 'Add or import an upcoming event to start sharing your card.'}
              </p>
              {eventView === 'upcoming' && (
                <button
                  type="button"
                  onClick={openAddModal}
                  style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                  className="mt-4 h-11 px-5 rounded-full text-xs font-medium inline-flex items-center justify-center gap-2 shadow-sm hover:brightness-95 active:scale-[0.98] transition"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Add Event
                </button>
              )}
            </div>
          )}

          {sortedEvents.length === 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-3xl border px-5 py-6 text-center shadow-xs"
            >
              <span
                style={{
                  backgroundColor: 'var(--ft-accent-soft)',
                  color: 'var(--ft-accent)',
                }}
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
              >
                <CalendarPlus className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-2xl leading-tight">No events yet</p>
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="mx-auto mt-1.5 max-w-[270px] text-xs leading-relaxed text-pretty"
              >
                Add a conference or meetup, import a{' '}
                <span className="font-mono-tech text-[11px]">.ics</span> invite, or keep sharing
                as Direct Connections.
              </p>
              <button
                type="button"
                onClick={openAddModal}
                style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                className="mt-4 h-11 px-5 rounded-full text-xs font-medium inline-flex items-center justify-center gap-2 shadow-sm hover:brightness-95 active:scale-[0.98] transition"
              >
                <CalendarPlus className="w-4 h-4" />
                Create Your First Event
              </button>
            </div>
          )}
        </div>
      </div>

      <AddEventModal
        open={showAddModal}
        hasActivePass={events.some((ev) => ev.isActivePass && !isEventEnded(ev))}
        onClose={() => setShowAddModal(false)}
        onCreated={(created) => {
          if (directConnections.length > 0) setRecentCreatedEvent(created);
        }}
      />

      {/* Event actions bottom sheet */}
      {actionEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end justify-center animate-ft-backdrop"
          onClick={() => setActionEvent(null)}
        >
          <div
            ref={actionDrag.sheetRef}
            role="menu"
            aria-label={`Actions for ${actionEvent.title}`}
            onClick={(e) => e.stopPropagation()}
            style={{
              ...actionDrag.panelStyle,
              backgroundColor: 'var(--ft-sheet-bg)',
              color: 'var(--ft-fg)',
              borderColor: 'var(--ft-line)',
            }}
            className="liquid-sheet relative w-full max-w-md rounded-t-3xl border shadow-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 space-y-3 animate-ft-sheet-up"
          >
            <SheetGrabber drag={actionDrag} />
            <div
              className="flex items-center justify-between gap-3 px-0.5 touch-none select-none"
            >
              <div className="min-w-0">
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Event actions
                </p>
                <p className="font-display text-lg leading-snug line-clamp-2 break-words">
                  {actionEvent.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionEvent(null)}
                aria-label="Close event actions"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="p-2 -mr-1 rounded-full hover:bg-black/5 shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const ev = actionEvent;
                  setActionEvent(null);
                  onEditEventCard(ev);
                }}
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="w-full h-12 px-3 rounded-2xl border text-sm font-medium flex items-center gap-3 text-left hover:brightness-95 active:scale-[0.99] transition"
              >
                <span
                  style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                >
                  <Pencil className="w-4 h-4" />
                </span>
                Edit event
              </button>

              {isEventEnded(actionEvent) && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const ev = actionEvent;
                    setActionEvent(null);
                    onOpenWrapped(ev);
                  }}
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-12 px-3 rounded-2xl border text-sm font-medium flex items-center gap-3 text-left hover:brightness-95 active:scale-[0.99] transition"
                >
                  <span
                    style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  Event Wrapped
                </button>
              )}

              {events.length >= 2 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const ev = actionEvent;
                    setActionEvent(null);
                    setMergeSourceEvent(ev);
                  }}
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-12 px-3 rounded-2xl border text-sm font-medium flex items-center gap-3 text-left hover:brightness-95 active:scale-[0.99] transition"
                >
                  <span
                    style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  >
                    <GitMerge className="w-4 h-4" />
                  </span>
                  Merge with&hellip;
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                disabled={actionEvent.isActivePass || actionEventEnded}
                onClick={() => {
                  if (actionEventEnded) return;
                  onSetActivePass(actionEvent.id);
                  setActionEvent(null);
                }}
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color:
                    actionEvent.isActivePass || actionEventEnded
                      ? 'var(--ft-fg-muted)'
                      : 'var(--ft-fg)',
                }}
                className="w-full h-12 px-3 rounded-2xl border text-sm font-medium flex items-center gap-3 text-left hover:brightness-95 active:scale-[0.99] transition disabled:opacity-60 disabled:active:scale-100"
              >
                <span
                  style={
                    actionEvent.isActivePass && !actionEventEnded
                      ? { backgroundColor: 'var(--ft-success-bg)', color: 'var(--ft-success)' }
                      : { backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }
                  }
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                >
                  {actionEvent.isActivePass && !actionEventEnded ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <CalendarCheck className="w-4 h-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {actionEventEnded
                    ? 'Active card unavailable'
                    : actionEvent.isActivePass
                      ? 'Active event'
                      : 'Set active event'}
                </span>
                {actionEventEnded ? (
                  <span
                    style={{ color: 'var(--ft-fg-muted)' }}
                    className="font-mono-tech text-[10px] uppercase tracking-wider shrink-0"
                  >
                    Ended
                  </span>
                ) : (
                  actionEvent.isActivePass && (
                    <span
                      style={{ color: 'var(--ft-success)' }}
                      className="font-mono-tech text-[10px] uppercase tracking-wider shrink-0"
                    >
                      Current
                    </span>
                  )
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const ev = actionEvent;
                  setActionEvent(null);
                  setConfirmDeleteEvent(ev);
                }}
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'rgba(225, 75, 50, 0.28)',
                  color: '#E14B32',
                }}
                className="w-full h-12 px-3 rounded-2xl border text-sm font-medium flex items-center gap-3 text-left hover:brightness-95 active:scale-[0.99] transition"
              >
                <span
                  style={{ backgroundColor: 'rgba(225, 75, 50, 0.1)', color: '#E14B32' }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                >
                  <Trash2 className="w-4 h-4" />
                </span>
                Delete event
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteEvent)}
        title="Remove event?"
        message={
          confirmDeleteEvent
            ? (() => {
                const count = connections.filter((c) =>
                  connectionBelongsToEvent(c, confirmDeleteEvent.id)
                ).length;
                return count > 0
                  ? `Remove "${confirmDeleteEvent.title}"? Its ${count} connection${count === 1 ? '' : 's'} will be moved safely to ${DIRECT_EVENT_TITLE}.`
                  : `Remove "${confirmDeleteEvent.title}"?`;
              })()
            : ''
        }
        confirmLabel="Remove"
        onCancel={() => setConfirmDeleteEvent(null)}
        onConfirm={async () => {
          if (confirmDeleteEvent) {
            await handleDeleteEvent(confirmDeleteEvent.id);
          }
          setConfirmDeleteEvent(null);
        }}
      />

      {/* Pick target event for moving Direct Connections */}
      {assignPicker && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-ft-backdrop"
          onClick={() => setAssignPicker(null)}
        >
          <div
            ref={assignDrag.sheetRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              ...assignDrag.panelStyle,
              backgroundColor: 'var(--ft-sheet-bg)',
              color: 'var(--ft-fg)',
              borderColor: 'var(--ft-line)',
            }}
            className="liquid-sheet relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pb-5 pt-6 space-y-3 animate-ft-sheet-up"
          >
            <SheetGrabber drag={assignDrag} />
            <div
              className="flex items-center justify-between gap-2 touch-none select-none"
            >
              <div>
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Assign to event
                </p>
                <h2 className="font-display text-2xl leading-tight">
                  Move {assignPicker.label} to&hellip;
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAssignPicker(null)}
                aria-label="Close picker"
                className="p-1.5 rounded-full hover:bg-black/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto py-0.5 pr-0.5">
              {sortedEvents.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={async () => {
                    await onAssignConnections(assignPicker.ids, target.id);
                    setAssignPicker(null);
                  }}
                  className="w-full rounded-xl border border-[var(--ft-line)] bg-transparent p-3 text-left flex items-center justify-between gap-2 hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] active:scale-[0.99] transition"
                >
                  <div className="min-w-0">
                    <p className="font-display text-lg leading-tight truncate text-[var(--ft-fg)]">
                      {target.title}
                    </p>
                    <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px] truncate mt-0.5">
                      {target.venue}
                    </p>
                  </div>
                  <FolderInput className="w-4 h-4 shrink-0" style={{ color: 'var(--ft-accent)' }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteConn)}
        title="Remove person?"
        message={
          confirmDeleteConn
            ? `Remove ${
                confirmDeleteConn.handshakeStatus === 'mutual'
                  ? confirmDeleteConn.name
                  : maskName(confirmDeleteConn.name)
              } from your connections? This cannot be undone.`
            : ''
        }
        confirmLabel="Remove"
        onCancel={() => setConfirmDeleteConn(null)}
        onConfirm={async () => {
          if (confirmDeleteConn) {
            await db.connections.delete(confirmDeleteConn.id);
          }
          setConfirmDeleteConn(null);
        }}
      />

      {/* Pick target event to merge into */}
      {mergeSourceEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-ft-backdrop"
          onClick={() => setMergeSourceEvent(null)}
        >
          <div
            ref={mergeDrag.sheetRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              ...mergeDrag.panelStyle,
              backgroundColor: 'var(--ft-sheet-bg)',
              color: 'var(--ft-fg)',
              borderColor: 'var(--ft-line)',
            }}
            className="liquid-sheet relative w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 animate-ft-sheet-up"
          >
            <SheetGrabber drag={mergeDrag} />
            <div
              className="flex items-start justify-between gap-3 touch-none select-none"
            >
              <div className="min-w-0 flex-1">
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Merge event
                </p>
                <h2 className="font-display text-xl leading-snug text-balance break-words mt-0.5">
                  Merge &ldquo;{mergeSourceEvent.title}&rdquo; into&hellip;
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMergeSourceEvent(null)}
                aria-label="Close merge picker"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="p-2 -mr-1 -mt-1 rounded-full hover:bg-black/5 shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {events
                .filter((e) => e.id !== mergeSourceEvent.id)
                .map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      setConfirmMerge({ source: mergeSourceEvent, target });
                      setMergeSourceEvent(null);
                    }}
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-fg)',
                    }}
                    className="w-full rounded-2xl border p-3.5 text-left flex items-center justify-between gap-3 hover:brightness-95 active:scale-[0.99] transition"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-display text-lg leading-snug line-clamp-2 break-words">
                        {target.title}
                      </p>
                      <p
                        style={{ color: 'var(--ft-fg-muted)' }}
                        className="font-mono-tech text-[10px] leading-relaxed line-clamp-2 break-words"
                      >
                        {target.venue}
                      </p>
                    </div>
                    <span
                      style={{
                        backgroundColor: 'var(--ft-accent-soft)',
                        color: 'var(--ft-accent)',
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    >
                      <GitMerge className="w-4 h-4" />
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmMerge)}
        title="Merge events?"
        message={
          confirmMerge
            ? `Move all connections and tags from "${confirmMerge.source.title}" into "${confirmMerge.target.title}" and remove the duplicate?`
            : ''
        }
        confirmLabel="Merge"
        onCancel={() => setConfirmMerge(null)}
        onConfirm={async () => {
          if (confirmMerge) {
            await onMergeEvents(confirmMerge.source.id, confirmMerge.target.id);
          }
          setConfirmMerge(null);
        }}
      />
    </div>
  );
}
