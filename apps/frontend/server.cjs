const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PORT || 80);
const distDir = process.env.DIST_DIR
  ? path.resolve(process.env.DIST_DIR)
  : path.join(__dirname, "dist");

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function isDocumentRequest(method) {
  return method === "GET" || method === "HEAD";
}

function sendFile(filePath, res) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = contentTypes[ext] || "application/octet-stream";

  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(filePath).pipe(res);
}

function badRequest(res) {
  res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Bad request");
}

const server = http.createServer((req, res) => {
  const method = (req.method || "GET").toUpperCase();

  // Una URI malformada (p. ej. /%E0%A4%A) hace lanzar a decodeURIComponent:
  // sin este try/catch el proceso se cae y el taller se queda sin interfaz (SEC-22).
  let requestPath;
  try {
    requestPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch {
    badRequest(res);
    return;
  }
  if (requestPath.includes("\0")) {
    badRequest(res);
    return;
  }

  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
  const targetPath =
    safePath === "/" ? path.join(distDir, "index.html") : path.join(distDir, safePath);

  // Defensa en profundidad: nada fuera de dist, ni con ".." codificado.
  if (targetPath !== distDir && !targetPath.startsWith(distDir + path.sep)) {
    badRequest(res);
    return;
  }

  fs.stat(targetPath, (error, stats) => {
    if (!error && stats.isFile()) {
      sendFile(targetPath, res);
      return;
    }

    if (!isDocumentRequest(method)) {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ message: "Not found" }));
      return;
    }

    const indexPath = path.join(distDir, "index.html");
    fs.stat(indexPath, (indexError, indexStats) => {
      if (indexError || !indexStats.isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }

      sendFile(indexPath, res);
    });
  });
});

if (require.main === module) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`Frontend server listening on port ${port}`);
  });
}

module.exports = { server };
