const IDENTIFIER_PATTERN = /^[a-z0-9-]+$/i;
const ALLOWED_LOGO_HOSTS = new Set(["res.cloudinary.com"]);

/**
 * Validate a bank code or slug identifier against an alphanumeric-hyphen allow-list.
 */
function isValidIdentifier(value) {
  return typeof value === "string" && IDENTIFIER_PATTERN.test(value);
}

/**
 * Validate and return the 64x64 Cloudinary logo URL for a bank record.
 */
function getSafeLogoUrl(bank) {
  const candidate = bank && (bank.logo_url || bank.cloudinary_url);
  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || !ALLOWED_LOGO_HOSTS.has(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Find the first bank matching a bank code (case-insensitive).
 */
function findBankByCode(banks, code) {
  const normalized = String(code).trim().toUpperCase();
  return banks.find((bank) => String(bank.code).trim().toUpperCase() === normalized) || null;
}

/**
 * Find a bank by slug or bank code (case-insensitive).
 */
function findBankBySlugOrCode(banks, identifier) {
  const normalizedSlug = String(identifier).trim().toLowerCase();
  return (
    banks.find((bank) => String(bank.slug).trim().toLowerCase() === normalizedSlug) ||
    findBankByCode(banks, identifier)
  );
}

/**
 * Build a Vercel serverless handler that redirects a bank code or slug to its 64x64 logo URL.
 */
function createVercelLogoHandler(banks, { paramName, finder, invalidMessage, notFoundMessage }) {
  return (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      return response.status(405).end("Method not allowed");
    }

    const rawValue = request.query && request.query[paramName];
    const identifier = typeof rawValue === "string" ? rawValue.trim() : "";
    if (!isValidIdentifier(identifier)) {
      return response.status(400).end(invalidMessage);
    }

    const bank = finder(banks, identifier);
    const logoUrl = getSafeLogoUrl(bank);
    if (!logoUrl) {
      return response.status(404).end(notFoundMessage);
    }

    response.setHeader("Cache-Control", "public, max-age=86400");
    response.setHeader("Location", logoUrl);
    return response.status(302).end();
  };
}

module.exports = {
  createVercelLogoHandler,
  findBankByCode,
  findBankBySlugOrCode,
  getSafeLogoUrl,
  isValidIdentifier,
};
