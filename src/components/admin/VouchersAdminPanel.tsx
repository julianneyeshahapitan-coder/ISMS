import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { adminCreateVoucher, adminListVouchers, adminToggleVoucher } from "../../lib/api";
import type { AdminVoucher, DiscountType } from "../../lib/api";
import { formatDate, formatDiscount, formatPeso } from "../../lib/vouchers";

interface FormValues {
  code: string;
  title: string;
  discountType: DiscountType;
  discountValue: string;
  minSpend: string;
  expiresAt: string;
}

const emptyForm: FormValues = {
  code: "",
  title: "",
  discountType: "fixed",
  discountValue: "",
  minSpend: "0",
  expiresAt: "",
};

export default function VouchersAdminPanel() {
  const [vouchers, setVouchers] = useState<AdminVoucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setVouchers(await adminListVouchers());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load vouchers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!form.code.trim() || !form.title.trim() || (form.discountType !== "free_shipping" && !form.discountValue)) {
      setError("Code, title, and discount value are required.");
      return;
    }
    setSaving(true);
    try {
      await adminCreateVoucher({
        code: form.code.trim().toUpperCase(),
        title: form.title.trim(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minSpend: Number(form.minSpend) || 0,
        expiresAt: form.expiresAt || null,
      });
      setForm(emptyForm);
      setSuccess("Voucher created.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the voucher.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (id: number) => {
    setBusyId(id);
    setError("");
    try {
      await adminToggleVoucher(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <h2 className="section-title">Vouchers</h2>

      {error && <p className="app-error">{error}</p>}
      {success && <p className="form-message form-message--success">{success}</p>}

      <form className="voucher-form" onSubmit={handleSubmit} noValidate>
        <input
          className="plain-input"
          name="code"
          placeholder="Code (e.g. WELCOME50)"
          aria-label="Code"
          maxLength={30}
          value={form.code}
          onChange={handleChange}
        />
        <input
          className="plain-input"
          name="title"
          placeholder="Title"
          aria-label="Title"
          maxLength={100}
          value={form.title}
          onChange={handleChange}
        />
        <select
          className="plain-input"
          name="discountType"
          aria-label="Discount type"
          value={form.discountType}
          onChange={handleChange}
        >
          <option value="fixed">Fixed amount (pesos)</option>
          <option value="percent">Percent (%)</option>
          <option value="free_shipping">Free shipping</option>
        </select>
        <input
          className="plain-input"
          name="discountValue"
          type="number"
          min="0"
          step="any"
          placeholder="Discount value"
          aria-label="Discount value"
          value={form.discountValue}
          onChange={handleChange}
        />
        <input
          className="plain-input"
          name="minSpend"
          type="number"
          min="0"
          step="any"
          placeholder="Minimum spend"
          aria-label="Minimum spend"
          value={form.minSpend}
          onChange={handleChange}
        />
        <input
          className="plain-input"
          name="expiresAt"
          type="date"
          aria-label="Expiry date (optional)"
          value={form.expiresAt}
          onChange={handleChange}
        />
        <button type="submit" className="btn-small btn-small--solid" disabled={saving}>
          {saving ? "Creating..." : "Create voucher"}
        </button>
      </form>

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : vouchers.length === 0 ? (
        <section className="empty-state">
          <h2>No vouchers yet</h2>
          <p>Create one above and share its code with students.</p>
        </section>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Title</th>
                <th>Discount</th>
                <th>Min. spend</th>
                <th>Expires</th>
                <th>Claimed</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {vouchers.map((v) => (
                <tr key={v.id}>
                  <td>{v.code}</td>
                  <td>{v.title}</td>
                  <td>{formatDiscount(v.discountType, v.discountValue)}</td>
                  <td>{formatPeso(v.minSpend)}</td>
                  <td>{v.expiresAt ? formatDate(v.expiresAt) : "-"}</td>
                  <td>{v.claims}</td>
                  <td>{v.isActive ? "Active" : "Disabled"}</td>
                  <td>
                    <button
                      type="button"
                      className="btn-small btn-small--outline"
                      disabled={busyId === v.id}
                      onClick={() => void toggle(v.id)}
                    >
                      {v.isActive ? "Disable" : "Enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}