// Payout dates are stored as UTC midnight. Formatting them in the viewer's
// local time zone would show the previous day across the Americas.
export const formatDay = (d, opts = { month: "short", day: "numeric", year: "numeric" }) =>
  d ? new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", ...opts }) : "TBD";

export const formatMoney = (amount, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${Math.round(amount).toLocaleString()} ${currency}`;
  }
};

// Countries for bank-holiday checks (ISO 3166 codes supported by Nager.Date)
export const HOLIDAY_COUNTRIES = [
  ["US", "United States"], ["CA", "Canada"], ["GB", "United Kingdom"], ["IE", "Ireland"],
  ["FR", "France"], ["DE", "Germany"], ["NL", "Netherlands"], ["JM", "Jamaica"],
  ["HT", "Haiti"], ["DO", "Dominican Republic"], ["MX", "Mexico"], ["GT", "Guatemala"],
  ["HN", "Honduras"], ["CO", "Colombia"], ["BR", "Brazil"], ["NG", "Nigeria"],
  ["KE", "Kenya"], ["ZA", "South Africa"], ["PH", "Philippines"], ["AU", "Australia"],
];

// Keep in sync with backend/services/publicData/goals.js
export const GOALS = [
  ["car_new", "New car"], ["car_used", "Used car"], ["travel", "Travel"],
  ["tuition", "Tuition & school"], ["rent", "Rent & moving"], ["home", "Furniture & home"],
  ["appliances", "Appliances"], ["electronics", "Phone & electronics"], ["wedding", "Wedding & events"],
  ["business", "Business"], ["emergency", "Emergency fund"], ["other", "Something else"],
];
export const goalLabel = (value) => (GOALS.find(([v]) => v === value) || [null, "Savings"])[1];

// A contribution every `intervalDays`, per month (matches backend/utils/budget.js)
export const perMonth = (amount, intervalDays) => (Number(amount) * 365) / 12 / (Number(intervalDays) || 30);

// "nurses, first car" -> ["nurses", "first car"]
export const parseTags = (text) =>
  [...new Set(text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 5);
