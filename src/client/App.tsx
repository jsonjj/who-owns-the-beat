import { useEffect, useRef, useState } from "react";
import type { Music, RoomView, Session } from "../shared/types";
import { ROLE_NAMES, ROLES } from "../shared/types";
import { randomId } from "../shared/id";
import { AudioEngine } from "../audio/engine";
import { initialMusic } from "../shared/domain";
import {
  clearSession,
  connect,
  getSession,
  request,
  saveSession,
  type Send,
} from "./api";
import Home from "./Home";
import { practiceSteps } from "./experience";
import { StudioRail } from "./studio";
import Lobby from "./Lobby";
import { HostControls } from "./HostControls";
import { PersonalRecap } from "./WorkshopExtras";
import { PlayerWorkspace } from "./PlayerWorkspace";
import { Journey, TaskFlow, TaskLink, FocusDialog, ScrollCue } from "./journey";
import { musicOf } from "./editors";
import { RedesignWorkspace, EndModels } from "./redesign";
import {
  Charts,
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
  if (remaining === null)
    return (
      <span className="untimed">
        {view.stage === "ended"
          ? "Finished"
          : view.me.kind === "host" || view.me.kind === "cohost"
            ? "No timer"
            : "Host advances"}
      </span>
    );
  const overtime = remaining < 0;
  const seconds = Math.ceil(Math.abs(remaining) / 1000);
  const urgent = !view.clock.paused && !overtime && seconds <= 30;
  return (
    <div
      className={`timer ${overtime ? "overtime" : urgent ? "timer-urgent" : ""}`}
      role="timer"
      aria-label={`${view.clock.paused ? "Paused. " : ""}${overtime ? "Overtime " : ""}${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`}
    >
      <span>
        {view.clock.paused
          ? "PAUSED"
          : overtime
            ? "OVERTIME"
            : urgent
              ? "FINISH UP"
              : "TIME LEFT"}
      </span>
      <strong>
        {`${overtime ? "+" : ""}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
      </strong>
    </div>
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
  const [practiceMenu, setPracticeMenu] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [playhead, setPlayhead] = useState(-1);
  const [inspect, setInspect] = useState("");
  const [hostScreen, setHostScreen] = useState("run");
  const mainRef = useRef<HTMLElement>(null);
  const optionsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => setHostScreen("run"), [view.stage]);
  const host = view.me.kind === "host" || view.me.kind === "cohost";
  const projector = view.me.kind === "projector";
  const playerShell = practice || (!host && !projector);
  const closeOptions = () => {
    if (optionsRef.current) {
      optionsRef.current.open = false;
      optionsRef.current.querySelector("summary")?.focus();
    }
  };
  const me = view.players.find((player) => player.id === view.me.playerId);
  const helpPending = !!view.helpRequests?.some(
    (request) => request.playerId === me?.id,
  );
  const canAskHelp =
    !practice &&
    !host &&
    !projector &&
    !!me &&
    !me.spectator &&
    view.stage !== "ended";
  const [askingHelp, setAskingHelp] = useState(false);
  const askHelp = async () => {
    setAskingHelp(true);
    try {
      await send("help.request");
    } finally {
      setAskingHelp(false);
    }
  };
  useEffect(() => {
    if (!practice && status === "Connected" && (host || projector))
      void send("audio.register", {
        outputId,
        label: projector
          ? "Projector"
          : host && view.me.kind === "cohost"
            ? "Co-host window"
            : "Host window",
      });
  }, [status, host, projector, practice, outputId]);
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
    setAudioError("");
    if (host && !practice) window.scrollTo(0, 0);
  }, [view.stage, host, practice]);
  useEffect(() => {
    // A stale playback snapshot must not keep the classroom speakers running.
    // Private local previews remain available while reconnecting.
    if (!practice && status !== "Connected") {
      if (classroomTransport.current) engine.current?.stop();
      classroomTransport.current = false;
      return;
    }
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
  }, [view.playback.generation, view.playback.status, audio, status, practice]);
  const enable = async () => {
    try {
      await engine.current?.enable();
      setAudio(true);
      setAudioError("");
      return true;
    } catch (error) {
      setAudioError((error as Error).message);
      return false;
    }
  };
  const preview = Object.assign(
    async (music: Music) => {
      try {
        if (
          !practice &&
          view.playback.outputId === outputId &&
          view.playback.status === "playing"
        ) {
          setAudioError(
            "Pause classroom audio before playing a private preview.",
          );
          return;
        }
        await engine.current?.enable();
        setAudio(true);
        if (engine.current?.isPlaying && !engine.current.isRendered)
          engine.current.update(music);
        else
          await engine.current?.play(music, {
            loop: true,
            onStep: setPlayhead,
          });
        setAudioError("");
      } catch (error) {
        setAudioError((error as Error).message);
      }
    },
    { isPlaying: () => engine.current?.isPlaying ?? false },
  );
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
  const roomActions = (
    <div className="button-row">
      <button
        onClick={(event) => {
          closeOptions();
          helpOpener.current =
            optionsRef.current?.querySelector("summary") || event.currentTarget;
          setHelp(true);
        }}
      >
        Role guide
      </button>
      {canAskHelp && (
        <button
          className="ask-host-button"
          disabled={helpPending || askingHelp || status !== "Connected"}
          onClick={() => void askHelp()}
        >
          {helpPending
            ? "Help requested ✓"
            : askingHelp
              ? "Sending request…"
              : "Ask the host for help"}
        </button>
      )}
      <button
        onClick={() => {
          if (!audio) void enable();
          else {
            closeOptions();
            setAudioMenu(!audioMenu);
          }
        }}
        aria-expanded={audio ? audioMenu : undefined}
      >
        {audio ? "♫ Audio" : "Enable audio"}
      </button>
      {practice && (
        <button
          onClick={() => {
            closeOptions();
            setPracticeMenu(true);
          }}
        >
          Practice menu
        </button>
      )}
      {practice && <button onClick={onExit}>Leave practice</button>}
      {!playerShell && playhead >= 0 && (
        <button className="stop-preview" onClick={stop}>
          ■ Stop local audio
        </button>
      )}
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
  );
  return (
    <div
      className={
        (projector ? "app projector" : practice ? "app practice" : "app") +
        (playerShell ? " player-shell" : "")
      }
    >
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          const main = document.getElementById("main-content");
          if (main && !main.hidden) {
            main.focus();
            main.scrollIntoView({ block: "start" });
          } else {
            document
              .querySelector<HTMLElement>(".host-controls button")
              ?.focus();
          }
        }}
      >
        Skip to activity
      </a>

      <header className="room-header">
        <a
          aria-label="Leave workshop and return home"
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
          <strong>
            {practice
              ? STAGE_NAMES[view.stage]
              : host
                ? view.settings.name
                : studio?.name || view.settings.name}
          </strong>
          {practice ? (
            <span className="practice-banner">Solo practice · saved</span>
          ) : (
            <span>{STAGE_NAMES[view.stage] + " · " + view.code}</span>
          )}
        </div>
        {!practice && <Timer view={view} />}
        <div className="header-actions">
          <span
            className={`connection ${status === "Connected" ? "success" : "warn"}`}
            role="status"
          >
            {status}
          </span>
          {playerShell && playhead >= 0 && (
            <button
              className="stop-preview"
              aria-label="■ Stop local audio"
              onClick={stop}
            >
              ■ Stop
            </button>
          )}
          {playerShell ? (
            <details className="player-options" ref={optionsRef}>
              <summary data-help-pending={helpPending || undefined}>
                Help & options
                {helpPending && (
                  <span
                    className="help-pending-indicator"
                    aria-label="Help requested"
                  />
                )}
              </summary>
              <div className="player-options-panel">{roomActions}</div>
            </details>
          ) : (
            roomActions
          )}
        </div>
      </header>
      {audioMenu && (
        <FocusDialog
          title="Audio on this device"
          onClose={() => setAudioMenu(false)}
        >
          <section className="audio-menu">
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
              Use headphones or one device per studio. Classroom playback uses
              one designated device.
            </p>
            <p className="caption">
              {view.playback.outputId === outputId
                ? "This window plays for the classroom."
                : "This device plays personal previews only."}
            </p>
          </section>
        </FocusDialog>
      )}
      {practiceMenu && (
        <FocusDialog
          title="Your practice"
          onClose={() => setPracticeMenu(false)}
        >
          <p>
            Revisit an activity. Editing earlier music resets later releases and
            results.
          </p>
          <div className="task-menu">
            {view.practiceVisited
              ?.filter((stage) =>
                [
                  "origin",
                  "production",
                  "remix",
                  "release",
                  "listening",
                  "ownership",
                  "history",
                  "redesign",
                ].includes(stage),
              )
              .map((stage) => (
                <button
                  key={stage}
                  onClick={async () => {
                    const ack = await send("practice.goto", { stage });
                    if (ack.ok) setPracticeMenu(false);
                  }}
                >
                  {STAGE_NAMES[stage]}
                </button>
              ))}
          </div>
          <button
            onClick={() => {
              if (confirm("Discard this practice and start fresh?"))
                void send("practice.reset");
            }}
          >
            Start fresh practice
          </button>
        </FocusDialog>
      )}
      {audioError && (
        <p className="error" role="alert">
          {audioError}
        </p>
      )}
      {playerShell && !practice && status !== "Connected" && (
        <p className="mobile-connection" role="status">
          {status}
        </p>
      )}
      {playerShell && <StudioRail stage={view.stage} playing={playhead >= 0} />}
      <Journey stage={view.stage} />
      {!practice && view.stage === "lobby" && projector && (
        <div className="objective">
          <span className="eyebrow">{STAGE_NAMES[view.stage]}</span>
          <p>{OBJECTIVES[view.stage]}</p>
        </div>
      )}
      {view.clock.paused && (
        <div className="notice">
          Activity paused. You can still listen privately.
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
          onScreenChange={setHostScreen}
          audio={audio}
          testAudio={() => void preview(initialMusic())}
          stopAudio={stop}
          key={view.phaseEpoch}
        />
      )}
      <main
        id="main-content"
        ref={mainRef}
        className="activity-content"
        tabIndex={playerShell ? 0 : -1}
        hidden={host && !practice && hostScreen !== "run"}
      >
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
                Try each role at your pace. Your music stays on this device.
              </p>
            </section>
          ) : (
            <Lobby view={view} send={send} host={host} projector={projector} />
          )
        ) : isGuide ? (
          <Guide view={view} send={send} />
        ) : active ? (
          own && me && !me.spectator ? (
            <PlayerWorkspace
              key={`${view.phaseEpoch}:${view.me.playerId}`}
              view={view}
              studio={own}
              send={send}
              preview={preview}
              playhead={playhead}
              stop={stop}
              practice={practice}
              onPracticeNext={async () => {
                for (let i = 0; i < practiceSteps(view.stage); i++) {
                  const ack = await send("phase.next", {
                    confirm: true,
                    reason: "Solo practice: continuing after saving my work",
                  });
                  if (!ack.ok) break;
                }
              }}
            />
          ) : host && studio ? (
            <TaskFlow
              key={view.stage}
              label="Studio review"
              screens={[
                {
                  id: "overview",
                  title: "Workshop progress",
                  content: (
                    <section className="panel stage-display">
                      <h2>{STAGE_NAMES[view.stage]}</h2>
                      <div className="studio-grid">
                        {view.studios.map((item) => (
                          <article key={item.id}>
                            <h3>{item.name}</h3>
                            <p>
                              {
                                item.members.filter(
                                  (id) =>
                                    view.players.find((p) => p.id === id)
                                      ?.ready,
                                ).length
                              }
                              /{item.members.length} ready
                              {item.release ? " · Published ✓" : ""}
                            </p>
                            <progress
                              aria-label={item.name + " participants ready"}
                              max={Math.max(1, item.members.length)}
                              value={
                                item.members.filter(
                                  (id) =>
                                    view.players.find((p) => p.id === id)
                                      ?.ready,
                                ).length
                              }
                            />
                            {["origin", "production"].includes(view.stage) && (
                              <p className="stage-requirements">
                                {(view.stage === "origin"
                                  ? (["melody"] as const)
                                  : ([
                                      "melody",
                                      "drums",
                                      "bass",
                                      "harmony",
                                    ] as const)
                                )
                                  .map(
                                    (kind) =>
                                      ((item.tracks?.[kind]?.notes.length ??
                                        0) > 0
                                        ? "✓ "
                                        : "○ ") +
                                      {
                                        melody: "Melody",
                                        drums: "Drums",
                                        bass: "Bass",
                                        harmony: "Chords",
                                      }[kind],
                                  )
                                  .join(" · ")}
                              </p>
                            )}
                            {view.stage === "release" && !item.release && (
                              <p className="stage-requirements">
                                Awaiting Publisher
                              </p>
                            )}
                          </article>
                        ))}
                      </div>
                    </section>
                  ),
                },
                {
                  id: "inspect",
                  title: "Listen to a studio",
                  content: (
                    <>
                      <label>
                        Inspect studio
                        <select
                          value={studio.id}
                          onChange={(e) => setInspect(e.target.value)}
                        >
                          {view.studios.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <StudioMix
                        studio={studio}
                        preview={preview}
                        view={view}
                        playhead={playhead}
                        stop={stop}
                      />
                    </>
                  ),
                },
              ]}
            />
          ) : (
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
                          (id) => view.players.find((p) => p.id === id)?.ready,
                        ).length
                      }
                      /{item.members.length} ready
                      {item.release ? " · Published ✓" : ""}
                    </p>
                  </article>
                ))}
              </div>
              <p>Keep creating until the host closes the activity.</p>
            </section>
          )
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
            <RedesignWorkspace
              key={view.phaseEpoch}
              view={view}
              studio={own}
              send={send}
              practice={practice}
              onComplete={
                practice
                  ? async () => {
                      await send("phase.next", {
                        confirm: true,
                        reason: "Solo proposal submitted",
                      });
                    }
                  : undefined
              }
            />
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
                  Each studio chooses a plan for money, control and credit. The
                  facilitator shares it, teammates approve, then the facilitator
                  submits. Wait for all studios before continuing.
                </p>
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
                          ? "Submitted ✓"
                          : !item.redesign?.draft.revision
                            ? "Starting plan · awaiting facilitator"
                            : item.redesign.approvals.length >=
                                Math.floor(item.members.length / 2) + 1
                              ? "Majority reached · facilitator can submit"
                              : "Shared plan · reviewing"}
                      </p>
                      <p>
                        {item.redesign?.approvals.length || 0} of{" "}
                        {item.members.length} approved ·{" "}
                        {Math.floor(item.members.length / 2) + 1} required ·{" "}
                        {item.redesign?.requests.length || 0} change requests
                      </p>
                      <p className="caption">
                        Facilitator:{" "}
                        {view.players.find(
                          (player) =>
                            player.id === item.redesign?.facilitatorId,
                        )?.alias || "Assigning"}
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
          <TaskFlow
            label="Workshop complete"
            screens={[
              {
                id: "reflect",
                title: "Who should own the beat?",
                content: (
                  <section
                    className={
                      "panel closing" +
                      (own && view.stage === "ended"
                        ? " closing-with-recap"
                        : "")
                    }
                  >
                    <h1>Take the question with you.</h1>
                    {view.stage === "ended" && own && (
                      <PersonalRecap view={view} studio={own} />
                    )}
                    {view.stage === "closing" && own && (
                      <TaskLink to="recap">See my workshop recap →</TaskLink>
                    )}
                    <p>What changed when you changed the rules?</p>
                    <p>
                      How can credit, consent, compensation and community value
                      work together?
                    </p>
                    <p>
                      How does this connect to Black creativity, cultural joy
                      and unequal access to publication?
                    </p>
                    {view.stage === "closing" && (
                      <p>
                        {practice
                          ? "Reflect on these questions, then finish the practice session."
                          : host
                            ? "Discuss these questions together, then use Finish workshop."
                            : "Discuss these questions together. Stay here until the host finishes the workshop."}
                      </p>
                    )}
                    {view.stage === "ended" && (
                      <button className="primary" onClick={onExit}>
                        Leave workshop
                      </button>
                    )}
                  </section>
                ),
              },
              ...(own
                ? [
                    {
                      id: "recap",
                      title: "Your workshop recap",
                      content: <PersonalRecap view={view} studio={own} />,
                    },
                    {
                      id: "listen",
                      title: "Listen again",
                      content: (
                        <StudioMix
                          studio={own}
                          preview={preview}
                          view={view}
                          playhead={playhead}
                          stop={stop}
                        />
                      ),
                    },
                  ]
                : []),
              ...(view.aggregate
                ? [
                    {
                      id: "results",
                      title: "Review our results",
                      content: (
                        <EndModels view={view} send={send} host={host} />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </main>
      {playerShell && <ScrollCue target={mainRef} resetKey={view.stage} />}
      {host &&
        practice &&
        !active &&
        (view.stage !== "redesign" || own?.redesign?.submitted) && (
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
                        ? "Add a low sound that gives the music depth."
                        : role === "harmony"
                          ? "Choose chords and texture."
                          : role === "remix"
                            ? "Choose which instruments play in each half of the track."
                            : "Name the track, choose artwork and credit the people who made it."}
                </p>
              </article>
            ))}
          </div>
          <p>
            Tap a square to add or remove a sound. Earlier and Later show
            sections of the same repeating pattern. Save only keeps you editing;
            Finish saves your part and tells the host you are ready.
          </p>
          {canAskHelp && (
            <button
              className="ask-host-button"
              disabled={helpPending || askingHelp || status !== "Connected"}
              onClick={() => void askHelp()}
            >
              {helpPending
                ? "Help requested ✓"
                : askingHelp
                  ? "Sending request…"
                  : "Ask the host for help"}
            </button>
          )}
          <p>
            Audio is optional. Patterns, labels and contribution receipts
            support participation without listening. Ask your host for help or
            choose to spectate.
          </p>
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
  useEffect(() => {
    if (route === "/practice" && !practice) void startPractice();
  }, [route]);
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
        onPractice={(fresh) => {
          if (fresh)
            localStorage.removeItem("who-owns-the-beat:solo-practice:v1");
          void startPractice();
        }}
      />
    </>
  );
}
