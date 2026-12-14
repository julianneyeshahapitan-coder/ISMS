import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";
import { useInboxCounts } from "../lib/useInbox";
import "../styles/messages.css";

interface Item {
  to: string;
  label: string;
  icon: ReactNode;
}

const ITEMS: Item[] = [
  {
    to: "/home",
    label: "Home",
    icon: (
      <>
        <path d="M3 11l9-8 9 8" />
        <path d="M5 10v10h5v-6h4v6h5V10" />
      </>
    ),
  },
  {
    to: "/account",
    label: "Account",
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
  {
    to: "/messages",
    label: "Messages",
    icon: <path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z" />,
  },
  {
    to: "/notifications",
    label: "Notifications",
    icon: (
      <>
        <path d="M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16z" />
        <path d="M10 21a2 2 0 0 0 4 0" />
      </>
    ),
  },
];

export default function BottomNav() {
  const counts = useInboxCounts();
  const badge = (to: string): number =>
    to === "/messages" ? counts.messages : to === "/notifications" ? counts.notifications : 0;

  return (
    <nav className="bottom-nav" aria-label="Main">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            `bottom-nav__item${isActive ? " bottom-nav__item--active" : ""}`
          }
        >
          <span className="bottom-nav__icon">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {item.icon}
          </svg>
          {badge(item.to) > 0 && (
            <span className="bottom-nav__badge" aria-label={`${badge(item.to)} unread`}>
              {badge(item.to) > 99 ? "99+" : badge(item.to)}
            </span>
          )}
          </span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}