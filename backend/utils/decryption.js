const crypto = require("crypto");
const config = require("../config/envConfig");

const algorithm = "aes-256-cbc";
const key = crypto
  .createHash("sha256")
  .update(config.encryptionKey)
  .digest("base64")
  .substr(0, 32);
const iv = Buffer.from(config.encryptionIv, "hex");

const decrypt = (text) => {
  let encryptedText = Buffer.from(text, "hex");
  let decipher = crypto.createDecipheriv(algorithm, Buffer.from(key), iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString();
};

module.exports = { decrypt };
