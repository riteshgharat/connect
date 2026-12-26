import { useState } from 'react';
import {
  ArrowDownToLine,
  Bell,
  BellRing,
  CalendarDays,
  CheckCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, type AppNotification } from '../db/database';
import { pushAppNotification } from '../lib/notifications';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onOpenEventWrapped: (eventId: string) => void;
}

function NotificationIcon({ n }: { n: AppNotification }) {
  if (n.id === 'notif-pwa-update') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#1D4ED8]/15 text-[#1D4ED8] flex items-center justify-center shrink-0">
        <ArrowDownToLine className="w-4 h-4" />
      </span>
    );
  }
  if (n.type === 'radar_drop') {
    return (
      <span className="w-8 h-8 rounded-xl bg-emerald-600/15 text-emerald-700 flex items-center justify-center shrink-0">
        <UserCheck className="w-4 h-4" />
      </span>
    );
  }
  if (n.type === 'wrapped_ready') {
    return (
      <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
        <Sparkles className="w-4 h-4" />
      </span>
    );
  }
  return (
    <span className="w-8 h-8 rounded-xl bg-[#1D4ED8]/12 text-[#1D4ED8] flex items-center justify-center shrink-0">
      <CalendarDays className="w-4 h-4" />
    </span>
  );
}

export function NotificationsDrawer({
  open,
  notifications,
  onClose,
  onOpenEventWrapped,
}: NotificationsDrawerProps) {
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const supportsPush = typeof window !== 'undefined' && 'Notification' in window;

  if (!open) return null;

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => db.notifications.update(n.id, { read: true })));
  };

  const clearAll = async () => {
    await db.notifications.clear();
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
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--ft-surface)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 flex flex-col gap-3 max-h-[80dvh]"
      >
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-2xl">Notifications</h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={markAllRead}
                className="px-2 py-1 rounded-lg hover:bg-black/5 text-xs font-mono-tech text-[#1D4ED8] inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Read all
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                aria-label="Clear notifications"
                className="p-1 rounded-full text-[#57534E] hover:text-[#E14B32] hover:bg-black/5"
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
            className="w-full h-10 px-3 rounded-xl bg-[#1D4ED8] text-white text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[#1E40AF] transition"
          >
            <BellRing className="w-3.5 h-3.5" />
            Enable Device Notifications
          </button>
        )}
        {supportsPush && permission === 'denied' && (
          <p className="font-mono-tech text-[10px] text-[#57534E]">
            Device notifications blocked in browser settings.
          </p>
        )}

        <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
          {notifications.map((n) => (
            <div
              key={n.id}
              onClick={async () => {
                await db.notifications.update(n.id, { read: true });
                if (n.eventId && n.type === 'wrapped_ready') {
                  onOpenEventWrapped(n.eventId);
                  onClose();
                }
              }}
              className={`rounded-2xl p-3 border cursor-pointer transition flex items-start gap-2.5 text-[#141413] ${
                n.read ? 'bg-white/80 border-black/10' : 'bg-white border-[#1D4ED8]/40 shadow-xs'
              }`}
            >
              <NotificationIcon n={n} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm truncate">{n.title}</p>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-[#E14B32] shrink-0" />}
                </div>
                <p className="text-xs text-[#57534E] mt-0.5 leading-relaxed">{n.body}</p>
              </div>
            </div>
          ))}
          {notifications.length === 0 && (
            <p className="text-xs text-center text-[#57534E] py-6">No notifications</p>
          )}
        </div>
      </div>
    </div>
  );
}
