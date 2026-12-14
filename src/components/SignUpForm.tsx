import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import PasswordField from "./PasswordField";
import TermsPopover from "./TermsPopover";
import { ApiError, getCaptcha, registerUser } from "../lib/api";

interface SignUpValues {
  fullName: string;
  email: string;
  school: string;
  studentId: string;
  password: string;
  confirmPassword: string;
  agree: boolean;
}

type SignUpErrors = Partial<Record<keyof SignUpValues, string>>;

const emptyValues: SignUpValues = {
  fullName: "",
  email: "",
  school: "",
  studentId: "",
  password: "",
  confirmPassword: "",
  agree: false,
};

function validate(values: SignUpValues): SignUpErrors {
  const errors: SignUpErrors = {};

  if (!values.fullName.trim()) {
    errors.fullName = "Full name is required.";
  }

  if (!values.email.trim()) {
    errors.email = "Email address is required.";
  } else if (!/^\S+@\S+\.\S+$/.test(values.email)) {
    errors.email = "Enter a valid email address.";
  }

  if (values.school.trim().length < 2) {
    errors.school = "School or campus is required.";
  }

  if (values.studentId.trim().length < 3) {
    errors.studentId = "Student ID number is required.";
  }

  if (!values.password) {
    errors.password = "Password is required.";
  } else if (values.password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = "Please confirm your password.";
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  if (!values.agree) {
    errors.agree = "You must agree to continue.";
  }

  return errors;
}

export default function SignUpForm() {
  const [values, setValues] = useState<SignUpValues>(emptyValues);
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [formError, setFormError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idPhoto, setIdPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaImg, setCaptchaImg] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaError, setCaptchaError] = useState("");
  const loadCaptcha = async () => {
    setCaptchaAnswer("");
    try {
      const c = await getCaptcha();
      setCaptchaToken(c.token);
      setCaptchaImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(c.svg));
    } catch {
      setCaptchaToken("");
      setCaptchaImg("");
      setCaptchaError("Could not load the security check. Click New code.");
    }
  };
  useEffect(() => {
    void loadCaptcha();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const preview = useMemo(() => (idPhoto ? URL.createObjectURL(idPhoto) : null), [idPhoto]);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handlePhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setPhotoError("");
    if (!file) {
      setIdPhoto(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setIdPhoto(null);
      setPhotoError("Use a JPG, PNG, or WebP photo.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setIdPhoto(null);
      setPhotoError("The photo must be 4 MB or smaller.");
      return;
    }
    setIdPhoto(file);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setValues((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError("");
    setSubmitted(false);

    const foundErrors = validate(values);
    setErrors(foundErrors);
    const photoProblem = idPhoto ? "" : "Upload a clear photo of your student ID.";
    setPhotoError(photoProblem);
    const captchaProblem = captchaAnswer.trim() ? "" : "Type the characters shown in the picture.";
    setCaptchaError(captchaProblem);
    if (Object.keys(foundErrors).length > 0 || photoProblem || captchaProblem) return;

    setIsSubmitting(true);
    try {
      await registerUser({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password,
        school: values.school.trim(),
        studentId: values.studentId.trim(),
      }, idPhoto as File, { token: captchaToken, answer: captchaAnswer.trim() });
      setIdPhoto(null);
      setValues(emptyValues);
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError && err.field === "captcha") {
        setCaptchaError(err.message);
      } else if (err instanceof ApiError && err.field === "idPhoto") {
        setPhotoError(err.message);
      } else if (err instanceof ApiError && err.field && err.field in emptyValues) {
        setErrors({ [err.field]: err.message });
      } else {
        setFormError(
          err instanceof Error ? err.message : "Something went wrong."
        );
      }
    } finally {
      setIsSubmitting(false);
      void loadCaptcha();
    }
  };

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <p className="login-form__eyebrow">GET STARTED</p>
      <h2 className="login-form__title">Create your account</h2>
      <p className="login-form__subtitle">
        Join the Isulan student marketplace in a minute.
      </p>

      {submitted && (
        <p className="form-message form-message--success">
          Registration submitted! An admin will verify your details. You can
          log in once your account is approved.
        </p>
      )}
      {formError && (
        <p className="form-message form-message--error">{formError}</p>
      )}

      <div className="field">
        <label htmlFor="fullName">Full name</label>
        <input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          placeholder="Enter your full name"
          value={values.fullName}
          onChange={handleChange}
          aria-invalid={!!errors.fullName}
        />
        {errors.fullName && (
          <span className="field__error">{errors.fullName}</span>
        )}
      </div>

      <div className="field">
        <label htmlFor="email">Email address</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          value={values.email}
          onChange={handleChange}
          aria-invalid={!!errors.email}
        />
        {errors.email && <span className="field__error">{errors.email}</span>}
      </div>

      <div className="field">
        <label htmlFor="school">School / campus</label>
        <input
          id="school"
          name="school"
          type="text"
          placeholder="e.g. SKSU Isulan Campus"
          value={values.school}
          onChange={handleChange}
          aria-invalid={!!errors.school}
        />
        {errors.school && <span className="field__error">{errors.school}</span>}
      </div>

      <div className="field">
        <label htmlFor="studentId">Student ID number</label>
        <input
          id="studentId"
          name="studentId"
          type="text"
          placeholder="Enter your student ID number"
          value={values.studentId}
          onChange={handleChange}
          aria-invalid={!!errors.studentId}
        />
        {errors.studentId && (
          <span className="field__error">{errors.studentId}</span>
        )}
      </div>

      <div className="field">
        <label htmlFor="idPhoto">Photo of your student ID</label>
        <input
          id="idPhoto"
          name="idPhoto"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handlePhoto}
          aria-invalid={!!photoError}
        />
        <span className="field__hint">
          Take or upload a clear photo of the front of your ID. Only the admin can see it.
        </span>
        {preview && (
          <img
            src={preview}
            alt="Your student ID preview"
            style={{ marginTop: 8, maxWidth: "100%", maxHeight: 180, borderRadius: 8, objectFit: "contain" }}
          />
        )}
        {photoError && <span className="field__error">{photoError}</span>}
      </div>

      <PasswordField
        id="password"
        name="password"
        label="Password"
        placeholder="Create a password"
        autoComplete="new-password"
        hint="At least 8 characters."
        value={values.password}
        onChange={handleChange}
        error={errors.password}
      />

      <PasswordField
        id="confirmPassword"
        name="confirmPassword"
        label="Confirm password"
        placeholder="Re-enter your password"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={handleChange}
        error={errors.confirmPassword}
      />

      <div className="field">
        <label htmlFor="captcha">Security check</label>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {captchaImg ? (
            <img
              src={captchaImg}
              alt="Security code. Type the characters you see."
              width={180}
              height={60}
              style={{ borderRadius: 8, border: "1px solid #dbe5e0", background: "#fff" }}
            />
          ) : (
            <span className="field__hint">Loading...</span>
          )}
          <button
            type="button"
            onClick={() => void loadCaptcha()}
            style={{ border: "1px solid #c5d3cd", background: "#fff", borderRadius: 8, padding: "8px 12px", cursor: "pointer" }}
          >
            New code
          </button>
        </div>
        <input
          id="captcha"
          name="captcha"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          placeholder="Type the characters above"
          value={captchaAnswer}
          onChange={(e) => setCaptchaAnswer(e.target.value)}
          aria-invalid={!!captchaError}
          style={{ marginTop: 8 }}
        />
        {captchaError && <span className="field__error">{captchaError}</span>}
      </div>

      <div className="terms">
        <div className="terms__row">
          <label className="checkbox">
            <input
              type="checkbox"
              name="agree"
              checked={values.agree}
              onChange={handleChange}
            />
            I agree to the
          </label>
          <TermsPopover />
        </div>
        {errors.agree && <span className="field__error">{errors.agree}</span>}
      </div>

      <button type="submit" className="btn-primary" disabled={isSubmitting}>
        {isSubmitting ? "Submitting..." : "Create account"}
      </button>
    </form>
  );
}