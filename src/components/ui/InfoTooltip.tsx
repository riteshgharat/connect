import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

interface InfoTooltipProps {
  text: string;
  label?: string;
  align?: 'left' | 'right' | 'center';
}

const VIEWPORT_MARGIN = 12;
const TOOLTIP_GAP = 6;

export function InfoTooltip({
  text,
  label = 'More info',
  align = 'left',
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Portal + fixed coordinates keep the tooltip inside the viewport and escape
  // scrollable sheets/modals whose overflow would otherwise clip it.
  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const trigger = rootRef.current;
      const tooltip = tooltipRef.current;
      if (!trigger || !tooltip) return;

      const rect = trigger.getBoundingClientRect();
      const tipWidth = tooltip.offsetWidth;
      const tipHeight = tooltip.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left =
        align === 'right'
          ? rect.right - tipWidth
          : align === 'center'
            ? rect.left + rect.width / 2 - tipWidth / 2
            : rect.left;
      left = Math.max(
        VIEWPORT_MARGIN,
        Math.min(left, vw - tipWidth - VIEWPORT_MARGIN)
      );

      let top = rect.bottom + TOOLTIP_GAP;
      if (
        top + tipHeight > vh - VIEWPORT_MARGIN &&
        rect.top - TOOLTIP_GAP - tipHeight >= VIEWPORT_MARGIN
      ) {
        top = rect.top - TOOLTIP_GAP - tipHeight;
      } else {
        top = Math.min(top, Math.max(VIEWPORT_MARGIN, vh - tipHeight - VIEWPORT_MARGIN));
      }

      setCoords((prev) =>
        prev && prev.top === top && prev.left === left ? prev : { top, left }
      );
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align, text]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-4 h-4 rounded-full inline-flex items-center justify-center transition text-[var(--ft-fg-muted)] hover:text-[var(--ft-accent)] hover:bg-black/5"
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              top: coords?.top ?? 0,
              left: coords?.left ?? 0,
              visibility: coords ? 'visible' : 'hidden',
            }}
            className="pointer-events-none fixed z-[100] w-56 max-w-[calc(100vw-24px)] rounded-xl p-2.5 text-[11px] leading-relaxed shadow-xl border bg-[var(--ft-fg)] text-[var(--ft-bg)] border-[var(--ft-line)]"
          >
            {text}
          </span>,
          document.body
        )}
    </span>
  );
}
