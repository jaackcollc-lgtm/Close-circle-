// Display-only data attached to a group's payout schedule. Every piece is
// optional: when a source is down the field is simply null/absent.
const { getHolidayMap } = require("./holidays");
const { convert } = require("./fx");
const { getAnnualInflation, realValue } = require("./inflation");
const { describeDay, nextBusinessDay, dayKey } = require("../../utils/businessDays");

const PLATFORM_FEE = 0.05;

// What the recipient actually receives: everyone else's contribution, minus the fee.
const netPayout = (group) =>
  Math.round(group.monthlyExpense * (group.requiredMembers - 1) * (1 - PLATFORM_FEE) * 100) / 100;

// Resolve to null if a source is slower than the page can wait. The fetch keeps
// running and fills the cache, so the next page load has the data.
const DEADLINE_MS = 2500;
const safe = (p) =>
  Promise.race([
    Promise.resolve(p).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, DEADLINE_MS, null).unref?.()),
  ]);

const buildGroupInsights = async (group, schedule, homeCurrency) => {
  const payoutAmount = netPayout(group);
  const bases = schedule.map((s) => s.baseDate || s.payoutDate).filter(Boolean);

  const [holidays, fx, inflation] = await Promise.all([
    bases.length ? safe(getHolidayMap(group.country || "US", bases)) : null,
    homeCurrency && homeCurrency !== "USD" ? safe(convert(payoutAmount, "USD", homeCurrency)) : null,
    safe(getAnnualInflation()),
  ]);

  const now = Date.now();
  const rows = schedule.map((s) => {
    const base = s.baseDate || s.payoutDate;
    if (!base) return { ...s, dayInfo: null, suggestedDate: null, realValueToday: null };
    const info = describeDay(base, holidays);
    const isOffDay = info.weekend || !!info.holiday;
    const shifted = !!s.payoutDate && dayKey(s.payoutDate) !== dayKey(base);
    const months = (new Date(s.payoutDate || base) - now) / (30.44 * 24 * 3600 * 1000);
    return {
      ...s,
      baseDate: base,
      dayInfo: isOffDay ? info : null,
      shifted,
      // Only meaningful while the setting is off
      suggestedDate: isOffDay && !shifted ? nextBusinessDay(base, holidays) : null,
      realValueToday:
        inflation && months > 0.5 ? realValue(payoutAmount, inflation.annualRate, months) : null,
      monthsAway: months > 0 ? Math.round(months) : 0,
    };
  });

  return {
    payoutAmount,
    schedule: rows,
    holidayDataAvailable: holidays !== null,
    homeCurrencyEstimate: fx,
    inflation,
  };
};

module.exports = { buildGroupInsights, netPayout, withDeadline: safe };
