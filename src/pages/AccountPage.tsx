import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import AppHeader from "../components/AppHeader";
import ProfilePanel from "../components/account/ProfilePanel";
import SupportPanel from "../components/account/SupportPanel";
import RatingPanel from "../components/account/RatingPanel";
import VouchersPanel from "../components/account/VouchersPanel";
import HelpCenterPanel from "../components/account/HelpCenterPanel";
import ChatPanel from "../components/account/ChatPanel";
import SellerDashboard from "../components/account/SellerDashboard";
import OrdersPanel, { canReview } from "../components/account/OrdersPanel";
import type { OrderFilter } from "../components/account/OrdersPanel";
import { useAuth } from "../auth/useAuth";
import { useNavigate, useSearchParams } from "react-router-dom";
import { assetUrl, getMyStore, getProfile, listMyVouchers } from "../lib/api";
import type { Store } from "../lib/api";
import { getSellerSummary, listOrders } from "../lib/shop";
import type { Order } from "../lib/shop";
import "../styles/account.css";
import "../styles/hub.css";

type View = "hub" | "profile" | "orders" | "vouchers" | "store" | "support" | "rating" | "help" | "chat";

const TITLES: Record<Exclude<View, "hub">, string> = {
  profile: "Profile",
  orders: "My orders",
  vouchers: "Vouchers",
  store: "Seller dashboard",
  support: "Message an admin",
  help: "Help Center",
  chat: "Customer service",
  rating: "Rate ISMS",
};

const ICONS = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  box: (
    <>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  truck: (
    <>
      <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12l3 3 5-6" />
    </>
  ),
  ticket: (
    <>
      <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" />
      <path d="M14 7v10" strokeDasharray="2 2" />
    </>
  ),
  store: (
    <>
      <path d="M4 9l1-5h14l1 5" />
      <path d="M5 9v11h14V9" />
      <path d="M4 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 4 0" />
    </>
  ),
  headset: (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="14" width="4" height="6" rx="1" />
      <rect x="17" y="14" width="4" height="6" rx="1" />
    </>
  ),
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  back: <path d="M15 6l-6 6 6 6" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7" />
      <path d="M12 17h.01" />
    </>
  ),
  bot: (
    <>
      <rect x="4" y="8" width="16" height="11" rx="3" />
      <path d="M12 8V4M9 13h.01M15 13h.01M9 16h6" />
    </>
  ),
};

type IconName = keyof typeof ICONS;

function Icon({ name, size = 26 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

function Row({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="hub-row" onClick={onClick}>
      <span className="hub-row__icon">
        <Icon name={icon} size={22} />
      </span>
      <span className="hub-row__label">{label}</span>
      {hint && <span className="hub-row__hint">{hint}</span>}
      <span className="hub-row__chev">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}

function Card({ title, action, wide, children }: { title: string; action?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`hub-card${wide ? " hub-card--wide" : ""}`}>
      <div className="hub-card__head">
        <h2 className="hub-card__title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const ORDER_STATUSES: { label: string; icon: IconName; filter: OrderFilter }[] = [
  { label: "Placed", icon: "clock", filter: "placed" },
  { label: "To Receive", icon: "truck", filter: "toReceive" },
  { label: "To Review", icon: "star", filter: "toReview" },
  { label: "Completed", icon: "check", filter: "completed" },
];

function countFor(orders: Order[], filter: OrderFilter): number {
  switch (filter) {
    case "placed":
      return orders.filter((o) => o.status === "pending").length;
    case "toReceive":
      return orders.filter((o) => o.status === "to_meet_up").length;
    case "toReview":
      return orders.filter(canReview).length;
    case "completed":
      return orders.filter((o) => o.status === "completed").length;
    default:
      return orders.length;
  }
}

export default function AccountPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [view, setView] = useState<View>(() => {
    const wanted = searchParams.get("view");
    return wanted !== null && wanted in TITLES ? (wanted as View) : "hub";
  });
  const [voucherCount, setVoucherCount] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [ordersFilter, setOrdersFilter] = useState<OrderFilter>("all");
  const [store, setStore] = useState<Store | null>(null);
  const [toAccept, setToAccept] = useState(0);

  const openOrders = (filter: OrderFilter) => {
    setOrdersFilter(filter);
    setView("orders");
  };

  useEffect(() => {
    document.title = "My account | ISMS";
  }, []);

  useEffect(() => {
    if (view !== "hub") return;
    let cancelled = false;
    listMyVouchers()
      .then((list) => {
        if (!cancelled) setVoucherCount(list.filter((v) => v.status === "available").length);
      })
      .catch(() => {
        if (!cancelled) setVoucherCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [view]);

  // Order counts for the buyer tiles, and the seller shortcut.
  useEffect(() => {
    if (view !== "hub") return;
    let cancelled = false;
    listOrders("buyer")
      .then((list) => {
        if (!cancelled) setMyOrders(list);
      })
      .catch(() => {
        if (!cancelled) setMyOrders([]);
      });
    getMyStore()
      .then((s) => {
        if (cancelled) return;
        setStore(s);
        if (s?.status === "active") {
          getSellerSummary()
            .then((sum) => {
              if (!cancelled) setToAccept(sum.toAccept);
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (!cancelled) setStore(null);
      });
    return () => {
      cancelled = true;
    };
  }, [view]);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  useEffect(() => {
    if (view !== "hub") return;
    let cancelled = false;
    getProfile()
      .then((p) => {
        if (!cancelled) setAvatarUrl(p.avatarUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [view]);

  const name = user?.fullName ?? "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  if (view !== "hub") {
    return (
      <>
        <AppHeader />
        <main className="app-main hub">
          <div className="hub-subhead">
            <button type="button" className="hub-back" aria-label="Back to my account" onClick={() => setView("hub")}>
              <Icon name="back" size={22} />
            </button>
            <h1 className="hub-subtitle">{TITLES[view]}</h1>
          </div>

          <section className="account-panel">
            {view === "profile" && <ProfilePanel />}
            {view === "support" && <SupportPanel />}
            {view === "help" && <HelpCenterPanel />}
            {view === "chat" && <ChatPanel onContactAdmin={() => setView("support")} />}
            {view === "rating" && <RatingPanel />}
            {view === "vouchers" && <VouchersPanel />}
            {view === "orders" && <OrdersPanel key={ordersFilter} initialFilter={ordersFilter} />}
            {view === "store" && <SellerDashboard />}
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <AppHeader />
      <main className="app-main hub">
        <button type="button" className="hub-banner" onClick={() => navigate("/settings")}>
          <span className="hub-avatar" aria-hidden="true">
            {avatarUrl ? (
              <img
                src={assetUrl(avatarUrl)}
                alt=""
                style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
              />
            ) : (
              initial
            )}
          </span>
          <span className="hub-banner__text">
            <strong>{name}</strong>
            <span>{user?.email}</span>
          </span>
          <span className="hub-banner__edit">
            <Icon name="user" size={18} /> Profile
          </span>
        </button>

        <Card
          title="My Orders"
          wide
          action={
            <button type="button" className="hub-link" onClick={() => openOrders("all")}>
              View order history
            </button>
          }
        >
          <div className="hub-status-row">
            {ORDER_STATUSES.map((s) => (
              <button key={s.label} type="button" className="hub-status" onClick={() => openOrders(s.filter)}>
                <span className="hub-status__icon">
                  <Icon name={s.icon} />
                  {countFor(myOrders, s.filter) > 0 && (
                    <span className="hub-status__badge">{countFor(myOrders, s.filter)}</span>
                  )}
                </span>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card title="Vouchers">
          <Row
            icon="ticket"
            label="My Vouchers"
            hint={voucherCount === null ? undefined : `${voucherCount} available`}
            onClick={() => setView("vouchers")}
          />
        </Card>

        <Card title="More Activities">
          <Row
            icon="store"
            label={store?.status === "active" ? "Seller Dashboard" : "Start Selling"}
            hint={
              store === null
                ? "Open your store"
                : store.status === "active"
                  ? toAccept > 0
                    ? `${toAccept} to accept`
                    : "Manage your shop"
                  : store.status === "pending"
                    ? "Under review"
                    : store.status === "rejected"
                      ? "Needs changes"
                      : "Suspended"
            }
            onClick={() => setView("store")}
          />
        </Card>

        <Card title="Support">
          <Row icon="help" label="Help Center" hint="FAQs" onClick={() => setView("help")} />
          <Row icon="bot" label="Customer Service" hint="Chat" onClick={() => setView("chat")} />
          <Row icon="headset" label="Message an admin" onClick={() => setView("support")} />
          <Row icon="star" label="Rate ISMS" onClick={() => setView("rating")} />
        </Card>
      </main>
    </>
  );
}