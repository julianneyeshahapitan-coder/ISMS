import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, claimVoucher, listMyVouchers } from "../../lib/api";
import type { Voucher } from "../../lib/api";
import { formatDate, formatDiscount, formatPeso } from "../../lib/vouchers";

type Notice = { type: "success" | "error"; text: string } | null;

export default function VouchersPanel() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const load = useCallback(async () => {
    try {
      setVouchers(await listMyVouchers());
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not load your vouchers.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);
    const value = code.trim().toUpperCase();
    if (!value) {
      setNotice({ type: "error", text: "Enter a voucher code." });
      return;
    }
    setClaiming(true);
    try {
      await claimVoucher(value);
      setCode("");
      setNotice({ type: "success", text: "Voucher claimed!" });
      await load();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof ApiError ? err.message : "Something went wrong.",
      });
    } finally {
      setClaiming(false);
    }
  };

  return (
    <>
      <div className="panel-block">
        <form onSubmit={handleSubmit} noValidate>
          <h2 className="panel-title">Claim a voucher</h2>
          <p className="panel-subtitle">Have a code? Enter it to add the voucher to your account.</p>

          {notice && (
            <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
          )}

          <div className="claim-row">
            <input
              className="plain-input"
              type="text"
              maxLength={30}
              placeholder="Enter voucher code"
              aria-label="Voucher code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" className="btn-small btn-small--solid" disabled={claiming}>
              {claiming ? "Claiming..." : "Claim"}
            </button>
          </div>
        </form>
      </div>

      <div className="panel-block">
        <h2 className="panel-title">My vouchers</h2>
        {loading ? (
          <p className="page-subtitle">Loading...</p>
        ) : vouchers.length === 0 ? (
          <p className="page-subtitle">You have no vouchers yet.</p>
        ) : (
          <div className="voucher-list">
            {vouchers.map((v) => (
              <article
                key={v.id}
                className={`voucher${v.status !== "available" ? " voucher--off" : ""}`}
              >
                <div className="voucher__left">
                  <strong>{formatDiscount(v.discountType, v.discountValue)}</strong>
                  <span>OFF</span>
                </div>
                <div className="voucher__body">
                  <h3 className="voucher__title">{v.title}</h3>
                  <p className="voucher__meta">
                    {v.minSpend > 0 ? `Min. spend ${formatPeso(v.minSpend)}` : "No minimum spend"}
                  </p>
                  <p className="voucher__meta">
                    {v.expiresAt ? `Valid until ${formatDate(v.expiresAt)}` : "No expiry"} | Code{" "}
                    {v.code}
                  </p>
                </div>
                <span className={`badge badge--${v.status === "available" ? "answered" : "closed"}`}>
                  {v.status}
                </span>
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}