import { ArrowDownToLine, Bell, Palette } from 'lucide-react';
import { KineticText } from './KineticText';
import type { NavbarLetterEffect } from '../lib/prefs';

interface TopNavbarProps {
  activeEventTitle: string;
  unreadCount: number;
  letterEffect: NavbarLetterEffect;
  isDarkBackdrop: boolean;
  isSetup?: boolean;
  showDesignButton?: boolean;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  onOpenEvents: () => void;
  onOpenNotifications: () => void;
  onOpenCustomize: () => void;
}

export function TopNavbar({
  activeEventTitle,
  unreadCount,
  letterEffect,
  isDarkBackdrop,
  isSetup = false,
  showDesignButton = true,
  updateAvailable = false,
  onApplyUpdate,
  onOpenNotifications,
  onOpenCustomize,
}: TopNavbarProps) {
  return (
    <header
      className={`sticky top-0 z-30 w-full backdrop-blur-md border-b transition-colors ${
        isDarkBackdrop
          ? 'bg-[#0B0D10]/75 border-white/12 text-[#F3F5F7]'
          : 'bg-[#F7F4EE]/85 border-black/10 text-[#141413]'
      }`}
    >
      <div className="max-w-md mx-auto h-13 px-3.5 flex items-center justify-between gap-2">
        <KineticText text="CONNECT" effect={letterEffect} className="text-xs sm:text-sm shrink-0" />

        {isSetup ? (
          <span className="font-mono-tech text-[11px] opacity-70">{activeEventTitle}</span>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
              {updateAvailable && onApplyUpdate && (
                <button
                  type="button"
                  onClick={onApplyUpdate}
                  aria-label="Download update"
                  title="Download update & reload"
                  className={`relative p-2 rounded-full transition ${
                    isDarkBackdrop ? 'hover:bg-white/10' : 'hover:bg-black/5'
                  }`}
                >
                  <ArrowDownToLine className="w-4.5 h-4.5" />
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E14B32]" />
                </button>
              )}

              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Notifications"
                className={`relative p-2 rounded-full transition ${
                  isDarkBackdrop ? 'hover:bg-white/10' : 'hover:bg-black/5'
                }`}
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E14B32]" />
                )}
              </button>

              {showDesignButton && (
                <button
                  type="button"
                  onClick={onOpenCustomize}
                  aria-label="Customize pass and backgrounds"
                  className={`p-2 rounded-full transition ${
                    isDarkBackdrop ? 'hover:bg-white/10' : 'hover:bg-black/5'
                  }`}
                >
                  <Palette className="w-4.5 h-4.5" />
                </button>
              )}
          </div>
        )}
      </div>
    </header>
  );
}
