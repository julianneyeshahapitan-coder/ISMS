import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import BottomNav from "./BottomNav";
import LogoMark from "./LogoMark";
import { useAuth } from "../auth/useAuth";
import "../styles/app.css";
import "../styles/layout.css";

interface Props {
  variant?: "student" | "admin";
  search?: string;
  onSearchChange?: (value: string) => void;
}

function HeaderIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export default function AppHeader({
  variant = "student",
  search = "",
  onSearchChange,
}: Props) {
  const { user, logout } = useAuth();
  const firstName = user?.fullName.split(" ")[0] ?? "";
  const isAdmin = variant === "admin";

  return (
    <>
      <header className="app-header">
        <Link
          to={isAdmin ? "/admin" : "/home"}
          className="app-header__logo"
          style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
        >
          <LogoMark size={30} />
          ISMS
          {isAdmin && <span className="app-header__tag">Admin</span>}
        </Link>

        {!isAdmin && onSearchChange && (
          <div className="app-header__search">
            <input
              className="search-input"
              type="search"
              placeholder="Search school supplies, gadgets..."
              aria-label="Search listings"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
        )}

        <div className="app-header__actions">
          {isAdmin ? (
            <>
              <span className="app-header__user">{firstName}</span>
              <button
                type="button"
                className="btn-small btn-small--outline"
                onClick={() => void logout()}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/settings" className="icon-btn" aria-label="Settings">
                <HeaderIcon>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </HeaderIcon>
              </Link>
              <Link to="/cart" className="icon-btn" aria-label="Cart">
                <HeaderIcon>
                  <circle cx="9" cy="20" r="1.5" />
                  <circle cx="18" cy="20" r="1.5" />
                  <path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6" />
                </HeaderIcon>
              </Link>
            </>
          )}
        </div>
      </header>
      {!isAdmin && <BottomNav />}
    </>
  );
}