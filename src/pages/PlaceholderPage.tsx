import { useEffect } from "react";
import AppHeader from "../components/AppHeader";
import "../styles/account.css";

interface Props {
  title: string;
  description: string;
}

export default function PlaceholderPage({ title, description }: Props) {
  useEffect(() => {
    document.title = `${title} | ISMS`;
  }, [title]);

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <h1 className="page-title">{title}</h1>
        <section className="empty-state">
          <h2>Coming soon</h2>
          <p>{description}</p>
        </section>
      </main>
    </>
  );
}