import type { Arrangement } from "../shared/types";
import { CHORDS, random, type SoundEvent } from "./instruments";

type Context = AudioContext | OfflineAudioContext;
const PAN = { melody: -0.12, drums: 0, bass: 0, harmony: 0.15 };
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Both transports use this exact oscillator/noise/effect graph. */
export class AudioGraph {
  readonly gain: GainNode;
  private bus: GainNode;
  private compressor: DynamicsCompressorNode;
  private ceiling: WaveShaperNode;
  private echo: GainNode;
  private space: GainNode;
  private permanent: AudioNode[];
  private sources = new Set<AudioScheduledSourceNode>();
  private voiceCleanups = new Set<() => void>();
  private closed = false;
  constructor(
    readonly context: Context,
    destination: AudioNode,
    seed: number,
  ) {
    this.bus = context.createGain();
    this.bus.gain.value = 0.72;
    this.gain = context.createGain();
    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 4;
    this.compressor.ratio.value = 16;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.1;
    this.ceiling = context.createWaveShaper();
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++)
      curve[i] = 0.94 * Math.tanh(((i / (curve.length - 1)) * 2 - 1) / 0.94);
    this.ceiling.curve = curve;
    this.ceiling.oversample = "2x";
    this.bus.connect(this.compressor);
    this.compressor.connect(this.ceiling);
    this.ceiling.connect(this.gain);
    this.gain.connect(destination);
    const delay = context.createDelay(0.7);
    delay.delayTime.value = 0.225;
    const feedback = context.createGain();
    feedback.gain.value = 0.24;
    this.echo = context.createGain();
    this.echo.gain.value = 0;
    this.bus.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(this.echo);
    this.echo.connect(this.compressor);
    // Sparse finite reflections avoid platform-dependent, worker-thread convolution.
    // The same seeded tap graph is used for previews and offline WAV rendering.
    this.space = context.createGain();
    this.space.gain.value = 0;
    const damping = context.createBiquadFilter();
    damping.type = "lowpass";
    damping.frequency.value = 3800;
    damping.Q.value = 0.45;
    this.bus.connect(damping);
    const rng = random(seed ^ 0xface);
    const reflections: AudioNode[] = [damping];
    for (const [index, seconds] of [
      0.017, 0.029, 0.043, 0.061, 0.083, 0.113, 0.149, 0.199, 0.263, 0.347,
      0.457, 0.601, 0.787,
    ].entries()) {
      const tap = context.createDelay(0.9);
      tap.delayTime.value = seconds;
      const level = context.createGain();
      level.gain.value = (rng() < 0.5 ? -1 : 1) * 0.19 * Math.exp(-index * 0.2);
      damping.connect(tap);
      tap.connect(level);
      level.connect(this.space);
      reflections.push(tap, level);
    }
    this.space.connect(this.compressor);
    this.permanent = [
      this.bus,
      this.gain,
      this.compressor,
      this.ceiling,
      delay,
      feedback,
      this.echo,
      ...reflections,
      this.space,
    ];
  }
  setEffect(effect: Arrangement["effect"], time: number) {
    this.echo.gain.setTargetAtTime(effect === "echo" ? 0.22 : 0, time, 0.025);
    this.space.gain.setTargetAtTime(effect === "space" ? 0.34 : 0, time, 0.025);
  }
  setVolume(value: number) {
    this.gain.gain.setTargetAtTime(
      Math.max(0, Math.min(1, value)),
      this.context.currentTime,
      0.015,
    );
  }
  schedule(event: SoundEvent, time: number) {
    if (this.closed) return;
    if (event.kind === "drums") this.drum(event, time);
    else if (event.kind === "harmony") {
      const notes = CHORDS.find((c) => c.pitch === event.note.pitch)?.notes ?? [
        event.note.pitch,
        event.note.pitch + 7,
      ];
      notes.forEach((pitch, index) =>
        this.tone(
          event,
          time + index * (event.instrument === "chord-pluck" ? 0.012 : 0.002),
          pitch,
          0.45 / Math.sqrt(notes.length),
        ),
      );
    } else
      this.tone(
        event,
        time,
        event.note.pitch,
        event.kind === "bass" ? 0.35 : 0.23,
      );
  }
  private voice(
    time: number,
    duration: number,
    amplitude: number,
    attack: number,
    pan: number,
    release: number,
  ) {
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(amplitude, time + attack);
    envelope.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, amplitude * 0.62),
      time + Math.max(attack + 0.01, duration * 0.65),
    );
    envelope.gain.setTargetAtTime(
      0.00001,
      time + duration,
      Math.max(0.01, release / 5),
    );
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    envelope.connect(panner);
    panner.connect(this.bus);
    return {
      envelope,
      nodes: [envelope, panner] as AudioNode[],
      end: time + duration + release,
    };
  }
  private source(
    source: AudioScheduledSourceNode,
    time: number,
    end: number,
    nodes: AudioNode[],
  ) {
    this.sources.add(source);
    const cleanup = () => {
      this.sources.delete(source);
      this.voiceCleanups.delete(cleanup);
      source.onended = null;
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
    };
    this.voiceCleanups.add(cleanup);
    source.onended = () => {
      // Offline DSP can outrun main-thread ended events. Preserve filter/effect
      // tails until rendering finishes so callback timing cannot alter samples.
      if (!("startRendering" in this.context)) cleanup();
    };
    source.start(time);
    source.stop(end);
  }
  private tone(event: SoundEvent, time: number, pitch: number, scale: number) {
    const instrument = event.instrument;
    const slow = ["pad", "strings", "soft"].includes(instrument);
    const pluck = [
      "pluck",
      "bass-pluck",
      "chord-pluck",
      "bell",
      "keys",
      "chord-keys",
    ].includes(instrument);
    const duration = Math.max(0.045, event.duration * (pluck ? 0.76 : 0.91));
    const voice = this.voice(
      time,
      duration,
      event.gain * scale,
      slow ? 0.06 : 0.008,
      PAN[event.kind],
      slow ? 0.32 : 0.13,
    );
    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value =
      event.kind === "bass"
        ? instrument === "sub"
          ? 420
          : 1450
        : slow
          ? 2300
          : 5400;
    filter.Q.value = instrument === "synth" ? 1.2 : 0.65;
    filter.connect(voice.envelope);
    if (pluck) {
      filter.frequency.setValueAtTime(
        event.kind === "bass" ? 1800 : 6200,
        time,
      );
      filter.frequency.exponentialRampToValueAtTime(
        event.kind === "bass" ? 330 : 1600,
        time + duration,
      );
    }
    const primary = this.context.createOscillator();
    const frequency = hz(pitch);
    primary.frequency.value = frequency;
    primary.type = ["lead", "synth", "strings"].includes(instrument)
      ? "sawtooth"
      : ["soft", "pluck", "bass-pluck", "chord-pluck"].includes(instrument)
        ? "triangle"
        : "sine";
    const blend = this.context.createGain();
    blend.gain.value = ["lead", "synth", "strings"].includes(instrument)
      ? 0.6
      : 0.84;
    primary.connect(blend);
    blend.connect(filter);
    // Shared voice nodes are disconnected after the longest-lived (primary) oscillator ends.
    this.source(primary, time, voice.end + 0.002, [
      ...voice.nodes,
      filter,
      blend,
    ]);
    if (
      instrument === "bell" ||
      instrument === "keys" ||
      instrument === "chord-keys"
    ) {
      const mod = this.context.createOscillator();
      mod.frequency.value = frequency * (instrument === "bell" ? 2.76 : 2);
      const amount = this.context.createGain();
      amount.gain.setValueAtTime(
        frequency * (instrument === "bell" ? 0.9 : 0.3),
        time,
      );
      amount.gain.exponentialRampToValueAtTime(0.01, time + duration);
      mod.connect(amount);
      amount.connect(primary.frequency);
      this.source(mod, time, voice.end, [amount]);
    } else if (slow || instrument === "lead" || instrument === "synth") {
      const second = this.context.createOscillator();
      second.type = primary.type;
      second.frequency.value = frequency;
      second.detune.value = instrument === "strings" ? 9 : 5;
      const level = this.context.createGain();
      level.gain.value = 0.23;
      second.connect(level);
      level.connect(filter);
      this.source(second, time, voice.end, [level]);
    }
  }
  private drum(event: SoundEvent, time: number) {
    const pitch = Math.max(0, Math.min(5, event.note.pitch));
    const duration = [0.24, 0.15, 0.045, 0.23, 0.17, 0.12][pitch];
    const voice = this.voice(
      time,
      duration,
      event.gain *
        (pitch === 0 ? 0.63 : pitch === 2 || pitch === 3 ? 0.12 : 0.25),
      0.002,
      pitch === 2 ? 0.2 : pitch === 5 ? -0.22 : 0,
      0.035,
    );
    if (pitch === 0 || pitch === 5) {
      const osc = this.context.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitch === 0 ? 145 : 470, time);
      osc.frequency.exponentialRampToValueAtTime(
        pitch === 0 ? 43 : 185,
        time + duration * 0.8,
      );
      osc.connect(voice.envelope);
      this.source(osc, time, voice.end, voice.nodes);
      return;
    }
    const noise = this.context.createBufferSource();
    const buffer = this.context.createBuffer(
      1,
      Math.ceil(this.context.sampleRate * (duration + 0.04)),
      this.context.sampleRate,
    );
    const data = buffer.getChannelData(0);
    const rng = random(event.seed);
    for (let i = 0; i < data.length; i++) {
      const age = i / this.context.sampleRate;
      const clap = pitch === 4 ? Math.exp(-((age % 0.022) / 0.006)) : 1;
      data[i] = (rng() * 2 - 1) * clap;
    }
    noise.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = pitch === 1 || pitch === 4 ? "bandpass" : "highpass";
    filter.frequency.value = pitch === 1 ? 1800 : pitch === 4 ? 1450 : 7200;
    filter.Q.value = 0.65;
    noise.connect(filter);
    filter.connect(voice.envelope);
    this.source(noise, time, voice.end + 0.002, [...voice.nodes, filter]);
    if (pitch === 1) {
      const body = this.context.createOscillator();
      body.frequency.setValueAtTime(190, time);
      body.frequency.exponentialRampToValueAtTime(110, time + duration);
      const bodyGain = this.context.createGain();
      bodyGain.gain.value = 0.28;
      body.connect(bodyGain);
      bodyGain.connect(voice.envelope);
      this.source(body, time, voice.end, [bodyGain]);
    }
  }
  dispose(immediate = false) {
    if (this.closed) return;
    this.closed = true;
    const time = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(time);
    this.gain.gain.setValueAtTime(this.gain.gain.value, time);
    this.gain.gain.linearRampToValueAtTime(0, time + 0.025);
    for (const source of this.sources) {
      try {
        source.stop(immediate ? time : time + 0.03);
      } catch {
        /* Already ended source. */
      }
    }
    const disconnect = () => {
      this.permanent.forEach((node) => node.disconnect());
      [...this.voiceCleanups].forEach((cleanup) => cleanup());
      this.sources.clear();
    };
    if (immediate) disconnect();
    else setTimeout(disconnect, 80);
  }
}
