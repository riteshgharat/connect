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

  const radarDrops = eventConns.filter((c) => c.shareMode === 'radar').length;

  const exportWrappedPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F7F4EE';
    ctx.fillRect(0, 0, 1080, 1920);

    // Subtle dot pattern
    ctx.fillStyle = 'rgba(29, 78, 216, 0.14)';
    for (let x = 40; x < 1080; x += 48) {
      for (let y = 40; y < 1920; y += 48) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ticket Card
    ctx.fillStyle = '#EFECE4';
    ctx.strokeStyle = 'rgba(20, 20, 19, 0.2)';
    ctx.lineWidth = 4;
    ctx.fillRect(80, 160, 920, 1580);
    ctx.strokeRect(80, 160, 920, 1580);

    ctx.fillStyle = '#1D4ED8';
    ctx.font = '600 32px monospace';
    ctx.fillText('CONNECT · EVENT WRAPPED', 140, 260);

    ctx.fillStyle = '#141413';
    ctx.font = 'bold 76px Georgia, serif';
    ctx.fillText(event.title.slice(0, 24), 140, 370);

    ctx.font = 'bold 210px Georgia, serif';
    ctx.fillStyle = '#1D4ED8';
    ctx.fillText(String(eventConns.length), 140, 620);
    ctx.font = '500 36px sans-serif';
    ctx.fillStyle = '#57534E';
    ctx.fillText('Builders Met & Connected', 140, 680);

    ctx.fillStyle = '#141413';
    ctx.font = '500 34px monospace';
    ctx.fillText(`TOP SKILLS: ${topSkills.join(', ') || 'General'}`, 140, 800);
    ctx.fillText(`RADAR DROPS: ${radarDrops}`, 140, 860);

    ctx.font = '600 36px sans-serif';
    ctx.fillText('PEOPLE YOU MET:', 140, 980);
    eventConns.slice(0, 6).forEach((c, idx) => {
      const y = 1060 + idx * 95;
      ctx.fillStyle = '#141413';
      ctx.font = '600 34px sans-serif';
      ctx.fillText(`• ${c.name}`, 140, y);
      ctx.fillStyle = '#57534E';
      ctx.font = '400 26px sans-serif';
      ctx.fillText(c.headline.slice(0, 44), 170, y + 36);
    });

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${event.title.toLowerCase().replace(/\s+/g, '-')}-wrapped.png`;
    a.click();
  };

  const downloadVcf = (c: Connection) => {
    const blob = new Blob([connectionToVCard(c)], { type: 'text/vcard' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${c.name.toLowerCase().replace(/\s+/g, '-')}.vcf`;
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
              <Network className="w-3.5 h-3.5 text-[#1D4ED8]" /> View in Graph
            </button>
            <button
              type="button"
              onClick={exportWrappedPng}
              className="px-2.5 py-1.5 rounded-full bg-[#1D4ED8] text-white text-xs font-mono-tech inline-flex items-center gap-1"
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
            <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#1D4ED8]">
              Event History & Wrapped
            </p>
            <h1 className="font-display text-3xl leading-tight mt-0.5">{event.title}</h1>
            <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs">{event.venue}</p>
          </div>

          <div className="flex items-baseline gap-3">
            <span className="font-display text-6xl text-[#1D4ED8]">{eventConns.length}</span>
            <span style={{ color: 'var(--ft-fg-muted)' }} className="text-sm">Builders Met</span>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono-tech text-[11px] text-[#141413]">
            <div className="p-2.5 rounded-xl bg-white/90 border border-black/10">
              <div className="text-[#57534E]">Top Skill</div>
              <div className="font-semibold mt-0.5 truncate">{topSkills[0] || '—'}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/90 border border-black/10">
              <div className="text-[#57534E]">Radar Drops</div>
              <div className="font-semibold mt-0.5">{radarDrops}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/90 border border-black/10">
              <div className="text-[#57534E]">Followed Up</div>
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
                  <p className="text-xs text-[#57534E] mt-1">{c.headline}</p>
                </div>
                <button
                  type="button"
                  onClick={() => db.connections.update(c.id, { followedUp: !c.followedUp })}
                  className={`px-2 py-1 rounded-full font-mono-tech text-[10px] border inline-flex items-center gap-1 ${
                    c.followedUp
                      ? 'bg-emerald-600/15 text-emerald-800 border-emerald-600/30'
                      : 'bg-white text-[#57534E] border-black/10'
                  }`}
                >
                  <Check className="w-3 h-3" />
                  {c.followedUp ? 'Followed Up' : 'Mark Follow-Up'}
                </button>
              </div>

              {c.note && <p className="text-xs bg-white/90 text-[#141413] rounded-lg px-2.5 py-1.5">“{c.note}”</p>}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {c.portfolioUrl && (
                  <a
                    href={c.portfolioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-mono-tech text-[#1D4ED8] inline-flex items-center gap-1 hover:underline"
                  >
                    Portfolio <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => downloadVcf(c)}
                  className="text-xs font-mono-tech text-[#57534E] hover:text-[#141413]"
                >
                  Save .vcf
                </button>
              </div>
            </div>
          ))}

          {eventConns.length === 0 && (
            <p className="text-xs text-[#57534E] py-4 text-center">No connections recorded for this event.</p>
          )}
        </div>
      </div>
    </div>
  );
}
