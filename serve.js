const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {
  findBankByCode,
  findBankBySlugOrCode,
  getSafeLogoUrl,
  isValidIdentifier,
} = require("./api/_lookup");

const ROOT = __dirname;
const PORT = 8000;
const MIME_TYPES = {
  ".csv": "text/csv; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function sendJson(response, statusCode, value, method = "GET") {
  const body = JSON.stringify(value);
  response.writeHead(statusCode, {
    "Content-Type": MIME_TYPES[".json"],
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "public, max-age=300",
  });
  response.end(method === "HEAD" ? undefined : body);
}

function loadBanks(response, callback) {
  fs.readFile(path.join(ROOT, "banks.json"), "utf8", (error, data) => {
    if (error) {
      sendJson(response, 500, { error: "Unable to load bank data" });
      return;
    }

    try {
      callback(JSON.parse(data.replace(/^\uFEFF/, "")));
    } catch (parseError) {
      console.error(`Could not read bank data: ${parseError.message}`);
      sendJson(response, 500, { error: "Unable to read bank data" });
    }
  });
}

function sendLogoRedirect(response, identifier, finder, invalidMessage, notFoundMessage) {
  if (!isValidIdentifier(identifier)) {
    response.writeHead(400, { "X-Content-Type-Options": "nosniff" });
    response.end(invalidMessage);
    return;
  }

  loadBanks(response, (banks) => {
    const bank = finder(banks, identifier);
    const logoUrl = getSafeLogoUrl(bank);
    if (!logoUrl) {
      response.writeHead(404, { "X-Content-Type-Options": "nosniff" });
      response.end(notFoundMessage);
      return;
    }

    response.writeHead(302, {
      Location: logoUrl,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    });
    response.end();
  });
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  if (pathname === "/api/banks") {
    loadBanks(response, (banks) => {
      sendJson(response, 200, banks, request.method);
    });
    return;
  }

  const logoMatch = pathname.match(/^\/api\/logo\/([^/]+)$/);
  if (logoMatch) {
    sendLogoRedirect(
      response,
      logoMatch[1].trim(),
      findBankBySlugOrCode,
      "Invalid logo identifier",
      "Logo not found"
    );
    return;
  }

  const bankCodeMatch = pathname.match(/^\/api\/banks\/([^/]+)$/);
  if (bankCodeMatch) {
    sendLogoRedirect(
      response,
      bankCodeMatch[1].trim(),
      findBankByCode,
      "Invalid bank code",
      "Bank code not found"
    );
    return;
  }

  const relativePath =
    pathname === "/"
      ? "index.html"
      : ["index.html", "banks.csv"].includes(pathname.slice(1))
        ? pathname.slice(1)
        : null;

  if (!relativePath) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const filePath = path.join(ROOT, ...relativePath.split("/"));
  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Content-Length": stats.size,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
    } else {
      fs.createReadStream(filePath).pipe(response);
    }
  });
});

server.on("error", (error) => {
  console.error(`Could not start local website: ${error.message}`);
  process.exitCode = 1;
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Bank directory website running at http://127.0.0.1:${PORT}/`);
});

module.exports = server;
