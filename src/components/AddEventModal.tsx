import { useEffect, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { computeEventStatus, db, type ConnectEvent } from '../db/database';
import { buildCanonicalEventKey, computeEventHash } from '../lib/eventMatch';
import { generateEventId, MAX_ICS_BYTES } from '../lib/eventActions';
import {
  fromDateTimeLocalValue,
  parseIcsEvent,
  toDateTimeLocalValue,
} from '../lib/ics';
import { pushAppNotification } from '../lib/notifications';
import { useTagChips } from '../lib/useTagChips';
import { sanitizeExternalUrl } from '../lib/validation';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

const MAX_EVENT_TAGS = 8;

interface AddEventModalProps {
  open: boolean;
  hasActivePass: boolean;
  onClose: () => void;
  onCreated: (event: ConnectEvent) => void;
}

export function AddEventModal({
  open,
  hasActivePass,
  onClose,
  onCreated,
}: AddEventModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [eventUrl, setEventUrl] = useState('');
  const [host, setHost] = useState('');
  const [startInput, setStartInput] = useState(() => toDateTimeLocalValue(Date.now()));
  const [endInput, setEndInput] = useState(() => toDateTimeLocalValue(Date.now() + 2 * 3600_000));
  const [icsNotice, setIcsNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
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
  const drag = useExpandableSheet({ open, onClose });

  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    setStartInput(toDateTimeLocalValue(now));
    setEndInput(toDateTimeLocalValue(now + 2 * 3600_000));
    setIcsNotice(null);
  }, [open]);

  if (!open) return null;

  const handleIcsFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ICS_BYTES) {
      setIcsNotice({ tone: 'err', text: 'That .ics file is larger than 1 MB.' });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseIcsEvent(text);
      if (!parsed) {
        setIcsNotice({ tone: 'err', text: 'Could not find a valid event inside that .ics file.' });
        return;
      }
      setTitle(parsed.title);
      setDescription(parsed.description ?? '');
      setVenue(parsed.venue ?? '');
      setEventUrl(parsed.eventUrl ?? '');
      setHost(parsed.host ?? '');
      setStartInput(toDateTimeLocalValue(parsed.startAt));
      setEndInput(toDateTimeLocalValue(parsed.endAt));
      if (parsed.tags.length > 0) resetTags(parsed.tags);
      setIcsNotice({ tone: 'ok', text: `Auto-filled from ${file.name}. Review or save directly.` });
    } catch {
      setIcsNotice({ tone: 'err', text: 'Unable to read the selected .ics file.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const cleanDesc = description.trim();
    const cleanVenue = venue.trim() || 'TBD';
    const cleanUrl = sanitizeExternalUrl(eventUrl);
    const cleanHost = host.trim() || undefined;
    const finalTags = flushTags();

    const now = Date.now();
    const parsedStart = fromDateTimeLocalValue(startInput) ?? now;
    const rawEnd = fromDateTimeLocalValue(endInput);
    const parsedEnd = rawEnd && rawEnd >= parsedStart ? rawEnd : parsedStart + 2 * 3600_000;

    setTitle('');
    setDescription('');
    setVenue('');
    setEventUrl('');
    setHost('');
    setIcsNotice(null);
    resetTags([]);
    onClose();

    const id = generateEventId();
    const status = computeEventStatus(parsedStart, parsedEnd, now);
    const created: ConnectEvent = {
      id,
      title: cleanTitle,
      description: cleanDesc,
      venue: cleanVenue,
      eventUrl: cleanUrl,
      host: cleanHost,
      tags: finalTags,
      canonicalKey: buildCanonicalEventKey(cleanTitle, parsedStart, cleanUrl),
      eventHash: computeEventHash(cleanTitle, parsedStart, cleanUrl),
      externalIds: [],
      startAt: parsedStart,
      endAt: parsedEnd,
      status,
      isActivePass: !hasActivePass && status !== 'past',
      notifyOnStart: false,
    };

    await db.events.put(created);
    onCreated(created);

    await pushAppNotification({
      type: 'event_start',
      title: `Event Added: ${cleanTitle}`,
      body:
        cleanVenue !== 'TBD'
          ? `Ready to connect at ${cleanVenue}.`
          : 'Open your card to share your event QR.',
      eventId: id,
    });
  };

  const inputStyle = {
    backgroundColor: 'var(--ft-surface-raised)',
    borderColor: 'var(--ft-line)',
    color: 'var(--ft-fg)',
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center animate-ft-backdrop"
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
        className="liquid-sheet relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border px-5 pb-5 pt-6 space-y-3 max-h-[90dvh] overflow-y-auto animate-ft-sheet-up"
      >
        <SheetGrabber drag={drag} />
        <div
          className="flex items-center justify-between touch-none select-none"
        >
          <h2 className="font-display text-2xl">New Event</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-full hover:bg-black/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div
            style={{
              backgroundColor: 'var(--ft-surface-raised)',
              borderColor: 'var(--ft-line)',
            }}
            className="rounded-2xl border border-dashed p-2.5"
          >
            <label
              style={{
                backgroundColor: 'var(--ft-accent-soft)',
                color: 'var(--ft-accent)',
              }}
              className="h-10 w-full rounded-xl font-mono-tech text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-95 active:scale-[0.99] transition focus-within:ring-2 focus-within:ring-[var(--ft-accent-soft)]"
            >
              <FileUp className="w-3.5 h-3.5" />
              Auto-fill from .ics file
              <input
                type="file"
                accept=".ics,text/calendar"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handleIcsFileSelected(f);
                }}
              />
            </label>
          </div>
          {icsNotice && (
            <p
              style={{
                color: icsNotice.tone === 'ok' ? 'var(--ft-success)' : 'var(--ft-warning)',
              }}
              className="font-mono-tech text-[10px] px-1"
            >
              {icsNotice.text}
            </p>
          )}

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
              style={inputStyle}
              className="w-full h-10 px-3 rounded-xl border text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Starts
              </label>
              <input
                type="datetime-local"
                value={startInput}
                onChange={(e) => setStartInput(e.target.value)}
                style={inputStyle}
                className="event-datetime-input w-full min-w-0 h-10 px-2.5 rounded-xl border text-xs font-mono-tech"
              />
            </div>
            <div className="min-w-0">
              <label
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Ends
              </label>
              <input
                type="datetime-local"
                value={endInput}
                min={startInput}
                onChange={(e) => setEndInput(e.target.value)}
                style={inputStyle}
                className="event-datetime-input w-full min-w-0 h-10 px-2.5 rounded-xl border text-xs font-mono-tech"
              />
            </div>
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
              style={inputStyle}
              className="w-full p-3 rounded-xl border text-sm resize-y min-h-[64px] max-h-64"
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
              style={inputStyle}
              className="w-full h-10 px-3 rounded-xl border text-sm"
            />
          </div>

          <div>
            <label
              style={{ color: 'var(--ft-fg-muted)' }}
              className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
            >
              Event URL (optional)
            </label>
            <input
              type="url"
              value={eventUrl}
              onChange={(e) => setEventUrl(e.target.value)}
              placeholder="https://event-site.com/..."
              style={inputStyle}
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
  );
}
