import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { NotificationItem } from '../types';

export const NotificationsPage: React.FC = () => {
  const { refreshNotifications } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = () => {
    setLoading(true);
    apiFetch<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setNotifications(res.notifications))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: number) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    refreshNotifications();
  };

  const markAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    refreshNotifications();
  };

  const getLink = (n: NotificationItem): string | null => {
    if (!n.related_entity_id) return null;
    if (n.related_entity_type === 'ai_match') return `/matches/${n.related_entity_id}`;
    if (n.related_entity_type === 'conversation') return `/messages/${n.related_entity_id}`;
    return null;
  };

  const visible = notifications.filter((n) => (filter === 'unread' ? !n.is_read : true));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900 flex items-center gap-2">
            <Bell className="h-6 w-6 text-electric-600" />
            Notifications
          </h1>
          <p className="text-sm text-slate-500">
            Real-time alerts triggered by AI matches, verification updates, messages, and recovery milestones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}
            className="btn-outline py-2 text-xs"
          >
            {filter === 'all' ? 'Show Unread Only' : 'Show All'}
          </button>
          <button onClick={markAllRead} className="btn-primary py-2 text-xs">
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No notifications in this view.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => {
            const target = getLink(n);
            return (
              <div
                key={n.id}
                className={`card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  !n.is_read ? 'border-electric-300 bg-electric-50/30' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-electric-600" />
                    <span className="font-bold text-sm text-navy-900">{n.title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {n.channel}
                    </span>
                    {!n.is_read && (
                      <span className="rounded-full bg-electric-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        New
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600">{n.message}</p>
                  <p className="text-[11px] text-slate-400">{new Date(n.created_at + 'Z').toLocaleString()}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {target && (
                    <Link to={target} className="btn-outline py-1.5 px-3 text-xs">
                      Open
                    </Link>
                  )}
                  {!n.is_read && (
                    <button onClick={() => markRead(n.id)} className="btn-primary py-1.5 px-3 text-xs">
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
