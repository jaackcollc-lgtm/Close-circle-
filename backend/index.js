const mongoose = require("mongoose");
const http = require("http");
const config = require("./config/envConfig");
const configureSocket = require("./config/socket");
const schedulePaymentJobs = require("./utils/schedulePayments");
const { app, allowedOrigins } = require("./app");

// ─── DATABASE + SERVER ────────────────────────────────────────────────────────
mongoose
  .connect(config.mongoUri)
  .then(() => {
    console.log("MongoDB connected");

    const server = http.createServer(app);

    const io = configureSocket(server, {
      cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
        credentials: true,
      },
    });

    app.set("socketio", io);

    server.listen(config.port, () => {
      console.log(`Server running on port ${config.port}`);
      schedulePaymentJobs();
    });
  })
  .catch((err) => {
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  });

mongoose.connection.on("error", (err) => console.error("MongoDB error:", err.message));
mongoose.connection.on("disconnected", () => console.warn("MongoDB disconnected"));

// ─── UNHANDLED REJECTIONS ─────────────────────────────────────────────────────
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  process.exit(1);
});
