const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  group: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true },
  month: { type: Date, required: true },
  amount: { type: Number, required: true },
  paid: { type: Boolean, default: false },
  // A bank (ACH) payment that is clearing: not due, not yet paid
  processing: { type: Boolean, default: false },
  paymentIntentId: { type: String },
  clientSecret: { type: String },
  stripeAccountId: { type: String },
});

paymentSchema.index({ user: 1, group: 1, month: 1 }, { unique: true });

module.exports = mongoose.model("Payment", paymentSchema);
