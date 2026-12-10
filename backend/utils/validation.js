const mongoose = require("mongoose");

const isValidId = (id) => typeof id === "string" && mongoose.Types.ObjectId.isValid(id);

// User-supplied text must never be used as a raw regex (ReDoS / match-all).
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "jane.doe@gmail.com" -> "j***@gmail.com"
const maskEmail = (email) => {
  if (!email || !email.includes("@")) return undefined;
  const [local, domain] = email.split("@");
  return `${local[0]}***@${domain}`;
};

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

module.exports = { isValidId, escapeRegex, maskEmail, startOfToday };
