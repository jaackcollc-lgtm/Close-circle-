const express = require("express");
const router = express.Router();
const friendController = require("../controllers/friendController");
const authMiddleware = require("../middleware/authMiddleware");

router.post(
  "/send-request",
  authMiddleware,
  friendController.sendFriendRequest
);

router.post(
  "/respond-request",
  authMiddleware,
  friendController.respondToFriendRequest
);

router.get("/search", authMiddleware, friendController.searchUsers);

router.post(
  "/get-friend-details",
  authMiddleware,
  friendController.getFriendDetails
);

module.exports = router;
