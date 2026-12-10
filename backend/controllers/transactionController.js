const Transaction = require("../models/Transaction");
const formatResponse = require("../utils/responseFormatter");

// Get transaction history
const getTransactionHistory = async (req, res) => {
  const userId = req.user.userId;

  try {
    const transactions = await Transaction.find({ user: userId }).sort({
      createdAt: -1,
    });
    res
      .status(200)
      .json(
        formatResponse(
          "Transaction history retrieved successfully",
          transactions
        )
      );
  } catch (err) {
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

module.exports = {
  getTransactionHistory,
};
