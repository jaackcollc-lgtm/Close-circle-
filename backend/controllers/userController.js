const User = require("../models/User");
const FriendRequest = require("../models/FriendRequest");
const formatResponse = require("../utils/responseFormatter");
const {
  stripe,
  createConnectedAccount,
  createAccountLink,
  getAccountStatus,
} = require("../config/stripe");
const config = require("../config/envConfig");
const { escapeRegex, maskEmail } = require("../utils/validation");
const CURRENCIES = require("../utils/currencies");
const { normalizeInterests, PAY_FREQUENCIES } = require("../utils/budget");

const setDetails = async (req, res) => {
  const userId = req.user.userId;
  // NOTE: stripeAccountId is intentionally NOT accepted from the client —
  // it is created server-side via /user/create-onboarding-link. Accepting it
  // here would let a user redirect group payouts to any Stripe account.
  const {
    phone, dateOfBirth, address, privacyConsent,
    termsAndConditions, country, gender, fullName, homeCurrency, interests, payday,
  } = req.body;

  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json(formatResponse("User not found"));

    if (phone && phone.trim() !== user.phone) {
      const taken = await User.findOne({ phone: phone.trim(), _id: { $ne: userId } });
      if (taken) return res.status(400).json(formatResponse("That phone number is already in use"));
      user.phone = phone.trim();
    }
    if (country) user.country = country;
    if (payday !== undefined) {
      if (payday === null || payday.frequency === "") {
        user.payday = undefined;
      } else {
        const anchor = new Date(payday.anchor);
        if (!PAY_FREQUENCIES.includes(payday.frequency) || isNaN(anchor.getTime())) {
          return res.status(400).json(formatResponse("Pick how often you're paid and a recent payday"));
        }
        user.payday = { frequency: payday.frequency, anchor };
      }
    }
    if (interests !== undefined) {
      const tags = normalizeInterests(interests);
      if (tags === null) return res.status(400).json(formatResponse("Interests must be a list of tags"));
      user.interests = tags;
    }
    if (homeCurrency !== undefined) {
      if (homeCurrency === "" || homeCurrency === null) {
        user.homeCurrency = undefined;
      } else if (CURRENCIES.some((c) => c.code === homeCurrency)) {
        user.homeCurrency = homeCurrency;
      } else {
        return res.status(400).json(formatResponse("Unsupported currency"));
      }
    }
    if (gender) user.gender = gender;
    if (fullName) user.fullName = fullName;
    if (dateOfBirth) user.dateOfBirth = dateOfBirth;
    if (address) user.address = address;
    if (privacyConsent !== undefined) user.privacyConsent = privacyConsent;
    if (termsAndConditions !== undefined) user.termsAndConditions = termsAndConditions;

    // Profile picture: multipart upload (req.file) or a base64 data URL in
    // the JSON body (what the web app sends). Only small JPEG/PNG/WebP.
    if (req.file) {
      const base64 = req.file.buffer.toString("base64");
      const mimeType = req.file.mimetype;
      user.profilePicture = `data:${mimeType};base64,${base64}`;
    } else if (req.body.profilePicture !== undefined) {
      const pic = req.body.profilePicture;
      const ok =
        typeof pic === "string" &&
        /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(pic) &&
        pic.length <= 2.8 * 1024 * 1024; // ~2MB image once decoded
      if (!ok) {
        return res.status(400).json(formatResponse("Profile picture must be a JPEG, PNG or WebP under 2MB"));
      }
      user.profilePicture = pic;
    }

    await user.save();
    return res.status(200).json(formatResponse("User details updated successfully", user));
  } catch (error) {
    console.error("setDetails error:", error);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getUserDetails = async (req, res) => {
  try {
    const userId = req.user.userId;
    const user = await User.findById(userId)
      .populate("friends", "username profilePicture email")
      .populate({ path: "groups", populate: { path: "users", select: "username profilePicture" } })
      .exec();

    if (!user) return res.status(404).json(formatResponse("User not found"));

    const sentFriendRequests = await FriendRequest.find({
      sender: userId,
      status: "pending",
    }).populate("receiver", "username profilePicture");

    let stripeAccountInfo = {};
    if (user.stripeAccountId) {
      try {
        const account = await stripe.accounts.retrieve(user.stripeAccountId);
        stripeAccountInfo = {
          chargesEnabled: account.charges_enabled,
          payoutsEnabled: account.payouts_enabled,
          country: account.country,
        };
      } catch (err) {
        console.error("Stripe account retrieve error:", err.message);
      }
    }

    res.status(200).json(
      formatResponse("User details retrieved successfully", {
        userId: user._id,
        username: user.username,
        email: user.email,
        totalAmount: user.totalAmount,
        profilePicture: user.profilePicture,
        groups: user.groups,
        friends: user.friends,
        dateOfBirth: user.dateOfBirth,
        fullName: user.fullName,
        phone: user.phone,
        country: user.country,
        homeCurrency: user.homeCurrency,
        interests: user.interests || [],
        payday: user.payday?.frequency ? user.payday : null,
        gender: user.gender,
        address: user.address,
        privacyConsent: user.privacyConsent,
        stripeAccountId: user.stripeAccountId,
        stripeAccountInfo,
        sentFriendRequests: sentFriendRequests.map((r) => ({
          receiverId: r.receiver._id,
          username: r.receiver.username,
          profilePicture: r.receiver.profilePicture,
        })),
      })
    );
  } catch (error) {
    console.error("getUserDetails error:", error);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const updatePassword = async (req, res) => {
  const userId = req.user.userId;
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json(formatResponse("Current and new password are required"));
  }
  if (newPassword.length < 8) {
    return res.status(400).json(formatResponse("New password must be at least 8 characters"));
  }

  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json(formatResponse("User not found"));

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) return res.status(400).json(formatResponse("Current password is incorrect"));

    user.password = newPassword;
    await user.save();
    return res.status(200).json(formatResponse("Password updated successfully"));
  } catch (error) {
    console.error("updatePassword error:", error);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const searchUsers = async (req, res) => {
  const query = typeof req.query.query === "string" ? req.query.query : "";
  const userId = req.user.userId;

  if (!query || query.trim().length < 2) {
    return res.status(400).json(formatResponse("Search query must be at least 2 characters"));
  }

  try {
    const currentUser = await User.findById(userId).select("friends");
    const friendIds = new Set(currentUser.friends.map((f) => f.toString()));

    const users = await User.find({
      $or: [
        { username: { $regex: escapeRegex(query.trim()), $options: "i" } },
        { email: query.trim().toLowerCase() },
      ],
      _id: { $ne: userId },
    }).select("username email profilePicture").limit(20);

    const sentRequests = await FriendRequest.find({ sender: userId, status: "pending" }).select("receiver");
    const sentIds = new Set(sentRequests.map((r) => r.receiver.toString()));

    const results = users.map((u) => ({
      _id: u._id,
      username: u.username,
      email: maskEmail(u.email),
      profilePicture: u.profilePicture,
      isFriend: friendIds.has(u._id.toString()),
      isFriendRequestSent: sentIds.has(u._id.toString()),
    }));

    res.status(200).json(formatResponse("Users retrieved successfully", results));
  } catch (err) {
    console.error("searchUsers error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getFriends = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).populate("friends", "username email profilePicture");
    if (!user) return res.status(404).json(formatResponse("User not found"));
    res.status(200).json(formatResponse("Friends retrieved successfully", user.friends));
  } catch (err) {
    console.error("getFriends error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const removeFriend = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { friendId } = req.body;

    if (!friendId) return res.status(400).json(formatResponse("Friend ID is required"));

    const [user, friend] = await Promise.all([User.findById(userId), User.findById(friendId)]);
    if (!user) return res.status(404).json(formatResponse("User not found"));
    if (!friend) return res.status(404).json(formatResponse("Friend not found"));

    user.friends = user.friends.filter((id) => id.toString() !== friendId);
    friend.friends = friend.friends.filter((id) => id.toString() !== userId);
    await Promise.all([user.save(), friend.save()]);

    res.status(200).json(formatResponse("Friend removed successfully"));
  } catch (err) {
    console.error("removeFriend error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const createOnboardingLink = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json(formatResponse("User not found"));

    if (!user.stripeAccountId) {
      const account = await createConnectedAccount();
      user.stripeAccountId = account.id;
      await user.save();
    }

    const successUrl = `${config.frontendUrl}/onboarding/complete`;
    const cancelUrl = `${config.frontendUrl}/onboarding/complete`;
    const url = await createAccountLink(user.stripeAccountId, successUrl, cancelUrl);

    return res.status(200).json(formatResponse("Onboarding link created", { url }));
  } catch (error) {
    console.error("createOnboardingLink error:", error);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getStripeAccountDetails = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId);
    if (!user?.stripeAccountId) {
      return res.status(404).json(formatResponse("Stripe account not found"));
    }
    const account = await getAccountStatus(user.stripeAccountId);
    res.status(200).json(formatResponse("Stripe account details retrieved", {
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      requirementsDue: account.requirements?.currently_due || [],
      country: account.country,
    }));
  } catch (error) {
    console.error("getStripeAccountDetails error:", error);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const updateProfileFromStripe = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId);
    if (!user?.stripeAccountId) {
      return res.status(404).json(formatResponse("Stripe account not found"));
    }

    const account = await getAccountStatus(user.stripeAccountId);
    const { individual } = account;
    if (!individual) {
      return res.status(400).json(formatResponse("No individual data on Stripe account"));
    }

    if (individual.first_name || individual.last_name) {
      user.fullName = `${individual.first_name || ""} ${individual.last_name || ""}`.trim();
    }
    if (individual.phone) user.phone = individual.phone;
    if (individual.address) {
      const a = individual.address;
      user.address = [a.line1, a.city, a.state, a.postal_code].filter(Boolean).join(", ");
    }
    if (individual.dob) {
      const { year, month, day } = individual.dob;
      user.dateOfBirth = new Date(year, month - 1, day);
    }

    await user.save();
    res.status(200).json(formatResponse("Profile updated from Stripe", user));
  } catch (error) {
    console.error("updateProfileFromStripe error:", error);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const completeOnboarding = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId);
    if (!user?.stripeAccountId) {
      return res.status(404).json(formatResponse("Stripe account not found"));
    }

    const account = await getAccountStatus(user.stripeAccountId);
    const { individual } = account;

    if (individual?.first_name || individual?.last_name) {
      user.fullName = `${individual.first_name || ""} ${individual.last_name || ""}`.trim();
    }
    if (individual?.phone) user.phone = individual.phone;
    if (individual?.address) {
      const a = individual.address;
      user.address = [a.line1, a.city, a.state, a.postal_code].filter(Boolean).join(", ");
    }
    if (individual?.dob) {
      const { year, month, day } = individual.dob;
      user.dateOfBirth = new Date(year, month - 1, day);
    }

    await user.save();
    return res.status(200).json(formatResponse("Onboarding complete", user));
  } catch (error) {
    console.error("completeOnboarding error:", error);
    return res.status(500).json(formatResponse("Failed to complete onboarding"));
  }
};

const inviteUser = async (req, res) => {
  try {
    const userId = req.user.userId;
    const inviteLink = `${config.frontendUrl}/auth/signup?ref=${userId}`;
    res.status(200).json(formatResponse("Invite link generated", { inviteLink }));
  } catch (err) {
    console.error("inviteUser error:", err);
    return res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getCurrencies = (req, res) =>
  res.status(200).json(formatResponse("Supported currencies", CURRENCIES));

module.exports = {
  getCurrencies,
  setDetails,
  getUserDetails,
  searchUsers,
  getFriends,
  removeFriend,
  createOnboardingLink,
  getStripeAccountDetails,
  updateProfileFromStripe,
  completeOnboarding,
  updatePassword,
  inviteUser,
};
