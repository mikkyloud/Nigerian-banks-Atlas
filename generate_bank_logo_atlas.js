const fs = require("node:fs");
const path = require("node:path");

const ROOT = __dirname;
const CSV_FIELDS = ["name", "code", "slug", "ussd", "logo_file", "logo_url"];
const TILE_SIZE = 64;
const COLUMNS = 17;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function loadBanks() {
  const banks = JSON.parse(
    fs.readFileSync(path.join(ROOT, "banks.json"), "utf8").replace(/^\uFEFF/, ""),
  );
  if (!Array.isArray(banks)) {
    throw new Error("banks.json must contain a JSON array");
  }

  for (const bank of banks) {
    for (const field of ["name", "code", "slug", "logo_url"]) {
      if (typeof bank[field] !== "string" || !bank[field]) {
        throw new Error(`Bank record is missing required field: ${field}`);
      }
    }
    bank.ussd ??= "";
    bank.logo_file ??= "";
  }
  return banks;
}

function readLogo(bank) {
  if (!bank.logo_file) {
    return null;
  }

  const logoPath = path.join(ROOT, bank.logo_file);
  if (!fs.existsSync(logoPath)) {
    return null;
  }

  const data = fs.readFileSync(logoPath);
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.length < 24 || !data.subarray(0, 8).equals(pngSignature)) {
    throw new Error(`Logo is not a PNG: ${bank.logo_file}`);
  }
  if (data.readUInt32BE(16) !== TILE_SIZE || data.readUInt32BE(20) !== TILE_SIZE) {
    throw new Error(`Logo is not 64x64: ${bank.logo_file}`);
  }
  return data;
}

function svgTile(bank, index, x, y, logo) {
  const bankId = `bank-${String(index + 1).padStart(4, "0")}`;
  const title = escapeHtml(`${bank.name} — Code: ${bank.code}`);
  const parts = [
    `<a class="bank-tile" href="bank_codes.html#${bankId}" target="_parent" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<rect x="${x}" y="${y}" width="${TILE_SIZE}" height="${TILE_SIZE}" fill="#fff" stroke="#ddd" stroke-width="0.5"/>`,
  ];

  if (logo) {
    parts.push(
      `<image x="${x}" y="${y}" width="${TILE_SIZE}" height="${TILE_SIZE}" href="data:image/png;base64,${logo.toString("base64")}"/>`,
    );
  } else {
    parts.push(
      `<rect x="${x}" y="${y}" width="${TILE_SIZE}" height="${TILE_SIZE}" fill="#eeeeee"/>`,
      `<text x="${x + TILE_SIZE / 2}" y="${y + 37}" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#555">N/A</text>`,
    );
  }
  parts.push("</a>");
  return parts.join("");
}

function writeAtlas(banks, logos) {
  const rows = Math.ceil(banks.length / COLUMNS);
  const width = COLUMNS * TILE_SIZE;
  const height = rows * TILE_SIZE;
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    "<style>" +
      ".bank-tile{transform-box:fill-box;transform-origin:center;transition:transform 180ms ease,filter 180ms ease}" +
      ".bank-tile:hover,.bank-tile:focus{transform:perspective(420px) translateZ(30px) rotateX(7deg) scale(1.75);filter:drop-shadow(0 6px 7px #3338)}" +
      "@media(prefers-reduced-motion:reduce){.bank-tile{transition:none}}" +
      "</style>",
  ];

  banks.forEach((bank, index) => {
    const x = (index % COLUMNS) * TILE_SIZE;
    const y = Math.floor(index / COLUMNS) * TILE_SIZE;
    const bankId = `bank-${String(index + 1).padStart(4, "0")}`;
    parts.push(`<view id="${bankId}" viewBox="${x} ${y} ${TILE_SIZE} ${TILE_SIZE}"/>`);
    parts.push(svgTile(bank, index, x, y, logos[index]));
  });
  parts.push("</svg>");
  fs.writeFileSync(path.join(ROOT, "bank_logos_atlas.svg"), parts.join("\n"), "utf8");
}

function writeHtml(banks, logos) {
  let missingCount = 0;
  const rows = [];
  const atlasWidth = COLUMNS * TILE_SIZE;
  const atlasHeight = Math.ceil(banks.length / COLUMNS) * TILE_SIZE;

  banks.forEach((bank, index) => {
    const bankId = `bank-${String(index + 1).padStart(4, "0")}`;
    const name = escapeHtml(bank.name);
    const code = escapeHtml(bank.code);

    if (!logos[index]) {
      missingCount += 1;
    }

    const logoLink = logos[index]
      ? `<a href="${escapeHtml(bank.logo_url)}">View original logo</a>`
      : "Unavailable";
    rows.push(`<tr id="${bankId}" data-code="${code}" data-name="${name}" data-index="${index}"><td>${name}</td><td>${code}</td><td>${logoLink}</td></tr>`);
  });

  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nigerian bank logos and codes</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:clamp(.75rem,4vw,2rem);color:#1d2939;background:radial-gradient(ellipse at 8% 8%,rgba(25,51,88,.25),transparent 40%),radial-gradient(ellipse at 92% 24%,rgba(239,132,55,.28),transparent 42%),linear-gradient(125deg,#fff 0%,#edf1f7 52%,#fff2e6 100%);background-attachment:fixed}
.hero{max-width:1088px;margin:0 auto 2rem;padding:clamp(1.1rem,5vw,2.4rem);border:1px solid rgba(255,255,255,.85);border-radius:1.25rem;background:linear-gradient(120deg,rgba(255,255,255,.88),rgba(243,247,252,.78) 54%,rgba(255,239,224,.8));box-shadow:0 18px 45px rgba(25,51,88,.12);backdrop-filter:blur(10px);text-align:left}
h1,h2{color:#193358}
h1{font-size:clamp(2rem,5vw,3rem);line-height:1.12;letter-spacing:-.03em;margin:0 0 .8rem;max-width:20ch}
h1:after{content:"";display:block;width:4rem;height:3px;margin-top:.8rem;border-radius:3px;background:linear-gradient(90deg,#193358,#e9863b)}
.hero-copy{max-width:58ch;margin:0;color:#43536a;font-size:1.05rem;line-height:1.6}
.atlas-scroll{max-width:100%;overflow:auto;margin:1.5rem auto;border:1px solid rgba(25,51,88,.18);border-radius:.7rem;background:#fff;box-shadow:0 12px 30px rgba(25,51,88,.12);scroll-behavior:smooth}
.atlas-image{display:block;width:${atlasWidth}px;height:${atlasHeight}px;transform-origin:0 0;transition:transform 450ms cubic-bezier(.2,.8,.2,1)}
.lookup{display:flex;flex-wrap:wrap;gap:.65rem;align-items:center;margin:1.35rem 0 0;padding:1rem 0 0;border-top:1px solid rgba(25,51,88,.16)}
.lookup label{flex:0 0 100%;font-weight:600;color:#193358}
.lookup input{box-sizing:border-box;flex:1 1 15rem;min-width:0;min-height:44px;font:inherit;padding:.55rem .7rem;border:1px solid rgba(25,51,88,.35);border-radius:.45rem;background:rgba(255,255,255,.9)}
.lookup button{min-height:44px;font:inherit;padding:.5rem .85rem;cursor:pointer;border:0;border-radius:.45rem;background:linear-gradient(110deg,#193358,#e9863b);color:#fff}
.lookup button[type=reset]{border:1px solid rgba(25,51,88,.25);background:rgba(255,255,255,.85);color:#193358}
.lookup-status{min-height:1.5em;margin:.75rem 0 0;color:#43536a}
#lookup-matches{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.5rem}
table{border-collapse:collapse;width:100%;margin-top:2rem;background:rgba(255,255,255,.84)}
thead{background:#193358;color:#fff}
th,td{text-align:left;padding:.5rem;border-bottom:1px solid #ddd}
tr:target{background:#fff3bf}
tr.is-match{background:#fff3bf;outline:2px solid #f0c419}
tr[hidden]{display:none}
</style>
</head>
<body>
<header class="hero">
<h1>Nigerian bank logos and codes</h1>
<p class="hero-copy">Each logo tile is 64 × 64 px at natural size. Search by bank code to zoom into its logo in the atlas.</p>
<form class="lookup" id="code-lookup">
<label for="bank-code">Find a logo by bank code:</label>
<input id="bank-code" name="code" type="search" autocomplete="off" placeholder="Enter bank code" required>
<button type="submit">Find logo</button>
<button type="reset">Show all banks</button>
</form>
<p class="lookup-status" id="lookup-status" aria-live="polite"></p>
<div id="lookup-matches"></div>
</header>
<div class="atlas-scroll">
<object class="atlas-image" id="bank-logo-atlas" data="bank_logos_atlas.svg" type="image/svg+xml" aria-label="All Nigerian bank logos in an interactive atlas">
Your browser does not support SVG images.
</object>
</div>
<h2>Bank-code directory</h2>
<table><thead><tr><th>Bank</th><th>Code</th><th>Original logo</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody></table>
<script>
const lookupForm = document.getElementById("code-lookup");
const codeInput = document.getElementById("bank-code");
const lookupStatus = document.getElementById("lookup-status");
const lookupMatches = document.getElementById("lookup-matches");
const atlasViewport = document.querySelector(".atlas-scroll");
const atlasImage = document.getElementById("bank-logo-atlas");
const bankRows = Array.from(document.querySelectorAll("tr[data-code]"));
const atlasColumns = ${COLUMNS};
const tileSize = ${TILE_SIZE};
const zoomScale = 3;

function showBankLogo(row) {
  const index = Number(row.dataset.index);
  const centerX = ((index % atlasColumns) * tileSize + tileSize / 2) * zoomScale;
  const centerY = (Math.floor(index / atlasColumns) * tileSize + tileSize / 2) * zoomScale;
  atlasImage.style.transform = "scale(" + zoomScale + ")";
  bankRows.forEach((bankRow) => {
    const matchesCode = bankRow.dataset.code === row.dataset.code;
    bankRow.hidden = !matchesCode;
    bankRow.classList.toggle("is-match", matchesCode);
  });
  requestAnimationFrame(() => atlasViewport.scrollTo({
    left: Math.max(0, centerX - atlasViewport.clientWidth / 2),
    top: Math.max(0, centerY - atlasViewport.clientHeight / 2),
  }));
  row.scrollIntoView({ behavior: "smooth", block: "center" });
}

function showFullAtlas() {
  atlasImage.style.transform = "";
  atlasViewport.scrollTo({ left: 0, top: 0 });
  bankRows.forEach((row) => {
    row.hidden = false;
    row.classList.remove("is-match");
  });
}

lookupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  const matches = bankRows.filter((row) => row.dataset.code.trim().toUpperCase() === code);
  lookupMatches.replaceChildren();

  if (matches.length === 0) {
    showFullAtlas();
    lookupStatus.textContent = "No bank found for that code. Check the code and try again.";
    return;
  }

  showBankLogo(matches[0]);
  lookupStatus.textContent =
    matches.length === 1
      ? "Bank found. Its code is highlighted in the directory below."
      : matches.length + " banks use this code. Matching records are shown below; select a bank to zoom to its logo.";
  matches.slice(1).forEach((row) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = row.dataset.name;
    button.addEventListener("click", () => showBankLogo(row));
    lookupMatches.append(button);
  });
});

lookupForm.addEventListener("reset", () => {
  lookupMatches.replaceChildren();
  lookupStatus.textContent = "";
  showFullAtlas();
});
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(ROOT, "bank_codes.html"), page, "utf8");
  return missingCount;
}

function writeCsv(banks) {
  const quoteCsv = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = [
    CSV_FIELDS.join(","),
    ...banks.map((bank) => CSV_FIELDS.map((field) => quoteCsv(bank[field])).join(",")),
  ];
  fs.writeFileSync(path.join(ROOT, "banks.csv"), `\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
}

function main() {
  const banks = loadBanks();
  const logos = banks.map(readLogo);
  writeCsv(banks);
  writeAtlas(banks, logos);
  const missingCount = writeHtml(banks, logos);
  console.log("Generated locally from banks.json and logos_64x64.");
  console.log(`Bank records: ${banks.length}`);
  console.log(`64x64 local logos: ${banks.length - missingCount}`);
  console.log(`Missing logo files: ${missingCount}`);
  console.log("Created banks.csv, bank_logos_atlas.svg, bank_codes.html");
}

main();
