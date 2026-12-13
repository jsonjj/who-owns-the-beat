import { useEffect, useState } from "react";
import {
  ROLE_NAMES,
  ROLES,
  type ControlShares,
  type Proposal,
  type RoomView,
  type Shares,
  type StudioView,
} from "../shared/types";
import { largestRemainder } from "../shared/math";
import type { Send } from "./api";
export const dollars = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(cents / 100);
const pct = (basis: number) =>
  `${(basis / 100).toFixed(2).replace(/\.00$/, "")}%`;
const empty = () =>
  Object.fromEntries(ROLES.map((role) => [role, 0])) as Shares;
function distribute(keys: string[], amount = 10000): Record<string, number> {
  return Object.fromEntries(
    keys.map((key, index) => [
      key,
      Math.floor(amount / keys.length) + (index < amount % keys.length ? 1 : 0),
    ]),
  );
}
function preset(
  name: string,
  studio: StudioView,
  view: RoomView,
  current: Proposal,
): Proposal {
  let revenue = { ...current.revenue },
    control = { ...current.control };
  if (name === "people") {
    revenue = empty();
    const people = studio.members
      .map((id) => view.players.find((person) => person.id === id))
      .filter((person) => person && person.roles.length);
    const amounts = distribute(people.map((person) => person!.id));
    for (const person of people) {
      const shares = distribute(person!.roles, amounts[person!.id]);
      for (const role of person!.roles) revenue[role] = shares[role];
    }
  }
  if (name === "roles") revenue = distribute([...ROLES]) as Shares;
  if (name === "creator")
    revenue = {
      melody: 4000,
      drums: 1500,
      bass: 1500,
      harmony: 1500,
      remix: 1000,
      publishing: 500,
    };
  if (name === "publisher") revenue = { ...empty(), publishing: 10000 };
  if (name === "control-collective")
    control = { ...distribute([...ROLES]), common: 0 } as ControlShares;
  if (name === "control-creator")
    control = { ...empty(), melody: 10000, common: 0 };
  if (name === "control-open") control = { ...empty(), common: 10000 };
  if (name === "control-publisher")
    control = { ...empty(), publishing: 10000, common: 0 };
  return { ...current, revenue, control };
}
export function ShareBars({
  shares,
  control = false,
}: {
  shares: Shares | ControlShares;
  control?: boolean;
}) {
  const entries = [
    ...ROLES.map((role) => ({
      id: role,
      label: ROLE_NAMES[role],
      value: shares[role],
    })),
    ...(control
      ? [
          {
            id: "common",
            label: "Common / open control",
            value: (shares as ControlShares).common,
          },
        ]
      : []),
  ];
  return (
    <div className="share-display">
      <div className="stacked-bar" aria-hidden="true">
        {entries
          .filter((entry) => entry.value > 0)
          .map((entry) => (
            <span
              key={entry.id}
              className={`share-${entry.id}`}
              style={{ width: `${entry.value / 100}%` }}
            />
          ))}
      </div>
      <div className="share-legend">
        {entries.map((entry) => (
          <span key={entry.id}>
            <i className={`share-${entry.id}`} />
            {entry.label} <strong>{pct(entry.value)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
export function ProposalCard({
  proposal,
  title,
  note,
}: {
  proposal: Proposal;
  title: string;
  note?: string;
}) {
  return (
    <article className="panel proposal">
      <h2>{title}</h2>
      {note && <p className="muted">{note}</p>}
      <h3>Revenue</h3>
      <ShareBars shares={proposal.revenue} />
      <h3>Ownership / control</h3>
      <ShareBars shares={proposal.control} control />
      <h3>Public recognition</h3>
      <p>
        {proposal.credits.length
          ? proposal.credits.map((role) => ROLE_NAMES[role]).join(" · ")
          : "No responsibilities credited"}
        {proposal.community ? " · Studio / community acknowledgment" : ""}
      </p>
      <p className="caption">
        Access policy: {proposal.access}. {proposal.rationale}
      </p>
    </article>
  );
}
export function RedesignWorkspace({
  view,
  studio,
  send,
}: {
  view: RoomView;
  studio: StudioView;
  send: Send;
}) {
  const redesign = studio.redesign;
  const [draft, setDraft] = useState<Proposal | undefined>(redesign?.draft);
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState("revenue");
  const [dirty, setDirty] = useState(false);
  const [draftBaseline, setDraftBaseline] = useState(
    redesign?.draft.revision ?? 0,
  );
  useEffect(() => {
    if (!dirty) setDraft(redesign?.draft);
  }, [redesign?.draft.revision]);
  if (!redesign || !draft)
    return (
      <section className="panel">
        <h2>Redesign the rules together.</h2>
        <p>The host will open a proposal for every studio.</p>
      </section>
    );
  const facilitator = redesign.facilitatorId === view.me.playerId;
  const members = studio.members
    .map((id) => view.players.find((player) => player.id === id))
    .filter(Boolean);
  const required = Math.floor(members.length / 2) + 1;
  const revenueTotal = Object.values(draft.revenue).reduce(
    (sum, value) => sum + value,
    0,
  );
  const controlTotal = Object.values(draft.control).reduce(
    (sum, value) => sum + value,
    0,
  );
  const valid =
    revenueTotal === 10000 &&
    controlTotal === 10000 &&
    [...Object.values(draft.revenue), ...Object.values(draft.control)].every(
      (value) => Number.isInteger(value) && value >= 0 && value <= 10000,
    );
  const prize =
    view.results?.find((result) => result.studioId === studio.id)?.prizeCents ||
    0;
  const preview = prize || 150000;
  const edit = (value: Proposal) => {
    if (!dirty) setDraftBaseline(redesign.draft.revision);
    setDraft(value);
    setDirty(true);
  };
  const apply = async () => {
    const ack = await send(
      facilitator ? "redesign.save" : "redesign.suggest",
      {
        proposal: {
          ...draft,
          revision: dirty ? draftBaseline : redesign.draft.revision,
        },
      },
      dirty ? draftBaseline : redesign.draft.revision,
    );
    setMessage(
      ack.ok
        ? facilitator
          ? "Shared proposal updated; prior approvals cleared."
          : "Suggestion sent to your facilitator."
        : ack.error || "Could not save",
    );
    if (ack.ok) setDirty(false);
  };
  const overview = (
    <div className="split">
      <section className="panel">
        <span className="eyebrow">Rewrite the rules · together</span>
        <h2>What would a fair industry look like?</h2>
        <p>
          {facilitator
            ? "Save your plan, ask your studio to approve it, then submit."
            : "Review your studio’s plan. Approve it or ask for a change."}
        </p>
        <p>
          <strong>Facilitator:</strong>{" "}
          {view.players.find((player) => player.id === redesign.facilitatorId)
            ?.alias || "Assigned studio member"}{" "}
          ·{" "}
          <strong>
            {redesign.approvals.length}/{required}
          </strong>{" "}
          approvals needed
        </p>
        <details>
          <summary>Approval details</summary>
          <div className="member-list">
            {members.map((player) => (
              <span key={player!.id}>
                {player!.alias}{" "}
                {redesign.approvals.includes(player!.id)
                  ? "✓ Approved"
                  : redesign.requests.includes(player!.id)
                    ? "↺ Revision requested"
                    : "· Reviewing"}
              </span>
            ))}
          </div>
          <p className="caption">
            A majority of the full current studio is required, including
            disconnected members. Editing the shared proposal clears prior
            approvals. Your private edits below do not change the shared
            proposal until saved or adopted.
          </p>
        </details>
        <div className="button-row">
          <button
            disabled={view.clock.paused}
            onClick={async () => {
              const ack = await send(
                "redesign.approve",
                { approve: true },
                redesign.draft.revision,
              );
              setMessage(
                ack.ok
                  ? "You approved the current shared proposal."
                  : ack.error || "Could not approve",
              );
            }}
          >
            Approve shared proposal
          </button>
          <button
            disabled={view.clock.paused}
            onClick={async () => {
              const ack = await send(
                "redesign.approve",
                { approve: false },
                redesign.draft.revision,
              );
              setMessage(
                ack.ok
                  ? "Revision requested."
                  : ack.error || "Could not request",
              );
            }}
          >
            Request revision
          </button>
          {facilitator && (
            <button
              className="primary"
              disabled={
                redesign.approvals.length < required || view.clock.paused
              }
              onClick={async () => {
                const ack = await send("redesign.submit");
                setMessage(
                  ack.ok
                    ? "Studio proposal submitted."
                    : ack.error || "Could not submit",
                );
              }}
            >
              {redesign.submitted
                ? "Proposal submitted ✓"
                : "Submit studio proposal"}
            </button>
          )}
        </div>
        <p role="status">{message}</p>
      </section>
      <ProposalCard
        title="Current shared proposal"
        proposal={redesign.draft}
        note={`Revision ${redesign.draft.revision} · ${redesign.submitted ? "Submitted" : redesign.unresolved ? "Host-confirmed unresolved" : "In discussion"}`}
      />
    </div>
  );
  const editor = (
    <details className="workspace-extra proposal-editor" open={facilitator}>
      <summary>
        {facilitator
          ? "Build your studio’s proposal"
          : "Suggest a different plan"}
      </summary>
      <section className="panel">
        <div className="panel-title">
          <h2>
            {facilitator
              ? "Edit the studio proposal"
              : "Design your suggestion"}
          </h2>
          <span className="tag">
            {prize ? "Actual studio revenue" : "Hypothetical illustration"} ·{" "}
            {dollars(preview)}
          </span>
        </div>
        <div className="tabs">
          {["revenue", "control", "credit"].map((value) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={tab === value ? "selected" : ""}
            >
              {value === "revenue"
                ? "A · Revenue"
                : value === "control"
                  ? "B · Control"
                  : "C · Recognition"}
            </button>
          ))}
        </div>
        <fieldset disabled={view.clock.paused}>
          <legend className="sr-only">{tab} proposal</legend>
          {tab === "revenue" && (
            <>
              <p>
                Who receives the money? Assign exactly 100% across six
                responsibilities. A person with combined roles receives the sum
                of those shares.
              </p>
              <div className="button-row">
                <button
                  onClick={() => edit(preset("roles", studio, view, draft))}
                >
                  Equal responsibility
                </button>
                <button
                  onClick={() => edit(preset("people", studio, view, draft))}
                >
                  Equal people
                </button>
                <button
                  onClick={() => edit(preset("creator", studio, view, draft))}
                >
                  Creator weighted
                </button>
                <button
                  onClick={() => edit(preset("publisher", studio, view, draft))}
                >
                  Publisher weighted
                </button>
              </div>
              <p className="caption">
                Equal responsibility gives each task one share. Equal people
                gives each person one share and splits it across their tasks.
              </p>
              <ShareBars shares={draft.revenue} />
              <details className="allocation-custom">
                <summary>Adjust revenue percentages</summary>
                {ROLES.map((role) => (
                  <div className="allocation-row" key={role}>
                    <label htmlFor={`revenue-${role}`}>
                      {ROLE_NAMES[role]}
                      <small>
                        {members
                          .filter((person) => person!.roles.includes(role))
                          .map((person) => person!.alias)
                          .join(", ") || "Unassigned"}
                      </small>
                    </label>
                    <input
                      id={`revenue-${role}`}
                      type="number"
                      step=".01"
                      min="0"
                      max="100"
                      value={draft.revenue[role] / 100}
                      onChange={(event) =>
                        edit({
                          ...draft,
                          revenue: {
                            ...draft.revenue,
                            [role]: Math.round(
                              Number(event.target.value) * 100,
                            ),
                          },
                        })
                      }
                    />
                    <span>
                      % ·{" "}
                      {dollars(
                        Math.floor((preview * draft.revenue[role]) / 10000),
                      )}
                    </span>
                  </div>
                ))}
                <p className={revenueTotal === 10000 ? "success" : "warn"}>
                  Allocated {pct(revenueTotal)} · remaining{" "}
                  {pct(10000 - revenueTotal)}
                </p>
                <button
                  onClick={() => {
                    const last = ROLES[ROLES.length - 1];
                    const value =
                      10000 -
                      ROLES.filter((role) => role !== last).reduce(
                        (sum, role) => sum + draft.revenue[role],
                        0,
                      );
                    if (value >= 0)
                      edit({
                        ...draft,
                        revenue: { ...draft.revenue, [last]: value },
                      });
                    else
                      setMessage("Reduce the other shares below 100% first.");
                  }}
                >
                  Balance remaining share to Publisher
                </button>
              </details>
            </>
          )}
          {tab === "control" && (
            <>
              <p>
                Who controls the music? This is independent of revenue. The
                common bucket represents simplified community/open access, not a
                literal legal public-domain percentage.
              </p>
              <div className="button-row">
                {[
                  ["control-creator", "Original creator"],
                  ["control-collective", "Collective contributors"],
                  ["control-open", "Open / community"],
                  ["control-publisher", "Publisher"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => edit(preset(id, studio, view, draft))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ShareBars shares={draft.control} control />
              <details className="allocation-custom">
                <summary>Adjust control percentages</summary>
                {[...ROLES, "common" as const].map((role) => (
                  <div className="allocation-row" key={role}>
                    <label htmlFor={`control-${role}`}>
                      {role === "common"
                        ? "Common / open control"
                        : ROLE_NAMES[role]}
                    </label>
                    <input
                      id={`control-${role}`}
                      type="number"
                      min="0"
                      max="100"
                      step=".01"
                      value={draft.control[role] / 100}
                      onChange={(event) =>
                        edit({
                          ...draft,
                          control: {
                            ...draft.control,
                            [role]: Math.round(
                              Number(event.target.value) * 100,
                            ),
                          },
                        })
                      }
                    />
                    <span>%</span>
                  </div>
                ))}
                <p className={controlTotal === 10000 ? "success" : "warn"}>
                  Allocated {pct(controlTotal)} · remaining{" "}
                  {pct(10000 - controlTotal)}
                </p>
                <button
                  onClick={() => {
                    const value =
                      10000 -
                      ROLES.reduce((sum, role) => sum + draft.control[role], 0);
                    if (value >= 0)
                      edit({
                        ...draft,
                        control: { ...draft.control, common: value },
                      });
                    else
                      setMessage(
                        "Reduce the responsibility control shares first.",
                      );
                  }}
                >
                  Balance remaining to common control
                </button>
              </details>
              <label>
                Access policy
                <select
                  value={draft.access}
                  onChange={(event) =>
                    edit({
                      ...draft,
                      access: event.target.value as Proposal["access"],
                    })
                  }
                >
                  <option value="permission">Ask permission</option>
                  <option value="attribution">Reuse with attribution</option>
                  <option value="open">Open reuse</option>
                </select>
              </label>
            </>
          )}
          {tab === "credit" && (
            <>
              <p>
                Whose contribution deserves acknowledgment? Credit does not
                automatically grant revenue or control.
              </p>
              <button
                onClick={() =>
                  edit({ ...draft, credits: [...ROLES], community: true })
                }
              >
                Credit everyone
              </button>
              <div className="checks">
                {ROLES.map((role) => (
                  <label key={role}>
                    <input
                      type="checkbox"
                      checked={draft.credits.includes(role)}
                      onChange={(event) =>
                        edit({
                          ...draft,
                          credits: event.target.checked
                            ? [...draft.credits, role]
                            : draft.credits.filter((value) => value !== role),
                        })
                      }
                    />
                    {ROLE_NAMES[role]}
                  </label>
                ))}
                <label>
                  <input
                    type="checkbox"
                    checked={draft.community}
                    onChange={(event) =>
                      edit({ ...draft, community: event.target.checked })
                    }
                  />
                  Studio / community acknowledgment
                </label>
              </div>
              <p>
                Example credit:{" "}
                {draft.credits.map((role) => ROLE_NAMES[role]).join(", ") ||
                  "No named responsibilities"}
                {draft.community ? " · with our studio and community" : ""}
              </p>
            </>
          )}
          <label>
            What makes this fair? What should be shared?
            <textarea
              maxLength={500}
              value={draft.rationale}
              onChange={(event) =>
                edit({ ...draft, rationale: event.target.value })
              }
              placeholder="Explain the principle behind your proposal."
            />
          </label>
          <div className="button-row">
            <button
              disabled={!valid}
              className="primary"
              onClick={() => void apply()}
            >
              {facilitator ? "Save shared proposal" : "Send my suggestion"}
            </button>
            <button
              onClick={() => {
                setDraft(redesign.draft);
                setDirty(false);
              }}
            >
              Reset to shared proposal
            </button>
          </div>
        </fieldset>
      </section>
    </details>
  );
  return (
    <>
      {facilitator ? (
        <>
          {editor}
          {overview}
        </>
      ) : (
        <>
          {overview}
          {editor}
        </>
      )}
      {Object.entries(redesign.suggestions).map(([id, proposal]) => (
        <div key={id}>
          <ProposalCard
            title={`Suggestion · ${view.players.find((player) => player.id === id)?.alias || "Studio member"}`}
            proposal={proposal}
          />
          {facilitator && (
            <button onClick={() => edit(proposal)}>
              Use this suggestion in editor
            </button>
          )}
        </div>
      ))}
    </>
  );
}
export function EndModels({
  view,
  send,
  host,
}: {
  view: RoomView;
  send: Send;
  host: boolean;
}) {
  if (view.stage === "proposals")
    return (
      <>
        <div className="section-intro">
          <span className="eyebrow">Every studio has a voice</span>
          <h1>All studio proposals.</h1>
          <p>
            Explore each proposal before combining them. Missing studios are
            marked; no proposal is invented.
          </p>
        </div>
        <div className="proposal-grid">
          {view.studios.map((studio) =>
            studio.redesign?.final || studio.redesign?.submitted ? (
              <ProposalCard
                key={studio.id}
                title={studio.name}
                proposal={studio.redesign.final || studio.redesign.draft}
                note={
                  studio.redesign.unresolved
                    ? "Submitted with unresolved consensus"
                    : "Studio proposal"
                }
              />
            ) : (
              <section className="panel" key={studio.id}>
                <h2>{studio.name}</h2>
                <p>{studio.redesign?.excludedReason || "Not submitted"}</p>
              </section>
            ),
          )}
        </div>
        {host && (
          <button onClick={() => void send("redesign.reopen")}>
            Return to redesign workspace
          </button>
        )}
      </>
    );
  if (!view.aggregate)
    return (
      <section className="panel">
        <h1>No combined model yet.</h1>
        <p>
          No valid submitted proposals were available. The host can reopen the
          workspace or close the workshop.
        </p>
        {host && (
          <button onClick={() => void send("redesign.reopen")}>
            Reopen redesign
          </button>
        )}
      </section>
    );
  const aggregate = view.aggregate;
  if (view.stage === "aggregate")
    return (
      <>
        <div className="section-intro">
          <span className="eyebrow">
            {aggregate.count} studios · equal weight
          </span>
          <h1>Our new music industry.</h1>
          <p>
            An average of submitted proposals, not a claim that everyone agreed.
            A six-person studio has the same weight as a four-person studio.
          </p>
        </div>
        <section className="panel">
          <h2>Revenue</h2>
          <ShareBars shares={aggregate.revenue} />
          <h2>Ownership / control</h2>
          <ShareBars shares={aggregate.control} control />
          <p className="caption">
            Exact means use each studio’s basis points. Largest-remainder
            rounding preserves exactly 100% for each model.
          </p>
          <h2>Recognition</h2>
          <div className="endorsements">
            {ROLES.map((role) => (
              <div key={role}>
                <span>{ROLE_NAMES[role]}</span>
                <strong>{aggregate.creditPercent[role].toFixed(1)}%</strong>
                <span>
                  {aggregate.credits.includes(role)
                    ? "Included ✓"
                    : "Below threshold"}
                </span>
              </div>
            ))}
          </div>
          <p>
            Credit is included when at least 50% of submitted studios support
            it; a tie includes it. Community acknowledgment:{" "}
            {aggregate.communityPercent.toFixed(1)}%.
          </p>
          <p>
            Access-policy distribution:{" "}
            {Object.entries(aggregate.access)
              .map(([key, value]) => `${key}: ${value}`)
              .join(" · ")}
            . Ties represent mixed preferences.
          </p>
          {aggregate.excluded.length > 0 && (
            <p className="warn">
              Excluded:{" "}
              {aggregate.excluded
                .map(
                  (id) =>
                    view.studios.find((studio) => studio.id === id)?.name || id,
                )
                .join(", ")}
            </p>
          )}
        </section>
      </>
    );
  return <Comparison view={view} />;
}
function Comparison({ view }: { view: RoomView }) {
  const [selected, setSelected] = useState("all");
  const aggregate = view.aggregate!;
  const studios =
    selected === "all"
      ? view.studios
      : view.studios.filter((studio) => studio.id === selected);
  const allocations = studios.flatMap((studio) =>
    (view.allocations?.[studio.id] || []).map((allocation) => ({
      ...allocation,
      studioId: studio.id,
    })),
  );
  const award = (studioId: string) =>
    view.results?.find((result) => result.studioId === studioId)?.prizeCents ||
    0;
  const total =
    view.results?.reduce((sum, result) => sum + result.prizeCents, 0) || 0;
  const shownTotal = studios.reduce((sum, studio) => sum + award(studio.id), 0);
  const roleAfter = ROLES.map(() => 0);
  for (const studio of studios) {
    const cents = largestRemainder(
      award(studio.id),
      ROLES.map((role) => aggregate.revenue[role]),
    );
    cents.forEach((value, index) => {
      roleAfter[index] += value;
    });
  }
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">Same music. Different rules.</span>
        <h1>Before vs after.</h1>
        <p>
          The total fictional award remains {dollars(total)}. Only its
          distribution changes; no real money or rights are transferred.
        </p>
      </div>
      <p className="notice">
        Award-winning studios:{" "}
        {view.studios
          .filter((studio) => award(studio.id) > 0)
          .map((studio) => `${studio.name} · ${dollars(award(studio.id))}`)
          .join(" / ") || "No awarded prizes in this workshop"}
        . Nonwinning studios retain actual $0 awards under both models.
      </p>
      <label>
        Studio comparison
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="all">All studios · overall totals</option>
          {view.studios.map((studio) => (
            <option key={studio.id} value={studio.id}>
              {studio.name}
              {award(studio.id) > 0 ? " · award-winning" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="split">
        <section className="panel">
          <span className="eyebrow">Original system</span>
          <h2>Publisher · 100%</h2>
          <p>
            Revenue and registered control went to the Publisher, independent of
            public credit.
          </p>
        </section>
        <section className="panel">
          <span className="eyebrow">Aggregated proposal</span>
          <h2>Value, redistributed.</h2>
          <ShareBars shares={aggregate.revenue} />
          <p>
            Common/open control remains separate:{" "}
            {pct(aggregate.control.common)} in every studio. It is never a
            payee.
          </p>
        </section>
      </div>
      <div className="table-scroll">
        <table>
          <caption>
            {selected === "all" ? "All studios" : studios[0]?.name} · actual
            fictional awards {dollars(shownTotal)}
          </caption>
          <thead>
            <tr>
              <th>Studio / contribution roles</th>
              <th>Before</th>
              <th>After</th>
              <th>Change</th>
              <th>Control</th>
              <th>Credit</th>
            </tr>
          </thead>
          <tbody>
            {allocations.map((allocation, index) => (
              <tr
                className={award(allocation.studioId) > 0 ? "winner-row" : ""}
                key={`${allocation.playerId}-${index}`}
              >
                <th>
                  <small>
                    {
                      view.studios.find(
                        (studio) => studio.id === allocation.studioId,
                      )?.name
                    }
                    {award(allocation.studioId) > 0 ? " · award-winning" : ""}
                  </small>
                  {view.me.kind === "projector"
                    ? allocation.roles
                        .map((role) => ROLE_NAMES[role])
                        .join(" + ")
                    : `${view.players.find((player) => player.id === allocation.playerId)?.alias || ""} · ${allocation.roles.map((role) => ROLE_NAMES[role]).join(" + ")}`}
                </th>
                <td>{dollars(allocation.beforeCents)}</td>
                <td>{dollars(allocation.afterCents)}</td>
                <td>
                  {dollars(allocation.afterCents - allocation.beforeCents)}
                </td>
                <td>
                  {pct(allocation.beforeControl)} →{" "}
                  {pct(allocation.afterControl)}
                </td>
                <td>
                  {allocation.beforeCredit ? "Yes" : "No"} →{" "}
                  {allocation.afterCredit ? "Yes" : "No"}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Money conserved</th>
              <td>
                {dollars(
                  allocations.reduce(
                    (sum, value) => sum + value.beforeCents,
                    0,
                  ),
                )}
              </td>
              <td>
                {dollars(
                  allocations.reduce((sum, value) => sum + value.afterCents, 0),
                )}
              </td>
              <td colSpan={3}>
                Combined responsibilities are added to their actual person.
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <details className="panel">
        <summary>
          Canonical responsibility totals ·{" "}
          {selected === "all" ? "all studios" : "selected studio"}
        </summary>
        <div className="table-scroll">
          <table>
            <caption>Same awards, six comparable responsibilities</caption>
            <thead>
              <tr>
                <th>Responsibility</th>
                <th>Original revenue</th>
                <th>Redesigned revenue</th>
                <th>Original control</th>
                <th>Redesigned control</th>
              </tr>
            </thead>
            <tbody>
              {ROLES.map((role, index) => (
                <tr key={role}>
                  <th>{ROLE_NAMES[role]}</th>
                  <td>{dollars(role === "publishing" ? shownTotal : 0)}</td>
                  <td>{dollars(roleAfter[index])}</td>
                  <td>{role === "publishing" ? "100%" : "0%"} per studio</td>
                  <td>{pct(aggregate.control[role])} per studio</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="caption">
          Cents are allocated by largest remainder within each studio, then
          summed here. A combined-role person receives the sum of their
          responsibility allocations.
        </p>
      </details>
    </>
  );
}
