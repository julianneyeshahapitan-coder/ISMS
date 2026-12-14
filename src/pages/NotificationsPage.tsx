import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import {
  announceInboxChange,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  timeAgo,
} from "../lib/inbox";
import type { AppNotification, NotificationCategory } from "../lib/inbox";
import { useInterval } from "../lib/useInterval";
import "../styles/messages.css";

type Filter = "all" | "unread" | "order" | "review" | "updates";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "order", label: "Orders" },
  { id: "review", label: "Reviews" },
  { id: "updates", label: "Updates" },
];

const ICONS: Record<NotificationCategory, React.ReactNode> = {
  order: (
    <>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  review: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  voucher: (
    <>
      <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" />
      <path d="M14 7v10" strokeDasharray="2 2" />
    </>
  ),
  support: (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="14" width="4" height="6" rx="1" />
      <rect x="17" y="14" width="4" height="6" rx="1" />
    </>
  ),
  store: (
    <>
      <path d="M4 9l1-5h14l1 5" />
      <path d="M5 9v11h14V9" />
    </>
  ),
  message: <path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z" />,
  announcement: (
    <>
      <path d="M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16z" />
      <path d="M10 21a2 2 0 0 0 4 0" />
    </>
  ),
  watchlist: <path d="M12 21s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z" />,
};

function matches(n: AppNotification, f: Filter): boolean {
  if (f === "all") return true;
  if (f === "unread") return !n.isRead;
  if (f === "order") return n.category === "order";
  if (f === "review") return n.category === "review";
  return n.category !== "order" && n.category !== "review";
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Notifications | ISMS";
  }, []);

  const load = useCallback(async () => {
    try {
      const list = await getNotifications();
      setItems(list.items);
      setUnread(list.unread);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useInterval(() => void load(), 30_000);

  const open = async (n: AppNotification) => {
    if (!n.isRead) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      markNotificationRead(n.id)
        .then(announceInboxChange)
        .catch(() => undefined);
    }
    if (n.link) navigate(n.link);
  };

  const readAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((list) => list.map((x) => ({ ...x, isRead: true })));
      setUnread(0);
      announceInboxChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your notifications.");
    }
  };

  const remove = async (n: AppNotification) => {
    setItems((list) => list.filter((x) => x.id !== n.id));
    if (!n.isRead) setUnread((u) => Math.max(0, u - 1));
    deleteNotification(n.id)
      .then(announceInboxChange)
      .catch(() => void load());
  };

  const shown = useMemo(() => items.filter((n) => matches(n, filter)), [items, filter]);

  return (
    <>
      <AppHeader />
      <main className="app-main notif-page">
        <div className="notif-head">
          <div>
            <h1 className="page-title">Notifications</h1>
            <p className="page-subtitle">
              {unread > 0 ? `${unread} unread` : "You are all caught up."}
            </p>
          </div>
          <button type="button" className="btn-small btn-small--outline" disabled={unread === 0} onClick={() => void readAll()}>
            Mark all as read
          </button>
        </div>

        <div className="chips chips--small" role="group" aria-label="Filter notifications">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip${f.id === filter ? " chip--active" : ""}`}
              aria-pressed={f.id === filter}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
              {f.id === "unread" && unread > 0 && <span className="chip__count">{unread}</span>}
            </button>
          ))}
        </div>

        {error && <p className="app-error">{error}</p>}

        {loading ? (
          <p className="page-subtitle">Loading...</p>
        ) : shown.length === 0 ? (
          <section className="empty-state">
            <h2>{items.length === 0 ? "Nothing yet" : "Nothing here"}</h2>
            <p>
              {items.length === 0
                ? "Order updates, voucher alerts, and replies from customer service will appear here."
                : "No notifications match this filter."}
            </p>
          </section>
        ) : (
          <ul className="notif-list">
            {shown.map((n) => (
              <li key={n.id} className={`notif${n.isRead ? "" : " notif--unread"}`}>
                <button type="button" className="notif__main" onClick={() => void open(n)}>
                  <span className="notif__icon">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {ICONS[n.category] ?? ICONS.announcement}
                    </svg>
                  </span>
                  <span className="notif__text">
                    <span className="notif__title">{n.title}</span>
                    {n.body && <span className="notif__body">{n.body}</span>}
                    <span className="notif__time">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.isRead && <span className="notif__dot" aria-label="Unread" />}
                </button>
                <button type="button" className="notif__remove" aria-label="Delete this notification" onClick={() => void remove(n)}>
                  x
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
