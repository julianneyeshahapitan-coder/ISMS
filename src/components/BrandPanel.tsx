import LogoMark from "./LogoMark";

export default function BrandPanel() {
  return (
    <aside className="brand-panel">
      <div>
        <h1 className="brand-panel__logo" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LogoMark size={44} />
          ISMS
        </h1>
        <p className="brand-panel__subtitle">
          Isulan Student Marketplace
          <br />
          &amp; Second-Hand Hub
        </p>
      </div>

      <div>
        <p className="brand-panel__eyebrow">
          FOR STUDENTS IN ISULAN, SULTAN KUDARAT
        </p>
        <h2 className="brand-panel__headline">
          Your next semester starts here.
        </h2>
        <p className="brand-panel__text">
          School supplies and second-hand materials.
          <br />
          One student community. One account.
        </p>
      </div>

      <figure className="brand-panel__figure">
        <img src="/supplies.jpg" alt="Books, calculator and pencil case" />
      </figure>
    </aside>
  );
}