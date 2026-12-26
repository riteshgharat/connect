import { useEffect, useState } from 'react';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import { db, type ConnectEvent, type EventCardOverride, type UserProfile } from '../db/database';
import { sanitizeExternalUrl } from '../lib/validation';
import { InfoTooltip } from './ui/InfoTooltip';

interface EventCardEditorModalProps {
  event: ConnectEvent | null;
  mainProfile: UserProfile;
  onClose: () => void;
}

export function EventCardEditorModal({
  event,
  mainProfile,
  onClose,
}: EventCardEditorModalProps) {
  const [headline, setHeadline] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [theme, setTheme] = useState<'auto' | 'paper' | 'obsidian'>('auto');

  useEffect(() => {
    if (!event) return;
    const ov = event.cardOverride;
    setHeadline(ov?.headline ?? '');
    setPortfolioUrl(ov?.portfolioUrl ?? '');
    setTagsInput(ov?.interests?.join(', ') ?? '');
    setTheme(ov?.theme ?? 'auto');
  }, [event]);

  if (!event) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const interests = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

    const cardOverride: EventCardOverride = {
      headline: headline.trim() || undefined,
      portfolioUrl: sanitizeExternalUrl(portfolioUrl),
      interests: interests.length > 0 ? interests : undefined,
      theme: theme !== 'auto' ? theme : undefined,
    };

    const isEmpty =
      !cardOverride.headline &&
      !cardOverride.portfolioUrl &&
      !cardOverride.interests &&
      !cardOverride.theme;

    await db.events.update(event.id, {
      cardOverride: isEmpty ? undefined : cardOverride,
    });
    onClose();
  };

  const handleReset = async () => {
    await db.events.update(event.id, { cardOverride: undefined });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div
        style={{
          backgroundColor: 'var(--ft-surface)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Event-Specific Card
              <InfoTooltip
                label="How event cards work"
                text="Overrides apply only to this event. Your main card stays untouched."
              />
            </p>
            <h2 className="font-display text-2xl leading-tight">{event.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card editor"
            className="p-1.5 rounded-full hover:bg-black/5 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label style={{ color: 'var(--ft-fg-muted)' }} className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1">
              Role / Headline (fallback: {mainProfile.headline || 'none'})
            </label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder={mainProfile.headline || 'e.g. Hackathon Team Lead'}
              className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
            />
          </div>

          <div>
            <label style={{ color: 'var(--ft-fg-muted)' }} className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1">
              Event-Specific Link / Demo URL
            </label>
            <input
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder={mainProfile.portfolioUrl || 'https://your-demo.app'}
              className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
            />
          </div>

          <div>
            <label style={{ color: 'var(--ft-fg-muted)' }} className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1">
              Tags for this event (comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder={mainProfile.interests.join(', ') || 'AI, Demo, Hiring'}
              className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
            />
          </div>

          <div>
            <label style={{ color: 'var(--ft-fg-muted)' }} className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1.5">
              Card Theme
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['auto', 'paper', 'obsidian'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`h-9 rounded-xl border text-xs font-mono-tech capitalize transition ${
                    theme === mode
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-white text-[#141413] border-black/15'
                  }`}
                >
                  {mode === 'auto' ? 'Main' : mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            {event.cardOverride && (
              <button
                type="button"
                onClick={handleReset}
                className="h-11 px-3 rounded-xl border border-black/15 bg-white text-[#141413] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
            <button
              type="submit"
              className="flex-1 h-11 rounded-xl bg-[#141413] text-white text-sm font-medium hover:bg-black transition"
            >
              Save Event Card
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
