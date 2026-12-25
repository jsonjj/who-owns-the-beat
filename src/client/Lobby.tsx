import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  ROLE_NAMES,
  ROLES,
  type BalancePlan,
  type Role,
  type RoomView,
  type StudioView,
} from "../shared/types";
import { backend, type Send } from "./api";
import { TaskFlow, TaskLink } from "./journey";
export function JoinCard({ view }: { view: RoomView }) {
  const target = new URL(view.joinUrl);
  if (target.origin !== new URL(backend()).origin) {
    const parts = target.hash.slice(1).split("?");
    const params = new URLSearchParams(parts[1]);
    params.set("backend", backend());
    target.hash = `${parts[0]}?${params}`;
  }
  const shareUrl = target.href;
  const localOnly = [target, new URL(backend())].some((url) =>
    ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(url.hostname),
  );
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState("");
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(shareUrl, {
      width: 256,
      margin: 2,
      color: { dark: "#17141d", light: "#f4f0f8" },
    }).then((value) => {
      if (active) setQr(value);
    });
    return () => {
      active = false;
    };
  }, [shareUrl]);
  return (
    <section className="panel join-card">
      <div>
        <span className="eyebrow">Join the room</span>
        <strong className="room-code">{view.code}</strong>
        {localOnly &&
          (view.me.kind === "host" || view.me.kind === "cohost") && (
            <p className="local-warning">
              This link and QR code work only on this device. For phones, open
              the workshop through a shared network address and test the invite
              before class.
            </p>
          )}
        <a href={shareUrl}>{shareUrl}</a>
        <div className="button-row">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareUrl);
                setCopied("Link copied");
              } catch {
                setCopied("Select and copy the link above.");
              }
            }}
          >
            Copy join link
          </button>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(view.code);
                setCopied("Code copied");
              } catch {
                setCopied("Select and copy the code above.");
              }
            }}
          >
            Copy code
          </button>
        </div>
        <p role="status">{copied}</p>
      </div>
      {qr && (
        <img
          width="180"
          height="180"
          src={qr}
          alt={`QR code to join room ${view.code}`}
        />
      )}
    </section>
  );
}
export default function Lobby({
  view,
  send,
  host,
  projector,
}: {
  view: RoomView;
  send: Send;
  host: boolean;
  projector: boolean;
}) {
  const [name, setName] = useState(`Studio ${view.studios.length + 1}`);
  const [plan, setPlan] = useState<BalancePlan | null>(null);
  const [invite, setInvite] = useState("");
  const [moveId, setMoveId] = useState("");
  const [moveStudio, setMoveStudio] = useState("");
  const [mergeFrom, setMergeFrom] = useState("");
  const [mergeTo, setMergeTo] = useState("");
  const [roleMap, setRoleMap] = useState<Record<string, Role[]>>({});
  const me = view.players.find((player) => player.id === view.me.playerId);
  const count = view.players.filter((player) => !player.spectator).length;
  const canCreate =
    host ||
    (!projector &&
      view.me.kind === "player" &&
      view.settings.formation === "self");
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const ack = await send("studio.create", { name });
    if (ack.ok) {
      setName("");
      setChoosing(false);
    }
    return ack.ok;
  };
  const own = view.studios.find((s) => s.id === me?.studioId);
  const [choosing, setChoosing] = useState(!own);
  useEffect(() => {
    if (own) setChoosing(false);
  }, [own?.id]);
  const [renameId, setRenameId] = useState("");
  const [rename, setRename] = useState("");
  const [notice, setNotice] = useState("");
  const available = view.studios.filter((s) => s.members.length < 6);
  const recommended = [...available].sort(
    (a, b) => b.members.length - a.members.length,
  )[0];
  const card = (studio: StudioView) => (
    <article
      key={studio.id}
      className={`panel studio-card ${studio.id === me?.studioId ? "mine" : ""}`}
    >
      <h2>{studio.name}</h2>
      <span
        className={`tag ${studio.members.length >= 4 ? "good" : "invalid"}`}
      >
        {studio.members.length}/6 ·{" "}
        {studio.members.length >= 4 ? "Ready size" : "Needs members"}
      </span>
      <div className="member-list">
        {studio.members.map((id) => {
          const person = view.players.find((p) => p.id === id);
          return (
            <span key={id}>
              {projector ? "Participant" : person?.alias || "Participant"}
              <small>
                {person?.connected ? "Online" : "Disconnected"}
                {person?.ready ? " · Ready ✓" : ""}
              </small>
            </span>
          );
        })}
      </div>
      {!host &&
        !projector &&
        me &&
        !me.spectator &&
        view.settings.formation === "self" && (
          <button
            className={own?.id === studio.id ? "selected" : "primary"}
            disabled={own?.id === studio.id || studio.members.length >= 6}
            onClick={async () => {
              const ack = await send("studio.join", { studioId: studio.id });
              if (ack.ok) setChoosing(false);
            }}
          >
            {own?.id === studio.id
              ? "Your studio ✓"
              : studio.members.length >= 6
                ? "Studio full"
                : "Join this studio"}
          </button>
        )}
      {host && (
        <button
          onClick={() => {
            setRenameId(studio.id);
            setRename(studio.name);
          }}
        >
          Select for renaming
        </button>
      )}
      {host && !studio.members.length && (
        <button
          onClick={() => void send("studio.remove", { studioId: studio.id })}
        >
          Remove empty studio
        </button>
      )}
    </article>
  );
  const createForm = (
    <form
      className="panel"
      onSubmit={async (e) => {
        await create(e);
      }}
    >
      <label>
        New studio name
        <input
          required
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button className="primary" type="submit">
        Create studio
      </button>
    </form>
  );
  const lineup = (
    <>
      <div className="button-row">
        <button
          className="primary"
          onClick={async () => {
            const ack = await send("balance.preview");
            if (ack.ok) setPlan(ack.data as BalancePlan);
          }}
        >
          Make Teams Fair · preview
        </button>
        <button onClick={() => void send("balance.undo")}>
          Undo team balance
        </button>
      </div>
      {plan && (
        <section className="panel">
          <h3>
            {plan.feasible
              ? "Review the proposed teams"
              : "No valid competing lineup"}
          </h3>
          <p>
            {plan.reason ||
              "Existing groups are kept together wherever possible."}
          </p>
          <div className="lineup-comparison">
            {plan.teams.map((team) => (
              <article key={team.id}>
                <h3>{team.name}</h3>
                <p>
                  <strong>Before:</strong>{" "}
                  {view.studios
                    .find((s) => s.id === team.id)
                    ?.members.map(
                      (id) => view.players.find((p) => p.id === id)?.alias,
                    )
                    .join(", ") || "New studio"}
                </p>
                <p>
                  <strong>After:</strong>{" "}
                  {team.members.map((id) => (
                    <span
                      key={id}
                      className={
                        plan.moves.some((m) => m.playerId === id)
                          ? "moved-person"
                          : ""
                      }
                    >
                      {view.players.find((p) => p.id === id)?.alias}
                      {plan.moves.some((m) => m.playerId === id)
                        ? " (moved)"
                        : ""}{" "}
                      ·{" "}
                    </span>
                  ))}
                </p>
              </article>
            ))}
          </div>
          <details>
            <summary>Why people move</summary>
            {plan.moves.map((move) => (
              <p key={move.playerId}>
                {view.players.find((p) => p.id === move.playerId)?.alias}:{" "}
                {move.reason}
              </p>
            ))}
          </details>
          <div className="button-row">
            <button
              className="primary"
              disabled={!plan.feasible}
              onClick={async () => {
                const ack = await send("balance.apply", { plan });
                if (ack.ok) setPlan(null);
              }}
            >
              Accept lineup
            </button>
            <button onClick={() => setPlan(null)}>Cancel preview</button>
          </div>
        </section>
      )}
      {view.players.some((p) => !p.spectator && !p.studioId) && (
        <p className="notice">
          Unassigned:{" "}
          {view.players
            .filter((p) => !p.spectator && !p.studioId)
            .map((p) => p.alias)
            .join(", ")}
        </p>
      )}
      <div className="studio-grid">{view.studios.map(card)}</div>
      {renameId && (
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            const ack = await send("studio.rename", {
              studioId: renameId,
              name: rename,
            });
            if (ack.ok) setRenameId("");
          }}
        >
          <label>
            Studio name
            <input
              value={rename}
              maxLength={40}
              required
              onChange={(e) => setRename(e.target.value)}
            />
          </label>
          <button className="primary">Save studio name</button>
        </form>
      )}
      <TaskLink to="create">Create a studio</TaskLink>
    </>
  );
  if (projector)
    return (
      <>
        <div className="section-intro">
          <h1>Join the studio.</h1>
          <p>
            {count} participants · {view.studios.length} studios
          </p>
        </div>
        <JoinCard view={view} />
        <div className="studio-grid">{view.studios.map(card)}</div>
      </>
    );
  if (host)
    return (
      <TaskFlow
        label="Set up the room"
        menuText="Room tools"
        homeLabel="Invite players"
        screens={[
          {
            id: "invite",
            title: "Bring everyone together",
            content: (
              <>
                <JoinCard view={view} />
                <p>
                  {count} participants · {view.studios.length} studios
                </p>
                <TaskLink to="teams" primary>
                  Review and balance studios →
                </TaskLink>
              </>
            ),
          },
          {
            id: "teams",
            title: "Review the studio lineup",
            description: "Balance teams and rename studios",
            content: lineup,
          },
          {
            id: "create",
            title: "Create a studio",
            menu: false,
            content: createForm,
          },
          {
            id: "people",
            title: "Arrange people and roles",
            description: "Move, merge, spectate or assign responsibilities",
            content: (
              <section className="panel">
                {" "}
                <div className="form-pair">
                  <label>
                    Participant
                    <select
                      value={moveId}
                      onChange={(event) => setMoveId(event.target.value)}
                    >
                      <option value="">Choose participant</option>
                      {view.players
                        .filter((player) => !player.spectator)
                        .map((player) => (
                          <option key={player.id} value={player.id}>
                            {player.alias}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Destination studio
                    <select
                      value={moveStudio}
                      onChange={(event) => setMoveStudio(event.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {view.studios.map((studio) => (
                        <option key={studio.id} value={studio.id}>
                          {studio.name} ({studio.members.length}/6)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="button-row">
                  <button
                    disabled={!moveId}
                    onClick={() =>
                      void send("player.move", {
                        playerId: moveId,
                        studioId: moveStudio || null,
                      })
                    }
                  >
                    Move participant
                  </button>
                  <button
                    disabled={!moveId}
                    onClick={() =>
                      void send("player.spectate", {
                        playerId: moveId,
                        spectator: true,
                      })
                    }
                  >
                    Move participant to spectator
                  </button>
                </div>
                <label>
                  Return a spectator to the lobby
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      if (event.target.value)
                        void send("player.spectate", {
                          playerId: event.target.value,
                          spectator: false,
                        });
                      event.target.value = "";
                    }}
                  >
                    <option value="">Choose spectator</option>
                    {view.players
                      .filter((player) => player.spectator)
                      .map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.alias}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="form-pair">
                  <label>
                    Merge from
                    <select
                      value={mergeFrom}
                      onChange={(event) => setMergeFrom(event.target.value)}
                    >
                      <option value="">Choose studio</option>
                      {view.studios.map((studio) => (
                        <option key={studio.id} value={studio.id}>
                          {studio.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Merge into
                    <select
                      value={mergeTo}
                      onChange={(event) => setMergeTo(event.target.value)}
                    >
                      <option value="">Choose studio</option>
                      {view.studios
                        .filter((studio) => studio.id !== mergeFrom)
                        .map((studio) => (
                          <option key={studio.id} value={studio.id}>
                            {studio.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <button
                  disabled={!mergeFrom || !mergeTo}
                  onClick={() =>
                    void send("studio.merge", {
                      fromId: mergeFrom,
                      toId: mergeTo,
                    })
                  }
                >
                  Merge studios (maximum 6)
                </button>
                {view.settings.roles === "manual" && (
                  <>
                    <h3>Manual responsibility coverage</h3>
                    <p>
                      Assign each responsibility once per studio. Keep
                      publishing separate from creative roles. Four/five-person
                      studios combine Producer + Harmony, and Remixer at four.
                    </p>
                    {view.players
                      .filter((player) => !player.spectator && player.studioId)
                      .map((player) => (
                        <fieldset key={player.id}>
                          <legend>{player.alias}</legend>
                          <div className="checks">
                            {ROLES.map((role) => (
                              <label key={role}>
                                <input
                                  type="checkbox"
                                  checked={(
                                    roleMap[player.id] ?? player.roles
                                  ).includes(role)}
                                  onChange={(event) => {
                                    const current =
                                      roleMap[player.id] ?? player.roles;
                                    setRoleMap({
                                      ...roleMap,
                                      [player.id]: event.target.checked
                                        ? [...current, role]
                                        : current.filter(
                                            (value) => value !== role,
                                          ),
                                    });
                                  }}
                                />
                                {ROLE_NAMES[role]}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    <button
                      onClick={() =>
                        void send("roles.assign", {
                          assignments: Object.fromEntries(
                            view.players
                              .filter(
                                (player) =>
                                  !player.spectator && player.studioId,
                              )
                              .map((player) => [
                                player.id,
                                roleMap[player.id] ?? player.roles,
                              ]),
                          ),
                        })
                      }
                    >
                      Validate and save assignments
                    </button>
                  </>
                )}
              </section>
            ),
          },
          {
            id: "displays",
            title: "Open a projector or co-host",
            description: "Private access for your display and facilitator",
            content: (
              <section className="panel">
                <div className="button-row">
                  {view.me.kind === "host" &&
                    (["projector", "cohost"] as const).map((kind) => (
                      <button
                        key={kind}
                        onClick={async () => {
                          const ack = await send("invite.create", { kind });
                          if (ack.ok) {
                            const value = (ack.data as { invite: string })
                              .invite;
                            const url = new URL(location.href);
                            url.hash = `/${kind === "projector" ? "projector" : "invite"}?invite=${encodeURIComponent(value)}`;
                            setInvite(url.href);
                            setNotice(
                              kind === "projector"
                                ? "Projector link ready"
                                : "Co-host invitation ready",
                            );
                          }
                        }}
                      >
                        {kind === "projector"
                          ? "Create projector link"
                          : "Create co-host invitation"}
                      </button>
                    ))}
                </div>
                {invite && (
                  <div className="notice">
                    <p>{notice}</p>
                    <a
                      className="button-link"
                      target="_blank"
                      rel="noreferrer"
                      href={invite}
                    >
                      Open invited window →
                    </a>
                    <button
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(invite)
                          .then(() => setNotice("Private access link copied"))
                          .catch(() =>
                            setNotice(
                              "Open the invited window and copy its address privately.",
                            ),
                          )
                      }
                    >
                      Copy private invitation
                    </button>
                  </div>
                )}
              </section>
            ),
          },
        ]}
      />
    );
  return (
    <TaskFlow
      key={own?.id ?? "choose-studio"}
      label="Join a studio"
      initial="studio"
      screens={[
        {
          id: "studio",
          title: own && !choosing ? "Your studio is set" : "Find your people",
          content:
            own && !choosing ? (
              <>
                <div className="panel lobby-ready">
                  <p>
                    {me?.ready ? (
                      "You’re ready. Wait here for the host to assign roles. Tap again to undo."
                    ) : (
                      <>
                        You’re in <strong>{own.name}</strong>. Tap ready to let
                        the host know. Audio is optional.
                      </>
                    )}
                  </p>
                  <button
                    data-guide={!me?.ready}
                    className={me?.ready ? "selected" : "primary"}
                    onClick={() =>
                      void send("player.ready", { ready: !me?.ready })
                    }
                  >
                    {me?.ready ? "Ready ✓ · keep exploring" : "I’m ready"}
                  </button>
                  {view.settings.formation === "self" && (
                    <button onClick={() => setChoosing(true)}>
                      Change studio
                    </button>
                  )}
                </div>
                {card(own)}
              </>
            ) : (
              <>
                {view.settings.formation === "self" && !me?.spectator && (
                  <p className="join-tip">
                    A studio is your team of 4–6.{" "}
                    {available.length
                      ? "Join your classmates below."
                      : "Create a studio for your group or wait for a teammate to start one."}
                  </p>
                )}
                {recommended && view.settings.formation === "self" && (
                  <div className="recommended-studio">
                    <span className="eyebrow">A studio with space</span>
                    {card(recommended)}
                  </div>
                )}
                <div className="studio-grid">
                  {view.studios
                    .filter((s) => s.id !== recommended?.id)
                    .map(card)}
                </div>
                {canCreate &&
                  (!available.length ? (
                    createForm
                  ) : (
                    <TaskLink to="create">Create a different studio</TaskLink>
                  ))}
                {view.settings.formation !== "self" && (
                  <p>
                    The host is arranging your studio. You’ll see your team
                    here.
                  </p>
                )}
              </>
            ),
        },
        ...(canCreate
          ? [
              {
                id: "create",
                title: "Create your studio",
                description: "Start a group with a suggested name",
                content: createForm,
              },
            ]
          : []),
        {
          id: "help",
          title: "Get help joining",
          description: "Ask the host for assistance",
          content: (
            <div className="panel">
              <p>Need help finding a studio or participating accessibly?</p>
              <button
                className="primary"
                onClick={async () => {
                  const ack = await send("help.request");
                  setNotice(
                    ack.ok
                      ? "The host has your help request."
                      : ack.error || "Could not send request",
                  );
                }}
              >
                Request host help
              </button>
              <p role="status">{notice}</p>
            </div>
          ),
        },
        {
          id: "invite",
          title: "Invite someone",
          description: "Share the room code or QR",
          content: <JoinCard view={view} />,
        },
      ]}
    />
  );
}
