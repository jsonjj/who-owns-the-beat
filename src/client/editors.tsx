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
import type { Send } from "./api";
import { INSTRUMENTS } from "../audio/instruments";
export type Preview = (music: Music) => Promise<void>;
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
export function TrackEditor({
  kind,
  studio,
  view,
  send,
  preview,
  playhead,
  stop,
}: {
  kind: TrackKind;
  studio: StudioView;
  view: RoomView;
  send: Send;
  preview: Preview;
  playhead: number;
  stop: () => void;
}) {
  const base = view.ownDrafts?.[kind] ?? studio.tracks?.[kind];
  const [track, setTrack] = useState<Track>(base!);
  const [undo, setUndo] = useState<Track[]>([]);
  const [redo, setRedo] = useState<Track[]>([]);
  const [dirty, setDirty] = useState(false);
  const [baseline, setBaseline] = useState({
    shared: studio.tracks?.[kind].revision ?? 0,
    private: view.ownDrafts?.[kind]?.revision ?? 0,
  });
  const [message, setMessage] = useState("");
  const [bar, setBar] = useState(0);
  const [length, setLength] = useState(1);
  const [velocity, setVelocity] = useState(0.8);
  const [octave, setOctave] = useState(0);
  const [recovered, setRecovered] = useState<Track | null>(null);
  const key = `beat.draft:${view.id}:${view.me.playerId}:${kind}`;
  useEffect(() => {
    if (!base) return;
    if (!dirty) setTrack(base);
  }, [base?.revision]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved) setRecovered(saved);
    } catch {
      /* A broken local draft does not block the room. */
    }
  }, [key]);
  const change = (next: Track) => {
    if (!dirty)
      setBaseline({
        shared: studio.tracks?.[kind].revision ?? 0,
        private: view.ownDrafts?.[kind]?.revision ?? 0,
      });
    setUndo([...undo.slice(-39), track]);
    setRedo([]);
    setTrack(next);
    setDirty(true);
    setMessage("Private unsaved edits");
    localStorage.setItem(key, JSON.stringify(next));
  };
  const privateOnly = view.stage === "origin" && kind !== "melody";
  if (!base || !track) return <p>Waiting for your studio instruments.</p>;
  const size = kind === "drums" ? 16 : kind === "harmony" ? 4 : 8,
    total = kind === "drums" ? 32 : kind === "harmony" ? 4 : 16;
  const edit = (step: number, pitch: number) => {
    const exists = track.notes.some(
      (note) => note.step === step && note.pitch === pitch,
    );
    const notes = track.notes.filter(
      (note) =>
        !(note.step === step && (kind !== "drums" || note.pitch === pitch)),
    );
    if (!exists) notes.push({ step, pitch, length, velocity });
    change({ ...track, notes });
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
  };
  const save = async (share: boolean) => {
    const revision = dirty
      ? share
        ? baseline.shared
        : baseline.private
      : share
        ? (studio.tracks?.[kind].revision ?? 0)
        : (view.ownDrafts?.[kind]?.revision ?? 0);
    const ack = await send(
      "track.save",
      { kind, track: { ...track, revision }, share },
      revision,
    );
    if (ack.ok) {
      setDirty(false);
      localStorage.removeItem(key);
      setRecovered(null);
      setMessage(share ? "Shared with your studio" : "Private draft saved");
    } else setMessage(ack.error || "Could not save");
  };
  const audition = async () => {
    const music = musicOf(studio);
    if (music)
      await preview({ ...music, tracks: { ...music.tracks, [kind]: track } });
  };
  return (
    <section
      className={`panel editor role-${kind}`}
      aria-label={`${ROLE_NAMES[kind]} editor`}
    >
      <div className="panel-title">
        <div>
          <span className="eyebrow">Your instrument</span>
          <h2>{ROLE_NAMES[kind]}</h2>
        </div>
        <span className="tag">
          {kind === "drums"
            ? "32 steps"
            : kind === "harmony"
              ? "4 chord sections"
              : "16 steps"}{" "}
          · 2 bars
        </span>
      </div>
      {recovered && (
        <div className="notice">
          A private draft is stored on this device.{" "}
          <button
            onClick={() => {
              change({ ...recovered, revision: base.revision });
              setRecovered(null);
            }}
          >
            Recover draft
          </button>
          <button
            onClick={() => {
              localStorage.removeItem(key);
              setRecovered(null);
            }}
          >
            Discard
          </button>
          <button
            onClick={() => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(
                new Blob([JSON.stringify(recovered)], {
                  type: "application/json",
                }),
              );
              a.download = `${kind}-private-draft.json`;
              a.click();
            }}
          >
            Export draft
          </button>
        </div>
      )}
      <p className="editor-hint">
        Tap a square to add or remove a note. Start with a pattern if you like.
      </p>
      <div className="editor-quick-controls">
        <label>
          Sound
          <select
            value={track.instrument}
            onChange={(event) =>
              change({ ...track, instrument: event.target.value })
            }
          >
            {INSTRUMENTS[kind].map((instrument) => (
              <option key={instrument.id} value={instrument.id}>
                {instrument.name}
              </option>
            ))}
          </select>
        </label>
        <div className="button-row">
          <button onClick={() => preset("minimal")}>Simple starter</button>
          <button
            disabled={!undo.length}
            onClick={() => {
              setRedo([...redo, track]);
              setTrack(undo[undo.length - 1]);
              setUndo(undo.slice(0, -1));
              setDirty(true);
            }}
          >
            Undo
          </button>
        </div>
      </div>
      {kind !== "harmony" && (
        <div className="tabs" aria-label="Bar">
          <button
            className={bar === 0 ? "selected" : ""}
            onClick={() => setBar(0)}
          >
            Bar 1
          </button>
          <button
            className={bar === 1 ? "selected" : ""}
            onClick={() => setBar(1)}
          >
            Bar 2
          </button>
        </div>
      )}
      <div className="grid-scroll">
        <div
          className="note-grid"
          style={{ gridTemplateColumns: `112px repeat(${size},44px)` }}
        >
          <span className="grid-label">
            {kind === "harmony" ? "Chord / rest" : "Tap to add a note"}
          </span>
          {Array.from({ length: size }, (_, index) => (
            <span className="step-label" key={index}>
              {index + 1}
            </span>
          ))}
          {pitches[kind].map((raw, row) => {
            const pitch =
              kind === "drums" || kind === "harmony" ? raw : raw + octave;
            return (
              <div className="grid-row" key={pitch}>
                <span className="grid-label">{pitchNames[kind][row]}</span>
                {Array.from({ length: size }, (_, index) => {
                  const step = kind === "harmony" ? index : index + bar * size;
                  const active = track.notes.some(
                    (note) => note.step === step && note.pitch === pitch,
                  );
                  const head =
                    kind === "drums"
                      ? playhead % 32
                      : kind === "harmony"
                        ? Math.floor((playhead % 32) / 8)
                        : Math.floor((playhead % 32) / 2);
                  return (
                    <button
                      key={index}
                      className={`note ${active ? "on" : ""} ${head === step && playhead >= 0 ? "playhead" : ""}`}
                      aria-label={`${pitchNames[kind][row]}, ${kind === "harmony" ? "section" : `bar ${bar + 1}, step`} ${index + 1}`}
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
      </div>
      {kind !== "harmony" && (
        <p className="grid-scroll-hint">Swipe sideways for more steps →</p>
      )}
      <details className="editor-tools">
        <summary>More sound & editing tools</summary>
        <div className="controls">
          <label>
            Track volume
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={track.volume}
              onChange={(event) =>
                change({ ...track, volume: Number(event.target.value) })
              }
            />
          </label>
          {kind !== "drums" && kind !== "harmony" && (
            <>
              <label>
                Note length
                <select
                  value={length}
                  onChange={(event) => setLength(Number(event.target.value))}
                >
                  <option value="1">Short · ⅛</option>
                  <option value="2">Medium · ¼</option>
                  <option value="4">Long · ½</option>
                </select>
              </label>
              <label>
                Octave
                <select
                  value={octave}
                  onChange={(event) => setOctave(Number(event.target.value))}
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
              onChange={(event) => setVelocity(Number(event.target.value))}
            />
          </label>
        </div>
        <div className="button-row">
          <button onClick={() => preset("syncopated")}>Moving starter</button>
          <button
            onClick={() => {
              const notes = Array.from({ length: total }, (_, step) => ({
                step,
                pitch:
                  pitches[kind][
                    Math.floor(Math.random() * pitches[kind].length)
                  ] + (kind === "melody" || kind === "bass" ? octave : 0),
                length: 1,
                velocity: 0.5 + Math.random() * 0.3,
              })).filter(() => Math.random() < 0.35);
              change({ ...track, notes });
            }}
          >
            Randomize this track
          </button>
          {kind !== "harmony" && (
            <button
              onClick={() => {
                const start = bar * size;
                const notes = track.notes
                  .filter(
                    (note) => note.step >= start && note.step < start + size,
                  )
                  .map((note) => ({
                    ...note,
                    step: note.step - start + (1 - bar) * size,
                  }));
                change({
                  ...track,
                  notes: [
                    ...track.notes.filter(
                      (note) => note.step >= start && note.step < start + size,
                    ),
                    ...notes,
                  ],
                });
              }}
            >
              Copy bar to other bar
            </button>
          )}
          <button
            disabled={!redo.length}
            onClick={() => {
              setUndo([...undo, track]);
              setTrack(redo[redo.length - 1]);
              setRedo(redo.slice(0, -1));
              setDirty(true);
            }}
          >
            Redo
          </button>
          <button
            onClick={() => {
              if (
                !dirty ||
                confirm(
                  "Replace unsaved edits with the latest accepted version? Your device draft remains available until you save.",
                )
              ) {
                setTrack(base);
                setDirty(false);
                setUndo([]);
                setRedo([]);
                setMessage("Latest accepted version loaded.");
              }
            }}
          >
            Reload accepted version
          </button>
          <button
            onClick={() => {
              if (confirm("Clear this track? You can undo."))
                change({ ...track, notes: [] });
            }}
          >
            Clear
          </button>
        </div>
        {!privateOnly && (
          <button onClick={() => void save(false)}>Save private draft</button>
        )}
      </details>
      <div className="save-row">
        <button onClick={() => (playhead >= 0 ? stop() : void audition())}>
          {playhead >= 0 ? "■ Stop preview" : "▶ Preview my edits"}
        </button>
        <button className="primary" onClick={() => void save(!privateOnly)}>
          {privateOnly
            ? "Save private draft"
            : view.stage === "origin"
              ? "Share first melody"
              : "Apply to studio"}
        </button>
        <span role="status" className={dirty ? "warn" : "muted"}>
          {message || "Ready when you are"}
        </span>
      </div>
      <p className="caption">
        {privateOnly
          ? "Only you can hear this draft. Share it when production opens."
          : "Sharing saves your part to the studio. You can keep editing until the host moves on."}
      </p>
    </section>
  );
}
export function RemixEditor({
  studio,
  send,
  preview,
  editable,
  finalSelection = false,
}: {
  studio: StudioView;
  send: Send;
  preview: Preview;
  editable: boolean;
  finalSelection?: boolean;
}) {
  const [candidate, setCandidate] = useState<0 | 1>(0);
  const base = studio.remixCandidates?.[candidate] ?? studio.arrangement;
  const [arrangement, setArrangement] = useState<Arrangement>(base!);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (base) setArrangement(base);
  }, [base?.revision, candidate]);
  if (!arrangement) return null;
  const update = (
    section: number,
    kind: TrackKind,
    key: "tracks" | "volumes",
    value: boolean | number,
  ) =>
    setArrangement({
      ...arrangement,
      sections: arrangement.sections.map((item, index) =>
        index === section
          ? { ...item, [key]: { ...item[key], [kind]: value } }
          : item,
      ),
    });
  const listen = (value: Arrangement) => {
    const music = musicOf(studio);
    if (music) void preview({ ...music, arrangement: value });
  };
  return (
    <section className="panel">
      <div className="panel-title">
        <div>
          <span className="eyebrow">Non-destructive arrangement</span>
          <h2>Make the drop yours.</h2>
        </div>
        <span className="tag">4 bars · 9.6 seconds</span>
      </div>
      <div className="tabs">
        <button
          onClick={() => setCandidate(0)}
          className={candidate === 0 ? "selected" : ""}
        >
          Candidate A
        </button>
        <button
          onClick={() => setCandidate(1)}
          className={candidate === 1 ? "selected" : ""}
        >
          Candidate B
        </button>
      </div>
      <div className="arrangement">
        {arrangement.sections.map((section, index) => (
          <fieldset key={index} disabled={!editable}>
            <legend>
              Section {index === 0 ? "A" : "B"} · bars {index * 2 + 1}–
              {index * 2 + 2}
            </legend>
            {(["melody", "drums", "bass", "harmony"] as TrackKind[]).map(
              (kind) => (
                <div className="arrangement-row" key={kind}>
                  <label>
                    <input
                      type="checkbox"
                      checked={section.tracks[kind]}
                      onChange={(event) =>
                        update(index, kind, "tracks", event.target.checked)
                      }
                    />
                    {ROLE_NAMES[kind]}
                  </label>
                  <input
                    aria-label={`${kind} section ${index + 1} volume`}
                    type="range"
                    min="0"
                    max="1"
                    step=".05"
                    value={section.volumes[kind]}
                    onChange={(event) =>
                      update(index, kind, "volumes", Number(event.target.value))
                    }
                  />
                </div>
              ),
            )}
          </fieldset>
        ))}
      </div>
      <label>
        Effect
        <select
          disabled={!editable}
          value={arrangement.effect}
          onChange={(event) =>
            setArrangement({
              ...arrangement,
              effect: event.target.value as Arrangement["effect"],
            })
          }
        >
          <option value="dry">Clean</option>
          <option value="space">Space / reverb</option>
          <option value="echo">Echo</option>
        </select>
      </label>
      <div className="button-row">
        {editable && (
          <>
            <button
              onClick={() =>
                setArrangement({
                  ...arrangement,
                  sections: arrangement.sections.map((section) => ({
                    ...section,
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
              Full mix
            </button>
            <button
              onClick={() =>
                setArrangement({
                  ...arrangement,
                  sections: arrangement.sections.map((section, index) => ({
                    ...section,
                    tracks: {
                      melody: true,
                      drums: index === 1,
                      bass: index === 1,
                      harmony: true,
                    },
                  })),
                })
              }
            >
              Build & drop
            </button>
            <button onClick={() => setArrangement(studio.arrangement!)}>
              Reset to original
            </button>
          </>
        )}
        <button onClick={() => listen(arrangement)}>
          ▶ Preview candidate {candidate === 0 ? "A" : "B"}
        </button>
        <button onClick={() => listen(studio.arrangement!)}>
          ▶ Compare original
        </button>
        {editable ? (
          <button
            className="primary"
            onClick={async () => {
              const saved = await send(
                "arrangement.save",
                { arrangement, candidate },
                base?.revision,
              );
              if (!saved.ok) {
                setMessage(saved.error || "Could not save");
                return;
              }
              if (finalSelection) {
                const selected = await send("remix.select", { candidate });
                setMessage(
                  selected.ok
                    ? "Final candidate selected"
                    : selected.error ||
                        "Saved, but could not select. Try again.",
                );
              } else setMessage("Arrangement idea saved");
            }}
          >
            {finalSelection ? "Use this remix" : "Save arrangement idea"}
          </button>
        ) : (
          <button
            onClick={async () => {
              const ack = await send("remix.vote", { candidate });
              setMessage(
                ack.ok
                  ? "Preference saved. Remixer chooses the final version."
                  : ack.error || "Could not save",
              );
            }}
          >
            Prefer this version
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      <p className="caption">
        Source notes remain unchanged. Team preferences are advisory; the
        Remixer selects the final arrangement.
      </p>
    </section>
  );
}
