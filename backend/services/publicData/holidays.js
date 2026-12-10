// Public holidays from Nager.Date (https://date.nager.at), no key required.
const { fetchJson } = require("./http");
const { getOrFetch, DAY } = require("./cache");

const isCountryCode = (c) => typeof c === "string" && /^[A-Z]{2}$/.test(c);

// Resolves to [{ date: "YYYY-MM-DD", name }] or null when unavailable.
const getHolidays = async (countryCode, year) => {
  if (!isCountryCode(countryCode) || !Number.isInteger(year)) return null;
  return getOrFetch(
    `holidays:${countryCode}:${year}`,
    30 * DAY,
    async () => {
      const data = await fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/${countryCode}`);
      // Only nationwide public holidays close banks everywhere in the country
      return data
        .filter((h) => h.global !== false && (!h.types || h.types.includes("Public")))
        .map((h) => ({ date: h.date, name: h.name || h.localName }));
    },
    (p) => Array.isArray(p) && p.every((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.date))
  );
};

// Holidays for every year a set of dates touches, as Map("YYYY-MM-DD" -> name).
// Resolves to null if any year is unavailable, so callers can say so.
const getHolidayMap = async (countryCode, dates) => {
  const years = [...new Set(dates.map((d) => new Date(d).getUTCFullYear()))];
  // The last payout of a year can shift into January
  if (years.length) years.push(Math.max(...years) + 1);
  const lists = await Promise.all([...new Set(years)].map((y) => getHolidays(countryCode, y)));
  if (lists.some((l) => l === null)) return null;
  return new Map(lists.flat().map((h) => [h.date, h.name]));
};

module.exports = { getHolidays, getHolidayMap, isCountryCode };
