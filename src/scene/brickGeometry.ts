import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLATE_H, STUD_R, STUD_H } from '../types';
import type { Brick } from '../types';

export const GAP = 0.02;

/** Cache key for a brick's geometry. Glass shares geometry with brick but needs its own mesh/material. */
export function geometryKey(b: Brick): string {
  const kind = b.kind === 'glass' || b.kind === 'plate' ? 'brick' : b.kind;
  const rot = b.kind === 'slope' ? (b.rot ?? 0) : 0;
  return `${kind}|${b.w}|${b.d}|${b.h}|${rot}`;
}

/** Mesh grouping key (geometry + material class). */
export function meshKey(b: Brick): string {
  return `${geometryKey(b)}|${b.kind === 'glass' ? 'g' : 'o'}`;
}

const cache = new Map<string, THREE.BufferGeometry>();

function studGeom(segments: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H, segments, 1, false);
}

function addStuds(
  parts: THREE.BufferGeometry[],
  cells: Array<[number, number]>, // local cell center x,z
  topY: number,
  segments: number,
) {
  const base = studGeom(segments);
  for (const [cx, cz] of cells) {
    const s = base.clone();
    s.translate(cx, topY + STUD_H / 2, cz);
    parts.push(s);
  }
  base.dispose();
}

function normalize(g: THREE.BufferGeometry): THREE.BufferGeometry {
  // Keep only position/normal (+uv dropped) and make non-indexed for safe merging.
  const ng = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(ng.attributes)) {
    if (name !== 'position' && name !== 'normal') ng.deleteAttribute(name);
  }
  return ng;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map(normalize);
  const merged = norm.length === 1 ? norm[0] : mergeGeometries(norm, false);
  if (!merged) throw new Error('brick geometry merge failed');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function slopeBody(w: number, d: number, H: number, rot: number): THREE.BufferGeometry {
  const sw = w - GAP;
  const sd = d - GAP;
  const g = new THREE.BoxGeometry(sw, H, sd);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const lip = Math.min(H * 0.25, PLATE_H * 0.5);
  // direction the slope faces down
  const dir = rot === 90 ? [1, 0] : rot === 180 ? [0, -1] : rot === 270 ? [-1, 0] : [0, 1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const front = dir[0] !== 0 ? x * dir[0] > 0 : z * dir[1] > 0;
    if (y > 0 && front) pos.setY(i, -H / 2 + lip);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function build(b: Brick): THREE.BufferGeometry {
  const { w, d, h } = b;
  const H = h * PLATE_H - GAP;
  const cells = w * d;
  const segs = cells > 64 ? 8 : 14;
  const parts: THREE.BufferGeometry[] = [];
  const allCells: Array<[number, number]> = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) allCells.push([-w / 2 + 0.5 + i, -d / 2 + 0.5 + j]);

  switch (b.kind) {
    case 'round': {
      const r = Math.min(w, d) / 2 - GAP / 2;
      parts.push(new THREE.CylinderGeometry(r, r, H, 20, 1, false));
      addStuds(parts, [[0, 0]], H / 2, 14);
      break;
    }
    case 'cone': {
      const r = Math.min(w, d) / 2 - GAP / 2;
      parts.push(new THREE.CylinderGeometry(r * 0.18, r, H, 20, 1, false));
      break;
    }
    case 'slope': {
      const rot = b.rot ?? 0;
      parts.push(slopeBody(w, d, H, rot));
      const dx = rot === 90 ? 1 : rot === 270 ? -1 : 0;
      const dz = rot === 0 ? 1 : rot === 180 ? -1 : 0;
      const depthAlong = dx !== 0 ? w : d;
      if (depthAlong >= 2) {
        // back row (opposite to slope direction). Top at back edge is full height only at the very edge,
        // so sink studs a little into the slope surface; looks fine visually.
        const back = allCells.filter(([cx, cz]) =>
          dx !== 0 ? Math.abs(cx - (-dx * (w / 2 - 0.5))) < 1e-6 : Math.abs(cz - (-dz * (d / 2 - 0.5))) < 1e-6,
        );
        // place studs at height of slope surface at cell center
        const lip = Math.min(H * 0.25, PLATE_H * 0.5);
        const t = 0.5 / depthAlong; // fraction from back edge to cell center
        const surfY = H / 2 - t * (H - lip);
        addStuds(parts, back, surfY - 0.02, segs);
      }
      break;
    }
    default: {
      // brick / plate / tile / glass
      const big = cells > 64;
      const body = big
        ? new THREE.BoxGeometry(w - GAP, H, d - GAP)
        : new RoundedBoxGeometry(w - GAP, H, d - GAP, 2, Math.min(0.05, H * 0.2));
      parts.push(body);
      if (b.kind !== 'tile') addStuds(parts, allCells, H / 2, segs);
    }
  }
  return merge(parts);
}

export function getBrickGeometry(b: Brick): THREE.BufferGeometry {
  const key = geometryKey(b);
  let g = cache.get(key);
  if (!g) {
    g = build(b);
    cache.set(key, g);
  }
  return g;
}

/** World-space center of a brick's body. */
export function brickCenter(b: Brick, out: THREE.Vector3): THREE.Vector3 {
  return out.set(b.x + b.w / 2, b.y * PLATE_H + (b.h * PLATE_H) / 2, b.z + b.d / 2);
}
