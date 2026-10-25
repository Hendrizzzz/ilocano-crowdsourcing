import { z } from "zod";

/** Canonical transit metadata is always an ordered, duplicate-free array. */
export const TRANSIT_MODES = ["walk", "jeepney", "taxi", "private_vehicle"] as const;
export type TransitMode = (typeof TRANSIT_MODES)[number];
export type TransitModePair = readonly [TransitMode, TransitMode];
export type TransitModeValue = readonly TransitMode[];

export function isTransitMode(value: unknown): value is TransitMode {
  return typeof value === "string" && (TRANSIT_MODES as readonly string[]).includes(value);
}
export function isTransitModePair(value: unknown): value is TransitModePair {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every(isTransitMode) &&
    value[0] !== value[1]
  );
}
export function isTransitModeValue(value: unknown): value is TransitModeValue {
  return Array.isArray(value) && value.every(isTransitMode) && new Set(value).size === value.length;
}

/** Deliberate input compatibility; unknown labels are subsequently refused by the schema. */
function normalizeInput(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  if (typeof value !== "string" && !Array.isArray(value)) return value;
  const values = typeof value === "string" ? [value] : value;
  return [...new Set(values.map((mode) => (mode === "walking" ? "walk" : mode)))];
}
export const transitModeSchema = z.enum(TRANSIT_MODES, {
  message: `transit_mode must be one of ${TRANSIT_MODES.join(", ")}`,
});
export const transitModePairSchema = z
  .array(transitModeSchema)
  .length(2)
  .refine(([first, second]) => first !== second, {
    message: "a transit-mode pair holds two distinct modes",
  })
  .transform(([first, second]) => [first, second] as const);
export const transitModeValueSchema = z
  .preprocess(normalizeInput, z.array(transitModeSchema))
  .transform((value): TransitModeValue => value);

/** Keep absence and the existing single/pair display readable. */
export function formatTransitModeValue(value: TransitModeValue): string | null {
  return value.length === 0 ? null : value.join(" + ");
}
/** CSV uses JSON for every cardinality, including [] and singletons. */
export function serializeTransitModeCsvCell(value: TransitModeValue): string {
  return JSON.stringify(value);
}
/** Read historical CSV cells as well as current JSON-array cells. */
export function parseTransitModeCsvCell(cell: string | null): TransitModeValue {
  if (cell === null || cell === "") return [];
  let input: unknown = cell;
  try {
    input = JSON.parse(cell);
  } catch {
    /* Historical bare mode label. */
  }
  const result = transitModeValueSchema.safeParse(input);
  return result.success ? result.data : [];
}
