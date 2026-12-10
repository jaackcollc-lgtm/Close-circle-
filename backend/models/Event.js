const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema({
  group: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true },
  type: {
    type: String,
    enum: ["message", "join", "leave", "change"],
    required: true,
  },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // Only for join and leave events
  message: { type: String }, // Only for message events
  change: { type: String }, // Only for change events (e.g., group details change)
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Event", eventSchema);
