import { CalendarDays, Network, Ticket, Users } from 'lucide-react';

export type AppTab = 'pass' | 'connections' | 'graph' | 'events';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  isDarkBackdrop: boolean;
}

const ITEMS: Array<{ id: AppTab; label: string; Icon: typeof Ticket }> = [
  { id: 'pass', label: 'Card', Icon: Ticket },
  { id: 'connections', label: 'Connections', Icon: Users },
  { id: 'graph', label: 'Mindmap', Icon: Network },
  { id: 'events', label: 'Events', Icon: CalendarDays },
];

export function BottomNav({ activeTab, onChange, isDarkBackdrop }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      className={`fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md pb-[env(safe-area-inset-bottom)] ${
        isDarkBackdrop
          ? 'bg-[#0B0D10]/82 border-white/12 text-[#A3ACB9]'
          : 'bg-[#F7F4EE]/92 border-black/10 text-[#57534E]'
      }`}
    >
      <div className="max-w-md mx-auto h-14 px-4 flex items-center justify-around">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`w-12 h-10 rounded-xl flex items-center justify-center transition ${
                active
                  ? 'bg-[#1D4ED8]/15 text-[#1D4ED8]'
                  : isDarkBackdrop
                    ? 'hover:bg-white/10 text-[#A3ACB9]'
                    : 'hover:bg-black/5 text-[#57534E]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.85} />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
