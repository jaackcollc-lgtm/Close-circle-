const User = require("../models/User");
const FriendRequest = require("../models/FriendRequest");
const Notification = require("../models/Notification");
const formatResponse = require("../utils/responseFormatter");
const { isValidId, escapeRegex, maskEmail } = require("../utils/validation");

const sendFriendRequest = async (req, res) => {
  const senderId = req.user.userId;
  const { receiverId } = req.body;

  if (!isValidId(receiverId)) {
    return res.status(400).json(formatResponse("A valid receiverId is required"));
  }
  if (receiverId === senderId) {
    return res.status(400).json(formatResponse("You cannot send a friend request to yourself"));
  }

  try {
    const [receiver, sender] = await Promise.all([
      User.findById(receiverId),
      User.findById(senderId),
    ]);
    if (!receiver || !sender) {
      return res.status(404).json(formatResponse("User not found"));
    }

    if (sender.friends.some((id) => id.toString() === receiverId)) {
      return res.status(400).json(formatResponse("You are already friends"));
    }

    const existingRequest = await FriendRequest.findOne({
      sender: senderId,
      receiver: receiverId,
    });
    if (existingRequest) {
      return res
        .status(400)
        .json(formatResponse("Friend request already sent"));
    }

    const friendRequest = new FriendRequest({
      sender: senderId,
      receiver: receiverId,
    });
    await friendRequest.save();

    receiver.friendRequests.push(friendRequest._id);
    await receiver.save();

    const notification = new Notification({
      user: receiverId,
      type: "Request",
      title: "Friend Request",
      message: `You have received a friend request from ${sender.username}.`,
      friendRequest: friendRequest._id,
    });
    await notification.save();

    if (req.io) {
      req.io.to(receiverId).emit("friendRequest", {
        notification, // Send the notification object
        message: notification.message,
      });
    }

    res.status(200).json(
      formatResponse("Friend request sent successfully", {
        requestId: friendRequest._id,
        senderId: senderId,
        receiverId: receiverId,
      })
    );
  } catch (err) {
    console.error("sendFriendRequest error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const respondToFriendRequest = async (req, res) => {
  const userId = req.user.userId;
  const { requestId, response } = req.body;

  if (!isValidId(requestId)) {
    return res.status(400).json(formatResponse("A valid requestId is required"));
  }

  try {
    const friendRequest = await FriendRequest.findById(requestId);
    if (!friendRequest) {
      return res.status(404).json(formatResponse("Friend request not found"));
    }

    if (friendRequest.receiver.toString() !== userId) {
      return res.status(403).json(formatResponse("Unauthorized action"));
    }

    const [sender, receiver] = await Promise.all([
      User.findById(friendRequest.sender),
      User.findById(friendRequest.receiver),
    ]);
    const senderId = friendRequest.sender.toString();

    let responseMessage = "";
    if (response === "accepted" && sender && receiver) {
      // $addToSet: accepting twice (or a request crossing an existing
      // friendship) must not create duplicate entries.
      await Promise.all([
        User.updateOne({ _id: sender._id }, { $addToSet: { friends: receiver._id } }),
        User.updateOne({ _id: receiver._id }, { $addToSet: { friends: sender._id } }),
      ]);

      responseMessage = "Friend request accepted";

      const notification = new Notification({
        user: sender._id,
        type: "General",
        title: "Friend Request Accepted",
        message: `${receiver.username} has accepted your friend request.`,
      });
      await notification.save();

      if (req.io) {
        req.io.to(senderId).emit("friendRequestResponse", {
          message: notification.message,
        });
      }
    } else {
      responseMessage = "Friend request denied";

      if (sender && receiver) {
        const notification = new Notification({
          user: sender._id,
          type: "General",
          title: "Friend Request Denied",
          message: `${receiver.username} has declined your friend request.`,
        });
        await notification.save();

        if (req.io) {
          req.io.to(senderId).emit("friendRequestResponse", {
            message: notification.message,
          });
        }
      }
    }

    await FriendRequest.findByIdAndDelete(requestId);
    await User.updateOne({ _id: userId }, { $pull: { friendRequests: friendRequest._id } });

    res.status(200).json(
      formatResponse(responseMessage, {
        senderId: friendRequest.sender,
        receiverId: friendRequest.receiver,
        requestId: requestId,
      })
    );
  } catch (err) {
    console.error("respondToFriendRequest error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const searchUsers = async (req, res) => {
  const userId = req.user.userId;
  const query = typeof req.query.query === "string" ? req.query.query.trim() : "";

  if (query.length < 2) {
    return res.status(400).json(formatResponse("Search query must be at least 2 characters"));
  }

  try {
    // Partial match on username; email only on an exact match so the search
    // box can't be used to enumerate everyone's email address.
    const users = await User.find({
      $or: [
        { username: { $regex: escapeRegex(query), $options: "i" } },
        { email: query.toLowerCase() },
      ],
      _id: { $ne: userId },
    })
      .select("username email profilePicture")
      .limit(20);

    const currentUser = await User.findById(userId).select("friends");
    const friendIds = new Set(
      (currentUser?.friends || []).map((friend) => friend.toString())
    );

    const sentFriendRequests = await FriendRequest.find({
      sender: userId,
      status: "pending",
    }).select("receiver");

    const sentRequestIds = new Set(
      sentFriendRequests.map((request) => request.receiver.toString())
    );

    const results = users.map((user) => ({
      _id: user._id,
      username: user.username,
      email: maskEmail(user.email),
      profilePicture: user.profilePicture,
      isFriend: friendIds.has(user._id.toString()),
      isFriendRequestSent: sentRequestIds.has(user._id.toString()),
    }));

    res.status(200).json(formatResponse("Search results", results));
  } catch (err) {
    console.error("Search users error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// Public profile of another user. Only non-sensitive fields are ever returned:
// phone, address, date of birth, government ID and balances stay private.
// Groups are limited to the ones the requester shares with that user.
const getFriendDetails = async (req, res) => {
  const requesterId = req.user.userId;
  const { friendId } = req.body;

  if (!isValidId(friendId)) {
    return res.status(400).json(formatResponse("A valid friendId is required"));
  }

  try {
    const userDetails = await User.findById(friendId)
      .select("username fullName email profilePicture country friends groups")
      .populate({
        path: "groups",
        select: "name description startDate endDate monthlyExpense requiredMembers users admin",
      });

    if (!userDetails) {
      return res.status(404).json(formatResponse("User not found"));
    }

    const isFriend = userDetails.friends.some((id) => id.toString() === requesterId);
    const sharedGroups = userDetails.groups.filter(
      (group) => group && group.users.some((u) => u.toString() === requesterId)
    );

    res.status(200).json(
      formatResponse("User details retrieved successfully", {
        id: userDetails._id,
        username: userDetails.username,
        fullName: isFriend ? userDetails.fullName : undefined,
        email: isFriend ? userDetails.email : maskEmail(userDetails.email),
        profilePicture: userDetails.profilePicture,
        country: userDetails.country,
        isFriend,
        groups: sharedGroups.map((group) => ({
          id: group._id,
          name: group.name,
          description: group.description,
          startDate: group.startDate,
          endDate: group.endDate,
          monthlyExpense: group.monthlyExpense,
          requiredMembers: group.requiredMembers,
          memberCount: group.users.length,
        })),
      })
    );
  } catch (err) {
    console.error("Failed to retrieve user details:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

module.exports = {
  sendFriendRequest,
  respondToFriendRequest,
  searchUsers,
  getFriendDetails,
};
