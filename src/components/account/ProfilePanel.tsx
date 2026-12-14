import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import PasswordField from "../PasswordField";
import PhotoPicker from "../PhotoPicker";
import {
  ApiError,
  changePassword,
  getProfile,
  removeAvatar,
  updateProfile,
  uploadAvatar,
} from "../../lib/api";
import type { Profile } from "../../lib/api";

type Notice = { type: "success" | "error"; text: string } | null;
type DetailField = "fullName" | "school" | "studentId";
type DetailErrors = Partial<Record<DetailField, string>>;

function DetailsForm({
  profile,
  onSaved,
}: {
  profile: Profile;
  onSaved: (p: Profile) => void;
}) {
  const [values, setValues] = useState({
    fullName: profile.fullName,
    school: profile.school,
    studentId: profile.studentId,
  });
  const [errors, setErrors] = useState<DetailErrors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);

    const found: DetailErrors = {};
    if (values.fullName.trim().length < 2) found.fullName = "Full name is required.";
    if (profile.role === "student") {
      if (values.school.trim().length < 2) found.school = "School or campus is required.";
      if (values.studentId.trim().length < 3) found.studentId = "Student ID number is required.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const updated = await updateProfile({
        fullName: values.fullName.trim(),
        school: values.school.trim(),
        studentId: values.studentId.trim(),
      });
      onSaved(updated);
      setNotice({ type: "success", text: "Profile updated." });
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in values) {
        setErrors({ [err.field]: err.message });
      } else {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Something went wrong.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="panel-title">Profile</h2>
      <p className="panel-subtitle">
        Member since {new Date(profile.createdAt).toLocaleDateString()}
      </p>

      {notice && (
        <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
      )}

      <div className="field">
        <label htmlFor="profile-email">Email address</label>
        <input id="profile-email" type="email" value={profile.email} disabled readOnly />
        <span className="field-note">Your email cannot be changed here.</span>
      </div>

      <div className="field">
        <label htmlFor="profile-fullName">Full name</label>
        <input
          id="profile-fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          value={values.fullName}
          onChange={handleChange}
          aria-invalid={!!errors.fullName}
        />
        {errors.fullName && <span className="field__error">{errors.fullName}</span>}
      </div>

      <div className="field">
        <label htmlFor="profile-school">School / campus</label>
        <input
          id="profile-school"
          name="school"
          type="text"
          value={values.school}
          onChange={handleChange}
          aria-invalid={!!errors.school}
        />
        {errors.school && <span className="field__error">{errors.school}</span>}
      </div>

      <div className="field">
        <label htmlFor="profile-studentId">Student ID number</label>
        <input
          id="profile-studentId"
          name="studentId"
          type="text"
          value={values.studentId}
          onChange={handleChange}
          aria-invalid={!!errors.studentId}
        />
        {errors.studentId && <span className="field__error">{errors.studentId}</span>}
      </div>

      <button type="submit" className="btn-small btn-small--solid" disabled={saving}>
        {saving ? "Saving..." : "Save changes"}
      </button>
    </form>
  );
}

type PasswordField_ = "currentPassword" | "newPassword" | "confirmPassword";
type PasswordErrors = Partial<Record<PasswordField_, string>>;

function PasswordForm() {
  const [values, setValues] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);

    const found: PasswordErrors = {};
    if (!values.currentPassword) found.currentPassword = "Enter your current password.";
    if (values.newPassword.length < 8) {
      found.newPassword = "New password must be at least 8 characters.";
    }
    if (values.confirmPassword !== values.newPassword) {
      found.confirmPassword = "Passwords do not match.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      setValues({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setNotice({ type: "success", text: "Password changed." });
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in values) {
        setErrors({ [err.field]: err.message });
      } else {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Something went wrong.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="panel-title">Change password</h2>

      {notice && (
        <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
      )}

      <PasswordField
        id="current-password"
        name="currentPassword"
        label="Current password"
        placeholder="Enter your current password"
        autoComplete="current-password"
        value={values.currentPassword}
        onChange={handleChange}
        error={errors.currentPassword}
      />
      <PasswordField
        id="new-password"
        name="newPassword"
        label="New password"
        placeholder="Create a new password"
        autoComplete="new-password"
        hint="At least 8 characters."
        value={values.newPassword}
        onChange={handleChange}
        error={errors.newPassword}
      />
      <PasswordField
        id="confirm-new-password"
        name="confirmPassword"
        label="Confirm new password"
        placeholder="Re-enter the new password"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={handleChange}
        error={errors.confirmPassword}
      />

      <button type="submit" className="btn-small btn-small--outline" disabled={saving}>
        {saving ? "Updating..." : "Update password"}
      </button>
    </form>
  );
}

export default function ProfilePanel() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load your profile.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="app-error">{error}</p>;
  if (!profile) return <p className="page-subtitle">Loading...</p>;

  return (
    <>
      <div className="panel-block">
        <PhotoPicker
          label="Profile picture"
          url={profile.avatarUrl}
          fallback={profile.fullName.trim().charAt(0).toUpperCase() || "?"}
          onUpload={async (file) => {
            const url = await uploadAvatar(file);
            setProfile({ ...profile, avatarUrl: url });
          }}
          onRemove={async () => {
            await removeAvatar();
            setProfile({ ...profile, avatarUrl: null });
          }}
        />
        <DetailsForm profile={profile} onSaved={setProfile} />
      </div>
      <div className="panel-block">
        <PasswordForm />
      </div>
    </>
  );
}