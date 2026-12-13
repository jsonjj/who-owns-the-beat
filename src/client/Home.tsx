import { useState } from "react";
import {
  ROLES,
  ROLE_NAMES,
  type Role,
  type Session,
  type Settings,
} from "../shared/types";
import { backend, getSession, request, saveSession, setBackend } from "./api";
export default function Home({
  route,
  onSession,
  onPractice,
}: {
  route: string;
  onSession: (session: Session) => void;
  onPractice: () => void;
}) {
  const params = new URLSearchParams(route.split("?")[1]);
  const invitedBackend = params.get("backend");
  const staticUnconnected =
    import.meta.env.BASE_URL === "/who-owns-the-beat/" &&
    !localStorage.getItem("beat.backend") &&
    !invitedBackend;
  const [mode, setMode] = useState(route.startsWith("/host") ? "host" : "join");
  const [code, setCode] = useState(params.get("code") || "");
  const [alias, setAlias] = useState("");
  const [spectator, setSpectator] = useState(false);
  const [preferences, setPreferences] = useState<Role[]>([]);
  const [secret, setSecret] = useState("");
  const [name, setName] = useState("Who Owns the Beat?");
  const [minutes, setMinutes] = useState<Settings["creationMinutes"]>(8);
  const [formation, setFormation] = useState<Settings["formation"]>("self");
  const [roleMode, setRoleMode] = useState<Settings["roles"]>("random");
  const [prizes, setPrizes] = useState([1500, 1000, 500]);
  const [personal, setPersonal] = useState(false);
  const [repeats, setRepeats] = useState<1 | 2>(1);
  const [server, setServer] = useState(
    localStorage.getItem("beat.backend") || "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preset, setPreset] = useState("");
  const resume = getSession();
  const settings: Settings = {
    name,
    creationMinutes: minutes,
    formation,
    roles: roleMode,
    prizes: prizes.map((prize) => Math.round(prize * 100)),
    personalListening: personal,
    listeningRepeats: repeats,
    maxPlayers: 90,
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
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
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="landing">
      {staticUnconnected && (
        <div className="static-banner">
          STATIC FRONTEND · Solo practice works here. Connect a compatible HTTPS
          backend below to create or join live rooms.
        </div>
      )}
      <header className="site-header">
        <a href="#/" className="wordmark" aria-label="Who Owns the Beat home">
          <span className="brand-symbol">w●b</span>WHO OWNS THE BEAT?
        </a>
        <span className="tag">A collective music experiment</span>
      </header>
      <div className="hero-layout">
        <section className="hero-copy">
          <span className="eyebrow">Create a track. Question the rules.</span>
          <h1>
            WHO
            <br />
            OWNS
            <br />
            THE <span>BEAT?</span>
          </h1>
          <p>
            Find your studio. Make something original.
            <br />
            Decide what creativity is worth.
          </p>
          <div className="hero-facts">
            <span>4–6 people per studio</span>
            <span>No musical experience needed</span>
            <span>No account required</span>
          </div>
          <div className="record-art" aria-hidden="true">
            <div className="record-label">
              <span>CREATION</span>
              <strong>≋</strong>
              <span>COLLABORATION</span>
            </div>
            <div className="record-sticker">
              100 BPM
              <br />C MINOR
            </div>
          </div>
        </section>
        <section className="entry-panel">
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
          <form onSubmit={submit}>
            <span className="eyebrow">
              {mode === "join"
                ? "Your studio is waiting"
                : "Bring the room together"}
            </span>
            <h2>
              {mode === "join"
                ? "Let’s make some music."
                : "Set up your session."}
            </h2>
            {mode === "join" ? (
              <>
                {invitedBackend && (
                  <p className="notice">
                    This invitation connects to{" "}
                    <strong>{invitedBackend}</strong>. Press Enter the room to
                    connect and join. Existing recovery credentials are not sent
                    to this server.
                  </p>
                )}
                <label>
                  Room code
                  <input
                    className="code-input"
                    required
                    maxLength={6}
                    minLength={6}
                    autoComplete="off"
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.toUpperCase())
                    }
                    placeholder="ABC234"
                  />
                </label>
                <label>
                  Your alias
                  <input
                    required
                    minLength={1}
                    maxLength={32}
                    value={alias}
                    onChange={(event) => setAlias(event.target.value)}
                    placeholder="Choose a name for this session"
                    autoComplete="nickname"
                  />
                </label>
                <details>
                  <summary>Role preferences & accessible participation</summary>
                  <p className="caption">
                    Choose any roles you prefer. Publishing involves branding
                    and release planning; audio is optional throughout.
                  </p>
                  <div className="checks">
                    {ROLES.map((role) => (
                      <label key={role}>
                        <input
                          type="checkbox"
                          checked={preferences.includes(role)}
                          onChange={(event) =>
                            setPreferences(
                              event.target.checked
                                ? [...preferences, role]
                                : preferences.filter((item) => item !== role),
                            )
                          }
                        />
                        {ROLE_NAMES[role]}
                      </label>
                    ))}
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={spectator}
                      onChange={(event) => setSpectator(event.target.checked)}
                    />
                    Join as a read-only spectator
                  </label>
                </details>
              </>
            ) : (
              <>
                <label>
                  Host setup secret
                  <input
                    type="password"
                    required
                    value={secret}
                    onChange={(event) => setSecret(event.target.value)}
                    autoComplete="off"
                  />
                </label>
                <p className="caption">
                  Find the setup secret in your server terminal. It is never
                  shared with players or included in the room link.
                </p>
                <label>
                  Workshop name
                  <input
                    required
                    maxLength={80}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label>
                  Creation time
                  <select
                    value={minutes}
                    onChange={(event) =>
                      setMinutes(
                        Number(
                          event.target.value,
                        ) as Settings["creationMinutes"],
                      )
                    }
                  >
                    <option value="4">4 min · quick rehearsal</option>
                    <option value="6">6 minutes</option>
                    <option value="8">8 minutes · recommended</option>
                    <option value="10">10 minutes</option>
                  </select>
                </label>
                <details>
                  <summary>Workshop options</summary>
                  <div className="form-pair">
                    <label>
                      Team formation
                      <select
                        value={formation}
                        onChange={(event) =>
                          setFormation(
                            event.target.value as Settings["formation"],
                          )
                        }
                      >
                        <option value="self">Self-selected</option>
                        <option value="auto">Auto-balanced proposal</option>
                        <option value="manual">Host arranged</option>
                      </select>
                    </label>
                    <label>
                      Role assignment
                      <select
                        value={roleMode}
                        onChange={(event) =>
                          setRoleMode(event.target.value as Settings["roles"])
                        }
                      >
                        <option value="random">Seeded random</option>
                        <option value="preferences">Respect preferences</option>
                        <option value="manual">Manual assignment</option>
                      </select>
                    </label>
                  </div>

                  <p className="caption">
                    Fictional dollars only. Every transition remains manual.
                  </p>
                  {prizes.map((prize, index) => (
                    <label key={index}>
                      Rank {index + 1} award ($)
                      <input
                        type="number"
                        min="0"
                        max="1000000"
                        step=".01"
                        value={prize}
                        onChange={(event) =>
                          setPrizes(
                            prizes.map((value, i) =>
                              i === index ? Number(event.target.value) : value,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={personal}
                      onChange={(event) => setPersonal(event.target.checked)}
                    />
                    Permit personal listening replays
                  </label>
                  <label>
                    Classroom listening repeats
                    <select
                      value={repeats}
                      onChange={(event) =>
                        setRepeats(Number(event.target.value) as 1 | 2)
                      }
                    >
                      <option value="1">Once per release</option>
                      <option value="2">Twice per release</option>
                    </select>
                  </label>
                  <div className="button-row">
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem(
                          "beat.classroom-preset",
                          JSON.stringify(settings),
                        );
                        setPreset("Preset saved on this device.");
                      }}
                    >
                      Save preset
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const value = JSON.parse(
                            localStorage.getItem("beat.classroom-preset") ||
                              "null",
                          ) as Settings | null;
                          if (value) {
                            setName(value.name);
                            setMinutes(value.creationMinutes);
                            setFormation(value.formation);
                            setRoleMode(value.roles);
                            setPrizes(value.prizes.map((prize) => prize / 100));
                            setPersonal(value.personalListening);
                            setRepeats(value.listeningRepeats);
                            setPreset("Preset loaded.");
                          } else setPreset("Save a preset first.");
                        } catch {
                          setPreset("The saved preset could not be loaded.");
                        }
                      }}
                    >
                      Load preset
                    </button>
                  </div>
                  <p role="status">{preset}</p>
                </details>
              </>
            )}
            <p className="fiction">
              A fictional music-industry simulation. No real money, rights or
              contracts change hands. Some unequal rules are revealed in stages.
              You can participate without audio or spectate.
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              className="primary full"
              disabled={busy || staticUnconnected}
            >
              {busy
                ? "Connecting…"
                : staticUnconnected
                  ? "Configure a live backend below"
                  : mode === "join"
                    ? "Enter the room →"
                    : "Create workshop →"}
            </button>
          </form>
          {resume && (
            <button
              className="full resume"
              onClick={async () => {
                try {
                  const session = await request<Session>("/api/resume", {
                    token: resume.token,
                  });
                  onSession(session);
                } catch (error) {
                  setError((error as Error).message);
                }
              }}
            >
              Resume saved room {resume.code}
            </button>
          )}
          <div className="practice-entry">
            <span>Want to explore first?</span>
            <button onClick={onPractice}>Try solo practice ↗</button>
            <p className="caption">
              Browser-only practice. No room or live participants.
            </p>
          </div>
          <details className="backend-config">
            <summary>Connect to a live backend</summary>
            <label>
              Backend origin
              <input
                type="url"
                placeholder="https://your-music-server.example"
                value={server}
                onChange={(event) => setServer(event.target.value)}
              />
            </label>
            <button
              onClick={() => {
                try {
                  if (!server) {
                    localStorage.removeItem("beat.backend");
                    setError("Using this website’s server.");
                  } else {
                    setBackend(server);
                    setError("Backend saved. Join or create a room.");
                  }
                } catch (error) {
                  setError((error as Error).message);
                }
              }}
            >
              Save connection
            </button>
            <p className="caption">
              Current: {backend()}. A static GitHub Pages site needs a
              compatible live HTTPS backend for multiplayer.
            </p>
          </details>
        </section>
      </div>
      <footer>
        Made together. Heard differently.
        <span>Original synthesis · No microphone · No tracking</span>
      </footer>
    </main>
  );
}
