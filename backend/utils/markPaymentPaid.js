const Payment = require("../models/Payment");
const Transaction = require("../models/Transaction");
const Notification = require("../models/Notification");
const { transferToOwedUser } = require("./transferFunds");

// Single place that records a succeeded group payment. Safe to call more than
// once for the same intent (webhook retries, confirm endpoints, cron).
const markPaymentPaid = async (payment, paymentIntent) => {
  // Atomic flip so concurrent callers can't both record a transaction.
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, paid: false },
    { $set: { paid: true, processing: false }, $unset: { clientSecret: "" } },
    { new: true }
  ).populate("group", "name");
  if (!updated) return { alreadyPaid: true };

  const existing = await Transaction.findOne({ stripeIntentId: paymentIntent.id });
  if (!existing) {
    await Transaction.create({
      user: updated.user,
      type: "payment",
      amount: updated.amount,
      group: updated.group?._id || updated.group,
      description: `Payment for group ${updated.group?.name || ""}`.trim(),
      stripeIntentId: paymentIntent.id,
    });
  }

  const unpaid = await Payment.countDocuments({
    group: updated.group?._id || updated.group,
    month: updated.month,
    paid: false,
  });
  if (unpaid === 0) {
    try {
      await transferToOwedUser(updated.group?._id || updated.group);
    } catch (err) {
      console.error("Payout verification failed:", err.message);
    }
  }
  return { alreadyPaid: false, payment: updated };
};

// Tell a user they owe a contribution
const notifyPaymentDue = (userId, groupName, amount) =>
  Notification.create({
    user: userId,
    type: "Balance",
    title: "Payment due",
    message: `Your $${amount} contribution to ${groupName} is due today. Pay it from Settings → Payment Methods.`,
  });

module.exports = { markPaymentPaid, notifyPaymentDue };
