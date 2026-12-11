import { describe, expect, it } from "vitest";
import {
  eventsAtStep,
  INSTRUMENTS,
  LOOP_SECONDS,
  RELEASE_SECONDS,
  TAIL_SECONDS,
} from "../src/audio/instruments";
import { encodeWav } from "../src/audio/render";
import type { Music } from "../src/shared/types";

const music: Music = {
  seed: 42,
  tracks: {
    melody: {
      kind: "melody",
      instrument: "keys",
      notes: [{ step: 0, pitch: 60, length: 2, velocity: 0.8 }],
      volume: 0.8,
      revision: 0,
    },
    drums: {
      kind: "drums",
      instrument: "kit",
      notes: [
        { step: 0, pitch: 0, length: 1, velocity: 1 },
        { step: 4, pitch: 1, length: 1, velocity: 0.7 },
      ],
      volume: 0.8,
      revision: 0,
    },
    bass: {
      kind: "bass",
      instrument: "sub",
      notes: [{ step: 0, pitch: 36, length: 2, velocity: 0.7 }],
      volume: 0.7,
      revision: 0,
    },
    harmony: {
      kind: "harmony",
      instrument: "pad",
      notes: [{ step: 0, pitch: 48, length: 1, velocity: 0.6 }],
      volume: 0.6,
      revision: 0,
    },
  },
  arrangement: {
    sections: [
      {
        tracks: { melody: true, drums: true, bass: true, harmony: true },
        volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
      },
      {
        tracks: { melody: true, drums: false, bass: true, harmony: true },
        volumes: { melody: 0.5, drums: 1, bass: 1, harmony: 1 },
      },
    ],
    effect: "dry",
    revision: 0,
  },
};

describe("audio score and encoding", () => {
  it("maps the fixed musical grid to equal 4.8 second sections and a 9.6 second release", () => {
    expect(LOOP_SECONDS).toBe(4.8);
    expect(RELEASE_SECONDS).toBe(9.6);
    expect(TAIL_SECONDS).toBe(1.2);
    expect(eventsAtStep(music, 0).map((e) => e.kind)).toEqual([
      "melody",
      "drums",
      "bass",
      "harmony",
    ]);
    expect(eventsAtStep(music, 4).map((e) => e.kind)).toEqual(["drums"]);
    expect(eventsAtStep(music, 32).map((e) => e.kind)).toEqual([
      "melody",
      "bass",
      "harmony",
    ]);
    expect(eventsAtStep(music, 32)[0].gain).toBeCloseTo(0.32);
    expect(eventsAtStep(music, 64)).toEqual(eventsAtStep(music, 0));
  });
  it("provides all required original instrument families", () => {
    expect(INSTRUMENTS.melody).toHaveLength(5);
    expect(INSTRUMENTS.bass).toHaveLength(3);
    expect(INSTRUMENTS.harmony).toHaveLength(4);
  });
  it("encodes interleaved stereo 48kHz little-endian PCM16 with a valid RIFF header", async () => {
    const channels = [
      new Float32Array([0, 1, -1]),
      new Float32Array([0.5, -0.5, 0]),
    ];
    const blob = encodeWav({
      numberOfChannels: 2,
      length: 3,
      sampleRate: 48000,
      getChannelData: (c: number) => channels[c],
    } as AudioBuffer);
    const bytes = new DataView(await blob.arrayBuffer());
    const label = (offset: number, length: number) =>
      String.fromCharCode(...new Uint8Array(bytes.buffer, offset, length));
    expect(label(0, 4)).toBe("RIFF");
    expect(label(8, 4)).toBe("WAVE");
    expect(bytes.getUint32(4, true)).toBe(48);
    expect(bytes.getUint16(22, true)).toBe(2);
    expect(bytes.getUint32(24, true)).toBe(48000);
    expect(bytes.getUint16(34, true)).toBe(16);
    expect(bytes.getInt16(46, true)).toBe(16384);
    expect(bytes.getInt16(48, true)).toBe(32767);
    expect(bytes.getInt16(52, true)).toBe(-32768);
  });
});
