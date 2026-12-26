import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Github,
  Globe,
  Linkedin,
  Lock,
  ShieldCheck,
  Twitter,
  X,
} from 'lucide-react';
import type { ConnectEvent, UserProfile } from '../db/database';
import {
  buildDropUrl,
  encodeDropPayload,
  formatSocialUrl,
  generateHandshakeId,
  maskName,
  type DropPayload,
} from '../lib/validation';
import { TicketButton } from './ui/TicketButton';
import { InfoTooltip } from './ui/InfoTooltip';

interface MutualDropSheetProps {
  incoming: DropPayload | null;
  myProfile: UserProfile;
  activeEvent?: ConnectEvent;
  sessionId: string;
  shareMode: 'qr' | 'nfc';
  expectedHandshakeId?: string;
  onClose: () => void;
  onSaveAndReciprocate: (note: string, quickTags: string[], handshakeId: string) => Promise<void>;
}

const QUICK_TOPICS = ['AI / Agents', 'Hardware', 'Hackathon Collab', 'Hiring / Gigs', 'Open Source'];

export function MutualDropSheet({
  incoming,
  myProfile,
  activeEvent,
  sessionId,
  shareMode,
  expectedHandshakeId,
  onClose,
  onSaveAndReciprocate,
}: MutualDropSheetProps) {
  const [note, setNote] = useState('');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [unlocked, setUnlocked] = useState(false);
  const [returnQr, setReturnQr] = useState('');

  useEffect(() => {
    setNote('');
    setSelectedTopics([]);
    // If this incoming QR already has ack=true matching an initiated handshake, unlock right away!
    const autoUnlocked = Boolean(incoming?.ack && expectedHandshakeId && incoming.hs === expectedHandshakeId);
    setUnlocked(autoUnlocked);
    setReturnQr('');
    if (autoUnlocked && incoming) {
      const hs = incoming.hs || expectedHandshakeId || generateHandshakeId();
      onSaveAndReciprocate('', [], hs).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.sid, incoming?.hs, expectedHandshakeId]);

  if (!incoming) return null;

  const eventLabel = incoming.e?.title || activeEvent?.title || 'Event';
  const effectiveHs = incoming.hs || expectedHandshakeId || generateHandshakeId();

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) => (prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]));
  };

  const handleReciprocateAndUnlock = async () => {
    await onSaveAndReciprocate(note.trim(), selectedTopics, effectiveHs);
    setUnlocked(true);
    const token = encodeDropPayload(
      myProfile,
      sessionId,
      activeEvent
        ? {
            id: activeEvent.id,
            title: activeEvent.title,
            desc: activeEvent.description,
            v: activeEvent.venue,
            tags: activeEvent.tags,
          }
        : incoming.e,
      { hs: effectiveHs, ack: true }
    );
    const url = buildDropUrl(token);
    const qr = await QRCode.toDataURL(url, { width: 192, margin: 1 });
    setReturnQr(qr);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div
        style={{
          backgroundColor: 'var(--ft-surface)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
      >
        <div style={{ borderColor: 'var(--ft-line)' }} className="flex items-center justify-between border-b border-dashed pb-3">
          <div style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[11px] flex items-center gap-1.5">
            {unlocked ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>
              {eventLabel} · {unlocked ? 'Mutual Unlocked' : 'Locked until both share'}
            </span>
            {!unlocked && (
              <InfoTooltip
                label="Why details are locked"
                text="Role, links, portfolio, and socials stay hidden until you share your pass back."
              />
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-full hover:bg-black/5">
            <X className="w-4 h-4" />
          </button>
        </div>

        {!unlocked ? (
          <>
            {/* Masked Preview — Details hidden until user shares back */}
            <div className="rounded-2xl bg-white/85 text-[#141413] border border-black/10 p-4 space-y-2 text-center">
              <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-600/30 mx-auto flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-700" />
              </div>
              <h2 className="font-display text-2xl leading-tight">{maskName(incoming.n)}</h2>
              <p className="font-mono-tech text-[10px] text-[#57534E]">
                {shareMode.toUpperCase()} · {effectiveHs.slice(-8)}
              </p>
            </div>

            {/* Quick 10s Context Note before unlocking */}
            <div className="space-y-2">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#57534E]">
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
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono-tech border transition ${
                        active
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-white/80 text-[#141413] border-black/10'
                      }`}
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
                className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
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
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600/15 text-emerald-800 font-mono-tech text-xs">
              <CheckCircle2 className="w-3.5 h-3.5" /> Mutual connection unlocked
            </div>

            {/* Unlocked Full Details */}
            <div className="space-y-1">
              <h2 className="font-display text-3xl leading-tight">{incoming.n}</h2>
              {incoming.h && <p className="text-sm text-[#57534E]">{incoming.h}</p>}
              {incoming.u && (
                <a
                  href={incoming.u}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-tech text-xs text-[#1D4ED8] hover:underline"
                >
                  {incoming.u.replace(/^https?:\/\//, '')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {/* 1-click follow-up pills */}
            <div className="flex flex-wrap gap-1.5 text-[#141413]">
              {incoming.u && (
                <a
                  href={incoming.u}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-xs flex items-center gap-1"
                >
                  <Globe className="w-3 h-3" /> Portfolio
                </a>
              )}
              {formatSocialUrl('x', incoming.s?.x) && (
                <a
                  href={formatSocialUrl('x', incoming.s?.x)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-xs flex items-center gap-1"
                >
                  <Twitter className="w-3 h-3" /> X
                </a>
              )}
              {formatSocialUrl('github', incoming.s?.gh) && (
                <a
                  href={formatSocialUrl('github', incoming.s?.gh)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-xs flex items-center gap-1"
                >
                  <Github className="w-3 h-3" /> GitHub
                </a>
              )}
              {formatSocialUrl('linkedin', incoming.s?.li) && (
                <a
                  href={formatSocialUrl('linkedin', incoming.s?.li)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-xs flex items-center gap-1"
                >
                  <Linkedin className="w-3 h-3" /> LinkedIn
                </a>
              )}
            </div>

            {/* Return QR so the other party also unlocks */}
            {returnQr && (
              <div className="rounded-2xl bg-white border border-black/10 p-3 text-center space-y-2">
                <p className="text-xs text-[#57534E]">
                  Let <strong className="text-[#141413]">{incoming.n}</strong> scan this Return QR to unlock your details too:
                </p>
                <div className="inline-block p-2 bg-white rounded-xl border border-black/10">
                  <img src={returnQr} alt="Return Handshake QR" className="w-36 h-36" />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 rounded-xl bg-[#141413] text-white text-sm font-medium"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
