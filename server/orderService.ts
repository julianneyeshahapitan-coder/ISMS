import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { nameOf, notify } from "./notify.js";

export type Fulfillment = "meetup" | "delivery";

export class OrderError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface VariantInfo extends RowDataPacket {
  title: string;
  variant_name: string;
  stock: number;
  is_active: number;
  product_id: number;
  price: string | number;
  product_status: string;
  store_status: string;
  seller_id: number;
  offers_delivery: number;
}

export const SHIPPING_FEE = 20;

export interface VoucherPick {
  discountVoucherId: number | null;
  shippingVoucherId: number | null;
}

export interface CheckoutExtras {
  shippingFee: number;
  discountAmount: number;
  discountVoucherId: number | null;
  shippingVoucherId: number | null;
}

interface VoucherCheckRow extends RowDataPacket {
  id: number;
  discount_type: "percent" | "fixed" | "free_shipping";
  discount_value: string | number;
  min_spend: string | number;
  usable: number;
  used_at: Date | null;
}

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

// Reads the voucher ids a buyer picked in a request body.
export function readVoucherPick(body: Record<string, unknown>): VoucherPick {
  const one = (v: unknown): number | null => {
    if (v === undefined || v === null || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new OrderError("Invalid voucher.");
    return n;
  };
  return { discountVoucherId: one(body.discountVoucherId), shippingVoucherId: one(body.shippingVoucherId) };
}

// Checks that the buyer owns the voucher and may use it now, then marks it as used.
async function takeVoucher(
  conn: PoolConnection,
  buyerId: number,
  voucherId: number,
  subtotal: number
): Promise<VoucherCheckRow> {
  const [rows] = await conn.execute<VoucherCheckRow[]>(
    "SELECT v.id, v.discount_type, v.discount_value, v.min_spend, " +
      "(v.is_active = 1 AND (v.expires_at IS NULL OR v.expires_at >= CURDATE())) AS usable, uv.used_at " +
      "FROM user_vouchers uv JOIN vouchers v ON v.id = uv.voucher_id " +
      "WHERE uv.user_id = ? AND uv.voucher_id = ? FOR UPDATE",
    [buyerId, voucherId]
  );
  const v = rows[0];
  if (!v) throw new OrderError("You do not have that voucher.", 404);
  if (v.used_at) throw new OrderError("That voucher was already used.");
  if (!Number(v.usable)) throw new OrderError("That voucher has expired or is no longer active.");
  if (subtotal < Number(v.min_spend)) {
    throw new OrderError("Spend at least PHP " + Number(v.min_spend) + " to use that voucher.");
  }
  const [mark] = await conn.execute<ResultSetHeader>(
    "UPDATE user_vouchers SET used_at = NOW() WHERE user_id = ? AND voucher_id = ? AND used_at IS NULL",
    [buyerId, voucherId]
  );
  if (mark.affectedRows === 0) throw new OrderError("That voucher was already used.");
  return v;
}

// Works out the shipping fee and discount for one store checkout. Call it once, inside the transaction.
export async function priceCheckout(
  conn: PoolConnection,
  buyerId: number,
  subtotal: number,
  fulfillment: Fulfillment,
  picks: VoucherPick
): Promise<CheckoutExtras> {
  let shippingFee = fulfillment === "delivery" ? SHIPPING_FEE : 0;
  let discountAmount = 0;
  let discountVoucherId: number | null = null;
  let shippingVoucherId: number | null = null;

  if (picks.discountVoucherId !== null) {
    const v = await takeVoucher(conn, buyerId, picks.discountVoucherId, subtotal);
    if (v.discount_type === "free_shipping") throw new OrderError("Use that voucher as a free shipping voucher.");
    const value = Number(v.discount_value);
    const raw = v.discount_type === "percent" ? money((subtotal * value) / 100) : value;
    discountAmount = Math.min(money(raw), subtotal);
    discountVoucherId = v.id;
  }
  if (picks.shippingVoucherId !== null) {
    if (fulfillment !== "delivery") throw new OrderError("Free shipping vouchers only work with delivery.");
    const v = await takeVoucher(conn, buyerId, picks.shippingVoucherId, subtotal);
    if (v.discount_type !== "free_shipping") throw new OrderError("That is not a free shipping voucher.");
    shippingFee = 0;
    shippingVoucherId = v.id;
  }
  return { shippingFee, discountAmount, discountVoucherId, shippingVoucherId };
}

export interface NewOrder {
  buyerId: number;
  variantId: number;
  quantity: number;
  fulfillment: Fulfillment;
  note: string;
  // Set on the first order of a store checkout only. It adds the shipping fee and any vouchers.
  checkout?: { subtotal?: number; vouchers: VoucherPick };
}

// Must be called inside a transaction. Reserves the stock and records a "pending" order.
export async function createOrder(conn: PoolConnection, input: NewOrder): Promise<number> {
  const [rows] = await conn.execute<VariantInfo[]>(
    `SELECT v.stock, v.is_active, p.title, v.name AS variant_name, p.id AS product_id, p.price, p.status AS product_status,
            s.status AS store_status, s.user_id AS seller_id, s.offers_delivery
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       JOIN stores s ON s.id = p.store_id
      WHERE v.id = ?`,
    [input.variantId]
  );
  const info = rows[0];
  if (!info || !info.is_active || info.product_status !== "active" || info.store_status !== "active") {
    throw new OrderError("This item is not available.", 404);
  }
  if (info.seller_id === input.buyerId) {
    throw new OrderError("You cannot order your own item.", 403);
  }
  if (input.fulfillment === "delivery" && !info.offers_delivery) {
    throw new OrderError("This seller does not offer delivery.");
  }
  if (info.stock <= 0) {
    throw new OrderError("Sold out.");
  }

  // The stock check and the subtraction happen in one statement, so two buyers cannot take the last item.
  const [dec] = await conn.execute<ResultSetHeader>(
    "UPDATE product_variants SET stock = stock - ? WHERE id = ? AND stock >= ?",
    [input.quantity, input.variantId, input.quantity]
  );
  if (dec.affectedRows === 0) {
    throw new OrderError(`Only ${info.stock} left. Please lower the quantity.`);
  }

  const [ins] = await conn.execute<ResultSetHeader>(
    `INSERT INTO orders
       (product_id, variant_id, quantity, buyer_id, seller_id, price, payment_method, fulfillment, note)
     VALUES (?, ?, ?, ?, ?, ?, 'cash', ?, ?)`,
    [
      info.product_id,
      input.variantId,
      input.quantity,
      input.buyerId,
      info.seller_id,
      info.price,
      input.fulfillment,
      input.note || null,
    ]
  );
  if (input.checkout) {
    const extras = await priceCheckout(
      conn,
      input.buyerId,
      input.checkout.subtotal ?? Number(info.price) * input.quantity,
      input.fulfillment,
      input.checkout.vouchers
    );
    await conn.execute<ResultSetHeader>(
      "UPDATE orders SET shipping_fee = ?, discount_amount = ?, discount_voucher_id = ?, shipping_voucher_id = ? WHERE id = ?",
      [extras.shippingFee, extras.discountAmount, extras.discountVoucherId, extras.shippingVoucherId, ins.insertId]
    );
  }
  const buyer = await nameOf(conn, input.buyerId);
  const choice = info.variant_name && info.variant_name !== "Standard" ? ` (${info.variant_name})` : "";
  await notify(
    conn,
    info.seller_id,
    "order",
    "New order",
    `${buyer} ordered ${input.quantity} x ${info.title}${choice}. Accept or decline it in your orders.`,
    "/account?view=store&tab=orders"
  );
  return ins.insertId;
}