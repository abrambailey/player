'use client';

import { useEffect, useState } from 'react';
import { getEngine } from '@/lib/strudel/engine';
import { usePlayerStore } from '@/lib/state/store';

/**
 * Current playhead column (0-based) while playing, or null when stopped.
 *
 * Assumes the pattern spans exactly one cycle — true for the editable
 * mini-notation subset; chains with `.fast()`/`.slow()` will drift, which is
 * fine for a visual hint. Polls per animation frame but only re-renders the
 * caller when the column actually changes.
 */
export function usePlayhead(steps: number): number | null {
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const [col, setCol] = useState<number | null>(null);

  useEffect(() => {
    if (!isPlaying || steps <= 0) {
      setCol(null);
      return;
    }
    let raf = requestAnimationFrame(function tick() {
      const engine = getEngine();
      setCol(engine ? Math.min(steps - 1, Math.floor(engine.cyclePhase() * steps)) : null);
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, steps]);

  return col;
}
