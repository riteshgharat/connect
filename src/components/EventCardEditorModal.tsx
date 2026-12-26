import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { db, type ConnectEvent } from '../db/database';
import { mergeUniqueTags } from '../lib/useTagChips';

const MAX_EVENT_TAGS = 8;

interface EventCardEditorModalProps {
  event: ConnectEvent | null;
  onClose: () => void;
}

export function EventCardEditorModal({ event, onClose }: EventCardEditorModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [eventTagsInput, setEventTagsInput] = useState('');

  useEffect(() => {
    if (!event) return;
    setTitle(event.title);
    setDescription(event.description ?? '');
    setVenue(event.venue === 'TBD' ? '' : event.venue ?? '');
    setEventTagsInput((event.tags ?? []).join(', '));
  }, [event]);

  if (!event) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    await db.events.update(event.id, {
      title: cleanTitle,
      description: description.trim(),
      venue: venue.trim() || 'TBD',
      tags: mergeUniqueTags([], eventTagsInput, MAX_EVENT_TAGS),
    });
    onClose();
  };

  const inputStyle = {
    backgroundColor: 'var(--ft-surface-raised)',
    borderColor: 'var(--ft-line)',
    color: 'var(--ft-fg)',
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center animate-ft-backdrop">
      <div
        style={{
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto animate-ft-sheet-up"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p
              style={{ color: 'var(--ft-accent)' }}
              className="font-mono-tech text-[10px] uppercase tracking-wider"
            >
              Event Information
            </p>
            <h2 className="font-display text-2xl leading-tight">Edit Event</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event editor"
            className="p-1.5 rounded-full hover:bg-black/5 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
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
              style={inputStyle}
              className="w-full h-10 px-3 rounded-xl border text-sm"
            />
          </div>

          <div>
            <label
              style={{ color: 'var(--ft-fg-muted)' }}
              className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
            >
              Event Tags (comma-separated, max {MAX_EVENT_TAGS})
            </label>
            <input
              type="text"
              value={eventTagsInput}
              onChange={(e) => setEventTagsInput(e.target.value)}
              placeholder="AI, Web3, Founders, Design"
              style={inputStyle}
              className="w-full h-10 px-3 rounded-xl border text-sm"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              style={{ backgroundColor: 'var(--ft-fg)', color: 'var(--ft-bg)' }}
              className="flex-1 h-11 rounded-xl text-sm font-medium hover:brightness-95 transition"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
