import "dotenv/config";
import { createPool } from "mysql2/promise";

export const pool = createPool({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER ?? "isms_app",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME ?? "isms",
  connectionLimit: 10,
  charset: "utf8mb4",
});