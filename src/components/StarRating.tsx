import "../styles/shop.css";

interface StarRatingProps {
  value: number;
  size?: number;
}

// Yellow stars, filled to the exact value (for example 4.3 out of 5).
export default function StarRating({ value, size = 18 }: StarRatingProps) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const stars = "\u2605\u2605\u2605\u2605\u2605";
  return (
    <span
      className="stars-static"
      style={{ fontSize: size }}
      role="img"
      aria-label={`${value.toFixed(1)} out of 5 stars`}
    >
      <span className="stars-static__base" aria-hidden="true">
        {stars}
      </span>
      <span className="stars-static__fill" aria-hidden="true" style={{ width: `${pct}%` }}>
        {stars}
      </span>
    </span>
  );
}