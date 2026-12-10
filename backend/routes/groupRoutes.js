const express = require("express");
const router = express.Router();
const groupController = require("../controllers/groupController");
const authMiddleware = require("../middleware/authMiddleware");

router.post("/create", authMiddleware, groupController.createGroup);

router.post("/join", authMiddleware, groupController.joinGroup);

router.post("/invite-user", authMiddleware, groupController.inviteUserToGroup);

router.post(
  "/respond-join-request",
  authMiddleware,
  groupController.respondToGroupJoinRequest
);

router.get("/available", authMiddleware, groupController.getAvailableGroups);

router.post(
  "/start-payouts",
  authMiddleware,
  groupController.startGroupPayouts
);

router.get("/my-groups", authMiddleware, groupController.getUserGroups);

router.post("/swap-months", authMiddleware, groupController.swapUserMonths);

router.get(
  "/:groupId/recievers",
  authMiddleware,
  groupController.getGroupReceivers
);

router.get("/:groupId", authMiddleware, groupController.getGroupDetails);

router.post(
  "/handle-swap-request",
  authMiddleware,
  groupController.handleSwapRequest
);
router.post(
  "/update-description",
  authMiddleware,
  groupController.updateGroupDescription
);

router.post("/payout-settings", authMiddleware, groupController.updatePayoutSettings);

router.post("/leave", authMiddleware, groupController.leaveGroup);

router.post("/delete", authMiddleware, groupController.deleteGroup);

router.get("/:groupId/invite-code", authMiddleware, groupController.getGroupInviteCode);

router.post("/join-by-code", authMiddleware, groupController.joinGroupByInviteCode);

module.exports = router;
