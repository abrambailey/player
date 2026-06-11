/**
 * Facade over StrudelMirror (editor + repl + scheduler). Browser-only.
 * Everything else in the app — transport, audition, write-back — talks to this.
 */
import { StrudelMirror, updateMiniLocations } from '@strudel/codemirror';
import { getAudioContext, initAudioOnFirstClick, webaudioOutput } from '@strudel/webaudio';
import { transpiler } from '@strudel/transpiler';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { StateEffect } from '@codemirror/state';
import type { ReplState } from '@strudel/core';
import { prebake } from './prebake';
import { makeFilteredOutput, setOutputErrorHandler } from './audition';

const BEATS_PER_CYCLE = 4;

export interface EngineOptions {
  root: HTMLElement;
  initialCode: string;
  onDocChange?: (doc: string, update: ViewUpdate) => void;
  onToggle?: (started: boolean) => void;
  onError?: (message: string | null) => void;
  onReady?: () => void;
}

export class StrudelEngine {
  readonly mirror: StrudelMirror;
  private opts: EngineOptions;

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.mirror = new StrudelMirror({
      root: opts.root,
      initialCode: opts.initialCode,
      prebake: () => prebake().then(() => opts.onReady?.()),
      drawTime: [0, 0],
      solo: false, // we may run preview repls later; don't let them kill each other
      defaultOutput: makeFilteredOutput(webaudioOutput),
      getTime: () => getAudioContext().currentTime,
      transpiler,
      // route everything through analyser 1 for the master scope, without touching user code
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editPattern: (pat: any) => pat.analyze?.(1) ?? pat,
      onToggle: (started: boolean) => opts.onToggle?.(started),
      onUpdateState: (state: ReplState) => {
        const err = state.evalError || state.schedulerError;
        opts.onError?.(err ? String(err) : null);
      },
    });

    setOutputErrorHandler((message) => opts.onError?.(message));

    // Observe all document changes (typing, write-back, undo) in one place.
    this.mirror.editor.dispatch({
      effects: StateEffect.appendConfig.of(
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            this.opts.onDocChange?.(update.state.doc.toString(), update);
          }
        }),
      ),
    });

    initAudioOnFirstClick();
  }

  get view(): EditorView {
    return this.mirror.editor;
  }

  get code(): string {
    return this.mirror.editor.state.doc.toString();
  }

  async play() {
    await getAudioContext().resume();
    try {
      await this.mirror.evaluate();
    } catch (err) {
      // eval errors also arrive via onUpdateState; swallowing here keeps the
      // rejection from surfacing as an unhandled error overlay in dev
      this.opts.onError?.(err instanceof Error ? err.message : String(err));
    }
  }

  /** Re-evaluate current code without toggling playback off. */
  async evaluate() {
    try {
      await this.mirror.evaluate(this.started);
    } catch (err) {
      this.opts.onError?.(err instanceof Error ? err.message : String(err));
    }
  }

  stop() {
    this.mirror.stop();
  }

  /**
   * Drop the active-event highlight marks. Marks are positioned at eval time
   * and remapped through edits, so rewriting a whole pattern string leaves
   * them in garbage spots until the next eval — clear them instead.
   */
  clearHighlights() {
    updateMiniLocations(this.mirror.editor, []);
  }

  private evalTimer: ReturnType<typeof setTimeout> | null = null;

  /** Debounced re-evaluation for live edits (typing, knob drags, grid toggles). */
  scheduleEvaluate(delay = 200) {
    if (this.evalTimer) clearTimeout(this.evalTimer);
    this.evalTimer = setTimeout(() => {
      this.evalTimer = null;
      if (this.started) void this.evaluate();
    }, delay);
  }

  /** Cancel a pending scheduled re-evaluation (e.g. the doc stopped parsing). */
  cancelEvaluate() {
    if (this.evalTimer) {
      clearTimeout(this.evalTimer);
      this.evalTimer = null;
    }
  }

  private throttleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastThrottledEval = 0;

  /**
   * Throttled re-evaluation for continuous gestures (knob drags): unlike a
   * debounce, it keeps firing every `interval` ms DURING the gesture, so the
   * sweep is audible while dragging — the trailing call picks up the final value.
   */
  throttleEvaluate(interval = 180) {
    if (this.throttleTimer) return;
    const wait = Math.max(0, this.lastThrottledEval + interval - Date.now());
    this.throttleTimer = setTimeout(() => {
      this.throttleTimer = null;
      this.lastThrottledEval = Date.now();
      if (this.started) void this.evaluate();
    }, wait);
  }

  /** Position within the current cycle, 0 ≤ phase < 1; 0 when stopped. */
  cyclePhase(): number {
    const now = this.mirror.repl.scheduler.now();
    return now - Math.floor(now);
  }

  async toggle() {
    if (this.started) {
      this.stop();
    } else {
      await this.play();
    }
  }

  get started(): boolean {
    return this.mirror.repl.scheduler.started;
  }

  /** bpm assuming 4 beats per cycle; survives re-evaluation unless code calls setcpm/setcps */
  setBpm(bpm: number) {
    this.mirror.repl.scheduler.setCps(bpm / 60 / BEATS_PER_CYCLE);
  }

  getBpm(): number {
    return this.mirror.repl.scheduler.cps * 60 * BEATS_PER_CYCLE;
  }

  setCode(code: string) {
    this.mirror.setCode(code);
  }

  destroy() {
    setOutputErrorHandler(null);
    this.mirror.stop();
    this.mirror.clear();
    this.opts.root.replaceChildren();
  }
}

let current: StrudelEngine | null = null;

export function createEngine(opts: EngineOptions): StrudelEngine {
  current?.destroy();
  current = new StrudelEngine(opts);
  return current;
}

export function getEngine(): StrudelEngine | null {
  return current;
}

export function releaseEngine(engine: StrudelEngine) {
  engine.destroy();
  if (current === engine) current = null;
}
