import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { INBOX_EVENT, getInboxCounts } from "./inbox";
import type { InboxCounts } from "./inbox";

const EMPTY: InboxCounts = { notifications: 0, messages: 0 };

// Unread numbers for the bottom bar. They refresh every 20 seconds, when you change page, and when something is read.
export function useInboxCounts(): InboxCounts {
  const [counts, setCounts] = useState<InboxCounts>(EMPTY);
  const location = useLocation();

  const refresh = useCallback(() => {
    getInboxCounts()
      .then(setCounts)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, location.pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 20_000);
    window.addEventListener(INBOX_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(INBOX_EVENT, refresh);
    };
  }, [refresh]);

  return counts;
}
