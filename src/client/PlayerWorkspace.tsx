import { useState } from "react";
import type { RoomView, StudioView, TrackKind } from "../shared/types";
import { ROLE_NAMES } from "../shared/types";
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
  const [part, setPart] = useState<TrackKind>(
    roles.find((r) => !studio.tracks?.[r].revision) || roles[0] || "melody",
  );
  const [done, setDone] = useState(me.ready);
  const [message, setMessage] = useState("");
  const complete = async () => {
    if (practice) {
      const nextPart =
        view.stage === "production"
          ? roles.find((r) => r !== part && !studio.tracks?.[r].revision)
          : undefined;
      if (nextPart) {
        setPart(nextPart);
        setMessage("Part saved. Next, add another instrument.");
        return;
      }
      await onPracticeNext();
      return;
    }
    const next = roles.find(
      (r) =>
        r !== part &&
        (view.stage === "origin"
          ? !view.ownDrafts?.[r]?.revision
          : !studio.tracks?.[r].revision),
    );
    if (next) {
      setPart(next);
      setMessage("Part saved. Next, finish your other instrument.");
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
  const plannedRelease = publisher && view.stage === "remix" && !practice;
  const preparationComplete = async () => {
    const ack = await send("player.ready", {
      ready: true,
      expectedPhaseEpoch: view.phaseEpoch,
    });
    if (ack.ok) setDone(true);
    else setMessage(ack.error || "Your idea is saved; try finishing again.");
  };
  const task = done ? (
    <div className="panel task-complete">
      <span className="eyebrow">Your part is finished ✓</span>
      <h2>
        {view.stage === "release" && studio.release && publisher
          ? "Published and locked"
          : view.stage === "origin" && canSource && !roles.includes("melody")
            ? "Your private draft is saved."
            : view.stage === "remix"
              ? remixer
                ? "Remix selected for release."
                : "Preference sent."
              : "Shared with your studio."}
      </h2>
      {view.stage === "release" && studio.release && publisher ? (
        <>
          <Cover cover={studio.release.cover} title={studio.release.title} />
          <button onClick={() => void preview(studio.release!.music)}>
            ▶ Listen to our release
          </button>
        </>
      ) : (
        <p>You can keep experimenting until the host moves on.</p>
      )}
      {!(publisher && view.stage === "release" && studio.release) && (
        <button className="primary" onClick={() => void editAgain()}>
          Return to my task
        </button>
      )}
      <div className="button-row">
        <TaskLink to="listen">Listen to our track</TaskLink>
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
          {roles.length > 1 && (
            <nav className="part-checklist" aria-label="Your instruments">
              {roles.map((r) => (
                <button
                  key={r}
                  className={part === r ? "selected" : ""}
                  onClick={() => setPart(r)}
                >
                  {ROLE_NAMES[r]}{" "}
                  {(
                    view.stage === "origin"
                      ? view.ownDrafts?.[r]?.revision
                      : studio.tracks?.[r].revision
                  )
                    ? "✓"
                    : "○"}
                </button>
              ))}
            </nav>
          )}
          {roles.map((kind) => (
            <div key={kind} hidden={kind !== part}>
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
      {plannedRemix && <TaskLink to="remix-plan">Plan your remix</TaskLink>}
      {plannedRelease && (
        <TaskLink to="release-plan">Plan your release</TaskLink>
      )}
      {view.stage === "release" && !publisher && (
        <div className="panel">
          <h2>Review your release</h2>
          <p>
            {studio.release?.title ||
              studio.direction?.title ||
              "Your Publisher is preparing the release."}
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
                    : "Make your part",
          content: (
            <>
              <div hidden={view.clock.paused}>{task}</div>
              {view.clock.paused && (
                <StudioMix studio={studio} preview={preview} view={view} />
              )}
            </>
          ),
        },
        {
          id: "listen",
          title: "Listen to our track",
          description: "Hear the shared mix and individual parts",
          content: <StudioMix studio={studio} preview={preview} view={view} />,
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
                      onClick={async () => {
                        const ack = await send("help.request");
                        setMessage(
                          ack.ok
                            ? "The host has your help request."
                            : ack.error || "Could not request help",
                        );
                      }}
                    >
                      Ask the host for help
                    </button>
                    {message && <p role="status">{message}</p>}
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
