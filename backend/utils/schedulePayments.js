const cron = require("node-cron");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const User = require("../models/User");
const { stripe, checkStripeCapabilities } = require("../config/stripe");
const { markPaymentPaid, notifyPaymentDue } = require("./markPaymentPaid");

const PLATFORM_FEE = 0.05;

const logger = {
  info: (msg, data) => console.log(`[CRON] ${new Date().toISOString()} INFO: ${msg}`, data || ""),
  warn: (msg, data) => console.warn(`[CRON] ${new Date().toISOString()} WARN: ${msg}`, data || ""),
  error: (msg, err) => console.error(`[CRON] ${new Date().toISOString()} ERROR: ${msg}`, err?.message || err || ""),
};

const getTodayRange = () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

// Create one member's contribution for today's recipient. If the member has a
// saved card we charge it straight away (they consented when saving it);
// otherwise — or if the charge needs 3-D Secure / is declined — the payment is
// left pending and the member is notified to pay from the app.
const collectContribution = async (group, member, recipient, dayStart) => {
  const amountCents = Math.round(group.monthlyExpense * 100);
  const params = {
    amount: amountCents,
    currency: "usd",
    payment_method_types: ["card", "us_bank_account"],
    transfer_data: { destination: recipient.stripeAccountId },
    application_fee_amount: Math.round(amountCents * PLATFORM_FEE),
    metadata: { groupId: group._id.toString(), userId: member._id.toString() },
  };
  if (member.stripeCustomerId) params.customer = member.stripeCustomerId;

  // Idempotency key: a cron re-run on the same day can never double-charge.
  const idempotencyKey = `contrib-${group._id}-${member._id}-${dayStart.toISOString().slice(0, 10)}`;
  const intent = await stripe.paymentIntents.create(params, { idempotencyKey });

  const payment = await Payment.create({
    user: member._id,
    group: group._id,
    month: dayStart,
    amount: group.monthlyExpense,
    paid: false,
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
  });

  if (member.stripeCustomerId && member.defaultPaymentMethodId) {
    try {
      const confirmed = await stripe.paymentIntents.confirm(intent.id, {
        payment_method: member.defaultPaymentMethodId,
        off_session: true,
      });
      if (confirmed.status === "succeeded") {
        await markPaymentPaid(payment, confirmed);
        logger.info(`Auto-charged ${member._id} for group ${group.name}`);
        return;
      }
      if (confirmed.status === "processing") {
        // Bank (ACH) payment: the webhook marks it paid when it clears
        await Payment.updateOne({ _id: payment._id }, { processing: true });
        logger.info(`Bank payment started for ${member._id} in group ${group.name}`);
        return;
      }
    } catch (err) {
      logger.warn(`Auto-charge failed for ${member._id} in group ${group.name}: ${err.message}`);
    }
  }
  await notifyPaymentDue(member._id, group.name, group.monthlyExpense);
};

// A payout date missed while the server was down is still collected if it is
// at most this many days old. Payment's unique (user, group, day) index and the
// Stripe idempotency key keep a re-run from charging anyone twice.
const CATCH_UP_DAYS = 3;

// Create contributions for every payout due today or in the last few days
const processPayoutsJob = async () => {
  try {
    const { start: todayStart, end: todayEnd } = getTodayRange();
    const windowStart = new Date(todayStart);
    windowStart.setDate(windowStart.getDate() - CATCH_UP_DAYS);

    // Only groups the admin has started (which requires the group to be full)
    const groups = await Group.find({
      payoutStarted: true,
      "payoutSchedule.payoutDate": { $gte: windowStart, $lte: todayEnd },
    });

    for (const group of groups) {
      if (group.users.length < group.requiredMembers) {
        logger.warn(`Skipping group ${group.name}: not full`);
        continue;
      }

      const due = group.payoutSchedule.filter(
        (s) => s.payoutDate && s.payoutDate >= windowStart && s.payoutDate <= todayEnd
      );
      for (const schedule of due) {
        const dayStart = new Date(schedule.payoutDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setHours(23, 59, 59, 999);

        const recipient = await User.findById(schedule.user);
        if (!recipient?.stripeAccountId) {
          logger.warn(`Skipping group ${group.name}: recipient has no Stripe account`);
          continue;
        }
        if (!(await checkStripeCapabilities(recipient.stripeAccountId))) {
          logger.warn(`Skipping group ${group.name}: recipient Stripe account not ready`);
          continue;
        }

        for (const memberId of group.users) {
          // The recipient receives, they don't pay
          if (memberId.toString() === recipient._id.toString()) continue;

          const existingPayment = await Payment.findOne({
            user: memberId,
            group: group._id,
            month: { $gte: dayStart, $lte: dayEnd },
          });
          if (existingPayment) continue;

          try {
            const member = await User.findById(memberId);
            if (!member) continue;
            await collectContribution(group, member, recipient, dayStart);
          } catch (err) {
            // Continue to next member — don't let one failure block others
            logger.error(`Failed to collect from ${memberId} in group ${group.name}`, err);
          }
        }
      }
    }
  } catch (err) {
    logger.error("processPayoutsJob failed", err);
  }
};

const schedulePaymentJobs = () => {
  // Process payouts once per day at 8am UTC
  cron.schedule("0 8 * * *", processPayoutsJob, { timezone: "UTC" });
  // Catch up right away after a restart instead of waiting for tomorrow 08:00
  processPayoutsJob();
  logger.info("Payment cron job scheduled (daily at 08:00 UTC, plus a catch-up run at startup)");
};

module.exports = schedulePaymentJobs;
module.exports.processPayoutsJob = processPayoutsJob;
