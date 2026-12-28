import { ArrowDownToLine, Bell, Palette } from 'lucide-react';
import { KineticText } from './KineticText';
import type { NavbarLetterEffect } from '../lib/prefs';
import { vibrateTap } from '../lib/haptics';

interface TopNavbarProps {
  activeEventTitle: string;
  unreadCount: number;
  letterEffect: NavbarLetterEffect;
  isDarkBackdrop: boolean;
  isSetup?: boolean;
  showDesignButton?: boolean;
  updateAvailable?: boolean;
  updating?: boolean;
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
  updating = false,
  onApplyUpdate,
  onOpenNotifications,
  onOpenCustomize,
}: TopNavbarProps) {
  return (
    <header
      data-dark={isDarkBackdrop ? 'true' : 'false'}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--ft-bg) 85%, transparent)',
        borderColor: isDarkBackdrop ? 'transparent' : 'var(--ft-line)',
        color: 'var(--ft-fg)',
      }}
      className={`glass-chrome sticky top-0 z-30 w-full backdrop-blur-md transition-colors ${
        isDarkBackdrop ? 'border-0' : 'border-b'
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
                  disabled={updating}
                  onClick={() => {
                    vibrateTap();
                    onApplyUpdate?.();
                  }}
                  aria-label="Download update"
                  title={updating ? 'Applying update…' : 'Download update & reload'}
                  className="relative p-2 rounded-full transition hover:bg-black/5 disabled:opacity-60"
                >
                  <ArrowDownToLine className={`w-4.5 h-4.5 ${updating ? 'animate-pulse' : ''}`} />
                  {!updating && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E14B32]" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  vibrateTap();
                  onOpenNotifications();
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-full transition hover:bg-black/5"
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E14B32]" />
                )}
              </button>

              {showDesignButton && (
                <button
                  type="button"
                  onClick={() => {
                    vibrateTap();
                    onOpenCustomize();
                  }}
                  aria-label="Customize card and backgrounds"
                  className="p-2 rounded-full transition hover:bg-black/5"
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
