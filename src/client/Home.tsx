import { chapter } from "./experience";
import { STAGES } from "../shared/types";
import { useState } from "react";
import {
  ROLES,
  ROLE_NAMES,
  type Role,
  type Session,
  type Settings,
} from "../shared/types";
import { backend, getSession, request, saveSession, setBackend } from "./api";
import { TaskFlow, TaskLink } from "./journey";
import { Tutorial } from "./Tutorial";

export default function Home({
  route,
  onSession,
  onPractice,
}: {
  route: string;
  onSession: (session: Session) => void;
  onPractice: (fresh?: boolean) => void;
}) {
  const params = new URLSearchParams(route.split("?")[1]);
  const invitedBackend = params.get("backend"),
    invitedCode = params.get("code");
  const [mode, setMode] = useState(route.startsWith("/host") ? "host" : "join");
  const [code, setCode] = useState(invitedCode || ""),
    [alias, setAlias] = useState("");
  const [spectator, setSpectator] = useState(false),
    [preferences, setPreferences] = useState<Role[]>([]);
  const [secret, setSecret] = useState(""),
    [name, setName] = useState("Who Owns the Beat?");
  const [minutes, setMinutes] = useState<Settings["creationMinutes"]>(8);
  const [formation, setFormation] = useState<Settings["formation"]>("self"),
    [roleMode, setRoleMode] = useState<Settings["roles"]>("random");
  const [prizes, setPrizes] = useState([1500, 1000, 500]),
    [personal, setPersonal] = useState(false),
    [repeats, setRepeats] = useState<1 | 2>(1);
  const [server, setServer] = useState(
    localStorage.getItem("beat.backend") || "",
  );
  const [connected, setConnected] = useState(
    !!localStorage.getItem("beat.backend") || !!invitedBackend,
  );
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [credential, setCredential] = useState("");
  const resume = getSession();
  const staticUnconnected =
    import.meta.env.BASE_URL === "/who-owns-the-beat/" && !connected;
  const [savedStage] = useState(() => {
    try {
      const room = JSON.parse(
        localStorage.getItem("who-owns-the-beat:solo-practice:v1") || "null",
      );
      return room?.practice
        ? STAGES.find((stage) => stage === room.stage)
        : undefined;
    } catch {
      return undefined;
    }
  });
  const hasPractice = !!savedStage;
  const resumeInfo = savedStage && (
    <div className="resume-info">
      <strong>
        {savedStage === "ended"
          ? "Practice complete"
          : "Step " +
            (chapter(savedStage) + 1) +
            " of 7 · " +
            [
              "Get started",
              "Create",
              "Remix",
              "Release",
              "Listen",
              "Discover",
              "Redesign",
            ][chapter(savedStage)]}
      </strong>
      <span>Saved in this browser · solo only</span>
      <div aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <i className={i <= chapter(savedStage) ? "reached" : ""} key={i} />
        ))}
      </div>
    </div>
  );
  const settings: Settings = {
    name,
    creationMinutes: minutes,
    formation,
    roles: roleMode,
    prizes: prizes.map((p) => Math.round(p * 100)),
    personalListening: personal,
    listeningRepeats: repeats,
    maxPlayers: 90,
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "join" && invitedBackend) setBackend(invitedBackend);
      const session = await request<Session>(
        mode === "host" ? "/api/rooms" : "/api/join",
        mode === "host"
          ? settings
          : {
              code: code.toUpperCase().trim(),
              alias: alias.trim(),
              preferences,
              spectator,
            },
        mode === "host" ? secret : undefined,
      );
      saveSession(session);
      onSession(session);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const practice = (
    <div className="practice-entry">
      {resumeInfo}
      <p>
        Build a track, release it, then decide who gets paid and credited. Try
        all six roles on your own.
      </p>
      <button className="primary full" onClick={() => onPractice()}>
        {hasPractice ? "Continue my practice →" : "Start solo practice →"}
      </button>
      {hasPractice && (
        <button
          onClick={() => {
            if (
              confirm("Start a fresh practice and discard the saved session?")
            )
              onPractice(true);
          }}
        >
          Start fresh practice
        </button>
      )}
      {!hasPractice && (
        <p className="caption">Saved in this browser · no live participants</p>
      )}
      <TaskLink to="tutorial">Try the quick interactive tour</TaskLink>
    </div>
  );
  return (
    <main className="landing guided-landing">
      <header className="site-header">
        <a href="#/" className="wordmark">
          <span className="brand-symbol">w●b</span>WHO OWNS THE BEAT?
        </a>
        <span className="tag">Make music together</span>
      </header>
      <div className="hero-layout">
        <section className="hero-copy">
          <span className="eyebrow">Create a track. Question the rules.</span>
          <h1>
            WHO OWNS
            <br />
            THE <span>BEAT?</span>
          </h1>
          <p>
            Make something original.
            <br />
            Decide what creativity is worth.
          </p>
          <div className="hero-facts">
            <span>No musical experience needed</span>
            <span>No account required</span>
          </div>
          <div className="record-art" aria-hidden="true">
            <div className="record-label">
              <span>CREATION</span>
              <strong>≋</strong>
              <span>COLLABORATION</span>
            </div>
          </div>
        </section>
        <section className="entry-panel">
          <TaskFlow
            key={staticUnconnected ? "offline" : "live"}
            label="Get started"
            homeLabel="Get started"
            screens={[
              {
                id: "entry",
                title: staticUnconnected
                  ? hasPractice
                    ? "Your solo session"
                    : "Make your first beat"
                  : mode === "host"
                    ? "Set up your workshop"
                    : invitedCode
                      ? "Join your class"
                      : "Join the workshop",
                content: (
                  <>
                    {staticUnconnected ? (
                      <>
                        {practice}
                        <p className="caption">
                          To join a live workshop, use the host’s invitation.
                        </p>
                        <TaskLink to="connection">
                          Connect to a workshop server
                        </TaskLink>
                      </>
                    ) : (
                      <>
                        {resume && !invitedCode && (
                          <div className="resume-card">
                            <button
                              className="primary full"
                              onClick={async () => {
                                try {
                                  const session = await request<Session>(
                                    "/api/resume",
                                    { token: resume.token },
                                  );
                                  onSession(session);
                                } catch (e) {
                                  setError((e as Error).message);
                                }
                              }}
                            >
                              Return to room {resume.code} →
                            </button>
                            <p className="caption">
                              Or join a different workshop below.
                            </p>
                          </div>
                        )}
                        {!invitedCode && (
                          <div className="tabs">
                            <button
                              className={mode === "join" ? "selected" : ""}
                              onClick={() => setMode("join")}
                            >
                              Join a room
                            </button>
                            <button
                              className={mode === "host" ? "selected" : ""}
                              onClick={() => setMode("host")}
                            >
                              Host a workshop
                            </button>
                          </div>
                        )}
                        <form onSubmit={submit}>
                          {mode === "join" ? (
                            <>
                              {invitedBackend && (
                                <p className="caption">
                                  Invitation server:{" "}
                                  <strong>{invitedBackend}</strong>. Joining
                                  connects to this server.
                                </p>
                              )}
                              {invitedCode ? (
                                <p className="tag">Room {code}</p>
                              ) : (
                                <label>
                                  Room code
                                  <input
                                    className="code-input"
                                    required
                                    minLength={6}
                                    autoCapitalize="characters"
                                    spellCheck={false}
                                    autoComplete="off"
                                    value={code}
                                    onChange={(e) =>
                                      setCode(
                                        e.target.value
                                          .replace(/\s/g, "")
                                          .toUpperCase()
                                          .slice(0, 6),
                                      )
                                    }
                                    placeholder="ABC234"
                                  />
                                </label>
                              )}
                              <label>
                                Your alias
                                <input
                                  required
                                  maxLength={32}
                                  minLength={1}
                                  value={alias}
                                  onChange={(e) => setAlias(e.target.value)}
                                  autoComplete="nickname"
                                  placeholder="Name your team will recognize"
                                  autoFocus={!!invitedCode}
                                />
                              </label>
                              <p className="caption">
                                Your team will see this name. You can use a
                                nickname.
                              </p>
                              {spectator && (
                                <p className="caption">
                                  Joining as a spectator
                                </p>
                              )}
                              <TaskLink to="participation">
                                Participation options
                              </TaskLink>
                            </>
                          ) : (
                            <>
                              <label>
                                Host setup secret
                                <input
                                  required
                                  type="password"
                                  value={secret}
                                  onChange={(e) => setSecret(e.target.value)}
                                  autoComplete="off"
                                />
                              </label>
                              <p className="caption">
                                Enter the private setup key from the workshop
                                server. Share the join link or code, never this
                                key.
                              </p>
                              <label>
                                Workshop name
                                <input
                                  required
                                  maxLength={80}
                                  value={name}
                                  onChange={(e) => setName(e.target.value)}
                                />
                              </label>
                              <label>
                                Creation time
                                <select
                                  value={minutes}
                                  onChange={(e) =>
                                    setMinutes(
                                      Number(e.target.value) as typeof minutes,
                                    )
                                  }
                                >
                                  <option value="4">4 min · rehearsal</option>
                                  <option value="6">6 minutes</option>
                                  <option value="8">
                                    8 minutes · recommended
                                  </option>
                                  <option value="10">10 minutes</option>
                                </select>
                              </label>
                              <TaskLink to="workshop">
                                Workshop options
                              </TaskLink>
                            </>
                          )}
                          <p className="fiction">
                            Fictional money and rights only. Rules are revealed
                            during the game.
                          </p>
                          {error && (
                            <p className="error" role="alert">
                              {error}
                            </p>
                          )}
                          <button
                            type="submit"
                            className="primary full"
                            disabled={busy}
                          >
                            {busy
                              ? "Connecting…"
                              : mode === "join"
                                ? "Enter the room →"
                                : "Create workshop →"}
                          </button>
                        </form>
                        {mode === "join" && (
                          <TaskLink to="tutorial">
                            Try the quick interactive tour
                          </TaskLink>
                        )}
                        {!invitedCode && (
                          <button
                            className="full solo-entry"
                            onClick={() => onPractice()}
                          >
                            {hasPractice
                              ? "Continue solo practice"
                              : "Try solo practice"}
                          </button>
                        )}
                      </>
                    )}
                  </>
                ),
              },
              {
                id: "tutorial",
                title: "Quick interactive tour",
                description: "Practice tapping a pattern, saving and finishing",
                menu: mode === "join",
                content: <Tutorial />,
              },
              {
                id: "participation",
                menu: !staticUnconnected && mode === "join",
                title: "How would you like to participate?",
                description: "Audio-free roles, preferences or watching only",
                content: (
                  <>
                    <p>
                      Every role can participate without audio. Preferences are
                      requests for the host, rather than guaranteed assignments.
                    </p>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={spectator}
                        onChange={(e) => setSpectator(e.target.checked)}
                      />
                      Watch only as a spectator
                    </label>
                    <div className="checks">
                      {ROLES.map((role) => (
                        <label key={role}>
                          <input
                            type="checkbox"
                            checked={preferences.includes(role)}
                            onChange={(e) =>
                              setPreferences(
                                e.target.checked
                                  ? [...preferences, role]
                                  : preferences.filter((r) => r !== role),
                              )
                            }
                          />
                          {ROLE_NAMES[role]}
                        </label>
                      ))}
                    </div>
                    <TaskLink to="entry" primary>
                      Back to joining →
                    </TaskLink>
                  </>
                ),
              },
              {
                id: "practice",
                title: "Explore on your own",
                description: "Make music in browser-only practice",
                content: practice,
              },
              {
                id: "workshop",
                menu: mode === "host",
                title: "Workshop options",
                description: "Team formation, roles, prizes and listening",
                content: (
                  <>
                    <label>
                      Team formation
                      <select
                        value={formation}
                        onChange={(e) =>
                          setFormation(e.target.value as typeof formation)
                        }
                      >
                        <option value="self">Choose with friends</option>
                        <option value="auto">Balanced team proposal</option>
                        <option value="manual">Host arranged</option>
                      </select>
                    </label>
                    <label>
                      Role assignment
                      <select
                        value={roleMode}
                        onChange={(e) =>
                          setRoleMode(e.target.value as typeof roleMode)
                        }
                      >
                        <option value="random">Random roles</option>
                        <option value="preferences">Respect preferences</option>
                        <option value="manual">Host assigns roles</option>
                      </select>
                    </label>
                    <TaskLink to="prizes">Set fictional prizes</TaskLink>
                    <TaskLink to="listening">Listening settings</TaskLink>
                    <div className="button-row">
                      <button
                        onClick={() => {
                          localStorage.setItem(
                            "beat.classroom-preset",
                            JSON.stringify(settings),
                          );
                          setNotice("Workshop preset saved on this device.");
                        }}
                      >
                        Save preset
                      </button>
                      <button
                        onClick={() => {
                          try {
                            const value = JSON.parse(
                              localStorage.getItem("beat.classroom-preset") ||
                                "null",
                            ) as Settings | null;
                            if (!value) {
                              setNotice("Save a preset first.");
                              return;
                            }
                            setName(value.name);
                            setMinutes(value.creationMinutes);
                            setFormation(value.formation);
                            setRoleMode(value.roles);
                            setPrizes(value.prizes.map((p) => p / 100));
                            setPersonal(value.personalListening);
                            setRepeats(value.listeningRepeats);
                            setNotice("Preset loaded.");
                          } catch {
                            setNotice("Could not load this preset.");
                          }
                        }}
                      >
                        Load preset
                      </button>
                    </div>
                    <p role="status">{notice}</p>
                    <TaskLink to="entry" primary>
                      Back to setup →
                    </TaskLink>
                  </>
                ),
              },
              {
                id: "prizes",
                menu: false,
                title: "Fictional prize pool",
                content: (
                  <>
                    <p>
                      Every studio earning vote points receives its proportional
                      share of this total. Larger vote shares earn more money.
                    </p>
                    <label>
                      Total prize pool ($)
                      <input
                        type="number"
                        min="0"
                        max="3000000"
                        step=".01"
                        value={
                          Math.round(
                            prizes.reduce((sum, p) => sum + p, 0) * 100,
                          ) / 100
                        }
                        onChange={(e) => {
                          const total = Math.max(
                            0,
                            Math.min(3000000, Number(e.target.value)),
                          );
                          setPrizes([
                            Math.min(total, 1000000),
                            Math.min(Math.max(total - 1000000, 0), 1000000),
                            Math.max(total - 2000000, 0),
                          ]);
                        }}
                      />
                    </label>
                    <TaskLink to="workshop" primary>
                      Back to workshop options →
                    </TaskLink>
                  </>
                ),
              },
              {
                id: "listening",
                menu: false,
                title: "Listening settings",
                content: (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={personal}
                        onChange={(e) => setPersonal(e.target.checked)}
                      />
                      Allow personal replays with headphones
                    </label>
                    <label>
                      Classroom listening repeats
                      <select
                        value={repeats}
                        onChange={(e) =>
                          setRepeats(Number(e.target.value) as 1 | 2)
                        }
                      >
                        <option value="1">Once per release</option>
                        <option value="2">Twice per release</option>
                      </select>
                    </label>
                    <TaskLink to="workshop" primary>
                      Back to workshop options →
                    </TaskLink>
                  </>
                ),
              },
              {
                id: "connection",
                title: "Connect to a workshop server",
                description: "Host settings for live multiplayer",
                content: (
                  <>
                    <p>
                      Use the HTTPS server address provided by your workshop
                      host.
                    </p>
                    <label>
                      Server address
                      <input
                        type="url"
                        value={server}
                        onChange={(e) => setServer(e.target.value)}
                        placeholder="https://your-workshop.example"
                      />
                    </label>
                    <button
                      className="primary"
                      onClick={() => {
                        try {
                          if (server) {
                            setBackend(server);
                            setConnected(true);
                          } else {
                            localStorage.removeItem("beat.backend");
                            setConnected(false);
                          }
                          setNotice(
                            "Connection saved. Return to join the workshop.",
                          );
                          setError("");
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Save connection
                    </button>
                    {error && (
                      <p role="alert" className="error">
                        {error}
                      </p>
                    )}
                    <p role="status">{notice}</p>
                    <p className="caption">Current server: {backend()}</p>
                    <TaskLink to="entry">Back to joining</TaskLink>
                  </>
                ),
              },
              {
                id: "recovery",
                title: "Recover your place",
                description: "Use a private credential from your host",
                content: (
                  <>
                    <p>
                      Your host can restore your existing participant. Keep the
                      recovery credential private.
                    </p>
                    <label>
                      Private credential
                      <input
                        type="password"
                        value={credential}
                        onChange={(e) => setCredential(e.target.value)}
                        autoComplete="off"
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={!credential}
                      onClick={async () => {
                        try {
                          const session = await request<Session>(
                            "/api/resume",
                            { token: credential },
                          );
                          saveSession(session);
                          onSession(session);
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Reconnect
                    </button>
                    {error && (
                      <p className="error" role="alert">
                        {error}
                      </p>
                    )}
                  </>
                ),
              },
            ]}
          />
        </section>
      </div>
      <footer>Original synthesis · No microphone · No tracking</footer>
    </main>
  );
}
