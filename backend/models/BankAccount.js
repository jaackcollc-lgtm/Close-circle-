const mongoose = require("mongoose");

const BankAccountSchema = new mongoose.Schema({
  holderName: { type: String, required: true },
  bankName: { type: String },
  stripeAccountId: { type: String, required: true },
});

module.exports = BankAccountSchema;
