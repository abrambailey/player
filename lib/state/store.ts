import { create } from 'zustand';
import type { ChunkInfo } from '@/lib/chunks/detect';

export type PanelKind = 'chunk' | 'sounds' | null;

export interface PlayerState {
  /** scheduler is running */
  isPlaying: boolean;
  /** samples + eval scope loaded */
  ready: boolean;
  /** last eval/scheduler error, if any */
  error: string | null;
  /** beats per minute, assuming 4 beats per cycle (cps = bpm / 240) */
  bpm: number;
  /** doc range currently being auditioned (solo), or null */
  audition: [number, number] | null;
  /** pattern statement under the cursor */
  currentChunk: ChunkInfo | null;
  /** the document has a JS syntax error — chunk tools are paused */
  docBroken: boolean;
  /** which side panel is open */
  panel: PanelKind;

  setPlaying: (isPlaying: boolean) => void;
  setReady: (ready: boolean) => void;
  setError: (error: string | null) => void;
  setBpm: (bpm: number) => void;
  setAudition: (audition: [number, number] | null) => void;
  setCurrentChunk: (chunk: ChunkInfo | null) => void;
  setDocBroken: (docBroken: boolean) => void;
  setPanel: (panel: PanelKind) => void;
}

export const usePlayerStore = create<PlayerState>()((set) => ({
  isPlaying: false,
  ready: false,
  error: null,
  bpm: 120,
  audition: null,
  currentChunk: null,
  docBroken: false,
  panel: 'chunk',

  setPlaying: (isPlaying) => set({ isPlaying }),
  setReady: (ready) => set({ ready }),
  setError: (error) => set({ error }),
  setBpm: (bpm) => set({ bpm }),
  setAudition: (audition) => set({ audition }),
  setCurrentChunk: (currentChunk) => set({ currentChunk }),
  setDocBroken: (docBroken) => set({ docBroken }),
  setPanel: (panel) => set({ panel }),
}));
