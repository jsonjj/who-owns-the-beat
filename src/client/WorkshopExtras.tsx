import { useState } from "react";
import {
  ROLE_NAMES,
  ROLES,
  type RoomView,
  type StudioView,
} from "../shared/types";
import { backend } from "./api";
import { joinInvitation } from "./invite";
import { dollars } from "./redesign";

const checks = [
  ["invite", "I scanned the join QR or opened the link on another device."],
  ["sound", "I heard the test sound on the intended classroom speakers."],
  ["display", "My presentation display is ready (or I don't need one)."],
  ["group", "I have a plan for studios of 4–6 and accessible participation."],
] as const;

export function Preflight({
  view,
  audio,
  testAudio,
  stopAudio,
}: {
  view: RoomView;
  audio: boolean;
  testAudio?: () => void;
  stopAudio?: () => void;
}) {
  const key = "beat.preflight:" + view.id;
  const [done, setDone] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(saved)
        ? saved.filter(
            (value) =>
              typeof value === "string" && checks.some(([id]) => id === value),
          )
        : [];
    } catch {
      return [];
    }
  });
  const { shareUrl, localOnly } = joinInvitation(
    view.joinUrl,
    backend(),
    location.origin,
  );
  const toggle = (id: string, checked: boolean) => {
    const next = checked
      ? [...new Set([...done, id])]
      : done.filter((item) => item !== id);
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* optional local checklist */
    }
  };
  const players = view.players.filter((p) => !p.spectator);
  const connected = players.filter((p) => p.connected).length;
  return (
    <section className="panel preflight-card">
      <p>
        Check these before students arrive. The checklist is optional and saved
        in this browser for this room.
      </p>
      <div className="preflight-progress">
        <strong>
          {done.length} of {checks.length} checked
        </strong>
        <progress
          aria-label="Rehearsal checklist completion"
          max={checks.length}
          value={done.length}
        />
      </div>
      <div className="preflight-live">
        <div>
          <strong>Invitation</strong>
          <span className={localOnly ? "preflight-warn" : ""}>
            {localOnly
              ? "Local only — use a shared network address"
              : "Shareable address — test on a second device"}
          </span>
          <a href={shareUrl} target="_blank" rel="noreferrer">
            Open join link ↗
          </a>
        </div>
        <div>
          <strong>Connections</strong>
          <span>
            {connected} of {players.length} participants connected
          </span>
        </div>
        <div>
          <strong>Audio</strong>
          <span>
            {audio
              ? "Audio enabled on this host"
              : "Audio not enabled on this host"}
          </span>
          <div className="button-row">
            <button onClick={testAudio} disabled={!testAudio}>
              ▶ Test sound
            </button>
            <button onClick={stopAudio} disabled={!stopAudio}>
              ■ Stop test
            </button>
          </div>
        </div>
      </div>
      <div className="preflight-checks">
        {checks.map(([id, label]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={done.includes(id)}
              onChange={(e) => toggle(id, e.target.checked)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {done.length === checks.length && (
        <p className="preflight-complete" role="status">
          Checklist complete ✓{" "}
          {localOnly
            ? "The invitation still needs a shared network address for other devices."
            : "Ready for your classroom rehearsal."}
        </p>
      )}
      <p className="caption">
        Manual checks are not automatic network or speaker verification.
      </p>
    </section>
  );
}

export function OwnershipDiagram({
  studio,
  prize,
}: {
  studio: StudioView;
  prize: number;
}) {
  const contributions = studio.history || [];
  const recorded = new Set(
    contributions
      .filter((entry) => entry.playerId !== "system")
      .map((entry) => entry.role),
  );
  return (
    <section
      className="ownership-diagram"
      aria-label="Creation and ownership under the original rules"
    >
      <div className="ownership-node">
        <span>Creative work</span>
        <div className="ownership-roles">
          {ROLES.map((role) => (
            <span
              key={role}
              className={recorded.has(role) ? "recorded" : ""}
              title={
                recorded.has(role)
                  ? "Participant action recorded"
                  : "No participant action recorded"
              }
            >
              {ROLE_NAMES[role]}
              {recorded.has(role) ? " ✓" : ""}
            </span>
          ))}
        </div>
        <small>✓ Recorded participant action</small>
      </div>
      <div className="ownership-arrow" aria-hidden="true">
        ↓
      </div>
      <div className="ownership-node ownership-owner">
        <span>Registered owner · Publisher</span>
        <strong>100% control</strong>
        <div className="ownership-meter" aria-hidden="true">
          <i />
        </div>
        <small>{dollars(prize)} of the fictional studio award</small>
      </div>
      <p className="caption">
        Creating, being credited, and owning the rights are separate.
      </p>
    </section>
  );
}

export function PersonalRecap({
  view,
  studio,
}: {
  view: RoomView;
  studio: StudioView;
}) {
  const me = view.players.find((player) => player.id === view.me.playerId);
  if (!me || me.spectator) return null;
  const allocation = view.allocations?.[studio.id]?.find(
    (item) => item.playerId === me.id,
  );
  const actions =
    studio.history?.filter((entry) => entry.playerId === me.id) || [];
  const prize =
    view.results?.find((result) => result.studioId === studio.id)?.prizeCents ??
    0;
  const owner = studio.release?.ownerId === me.id;
  const before = allocation?.beforeCents ?? (owner ? prize : 0);
  const change = allocation ? allocation.afterCents - before : 0;
  const pct = (n: number) => (n / 100).toFixed(2).replace(/\.00$/, "") + "%";
  return (
    <section className="panel personal-recap" aria-label="Your workshop recap">
      <div className="recap-title">
        <span className="eyebrow">{studio.name}</span>
        <h2>Your workshop recap</h2>
        <strong>{studio.release?.title || "Your studio track"}</strong>
      </div>
      <div className="recap-outcome">
        <div>
          <span>Original fictional earnings</span>
          <strong>{dollars(before)}</strong>
        </div>
        <div>
          <span>Under combined rules</span>
          <strong>
            {allocation ? dollars(allocation.afterCents) : "Not available"}
          </strong>
        </div>
      </div>
      <div className="recap-roles">
        {me.roles.map((role) => (
          <span key={role}>{ROLE_NAMES[role]}</span>
        ))}
      </div>
      <div className="recap-contribution">
        <strong>{actions.length}</strong>
        <span>
          recorded actions by you{" "}
          <small>Saved contributions, not a score of creative value.</small>
        </span>
      </div>
      {allocation ? (
        <>
          <p
            className={
              change > 0
                ? "payout-gain"
                : change < 0
                  ? "payout-loss"
                  : "payout-unchanged"
            }
          >
            {change === 0
              ? "No change in payout"
              : (change > 0 ? "+" : "−") +
                dollars(Math.abs(change)) +
                " under the new rules"}
          </p>
          <div className="recap-rules">
            <p>
              <span>Decision power</span>
              <strong>
                {pct(allocation.beforeControl)} → {pct(allocation.afterControl)}
              </strong>
            </p>
            <p>
              <span>Public credit</span>
              <strong>
                {allocation.beforeCredit ? "Yes" : "No"} →{" "}
                {allocation.afterCredit ? "Yes" : "No"}
              </strong>
            </p>
          </div>
        </>
      ) : (
        <p className="caption">
          No combined allocation is available for this studio.
        </p>
      )}
      <p className="caption">
        All money and rights are fictional. Your contribution is more than its
        payout.
      </p>
    </section>
  );
}
