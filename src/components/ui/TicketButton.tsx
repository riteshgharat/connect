import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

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
  ...props
}: TicketButtonProps) {
  const baseColor =
    variant === 'cobalt'
      ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-[#F7F4EE]'
      : 'bg-[#141413] hover:bg-[#1D4ED8] text-[#F7F4EE]';

  return (
    <button
      {...props}
      className={`group relative w-full h-12 rounded-full border border-black/15 shadow-[0_8px_22px_rgba(29,78,216,0.18)] font-medium text-sm flex items-center justify-between px-1.5 pl-5 active:scale-[0.98] transition-all duration-300 disabled:opacity-60 ${baseColor} ${className}`}
    >
      <span className="truncate">{children}</span>
      <span className="w-9 h-9 rounded-full bg-[#F7F4EE] text-[#141413] flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
        {icon ?? <ArrowRight className="w-4 h-4" />}
      </span>
    </button>
  );
}
