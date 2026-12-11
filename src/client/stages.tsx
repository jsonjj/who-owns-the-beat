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
    "Learn your responsibility. Every role contributes something different.",
  origin_briefing: "Meet your tools before the host starts the activity.",
  origin:
    "Originator: share the melody. Everyone else: draft, plan and suggest.",
  production_briefing: "Four source tracks, one shared composition.",
  production: "Build your part, apply it to the studio and listen together.",
  remix_briefing: "Reimagine the arrangement while preserving every source.",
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
  redesign_briefing: "Redesign revenue, control and recognition independently.",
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
      "Create a two-bar melody using C, E♭, F, G and B♭. Share your first version when ready.",
    drums:
      "Draft your groove privately. It will not enter the studio mix until you apply it.",
    bass: "Sketch a bass line in the low register. Hear how roots and space support the melody.",
    harmony:
      "Try compatible chords and textures. A rest is a creative choice too.",
    remix: "Explore arrangement ideas. Keep original source notes intact.",
    publishing:
      "Choose a direction, working title, mood and geometric cover. Ask teammates what the music feels like.",
  },
  production: {
    melody:
      "Refine the working melody. Your original submitted version is preserved.",
    drums: "Build and apply your percussion pattern to the shared studio.",
    bass: "Create and apply the low-end movement in your composition.",
    harmony: "Choose chord movement and texture, then apply your part.",
    remix: "Listen to the evolving mix and plan a build or drop.",
    publishing: "Develop your release identity and offer useful feedback.",
  },
  remix: {
    melody:
      "Check how the remix presents your melody. Compare candidates and suggest improvements.",
    drums: "Compare the groove in each candidate and vote for your preference.",
    bass: "Listen for balance and movement. Offer feedback on the arrangement.",
    harmony: "Check the texture and contrast across both sections.",
    remix:
      "Create A/B arrangements, compare them and select the final candidate.",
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
      <span className="eyebrow">
        {view.stage === "orientation"
          ? "Meet your studio responsibilities"
          : "Before the beat drops"}
      </span>
      <h1>{STAGE_NAMES[view.stage]}</h1>
      <p className="lead">{OBJECTIVES[view.stage]}</p>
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
                  harmony: "Creates chords and textures.",
                  remix: "Shapes the four-bar arrangement.",
                  publishing: "Creates the release identity and publishes.",
                }[role]}
            </p>
          </article>
        ))}
      </div>
      {view.stage === "voting_briefing" && (
        <p>
          Ballots from each studio have equal total influence, regardless of
          team size. Missing-vote studios are excluded and disclosed. Exact ties
          share the pooled prizes for the ranks they occupy.
        </p>
      )}
      {view.stage === "redesign_briefing" && (
        <p>
          Your studio facilitator edits the shared model. Everyone can propose
          alternatives, approve, or ask for a revision. A majority of your full
          studio is required. The host starts and closes the workspace manually.
        </p>
      )}
      {me && !me.spectator && (
        <button className="primary" onClick={() => void send("player.ack")}>
          {me.acknowledged ? "Understood ✓" : "I understand my next step"}
        </button>
      )}
      <p className="caption">
        Tools unlock when the host starts the activity. No timer or readiness
        button advances the workshop.
      </p>
    </section>
  );
}
export function Branding({
  view,
  studio,
  send,
}: {
  view: RoomView;
  studio: StudioView;
  send: Send;
}) {
  const direction = studio.direction;
  const [title, setTitle] = useState(direction?.title || "");
  const [mood, setMood] = useState(direction?.mood || "");
  const [cover, setCover] = useState(direction?.cover || 0);
  const [credit, setCredit] = useState(direction?.credit || "contributors");
  const [acknowledgment, setAcknowledgment] = useState(
    direction?.acknowledgment || "",
  );
  const [message, setMessage] = useState("");
  if (!direction) return null;
  return (
    <section className="panel">
      <span className="eyebrow">Publisher · release direction</span>
      <h2>Name the feeling.</h2>
      <fieldset disabled={view.clock.paused || !!studio.release}>
        <legend className="sr-only">Release branding</legend>
        <div className="split">
          <div>
            <label>
              Release title
              <input
                maxLength={60}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Give the music a title"
              />
            </label>
            <label>
              Mood / direction
              <input
                maxLength={60}
                value={mood}
                onChange={(event) => setMood(event.target.value)}
                placeholder="Warm, restless, joyful…"
              />
            </label>
            <label>
              Public release credit
              <select
                value={credit}
                onChange={(event) =>
                  setCredit(event.target.value as typeof credit)
                }
              >
                <option value="contributors">All contributors</option>
                <option value="studio">Studio collective</option>
                <option value="publisher">Publisher only</option>
              </select>
            </label>
            <label>
              Additional acknowledgment
              <input
                maxLength={160}
                value={acknowledgment}
                onChange={(event) => setAcknowledgment(event.target.value)}
              />
            </label>
          </div>
          <div>
            <Cover cover={cover} title={title || "UNTITLED"} />
            <div className="cover-options" aria-label="Cover designs">
              {Array.from({ length: 6 }, (_, index) => (
                <button
                  key={index}
                  aria-label={`Geometric cover ${index + 1}`}
                  className={cover === index ? "selected" : ""}
                  onClick={() => setCover(index)}
                >
                  {index + 1}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="button-row">
          <button
            onClick={async () => {
              const ack = await send("branding.save", {
                title,
                cover,
                mood,
                credit,
                acknowledgment,
              });
              setMessage(
                ack.ok
                  ? "Release direction saved."
                  : ack.error || "Could not save",
              );
            }}
          >
            Save release direction
          </button>
          {view.stage === "release" && (
            <button
              className="primary"
              disabled={!title.trim()}
              onClick={async () => {
                if (
                  !confirm(
                    "Publish this fictional release? Its music and metadata will lock.",
                  )
                )
                  return;
                const saved = await send("branding.save", {
                  title,
                  cover,
                  mood,
                  credit,
                  acknowledgment,
                });
                if (!saved.ok) {
                  setMessage(saved.error || "Save failed");
                  return;
                }
                const ack = await send("release.publish");
                setMessage(
                  ack.ok
                    ? "Release published and locked."
                    : ack.error || "Could not publish",
                );
              }}
            >
              Publish & lock release
            </button>
          )}
        </div>
      </fieldset>
      {view.publisherRule && (
        <p className="notice">
          Private registration rule: {view.publisherRule} This simulation does
          not transfer real rights or money. Public credit is a separate choice.
        </p>
      )}
      {!!studio.creditRequests?.length && (
        <p className="notice">
          Acknowledgment requested by{" "}
          {studio.creditRequests
            .map(
              (id) =>
                view.players.find((player) => player.id === id)?.alias ||
                "a teammate",
            )
            .join(", ")}
          .
        </p>
      )}
      <p role="status">{message}</p>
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
  const me = view.players.find((player) => player.id === view.me.playerId);
  const [first, setFirst] = useState(view.ballot?.first || "");
  const [second, setSecond] = useState(view.ballot?.second || "");
  const [message, setMessage] = useState("");
  const eligible = view.studios.filter(
    (studio) =>
      studio.release &&
      !studio.excludedReason &&
      (host || studio.id !== me?.studioId),
  );
  const judging =
    host && view.studios.filter((studio) => studio.release).length === 2;
  const canVote = judging || (!!me && !me.spectator && eligible.length >= 2);
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">Listen. Choose. Celebrate.</span>
        <h1>
          {view.stage === "vote_closed"
            ? "Ballots are locked."
            : "Which beat stays with you?"}
        </h1>
        <p>
          {view.stage === "vote_closed"
            ? "The host will reveal the charts next."
            : judging
              ? "Two-studio mode: authorized hosts/co-hosts judge the releases."
              : "Rank two different studios outside your own. First choice earns 2 points, second choice 1. Each source studio has equal influence."}
        </p>
        <span className="tag">
          {view.ballotCount}/{view.eligibleVoters} ballots received
        </span>
      </div>
      <div className="release-grid">
        {view.studios
          .filter((studio) => studio.release)
          .map((studio) => (
            <article className="panel" key={studio.id}>
              <Cover
                cover={studio.release!.cover}
                title={studio.release!.title}
              />
              <h2>{studio.release!.title}</h2>
              <p>{studio.name}</p>
              {!host && studio.id === me?.studioId ? (
                <span className="tag">Your studio · cannot vote</span>
              ) : (
                view.stage === "voting" &&
                canVote && (
                  <div className="button-row">
                    <button
                      className={first === studio.id ? "selected" : ""}
                      onClick={() => {
                        setFirst(studio.id);
                        if (second === studio.id) setSecond("");
                      }}
                    >
                      1st choice {first === studio.id ? "✓" : ""}
                    </button>
                    <button
                      className={second === studio.id ? "selected" : ""}
                      onClick={() => {
                        setSecond(studio.id);
                        if (first === studio.id) setFirst("");
                      }}
                    >
                      2nd choice {second === studio.id ? "✓" : ""}
                    </button>
                  </div>
                )
              )}
            </article>
          ))}
      </div>
      {view.stage === "voting" && canVote && (
        <section className="panel">
          <button
            className="primary"
            disabled={
              !first || !second || first === second || view.clock.paused
            }
            onClick={async () => {
              const ack = await send(judging ? "judging.save" : "vote.save", {
                first,
                second,
              });
              setMessage(
                ack.ok
                  ? "Ballot saved. You can change it until the host closes voting."
                  : ack.error || "Could not save ballot",
              );
            }}
          >
            {view.ballot ? "Update ballot" : "Submit ballot"}
          </button>
          <p role="status">
            {message ||
              (view.ballot
                ? "Your current ballot is saved."
                : "Select both choices to submit.")}
          </p>
        </section>
      )}
      {!canVote && view.stage === "voting" && (
        <p className="notice">
          {view.unranked
            ? "This is an unranked workshop. No prize is awarded."
            : eligible.length < 2
              ? "This lineup needs host/co-host judging or unranked mode."
              : "Spectators can listen; ballots are for eligible participants."}
        </p>
      )}
    </>
  );
}
export function Charts({ view }: { view: RoomView }) {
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
            : "Exact ties share the pooled awards for occupied ranks. These are fictional dollars."}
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
              <strong>{dollars(result.prizeCents)}</strong>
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
            rankings; rounded display values never break a tie.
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
  const [selected, setSelected] = useState(
    view.studios.find((studio) =>
      studio.members.includes(view.me.playerId || ""),
    )?.id ||
      view.studios[0]?.id ||
      "",
  );
  const studio =
    view.studios.find((item) => item.id === selected) || view.studios[0];
  const result = view.results?.find((item) => item.studioId === studio?.id);
  const me = view.players.find((player) => player.id === view.me.playerId);
  const myStudio = studio?.members.includes(me?.id || "");
  if (!studio) return null;
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">Creation ≠ credit ≠ control</span>
        <h1>
          {view.stage === "history"
            ? "Follow the contribution."
            : "Who owns the beat?"}
        </h1>
        <p>
          The rules assigned the outcome. This is a critique of the system, not
          a judgment of the person playing Publisher.
        </p>
      </div>
      <label>
        Explore a studio
        <select
          value={studio.id}
          onChange={(event) => setSelected(event.target.value)}
        >
          {view.studios.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {view.stage === "ownership" && (
        <>
          <div className="reveal-grid">
            <section className="panel">
              <span className="eyebrow">Actual creation</span>
              <h2>Many hands.</h2>
              <p>
                {studio.history?.length || 0} accepted contribution records
                across melody, beat, bass, harmony, remix and branding.
              </p>
            </section>
            <section className="panel">
              <span className="eyebrow">Public release credit</span>
              <h2>
                {studio.release?.credit === "publisher"
                  ? "Publisher"
                  : studio.release?.credit === "studio"
                    ? "Studio collective"
                    : "All contributors"}
              </h2>
              <p>
                {studio.release?.acknowledgment ||
                  "Credit and compensation are independent."}
              </p>
            </section>
            <section className="panel highlight">
              <span className="eyebrow">Registered fictional rights</span>
              <h2>Publisher · 100%</h2>
              <p>
                Publisher receives {dollars(result?.prizeCents || 0)}. Every
                other responsibility receives $0 under the original rules.
              </p>
            </section>
          </div>
          {myStudio && me && (
            <section className="panel personal-result">
              <h2>{me.alias}, your contribution matters.</h2>
              <p>
                Your responsibility:{" "}
                {me.roles.map((role) => ROLE_NAMES[role]).join(" + ")}.
              </p>
              <strong>
                {dollars(
                  me.roles.includes("publishing") ? result?.prizeCents || 0 : 0,
                )}{" "}
                fictional earnings
              </strong>
              <p>
                {me.roles.includes("publishing")
                  ? "100% registered in-game ownership. This does not claim you created the source tracks."
                  : "0% registered in-game ownership, even though creative contributions are recorded."}
              </p>
              <p>
                Public credit:{" "}
                {studio.release?.credit === "contributors" ||
                studio.release?.credit === "studio" ||
                me.roles.includes("publishing")
                  ? "Acknowledged"
                  : "Not individually acknowledged"}
                .
              </p>
            </section>
          )}
        </>
      )}
      <section className="panel">
        <h2>Hear the work behind the release.</h2>
        <div className="button-row">
          {[
            ["First submitted melody", studio.originSnapshot],
            ["Production checkpoint", studio.productionSnapshot],
            ["Final remix checkpoint", studio.remixSnapshot],
            ["Locked release", studio.release?.music],
          ].map(([label, music]) => (
            <button
              key={label as string}
              disabled={!music}
              onClick={() => void preview(music as Music)}
            >
              ▶ {label as string}
            </button>
          ))}
        </div>
        <p className="caption">
          These are actual saved checkpoints, not an invented step-by-step
          timeline. Missing checkpoints are unavailable.
        </p>
        <ol className="timeline">
          {studio.history?.map((item) => (
            <li key={item.id}>
              <span>
                {new Date(item.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
              <strong>{ROLE_NAMES[item.role]}</strong>
              <p>
                {item.action} ·{" "}
                {item.playerId === "system"
                  ? "Explicit system fallback"
                  : view.me.kind === "projector"
                    ? "Participant contribution"
                    : view.players.find((player) => player.id === item.playerId)
                        ?.alias || "Former participant"}{" "}
                · revision {item.revision}
              </p>
              {item.snapshot && (
                <button onClick={() => void preview(item.snapshot!)}>
                  ▶ Play saved checkpoint
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
      <section className="panel">
        <h2>Who gets to turn sound into property?</h2>
        <p>
          What differs between creating, being acknowledged and receiving
          payment? How might a sound carry community history beyond individual
          ownership?
        </p>
        <p className="caption">
          This simplified workshop is not a statement of current copyright law
          or a recreation of historical financial arrangements.
        </p>
      </section>
    </>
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
  enableAudio: () => Promise<void>;
  outputId: string;
}) {
  const order = view.listeningOrder;
  const [now, setNow] = useState(Date.now());
  const serverOffset = useRef(view.serverNow - Date.now());
  useEffect(() => {
    serverOffset.current = view.serverNow - Date.now();
  }, [view.serverNow]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  const duration = view.settings.listeningRepeats * 9.6;
  const position = Math.min(
    duration,
    Math.max(
      0,
      view.playback.position +
        (view.playback.status === "playing"
          ? (now + serverOffset.current - view.playback.startedAt) / 1000
          : 0),
    ),
  );
  const [selected, setSelected] = useState(
    view.playback.studioId || order[0] || "",
  );
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (view.playback.studioId) setSelected(view.playback.studioId);
  }, [view.playback.studioId]);
  const studio = view.studios.find((item) => item.id === selected);
  return (
    <>
      <div className="section-intro">
        <span className="eyebrow">The listening party</span>
        <h1>
          Give every studio
          <br />
          the same stage.
        </h1>
        <p>
          Four bars. One original release. Equal listening time and normalized
          classroom playback.
        </p>
      </div>
      {host && (
        <label>
          Listening order
          <select
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            {order.map((id, index) => (
              <option key={id} value={id}>
                {index + 1}.{" "}
                {view.studios.find((item) => item.id === id)?.release?.title ||
                  "Release"}
              </option>
            ))}
          </select>
        </label>
      )}
      {studio?.release && (
        <section className="listening-card panel">
          <Cover cover={studio.release.cover} title={studio.release.title} />
          <div>
            <span className="eyebrow">{studio.name}</span>
            <h2>{studio.release.title}</h2>
            <p>
              100 BPM · C minor ·{" "}
              {view.settings.listeningRepeats === 2 ? "19.2" : "9.6"} seconds +
              equal audio tail
            </p>
            <p className="tag">Classroom transport: {view.playback.status}</p>
            <label className="playback-progress">
              Classroom playback progress
              <progress max={duration} value={position} />
              <span>
                {position.toFixed(1)} / {duration.toFixed(1)} seconds
              </span>
            </label>
            {host && (
              <>
                <div className="button-row">
                  <button
                    onClick={() =>
                      void send("playback.control", { action: "previous" })
                    }
                  >
                    ← Previous
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      await enableAudio();
                      await send("playback.control", {
                        action: "play",
                        studioId: selected,
                        outputId: view.playback.outputId || outputId,
                      });
                    }}
                  >
                    ▶ Play in classroom
                  </button>
                  <button
                    onClick={() =>
                      void send("playback.control", { action: "pause" })
                    }
                  >
                    Pause
                  </button>
                  <button
                    onClick={() =>
                      void send("playback.control", { action: "stop" })
                    }
                  >
                    Stop
                  </button>
                  <button
                    onClick={() =>
                      void send("playback.control", { action: "next" })
                    }
                  >
                    Next →
                  </button>
                </div>
                <div className="button-row">
                  <button onClick={() => void preview(studio.release!.music)}>
                    ▶ Private audition
                  </button>
                  <button
                    onClick={async () => {
                      setStatus("Rendering and checking audio…");
                      try {
                        const rendered = await renderMusic(
                          studio.release!.music,
                          view.settings.listeningRepeats,
                        );
                        downloadBlob(
                          rendered.wav,
                          `${studio.release!.title.replace(/[^a-z0-9-]/gi, "_")}.wav`,
                        );
                        setStatus(
                          `WAV ready · ${rendered.duration.toFixed(1)}s · peak ${rendered.peak.toFixed(3)}`,
                        );
                      } catch (error) {
                        setStatus((error as Error).message);
                      }
                    }}
                  >
                    Render / download WAV
                  </button>
                </div>
                <p role="status">{status}</p>
              </>
            )}
            {!host &&
              view.settings.personalListening &&
              view.me.kind !== "projector" && (
                <button onClick={() => void preview(studio.release!.music)}>
                  ▶ Personal replay (use headphones)
                </button>
              )}
          </div>
        </section>
      )}
      <div className="listening-order">
        {order.map((id, index) => (
          <span
            key={id}
            className={id === view.playback.studioId ? "selected" : ""}
          >
            {index + 1}. {view.studios.find((item) => item.id === id)?.name}
          </span>
        ))}
      </div>
      <p className="caption">
        Only the designated host/projector browser plays classroom audio. Enable
        audio there with a gesture. Participant devices stay silent unless
        personal replay is explicitly enabled.
      </p>
    </>
  );
}
export function StudioMix({
  studio,
  preview,
  view,
}: {
  studio: StudioView;
  preview: Preview;
  view?: RoomView;
}) {
  const [mute, setMute] = useState<string[]>([]);
  const [solo, setSolo] = useState<string | null>(null);
  const music = musicOf(studio);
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
            if (music)
              void preview({
                ...music,
                tracks: Object.fromEntries(
                  Object.entries(music.tracks).map(([kind, track]) => [
                    kind,
                    {
                      ...track,
                      volume:
                        mute.includes(kind) || (solo && solo !== kind)
                          ? 0
                          : track.volume,
                    },
                  ]),
                ) as Music["tracks"],
              });
          }}
        >
          ▶ Preview working mix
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
              <span>
                {track.notes.length} notes · {track.instrument} · r
                {track.revision}
              </span>
              <div
                className="pattern-mini"
                role="img"
                aria-label={`${kind} pattern visualization`}
              >
                {Array.from({ length: 16 }, (_, step) => (
                  <i
                    key={step}
                    className={
                      track.notes.some(
                        (note) =>
                          note.step ===
                          (kind === "drums"
                            ? step * 2
                            : kind === "harmony"
                              ? Math.floor(step / 4)
                              : step),
                      )
                        ? "on"
                        : ""
                    }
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
