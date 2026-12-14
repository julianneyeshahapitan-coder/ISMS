import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { assetUrl } from "../../lib/api";
import { startChat } from "../../lib/inbox";
import { listOrders, orderAction } from "../../lib/shop";
import type { Order, OrderAction, OrderStatus } from "../../lib/shop";
import { formatPrice } from "../../lib/products";
import "../../styles/shop.css";

export type Role = "buyer" | "seller";
export type OrderFilter = "all" | "placed" | "toReceive" | "toReview" | "completed" | "cancelled";

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Placed",
  to_meet_up: "Accepted",
  completed: "Completed",
  cancelled: "Cancelled",
};

const BADGE: Record<OrderStatus, string> = {
  pending: "open",
  to_meet_up: "answered",
  completed: "answered",
  cancelled: "closed",
};

// An item can be reviewed as soon as the buyer confirms it arrived.
export function canReview(o: Order): boolean {
  return o.buyerConfirmedReceipt && !o.hasReview && o.status !== "cancelled";
}

export function matchesFilter(o: Order, f: OrderFilter): boolean {
  switch (f) {
    case "all":
      return true;
    case "placed":
      return o.status === "pending";
    case "toReceive":
      return o.status === "to_meet_up";
    case "toReview":
      return canReview(o);
    case "completed":
      return o.status === "completed";
    case "cancelled":
      return o.status === "cancelled";
  }
}

const FILTER_LABELS: Record<Role, { id: OrderFilter; label: string }[]> = {
  buyer: [
    { id: "all", label: "All" },
    { id: "placed", label: "Placed" },
    { id: "toReceive", label: "To receive" },
    { id: "toReview", label: "To review" },
    { id: "completed", label: "Completed" },
    { id: "cancelled", label: "Cancelled" },
  ],
  seller: [
    { id: "all", label: "All" },
    { id: "placed", label: "To accept" },
    { id: "toReceive", label: "To hand over" },
    { id: "completed", label: "Completed" },
    { id: "cancelled", label: "Cancelled" },
  ],
};

function OrderCard({
  order,
  role,
  busy,
  onAction,
}: {
  order: Order;
  role: Role;
  busy: boolean;
  onAction: (id: number, action: OrderAction) => void;
}) {
  const hasChoice = order.variantName !== null && order.variantName !== "Standard";
  const navigate = useNavigate();
  const [chatBusy, setChatBusy] = useState(false);
  const message = async () => {
    setChatBusy(true);
    try {
      const { chatId } = await startChat({ orderId: order.id });
      navigate(`/messages/${chatId}`);
    } catch {
      setChatBusy(false);
    }
  };
  const cancel = () => {
    if (window.confirm("Cancel this order?")) onAction(order.id, "cancel");
  };

  return (
    <article className="order-card">
      <div className="order-card__img">
        {order.coverUrl && <img src={assetUrl(order.coverUrl)} alt={order.title} />}
      </div>
      <div className="order-card__body">
        <div className="order-card__head">
          <Link to={`/product/${order.productId}`} className="order-card__title">
            {order.title}
          </Link>
          <span className={`badge badge--${BADGE[order.status]}`}>{STATUS_LABEL[order.status]}</span>
        </div>
        {hasChoice && <p className="order-card__choice">Choice: {order.variantName}</p>}
        <p className="order-card__meta">
          {order.quantity} x {formatPrice(order.price)} ={" "}
          <strong>{formatPrice(order.price * order.quantity)}</strong>
        </p>
        {order.discountAmount > 0 && (
          <p className="order-card__meta">Voucher discount: -{formatPrice(order.discountAmount)}</p>
        )}
        {order.shippingFee > 0 && <p className="order-card__meta">Shipping fee: {formatPrice(order.shippingFee)}</p>}
        {(order.discountAmount > 0 || order.shippingFee > 0) && (
          <p className="order-card__meta">
            Total to pay:{" "}
            <strong>{formatPrice(order.price * order.quantity - order.discountAmount + order.shippingFee)}</strong>
          </p>
        )}
        <p className="order-card__meta">
          {role === "buyer" ? `Seller: ${order.storeName}` : `Buyer: ${order.buyerName}`} |{" "}
          {order.fulfillment === "delivery" ? "Delivery" : "Meet-up"} |{" "}
          {new Date(order.createdAt).toLocaleDateString()}
        </p>
        {order.note && <p className="order-card__meta">Note: {order.note}</p>}

        <div className="order-card__actions">
          {role === "seller" && order.status === "pending" && (
            <button
              type="button"
              className="btn-small btn-small--solid"
              disabled={busy}
              onClick={() => onAction(order.id, "accept")}
            >
              Accept
            </button>
          )}
          {role === "seller" && order.status === "to_meet_up" && !order.sellerConfirmedPayment && (
            <button
              type="button"
              className="btn-small btn-small--solid"
              disabled={busy}
              onClick={() => onAction(order.id, "confirm_payment")}
            >
              Confirm payment received
            </button>
          )}
          {role === "buyer" && order.status === "to_meet_up" && !order.buyerConfirmedReceipt && (
            <button
              type="button"
              className="btn-small btn-small--solid"
              disabled={busy}
              onClick={() => onAction(order.id, "confirm_receipt")}
            >
              Confirm I received it
            </button>
          )}
          {(order.status === "pending" || order.status === "to_meet_up") && (
            <button type="button" className="btn-small btn-small--outline" disabled={busy} onClick={cancel}>
              {role === "seller" && order.status === "pending" ? "Decline" : "Cancel order"}
            </button>
          )}
          {role === "buyer" && canReview(order) && (
            <Link to={`/product/${order.productId}#reviews`} className="btn-small btn-small--solid">
              Rate and review
            </Link>
          )}
          <button type="button" className="btn-small btn-small--outline" disabled={chatBusy} onClick={() => void message()}>
            {role === "buyer" ? "Message seller" : "Message buyer"}
          </button>
          {role === "buyer" && order.hasReview && <span className="order-card__done">You reviewed this</span>}
        </div>

        {order.status === "to_meet_up" && (
          <p className="order-card__hint">
            {order.sellerConfirmedPayment
              ? "Payment confirmed by the seller."
              : "Waiting for the seller to confirm payment."}{" "}
            {order.buyerConfirmedReceipt
              ? "Receipt confirmed by the buyer."
              : "Waiting for the buyer to confirm receipt."}
          </p>
        )}
      </div>
    </article>
  );
}

interface OrdersPanelProps {
  // Fix the role (the seller dashboard shows sales only). Leave empty to show both tabs.
  role?: Role;
  initialFilter?: OrderFilter;
  onChanged?: () => void;
}

export default function OrdersPanel({ role: fixedRole, initialFilter = "all", onChanged }: OrdersPanelProps) {
  const [tab, setTab] = useState<Role>(fixedRole ?? "buyer");
  const role = fixedRole ?? tab;
  const [filter, setFilter] = useState<OrderFilter>(initialFilter);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setOrders(await listOrders(role));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your orders.");
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleAction = async (id: number, action: OrderAction) => {
    setBusyId(id);
    setError("");
    try {
      await orderAction(id, action);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const filters = FILTER_LABELS[role];
  const counts = useMemo(() => {
    const map = new Map<OrderFilter, number>();
    for (const f of filters) map.set(f.id, orders.filter((o) => matchesFilter(o, f.id)).length);
    return map;
  }, [orders, filters]);
  const shown = orders.filter((o) => matchesFilter(o, filter));

  return (
    <div className="panel-block panel-block--wide">
      <h2 className="panel-title">{fixedRole === "seller" ? "Orders to handle" : "My orders"}</h2>
      <p className="panel-subtitle">Payment is cash on meet-up or delivery.</p>

      {!fixedRole && (
        <div className="chips" role="group" aria-label="Order type">
          <button
            type="button"
            className={`chip${tab === "buyer" ? " chip--active" : ""}`}
            aria-pressed={tab === "buyer"}
            onClick={() => {
              setTab("buyer");
              setFilter("all");
            }}
          >
            My purchases
          </button>
          <button
            type="button"
            className={`chip${tab === "seller" ? " chip--active" : ""}`}
            aria-pressed={tab === "seller"}
            onClick={() => {
              setTab("seller");
              setFilter("all");
            }}
          >
            My sales
          </button>
        </div>
      )}

      <div className="chips chips--small" role="group" aria-label="Filter orders">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip${f.id === filter ? " chip--active" : ""}`}
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
            {(counts.get(f.id) ?? 0) > 0 && <span className="chip__count">{counts.get(f.id)}</span>}
          </button>
        ))}
      </div>

      {error && <p className="app-error">{error}</p>}

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : shown.length === 0 ? (
        <section className="empty-state">
          <h2>{orders.length === 0 ? (role === "buyer" ? "No purchases yet" : "No sales yet") : "Nothing here"}</h2>
          <p>
            {orders.length === 0
              ? role === "buyer"
                ? "Orders you place will show up here."
                : "Orders from buyers will show up here."
              : "No orders match this filter."}
          </p>
        </section>
      ) : (
        <div className="order-list">
          {shown.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              role={role}
              busy={busyId === o.id}
              onAction={(id, action) => void handleAction(id, action)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
