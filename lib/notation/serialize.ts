/**
 * Deterministic model → mini-notation. The round-trip law (vitest golden tests):
 *   parse(serialize(m)) ≡ m   and   serialize(parse(s).model) === s
 * for canonical strings (single-space separated, lanes in first-appearance order).
 */
import type { PianoRollModel, StepGridModel } from './model';

export function serializeStepGrid(model: StepGridModel): string {
  const cols: string[] = [];
  for (let i = 0; i < model.steps; i++) {
    const active = model.lanes.filter((lane) => lane.cells[i]).map((lane) => lane.sound);
    if (active.length === 0) cols.push('~');
    else if (active.length === 1) cols.push(active[0]);
    else cols.push(`[${active.join(',')}]`);
  }
  return cols.join(' ');
}

/**
 * Notes must tile: group notes by start; each group shares one duration and the
 * next group starts exactly at `start + duration` (gaps fill with rests).
 * Returns null when the layout can't be expressed in the flat subset.
 */
export function serializePianoRoll(model: PianoRollModel): string | null {
  const groups = new Map<number, { pitches: string[]; duration: number }>();
  for (const note of [...model.notes].sort((a, b) => a.start - b.start)) {
    if (note.start < 0 || note.duration < 1 || note.start + note.duration > model.steps) return null;
    const group = groups.get(note.start);
    if (!group) {
      groups.set(note.start, { pitches: [note.pitch], duration: note.duration });
    } else {
      if (group.duration !== note.duration) return null; // chord notes must share duration
      group.pitches.push(note.pitch);
    }
  }

  const cols: string[] = [];
  let col = 0;
  const starts = [...groups.keys()].sort((a, b) => a - b);
  for (const start of starts) {
    const group = groups.get(start)!;
    if (start < col) return null; // overlapping groups can't be expressed
    while (col < start) {
      cols.push('~');
      col++;
    }
    const body = group.pitches.length === 1 ? group.pitches[0] : `[${group.pitches.join(',')}]`;
    cols.push(group.duration === 1 ? body : `${body}@${group.duration}`);
    col += group.duration;
  }
  while (col < model.steps) {
    cols.push('~');
    col++;
  }
  return cols.join(' ');
}
