import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type NotificationItem,
} from '../types/lifelink.ts';

export function NotificationsView() {
  const { setUnreadNotifications } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get('/communications/notifications');
      setItems(data.notifications ?? []);
      setUnreadNotifications(data.unreadCount ?? 0);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [setUnreadNotifications]);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (id: number) => {
    try {
      await api.patch(`/communications/notifications/${id}/read`);
      setItems((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, isRead: true } : item));
        setUnreadNotifications(next.filter((i) => !i.isRead).length);
        return next;
      });
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/communications/notifications/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadNotifications(0);
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const unreadCount = items.filter((i) => !i.isRead).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Notifications</h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Database-backed alerts for matching requests, verifications, camp registrations, and announcements.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1A1D21] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 transition-colors whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            Mark all as read
          </button>
        )}
      </div>

      {loading && (
        <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">
          Loading notifications...
        </div>
      )}

      {!loading && error && (
        <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-[#9B1C1C]">
          {error}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center">
          <Bell className="w-6 h-6 text-neutral-400 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-[#1A1D21]">No notifications yet</h2>
          <p className="mt-1 text-sm text-[#5B6470]">
            Account verifications, matching blood requests, and camp updates will appear here.
          </p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <div className="bg-white border border-neutral-200 rounded-xl divide-y divide-neutral-200">
          {items.map((item) => (
            <div
              key={item.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                item.isRead ? 'bg-white' : 'bg-[#FDF2F2]/60'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6470]">
                  <span className="font-medium text-[#1A1D21]">{formatLabel(item.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatShortDate(item.createdAt)}</span>
                  {!item.isRead && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#9B1C1C]">Unread</span>
                    </>
                  )}
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-[#1A1D21]">{item.title}</h3>
                <p className="mt-1 text-sm text-[#5B6470] leading-relaxed">{item.message}</p>
              </div>
              {!item.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(item.id)}
                  className="self-start px-3 py-1.5 text-xs font-medium text-[#9B1C1C] border border-red-200 rounded-lg hover:bg-[#FDF2F2] transition-colors whitespace-nowrap"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
