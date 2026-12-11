import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import type { Music } from "../src/shared/types";
declare global {
  interface Window {
    audioRender: typeof import("../src/audio/render");
    audioInstruments: typeof import("../src/audio/instruments");
    audioEngine: typeof import("../src/audio/engine");
    audioWait: (condition: () => boolean) => Promise<void>;
  }
}

let server: ViteDevServer, browser: Browser, page: Page;
beforeAll(async () => {
  server = await createServer({
    configFile: false,
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  page = await browser.newPage();
  const address = server.httpServer!.address() as { port: number };
  await page.goto(`http://127.0.0.1:${address.port}/CODEX_BUILD_PROMPT.md`);
  await page.addScriptTag({
    type: "module",
    content:
      "import * as r from '/src/audio/render.ts';import * as i from '/src/audio/instruments.ts';import * as e from '/src/audio/engine.ts';window.audioRender=r;window.audioInstruments=i;window.audioEngine=e;window.audioWait=async condition=>{const deadline=performance.now()+15000;while(!condition()){if(performance.now()>deadline)throw new Error('Timed out waiting for the audio clock and transport condition.');await new Promise(resolve=>setTimeout(resolve,25));}};",
  });
  await page.waitForFunction(() => !!window.audioRender);
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

describe("real Chromium Web Audio", () => {
  it("renders finite, nonempty, deterministic stereo audio and PCM WAV for every timbre", async () => {
    const result = await page.evaluate(async () => {
      const { renderMusic } = window.audioRender;
      const { INSTRUMENTS } = window.audioInstruments;
      const music = {
        seed: 42,
        tracks: {
          melody: {
            kind: "melody",
            instrument: "keys",
            notes: [
              { step: 0, pitch: 60, length: 2, velocity: 0.8 },
              { step: 4, pitch: 67, length: 1, velocity: 0.8 },
            ],
            volume: 0.8,
            revision: 0,
          },
          drums: {
            kind: "drums",
            instrument: "kit",
            notes: Array.from({ length: 6 }, (_, pitch) => ({
              step: pitch * 4,
              pitch,
              length: 1,
              velocity: 0.8,
            })),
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
            notes: [
              { step: 0, pitch: 48, length: 1, velocity: 0.6 },
              { step: 2, pitch: 51, length: 1, velocity: 0.6 },
            ],
            volume: 0.6,
            revision: 0,
          },
        },
        arrangement: {
          sections: Array.from({ length: 2 }, () => ({
            tracks: { melody: true, drums: true, bass: true, harmony: true },
            volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
          })),
          effect: "space",
          revision: 0,
        },
      };
      // Yield the offline render so ended callbacks run before the effect tail is complete.
      // Their main-thread timing must not disconnect the offline signal graph.
      const disconnect = AudioNode.prototype.disconnect;
      const startRendering = OfflineAudioContext.prototype.startRendering;
      let prematureDisconnects = 0;
      AudioNode.prototype.disconnect = function () {
        if (
          this.context instanceof OfflineAudioContext &&
          this.context.currentTime <
            this.context.length / this.context.sampleRate
        )
          prematureDisconnects++;
        Reflect.apply(disconnect, this, []);
      };
      OfflineAudioContext.prototype.startRendering = function () {
        void this.suspend(0.5).then(async () => {
          await new Promise((resolve) => setTimeout(resolve, 25));
          await this.resume();
        });
        return startRendering.call(this);
      };
      let a;
      try {
        a = await renderMusic(music as Music);
      } finally {
        AudioNode.prototype.disconnect = disconnect;
        OfflineAudioContext.prototype.startRendering = startRendering;
      }
      const b = await renderMusic(music as Music);
      let difference = 0,
        differenceEnergy = 0;
      for (let c = 0; c < 2; c++)
        for (let i = 0; i < a.buffer.length; i++) {
          const delta =
            a.buffer.getChannelData(c)[i] - b.buffer.getChannelData(c)[i];
          difference = Math.max(difference, Math.abs(delta));
          differenceEnergy += delta * delta;
        }
      const differenceRms = Math.sqrt(differenceEnergy / (a.buffer.length * 2));
      const timbres = [];
      for (const kind of ["melody", "bass", "harmony"] as const)
        for (const instrument of INSTRUMENTS[kind]) {
          const m = structuredClone(music);
          for (const section of m.arrangement.sections)
            for (const track of ["melody", "drums", "bass", "harmony"] as const)
              section.tracks[track] = track === kind;
          m.tracks[kind].instrument = instrument.id;
          const rendered = await renderMusic(m as Music);
          timbres.push({
            id: instrument.id,
            rms: rendered.rms,
            peak: rendered.peak,
          });
        }
      const wave = new DataView(await a.wav.arrayBuffer());
      return {
        prematureDisconnects,
        duration: a.duration,
        frames: a.buffer.length,
        sampleRate: a.buffer.sampleRate,
        channels: a.buffer.numberOfChannels,
        peak: a.peak,
        rms: a.rms,
        difference,
        differenceRms,
        timbres,
        wavBytes: a.wav.size,
        dataBytes: wave.getUint32(40, true),
      };
    });
    expect(result.prematureDisconnects).toBe(0);
    expect(result.duration).toBe(10.8);
    expect(result.frames).toBe(518400);
    expect(result.sampleRate).toBe(48000);
    expect(result.channels).toBe(2);
    expect(result.peak).toBeGreaterThan(0.01);
    expect(result.peak).toBeLessThanOrEqual(0.921);
    expect(result.rms).toBeGreaterThan(0.015); // Native DSP can differ at floating-point precision; remain below ¼ of one PCM16 quantum and a -140dB RMS difference.
    expect(result.difference).toBeLessThan(1 / 131072);
    expect(result.differenceRms).toBeLessThan(1e-7);
    expect(result.timbres).toHaveLength(12);
    for (const timbre of result.timbres) {
      expect(timbre.rms, timbre.id).toBeGreaterThan(0.005);
      expect(timbre.peak, timbre.id).toBeLessThanOrEqual(0.921);
    }
    expect(result.wavBytes).toBe(44 + 518400 * 4);
    expect(result.dataBytes).toBe(518400 * 4);
  }, 60000);
  it("rejects a silent release rather than exporting fake music", async () => {
    const error = await page.evaluate(async () => {
      const { renderMusic } = window.audioRender;
      const track = (kind: string) => ({
        kind,
        instrument: kind === "drums" ? "kit" : "keys",
        notes: [],
        volume: 0,
        revision: 0,
      });
      try {
        await renderMusic({
          seed: 1,
          tracks: {
            melody: track("melody"),
            drums: track("drums"),
            bass: track("bass"),
            harmony: track("harmony"),
          },
          arrangement: {
            sections: [
              {
                tracks: {
                  melody: false,
                  drums: false,
                  bass: false,
                  harmony: false,
                },
                volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
              },
              {
                tracks: {
                  melody: false,
                  drums: false,
                  bass: false,
                  harmony: false,
                },
                volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
              },
            ],
            effect: "dry",
            revision: 0,
          },
        } as Music);
        return "";
      } catch (e) {
        return (e as Error).message;
      }
    });
    expect(error).toMatch(/silent|empty|audible/i);
  });
  it("keeps the transport running and applies an accepted note change at the next bar boundary", async () => {
    const result = await page.evaluate(async () => {
      const { AudioEngine } = window.audioEngine;
      const starts: { frequency: number; time: number }[] = [];
      const original = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const oscillator = original.call(this);
        const start = oscillator.start.bind(oscillator);
        oscillator.start = (when = 0) => {
          starts.push({ frequency: oscillator.frequency.value, time: when });
          start(when);
        };
        return oscillator;
      };
      const track = (kind: string) => ({
        kind,
        instrument: kind === "drums" ? "kit" : "pluck",
        notes:
          kind === "melody"
            ? [
                { step: 0, pitch: 60, length: 1, velocity: 0.8 },
                { step: 8, pitch: 60, length: 1, velocity: 0.8 },
              ]
            : [],
        volume: 0.8,
        revision: 0,
      });
      const music = {
        seed: 1,
        tracks: {
          melody: track("melody"),
          drums: track("drums"),
          bass: track("bass"),
          harmony: track("harmony"),
        },
        arrangement: {
          sections: Array.from({ length: 2 }, () => ({
            tracks: { melody: true, drums: true, bass: true, harmony: true },
            volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
          })),
          effect: "dry",
          revision: 0,
        },
      } as Music;
      const engine = new AudioEngine();
      try {
        await engine.play(music);
        await window.audioWait(() => starts.length > 0);
        const edited = structuredClone(music);
        edited.tracks.melody.notes.forEach((note) => (note.pitch = 67));
        engine.update(edited);
        await window.audioWait(
          () => starts.length >= 2 && engine.position >= 2.4,
        );
        return { starts, playing: engine.isPlaying };
      } finally {
        engine.dispose();
        AudioContext.prototype.createOscillator = original;
      }
    });
    expect(result.playing).toBe(true);
    expect(result.starts).toHaveLength(2);
    expect(result.starts[0].frequency).toBeCloseTo(261.6256, 2);
    expect(result.starts[1].frequency).toBeCloseTo(391.9954, 2);
    expect(result.starts[1].time - result.starts[0].time).toBeCloseTo(2.4, 4);
  });
  it("plays the normalized offline render through the single transport, including seek and volume", async () => {
    const result = await page.evaluate(async () => {
      const { AudioEngine } = window.audioEngine;
      const track = (kind: string) => ({
        kind,
        instrument: kind === "drums" ? "kit" : "keys",
        notes:
          kind === "melody"
            ? [{ step: 0, pitch: 60, length: 2, velocity: 0.8 }]
            : [],
        volume: 0.8,
        revision: 0,
      });
      const music = {
        seed: 1,
        tracks: {
          melody: track("melody"),
          drums: track("drums"),
          bass: track("bass"),
          harmony: track("harmony"),
        },
        arrangement: {
          sections: Array.from({ length: 2 }, () => ({
            tracks: { melody: true, drums: true, bass: true, harmony: true },
            volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
          })),
          effect: "dry",
          revision: 0,
        },
      } as Music;
      const engine = new AudioEngine();
      await engine.enable();
      await engine.playRendered(music, { offset: 9.3 });
      engine.setVolume(0.25);
      await window.audioWait(() => engine.position === engine.duration);
      const result = {
        playing: engine.isPlaying,
        rendered: engine.isRendered,
        position: engine.position,
        duration: engine.duration,
      };
      engine.stop();
      engine.dispose();
      return result;
    });
    expect(result.playing).toBe(true);
    expect(result.rendered).toBe(true);
    expect(result.position).toBe(9.6);
    expect(result.duration).toBe(9.6);
  });
  it("enables, previews, updates on a boundary, stops and disposes one transport", async () => {
    const result = await page.evaluate(async () => {
      const { AudioEngine } = window.audioEngine;
      const music = {
        seed: 1,
        tracks: {
          melody: {
            kind: "melody",
            instrument: "keys",
            notes: [{ step: 0, pitch: 60, length: 1, velocity: 0.8 }],
            volume: 0.8,
            revision: 0,
          },
          drums: {
            kind: "drums",
            instrument: "kit",
            notes: [],
            volume: 1,
            revision: 0,
          },
          bass: {
            kind: "bass",
            instrument: "sub",
            notes: [],
            volume: 1,
            revision: 0,
          },
          harmony: {
            kind: "harmony",
            instrument: "pad",
            notes: [],
            volume: 1,
            revision: 0,
          },
        },
        arrangement: {
          sections: Array.from({ length: 2 }, () => ({
            tracks: { melody: true, drums: true, bass: true, harmony: true },
            volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
          })),
          effect: "dry",
          revision: 0,
        },
      };
      const engine = new AudioEngine();
      await engine.enable();
      const steps: number[] = [];
      await engine.play(music as Music, {
        onStep: (n: number) => steps.push(n),
      });
      engine.setVolume(0.3);
      engine.update({ ...music, seed: 2 } as Music);
      await window.audioWait(() => engine.position > 0.2 && steps.length >= 2);
      const during = engine.isPlaying;
      const position = engine.position;
      engine.stop();
      const stopped = !engine.isPlaying;
      engine.dispose();
      engine.dispose();
      return { during, position, stopped, steps };
    });
    expect(result.during).toBe(true);
    expect(result.position).toBeGreaterThan(0.2);
    expect(result.stopped).toBe(true);
    expect(result.steps).toContain(0);
    expect(new Set(result.steps).size).toBe(result.steps.length);
  });
});
