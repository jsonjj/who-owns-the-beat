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
const presetLabels: Record<string, string> = {
  roles: "Equal roles",
  people: "Equal people",
  creator: "More to the melody creator",
  publisher: "Publisher takes 100%",
  "control-creator": "Original creator",
  "control-collective": "All contributors",
  "control-open": "Community / open",
  "control-publisher": "Publisher",
};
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
  const recovered = readPrivateDraft<Proposal>(key, r?.draft.revision ?? 0);
  const [draft, setDraft] = useState<Proposal | undefined>(
    recovered ?? r?.draft,
  );
  const [dirty, setDirty] = useState(!!recovered);
  const [baseline, setBaseline] = useState(r?.draft.revision ?? 0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const [checked, setChecked] = useState<string[]>([]);
  const [previewPreset, setPreviewPreset] = useState("");
  const [reuseReviewed, setReuseReviewed] = useState(false);
  const [applied, setApplied] = useState<{
    label: string;
    before: Proposal;
    after: Proposal;
    control: boolean;
  }>();
  const previousShared = useRef(r?.draft);
  const [sharedUpdate, setSharedUpdate] = useState<{
    before: Proposal;
    after: Proposal;
  }>();
  const activeStep = useRef(
    r?.facilitatorId === view.me.playerId ? "revenue" : "review",
  );
  useEffect(() => {
    if (!r) return;
    const previous = previousShared.current;
    if (previous && previous.revision !== r.draft.revision)
      setSharedUpdate({ before: previous, after: r.draft });
    previousShared.current = r.draft;
  }, [r?.draft.revision]);
  useEffect(() => {
    if (previewPreset)
      document
        .querySelector<HTMLElement>(".redesign-workspace .task-pages")
        ?.scrollTo(0, 0);
  }, [previewPreset]);
  useEffect(() => {
    if (r && !dirty) {
      setDraft(r.draft);
      setBaseline(r.draft.revision);
    }
  }, [r?.draft.revision]);
  if (!r || !draft)
    return (
      <section className="panel">
        <h2>Redesign the rules together.</h2>
        <p>The host will open your studio proposal.</p>
      </section>
    );
  const facilitator = r.facilitatorId === view.me.playerId;
  const members = studio.members
    .map((id) => view.players.find((p) => p.id === id))
    .filter((p) => !!p);
  const required = Math.floor(members.length / 2) + 1;
  const revenueTotal = Object.values(draft.revenue).reduce((a, b) => a + b, 0),
    controlTotal = Object.values(draft.control).reduce((a, b) => a + b, 0);
  const valid =
    revenueTotal === 10000 &&
    controlTotal === 10000 &&
    [...Object.values(draft.revenue), ...Object.values(draft.control)].every(
      (v) => Number.isInteger(v) && v >= 0 && v <= 10000,
    );
  const prize =
    view.results?.find((result) => result.studioId === studio.id)?.prizeCents ||
    0;
  const example = prize || 150000;
  const suggestions = Object.keys(r.suggestions).length;
  const hasApproved = r.approvals.includes(view.me.playerId || "");
  const suggestedReview =
    facilitator && suggestions > 0 && !r.submitted ? (
      <div className="suggestion-notice">
        <strong>
          {suggestions} teammate suggestion{suggestions === 1 ? "" : "s"}{" "}
          received
        </strong>
        <TaskLink to="approvals" guide>
          Review suggestions →
        </TaskLink>
      </div>
    ) : null;
  const edit = (next: Proposal) => {
    if (!dirty) setBaseline(r.draft.revision);
    setDraft(next);
    setDirty(true);
    setMessage("");
    writePrivateDraft(key, next, dirty ? baseline : r.draft.revision);
  };
  const review = (id: string) =>
    setChecked((values) => Array.from(new Set([...values, id])));
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ack = await send(
        facilitator ? "redesign.save" : "redesign.suggest",
        { proposal: draft },
        baseline,
      );
      if (!ack.ok) {
        setMessage(ack.error || "Could not share your plan");
        return;
      }
      setDirty(false);
      clearPrivateDraft(key);
      setBaseline(facilitator ? baseline + 1 : baseline);
      if (facilitator) {
        const approved = await send(
          "redesign.approve",
          { approve: true },
          baseline + 1,
        );
        setMessage(
          approved.ok
            ? "Shared and approved by you. Ask your studio to review this version."
            : approved.error || "Shared; review before approving",
        );
      } else setMessage("Suggestion sent to your facilitator ✓");
    } finally {
      setBusy(false);
    }
  };
  const people = (proposal: Proposal, expanded = false) => {
    const weights = ROLES.map((role) => proposal.revenue[role]);
    const balanced =
      weights.every((n) => Number.isInteger(n) && n >= 0) &&
      weights.reduce((sum, n) => sum + n, 0) === 10000;
    const payouts = balanced ? largestRemainder(example, weights) : [];
    return (
      <details className="person-payouts" open={expanded || undefined}>
        <summary>
          {expanded
            ? "Payouts by person · live preview"
            : prize
              ? "See payouts by person"
              : "See example payouts"}
        </summary>
        <div className="person-shares">
          <p className="caption">
            {prize
              ? "Your studio’s fictional award"
              : "Example only · hypothetical award"}
            : {dollars(example)}
          </p>
          {!balanced && (
            <p className="caption">
              Balance the allocation to 100% to see payouts.
            </p>
          )}
          {balanced &&
            members.map((person) => (
              <div key={person.id}>
                <span>
                  {person.alias}
                  <small>
                    {person.roles.map((role) => ROLE_NAMES[role]).join(" + ")}
                  </small>
                </span>
                <strong>
                  {dollars(
                    person.roles.reduce(
                      (sum, role) => sum + payouts[ROLES.indexOf(role)],
                      0,
                    ),
                  )}
                  <small>
                    {pct(
                      person.roles.reduce(
                        (sum, role) => sum + proposal.revenue[role],
                        0,
                      ),
                    )}
                  </small>
                </strong>
              </div>
            ))}
        </div>
      </details>
    );
  };
  const isPreview = (control: boolean) =>
    !!previewPreset && previewPreset.startsWith("control-") === control;
  const steps = (active: number) => (
    <ol className="plan-steps" aria-label="Proposal steps">
      {["Money", "Control", "Credit", "Review"].map((label, i) => (
        <li key={label} aria-current={active === i ? "step" : undefined}>
          <TaskLink
            to={
              [
                "revenue",
                "control",
                "credit",
                facilitator || (!dirty && active === 3) ? "review" : "suggest",
              ][i]
            }
          >
            {i + 1} {label}
            {checked.includes(["revenue", "control", "credit"][i]) &&
            i !== active
              ? " ✓"
              : ""}
          </TaskLink>
        </li>
      ))}
    </ol>
  );
  const preview = preset(previewPreset, studio, view, draft);
  const proposedCash = isPreview(false)
    ? largestRemainder(
        example,
        ROLES.map((role) => preview.revenue[role]),
      )
    : [];
  const presetActions = (control: boolean) =>
    isPreview(control) ? (
      <div className="action-dock">
        <button onClick={() => setPreviewPreset("")}>
          Keep current allocation
        </button>
        <button
          className="primary"
          data-guide="true"
          onClick={() => {
            const next = preset(previewPreset, studio, view, draft);
            if (control) setReuseReviewed(false);
            setApplied({
              label: presetLabels[previewPreset],
              before: draft,
              after: next,
              control,
            });
            edit(next);
            setPreviewPreset("");
            document
              .querySelector<HTMLElement>(".redesign-workspace .task-pages")
              ?.scrollTo(0, 0);
          }}
        >
          Use this allocation
        </button>
      </div>
    ) : (
      <TaskLink
        to={control ? "credit" : "control"}
        primary
        guide={control ? reuseReviewed : applied?.control === false}
      >
        {control ? "Next: choose credit →" : "Next: choose control →"}
      </TaskLink>
    );
  const presets = (control: boolean) => (
    <div className="panel">
      {steps(control ? 1 : 0)}
      {!control && !isPreview(control) && (
        <>
          <p className="task-guidance">
            {facilitator
              ? "You are the facilitator. Build the studio’s plan, share it, then ask teammates to approve."
              : "You are editing a private suggestion. Nothing changes for your studio until the facilitator shares a new plan."}
          </p>
          {suggestedReview}
        </>
      )}
      {!isPreview(control) && (
        <>
          <p className="plan-brief">
            {control ? (
              "Choose who decides how the track is used. Set a separate reuse rule below."
            ) : (
              <>
                {prize ? (
                  <>Split your studio's {dollars(prize)} fictional award.</>
                ) : (
                  <>
                    Your studio earned $0. Try a hypothetical {dollars(example)}{" "}
                    payout to compare the rules.
                  </>
                )}{" "}
                Preview a split or set your own.
              </>
            )}
          </p>
          <p className="plan-edit-state">
            <strong>
              {dirty
                ? "Private draft · not shared"
                : facilitator
                  ? r.draft.revision === 0
                    ? "Starting plan · edit then share"
                    : `Shared version ${r.draft.revision} · edit to revise`
                  : "Private suggestion · edit then send"}
            </strong>
          </p>
        </>
      )}
      {!isPreview(control) && applied?.control === control && (
        <div className="plan-applied" role="status">
          <strong>✓ Applied: {applied.label}</strong>
          <p>
            {control
              ? "Decision power updated. Now review the separate reuse rule."
              : "Private draft updated. Continue when ready."}
          </p>
          {control && (
            <button
              data-guide={!reuseReviewed}
              onClick={(e) => {
                const rule = e.currentTarget
                  .closest("[data-task-screen]")
                  ?.querySelector<HTMLElement>(".reuse-rule");
                rule?.scrollIntoView({ block: "center", behavior: "instant" });
                rule?.querySelector("select")?.focus({ preventScroll: true });
              }}
            >
              Review reuse rule ↓
            </button>
          )}
          <ChangeSummary before={applied.before} after={applied.after} />
        </div>
      )}
      {!isPreview(control) && (
        <h3>
          {control
            ? "A · Who has decision power?"
            : "Choose how to split the money"}
        </h3>
      )}
      {!isPreview(control) && (
        <div className="preset-choices">
          {(control
            ? [
                ["control-creator", "Original creator"],
                ["control-collective", "All contributors"],
                ["control-open", "Community / open"],
                ["control-publisher", "Publisher"],
              ]
            : [
                ["roles", "Equal roles"],
                ["people", "Equal people"],
                ["creator", "More to the melody creator"],
                ["publisher", "Publisher takes 100%"],
              ]
          ).map(([id, label]) => (
            <button
              key={id}
              aria-label={label}
              aria-pressed={previewPreset === id}
              onClick={() => setPreviewPreset(id)}
            >
              {label}
              <small>
                {
                  {
                    roles: "Same amount per role",
                    people: "Same total per person",
                    creator: "40% for melody, 60% for the rest",
                    publisher: "Other roles receive nothing",
                    "control-creator": "Melody creator decides",
                    "control-collective": "Equal say for every role",
                    "control-open": "100% shared control",
                    "control-publisher": "Publisher decides",
                  }[id]
                }
              </small>
            </button>
          ))}
        </div>
      )}
      {!isPreview(control) && (
        <TaskLink to={control ? "control-custom" : "revenue-custom"}>
          Set my own percentages
        </TaskLink>
      )}
      {control && !isPreview(control) && (
        <label className="reuse-rule">
          B · Reuse policy
          <select
            aria-label="Reuse policy"
            onFocus={() => setReuseReviewed(true)}
            value={draft.access}
            onChange={(e) =>
              edit({ ...draft, access: e.target.value as Proposal["access"] })
            }
          >
            <option value="permission">Ask permission</option>
            <option value="attribution">Reuse with credit</option>
            <option value="open">Open reuse</option>
          </select>
          <small className="rule-example">
            {
              {
                permission: "Anyone sampling your track must ask first.",
                attribution: "Anyone can sample it if they name the creators.",
                open: "Anyone can sample it without asking or giving credit.",
              }[draft.access]
            }
          </small>
        </label>
      )}
      {isPreview(control) && (
        <div className="preset-preview">
          <h3>Preview: {presetLabels[previewPreset]}</h3>
          <p className="plan-edit-state">
            <strong>Preview only · not applied</strong>
          </p>
          <p>
            {Object.entries(control ? preview.control : preview.revenue).every(
              ([k, v]) =>
                v ===
                (control ? draft.control : draft.revenue)[k as keyof Shares],
            )
              ? "This matches your current split. Keep it or try another option."
              : "Before → proposed. The white tick marks the old share."}{" "}
            Tap “Use this allocation” to apply.
          </p>
          <div className="split-diff">
            {[...ROLES, ...(control ? ["common" as const] : [])].map((role) => {
              const before =
                role === "common"
                  ? draft.control.common
                  : control
                    ? draft.control[role]
                    : draft.revenue[role];
              const after =
                role === "common"
                  ? preview.control.common
                  : control
                    ? preview.control[role]
                    : preview.revenue[role];
              return (
                <div
                  key={role}
                  className={before !== after ? "split-changed" : ""}
                >
                  <span>
                    {role === "common" ? "Community" : ROLE_NAMES[role]}
                  </span>
                  <span>
                    {before !== after ? pct(before) + " → " : ""}
                    <b>{pct(after)}</b>
                  </span>
                  <div className="split-meter" aria-hidden="true">
                    <i style={{ width: pct(after) }} />
                    {before !== after && (
                      <span
                        style={{
                          left: pct(Math.max(0, Math.min(10000, before))),
                        }}
                      />
                    )}
                  </div>
                  {!control && role !== "common" && (
                    <strong className="proposed-cash">
                      {dollars(proposedCash[ROLES.indexOf(role)])}
                    </strong>
                  )}
                </div>
              );
            })}
          </div>
          {!control && (
            <>
              <p className="caption">
                Payouts use the displayed percentages. Rounding can leave a few
                cents between equal shares.
              </p>
              {people(preview, true)}
            </>
          )}
        </div>
      )}
      <p className="caption">
        {control
          ? "Control does not change payouts. Set the reuse rule separately."
          : "With equal roles, someone doing two jobs gets two shares. With equal people, they get one."}
      </p>
      {!(previewPreset && previewPreset.startsWith("control-") === control) && (
        <>
          <h3>Current allocation</h3>
          <p className="caption">
            {dirty
              ? "Your private draft"
              : r.draft.revision === 0
                ? "Starting proposal: equal roles, not the original publisher-owned release"
                : `Shared version ${r.draft.revision}`}
          </p>
          <ShareBars
            shares={control ? draft.control : draft.revenue}
            control={control}
          />
          {!control && people(draft)}
        </>
      )}
    </div>
  );
  const custom = (control: boolean) => {
    const shares = control ? draft.control : draft.revenue;
    const total = control ? controlTotal : revenueTotal;
    const update = (role: string, percentage: number) => {
      const value = Math.max(
        0,
        Math.min(10000, Math.round(percentage * 100) || 0),
      );
      setApplied(undefined);
      const next = auto
        ? rebalance(shares, role as keyof typeof shares, value)
        : { ...shares, [role]: value };
      edit(
        control
          ? { ...draft, control: next as ControlShares }
          : { ...draft, revenue: next as Shares },
      );
    };
    return (
      <div className="panel custom-allocation">
        <p className="plan-brief">
          Drag a slider or type an exact percentage. With automatic balancing
          on, the other shares adjust to keep the total at 100%. Changes are
          private until you share your plan or send your suggestion.
        </p>
        <ShareBars shares={shares} control={control} />
        <div className="allocation-total" role="status">
          <strong>Allocated {pct(total)}</strong>
          <span>
            {total === 10000
              ? "✓ Ready to review"
              : total < 10000
                ? pct(10000 - total) + " left to allocate"
                : pct(total - 10000) + " over the limit"}
          </span>
          <progress
            max={10000}
            value={Math.min(total, 10000)}
            aria-label="Total allocation"
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          Automatically balance the other shares
        </label>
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
                className="allocation-slider"
                type="range"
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
          onClick={() => {
            setApplied(undefined);
            edit(
              control
                ? { ...draft, control: { ...r.draft.control } }
                : { ...draft, revenue: { ...r.draft.revenue } },
            );
          }}
        >
          Reset this split to the shared plan
        </button>
        {!control && people(draft, true)}
      </div>
    );
  };
  const reviewFooter = !r.submitted ? (
    <button
      className="primary"
      onClick={(e) => {
        const target = e.currentTarget
          .closest(".task-flow")
          ?.querySelector<HTMLElement>(
            "[data-task-screen]:not([hidden]) .consensus",
          );
        target?.scrollIntoView({ block: "start", behavior: "instant" });
        target
          ?.querySelector<HTMLElement>("button:not(:disabled)")
          ?.focus({ preventScroll: true });
      }}
    >
      Go to approval options ↓
    </button>
  ) : undefined;
  const sharedReview = (
    <>
      {facilitator && !r.submitted && steps(3)}
      {(!facilitator || r.submitted) && (
        <p className="form-step">
          {r.submitted
            ? "Submitted · shared version " + r.draft.revision
            : "Review the shared plan · version " + r.draft.revision}
        </p>
      )}
      {suggestedReview}
      <p className="plan-brief">
        {r.submitted
          ? "Your studio’s proposal has been submitted. Wait for the host to show the class results. If something needs changing, you can request a revision before the host advances."
          : practice
            ? "Check all three choices. If you made edits, share and approve them first. Submit to see the outcome."
            : facilitator
              ? "Review money, decision power, reuse and credit. Share your private changes to let the studio vote. A new version resets earlier votes. Submit once a majority approves."
              : "Your facilitator prepares the plan privately. Review the shared version below; you can suggest an alternative, request a change, or approve. Your facilitator submits after enough people agree."}
      </p>
      {!facilitator && !r.submitted && (
        <div className="plan-context">
          <strong>
            {r.draft.revision === 0
              ? "Starting proposal · your facilitator can revise it"
              : "Shared proposal · ready for your review"}
          </strong>
          <p>
            {r.draft.revision === 0
              ? "This equal-role starting point is a proposed alternative, not the original release's ownership or payouts."
              : "Edits are only visible when your facilitator shares a new version. Approval applies to this version only."}
          </p>
          <TaskLink to="revenue">Suggest my own changes →</TaskLink>
        </div>
      )}
      {!r.submitted && sharedUpdate && (
        <section
          className="panel plan-applied"
          role="status"
          key={sharedUpdate.after.revision}
        >
          <h3>
            Shared plan changed · version {sharedUpdate.before.revision} →{" "}
            {sharedUpdate.after.revision}
          </h3>
          <p>
            Here is what your facilitator changed. Review the new version before
            approving.
          </p>
          <ChangeSummary
            before={sharedUpdate.before}
            after={sharedUpdate.after}
          />
        </section>
      )}
      {!r.submitted && facilitator && dirty && (
        <section className="panel plan-context">
          <h3>Changes from the shared plan</h3>
          <ChangeSummary before={r.draft} after={draft} />
        </section>
      )}
      {!r.submitted && facilitator && dirty ? (
        <ProposalCard
          title="Your private changes · not shared yet"
          proposal={draft}
        />
      ) : (
        <ProposalCard
          title="Your studio’s shared proposal"
          proposal={r.draft}
          note={`Version ${r.draft.revision}${r.submitted ? " · Submitted ✓" : ""}`}
        />
      )}
      <section className="panel consensus">
        <h3>
          {r.submitted
            ? "Your studio proposal is submitted ✓"
            : dirty && facilitator
              ? "Share your changes first"
              : r.approvals.length >= required
                ? "Ready to submit"
                : `Waiting for ${Math.max(0, required - r.approvals.length)} more approval${required - r.approvals.length === 1 ? "" : "s"}`}
        </h3>
        <p>
          {r.approvals.length}/{required} approvals needed · Facilitator:{" "}
          {view.players.find((p) => p.id === r.facilitatorId)?.alias}
        </p>
        <progress
          max={required}
          value={Math.min(required, r.approvals.length)}
          aria-label="Approvals toward majority"
        />
        {r.submitted ? (
          <div className="submission-status">
            <strong>
              {hasApproved
                ? "You approved this version ✓"
                : "Studio majority reached ✓"}
            </strong>
            <p>
              Wait for the host to advance. Requesting a change will reopen this
              proposal.
            </p>
            <TaskLink to="revision">Request a revision (reopens plan)</TaskLink>
          </div>
        ) : !facilitator && hasApproved ? (
          <p className="task-guidance">
            Your approval is saved. Wait for your facilitator to submit, or
            request a change if needed.
          </p>
        ) : !facilitator && r.approvals.length >= required ? (
          <p className="task-guidance">
            The majority has approved. Your facilitator can submit now.
          </p>
        ) : null}
        {!r.submitted && !valid && dirty && (
          <p role="alert">
            Money and control must each total 100%. Open Plan options to correct
            the percentages.
          </p>
        )}
        {!r.submitted && dirty && facilitator && (
          <button
            className="primary"
            data-guide="true"
            disabled={busy || !valid || view.clock.paused}
            onClick={() => void save()}
          >
            Share & approve my plan
          </button>
        )}
        {!r.submitted && (!dirty || !facilitator) ? (
          <div className="button-row">
            <button
              className={hasApproved ? "approval-saved" : "primary"}
              data-guide={!hasApproved && !view.clock.paused}
              disabled={busy || view.clock.paused || hasApproved}
              onClick={async () => {
                const ack = await send(
                  "redesign.approve",
                  { approve: true },
                  r.draft.revision,
                );
                setMessage(
                  ack.ok
                    ? "Approved this shared version ✓"
                    : ack.error || "Could not approve",
                );
              }}
            >
              {r.approvals.includes(view.me.playerId || "")
                ? "You approved this version ✓"
                : "Approve shared proposal"}
            </button>
            <TaskLink to="revision">Ask for a change</TaskLink>
            {facilitator && (
              <button
                className="primary"
                data-guide={!r.submitted && r.approvals.length >= required}
                disabled={
                  dirty ||
                  r.submitted ||
                  r.approvals.length < required ||
                  view.clock.paused
                }
                onClick={async () => {
                  const ack = await send("redesign.submit");
                  setMessage(
                    ack.ok
                      ? "Studio proposal submitted ✓"
                      : ack.error || "Could not submit",
                  );
                  if (ack.ok) onComplete?.();
                }}
              >
                {practice ? "Submit & continue →" : "Submit studio proposal"}
              </button>
            )}
          </div>
        ) : null}
        {facilitator && !dirty && !r.submitted && (
          <TaskLink to="revenue">Edit our proposal</TaskLink>
        )}
        <p role="status">{message}</p>
        <TaskLink to="approvals">
          See approval details
          {suggestions
            ? ` · ${suggestions} suggestion${suggestions === 1 ? "" : "s"}`
            : ""}
        </TaskLink>
      </section>
    </>
  );
  return (
    <section className="redesign-workspace">
      <TaskFlow
        key={r.submitted ? "submitted" : "editing"}
        initial={r.submitted ? "review" : facilitator ? "revenue" : "review"}
        label="Build a fairer industry"
        menuText="Plan options"
        compactIntro
        homeLabel={
          facilitator && !r.submitted ? "Build our proposal" : "Shared proposal"
        }
        onChange={(id) => {
          setPreviewPreset("");
          if (
            ["revenue", "control", "credit"].includes(activeStep.current) &&
            activeStep.current !== id &&
            id !== "menu"
          )
            review(activeStep.current);
          if (id !== "menu") activeStep.current = id;
        }}
        screens={[
          ...(facilitator
            ? [
                {
                  id: "revenue",
                  title: "1 · Who gets paid?",
                  content: presets(false),
                  footer: presetActions(false),
                },
              ]
            : [
                {
                  id: "review",
                  title: r.submitted
                    ? "Submitted studio proposal"
                    : "Review your studio’s plan",
                  content: sharedReview,
                  footer: reviewFooter,
                },
              ]),
          ...(!facilitator
            ? [
                {
                  id: "revenue",
                  title: "Suggest a different money split",
                  description:
                    "Build a private suggestion for your facilitator",
                  content: presets(false),
                  footer: presetActions(false),
                },
              ]
            : []),
          {
            id: "control",
            title: "2 · Who controls the music?",
            content: presets(true),
            footer: presetActions(true),
          },
          {
            id: "credit",
            title: "3 · Who gets credited?",
            footer: (
              <TaskLink to={facilitator ? "review" : "suggest"} primary guide>
                {facilitator ? "Review our plan →" : "Review my suggestion →"}
              </TaskLink>
            ),
            content: (
              <div className="panel">
                {steps(2)}
                <p>
                  Check the roles to name publicly on the release. This changes
                  recognition only, so someone can get credit even if their
                  payout is zero.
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
                        onChange={(e) =>
                          edit({
                            ...draft,
                            credits: e.target.checked
                              ? [...draft.credits, role]
                              : draft.credits.filter((r) => r !== role),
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
                      onChange={(e) =>
                        edit({ ...draft, community: e.target.checked })
                      }
                    />
                    Our studio / community
                  </label>
                </div>
                <p>
                  Example credit:{" "}
                  {draft.credits.map((role) => ROLE_NAMES[role]).join(", ") ||
                    "No roles selected"}
                  {draft.community ? " · with our community" : ""}
                </p>
              </div>
            ),
          },
          ...(facilitator
            ? [
                {
                  id: "review",
                  title: r.submitted
                    ? "Submitted studio proposal"
                    : "Share and approve our plan",
                  content: sharedReview,
                  footer: reviewFooter,
                },
              ]
            : [
                {
                  id: "suggest",
                  title: "Send your suggestion",
                  content: (
                    <>
                      {steps(3)}
                      <div className="panel plan-context">
                        <h3>Your suggested changes</h3>
                        {baseline !== r.draft.revision && (
                          <p role="status">
                            The shared version changed while you edited. Compare
                            your suggestion with the latest version below before
                            sending.
                          </p>
                        )}
                        <ChangeSummary before={r.draft} after={draft} />
                        <p>
                          Sending this does not change the studio's shared plan.
                          Your facilitator can adopt it and share a new version.
                        </p>
                      </div>
                      <ProposalCard
                        proposal={draft}
                        title="Your private suggestion"
                      />
                      <button
                        className="primary"
                        data-guide="true"
                        disabled={busy || !valid || view.clock.paused}
                        onClick={() => void save()}
                      >
                        Send my suggestion
                      </button>
                      <p role="status">{message}</p>
                      <TaskLink to="review">Back to shared proposal</TaskLink>
                    </>
                  ),
                },
              ]),
          {
            id: "revenue-custom",
            title: "Set money percentages",
            content: custom(false),
            footer: (
              <>
                <p className="allocation-footer-status" role="status">
                  Money allocated: {pct(revenueTotal)}{" "}
                  {revenueTotal === 10000 ? "✓" : "· must total 100%"}
                </p>
                <TaskLink to="revenue" primary guide={revenueTotal === 10000}>
                  Review allocation →
                </TaskLink>
              </>
            ),
          },
          {
            id: "control-custom",
            title: "Set control percentages",
            content: custom(true),
            footer: (
              <>
                <p className="allocation-footer-status" role="status">
                  Control allocated: {pct(controlTotal)}{" "}
                  {controlTotal === 10000 ? "✓" : "· must total 100%"}
                </p>
                <TaskLink to="control" primary guide={controlTotal === 10000}>
                  Review allocation →
                </TaskLink>
              </>
            ),
          },
          {
            id: "reason",
            title: "Explain your idea",
            description: "Optional reason and shared values",
            content: (
              <div className="panel">
                <label>
                  What makes this fair? What should be shared?
                  <textarea
                    maxLength={500}
                    value={draft.rationale}
                    onChange={(e) =>
                      edit({ ...draft, rationale: e.target.value })
                    }
                  />
                </label>
                <TaskLink to={facilitator ? "review" : "suggest"} primary>
                  Review my plan →
                </TaskLink>
              </div>
            ),
          },
          {
            id: "revision",
            title: "What should change?",
            content: (
              <div className="panel">
                <p>
                  Choose a topic to send your facilitator a change request. This
                  withdraws your approval and reopens a submitted proposal.
                </p>
                <div className="button-row">
                  {["Money", "Control", "Credit"].map((topic) => (
                    <button
                      key={topic}
                      disabled={view.clock.paused}
                      onClick={async () => {
                        const ack = await send(
                          "redesign.approve",
                          { approve: false },
                          r.draft.revision,
                        );
                        if (ack.ok)
                          await send("feedback.send", {
                            text: `Please revisit ${topic.toLowerCase()} in our proposal.`,
                          });
                        setMessage(
                          ack.ok
                            ? `Change requested: ${topic}`
                            : ack.error || "Could not request a change",
                        );
                      }}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
                <p role="status">{message}</p>
                <TaskLink to="review">Back to proposal</TaskLink>
              </div>
            ),
          },
          {
            id: "approvals",
            title: "Studio participation",
            description: "Approval status and teammate suggestions",
            hideHeader: false,
            content: (
              <div className="panel">
                <p>
                  Changes to the shared proposal clear its previous approvals. A
                  majority of all studio members is needed, including
                  disconnected members.
                </p>
                {members.map((person) => (
                  <p key={person.id}>
                    {person.alias}:{" "}
                    {r.approvals.includes(person.id)
                      ? "Approved ✓"
                      : r.requests.includes(person.id)
                        ? "Change requested"
                        : "Reviewing"}
                  </p>
                ))}
                {Object.entries(r.suggestions).map(([id, suggestion]) => (
                  <div key={id} className="suggestion-diff">
                    <h3>
                      Suggestion from{" "}
                      {view.players.find((p) => p.id === id)?.alias ||
                        "a teammate"}
                    </h3>
                    <p>
                      Money changed for{" "}
                      {ROLES.filter(
                        (role) =>
                          suggestion.revenue[role] !== r.draft.revenue[role],
                      )
                        .map((role) => ROLE_NAMES[role])
                        .join(", ") || "no roles"}
                      .
                    </p>
                    <p>
                      Control changed for{" "}
                      {Object.keys(suggestion.control)
                        .filter(
                          (role) =>
                            suggestion.control[role as keyof ControlShares] !==
                            r.draft.control[role as keyof ControlShares],
                        )
                        .map((role) =>
                          role === "common"
                            ? "Community"
                            : ROLE_NAMES[role as keyof Shares],
                        )
                        .join(", ") || "no roles"}
                      .
                    </p>
                    <ProposalCard
                      proposal={suggestion}
                      title="Suggested model"
                    />
                    {facilitator && !r.submitted && (
                      <button
                        className="primary"
                        onClick={() => {
                          edit({ ...suggestion, revision: r.draft.revision });
                          setMessage(
                            "Suggestion loaded into your private editor. Review and share it to update the studio.",
                          );
                        }}
                      >
                        Adopt in my editor
                      </button>
                    )}
                    {facilitator && !r.submitted && (
                      <TaskLink to="review">Review my private plan →</TaskLink>
                    )}
                  </div>
                ))}
                <p role="status">{message}</p>
                {!r.submitted && (
                  <button
                    onClick={() => {
                      setDraft(r.draft);
                      setApplied(undefined);
                      setDirty(false);
                      clearPrivateDraft(key);
                      setBaseline(r.draft.revision);
                      setMessage("Loaded the current shared proposal");
                    }}
                  >
                    Discard private changes
                  </button>
                )}
              </div>
            ),
          },
        ].filter(
          (screen) =>
            !r.submitted ||
            ["review", "revision", "approvals"].includes(screen.id),
        )}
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
  const [index, setIndex] = useState(0),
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
