process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";
process.env.ENCRYPTION_KEY = "test-encryption-key";
process.env.ENCRYPTION_IV = "00112233445566778899aabbccddeeff";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
process.env.MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/closecircle_test";
