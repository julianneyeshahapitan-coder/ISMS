import type { ChatSummary } from "../../lib/inbox";
import { timeAgo } from "../../lib/inbox";

interface Props {
  chats: ChatSummary[];
  activeId: number | null;
  loading: boolean;
  error: string;
  onOpen: (id: number) => void;
}

export default function ChatList({ chats, activeId, loading, error, onOpen }: Props) {
  return (
    <aside className="chat-list" aria-label="Conversations">
      <h2 className="chat-list__title">Messages</h2>
      {error && <p className="app-error">{error}</p>}

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : chats.length === 0 ? (
        <div className="chat-list__empty">
          <h3>No conversations yet</h3>
          <p>Open an item and tap Message seller to ask a question. Replies show up here.</p>
        </div>
      ) : (
        <ul className="chat-list__items">
          {chats.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`chat-item${c.id === activeId ? " chat-item--on" : ""}${c.unread > 0 ? " chat-item--unread" : ""}`}
                onClick={() => onOpen(c.id)}
              >
                <span className="avatar" aria-hidden="true">
                  {c.otherName.trim().charAt(0).toUpperCase() || "?"}
                </span>
                <span className="chat-item__text">
                  <span className="chat-item__top">
                    <span className="chat-item__name">
                      {c.otherName}
                      {c.isSeller && <span className="chat-item__tag">Seller</span>}
                    </span>
                    <span className="chat-item__time">{timeAgo(c.lastAt)}</span>
                  </span>
                  <span className="chat-item__preview">
                    {c.lastFromMe ? "You: " : ""}
                    {c.lastMessage}
                  </span>
                </span>
                {c.unread > 0 && <span className="chat-item__badge">{c.unread > 99 ? "99+" : c.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
