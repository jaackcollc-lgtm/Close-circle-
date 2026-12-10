const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { encrypt } = require("../utils/encryption");
const { decrypt } = require("../utils/decryption");

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, trim: true },
  password: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String },
  dateOfBirth: { type: Date },
  address: { type: String },
  stripeAccountId: { type: String },
  stripeCustomerId: { type: String },
  defaultPaymentMethodId: { type: String },
  profilePicture: { type: String },
  privacyConsent: { type: [Boolean], default: [false, false] },
  termsAndConditions: { type: Boolean },
  country: { type: String },
  // Pay schedule, to warn when a contribution lands just before payday
  payday: {
    frequency: { type: String, enum: ["weekly", "biweekly", "semimonthly", "monthly"] },
    anchor: { type: Date }, // any recent payday
  },
  // Interest tags for matching with circles
  interests: { type: [String], default: [] },
  // Optional ISO 4217 code for display-only payout conversions
  homeCurrency: { type: String, match: /^[A-Z]{3}$/ },
  gender: { type: String },
  fullName: { type: String },
  friends: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  friendRequests: [{ type: mongoose.Schema.Types.ObjectId, ref: "FriendRequest" }],
  groupJoinRequests: [{ type: mongoose.Schema.Types.ObjectId, ref: "GroupJoinRequest" }],
  groups: [{ type: mongoose.Schema.Types.ObjectId, ref: "Group" }],
  totalAmount: { type: Number, default: 0 },
  isVerified: { type: Boolean, default: false }, // FIX: default false
  otp: { type: String, select: false },          // FIX: never return OTP in queries
  otpExpires: { type: Date, select: false },
  otpAttempts: { type: Number, default: 0, select: false },
  notifications: [{ type: mongoose.Schema.Types.ObjectId, ref: "Notification" }],
  resetPasswordToken: { type: String },          // FIX: removed incorrect Default: ""
  resetPasswordExpire: { type: Date },
  governmentId: { type: String },
}, { timestamps: true });

// Hash password before saving
userSchema.pre("save", function (next) {
  if (!this.isModified("password")) return next();
  bcrypt.genSalt(10, (err, salt) => {
    if (err) return next(err);
    bcrypt.hash(this.password, salt, (err, hash) => {
      if (err) return next(err);
      this.password = hash;
      next();
    });
  });
});

// Encrypt governmentId before saving
userSchema.pre("save", function (next) {
  if (this.isModified("governmentId") && this.governmentId) {
    this.governmentId = encrypt(this.governmentId);
  }
  next();
});

// Decrypt governmentId when serializing
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.otp;
  delete obj.otpExpires;
  delete obj.otpAttempts;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpire;
  if (obj.governmentId) {
    try {
      obj.governmentId = decrypt(obj.governmentId);
    } catch {
      obj.governmentId = undefined;
    }
  }
  return obj;
};

userSchema.methods.comparePassword = function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.generatePasswordResetToken = function () {
  const resetToken = crypto.randomBytes(32).toString("hex");
  this.resetPasswordToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");
  this.resetPasswordExpire = Date.now() + 3600000; // 1 hour
  return resetToken;
};

module.exports = mongoose.model("User", userSchema);
