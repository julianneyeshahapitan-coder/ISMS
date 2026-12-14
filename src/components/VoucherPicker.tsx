import { Link } from "react-router-dom";
import type { Voucher } from "../lib/api";
import { formatDiscount, formatPeso } from "../lib/vouchers";

interface Props {
  vouchers: Voucher[];
  subtotal: number;
  delivery: boolean;
  discountId: number | null;
  shippingId: number | null;
  onDiscount: (id: number | null) => void;
  onShipping: (id: number | null) => void;
}

function label(v: Voucher): string {
  return (
    v.title +
    " (" +
    formatDiscount(v.discountType, v.discountValue) +
    (v.minSpend > 0 ? ", min " + formatPeso(v.minSpend) : "") +
    ")"
  );
}

export default function VoucherPicker({
  vouchers,
  subtotal,
  delivery,
  discountId,
  shippingId,
  onDiscount,
  onShipping,
}: Props) {
  const mine = vouchers.filter((v) => v.status === "available");
  const discounts = mine.filter((v) => v.discountType !== "free_shipping");
  const shipping = mine.filter((v) => v.discountType === "free_shipping");

  if (mine.length === 0) {
    return (
      <p className="buybox__note">
        No vouchers yet.{" "}
        <Link to="/account" className="link-strong">
          Claim one in Account &gt; Vouchers
        </Link>
      </p>
    );
  }

  return (
    <div style={{ display: "grid", gap: 8, margin: "10px 0" }}>
      {discounts.length > 0 && (
        <label style={{ display: "grid", gap: 4 }}>
          <span>Discount voucher</span>
          <select
            className="plain-input"
            value={discountId ?? ""}
            onChange={(e) => onDiscount(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">No voucher</option>
            {discounts.map((v) => (
              <option key={v.id} value={v.id} disabled={subtotal < v.minSpend}>
                {label(v)}
              </option>
            ))}
          </select>
        </label>
      )}
      {shipping.length > 0 && delivery && (
        <label style={{ display: "grid", gap: 4 }}>
          <span>Free shipping voucher</span>
          <select
            className="plain-input"
            value={shippingId ?? ""}
            onChange={(e) => onShipping(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">No voucher</option>
            {shipping.map((v) => (
              <option key={v.id} value={v.id} disabled={subtotal < v.minSpend}>
                {label(v)}
              </option>
            ))}
          </select>
        </label>
      )}
      {shipping.length > 0 && !delivery && (
        <p className="field-note">Free shipping vouchers work when you choose Delivery.</p>
      )}
    </div>
  );
}
