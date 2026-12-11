import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { createGameServer } from "./app";
if (existsSync(".env")) process.loadEnvFile(".env");
const dataDir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const keyPath = resolve(dataDir, "host-key");
let setupSecret = process.env.HOST_SETUP_SECRET;
if (!setupSecret) {
  if (existsSync(keyPath)) setupSecret = readFileSync(keyPath, "utf8").trim();
  else {
    setupSecret = randomBytes(24).toString("base64url");
    writeFileSync(keyPath, setupSecret + "\n", { mode: 0o600 });
    console.log(
      `First-run host setup key: ${setupSecret}\nKeep this local key private; it is saved in ${keyPath}.`,
    );
  }
}
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be 1–65535.");
const lan = process.argv.includes("--lan");
const bind = lan ? "0.0.0.0" : process.env.HOST || "127.0.0.1";
const originList = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
if (process.env.PUBLIC_JOIN_URL) {
  const u = new URL(process.env.PUBLIC_JOIN_URL);
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw new Error(
      "PUBLIC_JOIN_URL must be an HTTP(S) URL without credentials.",
    );
}
const game = await createGameServer({
  dbPath: resolve(dataDir, "sessions.db"),
  setupSecret,
  allowedOrigins: originList,
  publicJoinUrl: process.env.PUBLIC_JOIN_URL,
  retentionDays: Number(process.env.RETENTION_DAYS || 7),
  dev: process.argv.includes("--dev"),
});
await new Promise<void>((resolve, reject) => {
  game.http.once("error", reject);
  game.http.listen(port, bind, resolve);
});
console.log(
  `Who Owns the Beat?\nLocal: http://localhost:${port}/\nHost key: ${keyPath} (or HOST_SETUP_SECRET)\nBind: ${bind}. Stop with Ctrl+C.`,
);
if (lan) {
  for (const records of Object.values(networkInterfaces()))
    for (const r of records || [])
      if (r.family === "IPv4" && !r.internal)
        console.log(
          `LAN candidate: http://${r.address}:${port}/ — rehearse from a second device; configure PUBLIC_JOIN_URL for QR codes.`,
        );
}
if (process.env.PUBLIC_JOIN_URL)
  console.log(`Participant base: ${process.env.PUBLIC_JOIN_URL}`);
let ending = false;
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, async () => {
    if (ending) return;
    ending = true;
    await game.close();
    process.exit(0);
  });
