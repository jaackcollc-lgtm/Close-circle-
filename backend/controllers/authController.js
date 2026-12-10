const User = require("../models/User");
const formatResponse = require("../utils/responseFormatter");
const generateToken = require("../utils/tokenGenerator");
const config = require("../config/envConfig");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const GroupJoinRequest = require("../models/GroupJoinRequest");
const Event = require("../models/Event");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const { isValidId } = require("../utils/validation");

// Phone verification turns on by itself once Twilio is configured, so a
// launch can't forget it and a dev box without Twilio can still sign up.
const verificationEnabled = () => !!process.env.TWILIO_ACCOUNT_SID;

// Cryptographically secure 6-digit OTP (Math.random is predictable)
const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

const MAX_OTP_ATTEMPTS = 5;

// Checks a submitted code. After MAX_OTP_ATTEMPTS wrong guesses the code is
// burned, so a 6-digit code can't be brute-forced. Returns an error message
// or null when the code is valid.
const checkOtp = async (user, code) => {
  if (!user.otp || !user.otpExpires || user.otpExpires < Date.now()) {
    return "Code has expired. Please request a new one.";
  }
  if ((user.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
    return "Too many incorrect attempts. Please request a new code.";
  }
  const a = Buffer.from(String(code));
  const b = Buffer.from(user.otp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    user.otpAttempts = (user.otpAttempts || 0) + 1;
    await user.save();
    return "Invalid code";
  }
  return null;
};

const issueOtp = (user) => {
  const otp = generateOTP();
  user.otp = otp;
  user.otpExpires = Date.now() + 10 * 60 * 1000;
  user.otpAttempts = 0;
  return otp;
};

// ─── SIGNUP ───────────────────────────────────────────────────────────────────
const signup = async (req, res) => {
  const { username, password, email, phone } = req.body;

  if (
    typeof username !== "string" || typeof password !== "string" ||
    typeof email !== "string" || typeof phone !== "string" ||
    !username.trim() || !password || !email.trim() || !phone.trim()
  ) {
    return res.status(400).json(formatResponse("Username, password, email, and phone number are required"));
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json(formatResponse("Password must be 8–128 characters"));
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json(formatResponse("Please enter a valid email address"));
  }
  if (!/^\+?[0-9\s\-()]{8,20}$/.test(phone.trim())) {
    return res.status(400).json(formatResponse("Please enter a valid phone number with country code"));
  }

  try {
    const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingEmail) {
      return res.status(400).json(formatResponse("An account with this email already exists"));
    }

    const existingPhone = await User.findOne({ phone: phone.trim() });
    if (existingPhone) {
      return res.status(400).json(formatResponse("An account with this phone number already exists"));
    }

    const user = new User({
      username: username.trim(),
      password,
      email: email.toLowerCase().trim(),
      phone: phone.trim(),
      isVerified: !verificationEnabled(),
    });

    await user.save();

    // If verification is enabled, send OTP and return userId
    if (verificationEnabled()) {
      const otp = issueOtp(user);
      user.isVerified = false;
      await user.save();

      try {
        const sendSMS = require("../utils/sendSMS");
        await sendSMS(phone.trim(), `Your CloseCircle verification code is: ${otp}. Expires in 10 minutes.`);
      } catch (smsErr) {
        console.error("SMS send error:", smsErr.message);
      }

      return res.status(201).json(
        formatResponse("Account created. Please check your phone for a 6-digit verification code.", {
          userId: user._id,
          phone: phone.trim(),
          requiresVerification: true,
        })
      );
    }

    // Verification disabled — log straight in
    const token = generateToken(user);
    return res.status(201).json(
      formatResponse("Account created successfully. Welcome to CloseCircle!", {
        userId: user._id,
        token,
        requiresVerification: false,
      })
    );
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── VERIFY OTP ───────────────────────────────────────────────────────────────
const verifyOTP = async (req, res) => {
  const { userId, otp } = req.body;

  if (!isValidId(userId) || !otp) {
    return res.status(400).json(formatResponse("User ID and OTP are required"));
  }

  try {
    const user = await User.findById(userId).select("+otp +otpExpires +otpAttempts");
    if (!user) return res.status(400).json(formatResponse("Invalid verification code"));

    // SECURITY: never hand out a token without the code — the userId alone
    // is not a secret.
    if (user.isVerified) {
      return res.status(400).json(formatResponse("Account already verified. Please log in."));
    }

    const otpError = await checkOtp(user, otp);
    if (otpError) return res.status(400).json(formatResponse(otpError));

    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpAttempts = 0;
    await user.save();

    const token = generateToken(user);
    res.status(200).json(formatResponse("Phone verified successfully", { token }));
  } catch (err) {
    console.error("OTP verification error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── RESEND OTP ───────────────────────────────────────────────────────────────
const resendOTP = async (req, res) => {
  const { phone, email } = req.body;
  if (!phone && !email) {
    return res.status(400).json(formatResponse("Phone number or email is required"));
  }
  try {
    const user = typeof phone === "string"
      ? await User.findOne({ phone: phone.trim() })
      : await User.findOne({ email: String(email).toLowerCase().trim() });

    if (!user) return res.status(404).json(formatResponse("User not found"));
    if (user.isVerified) return res.status(400).json(formatResponse("Account is already verified"));

    const otp = issueOtp(user);
    await user.save();

    const sendSMS = require("../utils/sendSMS");
    await sendSMS(user.phone, `Your new CloseCircle verification code is: ${otp}. Expires in 10 minutes.`);

    res.status(200).json(formatResponse("New verification code sent to your phone."));
  } catch (err) {
    console.error("Resend OTP error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── LOGIN ────────────────────────────────────────────────────────────────────
const login = async (req, res) => {
  const { email, phone, password } = req.body;

  if ((!email && !phone) || !password) {
    return res.status(400).json(formatResponse("Email or phone number, and password are required"));
  }

  try {
    if (typeof password !== "string") {
      return res.status(400).json(formatResponse("Password is required"));
    }
    const user = typeof email === "string"
      ? await User.findOne({ email: email.toLowerCase().trim() })
      : await User.findOne({ phone: String(phone).trim() });

    if (!user) return res.status(401).json(formatResponse("Invalid credentials"));

    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(401).json(formatResponse("Invalid credentials"));

    if (!user.isVerified) {
      return res.status(401).json(
        formatResponse("Account not verified. Please check your phone for a verification code.")
      );
    }

    const token = generateToken(user);

    const safeUser = {
      _id: user._id,
      username: user.username,
      email: user.email,
      phone: user.phone,
      profilePicture: user.profilePicture,
      fullName: user.fullName,
      totalAmount: user.totalAmount,
      stripeAccountId: user.stripeAccountId,
    };

    res.status(200).json(formatResponse("Login successful", { user: safeUser, token }));
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── FORGOT PASSWORD ──────────────────────────────────────────────────────────
const forgotPassword = async (req, res) => {
  const { email, phone } = req.body;
  if (!email && !phone) {
    return res.status(400).json(formatResponse("Email or phone number is required"));
  }

  const genericMessage = "If that account exists, you will receive a reset code on your phone shortly.";

  try {
    const user = typeof email === "string"
      ? await User.findOne({ email: email.toLowerCase().trim() })
      : await User.findOne({ phone: String(phone).trim() });

    if (!user) return res.status(200).json({ message: genericMessage });

    const resetCode = issueOtp(user);
    await user.save();

    try {
      const sendSMS = require("../utils/sendSMS");
      await sendSMS(user.phone, `Your CloseCircle password reset code is: ${resetCode}. Expires in 10 minutes.`);
    } catch (smsErr) {
      console.error("SMS send error:", smsErr.message);
    }

    res.status(200).json({ message: genericMessage });
  } catch (err) {
    console.error("Forgot Password error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── RESET PASSWORD WITH CODE ─────────────────────────────────────────────────
const resetPasswordWithCode = async (req, res) => {
  const { phone, email, code, newPassword } = req.body;

  if (!code || !newPassword) {
    return res.status(400).json(formatResponse("Reset code and new password are required"));
  }
  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json(formatResponse("Password must be 8–128 characters"));
  }
  if (typeof phone !== "string" && typeof email !== "string") {
    return res.status(400).json(formatResponse("Email or phone number is required"));
  }

  try {
    const user = typeof phone === "string"
      ? await User.findOne({ phone: phone.trim() }).select("+otp +otpExpires +otpAttempts")
      : await User.findOne({ email: email.toLowerCase().trim() }).select("+otp +otpExpires +otpAttempts");

    // Same answer whether or not the account exists
    if (!user) return res.status(400).json(formatResponse("Invalid reset code"));
    const otpError = await checkOtp(user, code);
    if (otpError) return res.status(400).json(formatResponse(otpError === "Invalid code" ? "Invalid reset code" : otpError));

    user.password = newPassword;
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpAttempts = 0;
    // A verified phone is implied by receiving the SMS code
    user.isVerified = true;
    await user.save();

    res.status(200).json(formatResponse("Password reset successfully. You can now log in."));
  } catch (err) {
    console.error("Reset password with code error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── RESET PASSWORD (token link) ──────────────────────────────────────────────
const resetPassword = async (req, res) => {
  const { resetToken } = req.params;
  const { password } = req.body;

  if (!password || password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters" });
  }

  try {
    const hashedToken = crypto.createHash("sha256").update(resetToken).digest("hex");
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) return res.status(400).json({ message: "Reset link is invalid or has expired." });

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    res.status(200).json({ message: "Password reset successful. You can now log in." });
  } catch (err) {
    console.error("Reset Password error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

// ─── DELETE ACCOUNT ───────────────────────────────────────────────────────────
const deleteAccount = async (req, res) => {
  const { userEmail } = req.body;
  const requestingUserId = req.user?.userId;

  if (typeof userEmail !== "string") return res.status(400).json(formatResponse("Email is required"));

  try {
    const user = await User.findOne({ email: userEmail.toLowerCase().trim() });
    if (!user) return res.status(404).json(formatResponse("User not found"));

    if (user._id.toString() !== requestingUserId) {
      return res.status(403).json(formatResponse("Unauthorized"));
    }

    const userId = user._id;
    const currentDate = new Date();
    currentDate.setHours(0, 0, 0, 0);

    const activeGroups = await Group.find({
      users: userId,
      $or: [{ endDate: { $gt: currentDate } }, { endDate: null }],
    }).select("name");

    if (activeGroups.length > 0) {
      return res.status(400).json(
        formatResponse(`Cannot delete account while in active groups: ${activeGroups.map(g => g.name).join(", ")}`)
      );
    }

    await Group.updateMany({ users: userId }, { $pull: { users: userId } });
    await Group.deleteMany({ admin: userId });
    await GroupJoinRequest.deleteMany({ sender: userId });
    await Payment.deleteMany({ user: userId });
    await Event.deleteMany({ user: userId });
    await user.deleteOne();

    res.status(200).json(formatResponse("Account deleted successfully"));
  } catch (err) {
    console.error("Delete account error:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

module.exports = {
  signup,
  verifyOTP,
  login,
  resendOTP,
  forgotPassword,
  resetPassword,
  resetPasswordWithCode,
  deleteAccount,
};
