const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: {
    type: String,
    enum: ["General", "Balance", "Request"],
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  isRead: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },

  groupJoinRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "GroupJoinRequest",
  },
  friendRequest: { type: mongoose.Schema.Types.ObjectId, ref: "FriendRequest" },

  swapMonthsRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "SwapMonthsRequest",
  },
});

module.exports = mongoose.model("Notification", notificationSchema);
