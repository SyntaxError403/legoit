import { create } from 'zustand';
import type { AssembledBuild, Brick, BuildSchema } from './types';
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
  editMode: boolean;         // next prompt edits current build instead of starting fresh
  setPrompt: (p: string) => void;
  log_: (kind: LogLine['kind'], text: string) => void;
  loadSchema: (s: BuildSchema, opts?: { preserve?: boolean }) => void;
  setVisible: (n: number) => void;
  set: (p: Partial<State>) => void;
}

const sig = (b: Brick) => `${b.x},${b.y},${b.z},${b.w},${b.d},${b.h},${b.kind},${b.color},${b.rot ?? 0}`;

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
  editMode: false,
  setPrompt: (prompt) => set({ prompt }),
  log_: (kind, text) => set({ log: [...get().log.slice(-300), { t: Date.now(), kind, text }] }),
  loadSchema: (schema, opts) => {
    const fresh = assemble(schema);
    const prev = get().build;
    if (opts?.preserve && prev) {
      // bricks identical to the previous build stay put; only new/changed ones animate in
      const old = new Set(prev.bricks.map(sig));
      const kept: Brick[] = [];
      const added: Brick[] = [];
      for (const b of fresh.bricks) (old.has(sig(b)) ? kept : added).push(b);
      const bricks = [...kept, ...added].map((b, i) => ({ ...b, id: i, step: i }));
      const sections: AssembledBuild['sections'] = [];
      for (let i = kept.length; i < bricks.length; i++) {
        const last = sections[sections.length - 1];
        if (last && last.name === bricks[i].structure && last.end === i) last.end = i + 1;
        else sections.push({ name: bricks[i].structure, start: i, end: i + 1 });
      }
      set({
        build: { schema: fresh.schema, bricks, sections },
        buildKey: get().buildKey + 1,
        visibleCount: kept.length,
        status: 'building',
        playing: true,
      });
      const removed = prev.bricks.length - kept.length;
      get().log_('ok', `Edit applied: kept ${kept.length.toLocaleString()}, adding ${added.length.toLocaleString()}, removed ${removed.toLocaleString()} bricks`);
      return;
    }
    set({ build: fresh, buildKey: get().buildKey + 1, visibleCount: 0, status: 'building', playing: true });
    get().log_('ok', `Assembled ${fresh.bricks.length.toLocaleString()} bricks across ${fresh.sections.length} sections`);
  },
  setVisible: (n) => set({ visibleCount: n }),
  set: (p) => set(p),
}));
