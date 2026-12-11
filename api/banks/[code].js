const banks = require("../../banks.json");
const { createVercelLogoHandler, findBankByCode } = require("../_lookup");

module.exports = createVercelLogoHandler(banks, {
  paramName: "code",
  finder: findBankByCode,
  invalidMessage: "Invalid bank code",
  notFoundMessage: "Bank code not found",
});
