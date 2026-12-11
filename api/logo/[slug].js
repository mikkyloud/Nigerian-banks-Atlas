const banks = require("../../banks.json");
const { createVercelLogoHandler, findBankBySlugOrCode } = require("../_lookup");

module.exports = createVercelLogoHandler(banks, {
  paramName: "slug",
  finder: findBankBySlugOrCode,
  invalidMessage: "Invalid logo identifier",
  notFoundMessage: "Logo not found",
});
