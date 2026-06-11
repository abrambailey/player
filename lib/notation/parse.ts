/**
 * Parse the strict editable subset of mini-notation into editor models.
 *
 * Supported: flat sequences of atoms (`bd`, `bd:3`, `c3`), rests (`~` / `-`),
 * simultaneous stacks (`[bd,hh]`), sub-sequences (`[hh hh]`, expanded onto a
 * uniformly finer grid), and `@n` elongation (piano roll only).
 * Anything else (`<>`, `{}`, `*`, `/`, `!`, `?`, euclids, nested or stacked
 * sequences) → `{ ok: false }` and the panel falls back to "edit as code".
 *
 * Deliberately self-contained: @strudel/mini's full parser only loads in the
 * browser, and a strict subset tokenizer is what the round-trip guarantee
 * needs anyway.
 */
import type { ParseResult, PianoRollModel, StepGridModel } from './model';

const ATOM = /^[a-zA-Z][a-zA-Z0-9#]*(:\d+)?$/;
const NOTE_PITCH = /^[a-gA-G][bs#]?\d$/; // c3, eb4, fs2, c#3...

/** expansion guard: `[7 hits] [11 hits]` would otherwise explode the grid */
const MAX_EXPANDED_STEPS = 64;

interface Step {
  /** empty = rest */
  atoms: { token: string; elongation: number }[];
  elongation: number;
  /** `[a b]` sub-sequence slots (one atom or rest each); null for plain steps */
  sub: { atoms: Step['atoms'] }[] | null;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a * b) / gcd(a, b);

/** finest subdivision needed so every step's slots land on whole cells */
function gridDivision(steps: Step[]): number {
  return steps.reduce((l, s) => lcm(l, s.sub ? s.sub.length : 1), 1);
}

function tokenizeSteps(mini: string): { ok: true; steps: Step[] } | { ok: false; reason: string } {
  const src = mini.trim();
  if (src === '') return { ok: true, steps: [] };
  if (/[<>{}*/!?()%._|]/.test(src)) {
    return { ok: false, reason: 'uses mini-notation features beyond the editable subset' };
  }
  const steps: Step[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (/\s/.test(src[i])) {
      i++;
      continue;
    }
    if (src[i] === '~' || src[i] === '-') {
      steps.push({ atoms: [], elongation: 1, sub: null });
      i++;
      continue;
    }
    if (src[i] === '[') {
      const close = src.indexOf(']', i);
      if (close === -1) return { ok: false, reason: 'unbalanced brackets' };
      const inner = src.slice(i + 1, close);
      if (inner.includes('[')) return { ok: false, reason: 'nested groups are beyond the editable subset' };
      i = close + 1;
      const elong = readElongation(src, i);
      if (!elong.ok) return { ok: false, reason: elong.reason };
      i = elong.next;
      if (inner.includes(',')) {
        // `[bd,hh]` — simultaneous stack
        const parts = inner.split(',').map((p) => p.trim());
        if (parts.some((p) => /\s/.test(p))) {
          return { ok: false, reason: 'stacked sub-sequences are beyond the editable subset' };
        }
        const atoms: Step['atoms'] = [];
        for (const part of parts) {
          const atom = parseAtom(part);
          if (!atom) return { ok: false, reason: `unsupported token "${part}"` };
          atoms.push(atom);
        }
        steps.push({ atoms, elongation: elong.value, sub: null });
        continue;
      }
      // `[hh hh]` / `[hh ~ hh]` — sub-sequence; one slot per token
      const parts = inner.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) return { ok: false, reason: 'empty group' };
      const slots: NonNullable<Step['sub']> = [];
      for (const part of parts) {
        if (part === '~' || part === '-') {
          slots.push({ atoms: [] });
          continue;
        }
        const atom = parseAtom(part);
        if (!atom) return { ok: false, reason: `unsupported token "${part}"` };
        slots.push({ atoms: [atom] });
      }
      if (slots.length === 1) {
        // `[bd]` is just a bare atom
        steps.push({ atoms: slots[0].atoms, elongation: elong.value, sub: null });
      } else {
        steps.push({ atoms: [], elongation: elong.value, sub: slots });
      }
      continue;
    }
    // bare atom
    const match = src.slice(i).match(/^[^\s[\]@,]+/);
    if (!match) return { ok: false, reason: `unsupported character "${src[i]}"` };
    const atom = parseAtom(match[0]);
    if (!atom) return { ok: false, reason: `unsupported token "${match[0]}"` };
    i += match[0].length;
    const elong = readElongation(src, i);
    if (!elong.ok) return { ok: false, reason: elong.reason };
    i = elong.next;
    steps.push({ atoms: [atom], elongation: elong.value, sub: null });
  }
  return { ok: true, steps };
}

function parseAtom(token: string): { token: string; elongation: number } | null {
  if (!ATOM.test(token)) return null;
  return { token, elongation: 1 };
}

function readElongation(
  src: string,
  i: number,
): { ok: true; value: number; next: number } | { ok: false; reason: string; next: number } {
  if (src[i] !== '@') return { ok: true, value: 1, next: i };
  const match = src.slice(i + 1).match(/^\d+/);
  if (!match) return { ok: false, reason: 'invalid elongation', next: i };
  return { ok: true, value: parseInt(match[0], 10), next: i + 1 + match[0].length };
}

/* ── drum grid ──────────────────────────────────────────────── */

export function parseStepGrid(mini: string): ParseResult<StepGridModel> {
  const result = tokenizeSteps(mini);
  if (!result.ok) return result;
  const { steps } = result;
  if (steps.some((s) => s.elongation !== 1 || s.atoms.some((a) => a.elongation !== 1))) {
    return { ok: false, reason: 'elongation is beyond the drum-grid subset' };
  }
  // expand sub-sequences onto a uniform finer grid: `bd [hh hh]` → `bd ~ hh hh`
  const div = gridDivision(steps);
  if (div > 1 && steps.length * div > MAX_EXPANDED_STEPS) {
    return { ok: false, reason: `sub-sequences expand the grid past ${MAX_EXPANDED_STEPS} steps` };
  }
  const cells: Step['atoms'][] = [];
  for (const step of steps) {
    const slots = step.sub ?? [{ atoms: step.atoms }];
    const span = div / slots.length;
    for (const slot of slots) {
      cells.push(slot.atoms);
      for (let j = 1; j < span; j++) cells.push([]);
    }
  }
  const laneOrder: string[] = [];
  for (const cell of cells) {
    for (const atom of cell) {
      if (!laneOrder.includes(atom.token)) laneOrder.push(atom.token);
    }
  }
  const lanes = laneOrder.map((sound) => ({
    sound,
    cells: cells.map((cell) => cell.some((a) => a.token === sound)),
  }));
  return { ok: true, model: { steps: cells.length, lanes } };
}

/* ── piano roll ─────────────────────────────────────────────── */

export function parsePianoRoll(mini: string): ParseResult<PianoRollModel> {
  const result = tokenizeSteps(mini);
  if (!result.ok) return result;
  const { steps } = result;
  // expand sub-sequences onto a uniform finer grid: `c3 [d3 e3]` → `c3@2 d3 e3`
  const div = gridDivision(steps);
  const totalCols = steps.reduce((w, s) => w + s.elongation, 0) * div;
  if (div > 1 && totalCols > MAX_EXPANDED_STEPS) {
    return { ok: false, reason: `sub-sequences expand the roll past ${MAX_EXPANDED_STEPS} steps` };
  }
  const notes: PianoRollModel['notes'] = [];
  let col = 0;
  for (const step of steps) {
    const slots = step.sub ?? [{ atoms: step.atoms }];
    const span = (step.elongation * div) / slots.length;
    for (const slot of slots) {
      for (const atom of slot.atoms) {
        if (!NOTE_PITCH.test(atom.token)) {
          return { ok: false, reason: `"${atom.token}" is not a note name` };
        }
        if (atom.elongation !== 1 && slot.atoms.length > 1) {
          return { ok: false, reason: 'per-note elongation inside chords is beyond the subset' };
        }
        notes.push({ pitch: atom.token.toLowerCase(), start: col, duration: span });
      }
      col += span;
    }
  }
  return { ok: true, model: { steps: col, notes } };
}
