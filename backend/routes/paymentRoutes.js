const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const paymentController = require("../controllers/paymentController");
const webhookController = require("../controllers/webhookController");

router.post("/confirm-payment", authMiddleware, paymentController.confirmPayment);
router.post("/confirm-group-payment", authMiddleware, paymentController.confirmGroupPayment);
router.post("/pay", authMiddleware, paymentController.payWithSavedMethod);
router.get("/payments-due", authMiddleware, paymentController.getPaymentsForUser);
router.get("/timeline", authMiddleware, paymentController.getPaymentsByGroupId);
router.post("/save-payment-method", authMiddleware, paymentController.savePaymentMethod);
router.post("/confirm-saved-payment-method", authMiddleware, paymentController.confirmSavedPaymentMethod);
router.get("/saved-payment-methods", authMiddleware, paymentController.getSavedPaymentMethods);

// Stripe calls this directly — authenticated by signature, not JWT
router.post("/webhook", webhookController.handleWebhook);

module.exports = router;
