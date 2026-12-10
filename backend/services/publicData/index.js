module.exports = {
  ...require("./holidays"),
  ...require("./fx"),
  ...require("./inflation"),
};
module.exports = { ...module.exports, ...require("./goals") };
