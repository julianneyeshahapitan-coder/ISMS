import { useState } from "react";
import type { ChangeEvent } from "react";

interface PasswordFieldProps {
  id: string;
  name: string;
  label: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  error?: string;
  hint?: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

export default function PasswordField({
  id,
  name,
  label,
  value,
  placeholder,
  autoComplete,
  error,
  hint,
  onChange,
}: PasswordFieldProps) {
  const [show, setShow] = useState(false);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field__password">
        <input
          id={id}
          name={name}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          aria-invalid={!!error}
        />
        <button
          type="button"
          className="field__toggle"
          onClick={() => setShow((s) => !s)}
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {error ? (
        <span className="field__error">{error}</span>
      ) : (
        hint && <span className="field__hint">{hint}</span>
      )}
    </div>
  );
}