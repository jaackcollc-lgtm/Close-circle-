/**
 * Local/sandbox runner: starts an in-memory MongoDB, then starts the API.
 * Used for preview/testing only — production should point MONGO_URI at a real
 * MongoDB (e.g. Atlas) and NOT use this file.
 */
const { MongoMemoryServer } = require("mongodb-memory-server");

(async () => {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri("closecircle");

  process.env.MONGO_URI = uri;
  process.env.PORT = process.env.PORT || 4000;
  if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "dev-only-secret";
  if (!process.env.ENCRYPTION_KEY)
    process.env.ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
  if (!process.env.ENCRYPTION_IV)
    process.env.ENCRYPTION_IV = "0123456789abcdef0123456789abcdef";
  if (!process.env.STRIPE_SECRET_KEY)
    process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";

  console.log("In-memory MongoDB at", uri);

  const shutdown = async () => {
    await mongod.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  require("./index.js");
})();
