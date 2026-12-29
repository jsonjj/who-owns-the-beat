import { useState } from "react";
import { Preflight, PresenterPace, WorkshopReport } from "./WorkshopExtras";
import type { RoomView, Session, TrackKind } from "../shared/types";
import { ROLE_NAMES } from "../shared/types";
import { backend, downloadExport, request, type Send } from "./api";
import { nextAction, practiceSteps } from "./experience";
import { TaskFlow, TaskLink } from "./journey";
import { STAGE_NAMES } from "./stages";

const prompts: Record<RoomView["stage"], string> = {
  lobby:
    "Share the join link below. Check that everyone is in a studio of 4–6 before assigning roles.",
  orientation:
    "Give students time to read their roles and tap “I understand my next step”.",
  origin_briefing:
    "Explain that each studio starts with one melody. Start the timer when everyone is ready.",
  origin:
    "Check that each studio has shared a melody. Other parts can stay private for now.",
  production_briefing:
    "Ask students to build drums, bass and chords around the melody.",
  production:
    "Check for missing parts before moving on. Students can listen to their studio mix.",
  remix_briefing:
    "Explain that the Remixer decides which sounds play in each half.",
  remix: "Ask each Remixer to choose a version for release.",
  release_briefing:
    "Ask everyone to check their credits before the Publisher locks the release.",
  release:
    "Check that each studio has published. Enable audio on one classroom device.",
  listening:
    "Use classroom playback to play every release in order before voting. Each receives the same listening time.",
  voting_briefing:
    "Explain how to rank other studios. Students cannot vote for their own.",
  voting: "Give everyone time to save their ballot. Closing locks the votes.",
  vote_closed: "Voting is locked. Reveal the results when the class is ready.",
  charts: "Ask which studio won and who students expect to get paid.",
  ownership:
    "Ask who received the money and how that compares with who made the music.",
  history: "Use the contribution history to discuss whose work was recognized.",
  redesign_briefing:
    "Explain the three choices: who gets paid, who decides how music is used, and who gets public credit. Each studio has one facilitator who selects a plan.",
  redesign:
    "Facilitators: pick a complete plan or customize it, then share. Teammates review and approve or request changes. Submit when a majority agrees.",
  proposals:
    "Review each studio’s Money, Control and Credit tabs before combining. Use Next studio to compare groups.",
  aggregate:
    "Review all three combined rules: money, control and credit. Each submitted studio has equal weight; then compare the results.",
  comparison:
    "Compare payouts below. Ask who gained or lost under the new rules.",
  closing: "Give the class time to discuss the questions below before ending.",
  ended: "The workshop is complete.",
};
function tasks(view: RoomView) {
  return view.studios
    .map((studio) => {
      const missing: string[] = [];
      if (["origin", "production"].includes(view.stage))
        for (const kind of (view.stage === "origin"
          ? ["melody"]
          : ["melody", "drums", "bass", "harmony"]) as TrackKind[]) {
          if (!studio.tracks?.[kind]?.notes.length)
            missing.push(`${ROLE_NAMES[kind]} not shared`);
        }
      if (view.stage === "release" && !studio.release)
        missing.push("Release not published");
      if (
        view.stage === "redesign" &&
        !studio.redesign?.submitted &&
        !studio.redesign?.excludedReason
      )
        missing.push("Proposal not submitted");
      const disconnected = studio.members.filter(
        (id) => !view.players.find((p) => p.id === id)?.connected,
      );
      return { studio, missing, disconnected };
    })
    .sort(
      (a, b) =>
        b.missing.length +
        b.disconnected.length -
        (a.missing.length + a.disconnected.length),
    );
}
export function HostControls({
  view,
  send,
  session,
  onExit,
  outputId,
  practice,
  onScreenChange,
  audio = false,
  testAudio,
  stopAudio,
}: {
  view: RoomView;
  send: Send;
  session: Session | null;
  onExit: () => void;
  outputId: string;
  practice: boolean;
  onScreenChange?: (id: string) => void;
  audio?: boolean;
  testAudio?: () => void;
  stopAudio?: () => void;
}) {
  const [reason, setReason] = useState("");
  const [extra, setExtra] = useState(60);
  const [selected, setSelected] = useState("");
  const [replacement, setReplacement] = useState("");
  const [recovery, setRecovery] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState("");
  const [advancing, setAdvancing] = useState(false);
  const [issue, setIssue] = useState("");
  const [output, setOutput] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(true);
  const [studioQuery, setStudioQuery] = useState("");
  const next = async (confirm = false) => {
    setAdvancing(true);
    try {
      for (let i = 0; i < (practice ? practiceSteps(view.stage) : 1); i++) {
        const ack = await send("phase.next", {
          confirm: practice || confirm,
          reason: practice ? "Solo practice continuation" : reason,
        });
        if (!ack.ok) {
          setIssue(ack.error || "Review the current activity before moving on");
          break;
        }
        setIssue("");
      }
    } finally {
      setAdvancing(false);
    }
  };
  if (practice)
    return (
      <aside className="practice-navigation">
        {view.stage !== "ended" && (
          <button
            className="primary full"
            data-testid="advance-phase"
            disabled={advancing}
            onClick={() => void next()}
          >
            {view.stage === "lobby"
              ? "Start making music →"
              : nextAction(view.stage)}
          </button>
        )}
        {issue && <p role="alert">{issue}</p>}
      </aside>
    );
  const summary = tasks(view);
  const players = view.players.filter((p) => !p.spectator);
  const briefing =
    view.stage === "orientation" || view.stage.endsWith("_briefing");
  const connected = players.filter((p) => p.connected).length;
  const progress = briefing
    ? {
        done: players.filter((p) => p.acknowledged).length,
        total: players.length,
        label: "understood",
      }
    : view.stage === "release"
      ? {
          done: view.studios.filter((s) => s.release).length,
          total: view.studios.length,
          label: "published",
        }
      : view.stage === "redesign"
        ? {
            done: view.studios.filter(
              (s) => s.redesign?.submitted || s.redesign?.excludedReason,
            ).length,
            total: view.studios.length,
            label: "resolved proposals",
          }
        : ["lobby", "origin", "production", "remix"].includes(view.stage)
          ? {
              done: players.filter((p) => p.ready).length,
              total: players.length,
              label: "ready",
            }
          : view.stage === "voting" && !view.judged && !view.unranked
            ? {
                done: view.ballotCount,
                total: view.eligibleVoters,
                label: "ballots",
              }
            : null;
  const helpIds = new Set(view.helpRequests?.map((r) => r.playerId));
  const studioNeedsAttention = (s: (typeof summary)[number]) =>
    !!(
      s.missing.length ||
      s.disconnected.length ||
      s.studio.members.some((id) => helpIds.has(id))
    );
  const needsAttention = summary.filter(studioNeedsAttention).length;
  const visibleStudios = summary.filter((s) => {
    const names = [
      s.studio.name,
      ...s.studio.members.map(
        (id) => view.players.find((p) => p.id === id)?.alias || "",
      ),
    ];
    return (
      (!attentionOnly || studioNeedsAttention(s)) &&
      names
        .join(" ")
        .toLocaleLowerCase()
        .includes(studioQuery.trim().toLocaleLowerCase())
    );
  });
  const helpCount = view.helpRequests?.length || 0;
  const recoveryFields = (
    <>
      <label>
        Participant needing help
        <select value={recovery} onChange={(e) => setRecovery(e.target.value)}>
          <option value="">Choose participant</option>
          {view.players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.alias}
              {p.connected ? "" : " · Disconnected"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Reason for recovery or replacement
        <input
          maxLength={120}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
    </>
  );
  const attention = (
    <section className="attention-list">
      {!!view.helpRequests?.length && (
        <div className="panel">
          <h3>Players asking for help ({view.helpRequests.length})</h3>
          {view.helpRequests.map((r) => (
            <div className="attention-row" key={r.playerId}>
              <span>
                {view.players.find((p) => p.id === r.playerId)?.alias ||
                  "Participant"}
                <small>
                  {view.studios.find((studio) =>
                    studio.members.includes(r.playerId),
                  )?.name || "Not assigned to a studio"}
                </small>
              </span>
              <button
                onClick={() =>
                  void send("help.resolve", { playerId: r.playerId })
                }
              >
                Helped ✓
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="panel attention-filters">
        <div className="button-row" role="group" aria-label="Filter studios">
          <button
            aria-pressed={attentionOnly}
            className={attentionOnly ? "selected" : ""}
            onClick={() => setAttentionOnly(true)}
          >
            Needs attention ({needsAttention})
          </button>
          <button
            aria-pressed={!attentionOnly}
            className={!attentionOnly ? "selected" : ""}
            onClick={() => setAttentionOnly(false)}
          >
            All studios ({summary.length})
          </button>
        </div>
        <label>
          Find a studio or participant
          <input
            type="search"
            placeholder="Studio or player name"
            value={studioQuery}
            onChange={(e) => setStudioQuery(e.target.value)}
          />
        </label>
        <p role="status">
          Showing {visibleStudios.length} of {summary.length} studios.
        </p>
        {!visibleStudios.length && (
          <p>
            {studioQuery.trim()
              ? "No matching studios. Try another name or select All studios."
              : attentionOnly
                ? "No studios need attention right now. Select All studios to review the class."
                : "No studios have been created yet."}
          </p>
        )}
      </div>
      {visibleStudios.map(({ studio, missing, disconnected }) => (
        <article key={studio.id} className="panel">
          <h3>{studio.name}</h3>
          <p>
            {missing.length ? missing.join(" · ") : "Required work received ✓"}
          </p>
          <p>
            {
              studio.members.filter(
                (id) => view.players.find((p) => p.id === id)?.ready,
              ).length
            }
            /{studio.members.length} say ready ·{" "}
            {studio.members.length - disconnected.length}/
            {studio.members.length} connected
          </p>
          {view.stage === "redesign" && studio.redesign && (
            <div className="simple-vote">
              <strong>
                {studio.redesign.submitted
                  ? "Submitted ✓"
                  : studio.redesign.excludedReason
                    ? "Excluded"
                    : studio.redesign.approvals.length >=
                        Math.floor(studio.members.length / 2) + 1
                      ? "Majority reached · facilitator can submit"
                      : studio.redesign.draft.revision === 0
                        ? "Facilitator choosing the plan"
                        : "Teammates voting on the shared plan"}
              </strong>
              <span>
                Facilitator:{" "}
                {view.players.find(
                  (p) => p.id === studio.redesign?.facilitatorId,
                )?.alias || "Unassigned"}
              </span>
              <progress
                max={Math.floor(studio.members.length / 2) + 1}
                value={Math.min(
                  studio.redesign.approvals.length,
                  Math.floor(studio.members.length / 2) + 1,
                )}
                aria-label={studio.name + " approvals"}
              />
              <span>
                {studio.redesign.approvals.length} of {studio.members.length}{" "}
                approved · {Math.floor(studio.members.length / 2) + 1} required
                · {studio.redesign.requests.length} change requests
              </span>
            </div>
          )}
          <details>
            <summary>Members and accepted work</summary>
            {studio.members.map((id) => {
              const p = view.players.find((p) => p.id === id);
              return (
                <p key={id}>
                  {p?.alias} · {p?.roles.map((r) => ROLE_NAMES[r]).join(" + ")}{" "}
                  · {p?.ready ? "Ready" : "Working"}
                  {!p?.connected ? " · Disconnected" : ""}
                </p>
              );
            })}
            {(["melody", "drums", "bass", "harmony"] as TrackKind[]).map(
              (kind) => (
                <p key={kind}>
                  {ROLE_NAMES[kind]}:{" "}
                  {studio.history?.some((h) => h.role === kind)
                    ? "Contribution recorded"
                    : Object.values(studio.drafts || {}).some((d) => d[kind])
                      ? "Private draft saved"
                      : "Not shared"}
                </p>
              ),
            )}
            <p>
              Remix: version {(studio.selectedRemix ?? 0) + 1} · Release:{" "}
              {studio.release ? "Published" : "Not published"}
            </p>
          </details>
          {disconnected.map((id) => (
            <div key={id}>
              <TaskLink to="recovery" onNavigate={() => setRecovery(id)}>
                Reconnect or replace{" "}
                {view.players.find((p) => p.id === id)?.alias} →
              </TaskLink>
            </div>
          ))}
          {view.stage === "redesign" && !studio.redesign?.submitted && (
            <>
              <TaskLink
                to="exceptions"
                onNavigate={() => setSelected(studio.id)}
              >
                Resolve this studio’s missing proposal →
              </TaskLink>
            </>
          )}
        </article>
      ))}
    </section>
  );
  return (
    <aside className="host-controls">
      <TaskFlow
        label="Host controls"
        menuText="Host tools"
        homeLabel="Run workshop"
        onChange={onScreenChange}
        screens={[
          {
            id: "run",
            title: STAGE_NAMES[view.stage],
            content: (
              <>
                <p className="host-prompt">{prompts[view.stage]}</p>
                <div className="host-live-status">
                  <div>
                    <strong>
                      {connected}/{players.length}
                    </strong>
                    <span>Connected</span>
                  </div>
                  {progress ? (
                    <div>
                      <strong>
                        {progress.done}/{progress.total}
                      </strong>
                      <span>{progress.label}</span>
                      <progress
                        aria-label={progress.label}
                        max={Math.max(1, progress.total)}
                        value={progress.done}
                      />
                    </div>
                  ) : (
                    <div>
                      <strong>{view.studios.length}</strong>
                      <span>Studios</span>
                    </div>
                  )}
                  <div className={helpCount ? "needs-attention" : ""}>
                    <strong>{helpCount}</strong>
                    <span>Help requests</span>
                  </div>
                </div>
                <div className="button-row">
                  {(view.clock.deadline !== null || view.clock.paused) && (
                    <>
                      <button onClick={() => void send("phase.pause")}>
                        {view.clock.paused
                          ? "Resume activity"
                          : "Pause activity"}
                      </button>
                      <button
                        onClick={() =>
                          void send("phase.extend", { seconds: 30 })
                        }
                      >
                        +30s
                      </button>
                    </>
                  )}
                  {view.stage === "lobby" && !players.length ? (
                    <button
                      className="primary"
                      onClick={() => {
                        const main = document.getElementById("main-content");
                        main?.focus({ preventScroll: true });
                        main?.scrollIntoView({ block: "start" });
                      }}
                    >
                      Room setup ↓
                    </button>
                  ) : (
                    <button
                      className="primary"
                      data-testid="advance-phase"
                      disabled={advancing || view.stage === "ended"}
                      onClick={() => void next()}
                    >
                      {nextAction(view.stage)}
                    </button>
                  )}
                </div>
                {view.stage === "lobby" && (
                  <TaskLink to="preflight">Presenter checklist →</TaskLink>
                )}
                {view.stage === "ended" && (
                  <TaskLink to="report" primary>
                    View workshop summary →
                  </TaskLink>
                )}
                {!["closing", "ended"].includes(view.stage) &&
                  (summary.some(
                    (s) => s.missing.length || s.disconnected.length,
                  ) ||
                    !!view.helpRequests?.length) && (
                    <TaskLink to="attention">
                      Check studios needing attention
                      {needsAttention
                        ? ` · ${needsAttention} studio${needsAttention === 1 ? "" : "s"}`
                        : ""}
                      {helpCount
                        ? ` · ${helpCount} help request${helpCount === 1 ? "" : "s"}`
                        : ""}{" "}
                      →
                    </TaskLink>
                  )}
                {issue && (
                  <section className="notice phase-issue" role="alert">
                    <h3>Review before moving on</h3>
                    <p>{issue}</p>
                    <ul>
                      {summary
                        .filter((s) => s.missing.length)
                        .map((s) => (
                          <li key={s.studio.id}>
                            {s.studio.name}: {s.missing.join(", ")}
                          </li>
                        ))}
                    </ul>
                    <div className="button-row">
                      <button onClick={() => setIssue("")}>Keep working</button>
                      <TaskLink to="exceptions">Resolve missing work</TaskLink>
                    </div>
                    {/confirm|ballots are missing/i.test(issue) && (
                      <>
                        <label>
                          Why are you continuing?
                          <input
                            maxLength={240}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Explain the agreed fallback or missing ballots"
                          />
                        </label>
                        <button
                          disabled={!reason.trim() || advancing}
                          onClick={() => void next(true)}
                        >
                          Continue with this recorded reason
                        </button>
                      </>
                    )}
                  </section>
                )}
              </>
            ),
          },
          ...(view.stage === "lobby"
            ? [
                {
                  id: "preflight",
                  title: "Presenter checklist",
                  description:
                    "Test your invitation, audio, and classroom setup",
                  content: (
                    <Preflight
                      view={view}
                      audio={audio}
                      testAudio={testAudio}
                      stopAudio={stopAudio}
                    />
                  ),
                },
              ]
            : []),
          {
            id: "presenter-script",
            title: "Presenter guide",
            description: "Current talking points, activity pace and next step",
            content: (
              <section className="panel presenter-guide">
                <h3>{STAGE_NAMES[view.stage]}</h3>
                <p>{prompts[view.stage]}</p>
                <PresenterPace
                  key={view.phaseEpoch}
                  view={view}
                  progress={progress}
                />
                {view.stage !== "ended" && (
                  <div className="rule-explainer">
                    <strong>When ready</strong>
                    <span>
                      {nextAction(view.stage)}. The normal workshop controls
                      remain in charge; no activity advances automatically.
                    </span>
                  </div>
                )}
                {view.stage === "redesign" && (
                  <div className="rule-explainer">
                    <strong>Discussion prompt</strong>
                    <span>
                      Does making the melody mean someone should receive all the
                      money or make every decision? Money, control and credit
                      are separate choices.
                    </span>
                  </div>
                )}
                {view.stage === "ownership" && (
                  <div className="rule-explainer">
                    <strong>Discussion prompt</strong>
                    <span>
                      Compare who made the sound with who gets paid. Ask whether
                      public recognition and control should follow the same
                      rule.
                    </span>
                  </div>
                )}
                <TaskLink to="run" primary>
                  Back to workshop controls
                </TaskLink>
              </section>
            ),
          },
          ...(view.stage === "ended"
            ? [
                {
                  id: "report",
                  title: "Workshop summary",
                  description:
                    "Download an aggregate, privacy-preserving report",
                  content: <WorkshopReport view={view} />,
                },
              ]
            : []),
          {
            id: "attention",
            title: "Studios needing attention",
            description: "Shared work, readiness, connection and help requests",
            content: attention,
          },
          {
            id: "timer",
            title: "Adjust activity time",
            description: "Pause, resume or extend the current activity",
            content: (
              <div className="panel">
                <button onClick={() => void send("phase.pause")}>
                  {view.clock.paused ? "Resume activity" : "Pause activity"}
                </button>
                <div className="button-row">
                  <button
                    onClick={() => void send("phase.extend", { seconds: 15 })}
                  >
                    +15s
                  </button>
                  <button
                    onClick={() => void send("phase.extend", { seconds: 30 })}
                  >
                    +30s
                  </button>
                </div>
                <label>
                  Custom extension (seconds)
                  <input
                    type="number"
                    min="1"
                    max="3600"
                    value={extra}
                    onChange={(e) => setExtra(Number(e.target.value))}
                  />
                </label>
                <button
                  className="primary"
                  onClick={() => void send("phase.extend", { seconds: extra })}
                >
                  Extend timer
                </button>
              </div>
            ),
          },
          {
            id: "audio",
            title: "Choose classroom speakers",
            description: "One host or projector plays for the room",
            content: (
              <div className="panel">
                <p>Enable audio on the chosen device before playback.</p>
                <label>
                  Playback device
                  <select
                    value={output}
                    onChange={(e) => setOutput(e.target.value)}
                  >
                    <option value="">Choose connected device</option>
                    <option value={outputId}>This host window</option>
                    {view.audioDevices
                      ?.filter((d) => d.id !== outputId)
                      .map((d, i) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                          {view.audioDevices!.filter((v) => v.label === d.label)
                            .length > 1
                            ? ` ${i + 1}`
                            : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="primary"
                  disabled={!output}
                  onClick={() =>
                    void send("audio.output", { outputId: output })
                  }
                >
                  Use this playback device
                </button>
                <button
                  onClick={() =>
                    void send("playback.control", { action: "stop" })
                  }
                >
                  Stop classroom audio
                </button>
                <p>
                  Current:{" "}
                  {view.playback.outputId === outputId
                    ? "This host window"
                    : view.audioDevices?.find(
                        (d) => d.id === view.playback.outputId,
                      )?.label || "No connected device selected"}
                </p>
              </div>
            ),
          },
          {
            id: "recovery",
            title: "Reconnect a participant",
            description: "Restore their place or reassign a disconnected role",
            content: (
              <div className="panel">
                {recoveryFields}
                {session?.kind === "host" && (
                  <button
                    className="primary"
                    disabled={!recovery || !reason.trim()}
                    onClick={async () => {
                      try {
                        const returned = await request<Session>(
                          "/api/recover",
                          { playerId: recovery, reason },
                          session.token,
                        );
                        setRecoveryToken(returned.token);
                      } catch (e) {
                        setNotice((e as Error).message);
                      }
                    }}
                  >
                    Create private recovery credential
                  </button>
                )}
                {recoveryToken && (
                  <div className="notice">
                    <p>
                      Give this privately to that participant. Their old
                      sessions have been revoked.
                    </p>
                    <label>
                      Replacement recovery credential
                      <input readOnly value={recoveryToken} />
                    </label>
                    <button
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(recoveryToken)
                          .catch(() =>
                            setNotice("Select and copy the credential above."),
                          )
                      }
                    >
                      Copy private credential
                    </button>
                  </div>
                )}
                <TaskLink to="replacement">
                  Assign a replacement role holder
                </TaskLink>
                <p role="status">{notice}</p>
              </div>
            ),
          },
          {
            id: "replacement",
            title: "Replace a disconnected role holder",
            menu: false,
            content: (
              <div className="panel">
                {recoveryFields}
                <label>
                  Replacement participant
                  <select
                    value={replacement}
                    onChange={(e) => setReplacement(e.target.value)}
                  >
                    <option value="">Choose replacement</option>
                    {view.players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.alias}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="primary"
                  disabled={!reason.trim() || !recovery || !replacement}
                  onClick={() =>
                    void send("role.reassign", {
                      playerId: replacement,
                      replaceId: recovery,
                      reason,
                    })
                  }
                >
                  Reassign roles with audit
                </button>
              </div>
            ),
          },
          {
            id: "exceptions",
            title: "Resolve missing work",
            description: "Explicitly include or exclude a release or proposal",
            content: (
              <div className="panel">
                <label>
                  Studio
                  <select
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    <option value="">Choose studio</option>
                    {view.studios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Audit reason
                  <input
                    maxLength={240}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                {view.stage === "redesign" ? (
                  <div className="button-row">
                    <button
                      disabled={!selected || !reason.trim()}
                      onClick={() =>
                        void send("redesign.override", {
                          studioId: selected,
                          reason,
                        })
                      }
                    >
                      Confirm unresolved proposal
                    </button>
                    <button
                      disabled={!selected || !reason.trim()}
                      onClick={() =>
                        void send("redesign.exclude", {
                          studioId: selected,
                          reason,
                        })
                      }
                    >
                      Exclude missing proposal
                    </button>
                  </div>
                ) : (
                  <button
                    disabled={!selected || !reason.trim()}
                    onClick={() =>
                      void send("release.exclude", {
                        studioId: selected,
                        reason,
                      })
                    }
                  >
                    Exclude unusable release
                  </button>
                )}
                <p className="caption">
                  Exclusions and overrides are recorded. Timer expiry never
                  submits work.
                </p>
              </div>
            ),
          },
          {
            id: "exports",
            title: "Save a local workshop copy",
            description: "Private JSON export and music downloads",
            content: (
              <div className="panel">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  I have consent for this local export and will keep it private.
                </label>
                <button
                  className="primary"
                  disabled={!consent || !session}
                  onClick={async () => {
                    try {
                      if (session) await downloadExport(session);
                    } catch (e) {
                      setNotice((e as Error).message);
                    }
                  }}
                >
                  Download local session JSON
                </button>
                <p>
                  WAV downloads are available in the listening party’s export
                  screen.
                </p>
                <p role="status">{notice}</p>
              </div>
            ),
          },
          {
            id: "admin",
            title: "Manage this session",
            description:
              "Judging, unranked mode, access, audit, ending and deletion",
            content: (
              <div className="panel">
                {[
                  "lobby",
                  "orientation",
                  "listening",
                  "voting_briefing",
                  "voting",
                ].includes(view.stage) && (
                  <button onClick={() => void send("mode.unranked")}>
                    Set unranked mode
                  </button>
                )}
                {["listening", "voting_briefing", "voting"].includes(
                  view.stage,
                ) && (
                  <button onClick={() => void send("mode.judged")}>
                    Use host/co-host judging
                  </button>
                )}
                {view.me.kind === "host" && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Revoke all co-host and projector invitations and access?",
                        )
                      )
                        void send("invite.revoke");
                    }}
                  >
                    Revoke co-host & projector access
                  </button>
                )}
                <button
                  onClick={() => {
                    if (confirm("End this workshop for everyone?"))
                      void send("room.end", { confirm: true });
                  }}
                >
                  End workshop
                </button>
                {view.me.kind === "host" && (
                  <button
                    className="danger"
                    onClick={async () => {
                      if (
                        confirm(
                          "Permanently delete this local room and its data?",
                        )
                      ) {
                        const ack = await send("room.delete", {
                          confirm: true,
                        });
                        if (ack.ok) onExit();
                      }
                    }}
                  >
                    Delete local session
                  </button>
                )}
                <details>
                  <summary>Private audit & diagnostics</summary>
                  <p>
                    {backend()} · room revision {view.revision}
                  </p>
                  <ol>
                    {view.audit?.slice(-30).map((a, i) => (
                      <li key={i}>
                        {a.action}
                        {a.reason ? ` · ${a.reason}` : ""}
                      </li>
                    ))}
                  </ol>
                </details>
              </div>
            ),
          },
        ]}
      />
    </aside>
  );
}
