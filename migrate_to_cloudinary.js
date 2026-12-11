const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = __dirname;
const CLOUD_NAME = "bnmz88l1";
const BANKS_PATH = path.join(ROOT, "banks.json");
const CSV_PATH = path.join(ROOT, "banks.csv");
const PROGRESS_PATH = path.join(
  os.tmpdir(),
  `nigerian-banks-cloudinary-${crypto.createHash("sha256").update(ROOT).digest("hex").slice(0, 12)}.json`
);

function readBanks() {
  const contents = fs.readFileSync(BANKS_PATH, "utf8").replace(/^\uFEFF/, "");
  const banks = JSON.parse(contents);
  if (!Array.isArray(banks) || banks.length === 0) {
    throw new Error("banks.json must contain a non-empty array");
  }
  for (const bank of banks) {
    if (!bank.slug || !/^[a-z0-9-]+$/i.test(bank.slug)) {
      throw new Error(`Invalid bank slug: ${bank.slug}`);
    }
    if (!bank.cloudinary_url && !bank.logo_url) {
      throw new Error(`Missing logo source for bank code ${bank.code}`);
    }
    if (!bank.cloudinary_url) {
      const sourceUrl = new URL(bank.logo_url);
      if (sourceUrl.protocol !== "https:" || sourceUrl.hostname !== "drive.google.com") {
        throw new Error(`Unexpected logo source for bank code ${bank.code}`);
      }
    }
  }
  return banks;
}

function getCredentials() {
  const value = process.env.CLOUDINARY_URL;
  if (!value) {
    throw new Error("Set CLOUDINARY_URL locally before running the migration");
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("CLOUDINARY_URL is not a valid Cloudinary URL");
  }

  if (
    url.protocol !== "cloudinary:" ||
    !url.username ||
    !url.password ||
    url.hostname !== CLOUD_NAME
  ) {
    throw new Error(`CLOUDINARY_URL must contain API credentials for cloud ${CLOUD_NAME}`);
  }

  return {
    apiKey: decodeURIComponent(url.username),
    apiSecret: decodeURIComponent(url.password),
  };
}

function readProgress() {
  if (!fs.existsSync(PROGRESS_PATH)) return {};
  return JSON.parse(fs.readFileSync(PROGRESS_PATH, "utf8"));
}

function writeProgress(progress) {
  fs.writeFileSync(PROGRESS_PATH, JSON.stringify(progress, null, 2), "utf8");
}

async function uploadBankLogo(bank, credentials) {
  const sourceUrl = new URL(bank.logo_url);
  if (sourceUrl.protocol !== "https:" || sourceUrl.hostname !== "drive.google.com") {
    throw new Error(`Unexpected logo source for bank code ${bank.code}`);
  }

  const form = new FormData();
  form.set("file", sourceUrl.href);
  form.set("public_id", bank.slug);
  form.set("overwrite", "true");

  const authorization = Buffer.from(
    `${credentials.apiKey}:${credentials.apiSecret}`
  ).toString("base64");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
    {
      method: "POST",
      headers: { Authorization: `Basic ${authorization}` },
      body: form,
      signal: AbortSignal.timeout(30000),
    }
  );

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Cloudinary returned an invalid response for bank code ${bank.code}`);
  }
  if (!response.ok) {
    throw new Error(
      `Cloudinary upload failed for bank code ${bank.code}: ${
        result.error?.message || `HTTP ${response.status}`
      }`
    );
  }
  if (
    typeof result.public_id !== "string" ||
    typeof result.secure_url !== "string" ||
    !result.secure_url.startsWith("https://res.cloudinary.com/")
  ) {
    throw new Error(`Cloudinary returned incomplete logo data for bank code ${bank.code}`);
  }

  return { publicId: result.public_id, secureUrl: result.secure_url };
}

function makeThumbnailUrl(secureUrl) {
  const marker = "/image/upload/";
  if (!secureUrl.includes(marker)) {
    throw new Error(`Unexpected Cloudinary image URL: ${secureUrl}`);
  }
  return secureUrl.replace(marker, `${marker}f_auto,q_auto,w_64,h_64,c_fit/`);
}

function csvValue(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function writeCsv(banks) {
  const columns = [
    "name",
    "code",
    "slug",
    "ussd",
    "logo_file",
    "logo_url",
    "cloudinary_public_id",
    "cloudinary_url",
  ];
  const rows = banks.map((bank) => columns.map((column) => csvValue(bank[column])).join(","));
  fs.writeFileSync(CSV_PATH, `\uFEFF${columns.join(",")}\r\n${rows.join("\r\n")}\r\n`, "utf8");
}

function writeBanks(banks) {
  const json = JSON.stringify(banks, null, 4).replace(/\n/g, "\r\n");
  fs.writeFileSync(BANKS_PATH, `\uFEFF${json}\r\n`, "utf8");
}

async function migrate() {
  const banks = readBanks();
  if (process.argv.includes("--dry-run")) {
    console.log(`Validated ${banks.length} bank records for Cloudinary cloud ${CLOUD_NAME}; no uploads made.`);
    return;
  }

  const credentials = getCredentials();
  const progress = readProgress();

  for (let index = 0; index < banks.length; index += 1) {
    const bank = banks[index];
    if (bank.cloudinary_public_id && bank.cloudinary_url) {
      progress[bank.slug] = {
        publicId: bank.cloudinary_public_id,
        secureUrl: bank.cloudinary_url,
      };
    } else if (!progress[bank.slug]) {
      progress[bank.slug] = await uploadBankLogo(bank, credentials);
      writeProgress(progress);
      console.log(`Uploaded ${index + 1}/${banks.length}: ${bank.code} ${bank.name}`);
    }
  }

  for (const bank of banks) {
    const uploaded = progress[bank.slug];
    if (!uploaded?.publicId || !uploaded?.secureUrl) {
      throw new Error(`No Cloudinary upload result for bank code ${bank.code}`);
    }
    bank.cloudinary_public_id = uploaded.publicId;
    bank.cloudinary_url = uploaded.secureUrl;
    bank.logo_url = makeThumbnailUrl(uploaded.secureUrl);
    delete bank.drive_file_id;
    delete bank.drive_url;
  }

  writeBanks(banks);
  writeCsv(banks);
  if (fs.existsSync(PROGRESS_PATH)) fs.unlinkSync(PROGRESS_PATH);
  console.log(`Migrated ${banks.length} bank logos to Cloudinary.`);
}

migrate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
