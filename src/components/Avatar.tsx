import { assetUrl } from "../lib/api";

interface Props {
  url: string | null;
  fallback: string;
  size?: number;
  round?: boolean;
}

export default function Avatar({ url, fallback, size = 40, round = true }: Props) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: round ? "50%" : 12,
        overflow: "hidden",
        background: "#d8ee6c",
        color: "#183d36",
        fontWeight: 700,
        fontSize: Math.round(size * 0.4),
      }}
    >
      {url ? (
        <img src={assetUrl(url)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        fallback
      )}
    </span>
  );
}
