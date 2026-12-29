import { useEffect, useRef, useState } from "react";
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
import {
  TaskFlow,
  TaskLink,
  readPrivateDraft,
  writePrivateDraft,
  clearPrivateDraft,
} from "./journey";
import { rebalance } from "./experience";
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
        Reuse:{" "}
        {
          {
            permission: "Ask permission first",
            attribution: "Give credit",
            open: "Open to everyone",
          }[proposal.access]
        }
        . {proposal.rationale}
      </p>
    </article>
  );
}
const accessLabels: Record<Proposal["access"], string> = {
  permission: "Ask permission",
  attribution: "Reuse with credit",
  open: "Open reuse",
};
function ChangeSummary({
  before,
  after,
}: {
  before: Proposal;
  after: Proposal;
}) {
  const groups = (["revenue", "control"] as const).map((kind) => ({
    name: kind === "revenue" ? "Money" : "Decision power",
    changes: Object.entries(after[kind])
      .filter(([role, value]) => before[kind][role as keyof Shares] !== value)
      .map(([role, value]) => ({
        label:
          role === "common"
            ? "Community / open"
            : ROLE_NAMES[role as keyof Shares],
        old: pct(before[kind][role as keyof Shares]),
        next: pct(value),
      })),
  }));
  const credits = ROLES.filter(
    (role) => before.credits.includes(role) !== after.credits.includes(role),
  ).map(
    (role) =>
      (after.credits.includes(role) ? "Added " : "Removed ") + ROLE_NAMES[role],
  );
  if (before.community !== after.community)
    credits.push(
      after.community
        ? "Added community acknowledgment"
        : "Removed community acknowledgment",
    );
  const changed =
    groups.some((group) => group.changes.length) ||
    credits.length ||
    before.access !== after.access ||
    before.rationale !== after.rationale;
  return (
    <div className="proposal-changes">
      {!changed && <p>No allocation or credit changes.</p>}
      {groups
        .filter((group) => group.changes.length)
        .map((group) => (
          <div key={group.name}>
            <h4>{group.name}</h4>
            {group.changes.map((change) => (
              <div className="change-line" key={change.label}>
                <span>{change.label}</span>
                <span>
                  {change.old} → <strong>{change.next}</strong>
                </span>
              </div>
            ))}
          </div>
        ))}
      {before.access !== after.access && (
        <p>
          Reuse: {accessLabels[before.access]} →{" "}
          <strong>{accessLabels[after.access]}</strong>
        </p>
      )}
      {credits.length > 0 && <p>Credit: {credits.join(" · ")}</p>}
      {before.rationale !== after.rationale && <p>Explanation updated.</p>}
    </div>
  );
}
function balancedShares(shares: Shares | ControlShares) {
  const values = Object.values(shares);
  return (
    values.every(
      (value) => Number.isInteger(value) && value >= 0 && value <= 10000,
    ) && values.reduce((sum, value) => sum + value, 0) === 10000
  );
}
export function RedesignWorkspace({
  view,
  studio,
  send,
  onComplete,
  practice = false,
}: {
  view: RoomView;
  studio: StudioView;
  send: Send;
  onComplete?: () => void;
  practice?: boolean;
}) {
  const r = studio.redesign;
  const key = `beat.private-proposal:${view.id}:${view.me.playerId}`;
  const [recovered] = useState(() =>
    readPrivateDraft<Proposal>(key, r?.draft.revision ?? 0),
  );
  const [draft, setDraft] = useState<Proposal | undefined>(
    recovered ?? r?.draft,
  );
  const [dirty, setDirty] = useState(!!recovered);
  const [baseline, setBaseline] = useState(r?.draft.revision ?? 0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState({
    id:
      r?.facilitatorId === view.me.playerId && !r?.submitted
        ? r?.draft.revision
          ? "review"
          : "start"
        : "review",
    count: 0,
  });
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const previous = useRef(r?.draft);
  const [sharedUpdate, setSharedUpdate] = useState<{
    before: Proposal;
    after: Proposal;
  }>();
  useEffect(() => {
    if (!r) return;
    if (previous.current && previous.current.revision !== r.draft.revision)
      setSharedUpdate({ before: previous.current, after: r.draft });
    previous.current = r.draft;
    if (!dirty) {
      setDraft(r.draft);
      setBaseline(r.draft.revision);
    }
  }, [r?.draft.revision, dirty]);
  if (!r || !draft)
    return (
      <section className="panel">
        <h2>Redesign the rules together.</h2>
        <p>Wait for the host to open your studio plan.</p>
      </section>
    );
  const facilitator = r.facilitatorId === view.me.playerId;
  const members = studio.members
    .map((id) => view.players.find((p) => p.id === id))
    .filter((p) => !!p);
  const required = Math.floor(members.length / 2) + 1;
  const hasApproved = r.approvals.includes(view.me.playerId || "");
  const prize =
    view.results?.find((result) => result.studioId === studio.id)?.prizeCents ||
    0;
  const example = prize || (practice ? 150000 : 0);
  const privatePlan =
    facilitator && !r.submitted && (dirty || r.draft.revision === 0);
  const majority = r.approvals.length >= required;
  const facilitatorName =
    members.find((p) => p.id === r.facilitatorId)?.alias || "your facilitator";
  const locked = busy || view.clock.paused;
  const stale = dirty && baseline !== r.draft.revision;
  const valid = balancedShares(draft.revenue) && balancedShares(draft.control);
  const jump = (id: string) =>
    setRoute((old) => ({ id, count: old.count + 1 }));
  const edit = (next: Proposal) => {
    const revision = dirty ? baseline : r.draft.revision;
    setBaseline(revision);
    setDraft(next);
    setDirty(true);
    setMessage("");
    writePrivateDraft(key, next, revision);
  };
  const discard = () => {
    setDraft(r.draft);
    setDirty(false);
    setBaseline(r.draft.revision);
    setChosen({});
    clearPrivateDraft(key);
    setMessage("Loaded the shared plan.");
  };
  const save = async () => {
    if (locked || stale || !valid) return;
    setBusy(true);
    try {
      const ack = await send(
        facilitator ? "redesign.save" : "redesign.suggest",
        { proposal: draft },
        baseline,
      );
      if (!ack.ok) {
        setMessage(ack.error || "Could not share the plan.");
        return;
      }
      setDirty(false);
      clearPrivateDraft(key);
      if (facilitator) {
        const approved = await send(
          "redesign.approve",
          { approve: true },
          baseline + 1,
        );
        setMessage(
          approved.ok
            ? "Shared with your studio. Your approval is saved."
            : approved.error || "Shared. Approve the new version below.",
        );
      } else setMessage("Suggestion sent to your facilitator ✓");
      jump("review");
    } finally {
      setBusy(false);
    }
  };
  const approve = async (value: boolean, topic?: string) => {
    if (locked) return;
    setBusy(true);
    try {
      const ack = await send(
        "redesign.approve",
        { approve: value },
        r.draft.revision,
      );
      if (ack.ok && topic)
        await send("feedback.send", {
          text: "Please revisit " + topic.toLowerCase() + " in our proposal.",
        });
      setMessage(
        ack.ok
          ? value
            ? "Your approval is saved."
            : "Change requested: " + topic
          : ack.error || "Could not update approval.",
      );
      if (!value && ack.ok) jump("review");
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (locked) return;
    setBusy(true);
    try {
      const ack = await send("redesign.submit");
      setMessage(
        ack.ok
          ? "Studio proposal submitted ✓"
          : ack.error || "Could not submit.",
      );
      if (ack.ok) onComplete?.();
    } finally {
      setBusy(false);
    }
  };
  const steps = (active: number) => (
    <ol className="plan-steps simple-plan-steps" aria-label="Proposal steps">
      {["Money", "Control", "Credit", "Review"].map((label, i) => (
        <li key={label} aria-current={active === i ? "step" : undefined}>
          <TaskLink
            to={
              [
                "revenue",
                "control",
                "credit",
                facilitator ? "review" : "suggest",
              ][i]
            }
          >
            {i + 1} {label}
          </TaskLink>
        </li>
      ))}
    </ol>
  );
  const status = (
    <p className="simple-plan-state">
      {facilitator
        ? dirty
          ? "Private edits · not shared yet"
          : "You choose the plan. Your teammates vote after you share it."
        : "Private suggestion · only shared when you send it."}
    </p>
  );
  const isOwner = (person: (typeof members)[number]) =>
    studio.release?.ownerId
      ? studio.release.ownerId === person.id
      : person.roles.includes("publishing");
  const personal = members.find((person) => person.id === view.me.playerId);
  const impact = (p: Proposal) => {
    if (!personal || !balancedShares(p.revenue) || !balancedShares(p.control))
      return null;
    const cents = largestRemainder(
      example,
      ROLES.map((role) => p.revenue[role]),
    );
    const before = isOwner(personal) ? example : 0;
    const after = personal.roles.reduce(
      (sum, role) => sum + cents[ROLES.indexOf(role)],
      0,
    );
    const control = personal.roles.reduce(
      (sum, role) => sum + p.control[role],
      0,
    );
    const delta = after - before;
    const credit = personal.roles.some((role) => p.credits.includes(role));
    return (
      <section className="plan-impact" aria-label="Your proposed outcome">
        <h3>What changes for you?</h3>
        <div className="impact-payout">
          <div>
            <span>Original payout</span>
            <strong>{dollars(before)}</strong>
          </div>
          <span aria-hidden="true">→</span>
          <div>
            <span>Proposed payout</span>
            <strong>{dollars(after)}</strong>
          </div>
        </div>
        <p className="impact-delta" role="status">
          {delta === 0
            ? "Your payout stays the same."
            : delta > 0
              ? dollars(delta) + " more for you"
              : dollars(-delta) + " less for you"}
        </p>
        <div className="impact-rules">
          <div>
            <span>Decision power</span>
            <strong>
              {isOwner(personal) ? "100%" : "0%"} → {pct(control)}
            </strong>
          </div>
          <div>
            <span>Public credit</span>
            <strong>
              {studio.release?.credit
                ? studio.release.credit !== "publisher" || isOwner(personal)
                  ? "Named → "
                  : "Not named → "
                : ""}
              {credit ? "Named" : "Not named"}
            </strong>
          </div>
        </div>
        <p>
          {p.control.common > 0
            ? pct(p.control.common) +
              " of decision power is shared with the community, not assigned to a single person."
            : "Decision power is separate from money and credit."}{" "}
          This is a proposal, not the final class result.
        </p>
      </section>
    );
  };
  const people = (p: Proposal) => {
    if (!balancedShares(p.revenue))
      return (
        <p className="simple-update">
          Choose a split or adjust a custom share to balance the money to 100%.
        </p>
      );
    const payouts = largestRemainder(
      example,
      ROLES.map((role) => p.revenue[role]),
    );
    return (
      <div className="simple-payout">
        <div className="simple-payout-title">
          <strong>
            {prize || !practice ? "Studio award" : "Practice example"}
          </strong>
          <strong>{dollars(example)}</strong>
        </div>
        {!prize && (
          <small>
            {practice
              ? "Practice uses example earnings."
              : "Your studio earned $0. The percentages still show how future earnings would be split."}
          </small>
        )}
        <p className="payout-context">
          Original rule: the publisher receives the entire award. Proposed
          split:
        </p>
        <div className="person-shares">
          {members.map((person) => {
            const amount = person.roles.reduce(
              (sum, role) => sum + payouts[ROLES.indexOf(role)],
              0,
            );
            const share = person.roles.reduce(
              (sum, role) => sum + p.revenue[role],
              0,
            );
            return (
              <div key={person.id}>
                <span>
                  {person.alias}
                  {person.id === view.me.playerId ? " (you)" : ""}
                  <small>{pct(share)} of award</small>
                </span>
                <strong className="payout-amount">{dollars(amount)}</strong>
                <div className="payout-before-after">
                  <span>Before {dollars(isOwner(person) ? example : 0)}</span>
                  <span>
                    {amount === (isOwner(person) ? example : 0)
                      ? "Unchanged"
                      : amount > (isOwner(person) ? example : 0)
                        ? "+" +
                          dollars(amount - (isOwner(person) ? example : 0))
                        : "−" +
                          dollars((isOwner(person) ? example : 0) - amount)}
                  </span>
                </div>
                <div className="proposal-payout-meter" aria-hidden="true">
                  <i style={{ width: `${share / 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };
  const buildPlan = (kind: "equal" | "creator" | "open") => {
    let next = preset(
      kind === "equal" ? "people" : kind === "creator" ? "creator" : "roles",
      studio,
      view,
      draft,
    );
    next = preset(
      kind === "equal"
        ? "control-collective"
        : kind === "creator"
          ? "control-creator"
          : "control-open",
      studio,
      view,
      next,
    );
    return {
      ...next,
      access:
        kind === "open"
          ? "open"
          : kind === "creator"
            ? "permission"
            : "attribution",
      credits: [...ROLES],
      community: true,
    } satisfies Proposal;
  };
  const quickPlan = (kind: "equal" | "creator" | "open") => {
    edit(buildPlan(kind));
    jump(facilitator ? "review" : "suggest");
  };
  const moneyOptions = [
    ["people", "Equal people", "Same amount per player"],
    ["roles", "Equal roles", "Multi-role players get more"],
    ["creator", "More to the melody creator", "40% for the melody"],
    ["publisher", "Publisher takes 100%", "Everyone else gets $0"],
  ];
  const controlOptions = [
    ["control-collective", "All contributors", "Every role gets a say"],
    ["control-creator", "Original creator", "Melody creator decides"],
    ["control-open", "Community / open", "Everyone can participate"],
    ["control-publisher", "Publisher", "Publisher decides"],
  ];
  const selected = (p: Proposal, control: boolean) => {
    const kind = control ? "control" : "revenue";
    const options = control ? controlOptions : moneyOptions;
    const matches = options.filter(([id]) => {
      const next = preset(id, studio, view, p)[kind];
      return Object.entries(next).every(
        ([role, val]) => p[kind][role as keyof Shares] === val,
      );
    });
    return matches.find(([id]) => id === chosen[kind]) || matches[0];
  };
  const custom = (control: boolean) => {
    const shares = control ? draft.control : draft.revenue;
    const update = (role: string, percent: number) => {
      const value = Math.max(
        0,
        Math.min(10000, Math.round(percent * 100) || 0),
      );
      const next = rebalance(shares, role as keyof typeof shares, value);
      setChosen((old) => ({ ...old, [control ? "control" : "revenue"]: "" }));
      edit(
        control
          ? { ...draft, control: next as ControlShares }
          : { ...draft, revenue: next as Shares },
      );
    };
    return (
      <details className="simple-plan-details">
        <summary>Customize percentages (optional)</summary>
        <p className="caption">
          Adjust a share; the others automatically balance to 100%.
        </p>
        <strong>
          Allocated{" "}
          {pct(Object.values(shares).reduce((sum, value) => sum + value, 0))}
        </strong>
        {Object.entries(shares).map(([role, amount]) => {
          const name =
            role === "common"
              ? "Community / open"
              : ROLE_NAMES[role as keyof Shares];
          return (
            <div key={role} className="custom-share-row">
              <label className="allocation-stepper">
                {name}
                <input
                  aria-label={`${control ? "Control" : "Revenue"} percentage for ${role}`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  inputMode="decimal"
                  value={amount / 100}
                  onChange={(e) => update(role, Number(e.target.value))}
                />
                <span>%</span>
              </label>
              <input
                type="range"
                className="allocation-slider"
                min="0"
                max="100"
                step="1"
                aria-label={`${name} ${control ? "decision power" : "money"} slider`}
                aria-valuetext={pct(amount)}
                value={amount / 100}
                onChange={(e) => update(role, Number(e.target.value))}
              />
            </div>
          );
        })}
        <button
          onClick={() =>
            edit(
              control
                ? { ...draft, control: { ...r.draft.control } }
                : { ...draft, revenue: { ...r.draft.revenue } },
            )
          }
        >
          Reset this split to the shared plan
        </button>
      </details>
    );
  };
  const options = (control: boolean) => {
    const kind = control ? "control" : "revenue";
    const active = selected(draft, control)?.[0];
    return (
      <div className="simple-choice-grid">
        {(control ? controlOptions : moneyOptions).map(
          ([id, label, description]) => (
            <button
              key={id}
              aria-label={label}
              aria-pressed={active === id}
              onClick={() => {
                setChosen((old) => ({ ...old, [kind]: id }));
                edit(preset(id, studio, view, draft));
              }}
            >
              <strong>
                {label}
                {active === id ? " ✓" : ""}
              </strong>
              <small>{description}</small>
            </button>
          ),
        )}
      </div>
    );
  };
  const reuse = (
    <div className="simple-reuse">
      <label htmlFor="simple-reuse-policy">
        How can others reuse the track?
      </label>
      <select
        id="simple-reuse-policy"
        aria-label="Reuse policy"
        value={draft.access}
        onChange={(e) =>
          edit({ ...draft, access: e.target.value as Proposal["access"] })
        }
      >
        <option value="permission">Ask permission first</option>
        <option value="attribution">Reuse with credit</option>
        <option value="open">Open reuse</option>
      </select>
      <small>
        {draft.access === "permission"
          ? "Others must ask before using it."
          : draft.access === "attribution"
            ? "Anyone can reuse it if they name the creators."
            : "Anyone can reuse it without asking."}
      </small>
    </div>
  );
  const credit = (
    <>
      <div className="simple-credit-actions">
        <button
          onClick={() =>
            edit({ ...draft, credits: [...ROLES], community: true })
          }
        >
          Credit everyone
        </button>
        <button
          onClick={() => edit({ ...draft, credits: [], community: false })}
        >
          Clear all
        </button>
      </div>
      <div className="checks simple-credit-checks">
        {ROLES.map((role) => (
          <label key={role}>
            <input
              type="checkbox"
              checked={draft.credits.includes(role)}
              onChange={(e) =>
                edit({
                  ...draft,
                  credits: e.target.checked
                    ? [...draft.credits, role]
                    : draft.credits.filter((x) => x !== role),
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
            onChange={(e) => edit({ ...draft, community: e.target.checked })}
          />
          Our studio / community
        </label>
      </div>
      <details className="simple-plan-details">
        <summary>Add a reason (optional)</summary>
        <label>
          What makes this fair? What should be shared?
          <textarea
            maxLength={500}
            value={draft.rationale}
            onChange={(e) => edit({ ...draft, rationale: e.target.value })}
          />
        </label>
      </details>
    </>
  );
  const summary = (p: Proposal) => (
    <>
      <div className="simple-review-rules">
        <div>
          <small>Money</small>
          <strong>{selected(p, false)?.[1] || "Custom split"}</strong>
        </div>
        <div>
          <small>Decision power & reuse</small>
          <strong>
            {selected(p, true)?.[1] || "Custom split"} ·{" "}
            {accessLabels[p.access]}
          </strong>
        </div>
        <div>
          <small>Public credit</small>
          <strong>
            {p.credits.length === ROLES.length
              ? "All roles"
              : p.credits.length
                ? p.credits.map((role) => ROLE_NAMES[role]).join(", ")
                : "No roles"}
            {p.community ? " + studio" : ""}
          </strong>
        </div>
      </div>
      {impact(p)}
      <details className="simple-plan-details">
        <summary>See every teammate’s before and after payout</summary>
        {people(p)}
      </details>
      {p.rationale && (
        <p className="simple-reason">
          <strong>Why:</strong> {p.rationale}
        </p>
      )}
      <details className="simple-plan-details">
        <summary>Exact role percentages</summary>
        <h3>Money</h3>
        <ShareBars shares={p.revenue} />
        <h3>Decision power</h3>
        <ShareBars shares={p.control} control />
      </details>
    </>
  );
  const suggestions = Object.entries(r.suggestions);
  const suggestionLink =
    facilitator && suggestions.length > 0 && !r.submitted ? (
      <div className="suggestion-notice">
        <strong>
          {suggestions.length} teammate suggestion
          {suggestions.length === 1 ? "" : "s"} received
        </strong>
        <TaskLink to="approvals">Review suggestions →</TaskLink>
      </div>
    ) : null;
  const privateReview = (
    <>
      <p className="simple-plan-state">
        {facilitator
          ? "Private plan · share to start voting"
          : "Private suggestion · does not change the shared plan"}
      </p>
      {steps(3)}
      {summary(draft)}
      <p className="simple-instruction">
        {facilitator
          ? "Happy with this plan? Share it below. To change a rule, choose a section."
          : "Happy with your suggestion? Send it below. To change a rule, choose a section."}
      </p>
      <TaskLink to="start">Choose another plan</TaskLink>
      <TaskLink to="guide">Compare possible plans</TaskLink>
      <details className="simple-plan-details">
        <summary>What changed?</summary>
        <ChangeSummary before={r.draft} after={draft} />
      </details>
      {!valid && (
        <p role="alert">
          Money and control must each total 100%. Select a split or adjust a
          custom percentage to balance it.
        </p>
      )}
      {stale && (
        <div role="alert" className="simple-update">
          The shared plan changed.{" "}
          <button onClick={discard}>Load latest shared plan</button>
          <button
            onClick={() => {
              setBaseline(r.draft.revision);
              writePrivateDraft(key, draft, r.draft.revision);
            }}
          >
            Keep my edits against latest version
          </button>
        </div>
      )}
    </>
  );
  const sharedReview = (
    <>
      <div className="simple-review-status">
        <strong>
          {r.submitted
            ? "Your studio proposal is submitted ✓"
            : r.draft.revision === 0
              ? "Starting plan · ready for discussion"
              : "Shared plan · ready for voting"}
        </strong>
        <small>
          Version {r.draft.revision} · Facilitator:{" "}
          {members.find((p) => p.id === r.facilitatorId)?.alias}
        </small>
        <div className="simple-review-votes">
          <strong>
            {r.approvals.length} of {members.length} approved ·{" "}
            {majority
              ? "majority reached"
              : `${required - r.approvals.length} more needed`}
          </strong>
          <progress
            max={required}
            value={Math.min(required, r.approvals.length)}
            aria-label="Approvals toward majority"
          />
        </div>
        <small>
          {r.submitted
            ? "Wait for the host to show the class results."
            : hasApproved
              ? facilitator && r.approvals.length >= required
                ? "Majority reached. Submit the plan."
                : "Your approval is saved. Wait for the studio."
              : r.draft.revision === 0
                ? `${facilitatorName} is choosing a plan. Suggest a change while you wait.`
                : "Check the money, control and credit below, then vote."}
        </small>
      </div>
      {!facilitator && r.draft.revision === 0 && !r.submitted && (
        <TaskLink to="revenue">Suggest my own changes →</TaskLink>
      )}
      {sharedUpdate && !r.submitted && (
        <details className="simple-update">
          <summary>
            Shared plan changed · version {sharedUpdate.before.revision} →{" "}
            {sharedUpdate.after.revision}
          </summary>
          <ChangeSummary
            before={sharedUpdate.before}
            after={sharedUpdate.after}
          />
        </details>
      )}
      {summary(r.draft)}
      {!r.submitted && (
        <TaskLink to="guide">Understand the three rules</TaskLink>
      )}
      {suggestionLink}
      {!r.submitted && (facilitator || r.draft.revision > 0) && (
        <div className="simple-review-footer-actions">
          <TaskLink to={facilitator ? "start" : "revenue"}>
            {facilitator ? "Edit our proposal" : "Suggest my own changes →"}
          </TaskLink>
          <TaskLink to="revision">Ask for a change</TaskLink>
        </div>
      )}
      <TaskLink to="approvals">Studio votes & suggestions</TaskLink>
    </>
  );
  const reviewFooter = r.submitted ? (
    <>
      <p className="simple-plan-state">Submitted · wait for the host</p>
      <TaskLink to="revision">Request a revision (reopens plan)</TaskLink>
    </>
  ) : privatePlan ? (
    <button
      className="primary"
      data-guide="true"
      disabled={locked || stale || !valid}
      onClick={() => void save()}
    >
      Share & approve my plan
    </button>
  ) : (
    <>
      {hasApproved && (
        <p className="simple-plan-state">You approved this version ✓</p>
      )}
      {!hasApproved && r.draft.revision > 0 && (
        <button
          className={
            facilitator && r.approvals.length >= required ? "" : "primary"
          }
          data-guide={r.approvals.length < required}
          disabled={locked}
          onClick={() => void approve(true)}
        >
          Approve shared proposal
        </button>
      )}
      {!facilitator && r.draft.revision === 0 && (
        <p className="simple-plan-state">
          Waiting for {facilitatorName} to share the plan
        </p>
      )}
      {facilitator && (hasApproved || majority) && (
        <button
          className="primary"
          data-guide={r.approvals.length >= required}
          disabled={locked || r.approvals.length < required}
          onClick={() => void submit()}
        >
          {practice ? "Submit & continue →" : "Submit studio proposal"}
        </button>
      )}
    </>
  );
  const feedback = (
    <p className="simple-plan-feedback" role="status">
      {message}
    </p>
  );
  return (
    <section className="redesign-workspace simple-redesign">
      <TaskFlow
        key={route.count + ":" + r.submitted}
        initial={r.submitted ? "review" : route.id}
        label="Build a fairer industry"
        compactIntro
        hideMenu
        hideNavigation={facilitator}
        homeLabel="Shared plan"
        screens={[
          {
            id: "review",
            title: privatePlan
              ? "Review and share our plan"
              : "Review your studio’s plan",
            content: (
              <div className="simple-plan-card">
                {privatePlan ? privateReview : sharedReview}
                {feedback}
              </div>
            ),
            footer: reviewFooter,
          },
          ...(!r.submitted
            ? [
                {
                  id: "start",
                  title: facilitator
                    ? "Choose your studio’s plan"
                    : "Suggest a different plan",
                  content: (
                    <div className="simple-plan-card quick-plan">
                      <p className="simple-plan-state">
                        {" "}
                        {facilitator
                          ? "You’re the studio facilitator."
                          : "Your suggestion goes to the facilitator."}{" "}
                      </p>
                      <p>
                        Pick a complete plan or build your own. All three credit
                        everyone; you can change any rule before sharing.
                      </p>
                      {suggestionLink}
                      <div className="quick-plan-options">
                        <button onClick={() => quickPlan("equal")}>
                          <strong>Share equally</strong>
                          <span>
                            Equal pay per person · shared decisions · reuse with
                            credit
                          </span>
                        </button>
                        <button onClick={() => quickPlan("creator")}>
                          <strong>Creator-led</strong>
                          <span>
                            40% to the melody creator · they decide · ask
                            permission to reuse
                          </span>
                        </button>
                        <button onClick={() => quickPlan("open")}>
                          <strong>Open community</strong>
                          <span>
                            Equal pay per role · open decisions and reuse
                          </span>
                        </button>
                      </div>
                      <TaskLink to="guide">
                        Compare plans before choosing
                      </TaskLink>
                      <TaskLink to="revenue">Build my own plan →</TaskLink>
                    </div>
                  ),
                },
                {
                  id: "guide",
                  title: "Three rules, three different choices",
                  content: (
                    <div className="simple-plan-card plan-guide">
                      <p>
                        Same track and award. Change who benefits without
                        changing the music.
                      </p>
                      <div className="rule-explainer">
                        <strong>1 · Money</strong>
                        <span>
                          Who receives the studio’s earnings? Pay can be equal,
                          role-based or custom.
                        </span>
                      </div>
                      <div className="rule-explainer">
                        <strong>2 · Control</strong>
                        <span>
                          Who gets a say when someone wants to use or change the
                          track? Reuse rules decide whether permission is
                          needed.
                        </span>
                      </div>
                      <div className="rule-explainer">
                        <strong>3 · Credit</strong>
                        <span>
                          Whose contribution is named publicly? Credit can be
                          given even when someone earns $0.
                        </span>
                      </div>
                      <h3>Compare complete plans</h3>
                      <p>
                        These previews do not change your draft. Choose one only
                        if you want to use it.
                      </p>
                      {(["equal", "creator", "open"] as const).map((id) => {
                        const plan = buildPlan(id);
                        const amounts = largestRemainder(
                          example,
                          ROLES.map((role) => plan.revenue[role]),
                        );
                        const yours =
                          personal?.roles.reduce(
                            (sum, role) => sum + amounts[ROLES.indexOf(role)],
                            0,
                          ) ?? 0;
                        return (
                          <article key={id} className="plan-compare-option">
                            <h3>
                              {id === "equal"
                                ? "Share equally"
                                : id === "creator"
                                  ? "Creator-led"
                                  : "Open community"}
                            </h3>
                            <p>
                              Your proposed payout:{" "}
                              <strong>{dollars(yours)}</strong>
                            </p>
                            <p>
                              {selected(plan, true)?.[1]} ·{" "}
                              {accessLabels[plan.access]} · All roles credited
                            </p>
                            <ShareBars shares={plan.revenue} />
                            <button onClick={() => quickPlan(id)}>
                              {facilitator ? "Use" : "Suggest"}{" "}
                              {id === "equal"
                                ? "equal plan"
                                : id === "creator"
                                  ? "creator-led plan"
                                  : "open plan"}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  ),
                  footer: (
                    <TaskLink
                      to={
                        !facilitator && dirty
                          ? "suggest"
                          : facilitator && !r.draft.revision && !dirty
                            ? "start"
                            : "review"
                      }
                    >
                      Back without changing my draft
                    </TaskLink>
                  ),
                },
                {
                  id: "revenue",
                  title: "1 · Who gets paid?",
                  content: (
                    <div className="simple-plan-card">
                      {steps(0)}
                      {status}
                      {suggestionLink}
                      <p className="simple-instruction">
                        Pick a money split. See each person's new payout
                        instantly.
                      </p>
                      {options(false)}
                      {people(draft)}
                      {custom(false)}
                    </div>
                  ),
                  footer: (
                    <TaskLink to="control" primary guide>
                      Next: choose control →
                    </TaskLink>
                  ),
                },
                {
                  id: "control",
                  title: "2 · Who decides?",
                  content: (
                    <div className="simple-plan-card">
                      {steps(1)}
                      <p className="simple-instruction">
                        Pick who can make decisions about the track. Then choose
                        the reuse rule.
                      </p>
                      {options(true)}
                      <div className="current-control">
                        <strong>Decision power in your draft</strong>
                        <ShareBars shares={draft.control} control />
                      </div>
                      {reuse}
                      {custom(true)}
                    </div>
                  ),
                  footer: (
                    <TaskLink to="credit" primary guide>
                      Next: choose credit →
                    </TaskLink>
                  ),
                },
                {
                  id: "credit",
                  title: "3 · Who gets credited?",
                  content: (
                    <div className="simple-plan-card">
                      {steps(2)}
                      <p className="simple-instruction">
                        Choose whose names appear on the release, even if they
                        earn $0.
                      </p>
                      {credit}
                      <div className="rule-explainer">
                        <strong>Public credit preview</strong>
                        <span>
                          {draft.credits.length
                            ? draft.credits
                                .map((role) => ROLE_NAMES[role])
                                .join(" · ")
                            : "No individual roles"}
                          {draft.community ? " · Studio/community" : ""}
                        </span>
                      </div>
                    </div>
                  ),
                  footer: (
                    <TaskLink
                      to={facilitator ? "review" : "suggest"}
                      primary
                      guide
                    >
                      {facilitator
                        ? "Review our plan →"
                        : "Review my suggestion →"}
                    </TaskLink>
                  ),
                },
                ...(!facilitator
                  ? [
                      {
                        id: "suggest",
                        title: "Review your suggestion",
                        content: (
                          <div className="simple-plan-card">
                            {privateReview}
                            {feedback}
                          </div>
                        ),
                        footer: (
                          <button
                            className="primary"
                            data-guide="true"
                            disabled={locked || stale || !valid}
                            onClick={() => void save()}
                          >
                            Send my suggestion
                          </button>
                        ),
                      },
                    ]
                  : []),
              ]
            : []),
          {
            id: "revision",
            title: "What should change?",
            content: (
              <div className="simple-plan-card">
                <p>
                  Choose a topic. This withdraws your approval and reopens the
                  plan if it was submitted.
                </p>
                <div className="simple-choice-grid">
                  {["Money", "Control", "Credit"].map((topic) => (
                    <button
                      key={topic}
                      disabled={locked}
                      onClick={() => void approve(false, topic)}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
                {feedback}
              </div>
            ),
            footer: <TaskLink to="review">Back to proposal</TaskLink>,
          },
          {
            id: "approvals",
            title: "Studio votes & suggestions",
            content: (
              <div className="simple-plan-card">
                <p>
                  Each player approves the current version. New shared edits
                  reset earlier votes.
                </p>
                {members.map((person) => (
                  <div className="simple-vote-row" key={person.id}>
                    <span>{person.alias}</span>
                    <strong>
                      {r.approvals.includes(person.id)
                        ? "Approved ✓"
                        : r.requests.includes(person.id)
                          ? "Change requested"
                          : "Reviewing"}
                    </strong>
                  </div>
                ))}
                {suggestions.map(([id, suggestion]) => (
                  <section className="simple-suggestion" key={id}>
                    <h3>
                      Suggestion from{" "}
                      {members.find((p) => p.id === id)?.alias || "a teammate"}
                    </h3>
                    <ChangeSummary before={r.draft} after={suggestion} />
                    {facilitator && !r.submitted && (
                      <button
                        className="primary"
                        onClick={() => {
                          edit({ ...suggestion, revision: r.draft.revision });
                          jump("review");
                        }}
                      >
                        Adopt suggestion & review
                      </button>
                    )}
                  </section>
                ))}
                {dirty && !r.submitted && (
                  <button onClick={discard}>Discard private changes</button>
                )}
                {feedback}
              </div>
            ),
            footer: (
              <TaskLink to="review" primary>
                Back to proposal
              </TaskLink>
            ),
          },
        ]}
      />
    </section>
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
    return <ProposalGallery view={view} send={send} host={host} />;
  if (!view.aggregate)
    return (
      <section className="panel">
        <h1>No combined model yet.</h1>
        <p>No valid submitted proposals are available.</p>
        {host && (
          <button onClick={() => void send("redesign.reopen")}>
            Reopen redesign
          </button>
        )}
      </section>
    );
  if (view.stage === "aggregate") return <AggregateModel view={view} />;
  return <Comparison view={view} />;
}
function ProposalGallery({
  view,
  send,
  host,
}: {
  view: RoomView;
  send: Send;
  host: boolean;
}) {
  const [index, setIndex] = useState(() =>
      Math.max(
        0,
        view.studios.findIndex(
          (s) =>
            s.id ===
            view.players.find((p) => p.id === view.me.playerId)?.studioId,
        ),
      ),
    ),
    [dimension, setDimension] = useState("money");
  const studio = view.studios[Math.min(index, view.studios.length - 1)];
  const proposal =
    studio?.redesign?.final ||
    (studio?.redesign?.submitted ? studio.redesign.draft : undefined);
  return (
    <section className="proposal-gallery">
      <div className="section-intro">
        <span className="eyebrow">Every studio has a voice</span>
        <h1>All studio proposals.</h1>
        <p>
          Explore money, control and credit for each studio. Compare their
          choices before the host combines them.
        </p>
      </div>
      <div className="gallery-pagination">
        <button disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          ← Previous studio
        </button>
        <span>
          {index + 1}/{view.studios.length}
        </span>
        <button
          disabled={index >= view.studios.length - 1}
          onClick={() => setIndex((i) => i + 1)}
        >
          Next studio →
        </button>
      </div>
      <section className="panel">
        <h2>{studio?.name}</h2>
        {proposal ? (
          <>
            <div className="tabs" aria-label="Proposal topic">
              {[
                ["money", "Money"],
                ["control", "Control"],
                ["credit", "Credit"],
              ].map(([id, title]) => (
                <button
                  key={id}
                  className={dimension === id ? "selected" : ""}
                  aria-pressed={dimension === id}
                  onClick={() => setDimension(id)}
                >
                  {title}
                </button>
              ))}
            </div>
            {dimension === "money" ? (
              <ShareBars shares={proposal.revenue} />
            ) : dimension === "control" ? (
              <>
                <ShareBars shares={proposal.control} control />
                <p>Reuse rule: {accessLabels[proposal.access]}</p>
              </>
            ) : (
              <>
                <p>
                  {proposal.credits
                    .map((role) => ROLE_NAMES[role])
                    .join(" · ") || "No roles credited"}
                </p>
                {proposal.community && <p>Studio/community acknowledged ✓</p>}
                {proposal.rationale && <p>{proposal.rationale}</p>}
              </>
            )}
            <p className="caption">
              {studio.redesign?.unresolved
                ? "Submitted with unresolved consensus"
                : "Studio proposal submitted"}
            </p>
          </>
        ) : (
          <p>{studio?.redesign?.excludedReason || "Not submitted"}</p>
        )}
      </section>
      <details>
        <summary>Choose another studio</summary>
        <div className="button-row">
          {view.studios.map((s, i) => (
            <button key={s.id} onClick={() => setIndex(i)}>
              {s.name}
              {s.redesign?.submitted ? " ✓" : " · Missing"}
            </button>
          ))}
        </div>
      </details>
      {host && (
        <button onClick={() => void send("redesign.reopen")}>
          Return to redesign workspace
        </button>
      )}
    </section>
  );
}
function AggregateModel({ view }: { view: RoomView }) {
  const a = view.aggregate!;
  return (
    <section>
      <div className="section-intro">
        <span className="eyebrow">{a.count} studios · equal weight</span>
        <h1>Our new music industry.</h1>
        <p>
          Every submitted studio has the same weight, regardless of team size.
          This combined proposal is not unanimous agreement. Explore money,
          control and credit before comparing it with the original rules.
        </p>
      </div>
      <TaskFlow
        label="Our combined rules"
        screens={[
          {
            id: "money",
            title: "Who gets paid?",
            content: (
              <section className="panel">
                <ShareBars shares={a.revenue} />
                <TaskLink to="control" primary guide>
                  See control →
                </TaskLink>
              </section>
            ),
          },
          {
            id: "control",
            title: "Who controls reuse?",
            content: (
              <section className="panel">
                <ShareBars shares={a.control} control />
                <p>
                  Community control represents shared access in this fictional
                  model.
                </p>
                <TaskLink to="credit" primary guide>
                  See credit →
                </TaskLink>
              </section>
            ),
          },
          {
            id: "credit",
            title: "Who gets credited?",
            content: (
              <section className="panel">
                <div className="endorsements">
                  {ROLES.map((role) => (
                    <div key={role}>
                      <span>{ROLE_NAMES[role]}</span>
                      <strong>{a.creditPercent[role].toFixed(1)}%</strong>
                      <span>
                        {a.credits.includes(role)
                          ? "Included ✓"
                          : "Below threshold"}
                      </span>
                    </div>
                  ))}
                </div>
                <p>
                  A role is included when at least half of studios support it.
                  Community acknowledgment: {a.communityPercent.toFixed(1)}%.
                </p>
              </section>
            ),
          },
          {
            id: "method",
            title: "How we combined the proposals",
            description: "Equal studio weight, missing proposals and rounding",
            content: (
              <section className="panel">
                <p>
                  Each submitted studio contributes equally, regardless of team
                  size. Money and control are averaged separately and rounded to
                  exactly 100%. Credit uses a 50% inclusion threshold.
                </p>
                <p>
                  Reuse-policy choices:{" "}
                  {Object.entries(a.access)
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(" · ")}
                  . Ties show mixed preferences.
                </p>
                <p>
                  Excluded studios:{" "}
                  {a.excluded
                    .map((id) => view.studios.find((s) => s.id === id)?.name)
                    .join(", ") || "None"}
                  .
                </p>
                <details>
                  <summary>Exact calculation method</summary>
                  <p>
                    Arithmetic means use integer basis points. Largest-remainder
                    rounding preserves 10,000 basis points (100%) with
                    canonical-role tie breaks.
                  </p>
                </details>
              </section>
            ),
          },
        ]}
      />
    </section>
  );
}
function PayoutComparisonBars({
  before,
  after,
  total,
}: {
  before: number;
  after: number;
  total: number;
}) {
  return (
    <div className="payout-comparison-bars" aria-hidden="true">
      <div>
        <span>Before</span>
        <i>
          <b
            style={{
              width: (total ? Math.min(100, (before / total) * 100) : 0) + "%",
            }}
          />
        </i>
      </div>
      <div>
        <span>After</span>
        <i>
          <b
            style={{
              width: (total ? Math.min(100, (after / total) * 100) : 0) + "%",
            }}
          />
        </i>
      </div>
    </div>
  );
}
function Comparison({ view }: { view: RoomView }) {
  const me = view.players.find((p) => p.id === view.me.playerId);
  const [selected, setSelected] = useState(me?.studioId || "all");
  const aggregate = view.aggregate!;
  const studios =
    selected === "all"
      ? view.studios
      : view.studios.filter((s) => s.id === selected);
  const allocations = studios.flatMap((studio) =>
    (view.allocations?.[studio.id] || []).map((value) => ({
      ...value,
      studioId: studio.id,
    })),
  );
  const award = (id: string) =>
    view.results?.find((r) => r.studioId === id)?.prizeCents || 0;
  const total = view.results?.reduce((sum, r) => sum + r.prizeCents, 0) || 0;
  const shownTotal = studios.reduce((sum, s) => sum + award(s.id), 0);
  const roleAfter = ROLES.map(() => 0);
  for (const studio of studios) {
    const cents = largestRemainder(
      award(studio.id),
      ROLES.map((role) => aggregate.revenue[role]),
    );
    cents.forEach((value, i) => {
      roleAfter[i] += value;
    });
  }
  const roleCards = (
    <div className="comparison-cards">
      {ROLES.map((role, i) => (
        <article key={role} className="panel">
          <h3>{ROLE_NAMES[role]}</h3>
          <p>
            {dollars(role === "publishing" ? shownTotal : 0)} →{" "}
            <strong>{dollars(roleAfter[i])}</strong>
          </p>
          <PayoutComparisonBars
            before={role === "publishing" ? shownTotal : 0}
            after={roleAfter[i]}
            total={shownTotal}
          />
          <p>
            Control: {role === "publishing" ? "100%" : "0%"} →{" "}
            {pct(aggregate.control[role])} per studio
          </p>
          <p>Credit after: {aggregate.credits.includes(role) ? "Yes" : "No"}</p>
        </article>
      ))}
    </div>
  );
  return (
    <section className="comparison-workspace">
      <div className="section-intro">
        <span className="eyebrow">Same music. Different rules.</span>
        <h1>Before vs after.</h1>
        <p>
          The total fictional award remains {dollars(total)}. Only its
          distribution changes.
        </p>
      </div>
      {view.studios.length > 1 && (
        <label>
          Studio comparison
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="all">All studios · overall totals</option>
            {view.studios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === me?.studioId ? " · Your studio" : ""}
                {award(s.id) > 0 ? " · Award-winning" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <TaskFlow
        label="Compare the systems"
        screens={[
          {
            id: "outcomes",
            title:
              me?.studioId === selected
                ? "What changes for your studio?"
                : "What changes under our rules?",
            content: (
              <>
                {view.me.kind === "projector" ? (
                  roleCards
                ) : (
                  <div className="comparison-cards">
                    {allocations
                      .sort(
                        (a, b) =>
                          Number(b.playerId === me?.id) -
                          Number(a.playerId === me?.id),
                      )
                      .map((a) => (
                        <article
                          key={a.playerId}
                          className={`panel ${a.playerId === me?.id ? "personal-result" : ""}`}
                        >
                          <span className="eyebrow">
                            {
                              view.studios.find((s) => s.id === a.studioId)
                                ?.name
                            }
                          </span>
                          <h3>
                            {view.players.find((p) => p.id === a.playerId)
                              ?.alias || "Participant"}
                            {a.playerId === me?.id ? " · You" : ""}
                          </h3>
                          <p>
                            {a.roles
                              .map((role) => ROLE_NAMES[role])
                              .join(" + ")}
                          </p>
                          <div className="comparison-payout">
                            <div>
                              <span>Original payout</span>
                              <strong>{dollars(a.beforeCents)}</strong>
                            </div>
                            <div>
                              <span>New payout</span>
                              <strong>{dollars(a.afterCents)}</strong>
                            </div>
                          </div>
                          <PayoutComparisonBars
                            before={a.beforeCents}
                            after={a.afterCents}
                            total={award(a.studioId)}
                          />
                          <p
                            className={
                              a.afterCents > a.beforeCents
                                ? "payout-gain"
                                : a.afterCents < a.beforeCents
                                  ? "payout-loss"
                                  : "payout-unchanged"
                            }
                          >
                            {a.afterCents === a.beforeCents
                              ? "No payout change"
                              : a.afterCents > a.beforeCents
                                ? "+" +
                                  dollars(a.afterCents - a.beforeCents) +
                                  " more"
                                : dollars(a.beforeCents - a.afterCents) +
                                  " less"}
                          </p>
                          <p>
                            Control: {pct(a.beforeControl)} →{" "}
                            {pct(a.afterControl)}
                          </p>
                          <p>
                            Credit: {a.beforeCredit ? "Yes" : "No"} →{" "}
                            {a.afterCredit ? "Yes" : "No"}
                          </p>
                        </article>
                      ))}
                  </div>
                )}
                <p className="notice">
                  Actual fictional awards shown: {dollars(shownTotal)}.
                  Nonwinning studios remain $0 before and after.
                </p>
                <div className="button-row">
                  <TaskLink to="table">
                    See exact person-by-person amounts →
                  </TaskLink>
                  <TaskLink to="rules">Compare the rules →</TaskLink>
                </div>
              </>
            ),
          },
          {
            id: "roles",
            title: "Compare responsibility totals",
            description: "Six comparable roles across different team sizes",
            content: (
              <>
                {roleCards}
                <p>
                  Combined-role members receive the sum of their
                  responsibilities. Community/open control:{" "}
                  {pct(aggregate.control.common)} per studio, separately from
                  people and money.
                </p>
              </>
            ),
          },
          {
            id: "rules",
            title: "Compare the rules",
            description: "Money, control and credit stay independent",
            content: (
              <>
                <section className="panel">
                  <h3>Original system</h3>
                  <p>
                    Publisher · 100% of fictional revenue and registered
                    control. Credit was a separate choice.
                  </p>
                </section>
                <section className="panel">
                  <h3>Our combined system</h3>
                  <ShareBars shares={aggregate.revenue} />
                  <p>
                    Common/open control: {pct(aggregate.control.common)}. This
                    is never a payee.
                  </p>
                </section>
              </>
            ),
          },
          {
            id: "table",
            title: "Detailed person-by-person comparison",
            description: "Exact amounts, changes, control and credit",
            content: (
              <div className="table-scroll payout-table">
                <table>
                  <caption>
                    {selected === "all" ? "All studios" : studios[0]?.name} ·
                    actual fictional awards {dollars(shownTotal)}
                  </caption>
                  <thead>
                    <tr>
                      <th>Contribution roles</th>
                      <th>Before</th>
                      <th>After</th>
                      <th>Change</th>
                      <th>Control</th>
                      <th>Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((a) => (
                      <tr key={a.playerId}>
                        <th>
                          {view.me.kind === "projector"
                            ? ""
                            : view.players.find((p) => p.id === a.playerId)
                                ?.alias}
                          {view.me.kind !== "projector" && " · "}
                          {a.roles.map((role) => ROLE_NAMES[role]).join(" + ")}
                        </th>
                        <td data-label="Before">{dollars(a.beforeCents)}</td>
                        <td data-label="After">{dollars(a.afterCents)}</td>
                        <td data-label="Change">
                          {dollars(a.afterCents - a.beforeCents)}
                        </td>
                        <td data-label="Control">
                          {pct(a.beforeControl)} → {pct(a.afterControl)}
                        </td>
                        <td data-label="Credit">
                          {a.beforeCredit ? "Yes" : "No"} →{" "}
                          {a.afterCredit ? "Yes" : "No"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Money conserved</th>
                      <td data-label="Before">
                        {dollars(
                          allocations.reduce(
                            (sum, a) => sum + a.beforeCents,
                            0,
                          ),
                        )}
                      </td>
                      <td data-label="After">
                        {dollars(
                          allocations.reduce((sum, a) => sum + a.afterCents, 0),
                        )}
                      </td>
                      <td colSpan={3}>Same actual award totals.</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
