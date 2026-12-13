import { useEffect, useRef, useState } from "react";
import type { Music, RoomView, Session, TrackKind } from "../shared/types";
import { ROLE_NAMES, ROLES } from "../shared/types";
import { randomId } from "../shared/id";
import { AudioEngine } from "../audio/engine";
import { initialMusic } from "../shared/domain";
import {
  backend,
  clearSession,
  connect,
  downloadExport,
  getSession,
  request,
  saveSession,
  type Send,
} from "./api";
import Home from "./Home";
import { nextAction, practiceSteps, playerObjective } from "./experience";
import Lobby from "./Lobby";
import { musicOf, RemixEditor, TrackEditor } from "./editors";
import { RedesignWorkspace, EndModels } from "./redesign";
import {
  Branding,
  Charts,
  Feedback,
  Guide,
  Listening,
  OBJECTIVES,
  Reveal,
  STAGE_NAMES,
  StudioMix,
  Voting,
} from "./stages";
function Timer({ view }: { view: RoomView }) {
  const [now, setNow] = useState(Date.now());
  const offset = useRef(view.serverNow - Date.now());
  useEffect(() => {
    offset.current = view.serverNow - Date.now();
  }, [view.serverNow]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const remaining = view.clock.paused
    ? (view.clock.remainingMs ?? 0)
    : view.clock.deadline === null
      ? null
      : view.clock.deadline - now - offset.current;
  const overtime = remaining !== null && remaining < 0;
  const seconds =
    remaining === null ? 0 : Math.ceil(Math.abs(remaining) / 1000);
  return (
    <div
      className={`timer ${overtime ? "overtime" : ""}`}
      role="timer"
      aria-label={
        remaining === null
          ? "Untimed phase"
          : `${view.clock.paused ? "Paused. " : ""}${overtime ? "Overtime " : ""}${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`
      }
    >
      <span>
        {view.clock.paused
          ? "PAUSED"
          : remaining === null
            ? "MANUAL NEXT"
            : overtime
              ? "OVERTIME"
              : "TIME LEFT"}
      </span>
      <strong>
        {remaining === null
          ? "—"
          : `${overtime ? "+" : ""}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
      </strong>
    </div>
  );
}
function HostControls({
  view,
  send,
  session,
  onExit,
  outputId,
  practice,
}: {
  view: RoomView;
  send: Send;
  session: Session | null;
  onExit: () => void;
  outputId: string;
  practice: boolean;
}) {
  const [reason, setReason] = useState("");
  const [extra, setExtra] = useState(30);
  const [output, setOutput] = useState("");
  const [selected, setSelected] = useState("");
  const [replacement, setReplacement] = useState("");
  const [recovery, setRecovery] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState("");
  const [advancing, setAdvancing] = useState(false);
  const next = async () => {
    setAdvancing(true);
    try {
      for (
        let step = 0;
        step < (practice ? practiceSteps(view.stage) : 1);
        step++
      ) {
        let ack = await send("phase.next", { confirm: false, reason: "" });
        if (
          !ack.ok &&
          confirm(
            `${ack.error}\n\nContinue with incomplete work? This will be recorded.`,
          )
        ) {
          const explanation = prompt(
            "Why are you closing this phase?",
            "Reviewed incomplete work with the studio",
          );
          if (explanation)
            ack = await send("phase.next", {
              confirm: true,
              reason: explanation,
            });
        }
        if (!ack.ok) break;
      }
    } finally {
      setAdvancing(false);
    }
  };
  if (practice)
    return (
      <div className="practice-navigation">
        <aside className="practice-controls" aria-label="Practice progress">
          <span>
            {view.stage === "lobby"
              ? "Try every role, at your own pace."
              : "Keep experimenting, or move to the next activity."}
          </span>
          <button
            className={view.stage === "lobby" ? "primary" : ""}
            data-testid="advance-phase"
            disabled={advancing || view.stage === "ended"}
            onClick={() => void next()}
          >
            {view.stage === "lobby"
              ? "Start making music →"
              : nextAction(view.stage)}
          </button>
        </aside>
        <details className="practice-options">
          <summary>Practice options</summary>
          <button
            onClick={() => {
              if (confirm("Start over and discard this practice session?"))
                void send("practice.reset");
            }}
          >
            Start over practice
          </button>
        </details>
      </div>
    );
  return (
    <aside className="host-controls">
      <div className="host-main">
        <div>
          <span className="eyebrow">Private host controls</span>
          <h2>{STAGE_NAMES[view.stage]}</h2>
          <p>
            {view.players.filter((player) => player.ready).length} ready ·{" "}
            {view.players.filter((player) => player.acknowledged).length}{" "}
            acknowledged ·{" "}
            {view.players.filter((player) => player.connected).length} connected
          </p>
        </div>
        <div className="button-row">
          {(view.clock.deadline !== null || view.clock.paused) && (
            <button onClick={() => void send("phase.pause")}>
              {view.clock.paused ? "Resume activity" : "Pause activity"}
            </button>
          )}
          {(view.clock.deadline !== null || view.clock.paused) && (
            <button onClick={() => void send("phase.extend", { seconds: 30 })}>
              +30s
            </button>
          )}
          <button
            className="primary"
            data-testid="advance-phase"
            disabled={advancing || view.stage === "ended"}
            onClick={() => void next()}
          >
            {nextAction(view.stage)}
          </button>
        </div>
      </div>
      <details className="task-monitor">
        <summary>
          Studio task monitor · submissions, drafts & connection
        </summary>
        <div className="table-scroll">
          <table>
            <caption>Accepted work in this room</caption>
            <thead>
              <tr>
                <th>Studio / connected</th>
                <th>Source tracks</th>
                <th>Remix & release</th>
                <th>Redesign</th>
              </tr>
            </thead>
            <tbody>
              {view.studios.map((item) => (
                <tr key={item.id}>
                  <th>
                    {item.name}
                    <small>
                      {
                        item.members.filter(
                          (id) =>
                            view.players.find((player) => player.id === id)
                              ?.connected,
                        ).length
                      }
                      /{item.members.length} connected
                    </small>
                    <small>
                      {item.members
                        .map((id) => {
                          const player = view.players.find(
                            (person) => person.id === id,
                          );
                          return `${player?.alias}: ${player?.roles.map((role) => ROLE_NAMES[role]).join(" + ") || "unassigned"}${player?.ready ? " · ready" : ""}${player?.acknowledged ? " · acknowledged" : ""}`;
                        })
                        .join(" / ")}
                    </small>
                  </th>
                  <td>
                    {(
                      ["melody", "drums", "bass", "harmony"] as TrackKind[]
                    ).map((kind) => {
                      const accepted = item.history
                        ?.filter((entry) => entry.role === kind)
                        .at(-1);
                      const draft = Object.values(item.drafts || {}).some(
                        (value) => value[kind],
                      );
                      return (
                        <small key={kind}>
                          {ROLE_NAMES[kind]}:{" "}
                          {accepted
                            ? accepted.playerId === "system"
                              ? "System fallback recorded"
                              : "Shared contribution recorded"
                            : draft
                              ? "Private draft saved"
                              : "Not submitted"}
                        </small>
                      );
                    })}
                  </td>
                  <td>
                    {item.history?.some((entry) => entry.role === "remix")
                      ? "Remix contribution saved"
                      : "Remix not submitted"}
                    <small>
                      Candidate {item.selectedRemix === 1 ? "B" : "A"} selected
                    </small>
                    <small>
                      {item.release
                        ? "Release published & locked"
                        : "Release not published"}
                    </small>
                  </td>
                  <td>
                    {item.redesign
                      ? `${item.redesign.submitted ? "Submitted" : "In discussion"} · ${item.redesign.approvals.length}/${Math.floor(item.members.length / 2) + 1} approvals${item.redesign.unresolved ? " · unresolved" : ""}${item.redesign.excludedReason ? ` · excluded: ${item.redesign.excludedReason}` : ""}`
                      : "Not opened"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>Session tools, output & recovery</summary>
        <div className="button-row">
          <button onClick={() => void send("phase.extend", { seconds: 15 })}>
            +15s
          </button>
        </div>
        <div className="form-pair">
          <label>
            Custom extension (seconds)
            <input
              type="number"
              min="1"
              max="3600"
              value={extra}
              onChange={(event) => setExtra(Number(event.target.value))}
            />
          </label>
          <button onClick={() => void send("phase.extend", { seconds: extra })}>
            Extend timer
          </button>
        </div>
        <div className="button-row">
          <button onClick={() => void send("audio.output", { outputId })}>
            Use this browser for classroom audio
          </button>
          <button
            onClick={() => void send("playback.control", { action: "stop" })}
          >
            Stop classroom audio
          </button>
          <button onClick={() => void send("mode.unranked")}>
            Set unranked mode
          </button>
        </div>
        <label>
          Projector audio-output ID
          <input
            placeholder="Copy from the projector’s Audio menu"
            value={output}
            onChange={(event) => setOutput(event.target.value)}
          />
        </label>
        <button
          disabled={!output}
          onClick={() => void send("audio.output", { outputId: output })}
        >
          Designate projector audio
        </button>
        <label>
          Audit reason
          <input
            maxLength={240}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain an exclusion, override or reassignment"
          />
        </label>
        <div className="form-pair">
          <label>
            Studio
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Choose studio</option>
              {view.studios.map((studio) => (
                <option key={studio.id} value={studio.id}>
                  {studio.name}
                </option>
              ))}
            </select>
          </label>
          <div className="button-row">
            <button
              disabled={!selected || !reason}
              onClick={() =>
                void send("redesign.override", { studioId: selected, reason })
              }
            >
              Confirm unresolved proposal
            </button>
            <button
              disabled={!selected || !reason}
              onClick={() =>
                void send("redesign.exclude", { studioId: selected, reason })
              }
            >
              Exclude missing proposal
            </button>
            <button
              disabled={!selected || !reason}
              onClick={() =>
                void send("release.exclude", { studioId: selected, reason })
              }
            >
              Exclude unusable release
            </button>
          </div>
        </div>
        <div className="form-pair">
          <label>
            Disconnected role holder
            <select
              value={recovery}
              onChange={(event) => setRecovery(event.target.value)}
            >
              <option value="">Choose participant</option>
              {view.players
                .filter((player) => player.roles.length)
                .map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.alias} ·{" "}
                    {player.roles.map((role) => ROLE_NAMES[role]).join("+")}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Replacement participant
            <select
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
            >
              <option value="">Choose replacement</option>
              {view.players.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.alias}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          disabled={!reason || !recovery || !replacement}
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
        {session?.kind === "host" && (
          <>
            <button
              disabled={!reason || !recovery}
              onClick={async () => {
                try {
                  const returned = await request<Session>(
                    "/api/recover",
                    { playerId: recovery, reason },
                    session.token,
                  );
                  setRecoveryToken(returned.token);
                } catch (error) {
                  setNotice((error as Error).message);
                }
              }}
            >
              Create replacement reconnect credential
            </button>
            {recoveryToken && (
              <p className="notice">
                Private one-person recovery credential. Give it directly to the
                participant; their old sessions are revoked.
                <input
                  readOnly
                  value={recoveryToken}
                  aria-label="Replacement recovery credential"
                />
              </p>
            )}
          </>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          I have consent for this local alias-bearing export; I will keep it
          private.
        </label>
        <button
          disabled={!consent || !session}
          onClick={async () => {
            try {
              if (session) await downloadExport(session);
            } catch (error) {
              setNotice((error as Error).message);
            }
          }}
        >
          Download local session JSON
        </button>
        <div className="button-row">
          {view.me.kind === "host" && (
            <button
              onClick={() => {
                if (
                  confirm(
                    "Revoke all outstanding co-host/projector invitations and their active access?",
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
                    "Permanently delete this local room and its session data?",
                  )
                ) {
                  const ack = await send("room.delete", { confirm: true });
                  if (ack.ok) onExit();
                }
              }}
            >
              Delete local session
            </button>
          )}
        </div>
        <p role="status">{notice}</p>
        <p className="caption">
          Backend: {backend()} · room revision {view.revision} · phase{" "}
          {view.phaseEpoch}. No timer advances this workshop.
        </p>
        <details>
          <summary>Private audit log</summary>
          <ol className="timeline">
            {view.audit?.slice(-30).map((item, index) => (
              <li key={index}>
                {new Date(item.at).toLocaleTimeString()} · {item.action}
                {item.reason ? ` · ${item.reason}` : ""}
              </li>
            ))}
          </ol>
        </details>
      </details>
    </aside>
  );
}
function Room({
  view,
  send,
  session,
  status,
  onExit,
  practice,
}: {
  view: RoomView;
  send: Send;
  session: Session | null;
  status: string;
  onExit: () => void;
  practice: boolean;
}) {
  const engine = useRef<AudioEngine | null>(null);
  const classroomTransport = useRef(false);
  const outputId = useRef(randomId()).current;
  const [audio, setAudio] = useState(false);
  const [volume, setVolume] = useState(0.65);
  const [help, setHelp] = useState(false);
  const helpDialog = useRef<HTMLDialogElement>(null);
  const helpOpener = useRef<HTMLElement | null>(null);
  const [audioMenu, setAudioMenu] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [playhead, setPlayhead] = useState(-1);
  const [tab, setTab] = useState<TrackKind>("melody");
  const [inspect, setInspect] = useState("");
  const host = view.me.kind === "host" || view.me.kind === "cohost";
  const projector = view.me.kind === "projector";
  const me = view.players.find((player) => player.id === view.me.playerId);
  const own = view.studios.find((studio) => studio.id === me?.studioId);
  const studio =
    host && !own
      ? view.studios.find((studio) => studio.id === inspect) || view.studios[0]
      : own;
  useEffect(() => {
    engine.current = new AudioEngine();
    engine.current.setVolume(0.65);
    return () => {
      engine.current?.dispose();
    };
  }, []);
  useEffect(() => {
    engine.current?.stop();
    setPlayhead(-1);
  }, [view.stage]);
  useEffect(() => {
    const music = view.studios.find(
      (item) => item.id === view.playback.studioId,
    )?.release?.music;
    if (
      !audio ||
      view.playback.outputId !== outputId ||
      view.playback.status !== "playing" ||
      !music
    ) {
      if (classroomTransport.current || view.playback.outputId === outputId)
        engine.current?.stop();
      classroomTransport.current = false;
      return;
    }
    // Remember pending renders too, so a handoff cancels them before they can start.
    classroomTransport.current = true;
    const elapsed = Math.max(
      0,
      (view.serverNow - view.playback.startedAt) / 1000,
    );
    const offset = view.playback.position + elapsed;
    void engine.current
      ?.playRendered(music, { offset, repeats: view.settings.listeningRepeats })
      .catch((error) => setAudioError((error as Error).message));
  }, [view.playback.generation, view.playback.status, audio]);
  const enable = async () => {
    try {
      await engine.current?.enable();
      setAudio(true);
      setAudioError("");
    } catch (error) {
      setAudioError((error as Error).message);
    }
  };
  const preview = async (music: Music) => {
    try {
      await engine.current?.enable();
      setAudio(true);
      if (engine.current?.isPlaying && !engine.current.isRendered)
        engine.current.update(music);
      else
        await engine.current?.play(music, { loop: true, onStep: setPlayhead });
      setAudioError("");
    } catch (error) {
      setAudioError((error as Error).message);
    }
  };
  const stop = () => {
    engine.current?.stop();
    setPlayhead(-1);
  };
  useEffect(() => {
    if (!help || !helpDialog.current) return;
    const dialog = helpDialog.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      helpOpener.current?.focus();
    };
  }, [help]);
  const active = ["origin", "production", "remix", "release"].includes(
    view.stage,
  );
  const isGuide =
    view.stage === "orientation" || view.stage.endsWith("_briefing");
  const canEdit =
    !!me &&
    !me.spectator &&
    !view.clock.paused &&
    (view.stage === "origin" || view.stage === "production");
  const roleTracks =
    me?.roles.filter(
      (role): role is TrackKind =>
        ["melody", "drums", "bass", "harmony"].includes(role) &&
        (!practice || view.stage !== "origin" || role === "melody"),
    ) || [];
  const editorKind = roleTracks.includes(tab) ? tab : roleTracks[0];
  const sharedRevision = studio
    ? `${studio.id}:${Object.values(studio.tracks || {})
        .map((track) => track.revision)
        .join(",")}:${studio.arrangement?.revision}`
    : "";
  useEffect(() => {
    if (studio && active && engine.current?.isPlaying) {
      const music = musicOf(studio);
      if (music) engine.current.update(music);
    }
  }, [sharedRevision]);
  return (
    <div className={projector ? "app projector" : "app"}>
      <a className="skip-link" href="#main-content">
        Skip to activity
      </a>
      {practice && (
        <div className="practice-banner">
          SOLO PRACTICE · saved on this device{" "}
          <button onClick={onExit}>Leave practice</button>
        </div>
      )}
      <header className="room-header">
        <a
          className="wordmark"
          href="#/"
          onClick={(event) => {
            event.preventDefault();
            if (confirm("Leave this screen? Your room is saved for reconnect."))
              onExit();
          }}
        >
          <span className="brand-symbol">w●b</span>
          <span>
            WHO OWNS
            <br />
            THE BEAT?
          </span>
        </a>
        <div className="room-context">
          <strong>{view.settings.name}</strong>
          <span>
            {practice
              ? "Solo practice · just you"
              : `${studio?.name || "Workshop"} · room ${view.code}`}
          </span>
        </div>
        {practice ? (
          <span className="tag">At your pace</span>
        ) : (
          <Timer view={view} />
        )}
        <div className="header-actions">
          <span
            className={`connection ${status === "Connected" ? "success" : "warn"}`}
            role="status"
          >
            {status}
          </span>
          <div className="button-row">
            <button
              onClick={(event) => {
                helpOpener.current = event.currentTarget;
                setHelp(true);
              }}
            >
              Role guide
            </button>
            <button
              onClick={() => {
                if (!audio) void enable();
                else setAudioMenu(!audioMenu);
              }}
              aria-expanded={audio ? audioMenu : undefined}
            >
              {audio ? "♫ Audio" : "Enable audio"}
            </button>
            {projector && (
              <button
                onClick={() =>
                  void document.documentElement
                    .requestFullscreen()
                    .catch(() =>
                      setAudioError("Use your browser’s full-screen menu."),
                    )
                }
              >
                Full screen
              </button>
            )}
          </div>
        </div>
      </header>
      {audioMenu && (
        <section className="panel audio-menu">
          <h2>Audio on this device</h2>
          <div className="button-row">
            <button onClick={() => void enable()}>Enable audio</button>
            <button onClick={() => void preview(initialMusic())}>
              ▶ Test original synth
            </button>
            <button onClick={stop}>■ Stop all local audio</button>
          </div>
          <label>
            Master volume
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={volume}
              onChange={(event) => {
                const value = Number(event.target.value);
                setVolume(value);
                engine.current?.setVolume(value);
              }}
            />
          </label>
          <p>
            Use headphones or one device per studio. During the listening party
            only the designated display plays classroom audio.
          </p>
          <p className="caption">
            Audio-output ID: <code>{outputId}</code> · designated:{" "}
            {view.playback.outputId === outputId
              ? "This browser"
              : view.playback.outputId || "None"}
            .
          </p>
        </section>
      )}
      {audioError && (
        <p className="error" role="alert">
          {audioError}
        </p>
      )}
      {!isGuide && (
        <div className="objective">
          <span className="eyebrow">{STAGE_NAMES[view.stage]}</span>
          <p>
            {(me && !me.spectator
              ? playerObjective(view.stage, me.roles)
              : null) || OBJECTIVES[view.stage]}
          </p>
          {me && !me.spectator && (
            <span className="tag">
              {me.roles.length
                ? practice && active
                  ? view.stage === "origin"
                    ? ROLE_NAMES.melody
                    : view.stage === "remix"
                      ? ROLE_NAMES.remix
                      : view.stage === "release"
                        ? ROLE_NAMES.publishing
                        : "Choose an instrument below"
                  : me.roles.map((role) => ROLE_NAMES[role]).join(" + ")
                : "Choose a studio"}
            </span>
          )}
        </div>
      )}
      {view.clock.paused && (
        <div className="notice">
          Activity paused. Shared editing and the countdown are paused; private
          audio preview remains available.
        </div>
      )}
      {host && !practice && (
        <HostControls
          view={view}
          send={send}
          session={session}
          onExit={onExit}
          outputId={outputId}
          practice={practice}
        />
      )}
      <main id="main-content" className="activity-content" tabIndex={-1}>
        {view.stage === "lobby" ? (
          practice ? (
            <section className="panel practice-welcome">
              <span className="eyebrow">No experience needed</span>
              <h1>
                Make a beat,
                <br />
                one part at a time.
              </h1>
              <p>
                Start with a melody. Then add a groove, shape the remix, and
                give your track a name.
              </p>
              <p className="caption">
                This practice is just for you. Your music stays in this browser.
              </p>
            </section>
          ) : (
            <Lobby view={view} send={send} host={host} projector={projector} />
          )
        ) : isGuide ? (
          <Guide view={view} send={send} />
        ) : active ? (
          <>
            {host && !practice && view.studios.length > 0 && (
              <label>
                Inspect studio
                <select
                  value={studio?.id || ""}
                  onChange={(event) => setInspect(event.target.value)}
                >
                  {view.studios.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {projector || !studio ? (
              <section className="panel stage-display">
                <span className="eyebrow">{STAGE_NAMES[view.stage]}</span>
                <h1>
                  {view.stage === "origin"
                    ? "Every beat begins somewhere."
                    : view.stage === "production"
                      ? "Different parts. One sound."
                      : view.stage === "remix"
                        ? "Build it up. Break it open."
                        : "Give your sound an identity."}
                </h1>
                <div className="studio-grid">
                  {view.studios.map((item) => (
                    <article key={item.id}>
                      <h2>{item.name}</h2>
                      <p>
                        {
                          item.members.filter(
                            (id) =>
                              view.players.find((player) => player.id === id)
                                ?.ready,
                          ).length
                        }
                        /{item.members.length} ready{" "}
                        {item.release ? "· Published ✓" : ""}
                      </p>
                    </article>
                  ))}
                </div>
                <p>
                  Keep creating until the host closes the activity. Reaching
                  zero on the timer never ends the phase.
                </p>
              </section>
            ) : (
              <div className="player-workspace">
                {canEdit && editorKind && (
                  <>
                    {roleTracks.length > 1 && (
                      <div className="tabs" aria-label="Your instruments">
                        {roleTracks.map((kind) => (
                          <button
                            key={kind}
                            className={editorKind === kind ? "selected" : ""}
                            onClick={() => setTab(kind)}
                          >
                            {ROLE_NAMES[kind]}
                          </button>
                        ))}
                      </div>
                    )}
                    <TrackEditor
                      key={`${studio.id}-${editorKind}-${view.stage}`}
                      kind={editorKind}
                      studio={studio}
                      view={view}
                      send={send}
                      preview={preview}
                      playhead={playhead}
                      stop={stop}
                    />
                  </>
                )}
                {me?.roles.includes("remix") && view.stage === "remix" && (
                  <RemixEditor
                    studio={studio}
                    send={send}
                    preview={preview}
                    editable={!view.clock.paused}
                    finalSelection
                  />
                )}
                {!practice &&
                  me?.roles.includes("remix") &&
                  ["origin", "production"].includes(view.stage) && (
                    <details className="workspace-extra">
                      <summary>Plan your remix</summary>
                      <RemixEditor
                        studio={studio}
                        send={send}
                        preview={preview}
                        editable={!view.clock.paused}
                      />
                    </details>
                  )}
                {!me?.roles.includes("remix") && view.stage === "remix" && (
                  <RemixEditor
                    studio={studio}
                    send={send}
                    preview={preview}
                    editable={false}
                  />
                )}
                {me?.roles.includes("publishing") &&
                  (view.stage === "release" ? (
                    <Branding studio={studio} view={view} send={send} />
                  ) : (
                    !practice && (
                      <details className="workspace-extra">
                        <summary>Plan your release</summary>
                        <Branding studio={studio} view={view} send={send} />
                      </details>
                    )
                  ))}
                {view.stage === "release" &&
                  !me?.roles.includes("publishing") && (
                    <section className="panel">
                      <h2>Your contribution is on the record.</h2>
                      <p>
                        Source tracks and the final arrangement are read-only.
                        Check your contribution history, review the working
                        title and let the Publisher know how you want your work
                        acknowledged.
                      </p>
                      <p>
                        {studio.direction?.title || "Release title in progress"}
                      </p>
                      <button onClick={() => void send("credit.request")}>
                        Request acknowledgment
                      </button>
                    </section>
                  )}
                <details className="workspace-extra">
                  <summary>Studio mix & teammates</summary>
                  <StudioMix studio={studio} preview={preview} view={view} />
                </details>
                {me && !me.spectator && (
                  <>
                    {!practice && (
                      <details className="workspace-extra">
                        <summary>Send a note to your studio</summary>
                        <Feedback studio={studio} view={view} send={send} />
                      </details>
                    )}
                    {!practice && (
                      <div className="ready-bar">
                        <span>
                          {me.ready
                            ? "You’re ready. You can keep editing until the host closes."
                            : "Happy with your part? Let the host know."}
                        </span>
                        <button
                          className={me.ready ? "selected" : ""}
                          onClick={() =>
                            void send("player.ready", { ready: !me.ready })
                          }
                        >
                          {me.ready ? "Ready ✓ · return to work" : "I’m ready"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        ) : view.stage === "listening" ? (
          <Listening
            view={view}
            send={send}
            host={host}
            preview={preview}
            enableAudio={enable}
            outputId={outputId}
          />
        ) : ["voting", "vote_closed"].includes(view.stage) ? (
          <Voting view={view} send={send} host={host} />
        ) : view.stage === "charts" ? (
          <Charts view={view} />
        ) : ["ownership", "history"].includes(view.stage) ? (
          <Reveal view={view} preview={preview} />
        ) : view.stage === "redesign" ? (
          own ? (
            <RedesignWorkspace view={view} studio={own} send={send} />
          ) : (
            <>
              <section className="panel stage-display">
                <span className="eyebrow">Redesign the industry</span>
                <h1>
                  Who should receive
                  <br />
                  money, control
                  <br />
                  and recognition?
                </h1>
                <p>
                  {
                    view.studios.filter((item) => item.redesign?.submitted)
                      .length
                  }
                  /{view.studios.length} studio proposals submitted
                </p>
              </section>
              {host && (
                <div className="studio-grid">
                  {view.studios.map((item) => (
                    <section className="panel" key={item.id}>
                      <h2>{item.name}</h2>
                      <p>
                        {item.redesign?.submitted
                          ? "Submitted"
                          : "In discussion"}{" "}
                        · {item.redesign?.approvals.length || 0} approvals ·{" "}
                        {item.redesign?.requests.length || 0} revision requests
                      </p>
                    </section>
                  ))}
                </div>
              )}
            </>
          )
        ) : ["proposals", "aggregate", "comparison"].includes(view.stage) ? (
          <EndModels view={view} send={send} host={host} />
        ) : (
          <section className="panel closing">
            <span className="eyebrow">
              {view.stage === "ended"
                ? "Session ended"
                : "Take the question with you"}
            </span>
            <h1>
              Who should
              <br />
              own the beat?
            </h1>
            <p>What changed when you changed the rules?</p>
            <p>
              Is ownership enough? How can credit, consent, compensation and
              community value work together?
            </p>
            <p>
              How does this connect to Black creativity, cultural joy and
              unequal access to publication?
            </p>
            {own && <StudioMix studio={own} preview={preview} view={view} />}
            <p className="caption">
              All rights, money and public release metadata in this workshop are
              fictional. The actual contribution record documents what happened
              here.
            </p>
            <button onClick={onExit}>Leave this screen</button>
          </section>
        )}
      </main>
      {host && practice && (
        <HostControls
          view={view}
          send={send}
          session={session}
          onExit={onExit}
          outputId={outputId}
          practice={practice}
        />
      )}

      <footer>
        <span>
          WHO OWNS THE BEAT? ·{" "}
          {view.me.kind === "projector"
            ? "READ-ONLY PUBLIC DISPLAY"
            : practice
              ? "SOLO PRACTICE"
              : "LIVE WORKSHOP"}
        </span>
        <button onClick={stop}>■ Stop local audio</button>
      </footer>
      {help && (
        <dialog
          ref={helpDialog}
          onCancel={() => setHelp(false)}
          aria-labelledby="help-title"
          className="modal"
        >
          <button
            className="modal-close"
            autoFocus
            onClick={() => setHelp(false)}
          >
            Close guide ✕
          </button>
          <h2 id="help-title">Your studio guide</h2>
          <p>{OBJECTIVES[view.stage]}</p>
          <div className="role-guide">
            {(me?.roles.length ? me.roles : ROLES).map((role) => (
              <article key={role}>
                <h3>{ROLE_NAMES[role]}</h3>
                <p>
                  {role === "melody"
                    ? "Create and share the melody."
                    : role === "drums"
                      ? "Create the percussion pattern."
                      : role === "bass"
                        ? "Add low-register movement."
                        : role === "harmony"
                          ? "Choose chords and texture."
                          : role === "remix"
                            ? "Arrange the same source tracks into a four-bar release."
                            : "Plan artwork, title and public release metadata."}
                </p>
              </article>
            ))}
          </div>
          <p>
            Tap a grid cell to toggle a note. Bar buttons keep targets readable
            on phones. Private drafts belong to you; Apply shares with your
            studio. A ready button never closes the phase.
          </p>
          <p>
            Audio is optional. Patterns, labels and contribution receipts
            support participation without listening. Ask your host for help or
            choose to spectate.
          </p>
          <button onClick={() => setHelp(false)}>Back to the activity</button>
        </dialog>
      )}
    </div>
  );
}
export default function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "/");
  const redeemedInvite = useRef("");
  const [session, setSession] = useState<Session | null>(() =>
    location.hash.startsWith("#/room/") ? getSession() : null,
  );
  const [view, setView] = useState<RoomView | null>(null);
  const [status, setStatus] = useState("Connecting…");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [practice, setPractice] = useState(false);
  const [reconnectToken, setReconnectToken] = useState("");
  useEffect(() => {
    if (toast !== "Saved") return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);
  const sender = useRef<Send>(async () => ({
    ok: false,
    error: "Room is not connected.",
  }));
  useEffect(() => {
    const change = () => setRoute(location.hash.slice(1) || "/");
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (practice || !session) return;
    const connection = connect(
      session,
      setView,
      setStatus,
      () => {
        clearSession();
        setSession(null);
        setView(null);
        setError(
          "This room was deleted by its host. Its saved session is no longer available.",
        );
        location.hash = "/";
      },
      (reason) => {
        clearSession();
        setSession(null);
        setView(null);
        setError(reason);
        location.hash = "/";
      },
    );
    sender.current = connection.send;
    return () => connection.close();
  }, [session?.token, practice]);
  useEffect(() => {
    if (!route.startsWith("/invite") && !route.startsWith("/projector")) return;
    const invite = new URLSearchParams(route.split("?")[1]).get("invite");
    if (!invite || redeemedInvite.current === invite) return;
    redeemedInvite.current = invite;
    void request<Session>("/api/invites/redeem", { invite })
      .then((returned) => {
        saveSession(returned);
        setSession(returned);
      })
      .catch((error) => setError((error as Error).message));
  }, [route]);
  const send: Send = async (type, payload = {}, entityRevision) => {
    setToast("");
    const ack = await sender.current(type, payload, entityRevision);
    if (!ack.ok) setToast(ack.error || "This action could not be completed.");
    else if (type !== "track.save") setToast("Saved");
    return ack;
  };
  const exit = () => {
    sender.current = async () => ({ ok: false });
    setSession(null);
    setView(null);
    setPractice(false);
    location.hash = "/";
  };
  const startPractice = async () => {
    try {
      const { startPractice } = await import("./practice");
      setSession(null);
      setPractice(true);
      setStatus("Offline practice");
      sender.current = startPractice(setView);
      location.hash = "/practice";
    } catch (error) {
      setError((error as Error).message);
    }
  };
  if (view)
    return (
      <>
        <Room
          view={view}
          send={send}
          session={session}
          status={status}
          onExit={exit}
          practice={practice}
        />
        {toast && (
          <div className="toast" role="status">
            <span>{toast}</span>
            <button onClick={() => setToast("")}>Dismiss</button>
          </div>
        )}
      </>
    );
  if (session)
    return (
      <main className="loading">
        <span className="brand-symbol">w●b</span>
        <h1>Rejoining the studio…</h1>
        <p role="status">{status}</p>
        <p>
          Your accepted work stays with your room. Reconnecting never creates
          another participant.
        </p>
        <button onClick={exit}>Return to entry</button>
        <button
          onClick={() => {
            clearSession();
            exit();
          }}
        >
          Forget this saved session
        </button>
      </main>
    );
  return (
    <>
      {error && (
        <div className="error" role="alert">
          {error}
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      <Home
        key={route}
        route={route}
        onSession={setSession}
        onPractice={() => void startPractice()}
      />
      <details className="recovery-entry">
        <summary>Reconnect using a host-issued recovery credential</summary>
        <label>
          Private credential
          <input
            type="password"
            value={reconnectToken}
            onChange={(event) => setReconnectToken(event.target.value)}
            autoComplete="off"
          />
        </label>
        <button
          onClick={async () => {
            try {
              const returned = await request<Session>("/api/resume", {
                token: reconnectToken,
              });
              saveSession(returned);
              setSession(returned);
            } catch (error) {
              setError((error as Error).message);
            }
          }}
        >
          Reconnect
        </button>
        <p>
          Never place this credential in a URL or share it with another
          participant.
        </p>
      </details>
    </>
  );
}
