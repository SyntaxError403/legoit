import type { AssembledBuild, Baseplate, Brick, BrickKind, BuildSchema, HatType, Minifig, SkyType, Structure, StructureType } from '../types';
import { PALETTE } from '../types';
import { generateStructure, makeRng } from './generators';

const TYPES: StructureType[] = ['box_building', 'dome', 'tower', 'rocket', 'spaceship', 'tree', 'wall', 'rover', 'antenna', 'landing_pad', 'pyramid', 'bridge', 'crystal', 'custom'];
const SKIES: SkyType[] = ['space', 'day', 'sunset', 'night', 'mars', 'underwater', 'snow'];
const HATS: HatType[] = ['none', 'helmet', 'space_helmet', 'cap', 'hair', 'hard_hat', 'crown'];
const KINDS: BrickKind[] = ['brick', 'plate', 'tile', 'slope', 'round', 'glass', 'cone'];
const PAL = PALETTE as Record<string, string>;
const MAX_BRICKS = 25000;

function color(c: unknown, fallback: string): string {
  if (typeof c !== 'string') return fallback;
  const t = c.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) return ('#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3]).toLowerCase();
  const key = Object.keys(PAL).find((k) => k.toLowerCase() === t.replace(/[\s_-]/g, '').toLowerCase());
  return key ? PAL[key] : fallback;
}
function num(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}
const int = (v: unknown, f: number) => Math.round(num(v, f));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function rot4(v: unknown): 0 | 90 | 180 | 270 {
  const r = ((Math.round(num(v, 0) / 90) * 90) % 360 + 360) % 360;
  return r as 0 | 90 | 180 | 270;
}

export function sanitizeSchema(input: unknown): BuildSchema {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const env = (raw.environment && typeof raw.environment === 'object' ? raw.environment : {}) as Record<string, unknown>;
  const sky = SKIES.includes(env.sky as SkyType) ? (env.sky as SkyType) : 'day';
  const groundColor = color(env.groundColor, sky === 'mars' ? PALETTE.marsRed : sky === 'snow' ? PALETTE.white : PALETTE.green);
  const environment: BuildSchema['environment'] = { sky, groundColor };
  if (typeof env.ambient === 'string') environment.ambient = color(env.ambient, '#ffffff');
  if (typeof env.fog === 'string') environment.fog = color(env.fog, '#ffffff');

  let baseplates: Baseplate[] = (Array.isArray(raw.baseplates) ? raw.baseplates : [])
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
    .map((b) => ({
      x: clamp(int(b.x, -16), -128, 128), z: clamp(int(b.z, -16), -128, 128),
      w: clamp(int(b.w, 32), 1, 128), d: clamp(int(b.d, 32), 1, 128),
      color: color(b.color, groundColor),
    }))
    .slice(0, 64);
  if (!baseplates.length) baseplates = [{ x: -24, z: -24, w: 48, d: 48, color: groundColor }];
  const minX = Math.min(...baseplates.map((b) => b.x)), maxX = Math.max(...baseplates.map((b) => b.x + b.w));
  const minZ = Math.min(...baseplates.map((b) => b.z)), maxZ = Math.max(...baseplates.map((b) => b.z + b.d));

  const structures: Structure[] = (Array.isArray(raw.structures) ? raw.structures : [])
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .slice(0, 40)
    .map((s, i) => {
      const type = TYPES.includes(s.type as StructureType) ? (s.type as StructureType) : 'box_building';
      const w = clamp(int(s.w, 8), 1, Math.min(48, maxX - minX));
      const d = clamp(int(s.d, 8), 1, Math.min(48, maxZ - minZ));
      const cols = (s.colors && typeof s.colors === 'object' ? s.colors : {}) as Record<string, unknown>;
      const st: Structure = {
        name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 60) : `${type} ${i + 1}`,
        type,
        x: clamp(int(s.x, 0), minX, maxX - w),
        z: clamp(int(s.z, 0), minZ, maxZ - d),
        w, d,
        height: clamp(int(s.height, 4), 1, 30),
        colors: {
          primary: color(cols.primary, PALETTE.lightGray),
          secondary: color(cols.secondary, PALETTE.darkGray),
          accent: color(cols.accent, PALETTE.orange),
          window: color(cols.window, PALETTE.trans),
        },
        rotation: rot4(s.rotation),
      };
      if (Array.isArray(s.bricks)) {
        st.bricks = s.bricks
          .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
          .slice(0, 2000)
          .map((b) => {
            const o: Omit<Brick, 'id' | 'step' | 'structure'> = {
              x: clamp(int(b.x, 0), -64, 64), y: clamp(int(b.y, 0), 0, 120), z: clamp(int(b.z, 0), -64, 64),
              w: clamp(int(b.w, 1), 1, 16), d: clamp(int(b.d, 1), 1, 16), h: clamp(int(b.h, 3), 1, 12),
              color: color(b.color, st.colors.primary),
              kind: KINDS.includes(b.kind as BrickKind) ? (b.kind as BrickKind) : 'brick',
            };
            if (b.rot !== undefined) o.rot = rot4(b.rot);
            return o;
          });
      }
      return st;
    });

  const minifigs: Minifig[] = (Array.isArray(raw.minifigs) ? raw.minifigs : [])
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .slice(0, 40)
    .map((m, i) => {
      const mf: Minifig = {
        name: typeof m.name === 'string' ? m.name.slice(0, 40) : `Minifig ${i + 1}`,
        x: clamp(int(m.x, 0), minX, maxX - 1),
        z: clamp(int(m.z, 0), minZ, maxZ - 1),
        rotation: num(m.rotation, 0),
        torso: color(m.torso, PALETTE.red),
        legs: color(m.legs, PALETTE.blue),
        head: color(m.head, PALETTE.yellow),
        hat: HATS.includes(m.hat as HatType) ? (m.hat as HatType) : 'none',
      };
      if (m.hatColor !== undefined) mf.hatColor = color(m.hatColor, PALETTE.white);
      if (m.y !== undefined && Number.isFinite(num(m.y, NaN))) mf.y = int(m.y, 1);
      const acc = ['none', 'tool', 'flag', 'blaster', 'antenna', 'jetpack'];
      if (acc.includes(m.accessory as string)) mf.accessory = m.accessory as Minifig['accessory'];
      if (['stand', 'wave', 'walk'].includes(m.pose as string)) mf.pose = m.pose as Minifig['pose'];
      return mf;
    });

  return {
    title: typeof raw.title === 'string' ? raw.title : 'Untitled build',
    description: typeof raw.description === 'string' ? raw.description : '',
    environment, baseplates, structures, minifigs,
  };
}

type Partial0 = Omit<Brick, 'id' | 'step'>;

export function assemble(input: BuildSchema): AssembledBuild {
  const schema = sanitizeSchema(input);
  const all: Partial0[] = [];
  const sections: AssembledBuild['sections'] = [];
  const hmap = new Map<string, number>();
  const key = (x: number, z: number) => `${x},${z}`;
  const top = (x: number, z: number) => hmap.get(key(x, z)) ?? 0;
  const mark = (b: Partial0) => {
    for (let i = 0; i < b.w; i++) for (let j = 0; j < b.d; j++) {
      const k = key(b.x + i, b.z + j);
      if ((hmap.get(k) ?? 0) < b.y + b.h) hmap.set(k, b.y + b.h);
    }
  };

  // ---- baseplates, split into 16x16 tiles, landing from the center outward
  const tiles: Partial0[] = [];
  for (const bp of schema.baseplates) {
    for (let x = bp.x; x < bp.x + bp.w; x += 16)
      for (let z = bp.z; z < bp.z + bp.d; z += 16)
        tiles.push({ x, y: 0, z, w: Math.min(16, bp.x + bp.w - x), d: Math.min(16, bp.z + bp.d - z), h: 1, color: bp.color, kind: 'plate', structure: 'Baseplate' });
  }
  tiles.sort((a, b) => Math.hypot(a.x + a.w / 2, a.z + a.d / 2) - Math.hypot(b.x + b.w / 2, b.z + b.d / 2));
  sections.push({ name: 'Baseplate', start: 0, end: tiles.length });
  for (const t of tiles) { all.push(t); mark(t); }

  // ---- scale footprints up ~1.25x where there is free room (never creating new overlaps)
  const rectOf = (s: Structure) => {
    const front = s.type === 'dome' ? 4 : 1;
    return { x0: s.x - 1 - front, z0: s.z - 1 - front, x1: s.x + s.w + 1 + front, z1: s.z + s.d + 1 + front };
  };
  const hit = (a: ReturnType<typeof rectOf>, b: ReturnType<typeof rectOf>) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  const bx0 = Math.min(...schema.baseplates.map((b) => b.x)), bx1 = Math.max(...schema.baseplates.map((b) => b.x + b.w));
  const bz0 = Math.min(...schema.baseplates.map((b) => b.z)), bz1 = Math.max(...schema.baseplates.map((b) => b.z + b.d));
  const orig = schema.structures.map((s) => ({ ...s }));
  for (let i = 0; i < schema.structures.length; i++) {
    const s = schema.structures[i];
    if (s.type === 'custom' || s.type === 'wall') continue;
    for (const f of Math.max(s.w, s.d) < 8 ? [2, 1.6, 1.25, 1.15] : [1.25, 1.15]) {
      const w = Math.round(s.w * f), d = Math.round(s.d * f);
      if (w === s.w && d === s.d) continue;
      const cand: Structure = { ...s, w, d, x: s.x - Math.floor((w - s.w) / 2), z: s.z - Math.floor((d - s.d) / 2) };
      if (cand.x < bx0 || cand.z < bz0 || cand.x + w > bx1 || cand.z + d > bz1) continue;
      const ok = schema.structures.every((o, j) => j === i || !hit(rectOf(cand), rectOf(o)) || hit(rectOf(orig[i]), rectOf(orig[j])));
      if (ok) { schema.structures[i] = cand; break; }
    }
  }

  // ---- structures
  for (const s of schema.structures) {
    if (all.length >= MAX_BRICKS) break;
    let gen = generateStructure(s, 0);
    if (!gen.length) continue;
    // sit on whatever is below the structure's bottom layer
    const minY = Math.min(...gen.map((b) => b.y));
    let baseY = 0;
    for (const b of gen) {
      if (b.y !== minY) continue;
      for (let i = 0; i < b.w; i++) for (let j = 0; j < b.d; j++) baseY = Math.max(baseY, top(b.x + i, b.z + j));
    }
    if (baseY === 0) baseY = 1;
    gen = gen.map((b) => ({ ...b, y: b.y - minY + baseY }));
    if (all.length + gen.length > MAX_BRICKS) gen = gen.slice(0, MAX_BRICKS - all.length);
    sections.push({ name: s.name, start: all.length, end: all.length + gen.length });
    for (const b of gen) { all.push(b); mark(b); }
  }

  // ---- decoration scatter in empty baseplate areas
  const deco = decorations(schema, (x, z) => top(x, z));
  if (deco.length) {
    sections.push({ name: 'Details', start: all.length, end: all.length + deco.length });
    for (const b of deco) { all.push(b); mark(b); }
  }

  const bricks: Brick[] = all.map((b, i) => ({ ...b, id: i, step: i }));
  return { schema, bricks, sections };
}

function decorations(schema: BuildSchema, top: (x: number, z: number) => number): Partial0[] {
  const sky = schema.environment.sky;
  const rng = makeRng(1234 + schema.structures.length * 7);
  const out: Partial0[] = [];
  const used = new Set<string>();
  const figs = schema.minifigs.map((m) => [m.x, m.z]);
  const isFree = (x: number, z: number, w: number, d: number) => {
    for (let i = -1; i <= w; i++) for (let j = -1; j <= d; j++) {
      if (top(x + i, z + j) !== 1 || used.has(`${x + i},${z + j}`)) return false;
    }
    return !figs.some(([fx, fz]) => Math.abs(fx - x) <= 2 && Math.abs(fz - z) <= 2);
  };
  const put = (b: Omit<Partial0, 'structure'>) => {
    out.push({ ...b, structure: 'Details' });
    for (let i = 0; i < b.w; i++) for (let j = 0; j < b.d; j++) used.add(`${b.x + i},${b.z + j}`);
  };
  // tan-tile paths from a hub (first structure) to every other structure, with lamp posts
  const pathCol = sky === 'mars' ? PALETTE.tan : sky === 'snow' ? PALETTE.lightGray : sky === 'day' ? PALETTE.darkTan : PALETTE.darkGray;
  const lamps: Array<[number, number]> = [];
  const centers = schema.structures.map((s) => [Math.floor(s.x + s.w / 2), Math.floor(s.z + s.d / 2)] as [number, number]);
  const hub = centers[0] ?? [0, 0];
  const pathCells = new Set<string>();
  const addPath = (x: number, z: number) => { for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (top(x + dx, z + dz) === 1) pathCells.add(`${x + dx},${z + dz}`); };
  centers.slice(1).forEach(([cx, cz], i) => {
    const [hx, hz] = i % 2 ? hub : [0, 0];
    let x = cx, z = cz, n = 0;
    while (x !== hx || z !== hz) {
      if (x !== hx) x += Math.sign(hx - x); else z += Math.sign(hz - z);
      addPath(x, z);
      if (++n % 7 === 0) lamps.push([x + 2, z + 2]);
    }
  });
  const pc = [...pathCells].map((k) => k.split(',').map(Number) as [number, number]).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  for (const [x, z] of pc) {
    if (used.has(`${x},${z}`)) continue;
    const two = pathCells.has(`${x + 1},${z}`) && !used.has(`${x + 1},${z}`);
    put({ x, y: 1, z, w: two ? 2 : 1, d: 1, h: 1, color: pathCol, kind: 'tile' });
  }
  for (const [x, z] of lamps) {
    if (top(x, z) !== 1 || used.has(`${x},${z}`) || figs.some(([fx, fz]) => Math.abs(fx - x) <= 1 && Math.abs(fz - z) <= 1)) continue;
    put({ x, y: 1, z, w: 1, d: 1, h: 1, color: PALETTE.darkGray, kind: 'round' });
    out.push({ x, y: 2, z, w: 1, d: 1, h: 3, color: PALETTE.black, kind: 'round', structure: 'Details' });
    out.push({ x, y: 5, z, w: 1, d: 1, h: 3, color: PALETTE.black, kind: 'round', structure: 'Details' });
    out.push({ x, y: 8, z, w: 1, d: 1, h: 2, color: PALETTE.yellow, kind: 'glass', structure: 'Details' });
    out.push({ x, y: 10, z, w: 1, d: 1, h: 1, color: PALETTE.darkGray, kind: 'tile', structure: 'Details' });
  }
  const area = schema.baseplates.reduce((a, b) => a + b.w * b.d, 0);
  const n = Math.min(200, Math.round(area / 22));
  const rockCols = sky === 'mars' ? [PALETTE.darkOrange, PALETTE.reddishBrown, PALETTE.darkTan]
    : sky === 'snow' ? [PALETTE.white, PALETTE.lightGray] : [PALETTE.darkGray, PALETTE.lightGray];
  const plantCols = [PALETTE.green, PALETTE.lime];
  const green = sky === 'day' || sky === 'sunset' || sky === 'night';
  for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
    const bp = schema.baseplates[Math.floor(rng() * schema.baseplates.length)];
    const x = bp.x + 1 + Math.floor(rng() * Math.max(1, bp.w - 4));
    const z = bp.z + 1 + Math.floor(rng() * Math.max(1, bp.d - 4));
    const kind = rng();
    if (!green && kind < 0.25 && sky !== 'underwater') {
      // crater: ring of tiles around a dark center
      if (!isFree(x, z, 4, 4)) continue;
      const rc = sky === 'mars' ? PALETTE.darkOrange : PALETTE.darkGray;
      put({ x, y: 1, z, w: 4, d: 1, h: 1, color: rc, kind: 'plate' });
      put({ x, y: 1, z: z + 3, w: 4, d: 1, h: 1, color: rc, kind: 'plate' });
      put({ x, y: 1, z: z + 1, w: 1, d: 2, h: 1, color: rc, kind: 'plate' });
      put({ x: x + 3, y: 1, z: z + 1, w: 1, d: 2, h: 1, color: rc, kind: 'plate' });
      put({ x: x + 1, y: 1, z: z + 1, w: 2, d: 2, h: 1, color: PALETTE.reddishBrown, kind: 'tile' });
    } else if (green && kind < 0.5) {
      if (!isFree(x, z, 1, 1)) continue;
      put({ x, y: 1, z, w: 1, d: 1, h: 3, color: plantCols[Math.floor(rng() * 2)], kind: 'round' });
      put({ x, y: 4, z, w: 1, d: 1, h: 1, color: [PALETTE.red, PALETTE.yellow, PALETTE.pink][Math.floor(rng() * 3)], kind: 'round' });
    } else {
      const big = rng() < 0.5;
      const w = big ? 2 : 1, d = big ? 2 : rng() < 0.5 ? 2 : 1;
      if (!isFree(x, z, w, d)) continue;
      const col = rockCols[Math.floor(rng() * rockCols.length)];
      put({ x, y: 1, z, w, d, h: big ? 3 : 2, color: col, kind: big ? 'brick' : 'plate' });
      if (big) put({ x, y: 4, z, w: 2, d: 2, h: 3, color: col, kind: 'slope', rot: 0 });
    }
    i++;
  }
  return out;
}

export function surfaceHeight(bricks: Brick[], x: number, z: number): number {
  const cx = Math.floor(x), cz = Math.floor(z);
  let best = 0;
  for (const b of bricks) {
    if (cx >= b.x && cx < b.x + b.w && cz >= b.z && cz < b.z + b.d) {
      const t = b.y + b.h;
      if (t > best) best = t;
    }
  }
  return best;
}
