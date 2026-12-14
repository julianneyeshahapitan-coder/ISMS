import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { sendChat } from "../../lib/api";
import type { ChatMessage } from "../../lib/api";
import "../../styles/help.css";

const SUGGESTIONS = [
  "How do I pay?",
  "How do I open a store?",
  "How do vouchers work?",
  "Why can't I log in?",
];

const GREETING: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm the ISMS assistant. Ask me about accounts, orders, payment, selling, or vouchers.",
};

export default function ChatPanel({ onContactAdmin }: { onContactAdmin: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || sending) return;
    setError("");
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setSending(true);
    try {
      // The greeting is only for display, so it is not sent to the server.
      const reply = await sendChat(next.slice(1));
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <div className="chat">
      <div>
        <h2 className="panel-title">Customer service chat</h2>
        <p className="panel-subtitle">
          Ask about accounts, orders, payment, selling, or vouchers.
        </p>
      </div>

      <div className="chat-log" ref={logRef} aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`bubble bubble--${m.role === "user" ? "user" : "bot"}`}>
            {m.content}
          </div>
        ))}
        {sending && <div className="bubble bubble--bot bubble--typing">Typing...</div>}
      </div>

      {error && <p className="app-error">{error}</p>}

      {messages.length === 1 && (
        <div className="chat-suggestions">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="chip" onClick={() => void send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          className="plain-input"
          type="text"
          maxLength={500}
          placeholder="Type your question"
          aria-label="Your message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="btn-small btn-small--solid" disabled={sending}>
          Send
        </button>
      </form>

      <button
        type="button"
        className="btn-small btn-small--outline chat-escalate"
        onClick={onContactAdmin}
      >
        Need a person? Message an admin
      </button>
    </div>
  );
}