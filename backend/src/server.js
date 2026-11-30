import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { pool } from "./config/database.js";
import accountRoutes from "./routes/accountRoutes.js";
import drawRoutes from "./routes/drawRoutes.js";

const app = express();
const port = Number(process.env.PORT || 4000);

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(helmet());
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 80,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many attempts. Wait a little and try again." },
});

const drawLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many Lockbox requests. Wait a little and try again." },
});

app.get("/api/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: "connected" });
  } catch (error) {
    next(error);
  }
});

app.use("/api/account", accountLimiter, accountRoutes);
app.use("/api/draw", drawLimiter, drawRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: "That page or service was not found." });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({
    message: "The server couldn’t complete that request. Please try again.",
  });
});

try {
  await pool.query("SELECT 1");
app.listen(port, "0.0.0.0", () => {
  console.log(`Nguru backend running on port ${port}`);
});

} catch (error) {
  console.error("Could not connect to MySQL. Check XAMPP and backend/.env.");
  console.error(error.message);
  process.exit(1);
}