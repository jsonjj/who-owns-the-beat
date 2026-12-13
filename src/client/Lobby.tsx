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
export function JoinCard({ view }: { view: RoomView }) {
  const target = new URL(view.joinUrl);
  if (target.origin !== new URL(backend()).origin) {
    const parts = target.hash.slice(1).split("?");
    const params = new URLSearchParams(parts[1]);
    params.set("backend", backend());
    target.hash = `${parts[0]}?${params}`;
  }
  const shareUrl = target.href;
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
  const [name, setName] = useState("");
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
    if (ack.ok) setName("");
  };
  const manage = (studio: StudioView) => (
    <>
      <div className="button-row">
        <button
          onClick={() => {
            const value = prompt("Studio name", studio.name);
            if (value)
              void send("studio.rename", { studioId: studio.id, name: value });
          }}
        >
          Rename
        </button>
        {!studio.members.length && (
          <button
            onClick={() => void send("studio.remove", { studioId: studio.id })}
          >
            Remove empty studio
          </button>
        )}
      </div>
    </>
  );
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">The session starts here</span>
        <h1>
          Find your people.
          <br />
          Build your studio.
        </h1>
        <p>
          {count} participants · {view.studios.length} studios · every competing
          studio needs 4–6 people
        </p>
      </div>
      {host || projector ? (
        <JoinCard view={view} />
      ) : (
        <details className="workspace-extra">
          <summary>Invite someone to this room</summary>
          <JoinCard view={view} />
        </details>
      )}
      {canCreate && (
        <details
          className="studio-create"
          open={
            host || !view.studios.some((studio) => studio.members.length < 6)
          }
        >
          <summary>Create a new studio</summary>
          <form className="inline-form panel" onSubmit={create}>
            <label>
              New studio name
              <input
                required
                minLength={1}
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name your sound"
              />
            </label>
            <button type="submit" className="primary">
              Create studio
            </button>
          </form>
        </details>
      )}
      <div className="studio-grid">
        {view.studios.map((studio, index) => (
          <article
            key={studio.id}
            className={`studio-card ${me?.studioId === studio.id ? "mine" : ""}`}
          >
            <span className="eyebrow">
              Studio {String(index + 1).padStart(2, "0")}
            </span>
            <div className="panel-title">
              <h2>{studio.name}</h2>
              <span
                className={`tag ${studio.members.length >= 4 && studio.members.length <= 6 ? "good" : "invalid"}`}
              >
                {studio.members.length}/6 ·{" "}
                {studio.members.length >= 4 ? "Ready size" : "Needs members"}
              </span>
            </div>
            <div className="member-list">
              {studio.members.map((id) => {
                const player = view.players.find((person) => person.id === id);
                return (
                  <span key={id}>
                    {projector ? "Participant" : player?.alias || "Participant"}{" "}
                    {player?.ready ? "✓ Ready" : ""}
                    <small>
                      {player?.connected ? "Online" : "Disconnected"}
                      {player?.roles.length
                        ? ` · ${player.roles.map((role) => ROLE_NAMES[role]).join(" + ")}`
                        : ""}
                    </small>
                  </span>
                );
              })}
            </div>
            {!projector &&
              !host &&
              me &&
              !me.spectator &&
              view.settings.formation === "self" && (
                <button
                  className={me.studioId === studio.id ? "selected" : "primary"}
                  disabled={
                    me.studioId === studio.id || studio.members.length >= 6
                  }
                  onClick={() =>
                    void send("studio.join", { studioId: studio.id })
                  }
                >
                  {me.studioId === studio.id
                    ? "Your studio ✓"
                    : studio.members.length >= 6
                      ? "Studio full"
                      : "Join this studio"}
                </button>
              )}
            {host && manage(studio)}
          </article>
        ))}
      </div>
      {view.players.some((player) => !player.studioId && !player.spectator) && (
        <section className="panel">
          <h2>Still looking for a studio</h2>
          <p>
            {view.players
              .filter((player) => !player.studioId && !player.spectator)
              .map((player) => (projector ? "Participant" : player.alias))
              .join(" · ")}
          </p>
        </section>
      )}
      {host && (
        <section className="panel">
          <span className="eyebrow">Host controls</span>
          <h2>A good lineup makes room for everyone.</h2>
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
            <button onClick={() => void send("mode.unranked")}>
              Use unranked workshop mode
            </button>
          </div>
          {plan && (
            <div className="notice">
              <h3>
                {plan.feasible
                  ? "Proposed lineup"
                  : "No valid competitive lineup"}
              </h3>
              <p>
                {plan.reason ||
                  "Review this proposal before applying. Existing friends are kept together wherever possible."}
              </p>
              {plan.teams.map((team) => (
                <p key={team.id}>
                  <strong>{team.name}</strong>:{" "}
                  {team.members
                    .map(
                      (id) =>
                        view.players.find((player) => player.id === id)?.alias,
                    )
                    .join(", ")}
                </p>
              ))}
              {plan.moves.map((move) => (
                <p key={move.playerId}>
                  {
                    view.players.find((player) => player.id === move.playerId)
                      ?.alias
                  }
                  :{" "}
                  {view.studios.find((studio) => studio.id === move.from)
                    ?.name || "Unassigned"}{" "}
                  → {plan.teams.find((team) => team.id === move.to)?.name} ·{" "}
                  {move.reason}
                </p>
              ))}
              <div className="button-row">
                <button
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
            </div>
          )}
          <details>
            <summary>Move, merge & assign roles</summary>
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
                void send("studio.merge", { fromId: mergeFrom, toId: mergeTo })
              }
            >
              Merge studios (maximum 6)
            </button>
            {view.settings.roles === "manual" && (
              <>
                <h3>Manual responsibility coverage</h3>
                <p>
                  Assign each responsibility once per studio. Keep publishing
                  separate from creative roles. Four/five-person studios combine
                  Producer + Harmony, and Remixer at four.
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
                                    : current.filter((value) => value !== role),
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
                            (player) => !player.spectator && player.studioId,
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
          </details>
          <div className="button-row">
            {view.me.kind === "host" &&
              (["projector", "cohost"] as const).map((kind) => (
                <button
                  key={kind}
                  onClick={async () => {
                    const ack = await send("invite.create", { kind });
                    if (ack.ok) {
                      const value = (ack.data as { invite: string }).invite;
                      const url = new URL(location.href);
                      url.hash = `/${kind === "projector" ? "projector" : "invite"}?invite=${encodeURIComponent(value)}`;
                      setInvite(url.href);
                    }
                  }}
                >
                  Create{" "}
                  {kind === "projector" ? "projector link" : "co-host invite"}
                </button>
              ))}
          </div>
          {invite && (
            <p className="notice">
              Single-purpose access link:{" "}
              <a target="_blank" rel="noreferrer" href={invite}>
                {invite}
              </a>
              <br />
              Share only with the intended{" "}
              {invite.includes("projector") ? "display" : "co-host"}.
            </p>
          )}
          <p className="caption">
            One studio runs unranked. Two studios use host/co-host judging or
            unranked mode. Seven participants cannot form two valid teams;
            invite another person or opt into spectators/practice.
          </p>
        </section>
      )}
      {me && !me.spectator && (
        <section className="panel">
          <h2>Your first step</h2>
          <p>
            {me.studioId
              ? "Your studio is set. Test audio if you will listen, then mark yourself ready."
              : "Choose a studio above. You can switch until the host locks the lobby."}
          </p>
          <button
            className={me.ready ? "selected" : "primary"}
            disabled={!me.studioId}
            onClick={() => void send("player.ready", { ready: !me.ready })}
          >
            {me.ready ? "Ready ✓ · keep exploring" : "I’m ready"}
          </button>
          <button
            onClick={() =>
              void send("feedback.send", {
                text: "I need help joining a studio or setting up accessible participation.",
              })
            }
          >
            Request host help
          </button>
        </section>
      )}
    </>
  );
}
