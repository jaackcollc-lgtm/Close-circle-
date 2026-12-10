// U.S. CPI-U (all items, not seasonally adjusted) from the BLS Public Data API.
// BLS_API_KEY is optional; without it the API allows far fewer daily calls.
const { fetchJson } = require("./http");
const { getOrFetch, DAY } = require("./cache");

const ALL_ITEMS = "CUUR0000SA0";

// Trailing 12-month price change from the latest monthly CPI value of a
// series (default: all items). Resolves to { annualRate, period, source } or null.
const getAnnualInflation = async (series = ALL_ITEMS) =>
  getOrFetch(
    `cpi:${series}`,
    7 * DAY,
    async () => {
      const year = new Date().getUTCFullYear();
      const body = { seriesid: [series], startyear: String(year - 2), endyear: String(year) };
      if (process.env.BLS_API_KEY) body.registrationkey = process.env.BLS_API_KEY;
      const data = await fetchJson("https://api.bls.gov/publicAPI/v2/timeseries/data/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (data.status !== "REQUEST_SUCCEEDED") throw new Error(`BLS: ${data.status}`);

      const points = (data.Results?.series?.[0]?.data || [])
        .filter((p) => /^M(0[1-9]|1[0-2])$/.test(p.period)) // skip annual averages (M13)
        .map((p) => ({ year: Number(p.year), month: Number(p.period.slice(1)), value: Number(p.value), name: `${p.periodName} ${p.year}` }))
        .filter((p) => Number.isFinite(p.value) && p.value > 0)
        .sort((a, b) => b.year - a.year || b.month - a.month);
      const latest = points[0];
      const yearAgo = latest && points.find((p) => p.year === latest.year - 1 && p.month === latest.month);
      if (!latest || !yearAgo) throw new Error("BLS: not enough data");

      return {
        annualRate: Math.round((latest.value / yearAgo.value - 1) * 10000) / 10000,
        period: latest.name,
        source: { text: "U.S. Bureau of Labor Statistics", url: "https://www.bls.gov/cpi/" },
      };
    },
    (p) => p && Number.isFinite(p.annualRate) && Math.abs(p.annualRate) < 0.5
  );

// What `amount` received `months` from now is worth in today's dollars.
const realValue = (amount, annualRate, months) =>
  Math.round((amount / Math.pow(1 + annualRate, months / 12)) * 100) / 100;

module.exports = { getAnnualInflation, realValue, ALL_ITEMS };
