#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { Resolver } from "node:dns/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
/* global AbortSignal */

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const flags = new Set(process.argv.slice(2));
const permitted = ["--no-update", "--no-open", "--no-copy"];
if ([...flags].some((flag) => !permitted.includes(flag))) {
  console.error(
    "Usage: npm run workshop -- [--no-update] [--no-open] [--no-copy]",
  );
  process.exit(1);
}
const children = new Set();
let stopping = false;
let failure = "";
function runSync(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: "utf8", ...options });
  if (r.error || r.status !== 0)
    throw new Error(
      command +
        " failed. " +
        (r.error?.message || r.stderr?.trim() || "See output above."),
    );
  return r.stdout?.trim() ?? "";
}
function start(command, args, options = {}) {
  const child = spawn(command, args, {
    detached: true,
    stdio: "inherit",
    ...options,
  });
  children.add(child);
  child.on("error", (err) => {
    failure = command + ": " + err.message;
  });
  return child;
}
function check(child, label) {
  if (failure) throw new Error(failure);
  if (stopping) throw new Error("Stopped.");
  if (child && (child.exitCode !== null || child.signalCode !== null))
    throw new Error(label + " stopped unexpectedly.");
}
async function command(name, args) {
  const p = start(name, args);
  await new Promise((done, reject) => {
    p.once("error", reject);
    p.once("exit", (code) =>
      code === 0
        ? done()
        : reject(new Error(name + " exited with code " + code)),
    );
  });
  children.delete(p);
  check();
}
function signalGroup(child, signal) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    /* Already exited. */
  }
}
async function cleanup() {
  for (const p of children) signalGroup(p, "SIGTERM");
  await delay(1200);
  for (const p of children) signalGroup(p, "SIGKILL");
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    if (!stopping) {
      stopping = true;
      console.log("\nStopping workshop and tunnel...");
      void cleanup().then(() => process.exit(0));
    }
  });
}
async function assertPortFree(port) {
  const probe = createServer();
  await new Promise((done, reject) => {
    probe.once("error", () =>
      reject(
        new Error(
          "Port " +
            port +
            " is already in use. Stop the previous workshop before launching another.",
        ),
      ),
    );
    probe.listen(port, "127.0.0.1", () => probe.close(done));
  });
}
// Some home routers cache NXDOMAIN for fresh quick-tunnel names. Probe the
// actual HTTPS endpoint with an independent resolver, preserving TLS validation.
// This never changes DNS settings on the Mac or any participant's device.
async function publicHealthFallback(base) {
  const hostname = new URL(base).hostname;
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);
  try {
    const [address] = await resolver.resolve4(hostname);
    if (!address) return false;
    const response = runSync(
      "curl",
      [
        "--fail",
        "--silent",
        "--show-error",
        "--max-time",
        "5",
        "--resolve",
        hostname + ":443:" + address,
        base + "/api/health",
      ],
      { timeout: 6500 },
    );
    return JSON.parse(response).ok === true;
  } catch {
    return false;
  }
}
async function waitHealthy(base, child, timeout, label) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    check(child, label);
    try {
      const response = await fetch(base + "/api/health", {
        signal: AbortSignal.timeout(4000),
        cache: "no-store",
      });
      if (response.ok && (await response.json()).ok === true) return;
    } catch {
      /* Tunnel DNS and server startup may take a moment. */
    }
    if (base.startsWith("https://") && (await publicHealthFallback(base))) {
      console.log(
        "Public HTTPS verified via independent DNS; local DNS may need time to refresh.",
      );
      return;
    }
    await delay(750);
  }
  throw new Error(
    label +
      " did not become reachable in time. Try again or check your network.",
  );
}
async function main() {
  if (Number(process.versions.node.split(".")[0]) !== 24)
    throw new Error(
      "Use Node.js 24 LTS (the installed workshop shortcut chooses it automatically).",
    );
  if (existsSync(".env")) process.loadEnvFile(".env");
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT.");
  await assertPortFree(port);
  runSync("cloudflared", ["--version"]);
  if (!flags.has("--no-update")) {
    if (runSync("git", ["status", "--porcelain"]))
      throw new Error(
        "Repository has uncommitted changes. Commit or stash them before running workshop; nothing was overwritten.",
      );
    if (runSync("git", ["branch", "--show-current"]) !== "main")
      throw new Error("Switch to main before running workshop.");
    console.log("Checking for updates...");
    await command("git", ["pull", "--ff-only", "origin", "main"]);
  }
  const revision = runSync("git", ["rev-parse", "HEAD"]);
  const depsFingerprint = createHash("sha256")
    .update(readFileSync("package-lock.json"))
    .update(process.version)
    .digest("hex");
  const depsStamp = "node_modules/.workshop-deps";
  const buildStamp = "dist/.workshop-build";
  const matches = (path, value) =>
    existsSync(path) && readFileSync(path, "utf8") === value;
  if (
    !matches(depsStamp, depsFingerprint) ||
    !existsSync("node_modules/.bin/tsx")
  ) {
    console.log("Installing locked dependencies...");
    await command("npm", ["ci"]);
    writeFileSync(depsStamp, depsFingerprint);
  }
  const buildFingerprint = revision + ":" + depsFingerprint;
  if (
    runSync("git", ["status", "--porcelain"]) ||
    !matches(buildStamp, buildFingerprint) ||
    !existsSync("dist/index.html")
  ) {
    console.log("Building the app...");
    await command("npm", ["run", "build"]);
    writeFileSync(buildStamp, buildFingerprint);
  } else console.log("App is already built.");
  const dataDir = resolve(process.env.DATA_DIR || ".data");
  const keyPath = resolve(dataDir, "host-key");
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  // Match the server's setup-key precedence, without ever printing the key.
  let secret = process.env.HOST_SETUP_SECRET;
  if (!secret) {
    if (!existsSync(keyPath)) {
      try {
        writeFileSync(keyPath, randomBytes(24).toString("base64url") + "\n", {
          mode: 0o600,
          flag: "wx",
        });
      } catch (err) {
        if (err.code !== "EEXIST") throw err;
      }
    }
    secret = readFileSync(keyPath, "utf8").trim();
  }
  if (!secret) throw new Error("Host setup key is empty.");
  console.log("Starting temporary public HTTPS tunnel...");
  const tunnel = start(
    "cloudflared",
    ["tunnel", "--url", "http://127.0.0.1:" + port],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  let publicUrl;
  const collect = (chunk) => {
    output = (output + chunk.toString()).slice(-24000);
    publicUrl ||= output.match(
      /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i,
    )?.[0];
  };
  tunnel.stdout.on("data", collect);
  tunnel.stderr.on("data", collect);
  const deadline = Date.now() + 60000;
  while (!publicUrl && Date.now() < deadline) {
    check(tunnel, "Cloudflare tunnel");
    await delay(250);
  }
  if (!publicUrl)
    throw new Error(
      "Cloudflare did not issue a public URL. Check your internet connection or try again.",
    );
  const server = start(
    process.execPath,
    ["--import", "tsx", "src/server/index.ts"],
    {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        DATA_DIR: dataDir,
        HOST_SETUP_SECRET: secret,
        PUBLIC_JOIN_URL: publicUrl + "/",
        ALLOWED_ORIGINS: publicUrl,
      },
    },
  );
  await waitHealthy("http://127.0.0.1:" + port, server, 30000, "Local server");
  await waitHealthy(publicUrl, tunnel, 90000, "Public tunnel");
  check(server, "Game server");
  if (process.platform === "darwin") {
    const awake = start("caffeinate", ["-i", "-w", String(process.pid)], {
      stdio: "ignore",
    });
    check(awake, "Wake lock");
    if (!flags.has("--no-copy")) {
      runSync("pbcopy", [], {
        input: secret,
        stdio: ["pipe", "ignore", "pipe"],
      });
      console.log(
        "Private host key copied. Paste it into Host a workshop when prompted.",
      );
    }
  } else if (!flags.has("--no-copy")) {
    console.log(
      "Read your private setup key locally from " +
        keyPath +
        " (or your HOST_SETUP_SECRET configuration).",
    );
  }
  console.log("\nWorkshop ready: " + publicUrl + "/");
  const hostUrl = "http://localhost:" + port + "/";
  console.log("Host on this Mac: " + hostUrl);
  console.log(
    "Keep this Terminal open. Share only the participant QR/link. Ctrl+C stops both services.",
  );
  if (!flags.has("--no-open") && process.platform === "darwin") {
    try {
      runSync("open", [hostUrl]);
    } catch {
      console.log("Open the local host URL above manually.");
    }
  }
  while (!stopping) {
    check(server, "Game server");
    check(tunnel, "Cloudflare tunnel");
    await delay(500);
  }
}
try {
  await main();
} catch (err) {
  if (!stopping) {
    console.error("Workshop could not start: " + err.message);
    stopping = true;
    await cleanup();
    process.exitCode = 1;
  }
}
