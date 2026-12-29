import { auditScreen } from "./usability";
import { auditContrast } from "./contrast";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { readFile } from "node:fs/promises";
import { initialMusic } from "../../src/shared/domain";
import {
  ROLE_NAMES,
  type Ack,
  type Role,
  type RoomView,
  type Session,
  type Stage,
  type TrackKind,
} from "../../src/shared/types";

declare global {
  interface Window {
    classroomStarts: number;
    classroomStops: number;
    workshopWebSocket?: WebSocket;
  }
}

interface Observer {
  socket: Socket;
  session: Session;
  view: () => RoomView;
  command: (type: string, payload?: Record<string, unknown>) => Promise<Ack>;
}
interface Participant {
  observer: Observer;
  roles: Role[];
  studioIndex: number;
  page?: Page;
}

test("a complete mixed 4/5/6 classroom uses actual editing, release, voting and redesign screens", async ({
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(180000);
  if (!baseURL) throw new Error("A live test backend is required");
  const contexts: BrowserContext[] = [],
    observers: Observer[] = [],
    errors: string[] = [],
    unexpectedDialogs: string[] = [];
  const observe = async (session: Session) => {
    const socket = io(baseURL, {
      auth: { token: session.token },
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
      autoConnect: false,
    });
    let state: RoomView;
    const observer: Observer = {
      socket,
      session,
      view: () => state,
      command: async (type, payload = {}) => {
        const reply = (await socket.timeout(10000).emitWithAck("room:command", {
          id: crypto.randomUUID(),
          type,
          phaseEpoch: state.phaseEpoch,
          payload,
        })) as Ack;
        expect(reply, `${type}: ${reply.error || ""}`).toMatchObject({
          ok: true,
        });
        return reply;
      },
    };
    observers.push(observer);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Initial socket snapshot timed out")),
        10000,
      );
      socket.on("room:state", (value: RoomView) => {
        state = value;
        clearTimeout(timer);
        resolve();
      });
      socket.once("connect_error", reject);
      socket.connect();
    });
    return observer;
  };
  const open = async (session: Session, mobile = false) => {
    const context = await browser.newContext({
      baseURL,
      viewport: mobile
        ? { width: 360, height: 800 }
        : { width: 1100, height: 850 },
    });
    contexts.push(context);
    context.setDefaultTimeout(10000);
    await context.addInitScript(
      ({ value, origin }) => {
        const key = `beat.session:${origin}`;
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem(key, JSON.stringify(value));
      },
      { value: session, origin: baseURL },
    );
    // Capture the actual browser transport so the test can simulate a dropped
    // classroom connection without interrupting the whole test server.
    await context.addInitScript(() => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          window.workshopWebSocket = this;
        }
      };
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto(`${baseURL}/#/room/${session.roomId}`);
    await expect(page.locator(".connection")).toHaveText("Connected");
    return page;
  };
  try {
    const created = await request.post("/api/rooms", {
      headers: { Authorization: "Bearer test-host-secret" },
      data: { name: "Browser full workshop", roles: "manual" },
    });
    expect(created.status()).toBe(201);
    const hostSession = (await created.json()) as Session,
      host = await observe(hostSession);
    for (const size of [4, 5, 6])
      await host.command("studio.create", { name: `Browser Studio ${size}` });
    const studios = host.view().studios.map((s) => s.id),
      participants: Participant[] = [];
    const assignments: Record<string, Role[]> = {};
    const combinations: Role[][][] = [
      [["melody"], ["drums"], ["bass", "harmony", "remix"], ["publishing"]],
      [["melody"], ["drums"], ["bass", "harmony"], ["remix"], ["publishing"]],
      [["melody"], ["drums"], ["bass"], ["harmony"], ["remix"], ["publishing"]],
    ];
    for (let studioIndex = 0; studioIndex < 3; studioIndex++)
      for (
        let member = 0;
        member < combinations[studioIndex].length;
        member++
      ) {
        const joined = await request.post("/api/join", {
          data: {
            code: hostSession.code,
            alias: `Browser ${studioIndex + 4}-${member + 1}`,
          },
        });
        expect(joined.status()).toBe(201);
        const session = (await joined.json()) as Session,
          observer = await observe(session),
          roles = combinations[studioIndex][member];
        assignments[session.playerId!] = roles;
        participants.push({ observer, roles, studioIndex });
        await host.command("player.move", {
          playerId: session.playerId,
          studioId: studios[studioIndex],
        });
      }
    await host.command("roles.assign", { assignments });
    const hostPage = await open(hostSession, true);
    hostPage.removeAllListeners("dialog");
    hostPage.on("dialog", (dialog) => {
      unexpectedDialogs.push(dialog.message());
      void dialog.dismiss();
    });
    // Each participant has an independent browser storage/session and real live socket.
    await Promise.all(
      participants.map(async (participant) => {
        participant.page = await open(
          participant.observer.session,
          participant.roles.length > 1,
        );
      }),
    );
    const group = (index: number) =>
        participants.filter((p) => p.studioIndex === index),
      holder = (index: number, role: Role) =>
        group(index).find((p) => p.roles.includes(role))!;
    const advance = async (stage: Stage) => {
      for (const [role, page] of [
        ["host", hostPage],
        ["student", holder(0, "bass").page!],
      ] as const) {
        const phase = host.view().stage;
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: "test-results/phone/" + role + "-" + phase + ".png",
          fullPage: true,
        });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        expect.soft(overflow, role + " " + phase).toBeLessThanOrEqual(1);
      }
      await hostPage.getByTestId("advance-phase").click();
      await expect.poll(() => host.view().stage).toBe(stage);
      expect(unexpectedDialogs).toEqual([]);
    };
    await advance("orientation");
    await expect(
      holder(0, "bass").page!.getByRole("heading", {
        name: "Producer",
        exact: true,
      }),
    ).toBeVisible();
    await auditContrast(holder(0, "bass").page!, "live-role-briefing", true);
    await expect(
      holder(0, "bass").page!.getByRole("heading", {
        name: "Producer",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      holder(0, "bass").page!.getByRole("heading", {
        name: "Harmony Artist",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      holder(0, "bass").page!.getByRole("heading", {
        name: "Remixer",
        exact: true,
      }),
    ).toBeVisible();
    await holder(0, "bass")
      .page!.getByRole("button", {
        name: "I understand my next step",
        exact: true,
      })
      .click();
    await advance("origin_briefing");
    await advance("origin");
    await expect(
      holder(0, "bass").page!.getByRole("region", { name: "Producer editor" }),
    ).toBeVisible();
    const combinedEditor = holder(0, "bass").page!;
    const switches = combinedEditor.getByRole("group", {
      name: "Switch directly between instruments",
    });
    await expect(switches).toBeVisible();
    await switches.getByRole("button", { name: "Chords" }).click();
    await expect(
      combinedEditor.getByRole("region", { name: "Harmony Artist editor" }),
    ).toBeVisible();
    await switches.getByRole("button", { name: "Bass" }).click();
    await expect(
      combinedEditor.getByRole("region", { name: "Producer editor" }),
    ).toBeVisible();
    await auditScreen(holder(0, "bass").page!, "live-combined-origin");
    await auditScreen(hostPage, "live-host-origin");
    await hostPage.setViewportSize({ width: 1100, height: 850 });
    await auditScreen(hostPage, "desktop-host-origin");
    await hostPage.setViewportSize({ width: 360, height: 800 });
    const editor = async (participant: Participant, kind: TrackKind) => {
      const page = participant.page!;
      const returnButton = page.getByRole("button", {
        name: "Edit my saved task",
      });
      if (await returnButton.isVisible()) {
        await returnButton.click();
        await expect(returnButton).not.toBeVisible();
      }
      const region = page.getByRole("region", {
        name: ROLE_NAMES[kind] + " editor",
      });
      const sourceParts = participant.roles.filter((role) =>
        ["melody", "drums", "bass", "harmony"].includes(role),
      );
      if (sourceParts.length > 1 && !(await region.isVisible())) {
        await page
          .getByRole("button", { name: "More your studio options" })
          .click();
        await page.getByRole("button", { name: /Switch instrument/ }).click();
        await page
          .getByRole("navigation", { name: "Your instruments" })
          .getByRole("button", { name: new RegExp("^" + ROLE_NAMES[kind]) })
          .click();
        await page
          .getByRole("button", { name: "Open selected instrument →" })
          .click();
      }
      await expect(region).toBeVisible();
      const tutorial = region.getByRole("button", { name: "Start editing →" });
      if (await tutorial.isVisible()) await tutorial.click();
      return region;
    };
    for (const participant of participants)
      for (const kind of participant.roles.filter((role): role is TrackKind =>
        ["melody", "drums", "bass", "harmony"].includes(role),
      )) {
        const region = await editor(participant, kind);
        await expect(
          region.getByText("Your studio has a random starter.", {
            exact: false,
          }),
        ).toBeVisible();
        const studioId = studios[participant.studioIndex];
        const studioSeed =
          parseInt(studioId.replace(/-/g, "").slice(0, 7), 16) || 1;
        const expectedStarter = initialMusic(studioSeed).tracks[kind].notes;
        // Merely opening the editor never shares the starter.
        expect(
          participant.observer.view().studios.find((s) => s.id === studioId)
            ?.tracks?.[kind].notes,
        ).toEqual([]);
        if (kind === "melody") {
          await region
            .getByRole("button", { name: "Edit tools", exact: true })
            .click();
          await region.getByRole("button", { name: "Change sound" }).click();
          await region
            .getByRole("combobox", { name: "Sound", exact: true })
            .selectOption("bell");
          await region
            .getByRole("button", { name: "Back to my part →" })
            .click();
          await region
            .getByRole("button", { name: "Finish my part ✓" })
            .click();
          await expect(
            participant.page!.getByRole("heading", {
              name: "Your task is complete ✓",
            }),
          ).toBeVisible();
          await expect(
            participant.page!.getByRole("progressbar", {
              name: "Studio readiness",
            }),
          ).toBeVisible();
        } else {
          await region.getByRole("button", { name: "Finish my draft" }).click();
          await expect
            .poll(
              () =>
                participant.observer.view().ownDrafts?.[kind]?.revision || 0,
            )
            .toBeGreaterThan(0);
        }
        await expect
          .poll(() =>
            kind === "melody"
              ? participant.observer
                  .view()
                  .studios.find((s) => s.id === studioId)?.tracks?.melody.notes
              : participant.observer.view().ownDrafts?.[kind]?.notes,
          )
          .toEqual(expectedStarter);
      }
    // Combined-role creator can still access the optional early arrangement task.
    const combined = holder(0, "remix").page!;
    await combined
      .getByRole("button", { name: "Plan my remix", exact: true })
      .click();
    await combined
      .getByRole("button", { name: "Start quiet, then add drums" })
      .click();
    await combined.getByRole("button", { name: "Finish remix idea" }).click();
    await expect(
      combined.getByText("Arrangement idea shared with your studio"),
    ).toBeVisible();
    await combined.getByRole("button", { name: "← Your task" }).click();
    const melody = holder(2, "melody").page!,
      melodyEditor = await editor(holder(2, "melody"), "melody");
    await melodyEditor
      .getByRole("button", { name: "C, square 1", exact: true })
      .click();
    await melodyEditor
      .getByRole("button", { name: "Undo", exact: true })
      .click();
    await melodyEditor
      .getByRole("button", { name: "▶ Listen", exact: true })
      .click();
    await melody
      .getByRole("button", { name: "■ Stop local audio", exact: true })
      .click();
    expect(
      host
        .view()
        .studios.every((s) => s.originSnapshot?.tracks.melody.notes.length),
    ).toBe(true);
    await advance("production_briefing");
    await advance("production");
    await hostPage
      .getByRole("button", { name: "Pause activity", exact: true })
      .click();
    await expect(
      melody.getByText("Activity paused.", { exact: false }),
    ).toBeVisible();
    await auditContrast(melody, "live-paused", true);
    await expect(
      melody.getByRole("region", { name: "Originator editor" }),
    ).toHaveCount(0);
    await hostPage.getByRole("button", { name: "+30s", exact: true }).click();
    await hostPage
      .getByRole("button", { name: "Resume activity", exact: true })
      .click();
    for (const participant of participants)
      for (const kind of participant.roles.filter((role): role is TrackKind =>
        ["melody", "drums", "bass", "harmony"].includes(role),
      )) {
        const region = await editor(participant, kind);
        await region
          .getByRole("button", { name: /Finish my part|Share this part/ })
          .click();
        await expect
          .poll(
            () =>
              participant.observer
                .view()
                .studios.find((s) => s.id === studios[participant.studioIndex])
                ?.tracks?.[kind].revision || 0,
          )
          .toBeGreaterThan(0);
      }
    for (const participant of participants.filter(
      (p) => p.roles.includes("bass") && p.roles.includes("harmony"),
    )) {
      await expect
        .poll(
          () =>
            participant.observer
              .view()
              .players.find(
                (p) => p.id === participant.observer.session.playerId,
              )?.ready,
        )
        .toBe(true);
      expect(participant.observer.view().ownDrafts?.bass).toBeUndefined();
      expect(participant.observer.view().ownDrafts?.harmony).toBeUndefined();
    }
    await advance("remix_briefing");
    await advance("remix");
    await expect(
      melody.getByRole("region", { name: "Originator editor" }),
    ).toHaveCount(0);
    for (let i = 0; i < 3; i++) {
      const page = holder(i, "remix").page!;
      await page
        .getByRole("button", { name: "More shape the remix options" })
        .click();
      await page.getByRole("button", { name: /Try another version/ }).click();
      if (i === 0) await auditContrast(page, "live-remix-versions", true);
      await page
        .locator(".version-choices .panel:visible")
        .filter({ has: page.getByRole("heading", { name: /^Version 2/ }) })
        .getByRole("button", { name: "Choose version" })
        .click();
      await page.getByRole("button", { name: "Edit version 2 →" }).click();
      await page
        .getByRole("button", { name: "Start quiet, then add drums" })
        .click();
      await page
        .getByRole("button", { name: "More shape the remix options" })
        .click();
      await page.getByRole("button", { name: /Fine-tune the mix/ }).click();
      await page.getByLabel("Effect").selectOption("echo");
      await page.getByRole("button", { name: "Back to my remix →" }).click();
      await page.getByRole("button", { name: "Use this remix ✓" }).click();
      await expect(
        page.getByRole("heading", { name: "Remix selected for release." }),
      ).toBeVisible();
      await expect.poll(() => host.view().studios[i].selectedRemix).toBe(1);
    }
    const chooseVersion = melody
      .locator(".version-choices .panel:visible")
      .filter({ has: melody.getByRole("heading", { name: /^Version 2/ }) })
      .getByRole("button", { name: "Choose version" });
    await expect(chooseVersion).toBeVisible();
    await chooseVersion.scrollIntoViewIfNeeded();
    await expect(chooseVersion).toBeInViewport();
    await chooseVersion.click();
    await melody.getByRole("button", { name: "Prefer version 2" }).click();
    await expect(
      melody.getByRole("heading", { name: "Preference sent." }),
    ).toBeVisible();
    await advance("release_briefing");
    await advance("release");
    const titles = [
      "Our four-person groove",
      "Five people, one sound",
      "The six-way studio",
    ];
    for (let i = 0; i < 3; i++) {
      const page = holder(i, "publishing").page!;
      await page.getByLabel("Release title").fill(titles[i]);
      await page
        .getByRole("button", {
          name: "Geometric cover " + (i + 2),
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Next: choose credits →" })
        .click();
      await page
        .getByLabel("Public release credit")
        .selectOption("contributors");
      await page
        .getByRole("button", { name: "Review release →", exact: true })
        .click();
      await page
        .getByRole("button", { name: "More release planning options" })
        .click();
      await page.getByRole("button", { name: /Extra release details/ }).click();
      if (i === 0)
        await auditContrast(page, "live-release-extra-details", true);
      await page.getByLabel("Mood / direction").fill("Joyful collaboration");
      await page
        .getByRole("button", { name: "Review release →", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "▶ Listen to this track" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Publish & lock release" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Published and locked" }),
      ).toBeVisible();
      await expect(page.getByLabel("Release title")).not.toBeVisible();
      await expect
        .poll(() => host.view().studios[i].release?.title)
        .toBe(titles[i]);
    }
    // Use a real authorized projector, not an invented device ID.
    const invitation = await host.command("invite.create", {
      kind: "projector",
    });
    const redeemed = await request.post("/api/invites/redeem", {
      data: { invite: (invitation.data as { invite: string }).invite },
    });
    expect(redeemed.ok()).toBe(true);
    const projector = await open((await redeemed.json()) as Session);
    await expect
      .poll(() => host.view().audioDevices?.some((d) => d.kind === "projector"))
      .toBe(true);
    await expect(projector.getByTestId("advance-phase")).toHaveCount(0);
    await advance("listening");
    await expect(
      hostPage.getByRole("heading", { name: "Hear every studio." }),
    ).toBeVisible();
    await auditScreen(hostPage, "live-host-listening");
    await hostPage.evaluate(() => {
      const state = window as unknown as Window & {
        classroomStarts: number;
        classroomStops: number;
      };
      state.classroomStarts = 0;
      state.classroomStops = 0;
      const original = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function () {
        const source = original.call(this);
        const start = source.start.bind(source),
          stop = source.stop.bind(source);
        source.start = (
          ...args: Parameters<AudioBufferSourceNode["start"]>
        ) => {
          state.classroomStarts++;
          start(...args);
        };
        source.stop = (when = 0) => {
          state.classroomStops++;
          stop(when);
        };
        return source;
      };
    });
    await hostPage
      .getByRole("button", { name: "Choose a release", exact: true })
      .click();
    await auditContrast(hostPage, "host-listening-queue", true);
    const order = host.view().listeningOrder;
    const target = host.view().studios.find((s) => s.id === order[1])!.release!
      .title;
    await hostPage
      .getByRole("button", { name: new RegExp("^2\\. " + target) })
      .click();
    await expect.poll(() => host.view().playback.studioId).toBe(order[1]);
    await hostPage.getByRole("button", { name: "Back to playback →" }).click();
    await expect(
      hostPage.getByRole("heading", { name: target, exact: true }),
    ).toBeVisible();
    await hostPage
      .getByRole("button", { name: "▶ Play in classroom", exact: true })
      .click();
    await expect(
      hostPage.getByText("Playing in classroom", { exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        hostPage.evaluate(
          () =>
            (window as unknown as Window & { classroomStarts: number })
              .classroomStarts,
        ),
      )
      .toBeGreaterThan(0);
    const interrupted = await hostPage.evaluate(() => {
      const before = {
        starts: window.classroomStarts,
        stops: window.classroomStops,
      };
      if (!window.workshopWebSocket)
        throw new Error("Missing classroom transport");
      window.workshopWebSocket.close();
      return before;
    });
    await expect
      .poll(() => hostPage.evaluate(() => window.classroomStops))
      .toBeGreaterThan(interrupted.stops);
    await expect(hostPage.locator(".connection")).toHaveText("Connected");
    await expect
      .poll(() => hostPage.evaluate(() => window.classroomStarts))
      .toBeGreaterThan(interrupted.starts);
    await hostPage
      .getByRole("button", { name: "More listening party options" })
      .click();
    await hostPage.getByRole("button", { name: /Listen privately/ }).click();
    await hostPage.getByRole("button", { name: "▶ Private audition" }).click();
    await expect(
      hostPage.getByText(
        "Pause classroom audio before playing a private preview.",
        { exact: true },
      ),
    ).toBeVisible();
    expect(host.view().playback.status).toBe("playing");
    await hostPage
      .getByRole("region", { name: "Listening party" })
      .getByRole("button", { name: "← Your task" })
      .click();
    await hostPage
      .getByRole("button", { name: "More host controls options" })
      .click();
    await hostPage
      .getByRole("button", { name: /Choose classroom speakers/ })
      .click();
    await auditContrast(hostPage, "host-audio-output", true);
    await hostPage
      .getByLabel("Playback device")
      .selectOption({ label: "Projector" });
    const stopsBeforeHandoff = await hostPage.evaluate(
      () => window.classroomStops,
    );
    await hostPage
      .getByRole("button", { name: "Use this playback device" })
      .click();
    await expect
      .poll(
        () =>
          hostPage.evaluate(
            () =>
              (window as unknown as Window & { classroomStops: number })
                .classroomStops,
          ),
        { timeout: 1000 },
      )
      .toBeGreaterThan(stopsBeforeHandoff);
    await hostPage
      .getByRole("button", { name: "Stop classroom audio" })
      .click();
    await hostPage.getByRole("button", { name: "← Run workshop" }).click();
    await hostPage
      .getByRole("button", { name: "More listening party options" })
      .click();
    await hostPage.getByRole("button", { name: /Download this track/ }).click();
    const download = hostPage.waitForEvent("download");
    await hostPage
      .getByRole("button", { name: "Download WAV", exact: true })
      .click();
    const downloaded = await download,
      file = await downloaded.path();
    expect(file).toBeTruthy();
    const wav = await readFile(file!);
    expect(wav.subarray(0, 4).toString()).toBe("RIFF");
    expect(wav.subarray(8, 12).toString()).toBe("WAVE");
    expect(wav.length).toBeGreaterThan(100000);
    await expect(
      hostPage
        .getByRole("region", { name: "Listening party" })
        .getByRole("status")
        .filter({ hasText: /WAV ready/ }),
    ).toBeVisible();
    await advance("voting_briefing");
    await advance("voting");
    await expect(
      holder(0, "bass").page!.getByRole("heading", {
        name: "Choose your favorite.",
      }),
    ).toBeVisible();
    await auditScreen(holder(0, "bass").page!, "live-ballot-mobile");
    const mobileBallot = holder(0, "bass").page!;
    await mobileBallot.setViewportSize({ width: 320, height: 700 });
    const search = mobileBallot.getByRole("searchbox", {
      name: "Find a release",
    });
    await search.fill("no release matches this");
    await expect(mobileBallot.locator(".ballot-count")).toContainText(
      "No matching tracks",
    );
    await expect(mobileBallot.locator(".ballot-choices article")).toHaveCount(
      0,
    );
    await auditScreen(mobileBallot, "live-ballot-search-empty-320");
    await mobileBallot.getByRole("button", { name: "Clear search" }).click();
    await search.fill(titles[2]);
    await expect(mobileBallot.locator(".ballot-choices article")).toHaveCount(
      1,
    );
    await expect(mobileBallot.locator(".ballot-choices article")).toContainText(
      titles[2],
    );
    await mobileBallot.getByRole("button", { name: "Clear search" }).click();
    await expect(mobileBallot.locator(".ballot-choices article")).toHaveCount(
      2,
    );
    await mobileBallot.setViewportSize({ width: 360, height: 800 });

    for (const participant of participants) {
      const page = participant.page!,
        others = titles.filter((_, i) => i !== participant.studioIndex);
      const first = page.locator(".release-grid article").filter({
          has: page.getByRole("heading", { name: others[0], exact: true }),
        }),
        second = page.locator(".release-grid article").filter({
          has: page.getByRole("heading", { name: others[1], exact: true }),
        });
      await first
        .getByRole("button", { name: "Choose as favorite", exact: true })
        .click();
      await second
        .getByRole("button", { name: "Choose as runner-up", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Submit ballot", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Your ballot is saved ✓" }),
      ).toBeVisible();
    }
    await expect.poll(() => host.view().ballotCount).toBe(15);
    await advance("vote_closed");
    await expect(
      melody.getByRole("heading", { name: "Ballots are locked.", exact: true }),
    ).toBeVisible();
    await advance("charts");
    await expect(hostPage.locator(".chart-row")).toHaveCount(3);
    await auditScreen(hostPage, "live-host-charts");
    await expect(
      melody.getByText("Publisher · 100%", { exact: true }),
    ).toHaveCount(0);
    await advance("ownership");
    await expect(
      melody.getByText(/Publisher · 100% fictional ownership/),
    ).toBeVisible();
    await expect(
      melody.locator(".personal-facts").getByText("$0.00", { exact: true }),
    ).toBeVisible();
    await expect(
      melody.getByRole("region", {
        name: "Creation and ownership under the original rules",
      }),
    ).toBeVisible();
    await expect(melody.locator(".ownership-owner:visible")).toContainText(
      "100% control",
    );
    await advance("history");
    await expect(
      melody.getByRole("heading", {
        name: "Hear how your track grew",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      melody.getByRole("button", {
        name: "▶ First melody",
        exact: true,
      }),
    ).toBeEnabled();
    await advance("redesign_briefing");
    await advance("redesign");
    for (let i = 0; i < 3; i++) {
      const members = group(i);
      await expect
        .poll(() => host.view().studios[i].redesign?.facilitatorId)
        .toBeTruthy();
      const design = host.view().studios[i].redesign!,
        facilitator = members.find(
          (p) => p.observer.session.playerId === design.facilitatorId,
        )!;
      expect(facilitator.roles).not.toContain("publishing");
      const page = facilitator.page!;
      const reviewer = members.find((person) => person !== facilitator)!;
      await expect(
        page.getByRole("heading", { name: "Choose your studio’s plan" }),
      ).toBeVisible();
      await expect(
        reviewer.page!.getByRole("button", { name: "Approve shared proposal" }),
      ).toHaveCount(0);
      if (i === 2) {
        await page.getByRole("button", { name: /Open community/ }).click();
        await expect(
          page.getByText("Private plan · share to start voting"),
        ).toBeVisible();
      } else if (i === 1)
        await page.getByRole("button", { name: "Build my own plan →" }).click();
      await expect(
        reviewer.page!.getByRole("heading", {
          name: "Review your studio’s plan",
        }),
      ).toBeVisible();
      if (i === 0) {
        const other = reviewer.page!;
        await expect(
          other.getByText("Starting plan · ready for discussion"),
        ).toBeVisible();
        await auditScreen(other, "live-redesign-review");
        await expect(
          other.locator(".simple-review-rules:visible"),
        ).toBeInViewport({ ratio: 0.95 });
        await other
          .getByRole("button", { name: "Suggest my own changes →" })
          .click();
        await other
          .getByRole("button", { name: "Equal people", exact: true })
          .click();
        await expect(
          other.getByRole("button", { name: "Equal people", exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        expect(host.view().studios[i].redesign?.draft.revision).toBe(0);
        await other
          .getByRole("button", { name: "Next: choose control →" })
          .click();
        await other
          .getByRole("button", { name: "Next: choose credit →" })
          .click();
        await other
          .getByRole("button", { name: "Review my suggestion →" })
          .click();
        await other.getByRole("button", { name: "Send my suggestion" }).click();
        await expect(
          other
            .getByRole("status")
            .filter({ hasText: "Suggestion sent to your facilitator ✓" })
            .filter({ visible: true }),
        ).toBeVisible();
        await expect(
          page
            .getByText("1 teammate suggestion received", { exact: true })
            .filter({ visible: true }),
        ).toBeVisible();
        await page
          .getByRole("button", { name: "Review suggestions →" })
          .click();
        await expect(
          page.getByRole("heading", { name: /Suggestion from/ }),
        ).toBeVisible();
        await page
          .getByRole("button", { name: "Adopt suggestion & review" })
          .click();
        await expect(
          page.getByText("Private plan · share to start voting"),
        ).toBeVisible();
        expect(host.view().studios[i].redesign?.draft.revision).toBe(0);
        await page.getByRole("button", { name: "1 Money" }).click();
        await page
          .getByText("Customize percentages (optional)", { exact: true })
          .filter({ visible: true })
          .click();
        await page
          .getByRole("slider", { name: "Originator money slider" })
          .press("End");
        await expect(
          page.getByLabel("Revenue percentage for melody"),
        ).toHaveValue("100");
        await page.getByLabel("Revenue percentage for melody").fill("30");
        await auditScreen(page, "live-custom-allocation");
        await expect(
          page
            .getByText("Allocated 100%", { exact: true })
            .filter({ visible: true }),
        ).toBeVisible();
      }
      if (i !== 2) {
        const money =
          i === 0
            ? "Equal people"
            : i === 1
              ? "More to the melody creator"
              : "Equal roles";
        await page.getByRole("button", { name: money, exact: true }).click();
        await expect(
          page.getByRole("button", { name: money, exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        await page
          .getByRole("button", { name: "Next: choose control →" })
          .click();
        const control = i === 2 ? "Community / open" : "All contributors";
        await page.getByRole("button", { name: control, exact: true }).click();
        await expect(
          page.getByRole("button", { name: control, exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        if (i === 0) {
          await page
            .getByText("Customize percentages (optional)", { exact: true })
            .filter({ visible: true })
            .click();
          await page
            .getByRole("slider", {
              name: "Community / open decision power slider",
            })
            .press("End");
          await expect(
            page.getByLabel("Control percentage for common"),
          ).toHaveValue("100");
          await page
            .getByRole("button", {
              name: "Reset this split to the shared plan",
            })
            .click();
          await expect(
            page.getByLabel("Control percentage for common"),
          ).toHaveValue("0");
          await page
            .getByRole("button", { name: "All contributors", exact: true })
            .click();
        }
        await page
          .getByLabel("Reuse policy")
          .selectOption(i === 2 ? "open" : "attribution");
        await page
          .getByRole("button", { name: "Next: choose credit →" })
          .click();
        await page.getByRole("button", { name: "Credit everyone" }).click();
        await expect(page.getByLabel("Our studio / community")).toBeChecked();
        await page
          .getByText("Add a reason (optional)", { exact: true })
          .click();
        await page
          .getByLabel("What makes this fair? What should be shared?")
          .fill("Each contributor deserves recognition and a voice.");
        await page.getByRole("button", { name: "Review our plan →" }).click();
      }
      await page
        .getByRole("button", { name: "Share & approve my plan" })
        .click();
      await expect(
        page
          .getByText("You approved this version ✓", { exact: true })
          .filter({ visible: true }),
      ).toBeVisible();
      const savedPlan = host.view().studios[i].redesign!.draft;
      expect(savedPlan.revision).toBe(1);
      expect(savedPlan.access).toBe(i === 2 ? "open" : "attribution");
      expect(savedPlan.credits).toHaveLength(6);
      expect(savedPlan.community).toBe(true);
      if (i === 0)
        for (const member of members)
          expect(
            member.roles.reduce(
              (total, role) => total + savedPlan.revenue[role],
              0,
            ),
          ).toBe(2500);
      if (i === 1) expect(savedPlan.revenue.melody).toBe(4000);
      if (i === 2) expect(savedPlan.control.common).toBe(10000);
      const required = Math.floor(members.length / 2) + 1;
      for (const member of members
        .filter((p) => p !== facilitator)
        .slice(0, required - 1)) {
        await expect(
          member
            .page!.getByText(/Version 1 · Facilitator/)
            .filter({ visible: true }),
        ).toBeVisible();
        await expect(
          member.page!.getByText("Shared plan changed · version 0 → 1", {
            exact: true,
          }),
        ).toBeVisible();
        await member
          .page!.getByRole("button", { name: "Approve shared proposal" })
          .click();
        await expect(
          member
            .page!.getByText("You approved this version ✓", { exact: true })
            .filter({ visible: true }),
        ).toBeVisible();
      }
      await expect(
        page.getByText(
          `${required} of ${members.length} approved · majority reached`,
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Submit studio proposal" }),
      ).toBeEnabled();
      await page
        .getByRole("button", { name: "Submit studio proposal" })
        .click();
      await expect(
        page.getByText("Your studio proposal is submitted ✓", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Submit studio proposal" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Request a revision (reopens plan)" }),
      ).toBeVisible();
      if (i === 0) {
        await auditScreen(page, "live-redesign-submitted");
        await page
          .getByRole("button", { name: "Request a revision (reopens plan)" })
          .click();
        await page.getByRole("button", { name: "Money", exact: true }).click();
        await expect
          .poll(() => host.view().studios[i].redesign?.submitted)
          .toBe(false);
        await page
          .getByRole("button", { name: "Approve shared proposal" })
          .click();
        await page
          .getByRole("button", { name: "Submit studio proposal" })
          .click();
        await expect
          .poll(() => host.view().studios[i].redesign?.submitted)
          .toBe(true);
      }
    }
    await advance("proposals");
    await expect(
      hostPage.getByRole("heading", {
        name: "All studio proposals.",
        exact: true,
      }),
    ).toBeVisible();
    for (const name of [
      "Browser Studio 4",
      "Browser Studio 5",
      "Browser Studio 6",
    ]) {
      await expect(
        hostPage.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      if (name !== "Browser Studio 6")
        await hostPage.getByRole("button", { name: "Next studio →" }).click();
    }
    await expect(
      hostPage.getByRole("heading", {
        name: "Our new music industry.",
        exact: true,
      }),
    ).toHaveCount(0);
    await advance("aggregate");
    await expect(
      hostPage.getByRole("heading", {
        name: "Our new music industry.",
        exact: true,
      }),
    ).toBeVisible();
    expect(
      Object.values(host.view().aggregate!.revenue).reduce((a, b) => a + b, 0),
    ).toBe(10000);
    await advance("comparison");
    await expect(
      hostPage.getByRole("heading", { name: "Before vs after.", exact: true }),
    ).toBeVisible();
    await hostPage
      .getByRole("button", { name: "More compare the systems options" })
      .click();
    await hostPage
      .getByRole("button", { name: /Detailed person-by-person comparison/ })
      .click();
    await auditContrast(hostPage, "live-detailed-comparison", true);
    for (let i = 0; i < 3; i++) {
      await hostPage
        .getByRole("combobox", { name: "Studio comparison", exact: true })
        .selectOption(studios[i]);
      await expect(
        hostPage
          .getByRole("table", { name: /actual fictional award/ })
          .locator("tbody tr"),
      ).toHaveCount(i + 4);
      const allocations = host.view().allocations![studios[i]],
        prize = host
          .view()
          .results!.find((r) => r.studioId === studios[i])!.prizeCents;
      expect(allocations.reduce((sum, p) => sum + p.afterCents, 0)).toBe(prize);
      const totals = await hostPage
        .getByRole("table", { name: /actual fictional award/ })
        .locator("tfoot td")
        .allTextContents();
      expect(totals[0]).toBe(totals[1]);
    }
    const comparison = hostPage.locator(".payout-table:visible");
    await expect(comparison).toBeVisible();
    for (const width of [360, 390, 768, 1100, 1440]) {
      await hostPage.setViewportSize({ width, height: 850 });
      expect(
        await comparison.evaluate((el) => el.scrollWidth - el.clientWidth),
        "Comparison table at " + width,
      ).toBeLessThanOrEqual(1);
      expect(
        await hostPage.evaluate(() => document.documentElement.scrollWidth),
        "Page at " + width,
      ).toBeLessThanOrEqual(width + 1);
    }
    await hostPage.screenshot({
      path: "test-results/full-workshop-comparison.png",
      fullPage: true,
    });
    await advance("closing");
    await advance("ended");
    await expect(
      hostPage.getByRole("heading", { name: "Take the question with you." }),
    ).toBeVisible();
    const recap = melody
      .getByRole("region", { name: "Your workshop recap" })
      .filter({ visible: true });
    await expect(recap).toBeVisible();
    const playerId = participants.find((p) => p.page === melody)!.observer
      .session.playerId;
    const actualAllocation = Object.values(host.view().allocations || {})
      .flat()
      .find((a) => a.playerId === playerId);
    expect(actualAllocation).toBeTruthy();
    const money = (cents: number) =>
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(cents / 100);
    await expect(recap.locator(".recap-outcome")).toContainText(
      money(actualAllocation!.beforeCents),
    );
    await expect(recap.locator(".recap-outcome")).toContainText(
      money(actualAllocation!.afterCents),
    );
    await auditScreen(melody, "live-personal-recap");

    expect(errors).toEqual([]);
    expect(unexpectedDialogs).toEqual([]);
  } finally {
    observers.forEach((observer) => observer.socket.disconnect());
    await Promise.all(contexts.map((context) => context.close()));
  }
});
