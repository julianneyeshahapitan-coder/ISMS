import { useEffect } from "react";
import { Link } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import ProfilePanel from "../components/account/ProfilePanel";
import { useAuth } from "../auth/useAuth";
import "../styles/account.css";
import "../styles/hub.css";

export default function SettingsPage() {
  const { logout } = useAuth();

  useEffect(() => {
    document.title = "Settings | ISMS";
  }, []);

  return (
    <>
      <AppHeader />
      <main className="app-main hub">
        <div className="hub-subhead">
          <Link to="/account" className="hub-back" aria-label="Back to my account">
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
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </Link>
          <h1 className="hub-subtitle">Settings</h1>
        </div>

        <section className="account-panel">
          <ProfilePanel />
          <div className="panel-block">
            <h2 className="panel-title">Log out</h2>
            <p className="panel-subtitle">Sign out of ISMS on this device.</p>
            <button
              type="button"
              className="btn-small btn-small--outline"
              onClick={() => void logout()}
            >
              Log out
            </button>
          </div>
        </section>
      </main>
    </>
  );
}