import { useState } from 'react';
import {
  ArrowDownToLine,
  Bell,
  BellRing,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, type AppNotification } from '../db/database';
import { pushAppNotification } from '../lib/notifications';
import { UPDATE_NOTIF_ID } from '../lib/usePwaUpdate';
import { vibrateTap } from '../lib/haptics';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onOpenEventWrapped: (eventId: string) => void;
  onOpenEvent: (eventId?: string) => void;
  onOpenConnectionFromNotification: (notification: AppNotification) => void;
  onApplyUpdate: () => void;
}

function notificationActionLabel(n: AppNotification): string {
  if (n.id === UPDATE_NOTIF_ID || n.type === 'system_update') return 'Update now';
  if (n.type === 'wrapped_ready') return 'Open wrapped';
  if (n.type === 'radar_drop') return 'View connection';
  return n.eventId ? 'Open event' : 'Open events';
}

function NotificationIcon({ n }: { n: AppNotification }) {
  if (n.id === UPDATE_NOTIF_ID || n.type === 'system_update') {
    return (
      <span
        style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
      >
        <ArrowDownToLine className="w-4 h-4" />
      </span>
    );
  }
  if (n.type === 'radar_drop') {
    return (
      <span
        style={{ backgroundColor: 'var(--ft-success-bg)', color: 'var(--ft-success)' }}
        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
      >
        <UserCheck className="w-4 h-4" />
      </span>
    );
  }
  if (n.type === 'wrapped_ready') {
    return (
      <span
        style={{ backgroundColor: 'var(--ft-warning-bg)', color: 'var(--ft-warning)' }}
        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
      >
        <Sparkles className="w-4 h-4" />
      </span>
    );
  }
  return (
    <span
      style={{ backgroundColor: 'var(--ft-accent-soft)', color: 'var(--ft-accent)' }}
      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
    >
      <CalendarDays className="w-4 h-4" />
    </span>
  );
}

export function NotificationsDrawer({
  open,
  notifications,
  onClose,
  onOpenEventWrapped,
  onOpenEvent,
  onOpenConnectionFromNotification,
  onApplyUpdate,
}: NotificationsDrawerProps) {
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const supportsPush = typeof window !== 'undefined' && 'Notification' in window;
  const drag = useExpandableSheet({ open, onClose });

  if (!open) return null;

  // Collapse any historical duplicate notifications (same type, title, body, eventId)
  // while keeping the newest entry visible.
  const seen = new Set<string>();
  const uniqueNotifications = notifications.filter((n) => {
    const key = `${n.type}|${n.title}|${n.body}|${n.eventId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => db.notifications.update(n.id, { read: true })));
  };

  const clearAll = async () => {
    await db.notifications.clear();
  };

  const handleNotificationClick = async (n: AppNotification) => {
    vibrateTap();
    await db.notifications.update(n.id, { read: true }).catch(() => {});
    if (n.id === 'notif-pwa-update') {
      onApplyUpdate();
      onClose();
      return;
    }
    if (n.type === 'wrapped_ready' && n.eventId) {
      onOpenEventWrapped(n.eventId);
      onClose();
      return;
    }
    if (n.type === 'radar_drop') {
      onOpenConnectionFromNotification(n);
      onClose();
      return;
    }
    onOpenEvent(n.eventId);
    onClose();
  };

  const requestPushPermission = async () => {
    if (!supportsPush) return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        await pushAppNotification({
          type: 'event_start',
          title: 'Connect Alerts Enabled',
          body: 'You will get notified on mutual connections and event updates.',
        });
      }
    } catch {
      // ignore permission prompt errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center animate-ft-backdrop"
      onClick={onClose}
    >
      <div
        ref={drag.sheetRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...drag.panelStyle,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pb-5 pt-6 flex flex-col gap-3 max-h-[80dvh] animate-ft-sheet-up"
      >
        <SheetGrabber drag={drag} />
        <div
          className="flex items-center justify-between shrink-0 touch-none select-none"
        >
          <div className="flex items-center gap-2">
            <Bell style={{ color: 'var(--ft-accent)' }} className="w-4 h-4" />
            <h2 className="font-display text-2xl">Notifications</h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={markAllRead}
                style={{ color: 'var(--ft-accent)' }}
                className="px-2 py-1 rounded-lg hover:bg-black/5 text-xs font-mono-tech inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Read all
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                aria-label="Clear notifications"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="p-1 rounded-full hover:text-[#E14B32] hover:bg-black/5"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-full hover:bg-black/5">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PWA Device Notification Toggle */}
        {supportsPush && permission === 'default' && (
          <button
            type="button"
            onClick={requestPushPermission}
            style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
            className="w-full h-10 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 hover:brightness-95 transition"
          >
            <BellRing className="w-3.5 h-3.5" />
            Enable Device Notifications
          </button>
        )}
        {supportsPush && permission === 'denied' && (
          <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[10px]">
            Device notifications blocked in browser settings.
          </p>
        )}

        <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
          {uniqueNotifications.map((n) => (
            <div
              key={n.id}
              role="button"
              tabIndex={0}
              onClick={() => void handleNotificationClick(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void handleNotificationClick(n);
                }
              }}
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: n.read ? 'var(--ft-line)' : 'var(--ft-accent)',
                color: 'var(--ft-fg)',
              }}
              className="w-full rounded-2xl p-3 border cursor-pointer transition flex items-start gap-2.5 hover:brightness-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
            >
              <NotificationIcon n={n} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-sm leading-snug line-clamp-1">{n.title}</p>
                  {!n.read && (
                    <span className="w-2 h-2 mt-1 rounded-full bg-[#E14B32] shrink-0" />
                  )}
                </div>
                <p
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="text-xs mt-0.5 leading-snug line-clamp-2 break-words"
                >
                  {n.body}
                </p>
                <span
                  style={{ color: 'var(--ft-accent)' }}
                  className="mt-1.5 inline-flex items-center gap-0.5 font-mono-tech text-[10px] uppercase tracking-wider"
                >
                  {notificationActionLabel(n)}
                  <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </div>
          ))}
          {notifications.length === 0 && (
            <p style={{ color: 'var(--ft-fg-muted)' }} className="text-xs text-center py-6">
              No notifications
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
