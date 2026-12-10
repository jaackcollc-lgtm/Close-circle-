const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const app = express();

// Behind Render/Heroku/etc. the client IP arrives in X-Forwarded-For; rate
// limiting would otherwise see every request as coming from the proxy.
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());

// ─── CORS ────────────────────────────────────────────────────────────────────
// EXTRA_ALLOWED_ORIGIN lets you allow one more origin (e.g. a preview host)
// without touching code.
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.EXTRA_ALLOWED_ORIGIN,
  "http://localhost:3000",
  "http://localhost:19006", // Expo dev
  "https://closecircle-ui.vercel.app",
  "https://www.closecircleapp.com",
  "https://closecircleapp.com",
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

// ─── STRIPE WEBHOOK (raw body — must come BEFORE bodyParser.json) ─────────────
app.use("/payments/webhook", express.raw({ type: "application/json" }));

// ─── BODY PARSING ─────────────────────────────────────────────────────────────
// 3mb leaves room for a base64 profile picture (max ~2MB raw) and nothing more.
app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: true, limit: "3mb" }));

// ─── RATE LIMITING ────────────────────────────────────────────────────────────
// Login, OTP and reset-code endpoints are brute-forceable without this.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again in a few minutes." },
});
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many requests. Please slow down." },
});

// ─── ROUTES ──────────────────────────────────────────────────────────────────
app.use("/auth",          authLimiter, require("./routes/authRoutes"));
app.use("/user",          apiLimiter, require("./routes/userRoutes"));
app.use("/groups",        apiLimiter, require("./routes/groupRoutes"));
app.use("/friend",        apiLimiter, require("./routes/friendRoutes"));
app.use("/payments",      apiLimiter, require("./routes/paymentRoutes"));
app.use("/chats",         apiLimiter, require("./routes/chatRoutes"));
app.use("/transactions",  apiLimiter, require("./routes/transactionRoutes"));
app.use("/notifications", apiLimiter, require("./routes/notificationRoutes"));
app.use("/admin",         apiLimiter, require("./routes/adminRoutes"));

// Health check
app.get("/", (req, res) => res.json({ status: "ok", service: "CloseCircle API" }));

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// Global error handler — never leak internals on 5xx
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error("Unhandled error:", err);
  res.status(status).json({ message: status >= 500 ? "Internal Server Error" : err.message });
});

module.exports = { app, allowedOrigins };
