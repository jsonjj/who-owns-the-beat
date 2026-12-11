import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { networkInterfaces } from "node:os";

function httpUrl(value: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be an absolute HTTP(S) URL.`);
  }
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error(`${label} must use HTTP(S).`);
  if (url.username || url.password)
    throw new Error(`${label} must not include credentials.`);
  return url;
}
export function diagnosticConfig(env: Record<string, string | undefined>) {
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer from 1 to 65535.");
  const bind = env.HOST || "127.0.0.1";
  const origins = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((value) => {
      const url = httpUrl(value, "ALLOWED_ORIGINS");
      if (url.origin !== value)
        throw new Error(
          "ALLOWED_ORIGINS entries must be origins without paths or trailing slash.",
        );
      return url.origin;
    });
  return {
    port,
    bind,
    url: `http://127.0.0.1:${port}/`,
    joinUrl: env.PUBLIC_JOIN_URL
      ? httpUrl(env.PUBLIC_JOIN_URL, "PUBLIC_JOIN_URL").href
      : null,
    origins,
    dataDir: resolve(env.DATA_DIR || ".data"),
  };
}

async function main() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const config = diagnosticConfig(process.env);
  let failures = 0;
  const check = (ok: boolean, message: string) => {
    console.log(`${ok ? "PASS" : "CHECK"} ${message}`);
    if (!ok) failures++;
  };
  console.log("Who Owns the Beat? — read-only hosting check");
  check(
    Number(process.versions.node.split(".")[0]) === 24,
    `Node ${process.versions.node}; use Node 24 LTS (.nvmrc).`,
  );
  check(existsSync("package-lock.json"), "Pinned npm lockfile exists.");
  check(
    existsSync("dist/index.html"),
    "Production frontend: npm run build creates dist/index.html.",
  );
  console.log(
    `Local app: ${config.url}\nConfigured bind: ${config.bind} (npm run start:lan explicitly overrides this to 0.0.0.0).`,
  );
  console.log(
    `Private data: ${config.dataDir}\nHost key: stored locally in the data directory or HOST_SETUP_SECRET; this check never prints its value.`,
  );
  console.log(
    `Participant base: ${config.joinUrl || "uses the actual request URL; set PUBLIC_JOIN_URL for a stable classroom QR URL."}`,
  );
  console.log(
    `Allowed extra frontend origins: ${config.origins.join(", ") || "none; same-origin only"}`,
  );
  try {
    const url = new URL("api/health", config.url);
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const body = (await response.json()) as { ok?: boolean; version?: number };
    check(
      response.ok && body.ok === true && body.version === 1,
      "Local game backend is responding with the compatible health protocol.",
    );
    for (const origin of config.origins) {
      const cors = await fetch(url, {
        headers: { Origin: origin },
        signal: AbortSignal.timeout(3000),
      });
      check(
        cors.ok && cors.headers.get("Access-Control-Allow-Origin") === origin,
        `Backend accepts configured frontend origin ${origin}.`,
      );
    }
  } catch {
    check(
      false,
      "Local backend is not reachable. Run npm start (after build) or npm run dev in another terminal, then rerun npm run check.",
    );
  }
  console.log(
    "LAN candidates (reachable only after explicit LAN startup and subject to classroom Wi-Fi rules):",
  );
  let candidates = 0;
  for (const records of Object.values(networkInterfaces()))
    for (const record of records || [])
      if (record.family === "IPv4" && !record.internal) {
        console.log(`  http://${record.address}:${config.port}/`);
        candidates++;
      }
  if (!candidates)
    console.log(
      "  None detected. Join a local network or use localhost for rehearsal.",
    );
  if (
    config.joinUrl &&
    new URL(config.joinUrl).protocol === "http:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(
      new URL(config.joinUrl).hostname,
    )
  )
    console.log(
      "Use HTTPS for internet access and any backend connected from GitHub Pages; an HTTPS frontend cannot connect to an HTTP backend because of mixed-content restrictions.",
    );
  console.log(
    "No tunnel, port forwarding, firewall change, or public exposure was started. Test the participant URL from a second physical device and rehearse WebSockets, QR, audio, reconnect, and the complete host flow.",
  );
  console.log(
    "Optional tunnel (only when you choose): cloudflared tunnel --url http://127.0.0.1:" +
      config.port,
  );
  console.log(
    "Set PUBLIC_JOIN_URL to the issued HTTPS URL and ALLOWED_ORIGINS to any separate frontend origin, then restart. Stop server/tunnel with Ctrl+C.",
  );
  process.exitCode = failures ? 1 : 0;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(
      error instanceof Error ? error.message : "Diagnostics failed.",
    );
    process.exitCode = 1;
  });
