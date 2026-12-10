const express = require("express");
const router = express.Router();
const chatController = require("../controllers/chatController");
const authMiddleware = require("../middleware/authMiddleware");

router.get(
  "/group/:groupId",
  authMiddleware,
  chatController.getGroupChatEvents
);

router.post(
  "/group/:groupId/sendMessage",
  authMiddleware,
  chatController.sendMessageToGroup
);

module.exports = router;
