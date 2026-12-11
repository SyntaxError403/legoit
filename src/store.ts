import { create } from 'zustand';
import type { AssembledBuild, BuildSchema } from './types';
import { assemble } from './lib/assemble';

export type LogLine = { t: number; kind: 'info' | 'claude' | 'build' | 'error' | 'ok'; text: string };

interface State {
  prompt: string;
  status: 'idle' | 'generating' | 'building' | 'done' | 'error';
  build: AssembledBuild | null;
  buildKey: number;          // bumps every new build (reset animations)
  visibleCount: number;      // bricks shown
  playing: boolean;
  speed: number;             // multiplier
  followCam: boolean;
  log: LogLine[];
  streamChars: number;
  conceptImage: string | null;
  backdropImage: string | null;
  walkMode: boolean;
  setPrompt: (p: string) => void;
  log_: (kind: LogLine['kind'], text: string) => void;
  loadSchema: (s: BuildSchema) => void;
  setVisible: (n: number) => void;
  set: (p: Partial<State>) => void;
}

export const useStore = create<State>((set, get) => ({
  prompt: 'Mars colonization with a spaceship',
  status: 'idle',
  build: null,
  buildKey: 0,
  visibleCount: 0,
  playing: true,
  speed: 1,
  followCam: true,
  log: [],
  streamChars: 0,
  conceptImage: null,
  backdropImage: null,
  walkMode: false,
  setPrompt: (prompt) => set({ prompt }),
  log_: (kind, text) => set({ log: [...get().log.slice(-300), { t: Date.now(), kind, text }] }),
  loadSchema: (schema) => {
    const build = assemble(schema);
    set({ build, buildKey: get().buildKey + 1, visibleCount: 0, status: 'building', playing: true });
    get().log_('ok', `Assembled ${build.bricks.length.toLocaleString()} bricks across ${build.sections.length} sections`);
  },
  setVisible: (n) => set({ visibleCount: n }),
  set: (p) => set(p),
}));
