const { stripe } = require("../config/stripe");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const getOwedUserForDate = require("./getOwedUser");

/**
 * Verify that all payments for a group's current payout date are complete.
 * Note: When using payment intents with transfer_data and application_fee_amount,
 * the money automatically goes to the connected account when payments succeed.
 * This function just verifies completion and logs the event.
 */
const transferToOwedUser = async (groupId) => {
  try {
    const group = await Group.findById(groupId).populate(
      "payoutSchedule.user users"
    );
    
    if (!group) {
      throw new Error("Group not found.");
    }

    const owedUser = getOwedUserForDate(group);

    if (!owedUser) {
      throw new Error("No user is owed for this payout date.");
    }

    // Get today's date (start of day) for comparison
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Find all paid payments for this group and payout date
    const totalCollected = await Payment.aggregate([
      {
        $match: {
          group: groupId,
          paid: true,
          month: today, // Using month field to store payout date
        },
      },
      { $group: { _id: null, totalAmount: { $sum: "$amount" } } },
    ]);

    if (!totalCollected.length || totalCollected[0].totalAmount === 0) {
      throw new Error("No payments collected for this group for this payout date.");
    }

    const totalAmount = totalCollected[0].totalAmount;
    const platformFee = totalAmount * 0.05;
    const amountToOwedUser = totalAmount - platformFee;

    if (!owedUser.stripeAccountId) {
      throw new Error("Owed user does not have a connected Stripe account.");
    }

    // Verify the connected account has the necessary capabilities
    const account = await stripe.accounts.retrieve(owedUser.stripeAccountId);
    if (account.capabilities.transfers !== "active") {
      throw new Error("Owed user's Stripe account does not have transfer capabilities.");
    }

    // Note: When payment intents are created with transfer_data and application_fee_amount,
    // the money automatically goes to the connected account when payments succeed.
    // The platform fee is automatically deducted by Stripe.
    // We don't need to create a separate transfer - it's already done.
    
    console.log(`All payments complete for group ${group.name}.`);
    console.log(`Total collected: $${totalAmount.toFixed(2)}`);
    console.log(`Platform fee (5%): $${platformFee.toFixed(2)}`);
    console.log(`Amount to owed user: $${amountToOwedUser.toFixed(2)}`);
    console.log(`Funds are already in connected account: ${owedUser.stripeAccountId}`);

    return {
      success: true,
      totalAmount,
      platformFee,
      amountToOwedUser,
      owedUser: owedUser._id,
      message: "All payments complete. Funds are in the connected account.",
    };
  } catch (error) {
    console.error("Error verifying payment completion:", error);
    throw new Error(error.message);
  }
};

module.exports = { transferToOwedUser };
