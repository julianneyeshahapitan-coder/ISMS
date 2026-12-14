import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import BrandPanel from "./BrandPanel";
import "../styles/login.css";

interface AuthLayoutProps {
  prompt: string;
  linkText: string;
  linkTo: string;
  children: ReactNode;
}

export default function AuthLayout({
  prompt,
  linkText,
  linkTo,
  children,
}: AuthLayoutProps) {
  return (
    <main className="login-page">
      <BrandPanel />
      <section className="form-panel">
        <header className="form-panel__top">
          <span className="muted">{prompt}</span>
          <Link to={linkTo} className="link-strong">
            {linkText}
          </Link>
        </header>

        {children}

        <p className="muted" style={{ marginTop: 24, textAlign: "center" }}>
          <Link to="/about" className="link-strong">
            About ISMS
          </Link>
        </p>
      </section>
    </main>
  );
}