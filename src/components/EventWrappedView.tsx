import { useMemo } from 'react';
import { ArrowLeft, Check, Download, ExternalLink, Network } from 'lucide-react';
import { db, type ConnectEvent, type Connection } from '../db/database';
import { connectionToVCard } from '../lib/validation';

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
    () => connections.filter((c) => c.eventId === event.id).sort((a, b) => b.createdAt - a.createdAt),
    [connections, event.id]
  );

  const topSkills = useMemo(() => {
    const counts = new Map<string, number>();
    eventConns.forEach((c) => c.skills.forEach((s) => counts.set(s, (counts.get(s) || 0) + 1)));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => k);
  }, [eventConns]);

  const safeSlug = (raw: string, fallback: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback;

  const exportWrappedPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const appEl = document.getElementById('app') || document.documentElement;
    const cs = getComputedStyle(appEl);
    const bg = cs.getPropertyValue('--ft-bg').trim() || '#F7F4EE';
    const surface = cs.getPropertyValue('--ft-surface-opaque').trim() || '#EFECE4';
    const fg = cs.getPropertyValue('--ft-fg').trim() || '#141413';
    const fgMuted = cs.getPropertyValue('--ft-fg-muted').trim() || '#57534E';
    const accent = cs.getPropertyValue('--ft-accent').trim() || '#1D4ED8';
    const line = cs.getPropertyValue('--ft-line').trim() || 'rgba(20, 20, 19, 0.2)';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1920);

    // Subtle dot pattern
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.14;
    for (let x = 40; x < 1080; x += 48) {
      for (let y = 40; y < 1920; y += 48) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Ticket Card
    ctx.fillStyle = surface;
    ctx.strokeStyle = line;
    ctx.lineWidth = 4;
    ctx.fillRect(80, 160, 920, 1580);
    ctx.strokeRect(80, 160, 920, 1580);

    ctx.fillStyle = accent;
    ctx.font = '600 32px monospace';
    ctx.fillText('CONNECT · EVENT WRAPPED', 140, 260);

    ctx.fillStyle = fg;
    ctx.font = 'bold 76px Georgia, serif';
    ctx.fillText(event.title.slice(0, 24), 140, 370);

    ctx.font = 'bold 210px Georgia, serif';
    ctx.fillStyle = accent;
    ctx.fillText(String(eventConns.length), 140, 620);
    ctx.font = '500 36px sans-serif';
    ctx.fillStyle = fgMuted;
    ctx.fillText('Builders Met & Connected', 140, 680);

    ctx.fillStyle = fg;
    ctx.font = '500 34px monospace';
    ctx.fillText(`TOP SKILLS: ${topSkills.join(', ') || 'General'}`, 140, 800);
    const followedCount = eventConns.filter((c) => c.followedUp).length;
    ctx.fillText(`FOLLOWED UP: ${followedCount}/${eventConns.length}`, 140, 860);

    ctx.font = '600 36px sans-serif';
    ctx.fillText('PEOPLE YOU MET:', 140, 980);
    eventConns.slice(0, 6).forEach((c, idx) => {
      const y = 1060 + idx * 95;
      ctx.fillStyle = fg;
      ctx.font = '600 34px sans-serif';
      ctx.fillText(`• ${c.name}`, 140, y);
      ctx.fillStyle = fgMuted;
      ctx.font = '400 26px sans-serif';
      ctx.fillText(c.headline.slice(0, 44), 170, y + 36);
    });

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${safeSlug(event.title, 'event')}-wrapped.png`;
    a.click();
  };

  const downloadVcf = (c: Connection) => {
    const blob = new Blob([connectionToVCard(c)], { type: 'text/vcard' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug(c.name, 'contact')}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

          <div className="flex items-center gap-1.5">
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
            <button
              type="button"
              onClick={exportWrappedPng}
              style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
              className="px-2.5 py-1.5 rounded-full text-xs font-mono-tech inline-flex items-center gap-1 hover:brightness-95 transition"
            >
              <Download className="w-3.5 h-3.5" /> 9:16 PNG
            </button>
          </div>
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
                {c.portfolioUrl && (
                  <a
                    href={c.portfolioUrl}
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
