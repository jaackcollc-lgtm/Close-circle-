const { stripe } = require("../config/stripe");
const Payment = require("../models/Payment");
const { markPaymentPaid, notifyPaymentDue } = require("../utils/markPaymentPaid");
const Group = require("../models/Group");

/**
 * Handle Stripe webhook events
 * This is the recommended way to handle payment confirmations
 * as it's more reliable than polling payment intent status
 */
const handleWebhook = async (req, res) => {
  const sig = req.headers["stripe-signature"];
  const config = require("../config/envConfig");
  const webhookSecret = config.stripeWebhookSecret;

  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return res.status(400).send("Webhook signature verification failed");
  }

  // Handle the event. A processing error returns 500 so Stripe retries it.
  try {
    switch (event.type) {
      case "payment_intent.succeeded":
        await handlePaymentIntentSucceeded(event.data.object);
        break;
      case "payment_intent.payment_failed":
        await handlePaymentIntentFailed(event.data.object);
        break;
      default:
        console.log(`Unhandled event type: ${event.type}`);
    }
  } catch (err) {
    console.error(`Error handling ${event.type}:`, err);
    return res.status(500).json({ received: false });
  }

  // Return a response to acknowledge receipt of the event
  res.json({ received: true });
};

/**
 * Handle successful payment intent
 */
const handlePaymentIntentSucceeded = async (paymentIntent) => {
  const payment = await Payment.findOne({ paymentIntentId: paymentIntent.id });
  if (!payment) {
    console.log(`Payment record not found for payment intent: ${paymentIntent.id}`);
    return;
  }
  const result = await markPaymentPaid(payment, paymentIntent);
  if (!result.alreadyPaid) console.log(`Payment ${payment._id} marked as paid via webhook`);
};

/**
 * Handle failed payment intent
 */
const handlePaymentIntentFailed = async (paymentIntent) => {
  try {
    console.log("Payment intent failed:", paymentIntent.id);

    // Find the payment record
    const payment = await Payment.findOne({
      paymentIntentId: paymentIntent.id,
    });

    // A bank payment can fail days after it started: tell the member to pay again
    if (payment && !payment.paid) {
      await Payment.updateOne({ _id: payment._id }, { processing: false });
      const group = await Group.findById(payment.group).select("name");
      await notifyPaymentDue(payment.user, group?.name || "your circle", payment.amount);
    }
  } catch (error) {
    console.error("Error handling payment_intent.payment_failed:", error);
  }
};

module.exports = {
  handleWebhook,
};

