import { useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Network,
  Pencil,
  QrCode,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { computeEventStatus, db, type ConnectEvent, type Connection } from '../db/database';
import { pushAppNotification } from '../lib/notifications';
import { maskName } from '../lib/validation';

interface EventsTimelineViewProps {
  events: ConnectEvent[];
  connections: Connection[];
  onSetActivePass: (eventId: string) => void;
  onMakeConnection: (event: ConnectEvent) => void;
  onEditEventCard: (event: ConnectEvent) => void;
  onCompletePending: (conn: Connection) => void;
  onOpenWrapped: (event: ConnectEvent) => void;
  onViewInGraph: (eventId: string) => void;
}

export function EventsTimelineView({
  events,
  connections,
  onSetActivePass,
  onMakeConnection,
  onEditEventCard,
  onCompletePending,
  onOpenWrapped,
  onViewInGraph,
}: EventsTimelineViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Add Event form state (Title, Description, Location, Tags)
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [tagsInput, setTagsInput] = useState('');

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
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

    // Close modal immediately and clear form so UI feels instant
    setTitle('');
    setDescription('');
    setVenue('');
    setTagsInput('');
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
      tags,
      startAt,
      endAt,
      status,
      isActivePass: !hasActive,
      notifyOnStart: false,
    });

    await pushAppNotification({
      type: 'event_start',
      title: `Event Added: ${cleanTitle}`,
      body: cleanVenue !== 'TBD' ? `Ready to connect at ${cleanVenue}.` : 'Tap Make Connection to share your event QR.',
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
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            aria-label="Add event"
            className="h-9 px-3 rounded-full bg-[#141413] text-white text-xs font-mono-tech flex items-center gap-1.5 shrink-0"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            New Event
          </button>
        </div>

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
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600/15 text-emerald-800 font-mono-tech text-[10px] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Active Pass
                        </span>
                      )}
                      {ev.cardOverride && (
                        <span className="px-2 py-0.5 rounded-full bg-[#1D4ED8]/12 text-[#1D4ED8] font-mono-tech text-[10px]">
                          Custom Card
                        </span>
                      )}
                      <span className="font-mono-tech text-[10px] text-[#57534E]">
                        {mutualConns.length} mutual · {pendingConns.length} pending
                      </span>
                    </div>
                    <h2 className="font-display text-2xl leading-tight">{ev.title}</h2>
                    {ev.description && (
                      <p className="text-xs text-[#57534E] leading-relaxed">{ev.description}</p>
                    )}
                    <p className="text-xs text-[#57534E] flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {ev.venue}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(ev.id)}
                    aria-label={`Delete ${ev.title}`}
                    className="p-1.5 rounded-lg text-[#57534E] hover:text-[#E14B32] hover:bg-black/5 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Tags */}
                {ev.tags && ev.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {ev.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-white/80 border border-black/10 font-mono-tech text-[10px] text-[#141413] inline-flex items-center gap-1"
                      >
                        <Tag className="w-2.5 h-2.5 text-[#1D4ED8]" />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onMakeConnection(ev)}
                    className="flex-1 min-w-[132px] h-9 px-3 rounded-xl bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#1E40AF] transition"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Make Connection
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditEventCard(ev)}
                    aria-label={`Customize card for ${ev.title}`}
                    className="h-9 px-2.5 rounded-xl bg-white border border-black/10 text-xs font-mono-tech text-[#141413] inline-flex items-center gap-1 hover:bg-black/5 transition"
                  >
                    <Pencil className="w-3 h-3" />
                    Card
                  </button>

                  {!ev.isActivePass && (
                    <button
                      type="button"
                      onClick={() => onSetActivePass(ev.id)}
                      className="h-9 px-2.5 rounded-xl bg-white border border-black/10 text-xs font-mono-tech text-[#141413] hover:bg-black/5 transition"
                    >
                      Set Pass
                    </button>
                  )}

                  {evConns.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => onViewInGraph(ev.id)}
                        aria-label="View event in graph"
                        className="h-9 px-2.5 rounded-xl bg-white border border-black/10 text-xs font-mono-tech text-[#141413] inline-flex items-center gap-1 hover:bg-black/5 transition"
                      >
                        <Network className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenWrapped(ev)}
                        aria-label="View wrapped recap"
                        className="h-9 px-2.5 rounded-xl bg-white border border-black/10 text-xs font-mono-tech text-[#141413] inline-flex items-center gap-1 hover:bg-black/5 transition"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Expandable Trackable Handshakes List */}
                {evConns.length > 0 && (
                  <div className="pt-2 border-t border-dashed border-black/15">
                    <button
                      type="button"
                      onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                      className="w-full text-left font-mono-tech text-[11px] text-[#57534E] hover:text-[#141413] flex items-center justify-between"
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
                              className="rounded-xl bg-white/80 border border-black/10 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium truncate flex items-center gap-1.5">
                                  {isMutual ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  )}
                                  {isMutual ? c.name : `${maskName(c.name)} (Locked)`}
                                </p>
                                <p className="font-mono-tech text-[10px] text-[#57534E] truncate">
                                  {isMutual
                                    ? c.headline || c.note || 'Mutual connection unlocked'
                                    : 'Awaiting both sides to share QR/NFC'}
                                </p>
                              </div>
                              {!isMutual && (
                                <button
                                  type="button"
                                  onClick={() => onCompletePending(c)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-800 border border-amber-600/30 font-mono-tech text-[10px] shrink-0 inline-flex items-center gap-1"
                                >
                                  <Clock className="w-3 h-3" />
                                  Unlock
                                </button>
                              )}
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
                className="h-10 px-4 rounded-xl bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5"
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
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setShowAddModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#EFECE4] text-[#141413] border border-black/15 p-5 space-y-3 max-h-[90dvh] overflow-y-auto"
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
                <label className="block font-mono-tech text-[10px] uppercase tracking-wider text-[#57534E] mb-1">
                  Short Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Builders Meetup"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
                />
              </div>

              <div>
                <label className="block font-mono-tech text-[10px] uppercase tracking-wider text-[#57534E] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this event about?"
                  className="w-full p-3 rounded-xl bg-white border border-black/15 text-sm resize-none"
                />
              </div>

              <div>
                <label className="block font-mono-tech text-[10px] uppercase tracking-wider text-[#57534E] mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Main Hall, Downtown"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
                />
              </div>

              <div>
                <label className="block font-mono-tech text-[10px] uppercase tracking-wider text-[#57534E] mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="AI, Web3, Founders, Design"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#141413] text-white text-sm font-medium hover:bg-black transition"
              >
                Save Event
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
