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
import { practiceSteps, playerObjective } from "./experience";
import Lobby from "./Lobby";
import { HostControls } from "./HostControls";
import { PlayerWorkspace } from "./PlayerWorkspace";
import { Journey, TaskFlow, FocusDialog } from "./journey";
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
  useEffect(() => setHostScreen("run"), [view.stage]);
  const host = view.me.kind === "host" || view.me.kind === "cohost";
  const projector = view.me.kind === "projector";
  const me = view.players.find((player) => player.id === view.me.playerId);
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
      return true;
    } catch (error) {
      setAudioError((error as Error).message);
      return false;
    }
  };
  const preview = Object.assign(
    async (music: Music) => {
      try {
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
  return (
    <div
      className={
        projector ? "app projector" : practice ? "app practice" : "app"
      }
    >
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
          <strong>
            {practice ? "Solo practice" : studio?.name || view.settings.name}
          </strong>
          <span>
            {practice
              ? STAGE_NAMES[view.stage]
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
            {practice && (
              <button onClick={() => setPracticeMenu(true)}>
                Practice menu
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
              Use headphones or one device per studio. During the listening
              party only the designated display plays classroom audio.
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
            Revisit a completed activity. Returning to music editing clears
            later releases and results so they can be rebuilt from your changes.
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
      <Journey stage={view.stage} />
      {!isGuide && !active && (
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
          onScreenChange={setHostScreen}
          key={view.phaseEpoch}
        />
      )}
      <main
        id="main-content"
        className="activity-content"
        tabIndex={-1}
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
                This practice is just for you. Your music stays in this browser.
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
              key={`${view.stage}:${view.me.playerId}`}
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
          <TaskFlow
            label="Workshop complete"
            screens={[
              {
                id: "reflect",
                title: "Who should own the beat?",
                content: (
                  <section className="panel closing">
                    <h1>Take the question with you.</h1>
                    <p>What changed when you changed the rules?</p>
                    <p>
                      How can credit, consent, compensation and community value
                      work together?
                    </p>
                    <p>
                      How does this connect to Black creativity, cultural joy
                      and unequal access to publication?
                    </p>
                    <button className="primary" onClick={onExit}>
                      Leave workshop
                    </button>
                  </section>
                ),
              },
              ...(own
                ? [
                    {
                      id: "listen",
                      title: "Listen again",
                      content: (
                        <StudioMix studio={own} preview={preview} view={view} />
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
      {host && practice && !active && (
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
        {playhead >= 0 && <button onClick={stop}>■ Stop local audio</button>}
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
            Tap a square to toggle a note. Use the arrows to reach more beats.
            Finish my part shares your work and tells the host you are ready.
            The host controls when the activity ends.
          </p>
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
