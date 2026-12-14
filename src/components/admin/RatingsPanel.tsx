import { useEffect, useState } from "react";
import { adminRatings } from "../../lib/api";
import type { RatingSummary } from "../../lib/api";

export default function RatingsPanel() {
  const [data, setData] = useState<RatingSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminRatings()
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load ratings.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="app-error">{error}</p>;
  if (!data) return <p className="page-subtitle">Loading...</p>;

  return (
    <>
      <h2 className="section-title">Platform ratings</h2>

      <div className="stat-row">
        <div className="stat-card">
          <div className="stat-card__value">
            {data.average === null ? "-" : data.average.toFixed(1)}
          </div>
          <div className="stat-card__label">Average rating (out of 5)</div>
        </div>
        <div className="stat-card">
          <div className="stat-card__value">{data.count}</div>
          <div className="stat-card__label">Total ratings</div>
        </div>
      </div>

      {data.count === 0 ? (
        <section className="empty-state">
          <h2>No ratings yet</h2>
          <p>Ratings from students will appear here.</p>
        </section>
      ) : (
        <>
          <div className="dist">
            {[5, 4, 3, 2, 1].map((n) => {
              const count = data.distribution[String(n)] ?? 0;
              const pct = data.count > 0 ? (count / data.count) * 100 : 0;
              return (
                <div key={n} className="dist-row">
                  <span>{n} stars</span>
                  <div className="dist-bar">
                    <div className="dist-bar__fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span>{count}</span>
                </div>
              );
            })}
          </div>

          <h2 className="section-title">Recent feedback</h2>
          <div className="ticket-list">
            {data.recent.map((r, i) => (
              <article key={i} className="ticket">
                <div className="ticket__head">
                  <h3 className="ticket__subject">
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)}
                  </h3>
                </div>
                <p className="ticket__meta">
                  {r.fullName} | {new Date(r.updatedAt).toLocaleDateString()}
                </p>
                {r.comment && <p className="ticket__body">{r.comment}</p>}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}