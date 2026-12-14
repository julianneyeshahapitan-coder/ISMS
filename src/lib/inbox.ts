import { ApiError, assetUrl, request } from "./api";

/* ---------- Notifications ---------- */

export type NotificationCategory =
  | "order"
  | "review"
  | "watchlist"
  | "announcement"
  | "message"
  | "support"
  | "voucher"
  | "store";

export interface AppNotification {
  id: number;
  category: NotificationCategory;
  title: string;
  body: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationList {
  unread: number;
  items: AppNotification[];
}

export interface InboxCounts {
  notifications: number;
  messages: number;
}

const done = () => undefined;

export function getNotifications(): Promise<NotificationList> {
  return request<NotificationList>("GET", "/api/notifications");
}

export function getInboxCounts(): Promise<InboxCounts> {
  return request<InboxCounts>("GET", "/api/notifications/counts");
}

export function markNotificationRead(id: number): Promise<void> {
  return request<{ ok: boolean }>("PUT", `/api/notifications/${id}/read`).then(done);
}

export function markAllNotificationsRead(): Promise<void> {
  return request<{ ok: boolean }>("PUT", "/api/notifications/read-all").then(done);
}

export function deleteNotification(id: number): Promise<void> {
  return request<{ ok: boolean }>("DELETE", `/api/notifications/${id}`).then(done);
}

/* ---------- Messages ---------- */

export interface ChatSummary {
  id: number;
  otherName: string;
  isSeller: boolean;
  lastMessage: string;
  lastFromMe: boolean;
  lastAt: string | null;
  unread: number;
}

export interface ChatItemCard {
  id: number;
  title: string;
  price: number;
  coverUrl: string | null;
}

export interface ChatMessage {
  id: number;
  mine: boolean;
  body: string;
  imageUrl: string | null;
  product: ChatItemCard | null;
  createdAt: string;
}

export interface ChatThreadData {
  chat: { id: number; otherName: string; isSeller: boolean };
  otherReadUpTo: number;
  messages: ChatMessage[];
}

export function listChats(): Promise<ChatSummary[]> {
  return request<ChatSummary[]>("GET", "/api/chats");
}

// Opens the conversation with a seller (from an item) or with the other side of an order.
export function startChat(target: { productId: number } | { orderId: number }): Promise<{ chatId: number; productId: number | null }> {
  return request<{ chatId: number; productId: number | null }>("POST", "/api/chats/start", target);
}

export function getThread(chatId: number, after = 0): Promise<ChatThreadData> {
  return request<ChatThreadData>("GET", `/api/chats/${chatId}/messages${after > 0 ? `?after=${after}` : ""}`);
}

// Sends text, a photo, an item card, or any mix. Photos need FormData instead of JSON.
export async function sendChatMessage(
  chatId: number,
  input: { body: string; image?: File | null; productId?: number | null }
): Promise<ChatMessage> {
  const form = new FormData();
  form.set("body", input.body);
  if (input.image) form.set("image", input.image);
  if (input.productId) form.set("productId", String(input.productId));

  let res: Response;
  try {
    res = await fetch(assetUrl(`/api/chats/${chatId}/messages`), {
      method: "POST",
      credentials: "include",
      body: form,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Make sure it is running.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { message?: ChatMessage | string };
  if (!res.ok) {
    throw new ApiError(typeof data.message === "string" ? data.message : "Could not send your message.", res.status);
  }
  if (!data.message || typeof data.message === "string") {
    throw new ApiError("Could not send your message.", res.status);
  }
  return data.message;
}

/* ---------- Small helpers ---------- */

export function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Tells the bottom bar to refresh its badges right away (after reading something).
export const INBOX_EVENT = "isms:inbox-changed";
export function announceInboxChange(): void {
  window.dispatchEvent(new Event(INBOX_EVENT));
}
