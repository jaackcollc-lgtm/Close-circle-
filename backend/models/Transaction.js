const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  group: { type: mongoose.Schema.Types.ObjectId, ref: "Group" },
  type: {
    type: String,
    enum: ["deposit", "payment", "withdrawal", "payout"],
    required: true,
  },
  amount: { type: Number, required: true },
  stripeIntentId: { type: String },
  description: { type: String },
  createdAt: { type: Date, default: Date.now },
});

transactionSchema.index({ user: 1, createdAt: -1 });
transactionSchema.index({ stripeIntentId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Transaction", transactionSchema);
