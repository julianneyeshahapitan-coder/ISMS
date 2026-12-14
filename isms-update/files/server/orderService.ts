import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

export type Fulfillment = "meetup" | "delivery";

export class OrderError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface VariantInfo extends RowDataPacket {
  stock: number;
  is_active: number;
  product_id: number;
  price: string | number;
  product_status: string;
  store_status: string;
  seller_id: number;
  offers_delivery: number;
}

export interface NewOrder {
  buyerId: number;
  variantId: number;
  quantity: number;
  fulfillment: Fulfillment;
  note: string;
}

// Must be called inside a transaction. Reserves the stock and records a "pending" order.
export async function createOrder(conn: PoolConnection, input: NewOrder): Promise<number> {
  const [rows] = await conn.execute<VariantInfo[]>(
    `SELECT v.stock, v.is_active, p.id AS product_id, p.price, p.status AS product_status,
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
  return ins.insertId;
}