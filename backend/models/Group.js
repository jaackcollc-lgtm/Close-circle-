const mongoose = require("mongoose");
const crypto = require("crypto");
const { getHolidayMap } = require("../services/publicData/holidays");
const { shiftSchedule } = require("../utils/businessDays");

const groupSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String },
  users: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  monthlyExpense: { type: Number, required: true },
  finalPayout: { type: Number },
  dueDate: { type: Number, required: true },
  payoutStarted: { type: Boolean, default: false },
  payoutIntervalDays: { type: Number, min: 1, default: 30 },
  // What members are saving for (see services/publicData/goals.js)
  goalCategory: { type: String, default: "other" },
  // Optional price of the thing being bought, to show how much a payout covers
  goalAmount: { type: Number, min: 0 },
  // Interest tags used to match people with circles ("nurses", "first car", ...)
  interests: { type: [String], default: [] },
  // ISO 3166 country used for bank-holiday checks
  country: { type: String, default: "US", match: /^[A-Z]{2}$/ },
  // Admin opt-in: move payouts that fall on weekends/holidays to the next business day
  shiftPayoutsOffHolidays: { type: Boolean, default: false },
  inviteCode: { type: String, unique: true, sparse: true }, 
  joinRequests: [
    { type: mongoose.Schema.Types.ObjectId, ref: "GroupJoinRequest" },
  ],
  requiredMembers: { type: Number, required: true },
  payoutSchedule: [
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      // The date the cron job pays out on (after any holiday shift)
      payoutDate: { type: Date, required: true },
      // The date the plain interval rule gives, before any shift
      baseDate: { type: Date },
    },
  ],
  events: [{ type: mongoose.Schema.Types.ObjectId, ref: "Event" }],
});

// Generate unique invite code
const generateInviteCode = () => {
  // Generate a 6-character alphanumeric code
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(crypto.randomInt(chars.length));
  }
  return code;
};

groupSchema.pre("save", async function (next) {
  // Generate invite code if it doesn't exist
  if (!this.inviteCode && this.isNew) {
    try {
      let code = generateInviteCode();
      let isUnique = false;
      let attempts = 0;
      const maxAttempts = 10;

      // Ensure code is unique
      while (!isUnique && attempts < maxAttempts) {
        const GroupModel = mongoose.model("Group");
        const existingGroup = await GroupModel.findOne({ inviteCode: code });
        if (!existingGroup) {
          isUnique = true;
        } else {
          code = generateInviteCode();
          attempts++;
        }
      }
      this.inviteCode = code;
    } catch (error) {
      return next(error);
    }
  }

  if (
    this.isModified("users") ||
    this.isModified("startDate") ||
    this.isModified("requiredMembers") ||
    this.isModified("payoutIntervalDays")
  ) {
    // Calculate end date based on required members and payout interval
    const totalDays = (this.requiredMembers - 1) * this.payoutIntervalDays;
    this.endDate = new Date(this.startDate);
    this.endDate.setDate(this.endDate.getDate() + totalDays);
    this.finalPayout = this.requiredMembers * this.monthlyExpense;

    // Generate payout schedule based on interval days
    if (this.users.length > 0 && this.payoutIntervalDays) {
      this.payoutSchedule = [];
      const userCount = this.users.length;
      
      for (let i = 0; i < userCount; i++) {
        const payoutDate = new Date(this.startDate);
        payoutDate.setDate(payoutDate.getDate() + (i * this.payoutIntervalDays));

        this.payoutSchedule.push({
          user: this.users[i],
          payoutDate: payoutDate,
          baseDate: payoutDate,
        });
      }
    }
  }

  // Once payouts have started the dates are locked: never recompute them
  // (a holiday-data outage must not move a scheduled charge).
  const editable = !this.payoutStarted || this.isModified("payoutStarted");
  if (
    editable &&
    this.payoutSchedule.length &&
    (this.isModified("payoutSchedule") || this.isModified("shiftPayoutsOffHolidays") || this.isModified("country"))
  ) {
    await applyHolidayShift(this);
  }
  next();
});

// Set each payoutDate from its baseDate: unchanged when the setting is off,
// otherwise moved to the next free business day. If holiday data can't be
// fetched, weekends are still avoided.
const applyHolidayShift = async (group) => {
  const bases = group.payoutSchedule.map((s) => s.baseDate || s.payoutDate);
  let dates = bases;
  if (group.shiftPayoutsOffHolidays) {
    const holidays = await getHolidayMap(group.country || "US", bases);
    dates = shiftSchedule(bases, holidays);
  }
  group.payoutSchedule.forEach((s, i) => {
    if (!s.baseDate) s.baseDate = bases[i];
    s.payoutDate = dates[i];
  });
};

groupSchema.index({ interests: 1 });

module.exports = mongoose.model("Group", groupSchema);
