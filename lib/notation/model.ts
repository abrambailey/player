/** Structured models the visual editors own; parsed from / serialized to mini-notation. */

export interface StepGridModel {
  /** number of columns (top-level sequence length) */
  steps: number;
  /** lane order is presentation order; sound is the full token incl. `:variant` */
  lanes: { sound: string; cells: boolean[] }[];
}

export interface RollNote {
  /** note token, e.g. "c3", "eb4" */
  pitch: string;
  /** column index */
  start: number;
  /** in columns (1 = one step; rendered via `@n` elongation) */
  duration: number;
}

export interface PianoRollModel {
  /** number of columns the cycle is divided into */
  steps: number;
  notes: RollNote[];
}

export type ParseResult<M> = { ok: true; model: M } | { ok: false; reason: string };
