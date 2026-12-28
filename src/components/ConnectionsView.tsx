import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Github,
  Globe,
  Linkedin,
  Lock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { XIcon } from './ui/XIcon';
import { db, type Connection } from '../db/database';
import { formatSocialUrl, maskName, sanitizeExternalUrl } from '../lib/validation';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface ConnectionsViewProps {
  connections: Connection[];
  onCompletePending: (conn: Connection) => void;
  onSelectConnection: (conn: Connection) => void;
}

export function ConnectionsView({
  connections,
  onCompletePending,
  onSelectConnection,
}: ConnectionsViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'mutual' | 'pending'>('all');
  const [pendingDelete, setPendingDelete] = useState<Connection | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...connections]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter((c) => {
        if (filter === 'mutual' && c.handshakeStatus !== 'mutual') return false;
        if (filter === 'pending' && c.handshakeStatus === 'mutual') return false;
        if (!q) return true;
        const isMutual = c.handshakeStatus === 'mutual';
        return (
          c.eventTitle.toLowerCase().includes(q) ||
          c.skills.some((s) => s.toLowerCase().includes(q)) ||
          (isMutual &&
            (c.name.toLowerCase().includes(q) ||
              c.headline.toLowerCase().includes(q) ||
              c.note.toLowerCase().includes(q)))
        );
      });
  }, [connections, query, filter]);

  const mutualCount = connections.filter((c) => c.handshakeStatus === 'mutual').length;
  const pendingCount = connections.length - mutualCount;

  return (
    <div
      style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
      className="min-h-[calc(100dvh-3.25rem)] px-4 pb-24 transition-colors duration-200"
    >
      <div className="max-w-md mx-auto space-y-3.5">
        <div
          style={{ backgroundColor: 'var(--ft-bg)' }}
          className="sticky top-[52px] z-20 -mx-4 px-4 pt-4 pb-3 space-y-3.5"
        >
        <div className="flex items-end justify-between gap-2">
          <h1 className="font-display text-3xl leading-none">Connections</h1>
          {connections.length > 0 && (
            <span style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[11px]">
              {mutualCount} mutual{pendingCount > 0 ? ` · ${pendingCount} pending` : ''}
            </span>
          )}
        </div>

        {/* Search and filters only make sense once there are people */}
        {connections.length > 0 && (
          <>
            {/* Searchbar */}
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
              }}
              className="flex items-center gap-2 h-10 px-3 rounded-2xl border shadow-xs focus-within:border-[var(--ft-accent)] focus-within:ring-2 focus-within:ring-[var(--ft-accent-soft)] transition"
            >
              <Search style={{ color: 'var(--ft-fg-muted)' }} className="w-4 h-4 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search people, events, notes, tags..."
                style={{ color: 'var(--ft-fg)' }}
                className="w-full bg-transparent text-sm outline-none placeholder:opacity-60"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                  <X style={{ color: 'var(--ft-fg-muted)' }} className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Status Chips */}
            <div className="flex gap-1.5">
              {(['all', 'mutual', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  style={
                    filter === st
                      ? {
                          backgroundColor: 'var(--ft-accent)',
                          color: 'var(--ft-bg)',
                          borderColor: 'var(--ft-accent)',
                        }
                      : {
                          backgroundColor: 'var(--ft-surface)',
                          color: 'var(--ft-fg-muted)',
                          borderColor: 'var(--ft-line)',
                        }
                  }
                  className="px-3 py-1 rounded-full text-xs font-mono-tech border capitalize transition hover:brightness-95"
                >
                  {st}
                </button>
              ))}
            </div>
          </>
        )}
        </div>

        {/* Connections List */}
        <div className="space-y-2.5">
          {filtered.map((c) => {
            const isMutual = c.handshakeStatus === 'mutual';
            return (
              <div
                key={c.id}
                onClick={() => {
                  if (isMutual) onSelectConnection(c);
                }}
                style={{
                  backgroundColor: 'var(--ft-surface)',
                  borderColor: 'var(--ft-line)',
                }}
                className={`rounded-2xl border p-3.5 space-y-2 shadow-xs ${
                  isMutual ? 'cursor-pointer hover:brightness-[0.98] transition' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-xl leading-tight flex items-center gap-1.5 truncate">
                      {isMutual ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      {isMutual ? c.name : `${maskName(c.name)} (Locked)`}
                    </p>
                    <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px] truncate mt-0.5">
                      {c.eventTitle} · {c.shareMode.toUpperCase()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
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
                        className="px-2.5 py-1 rounded-xl border font-mono-tech text-[10px] inline-flex items-center gap-1"
                      >
                        <Clock className="w-3 h-3" />
                        Unlock
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDelete(c);
                      }}
                      aria-label={`Remove ${isMutual ? c.name : 'pending connection'}`}
                      style={{ color: 'var(--ft-fg-muted)' }}
                      className="p-1.5 rounded-lg hover:text-[#E14B32] hover:bg-black/5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isMutual && (
                  <>
                    {c.headline && <p className="text-xs opacity-90">{c.headline}</p>}
                    {c.note && (
                      <p
                        style={{ color: 'var(--ft-fg-muted)', borderColor: 'var(--ft-accent)' }}
                        className="text-xs italic border-l-2 pl-2"
                      >
                        {c.note}
                      </p>
                    )}

                    {c.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {c.skills.slice(0, 6).map((sk) => (
                          <span
                            key={sk}
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                            }}
                            className="px-2 py-0.5 rounded-md border font-mono-tech text-[10px]"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}

                    {(sanitizeExternalUrl(c.portfolioUrl) || c.socials.github || c.socials.x || c.socials.linkedin) && (
                      <div className="flex flex-wrap gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                        {sanitizeExternalUrl(c.portfolioUrl) && (
                          <a
                            href={sanitizeExternalUrl(c.portfolioUrl)}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                            }}
                            className="px-2.5 py-1 rounded-full border text-[11px] inline-flex items-center gap-1"
                          >
                            <Globe className="w-3 h-3" /> Site <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                          </a>
                        )}
                        {formatSocialUrl('github', c.socials.github) && (
                          <a
                            href={formatSocialUrl('github', c.socials.github)}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                            }}
                            className="px-2.5 py-1 rounded-full border text-[11px] inline-flex items-center gap-1"
                          >
                            <Github className="w-3 h-3" /> GitHub
                          </a>
                        )}
                        {formatSocialUrl('x', c.socials.x) && (
                          <a
                            href={formatSocialUrl('x', c.socials.x)}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                            }}
                            className="px-2.5 py-1 rounded-full border text-[11px] inline-flex items-center gap-1"
                          >
                            <XIcon className="w-3 h-3" /> X
                          </a>
                        )}
                        {formatSocialUrl('linkedin', c.socials.linkedin) && (
                          <a
                            href={formatSocialUrl('linkedin', c.socials.linkedin)}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              backgroundColor: 'var(--ft-surface-raised)',
                              borderColor: 'var(--ft-line)',
                            }}
                            className="px-2.5 py-1 rounded-full border text-[11px] inline-flex items-center gap-1"
                          >
                            <Linkedin className="w-3 h-3" /> LinkedIn
                          </a>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="mx-auto max-w-xs rounded-2xl border p-5 text-center space-y-1.5 shadow-sm"
            >
              <p className="font-display text-xl">
                {connections.length === 0 ? 'No connections yet' : 'No matches found'}
              </p>
              <p className="text-xs opacity-70">
                {connections.length === 0
                  ? 'Share your card at an event to start connecting.'
                  : 'Try a different search or filter.'}
              </p>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Remove person?"
        message={
          pendingDelete
            ? `Remove ${
                pendingDelete.handshakeStatus === 'mutual'
                  ? pendingDelete.name
                  : maskName(pendingDelete.name)
              } from your connections? This cannot be undone.`
            : ''
        }
        confirmLabel="Remove"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) {
            await db.connections.delete(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
