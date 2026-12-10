// Exchange rates for display-only "≈ in your home currency" estimates.
// Never use these for charges or payouts. Pick the source with FX_PROVIDER:
//   exchangerate-api-open (default, no key, daily rates, attribution required)
//   exchangerate-api      (keyed plan; set FX_API_KEY)
//   frankfurter           (ECB rates, ~30 currencies, no African currencies)
const { fetchJson } = require("./http");
const { getOrFetch, DAY } = require("./cache");

const PROVIDERS = {
  "exchangerate-api-open": {
    url: (base) => `https://open.er-api.com/v6/latest/${base}`,
    parse: (d) => ({ rates: d.rates, date: d.time_last_update_utc }),
    attribution: { text: "Rates by Exchange Rate API", url: "https://www.exchangerate-api.com" },
  },
  "exchangerate-api": {
    url: (base) => `https://v6.exchangerate-api.com/v6/${process.env.FX_API_KEY}/latest/${base}`,
    parse: (d) => ({ rates: d.conversion_rates, date: d.time_last_update_utc }),
    attribution: { text: "Rates by Exchange Rate API", url: "https://www.exchangerate-api.com" },
  },
  frankfurter: {
    url: (base) => `https://api.frankfurter.app/latest?from=${base}`,
    parse: (d) => ({ rates: { ...d.rates, [d.base]: 1 }, date: d.date }),
    attribution: { text: "Rates from the European Central Bank via Frankfurter", url: "https://www.frankfurter.app" },
  },
};

const providerName = () => (PROVIDERS[process.env.FX_PROVIDER] ? process.env.FX_PROVIDER : "exchangerate-api-open");

const isCurrencyCode = (c) => typeof c === "string" && /^[A-Z]{3}$/.test(c);

// Resolves to { rates, date, provider, attribution } or null.
const getRates = async (base = "USD") => {
  if (!isCurrencyCode(base)) return null;
  const name = providerName();
  const provider = PROVIDERS[name];
  const data = await getOrFetch(
    `fx:${name}:${base}`,
    DAY,
    async () => provider.parse(await fetchJson(provider.url(base))),
    (p) =>
      p && p.rates && typeof p.rates === "object" &&
      Object.values(p.rates).every((r) => typeof r === "number" && r > 0)
  );
  return data ? { ...data, provider: name, attribution: provider.attribution } : null;
};

// Resolves to { amount, currency, rate, date, attribution } or null.
const convert = async (amount, from, to) => {
  if (!Number.isFinite(amount) || !isCurrencyCode(to)) return null;
  const data = await getRates(from);
  const rate = data?.rates?.[to];
  if (!rate) return null;
  return {
    amount: Math.round(amount * rate * 100) / 100,
    currency: to,
    rate,
    date: data.date,
    attribution: data.attribution,
  };
};

module.exports = { getRates, convert, isCurrencyCode, PROVIDERS };
