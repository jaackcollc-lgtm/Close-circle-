// models/GroupJoinRequest.js
const mongoose = require("mongoose");

const groupJoinRequestSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // User who will join (either requesting or being invited)
  group: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, 
  requestType: {
    type: String,
    enum: ["user_request", "admin_invitation"],
    default: "user_request",
  },
  status: {
    type: String,
    enum: ["pending", "accepted", "denied"],
    default: "pending",
  },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("GroupJoinRequest", groupJoinRequestSchema);
