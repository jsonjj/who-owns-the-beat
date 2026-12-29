import { useEffect, useState } from "react";
import type {
  Arrangement,
  Music,
  RoomView,
  StudioView,
  Track,
  TrackKind,
} from "../shared/types";
import { ROLE_NAMES } from "../shared/types";
import { editorStarterTrack } from "../shared/domain";
import type { Send } from "./api";
import { INSTRUMENTS } from "../audio/instruments";
export type Preview = ((music: Music) => Promise<void>) & {
  isPlaying?: () => boolean;
};
export function musicOf(studio: StudioView): Music | null {
  return studio.tracks && studio.arrangement
    ? {
        tracks: studio.tracks,
        arrangement: studio.arrangement,
        seed: parseInt(studio.id.replace(/-/g, "").slice(0, 7), 16) || 1,
      }
    : (studio.release?.music ?? null);
}
const pitches: Record<TrackKind, number[]> = {
  melody: [70, 67, 65, 63, 60],
  bass: [46, 43, 41, 39, 36],
  drums: [0, 1, 2, 3, 4, 5],
  harmony: [48, 51, 55, 58],
};
const pitchNames: Record<TrackKind, string[]> = {
  melody: ["B♭", "G", "F", "E♭", "C"],
  bass: ["B♭", "G", "F", "E♭", "C"],
  drums: ["Kick", "Snare", "Closed hat", "Open hat", "Clap", "Percussion"],
  harmony: ["C minor", "E♭", "Cm7", "E♭ add6"],
};

import { beatPage } from "./experience";
import { PatternMeter } from "./studio";
import {
  TaskFlow,
  TaskLink,
  useTaskNavigation,
  useCompact,
  readPrivateDraft,
  writePrivateDraft,
  clearPrivateDraft,
} from "./journey";

const plainRole: Record<TrackKind, string> = {
  melody: "Melody",
  drums: "Drums",
  bass: "Bass",
  harmony: "Chords",
};
function tutorialKey(view: RoomView, kind: TrackKind) {
  return "beat.learn.v1:" + view.id + ":" + kind;
}
function tutorialSeen(view: RoomView, kind: TrackKind) {
  try {
    return localStorage.getItem(tutorialKey(view, kind)) === "yes";
  } catch {
    return false;
  }
}
function TrackTutorial({
  kind,
  studio,
  preview,
  stop,
  onDone,
}: {
  kind: TrackKind;
  studio: StudioView;
  preview: Preview;
  stop: () => void;
  onDone: () => void;
}) {
  const go = useTaskNavigation();
  const [pads, setPads] = useState([true, false, false, true]);
  const [chord, setChord] = useState(48);
  const [heard, setHeard] = useState(false);
  const demo = () => {
    const music = musicOf(studio);
    if (!music) return;
    const notes =
      kind === "harmony"
        ? [0, 1, 2, 3].map((step) => ({
            step,
            pitch: chord,
            length: 1,
            velocity: 0.75,
          }))
        : pads.flatMap((on, i) =>
            on
              ? [
                  {
                    step: i * (kind === "drums" ? 2 : 1),
                    pitch:
                      kind === "drums"
                        ? i % 2
                          ? 1
                          : 0
                        : pitches[kind][i % pitches[kind].length],
                    length: 1,
                    velocity: 0.8,
                  },
                ]
              : [],
          );
    const tracks = Object.fromEntries(
      Object.entries(music.tracks).map(([k, t]) => [
        k,
        k === kind ? { ...t, notes, volume: 0.8 } : { ...t, volume: 0 },
      ]),
    ) as Music["tracks"];
    setHeard(true);
    void preview({
      ...music,
      tracks,
      arrangement: {
        ...music.arrangement,
        sections: music.arrangement.sections.map((s) => ({
          ...s,
          tracks: { ...s.tracks, [kind]: true },
          volumes: { ...s.volumes, [kind]: 1 },
        })),
      },
    });
  };
  return (
    <section
      className="learn-card"
      aria-label={"Try the " + plainRole[kind] + " tutorial"}
    >
      <span className="learn-kicker">
        Practice example · not your real track
      </span>
      <h2>
        {kind === "harmony" ? "Try choosing a chord" : "Try making a sound"}
      </h2>
      <p>
        {kind === "harmony"
          ? "Chords are notes that play together. Pick one for each section."
          : "Tap squares to turn sounds on or off. Play moves left to right."}
      </p>
      {kind === "harmony" ? (
        <label>
          Example chord
          <select
            value={chord}
            onChange={(e) => setChord(Number(e.target.value))}
          >
            {pitches.harmony.map((p, i) => (
              <option key={p} value={p}>
                {pitchNames.harmony[i]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="learn-pads" aria-label="Example pattern">
          {pads.map((on, i) => (
            <button
              key={i}
              className={"note " + (on ? "on" : "")}
              aria-label={"Example square " + (i + 1)}
              aria-pressed={on}
              onClick={() => setPads(pads.map((v, j) => (i === j ? !v : v)))}
            >
              {on ? "●" : "·"}
            </button>
          ))}
        </div>
      )}
      <button className="full" onClick={demo}>
        ▶ {heard ? "Hear it again" : "Hear the example"}
      </button>
      <div className="learn-tips">
        <p>
          <strong>Save only</strong> saves your work; stay here.
        </p>
        <p>
          <strong>Finish</strong> saves your part and marks it done.
        </p>
      </div>
      <button
        className="primary full"
        onClick={() => {
          stop();
          onDone();
          go("edit");
        }}
      >
        Start editing →
      </button>
    </section>
  );
}
export function TrackEditor({
  kind,
  studio,
  view,
  send,
  preview,
  playhead,
  stop,
  onComplete,
  practice = false,
}: {
  kind: TrackKind;
  studio: StudioView;
  view: RoomView;
  send: Send;
  preview: Preview;
  playhead: number;
  stop: () => void;
  onComplete?: () => void;
  practice?: boolean;
}) {
  const saved = view.ownDrafts?.[kind] ?? studio.tracks?.[kind];
  const seed = parseInt(studio.id.replace(/-/g, "").slice(0, 7), 16) || 1;
  const starting =
    !!saved &&
    !view.ownDrafts?.[kind] &&
    saved.revision === 0 &&
    !saved.notes.length;
  const base = starting ? editorStarterTrack(saved!, seed) : saved;
  const key =
    "beat.private-track:" + view.id + ":" + view.me.playerId + ":" + kind;
  const legacyKey =
    "beat.draft:" + view.id + ":" + view.me.playerId + ":" + kind;
  const current = {
    shared: studio.tracks?.[kind].revision ?? 0,
    private: view.ownDrafts?.[kind]?.revision ?? 0,
  };
  const version = (r: typeof current) => r.shared + ":" + r.private;
  const [track, setTrack] = useState<Track>(
    () => readPrivateDraft<Track>(key, version(current)) ?? base!,
  );
  const [dirty, setDirty] = useState(
    () => !!readPrivateDraft(key, version(current)),
  );
  const [recovered, setRecovered] = useState<Track | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      const old = JSON.parse(localStorage.getItem(legacyKey) || "null");
      const candidate =
        saved && saved.revision !== version(current) ? saved.value : old;
      return candidate?.kind === kind && Array.isArray(candidate.notes)
        ? candidate
        : null;
    } catch {
      return null;
    }
  });
  const [undo, setUndo] = useState<Track[]>([]),
    [redo, setRedo] = useState<Track[]>([]);
  const [message, setMessage] = useState("");
  const [haptics, setHaptics] = useState(() => {
    try {
      return localStorage.getItem("beat.haptics") === "yes";
    } catch {
      return false;
    }
  });
  const vibrate = (duration: number) => {
    if (haptics && typeof navigator.vibrate === "function")
      navigator.vibrate(duration);
  };
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [length, setLength] = useState(1),
    [velocity, setVelocity] = useState(0.8),
    [octave, setOctave] = useState(0);
  const [baseline, setBaseline] = useState(current);
  const compact = useCompact();
  const window = beatPage(kind, page, compact);
  const sectionIndex = window.start / window.count;
  const [visited, setVisited] = useState<number[]>([]);
  useEffect(() => {
    setVisited((old) => {
      const steps = Array.from(
        { length: window.count },
        (_, i) => window.start + i,
      );
      return [...new Set([...old, ...steps])];
    });
  }, [window.start, window.count]);
  const unseen = Array.from({ length: window.pages }, (_, i) => i).find(
    (i) =>
      i !== sectionIndex &&
      Array.from({ length: window.count }, (_, j) => i * window.count + j).some(
        (step) => !visited.includes(step),
      ),
  );
  const guide = dirty
    ? "save"
    : unseen === undefined
      ? "finish"
      : unseen > sectionIndex
        ? "later"
        : "earlier";
  const visibleActive =
    kind === "harmony"
      ? 0
      : track.notes.filter(
          (note) =>
            note.step >= window.start &&
            note.step < window.start + window.count &&
            pitches[kind].some(
              (pitch) => pitch + (kind === "drums" ? 0 : octave) === note.pitch,
            ),
        ).length;
  useEffect(() => {
    if (base && !dirty) {
      setTrack(base);
      setBaseline(current);
    }
  }, [base?.revision, current.shared, current.private, dirty]);
  const persist = (next: Track) => {
    const revision = dirty ? baseline : current;
    if (!dirty) setBaseline(current);
    setTrack(next);
    setDirty(true);
    writePrivateDraft(key, next, version(revision));
  };
  const change = (next: Track) => {
    setUndo((values) => [...values.slice(-39), track]);
    setRedo([]);
    persist(next);
    setMessage("Local draft · Save only keeps you here.");
  };
  const undoEdit = () => {
    if (!undo.length || busy || view.clock.paused) return;
    setRedo((values) => [...values.slice(-39), track]);
    setUndo(undo.slice(0, -1));
    persist(undo.at(-1)!);
    setMessage("Undid the last edit. Save to apply.");
  };
  const redoEdit = () => {
    if (!redo.length || busy || view.clock.paused) return;
    setUndo((values) => [...values.slice(-39), track]);
    setRedo(redo.slice(0, -1));
    persist(redo.at(-1)!);
    setMessage("Restored the edit. Save to apply.");
  };
  const privateOnly = view.stage === "origin" && kind !== "melody";
  const edit = (step: number, pitch: number) => {
    const exists = track.notes.some(
      (n) => n.step === step && n.pitch === pitch,
    );
    const notes = track.notes.filter(
      (n) => !(n.step === step && (kind !== "drums" || n.pitch === pitch)),
    );
    if (!exists) notes.push({ step, pitch, length, velocity });
    change({ ...track, notes });
    vibrate(12);
  };
  const preset = (name: string) => {
    const notes: Track["notes"] = [];
    if (kind === "drums") {
      for (let step = 0; step < 32; step++) {
        if (step % (name === "minimal" ? 8 : 4) === 0)
          notes.push({ step, pitch: 0, length: 1, velocity: 0.85 });
        if (step % 8 === 4)
          notes.push({
            step,
            pitch: name === "syncopated" ? 4 : 1,
            length: 1,
            velocity: 0.7,
          });
        if (name !== "minimal" && step % 2 === 0)
          notes.push({
            step,
            pitch: 2,
            length: 1,
            velocity: step % 4 === 0 ? 0.45 : 0.28,
          });
        if (name === "syncopated" && [7, 19, 27].includes(step))
          notes.push({ step, pitch: 5, length: 1, velocity: 0.6 });
      }
    } else if (kind === "harmony") {
      [48, 51, 55, 58].forEach((pitch, step) =>
        notes.push({ step, pitch, length: 1, velocity: 0.65 }),
      );
    } else {
      const sequence =
        kind === "bass" ? [36, 36, 43, 39, 36, 46] : [60, 63, 67, 65, 70, 67];
      for (let step = 0; step < 16; step++)
        if (step % (name === "minimal" ? 4 : 2) === 0)
          notes.push({
            step,
            pitch: sequence[((step / 2) % sequence.length) | 0],
            length: 1,
            velocity: 0.7,
          });
    }
    change({ ...track, notes });
    setMessage("Example added. Undo to restore your previous notes.");
  };

  if (!base || !track) return <p>Waiting for your studio instruments.</p>;
  const me = view.players.find((p) => p.id === view.me.playerId);
  const otherParts =
    (me?.roles.filter(
      (r) => ["melody", "drums", "bass", "harmony"].includes(r) && r !== kind,
    ) as TrackKind[]) || [];
  const complete =
    practice ||
    otherParts.every((r) =>
      view.stage === "origin" && r !== "melody"
        ? (view.ownDrafts?.[r]?.revision ?? 0) > 0
        : (studio.tracks?.[r].revision ?? 0) > 0,
    );
  const save = async (share: boolean, finish = false) => {
    if (busy) return;
    setBusy(true);
    const revision = share
      ? dirty
        ? baseline.shared
        : (studio.tracks?.[kind].revision ?? 0)
      : dirty
        ? baseline.private
        : (view.ownDrafts?.[kind]?.revision ?? 0);
    try {
      const payload = {
        kind,
        track: { ...track, revision },
        share,
        finish: finish && !practice,
      };
      const ack = await send("track.save", payload, revision);
      if (ack.ok) {
        vibrate(30);
        setDirty(false);
        clearPrivateDraft(key);
        clearPrivateDraft(legacyKey);
        setRecovered(null);
        setMessage(
          finish
            ? share
              ? "Shared with your studio"
              : "Private draft saved"
            : practice
              ? "Saved. Keep editing."
              : share
                ? "Saved to your studio. Keep editing."
                : "Private draft saved. Keep editing.",
        );
        if (finish) {
          stop();
          onComplete?.();
        }
      } else
        setMessage(
          ack.error ||
            "Could not save. Your private edits are still on this device.",
        );
    } finally {
      setBusy(false);
    }
  };
  const audition = async (only = false) => {
    const music = musicOf(studio);
    if (!music) return;
    await preview({
      ...music,
      tracks: Object.fromEntries(
        Object.entries({ ...music.tracks, [kind]: track }).map(([k, t]) => [
          k,
          { ...t, volume: only && k !== kind ? 0 : t.volume },
        ]),
      ) as Music["tracks"],
    });
  };
  const perBar = kind === "drums" ? 16 : 8;
  const controls = (
    <div className="action-dock editor-actions">
      <button onClick={() => (playhead >= 0 ? stop() : void audition())}>
        {playhead >= 0 ? "■ Stop" : "▶ Listen"}
      </button>
      <button
        data-guide={guide === "save"}
        disabled={busy || view.clock.paused}
        onClick={() => void save(!privateOnly)}
      >
        Save only
      </button>
      <button
        className="primary"
        data-guide={guide === "finish"}
        disabled={busy || view.clock.paused}
        onClick={() => void save(!privateOnly, true)}
      >
        {busy
          ? "Saving…"
          : privateOnly
            ? "Finish my draft"
            : practice
              ? "Save & next →"
              : complete
                ? "Finish my part ✓"
                : "Share this part ✓"}
      </button>
    </div>
  );
  return (
    <section
      className={`editor role-${kind}`}
      aria-label={`${ROLE_NAMES[kind]} editor`}
      onKeyDown={(event) => {
        if (event.defaultPrevented || busy || view.clock.paused) return;
        const target = event.target as HTMLElement;
        if (target.closest("input, textarea, select, [contenteditable=true]"))
          return;
        if (
          !target.closest(
            '[data-task-screen="edit"], [data-task-screen="tools"], [data-task-screen="sound"], .task-footer',
          )
        )
          return;
        const key = event.key.toLowerCase();
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          (key === "z" || key === "y")
        ) {
          event.preventDefault();
          if (key === "y" || event.shiftKey) redoEdit();
          else undoEdit();
        } else if (
          event.altKey &&
          !event.metaKey &&
          !event.ctrlKey &&
          key === "p"
        ) {
          event.preventDefault();
          if (playhead >= 0) stop();
          else void audition();
        }
      }}
    >
      <TaskFlow
        label="Make your part"
        menuText="Editing tools"
        compactIntro
        hideHomeHeader
        initial={tutorialSeen(view, kind) ? "edit" : "learn"}
        screens={[
          {
            id: "edit",
            title:
              kind === "harmony"
                ? "Choose your chords"
                : kind === "drums"
                  ? "Build your rhythm"
                  : kind === "bass"
                    ? "Create a bass line"
                    : "Create your melody",
            footer: (
              <>
                {controls}
                <p role="status" className="save-status">
                  {(!dirty &&
                  unseen !== undefined &&
                  message.startsWith("Saved") ? (
                    <>
                      <span>{message}</span> Try section {unseen + 1} or
                      continue.
                    </>
                  ) : (
                    message
                  )) ||
                    (practice
                      ? "Save only stays here. Next ends this part."
                      : privateOnly
                        ? "Save only keeps your private draft here. Finish marks this part ready for production."
                        : "Save only updates your studio without finishing. Share/finish when ready.")}
                </p>
              </>
            ),
            content: (
              <>
                <p className="editor-hint">
                  {starting && !dirty
                    ? "Your studio has a random starter. Listen, edit it, or finish to keep it."
                    : kind === "harmony"
                      ? "Choose a group of notes for each section."
                      : "Tap squares to add or remove sounds."}
                </p>
                {kind !== "harmony" && (
                  <div className="beat-pagination">
                    <button
                      disabled={window.start === 0}
                      onClick={() =>
                        setPage(
                          Math.max(
                            0,
                            Math.floor(window.start / window.count) - 1,
                          ),
                        )
                      }
                      data-guide={guide === "earlier"}
                      aria-label="Earlier section"
                    >
                      ← Back
                    </button>
                    <span>
                      <strong>
                        Section {Math.floor(window.start / window.count) + 1} of{" "}
                        {window.pages}
                      </strong>
                      <small>
                        {unseen === undefined
                          ? "All sections seen ✓"
                          : "Check every section"}
                      </small>
                    </span>
                    <button
                      disabled={
                        window.start + window.count >=
                        (kind === "drums" ? 32 : 16)
                      }
                      onClick={() =>
                        setPage(Math.floor(window.start / window.count) + 1)
                      }
                      data-guide={guide === "later"}
                      aria-label="Later section"
                    >
                      Next →
                    </button>
                    <PatternMeter
                      active={visibleActive}
                      total={pitches[kind].length * window.count}
                    />
                  </div>
                )}
                {kind === "harmony" ? (
                  <div className="chord-sections">
                    {Array.from({ length: 4 }, (_, step) => (
                      <label key={step}>
                        Section {step + 1}
                        <select
                          value={
                            track.notes.find((n) => n.step === step)?.pitch ??
                            "rest"
                          }
                          onChange={(e) =>
                            change({
                              ...track,
                              notes: [
                                ...track.notes.filter((n) => n.step !== step),
                                ...(e.target.value === "rest"
                                  ? []
                                  : [
                                      {
                                        step,
                                        pitch: Number(e.target.value),
                                        length: 1,
                                        velocity,
                                      },
                                    ]),
                              ],
                            })
                          }
                        >
                          <option value="rest">Rest</option>
                          {pitches.harmony.map((pitch, i) => (
                            <option key={pitch} value={pitch}>
                              {pitchNames.harmony[i]}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                ) : (
                  <>
                    <div
                      className="note-grid beat-grid"
                      role="group"
                      aria-label="Edit the repeating pattern"
                      style={{
                        gridTemplateColumns: `minmax(52px,64px) repeat(${window.count}, minmax(48px,1fr))`,
                      }}
                    >
                      <span className="grid-label">
                        {kind === "drums" ? "Sound" : "Note"}
                      </span>
                      {Array.from({ length: window.count }, (_, i) => (
                        <span key={i} className="step-label">
                          {window.start + i + 1}
                        </span>
                      ))}
                      {pitches[kind].map((raw, row) => {
                        const pitch = raw + (kind === "drums" ? 0 : octave);
                        return (
                          <div className="grid-row" key={row}>
                            <span className="grid-label">
                              {pitchNames[kind][row]}
                              {kind !== "drums" && (
                                <small>
                                  {row === 0
                                    ? "High"
                                    : row === pitches[kind].length - 1
                                      ? "Low"
                                      : ""}
                                </small>
                              )}
                            </span>
                            {Array.from({ length: window.count }, (_, i) => {
                              const step = window.start + i,
                                active = track.notes.some(
                                  (n) => n.step === step && n.pitch === pitch,
                                ),
                                head =
                                  kind === "drums"
                                    ? playhead % 32
                                    : Math.floor((playhead % 32) / 2);
                              return (
                                <button
                                  key={i}
                                  className={`note ${active ? "on" : ""} ${playhead >= 0 && head === step ? "playhead" : ""}`}
                                  aria-label={`${pitchNames[kind][row]}, square ${step + 1}`}
                                  aria-pressed={active}
                                  onClick={() => edit(step, pitch)}
                                >
                                  {active ? "●" : "·"}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                <div className="button-row compact-tools">
                  <button
                    onClick={() => preset("minimal")}
                    title="Replace this pattern with an example. Undo to go back."
                  >
                    Try a sample
                  </button>
                  <button
                    disabled={!undo.length}
                    onClick={undoEdit}
                    title="Undo (Ctrl or Cmd + Z)"
                  >
                    Undo
                  </button>
                  <button
                    disabled={!redo.length}
                    onClick={redoEdit}
                    title="Redo (Ctrl or Cmd + Shift + Z)"
                  >
                    Redo
                  </button>
                  <TaskLink to="tools">Edit tools</TaskLink>
                </div>
                {recovered && (
                  <TaskLink to="recovery">
                    Review earlier private draft
                  </TaskLink>
                )}
              </>
            ),
          },
          {
            id: "learn",
            hideHeader: true,
            title: "Learn in 20 seconds",
            description: "Try a short interactive example",
            menu: false,
            content: (
              <TrackTutorial
                kind={kind}
                studio={studio}
                preview={preview}
                stop={stop}
                onDone={() => {
                  try {
                    localStorage.setItem(tutorialKey(view, kind), "yes");
                  } catch {
                    /* Continue without local storage. */
                  }
                }}
              />
            ),
          },
          ...(recovered
            ? [
                {
                  id: "recovery",
                  title: "Recover earlier private draft",
                  description: "Review a draft from an earlier version",
                  content: (
                    <div className="panel">
                      <p>
                        This private draft was saved against an earlier version.
                        Load it only if you want to replace the current edits,
                        or export a copy first.
                      </p>
                      <p>
                        {recovered.notes.length} notes · {recovered.instrument}
                      </p>
                      <button
                        onClick={() => {
                          const url = URL.createObjectURL(
                            new Blob([JSON.stringify(recovered, null, 2)], {
                              type: "application/json",
                            }),
                          );
                          const link = document.createElement("a");
                          link.href = url;
                          link.download = kind + "-private-draft.json";
                          link.click();
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                        }}
                      >
                        Export private draft
                      </button>
                      <button
                        onClick={() => {
                          if (
                            !confirm(
                              "Load this earlier private draft into your editor?",
                            )
                          )
                            return;
                          setBaseline(current);
                          setTrack(recovered);
                          setDirty(true);
                          writePrivateDraft(key, recovered, version(current));
                          clearPrivateDraft(legacyKey);
                          setRecovered(null);
                          setMessage(
                            "Earlier draft loaded. Review it before sharing.",
                          );
                        }}
                      >
                        Load this private draft
                      </button>
                      <button
                        onClick={() => {
                          if (!confirm("Discard this earlier private draft?"))
                            return;
                          if (!dirty) clearPrivateDraft(key);
                          clearPrivateDraft(legacyKey);
                          setRecovered(null);
                        }}
                      >
                        Discard earlier draft
                      </button>
                      <TaskLink to="edit" primary>
                        Back to my part →
                      </TaskLink>
                    </div>
                  ),
                },
              ]
            : []),
          {
            id: "sound",
            title: "Choose your sound",
            description: "Listen to instruments and adjust volume",
            content: (
              <div className="panel">
                <label>
                  Sound
                  <select
                    value={track.instrument}
                    onChange={(e) =>
                      change({ ...track, instrument: e.target.value })
                    }
                  >
                    {INSTRUMENTS[kind].map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() => (playhead >= 0 ? stop() : void audition(true))}
                >
                  {playhead >= 0 ? "■ Stop preview" : "▶ Hear this sound"}
                </button>
                <label>
                  Track volume
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={track.volume}
                    onChange={(e) =>
                      change({ ...track, volume: Number(e.target.value) })
                    }
                  />
                </label>
                <TaskLink to="edit" primary>
                  Back to my part →
                </TaskLink>
              </div>
            ),
          },
          {
            id: "tools",
            title: "More editing tools",
            description: "Copy, patterns, redo, note settings and private save",
            footer: (
              <div className="button-row tool-transport">
                <button
                  onClick={() => (playhead >= 0 ? stop() : void audition())}
                >
                  {playhead >= 0 ? "■ Stop" : "▶ Listen"}
                </button>
                <TaskLink to="edit" primary>
                  Back to my part →
                </TaskLink>
              </div>
            ),
            content: (
              <div className="panel">
                <div className="button-row">
                  <TaskLink to="learn">How to edit</TaskLink>
                  <TaskLink to="sound">Change sound</TaskLink>
                  <button onClick={() => preset("syncopated")}>
                    Try a busier sample
                  </button>
                  <button
                    onClick={() => {
                      const total =
                        kind === "drums" ? 32 : kind === "harmony" ? 4 : 16;
                      change({
                        ...track,
                        notes: Array.from({ length: total }, (_, step) => ({
                          step,
                          pitch:
                            pitches[kind][
                              Math.floor(Math.random() * pitches[kind].length)
                            ] +
                            (kind === "melody" || kind === "bass" ? octave : 0),
                          length: 1,
                          velocity: 0.7,
                        })).filter(() => Math.random() < 0.4),
                      });
                    }}
                  >
                    Try a random pattern
                  </button>
                  {kind !== "harmony" && (
                    <button
                      onClick={() => {
                        const bar = Math.floor(window.start / perBar);
                        const notes = track.notes
                          .filter(
                            (n) =>
                              n.step >= bar * perBar &&
                              n.step < (bar + 1) * perBar,
                          )
                          .map((n) => ({
                            ...n,
                            step: n.step - bar * perBar + (1 - bar) * perBar,
                          }));
                        change({
                          ...track,
                          notes: [
                            ...track.notes.filter(
                              (n) =>
                                n.step >= bar * perBar &&
                                n.step < (bar + 1) * perBar,
                            ),
                            ...notes,
                          ],
                        });
                      }}
                    >
                      {window.start < perBar
                        ? "Copy first half to second"
                        : "Copy second half to first"}
                    </button>
                  )}
                  <button disabled={!redo.length} onClick={redoEdit}>
                    Redo
                  </button>
                  <button
                    onClick={() => {
                      if (confirm("Clear this part? You can undo."))
                        change({ ...track, notes: [] });
                    }}
                  >
                    Clear part
                  </button>
                </div>
                {kind !== "drums" && kind !== "harmony" && (
                  <>
                    <label>
                      Note length
                      <select
                        value={length}
                        onChange={(e) => setLength(Number(e.target.value))}
                      >
                        <option value="1">Short</option>
                        <option value="2">Medium</option>
                        <option value="4">Long</option>
                      </select>
                    </label>
                    <label>
                      Pitch range
                      <select
                        value={octave}
                        onChange={(e) => setOctave(Number(e.target.value))}
                      >
                        <option value="-12">Low</option>
                        <option value="0">Middle</option>
                        {kind !== "bass" && <option value="12">High</option>}
                      </select>
                    </label>
                  </>
                )}
                <label>
                  New note strength
                  <input
                    type="range"
                    min=".1"
                    max="1"
                    step=".05"
                    value={velocity}
                    onChange={(e) => setVelocity(Number(e.target.value))}
                  />
                </label>
                <div className="button-row">
                  <button onClick={() => void save(false)}>
                    Save private draft
                  </button>
                  <button
                    onClick={() => {
                      if (
                        !dirty ||
                        confirm(
                          "Replace your edits with the latest saved part?",
                        )
                      ) {
                        setTrack(base);
                        setDirty(false);
                        clearPrivateDraft(key);
                        setUndo([]);
                        setRedo([]);
                        setMessage("Latest saved part loaded");
                      }
                    }}
                  >
                    Restore last saved part
                  </button>
                </div>
                {typeof navigator.vibrate === "function" && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={haptics}
                      onChange={(e) => {
                        setHaptics(e.target.checked);
                        try {
                          localStorage.setItem(
                            "beat.haptics",
                            e.target.checked ? "yes" : "no",
                          );
                        } catch {
                          /* optional */
                        }
                      }}
                    />{" "}
                    Optional touch vibration
                  </label>
                )}
                <details>
                  <summary>Desktop keyboard shortcuts</summary>
                  <p>
                    Undo: Ctrl/Cmd + Z. Redo: Ctrl/Cmd + Shift + Z or Ctrl + Y.
                    Listen or stop: Alt + P. Space activates the focused square.
                  </p>
                </details>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}

export function RemixEditor({
  studio,
  send,
  preview,
  editable,
  finalSelection = false,
  view,
  onComplete,
  practice = false,
}: {
  studio: StudioView;
  send: Send;
  preview: Preview;
  editable: boolean;
  finalSelection?: boolean;
  view?: RoomView;
  onComplete?: () => void;
  practice?: boolean;
}) {
  const [candidate, setCandidate] = useState<0 | 1>(
    (studio.selectedRemix ?? 0) as 0 | 1,
  );
  const base = studio.remixCandidates?.[candidate] ?? studio.arrangement;
  const key = `beat.private-remix:${view?.id || studio.id}:${view?.me.playerId || "viewer"}:${candidate}`;
  const [arrangement, setArrangement] = useState<Arrangement>(
    readPrivateDraft<Arrangement>(key, base?.revision ?? 0) ?? base!,
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(
    () => !!readPrivateDraft(key, base?.revision ?? 0),
  );
  const [baseline, setBaseline] = useState(base?.revision ?? 0);
  const [history, setHistory] = useState<Arrangement[]>([]);
  const [loadedCandidate, setLoadedCandidate] = useState(candidate);
  useEffect(() => {
    if (base) {
      setArrangement(readPrivateDraft<Arrangement>(key, base.revision) ?? base);
      setBaseline(base.revision);
      setDirty(!!readPrivateDraft(key, base.revision));
    }
    setHistory([]);
    setMessage("");
    setLoadedCandidate(candidate);
  }, [candidate]);
  useEffect(() => {
    if (base && !dirty && loadedCandidate === candidate) {
      setArrangement(readPrivateDraft<Arrangement>(key, base.revision) ?? base);
      setBaseline(base.revision);
    }
  }, [base?.revision, dirty, loadedCandidate, candidate]);
  if (!arrangement) return null;
  const parts: TrackKind[] = ["melody", "drums", "bass", "harmony"];
  const audible = arrangement.sections.some((s) =>
    parts.some((k) => s.tracks[k] && s.volumes[k] > 0),
  );
  const edit = (next: Arrangement, undo = false) => {
    setHistory((old) =>
      undo ? old.slice(0, -1) : [...old.slice(-19), arrangement],
    );
    setArrangement(next);
    setDirty(true);
    writePrivateDraft(key, next, baseline);
    setMessage("Local draft · Save only keeps you here.");
  };
  const listen = (value: Arrangement) => {
    const music = musicOf(studio);
    if (music) void preview({ ...music, arrangement: value });
  };
  const update = (
    section: number,
    kind: TrackKind,
    field: "tracks" | "volumes",
    value: boolean | number,
  ) =>
    edit({
      ...arrangement,
      sections: arrangement.sections.map((item, i) =>
        i === section
          ? { ...item, [field]: { ...item[field], [kind]: value } }
          : item,
      ),
    });
  const choose = async (finish = true) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!editable) {
        const ack = await send("remix.vote", { candidate });
        setMessage(
          ack.ok
            ? "Preference sent. Your Remixer makes the final choice."
            : ack.error || "Could not send preference",
        );
        if (ack.ok) {
          const ready = await send("player.ready", {
            ready: true,
            expectedPhaseEpoch: view?.phaseEpoch,
          });
          if (ready.ok) onComplete?.();
        }
        return;
      }
      const saved = await send(
        "arrangement.save",
        { arrangement, candidate },
        baseline,
      );
      if (!saved.ok) {
        setMessage(saved.error || "Could not save");
        return;
      }
      clearPrivateDraft(key);
      setDirty(false);
      if (!finish) {
        setMessage("Saved. Keep editing.");
        return;
      }
      if (finalSelection) {
        const selected = await send("remix.select", { candidate });
        if (!selected.ok) {
          setMessage(selected.error || "Saved; try selecting again");
          return;
        }
        if (!practice) {
          const ready = await send("player.ready", {
            ready: true,
            expectedPhaseEpoch: view?.phaseEpoch,
          });
          if (!ready.ok) {
            setMessage(ready.error || "Could not mark ready");
            return;
          }
        }
        setMessage("Selected for release ✓");
        onComplete?.();
      } else {
        setMessage("Arrangement idea shared with your studio");
        onComplete?.();
      }
    } finally {
      setBusy(false);
    }
  };
  const versions = (
    <div className="version-choices">
      {([0, 1] as const).map((i) => (
        <div key={i} className="panel">
          <h3>
            Version {i + 1}
            {studio.selectedRemix === i ? " · Release choice" : ""}
          </h3>
          <div className="button-row">
            <button
              onClick={() => {
                const value = studio.remixCandidates?.[i];
                if (value) listen(value);
              }}
            >
              ▶ Listen to version {i + 1}
            </button>
            <button
              className={candidate === i ? "selected" : ""}
              aria-pressed={candidate === i}
              onClick={() => setCandidate(i)}
            >
              {candidate === i
                ? editable
                  ? "Editing this version ✓"
                  : "Your choice ✓"
                : "Choose version"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
  if (!editable)
    return (
      <section className="remix-review">
        <TaskFlow
          label="Remix vote"
          compactIntro
          screens={[
            {
              id: "vote",
              title: "Which version do you prefer?",
              content: (
                <>
                  <p>
                    Listen to both versions, choose your favorite, then send
                    your vote. Your Remixer makes the final choice.
                  </p>
                  {versions}
                </>
              ),
              footer: (
                <>
                  <button
                    className="primary"
                    disabled={view?.clock.paused || busy}
                    data-guide={!dirty}
                    onClick={() => void choose()}
                  >
                    Prefer version {candidate + 1}
                  </button>
                  <p role="status">
                    {message ||
                      "Tap a version above, then send your preference."}
                  </p>
                </>
              ),
            },
          ]}
        />
      </section>
    );
  return (
    <section className="remix-editor">
      <TaskFlow
        label="Shape the remix"
        menuText="Remix options"
        compactIntro
        screens={[
          {
            id: "arrange",
            title: "Choose which sounds play",
            footer: (
              <>
                <div className="action-dock">
                  <button onClick={() => listen(arrangement)}>
                    ▶ Listen to my remix
                  </button>
                  <button
                    disabled={busy || view?.clock.paused}
                    data-guide={dirty}
                    onClick={() => void choose(false)}
                  >
                    Save only
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !audible || view?.clock.paused}
                    data-guide={!dirty}
                    onClick={() => void choose()}
                  >
                    {busy
                      ? "Saving…"
                      : finalSelection
                        ? practice
                          ? "Save & next →"
                          : "Use this remix ✓"
                        : "Finish remix idea"}
                  </button>
                </div>
                <p role="status" className="save-status">
                  {!audible
                    ? "Silent mix. Turn on a sound and raise its volume to continue."
                    : message ||
                      (dirty
                        ? "Save only keeps you editing. Finish selects your version."
                        : `Version ${candidate + 1}${studio.selectedRemix === candidate ? " · Selected for release" : ""}`)}
                </p>
              </>
            ),
            content: (
              <>
                <p className="mix-help">
                  Tap to switch sounds on or off. Both halves play in order.
                </p>
                <div className="mix-board">
                  <div className="mix-row">
                    <button
                      disabled={!history.length || busy}
                      onClick={() => edit(history[history.length - 1], true)}
                    >
                      Undo
                    </button>
                    <strong>First half</strong>
                    <strong>Second half</strong>
                  </div>
                  {parts.map((kind) => (
                    <div key={kind} className="mix-row">
                      <strong>{plainRole[kind]}</strong>
                      {arrangement.sections.map((section, i) => (
                        <button
                          key={i}
                          aria-label={
                            plainRole[kind] +
                            (i === 0 ? " first half" : " second half")
                          }
                          aria-pressed={section.tracks[kind]}
                          onClick={() =>
                            update(i, kind, "tracks", !section.tracks[kind])
                          }
                        >
                          {!section.tracks[kind]
                            ? "Off"
                            : section.volumes[kind] === 0
                              ? "On · 0%"
                              : "✓ On"}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="mix-presets">
                  <TaskLink to="mix">Volumes & effects →</TaskLink>

                  <button
                    onClick={() =>
                      edit({
                        ...arrangement,
                        sections: arrangement.sections.map((v) => ({
                          ...v,
                          tracks: {
                            melody: true,
                            drums: true,
                            bass: true,
                            harmony: true,
                          },
                        })),
                      })
                    }
                  >
                    All sounds on
                  </button>
                  <button
                    onClick={() =>
                      edit({
                        ...arrangement,
                        sections: arrangement.sections.map((v, i) => ({
                          ...v,
                          tracks: {
                            melody: true,
                            drums: i === 1,
                            bass: i === 1,
                            harmony: true,
                          },
                        })),
                      })
                    }
                  >
                    Start quiet, then add drums and bass
                  </button>
                </div>
              </>
            ),
          },
          {
            id: "mix",
            title: "Fine-tune the mix",
            description: "Part volumes and effects",
            content: (
              <div className="panel">
                {arrangement.sections.map((section, index) => (
                  <fieldset key={index}>
                    <legend>
                      {index === 0 ? "First half" : "Second half"}
                    </legend>
                    {(
                      ["melody", "drums", "bass", "harmony"] as TrackKind[]
                    ).map((kind) => (
                      <label key={kind}>
                        {plainRole[kind]} ·{" "}
                        {Math.round(section.volumes[kind] * 100)}%{" "}
                        {!section.tracks[kind] && " · Off in this half"}
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step=".05"
                          value={section.volumes[kind]}
                          onChange={(e) =>
                            update(
                              index,
                              kind,
                              "volumes",
                              Number(e.target.value),
                            )
                          }
                        />
                      </label>
                    ))}
                  </fieldset>
                ))}
                <label>
                  Effect
                  <select
                    value={arrangement.effect}
                    onChange={(e) =>
                      edit({
                        ...arrangement,
                        effect: e.target.value as Arrangement["effect"],
                      })
                    }
                  >
                    <option value="dry">Clean</option>
                    <option value="space">Space / reverb</option>
                    <option value="echo">Echo</option>
                  </select>
                </label>
                <button onClick={() => listen(arrangement)}>▶ Listen</button>
                <TaskLink to="arrange" primary>
                  Back to my remix →
                </TaskLink>
              </div>
            ),
          },
          {
            id: "versions",
            title: "Try another version",
            description: "Compare two ideas without changing source notes",
            content: (
              <>
                {versions}
                <TaskLink to="arrange" primary>
                  Edit version {candidate + 1} →
                </TaskLink>
              </>
            ),
          },
          {
            id: "original",
            title: "Compare with the original",
            description: "Hear the production mix or reset your arrangement",
            content: (
              <div className="panel">
                <button onClick={() => listen(studio.arrangement!)}>
                  ▶ Listen to original mix
                </button>
                <button
                  onClick={() => {
                    if (confirm("Reset this version to the original mix?"))
                      edit(studio.arrangement!);
                  }}
                >
                  Reset this version
                </button>
                <TaskLink to="arrange" primary>
                  Back to my remix →
                </TaskLink>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
