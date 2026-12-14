import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { assetUrl, getAbout } from "../lib/api";
import type { AboutData } from "../lib/api";
import { formatPrice } from "../lib/products";
import LogoMark from "../components/LogoMark";
import "../styles/about.css";

const STEPS = [
  { title: "Sign up with your student ID", text: "Create an account with your school details and a photo of your ID. An admin checks it against the school roster." },
  { title: "Browse or open a store", text: "Search for what you need, message sellers, or set up your own store and list what you want to sell." },
  { title: "Meet up or get it delivered", text: "Pay in cash when you meet the seller or when your order arrives. Use vouchers to lower the price or skip the delivery fee." },
];

const FEATURES = [
  { title: "Verified students", text: "Every account is checked against the school roster and a photo of the student ID before it is approved." },
  { title: "Student stores", text: "Open your own store, add products with photos and choices, and organise them into your own categories." },
  { title: "Vouchers and savings", text: "Claim voucher codes for discounts or free shipping and use them at checkout." },
  { title: "Chat and reviews", text: "Message sellers, track your orders, and leave reviews after you receive an item." },
];

const SHOP_BY = ["Bags", "Books and modules", "Uniforms", "Gadgets", "School supplies", "Art materials", "Notebooks and paper", "Calculators"];

const SAFETY = [
  "Accounts are approved only after an admin checks the student ID.",
  "Payment is cash only, so there are no cards or online payment details to steal.",
  "You decide where to meet. Many sellers list a safe spot on or near campus.",
  "Customer service is one message away if something goes wrong.",
];

function Stars({ value }: { value: number }) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className="about-stars" role="img" aria-label={value.toFixed(1) + " out of 5 stars"}>
      {"★".repeat(full)}
      <span className="about-stars__off">{"★".repeat(5 - full)}</span>
    </span>
  );
}

export default function AboutPage() {
  const [data, setData] = useState<AboutData | null>(null);
  const [error, setError] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    document.title = "About | ISMS";
    getAbout()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load this page."));
  }, []);

  const ratings = data?.ratings;
  const maxBar = ratings ? Math.max(1, ...Object.values(ratings.distribution)) : 1;

  return (
    <div className="about">
      <header className="about-top">
        <div className="about-wrap about-top__inner">
          <Link to="/" className="about-brand" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <LogoMark size={34} />
            ISMS
          </Link>
          <nav className="about-top__links">
            <Link to="/signup">Create account</Link>
            <Link to="/" className="about-btn">Log in</Link>
          </nav>
        </div>
      </header>

      <section className="about-band">
        <div className="about-wrap about-hero">
          <div className="about-hero__text">
            <p className="about-eyebrow">ISULAN STUDENT MARKETPLACE &amp; SECOND-HAND HUB</p>
            <h1>Buy, sell and pass on school things, student to student.</h1>
            <p className="about-lead">
              ISMS is a campus marketplace for students in Isulan. Find bags, books, uniforms, gadgets and school
              supplies from classmates, or open a store and sell what you no longer need.
            </p>
            <div className="about-cta">
              <Link to="/signup" className="about-cta__main">Create an account</Link>
              <Link to="/" className="about-cta__alt">Log in</Link>
            </div>
            {data && (
              <ul className="about-stats">
                <li><strong>{data.stats.students}</strong> students</li>
                <li><strong>{data.stats.stores}</strong> stores</li>
                <li><strong>{data.stats.products}</strong> listings</li>
              </ul>
            )}
          </div>
          <div className="about-hero__art">
            <img src="/supplies.jpg" alt="Books, a calculator and a pencil case on a desk" />
          </div>
        </div>
      </section>

      <div className="about-wrap">
        {error && <p className="about-error">{error}</p>}

        <section className="about-section">
          <h2>How it works</h2>
          <div className="about-steps">
            {STEPS.map((s, i) => (
              <article key={s.title} className="about-step">
                <span className="about-step__n">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-section">
          <h2>What you can do</h2>
          <div className="about-features">
            {FEATURES.map((f) => (
              <article key={f.title} className="about-card">
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-section">
          <h2>Shop by what you need</h2>
          <div className="about-chips">
            {SHOP_BY.map((c) => (
              <Link to="/" key={c} className="about-chip">{c}</Link>
            ))}
          </div>
        </section>

        {data && data.products.length > 0 && (
          <section className="about-section">
            <h2>Some things on sale right now</h2>
            <div className="about-products">
              {data.products.map((p) => (
                <Link to="/" key={p.id} className="about-product" title="Log in to view and buy">
                  <div className="about-product__img">
                    {p.coverUrl && <img src={assetUrl(p.coverUrl)} alt={p.title} loading="lazy" />}
                  </div>
                  <div className="about-product__body">
                    <span className="about-product__title">{p.title}</span>
                    <span className="about-product__price">{formatPrice(p.price)}</span>
                    <span className="about-product__store">{p.storeName}</span>
                  </div>
                </Link>
              ))}
            </div>
            <p className="about-note">Log in to see the full listings and buy.</p>
          </section>
        )}

        <section className="about-section">
          <h2>What students say</h2>
          <div className="about-feedback">
            {ratings && ratings.count > 0 && ratings.average !== null ? (
              <div className="about-ratings">
                <div className="about-ratings__score">
                  <div className="about-ratings__avg">{ratings.average.toFixed(1)}</div>
                  <Stars value={ratings.average} />
                  <p>{ratings.count} {ratings.count === 1 ? "rating" : "ratings"}</p>
                </div>
                <div className="about-ratings__bars">
                  {[5, 4, 3, 2, 1].map((n) => {
                    const count = ratings.distribution[String(n)] ?? 0;
                    return (
                      <div key={n} className="about-bar">
                        <span>{n}</span>
                        <div className="about-bar__track">
                          <div className="about-bar__fill" style={{ width: (count / maxBar) * 100 + "%" }} />
                        </div>
                        <span className="about-bar__n">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="about-note">No ratings yet. Be the first to rate ISMS after you log in.</p>
            )}

            {ratings && ratings.recent.length > 0 && (
              <div className="about-reviews">
                {ratings.recent.map((r, i) => (
                  <blockquote key={i} className="about-card">
                    <Stars value={r.rating} />
                    <p>&ldquo;{r.comment}&rdquo;</p>
                    <cite>{r.name}</cite>
                  </blockquote>
                ))}
              </div>
            )}
          </div>
          <p className="about-note">Logged-in students can rate ISMS from their Account page.</p>
        </section>

        <section className="about-section about-safe">
          <div>
            <h2>Safe by design</h2>
            <p className="about-lead about-lead--dark">
              A marketplace only works when you can trust the people on it. ISMS is built for students only.
            </p>
          </div>
          <ul className="about-checks">
            {SAFETY.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>

        <section className="about-section">
          <h2>Made by</h2>
          <div className="about-maker">
            {photoFailed ? (
              <div className="about-maker__photo about-maker__photo--blank" aria-hidden="true">JH</div>
            ) : (
              <img
                className="about-maker__photo"
                src="/developer.png"
                alt="Julianne Yesha A. Hapitan"
                onError={() => setPhotoFailed(true)}
              />
            )}
            <div>
              <h3>Julianne Yesha A. Hapitan</h3>
              <p className="about-maker__role">Developer &middot; BSCS 3A, SKSU Isulan Campus</p>
              <p>
                ISMS is my capstone project for Application Development and Emerging Technologies (ADET). I built it
                to give students in Isulan a safe, simple place to buy and sell school items.
              </p>
            </div>
          </div>
        </section>

        <section className="about-banner">
          <div>
            <h2>Ready to find your next school essential?</h2>
            <p>Join your fellow students on ISMS. It only takes a minute.</p>
          </div>
          <Link to="/signup" className="about-cta__main">Create an account</Link>
        </section>

        <footer className="about-foot">
          <p>&copy; 2026 ISMS &middot; Sultan Kudarat State University, Isulan Campus</p>
          <p><Link to="/">Back to log in</Link></p>
        </footer>
      </div>
    </div>
  );
}
