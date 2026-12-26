import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

interface InfoTooltipProps {
  text: string;
  label?: string;
  variant?: 'light' | 'dark';
  align?: 'left' | 'right' | 'center';
}

export function InfoTooltip({
  text,
  label = 'More info',
  variant = 'light',
  align = 'left',
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const posClass =
    align === 'right'
      ? 'right-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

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
        className={`w-4 h-4 rounded-full inline-flex items-center justify-center transition ${
          variant === 'dark'
            ? 'text-[#94A3B8] hover:text-white hover:bg-white/10'
            : 'text-[#57534E] hover:text-[#1D4ED8] hover:bg-black/5'
        }`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`absolute top-full mt-1.5 z-50 w-56 rounded-xl p-2.5 text-[11px] leading-relaxed shadow-xl border ${posClass} ${
            variant === 'dark'
              ? 'bg-[#181B22] text-[#E2E8F0] border-white/15'
              : 'bg-[#141413] text-[#F7F4EE] border-black/20'
          }`}
        >
          {text}
        </span>
      )}
    </span>
  );
}
