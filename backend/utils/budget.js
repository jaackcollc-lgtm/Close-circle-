// A contribution every `intervalDays` expressed per month, so people paid
// monthly or biweekly can compare circles against their budget.
const monthlyEquivalent = (amount, intervalDays) =>
  Math.round(((amount * 365) / 12 / (intervalDays || 30)) * 100) / 100;

// Interest tags: lowercase words, up to 5, 2–24 chars each.
const normalizeInterests = (input) => {
  if (!Array.isArray(input)) return null;
  const tags = [...new Set(
    input
      .filter((t) => typeof t === "string")
      .map((t) => t.trim().toLowerCase().replace(/\s+/g, " "))
      .filter((t) => /^[a-z0-9][a-z0-9 &'-]{1,23}$/.test(t))
  )];
  return tags.slice(0, 5);
};

const DAY = 864e5;
const PERIOD_DAYS = { weekly: 7, biweekly: 14 };
const PAY_FREQUENCIES = ["weekly", "biweekly", "semimonthly", "monthly"];
const utcDay = (d) => { const x = new Date(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); };

// First payday on or after `date`. `anchor` is any known payday.
// shortcut: semimonthly assumes the 1st and 15th; add custom days if users ask.
const nextPayday = (date, { frequency, anchor }) => {
  const d = utcDay(date);
  const a = utcDay(anchor);
  if (PERIOD_DAYS[frequency]) {
    const period = PERIOD_DAYS[frequency] * DAY;
    return a + Math.ceil((d - a) / period) * period;
  }
  const days = frequency === "semimonthly" ? [1, 15] : [new Date(a).getUTCDate()];
  const x = new Date(d);
  for (let m = 0; m < 3; m++) {
    const y = x.getUTCFullYear(), mo = x.getUTCMonth() + m;
    const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    for (const day of days) {
      const c = Date.UTC(y, mo, Math.min(day, last));
      if (c >= d) return c;
    }
  }
  return null;
};

// Days from a due date to the next payday (0 = due on payday).
const daysBeforePayday = (date, payday) => {
  if (!payday?.frequency || !payday?.anchor) return null;
  const next = nextPayday(date, payday);
  return next === null ? null : Math.round((next - utcDay(date)) / DAY);
};

module.exports = { monthlyEquivalent, normalizeInterests, daysBeforePayday, PAY_FREQUENCIES };
