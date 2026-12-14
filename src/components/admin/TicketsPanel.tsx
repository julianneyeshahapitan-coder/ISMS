import { useCallback, useEffect, useState } from "react";
import {
  adminCloseTicket,
  adminListTickets,
  adminReplyTicket,
} from "../../lib/api";
import type { AdminTicket, TicketStatus } from "../../lib/api";

const FILTERS: { id: TicketStatus; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "answered", label: "Answered" },
  { id: "closed", label: "Closed" },
];

function TicketCard({
  ticket,
  onChanged,
}: {
  ticket: AdminTicket;
  onChanged: () => Promise<void>;
}) {
  const [reply, setReply] = useState(ticket.adminReply ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const sendReply = () => {
    if (!reply.trim()) {
      setError("Write a reply first.");
      return;
    }
    void run(() => adminReplyTicket(ticket.id, reply.trim()));
  };

  return (
    <article className="ticket">
      <div className="ticket__head">
        <h3 className="ticket__subject">{ticket.subject}</h3>
        <span className={`badge badge--${ticket.status}`}>{ticket.status}</span>
      </div>
      <p className="ticket__meta">
        {ticket.fullName} ({ticket.email}) | {new Date(ticket.createdAt).toLocaleString()}
      </p>
      <p className="ticket__body">{ticket.message}</p>

      {error && <p className="app-error">{error}</p>}

      {ticket.status === "closed" ? (
        ticket.adminReply && (
          <div className="ticket__reply">
            <strong>Reply sent</strong>
            <p>{ticket.adminReply}</p>
          </div>
        )
      ) : (
        <div className="field">
          <label htmlFor={`reply-${ticket.id}`}>
            {ticket.status === "answered" ? "Update reply" : "Reply"}
          </label>
          <textarea
            id={`reply-${ticket.id}`}
            maxLength={2000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Write your reply to the student"
          />
          <div className="data-table__actions">
            <button
              type="button"
              className="btn-small btn-small--solid"
              disabled={busy}
              onClick={sendReply}
            >
              Send reply
            </button>
            <button
              type="button"
              className="btn-small btn-small--outline"
              disabled={busy}
              onClick={() => void run(() => adminCloseTicket(ticket.id))}
            >
              Close ticket
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export default function TicketsPanel() {
  const [filter, setFilter] = useState<TicketStatus>("open");
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setTickets(await adminListTickets(filter));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tickets.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  return (
    <>
      <h2 className="section-title">Support tickets</h2>

      <div className="chips" role="group" aria-label="Ticket status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip${f.id === filter ? " chip--active" : ""}`}
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="app-error">{error}</p>}

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : tickets.length === 0 ? (
        <section className="empty-state">
          <h2>Nothing here</h2>
          <p>No {filter} tickets.</p>
        </section>
      ) : (
        <div className="ticket-list">
          {tickets.map((t) => (
            <TicketCard key={t.id} ticket={t} onChanged={load} />
          ))}
        </div>
      )}
    </>
  );
}