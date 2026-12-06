// Test de regresión de SEC-22 (T-0011): server.cjs no puede caerse con una URI malformada.
// Runner: node:test (node --test server.test.cjs), sin dependencias.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

let server;
let port;
let tmp;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "frontend-server-"));
  const dist = path.join(tmp, "dist");
  fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
  fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>ok</title>");
  fs.writeFileSync(path.join(dist, "assets", "app.js"), "console.log('app')");
  fs.writeFileSync(path.join(dist, "sw.js"), "self.skipWaiting()");
  fs.writeFileSync(path.join(dist, "offline.html"), "<!doctype html><title>offline</title>");
  fs.writeFileSync(path.join(dist, "app.webmanifest"), "{}");
  fs.writeFileSync(path.join(dist, "logo.png"), "png");
  fs.writeFileSync(path.join(tmp, "secreto.txt"), "no debe salir");
  process.env.DIST_DIR = dist;
  ({ server } = require("./server.cjs"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
});

// http.request con path crudo: fetch normalizaría la URL y no enviaría estos casos.
function request(rawPath, method = "GET") {
  return new Promise((resolve, reject) => {
    http
      .request({ host: "127.0.0.1", port, path: rawPath, method }, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            type: res.headers["content-type"],
            cache: res.headers["cache-control"],
            body,
          }),
        );
      })
      .on("error", reject)
      // Si el servidor se cae, la petición se queda sin respuesta: fallar rápido.
      .setTimeout(2000, function () {
        this.destroy(new Error(`sin respuesta a ${method} ${rawPath}`));
      })
      .end();
  });
}

test("responde 400 a URIs malformadas y sigue atendiendo", async () => {
  for (const raw of ["/%E0%A4%A", "/%", "/%00"]) {
    assert.equal((await request(raw)).status, 400, raw);
  }
  const res = await request("/");
  assert.equal(res.status, 200);
  assert.match(res.body, /<title>ok<\/title>/);
});

test("no sirve ficheros fuera de dist con '..' codificado", async () => {
  for (const raw of [
    "/..%2fsecreto.txt",
    "/%2e%2e/secreto.txt",
    "/..%2f..%2fetc/passwd",
    "/%2e%2e/%2e%2e/etc/passwd",
    "/../secreto.txt",
  ]) {
    const res = await request(raw);
    assert.ok([400, 200].includes(res.status), `${raw}: ${res.status}`);
    assert.doesNotMatch(res.body, /no debe salir/, raw);
    assert.doesNotMatch(res.body, /root:/, raw);
    if (res.status === 200) assert.match(res.body, /<title>ok<\/title>/, raw);
  }
});

test("las rutas válidas se comportan como antes", async () => {
  const file = await request("/assets/app.js");
  assert.equal(file.status, 200);
  assert.equal(file.type, "text/javascript; charset=utf-8");
  assert.equal(file.body, "console.log('app')");

  const spa = await request("/ordenes/123?tab=1");
  assert.equal(spa.status, 200);
  assert.equal(spa.type, "text/html; charset=utf-8");
  assert.match(spa.body, /<title>ok<\/title>/);

  const post = await request("/no-existe", "POST");
  assert.equal(post.status, 404);
  assert.deepEqual(JSON.parse(post.body), { message: "Not found" });
});

test(".webmanifest se sirve como application/manifest+json", async () => {
  const res = await request("/app.webmanifest");
  assert.equal(res.status, 200);
  assert.equal(res.type, "application/manifest+json");
});

test("Cache-Control: no-cache en sw.js, index.html, / , offline.html y el fallback de la SPA", async () => {
  for (const raw of ["/sw.js", "/index.html", "/", "/offline.html", "/ordenes/123", "/no/existe.js"]) {
    const res = await request(raw);
    assert.equal(res.status, 200, raw);
    assert.equal(res.cache, "no-cache", raw);
  }
  assert.equal((await request("/sw.js")).type, "text/javascript; charset=utf-8");
});

test("/assets/* existente es inmutable; otros ficheros no llevan Cache-Control", async () => {
  assert.equal((await request("/assets/app.js")).cache, "public, max-age=31536000, immutable");
  assert.equal((await request("/logo.png")).cache, undefined);
});

test("/assets/* inexistente es 404 y nunca index.html", async () => {
  for (const raw of ["/assets/viejo-abc123.js", "/assets/", "/assets/sub/x.css"]) {
    for (const method of ["GET", "HEAD"]) {
      const res = await request(raw, method);
      assert.equal(res.status, 404, `${method} ${raw}`);
      assert.notEqual(res.cache, "public, max-age=31536000, immutable", raw);
      assert.doesNotMatch(res.body, /<title>ok<\/title>/, raw);
    }
  }
});
