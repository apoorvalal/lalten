import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import test from "node:test";

const execFileAsync = promisify(execFile);
const projectDir = path.resolve(import.meta.dirname, "..");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const jpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EF//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EF//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EF//2Q==",
  "base64",
);
const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vuUAAA=", "base64").subarray(0, -2);

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitFor(url, processOutput) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    if (processOutput.exited) throw new Error(`server exited early:\n${processOutput.text}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`server did not become ready:\n${processOutput.text}`);
}

async function jsonRequest(baseUrl, route, { method = "GET", cookie, body, raw } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (raw !== undefined) headers["Content-Type"] = "application/octet-stream";
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : raw,
  });
  let payload = null;
  if ((response.headers.get("content-type") || "").includes("application/json")) {
    payload = await response.json();
  }
  return { response, payload };
}

test("note figures stay note-scoped and follow owner/share authorization", async (t) => {
  const backendPort = await freePort();
  const proxyPort = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jot-figures-test-"));
  const processOutput = { text: "", exited: false };
  const child = spawn(process.execPath, [path.join(projectDir, "dist/server.js")], {
    cwd: projectDir,
    env: { ...process.env, PORT: String(backendPort), DATA_DIR: dataDir, BASE_PATH: "/jot" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => { processOutput.text += chunk; });
  child.stderr.on("data", (chunk) => { processOutput.text += chunk; });
  child.once("exit", () => { processOutput.exited = true; });

  const proxy = http.createServer((req, res) => {
    if (!req.url?.startsWith("/jot/")) {
      res.writeHead(404).end();
      return;
    }
    const upstream = http.request({
      hostname: "127.0.0.1",
      port: backendPort,
      method: req.method,
      path: req.url.slice("/jot".length),
      headers: { ...req.headers, host: req.headers.host, "x-forwarded-proto": "http" },
    }, (upstreamResponse) => {
      res.writeHead(upstreamResponse.statusCode || 500, upstreamResponse.headers);
      upstreamResponse.pipe(res);
    });
    upstream.on("error", (error) => res.writeHead(502).end(error.message));
    req.pipe(upstream);
  });
  await new Promise((resolve, reject) => proxy.listen(proxyPort, "127.0.0.1", resolve).once("error", reject));

  t.after(async () => {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    await new Promise((resolve) => proxy.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${proxyPort}/jot`;
  await waitFor(`${baseUrl}/health`, processOutput);

  const setup = await jsonRequest(baseUrl, "/api/auth/setup", {
    method: "POST",
    body: { password: "test-password", confirmPassword: "test-password" },
  });
  assert.equal(setup.response.status, 200);
  const ownerCookie = `md_owner_session=${setup.payload.token}`;

  const first = await jsonRequest(baseUrl, "/api/notes", { method: "POST", cookie: ownerCookie });
  const second = await jsonRequest(baseUrl, "/api/notes", { method: "POST", cookie: ownerCookie });
  const noteId = first.payload.note.id;
  const otherNoteId = second.payload.note.id;

  const unauthorizedUpload = await jsonRequest(baseUrl, `/api/notes/${noteId}/assets`, { method: "POST", raw: png });
  assert.equal(unauthorizedUpload.response.status, 401);

  const upload = await jsonRequest(
    baseUrl,
    `/api/notes/${noteId}/assets?alt=${encodeURIComponent("Synthetic chart")}&caption=${encodeURIComponent("Figure 1. Test values.")}`,
    { method: "POST", cookie: ownerCookie, raw: png },
  );
  assert.equal(upload.response.status, 201);
  assert.equal(upload.payload.asset.contentType, "image/png");
  assert.equal(upload.payload.asset.width, 1);
  assert.equal(upload.payload.asset.height, 1);
  assert.match(upload.payload.asset.id, /^[a-f0-9]{36}$/);
  assert.equal(upload.payload.asset.url, `/jot/api/notes/${noteId}/assets/${upload.payload.asset.id}`);
  assert.match(upload.payload.markdown, /alt="Synthetic chart"/);
  assert.match(upload.payload.markdown, /<figcaption>Figure 1\. Test values\.<\/figcaption>/);
  assert.ok(fs.existsSync(path.join(dataDir, "assets", noteId, `${upload.payload.asset.id}.png`)));
  assert.ok(!fs.existsSync(path.join(projectDir, "public", upload.payload.asset.id)));

  for (const [bytes, contentType] of [[jpeg, "image/jpeg"], [webp, "image/webp"]]) {
    const typedUpload = await jsonRequest(baseUrl, `/api/notes/${noteId}/assets?alt=Format%20check`, {
      method: "POST",
      cookie: ownerCookie,
      raw: bytes,
    });
    assert.equal(typedUpload.response.status, 201, `${contentType}: ${JSON.stringify(typedUpload.payload)}`);
    assert.equal(typedUpload.payload.asset.contentType, contentType);
    assert.equal(typedUpload.payload.asset.width, 1);
    assert.equal(typedUpload.payload.asset.height, 1);
  }

  const ownerAsset = await fetch(`${baseUrl}/api/notes/${noteId}/assets/${upload.payload.asset.id}`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(ownerAsset.status, 200);
  assert.equal(ownerAsset.headers.get("content-type"), "image/png");
  assert.match(ownerAsset.headers.get("cache-control"), /no-store/);
  assert.deepEqual(Buffer.from(await ownerAsset.arrayBuffer()), png);

  const privateAsset = await fetch(`${baseUrl}/api/notes/${noteId}/assets/${upload.payload.asset.id}`);
  assert.equal(privateAsset.status, 401);

  const malformed = await jsonRequest(baseUrl, `/api/notes/${noteId}/assets`, {
    method: "POST",
    cookie: ownerCookie,
    raw: Buffer.from("<svg><script>alert(1)</script></svg>"),
  });
  assert.equal(malformed.response.status, 415);

  const oversized = await jsonRequest(baseUrl, `/api/notes/${noteId}/assets`, {
    method: "POST",
    cookie: ownerCookie,
    raw: Buffer.alloc(5 * 1024 * 1024 + 1),
  });
  assert.equal(oversized.response.status, 413);

  const makeViewable = await jsonRequest(baseUrl, `/api/notes/${noteId}`, {
    method: "PUT",
    cookie: ownerCookie,
    body: { markdown: upload.payload.markdown, shareAccess: "view" },
  });
  assert.equal(makeViewable.response.status, 200);

  const ownerNote = await jsonRequest(baseUrl, `/api/notes/${noteId}`, { cookie: ownerCookie });
  const shareId = ownerNote.payload.note.shareId;
  assert.match(ownerNote.payload.note.renderedHtml, new RegExp(`/jot/api/notes/${noteId}/assets/${upload.payload.asset.id}`));
  assert.match(ownerNote.payload.note.renderedHtml, /alt="Synthetic chart"/);
  assert.match(ownerNote.payload.note.renderedHtml, /<figcaption>Figure 1\. Test values\.<\/figcaption>/);

  const ownerRender = await jsonRequest(baseUrl, "/api/render", {
    method: "POST",
    cookie: ownerCookie,
    body: { noteId, markdown: upload.payload.markdown },
  });
  assert.equal(ownerRender.response.status, 200);
  assert.match(ownerRender.payload.html, new RegExp(`/jot/api/notes/${noteId}/assets/${upload.payload.asset.id}`));

  for (const access of ["view", "comment"]) {
    await jsonRequest(baseUrl, `/api/notes/${noteId}`, {
      method: "PUT",
      cookie: ownerCookie,
      body: { shareAccess: access },
    });
    const sharedNote = await jsonRequest(baseUrl, `/api/share/${shareId}`);
    assert.equal(sharedNote.response.status, 200);
    const sharedAssetPath = `/jot/api/share/${shareId}/notes/${noteId}/assets/${upload.payload.asset.id}`;
    assert.match(sharedNote.payload.note.renderedHtml, new RegExp(sharedAssetPath));
    const sharedRender = await jsonRequest(baseUrl, `/api/share/${shareId}/render`, {
      method: "POST",
      body: { markdown: upload.payload.markdown },
    });
    assert.equal(sharedRender.response.status, 200);
    assert.match(sharedRender.payload.html, new RegExp(sharedAssetPath));
    const sharedAsset = await fetch(`http://127.0.0.1:${proxyPort}${sharedAssetPath}`);
    assert.equal(sharedAsset.status, 200);
    assert.match(sharedAsset.headers.get("cache-control"), /no-store/);
  }

  const mismatchedShare = await fetch(`${baseUrl}/api/share/${shareId}/notes/${otherNoteId}/assets/${upload.payload.asset.id}`);
  assert.equal(mismatchedShare.status, 404);
  const mismatchedOwner = await fetch(`${baseUrl}/api/notes/${otherNoteId}/assets/${upload.payload.asset.id}`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(mismatchedOwner.status, 404);

  await jsonRequest(baseUrl, `/api/notes/${otherNoteId}`, {
    method: "PUT",
    cookie: ownerCookie,
    body: { markdown: upload.payload.markdown },
  });
  const otherNote = await jsonRequest(baseUrl, `/api/notes/${otherNoteId}`, { cookie: ownerCookie });
  assert.doesNotMatch(otherNote.payload.note.renderedHtml, new RegExp(`/api/notes/${noteId}/assets/${upload.payload.asset.id}`));

  const revoke = await jsonRequest(baseUrl, `/api/notes/${noteId}`, {
    method: "PUT",
    cookie: ownerCookie,
    body: { shareAccess: "none" },
  });
  assert.equal(revoke.response.status, 200);
  const revokedAsset = await fetch(`${baseUrl}/api/share/${shareId}/notes/${noteId}/assets/${upload.payload.asset.id}`);
  assert.equal(revokedAsset.status, 404);
  const ownerStillAllowed = await fetch(`${baseUrl}/api/notes/${noteId}/assets/${upload.payload.asset.id}`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(ownerStillAllowed.status, 200);

  const keyResponse = await jsonRequest(baseUrl, "/api/keys", {
    method: "POST",
    cookie: ownerCookie,
    body: { label: "figure-test" },
  });
  const cliHome = path.join(dataDir, "cli-home");
  fs.mkdirSync(cliHome);
  const chartPath = path.join(dataDir, "chart.png");
  fs.writeFileSync(chartPath, png);
  const cliEnv = { ...process.env, HOME: cliHome };
  await execFileAsync(process.execPath, [path.join(projectDir, "cli/jot.mjs"), "register", "local", baseUrl, keyResponse.payload.key], { env: cliEnv });
  const cliUpload = await execFileAsync(process.execPath, [
    path.join(projectDir, "cli/jot.mjs"),
    "local",
    "upload",
    noteId,
    chartPath,
    "--alt=CLI chart",
    "--caption=Generated through the existing CLI.",
  ], { env: cliEnv });
  assert.match(cliUpload.stdout, /^<figure class="jot-figure">/);
  assert.match(cliUpload.stdout, new RegExp(`/jot/api/notes/${noteId}/assets/[a-f0-9]{36}`));
  assert.match(cliUpload.stdout, /alt="CLI chart"/);
  assert.match(cliUpload.stdout, /<figcaption>Generated through the existing CLI\.<\/figcaption>/);
  assert.match(cliUpload.stderr, /Uploaded image\/png, 1x1/);

  const ownerPage = await fetch(`${baseUrl}/notes/${noteId}`, { headers: { Cookie: ownerCookie } });
  const ownerPageHtml = await ownerPage.text();
  assert.equal(ownerPage.status, 200);
  assert.match(ownerPageHtml, /window\.__BASE_PATH__ = "\/jot"/);
  assert.match(ownerPageHtml, /src="\/jot\/static\/app\.js"/);
  assert.match(ownerPageHtml, /href="\/jot\/static\/styles\.css"/);

  const deleted = await jsonRequest(baseUrl, `/api/notes/${noteId}`, { method: "DELETE", cookie: ownerCookie });
  assert.equal(deleted.response.status, 200);
  assert.ok(!fs.existsSync(path.join(dataDir, "assets", noteId)));
});
