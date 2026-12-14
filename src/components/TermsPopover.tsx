import { useEffect, useId, useRef, useState } from "react";
import { TERMS_SECTIONS, TERMS_UPDATED } from "../lib/terms";
import "../styles/terms.css";

// Opens on hover, keyboard focus, or tap. It stays open while the mouse is over the link or the panel.
export default function TermsPopover() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();

  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };

  const hideSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), 200);
  };

  useEffect(() => {
    return () => window.clearTimeout(timer.current);
  }, []);

  // While open: Escape closes it, and so does a click or tap anywhere else.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className="terms-pop"
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) hideSoon();
      }}
    >
      <button
        type="button"
        className="terms-pop__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        onFocus={show}
        onClick={show}
      >
        Terms and Conditions
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Terms and Conditions"
          className="terms-pop__panel"
          onMouseEnter={show}
          onMouseLeave={hideSoon}
        >
          <div className="terms-pop__card">
            <h3 className="terms-pop__title">Terms and Conditions</h3>
            <p className="terms-pop__updated">Last updated {TERMS_UPDATED}</p>
            <div className="terms-pop__scroll" tabIndex={0}>
              {TERMS_SECTIONS.map((s, i) => (
                <section key={s.title}>
                  <h4>
                    {i + 1}. {s.title}
                  </h4>
                  {s.text && <p>{s.text}</p>}
                  {s.items && (
                    <ul>
                      {s.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </span>
  );
}