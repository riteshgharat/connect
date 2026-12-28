export interface NodePosition {
  x: number;
  y: number;
}

export type NodePositionsMap = Record<string, NodePosition>;

export interface LayoutNodeLike {
  id: string;
  kind: 'event' | 'person';
  degree: number;
  x?: number;
  y?: number;
}

export interface LayoutEdgeLike {
  sourceId: string;
  targetId: string;
  kind: 'event';
}

/**
 * Base visual radius for a node (matches canvas rendering in NetworkGraphView).
 */
export function getNodeVisualRadius(node: Pick<LayoutNodeLike, 'kind' | 'degree'>): number {
  return node.kind === 'event' ? Math.min(18, 9.5 + node.degree * 1.1) : 6.5;
}

/**
 * Collision radius including visual halo & label breathing room so nodes never overlap.
 */
export function getNodeCollisionRadius(node: Pick<LayoutNodeLike, 'kind' | 'degree'>): number {
  if (node.kind === 'event') {
    return getNodeVisualRadius(node) + 18;
  }
  return 22;
}

/**
 * Returns the IDs that should move together when dragging `draggedId`.
 * - Person (leaf) nodes move solo.
 * - Event (core) nodes move together with all directly connected person (leaf) nodes
 *   when `moveConnected` is true (default), without pulling other event cores along.
 */
export function getMovableClusterIds(
  draggedId: string,
  nodesById: ReadonlyMap<string, Pick<LayoutNodeLike, 'id' | 'kind'>>,
  edges: readonly LayoutEdgeLike[],
  moveConnected = true
): string[] {
  const dragged = nodesById.get(draggedId);
  if (!dragged) return [];

  if (!moveConnected || dragged.kind !== 'event') {
    return [draggedId];
  }

  const cluster = new Set<string>([draggedId]);
  for (const edge of edges) {
    if (edge.kind !== 'event') continue;
    if (edge.sourceId === draggedId) {
      const target = nodesById.get(edge.targetId);
      if (target && target.kind === 'person') cluster.add(target.id);
    } else if (edge.targetId === draggedId) {
      const source = nodesById.get(edge.sourceId);
      if (source && source.kind === 'person') cluster.add(source.id);
    }
  }
  return Array.from(cluster);
}

/**
 * Iteratively resolves pairwise circle collisions between nodes.
 * - Pinned nodes (e.g. currently dragged node/cluster) keep their exact coordinates;
 *   all separation is pushed onto unpinned neighbors so dragging tracks the pointer 1:1.
 * - Two pinned nodes keep their relative spacing intact.
 * - Zero-distance overlaps separate along a deterministic angle (NaN-safe).
 */
export function resolveNodeCollisions(
  nodes: readonly LayoutNodeLike[],
  pinnedIds: ReadonlySet<string> = new Set(),
  iterations = 24,
  gap = 4
): NodePositionsMap {
  const working = nodes.map((n, index) => ({
    id: n.id,
    kind: n.kind,
    degree: n.degree,
    radius: getNodeCollisionRadius(n) + gap * 0.5,
    x: Number.isFinite(n.x) ? (n.x as number) : 0,
    y: Number.isFinite(n.y) ? (n.y as number) : 0,
    index,
  }));

  for (let iter = 0; iter < iterations; iter += 1) {
    let anyMoved = false;
    const hitCount = new Int16Array(working.length);
    for (let i = 0; i < working.length; i += 1) {
      const a = working[i];
      const aPinned = pinnedIds.has(a.id);

      for (let j = i + 1; j < working.length; j += 1) {
        const b = working[j];
        const bPinned = pinnedIds.has(b.id);
        if (aPinned && bPinned) continue;

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;

        if (dist >= minDist) continue;

        if (dist < 0.001) {
          // Deterministic fallback angle avoids NaN when two nodes share the exact coordinate.
          const seed = (a.index * 2.399963 + b.index * 1.178097) % (Math.PI * 2);
          dx = Math.cos(seed);
          dy = Math.sin(seed);
          dist = 1;
        }

        const overlap = minDist - dist;
        const nx = dx / dist;
        const ny = dy / dist;

        if (aPinned && !bPinned) {
          hitCount[j] += 1;
          b.x += nx * overlap;
          b.y += ny * overlap;
          if (hitCount[j] >= 2) {
            // Escape collinear squeezes between two pinned nodes by sliding perpendicularly.
            const dir = j % 2 === 0 ? 1 : -1;
            const slide = Math.max(overlap * 0.65, 6);
            b.x += -ny * slide * dir;
            b.y += nx * slide * dir;
          }
        } else if (!aPinned && bPinned) {
          hitCount[i] += 1;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          if (hitCount[i] >= 2) {
            const dir = i % 2 === 0 ? 1 : -1;
            const slide = Math.max(overlap * 0.65, 6);
            a.x += -ny * slide * dir;
            a.y += nx * slide * dir;
          }
        } else {
          const half = overlap * 0.5;
          a.x -= nx * half;
          a.y -= ny * half;
          b.x += nx * half;
          b.y += ny * half;
        }
        anyMoved = true;
      }
    }
    if (!anyMoved) break;
  }

  const out: NodePositionsMap = {};
  for (const w of working) {
    out[w.id] = { x: w.x, y: w.y };
  }
  return out;
}

/**
 * Validates and sanitizes raw positions loaded from IndexedDB.
 */
export function sanitizeNodePositions(raw: unknown): NodePositionsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: NodePositionsMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !value || typeof value !== 'object') continue;
    const pos = value as { x?: unknown; y?: unknown };
    if (typeof pos.x === 'number' && Number.isFinite(pos.x) && typeof pos.y === 'number' && Number.isFinite(pos.y)) {
      result[key] = { x: pos.x, y: pos.y };
    }
  }
  return result;
}

/**
 * Merges updated positions into an existing saved positions map without dropping
 * coordinates for nodes that are temporarily hidden by active filters.
 */
export function mergeNodePositions(
  existing: NodePositionsMap,
  updates: NodePositionsMap
): NodePositionsMap {
  const next: NodePositionsMap = { ...existing };
  for (const [id, pos] of Object.entries(updates)) {
    if (Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      next[id] = {
        x: Math.round(pos.x * 100) / 100,
        y: Math.round(pos.y * 100) / 100,
      };
    }
  }
  return next;
}
