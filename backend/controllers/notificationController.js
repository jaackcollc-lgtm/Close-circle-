const Notification = require("../models/Notification");
const formatResponse = require("../utils/responseFormatter");
const { isValidId } = require("../utils/validation");

const getNotifications = async (req, res) => {
  const userId = req.user.userId;

  try {
    const notifications = await Notification.find({ user: userId })
      .populate({
        path: "groupJoinRequest",
        populate: {
          path: "sender",
          model: "User",
          select: "username",
        },
      })
      .populate({
        path: "friendRequest",
        populate: {
          path: "sender",
          model: "User",
          select: "username",
        },
      })
      .populate("swapMonthsRequest", "isResolved")
      .sort({ createdAt: -1 })
      .limit(200);

    const updatedNotifications = notifications.map((notification) => {
      if (notification.swapMonthsRequest?.isResolved) {
        notification.swapMonthsRequest = undefined;
      }
      if (notification.friendRequest && notification.friendRequest.sender) {
        notification.message = `You have received a friend request from ${notification.friendRequest.sender.username}.`;
      } else if (
        notification.groupJoinRequest &&
        notification.groupJoinRequest.sender
      ) {
        // Keep the original text for invitations ("X invited you to ...")
        if (notification.title === "Group Join Request") {
          notification.message = `${notification.groupJoinRequest.sender.username} has requested to join your group.`;
        }
      }
      return notification;
    });

    const groupedNotifications = {
      general: updatedNotifications.filter((n) => n.type === "General"),
      balance: updatedNotifications.filter((n) => n.type === "Balance"),
      requests: updatedNotifications.filter((n) => n.type === "Request"),
    };

    return res.json(
      formatResponse("Notifications fetched successfully", groupedNotifications)
    );
  } catch (err) {
    console.error("Error fetching notifications:", err.message);
    return res.status(500).json(
      formatResponse("Failed to fetch notifications")
    );
  }
};

const markNotificationAsRead = async (req, res) => {
  try {
    const { notificationId } = req.body;

    if (!isValidId(notificationId)) {
      return res
        .status(400)
        .json(formatResponse("Notification ID is required"));
    }

    // Only the owner may mark their notification as read
    const notification = await Notification.findOne({
      _id: notificationId,
      user: req.user.userId,
    });

    if (!notification) {
      return res.status(404).json(formatResponse("Notification not found"));
    }

    // Mark the notification as read
    notification.isRead = true;
    await notification.save();

    // Return the updated notification
    res
      .status(200)
      .json(formatResponse("Notification marked as read", notification));
  } catch (err) {
    console.error("Error updating notification:", err.message);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
};
