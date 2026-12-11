import { z } from "zod";
import { ROLES } from "../shared/types";
export const name = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine(
    (s) =>
      !Array.from(s).some(
        (c) => c.charCodeAt(0) < 32 || c === "<" || c === ">",
      ),
    "Use plain text without angle brackets or control characters.",
  );
export const shortText = z
  .string()
  .trim()
  .max(280)
  .refine(
    (s) =>
      !Array.from(s).some(
        (c) => c.charCodeAt(0) < 32 || c === "<" || c === ">",
      ),
    "Use plain text.",
  );
export const settingsSchema = z.object({
  name: name.default("Who Owns the Beat?"),
  formation: z.enum(["self", "auto", "manual"]).default("self"),
  roles: z.enum(["random", "preferences", "manual"]).default("random"),
  creationMinutes: z
    .union([z.literal(4), z.literal(6), z.literal(8), z.literal(10)])
    .default(8),
  prizes: z
    .array(z.number().int().min(0).max(100000000))
    .length(3)
    .default([150000, 100000, 50000]),
  personalListening: z.boolean().default(false),
  listeningRepeats: z.union([z.literal(1), z.literal(2)]).default(1),
  maxPlayers: z.number().int().min(4).max(120).default(80),
});
export const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .length(6)
    .transform((s) => s.toUpperCase()),
  alias: name,
  preferences: z.array(z.enum(ROLES)).max(6).default([]),
  spectator: z.boolean().default(false),
});
export const commandSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.string().min(1).max(60),
  phaseEpoch: z.number().int().min(0),
  entityRevision: z.number().int().min(0).optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});
const note = z.object({
  step: z.number().int().min(0).max(31),
  pitch: z.number().int().min(0).max(90),
  length: z.number().int().min(1).max(16),
  velocity: z.number().min(0.05).max(1),
});
export const trackSchema = z.object({
  kind: z.enum(["melody", "drums", "bass", "harmony"]),
  instrument: z.string().max(32),
  notes: z.array(note).max(192),
  volume: z.number().min(0).max(1),
  revision: z.number().int().min(0),
});
const volumes = z.object({
  melody: z.number().min(0).max(1),
  drums: z.number().min(0).max(1),
  bass: z.number().min(0).max(1),
  harmony: z.number().min(0).max(1),
});
const tracks = z.object({
  melody: z.boolean(),
  drums: z.boolean(),
  bass: z.boolean(),
  harmony: z.boolean(),
});
export const arrangementSchema = z.object({
  sections: z.array(z.object({ tracks, volumes })).length(2),
  effect: z.enum(["dry", "space", "echo"]),
  revision: z.number().int().min(0),
});
export const instrumentIds: Record<string, string[]> = {
  melody: ["keys", "soft", "pluck", "bell", "lead"],
  drums: ["kit"],
  bass: ["sub", "synth", "bass-pluck"],
  harmony: ["pad", "strings", "chord-keys", "chord-pluck"],
};
export function validTrack(input: unknown) {
  const t = trackSchema.parse(input);
  if (!instrumentIds[t.kind].includes(t.instrument))
    throw new Error("Choose a supported instrument.");
  for (const n of t.notes) {
    const max = t.kind === "drums" ? 32 : t.kind === "harmony" ? 4 : 16;
    if (n.step >= max) throw new Error("Note is outside the two-bar loop.");
    if (t.kind === "drums" && n.pitch > 5)
      throw new Error("Unknown drum voice.");
    if (t.kind === "melody" || t.kind === "bass") {
      if (
        ![0, 3, 5, 7, 10].includes(n.pitch % 12) ||
        n.pitch < (t.kind === "bass" ? 24 : 48) ||
        n.pitch > (t.kind === "bass" ? 55 : 84)
      )
        throw new Error(
          "Choose notes in the supported C minor pentatonic register.",
        );
    }
    if (t.kind === "harmony" && ![48, 51, 55, 58].includes(n.pitch))
      throw new Error("Choose a supported harmony chord.");
  }
  const keys = t.notes.map((n) => `${n.step}:${n.pitch}`);
  if (new Set(keys).size !== keys.length)
    throw new Error("A note cannot appear twice at the same position.");
  return t;
}
