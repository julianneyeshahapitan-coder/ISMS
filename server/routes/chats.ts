import { Router } from "express";
import type { Request, Response } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db.js";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { publicName } from "../notify.js";
import { UPLOAD_DIR, detectImage } from "./products.js";

const MAX_BODY = 1000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 5, fieldSize: 20_000 },
});

const router = Router();
router.use(requireAuth);

interface ChatRow extends RowDataPacket {
  id: number;
  user_one_id: number;
  user_two_id: number;
  one_last_read_id: string | number;
  two_last_read_id: string | number;
  last_message_id: string | number | null;
}

interface ListRow extends RowDataPacket {
  id: number;
  last_message_at: Date | null;
  other_id: number;
  other_name: string;
  store_name: string | null;
  store_status: string | null;
  last_body: string | null;
  last_image: string | null;
  last_sender: number | null;
  unread: string | number;
}

interface MessageRow extends RowDataPacket {
  id: string | number;
  sender_id: number;
  body: string | null;
  image_url: string | null;
  product_id: number | null;
  product_title: string | null;
  product_price: string | number | null;
  product_cover: string | null;
  created_at: Date;
}

interface PersonRow extends RowDataPacket {
  id: number;
  full_name: string;
  store_name: string | null;
  store_status: string | null;
  status: string;
}

interface IdRow extends RowDataPacket {
  id: number;
}

interface OwnerRow extends RowDataPacket {
  owner_id: number;
  status: string;
  store_status: string;
}

interface OrderPartyRow extends RowDataPacket {
  buyer_id: number;
  seller_id: number;
  product_id: number;
}

function bad(res: Response, message: string, status = 400): void {
  res.status(status).json({ message });
}

function pair(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

async function loadChat(chatId: number, userId: number): Promise<ChatRow | null> {
  const [rows] = await pool.execute<ChatRow[]>(
    `SELECT id, user_one_id, user_two_id, one_last_read_id, two_last_read_id, last_message_id
       FROM chats
      WHERE id = ? AND (user_one_id = ? OR user_two_id = ?)`,
    [chatId, userId, userId]
  );
  return rows[0] ?? null;
}

async function personInfo(userId: number): Promise<{ name: string; isSeller: boolean } | null> {
  const [rows] = await pool.execute<PersonRow[]>(
    `SELECT u.id, u.full_name, u.status, s.name AS store_name, s.status AS store_status
       FROM users u LEFT JOIN stores s ON s.user_id = u.id
      WHERE u.id = ?`,
    [userId]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    name: publicName(r.full_name, r.store_name, r.store_status),
    isSeller: r.store_status === "active",
  };
}

// Simple limit so nobody can flood a conversation (kept in memory).
const sent = new Map<number, number[]>();
function allowSend(userId: number): boolean {
  const now = Date.now();
  const list = (sent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 40) {
    sent.set(userId, list);
    return false;
  }
  list.push(now);
  sent.set(userId, list);
  return true;
}

/* ---------- The list of conversations ---------- */

router.get("/", async (_req, res) => {
  const user = res.locals.user as SessionUser;
  try {
    const [rows] = await pool.execute<ListRow[]>(
      `SELECT c.id, c.last_message_at,
              o.id AS other_id, o.full_name AS other_name,
              s.name AS store_name, s.status AS store_status,
              lm.body AS last_body, lm.image_url AS last_image, lm.sender_id AS last_sender,
              (SELECT COUNT(*) FROM chat_messages m
                WHERE m.chat_id = c.id AND m.sender_id <> ?
                  AND m.id > IF(c.user_one_id = ?, c.one_last_read_id, c.two_last_read_id)) AS unread
         FROM chats c
         JOIN users o ON o.id = IF(c.user_one_id = ?, c.user_two_id, c.user_one_id)
         LEFT JOIN stores s ON s.user_id = o.id
         LEFT JOIN chat_messages lm ON lm.id = c.last_message_id
        WHERE (c.user_one_id = ? OR c.user_two_id = ?) AND c.last_message_id IS NOT NULL
        ORDER BY c.last_message_at DESC
        LIMIT 100`,
      [user.id, user.id, user.id, user.id, user.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        otherName: publicName(r.other_name, r.store_name, r.store_status),
        isSeller: r.store_status === "active",
        lastMessage: r.last_body ?? (r.last_image ? "Photo" : ""),
        lastFromMe: r.last_sender === user.id,
        lastAt: r.last_message_at,
        unread: Number(r.unread),
      }))
    );
  } catch (err) {
    console.error(err);
    bad(res, "Could not load your messages.", 500);
  }
});

/* ---------- Start (or reopen) a conversation ---------- */

router.post("/start", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const productId = Number(body.productId);
  const orderId = Number(body.orderId);

  try {
    let otherId = 0;
    let aboutProduct: number | null = null;

    if (Number.isInteger(productId) && productId > 0) {
      const [rows] = await pool.execute<OwnerRow[]>(
        `SELECT s.user_id AS owner_id, p.status, s.status AS store_status
           FROM products p JOIN stores s ON s.id = p.store_id WHERE p.id = ?`,
        [productId]
      );
      const r = rows[0];
      if (!r || r.status === "removed" || r.store_status !== "active") {
        bad(res, "This seller is not available.", 404);
        return;
      }
      otherId = r.owner_id;
      aboutProduct = productId;
    } else if (Number.isInteger(orderId) && orderId > 0) {
      const [rows] = await pool.execute<OrderPartyRow[]>(
        "SELECT buyer_id, seller_id, product_id FROM orders WHERE id = ?",
        [orderId]
      );
      const r = rows[0];
      if (!r || (r.buyer_id !== user.id && r.seller_id !== user.id)) {
        bad(res, "Order not found.", 404);
        return;
      }
      otherId = r.buyer_id === user.id ? r.seller_id : r.buyer_id;
      aboutProduct = r.product_id;
    } else {
      bad(res, "Choose who to message.");
      return;
    }

    if (otherId === user.id) {
      bad(res, "You cannot message yourself.");
      return;
    }
    const [activeCheck] = await pool.execute<IdRow[]>(
      "SELECT id FROM users WHERE id = ? AND status = 'active'",
      [otherId]
    );
    if (!activeCheck[0]) {
      bad(res, "This person is not available.", 404);
      return;
    }

    const [one, two] = pair(user.id, otherId);
    await pool.execute<ResultSetHeader>(
      "INSERT IGNORE INTO chats (user_one_id, user_two_id) VALUES (?, ?)",
      [one, two]
    );
    const [found] = await pool.execute<IdRow[]>(
      "SELECT id FROM chats WHERE user_one_id = ? AND user_two_id = ?",
      [one, two]
    );
    res.json({ chatId: found[0]?.id ?? null, productId: aboutProduct });
  } catch (err) {
    console.error(err);
    bad(res, "Could not open the conversation.", 500);
  }
});

/* ---------- Reading a conversation ---------- */

const MESSAGE_SELECT = `
  SELECT m.id, m.sender_id, m.body, m.image_url, m.product_id, m.created_at,
         p.title AS product_title, p.price AS product_price,
         (SELECT pp.url FROM product_photos pp
           WHERE pp.product_id = p.id ORDER BY pp.sort_order, pp.id LIMIT 1) AS product_cover
    FROM chat_messages m
    LEFT JOIN products p ON p.id = m.product_id`;

function toMessage(r: MessageRow, userId: number) {
  return {
    id: Number(r.id),
    mine: r.sender_id === userId,
    body: r.body ?? "",
    imageUrl: r.image_url,
    product:
      r.product_id !== null && r.product_title !== null
        ? { id: r.product_id, title: r.product_title, price: Number(r.product_price ?? 0), coverUrl: r.product_cover }
        : null,
    createdAt: r.created_at,
  };
}

router.get("/:id/messages", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const chatId = Number(req.params.id);
  const after = Number(req.query.after ?? 0);
  if (!Number.isInteger(chatId) || !Number.isInteger(after) || after < 0) {
    bad(res, "Invalid request.");
    return;
  }
  try {
    const chat = await loadChat(chatId, user.id);
    if (!chat) {
      bad(res, "Conversation not found.", 404);
      return;
    }
    const iAmOne = chat.user_one_id === user.id;
    const otherId = iAmOne ? chat.user_two_id : chat.user_one_id;

    let rows: MessageRow[];
    if (after > 0) {
      [rows] = await pool.execute<MessageRow[]>(
        `${MESSAGE_SELECT} WHERE m.chat_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 200`,
        [chatId, after]
      );
    } else {
      [rows] = await pool.execute<MessageRow[]>(
        `${MESSAGE_SELECT} WHERE m.chat_id = ? ORDER BY m.id DESC LIMIT 100`,
        [chatId]
      );
      rows.reverse();
    }

    // Opening the conversation marks everything as read.
    const latest = chat.last_message_id === null ? 0 : Number(chat.last_message_id);
    if (latest > 0) {
      await pool.execute<ResultSetHeader>(
        iAmOne
          ? "UPDATE chats SET one_last_read_id = GREATEST(one_last_read_id, ?) WHERE id = ?"
          : "UPDATE chats SET two_last_read_id = GREATEST(two_last_read_id, ?) WHERE id = ?",
        [latest, chatId]
      );
    }

    const person = await personInfo(otherId);
    res.json({
      chat: { id: chatId, otherName: person?.name ?? "Student", isSeller: person?.isSeller ?? false },
      otherReadUpTo: Number(iAmOne ? chat.two_last_read_id : chat.one_last_read_id),
      messages: rows.map((r) => toMessage(r, user.id)),
    });
  } catch (err) {
    console.error(err);
    bad(res, "Could not load this conversation.", 500);
  }
});

/* ---------- Sending a message (text, a photo, or both) ---------- */

async function handleSend(req: Request, res: Response): Promise<void> {
  const user = res.locals.user as SessionUser;
  const chatId = Number(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = typeof body.body === "string" ? body.body.trim() : "";
  const productId = body.productId === undefined || body.productId === "" ? null : Number(body.productId);
  const file = (req.file as Express.Multer.File | undefined) ?? undefined;

  if (!Number.isInteger(chatId)) {
    bad(res, "Invalid conversation.");
    return;
  }
  if (!text && !file) {
    bad(res, "Type a message or add a photo.");
    return;
  }
  if (text.length > MAX_BODY) {
    bad(res, `A message can have up to ${MAX_BODY} characters.`);
    return;
  }
  if (productId !== null && (!Number.isInteger(productId) || productId < 1)) {
    bad(res, "Invalid item.");
    return;
  }
  let ext: "jpg" | "png" | "webp" | null = null;
  if (file) {
    ext = detectImage(file.buffer);
    if (!ext) {
      bad(res, "Only JPG, PNG, or WebP photos are allowed.");
      return;
    }
  }
  if (!allowSend(user.id)) {
    bad(res, "You are sending messages too fast. Please wait a moment.", 429);
    return;
  }

  let written: string | null = null;
  const conn = await pool.getConnection();
  try {
    const chat = await loadChat(chatId, user.id);
    if (!chat) {
      bad(res, "Conversation not found.", 404);
      return;
    }
    const otherId = chat.user_one_id === user.id ? chat.user_two_id : chat.user_one_id;
    const [other] = await conn.execute<IdRow[]>("SELECT id FROM users WHERE id = ? AND status = 'active'", [otherId]);
    if (!other[0]) {
      bad(res, "This person can no longer receive messages.", 403);
      return;
    }
    if (productId !== null) {
      const [p] = await conn.execute<IdRow[]>("SELECT id FROM products WHERE id = ? AND status <> 'removed'", [productId]);
      if (!p[0]) {
        bad(res, "That item is not available.", 404);
        return;
      }
    }

    let imageUrl: string | null = null;
    if (file && ext) {
      const name = `${randomUUID()}.${ext}`;
      await writeFile(path.join(UPLOAD_DIR, name), file.buffer);
      written = name;
      imageUrl = `/uploads/${name}`;
    }

    await conn.beginTransaction();
    const [ins] = await conn.execute<ResultSetHeader>(
      "INSERT INTO chat_messages (chat_id, sender_id, body, image_url, product_id) VALUES (?, ?, ?, ?, ?)",
      [chatId, user.id, text || null, imageUrl, productId]
    );
    // Your own message counts as read for you.
    await conn.execute<ResultSetHeader>(
      chat.user_one_id === user.id
        ? "UPDATE chats SET last_message_id = ?, last_message_at = NOW(), one_last_read_id = ? WHERE id = ?"
        : "UPDATE chats SET last_message_id = ?, last_message_at = NOW(), two_last_read_id = ? WHERE id = ?",
      [ins.insertId, ins.insertId, chatId]
    );
    await conn.commit();

    const [rows] = await pool.execute<MessageRow[]>(`${MESSAGE_SELECT} WHERE m.id = ?`, [ins.insertId]);
    const row = rows[0];
    res.status(201).json({ message: row ? toMessage(row, user.id) : null });
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    if (written) await unlink(path.join(UPLOAD_DIR, written)).catch(() => undefined);
    console.error(err);
    bad(res, "Could not send your message.", 500);
  } finally {
    conn.release();
  }
}

router.post("/:id/messages", (req, res) => {
  upload.single("image")(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        bad(res, "A photo must be 5 MB or smaller.");
      } else {
        bad(res, "Could not read the upload.");
      }
      return;
    }
    void handleSend(req, res);
  });
});

export default router;
