require("dotenv").config();

// Fail fast on missing secrets instead of crashing later on the first request
// that needs them (or, worse, signing JWTs with an undefined secret).
const REQUIRED = ["MONGO_URI", "JWT_SECRET", "ENCRYPTION_KEY", "ENCRYPTION_IV", "STRIPE_SECRET_KEY"];
const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length && process.env.NODE_ENV !== "test") {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

if (process.env.NODE_ENV === "production" && !process.env.STRIPE_WEBHOOK_SECRET) {
  console.warn("STRIPE_WEBHOOK_SECRET is not set — Stripe webhooks will be rejected.");
}

module.exports = {
  mongoUri: process.env.MONGO_URI,
  port: process.env.PORT || 3000,
  jwtSecret: process.env.JWT_SECRET,
  encryptionKey: process.env.ENCRYPTION_KEY,
  encryptionIv: process.env.ENCRYPTION_IV,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  frontendUrl: process.env.FRONTEND_URL,
};
