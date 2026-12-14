// Exercise the actual HTTP route with a throwaway CLI project and database.
import assert from "node:assert/strict";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";

const socket = createServer();
await new Promise((done) => socket.listen(0, "127.0.0.1", done));
const port = String(socket.address().port);
await new Promise((done) => socket.close(done));
const url = "http://127.0.0.1:" + port + "/webhook";
const dir = mkdtempSync(tmpdir() + "/webhook-");
const env = {
  PATH: resolve(process.execPath, "..") + ":" + process.env.PATH,
  HOME: dir,
  XDG_CONFIG_HOME: dir,
  PORT: port,
  HOST: "127.0.0.1",
  DB_PATH: dir + "/test.sqlite",
  NEXT_TELEMETRY_DISABLED: "1",
  WRANGLER_SEND_METRICS: "false",
  CI: "true",
  DURABLEHOOKS_API_URL: "http://127.0.0.1:1",
};
function dh(...args) {
  const result = spawnSync(
    process.execPath,
    [resolve("node_modules/durablehooks/dh.js"), ...args, "--json"],
    { cwd: dir, env, encoding: "utf8", timeout: 15000 },
  );
  if (!result.stdout) throw new Error(result.stderr || String(result.error));
  return JSON.parse(result.stdout);
}
function send(...args) {
  const delivery = dh(
    "trigger",
    "polar",
    "--dev",
    "--data",
    "@" + resolve("fixture.json"),
    ...args,
  );
  return delivery.attempts.map((a) => a.status);
}

let server;
try {
  const project = dh("dev", "polar", "--as", "polar", "--to", url);
  const secret = readFileSync(project.signingKeyFile, "utf8").trim();
  const state = ["--local", "--persist-to", dir + "/state"];
  const vars = dir + "/.dev.vars";
  writeFileSync(vars, "POLAR_WEBHOOK_SECRET=" + secret + "\n", { mode: 0o600 });
  function d1(...args) {
    return execFileSync(
      "wrangler",
      ["d1", "execute", "orders", ...state, ...args],
      { env, encoding: "utf8" },
    );
  }
  d1("--file", "schema.sql");

  server = spawn(
    "wrangler",
    ["dev", "--local", "--ip", "127.0.0.1"].concat(
      "--port",
      port,
      "--persist-to",
      dir + "/state",
      "--env-file",
      vars,
    ),
    { env, stdio: "inherit", detached: true },
  );
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw new Error("Server stopped");
    try {
      await fetch(url, { signal: AbortSignal.timeout(1000) });
      break;
    } catch {
      await delay(200);
    }
  }
  assert.deepEqual(send("--fault", "tampered"), [401]);
  assert.deepEqual(send("--repeat", "2"), [201, 200]);
  assert.deepEqual(send(), [200]);
  const rows = JSON.parse(
    d1("--command", "SELECT order_id, product_id FROM entitlements", "--json"),
  )[0].results;
  assert.deepEqual(
    rows.map((row) => [row.order_id, row.product_id]),
    [
      [
        "db3a6911-50f0-46ba-908b-b722f839ed41",
        "206c3861-f99f-414a-bd63-96df71259325",
      ],
    ],
  );
  console.log(
    "PASS: tampered 401, valid 201, retries 200, one entitlements row",
  );
} finally {
  if (server?.pid && server.exitCode === null) {
    process.kill(-server.pid, "SIGTERM");
    await new Promise((done) => server.once("exit", done));
  }
  rmSync(dir, { recursive: true, force: true });
}
