import type { Music } from "../shared/types";
import { AudioGraph } from "./synthesis";
import { renderMusic } from "./render";
import { eventsAtStep, RELEASE_SECONDS, STEP_SECONDS } from "./instruments";
export { INSTRUMENTS, DRUM_NAMES, CHORDS } from "./instruments";

/** Audio-clock lookahead. React/DOM timing only paints the visual playhead. */
export class AudioEngine {
  private context?: AudioContext;
  private graph?: AudioGraph;
  private music?: Music;
  private pending?: Music;
  private timer?: ReturnType<typeof setInterval>;
  private startAt = 0;
  private nextStep = 0;
  private loop = true;
  private volume = 0.75;
  private callback?: (step: number) => void;
  private visuals = new Set<ReturnType<typeof setTimeout>>();
  private generation = 0;
  private disposed = false;
  private playing = false;
  private renderedSource?: AudioBufferSourceNode;
  private renderedGain?: GainNode;
  private activeDuration = RELEASE_SECONDS;
  get isPlaying() {
    return this.playing;
  }
  get isRendered() {
    return !!this.renderedSource;
  }
  get position() {
    if (!this.playing || !this.context) return 0;
    const elapsed = Math.max(0, this.context.currentTime - this.startAt);
    return this.loop
      ? elapsed % this.activeDuration
      : Math.min(this.activeDuration, elapsed);
  }
  get duration() {
    return this.activeDuration;
  }
  async enable(): Promise<void> {
    if (this.disposed) throw new Error("This audio player has been disposed.");
    if (!this.context) {
      if (typeof AudioContext === "undefined")
        throw new Error(
          "Web Audio is unavailable. Try a current browser over HTTPS or localhost.",
        );
      this.context = new AudioContext({
        latencyHint: "interactive",
        sampleRate: 48000,
      });
    }
    if (this.context.state !== "running") await this.context.resume();
    if (this.context.state !== "running")
      throw new Error("Audio is suspended. Press Enable audio again.");
  }
  async play(
    music: Music,
    options: {
      loop?: boolean;
      offset?: number;
      onStep?: (step: number) => void;
    } = {},
  ): Promise<void> {
    this.stop();
    const generation = this.generation;
    await this.enable();
    if (generation !== this.generation) return;
    this.music = structuredClone(music);
    this.pending = undefined;
    this.activeDuration = RELEASE_SECONDS;
    this.loop = options.loop ?? true;
    this.callback = options.onStep;
    const context = this.context!;
    const offset = Math.max(
      0,
      Math.min(RELEASE_SECONDS - 0.001, options.offset ?? 0),
    );
    this.startAt = context.currentTime + 0.045 - offset;
    this.nextStep = Math.ceil(offset / STEP_SECONDS);
    this.graph = new AudioGraph(context, context.destination, music.seed);
    this.graph.setVolume(this.volume);
    this.graph.setEffect(music.arrangement.effect, context.currentTime);
    this.playing = true;
    this.tick();
    this.timer = setInterval(() => this.tick(), 25);
  }
  /** Listening-party path: the exact normalized render also used by WAV exports. */
  async playRendered(
    music: Music,
    options: { offset?: number; repeats?: number } = {},
  ): Promise<void> {
    this.stop();
    const generation = this.generation;
    await this.enable();
    const { buffer } = await renderMusic(music, options.repeats ?? 1);
    if (generation !== this.generation || !this.context) return;
    const context = this.context;
    this.activeDuration = RELEASE_SECONDS * (options.repeats ?? 1);
    this.loop = false;
    const offset = Math.max(
      0,
      Math.min(this.activeDuration - 0.001, options.offset ?? 0),
    );
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = this.volume;
    source.connect(gain);
    gain.connect(context.destination);
    this.renderedSource = source;
    this.renderedGain = gain;
    this.startAt = context.currentTime + 0.025 - offset;
    this.playing = true;
    source.onended = () => {
      if (generation === this.generation) this.stop();
    };
    source.start(context.currentTime + 0.025, offset);
  }
  update(music: Music) {
    this.pending = structuredClone(music);
  }
  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    this.graph?.setVolume(this.volume);
    if (this.renderedGain && this.context)
      this.renderedGain.gain.setTargetAtTime(
        this.volume,
        this.context.currentTime,
        0.015,
      );
  }
  private tick() {
    const context = this.context;
    const graph = this.graph;
    if (
      !context ||
      !graph ||
      !this.music ||
      !this.playing ||
      context.state !== "running"
    )
      return;
    const now = context.currentTime;
    // Background tabs can miss the lookahead. Resume at current musical time, never burst old notes.
    if (this.startAt + this.nextStep * STEP_SECONDS < now - 0.1)
      this.nextStep = Math.ceil((now - this.startAt) / STEP_SECONDS);
    while (this.startAt + this.nextStep * STEP_SECONDS < now + 0.1) {
      if (!this.loop && this.nextStep >= 64) {
        if (now >= this.startAt + RELEASE_SECONDS + 1.2) this.stop();
        return;
      }
      const step = this.nextStep;
      const time = this.startAt + step * STEP_SECONDS;
      // Accepted state swaps atomically at the next bar already outside the scheduling horizon.
      if (step % 16 === 0 && this.pending) {
        this.music = this.pending;
        this.pending = undefined;
        graph.setEffect(this.music.arrangement.effect, time);
      }
      for (const event of eventsAtStep(this.music, step))
        graph.schedule(event, Math.max(now, time));
      const generation = this.generation;
      const visual = setTimeout(
        () => {
          this.visuals.delete(visual);
          if (generation === this.generation && this.playing)
            this.callback?.(step % 64);
        },
        Math.max(0, (time - now) * 1000),
      );
      this.visuals.add(visual);
      this.nextStep++;
    }
  }
  stop() {
    this.generation++;
    this.playing = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.visuals.forEach((timer) => clearTimeout(timer));
    this.visuals.clear();
    if (this.renderedSource) {
      const source = this.renderedSource;
      const gain = this.renderedGain;
      source.onended = null;
      const now = this.context?.currentTime ?? 0;
      gain?.gain.cancelScheduledValues(now);
      gain?.gain.setTargetAtTime(0, now, 0.006);
      try {
        source.stop(now + 0.03);
      } catch {
        /* Already finished. */
      }
      setTimeout(() => {
        source.disconnect();
        gain?.disconnect();
      }, 80);
      this.renderedSource = undefined;
      this.renderedGain = undefined;
    }
    this.graph?.dispose();
    this.graph = undefined;
    this.music = undefined;
    this.pending = undefined;
  }
  dispose() {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    void this.context?.close();
    this.context = undefined;
  }
}
