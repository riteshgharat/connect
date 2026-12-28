import { useMemo } from 'react';
import { ArrowLeft, Check, ExternalLink, Network } from 'lucide-react';
import { db, type ConnectEvent, type Connection } from '../db/database';
import { downloadConnectionVcf, sanitizeExternalUrl } from '../lib/validation';
import { connectionBelongsToEvent } from '../lib/eventMatch';
import { computeEventWrapSummary } from '../lib/eventWrap';

interface EventWrappedViewProps {
  event: ConnectEvent;
  connections: Connection[];
  onBack: () => void;
  onViewInGraph: (eventId: string) => void;
}

export function EventWrappedView({
  event,
  connections,
  onBack,
  onViewInGraph,
}: EventWrappedViewProps) {
  const eventConns = useMemo(
    () =>
      connections
        .filter((c) => connectionBelongsToEvent(c, event.id))
        .sort((a, b) => b.createdAt - a.createdAt),
    [connections, event.id]
  );

  const { topSkills } = useMemo(
    () => computeEventWrapSummary(connections, event.id, event.wrappedAt ?? 0),
    [connections, event.id, event.wrappedAt]
  );

  const downloadVcf = downloadConnectionVcf;
  const generatedLabel = event.wrappedAt
    ? new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(event.wrappedAt)
    : null;

  return (
    <div
      style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
      className="min-h-[calc(100dvh-3.25rem)] px-4 pt-4 pb-24 transition-colors duration-200"
    >
      <div className="max-w-md mx-auto space-y-4">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            style={{ color: 'var(--ft-fg-muted)' }}
            className="inline-flex items-center gap-1 text-xs font-mono-tech hover:opacity-100"
          >
            <ArrowLeft className="w-4 h-4" /> Events
          </button>

          <button
            type="button"
            onClick={() => onViewInGraph(event.id)}
            style={{
              backgroundColor: 'var(--ft-surface)',
              borderColor: 'var(--ft-line)',
              color: 'var(--ft-fg)',
            }}
            className="px-2.5 py-1.5 rounded-full border text-xs font-mono-tech inline-flex items-center gap-1"
          >
            <Network className="w-3.5 h-3.5" style={{ color: 'var(--ft-accent)' }} /> View in Graph
          </button>
        </div>

        {/* Wrapped Hero */}
        <div
          style={{
            backgroundColor: 'var(--ft-surface)',
            borderColor: 'var(--ft-line)',
          }}
          className="rounded-3xl border p-5 space-y-4"
        >
          <div>
            <p
              style={{ color: 'var(--ft-accent)' }}
              className="font-mono-tech text-[11px] uppercase tracking-wider"
            >
              Event History &amp; Wrapped
            </p>
            <h1 className="font-display text-3xl leading-tight mt-0.5">{event.title}</h1>
            <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">{event.venue}</p>
            {generatedLabel && (
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider mt-1.5"
              >
                Wrapped generated · {generatedLabel}
              </p>
            )}
            {!generatedLabel && event.status === 'past' && (
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[10px] uppercase tracking-wider mt-1.5"
              >
                Preparing Wrapped…
              </p>
            )}
          </div>

          <div className="flex items-baseline gap-3">
            <span style={{ color: 'var(--ft-accent)' }} className="font-display text-6xl">
              {eventConns.length}
            </span>
            <span style={{ color: 'var(--ft-fg-muted)' }} className="text-sm">Builders Met</span>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px]">
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="p-2.5 rounded-xl border"
            >
              <div style={{ color: 'var(--ft-fg-muted)' }}>Top Skill</div>
              <div className="font-semibold mt-0.5 truncate">{topSkills[0] || '—'}</div>
            </div>
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="p-2.5 rounded-xl border"
            >
              <div style={{ color: 'var(--ft-fg-muted)' }}>Followed Up</div>
              <div className="font-semibold mt-0.5">
                {eventConns.filter((c) => c.followedUp).length}/{eventConns.length}
              </div>
            </div>
          </div>
        </div>

        {/* Actual Connections Made */}
        <div className="space-y-2">
          <h2 style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-xs uppercase tracking-wider">
            People You Met ({eventConns.length})
          </h2>
          {eventConns.map((c) => (
            <div
              key={c.id}
              style={{
                backgroundColor: 'var(--ft-surface)',
                borderColor: 'var(--ft-line)',
              }}
              className="rounded-2xl border p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl leading-none">{c.name}</h3>
                  <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs mt-1">
                    {c.headline}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => db.connections.update(c.id, { followedUp: !c.followedUp })}
                  style={
                    c.followedUp
                      ? {
                          backgroundColor: 'var(--ft-success-bg)',
                          color: 'var(--ft-success)',
                          borderColor: 'var(--ft-success-border)',
                        }
                      : {
                          backgroundColor: 'var(--ft-surface-raised)',
                          color: 'var(--ft-fg-muted)',
                          borderColor: 'var(--ft-line)',
                        }
                  }
                  className="px-2 py-1 rounded-full font-mono-tech text-[10px] border inline-flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  {c.followedUp ? 'Followed Up' : 'Mark Follow-Up'}
                </button>
              </div>

              {c.note && (
                <p
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    color: 'var(--ft-fg)',
                  }}
                  className="text-xs rounded-lg px-2.5 py-1.5"
                >
                  “{c.note}”
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {sanitizeExternalUrl(c.portfolioUrl) && (
                  <a
                    href={sanitizeExternalUrl(c.portfolioUrl)}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--ft-accent)' }}
                    className="text-xs font-mono-tech inline-flex items-center gap-1 hover:underline"
                  >
                    Portfolio <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => downloadVcf(c)}
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="text-xs font-mono-tech hover:opacity-70"
                >
                  Save .vcf
                </button>
              </div>
            </div>
          ))}

          {eventConns.length === 0 && (
            <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs py-4 text-center">
              No connections recorded for this event.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
