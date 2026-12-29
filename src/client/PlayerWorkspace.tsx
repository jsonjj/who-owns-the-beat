import { useEffect, useState } from "react";
import type { RoomView, StudioView, TrackKind } from "../shared/types";
import { ROLE_NAMES, ROLES } from "../shared/types";
import type { Send } from "./api";
import { TrackEditor, RemixEditor, type Preview } from "./editors";
import { Branding, Cover, Feedback, StudioMix } from "./stages";
import { TaskFlow, TaskLink } from "./journey";

export function PlayerWorkspace({
  view,
  studio,
  send,
  preview,
  playhead,
  stop,
  practice,
  onPracticeNext,
}: {
  view: RoomView;
  studio: StudioView;
  send: Send;
  preview: Preview;
  playhead: number;
  stop: () => void;
  practice: boolean;
  onPracticeNext: () => Promise<void>;
}) {
  const me = view.players.find((p) => p.id === view.me.playerId)!;
  const roles = me.roles.filter(
    (r): r is TrackKind =>
      ["melody", "drums", "bass", "harmony"].includes(r) &&
      (!practice || view.stage !== "origin" || r === "melody"),
  );
  const partSaved = (r: TrackKind) =>
    view.stage === "origin" && r !== "melody"
      ? (view.ownDrafts?.[r]?.revision ?? 0) > 0
      : (studio.tracks?.[r]?.revision ?? 0) > 0;
  const progressKey =
    "beat.part-progress:" +
    view.id +
    ":" +
    view.phaseEpoch +
    ":" +
    view.me.playerId;
  const savedProgress = () => {
    try {
      return JSON.parse(localStorage.getItem(progressKey) || "null") as {
        part: TrackKind;
        finished: TrackKind[];
      } | null;
    } catch {
      return null;
    }
  };
  const [finished, setFinished] = useState<TrackKind[]>(
    () =>
      savedProgress()?.finished?.filter((r) => roles.includes(r)) ??
      (practice ? roles.filter(partSaved) : []),
  );
  const [part, setPart] = useState<TrackKind>(() => {
    const remembered = savedProgress()?.part;
    return remembered && roles.includes(remembered)
      ? remembered
      : roles.find((r) => (practice ? !finished.includes(r) : !partSaved(r))) ||
          roles[0] ||
          "melody";
  });
  useEffect(() => {
    try {
      localStorage.setItem(progressKey, JSON.stringify({ part, finished }));
    } catch {
      /* Saving music still uses the normal command. */
    }
  }, [progressKey, part, finished]);
  const [done, setDone] = useState(me.ready);
  const [message, setMessage] = useState("");
  const [helpError, setHelpError] = useState("");
  const helpPending = !!view.helpRequests?.some(
    (request) => request.playerId === me.id,
  );
  const teamReady = studio.members.filter(
    (id) => view.players.find((p) => p.id === id)?.ready,
  ).length;
  const complete = async () => {
    if (practice) {
      const completed = [...new Set([...finished, part])];
      setFinished(completed);
      const nextPart =
        view.stage === "production"
          ? roles.find((r) => !completed.includes(r))
          : undefined;
      if (nextPart) {
        setPart(nextPart);
        setMessage("");
        return;
      }
      await onPracticeNext();
      return;
    }
    const next = roles.find((r) => r !== part && !partSaved(r));
    if (next) {
      setPart(next);
      setMessage(`Part saved. Next, complete your ${ROLE_NAMES[next]} role.`);
    } else setDone(true);
  };
  const editAgain = async () => {
    const ack = await send("player.ready", { ready: false });
    if (ack.ok) setDone(false);
    else setMessage(ack.error || "Could not reopen your task");
  };
  const canSource =
    ["origin", "production"].includes(view.stage) && roles.length > 0;
  const remixer = me.roles.includes("remix");
  const publisher = me.roles.includes("publishing");
  const preparing = view.stage === "origin" || view.stage === "production";
  const plannedRemix = !practice && remixer && preparing && canSource;
  const plannedRelease =
    publisher &&
    !practice &&
    (view.stage === "remix" || (preparing && canSource));
  const preparationComplete = async () => {
    const ack = await send("player.ready", {
      ready: true,
      expectedPhaseEpoch: view.phaseEpoch,
    });
    if (ack.ok) setDone(true);
    else setMessage(ack.error || "Your idea is saved; try finishing again.");
  };
  const savedCount = roles.filter((r) =>
    practice ? finished.includes(r) : partSaved(r),
  ).length;
  const partNames: Record<TrackKind, string> = {
    melody: "Melody",
    drums: "Drums",
    bass: "Bass",
    harmony: "Chords",
  };
  const handoff =
    view.stage === "origin"
      ? "Next, the production team builds drums, bass and chords around the original melody."
      : view.stage === "production"
        ? "Next, your Remixer uses the shared parts to arrange the final track."
        : view.stage === "remix"
          ? "Next, your Publisher uses the selected arrangement to release the track."
          : "Next, the class hears and votes for the released tracks.";
  const task = done ? (
    <div className="panel task-complete milestone-complete">
      <h2>
        {view.stage === "release" && studio.release && publisher
          ? "Published and locked"
          : view.stage === "origin" && canSource && !roles.includes("melody")
            ? "Your private draft is saved."
            : view.stage === "remix"
              ? remixer
                ? "Remix selected for release."
                : "Preference sent."
              : publisher && preparing && !canSource
                ? "Release plan shared ✓"
                : "Your task is complete ✓"}
      </h2>
      {view.stage === "release" && studio.release && publisher ? (
        <>
          <Cover cover={studio.release.cover} title={studio.release.title} />
          <button onClick={() => void preview(studio.release!.music)}>
            ▶ Listen to our release
          </button>
        </>
      ) : (
        <p>
          {view.stage === "origin" && canSource && !roles.includes("melody")
            ? "Your draft is saved for production. When the host starts that activity, you can share it with your studio."
            : publisher && preparing && !canSource
              ? "Your title and credits are saved. You can revise them now; the release is only locked during the publishing round. Wait for the host to advance."
              : "Your current task is complete. You can listen to your studio’s track or edit again until the host moves everyone to the next activity."}
        </p>
      )}
      {!practice && (
        <div className="handoff-note">
          <strong>Where your work goes next</strong>
          <span>{handoff}</span>
        </div>
      )}
      {!practice && (
        <div className="team-wait" role="status">
          <strong>
            {teamReady} of {studio.members.length} studio members ready
          </strong>
          <progress
            max={Math.max(1, studio.members.length)}
            value={teamReady}
            aria-label="Studio readiness"
          />
          <p>
            {teamReady === studio.members.length
              ? "Your studio is ready. The host will start the next activity."
              : "You can listen or help your teammates while the host waits for the class."}
          </p>
        </div>
      )}
      {!(publisher && view.stage === "release" && studio.release) && (
        <button onClick={() => void editAgain()}>Edit my saved task</button>
      )}
      <div className="button-row">
        <TaskLink to="listen" primary guide>
          Listen to our track
        </TaskLink>
        {!practice && <TaskLink to="notes">Help my studio</TaskLink>}
        {plannedRemix && <TaskLink to="remix-plan">Plan my remix</TaskLink>}
        {plannedRelease && (
          <TaskLink to="release-plan">Plan our release</TaskLink>
        )}
      </div>
    </div>
  ) : (
    <>
      {canSource && (
        <>
          {!practice && roles.length > 1 && (
            <div className="instrument-progress">
              <p>
                <strong>
                  {savedCount}/{roles.length} instruments saved
                </strong>{" "}
                · Switch parts any time
              </p>
              <div
                className="part-checklist"
                role="group"
                aria-label="Switch directly between instruments"
              >
                {roles.map((r) => (
                  <button
                    key={r}
                    aria-pressed={part === r}
                    className={part === r ? "selected" : ""}
                    onClick={() => {
                      if (part !== r) {
                        stop();
                        setPart(r);
                      }
                    }}
                  >
                    {partNames[r]}
                    {(practice ? finished.includes(r) : partSaved(r))
                      ? " ✓"
                      : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
          {roles.map((kind) => (
            <div
              key={kind}
              className="instrument-editor"
              hidden={kind !== part}
            >
              <TrackEditor
                kind={kind}
                studio={studio}
                view={view}
                send={send}
                preview={preview}
                playhead={playhead}
                stop={stop}
                practice={practice}
                onComplete={() => void complete()}
              />
            </div>
          ))}
        </>
      )}
      {remixer &&
        (!canSource || view.stage === "remix") &&
        ["origin", "production", "remix"].includes(view.stage) && (
          <RemixEditor
            studio={studio}
            view={view}
            send={send}
            preview={preview}
            editable={!view.clock.paused}
            finalSelection={view.stage === "remix"}
            practice={practice}
            onComplete={() =>
              void (preparing ? preparationComplete() : complete())
            }
          />
        )}
      {view.stage === "remix" && !remixer && (
        <RemixEditor
          studio={studio}
          view={view}
          send={send}
          preview={preview}
          editable={false}
          onComplete={() => setDone(true)}
        />
      )}
      {publisher &&
        !plannedRelease &&
        (!practice || view.stage === "release") && (
          <Branding
            studio={studio}
            view={view}
            send={send}
            preview={preview}
            onComplete={() => void complete()}
          />
        )}

      {view.stage === "release" && !publisher && (
        <div className="panel">
          <h2>Review your release</h2>
          <p>
            {studio.release?.title ||
              studio.direction?.title ||
              "Your Publisher is preparing the release."}
          </p>
          <p className="task-guidance">
            Listen once, then request public credit if you want your
            contribution acknowledged. Your Publisher makes the final release
            and locks it; finishing this review does not publish the track.
          </p>
          <TaskLink to="listen" primary>
            Listen to our final track →
          </TaskLink>
          <CreditRequest studio={studio} view={view} send={send} />
          <button
            className="primary"
            onClick={async () => {
              const ack = await send("player.ready", {
                ready: true,
                expectedPhaseEpoch: view.phaseEpoch,
              });
              if (ack.ok) setDone(true);
            }}
          >
            Finish my review ✓
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </>
  );
  return (
    <TaskFlow
      label={practice ? "Solo activity" : "Your studio"}
      homeLabel="Your task"
      menuText={practice ? "Activity options" : "Studio options"}
      compactIntro
      screens={[
        {
          id: "work",
          title:
            view.stage === "release"
              ? publisher
                ? "Prepare your release"
                : "Your finished track"
              : view.stage === "remix"
                ? "Choose the remix"
                : publisher && !canSource
                  ? "Plan your release"
                  : remixer && !canSource
                    ? "Plan your remix"
                    : canSource
                      ? {
                          melody: "Make a melody",
                          drums: "Drum beat",
                          bass: "Add a bass line",
                          harmony: "Choose chords",
                        }[part]
                      : "Your task",
          content: (
            <>
              <div
                className={
                  "work-content" +
                  (!done &&
                  (canSource ||
                    view.stage === "remix" ||
                    (remixer &&
                      ["origin", "production", "remix"].includes(view.stage)) ||
                    (publisher &&
                      !plannedRelease &&
                      (!practice || view.stage === "release")))
                    ? " focused-editor"
                    : "")
                }
                hidden={view.clock.paused}
              >
                {task}
              </div>
              {view.clock.paused && (
                <StudioMix
                  studio={studio}
                  preview={preview}
                  view={view}
                  playhead={playhead}
                  stop={stop}
                />
              )}
            </>
          ),
        },
        ...(canSource && roles.length > 1
          ? [
              {
                id: "instruments",
                title: "Switch instrument",
                description: "Choose another part to edit",
                content: (
                  <>
                    <p>
                      Choose the part you want to work on. Saved parts have a
                      check mark.
                    </p>
                    <nav
                      className="part-checklist"
                      aria-label="Your instruments"
                    >
                      {roles.map((r) => (
                        <button
                          key={r}
                          className={part === r ? "selected" : ""}
                          aria-label={
                            ROLE_NAMES[r] +
                            ((practice ? finished.includes(r) : partSaved(r))
                              ? " done"
                              : "")
                          }
                          aria-pressed={part === r}
                          onClick={() => setPart(r)}
                        >
                          {
                            {
                              melody: "Melody",
                              drums: "Drums",
                              bass: "Bass",
                              harmony: "Chords",
                            }[r]
                          }{" "}
                          {(practice ? finished.includes(r) : partSaved(r))
                            ? "✓"
                            : ""}
                        </button>
                      ))}
                    </nav>
                    <TaskLink to="work" primary>
                      Open selected instrument →
                    </TaskLink>
                  </>
                ),
              },
            ]
          : []),
        {
          id: "listen",
          title: "Listen to our track",
          description: "Hear the shared mix and individual parts",
          content: (
            <>
              <section
                className="panel studio-contribution-overview"
                aria-label="Studio contributions"
              >
                <h3>Who made each part?</h3>
                <div className="contribution-cards">
                  {ROLES.map((role) => {
                    const person = view.players.find(
                      (p) =>
                        studio.members.includes(p.id) && p.roles.includes(role),
                    );
                    const shared =
                      role === "publishing"
                        ? !!studio.release
                        : role === "remix"
                          ? !!studio.history?.some(
                              (h) =>
                                h.role === "remix" &&
                                h.action.startsWith("Selected candidate"),
                            )
                          : (studio.tracks?.[role]?.revision ?? 0) > 0;
                    return (
                      <div key={role}>
                        <strong>{ROLE_NAMES[role]}</strong>
                        <span>
                          {person?.alias || "Not assigned"}
                          {person?.id === me.id ? " (you)" : ""}
                        </span>
                        <span>{shared ? "Shared ✓" : "Not finalized"}</span>
                      </div>
                    );
                  })}
                </div>
                <p>
                  Only shared work appears here. Private drafts stay private.
                </p>
              </section>
              <StudioMix
                studio={studio}
                preview={preview}
                view={view}
                playhead={playhead}
                stop={stop}
              />
            </>
          ),
        },
        ...(plannedRemix
          ? [
              {
                id: "remix-plan",
                title: "Plan your remix",
                description: "Try an arrangement before the remix activity",
                content: (
                  <RemixEditor
                    studio={studio}
                    view={view}
                    send={send}
                    preview={preview}
                    editable={!view.clock.paused}
                  />
                ),
              },
            ]
          : []),
        ...(plannedRelease
          ? [
              {
                id: "release-plan",
                title: "Plan your release",
                description: "Choose an identity before the release activity",
                content: (
                  <Branding
                    studio={studio}
                    view={view}
                    send={send}
                    preview={preview}
                  />
                ),
              },
            ]
          : []),
        ...(!practice
          ? [
              {
                id: "notes",
                title: "Talk with your studio",
                description: "Send feedback or ask the host for help",
                content: (
                  <>
                    <Feedback studio={studio} view={view} send={send} />
                    {!publisher && view.stage !== "release" && (
                      <CreditRequest studio={studio} view={view} send={send} />
                    )}
                    <button
                      disabled={helpPending}
                      onClick={async () => {
                        const ack = await send("help.request");
                        setHelpError(
                          ack.ok ? "" : ack.error || "Could not request help",
                        );
                      }}
                    >
                      {helpPending
                        ? "Help requested ✓"
                        : "Ask the host for help"}
                    </button>
                    {(helpPending || helpError) && (
                      <p role="status">
                        {helpPending
                          ? "The host has your help request. You can keep working while you wait."
                          : helpError}
                      </p>
                    )}
                  </>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

function CreditRequest({
  studio,
  view,
  send,
}: {
  studio: StudioView;
  view: RoomView;
  send: Send;
}) {
  const [requested, setRequested] = useState(
    studio.creditRequests?.includes(view.me.playerId || "") || false,
  );
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        disabled={requested || view.clock.paused}
        onClick={async () => {
          const ack = await send("credit.request");
          if (ack.ok) setRequested(true);
          setMessage(
            ack.ok
              ? "Publisher notified ✓"
              : ack.error || "Could not send request",
          );
        }}
      >
        {requested ? "Credit requested ✓" : "Ask to be acknowledged"}
      </button>
      <p role="status">{message}</p>
    </>
  );
}
