const crypto = require("crypto");
const config = require("../config/envConfig");

const algorithm = "aes-256-cbc";
const key = crypto
  .createHash("sha256")
  .update(config.encryptionKey)
  .digest("base64")
  .substr(0, 32);
// A 32-hex-character IV is used as is (existing deployments: changing it would
// make stored data unreadable); any other string is hashed to the 16 bytes AES needs.
const iv = /^[0-9a-f]{32}$/i.test(config.encryptionIv)
  ? Buffer.from(config.encryptionIv, "hex")
  : crypto.createHash("md5").update(config.encryptionIv).digest();

const decrypt = (text) => {
  let encryptedText = Buffer.from(text, "hex");
  let decipher = crypto.createDecipheriv(algorithm, Buffer.from(key), iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString();
};

module.exports = { decrypt };
