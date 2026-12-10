const socketIo = require("socket.io");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const config = require("./envConfig");
const Event = require("../models/Event");
const User = require("../models/User");
const Group = require("../models/Group");

const configureSocket = (server, options) => {
  const io = socketIo(server, options);

  // AUTH: every socket connection must present the same JWT used by the API.
  // The UI already sends it via `auth: { token }`.
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      return next(new Error("Authentication required"));
    }
    try {
      const decoded = jwt.verify(token, config.jwtSecret);
      socket.data.userId = decoded.userId;
      socket.data.email = decoded.email;
      next();
    } catch (err) {
      next(new Error("Invalid or expired token"));
    }
  });

  // Helper: the client may only act as the user its token identifies
  const assertOwnUserId = (socket, userId) =>
    typeof userId === "string" && userId === socket.data.userId;
  const validGroupId = (id) => typeof id === "string" && mongoose.Types.ObjectId.isValid(id);

  // Helper: is the user a member (or admin) of the group?
  const isGroupMember = (group, userId) =>
    !!group &&
    (group.users.some((u) => u._id.equals(userId)) ||
      group.admin.toString() === userId.toString());

  // Socket handlers must never throw because a client omitted the ack callback
  const ack = (callback, payload) => {
    if (typeof callback === "function") callback(payload);
  };

  io.on("connection", (socket) => {
    const authUserId = socket.data.userId;
    console.log(`User ${authUserId} connected`);

    // Auto-join the user's own room so targeted notifications
    // (io.to(userId).emit(...)) are delivered without any client call.
    socket.join(authUserId);

    // Join Group
    socket.on("joinGroup", async (payload, callback) => {
      const { groupId, userId } = payload || {};
      // Clients may omit userId — the authenticated identity is always used.
      const effectiveUserId = userId || authUserId;
      if (!assertOwnUserId(socket, effectiveUserId)) {
        return (
          ack(callback, { status: "error", message: "Not authorized" })
        );
      }
      try {
        if (!validGroupId(groupId)) return ack(callback, { status: "error", message: "Invalid group" });
        const group = await Group.findById(groupId).populate("users");
        const user = await User.findById(effectiveUserId);
        if (group && user && isGroupMember(group, effectiveUserId)) {
          socket.join(groupId);
          const event = new Event({
            group: groupId,
            type: "join",
            user: user._id,
          });
          await event.save();
          io.to(groupId).emit("userJoined", { userId: effectiveUserId, groupId });
          console.log(`User ${effectiveUserId} joined group: ${groupId}`);

          ack(callback, { status: "ok" });
        } else {
          ack(callback, {
              status: "error",
              message: "Group or user not found or user not part of the group",
            });
        }
      } catch (error) {
        console.error("Error in joinGroup:", error);
        ack(callback, { status: "error", message: "Server error" });
      }
    });

    // Leave Group
    socket.on("leaveGroup", async (payload, callback) => {
      const { groupId, userId } = payload || {};
      const effectiveUserId = userId || authUserId;
      if (!assertOwnUserId(socket, effectiveUserId)) {
        return (
          ack(callback, { status: "error", message: "Not authorized" })
        );
      }
      try {
        if (!validGroupId(groupId)) return ack(callback, { status: "error", message: "Invalid group" });
        const group = await Group.findById(groupId).populate("users");
        const user = await User.findById(effectiveUserId);

        if (group && user && isGroupMember(group, effectiveUserId)) {
          socket.leave(groupId);
          const event = new Event({
            group: groupId,
            type: "leave",
            user: effectiveUserId,
          });
          await event.save();
          io.to(groupId).emit("userLeft", { userId: effectiveUserId, groupId });
          console.log(`User ${effectiveUserId} left group: ${groupId}`);
          ack(callback, { status: "ok" });
        } else {
          ack(callback, {
            status: "error",
            message: "Group or user not found or user not part of the group",
          });
        }
      } catch (error) {
        console.error("Error in leaveGroup:", error);
        ack(callback, { status: "error", message: "Server error" });
      }
    });

    // Join a group chat room (membership enforced)
    socket.on("joinRoom", async (groupId, callback) => {
      try {
        if (!validGroupId(groupId)) return ack(callback, { status: "error", message: "Invalid group" });
        const group = await Group.findById(groupId);
        if (!group || !isGroupMember(group, authUserId)) {
          return (
            ack(callback, { status: "error", message: "Not authorized" })
          );
        }
        socket.join(groupId);
        console.log(`User ${authUserId} joined room: ${groupId}`);
        ack(callback, { status: "ok" });
      } catch (error) {
        console.error("Error in joinRoom:", error);
        ack(callback, { status: "error", message: "Server error" });
      }
    });

    // When the user leaves a room
    socket.on("leaveRoom", (groupId) => {
      if (typeof groupId === "string") socket.leave(groupId);
    });

    // Send Group Message
    socket.on(
      "sendGroupMessage",
      async (payload, callback) => {
      const { groupId, content, userId } = payload || {};
        if (!assertOwnUserId(socket, userId)) {
          return (
            ack(callback, { status: "error", message: "Not authorized" })
          );
        }
        try {
          if (!validGroupId(groupId)) return ack(callback, { status: "error", message: "Invalid group" });
          const group = await Group.findById(groupId).populate("users");
          const user = await User.findById(userId);

          if (group && user && isGroupMember(group, userId)) {
            if (typeof content !== "string" || !content.trim() || content.length > 2000) {
              return ack(callback, { status: "error", message: "Message cannot be empty" });
            }

            const event = new Event({
              group: groupId,
              type: "message",
              user: userId,
              message: content,
            });
            await event.save();

            const newMessage = {
              groupId,
              message: event.message,
              user: {
                _id: user._id,
                username: user.username,
              },
              createdAt: event.createdAt,
            };

            // Emit the message to the group
            io.to(groupId).emit("newGroupMessage", newMessage);

            ack(callback, { status: "ok" });
          } else {
            ack(callback, {
                status: "error",
                message: "Group or user not found or user not part of the group",
              });
          }
        } catch (error) {
          console.error("Error in sendGroupMessage:", error);
          ack(callback, { status: "error", message: "Server error" });
        }
      }
    );

    // Join User Room for Private Messages (own room only)
    socket.on("joinPrivateRoom", (payload, callback) => {
      const { userId } = payload || {};
      if (!assertOwnUserId(socket, userId)) {
        return (
          ack(callback, { status: "error", message: "Not authorized" })
        );
      }
      socket.join(userId);
      console.log(`User joined private room: ${userId}`);

      ack(callback, { status: "ok" });
    });

    // Leave User Room for Private Messages
    socket.on("leavePrivateRoom", (payload, callback) => {
      const { userId } = payload || {};
      if (!assertOwnUserId(socket, userId)) {
        return (
          ack(callback, { status: "error", message: "Not authorized" })
        );
      }
      socket.leave(userId);
      console.log(`User left private room: ${userId}`);
      ack(callback, { status: "ok" });
    });

    socket.on("disconnect", () => {
      console.log("User disconnected");
    });
  });

  return io;
};

module.exports = configureSocket;
