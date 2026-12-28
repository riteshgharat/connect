import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { vibrateTap } from '../../lib/haptics';

interface TicketButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  icon?: ReactNode;
  variant?: 'dark' | 'cobalt';
}

export function TicketButton({
  children,
  icon,
  variant = 'dark',
  className = '',
  onClick,
  disabled,
  ...props
}: TicketButtonProps) {
  const { type = 'button', style, ...rest } = props;
  const baseColor =
    variant === 'cobalt'
      ? 'text-[var(--ft-bg)]'
      : 'bg-[var(--ft-fg)] hover:brightness-95 text-[var(--ft-bg)]';

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      onClick={(event) => {
        if (disabled) return;
        vibrateTap();
        onClick?.(event);
      }}
      style={
        variant === 'cobalt'
          ? { backgroundColor: 'var(--ft-accent, #1D4ED8)', ...style }
          : style
      }
      className={`group relative w-full h-12 rounded-full border border-[var(--ft-line)] shadow-[0_8px_22px_rgba(20,20,19,0.16)] font-medium text-sm flex items-center justify-between px-1.5 pl-5 active:scale-[0.98] hover:brightness-95 transition-all duration-300 disabled:opacity-60 ${baseColor} ${className}`}
    >
      <span className="truncate">{children}</span>
      <span className="w-9 h-9 rounded-full bg-[var(--ft-bg)] text-[var(--ft-fg)] flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
        {icon ?? <ArrowRight className="w-4 h-4" />}
      </span>
    </button>
  );
}
