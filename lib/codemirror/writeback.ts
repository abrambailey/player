/**
 * All UI-originated code edits flow through here as single tagged
 * transactions, so the editor's update listener can tell panel edits
 * (re-evaluate audio, keep panel state) apart from typed edits
 * (re-parse panel model).
 */
import { Annotation } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export type WriteSource = 'chunk.grid' | 'chunk.roll' | 'chunk.knob' | 'chunk.transform';

export const writeSource = Annotation.define<WriteSource>();

/** Replace a doc range; returns the range of the inserted text. */
export function replaceRange(
  view: EditorView,
  range: [number, number],
  text: string,
  source: WriteSource,
): [number, number] {
  view.dispatch({
    changes: { from: range[0], to: range[1], insert: text },
    annotations: writeSource.of(source),
  });
  return [range[0], range[0] + text.length];
}

export function insertAt(view: EditorView, pos: number, text: string, source: WriteSource): void {
  view.dispatch({
    changes: { from: pos, insert: text },
    annotations: writeSource.of(source),
  });
}

export function deleteRange(view: EditorView, range: [number, number], source: WriteSource): void {
  view.dispatch({
    changes: { from: range[0], to: range[1] },
    annotations: writeSource.of(source),
  });
}
