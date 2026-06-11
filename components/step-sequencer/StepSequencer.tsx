'use client';

import { useMemo, useState } from 'react';
import { isChunkFresh, type ChunkInfo } from '@/lib/chunks/detect';
import { DRUM_SOUNDS } from '@/lib/chunks/classify';
import { parseStepGrid } from '@/lib/notation/parse';
import { serializeStepGrid } from '@/lib/notation/serialize';
import { resizeGrid, type ResizeMode } from '@/lib/notation/resize';
import type { StepGridModel } from '@/lib/notation/model';
import { replaceRange } from '@/lib/codemirror/writeback';
import { getEngine } from '@/lib/strudel/engine';
import ResizeModeToggle from '@/components/editor/ResizeModeToggle';
import { usePlayhead } from '@/components/editor/usePlayhead';
import { DRUM_LABELS } from '@/lib/strudel/sounds';

const LANE_ORDER = ['bd', 'sd', 'cp', 'rim', 'lt', 'mt', 'ht', 'hh', 'oh', 'cr', 'rd', 'sh', 'cb', 'tb', 'perc'];

function laneRank(sound: string): number {
  const base = sound.split(':')[0];
  const idx = LANE_ORDER.indexOf(base);
  return idx === -1 ? LANE_ORDER.length : idx;
}

export default function StepSequencer({ chunk }: { chunk: ChunkInfo }) {
  const [ghostLanes, setGhostLanes] = useState<string[]>([]);
  const [resizeMode, setResizeMode] = useState<ResizeMode>('spread');

  const parsed = useMemo(() => (chunk.miniString !== null ? parseStepGrid(chunk.miniString) : null), [chunk.miniString]);
  const playhead = usePlayhead(parsed?.ok ? parsed.model.steps || 8 : 0);

  if (!parsed || chunk.miniRange === null) {
    return <Unsupported reason="no pattern string found in this statement" />;
  }
  if (!parsed.ok) {
    return <Unsupported reason={parsed.reason} />;
  }

  const model = parsed.model;
  const steps = model.steps === 0 ? 8 : model.steps;
  const laneSounds = [...new Set([...model.lanes.map((l) => l.sound), ...ghostLanes])].sort(
    (a, b) => laneRank(a) - laneRank(b),
  );

  const lanes = laneSounds.map((sound) => {
    const existing = model.lanes.find((l) => l.sound === sound);
    return { sound, cells: existing ? padCells(existing.cells, steps) : new Array(steps).fill(false) };
  });

  const write = (next: StepGridModel) => {
    const engine = getEngine();
    if (!engine || chunk.miniRange === null) return;
    // never write against ranges from an outdated doc
    if (!isChunkFresh(engine.view.state.doc.toString(), chunk)) return;
    replaceRange(engine.view, chunk.miniRange, serializeStepGrid(next), 'chunk.grid');
  };

  const toggleCell = (sound: string, step: number) => {
    const next: StepGridModel = {
      steps,
      lanes: lanes.map((l) => ({
        sound: l.sound,
        cells: l.sound === sound ? l.cells.map((c, i) => (i === step ? !c : c)) : [...l.cells],
      })),
    };
    write(next);
  };

  const resize = (nextSteps: number) => {
    write(resizeGrid({ steps, lanes }, nextSteps, resizeMode));
  };

  const clearLane = (sound: string) => {
    write({
      steps,
      lanes: lanes.filter((l) => l.sound !== sound).map((l) => ({ sound: l.sound, cells: [...l.cells] })),
    });
    setGhostLanes((g) => g.filter((s) => s !== sound));
  };

  const addableSounds = [...DRUM_SOUNDS].filter((s) => !laneSounds.includes(s)).sort((a, b) => laneRank(a) - laneRank(b));

  return (
    <div className="flex flex-col gap-3">
      {/* steps control */}
      <div className="flex items-center gap-2">
        <span className="silkscreen">steps</span>
        {[4, 8, 16, 32].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => resize(n)}
            className={`h-6 rounded-sm border px-2 text-xs ${
              steps === n
                ? 'border-acid-dim text-acid'
                : 'border-line bg-surface-2 text-text-dim hover:border-line-bright hover:text-text'
            }`}
          >
            {n}
          </button>
        ))}
        <ResizeModeToggle mode={resizeMode} onChange={setResizeMode} />
      </div>

      {/* grid */}
      <div className="flex flex-col gap-1.5">
        {lanes.map((lane) => (
          <div key={lane.sound} className="group/lane flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => clearLane(lane.sound)}
              title={`${DRUM_LABELS[lane.sound.split(':')[0]] ?? lane.sound} — click to clear lane`}
              className="w-10 shrink-0 truncate text-left text-xs text-text-dim hover:text-ember"
            >
              {lane.sound}
            </button>
            <div className="flex flex-1 gap-[3px]">
              {lane.cells.map((on, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCell(lane.sound, i)}
                  className={`h-7 min-w-0 flex-1 rounded-[2px] border transition-all ${
                    on
                      ? `border-acid bg-acid/80 shadow-[0_0_6px_var(--glow)] ${i === playhead ? 'brightness-150' : ''}`
                      : i === playhead
                        ? 'border-acid-dim bg-acid/15'
                        : `border-line bg-surface-2 hover:border-line-bright ${i % 4 === 0 ? 'border-l-line-bright' : ''}`
                  }`}
                />
              ))}
            </div>
          </div>
        ))}
        {lanes.length === 0 && <p className="text-xs text-text-faint">add an instrument to start placing hits</p>}
      </div>

      <select
        value=""
        onChange={(e) => {
          if (e.target.value) setGhostLanes((g) => [...g, e.target.value]);
        }}
        className="h-8 w-full rounded-sm border border-line bg-surface-2 px-2 text-xs text-text-dim outline-none hover:border-line-bright hover:text-text"
        aria-label="Add instrument lane"
      >
        <option value="">+ instrument</option>
        {addableSounds.map((s) => (
          <option key={s} value={s}>
            {DRUM_LABELS[s] ?? s}
          </option>
        ))}
      </select>
    </div>
  );
}

function padCells(cells: boolean[], steps: number): boolean[] {
  if (cells.length === steps) return [...cells];
  if (cells.length > steps) return cells.slice(0, steps);
  return [...cells, ...new Array(steps - cells.length).fill(false)];
}

function Unsupported({ reason }: { reason: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-text-dim">too complex for the grid — edit as code</p>
      <p className="text-xs text-text-faint">{reason}</p>
    </div>
  );
}
