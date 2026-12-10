// Pure date helpers for payout scheduling. Dates are compared as UTC calendar
// days ("YYYY-MM-DD"), matching how the API stores payout dates.
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

const isWeekend = (d) => {
  const day = new Date(d).getUTCDay();
  return day === 0 || day === 6;
};

const addDays = (d, n) => {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x;
};

// The first day on or after `date` that is not a weekend or a holiday.
// `holidays` is a Map/Set keyed by "YYYY-MM-DD" (or null = weekends only).
const nextBusinessDay = (date, holidays) => {
  let d = new Date(date);
  for (let i = 0; i < 30 && (isWeekend(d) || holidays?.has(dayKey(d))); i++) d = addDays(d, 1);
  return d;
};

// Describe a date: { weekend, holiday: name|null }
const describeDay = (date, holidays) => ({
  weekend: isWeekend(date),
  holiday: (holidays && holidays.get?.(dayKey(date))) || null,
});

// Shift each base date to a business day while keeping every payout on its
// own distinct day, in the original order. Two recipients on one day would
// make the payout job skip one of them.
const shiftSchedule = (baseDates, holidays) => {
  const order = baseDates.map((d, i) => [new Date(d), i]).sort((a, b) => a[0] - b[0]);
  const used = new Set();
  const out = new Array(baseDates.length);
  let floor = null;
  for (const [base, i] of order) {
    let d = nextBusinessDay(floor && base <= floor ? addDays(floor, 1) : base, holidays);
    while (used.has(dayKey(d))) d = nextBusinessDay(addDays(d, 1), holidays);
    used.add(dayKey(d));
    floor = d;
    out[i] = d;
  }
  return out;
};

module.exports = { dayKey, isWeekend, addDays, nextBusinessDay, describeDay, shiftSchedule };
