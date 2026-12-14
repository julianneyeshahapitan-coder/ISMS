import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import { assetUrl, listMyVouchers } from "../lib/api";
import type { Voucher } from "../lib/api";
import VoucherPicker from "../components/VoucherPicker";
import { quote } from "../lib/checkout";
import { checkoutStore, getCart, removeCartItem, updateCartItem } from "../lib/shop";
import type { CartItem, Fulfillment } from "../lib/shop";
import { formatPrice } from "../lib/products";
import "../styles/products.css";
import "../styles/shop.css";

interface Group {
  storeId: number;
  storeName: string;
  offersDelivery: boolean;
  items: CartItem[];
}

export default function CartPage() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fulfillment, setFulfillment] = useState<Record<number, Fulfillment>>({});
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [discountPick, setDiscountPick] = useState<Record<number, number | null>>({});
  const [shippingPick, setShippingPick] = useState<Record<number, number | null>>({});

  useEffect(() => {
    document.title = "Cart | ISMS";
  }, []);

  const load = useCallback(async () => {
    try {
      setItems(await getCart());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your cart.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    listMyVouchers()
      .then(setVouchers)
      .catch(() => setVouchers([]));
  }, [load]);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<number, Group>();
    for (const item of items) {
      const group = map.get(item.storeId) ?? {
        storeId: item.storeId,
        storeName: item.storeName,
        offersDelivery: item.offersDelivery,
        items: [],
      };
      group.items.push(item);
      map.set(item.storeId, group);
    }
    return Array.from(map.values());
  }, [items]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const checkout = (group: Group) => {
    const ids = group.items.filter((i) => i.available).map((i) => i.id);
    if (ids.length === 0) return;
    setSuccess(false);
    void run(async () => {
      const mode = fulfillment[group.storeId] ?? "meetup";
      const sub = group.items.filter((i) => i.available).reduce((sum, i) => sum + i.price * i.quantity, 0);
      const d = vouchers.find((v) => v.id === (discountPick[group.storeId] ?? -1)) ?? null;
      const s = vouchers.find((v) => v.id === (shippingPick[group.storeId] ?? -1)) ?? null;
      const result = quote(sub, mode, d, s);
      await checkoutStore({
        itemIds: ids,
        fulfillment: mode,
        note: "",
        discountVoucherId: d && result.discount > 0 ? d.id : null,
        shippingVoucherId: s && mode === "delivery" && result.shipping === 0 ? s.id : null,
      });
      setDiscountPick((p) => ({ ...p, [group.storeId]: null }));
      setShippingPick((p) => ({ ...p, [group.storeId]: null }));
      setVouchers(await listMyVouchers());
      setSuccess(true);
    });
  };

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <h1 className="page-title">Cart</h1>
        <p className="page-subtitle">Each seller is checked out separately, because you meet each seller on your own.</p>

        {error && <p className="app-error">{error}</p>}
        {success && (
          <p className="form-message form-message--success">
            Order placed! The seller will review it.{" "}
            <Link to="/account" className="link-strong">
              Go to Account &gt; My orders
            </Link>
          </p>
        )}

        {loading ? (
          <p className="page-subtitle">Loading...</p>
        ) : groups.length === 0 ? (
          <section className="empty-state">
            <h2>Your cart is empty</h2>
            <p>
              <Link to="/home" className="link-strong">
                Browse listings
              </Link>{" "}
              and add what you need.
            </p>
          </section>
        ) : (
          <div className="cart-groups">
            {groups.map((group) => {
              const buyable = group.items.filter((i) => i.available);
              const subtotal = buyable.reduce((sum, i) => sum + i.price * i.quantity, 0);
              const mode = fulfillment[group.storeId] ?? "meetup";
              const myDiscount = vouchers.find((v) => v.id === (discountPick[group.storeId] ?? -1)) ?? null;
              const myShipping = vouchers.find((v) => v.id === (shippingPick[group.storeId] ?? -1)) ?? null;
              const price = quote(subtotal, mode, myDiscount, myShipping);
              return (
                <section key={group.storeId} className="cart-group">
                  <h2 className="cart-group__title">{group.storeName}</h2>

                  {group.items.map((item) => (
                    <div key={item.id} className={`cart-item${item.available ? "" : " cart-item--off"}`}>
                      <Link to={`/product/${item.productId}`} className="cart-item__img">
                        {item.coverUrl && <img src={assetUrl(item.coverUrl)} alt={item.title} />}
                      </Link>
                      <div className="cart-item__body">
                        <Link to={`/product/${item.productId}`} className="cart-item__title">
                          {item.title}
                        </Link>
                        {item.variantName !== "Standard" && (
                          <p className="cart-item__meta">{item.variantName}</p>
                        )}
                        <p className="cart-item__meta">
                          {item.available ? formatPrice(item.price) : "No longer available"}
                        </p>
                      </div>
                      <div className="cart-item__side">
                        {item.available && (
                          <div className="qty">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              disabled={busy || item.quantity <= 1}
                              onClick={() => void run(() => updateCartItem(item.id, item.quantity - 1))}
                            >
                              -
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              disabled={busy || item.quantity >= item.stock}
                              onClick={() => void run(() => updateCartItem(item.id, item.quantity + 1))}
                            >
                              +
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          className="hub-link"
                          disabled={busy}
                          onClick={() => void run(() => removeCartItem(item.id))}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}

                  {buyable.length > 0 && (
                    <div className="cart-group__foot">
                      {group.offersDelivery && (
                        <div className="order-sheet__options" role="radiogroup" aria-label="How do you want to receive it?">
                          <label className="checkbox">
                            <input
                              type="radio"
                              name={`fulfillment-${group.storeId}`}
                              checked={(fulfillment[group.storeId] ?? "meetup") === "meetup"}
                              onChange={() => setFulfillment((f) => ({ ...f, [group.storeId]: "meetup" }))}
                            />
                            Meet up
                          </label>
                          <label className="checkbox">
                            <input
                              type="radio"
                              name={`fulfillment-${group.storeId}`}
                              checked={fulfillment[group.storeId] === "delivery"}
                              onChange={() => setFulfillment((f) => ({ ...f, [group.storeId]: "delivery" }))}
                            />
                            Delivery
                          </label>
                        </div>
                      )}
                      <VoucherPicker
                        vouchers={vouchers}
                        subtotal={subtotal}
                        delivery={mode === "delivery"}
                        discountId={discountPick[group.storeId] ?? null}
                        shippingId={shippingPick[group.storeId] ?? null}
                        onDiscount={(id) => setDiscountPick((p) => ({ ...p, [group.storeId]: id }))}
                        onShipping={(id) => setShippingPick((p) => ({ ...p, [group.storeId]: id }))}
                      />
                      <p className="cart-group__total">
                        Subtotal: <strong>{formatPrice(subtotal)}</strong>
                        {price.discount > 0 && (
                          <>
                            <br />
                            Voucher discount: <strong>-{formatPrice(price.discount)}</strong>
                          </>
                        )}
                        {mode === "delivery" && (
                          <>
                            <br />
                            Shipping: <strong>{price.shipping === 0 ? "Free" : formatPrice(price.shipping)}</strong>
                          </>
                        )}
                        <br />
                        Total: <strong>{formatPrice(price.total)}</strong>
                      </p>
                      <button
                        type="button"
                        className="btn-small btn-small--solid"
                        disabled={busy}
                        onClick={() => checkout(group)}
                      >
                        {busy ? "Please wait..." : `Check out (${buyable.length})`}
                      </button>
                      <p className="buybox__note">Payment is cash on meet-up or delivery.</p>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}