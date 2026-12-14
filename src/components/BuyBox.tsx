import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { assetUrl, listMyVouchers } from "../lib/api";
import type { ProductDetail, Voucher } from "../lib/api";
import { addToCart, placeOrder } from "../lib/shop";
import type { Fulfillment } from "../lib/shop";
import { formatPrice } from "../lib/products";
import { quote } from "../lib/checkout";
import VoucherPicker from "./VoucherPicker";
import "../styles/shop.css";

interface Notice {
  type: "success" | "error";
  text: string;
  to?: string;
  toLabel?: string;
}

interface BuyBoxProps {
  product: ProductDetail;
  variantId: number;
  onVariantChange: (id: number) => void;
  onChanged: () => void;
}

export default function BuyBox({ product, variantId, onVariantChange, onChanged }: BuyBoxProps) {
  const [qty, setQty] = useState(1);
  const [filter, setFilter] = useState("");
  const [orderOpen, setOrderOpen] = useState(false);
  const [fulfillment, setFulfillment] = useState<Fulfillment>("meetup");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [discountId, setDiscountId] = useState<number | null>(null);
  const [shippingId, setShippingId] = useState<number | null>(null);

  useEffect(() => {
    if (!orderOpen) return;
    let cancelled = false;
    listMyVouchers()
      .then((v) => {
        if (!cancelled) setVouchers(v);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orderOpen]);

  const selected = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const stock = selected?.stock ?? 0;
  const quantity = Math.max(1, Math.min(qty, stock || 1));
  const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0);
  const multi = product.variants.length > 1;
  const canBuy = product.status === "active" && !product.isOwner && stock > 0;
  const myDiscount = vouchers.find((v) => v.id === discountId) ?? null;
  const myShipping = vouchers.find((v) => v.id === shippingId) ?? null;
  const price = quote(product.price * quantity, fulfillment, myDiscount, myShipping);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? product.variants.filter((v) => v.name.toLowerCase().includes(q)) : product.variants;
  }, [product.variants, filter]);

  const fail = (err: unknown) =>
    setNotice({ type: "error", text: err instanceof Error ? err.message : "Something went wrong." });

  const choose = (id: number) => {
    onVariantChange(id);
    setQty(1);
    setOrderOpen(false);
    setNotice(null);
  };

  const handleAdd = async () => {
    if (!selected) return;
    setBusy(true);
    setNotice(null);
    try {
      await addToCart(selected.id, quantity);
      setNotice({ type: "success", text: "Added to your cart.", to: "/cart", toLabel: "View cart" });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const handleOrder = async () => {
    if (!selected) return;
    setBusy(true);
    setNotice(null);
    try {
      await placeOrder({
        variantId: selected.id,
        quantity,
        fulfillment,
        note: note.trim(),
        discountVoucherId: myDiscount && price.discount > 0 ? myDiscount.id : null,
        shippingVoucherId: myShipping && fulfillment === "delivery" && price.shipping === 0 ? myShipping.id : null,
      });
      setOrderOpen(false);
      setNote("");
      setDiscountId(null);
      setShippingId(null);
      listMyVouchers()
        .then(setVouchers)
        .catch(() => undefined);
      setQty(1);
      setNotice({
        type: "success",
        text: "Order placed! The seller will review it.",
        to: "/account",
        toLabel: "Go to Account > My orders",
      });
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="buybox">
      {multi && (
        <div className="buybox__group">
          <p className="buybox__label">
            Choose one <span className="buybox__count">({product.variants.length} choices)</span>
          </p>
          {product.variants.length > 12 && (
            <input
              className="plain-input choice-search"
              type="search"
              placeholder="Search the choices"
              aria-label="Search the choices"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <div className="choices" role="radiogroup" aria-label="Choose one">
            {shown.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={v.id === selected?.id}
                className={`choice${v.id === selected?.id ? " choice--on" : ""}`}
                disabled={v.stock === 0}
                onClick={() => choose(v.id)}
              >
                {v.photoUrl && (
                  <img className="choice__img" src={assetUrl(v.photoUrl)} alt="" loading="lazy" />
                )}
                <span className="choice__text">
                  <span className="choice__name">{v.name}</span>
                  <span className="choice__stock">{v.stock === 0 ? "Sold out" : `${v.stock} left`}</span>
                </span>
              </button>
            ))}
            {shown.length === 0 && <p className="field-note">No choice matches your search.</p>}
          </div>
        </div>
      )}

      <div className="buybox__group">
        <p className="buybox__label">
          Quantity
          {multi && selected ? <span className="buybox__count"> for {selected.name}</span> : null}
        </p>
        <div className="qty-row">
          <div className="qty">
            <button
              type="button"
              aria-label="Decrease quantity"
              disabled={quantity <= 1}
              onClick={() => setQty(quantity - 1)}
            >
              -
            </button>
            <span aria-live="polite">{quantity}</span>
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={quantity >= stock}
              onClick={() => setQty(quantity + 1)}
            >
              +
            </button>
          </div>
          <span className="buybox__stock">
            {stock > 0 ? `${stock} available` : "Sold out"}
            {multi && totalStock > 0 ? ` | ${totalStock} in total` : ""}
          </span>
        </div>
      </div>

      {product.isOwner ? (
        <p className="buybox__note">This is your own listing, so you cannot order it.</p>
      ) : product.status !== "active" ? (
        <p className="buybox__note">This listing is no longer available.</p>
      ) : (
        <div className="buybox__actions">
          <button
            type="button"
            className="btn-small btn-small--outline"
            disabled={!canBuy || busy}
            onClick={() => void handleAdd()}
          >
            Add to cart
          </button>
          <button
            type="button"
            className="btn-small btn-small--solid"
            disabled={!canBuy || busy}
            onClick={() => setOrderOpen((open) => !open)}
          >
            Buy now
          </button>
        </div>
      )}

      {orderOpen && canBuy && (
        <div className="order-sheet">
          <h3>Place your order</h3>
          <p className="order-sheet__line">
            {product.title}
            {multi && selected ? ` (${selected.name})` : ""} x {quantity}
          </p>
          <p className="order-sheet__line">Items: {formatPrice(product.price * quantity)}</p>
          {price.discount > 0 && <p className="order-sheet__line">Voucher discount: -{formatPrice(price.discount)}</p>}
          {fulfillment === "delivery" && (
            <p className="order-sheet__line">
              Shipping: {price.shipping === 0 ? "Free" : formatPrice(price.shipping)}
            </p>
          )}
          <p className="order-sheet__total">Total: {formatPrice(price.total)}</p>

          <div className="order-sheet__options" role="radiogroup" aria-label="How do you want to receive it?">
            <label className="checkbox">
              <input
                type="radio"
                name="fulfillment"
                checked={fulfillment === "meetup"}
                onChange={() => setFulfillment("meetup")}
              />
              Meet up{product.meetupLocation ? ` (${product.meetupLocation})` : ""}
            </label>
            {product.offersDelivery && (
              <label className="checkbox">
                <input
                  type="radio"
                  name="fulfillment"
                  checked={fulfillment === "delivery"}
                  onChange={() => setFulfillment("delivery")}
                />
                Delivery by the seller
              </label>
            )}
          </div>

          <input
            className="plain-input"
            type="text"
            maxLength={255}
            placeholder="Note for the seller (optional)"
            aria-label="Note for the seller"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <VoucherPicker
            vouchers={vouchers}
            subtotal={product.price * quantity}
            delivery={fulfillment === "delivery"}
            discountId={discountId}
            shippingId={shippingId}
            onDiscount={setDiscountId}
            onShipping={setShippingId}
          />
          <p className="buybox__note">Payment is cash on meet-up or delivery.</p>

          <button
            type="button"
            className="btn-small btn-small--solid order-sheet__confirm"
            disabled={busy}
            onClick={() => void handleOrder()}
          >
            {busy ? "Placing order..." : "Confirm order"}
          </button>
        </div>
      )}

      {notice && (
        <p className={`form-message form-message--${notice.type} buybox__message`}>
          {notice.text}{" "}
          {notice.to && (
            <Link to={notice.to} className="link-strong">
              {notice.toLabel}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
