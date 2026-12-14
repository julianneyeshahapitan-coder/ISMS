import { useEffect, useMemo, useState } from "react";
import { getFaqs } from "../../lib/api";
import type { Faq } from "../../lib/api";
import "../../styles/help.css";

export default function HelpCenterPanel() {
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getFaqs()
      .then((list) => {
        if (!cancelled) setFaqs(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load the Help Center.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = q
      ? faqs.filter(
          (f) =>
            f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)
        )
      : faqs;
    const map = new Map<string, Faq[]>();
    for (const f of shown) {
      const list = map.get(f.category) ?? [];
      list.push(f);
      map.set(f.category, list);
    }
    return Array.from(map.entries());
  }, [faqs, query]);

  return (
    <div>
      <h2 className="panel-title">Help Center</h2>
      <p className="panel-subtitle">Answers to common questions about ISMS.</p>

      <input
        className="plain-input"
        type="search"
        placeholder="Search for help"
        aria-label="Search the Help Center"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {error && <p className="app-error faq-gap">{error}</p>}

      {loading ? (
        <p className="page-subtitle faq-gap">Loading...</p>
      ) : groups.length === 0 && !error ? (
        <p className="page-subtitle faq-gap">
          No results. Try different words, or use Customer Service to ask us directly.
        </p>
      ) : (
        <div className="faq-groups">
          {groups.map(([category, items]) => (
            <section key={category}>
              <h3 className="faq-group__title">{category}</h3>
              {items.map((f) => (
                <details key={f.id} className="faq">
                  <summary>{f.question}</summary>
                  <p>{f.answer}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}