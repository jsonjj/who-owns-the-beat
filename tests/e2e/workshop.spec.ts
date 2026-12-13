import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { readFile } from "node:fs/promises";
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
    const hostPage = await open(hostSession);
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
    const editor = async (participant: Participant, kind: TrackKind) => {
      const page = participant.page!;
      const roleTab = page.getByRole("button", {
        name: ROLE_NAMES[kind],
        exact: true,
      });
      if (await roleTab.count()) await roleTab.click();
      const region = page.getByRole("region", {
        name: `${ROLE_NAMES[kind]} editor`,
      });
      await expect(region).toBeVisible();
      return region;
    };
    for (const participant of participants)
      for (const kind of participant.roles.filter((role): role is TrackKind =>
        ["melody", "drums", "bass", "harmony"].includes(role),
      )) {
        const region = await editor(participant, kind);
        await region
          .getByRole("button", { name: "Simple starter", exact: true })
          .click();
        if (kind === "melody") {
          await region
            .getByRole("combobox", { name: "Sound", exact: true })
            .selectOption("bell");
          await region
            .getByRole("button", { name: "Share first melody", exact: true })
            .click();
          await expect(region.getByRole("status")).toContainText(
            "Shared with your studio",
          );
        } else {
          await expect(
            region.getByRole("button", {
              name: "Share in Production",
              exact: true,
            }),
          ).toHaveCount(0);
          await region
            .getByRole("button", { name: "Save private draft", exact: true })
            .click();
          await expect(region.getByRole("status")).toContainText(
            "Private draft saved",
          );
        }
      }
    const melody = holder(2, "melody").page!,
      melodyEditor = await editor(holder(2, "melody"), "melody");
    await melodyEditor
      .getByRole("button", { name: "C, bar 1, step 1", exact: true })
      .click();
    await melodyEditor
      .getByRole("button", { name: "Undo", exact: true })
      .click();
    await melodyEditor
      .getByRole("button", { name: "Preview my edits", exact: false })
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
          .getByRole("button", { name: "Apply to studio", exact: true })
          .click();
        await expect(region.getByRole("status")).toContainText(
          "Shared with your studio",
        );
      }
    await advance("remix_briefing");
    await advance("remix");
    await expect(
      melody.getByRole("region", { name: "Originator editor" }),
    ).toHaveCount(0);
    for (let i = 0; i < 3; i++) {
      const page = holder(i, "remix").page!;
      await page
        .getByRole("button", { name: "Candidate B", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Build & drop", exact: true })
        .click();
      await page
        .getByRole("combobox", { name: "Effect", exact: true })
        .selectOption("echo");
      await page
        .getByRole("button", { name: "Use this remix", exact: true })
        .click();
      await expect(
        page.getByText("Final candidate selected", { exact: true }),
      ).toBeVisible();
    }
    await melody
      .getByRole("button", { name: "Candidate B", exact: true })
      .click();
    await melody
      .getByRole("button", { name: "Prefer this version", exact: true })
      .click();
    await expect(
      melody.getByText("Preference saved. Remixer chooses the final version.", {
        exact: true,
      }),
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
      await page.getByLabel("Release title", { exact: true }).fill(titles[i]);
      await page
        .getByLabel("Mood / direction", { exact: true })
        .fill("Joyful collaboration");
      await page
        .getByRole("combobox", { name: "Public release credit", exact: true })
        .selectOption("contributors");
      await page
        .getByRole("button", { name: `Geometric cover ${i + 2}`, exact: true })
        .click();
      await page
        .getByRole("button", { name: "Publish & lock release", exact: true })
        .click();
      await expect(
        page.getByText("Release published and locked.", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByLabel("Release title", { exact: true }),
      ).toBeDisabled();
    }
    await advance("listening");
    await expect(
      hostPage.getByRole("heading", { name: /Give every studio/ }),
    ).toBeVisible();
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
      .getByRole("button", { name: "▶ Play in classroom", exact: true })
      .click();
    await expect(
      hostPage.getByText("Classroom transport: playing", { exact: true }),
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
    await hostPage
      .getByText("Session tools, output & recovery", { exact: true })
      .click();
    await hostPage
      .getByLabel("Projector audio-output ID", { exact: true })
      .fill("another-classroom-output");
    await hostPage
      .getByRole("button", { name: "Designate projector audio", exact: true })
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
      .toBeGreaterThan(0);
    await hostPage.getByRole("button", { name: "Stop", exact: true }).click();
    const download = hostPage.waitForEvent("download");
    await hostPage
      .getByRole("button", { name: "Render / download WAV", exact: true })
      .click();
    const downloaded = await download,
      file = await downloaded.path();
    expect(file).toBeTruthy();
    const wav = await readFile(file!);
    expect(wav.subarray(0, 4).toString()).toBe("RIFF");
    expect(wav.subarray(8, 12).toString()).toBe("WAVE");
    expect(wav.length).toBeGreaterThan(100000);
    await expect(hostPage.getByText(/WAV ready/)).toBeVisible();
    await advance("voting_briefing");
    await advance("voting");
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
        .getByRole("button", { name: "1st choice", exact: true })
        .click();
      await second
        .getByRole("button", { name: "2nd choice", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Submit ballot", exact: true })
        .click();
      await expect(
        page.getByText(
          "Ballot saved. You can change it until the host closes voting.",
          { exact: true },
        ),
      ).toBeVisible();
    }
    await expect.poll(() => host.view().ballotCount).toBe(15);
    await advance("vote_closed");
    await expect(
      melody.getByRole("heading", { name: "Ballots are locked.", exact: true }),
    ).toBeVisible();
    await advance("charts");
    await expect(hostPage.locator(".chart-row")).toHaveCount(3);
    await expect(
      melody.getByText("Publisher · 100%", { exact: true }),
    ).toHaveCount(0);
    await advance("ownership");
    await expect(
      melody.getByRole("heading", { name: "Publisher · 100%", exact: true }),
    ).toBeVisible();
    await expect(
      melody.getByText("$0.00 fictional earnings", { exact: true }),
    ).toBeVisible();
    await advance("history");
    await expect(
      melody.getByRole("heading", {
        name: "Follow the contribution.",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      melody.getByRole("button", {
        name: "▶ First submitted melody",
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
        reviewer.page!.getByRole("heading", {
          name: "Design your suggestion",
          exact: true,
        }),
      ).not.toBeVisible();
      await expect(page.locator("#revenue-melody")).not.toBeVisible();
      if (i === 0) {
        await reviewer
          .page!.getByText("Suggest a different plan", { exact: true })
          .click();
        await reviewer
          .page!.getByRole("button", { name: "Equal people", exact: true })
          .click();
        await reviewer
          .page!.getByRole("button", {
            name: "Send my suggestion",
            exact: true,
          })
          .click();
        await expect(
          reviewer.page!.getByText("Suggestion sent to your facilitator.", {
            exact: true,
          }),
        ).toBeVisible();
        await reviewer
          .page!.getByText("Suggest a different plan", { exact: true })
          .click();
        await page
          .getByText("Adjust revenue percentages", { exact: true })
          .click();
        await expect(page.locator("#revenue-melody")).toBeVisible();
        await page
          .getByText("Adjust revenue percentages", { exact: true })
          .click();
      }

      await page
        .getByRole("button", {
          name:
            i === 0
              ? "Equal people"
              : i === 1
                ? "Creator weighted"
                : "Equal responsibility",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "B · Control", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: i === 2 ? "Open / community" : "Collective contributors",
          exact: true,
        })
        .click();
      await page
        .getByRole("combobox", { name: "Access policy", exact: true })
        .selectOption(i === 2 ? "open" : "attribution");
      await page
        .getByRole("button", { name: "C · Recognition", exact: true })
        .click();
      if (i === 2) {
        await page
          .getByRole("button", { name: "Credit everyone", exact: true })
          .click();
        await expect(
          page.getByLabel("Studio / community acknowledgment", { exact: true }),
        ).toBeChecked();
      }
      await page
        .getByLabel("Studio / community acknowledgment", { exact: true })
        .check();
      await page
        .getByLabel("What makes this fair? What should be shared?", {
          exact: true,
        })
        .fill("Each contributor deserves recognition and a voice.");
      await page
        .getByRole("button", { name: "Save shared proposal", exact: true })
        .click();
      await expect(
        page.getByText("Shared proposal updated; prior approvals cleared.", {
          exact: true,
        }),
      ).toBeVisible();
      const required = Math.floor(members.length / 2) + 1;
      for (const member of members.slice(0, required)) {
        // Approval must refer to the revision actually received and displayed on this device.
        await expect(
          member.page!.getByText("Revision 1 · In discussion", { exact: true }),
        ).toBeVisible();
        await member
          .page!.getByRole("button", {
            name: "Approve shared proposal",
            exact: true,
          })
          .click();
        await expect(
          member.page!.getByText("You approved the current shared proposal.", {
            exact: true,
          }),
        ).toBeVisible();
      }
      await expect(
        page.getByRole("button", {
          name: "Submit studio proposal",
          exact: true,
        }),
      ).toBeEnabled();
      await page
        .getByRole("button", { name: "Submit studio proposal", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Proposal submitted ✓", exact: true }),
      ).toBeVisible();
    }
    await advance("proposals");
    await expect(
      hostPage.getByRole("heading", {
        name: "All studio proposals.",
        exact: true,
      }),
    ).toBeVisible();
    await expect(hostPage.locator(".proposal-grid article")).toHaveCount(3);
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
    await hostPage.screenshot({
      path: "test-results/full-workshop-comparison.png",
      fullPage: true,
    });
    await advance("closing");
    await advance("ended");
    await expect(
      hostPage.getByText("Session ended", { exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
    expect(unexpectedDialogs).toEqual([]);
  } finally {
    observers.forEach((observer) => observer.socket.disconnect());
    await Promise.all(contexts.map((context) => context.close()));
  }
});
