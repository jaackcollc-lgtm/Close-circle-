// routes/userRoutes.js
const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const authMiddleware = require("../middleware/authMiddleware");
const upload = require("../middleware/multerSetup"); // Import your Multer setup

router.put(
  "/setDetails",
  authMiddleware,
  upload.single("profilePicture"),
  userController.setDetails
);

router.get("/getDetails", authMiddleware, userController.getUserDetails);

router.get("/currencies", authMiddleware, userController.getCurrencies);

router.get("/search", authMiddleware, userController.searchUsers);

// In your routes file:
router.put("/updatePassword", authMiddleware, userController.updatePassword);

router.get("/friends", authMiddleware, userController.getFriends);

router.post(
  "/create-onboarding-link",
  authMiddleware,
  userController.createOnboardingLink
);

router.post(
  "/get-stripe-details",
  authMiddleware,
  userController.getStripeAccountDetails
);

router.post(
  "/update-profile-from-stripe",
  authMiddleware,
  userController.updateProfileFromStripe
);

router.post(
  "/complete-onboarding",
  authMiddleware,
  userController.completeOnboarding
);

router.post("/invite", authMiddleware, userController.inviteUser);

router.post("/remove-friend", authMiddleware, userController.removeFriend);

module.exports = router;
