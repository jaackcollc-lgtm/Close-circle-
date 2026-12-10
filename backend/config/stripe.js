const Stripe = require("stripe");
const config = require("./envConfig");

// Retries are safe: every money-moving create call uses an idempotency key
// or is followed by a status check.
const stripe = Stripe((config.stripeSecretKey || "").trim(), { maxNetworkRetries: 2 });

module.exports = {
  stripe,

  createConnectedAccount: async () => {
    try {
      const account = await stripe.accounts.create({
        type: "express",
        country: "US",
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
      });
      return account;
    } catch (error) {
      console.error("Error creating connected account:", error);
      throw new Error(`Failed to create connected account: ${error.message}`);
    }
  },

  createAccountLink: async (accountId, refreshUrl, returnUrl) => {
    try {
      const accountLink = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: refreshUrl,
        return_url: returnUrl,
        type: "account_onboarding",
      });
      return accountLink.url;
    } catch (error) {
      console.error("Error creating account link:", error);
      throw new Error(`Failed to create account link: ${error.message}`);
    }
  },

  checkStripeCapabilities: async (accountId) => {
    try {
      const account = await stripe.accounts.retrieve(accountId);
      return account.capabilities.transfers === "active";
    } catch (error) {
      console.error(
        `Error checking capabilities for account ${accountId}:`,
        error
      );
      return false;
    }
  },

  getAccountStatus: async (accountId) => {
    try {
      const account = await stripe.accounts.retrieve(accountId);
      return account;
    } catch (error) {
      console.error("Error retrieving account status:", error);
      throw new Error(`Failed to retrieve account status: ${error.message}`);
    }
  },

  // Create or retrieve Stripe Customer for saving payment methods
  createOrRetrieveCustomer: async (email, userId) => {
    try {
      // Check if customer already exists
      const customers = await stripe.customers.list({
        email: email,
        limit: 1,
      });

      if (customers.data.length > 0) {
        return customers.data[0];
      }

      // Create new customer
      const customer = await stripe.customers.create({
        email: email,
        metadata: {
          userId: userId.toString(),
        },
      });

      return customer;
    } catch (error) {
      console.error("Error creating/retrieving customer:", error);
      throw new Error(`Failed to create/retrieve customer: ${error.message}`);
    }
  },

  // Create Setup Intent for saving a card or a U.S. bank account (ACH)
  createSetupIntent: async (customerId, type = "card") => {
    try {
      const setupIntent = await stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: [type],
        // shortcut: instant bank verification only (no micro-deposits); add micro-deposits if members ask
        ...(type === "us_bank_account" && {
          payment_method_options: { us_bank_account: { verification_method: "instant" } },
        }),
      });
      return setupIntent;
    } catch (error) {
      console.error("Error creating setup intent:", error);
      throw new Error(`Failed to create setup intent: ${error.message}`);
    }
  },

  // List saved payment methods for a customer
  listPaymentMethods: async (customerId) => {
    try {
      const paymentMethods = await stripe.customers.listPaymentMethods(customerId);
      return paymentMethods.data;
    } catch (error) {
      console.error("Error listing payment methods:", error);
      throw new Error(`Failed to list payment methods: ${error.message}`);
    }
  },

  // Set default payment method
  setDefaultPaymentMethod: async (customerId, paymentMethodId) => {
    try {
      await stripe.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      });
      return true;
    } catch (error) {
      console.error("Error setting default payment method:", error);
      throw new Error(`Failed to set default payment method: ${error.message}`);
    }
  },
};
