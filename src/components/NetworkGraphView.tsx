import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation } from 'd3-force';
import {
  ArrowUpDown,
  CheckCircle2,
  List,
  Lock,
  Minus,
  Move,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ConnectEvent, Connection } from '../db/database';
import { maskName } from '../lib/validation';

interface NetworkGraphViewProps {
  events: ConnectEvent[];
  connections: Connection[];
  isDark?: boolean;
  initialEventFilter?: string | null;
  onSelectConnection: (conn: Connection) => void;
  onOpenEvent: (eventId: string) => void;
}

type StatusFilter = 'all' | 'mutual' | 'pending';
type SortMode = 'recent' | 'name' | 'event' | 'connections';

interface GraphNode {
  id: string;
  kind: 'event' | 'person';
  label: string;
  sublabel?: string;
  skills?: string[];
  eventId?: string;
  isMutual?: boolean;
  degree: number;
  conn?: Connection;
  x?: number;
  y?: number;
}

interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  kind: 'event' | 'tag';
}

export function NetworkGraphView({
  events,
  connections,
  isDark = false,
  initialEventFilter = null,
  onSelectConnection,
  onOpenEvent,
}: NetworkGraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // React's delegated wheel listener is passive, so preventDefault must be
    // attached natively with { passive: false } to stop page scroll while zooming.
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.min(2.8, Math.max(0.4, z - e.deltaY * 0.001)));
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, []);
  const [eventFilter, setEventFilter] = useState<string | null>(initialEventFilter);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showListDrawer, setShowListDrawer] = useState(false);

  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Multi-pointer tracking for 1-finger pan + 2-finger pinch zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1.0);
  const movedRef = useRef(false);
  const lastSingleRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setEventFilter(initialEventFilter);
  }, [initialEventFilter]);

  const activeFilterCount =
    (eventFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (sortMode !== 'recent' ? 1 : 0);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    events.forEach((e) => e.tags?.forEach((t) => s.add(t)));
    connections.forEach((c) => c.skills.forEach((sk) => s.add(sk)));
    return Array.from(s).slice(0, 16);
  }, [events, connections]);

  const filteredConnections = useMemo(() => {
    const filtered = connections.filter((c) => {
      if (eventFilter && c.eventId !== eventFilter) return false;
      if (statusFilter === 'mutual' && c.handshakeStatus !== 'mutual') return false;
      if (statusFilter === 'pending' && c.handshakeStatus === 'mutual') return false;
      if (tagFilter) {
        const ev = events.find((e) => e.id === c.eventId);
        const hasTag = c.skills.includes(tagFilter) || Boolean(ev?.tags?.includes(tagFilter));
        if (!hasTag) return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const ev = events.find((e) => e.id === c.eventId);
        const isMutual = c.handshakeStatus === 'mutual';
        const hit =
          (isMutual && c.name.toLowerCase().includes(q)) ||
          (isMutual && c.headline.toLowerCase().includes(q)) ||
          (isMutual && c.note.toLowerCase().includes(q)) ||
          c.eventTitle.toLowerCase().includes(q) ||
          Boolean(ev?.description?.toLowerCase().includes(q)) ||
          Boolean(ev?.venue?.toLowerCase().includes(q)) ||
          Boolean(ev?.tags?.some((t) => t.toLowerCase().includes(q))) ||
          c.skills.some((sk) => sk.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    const eventCounts = new Map<string, number>();
    filtered.forEach((c) => {
      eventCounts.set(c.eventId, (eventCounts.get(c.eventId) ?? 0) + 1);
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'name') return a.name.localeCompare(b.name);
      if (sortMode === 'event') return a.eventTitle.localeCompare(b.eventTitle);
      if (sortMode === 'connections') {
        return (eventCounts.get(b.eventId) ?? 0) - (eventCounts.get(a.eventId) ?? 0);
      }
      return b.createdAt - a.createdAt;
    });
  }, [connections, events, eventFilter, statusFilter, tagFilter, searchQuery, sortMode]);

  const { nodes, links, nodeMap } = useMemo(() => {
    const evNodeMap = new Map<string, GraphNode>();
    events.forEach((ev) => {
      if (eventFilter && ev.id !== eventFilter) return;
      if (tagFilter && !ev.tags?.includes(tagFilter)) {
        if (!filteredConnections.some((c) => c.eventId === ev.id)) return;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const evHit =
          ev.title.toLowerCase().includes(q) ||
          Boolean(ev.description?.toLowerCase().includes(q)) ||
          Boolean(ev.venue?.toLowerCase().includes(q)) ||
          Boolean(ev.tags?.some((t) => t.toLowerCase().includes(q)));
        if (!evHit && !filteredConnections.some((c) => c.eventId === ev.id)) return;
      }
      evNodeMap.set(ev.id, {
        id: `ev:${ev.id}`,
        kind: 'event',
        label: ev.title,
        sublabel: ev.description || ev.venue,
        skills: ev.tags,
        eventId: ev.id,
        degree: 0,
      });
    });

    const nList: GraphNode[] = Array.from(evNodeMap.values());
    const lList: GraphLink[] = [];
    const personNodes: GraphNode[] = [];

    filteredConnections.forEach((c) => {
      const evKey = `ev:${c.eventId}`;
      if (!evNodeMap.has(c.eventId)) {
        const fallbackEv: GraphNode = {
          id: evKey,
          kind: 'event',
          label: c.eventTitle,
          eventId: c.eventId,
          degree: 0,
        };
        evNodeMap.set(c.eventId, fallbackEv);
        nList.push(fallbackEv);
      }
      const isMutual = c.handshakeStatus === 'mutual';
      const pNode: GraphNode = {
        id: `p:${c.id}`,
        kind: 'person',
        label: isMutual ? c.name : maskName(c.name),
        sublabel: isMutual ? c.headline || c.eventTitle : 'Locked',
        skills: isMutual ? c.skills : [],
        eventId: c.eventId,
        isMutual,
        degree: 1,
        conn: c,
      };
      nList.push(pNode);
      personNodes.push(pNode);
      lList.push({ source: evKey, target: pNode.id, kind: 'event' });
      const hub = evNodeMap.get(c.eventId);
      if (hub) hub.degree += 1;
    });

    // O(n * k) skill-to-nodes index avoids O(n^2 * k^2) pairwise tag comparisons
    const skillIndex = new Map<string, GraphNode[]>();
    personNodes.forEach((node) => {
      if (!node.isMutual || !node.skills?.length) return;
      const seen = new Set<string>();
      node.skills.forEach((rawSkill) => {
        const key = rawSkill.trim().toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        const bucket = skillIndex.get(key);
        if (bucket) bucket.push(node);
        else skillIndex.set(key, [node]);
      });
    });
    const linkedPairs = new Set<string>();
    skillIndex.forEach((group) => {
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const a = group[i];
          const b = group[j];
          const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
          if (linkedPairs.has(pairKey)) continue;
          linkedPairs.add(pairKey);
          lList.push({ source: a.id, target: b.id, kind: 'tag' });
          a.degree += 1;
          b.degree += 1;
        }
      }
    });

    const sim = forceSimulation<GraphNode>(nList)
      .force(
        'link',
        forceLink<GraphNode, GraphLink>(lList)
          .id((d) => d.id)
          .distance((l) => (l.kind === 'event' ? 95 : 130))
          .strength((l) => (l.kind === 'event' ? 0.7 : 0.15))
      )
      .force('charge', forceManyBody().strength(-240))
      .force('collide', forceCollide<GraphNode>().radius((d) => (d.kind === 'event' ? 32 : 20)))
      .force('center', forceCenter(0, 0))
      .stop();

    for (let i = 0; i < 160; i += 1) sim.tick();

    const map = new Map<string, GraphNode>();
    nList.forEach((n) => map.set(n.id, n));

    return { nodes: nList, links: lList, nodeMap: map };
  }, [events, filteredConnections, eventFilter, tagFilter, searchQuery]);

  const activeFocusId = hoveredNodeId || selectedNodeId;
  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;

  useEffect(() => {
    if (selectedNodeId && !nodeMap.has(selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [selectedNodeId, nodeMap]);

  const neighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeFocusId) return set;
    set.add(activeFocusId);
    links.forEach((l) => {
      const sid = typeof l.source === 'string' ? l.source : l.source.id;
      const tid = typeof l.target === 'string' ? l.target : l.target.id;
      if (sid === activeFocusId) set.add(tid);
      if (tid === activeFocusId) set.add(sid);
    });
    return set;
  }, [activeFocusId, links]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // Resolve colors from active theme tokens (adaptive palette)
    const cs = window.getComputedStyle(canvas);
    const token = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    const bg = token('--ft-bg', isDark ? '#0F1115' : '#F7F4EE');
    const dotColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,19,0.12)';
    const eventColor = token('--ft-accent', isDark ? '#60A5FA' : '#1D4ED8');
    const mutualColor = isDark ? '#34D399' : '#059669';
    const pendingColor = isDark ? '#FBBF24' : '#D97706';
    const labelColor = token('--ft-fg', isDark ? '#E2E8F0' : '#141413');
    const subColor = token('--ft-fg-muted', isDark ? '#94A3B8' : '#57534E');
    const edgeBase = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(29,78,216,0.24)';
    const edgeTag = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(5,150,105,0.22)';
    const edgeDim = isDark ? 'rgba(148,163,184,0.07)' : 'rgba(20,20,19,0.07)';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, rect.width, rect.height);

    const gridStep = 26 * zoom;
    const offsetX = (((rect.width / 2 + pan.x) % gridStep) + gridStep) % gridStep;
    const offsetY = (((rect.height / 2 + pan.y) % gridStep) + gridStep) % gridStep;
    ctx.fillStyle = dotColor;
    for (let gx = offsetX; gx < rect.width; gx += gridStep) {
      for (let gy = offsetY; gy < rect.height; gy += gridStep) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(rect.width / 2 + pan.x, rect.height / 2 + pan.y);
    ctx.scale(zoom, zoom);

    links.forEach((l) => {
      const s = l.source as GraphNode;
      const t = l.target as GraphNode;
      if (s.x == null || s.y == null || t.x == null || t.y == null) return;
      const isHighlighted =
        activeFocusId != null && (s.id === activeFocusId || t.id === activeFocusId);
      const dimmed = activeFocusId != null && !isHighlighted;

      ctx.beginPath();
      ctx.setLineDash(l.kind === 'tag' ? [3 / zoom, 4 / zoom] : []);
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
      ctx.lineWidth = (isHighlighted ? 1.8 : 1.0) / zoom;
      ctx.strokeStyle = isHighlighted
        ? l.kind === 'event'
          ? eventColor
          : mutualColor
        : dimmed
          ? edgeDim
          : l.kind === 'event'
            ? edgeBase
            : edgeTag;
      ctx.stroke();
    });
    ctx.setLineDash([]);

    nodes.forEach((n) => {
      if (n.x == null || n.y == null) return;
      const isEvent = n.kind === 'event';
      const isFocused = activeFocusId === n.id;
      const isNeighbor = neighborIds.has(n.id);
      const dimmed = activeFocusId != null && !isNeighbor;
      const baseR = isEvent ? Math.min(18, 9.5 + n.degree * 1.1) : 6.5;
      const r = isFocused ? baseR + 2 : baseR;

      if ((isEvent || isFocused) && !dimmed) {
        const grad = ctx.createRadialGradient(n.x, n.y, r * 0.4, n.x, n.y, r * 2.2);
        grad.addColorStop(
          0,
          isEvent
            ? isDark
              ? 'rgba(96,165,250,0.3)'
              : 'rgba(29,78,216,0.18)'
            : n.isMutual
              ? 'rgba(5,150,105,0.2)'
              : 'rgba(217,119,6,0.2)'
        );
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isEvent ? eventColor : n.isMutual ? mutualColor : pendingColor;
      ctx.globalAlpha = dimmed ? 0.25 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.lineWidth = (isFocused ? 2.2 : 1.5) / zoom;
      ctx.strokeStyle = isFocused ? labelColor : bg;
      ctx.stroke();

      if (!dimmed && (isEvent || isFocused || isNeighbor || zoom >= 0.85)) {
        ctx.font = `${isEvent ? '600 12px' : '500 10.5px'} "DM Sans", sans-serif`;
        ctx.fillStyle = labelColor;
        ctx.textAlign = 'center';
        ctx.fillText(n.label, n.x, n.y + r + 13);
      }
      if (!dimmed && !isEvent && (isFocused || zoom >= 1.35) && n.sublabel) {
        ctx.font = '400 9px "IBM Plex Mono", monospace';
        ctx.fillStyle = subColor;
        ctx.fillText(n.sublabel.slice(0, 28), n.x, n.y + r + 24);
      }
    });

    ctx.restore();
  }, [nodes, links, zoom, pan, activeFocusId, neighborIds, isDark]);

  const hitTest = (clientX: number, clientY: number): GraphNode | undefined => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const rect = canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - rect.width / 2 - pan.x) / zoom;
    const wy = (clientY - rect.top - rect.height / 2 - pan.y) / zoom;
    return nodes.find((n) => {
      if (n.x == null || n.y == null) return false;
      const r = n.kind === 'event' ? 20 : 14;
      return Math.hypot(wx - n.x, wy - n.y) <= r;
    });
  };

  const resetFilters = () => {
    setEventFilter(null);
    setTagFilter(null);
    setStatusFilter('all');
    setSearchQuery('');
    setSortMode('recent');
  };

  const surfaceClass = 'bg-[var(--ft-surface)] border-[var(--ft-line)] text-[var(--ft-fg)]';

  const hasGraphContent = events.length > 0 || connections.length > 0;

  return (
    <div
      style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
      className="fixed inset-x-0 top-13 bottom-14 z-10 overflow-hidden"
    >
      {/* Clean Top Controls: ONLY shown when graph has events or connections */}
      {hasGraphContent && (
      <div className="absolute top-3 inset-x-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            setShowFilters((v) => !v);
            setShowListDrawer(false);
          }}
          className={`pointer-events-auto h-9 px-3.5 rounded-full border shadow-sm backdrop-blur-md text-xs font-mono-tech flex items-center gap-1.5 transition ${
            showFilters || activeFilterCount > 0
              ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]'
              : surfaceClass
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Filters
          {activeFilterCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-white/25 text-[10px]">
              {activeFilterCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setShowListDrawer((v) => !v);
            setShowFilters(false);
          }}
          className={`pointer-events-auto h-9 px-3 rounded-full border shadow-sm backdrop-blur-md text-xs font-mono-tech flex items-center gap-1.5 transition ${
            showListDrawer ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]' : surfaceClass
          }`}
        >
          <List className="w-3.5 h-3.5" />
          List ({filteredConnections.length})
        </button>
      </div>
      )}

      {/* Collapsible Filter Section (all filters live here) */}
      {showFilters && (
        <div
          className={`absolute top-14 inset-x-3 z-30 rounded-2xl border shadow-2xl p-3.5 space-y-3 backdrop-blur-md max-h-[65dvh] overflow-y-auto ${surfaceClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[11px] uppercase tracking-wider opacity-70">
              Filters &amp; Sort
            </span>
            <div className="flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-mono-tech text-[10px] text-[var(--ft-accent)]"
                >
                  Reset
                </button>
              )}
              <button type="button" onClick={() => setShowFilters(false)} aria-label="Close filters">
                <X className="w-4 h-4 opacity-70" />
              </button>
            </div>
          </div>

          {/* Search */}
          <div
            className="flex items-center gap-2 h-9 px-3 rounded-xl border bg-[var(--ft-surface-raised)] border-[var(--ft-line)]"
          >
            <Search className="w-3.5 h-3.5 opacity-60" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search people, events, descriptions, tags..."
              className="w-full bg-transparent text-xs outline-none"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')}>
                <X className="w-3.5 h-3.5 opacity-60" />
              </button>
            )}
          </div>

          {/* Status */}
          <div className="space-y-1.5">
            <p className="font-mono-tech text-[10px] opacity-65">Status</p>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'mutual', 'pending'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono-tech border capitalize ${
                    statusFilter === st
                      ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]'
                      : 'border-[var(--ft-line)] bg-[var(--ft-surface-raised)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Sort */}
          <div className="space-y-1.5">
            <p className="font-mono-tech text-[10px] opacity-65 flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3" /> Sort By
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(['recent', 'name', 'event', 'connections'] as SortMode[]).map((sm) => (
                <button
                  key={sm}
                  type="button"
                  onClick={() => setSortMode(sm)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono-tech border capitalize ${
                    sortMode === sm
                      ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]'
                      : 'border-[var(--ft-line)] bg-[var(--ft-surface-raised)]'
                  }`}
                >
                  {sm}
                </button>
              ))}
            </div>
          </div>

          {/* Events */}
          {events.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-mono-tech text-[10px] opacity-65">Events</p>
              <div className="flex flex-wrap gap-1.5">
                {events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setEventFilter(eventFilter === ev.id ? null : ev.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono-tech border ${
                      eventFilter === ev.id
                        ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]'
                        : 'border-[var(--ft-line)] bg-[var(--ft-surface-raised)]'
                    }`}
                  >
                    {ev.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tags */}
          {allTags.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-mono-tech text-[10px] opacity-65">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono-tech border ${
                      tagFilter === tag
                        ? 'bg-[var(--ft-accent)] text-[var(--ft-bg)] border-[var(--ft-accent)]'
                        : 'border-[var(--ft-line)] bg-[var(--ft-surface-raised)]'
                    }`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Multi-touch Pinch-Zoom & Pan Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          movedRef.current = false;
          if (pointersRef.current.size === 1) {
            lastSingleRef.current = { x: e.clientX, y: e.clientY };
            pinchStartDistRef.current = null;
          } else if (pointersRef.current.size === 2) {
            const pts = Array.from(pointersRef.current.values());
            pinchStartDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            pinchStartZoomRef.current = zoom;
          }
        }}
        onPointerMove={(e) => {
          if (pointersRef.current.has(e.pointerId)) {
            pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
              const pts = Array.from(pointersRef.current.values());
              const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
              const factor = dist / pinchStartDistRef.current;
              setZoom(Math.min(2.8, Math.max(0.4, pinchStartZoomRef.current * factor)));
              movedRef.current = true;
            } else if (pointersRef.current.size === 1 && lastSingleRef.current) {
              const dx = e.clientX - lastSingleRef.current.x;
              const dy = e.clientY - lastSingleRef.current.y;
              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) movedRef.current = true;
              lastSingleRef.current = { x: e.clientX, y: e.clientY };
              setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
            }
          } else {
            const hit = hitTest(e.clientX, e.clientY);
            setHoveredNodeId(hit?.id ?? null);
          }
        }}
        onPointerUp={(e) => {
          const wasSingleTap = pointersRef.current.size === 1 && !movedRef.current;
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size < 2) pinchStartDistRef.current = null;
          if (pointersRef.current.size === 1) {
            const remaining = Array.from(pointersRef.current.values())[0];
            lastSingleRef.current = { x: remaining.x, y: remaining.y };
          } else {
            lastSingleRef.current = null;
          }
          if (wasSingleTap) {
            const hit = hitTest(e.clientX, e.clientY);
            setSelectedNodeId(hit?.id ?? null);
            if (showFilters) setShowFilters(false);
          }
        }}
        onPointerCancel={(e) => {
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size < 2) pinchStartDistRef.current = null;
        }}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Empty State */}
      {nodes.length === 0 && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center px-6">
          <div className={`rounded-2xl border p-5 text-center max-w-xs space-y-1.5 shadow-sm ${surfaceClass}`}>
            <p className="font-display text-xl">No graph nodes yet</p>
            <p className="text-xs opacity-70">
              Create an event and complete a QR/NFC handshake to grow your map.
            </p>
          </div>
        </div>
      )}

      {/* Legend & Zoom Controls: ONLY shown when graph has events or connections */}
      {hasGraphContent && (
        <>
          <div
            className={`absolute left-3 bottom-4 z-20 flex items-center gap-2.5 px-2.5 py-1.5 rounded-full border font-mono-tech text-[10px] ${surfaceClass}`}
          >
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[var(--ft-accent)]" /> Event
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#059669]" /> Mutual
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#D97706]" /> Pending
            </span>
          </div>

          <div className="absolute right-3 bottom-4 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.8, z + 0.25))}
              aria-label="Zoom in"
              className={`w-9 h-9 rounded-xl border shadow-md flex items-center justify-center ${surfaceClass}`}
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, z - 0.25))}
              aria-label="Zoom out"
              className={`w-9 h-9 rounded-xl border shadow-md flex items-center justify-center ${surfaceClass}`}
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setSelectedNodeId(null);
              }}
              aria-label="Reset zoom"
              className={`w-9 h-9 rounded-xl border shadow-md flex items-center justify-center ${surfaceClass}`}
            >
              <Move className="w-4 h-4" />
            </button>
          </div>
        </>
      )}

      {/* Sorted List Drawer */}
      {showListDrawer && (
        <div
          className={`absolute inset-x-3 top-14 bottom-16 z-30 rounded-2xl border shadow-2xl p-3 flex flex-col backdrop-blur-md ${surfaceClass}`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-current/10">
            <span className="font-mono-tech text-[11px] opacity-80">
              {filteredConnections.length} connections · sorted by {sortMode}
            </span>
            <button type="button" onClick={() => setShowListDrawer(false)}>
              <X className="w-4 h-4 opacity-70" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-current/8 mt-1">
            {filteredConnections.map((c) => {
              const isMutual = c.handshakeStatus === 'mutual';
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setShowListDrawer(false);
                    onSelectConnection(c);
                  }}
                  className="w-full py-2.5 px-1 text-left flex items-center justify-between gap-2 hover:bg-black/5 rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium flex items-center gap-1.5 truncate">
                      {isMutual ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                      )}
                      {isMutual ? c.name : `${maskName(c.name)} (Pending)`}
                    </p>
                    <p className="font-mono-tech text-[10px] opacity-65 truncate">
                      {c.eventTitle}
                      {isMutual && c.headline ? ` · ${c.headline}` : ''}
                    </p>
                  </div>
                  <span className="font-mono-tech text-[10px] text-[var(--ft-accent)] shrink-0">
                    {isMutual ? 'Open' : 'Unlock'}
                  </span>
                </button>
              );
            })}
            {filteredConnections.length === 0 && (
              <p className="py-8 text-center text-xs opacity-60">
                No matching connections for current filters.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Selected Node Inspector */}
      {selectedNode && !showListDrawer && !showFilters && (
        <div
          className={`absolute left-3 right-16 bottom-14 z-20 rounded-2xl border shadow-xl p-3 flex items-center justify-between gap-2 backdrop-blur-md ${surfaceClass}`}
        >
          <div className="min-w-0">
            <p className="font-display text-lg leading-tight truncate">{selectedNode.label}</p>
            {selectedNode.sublabel && (
              <p className="font-mono-tech text-[10px] opacity-70 truncate">
                {selectedNode.sublabel}
              </p>
            )}
          </div>
          {selectedNode.conn ? (
            <button
              type="button"
              onClick={() => onSelectConnection(selectedNode.conn!)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 text-white ${
                selectedNode.isMutual ? 'bg-[#059669]' : 'bg-[#D97706]'
              }`}
            >
              {selectedNode.isMutual ? 'Open' : 'Unlock'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (selectedNode.eventId) onOpenEvent(selectedNode.eventId);
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--ft-accent)] text-[var(--ft-bg)] text-xs font-medium shrink-0"
            >
              Open
            </button>
          )}
        </div>
      )}
    </div>
  );
}
