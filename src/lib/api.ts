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
  hasIdPhoto: boolean;
  rosterOtherSchool: boolean;
  rosterName: string | null;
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
  avatarUrl: string | null;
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

// Sends the student's ID photo too, so this uses FormData instead of JSON.
export async function registerUser(
  input: RegisterInput,
  idPhoto: File,
  captcha: { token: string; answer: string }
): Promise<{ status: "pending" }> {
  const form = new FormData();
  form.set("fullName", input.fullName);
  form.set("email", input.email);
  form.set("password", input.password);
  form.set("school", input.school);
  form.set("studentId", input.studentId);
  form.set("idPhoto", idPhoto);
  form.set("captchaToken", captcha.token);
  form.set("captchaAnswer", captcha.answer);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/auth/register`, { method: "POST", credentials: "include", body: form });
  } catch {
    throw new ApiError("Cannot reach the server. Make sure it is running.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; field?: string };
  if (!res.ok) {
    throw new ApiError(data.message ?? "Something went wrong. Please try again.", res.status, data.field);
  }
  return { status: "pending" };
}

// A fresh security code for the sign-up form: a token plus an SVG picture of the code.
export function getCaptcha(): Promise<{ token: string; svg: string }> {
  return request<{ token: string; svg: string }>("GET", "/api/auth/captcha");
}

// Address of a student's ID photo. Only a logged-in admin can open it.
export function idPhotoUrl(userId: number): string {
  return `${API_URL}/api/admin/users/${userId}/id-photo`;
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

/* ---------- About page (public) ---------- */

export interface AboutProduct {
  id: number;
  title: string;
  price: number;
  coverUrl: string | null;
  storeName: string;
}

export interface AboutReview {
  rating: number;
  comment: string;
  name: string;
  updatedAt: string;
}

export interface AboutData {
  stats: { students: number; stores: number; products: number };
  products: AboutProduct[];
  ratings: {
    count: number;
    average: number | null;
    distribution: Record<string, number>;
    recent: AboutReview[];
  };
}

export function getAbout(): Promise<AboutData> {
  return request<AboutData>("GET", "/api/about");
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

export interface RosterStudent {
  id: number;
  studentId: string;
  fullName: string;
  school: string;
  course: string;
  yearLevel: string;
  account: { id: number; fullName: string; email: string; status: string } | null;
}

export interface UnlistedAccount {
  id: number;
  fullName: string;
  email: string;
  school: string;
  studentId: string;
  status: string;
}

export interface RosterSearch {
  results: RosterStudent[];
  unlisted: UnlistedAccount[];
}

export interface RosterRowInput {
  studentId: string;
  fullName: string;
  school: string;
  course: string;
  yearLevel: string;
}

export function adminRosterSearch(q: string): Promise<RosterSearch> {
  return request<RosterSearch>("GET", "/api/admin/roster/search?q=" + encodeURIComponent(q));
}

export function adminRosterSummary(): Promise<{ total: number }> {
  return request<{ total: number }>("GET", "/api/admin/roster/summary");
}

export function adminRosterImport(rows: RosterRowInput[]): Promise<{ saved: number; skipped: number }> {
  return request<{ saved: number; skipped: number }>("POST", "/api/admin/roster/import", { rows });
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
export type DiscountType = "percent" | "fixed" | "free_shipping";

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
  logoUrl: string | null;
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
  storeCategoryId: number | null;
  storeCategoryName: string | null;
  coverUrl: string | null;
  storeId: number;
  storeName: string;
  storeLogoUrl: string | null;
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

export function listProducts(q = ""): Promise<ProductSummary[]> {
  const query = q.trim() ? "?q=" + encodeURIComponent(q.trim()) : "";
  return request<ProductSummary[]>("GET", "/api/products" + query);
}

export interface StoreCategory {
  id: number;
  name: string;
  productCount: number;
}

export interface PublicStore {
  logoUrl: string | null;
  id: number;
  name: string;
  description: string;
  meetupLocation: string;
  offersDelivery: boolean;
}

export interface StoreSearchResult {
  logoUrl: string | null;
  id: number;
  name: string;
  description: string;
  productCount: number;
}

export function searchStores(q: string): Promise<StoreSearchResult[]> {
  return request<StoreSearchResult[]>("GET", "/api/store/search?q=" + encodeURIComponent(q));
}

async function sendPhoto(
  method: "PUT" | "DELETE",
  path: string,
  file?: File
): Promise<{ avatarUrl?: string; logoUrl?: string }> {
  const form = file ? new FormData() : undefined;
  if (form && file) form.set("photo", file);
  let res: Response;
  try {
    res = await fetch(API_URL + path, { method, credentials: "include", body: form });
  } catch {
    throw new ApiError("Cannot reach the server. Make sure it is running.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    field?: string;
    avatarUrl?: string;
    logoUrl?: string;
  };
  if (!res.ok) {
    throw new ApiError(data.message ?? "Something went wrong. Please try again.", res.status, data.field);
  }
  return data;
}

export async function uploadAvatar(file: File): Promise<string> {
  const r = await sendPhoto("PUT", "/api/account/avatar", file);
  return r.avatarUrl ?? "";
}

export function removeAvatar(): Promise<void> {
  return sendPhoto("DELETE", "/api/account/avatar").then(() => undefined);
}

export async function uploadStoreLogo(file: File): Promise<string> {
  const r = await sendPhoto("PUT", "/api/store/logo", file);
  return r.logoUrl ?? "";
}

export function removeStoreLogo(): Promise<void> {
  return sendPhoto("DELETE", "/api/store/logo").then(() => undefined);
}

export function getPublicStore(storeId: number): Promise<PublicStore> {
  return request<{ store: PublicStore }>("GET", "/api/store/" + storeId).then((r) => r.store);
}

export function listStoreCategories(storeId: number): Promise<StoreCategory[]> {
  return request<StoreCategory[]>("GET", "/api/store/" + storeId + "/categories");
}

export function listStoreProducts(storeId: number, storeCategoryId: number | null): Promise<ProductSummary[]> {
  const q = "?storeId=" + storeId + (storeCategoryId ? "&storeCategoryId=" + storeCategoryId : "");
  return request<ProductSummary[]>("GET", "/api/products" + q);
}

export function listMyStoreCategories(): Promise<StoreCategory[]> {
  return request<StoreCategory[]>("GET", "/api/store/categories");
}

export function addStoreCategory(name: string): Promise<StoreCategory> {
  return request<StoreCategory>("POST", "/api/store/categories", { name });
}

export function renameStoreCategory(id: number, name: string): Promise<void> {
  return request<{ ok: boolean }>("PUT", "/api/store/categories/" + id, { name }).then(() => undefined);
}

export function deleteStoreCategory(id: number): Promise<void> {
  return request<{ ok: boolean }>("DELETE", "/api/store/categories/" + id).then(() => undefined);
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
