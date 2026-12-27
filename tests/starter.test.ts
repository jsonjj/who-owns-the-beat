import { describe, expect, it } from "vitest";
import { initialMusic, editorStarterTrack } from "../src/shared/domain";
import { validTrack } from "../src/server/validation";
import { newStudio } from "../src/server/engine";

describe("randomized musical starters", () => {
  it("varies actual pitch and rhythm, not only velocity, across studios", () => {
    const samples = Array.from({ length: 80 }, (_, seed) => initialMusic(seed));
    for (const kind of ["melody", "drums", "bass", "harmony"] as const) {
      const signature = (seed: number) =>
        initialMusic(seed).tracks[kind].notes.map(({ step, pitch }) => [
          step,
          pitch,
        ]);
      const distinct = new Set(
        samples.map((music) => JSON.stringify(signature(music.seed))),
      );
      expect(distinct.size).toBeGreaterThanOrEqual(kind === "harmony" ? 8 : 20);
      for (const music of samples) {
        const track = music.tracks[kind];
        expect(validTrack(track)).toEqual(track);
        expect(track.notes.length).toBeGreaterThan(0);
        expect(track.revision).toBe(0);
      }
    }
  });
  it("keeps starter tracks stable for one studio, even when reopened", () => {
    const studio = newStudio("First studio");
    const seed = parseInt(studio.id.replace(/-/g, "").slice(0, 7), 16) || 1;
    for (const track of Object.values(studio.tracks)) {
      expect(track.notes).toEqual([]);
      const first = editorStarterTrack(track, seed);
      expect(first).toEqual(editorStarterTrack(track, seed));
      expect(first.notes).toEqual(initialMusic(seed).tracks[track.kind].notes);
      expect(track.notes).toEqual([]);
      expect(first.revision).toBe(0);
    }
  });
  it("never replaces saved notes, saved silence, or explicitly selected sound", () => {
    const pristine = {
      ...initialMusic(3).tracks.bass,
      notes: [],
      instrument: "synth",
    };
    const starter = editorStarterTrack(pristine, 42);
    expect(starter.instrument).toBe("synth");
    expect(starter.notes.length).toBeGreaterThan(0);
    const saved = { ...starter, revision: 1 };
    expect(editorStarterTrack(saved, 99)).toBe(saved);
    const silence = { ...saved, notes: [] };
    expect(editorStarterTrack(silence, 99)).toBe(silence);
    const prefilled = initialMusic(42).tracks.bass;
    expect(editorStarterTrack(prefilled, 99)).toBe(prefilled);
  });
});
