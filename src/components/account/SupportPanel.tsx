import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, createTicket, listMyTickets } from "../../lib/api";
import type { Ticket, TicketStatus } from "../../lib/api";

type Notice = { type: "success" | "error"; text: string } | null;

const STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Open",
  answered: "Answered",
  closed: "Closed",
};

export default function SupportPanel() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<{ subject?: string; message?: string }>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      setTickets(await listMyTickets());
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not load your tickets.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);

    const found: { subject?: string; message?: string } = {};
    if (subject.trim().length < 3) found.subject = "Subject must be at least 3 characters.";
    if (message.trim().length < 10) found.message = "Please describe the issue (at least 10 characters).";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSending(true);
    try {
      await createTicket(subject.trim(), message.trim());
      setSubject("");
      setMessage("");
      setNotice({ type: "success", text: "Message sent. An admin will reply here." });
      await load();
    } catch (err) {
      if (err instanceof ApiError && (err.field === "subject" || err.field === "message")) {
        setErrors({ [err.field]: err.message });
      } else {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Something went wrong.",
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="panel-block">
        <form onSubmit={handleSubmit} noValidate>
          <h2 className="panel-title">Contact customer service</h2>
          <p className="panel-subtitle">
            Report a problem, ask a question, or tell us about an issue with a seller or an order.
          </p>

          {notice && (
            <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
          )}

          <div className="field">
            <label htmlFor="ticket-subject">Subject</label>
            <input
              id="ticket-subject"
              type="text"
              maxLength={150}
              placeholder="What is this about?"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-invalid={!!errors.subject}
            />
            {errors.subject && <span className="field__error">{errors.subject}</span>}
          </div>

          <div className="field">
            <label htmlFor="ticket-message">Message</label>
            <textarea
              id="ticket-message"
              maxLength={2000}
              placeholder="Describe what happened"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-invalid={!!errors.message}
            />
            {errors.message && <span className="field__error">{errors.message}</span>}
          </div>

          <button type="submit" className="btn-small btn-small--solid" disabled={sending}>
            {sending ? "Sending..." : "Send message"}
          </button>
        </form>
      </div>

      <div className="panel-block">
        <h2 className="panel-title">Your tickets</h2>
        {loading ? (
          <p className="page-subtitle">Loading...</p>
        ) : tickets.length === 0 ? (
          <p className="page-subtitle">You have not sent any messages yet.</p>
        ) : (
          <div className="ticket-list">
            {tickets.map((t) => (
              <article key={t.id} className="ticket">
                <div className="ticket__head">
                  <h3 className="ticket__subject">{t.subject}</h3>
                  <span className={`badge badge--${t.status}`}>{STATUS_LABEL[t.status]}</span>
                </div>
                <p className="ticket__meta">
                  Sent {new Date(t.createdAt).toLocaleString()}
                </p>
                <p className="ticket__body">{t.message}</p>
                {t.adminReply && (
                  <div className="ticket__reply">
                    <strong>Admin reply</strong>
                    <p>{t.adminReply}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}