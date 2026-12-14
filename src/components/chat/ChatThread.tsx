import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, assetUrl, getProduct } from "../../lib/api";
import type { ProductDetail } from "../../lib/api";
import { announceInboxChange, clockTime, getThread, sendChatMessage } from "../../lib/inbox";
import type { ChatMessage, ChatThreadData } from "../../lib/inbox";
import { useInterval } from "../../lib/useInterval";
import { formatPrice } from "../../lib/products";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;
const QUICK = ["Is this still available?", "Can we meet on campus?", "Can you send more photos?"];

interface Props {
  chatId: number;
  aboutProductId: number | null; // an item to attach to the first message
  onBack: () => void;
  onSent: () => void;
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export default function ChatThread({ chatId, aboutProductId, onBack, onSent }: Props) {
  const [data, setData] = useState<ChatThreadData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readUpTo, setReadUpTo] = useState(0);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [draft, setDraft] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [about, setAbout] = useState<ProductDetail | null>(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // keep the view at the newest message unless the user scrolled up
  const lastId = useRef(0);

  // Merge new messages in without repeating any.
  const addMessages = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      if (fresh.length === 0) return prev;
      const next = [...prev, ...fresh].sort((a, b) => a.id - b.id);
      lastId.current = next[next.length - 1]?.id ?? lastId.current;
      return next;
    });
  }, []);

  // Open the conversation.
  useEffect(() => {
    let cancelled = false;
    getThread(chatId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setMessages(d.messages);
        setReadUpTo(d.otherReadUpTo);
        lastId.current = d.messages[d.messages.length - 1]?.id ?? 0;
        announceInboxChange();
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else setError(err instanceof Error ? err.message : "Could not load this conversation.");
      });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  // The item the buyer came from, shown above the box.
  useEffect(() => {
    if (!aboutProductId) return;
    let cancelled = false;
    getProduct(aboutProductId)
      .then((p) => {
        if (!cancelled) setAbout(p);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [aboutProductId]);

  // Look for new messages every 4 seconds.
  useInterval(() => {
    if (!data) return;
    getThread(chatId, lastId.current)
      .then((d) => {
        setReadUpTo(d.otherReadUpTo);
        if (d.messages.length > 0) {
          addMessages(d.messages);
          announceInboxChange();
        }
      })
      .catch(() => undefined);
  }, 4000);

  // Stay at the newest message.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, data]);

  const onScroll = () => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      setError("Only JPG, PNG, or WebP photos are allowed.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("A photo must be 5 MB or smaller.");
      return;
    }
    setError("");
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImage(null);
    setPreview("");
  };

  const send = async () => {
    const body = draft.trim();
    if ((!body && !image) || sending) return;
    setSending(true);
    setError("");
    try {
      const sent = await sendChatMessage(chatId, { body, image, productId: about?.id ?? null });
      stick.current = true;
      addMessages([sent]);
      setDraft("");
      clearImage();
      setAbout(null);
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your message.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send();
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  if (notFound) {
    return (
      <section className="chat-thread chat-thread--empty">
        <h3>Conversation not found</h3>
        <button type="button" className="btn-small btn-small--outline" onClick={onBack}>
          Back to messages
        </button>
      </section>
    );
  }

  const myLast = [...messages].reverse().find((m) => m.mine);

  return (
    <section className="chat-thread" aria-label={`Chat with ${data?.chat.otherName ?? "student"}`}>
      <header className="chat-thread__head">
        <button type="button" className="hub-back chat-thread__back" aria-label="Back to messages" onClick={onBack}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <span className="avatar" aria-hidden="true">
          {(data?.chat.otherName ?? "?").trim().charAt(0).toUpperCase()}
        </span>
        <div>
          <strong>{data?.chat.otherName ?? "Loading..."}</strong>
          {data?.chat.isSeller && <span className="chat-item__tag">Seller</span>}
        </div>
      </header>

      <div className="chat-thread__tip">
        Meet in a public place on campus. Never share your password or pay before you see the item.
      </div>

      <div className="chat-thread__list" ref={listRef} onScroll={onScroll}>
        {!data && !error && <p className="page-subtitle">Loading...</p>}
        {data && messages.length === 0 && (
          <p className="chat-thread__start">Say hello! Your message goes straight to {data.chat.otherName}.</p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          return (
            <div key={m.id}>
              {newDay && <div className="chat-day">{dayLabel(m.createdAt)}</div>}
              <div className={`msg${m.mine ? " msg--mine" : ""}`}>
                {m.product && (
                  <Link to={`/product/${m.product.id}`} className="msg__item">
                    {m.product.coverUrl && <img src={assetUrl(m.product.coverUrl)} alt="" />}
                    <span>
                      <strong>{m.product.title}</strong>
                      <span>{formatPrice(m.product.price)}</span>
                    </span>
                  </Link>
                )}
                {m.imageUrl && (
                  <a href={assetUrl(m.imageUrl)} target="_blank" rel="noopener noreferrer" className="msg__photo">
                    <img src={assetUrl(m.imageUrl)} alt="Photo in the chat" loading="lazy" />
                  </a>
                )}
                {m.body && <p className="msg__text">{m.body}</p>}
                <span className="msg__time">
                  {clockTime(m.createdAt)}
                  {m.mine && myLast?.id === m.id && (readUpTo >= m.id ? " | Seen" : " | Sent")}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {about && (
        <div className="chat-about">
          {about.photos[0] && <img src={assetUrl(about.photos[0])} alt="" />}
          <span>
            Asking about <strong>{about.title}</strong> ({formatPrice(about.price)})
          </span>
          <button type="button" aria-label="Do not attach this item" onClick={() => setAbout(null)}>
            x
          </button>
        </div>
      )}

      {data && messages.length === 0 && !draft && (
        <div className="chat-quick">
          {QUICK.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => setDraft(q)}>
              {q}
            </button>
          ))}
        </div>
      )}

      {error && <p className="app-error chat-thread__error">{error}</p>}

      {preview && (
        <div className="chat-preview">
          <img src={preview} alt="Photo to send" />
          <button type="button" aria-label="Remove the photo" onClick={clearImage}>
            x
          </button>
        </div>
      )}

      <form className="chat-compose" onSubmit={handleSubmit}>
        <label className="icon-btn chat-compose__attach" aria-label="Add a photo" title="Add a photo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="9" cy="11" r="1.5" />
            <path d="M21 16l-5-5-8 8" />
          </svg>
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickImage} />
        </label>
        <textarea
          rows={1}
          maxLength={1000}
          placeholder="Type a message"
          aria-label="Your message"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKey}
        />
        <button type="submit" className="btn-small btn-small--solid" disabled={sending || (!draft.trim() && !image)}>
          {sending ? "..." : "Send"}
        </button>
      </form>
    </section>
  );
}
