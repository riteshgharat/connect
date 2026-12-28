import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

interface UseExpandableSheetOptions {
  open: boolean;
  onClose: () => void;
  /** Fixed collapsed height (e.g. '78dvh'). Omit to hug the natural content height. */
  collapsedHeight?: string;
  /** Snap animation duration in milliseconds. */
  durationMs?: number;
}

export interface ExpandableSheetController {
  sheetRef: RefObject<HTMLDivElement | null>;
  panelStyle: CSSProperties;
  grabberProps: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  };
  toggleExpanded: () => void;
  expanded: boolean;
  dragging: boolean;
}

function isMobileSheetViewport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 639px)').matches
  );
}

function sheetTransition(durationMs: number): string {
  const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
  return `height ${durationMs}ms ${ease}, max-height ${durationMs}ms ${ease}, border-radius ${durationMs}ms ${ease}`;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, label, [role="button"], [role="menuitem"], [role="tab"], [role="switch"]';

/**
 * Bottom-sheet drag controller shared by every mobile pop-up:
 * pull the grabber (or a drag-handled area) upward to expand to full height,
 * pull down to snap back or dismiss. Only active on mobile viewports; desktop
 * dialogs remain unchanged.
 */
export function useExpandableSheet({
  open,
  onClose,
  collapsedHeight,
  durationMs = 280,
}: UseExpandableSheetOptions): ExpandableSheetController {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [heightPx, setHeightPx] = useState<number | null>(null);
  const [animating, setAnimating] = useState(false);
  const collapsedRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const lastTapRef = useRef(0);
  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startY: 0,
    startHeight: 0,
    startT: 0,
    lastY: 0,
    lastT: 0,
    velocity: 0,
    height: 0,
    moved: 0,
    fromExpanded: false,
  });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearTimer();
    dragRef.current.active = false;
    lastTapRef.current = 0;
    setExpanded(false);
    setDragging(false);
    setClosing(false);
    setHeightPx(null);
    setAnimating(false);
    collapsedRef.current = 0;
    if (open) {
      // Capture the resting height once the sheet has painted so collapsing
      // later always snaps back to the same size.
      const raf = window.requestAnimationFrame(() => {
        const el = sheetRef.current;
        if (el) {
          const h = el.getBoundingClientRect().height;
          if (h > 0) collapsedRef.current = h;
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open, clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const closeSheet = useCallback(() => {
    clearTimer();
    setDragging(false);
    setAnimating(true);
    setClosing(true);
    setHeightPx(0);
    timerRef.current = window.setTimeout(() => {
      setClosing(false);
      setAnimating(false);
      setHeightPx(null);
      setExpanded(false);
      onCloseRef.current();
    }, Math.min(190, durationMs));
  }, [clearTimer, durationMs]);

  const snap = useCallback(
    (toExpanded: boolean) => {
      clearTimer();
      setDragging(false);
      setAnimating(true);
      if (toExpanded) {
        setHeightPx(null);
        setExpanded(true);
        timerRef.current = window.setTimeout(() => {
          setAnimating(false);
        }, durationMs);
      } else {
        const target =
          collapsedRef.current > 0
            ? collapsedRef.current
            : Math.min(window.innerHeight * 0.85, 720);
        setExpanded(false);
        setHeightPx(target);
        timerRef.current = window.setTimeout(() => {
          setHeightPx(null);
          setAnimating(false);
        }, durationMs);
      }
    },
    [clearTimer, durationMs]
  );

  const toggleExpanded = useCallback(() => {
    if (expanded) {
      snap(false);
    } else {
      const el = sheetRef.current;
      if (el) {
        const h = el.getBoundingClientRect().height;
        if (h > 0) collapsedRef.current = h;
      }
      snap(true);
    }
  }, [expanded, snap]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!isMobileSheetViewport()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;
    const el = sheetRef.current;
    if (!el) return;
    clearTimer();
    const rect = el.getBoundingClientRect();
    if (!expanded && rect.height > 0) collapsedRef.current = rect.height;
    const now = performance.now();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: rect.height,
      startT: now,
      lastY: e.clientY,
      lastT: now,
      velocity: 0,
      height: rect.height,
      moved: 0,
      fromExpanded: expanded,
    };
    setClosing(false);
    setAnimating(false);
    setDragging(true);
    setHeightPx(rect.height);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore browsers that reject capture on synthetic events.
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    const now = performance.now();
    const H = window.innerHeight;
    const dy = d.startY - e.clientY;
    const next = Math.max(56, Math.min(H, d.startHeight + dy));
    const dt = Math.max(1, now - d.lastT);
    const instant = (e.clientY - d.lastY) / dt; // positive = dragging down
    d.velocity = d.velocity * 0.6 + instant * 0.4;
    d.lastY = e.clientY;
    d.lastT = now;
    d.height = next;
    d.moved = Math.max(d.moved, Math.abs(e.clientY - d.startY));
    setHeightPx(next);
  };

  const finishDrag = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    d.active = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release failures.
    }
    const now = performance.now();
    const isGrabberPill = Boolean(
      (e.currentTarget as HTMLElement | null)?.dataset?.sheetGrabber === 'true'
    );
    const isTap = !cancelled && d.moved < 8 && now - d.startT < 300;
    if (isTap) {
      // Tapping the grabber pill directly toggles expand/collapse smoothly;
      // on header rows, keep tap as a no-op unless double-tapped.
      setDragging(false);
      setHeightPx(null);
      setAnimating(false);
      if (isGrabberPill) {
        lastTapRef.current = 0;
        toggleExpanded();
        return;
      }
      const isDoubleTap = now - lastTapRef.current < 320;
      lastTapRef.current = isDoubleTap ? 0 : now;
      if (isDoubleTap) {
        toggleExpanded();
      }
      return;
    }
    if (cancelled) {
      snap(d.fromExpanded);
      return;
    }

    const H = window.innerHeight;
    const current = d.height || d.startHeight;
    const collapsed = Math.min(
      H,
      collapsedRef.current > 0
        ? collapsedRef.current
        : d.fromExpanded
          ? H * 0.84
          : d.startHeight
    );
    const idle = now - d.lastT;
    const velocity = idle > 90 ? 0 : d.velocity;
    const flingUp = velocity < -0.45;
    const flingDown = velocity > 0.45;

    const draggedFarEnoughToClose =
      current < collapsed * 0.6 || (flingDown && current < collapsed * 0.82);
    if (draggedFarEnoughToClose) {
      closeSheet();
      return;
    }
    if (flingUp && current > collapsed + 12) {
      snap(true);
      return;
    }
    if (flingDown && d.fromExpanded && current < H - 20) {
      snap(false);
      return;
    }
    if (d.fromExpanded) {
      const mid = collapsed + (H - collapsed) * 0.55;
      snap(current >= mid);
    } else {
      const mid = collapsed + (H - collapsed) * 0.36;
      snap(current > mid);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => finishDrag(e, false);
  const handlePointerCancel = (e: ReactPointerEvent<HTMLElement>) => finishDrag(e, true);

  const transitionActive = expanded || closing || animating || heightPx != null;
  const panelStyle: CSSProperties = {
    position: 'relative',
    height:
      dragging || closing
        ? heightPx != null
          ? `${heightPx}px`
          : undefined
        : expanded
          ? '100dvh'
          : heightPx != null
            ? `${heightPx}px`
            : collapsedHeight,
    maxHeight: expanded || dragging || closing || animating || heightPx != null ? '100dvh' : undefined,
    overflow: closing ? 'hidden' : undefined,
    borderRadius: expanded ? 0 : undefined,
    transition: dragging ? 'none' : transitionActive ? sheetTransition(durationMs) : undefined,
  };

  return {
    sheetRef,
    panelStyle,
    grabberProps: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
    },
    toggleExpanded,
    expanded,
    dragging,
  };
}

/** Floating grabber pill rendered at the top of every mobile bottom sheet. */
export function SheetGrabber({
  drag,
  className = '',
}: {
  drag: ExpandableSheetController;
  className?: string;
}) {
  return (
    <div
      className={`sm:hidden absolute inset-x-0 top-0 z-10 flex h-7 items-center justify-center pointer-events-none ${className}`}
    >
      <div
        {...drag.grabberProps}
        data-sheet-grabber="true"
        aria-expanded={drag.expanded}
        aria-label={
          drag.expanded
            ? 'Drag down or tap to collapse'
            : 'Drag up or tap to expand, or drag down to dismiss'
        }
        style={{
          backgroundColor: drag.expanded || drag.dragging ? 'var(--ft-accent)' : 'var(--ft-line)',
        }}
        className={`pointer-events-auto h-1.5 rounded-full transition-all duration-150 touch-none select-none cursor-grab active:cursor-grabbing ${
          drag.dragging ? 'w-14 opacity-90' : 'w-12'
        }`}
      />
    </div>
  );
}
