const { stripe } = require("../config/stripe");
const Payment = require("../models/Payment");
const User = require("../models/User");
const formatResponse = require("../utils/responseFormatter");
const { markPaymentPaid } = require("../utils/markPaymentPaid");
const { isValidId } = require("../utils/validation");



// Shared by the two confirm endpoints: verify ownership + Stripe status, then
// record the payment once.
const confirmOwnPayment = async (res, payment, userId) => {
  if (!payment) {
    return res.status(404).json(formatResponse("Payment record not found"));
  }
  // SECURITY: users may only confirm their own payments
  if (payment.user.toString() !== userId) {
    return res.status(403).json(formatResponse("Not authorized to confirm this payment"));
  }
  const paymentIntent = await stripe.paymentIntents.retrieve(payment.paymentIntentId);
  // SECURITY: never mark a payment as paid unless Stripe says it succeeded
  if (paymentIntent.status !== "succeeded") {
    return res.status(400).json({
      message: "Payment not succeeded",
      paymentIntentStatus: paymentIntent.status,
    });
  }
  const result = await markPaymentPaid(payment, paymentIntent);
  return res.status(200).json(
    formatResponse(result.alreadyPaid ? "Payment already confirmed" : "Payment confirmed", {
      paymentId: payment._id,
    })
  );
};

// Confirm a group payment by our Payment id (after client-side confirmation)
const confirmGroupPayment = async (req, res) => {
  const { paymentId } = req.body;
  if (!isValidId(paymentId)) {
    return res.status(400).json(formatResponse("A valid paymentId is required"));
  }
  try {
    const payment = await Payment.findById(paymentId);
    return await confirmOwnPayment(res, payment, req.user.userId);
  } catch (error) {
    console.error("Error confirming payment:", error);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// Confirm a group payment by its Stripe PaymentIntent id
const confirmPayment = async (req, res) => {
  const { paymentIntentId } = req.body;
  if (typeof paymentIntentId !== "string" || !paymentIntentId.startsWith("pi_")) {
    return res.status(400).json(formatResponse("A valid paymentIntentId is required"));
  }
  try {
    const payment = await Payment.findOne({ paymentIntentId });
    return await confirmOwnPayment(res, payment, req.user.userId);
  } catch (error) {
    console.error("Error confirming payment:", error);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// Pay a due group payment with the user's saved default card. Confirms the
// PaymentIntent server-side; if the bank requires 3-D Secure the client gets
// back { requiresAction, clientSecret } and finishes with stripe.handleNextAction.
const payWithSavedMethod = async (req, res) => {
  const userId = req.user.userId;
  const { paymentId } = req.body;

  if (!isValidId(paymentId)) {
    return res.status(400).json(formatResponse("A valid paymentId is required"));
  }

  try {
    const payment = await Payment.findById(paymentId);
    if (!payment) return res.status(404).json(formatResponse("Payment record not found"));
    if (payment.user.toString() !== userId) {
      return res.status(403).json(formatResponse("Not authorized to pay this payment"));
    }
    if (payment.paid) return res.status(400).json(formatResponse("This payment is already paid"));

    const user = await User.findById(userId);
    if (!user?.stripeCustomerId || !user?.defaultPaymentMethodId) {
      return res.status(400).json(formatResponse("Add a card or bank account in Payment Methods first"));
    }

    let intent = await stripe.paymentIntents.retrieve(payment.paymentIntentId);
    if (intent.status !== "succeeded") {
      // A PaymentMethod saved to a Customer can only be used on an intent
      // that belongs to the same Customer.
      if (intent.status === "requires_payment_method" || intent.status === "requires_confirmation") {
        const method = await stripe.paymentMethods.retrieve(user.defaultPaymentMethodId);
        intent = await stripe.paymentIntents.update(intent.id, {
          customer: user.stripeCustomerId,
          payment_method: user.defaultPaymentMethodId,
        });
        // A bank account charges under the mandate it was saved with (off_session);
        // a card stays on-session so the bank can ask for 3-D Secure.
        intent = await stripe.paymentIntents.confirm(intent.id, { off_session: method.type === "us_bank_account" });
      }
    }

    if (intent.status === "requires_action") {
      return res.status(200).json(
        formatResponse("Additional authentication required", {
          requiresAction: true,
          clientSecret: intent.client_secret,
        })
      );
    }
    if (intent.status === "processing") {
      await Payment.updateOne({ _id: payment._id }, { processing: true });
      // Bank payments clear in a few business days; the webhook marks it paid
      return res.status(200).json(formatResponse("Bank payment started. It clears in about 4 business days.", { processing: true }));
    }
    if (intent.status !== "succeeded") {
      return res.status(400).json(formatResponse(`Payment not completed (${intent.status})`));
    }

    await markPaymentPaid(payment, intent);
    return res.status(200).json(formatResponse("Payment complete", { paymentId: payment._id }));
  } catch (error) {
    console.error("payWithSavedMethod error:", error);
    if (error.type === "StripeCardError") {
      return res.status(400).json(formatResponse(error.message || "Card was declined"));
    }
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// Get all payments due for a user
const getPaymentsForUser = async (req, res) => {
  const { userId } = req.user;

  try {
    const paymentsDue = await Payment.find({
      user: userId,
      paid: false,
      processing: { $ne: true },
    })
      .select("group month amount paid")
      .populate("group", "name");

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({
      message: "Payments due fetched successfully",
      data: {
        paymentsDue,
      },
    });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: "Internal Server Error" });
  }
};

const getPaymentsByGroupId = async (req, res) => {
  const { groupId } = req.query;
  const userId = req.user.userId;

  if (!isValidId(groupId)) {
    return res.status(400).json({ 
      message: "Group ID is required",
      payments: [] 
    });
  }

  try {
    // PRIVACY: only members (or the admin) of a group may see its payment timeline
    const group = await require("../models/Group").findById(groupId);
    if (!group) {
      return res.status(404).json({
        message: "Group not found",
        payments: [],
      });
    }

    const isMember =
      group.users.some((u) => u.toString() === userId) ||
      group.admin.toString() === userId;
    if (!isMember) {
      return res.status(403).json({
        message: "You must be a member of this group to view its payments",
        payments: [],
      });
    }

    const payments = await Payment.find({ group: groupId })
      .populate("user", "username email profilePicture")
      .select("month amount paid paymentIntentId")
      .sort({ month: -1 });

    // Return empty array if no payments found (not an error)
    res.status(200).json({ 
      message: "Payments retrieved successfully",
      payments: payments || [] 
    });
  } catch (error) {
    console.error("Error fetching payments:", error);
    res
      .status(500)
      .json({ 
        message: "Internal Server Error",
        payments: []
      });
  }
};


// Save payment method (card) for a user
const savePaymentMethod = async (req, res) => {
  const userId = req.user.userId;

  try {
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json(formatResponse("User not found"));
    }

    // Create or retrieve Stripe Customer
    const {
      createOrRetrieveCustomer,
      createSetupIntent,
    } = require("../config/stripe");

    let customer;
    if (!user.stripeCustomerId) {
      customer = await createOrRetrieveCustomer(user.email, userId);
      user.stripeCustomerId = customer.id;
      await user.save();
    } else {
      // Verify customer still exists
      try {
        customer = await stripe.customers.retrieve(user.stripeCustomerId);
      } catch (error) {
        // Customer doesn't exist, create new one
        customer = await createOrRetrieveCustomer(user.email, userId);
        user.stripeCustomerId = customer.id;
        await user.save();
      }
    }

    // Create Setup Intent for saving payment method
    const type = req.body?.type === "us_bank_account" ? "us_bank_account" : "card";
    const setupIntent = await createSetupIntent(customer.id, type);

    res.status(200).json(
      formatResponse("Setup intent created", {
        clientSecret: setupIntent.client_secret,
        setupIntentId: setupIntent.id,
      })
    );
  } catch (error) {
    console.error("Error saving payment method:", error);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

// Confirm and save payment method after setup intent succeeds
const confirmSavedPaymentMethod = async (req, res) => {
  const userId = req.user.userId;
  const { setupIntentId } = req.body;

  if (typeof setupIntentId !== "string" || !setupIntentId.startsWith("seti_")) {
    return res.status(400).json(formatResponse("A valid setupIntentId is required"));
  }

  try {
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json(formatResponse("User not found"));
    }

    // Retrieve setup intent
    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);

    // SECURITY: the setup intent must belong to this user's Stripe customer
    if (!user.stripeCustomerId || setupIntent.customer !== user.stripeCustomerId) {
      return res.status(403).json(formatResponse("Not authorized to use this setup intent"));
    }

    if (setupIntent.status !== "succeeded") {
      return res
        .status(400)
        .json(formatResponse("Setup intent not succeeded"));
    }

    const paymentMethodId = setupIntent.payment_method;

    // The newest card becomes the default
    {
      const { setDefaultPaymentMethod } = require("../config/stripe");
      await setDefaultPaymentMethod(user.stripeCustomerId, paymentMethodId);
      user.defaultPaymentMethodId = paymentMethodId;
      await user.save();
    }

    res.status(200).json(
      formatResponse("Payment method saved successfully", {
        paymentMethodId: paymentMethodId,
      })
    );
  } catch (error) {
    console.error("Error confirming payment method:", error);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

// Get user's saved payment methods
const getSavedPaymentMethods = async (req, res) => {
  const userId = req.user.userId;

  try {
    const user = await User.findById(userId);
    if (!user || !user.stripeCustomerId) {
      return res.status(200).json(
        formatResponse("No saved payment methods", {
          paymentMethods: [],
        })
      );
    }

    const { listPaymentMethods } = require("../config/stripe");
    const paymentMethods = await listPaymentMethods(user.stripeCustomerId);

    res.status(200).json(
      formatResponse("Payment methods retrieved", {
        paymentMethods: paymentMethods.map((pm) => ({
          id: pm.id,
          type: pm.type,
          card: pm.card
            ? {
                brand: pm.card.brand,
                last4: pm.card.last4,
                expMonth: pm.card.exp_month,
                expYear: pm.card.exp_year,
              }
            : null,
          bank: pm.us_bank_account
            ? { name: pm.us_bank_account.bank_name, last4: pm.us_bank_account.last4 }
            : null,
          isDefault: pm.id === user.defaultPaymentMethodId,
        })),
      })
    );
  } catch (error) {
    console.error("Error getting payment methods:", error);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};


module.exports = {
  confirmPayment,
  confirmGroupPayment,
  payWithSavedMethod,
  getPaymentsForUser,
  getPaymentsByGroupId,
  savePaymentMethod,
  confirmSavedPaymentMethod,
  getSavedPaymentMethods,
};
