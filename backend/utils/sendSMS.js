const twilio = require("twilio");

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const sendSMS = async (to, message) => {
  // Ensure number has + prefix
  const formattedTo = to.startsWith("+") ? to : `+${to}`;

  const result = await client.messages.create({
    body: message,
    from: process.env.TWILIO_PHONE_NUMBER,
    to: formattedTo,
  });

  console.log(`[SMS] Sent to ${formattedTo} — SID: ${result.sid}`);
  return result;
};

module.exports = sendSMS;
