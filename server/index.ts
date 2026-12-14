import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { pool } from "./db.js";
import authRoutes from "./routes/auth.js";
import passwordResetRoutes from "./routes/passwordReset.js";
import adminRoutes from "./routes/admin.js";
import adminSupportRoutes from "./routes/adminSupport.js";
import accountRoutes from "./routes/account.js";
import helpRoutes from "./routes/help.js";
import aboutRoutes from "./routes/about.js";
import storeRoutes from "./routes/store.js";
import adminStoreRoutes from "./routes/adminStores.js";
import productRoutes, { UPLOAD_DIR } from "./routes/products.js";
import voucherRoutes from "./routes/vouchers.js";
import adminVoucherRoutes from "./routes/adminVouchers.js";
import cartRoutes from "./routes/cart.js";
import orderRoutes from "./routes/orders.js";
import reviewRoutes from "./routes/reviews.js";
import sellerRoutes from "./routes/seller.js";
import notificationRoutes from "./routes/notifications.js";
import chatRoutes from "./routes/chats.js";
import { checkSchema } from "./schemaCheck.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());
app.use('/api/auth', authRoutes);

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: "connected" });
  } catch {
    res.status(503).json({ ok: false, database: "unreachable" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/auth", passwordResetRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/admin", adminSupportRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/help", helpRoutes);
app.use("/api/about", aboutRoutes);
app.use("/api/store", storeRoutes);
app.use("/api/admin", adminStoreRoutes);
app.use("/uploads", express.static(UPLOAD_DIR, {
  index: false,
  dotfiles: "ignore",
  maxAge: "7d",
  setHeaders: (res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  },
}));
app.use("/api/products", productRoutes);
app.use("/api/vouchers", voucherRoutes);
app.use("/api/admin", adminVoucherRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/seller", sellerRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/chats", chatRoutes);

try {
  await pool.query("SELECT 1");
  console.log("MySQL connected");
} catch (err) {
  console.error("Cannot connect to MySQL. Is MySQL running in XAMPP, and are the values in .env correct?");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

try {
  const missing = await checkSchema();
  if (missing.length > 0) {
    console.error("\n!!! The database is out of date. Missing: " + missing.join(", "));
    console.error("!!! Fix: open phpMyAdmin, click isms, choose Import, and import server/migrate.sql and server/migrate-messages.sql.");
    console.error("!!! Until then, listings, orders, and the cart will show errors.\n");
  }
} catch (err) {
  console.error("Could not check the database structure:", err instanceof Error ? err.message : err);
}

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});