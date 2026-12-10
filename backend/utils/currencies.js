// Currencies offered in the "home currency" picker. Weighted toward the
// countries susu / sol / tanda members commonly send money to.
module.exports = [
  ["USD", "US Dollar"], ["CAD", "Canadian Dollar"], ["GBP", "British Pound"], ["EUR", "Euro"],
  ["GHS", "Ghanaian Cedi"], ["NGN", "Nigerian Naira"], ["XOF", "West African CFA Franc"],
  ["XAF", "Central African CFA Franc"], ["KES", "Kenyan Shilling"], ["UGX", "Ugandan Shilling"],
  ["TZS", "Tanzanian Shilling"], ["ETB", "Ethiopian Birr"], ["SLL", "Sierra Leonean Leone"],
  ["LRD", "Liberian Dollar"], ["GMD", "Gambian Dalasi"], ["ZAR", "South African Rand"],
  ["HTG", "Haitian Gourde"], ["JMD", "Jamaican Dollar"], ["TTD", "Trinidad & Tobago Dollar"],
  ["DOP", "Dominican Peso"], ["MXN", "Mexican Peso"], ["GTQ", "Guatemalan Quetzal"],
  ["HNL", "Honduran Lempira"], ["COP", "Colombian Peso"], ["PHP", "Philippine Peso"],
  ["INR", "Indian Rupee"], ["PKR", "Pakistani Rupee"], ["BDT", "Bangladeshi Taka"],
  ["VND", "Vietnamese Dong"], ["CNY", "Chinese Yuan"],
].map(([code, name]) => ({ code, name }));
