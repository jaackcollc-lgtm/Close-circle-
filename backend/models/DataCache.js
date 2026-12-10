const mongoose = require("mongoose");

// Cached responses from public data APIs (holidays, FX rates, CPI).
const dataCacheSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  fetchedAt: { type: Date, required: true },
  ttlMs: { type: Number, required: true },
});

module.exports = mongoose.model("DataCache", dataCacheSchema);
