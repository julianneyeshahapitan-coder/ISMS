import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import PasswordField from "./PasswordField";
import { ApiError } from "../lib/api";
import { requestResetCode, resetPassword } from "../lib/passwordReset";
import "../styles/recovery.css";

type Step = "email" | "code" | "done";

interface Errors {
  email?: string;
  code?: string;
  newPassword?: string;
  confirmPassword?: string;
}

const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

export default function ForgotPasswordForm() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Counts down the "Resend code" wait.
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendCode = async (): Promise<boolean> => {
    setFormError("");
    setInfo("");

    const trimmed = email.trim();
    if (!trimmed) {
      setErrors({ email: "Email address is required." });
      return false;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setErrors({ email: "Enter a valid email address." });
      return false;
    }
    setErrors({});

    setBusy(true);
    try {
      await requestResetCode(trimmed);
      setCooldown(RESEND_SECONDS);
      setInfo(
        `If an account exists for ${trimmed}, we sent a 6-digit code to it. Check your inbox and your Spam folder. The code expires in 10 minutes.`
      );
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.field === "email") {
        setErrors({ email: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : "Something went wrong.");
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSendCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await sendCode()) setStep("code");
  };

  const handleReset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError("");
    setInfo("");

    const found: Errors = {};
    if (!/^\d{6}$/.test(code)) found.code = "Enter the 6-digit code from your email.";
    if (newPassword.length < 8) found.newPassword = "Password must be at least 8 characters.";
    if (!confirmPassword) {
      found.confirmPassword = "Please confirm your new password.";
    } else if (confirmPassword !== newPassword) {
      found.confirmPassword = "Passwords do not match.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await resetPassword(email.trim(), code, newPassword);
      setCode("");
      setNewPassword("");
      setConfirmPassword("");
      setStep("done");
    } catch (err) {
      if (err instanceof ApiError && err.field === "code") {
        setErrors({ code: err.message });
      } else if (err instanceof ApiError && err.field === "newPassword") {
        setErrors({ newPassword: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      setBusy(false);
    }
  };

  const useAnotherEmail = () => {
    setStep("email");
    setCode("");
    setNewPassword("");
    setConfirmPassword("");
    setErrors({});
    setFormError("");
    setInfo("");
    setCooldown(0);
  };

  if (step === "done") {
    return (
      <div className="login-form">
        <p className="login-form__eyebrow">ALL SET</p>
        <h2 className="login-form__title">Password updated</h2>
        <p className="login-form__subtitle">
          Your password was changed. We also sent a confirmation to your email. You can log in with
          your new password now.
        </p>
        <Link to="/" className="btn-primary btn-link">
          Log in
        </Link>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form className="login-form" onSubmit={handleReset} noValidate>
        <p className="login-form__eyebrow">CHECK YOUR EMAIL</p>
        <h2 className="login-form__title">Enter your code</h2>
        <p className="login-form__subtitle">Type the 6-digit code and choose a new password.</p>

        {info && <p className="form-message form-message--success">{info}</p>}
        {formError && <p className="form-message form-message--error">{formError}</p>}

        <div className="field">
          <label htmlFor="reset-code">6-digit code</label>
          <input
            id="reset-code"
            className="code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-invalid={!!errors.code}
          />
          {errors.code && <span className="field__error">{errors.code}</span>}
        </div>

        <PasswordField
          id="reset-new-password"
          name="newPassword"
          label="New password"
          placeholder="Create a new password"
          autoComplete="new-password"
          hint="At least 8 characters."
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          error={errors.newPassword}
        />

        <PasswordField
          id="reset-confirm-password"
          name="confirmPassword"
          label="Confirm new password"
          placeholder="Re-enter the new password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          error={errors.confirmPassword}
        />

        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? "Resetting..." : "Reset password"}
        </button>

        <div className="recovery-actions">
          <button
            type="button"
            className="link-button"
            disabled={busy || cooldown > 0}
            onClick={() => void sendCode()}
          >
            {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
          <button type="button" className="link-button" onClick={useAnotherEmail}>
            Use a different email
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="login-form" onSubmit={handleSendCode} noValidate>
      <p className="login-form__eyebrow">ACCOUNT RECOVERY</p>
      <h2 className="login-form__title">Forgot your password?</h2>
      <p className="login-form__subtitle">
        Enter the email you registered with. We will send you a 6-digit code to reset your password.
      </p>

      {formError && <p className="form-message form-message--error">{formError}</p>}

      <div className="field">
        <label htmlFor="reset-email">Email address</label>
        <input
          id="reset-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!errors.email}
        />
        {errors.email && <span className="field__error">{errors.email}</span>}
      </div>

      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? "Sending..." : "Send code"}
      </button>

      <p className="recovery-foot">
        <Link to="/" className="link-strong">
          Back to log in
        </Link>
      </p>
    </form>
  );
}