import { useEffect, useRef } from "react";

// Runs a function every few seconds, but only while the page is visible.
export function useInterval(callback: () => void, ms: number): void {
  const saved = useRef(callback);

  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") saved.current();
    }, ms);
    return () => window.clearInterval(timer);
  }, [ms]);
}
