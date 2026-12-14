import { ApiError, assetUrl, request } from "./api";

export type Fulfillment = "meetup" | "delivery";
export type OrderStatus = "pending" | "to_meet_up" | "completed" | "cancelled";
export type OrderAction = "accept" | "confirm_payment" | "confirm_receipt" | "cancel";

export interface CartItem {
  id: number;
  quantity: number;
  variantId: number;
  variantName: string;
  stock: number;
  productId: number;
  title: string;
  price: number;
  coverUrl: string | null;
  storeId: number;
  storeName: string;
  offersDelivery: boolean;
  available: boolean;
}

export interface Order {
  id: number;
  productId: number;
  title: string;
  variantName: string | null;
  quantity: number;
  price: number;
  status: OrderStatus;
  fulfillment: Fulfillment;
  note: string | null;
  sellerConfirmedPayment: boolean;
  shippingFee: number;
  discountAmount: number;
  buyerConfirmedReceipt: boolean;
  createdAt: string;
  coverUrl: string | null;
  storeName: string;
  buyerName: string;
  hasReview: boolean;
}

export interface ReviewItem {
  id: number;
  rating: number;
  comment: string;
  reviewer: string;
  createdAt: string;
  photos: string[];
  variantName: string | null;
}

export interface ReviewableOrder {
  orderId: number;
  quantity: number;
  variantName: string | null;
}

export interface ReviewData {
  count: number;
  average: number | null;
  distribution: Record<string, number>;
  reviews: ReviewItem[];
  reviewableOrders: ReviewableOrder[];
}

export interface PlaceOrderInput {
  variantId: number;
  quantity: number;
  fulfillment: Fulfillment;
  note: string;
  discountVoucherId?: number | null;
  shippingVoucherId?: number | null;
}

const done = () => undefined;

/* ---------- Cart ---------- */

export function getCart(): Promise<CartItem[]> {
  return request<CartItem[]>("GET", "/api/cart");
}

export function addToCart(variantId: number, quantity: number): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/cart", { variantId, quantity }).then(done);
}

export function updateCartItem(id: number, quantity: number): Promise<void> {
  return request<{ ok: boolean }>("PUT", `/api/cart/${id}`, { quantity }).then(done);
}

export function removeCartItem(id: number): Promise<void> {
  return request<{ ok: boolean }>("DELETE", `/api/cart/${id}`).then(done);
}

export function checkoutCart(
  itemIds: number[],
  fulfillment: Fulfillment,
  note: string
): Promise<void> {
  return request<{ orderIds: number[] }>("POST", "/api/cart/checkout", {
    itemIds,
    fulfillment,
    note,
  }).then(done);
}

export function checkoutStore(input: {
  itemIds: number[];
  fulfillment: Fulfillment;
  note: string;
  discountVoucherId: number | null;
  shippingVoucherId: number | null;
}): Promise<void> {
  return request<{ orderIds: number[] }>("POST", "/api/cart/checkout", input).then(done);
}

/* ---------- Orders ---------- */

export function placeOrder(input: PlaceOrderInput): Promise<void> {
  return request<{ id: number }>("POST", "/api/orders", input).then(done);
}

export function listOrders(role: "buyer" | "seller"): Promise<Order[]> {
  return request<Order[]>("GET", `/api/orders?role=${role}`);
}

export function orderAction(id: number, action: OrderAction): Promise<void> {
  return request<{ ok: boolean }>("PUT", `/api/orders/${id}/action`, { action }).then(done);
}

/* ---------- Reviews ---------- */

export function getReviews(productId: number): Promise<ReviewData> {
  return request<ReviewData>("GET", `/api/reviews/product/${productId}`);
}

// Sends photos, so this uses FormData instead of JSON.
export async function submitReview(form: FormData): Promise<void> {
  let res: Response;
  try {
    res = await fetch(assetUrl("/api/reviews"), {
      method: "POST",
      credentials: "include",
      body: form,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Make sure it is running.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; field?: string };
  if (!res.ok) {
    throw new ApiError(
      data.message ?? "Something went wrong. Please try again.",
      res.status,
      data.field
    );
  }
}

/* ---------- Seller dashboard ---------- */

export interface SellerSummary {
  activeListings: number;
  unitsInStock: number;
  toAccept: number;
  toHandOver: number;
  completedOrders: number;
  unitsSold: number;
  revenue: number;
  ratingAverage: number | null;
  ratingCount: number;
  lowStock: { productId: number; title: string; variantName: string; stock: number }[];
}

export function getSellerSummary(): Promise<SellerSummary> {
  return request<SellerSummary>("GET", "/api/seller/summary");
}
