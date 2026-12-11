import { describe, it, expect } from "vitest";
import { INSTRUMENTS, CHORDS } from "../src/audio/instruments";
import { validTrack } from "../src/server/validation";
import type { TrackKind } from "../src/shared/types";
describe("audio/server score compatibility", () => {
  it("accepts every instrument exposed by the audio engine, including plucked bass and chords", () => {
    for (const kind of Object.keys(INSTRUMENTS) as TrackKind[])
      for (const instrument of INSTRUMENTS[kind]) {
        expect(
          () =>
            validTrack({
              kind,
              instrument: instrument.id,
              notes: [
                {
                  step: 0,
                  pitch:
                    kind === "drums"
                      ? 0
                      : kind === "bass"
                        ? 36
                        : kind === "harmony"
                          ? 48
                          : 60,
                  length: 1,
                  velocity: 0.8,
                },
              ],
              volume: 0.7,
              revision: 0,
            }),
          `${kind}/${instrument.id}`,
        ).not.toThrow();
      }
  });
  it("accepts precisely the four compatible harmony voicings", () => {
    for (const chord of CHORDS)
      expect(
        () =>
          validTrack({
            kind: "harmony",
            instrument: "pad",
            notes: [{ step: 0, pitch: chord.pitch, length: 1, velocity: 0.8 }],
            volume: 0.7,
            revision: 0,
          }),
        chord.name,
      ).not.toThrow();
    expect(() =>
      validTrack({
        kind: "harmony",
        instrument: "pad",
        notes: [{ step: 0, pitch: 49, length: 1, velocity: 0.8 }],
        volume: 0.7,
        revision: 0,
      }),
    ).toThrow();
  });
});
