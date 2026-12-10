const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const User = require("../models/User");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const formatResponse = require("../utils/responseFormatter");

// Owner-only: emails listed in ADMIN_EMAILS (comma separated). The email
// comes from the signed login token, so it can't be spoofed.
const adminOnly = (req, res, next) => {
  const admins = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!admins.includes(String(req.user.email).toLowerCase())) {
    return res.status(403).json(formatResponse("Admins only"));
  }
  next();
};

// Look up one member by exact email or phone: profile, circles, payments.
router.get("/lookup", authMiddleware, adminOnly, async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) return res.status(400).json(formatResponse("Enter an email or phone number"));
  try {
    const user = await User.findOne({ $or: [{ email: q.toLowerCase() }, { phone: q }] })
      .select("username fullName email phone isVerified stripeAccountId stripeCustomerId defaultPaymentMethodId createdAt")
      .lean();
    if (!user) return res.status(404).json(formatResponse("No member with that email or phone"));

    const [groups, payments] = await Promise.all([
      Group.find({ users: user._id })
        .select("name admin payoutStarted monthlyExpense requiredMembers users payoutSchedule startDate")
        .lean(),
      Payment.find({ user: user._id }).populate("group", "name").sort({ month: -1 }).limit(100).lean(),
    ]);

    res.status(200).json(formatResponse("Member found", {
      user: {
        id: user._id, username: user.username, fullName: user.fullName, email: user.email, phone: user.phone,
        isVerified: user.isVerified, joined: user.createdAt,
        hasPayoutAccount: !!user.stripeAccountId, stripeAccountId: user.stripeAccountId,
        hasSavedPaymentMethod: !!user.defaultPaymentMethodId,
      },
      groups: groups.map((g) => ({
        id: g._id, name: g.name, isAdmin: g.admin.toString() === user._id.toString(),
        payoutStarted: g.payoutStarted, amount: g.monthlyExpense,
        members: `${g.users.length}/${g.requiredMembers}`, startDate: g.startDate,
        theirPayoutDate: g.payoutSchedule.find((s) => s.user?.toString() === user._id.toString())?.payoutDate || null,
      })),
      payments: payments.map((p) => ({
        id: p._id, group: p.group?.name, date: p.month, amount: p.amount, paid: p.paid, processing: !!p.processing, paymentIntentId: p.paymentIntentId,
      })),
    }));
  } catch (err) {
    console.error("admin lookup error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
});

module.exports = router;
