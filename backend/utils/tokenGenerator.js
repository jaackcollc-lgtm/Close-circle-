const jwt = require("jsonwebtoken");
const config = require("../config/envConfig");

const generateToken = (user) => {
  const payload = { userId: user._id.toString(), email: user.email };
  // 30 days — long enough to avoid constant re-logins, short enough to limit
  // the blast radius of a stolen token (was 14 weeks).
  return jwt.sign(payload, config.jwtSecret, { expiresIn: "30d" });
};

module.exports = generateToken;
