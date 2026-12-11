import type { Brick, BrickKind, Structure } from '../types';
import { PALETTE } from '../types';

// Slope `rot` convention used here: direction the slope descends toward.
// 0 = +z, 90 = +x, 180 = -z, 270 = -x (in world space after structure rotation).

export type GenBrick = Omit<Brick, 'id' | 'step'>;
type Rot = 0 | 90 | 180 | 270;

// ---------- deterministic rng ----------
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function makeRng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- builder with occupancy ----------
class Builder {
  out: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; color: string; kind: BrickKind; rot?: Rot }> = [];
  occ = new Set<string>();
  maxArea = 4;
  maxLen = 2;

  free(x: number, y: number, z: number, w: number, d: number, h: number): boolean {
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++)
        for (let k = 0; k < h; k++) if (this.occ.has(`${x + i},${y + k},${z + j}`)) return false;
    return true;
  }

  place(x: number, y: number, z: number, w: number, d: number, h: number, color: string, kind: BrickKind = 'brick', rot?: Rot): boolean {
    if (w <= 0 || d <= 0 || h <= 0) return false;
    if (!this.free(x, y, z, w, d, h)) return false;
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++)
        for (let k = 0; k < h; k++) this.occ.add(`${x + i},${y + k},${z + j}`);
    const b: { x: number; y: number; z: number; w: number; d: number; h: number; color: string; kind: BrickKind; rot?: Rot } = { x, y, z, w, d, h, color, kind };
    if (rot !== undefined) b.rot = rot;
    this.out.push(b);
    return true;
  }

  // Cover a set of cells ("x,z") at height y with the largest bricks that fit. parity alternates seams.
  fillCells(cells: Set<string>, y: number, h: number, color: string | ((x: number, z: number) => string), kind: BrickKind = 'brick', parity = 0) {
    const list = [...cells].map((k) => k.split(',').map(Number) as [number, number]);
    // sweep order: rows then columns, serpentine for a pleasing sweep
    list.sort((a, b) => (a[1] - b[1]) || ((a[1] & 1 ? -1 : 1) * (a[0] - b[0])));
    const sizesA: Array<[number, number]> = [[4, 2], [2, 4], [2, 2], [4, 1], [1, 4], [2, 1], [1, 2], [1, 1]];
    const sizesB: Array<[number, number]> = [[2, 4], [4, 2], [2, 2], [1, 4], [4, 1], [1, 2], [2, 1], [1, 1]];
    const sizesC: Array<[number, number]> = [[2, 2], [2, 4], [4, 2], [1, 2], [2, 1], [1, 4], [4, 1], [1, 1]];
    const sizes = (parity % 3 === 0 ? sizesA : parity % 3 === 1 ? sizesB : sizesC).filter(([w, d]) => w * d <= this.maxArea);
    const col = typeof color === 'function' ? color : () => color;
    for (const [x, z] of list) {
      if (this.occ.has(`${x},${y},${z}`)) continue;
      for (const [w, d] of sizes) {
        let ok = true;
        for (let i = 0; i < w && ok; i++)
          for (let j = 0; j < d && ok; j++) if (!cells.has(`${x + i},${z + j}`)) ok = false;
        if (!ok) continue;
        if (this.place(x, y, z, w, d, h, col(x, z), kind)) break;
      }
    }
  }

  // Fill a straight line of cells (1 stud thick) with 1xN bricks, running bond via offset.
  fillLine(cells: Array<[number, number]>, axis: 'x' | 'z', y: number, h: number, color: string, kind: BrickKind, offset: number) {
    let i = 0;
    let first = true;
    while (i < cells.length) {
      const [cx, cz] = cells[i];
      if (this.occ.has(`${cx},${y},${cz}`)) { i++; first = true; continue; }
      // run length of contiguous free cells
      let run = 0;
      while (i + run < cells.length) {
        const [ax, az] = cells[i + run];
        if (this.occ.has(`${ax},${y},${az}`)) break;
        if (run > 0) {
          const [px, pz] = cells[i + run - 1];
          if (Math.abs(ax - px) + Math.abs(az - pz) !== 1) break;
        }
        run++;
      }
      let len = Math.min(run, this.maxLen, first && offset % 2 === 1 ? 1 : 4);
      if (run - len === 1 && len > 1) len--; // avoid trailing 1x1 when possible
      const [sx, sz] = cells[i];
      const [ex, ez] = cells[i + len - 1];
      const x0 = Math.min(sx, ex), z0 = Math.min(sz, ez);
      if (axis === 'x') this.place(x0, y, z0, len, 1, h, color, kind);
      else this.place(x0, y, z0, 1, len, h, color, kind);
      i += len;
      first = false;
    }
  }

  // rectangular ring wall, 1 stud thick, with corners alternating per layer
  ring(x0: number, z0: number, x1: number, z1: number, y: number, h: number, color: string, kind: BrickKind, layer: number) {
    const front: Array<[number, number]> = [], back: Array<[number, number]> = [], left: Array<[number, number]> = [], right: Array<[number, number]> = [];
    const own = layer % 2 === 0; // even: front/back own corners
    for (let x = own ? x0 : x0 + 1; x <= (own ? x1 - 1 : x1 - 2); x++) { front.push([x, z0]); back.push([x, z1 - 1]); }
    for (let z = own ? z0 + 1 : z0; z <= (own ? z1 - 2 : z1 - 1); z++) { right.push([x1 - 1, z]); left.push([x0, z]); }
    this.fillLine(front, 'x', y, h, color, kind, layer);
    this.fillLine(right, 'z', y, h, color, kind, layer);
    this.fillLine([...back].reverse(), 'x', y, h, color, kind, layer + 1);
    this.fillLine([...left].reverse(), 'z', y, h, color, kind, layer + 1);
  }
}

// ---------- geometry helpers ----------
function disc(cx: number, cz: number, r: number): Set<string> {
  const s = new Set<string>();
  const R = Math.ceil(r) + 1;
  for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++)
    for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) {
      const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
      if (dx * dx + dz * dz <= r * r) s.add(`${x},${z}`);
    }
  return s;
}
function annulus(cx: number, cz: number, rOut: number, rIn: number): Set<string> {
  const s = disc(cx, cz, rOut);
  if (rIn <= 0) return s;
  for (const k of disc(cx, cz, rIn)) s.delete(k);
  return s;
}
function rect(x0: number, z0: number, w: number, d: number): Set<string> {
  const s = new Set<string>();
  for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) s.add(`${x},${z}`);
  return s;
}

const B = 3; // plates per brick

// ---------- structure generators (local coords, footprint [0,W)x[0,D), y from 0) ----------
interface Ctx { b: Builder; W: number; D: number; H: number; p: string; s2: string; acc: string; win: string; rng: () => number; s: Structure }

// scatter small 1x1 details on free cells of a surface at height y
function greeble(c: Ctx, cells: Set<string>, y: number, density = 0.35) {
  const cols = [PALETTE.lightGray, PALETTE.darkGray, PALETTE.white, c.acc];
  const kinds: BrickKind[] = ['tile', 'round', 'plate', 'tile'];
  for (const k of cells) {
    if (c.rng() > density) continue;
    const [x, z] = k.split(',').map(Number);
    const i = Math.floor(c.rng() * 4);
    c.b.place(x, y, z, 1, 1, kinds[i] === 'round' ? 2 : 1, cols[Math.floor(c.rng() * 4)], kinds[i]);
  }
}

function boxBuilding(c: Ctx) {
  const { b, W, D, H, p, s2, acc, win } = c;
  const doorX = Math.floor(W / 2) - 1;
  for (let L = 0; L < H; L++) {
    const y = L * B;
    // door (2 wide, 2 bricks tall)
    if (L === 0 && W >= 4) b.place(doorX, 0, 0, 2, 1, 6, acc, 'brick');
    if (L === 2 && W >= 4) b.place(doorX - 1, 6, 0, 4, 1, 1, s2, 'plate'), b.place(doorX - 1, 7, 0, 4, 1, 2, p, 'brick');
    const windowRow = L >= 1 && L < H - 1 && L % 3 !== 0;
    if (windowRow) {
      const isWin = (i: number, len: number) => i > 0 && i < len - 1 && (i % 4 === 1 || i % 4 === 2) && len >= 4;
      for (let x = 0; x < W; x++) {
        if (isWin(x, W) && !(L <= 2 && x >= doorX - 1 && x <= doorX + 2)) b.place(x, y, 0, 1, 1, B, win, 'glass');
        if (isWin(x, W)) b.place(x, y, D - 1, 1, 1, B, win, 'glass');
      }
      for (let z = 0; z < D; z++) {
        if (isWin(z, D)) { b.place(0, y, z, 1, 1, B, win, 'glass'); b.place(W - 1, y, z, 1, 1, B, win, 'glass'); }
      }
    }
    const color = L > 0 && L % 3 === 0 ? s2 : p;
    b.ring(0, 0, W, D, y, B, color, 'brick', L);
    if (W >= 5 && D >= 5) {
      b.ring(1, 1, W - 1, D - 1, y, B, L % 2 ? PALETTE.lightGray : s2, 'brick', L + 1);
      // floor plate each storey (every 2 bricks)
      if (L % 2 === 1 && L < H - 1 && W >= 7 && D >= 7) b.fillCells(rect(2, 2, W - 4, D - 4), y + 2, 1, PALETTE.darkGray, 'plate', L);
    }
  }
  const top = H * B;
  // roof plates
  b.fillCells(rect(0, 0, W, D), top, 1, s2, 'plate', 1);
  // parapet trim tiles
  b.ring(0, 0, W, D, top + 1, 1, acc, 'tile', 0);
  // roof details
  if (W >= 6 && D >= 6) {
    b.place(2, top + 1, 2, 2, 2, B, PALETTE.lightGray, 'round');
    b.place(2, top + 4, 2, 2, 2, 1, PALETTE.darkGray, 'round');
    b.place(W - 5, top + 1, D - 5, 3, 2, B, PALETTE.darkGray, 'brick');
    b.place(W - 5, top + 4, D - 5, 3, 2, 1, PALETTE.lightGray, 'tile');
    // solar panels
    if (W >= 10) b.fillCells(rect(Math.floor(W / 2) - 1, 2, 3, D - 6), top + 1, 1, PALETTE.darkBlue, 'tile', 0);
    // antenna mast
    const ax = W - 3, az = 2;
    for (let k = 0; k < 4; k++) b.place(ax, top + 1 + k * B, az, 1, 1, B, k % 2 ? PALETTE.white : PALETTE.lightGray, 'round');
    b.place(ax, top + 13, az, 1, 1, B, PALETTE.red, 'cone');
    // railing posts
    for (let x = 0; x < W; x += 2) { b.place(x, top + 2, 0, 1, 1, B, PALETTE.lightGray, 'round'); b.place(x, top + 2, D - 1, 1, 1, B, PALETTE.lightGray, 'round'); }
    for (let z = 2; z < D - 1; z += 2) { b.place(0, top + 2, z, 1, 1, B, PALETTE.lightGray, 'round'); b.place(W - 1, top + 2, z, 1, 1, B, PALETTE.lightGray, 'round'); }
    // dish
    if (D >= 8) { b.place(2, top + 1, D - 4, 1, 1, B, PALETTE.lightGray, 'round'); b.fillCells(disc(2.5, D - 3.5, 1.6), top + 4, 1, PALETTE.white, 'plate', 0); }
    greeble(c, rect(1, 1, W - 2, D - 2), top + 1, 0.3);
  }
}

function dome(c: Ctx) {
  const { b, W, D, p, s2, acc, win } = c;
  const R = Math.max(2, Math.min(W, D) / 2);
  const cx = W / 2, cz = D / 2;
  const N = Math.max(2, Math.min(c.H, Math.round(R * 0.9)));
  const rAt = (L: number) => R * Math.sqrt(Math.max(0, 1 - (L / N) ** 2));
  for (let L = 0; L < N; L++) {
    const y = L * B;
    const r = rAt(L), rn = rAt(L + 1);
    const inner = Math.min(r - 2.2, rn - 1.2);
    const cells = L === N - 1 || inner <= 0.5 ? disc(cx, cz, Math.max(r, 1)) : annulus(cx, cz, r, inner);
    const isGlass = L === 1 || (L === 2 && N >= 5);
    // leave door gap at front for airlock on bottom two layers
    if (L < 2) for (let x = Math.floor(cx) - 1; x <= Math.floor(cx); x++) for (let z = 0; z < 3; z++) cells.delete(`${x},${z}`);
    const color = isGlass ? win : L === 0 ? s2 : L === N - 1 ? acc : p;
    b.fillCells(cells, y, B, color, isGlass ? 'glass' : 'brick', L);
  }
  // top hatch
  const ty = N * B;
  b.place(Math.floor(cx) - 1, ty, Math.floor(cz) - 1, 2, 2, 1, PALETTE.lightGray, 'round');
  b.place(Math.floor(cx), ty + 1, Math.floor(cz), 1, 1, B, acc, 'cone');
  // airlock tunnel in front (outside footprint, negative z)
  const ax = Math.floor(cx) - 2;
  for (let L = 0; L < 2; L++) {
    const y = L * B;
    b.place(ax, y, -3, 1, 4, B, L ? p : s2, 'brick');
    b.place(ax + 3, y, -3, 1, 4, B, L ? p : s2, 'brick');
  }
  b.place(ax + 1, 0, -3, 2, 1, 6, acc, 'brick'); // door
  b.fillCells(rect(ax, -3, 4, 4), 6, 1, s2, 'plate', 0);
  b.fillCells(rect(ax, -3, 4, 1), 7, 1, PALETTE.yellow, 'tile', 0);
  b.place(ax + 1, 7, -1, 2, 2, B, p, 'slope', 180);
}

function tower(c: Ctx) {
  const { b, W, D, H, p, s2, acc, win } = c;
  const cx = W / 2, cz = D / 2;
  const R = Math.max(1, Math.min(W, D) / 2 - 1);
  const body = Math.max(2, H - 1);
  for (let L = 0; L < body; L++) {
    const y = L * B;
    const cells = R >= 2 ? annulus(cx, cz, R, R - 1.3) : disc(cx, cz, R);
    if (L % 3 === 1 && R >= 2) {
      // window slits on 4 sides
      for (const [x, z] of [[Math.floor(cx), Math.floor(cz - R)], [Math.floor(cx), Math.floor(cz + R - 0.01)], [Math.floor(cx - R), Math.floor(cz)], [Math.floor(cx + R - 0.01), Math.floor(cz)]] as Array<[number, number]>) {
        if (cells.has(`${x},${z}`)) b.place(x, y, z, 1, 1, B, win, 'glass');
      }
    }
    b.fillCells(cells, y, B, L % 4 === 3 ? s2 : p, R >= 2 ? 'brick' : 'round', L);
  }
  const ty = body * B;
  // platform
  b.fillCells(rect(0, 0, W, D), ty, 1, s2, 'plate', 0);
  b.ring(0, 0, W, D, ty + 1, 1, acc, 'tile', 0);
  // railing posts at corners + mid
  for (const [x, z] of [[0, 0], [W - 1, 0], [0, D - 1], [W - 1, D - 1]] as Array<[number, number]>) b.place(x, ty + 2, z, 1, 1, B, PALETTE.lightGray, 'round');
  // lantern
  const lx = Math.floor(cx) - 1, lz = Math.floor(cz) - 1;
  b.place(lx, ty + 1, lz, 2, 2, B, PALETTE.lightGray, 'round');
  b.place(lx, ty + 4, lz, 2, 2, B, PALETTE.transOrange, 'glass');
  b.place(lx, ty + 7, lz, 2, 2, 1, p, 'plate');
  b.place(lx, ty + 8, lz, 2, 2, B, acc, 'cone');
}

function rocket(c: Ctx) {
  const { b, W, D, H, p, s2, acc, win } = c;
  const cx = W / 2, cz = D / 2;
  const R = Math.max(1.5, Math.min(W, D) / 2 - 1.5);
  // engine nozzles layer 0
  const offs = R >= 2.5 ? [[-2, -2], [0, -2], [-2, 0], [0, 0]] : [[-1, -1]];
  for (const [ox, oz] of offs) b.place(Math.floor(cx) + ox, 0, Math.floor(cz) + oz, 2, 2, 1, PALETTE.transOrange, 'glass');
  for (const [ox, oz] of offs) b.place(Math.floor(cx) + ox, 1, Math.floor(cz) + oz, 2, 2, B, PALETTE.darkGray, 'cone');
  const body = Math.max(4, H - 3);
  const y0 = 4;
  for (let L = 0; L < body; L++) {
    const y = y0 + L * B;
    const cells = disc(cx, cz, R);
    if (L === Math.floor(body * 0.7) || L === Math.floor(body * 0.7) + 1) {
      const px = Math.floor(cx), pz = Math.floor(cz - R + 0.01);
      if (cells.has(`${px},${pz}`)) b.place(px, y, pz, 1, 1, B, win, 'glass');
      if (cells.has(`${px - 1},${pz}`)) b.place(px - 1, y, pz, 1, 1, B, win, 'glass');
    }
    const color = L === 0 ? PALETTE.darkGray : L % 5 === 2 ? s2 : L === body - 1 ? acc : p;
    b.fillCells(cells, y, B, color, 'brick', L);
    // fins: 4 axes, lower 3 layers
    if (L < 3) {
      const len = Math.max(1, Math.floor(Math.min(W, D) / 2 - R)) - (L === 2 ? 1 : 0);
      const fx = Math.floor(cx), fz = Math.floor(cz);
      const fins: Array<[number, number, number, number, Rot]> = [
        [fx, Math.floor(cz - R) - len, 1, len, 180],
        [fx, Math.ceil(cz + R), 1, len, 0],
        [Math.floor(cx - R) - len, fz, len, 1, 270],
        [Math.ceil(cx + R), fz, len, 1, 90],
      ];
      for (const [x, z, w, d, rot] of fins) {
        if (len <= 0) continue;
        b.place(x, y, z, w, d, B, acc, L === 2 ? 'slope' : 'brick', L === 2 ? rot : undefined);
      }
    }
  }
  // nose
  let y = y0 + body * B;
  let r = R;
  let k = 0;
  while (r > 1) {
    r = r - (R >= 3 ? 1 : 0.7);
    b.fillCells(disc(cx, cz, Math.max(r, 1)), y, B, k % 2 ? acc : p, 'brick', k);
    y += B; k++;
  }
  b.place(Math.floor(cx) - (R >= 3 ? 1 : 0), y, Math.floor(cz) - (R >= 3 ? 1 : 0), R >= 3 ? 2 : 1, R >= 3 ? 2 : 1, B * 2, acc, 'cone');
  // launch tower if room
  if (W >= 10 || D >= 10) {
    const tx = 0, tz = 0;
    const th = Math.floor(body * 0.8);
    for (let L = 0; L < th; L++) {
      const y = 1 + L * B;
      for (const [ox, oz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) b.place(tx + ox, y, tz + oz, 1, 1, L % 3 === 2 ? 2 : B, L % 2 ? PALETTE.red : PALETTE.darkRed, 'round');
      if (L % 3 === 2) {
        b.fillCells(rect(tx, tz, 3, 3), y + 2, 1, PALETTE.darkGray, 'plate', L);
        if (L % 6 === 2) for (let k = 3; k < Math.floor(cx - R); k++) b.place(tx + k, y + 2, tz + 1, 1, 1, 1, PALETTE.yellow, 'tile');
      }
    }
  }
}

function spaceship(c: Ctx) {
  const { b, W, D, H, p, s2, acc, win } = c;
  // length along z (nose at +z), width along x
  const cx = W / 2;
  const hullW = Math.max(4, Math.min(W - 2, Math.round(W * 0.4)));
  const legY = 2; // two layers of landing legs (6 plates)
  const hy = legY * B;
  // landing legs
  const legs: Array<[number, number]> = [[Math.floor(cx - hullW / 2), 4], [Math.ceil(cx + hullW / 2) - 1, 4], [Math.floor(cx - hullW / 2), D - 6], [Math.ceil(cx + hullW / 2) - 1, D - 6]];
  for (const [x, z] of legs) b.place(x - 0, 0, z, 1, 1, 1, PALETTE.darkGray, 'plate');
  for (const [x, z] of legs) b.place(x, 1, z, 1, 1, B, PALETTE.lightGray, 'round');
  for (const [x, z] of legs) b.place(x, 4, z, 1, 1, 2, PALETTE.darkGray, 'round');
  const hullLayers = Math.max(3, Math.min(4, H));
  const halfAt = (z: number, inset: number) => {
    const t = z / D;
    const base = hullW / 2 - inset;
    return t < 0.65 ? base : Math.max(0.6, base * (1 - (t - 0.65) / 0.38));
  };
  // engines at rear
  const engines = hullW >= 6 ? [Math.floor(cx) - 3, Math.floor(cx) + 1] : [Math.floor(cx) - 1];
  for (const ex of engines) {
    b.place(ex, hy, 0, 2, 1, B, PALETTE.transOrange, 'glass');
    b.place(ex, hy, 1, 2, 2, B, PALETTE.darkGray, 'round');
  }
  for (let L = 0; L < hullLayers; L++) {
    const y = hy + L * B;
    const inset = L === hullLayers - 1 ? 1 : 0;
    const cells = new Set<string>();
    for (let z = 1; z < D; z++) {
      const hw = halfAt(z, inset);
      for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) cells.add(`${x},${z}`);
    }
    if (L === hullLayers - 1) {
      // cockpit glass near the nose
      for (let z = Math.floor(D * 0.62); z < Math.floor(D * 0.8); z++)
        for (let x = Math.floor(cx) - 1; x <= Math.floor(cx); x++) if (cells.has(`${x},${z}`)) b.place(x, y, z, 1, 1, B, win, 'glass');
      // side slopes along the top edges
      for (let z = 3; z < Math.floor(D * 0.6); z += 2) {
        const hw = halfAt(z, 0);
        b.place(Math.floor(cx - hw), y, z, 1, 2, B, p, 'slope', 270);
        b.place(Math.ceil(cx + hw) - 1, y, z, 1, 2, B, p, 'slope', 90);
      }
    }
    const color = (_x: number, z: number) => (L === 0 ? s2 : L === 1 && z % 6 < 2 ? acc : p);
    b.fillCells(cells, y, B, color, 'brick', L);
    // wings on first hull layer: plates
    if (L === 0) {
      const z0 = Math.floor(D * 0.12), z1 = Math.floor(D * 0.6);
      const wcells = new Set<string>();
      for (let z = z0; z < z1; z++) {
        const t = (z - z0) / Math.max(1, z1 - z0);
        const span = hullW / 2 + (W / 2 - hullW / 2) * (1 - t);
        for (let x = Math.floor(cx - span); x < Math.ceil(cx + span); x++) wcells.add(`${x},${z}`);
      }
      b.fillCells(wcells, y + B, 1, (x: number) => (x <= 1 || x >= W - 2 ? acc : s2), 'plate', 1);
      // wing tip slopes / lights
      b.place(0, y + B + 1, z0, 1, 2, 1, PALETTE.red, 'tile');
      b.place(W - 1, y + B + 1, z0, 1, 2, 1, PALETTE.green, 'tile');
    }
  }
  // top fin + nose cone
  const ty = hy + hullLayers * B;
  {
    const topCells = new Set<string>();
    for (let z = 3; z < Math.floor(D * 0.6); z++) { const hw = halfAt(z, 2); for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) topCells.add(`${x},${z}`); }
    greeble(c, topCells, ty, 0.5);
  }
  b.place(Math.floor(cx), ty, 2, 1, 3, B, acc, 'brick');
  b.place(Math.floor(cx), ty + B, 2, 1, 2, B, acc, 'slope', 0);
  b.place(Math.floor(cx) - 1, hy, D, 2, 1, B, acc, 'slope', 0);
}

function tree(c: Ctx) {
  const { b, W, D, H, p, s2, acc, rng } = c;
  const cx = W / 2, cz = D / 2;
  const R = Math.max(1.5, Math.min(W, D) / 2);
  const trunkH = Math.max(1, Math.round(H * 0.35));
  const tw = R >= 3 ? 2 : 1;
  const trunkCol = PALETTE.reddishBrown;
  for (let L = 0; L < trunkH; L++) b.place(Math.floor(cx) - (tw - 1), L * B, Math.floor(cz) - (tw - 1), tw, tw, B, trunkCol, tw === 2 ? 'brick' : 'round');
  const fl = Math.max(2, H - trunkH);
  for (let L = 0; L < fl; L++) {
    const t = L / fl;
    const r = R * (t < 0.3 ? 0.7 + t : 1.15 - t * 0.95);
    b.fillCells(disc(cx, cz, Math.max(1, r)), (trunkH + L) * B, B, L % 2 ? s2 : p, 'brick', L);
    if (L > 0 && L < fl - 1 && r > 2) {
      // fruit / flowers on the rim
      const a = rng() * Math.PI * 2;
      const fx = Math.floor(cx + Math.cos(a) * (r - 0.5)), fz = Math.floor(cz + Math.sin(a) * (r - 0.5));
      b.place(fx, (trunkH + L + 1) * B, fz, 1, 1, 1, acc, 'round');
    }
  }
  b.place(Math.floor(cx), (trunkH + fl) * B, Math.floor(cz), 1, 1, B, s2, 'cone');
}

function wall(c: Ctx) {
  const { b, W, D, H, p, s2, acc } = c;
  const alongX = W >= D;
  const len = alongX ? W : D;
  const th = Math.min(2, alongX ? D : W);
  for (let L = 0; L < H; L++) {
    const y = L * B;
    const color = L === 0 ? s2 : p;
    for (let t = 0; t < th; t++) {
      const cells: Array<[number, number]> = [];
      for (let i = 0; i < len; i++) cells.push(alongX ? [i, t] : [t, i]);
      b.fillLine(cells, alongX ? 'x' : 'z', y, B, color, 'brick', L + t);
    }
  }
  // crenellations
  const y = H * B;
  for (let i = 0; i < len; i += 3) {
    const w = Math.min(2, len - i);
    if (alongX) b.place(i, y, 0, w, th, B, p, 'brick');
    else b.place(0, y, i, th, w, B, p, 'brick');
  }
  for (let i = 0; i < len; i += 3) {
    const w = Math.min(2, len - i);
    if (alongX) b.place(i, y + B, 0, w, th, 1, acc, 'tile');
    else b.place(0, y + B, i, th, w, 1, acc, 'tile');
  }
}

function rover(c: Ctx) {
  const { b, W, D, p, s2, acc, win } = c;
  // length along z, wheels on x sides
  const wheelZ = D >= 9 ? [0, Math.floor(D / 2) - 1, D - 2] : [0, D - 2];
  for (const z of wheelZ) {
    b.place(0, 0, z, 2, 2, B, PALETTE.black, 'round');
    b.place(W - 2, 0, z, 2, 2, B, PALETTE.black, 'round');
    b.place(0, B, z, 2, 2, 1, PALETTE.lightGray, 'round');
    b.place(W - 2, B, z, 2, 2, 1, PALETTE.lightGray, 'round');
  }
  // axle supports
  b.fillCells(rect(2, 0, Math.max(1, W - 4), D), 2, 2, PALETTE.darkGray, 'brick', 0);
  // chassis plate
  b.fillCells(rect(0, 0, W, D), 4, 1, s2, 'plate', 1);
  // body
  const cabZ = Math.floor(D * 0.55);
  b.fillCells(rect(1, 0, W - 2, cabZ), 5, B, p, 'brick', 0);
  // cabin with glass
  const cab = new Set<string>();
  for (let x = 1; x < W - 1; x++) for (let z = cabZ; z < D; z++) cab.add(`${x},${z}`);
  for (let x = 1; x < W - 1; x++) b.place(x, 5, D - 1, 1, 1, B, win, 'glass');
  b.fillCells(cab, 5, B, p, 'brick', 1);
  for (let x = 1; x < W - 1; x++) b.place(x, 8, D - 1, 1, 1, B, win, 'glass');
  b.ring(1, cabZ, W - 1, D, 8, B, p, 'brick', 1);
  b.fillCells(new Set([...cab]), 11, 1, acc, 'plate', 0);
  // solar panel at back
  b.fillCells(rect(1, 0, W - 2, Math.max(1, cabZ - 1)), 8, 1, PALETTE.darkBlue, 'tile', 0);
  // antenna
  b.place(1, 12, D - 2, 1, 1, B, PALETTE.lightGray, 'round');
  b.place(1, 15, D - 2, 1, 1, B, PALETTE.lightGray, 'round');
  b.place(1, 18, D - 2, 1, 1, 1, PALETTE.red, 'round');
  // headlights
  b.place(1, 5, D, 1, 1, 1, PALETTE.yellow, 'round');
  b.place(W - 2, 5, D, 1, 1, 1, PALETTE.yellow, 'round');
}

function antenna(c: Ctx) {
  const { b, W, D, H, p, s2, acc } = c;
  const cx = W / 2, cz = D / 2;
  // base
  b.fillCells(rect(0, 0, W, D), 0, 1, PALETTE.darkGray, 'plate', 0);
  const bw = Math.min(4, Math.min(W, D));
  const bx = Math.floor(cx - bw / 2), bz = Math.floor(cz - bw / 2);
  b.fillCells(rect(bx, bz, bw, bw), 1, B, s2, 'brick', 0);
  // mast
  const mast = Math.max(2, H - 3);
  for (let L = 0; L < mast; L++) b.place(Math.floor(cx) - 1, 4 + L * B, Math.floor(cz) - 1, 2, 2, B, L % 3 === 2 ? s2 : p, 'round');
  // dish: bowl of plate rings growing outward
  let y = 4 + mast * B;
  const R = Math.max(2, Math.min(W, D) / 2);
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const r = 1.2 + (R - 1.2) * ((i + 1) / steps);
    const ri = i === 0 ? 0 : 1.2 + (R - 1.2) * (i / steps) - 0.6;
    b.fillCells(annulus(cx, cz, r, ri), y, 1, i === steps - 1 ? acc : PALETTE.white, 'plate', i);
    y += 1;
  }
  // feed horn
  b.place(Math.floor(cx), y - steps + 1, Math.floor(cz), 1, 1, B, PALETTE.lightGray, 'round');
  b.place(Math.floor(cx), y - steps + 4, Math.floor(cz), 1, 1, B, PALETTE.lightGray, 'round');
  b.place(Math.floor(cx), y - steps + 7, Math.floor(cz), 1, 1, B, PALETTE.red, 'cone');
}

function landingPad(c: Ctx) {
  const { b, W, D, p, s2, acc } = c;
  const cx = W / 2, cz = D / 2;
  b.fillCells(rect(0, 0, W, D), 0, 1, p, 'plate', 0);
  const R = Math.min(W, D) / 2 - 1.5;
  const ring = annulus(cx, cz, R, R - 1);
  // marking ring
  b.fillCells(ring, 1, 1, acc, 'tile', 0);
  // center cross / H
  if (R > 3) {
    b.place(Math.floor(cx) - 2, 1, Math.floor(cz) - 2, 1, 4, 1, acc, 'tile');
    b.place(Math.floor(cx) + 1, 1, Math.floor(cz) - 2, 1, 4, 1, acc, 'tile');
    b.place(Math.floor(cx) - 1, 1, Math.floor(cz) - 1, 2, 1, 1, acc, 'tile');
  }
  // remaining surface tiles
  const rest = new Set<string>();
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) rest.add(`${x},${z}`);
  b.fillCells(rest, 1, 1, (x, z) => ((x === 0 || z === 0 || x === W - 1 || z === D - 1) ? ((x + z) % 2 ? s2 : PALETTE.yellow) : p), 'tile', 1);
  // edge lights
  for (let x = 0; x < W; x += 2) {
    b.place(x, 2, 0, 1, 1, 1, PALETTE.transOrange, 'round');
    b.place(x, 2, D - 1, 1, 1, 1, PALETTE.transOrange, 'round');
  }
  for (let z = 2; z < D - 1; z += 2) {
    b.place(0, 2, z, 1, 1, 1, PALETTE.transOrange, 'round');
    b.place(W - 1, 2, z, 1, 1, 1, PALETTE.transOrange, 'round');
  }
}

function pyramid(c: Ctx) {
  const { b, W, D, H, p, s2, acc } = c;
  const layers = Math.max(1, Math.min(H, Math.floor(Math.min(W, D) / 2)));
  for (let L = 0; L < layers; L++) {
    const x0 = L, z0 = L, x1 = W - L, z1 = D - L;
    if (x1 - x0 < 1 || z1 - z0 < 1) break;
    const all = rect(x0, z0, x1 - x0, z1 - z0);
    const inner = rect(x0 + 2, z0 + 2, x1 - x0 - 4, z1 - z0 - 4);
    const cells = new Set<string>();
    for (const k of all) if (!inner.has(k) || L === layers - 1) cells.add(k);
    // step edges as slopes where next layer insets
    const y = L * B;
    if (L < layers - 1) {
      for (let x = x0 + 1; x < x1 - 1; x += 2) {
        const w = Math.min(2, x1 - 1 - x);
        b.place(x, y, z0, w, 1, B, s2, 'slope', 180);
        b.place(x, y, z1 - 1, w, 1, B, s2, 'slope', 0);
      }
      for (let z = z0 + 1; z < z1 - 1; z += 2) {
        const d = Math.min(2, z1 - 1 - z);
        b.place(x0, y, z, 1, d, B, s2, 'slope', 270);
        b.place(x1 - 1, y, z, 1, d, B, s2, 'slope', 90);
      }
    }
    b.fillCells(cells, y, B, L % 3 === 2 ? s2 : p, 'brick', L);
  }
  const ty = layers * B;
  const tx = Math.floor(W / 2), tz = Math.floor(D / 2);
  b.place(tx - 1, ty, tz - 1, 2, 2, B * 2, acc, 'cone');
}

function bridge(c: Ctx) {
  const { b, W, D, H, p, s2, acc } = c;
  const alongX = W >= D;
  const len = alongX ? W : D;
  const wid = alongX ? D : W;
  const levels = Math.max(2, H);
  for (let L = 0; L < levels; L++) {
    const y = L * B;
    const cells = new Set<string>();
    for (let i = 0; i < len; i++) {
      const t = (i + 0.5) / len;
      const archTop = (levels - 1) * Math.sin(Math.PI * t); // under arch is empty up to archTop
      const solid = L === levels - 1 || L >= Math.floor(archTop) || i < 2 || i >= len - 2;
      if (!solid) continue;
      for (let j = 0; j < wid; j++) cells.add(alongX ? `${i},${j}` : `${j},${i}`);
    }
    b.fillCells(cells, y, B, L === levels - 1 ? s2 : p, 'brick', L);
  }
  const dy = levels * B;
  b.fillCells(rect(0, 0, W, D), dy, 1, PALETTE.darkGray, 'tile', 0);
  // railings
  for (let i = 0; i < len; i += 2) {
    const a: [number, number] = alongX ? [i, 0] : [0, i];
    const e: [number, number] = alongX ? [i, wid - 1] : [wid - 1, i];
    b.place(a[0], dy + 1, a[1], 1, 1, B, acc, 'round');
    b.place(e[0], dy + 1, e[1], 1, 1, B, acc, 'round');
  }
}

function crystal(c: Ctx) {
  const { b, W, D, H, p, s2, acc, rng } = c;
  const n = Math.max(8, Math.min(20, Math.round((W * D) / 4)));
  const cols = [p, s2, acc];
  // base rocks
  b.fillCells(disc(W / 2, D / 2, Math.min(W, D) / 2 - 0.5), 0, 1, PALETTE.darkGray, 'plate', 0);
  const spikes: Array<[number, number, number, number, string]> = [];
  for (let i = 0; i < n; i++) {
    const big = i < 2 && W >= 4 && D >= 4;
    const sz = big ? 2 : 1;
    const x = Math.floor(rng() * (W - sz + 1));
    const z = Math.floor(rng() * (D - sz + 1));
    const h = Math.max(1, Math.round((big ? H : H * 0.6) * (0.6 + rng() * 0.5)));
    spikes.push([x, z, sz, h, cols[i % 3]]);
  }
  const maxH = Math.max(...spikes.map((s) => s[3]));
  // build bottom-up across all spikes for a nice growing effect
  for (let L = 0; L <= maxH; L++) {
    for (const [x, z, sz, h, col] of spikes) {
      const y = 1 + L * B;
      if (L < h - 1) b.place(x, y, z, sz, sz, B, col, 'glass');
      else if (L === h - 1) b.place(x, y, z, sz, sz, B * (sz === 2 ? 2 : 1), col, 'cone');
    }
  }
}

function custom(c: Ctx) {
  const { b, s } = c;
  for (const br of s.bricks ?? []) {
    b.place(Math.round(br.x), Math.round(br.y), Math.round(br.z), Math.max(1, Math.round(br.w)), Math.max(1, Math.round(br.d)), Math.max(1, Math.round(br.h)), br.color, br.kind, br.rot);
  }
}

const GENS: Record<Structure['type'], (c: Ctx) => void> = {
  box_building: boxBuilding, dome, tower, rocket, spaceship, tree, wall, rover, antenna,
  landing_pad: landingPad, pyramid, bridge, crystal, custom,
};

function rotBox(x: number, z: number, w: number, d: number, W: number, D: number, rot: number): [number, number, number, number] {
  switch (rot) {
    case 90: return [D - z - d, x, d, w];
    case 180: return [W - x - w, D - z - d, w, d];
    case 270: return [z, W - x - w, d, w];
    default: return [x, z, w, d];
  }
}

export function generateStructure(s: Structure, baseY: number): Omit<Brick, 'id' | 'step'>[] {
  const W = Math.max(1, Math.round(s.w));
  const D = Math.max(1, Math.round(s.d));
  const MIN_H: Partial<Record<Structure['type'], number>> = { box_building: 4, tower: 8, rocket: 10, dome: 4, antenna: 6, tree: 5, wall: 3, pyramid: 4, crystal: 4, bridge: 2 };
  const H = Math.max(MIN_H[s.type] ?? 1, Math.round(s.height));
  const rot = (s.rotation ?? 0) as number;
  const p = s.colors.primary;
  const ctx: Ctx = {
    b: new Builder(), W, D, H, p,
    s2: s.colors.secondary ?? PALETTE.lightGray,
    acc: s.colors.accent ?? PALETTE.orange,
    win: s.colors.window ?? PALETTE.trans,
    rng: makeRng(hashStr(s.name + s.type)),
    s,
  };
  // generate in the un-rotated local frame (for 90/270 the local frame has swapped w/d)
  if (rot === 90 || rot === 270) { ctx.W = D; ctx.D = W; }
  ctx.b.maxArea = ({ dome: 1, rocket: 1, tree: 1, landing_pad: 1, spaceship: 1, crystal: 1, pyramid: 2, rover: 1, antenna: 1, tower: 2, box_building: 2, bridge: 2 } as Partial<Record<Structure['type'], number>>)[s.type] ?? 4;
  (GENS[s.type] ?? GENS.box_building)(ctx);
  // world footprint after rotation is W x D (s.w x s.d); local frame is ctx.W x ctx.D
  const out: Omit<Brick, 'id' | 'step'>[] = [];
  for (const br of ctx.b.out) {
    const [rx, rz, rw, rd] = rotBox(br.x, br.z, br.w, br.d, ctx.W, ctx.D, rot);
    const o: Omit<Brick, 'id' | 'step'> = {
      x: s.x + rx, y: baseY + br.y, z: s.z + rz, w: rw, d: rd, h: br.h,
      color: br.color, kind: br.kind, structure: s.name,
    };
    if (br.rot !== undefined) o.rot = (((br.rot + rot) % 360) as Rot);
    out.push(o);
  }
  // stable bottom-up order (keep generation order within a level)
  return out.map((b, i) => ({ b, i })).sort((a, c) => (a.b.y - c.b.y) || (a.i - c.i)).map((e) => e.b);
}
