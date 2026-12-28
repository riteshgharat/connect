import { CalendarDays, Network, Ticket, Users } from 'lucide-react';
import { vibrateTap } from '../lib/haptics';

export type AppTab = 'pass' | 'connections' | 'graph' | 'events';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  isDarkBackdrop: boolean;
}

const ITEMS: Array<{ id: AppTab; label: string; Icon: typeof Ticket }> = [
  { id: 'pass', label: 'Card', Icon: Ticket },
  { id: 'connections', label: 'Connections', Icon: Users },
  { id: 'graph', label: 'Connection Graph', Icon: Network },
  { id: 'events', label: 'Events', Icon: CalendarDays },
];

export function BottomNav({ activeTab, onChange, isDarkBackdrop }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      data-dark={isDarkBackdrop ? 'true' : 'false'}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--ft-bg) 92%, transparent)',
        borderColor: isDarkBackdrop ? 'transparent' : 'var(--ft-line)',
        color: 'var(--ft-fg-muted)',
      }}
      className={`glass-chrome fixed bottom-0 inset-x-0 z-30 backdrop-blur-md pb-[env(safe-area-inset-bottom)] ${
        isDarkBackdrop ? 'border-0' : 'border-t'
      }`}
    >
      <div className="max-w-md mx-auto h-14 px-4 flex items-center justify-around">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                vibrateTap();
                onChange(id);
              }}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              style={
                active
                  ? {
                      backgroundColor: 'var(--ft-accent-soft, rgba(29, 78, 216, 0.15))',
                      color: 'var(--ft-accent, #1D4ED8)',
                    }
                  : undefined
              }
              className="w-12 h-10 rounded-xl flex items-center justify-center transition hover:bg-black/5"
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.85} />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
