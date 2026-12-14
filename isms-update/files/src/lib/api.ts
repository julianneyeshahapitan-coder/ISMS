const API_URL = "http://localhost:3001";

export interface User {
  id: number;
  fullName: string;
  email: string;
  role: "student" | "admin";
}

export interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  school: string;
  studentId: string;
}

export interface PendingUser {
  id: number;
  fullName: string;
  email: string;
  school: string;
  studentId: string;
  createdAt: string;
}

export interface AdminStats {
  pending: number;
  active: number;
  rejected: number;
  suspended: number;
}

export interface Profile {
  id: number;
  fullName: string;
  email: string;
  school: string;
  studentId: string;
  role: "student" | "admin";
  createdAt: string;
}

export interface ProfileInput {
  fullName: string;
  school: string;
  studentId: string;
}

export interface MyRating {
  rating: number;
  comment: string;
  updatedAt: string;
}

export type TicketStatus = "open" | "answered" | "closed";

export interface Ticket {
  id: number;
  subject: string;
  message: string;
  status: TicketStatus;
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface AdminTicket extends Ticket {
  userId: number;
  fullName: string;
  email: string;
}

export interface RatingSummary {
  count: number;
  average: number | null;
  distribution: Record<string, number>;
  recent: { rating: number; comment: string; fullName: string; updatedAt: string }[];
}

export class ApiError extends Error {
  status: number;
  field?: string;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      credentials: "include", // sends and receives the login cookie
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Make sure it is running.", 0);
  }

  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    field?: string;
  };
  if (!res.ok) {
    throw new ApiError(
      data.message ?? "Something went wrong. Please try again.",
      res.status,
      data.field
    );
  }
  return data as unknown as T;
}

export function registerUser(input: RegisterInput) {
  return request<{ status: "pending" }>("POST", "/api/auth/register", input);
}

export function loginUser(
  email: string,
  password: string,
  remember: boolean
): Promise<User> {
  return request<{ user: User }>("POST", "/api/auth/login", {
    email,
    password,
    remember,
  }).then((r) => r.user);
}

export function logoutUser(): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/auth/logout").then(
    () => undefined
  );
}

export function getMe(): Promise<User> {
  return request<{ user: User }>("GET", "/api/auth/me").then((r) => r.user);
}

/* ---------- Admin: registrations ---------- */

export function adminListPending(): Promise<PendingUser[]> {
  return request<PendingUser[]>("GET", "/api/admin/registrations");
}

export function adminStats(): Promise<AdminStats> {
  return request<AdminStats>("GET", "/api/admin/stats");
}

export function adminApprove(id: number): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/users/${id}/approve`).then(
    () => undefined
  );
}

export function adminReject(id: number, reason: string): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/users/${id}/reject`, {
    reason,
  }).then(() => undefined);
}

/* ---------- Admin: tickets and ratings ---------- */

export function adminListTickets(status: TicketStatus): Promise<AdminTicket[]> {
  return request<AdminTicket[]>("GET", `/api/admin/tickets?status=${status}`);
}

export function adminReplyTicket(id: number, reply: string): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/tickets/${id}/reply`, {
    reply,
  }).then(() => undefined);
}

export function adminCloseTicket(id: number): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/tickets/${id}/close`).then(
    () => undefined
  );
}

export function adminRatings(): Promise<RatingSummary> {
  return request<RatingSummary>("GET", "/api/admin/ratings");
}

/* ---------- Account (logged-in user) ---------- */

export function getProfile(): Promise<Profile> {
  return request<Profile>("GET", "/api/account/profile");
}

export function updateProfile(input: ProfileInput): Promise<Profile> {
  return request<Profile>("PUT", "/api/account/profile", input);
}

export function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  return request<{ ok: boolean }>("PUT", "/api/account/password", {
    currentPassword,
    newPassword,
  }).then(() => undefined);
}

export function getMyRating(): Promise<MyRating | null> {
  return request<{ rating: MyRating | null }>("GET", "/api/account/rating").then(
    (r) => r.rating
  );
}

export function saveMyRating(rating: number, comment: string): Promise<void> {
  return request<{ ok: boolean }>("PUT", "/api/account/rating", {
    rating,
    comment,
  }).then(() => undefined);
}

export function listMyTickets(): Promise<Ticket[]> {
  return request<Ticket[]>("GET", "/api/account/tickets");
}

export function createTicket(subject: string, message: string): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/account/tickets", {
    subject,
    message,
  }).then(() => undefined);
}
/* ---------- Vouchers ---------- */

export type VoucherStatus = "available" | "used" | "expired";
export type DiscountType = "percent" | "fixed";

export interface Voucher {
  id: number;
  code: string;
  title: string;
  discountType: DiscountType;
  discountValue: number;
  minSpend: number;
  expiresAt: string | null;
  status: VoucherStatus;
}

export interface AdminVoucher {
  id: number;
  code: string;
  title: string;
  discountType: DiscountType;
  discountValue: number;
  minSpend: number;
  expiresAt: string | null;
  isActive: boolean;
  claims: number;
}

export interface VoucherInput {
  code: string;
  title: string;
  discountType: DiscountType;
  discountValue: number;
  minSpend: number;
  expiresAt: string | null;
}

export function listMyVouchers(): Promise<Voucher[]> {
  return request<Voucher[]>("GET", "/api/vouchers");
}

export function claimVoucher(code: string): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/vouchers/claim", { code }).then(
    () => undefined
  );
}

export function adminListVouchers(): Promise<AdminVoucher[]> {
  return request<AdminVoucher[]>("GET", "/api/admin/vouchers");
}

export function adminCreateVoucher(input: VoucherInput): Promise<void> {
  return request<{ ok: boolean }>("POST", "/api/admin/vouchers", input).then(
    () => undefined
  );
}

export function adminToggleVoucher(id: number): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/vouchers/${id}/toggle`).then(
    () => undefined
  );
}
/* ---------- Help Center and chatbot ---------- */

export interface Faq {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function getFaqs(): Promise<Faq[]> {
  return request<Faq[]>("GET", "/api/help/faqs");
}

export function sendChat(messages: ChatMessage[]): Promise<string> {
  return request<{ reply: string }>("POST", "/api/help/chat", { messages }).then(
    (r) => r.reply
  );
}
/* ---------- Stores ---------- */

export type StoreStatus = "pending" | "active" | "rejected" | "suspended";
export type StoreAction = "approve" | "reject" | "suspend" | "restore";

export interface Store {
  id: number;
  name: string;
  description: string;
  meetupLocation: string;
  offersDelivery: boolean;
  status: StoreStatus;
  rejectionReason: string | null;
  createdAt: string;
}

export interface StoreInput {
  name: string;
  description: string;
  meetupLocation: string;
  offersDelivery: boolean;
}

export interface AdminStore extends Store {
  ownerName: string;
  ownerEmail: string;
  ownerSchool: string;
}

export function getMyStore(): Promise<Store | null> {
  return request<{ store: Store | null }>("GET", "/api/store").then((r) => r.store);
}

export function createStore(input: StoreInput): Promise<Store> {
  return request<{ store: Store }>("POST", "/api/store", input).then((r) => r.store);
}

export function updateStore(input: StoreInput): Promise<Store> {
  return request<{ store: Store }>("PUT", "/api/store", input).then((r) => r.store);
}

export function adminListStores(status: StoreStatus): Promise<AdminStore[]> {
  return request<AdminStore[]>("GET", `/api/admin/stores?status=${status}`);
}

export function adminStoreDecision(
  id: number,
  action: StoreAction,
  reason?: string
): Promise<void> {
  return request<{ ok: boolean }>("POST", `/api/admin/stores/${id}/decision`, {
    action,
    reason,
  }).then(() => undefined);
}
/* ---------- Products ---------- */

export type ItemCondition = "brand_new" | "like_new" | "lightly_used" | "used";
export type ProductStatus = "active" | "sold" | "removed";

export interface Category {
  id: number;
  name: string;
}

export interface ProductSummary {
  id: number;
  title: string;
  price: number;
  condition: ItemCondition;
  status: ProductStatus;
  categoryId: number;
  categoryName: string;
  coverUrl: string | null;
  storeId: number;
  storeName: string;
  createdAt: string;
  stock: number;
  variantCount: number;
  soldCount: number;
  ratingAverage: number | null;
  ratingCount: number;
}

export interface ProductVariant {
  id: number;
  name: string;
  stock: number;
  photoUrl: string | null;
}

export interface PhotoItem {
  id: number;
  url: string;
}

export interface ProductDetail extends ProductSummary {
  description: string;
  photos: string[];
  photoItems: PhotoItem[];
  meetupLocation: string;
  offersDelivery: boolean;
  variants: ProductVariant[];
  isOwner: boolean;
}

// Photos are saved by the server, so their paths need the server address in front.
export function assetUrl(path: string | null): string {
  return path ? `${API_URL}${path}` : "";
}

export function listCategories(): Promise<Category[]> {
  return request<Category[]>("GET", "/api/products/categories");
}

export function listProducts(): Promise<ProductSummary[]> {
  return request<ProductSummary[]>("GET", "/api/products");
}

export function listMyProducts(): Promise<ProductSummary[]> {
  return request<ProductSummary[]>("GET", "/api/products/mine");
}

export function getProduct(id: number): Promise<ProductDetail> {
  return request<ProductDetail>("GET", `/api/products/${id}`);
}

export function setProductStatus(id: number, status: ProductStatus): Promise<void> {
  return request<{ ok: boolean }>("PUT", `/api/products/${id}/status`, { status }).then(
    () => undefined
  );
}

// Sends photos, so this uses FormData instead of JSON.
export async function createProduct(form: FormData): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/products`, {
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

// Saves changes to a listing. Sends photos, so this uses FormData instead of JSON.
export async function updateProduct(id: number, form: FormData): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/products/${id}`, {
      method: "PUT",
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
