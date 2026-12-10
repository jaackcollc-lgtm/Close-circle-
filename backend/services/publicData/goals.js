// What a circle is saving for, and the BLS CPI series that tracks its price.
// Categories without a good series fall back to all-items inflation.
const { getAnnualInflation, ALL_ITEMS } = require("./inflation");

const GOAL_CATEGORIES = {
  car_new:     { label: "New car",              series: "CUUR0000SETA01", item: "New vehicle prices" },
  car_used:    { label: "Used car",             series: "CUUR0000SETA02", item: "Used car and truck prices" },
  travel:      { label: "Travel",               series: "CUUR0000SETG01", item: "Airline fares" },
  tuition:     { label: "Tuition & school",     series: "CUUR0000SEEB01", item: "College tuition and fees" },
  rent:        { label: "Rent & moving",        series: "CUUR0000SEHA",   item: "Rents" },
  home:        { label: "Furniture & home",     series: "CUUR0000SAH3",   item: "Household furnishings prices" },
  appliances:  { label: "Appliances",           series: "CUUR0000SEHK",   item: "Appliance prices" },
  electronics: { label: "Phone & electronics",  series: "CUUR0000SEEE",   item: "Computer and phone prices" },
  wedding:     { label: "Wedding & events",     series: ALL_ITEMS,        item: "Overall prices" },
  business:    { label: "Business",             series: ALL_ITEMS,        item: "Overall prices" },
  emergency:   { label: "Emergency fund",       series: ALL_ITEMS,        item: "Overall prices" },
  other:       { label: "Something else",       series: ALL_ITEMS,        item: "Overall prices" },
};

const isGoalCategory = (c) => Object.prototype.hasOwnProperty.call(GOAL_CATEGORIES, c);

// Resolves to { category, label, item, annualRate, period, source } or null.
const getGoalPriceTrend = async (category) => {
  if (!isGoalCategory(category)) return null;
  const goal = GOAL_CATEGORIES[category];
  const trend = await getAnnualInflation(goal.series);
  return trend ? { category, label: goal.label, item: goal.item, ...trend } : null;
};

module.exports = { GOAL_CATEGORIES, isGoalCategory, getGoalPriceTrend };
