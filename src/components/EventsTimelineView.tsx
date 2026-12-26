import { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Clock,
  GitMerge,
  Lock,
  MapPin,
  Network,
  Pencil,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { computeEventStatus, db, type ConnectEvent, type Connection } from '../db/database';
import { pushAppNotification } from '../lib/notifications';
import { maskName } from '../lib/validation';
import { buildCanonicalEventKey, findDuplicateEventPairs } from '../lib/eventMatch';
import { useTagChips } from '../lib/useTagChips';
import { ConfirmDialog } from './ui/ConfirmDialog';

const MAX_EVENT_TAGS = 8;

interface EventsTimelineViewProps {
  events: ConnectEvent[];
  connections: Connection[];
  onSetActivePass: (eventId: string) => void;
  onEditEventCard: (event: ConnectEvent) => void;
  onCompletePending: (conn: Connection) => void;
  onSelectConnection: (conn: Connection) => void;
  onMergeEvents: (sourceId: string, targetId: string) => Promise<void>;
  onOpenWrapped: (event: ConnectEvent) => void;
  onViewInGraph: (eventId: string) => void;
}

export function EventsTimelineView({
  events,
  connections,
  onSetActivePass,
  onEditEventCard,
  onCompletePending,
  onSelectConnection,
  onMergeEvents,
  onOpenWrapped,
  onViewInGraph,
}: EventsTimelineViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<ConnectEvent | null>(null);
  const [confirmDeleteConn, setConfirmDeleteConn] = useState<Connection | null>(null);
  const [mergeSourceEvent, setMergeSourceEvent] = useState<ConnectEvent | null>(null);
  const [confirmMerge, setConfirmMerge] = useState<{ source: ConnectEvent; target: ConnectEvent } | null>(null);

  const duplicatePairs = useMemo(() => findDuplicateEventPairs(events), [events]);

  // Add Event form state (Title, Description, Location, Tags)
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const {
    tags,
    draft: tagDraft,
    setDraft: setTagDraft,
    addFromText: addTagsFromText,
    handleChange: handleTagChange,
    handleKeyDown: handleTagKeyDown,
    removeAt: removeTag,
    flush: flushTags,
    reset: resetTags,
  } = useTagChips([], MAX_EVENT_TAGS);

  const sortedEvents = [...events].sort((a, b) => {
    if (a.isActivePass && !b.isActivePass) return -1;
    if (!a.isActivePass && b.isActivePass) return 1;
    return b.startAt - a.startAt;
  });

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const cleanDesc = description.trim();
    const cleanVenue = venue.trim() || 'TBD';
    const finalTags = flushTags();

    // Close modal immediately and clear form so UI feels instant
    setTitle('');
    setDescription('');
    setVenue('');
    resetTags([]);
    setShowAddModal(false);

    const now = Date.now();
    const startAt = now;
    const endAt = now + 24 * 3600_000;
    const status = computeEventStatus(startAt, endAt, now);
    const id = `evt-${now}`;
    const hasActive = events.some((ev) => ev.isActivePass);

    await db.events.put({
      id,
      title: cleanTitle,
      description: cleanDesc,
      venue: cleanVenue,
      tags: finalTags,
      canonicalKey: buildCanonicalEventKey(cleanTitle, startAt),
      externalIds: [],
      startAt,
      endAt,
      status,
      isActivePass: !hasActive,
      notifyOnStart: false,
    });

    await pushAppNotification({
      type: 'event_start',
      title: `Event Added: ${cleanTitle}`,
      body: cleanVenue !== 'TBD' ? `Ready to connect at ${cleanVenue}.` : 'Open your card to share your event QR.',
      eventId: id,
    });
  };

  const handleDeleteEvent = async (eventId: string) => {
    await db.transaction('rw', db.events, async () => {
      const target = await db.events.get(eventId);
      await db.events.delete(eventId);
      if (target?.isActivePass) {
        const next = await db.events.orderBy('startAt').reverse().first();
        if (next) await db.events.update(next.id, { isActivePass: true });
      }
    });
  };

  return (
    <div
      style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
      className="min-h-[calc(100dvh-3.25rem)] px-4 pt-4 pb-24 transition-colors duration-200"
    >
      <div className="max-w-md mx-auto space-y-4">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-3xl leading-none">Events</h1>
          {sortedEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              aria-label="Add event"
              style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
              className="h-9 px-3 rounded-full text-xs font-mono-tech flex items-center gap-1.5 shrink-0 hover:brightness-95 transition"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Add Event
            </button>
          )}
        </div>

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
          {sortedEvents.map((ev) => {
            const evConns = connections.filter((c) => c.eventId === ev.id);
            const mutualConns = evConns.filter((c) => c.handshakeStatus === 'mutual');
            const pendingConns = evConns.filter((c) => c.handshakeStatus !== 'mutual');
            const isExpanded = expandedEventId === ev.id;

            return (
              <div
                key={ev.id}
                style={{
                  backgroundColor: 'var(--ft-surface)',
                  borderColor: 'var(--ft-line)',
                }}
                className="rounded-2xl border p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {ev.isActivePass && (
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
                    <h2 className="font-display text-2xl leading-tight">{ev.title}</h2>
                    {ev.description && (
                      <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs leading-relaxed">
                        {ev.description}
                      </p>
                    )}
                    <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {ev.venue}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {events.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setMergeSourceEvent(ev)}
                        aria-label={`Merge ${ev.title}`}
                        style={{ color: 'var(--ft-fg-muted)' }}
                        className="p-1.5 rounded-lg hover:text-[#1D4ED8] hover:bg-black/5 transition"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEvent(ev)}
                      aria-label={`Delete ${ev.title}`}
                      style={{ color: 'var(--ft-fg-muted)' }}
                      className="p-1.5 rounded-lg hover:text-[#E14B32] hover:bg-black/5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Tags */}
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

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onEditEventCard(ev)}
                    aria-label={`Edit event information for ${ev.title}`}
                    style={{
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-fg)',
                    }}
                    className="h-9 px-2.5 rounded-xl border text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>

                  {!ev.isActivePass && (
                    <button
                      type="button"
                      onClick={() => onSetActivePass(ev.id)}
                      style={{
                        backgroundColor: 'var(--ft-surface-raised)',
                        borderColor: 'var(--ft-line)',
                        color: 'var(--ft-fg)',
                      }}
                      className="h-9 px-2.5 rounded-xl border text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
                    >
                      <CalendarCheck className="w-3 h-3" />
                      Current Event
                    </button>
                  )}

                  {evConns.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => onViewInGraph(ev.id)}
                        aria-label="View event in graph"
                        style={{
                          backgroundColor: 'var(--ft-surface-raised)',
                          borderColor: 'var(--ft-line)',
                          color: 'var(--ft-fg)',
                        }}
                        className="h-9 px-2.5 rounded-xl border text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
                      >
                        <Network className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenWrapped(ev)}
                        aria-label="View wrapped recap"
                        style={{
                          backgroundColor: 'var(--ft-surface-raised)',
                          borderColor: 'var(--ft-line)',
                          color: 'var(--ft-fg)',
                        }}
                        className="h-9 px-2.5 rounded-xl border text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Expandable Trackable Handshakes List */}
                {evConns.length > 0 && (
                  <div style={{ borderColor: 'var(--ft-line)' }} className="pt-2 border-t border-dashed">
                    <button
                      type="button"
                      onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                      style={{ color: 'var(--ft-fg-muted)' }}
                      className="w-full text-left font-mono-tech text-[11px] hover:opacity-80 flex items-center justify-between"
                    >
                      <span>
                        {isExpanded ? 'Hide' : 'Show'} connections ({evConns.length})
                      </span>
                      <span>{isExpanded ? '−' : '+'}</span>
                    </button>

                    {isExpanded && (
                      <div className="mt-2 space-y-1.5">
                        {evConns.map((c) => {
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
                                  {isMutual
                                    ? c.headline || c.note || 'Mutual connection unlocked'
                                    : 'Awaiting both sides to share QR/NFC'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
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
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteConn(c);
                                  }}
                                  aria-label={`Remove ${isMutual ? c.name : 'pending connection'}`}
                                  style={{ color: 'var(--ft-fg-muted)' }}
                                  className="p-1.5 rounded-lg hover:text-[#E14B32] hover:bg-black/5 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {sortedEvents.length === 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg-muted)',
              }}
              className="rounded-2xl border p-6 text-center space-y-3"
            >
              <p className="text-sm">
                No events yet. Add an event with a short title, description, location, and tags to start making bi-directional connections.
              </p>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
                className="h-10 px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 hover:brightness-95 transition"
              >
                <CalendarPlus className="w-4 h-4" />
                Create Your First Event
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Create Event Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center animate-ft-backdrop"
          onClick={() => setShowAddModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'var(--ft-sheet-bg)',
              color: 'var(--ft-fg)',
              borderColor: 'var(--ft-line)',
            }}
            className="liquid-sheet w-full max-w-md rounded-t-3xl sm:rounded-3xl border p-5 space-y-3 max-h-[90dvh] overflow-y-auto animate-ft-sheet-up"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">New Event</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="p-1 rounded-full hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-3">
              <div>
                <label
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  Short Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Builders Meetup"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-10 px-3 rounded-xl border text-sm"
                />
              </div>

              <div>
                <label
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this event about?"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full p-3 rounded-xl border text-sm resize-none"
                />
              </div>

              <div>
                <label
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  Location
                </label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Main Hall, Downtown"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-10 px-3 rounded-xl border text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="event-tags-input"
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  Tags
                </label>
                <div
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="min-h-[40px] px-2 py-1 rounded-xl border focus-within:border-[var(--ft-accent)] focus-within:ring-2 focus-within:ring-[var(--ft-accent-soft)] flex flex-wrap items-center gap-1.5 transition"
                >
                  {tags.map((tag, idx) => (
                    <span
                      key={`${tag}-${idx}`}
                      style={{
                        backgroundColor: 'var(--ft-accent-soft)',
                        borderColor: 'var(--ft-line)',
                        color: 'var(--ft-accent)',
                      }}
                      className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg border font-mono-tech text-[11px] font-medium"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => removeTag(idx)}
                        aria-label={`Remove ${tag}`}
                        className="p-0.5 rounded hover:opacity-70 transition"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    id="event-tags-input"
                    type="text"
                    value={tagDraft}
                    disabled={tags.length >= MAX_EVENT_TAGS}
                    onChange={(e) => handleTagChange(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                    onBlur={() => {
                      if (tagDraft.trim()) {
                        addTagsFromText(tagDraft);
                        setTagDraft('');
                      }
                    }}
                    placeholder={tags.length === 0 ? 'AI, Web3, Founders, Design' : 'Add tag...'}
                    style={{ color: 'var(--ft-fg)' }}
                    className="flex-1 min-w-[96px] h-7 px-1 bg-transparent placeholder:opacity-60 text-sm outline-none disabled:opacity-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
                className="w-full h-11 rounded-xl text-sm font-medium hover:brightness-95 transition"
              >
                Save Event
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteEvent)}
        title="Remove event?"
        message={
          confirmDeleteEvent
            ? `Remove "${confirmDeleteEvent.title}"? Your saved connections from this event will stay safely in Connections.`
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
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMergeSourceEvent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'var(--ft-bg)',
              color: 'var(--ft-fg)',
              borderColor: 'var(--ft-line)',
            }}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-3 backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p
                  style={{ color: 'var(--ft-accent)' }}
                  className="font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  Merge event
                </p>
                <h2 className="font-display text-2xl leading-tight">
                  Merge &ldquo;{mergeSourceEvent.title}&rdquo; into&hellip;
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMergeSourceEvent(null)}
                aria-label="Close merge picker"
                className="p-1.5 rounded-full hover:bg-black/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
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
                      backgroundColor: 'var(--ft-surface)',
                      borderColor: 'var(--ft-line)',
                    }}
                    className="w-full rounded-2xl border p-3 text-left flex items-center justify-between gap-2 hover:brightness-95 transition"
                  >
                    <div className="min-w-0">
                      <p className="font-display text-xl leading-tight truncate">{target.title}</p>
                      <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px] truncate">
                        {target.venue}
                      </p>
                    </div>
                    <GitMerge className="w-4 h-4 shrink-0" style={{ color: 'var(--ft-accent)' }} />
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
