/** Real loopback Socket.IO rehearsal, including up to 90 independent session credentials.
 * Synthetic aliases and temporary DB only. Optional --browser verifies real Chrome
 * desktop and handset-sized ballots; no physical audio/network hardware is simulated.
 */
import { io, type Socket } from "socket.io-client";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createGameServer } from "../src/server/app";
import { initialMusic, presetProposal } from "../src/shared/domain";
import {
  ROLES,
  type Ack,
  type RoomView,
  type Session,
  type TrackKind,
} from "../src/shared/types";

type Client = { socket: Socket; session: Session; view: () => RoomView };
const mb = (bytes: number) => Math.round((bytes / 1048576) * 100) / 100;
async function checkLargeBallot(
  url: string,
  participants: Client[],
  studioCount: number,
  studioSize: number,
) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    await mkdir("test-results/large-room", { recursive: true });
    for (const device of [
      {
        name: "mobile",
        width: 320,
        height: 700,
        perPage: 4,
        client: participants[0],
      },
      {
        name: "desktop",
        width: 1280,
        height: 800,
        perPage: 6,
        client: participants[studioSize],
      },
    ]) {
      const context = await browser.newContext({
        viewport: { width: device.width, height: device.height },
      });
      try {
        await context.addInitScript(
          ({ session, url }) => {
            localStorage.setItem(
              "beat.session:" + url,
              JSON.stringify(session),
            );
            sessionStorage.setItem(
              "beat.session:" + url,
              JSON.stringify(session),
            );
          },
          { session: device.client.session, url },
        );
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(url + "/#/room/" + device.client.session.roomId);
        await page
          .getByRole("heading", { name: "Choose your favorite." })
          .waitFor();
        const expected = studioCount - 1;
        await page
          .getByText(new RegExp("of " + expected + " available tracks"))
          .waitFor();
        assert.equal(
          await page.locator(".ballot-choices article").count(),
          Math.min(device.perPage, expected),
        );
        if (expected > device.perPage) {
          await page.getByRole("button", { name: "More tracks →" }).click();
          await page.getByText(new RegExp(device.perPage + 1 + "–")).waitFor();
        }
        const search = page.getByRole("searchbox", { name: "Find a release" });
        const target = "Original synthetic " + studioCount;
        await search.fill(target);
        await page
          .getByRole("heading", { name: target, exact: true })
          .waitFor();
        assert.equal(await page.locator(".ballot-choices article").count(), 1);
        await page.screenshot({
          path: "test-results/large-room/" + device.name + "-search.png",
          fullPage: true,
        });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert.ok(overflow <= 1, device.name + " ballot overflow: " + overflow);
        await page.getByRole("button", { name: "Choose as favorite" }).click();
        await page
          .getByRole("heading", { name: "Choose your runner-up." })
          .waitFor();
        assert.equal(await search.inputValue(), "");
        await search.fill(target);
        await page.getByText("Try another studio or track name.").waitFor();
        await page.getByRole("button", { name: "Clear search" }).click();
        await page
          .getByRole("button", { name: "Choose as runner-up" })
          .first()
          .click();
        await page.getByRole("button", { name: "Submit ballot" }).click();
        await page
          .getByRole("heading", { name: "Your ballot is saved ✓" })
          .waitFor();
        assert.equal(errors.length, 0, errors.join("\n"));
        console.log(
          JSON.stringify({
            browser: device.name,
            width: device.width,
            eligibleTracks: expected,
            ballot: "saved",
            overflow,
          }),
        );
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
async function scenario(
  studioCount: number,
  studioSize: number,
  browserCheck = false,
) {
  const directory = await mkdtemp(join(tmpdir(), "beat-load-"));
  const game = await createGameServer({
    dbPath: join(directory, "room.sqlite"),
    setupSecret: "load-test-only-secret",
  });
  const clients: Client[] = [],
    latencies: number[] = [];
  const baseline = process.memoryUsage().rss;
  let peak = baseline;
  const sample = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss);
  }, 50);
  const started = performance.now();
  try {
    await new Promise<void>((resolve, reject) => {
      game.http.once("error", reject);
      game.http.listen(0, "127.0.0.1", resolve);
    });
    const address = game.http.address();
    if (!address || typeof address === "string")
      throw new Error("No test listening port");
    const url = `http://127.0.0.1:${address.port}`;
    const post = async (path: string, body: unknown, token?: string) => {
      const response = await fetch(url + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(`${path}: ${JSON.stringify(data)}`);
      return data as Session;
    };
    const connect = async (session: Session) => {
      const socket = io(url, {
        auth: { token: session.token },
        transports: ["websocket"],
        forceNew: true,
        autoConnect: false,
        reconnection: false,
      });
      let current: RoomView;
      const client: Client = { socket, session, view: () => current };
      clients.push(client);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Initial room snapshot timeout")),
          15000,
        );
        socket.on("room:state", (value: RoomView) => {
          current = value;
          clearTimeout(timer);
          resolve();
        });
        socket.once("connect_error", reject);
        socket.connect();
      });
      return client;
    };
    const command = async (
      client: Client,
      type: string,
      payload: Record<string, unknown> = {},
      entityRevision?: number,
    ) => {
      const before = performance.now();
      const ack = (await client.socket
        .timeout(20000)
        .emitWithAck("room:command", {
          id: crypto.randomUUID(),
          type,
          phaseEpoch: client.view().phaseEpoch,
          payload,
          ...(entityRevision === undefined ? {} : { entityRevision }),
        })) as Ack;
      latencies.push(performance.now() - before);
      if (!ack.ok) throw new Error(`${type}: ${ack.error}`);
      return ack;
    };
    const session = await post(
        "/api/rooms",
        {
          name: `Load ${studioCount} x ${studioSize}`,
          maxPlayers: studioCount * studioSize,
        },
        "load-test-only-secret",
      ),
      host = await connect(session);
    for (let i = 0; i < studioCount; i++)
      await command(host, "studio.create", {
        name: `Synthetic studio ${i + 1}`,
      });
    const studios = host.view().studios.map((s) => s.id);
    const participants = await Promise.all(
      Array.from({ length: studioCount * studioSize }, async (_, i) =>
        connect(
          await post("/api/join", {
            code: session.code,
            alias: `Synthetic ${i + 1}`,
          }),
        ),
      ),
    );
    await Promise.all(
      participants.map((client, i) =>
        command(client, "studio.join", {
          studioId: studios[Math.floor(i / studioSize)],
        }),
      ),
    );
    const phase = async () => {
      await command(host, "phase.next");
      const epoch = host.view().phaseEpoch;
      await Promise.all(
        participants.map(
          (client) =>
            new Promise<void>((resolve, reject) => {
              if (client.view().phaseEpoch === epoch) {
                resolve();
                return;
              }
              const timer = setTimeout(() => {
                client.socket.off("room:state", listener);
                reject(new Error("Phase broadcast timeout"));
              }, 15000);
              const listener = (view: RoomView) => {
                if (view.phaseEpoch === epoch) {
                  clearTimeout(timer);
                  client.socket.off("room:state", listener);
                  resolve();
                }
              };
              client.socket.on("room:state", listener);
            }),
        ),
      );
    };
    await phase();
    await phase();
    await phase();
    const group = (studioId: string) =>
      participants.filter(
        (c) =>
          c.view().players.find((p) => p.id === c.session.playerId)
            ?.studioId === studioId,
      );
    const holder = (studioId: string, role: string) =>
      group(studioId).find((c) =>
        c
          .view()
          .players.find((p) => p.id === c.session.playerId)
          ?.roles.includes(role as (typeof ROLES)[number]),
      )!;
    const music = initialMusic(208);
    await Promise.all(
      studios.map((id) =>
        command(
          holder(id, "melody"),
          "track.save",
          { kind: "melody", track: music.tracks.melody, share: true },
          0,
        ),
      ),
    );
    await phase();
    await phase();
    await Promise.all(
      studios.flatMap((id) =>
        (["melody", "drums", "bass", "harmony"] as TrackKind[]).map((kind) =>
          command(
            holder(id, kind),
            "track.save",
            { kind, track: music.tracks[kind], share: true },
            kind === "melody" ? 1 : 0,
          ),
        ),
      ),
    );
    await phase();
    await phase();
    await Promise.all(
      studios.map((id) =>
        command(
          holder(id, "remix"),
          "arrangement.save",
          { candidate: 0, arrangement: music.arrangement },
          0,
        ),
      ),
    );
    await phase();
    await phase();
    await Promise.all(
      studios.map(async (id, i) => {
        const publisher = holder(id, "publishing");
        await command(publisher, "branding.save", {
          title: `Original synthetic ${i + 1}`,
          cover: i % 12,
          mood: "Collaborative",
          credit: "contributors",
          acknowledgment: "",
        });
        await command(publisher, "release.publish");
      }),
    );
    await phase();
    await phase();
    await phase();
    if (browserCheck)
      await checkLargeBallot(url, participants, studioCount, studioSize);
    await Promise.all(
      participants.map((client, index) => {
        const own = client
          .view()
          .players.find((p) => p.id === client.session.playerId)!.studioId;
        const others = studios.filter((id) => id !== own);
        // Spread choices across studios rather than assigning every voter the
        // same ballot. Even the largest rooms should exercise every prize.
        const rank = index % others.length;
        return command(client, "vote.save", {
          first: others[rank],
          second: others[(rank + 1) % others.length],
        });
      }),
    );
    await phase();
    await phase();
    await phase();
    await phase();
    await phase();
    await phase();
    await Promise.all(
      studios.map((id) => {
        const design = host.view().studios.find((s) => s.id === id)!.redesign!;
        const facilitator = participants.find(
          (c) => c.session.playerId === design.facilitatorId,
        )!;
        const members = host.view().players.filter((p) => p.studioId === id);
        return command(
          facilitator,
          "redesign.save",
          { proposal: presetProposal("equal-people", members) },
          0,
        );
      }),
    );
    await Promise.all(
      participants.map((client) =>
        command(client, "redesign.approve", { approve: true }, 1),
      ),
    );
    await Promise.all(
      studios.map((id) => {
        const facilitatorId = host.view().studios.find((s) => s.id === id)!
          .redesign!.facilitatorId;
        return command(
          participants.find((c) => c.session.playerId === facilitatorId)!,
          "redesign.submit",
        );
      }),
    );
    await phase();
    await phase();
    await phase();
    await phase();
    await phase();
    if (host.view().stage !== "ended")
      throw new Error(`Did not complete workshop: ${host.view().stage}`);
    const final = host.view();
    if (
      final.players.length !== participants.length ||
      final.studios.length !== studioCount ||
      final.ballotCount !== participants.length ||
      final.results?.length !== studioCount ||
      participants.some(
        (c) => c.view().stage !== "ended" || !c.socket.connected,
      )
    )
      throw new Error(
        "Final participant, studio, ballot, result, or connection count mismatch",
      );
    const allocations = final.allocations!;
    const pot = final.settings.prizes.reduce((sum, value) => sum + value, 0);
    const awarded = final.results.reduce(
      (sum, result) => sum + result.prizeCents,
      0,
    );
    if (awarded !== pot || final.results.some((r) => r.prizeCents <= 0))
      throw new Error("Proportional prize pool mismatch");
    for (const result of final.results) {
      if (
        allocations[result.studioId].reduce(
          (sum, p) => sum + p.afterCents,
          0,
        ) !== result.prizeCents
      )
        throw new Error("Payout conservation failed");
    }
    peak = Math.max(peak, process.memoryUsage().rss);
    latencies.sort((a, b) => a - b);
    const percentile = (p: number) =>
      Math.round(
        latencies[
          Math.min(latencies.length - 1, Math.ceil(latencies.length * p) - 1)
        ] * 100,
      ) / 100;
    return {
      participants: participants.length,
      studios: studioCount,
      studioSize,
      completedStage: final.stage,
      ballots: final.ballotCount,
      studioAwards: final.results.length,
      totalAwardedCents: awarded,
      commands: latencies.length,
      seconds: Math.round((performance.now() - started) / 10) / 100,
      ackMs: {
        median: percentile(0.5),
        p95: percentile(0.95),
        max: percentile(1),
      },
      memoryMiB: {
        baseline: mb(baseline),
        peak: mb(peak),
        increase: mb(peak - baseline),
      },
      disconnected: participants.filter((c) => !c.socket.connected).length,
    };
  } finally {
    clearInterval(sample);
    clients.forEach((c) => c.socket.disconnect());
    await game.close();
    await rm(directory, { recursive: true, force: true });
  }
}
try {
  const browserCheck = process.argv.includes("--browser");
  const profiles = process.argv.slice(2).filter((arg) => arg !== "--browser");
  for (const profile of profiles.length
    ? profiles
    : ["6x5", "10x6", "15x4", "15x6"]) {
    const match = /^(\d+)x([4-6])$/.exec(profile);
    if (
      !match ||
      Number(match[1]) < 3 ||
      Number(match[1]) * Number(match[2]) > 120
    )
      throw new Error(
        "Use studio-count x studio-size, e.g. 15x6 (3+ studios, 4–6 people per studio, at most 120 players)",
      );
    console.log(
      JSON.stringify(
        await scenario(Number(match[1]), Number(match[2]), browserCheck),
      ),
    );
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
