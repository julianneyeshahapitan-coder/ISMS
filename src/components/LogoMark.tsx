// The ISMS logo. It loads public/logo.svg, so replacing that one file changes the logo everywhere.
export default function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <img
      src="/logo.svg"
      alt=""
      width={size}
      height={size}
      style={{ display: "block", flex: "none", borderRadius: Math.round(size / 4) }}
    />
  );
}
