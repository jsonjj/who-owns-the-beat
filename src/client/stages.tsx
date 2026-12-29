import { useEffect, useRef, useState } from "react";
import {
  ROLE_NAMES,
  ROLES,
  type Music,
  type RoomView,
  type StudioView,
} from "../shared/types";
import { type Send, downloadBlob } from "./api";
import { musicOf, type Preview } from "./editors";
import { dollars } from "./redesign";
import { renderMusic } from "../audio/render";
import {
  TaskFlow,
  TaskLink,
  readPrivateDraft,
  writePrivateDraft,
  clearPrivateDraft,
  useCompact,
} from "./journey";
import { chooseRank } from "./experience";
import { OwnershipDiagram } from "./WorkshopExtras";
export const STAGE_NAMES: Record<string, string> = {
  lobby: "Studio lobby",
  orientation: "Meet your roles",
  origin_briefing: "Origin briefing",
  origin: "Create the origin",
  production_briefing: "Production briefing",
  production: "Build the music",
  remix_briefing: "Remix briefing",
  remix: "Make the remix",
  release_briefing: "Release briefing",
  release: "Publish your release",
  listening: "Listening party",
  voting_briefing: "Voting briefing",
  voting: "Cast your ballot",
  vote_closed: "Voting closed",
  charts: "The charts",
  ownership: "Who owns the beat?",
  history: "Follow the contribution",
  redesign_briefing: "Redesign briefing",
  redesign: "Redesign the industry",
  proposals: "All studio proposals",
  aggregate: "Our new music industry",
  comparison: "Before vs after",
  closing: "Keep the conversation going",
  ended: "Workshop ended",
};
export const OBJECTIVES: Record<string, string> = {
  lobby: "Join a studio of 4–6 people and get ready.",
  orientation:
    "Read your roles below. If you have more than one, you’ll work on each in turn.",
  origin_briefing: "Meet your tools before the host starts the activity.",
  origin:
    "Originator: share the melody. Everyone else: draft, plan and suggest.",
  production_briefing:
    "Add drums, bass and chords to the melody. Finish your part to share it with your studio.",
  production: "Build your part, apply it to the studio and listen together.",
  remix_briefing:
    "Choose when each sound plays. The original notes stay the same.",
  remix: "Compare candidates. The Remixer makes the final selection.",
  release_briefing: "Review the track and prepare your fictional release.",
  release:
    "Publisher: finalize and publish. Everyone else: review and request credit.",
  listening:
    "Listen to each studio equally. Keep the room on one audio output.",
  voting_briefing:
    "Rank two different studios outside your own. First = 2 points, second = 1.",
  voting:
    "Choose your favorites. Ballots stay private and can change until the host closes.",
  vote_closed: "Ballots are locked. The host will reveal the charts.",
  charts: "Celebrate the music. Studio awards are fictional.",
  ownership:
    "Separate making the music, receiving credit and controlling its value.",
  history: "The record of who actually contributed, and when.",
  redesign_briefing:
    "Imagine a different music industry. Choose new rules for the same track and fictional award.",
  redesign:
    "Every studio builds one proposal. Approve, request revision or offer an alternative.",
  proposals:
    "Explore every submitted studio model before combining the proposals.",
  aggregate:
    "Each submitted studio carries equal weight in the combined model.",
  comparison: "Compare the same fictional awards under different rules.",
  closing:
    "Reflect on creativity, community and the institutions that assign value.",
  ended: "Your workshop is complete. Thank you for creating together.",
};
const TASKS: Record<string, Record<string, string>> = {
  origin: {
    melody:
      "Make a tune by tapping squares. Listen, save, then finish when ready.",
    drums:
      "Try a drum beat. Save a private draft now; share it in the next activity.",
    bass: "Add low notes to support the tune. Save a private draft for now.",
    harmony: "Choose groups of notes (chords), or leave a section silent.",
    remix: "Explore arrangement ideas. Keep original source notes intact.",
    publishing:
      "Choose a direction, working title, mood and geometric cover. Ask teammates what the music feels like.",
  },
  production: {
    melody:
      "Refine the working melody. Your original submitted version is preserved.",
    drums: "Tap squares to add drum hits. Listen, then share your beat.",
    bass: "Add low notes that fit the drums and melody. Listen, then share your bass line.",
    harmony:
      "Pick a group of notes for each section. Choose Rest to leave a gap.",
    remix: "Listen to the evolving mix and plan a build or drop.",
    publishing:
      "Try a title and cover. Ask your team which best fits the track.",
  },
  remix: {
    melody:
      "Check how the remix presents your melody. Compare candidates and suggest improvements.",
    drums: "Compare the groove in each candidate and vote for your preference.",
    bass: "Listen for balance and movement. Offer feedback on the arrangement.",
    harmony: "Check the texture and contrast across both sections.",
    remix: "Try two versions, listen to each, then choose one for release.",
    publishing: "Finalize title and cover to match the arrangement.",
  },
  release: {
    melody:
      "Review your contribution receipt and request acknowledgment if needed.",
    drums: "Review the final mix and request credit for your contribution.",
    bass: "Review the final mix and offer final feedback.",
    harmony: "Check the release direction and request acknowledgment.",
    remix: "Verify the final arrangement matches your selection.",
    publishing:
      "Choose public credit and register the fictional release. Review the private registration rule.",
  },
};
export function Guide({ view, send }: { view: RoomView; send: Send }) {
  const me = view.players.find((player) => player.id === view.me.playerId);
  const stage = view.stage.replace("_briefing", "");
  return (
    <section className="panel guide">
      <h1>{STAGE_NAMES[view.stage]}</h1>
      <p className="lead">{OBJECTIVES[view.stage]}</p>
      {(view.stage === "orientation" || TASKS[stage]) && (
        <div className="role-guide">
          {(me?.roles.length ? me.roles : ROLES).map((role) => (
            <article className={`role-${role}`} key={role}>
              <span className="role-dot" />
              <h2>{ROLE_NAMES[role]}</h2>
              <p>
                {TASKS[stage]?.[role] ||
                  {
                    melody: "Creates the melody.",
                    drums: "Creates the percussion.",
                    bass: "Creates the bass line.",
                    harmony: "Chooses groups of notes that play together.",
                    remix: "Chooses which sounds play in each half.",
                    publishing:
                      "Names the track, chooses cover art and credits, then publishes.",
                  }[role]}
              </p>
            </article>
          ))}
        </div>
      )}
      {view.stage === "voting_briefing" && (
        <p>
          Each studio has equal voting weight. Studios with missing votes are
          disclosed and excluded as voting sources. Every studio earns its share
          of the prize pool based on its vote points. First choices count twice;
          equal scores earn equal shares, to the nearest cent.
        </p>
      )}
      {view.stage === "redesign_briefing" && (
        <div className="redesign-briefing-rules">
          <ol>
            <li>
              <strong>Money:</strong> who gets paid?
            </li>
            <li>
              <strong>Control:</strong> who decides how the track is used?
            </li>
            <li>
              <strong>Credit:</strong> whose work is named?
            </li>
          </ol>
          <p>
            One facilitator picks a complete plan or builds one. Everyone
            reviews. A majority approves, then the facilitator submits.
          </p>
          <p>The track and total prize stay the same. Only the rules change.</p>
        </div>
      )}
      {me && !me.spectator && (
        <button className="primary" onClick={() => void send("player.ack")}>
          {me.acknowledged ? "Understood ✓" : "I understand my next step"}
        </button>
      )}
      <p className="caption">
        {!me || me.spectator
          ? "Review the instructions together before the host starts the next activity."
          : me.acknowledged
            ? "You’re ready. Stay here until the host starts the next activity."
            : "Read the instructions, then tap the button above when you’re ready. The host starts the next activity."}
      </p>
    </section>
  );
}
export function Branding({
  view,
  studio,
  send,
  preview,
  onComplete,
}: {
  view: RoomView;
  studio: StudioView;
  send: Send;
  preview: Preview;
  onComplete?: () => void;
}) {
  const direction = studio.direction;
  const key = `beat.private-release:${view.id}:${view.me.playerId}`;
  const [draft, setDraft] = useState(
    () =>
      readPrivateDraft<NonNullable<StudioView["direction"]>>(key, 0) ??
      direction,
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(() => !!readPrivateDraft(key, 0));
  if (!direction || !draft) return null;
  const edit = (next: typeof draft) => {
    setDraft(next);
    setChanged(true);
    setMessage(
      "Save details to keep editing. Check your credits before sharing.",
    );
    writePrivateDraft(key, next, 0);
  };
  const save = async (publish: boolean, finish = true) => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await send("branding.save", {
        ...draft,
        mood: draft.mood.trim() || direction.mood || "Original",
      });
      if (!saved.ok) {
        setMessage(saved.error || "Could not save");
        return;
      }
      if (publish) {
        const released = await send("release.publish");
        if (!released.ok) {
          setMessage(released.error || "Could not publish");
          return;
        }
      }
      setChanged(false);
      clearPrivateDraft(key);
      setMessage(
        publish
          ? "Published and locked ✓"
          : finish
            ? "Release plan shared ✓"
            : "Saved. You can keep editing.",
      );
      // Optional early release planning does not finish the player's main task.
      if (finish && onComplete) {
        const ready = await send("player.ready", {
          ready: true,
          expectedPhaseEpoch: view.phaseEpoch,
        });
        if (ready.ok) onComplete();
        else setMessage(ready.error || "Saved. Review your current activity.");
      }
    } finally {
      setBusy(false);
    }
  };
  if (studio.release)
    return (
      <section className="panel published-release">
        <span className="eyebrow">Published ✓</span>
        <h2>{studio.release.title}</h2>
        <Cover cover={studio.release.cover} title={studio.release.title} />
        <p>Your release is locked for the listening party.</p>
        <button onClick={() => void preview(studio.release!.music)}>
          ▶ Listen to our release
        </button>
        {onComplete && (
          <button className="primary" onClick={onComplete}>
            Continue →
          </button>
        )}
      </section>
    );
  return (
    <section className="release-workspace">
      <div className="release-context" role="note">
        <strong>
          {view.stage === "release"
            ? "Publishing round"
            : "Release plan · editable"}
        </strong>
        <span>
          {view.stage === "release"
            ? "Check title, cover and public credit. Publishing locks the release."
            : "Choose a title, cover and credit now. Your team can revise them until the publishing round."}
        </span>
      </div>
      <TaskFlow
        label="Release planning"
        menuText="Release options"
        compactIntro
        screens={[
          {
            id: "identity",
            title: "Name your track & choose a cover",
            footer: (
              <TaskLink to="credit" primary>
                Next: choose credits →
              </TaskLink>
            ),
            content: (
              <div className="panel">
                <fieldset disabled={view.clock.paused}>
                  <p className="form-step">1 of 3 · Title & cover</p>
                  <label>
                    Release title
                    <input
                      maxLength={60}
                      required
                      value={draft.title}
                      onChange={(e) =>
                        edit({ ...draft, title: e.target.value })
                      }
                      placeholder="Give your track a name"
                    />
                  </label>
                  <div
                    className="cover-thumbnails"
                    role="group"
                    aria-label="Choose cover art"
                  >
                    {Array.from({ length: 6 }, (_, i) => (
                      <button
                        key={i}
                        aria-label={`Geometric cover ${i + 1}`}
                        aria-pressed={draft.cover === i}
                        onClick={() => edit({ ...draft, cover: i })}
                      >
                        <Cover cover={i} title={draft.title || "Your track"} />
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            ),
          },
          {
            id: "credit",
            title: "Who should be credited?",
            description: "Choose how contributors are acknowledged",
            footer: (
              <TaskLink to="review" primary>
                Review release →
              </TaskLink>
            ),
            content: (
              <div className="panel">
                <fieldset disabled={view.clock.paused}>
                  <p className="form-step">2 of 3 · Public credit</p>
                  <label>
                    Who should get credit?
                    <select
                      aria-label="Public release credit"
                      value={draft.credit}
                      onChange={(e) =>
                        edit({
                          ...draft,
                          credit: e.target.value as typeof draft.credit,
                        })
                      }
                    >
                      <option value="contributors">
                        Name all contributors
                      </option>
                      <option value="studio">Credit our studio together</option>
                      <option value="publisher">Name the Publisher only</option>
                    </select>
                  </label>
                  <p>Public credit is separate from fictional ownership.</p>
                  {view.publisherRule && (
                    <details>
                      <summary>Your private registration rule</summary>
                      <p>{view.publisherRule}</p>
                    </details>
                  )}
                  {!!studio.creditRequests?.length && (
                    <p className="notice">
                      Credit requested by{" "}
                      {studio.creditRequests
                        .map(
                          (id) =>
                            view.players.find((p) => p.id === id)?.alias ||
                            "a teammate",
                        )
                        .join(", ")}
                      .
                    </p>
                  )}
                </fieldset>
              </div>
            ),
          },
          {
            id: "review",
            title: "Review your release",
            description: "Check the identity and credits before publishing",
            footer: (
              <>
                <div className="action-dock release-actions">
                  <button
                    disabled={busy || view.clock.paused || !draft.title.trim()}
                    data-guide={changed}
                    onClick={() => void save(false, false)}
                  >
                    Save details only
                  </button>{" "}
                  <button
                    className="primary"
                    disabled={busy || view.clock.paused || !draft.title.trim()}
                    data-guide={!changed && view.stage !== "release"}
                    onClick={() => void save(view.stage === "release")}
                  >
                    {busy
                      ? "Saving…"
                      : view.stage === "release"
                        ? "Publish & lock release"
                        : "Share release plan ✓"}
                  </button>
                </div>
                <p className="save-status" role="status">
                  {message}
                </p>
              </>
            ),
            content: (
              <div className="panel release-review">
                <p className="form-step">
                  3 of 3 · Check and{" "}
                  {view.stage === "release" ? "publish" : "share"}
                </p>
                <Cover cover={draft.cover} title={draft.title || "Untitled"} />
                <h3>{draft.title || "Add a title before publishing"}</h3>
                <div className="button-row review-edit-links">
                  <TaskLink to="identity">Edit title & cover</TaskLink>
                  <TaskLink to="credit">Edit credits</TaskLink>
                  <TaskLink to="details">
                    Mood & acknowledgments (optional)
                  </TaskLink>
                </div>
                <p>
                  Credit:{" "}
                  {draft.credit === "contributors"
                    ? "All contributors"
                    : draft.credit === "studio"
                      ? "Our studio together"
                      : "Publisher only"}
                </p>
                {draft.acknowledgment && <p>{draft.acknowledgment}</p>}
                <button
                  disabled={!musicOf(studio)}
                  onClick={() => {
                    const music = musicOf(studio);
                    if (music) void preview(music);
                  }}
                >
                  ▶ Listen to this track
                </button>
                <p>
                  {view.stage === "release"
                    ? "Publishing locks your music and release details."
                    : "Share your plan now; publish later."}
                </p>
              </div>
            ),
          },
          {
            id: "details",
            title: "Extra release details",
            description: "Optional mood and additional acknowledgments",
            footer: (
              <TaskLink to="review" primary>
                Review release →
              </TaskLink>
            ),
            content: (
              <div className="panel">
                <label>
                  Mood / direction
                  <input
                    value={draft.mood}
                    maxLength={60}
                    onChange={(e) => edit({ ...draft, mood: e.target.value })}
                    placeholder="Warm, restless, joyful…"
                  />
                </label>
                <label>
                  Additional acknowledgment
                  <input
                    value={draft.acknowledgment}
                    maxLength={160}
                    onChange={(e) =>
                      edit({ ...draft, acknowledgment: e.target.value })
                    }
                  />
                </label>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
export function Cover({ cover, title }: { cover: number; title: string }) {
  return (
    <div
      role="img"
      className={`cover cover-${cover % 6}`}
      aria-label={`Original geometric release artwork: ${title}`}
    >
      <div className="cover-orbits" aria-hidden="true" />
      <span>
        WHO OWNS
        <br />
        THE BEAT?
      </span>
      <strong>{title}</strong>
      <small>ORIGINAL STUDIO RELEASE / 100 BPM</small>
    </div>
  );
}
export function Feedback({
  studio,
  view,
  send,
}: {
  studio: StudioView;
  view: RoomView;
  send: Send;
}) {
  const [text, setText] = useState("");
  return (
    <section className="panel feedback">
      <h2>Studio notes</h2>
      <p>Talk together in the room, or leave a short suggestion.</p>
      <div className="button-row">
        {[
          "More space in the mix",
          "Try a stronger drop",
          "I like this direction",
          "I need a hand",
        ].map((value) => (
          <button
            key={value}
            onClick={() => void send("feedback.send", { text: value })}
          >
            {value}
          </button>
        ))}
      </div>
      <form
        className="inline-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const ack = await send("feedback.send", { text });
          if (ack.ok) setText("");
        }}
      >
        <label>
          Suggestion
          <input
            maxLength={240}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <button disabled={!text.trim()}>Send note</button>
      </form>
      <ul>
        {studio.feedback?.slice(-6).map((note) => (
          <li key={note.id}>
            <strong>
              {view.players.find((player) => player.id === note.playerId)
                ?.alias || "Studio member"}
            </strong>{" "}
            · {note.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
export function Voting({
  view,
  send,
  host,
}: {
  view: RoomView;
  send: Send;
  host: boolean;
}) {
  const me = view.players.find((p) => p.id === view.me.playerId);
  const [ballot, setBallot] = useState({
    first: view.ballot?.first || "",
    second: view.ballot?.second || "",
  });
  const compact = useCompact();
  const [listPage, setListPage] = useState(0);
  const [trackQuery, setTrackQuery] = useState("");
  const [step, setStep] = useState<"first" | "second" | "review" | "receipt">(
    view.ballot ? "receipt" : "first",
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  const eligible = view.studios.filter(
    (s) => s.release && !s.excludedReason && (host || s.id !== me?.studioId),
  );
  const judging = host && view.judged && !view.unranked;
  const canVote =
    judging ||
    (!!me &&
      !me.spectator &&
      eligible.length >= 2 &&
      !view.unranked &&
      !view.judged);
  const choices = eligible.filter(
    (s) => step !== "second" || s.id !== ballot.first,
  );
  const query = trackQuery.trim().toLocaleLowerCase();
  const matching = choices.filter((s) =>
    (s.name + " " + s.release!.title).toLocaleLowerCase().includes(query),
  );
  const resetTrackList = () => {
    setListPage(0);
    setTrackQuery("");
  };
  const perPage = compact ? 4 : 6;
  const pages = Math.max(1, Math.ceil(matching.length / perPage));
  const visiblePage = Math.min(listPage, pages - 1);
  const named = (id: string) =>
    view.studios.find((s) => s.id === id)?.release?.title || "Not selected";
  if (view.stage === "vote_closed")
    return (
      <section className="panel task-complete">
        <h1>Ballots are locked.</h1>
        <p>The host will reveal the charts next.</p>
      </section>
    );
  if (!canVote)
    return (
      <section className="panel">
        <h1>
          {view.unranked
            ? "Every studio is celebrated."
            : host
              ? "Collect the class ballots."
              : "Voting is underway."}
        </h1>
        <p>
          {view.unranked
            ? "This workshop is unranked. No ballot is needed."
            : host
              ? "Participants are choosing their favorite releases."
              : "The host will reveal the results after voting."}
        </p>
        {!view.unranked && (
          <div className="ballot-progress">
            <strong>
              {view.ballotCount}/{view.eligibleVoters} ballots received
            </strong>
            <progress
              max={Math.max(1, view.eligibleVoters)}
              value={view.ballotCount}
              aria-label="Ballots received"
            />
            <p>
              {view.ballotCount >= view.eligibleVoters
                ? "All ballots received. Ready to close voting."
                : "Waiting for remaining ballots. The host can extend voting if needed."}
            </p>
          </div>
        )}
      </section>
    );
  return (
    <section className="ballot-workspace">
      <span className="eyebrow">
        {judging ? "Host judging" : "Your private ballot"} ·{" "}
        {step === "first"
          ? "1 of 3"
          : step === "second"
            ? "2 of 3"
            : step === "review"
              ? "3 of 3"
              : "Complete"}
      </span>
      <h1 ref={heading} tabIndex={-1}>
        {step === "first"
          ? "Choose your favorite."
          : step === "second"
            ? "Choose your runner-up."
            : step === "review"
              ? "Check your two choices."
              : "Your ballot is saved ✓"}
      </h1>
      {(step === "first" || step === "second") && (
        <>
          <p>
            {step === "first"
              ? "Choose first place now, then second place. Your first choice earns 2 points."
              : "Your second choice earns 1 point. Choose a different studio."}{" "}
            {!judging && "Your studio cannot vote for itself."}
          </p>
          {step === "second" && (
            <p className="ballot-selection">
              Favorite selected: <strong>{named(ballot.first)}</strong>. Next,
              choose your runner-up.
            </p>
          )}
          {step === "second" && (
            <button
              onClick={() => {
                resetTrackList();
                setStep("first");
              }}
            >
              ← Change favorite
            </button>
          )}
          <div className="ballot-tools">
            <label>
              Find a release
              <input
                type="search"
                placeholder="Track or studio name"
                value={trackQuery}
                onChange={(e) => {
                  setTrackQuery(e.target.value);
                  setListPage(0);
                }}
              />
            </label>
            <p role="status" className="ballot-count">
              {matching.length
                ? `${visiblePage * perPage + 1}–${Math.min((visiblePage + 1) * perPage, matching.length)} of ${matching.length} available tracks`
                : "No matching tracks"}
              {query && (
                <button type="button" onClick={resetTrackList}>
                  Clear search
                </button>
              )}
            </p>
          </div>
          {!matching.length && <p>Try another studio or track name.</p>}
          <div className="release-grid ballot-choices">
            {matching
              .slice(visiblePage * perPage, (visiblePage + 1) * perPage)
              .map((s) => (
                <article className="panel" key={s.id}>
                  <Cover cover={s.release!.cover} title={s.release!.title} />
                  <div className="ballot-track-name">
                    <h2>{s.release!.title}</h2>
                    <p>{s.name}</p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => {
                      setBallot(chooseRank(ballot, s.id, step));
                      resetTrackList();
                      setStep(step === "first" ? "second" : "review");
                    }}
                  >
                    Choose as {step === "first" ? "favorite" : "runner-up"}
                  </button>
                </article>
              ))}
          </div>
          {pages > 1 && (
            <nav className="ballot-pagination" aria-label="More tracks">
              <button
                disabled={visiblePage === 0}
                onClick={() => setListPage(visiblePage - 1)}
              >
                ← Previous tracks
              </button>
              <strong>
                {visiblePage + 1} / {pages}
              </strong>
              <button
                disabled={visiblePage + 1 >= pages}
                onClick={() => setListPage(visiblePage + 1)}
              >
                More tracks →
              </button>
            </nav>
          )}
        </>
      )}
      {(step === "review" || step === "receipt") && (
        <div className="panel ballot-receipt">
          <ol>
            <li>
              <strong>Favorite · {named(ballot.first)}</strong>
              <span>2 points</span>
            </li>
            <li>
              <strong>Runner-up · {named(ballot.second)}</strong>
              <span>1 point</span>
            </li>
          </ol>
          {step === "review" ? (
            <>
              <div className="button-row">
                <button
                  onClick={() => {
                    resetTrackList();
                    setStep("first");
                  }}
                >
                  Change choices
                </button>
                <button
                  onClick={() =>
                    setBallot({ first: ballot.second, second: ballot.first })
                  }
                >
                  Swap order
                </button>
              </div>
              <button
                className="primary"
                disabled={
                  busy ||
                  !ballot.first ||
                  !ballot.second ||
                  ballot.first === ballot.second ||
                  view.clock.paused
                }
                onClick={async () => {
                  setBusy(true);
                  const ack = await send(
                    judging ? "judging.save" : "vote.save",
                    ballot,
                  );
                  setBusy(false);
                  setMessage(
                    ack.ok
                      ? "You can change your ballot until the host closes voting."
                      : ack.error || "Could not save ballot",
                  );
                  if (ack.ok) setStep("receipt");
                }}
              >
                {busy
                  ? "Saving…"
                  : view.ballot
                    ? "Update ballot"
                    : "Submit ballot"}
              </button>
            </>
          ) : (
            <>
              <p>The host will close voting and reveal the charts.</p>
              <button
                onClick={() => {
                  resetTrackList();
                  setStep("first");
                }}
              >
                Change my vote
              </button>
            </>
          )}
          <p role="status">{message}</p>
        </div>
      )}
    </section>
  );
}
export function Charts({ view }: { view: RoomView }) {
  const pool = (view.results || []).reduce(
    (sum, result) => sum + result.prizeCents,
    0,
  );
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">The fictional studio charts</span>
        <h1>
          Made by you.
          <br />
          Loved by the room.
        </h1>
        <p>
          {view.unranked
            ? "Unranked workshop · every studio is celebrated."
            : "The fictional prize pool is shared in proportion to each studio’s voting score. More support means more money."}
        </p>
      </div>
      <div className="chart-list">
        {(view.results || []).map((result) => {
          const studio = view.studios.find(
            (item) => item.id === result.studioId,
          );
          return (
            <article className="chart-row" key={result.studioId}>
              <span className="rank">{result.rank || "—"}</span>
              <div>
                <h2>{studio?.release?.title || studio?.name}</h2>
                <p>
                  {studio?.name}
                  {result.rank > 0 &&
                  (view.results || []).filter(
                    (item) => item.rank === result.rank,
                  ).length > 1
                    ? " · shared rank"
                    : ""}
                </p>
              </div>
              <div>
                <strong>{dollars(result.prizeCents)}</strong>
                {pool > 0 && (
                  <p>
                    {((100 * result.prizeCents) / pool).toFixed(1)}% of prize
                    pool
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!view.results?.length && (
        <section className="panel">
          <p>No ranked results are available for this workshop.</p>
        </section>
      )}
      {(view.me.kind === "host" || view.me.kind === "cohost") && (
        <details className="panel">
          <summary>
            Private scoring math · exact values & missing sources
          </summary>
          <p>
            Source studios have equal influence. Missing source studios are
            excluded rather than treated as zero. Exact fractions determine
            rankings and proportional awards; rounding to cents preserves the
            entire prize pool.
          </p>
          <div className="table-scroll">
            <table>
              <caption>Immutable score results</caption>
              <thead>
                <tr>
                  <th>Studio</th>
                  <th>Raw points</th>
                  <th>Exact normalized score</th>
                  <th>Participating sources</th>
                  <th>Missing sources</th>
                </tr>
              </thead>
              <tbody>
                {view.results?.map((result) => (
                  <tr key={result.studioId}>
                    <th>
                      {
                        view.studios.find(
                          (studio) => studio.id === result.studioId,
                        )?.name
                      }
                    </th>
                    <td>{result.rawPoints}</td>
                    <td>
                      {result.score.num} / {result.score.den}
                    </td>
                    <td>
                      {view.judged
                        ? `${view.ballotCount} authorized judge ballots`
                        : Math.max(
                            0,
                            view.studios.filter(
                              (studio) =>
                                studio.release && !studio.excludedReason,
                            ).length -
                              1 -
                              result.missingSourceStudios.length,
                          )}
                    </td>
                    <td>
                      {result.missingSourceStudios
                        .map(
                          (id) =>
                            view.studios.find((studio) => studio.id === id)
                              ?.name || id,
                        )
                        .join(", ") || "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}
export function Reveal({
  view,
  preview,
}: {
  view: RoomView;
  preview: Preview;
}) {
  const me = view.players.find((p) => p.id === view.me.playerId);
  const [selected, setSelected] = useState(
    view.studios.find((s) => s.id === me?.studioId)?.id ||
      view.studios[0]?.id ||
      "",
  );
  const studio = view.studios.find((s) => s.id === selected) || view.studios[0];
  if (!studio) return null;
  const result = view.results?.find((r) => r.studioId === studio.id);
  const personal = !!me && studio.members.includes(me.id);
  const checkpoints = (
    <div className="checkpoint-list">
      {[
        ["First melody", studio.originSnapshot, "The starting tune"],
        [
          "Production",
          studio.productionSnapshot,
          "Instruments added to the melody",
        ],
        ["Final remix", studio.remixSnapshot, "How the sounds were arranged"],
        [
          "Published release",
          studio.release?.music,
          "The version everyone heard",
        ],
      ].map(([label, music, description], index) => (
        <button
          className="checkpoint-step"
          key={label as string}
          aria-label={`▶ ${label as string}`}
          disabled={!music}
          onClick={() => void preview(music as Music)}
        >
          <span className="checkpoint-number" aria-hidden="true">
            {index + 1}
          </span>
          <span className="checkpoint-label">
            ▶ {label as string}
            <small>{description as string}</small>
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <section className="reveal-workspace">
      {view.studios.length > 1 && (
        <label>
          Explore a studio
          <select
            value={studio.id}
            onChange={(e) => setSelected(e.target.value)}
          >
            {view.studios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === me?.studioId ? " · Your studio" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <TaskFlow
        compactIntro
        menuText="Details"
        key={`${view.stage}:${studio.id}`}
        label={
          view.stage === "history"
            ? "Follow the contribution"
            : "Discover the rules"
        }
        screens={[
          {
            id: "result",
            title:
              view.stage === "history"
                ? "Hear how your track grew"
                : "Who owns the beat?",
            content:
              view.stage === "history" ? (
                <div className="panel">
                  {view.studios.length > 1 && <h2>{studio.name}</h2>}
                  <p>
                    Listen in order to hear how each contributor shaped the
                    track. Open Details to see the contribution record.
                  </p>
                  {checkpoints}
                </div>
              ) : (
                <>
                  {personal && !view.practiceVisited && (
                    <div className="panel personal-result">
                      <h2>{me.alias}, your contribution matters.</h2>
                      <p>{me.roles.map((r) => ROLE_NAMES[r]).join(" + ")}</p>
                      <div className="personal-facts">
                        <p>
                          <span>Fictional earnings</span>
                          <strong>
                            {dollars(
                              me.roles.includes("publishing")
                                ? result?.prizeCents || 0
                                : 0,
                            )}
                          </strong>
                        </p>
                        <p>
                          <span>Registered in-game rights</span>
                          <strong>
                            {me.roles.includes("publishing") ? "100%" : "0%"}
                          </strong>
                        </p>
                        <p>
                          <span>Public credit</span>
                          <strong>
                            {studio.release?.credit === "contributors" ||
                            studio.release?.credit === "studio" ||
                            me.roles.includes("publishing")
                              ? "Acknowledged"
                              : "Not individually acknowledged"}
                          </strong>
                        </p>
                      </div>
                    </div>
                  )}
                  <div className="panel">
                    <h2>Many hands. One registered owner.</h2>
                    <p>
                      {view.practiceVisited
                        ? "You played every role in practice. In a live studio, several people create the track."
                        : (studio.history?.length || 0) +
                          " recorded contributions."}
                    </p>
                    <p>
                      Public credit:{" "}
                      {studio.release?.credit === "publisher"
                        ? "Publisher"
                        : studio.release?.credit === "studio"
                          ? "Studio collective"
                          : "All contributors"}
                      .
                    </p>
                    <p>
                      <strong>
                        Publisher · 100% fictional ownership and{" "}
                        {dollars(result?.prizeCents || 0)}.
                      </strong>{" "}
                      Other roles receive $0.
                    </p>
                    <p className="caption">
                      The rules assign ownership, not creative authorship.
                    </p>
                    <OwnershipDiagram
                      studio={studio}
                      prize={result?.prizeCents || 0}
                    />
                  </div>
                  <TaskLink to="checkpoints">
                    Listen to the contributions →
                  </TaskLink>
                </>
              ),
          },
          ...(view.stage !== "history"
            ? [
                {
                  id: "checkpoints",
                  title: "Listen to the contributions",
                  content: <section className="panel">{checkpoints}</section>,
                },
              ]
            : []),
          {
            id: "timeline",
            title: "Detailed contribution record",
            description: "Accepted actions, attribution and saved versions",
            content: (
              <section className="panel">
                <ol className="timeline">
                  {studio.history?.map((h) => (
                    <li key={h.id}>
                      <strong>{ROLE_NAMES[h.role]}</strong>
                      <p>
                        {h.action} ·{" "}
                        {h.playerId === "system"
                          ? "Explicit system fallback"
                          : view.me.kind === "projector"
                            ? "Participant contribution"
                            : view.players.find((p) => p.id === h.playerId)
                                ?.alias || "Former participant"}
                      </p>
                      <small>
                        {new Date(h.at).toLocaleTimeString()} · revision{" "}
                        {h.revision}
                      </small>
                      {h.snapshot && (
                        <button onClick={() => void preview(h.snapshot!)}>
                          ▶ Play saved checkpoint
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ),
          },
          {
            id: "reflect",
            title: "Talk about the rules",
            description: "Creation, acknowledgment, control and compensation",
            content: (
              <section className="panel">
                <h2>Who gets to turn sound into property?</h2>
                <p>
                  What differs between creating, being acknowledged, and
                  receiving payment?
                </p>
                <p>
                  How might a sound carry community history beyond individual
                  ownership?
                </p>
                <p className="caption">
                  A fictional workshop, not a statement of current copyright law
                  or historical financial arrangements.
                </p>
              </section>
            ),
          },
        ]}
      />
    </section>
  );
}
export function Listening({
  view,
  send,
  host,
  preview,
  enableAudio,
  outputId,
}: {
  view: RoomView;
  send: Send;
  host: boolean;
  preview: Preview;
  enableAudio: () => Promise<void | boolean>;
  outputId: string;
}) {
  const [now, setNow] = useState(Date.now());
  const offset = useRef(view.serverNow - Date.now());
  useEffect(() => {
    offset.current = view.serverNow - Date.now();
  }, [view.serverNow]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, []);
  const [selected, setSelected] = useState(
    view.playback.studioId || view.listeningOrder[0] || "",
  );
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (view.playback.studioId) setSelected(view.playback.studioId);
  }, [view.playback.studioId]);
  const studio = view.studios.find((s) => s.id === selected);
  const duration = view.settings.listeningRepeats * 9.6;
  const position = Math.min(
    duration,
    Math.max(
      0,
      view.playback.position +
        (view.playback.status === "playing"
          ? (now + offset.current - view.playback.startedAt) / 1000
          : 0),
    ),
  );
  const playing = view.playback.status === "playing" && position < duration;
  const solo = !!view.practiceVisited;
  const card = (
    <>
      <div className="section-intro">
        <h1>{solo ? "Your finished track." : "Hear every studio."}</h1>
        {!solo && (
          <p>
            Every studio gets equal listening time.{" "}
            {host
              ? "Play each release for the class, then move to the next track."
              : "Listen to the classroom audio. Use headphones for personal replays, if enabled."}
          </p>
        )}
      </div>
      {studio?.release ? (
        <section className="listening-card panel">
          <Cover cover={studio.release.cover} title={studio.release.title} />
          <div>
            {!solo && (
              <span className="eyebrow">
                {studio.name} · Track{" "}
                {Math.max(1, view.listeningOrder.indexOf(studio.id) + 1)} of{" "}
                {view.listeningOrder.length}
              </span>
            )}
            <h2>{studio.release.title}</h2>
            <p className="playback-state">
              {playing
                ? solo
                  ? "Playing"
                  : "Playing in classroom"
                : view.playback.status === "paused"
                  ? solo
                    ? "Paused"
                    : "Classroom playback paused"
                  : position >= duration
                    ? "Track finished"
                    : "Ready to listen"}
            </p>
            <label className="playback-progress">
              {solo ? "Playback progress" : "Classroom playback progress"}
              <progress max={duration} value={position} />
              <span>
                {position >= duration
                  ? Math.ceil(duration)
                  : Math.floor(position)}{" "}
                / {Math.ceil(duration)} seconds
              </span>
            </label>
            {host ? (
              <>
                <div className="action-dock">
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={async () => {
                      if (busy) return;
                      setBusy(true);
                      try {
                        if (playing) {
                          await send("playback.control", { action: "pause" });
                        } else {
                          if ((await enableAudio()) === false) return;
                          const ack = await send("playback.control", {
                            action: "play",
                            studioId: selected,
                            outputId: solo
                              ? outputId
                              : view.playback.outputId || outputId,
                            ...(position >= duration ? { position: 0 } : {}),
                          });
                          setStatus(
                            ack.ok
                              ? ""
                              : ack.error || "Could not start playback",
                          );
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {playing
                      ? solo
                        ? "Pause track"
                        : "Pause classroom playback"
                      : position >= duration
                        ? solo
                          ? "▶ Play again"
                          : "▶ Replay in classroom"
                        : view.playback.status === "paused"
                          ? solo
                            ? "Resume track"
                            : "Resume classroom playback"
                          : solo
                            ? "▶ Play track"
                            : "▶ Play in classroom"}
                  </button>
                  {solo ? (
                    <button
                      onClick={() =>
                        void send("playback.control", { action: "stop" })
                      }
                    >
                      Stop track
                    </button>
                  ) : (
                    <button
                      data-guide={
                        position >= duration &&
                        view.listeningOrder.indexOf(selected) <
                          view.listeningOrder.length - 1
                      }
                      disabled={busy}
                      onClick={async () => {
                        const ack = await send("playback.control", {
                          action: "next",
                        });
                        setStatus(
                          ack.ok
                            ? ""
                            : ack.error || "Could not change the track",
                        );
                      }}
                    >
                      {view.listeningOrder.indexOf(selected) ===
                      view.listeningOrder.length - 1
                        ? "Return to first track ↻"
                        : "Next track →"}
                    </button>
                  )}
                </div>
                {!solo && position >= duration && (
                  <p className="task-guidance">
                    {view.listeningOrder.indexOf(selected) <
                    view.listeningOrder.length - 1
                      ? "Playback complete. Play the next studio when the room is ready."
                      : "Last track complete. Check the queue for any skipped releases, then explain voting."}
                  </p>
                )}
                {!solo && <TaskLink to="queue">Choose a release</TaskLink>}
                <p role="status">{status}</p>
              </>
            ) : view.settings.personalListening &&
              view.me.kind !== "projector" ? (
              <button onClick={() => void preview(studio.release!.music)}>
                ▶ Personal replay · headphones
              </button>
            ) : (
              <p>
                {position >= duration
                  ? "Track finished. Wait for the host to continue."
                  : "Listen to the classroom speakers. Your device stays silent."}
              </p>
            )}
          </div>
        </section>
      ) : (
        <p className="notice">No released track is available yet.</p>
      )}
    </>
  );
  if (!host) return card;
  return (
    <TaskFlow
      label="Listening party"
      menuText="Audio options"
      compactIntro
      screens={[
        {
          id: "listen",
          title: solo ? "Listen" : "Play for the room",
          content: card,
        },
        {
          id: "queue",
          menu: !solo,
          title: "Choose a release",
          description: "Shuffled listening order and transport controls",
          content: (
            <div className="panel">
              <ol className="listening-queue">
                {view.listeningOrder.map((id, i) => {
                  const release = view.studios.find((s) => s.id === id);
                  return (
                    <li key={id}>
                      <button
                        aria-pressed={selected === id}
                        onClick={async () => {
                          if (id !== view.playback.studioId) {
                            const ack = await send("playback.control", {
                              action: "stop",
                              studioId: id,
                            });
                            if (!ack.ok) {
                              setStatus(ack.error || "Could not select track");
                              return;
                            }
                          }
                          setSelected(id);
                        }}
                      >
                        {i + 1}. {release?.release?.title || release?.name}
                        {selected === id ? " · Selected" : ""}
                      </button>
                    </li>
                  );
                })}
              </ol>
              {status && <p role="status">{status}</p>}
              <TaskLink to="listen" primary>
                Back to playback →
              </TaskLink>
              <div className="button-row">
                <button
                  onClick={() =>
                    void send("playback.control", { action: "previous" })
                  }
                >
                  Previous track
                </button>
                <button
                  onClick={() =>
                    void send("playback.control", { action: "stop" })
                  }
                >
                  Restart from beginning
                </button>
              </div>
            </div>
          ),
        },
        {
          id: "audition",
          menu: !solo,
          title: "Listen privately",
          description: "Use headphones for an individual audition",
          content: (
            <div className="panel">
              <p>{studio?.release?.title}</p>
              <button
                disabled={!studio?.release}
                onClick={() => {
                  if (studio?.release) void preview(studio.release.music);
                }}
              >
                ▶ Private audition
              </button>
              <p>Only this device plays this preview.</p>
            </div>
          ),
        },
        {
          id: "export",
          title: "Download this track",
          description: "Render a WAV for local, consented use",
          content: (
            <div className="panel">
              <p>{studio?.release?.title}</p>
              <p>
                Keep downloads private unless participants have agreed to
                sharing.
              </p>
              <button
                className="primary"
                disabled={busy || !studio?.release}
                onClick={async () => {
                  if (!studio?.release) return;
                  setBusy(true);
                  setStatus("Preparing your WAV…");
                  try {
                    const rendered = await renderMusic(
                      studio.release.music,
                      view.settings.listeningRepeats,
                    );
                    downloadBlob(
                      rendered.wav,
                      `${studio.release.title.replace(/[^a-z0-9-]/gi, "_")}.wav`,
                    );
                    setStatus("WAV ready ✓");
                  } catch (e) {
                    setStatus((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Download WAV
              </button>
              <p role="status">{status}</p>
            </div>
          ),
        },
      ]}
    />
  );
}
export function StudioMix({
  studio,
  preview,
  view,
  playhead = -1,
  stop,
}: {
  studio: StudioView;
  preview: Preview;
  view?: RoomView;
  playhead?: number;
  stop?: () => void;
}) {
  const [mute, setMute] = useState<string[]>([]);
  const [solo, setSolo] = useState<string | null>(null);
  const music = musicOf(studio);
  const [playing, setPlaying] = useState(false);
  const audition = (muted: string[], isolated: string | null) => {
    if (music)
      void preview({
        ...music,
        tracks: Object.fromEntries(
          Object.entries(music.tracks).map(([kind, track]) => [
            kind,
            {
              ...track,
              volume:
                muted.includes(kind) || (isolated && isolated !== kind)
                  ? 0
                  : track.volume,
            },
          ]),
        ) as Music["tracks"],
      });
  };
  useEffect(() => {
    if (playing && preview.isPlaying?.()) audition(mute, solo);
  }, [mute, solo]);
  return (
    <section className="panel mix-panel">
      <div className="panel-title">
        <div>
          <span className="eyebrow">Shared studio mix</span>
          <h2>{studio.name}</h2>
        </div>
        <button
          disabled={!music}
          onClick={() => {
            if (playing && playhead >= 0 && stop) {
              stop();
              setPlaying(false);
            } else {
              setPlaying(true);
              audition(mute, solo);
            }
          }}
        >
          {playing && playhead >= 0 && stop
            ? "■ Stop mix preview"
            : "▶ Preview working mix"}
        </button>
      </div>
      {music && (
        <div className="track-strips">
          {Object.entries(music.tracks).map(([kind, track]) => (
            <div key={kind} className={`track-strip role-${kind}`}>
              <strong>{ROLE_NAMES[kind as keyof typeof ROLE_NAMES]}</strong>
              {view && view.me.kind !== "projector" && (
                <span>
                  By{" "}
                  {view.players
                    .filter(
                      (player) =>
                        studio.members.includes(player.id) &&
                        player.roles.includes(kind as keyof typeof ROLE_NAMES),
                    )
                    .map((player) => player.alias)
                    .join(", ") || "Not assigned"}
                </span>
              )}
              <span>{track.notes.length} saved notes</span>
              <div
                className="pattern-mini"
                role="img"
                aria-label={`${kind} pattern visualization`}
              >
                {Array.from({ length: 16 }, (_, step) => (
                  <i
                    key={step}
                    className={[
                      track.notes.some((note) =>
                        kind === "drums"
                          ? Math.floor(note.step / 2) === step
                          : kind === "harmony"
                            ? note.step === Math.floor(step / 4)
                            : note.step === step,
                      )
                        ? "on"
                        : "",
                      playing &&
                      playhead >= 0 &&
                      Math.floor((playhead % 32) / 2) === step &&
                      !mute.includes(kind) &&
                      (!solo || solo === kind)
                        ? "mix-playhead"
                        : "",
                    ].join(" ")}
                  />
                ))}
              </div>
              <div className="button-row">
                <button
                  aria-pressed={mute.includes(kind)}
                  onClick={() =>
                    setMute(
                      mute.includes(kind)
                        ? mute.filter((value) => value !== kind)
                        : [...mute, kind],
                    )
                  }
                >
                  Mute {mute.includes(kind) ? "✓" : ""}
                </button>
                <button
                  aria-pressed={solo === kind}
                  onClick={() => setSolo(solo === kind ? null : kind)}
                >
                  Solo {solo === kind ? "✓" : ""}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="caption">
        Mute and solo affect your audition only. These labeled pattern
        visualizations show saved notes, not audio waveforms.
      </p>
    </section>
  );
}
