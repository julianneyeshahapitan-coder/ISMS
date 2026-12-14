import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Avatar from "./Avatar";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

interface Props {
  label: string;
  url: string | null;
  fallback: string;
  disabled?: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
}

export default function PhotoPicker({ label, url, fallback, disabled, onUpload, onRemove }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      setError("Only JPG, PNG, or WebP photos are allowed.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("The photo must be 2 MB or smaller.");
      return;
    }
    void run(() => onUpload(file));
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16, flexWrap: "wrap" }}>
      <Avatar url={url} fallback={fallback} size={80} />
      <div>
        <strong>{label}</strong>
        <div style={{ display: "flex", gap: 8, margin: "6px 0", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-small btn-small--outline"
            disabled={busy || disabled}
            onClick={() => input.current?.click()}
          >
            {busy ? "Working..." : url ? "Change photo" : "Upload photo"}
          </button>
          {url && (
            <button
              type="button"
              className="btn-small btn-small--outline"
              disabled={busy || disabled}
              onClick={() => void run(onRemove)}
            >
              Remove
            </button>
          )}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
        </div>
        <span className="field-note">JPG, PNG, or WebP, up to 2 MB.</span>
        {error && (
          <span className="field__error" style={{ display: "block" }}>
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
