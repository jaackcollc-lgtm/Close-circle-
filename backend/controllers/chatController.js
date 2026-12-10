const Event = require("../models/Event");
const User = require("../models/User");
const Group = require("../models/Group");
const formatResponse = require("../utils/responseFormatter");
const { isValidId } = require("../utils/validation");

// Helper: check the requesting user is a member (or admin) of the group
const isGroupMember = (group, userId) =>
  !!group &&
  (group.users.some((u) => u.toString() === userId) ||
    group.admin.toString() === userId);

// Get Group Chat Events
const getGroupChatEvents = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.userId;

  if (!isValidId(groupId)) {
    return res.status(400).json(formatResponse("Invalid group"));
  }

  try {
    // PRIVACY: only members (or the admin) of a group may read its chat
    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }
    if (!isGroupMember(group, userId)) {
      return res
        .status(403)
        .json(formatResponse("You must be a member of this group to view its chat"));
    }

    // Most recent 200 messages, oldest first
    const events = (await Event.find({ group: groupId, type: "message" })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("user", "username profilePicture")).reverse();
    res
      .status(200)
      .json(formatResponse("Group chat events retrieved successfully", events));
  } catch (err) {
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};


const sendMessageToGroup = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { message } = req.body;
    const userId = req.user.userId; // authMiddleware sets { userId, email }

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ message: "Message cannot be empty" });
    }
    if (message.length > 2000) {
      return res.status(400).json({ message: "Message is too long (max 2000 characters)" });
    }
    if (!isValidId(groupId)) {
      return res.status(400).json({ message: "Invalid group" });
    }

    const group = await Group.findById(groupId);
    if (!group) {
      console.error("Group not found");
      return res.status(404).json({ message: "Group not found" });
    }

    // PRIVACY: only members (or the admin) of a group may post to its chat
    if (!isGroupMember(group, userId)) {
      return res
        .status(403)
        .json({ message: "You must be a member of this group to send messages" });
    }

    const user = await User.findById(userId).select("username");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const event = new Event({
      group: group._id,
      type: "message",
      user: userId,
      message: message.trim(),
    });

    await event.save();

    if (!group.events) group.events = [];
    group.events.push(event._id);
    await group.save();

    const io = req.app.get("socketio");
    if (!io) {
      console.error("Socket.IO instance is not available");
      return res
        .status(500)
        .json({ message: "Socket.IO instance is not available" });
    }

    io.to(groupId.toString()).emit("newGroupMessage", {
      groupId: groupId.toString(),
      message: event.message,
      user: {
        _id: user._id,
        username: user.username,
      },
      createdAt: event.createdAt,
    });

    res.status(201).json({ message: "Message sent", event });
  } catch (error) {
    console.error("Failed to send message:", error);
    res.status(500).json({ message: "Failed to send message" });
  }
};

module.exports = {
  getGroupChatEvents,
  sendMessageToGroup,
};
