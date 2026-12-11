import type { Music, Note, TrackKind } from "../shared/types";

export const BPM = 100;
export const STEP_SECONDS = 60 / BPM / 4;
export const LOOP_SECONDS = 4.8;
export const RELEASE_SECONDS = 9.6;
export const TAIL_SECONDS = 1.2;
export const SAMPLE_RATE = 48000;
export const TRACK_KINDS: TrackKind[] = ["melody", "drums", "bass", "harmony"];
export const DRUM_NAMES = [
  "Kick",
  "Snare",
  "Closed hi-hat",
  "Open hi-hat",
  "Clap",
  "Percussion",
];
export const CHORDS = [
  { pitch: 48, name: "C minor", notes: [48, 55, 63] },
  { pitch: 51, name: "E♭ major", notes: [51, 58, 67] },
  { pitch: 55, name: "C minor 7", notes: [48, 58, 63, 67] },
  { pitch: 58, name: "E♭ add 6", notes: [51, 58, 60, 67] },
];
export const INSTRUMENTS: Record<TrackKind, { id: string; name: string }[]> = {
  melody: [
    { id: "keys", name: "Electric keys" },
    { id: "soft", name: "Soft synth" },
    { id: "pluck", name: "Glass pluck" },
    { id: "bell", name: "FM bell" },
    { id: "lead", name: "Warm lead" },
  ],
  drums: [{ id: "kit", name: "Original six-piece kit" }],
  bass: [
    { id: "sub", name: "Round sub" },
    { id: "synth", name: "Filtered synth bass" },
    { id: "bass-pluck", name: "Plucked bass" },
  ],
  harmony: [
    { id: "pad", name: "Soft pad" },
    { id: "strings", name: "String texture" },
    { id: "chord-keys", name: "Chord keys" },
    { id: "chord-pluck", name: "Plucked chords" },
  ],
};
export interface SoundEvent {
  kind: TrackKind;
  instrument: string;
  note: Note;
  gain: number;
  duration: number;
  seed: number;
}
export function eventsAtStep(music: Music, step: number): SoundEvent[] {
  const tick = ((step % 64) + 64) % 64;
  const section = music.arrangement.sections[Math.floor(tick / 32)];
  if (!section) return [];
  return TRACK_KINDS.flatMap((kind) => {
    if (!section.tracks[kind]) return [];
    const track = music.tracks[kind];
    const unit = kind === "drums" ? 1 : kind === "harmony" ? 8 : 2;
    if (tick % unit) return [];
    return track.notes
      .filter((n) => n.step === (tick % 32) / unit && n.velocity > 0)
      .map((note) => ({
        kind,
        instrument: track.instrument,
        note,
        gain:
          Math.max(0, Math.min(1, track.volume)) *
          Math.max(0, Math.min(1, section.volumes[kind])) *
          note.velocity,
        duration: Math.min(
          LOOP_SECONDS - (tick % 32) * STEP_SECONDS,
          note.length * unit * STEP_SECONDS,
        ),
        seed: (music.seed ^ ((tick % 32) * 7919) ^ (note.pitch * 104729)) >>> 0,
      }))
      .filter((e) => e.gain > 0);
  });
}

/** A reproducible unsigned PRNG. No downloaded samples or nondeterministic noise. */
export function random(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}
