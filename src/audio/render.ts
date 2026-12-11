import type { Music } from "../shared/types";
import { AudioGraph } from "./synthesis";
import {
  RELEASE_SECONDS,
  SAMPLE_RATE,
  STEP_SECONDS,
  TAIL_SECONDS,
  eventsAtStep,
} from "./instruments";

/** RIFF/WAVE, stereo/interleaved signed 16-bit PCM, little endian. */
export function encodeWav(buffer: AudioBuffer): Blob {
  const bytesPerFrame = buffer.numberOfChannels * 2;
  const data = new ArrayBuffer(44 + buffer.length * bytesPerFrame);
  const view = new DataView(data);
  const label = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++)
      view.setUint8(at + i, value.charCodeAt(i));
  };
  label(0, "RIFF");
  view.setUint32(4, data.byteLength - 8, true);
  label(8, "WAVE");
  label(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, buffer.numberOfChannels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, buffer.length * bytesPerFrame, true);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
  for (let i = 0; i < buffer.length; i++)
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const value = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(
        44 + (i * buffer.numberOfChannels + c) * 2,
        Math.round(value * (value < 0 ? 32768 : 32767)),
        true,
      );
    }
  return new Blob([data], { type: "audio/wav" });
}
export async function renderMusic(
  music: Music,
  repeats = 1,
): Promise<{
  buffer: AudioBuffer;
  wav: Blob;
  peak: number;
  rms: number;
  duration: number;
}> {
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 2)
    throw new Error("Choose one or two equal release plays.");
  const frames = Math.round(
    (RELEASE_SECONDS * repeats + TAIL_SECONDS) * SAMPLE_RATE,
  );
  const duration = frames / SAMPLE_RATE;
  const context = new OfflineAudioContext(2, frames, SAMPLE_RATE);
  const graph = new AudioGraph(context, context.destination, music.seed);
  graph.setEffect(music.arrangement.effect, 0);
  for (let step = 0; step < repeats * 64; step++)
    for (const event of eventsAtStep(music, step))
      graph.schedule(event, step * STEP_SECONDS);
  const buffer = await context.startRendering();
  graph.dispose(true);
  let peak = 0,
    sum = 0;
  for (let c = 0; c < 2; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < channel.length; i++) {
      if (!Number.isFinite(channel[i]))
        throw new Error("Audio rendering produced invalid samples.");
      channel[i] *= Math.min(1, (channel.length - i) / (SAMPLE_RATE * 0.03));
      peak = Math.max(peak, Math.abs(channel[i]));
      sum += channel[i] ** 2;
    }
  }
  let rms = Math.sqrt(sum / (buffer.length * 2));
  if (peak < 0.00001 || rms < 0.000001)
    throw new Error(
      "This release is silent. Add audible notes and unmute a section.",
    );
  // One integrated RMS target and one peak ceiling for every release, including the equal tail.
  const gain = Math.min(0.12 / rms, 0.92 / peak, 4);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] *= gain;
  }
  peak *= gain;
  rms *= gain;
  return { buffer, wav: encodeWav(buffer), peak, rms, duration };
}
