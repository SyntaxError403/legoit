import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import * as THREE from 'three';
import { PLATE_H, type Brick } from '../types';

const EYE = 3.2;
const STEP = 1.3;
const RADIUS = 0.35;
const WALK = 6;
const SPRINT = 12;
const GRAVITY = 28;
const JUMP_V = 9;
const HEAD_CLEAR = EYE + 0.3;

type Interval = [number, number];

function buildHeightMap(bricks: Brick[]) {
  const map = new Map<string, Interval[]>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const b of bricks) {
    const y0 = b.y * PLATE_H;
    const y1 = (b.y + b.h) * PLATE_H;
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x + b.w);
    minZ = Math.min(minZ, b.z); maxZ = Math.max(maxZ, b.z + b.d);
    for (let i = 0; i < b.w; i++) {
      for (let j = 0; j < b.d; j++) {
        const k = `${b.x + i},${b.z + j}`;
        let arr = map.get(k);
        if (!arr) map.set(k, (arr = []));
        arr.push([y0, y1]);
      }
    }
  }
  for (const arr of map.values()) arr.sort((a, b) => a[0] - b[0]);
  if (!isFinite(minX)) { minX = -16; maxX = 16; minZ = -16; maxZ = 16; }
  return { map, bounds: { minX, maxX, minZ, maxZ } };
}

export default function WalkMode({ bricks, onExit }: { bricks: Brick[]; onExit: () => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { map, bounds } = useMemo(() => buildHeightMap(bricks), [bricks]);

  const keys = useRef(new Set<string>());
  const feet = useRef(new THREE.Vector3());
  const vy = useRef(0);
  const grounded = useRef(true);
  const bob = useRef(0);
  const eyeSmooth = useRef(0);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  // Cells under a cylinder footprint centered at (x,z)
  const cellsAt = (x: number, z: number) => {
    const out: Interval[][] = [];
    const x0 = Math.floor(x - RADIUS), x1 = Math.floor(x + RADIUS);
    const z0 = Math.floor(z - RADIUS), z1 = Math.floor(z + RADIUS);
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const a = map.get(`${cx},${cz}`);
        if (a) out.push(a);
      }
    return out;
  };

  const groundAt = (x: number, z: number, f: number) => {
    let g = 0;
    for (const arr of cellsAt(x, z))
      for (const [, top] of arr) if (top <= f + STEP && top > g) g = top;
    return g;
  };

  const blocked = (x: number, z: number, f: number) => {
    const lo = f + STEP, hi = f + HEAD_CLEAR;
    for (const arr of cellsAt(x, z))
      for (const [y0, y1] of arr) if (y1 > lo + 1e-3 && y0 < hi) return true;
    return false;
  };

  const columnTop = (cx: number, cz: number) => {
    const a = map.get(`${cx},${cz}`);
    let t = 0;
    if (a) for (const [, y1] of a) t = Math.max(t, y1);
    return t;
  };

  // Mount: save camera, spawn
  useEffect(() => {
    const savedPos = camera.position.clone();
    const savedQuat = camera.quaternion.clone();
    const savedFov = camera.fov;
    camera.fov = 70;
    camera.updateProjectionMatrix();

    const { minX, maxX, minZ, maxZ } = bounds;
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    // Candidates along perimeter (inset 1.5), prefer the middle of the -X edge, then others
    const cands: Array<[number, number]> = [];
    const inset = 1.5;
    const edges: Array<(t: number) => [number, number]> = [
      (t) => [minX + inset, cz + t],
      (t) => [maxX - inset, cz + t],
      (t) => [cx + t, minZ + inset],
      (t) => [cx + t, maxZ - inset],
    ];
    const half = Math.max(maxX - minX, maxZ - minZ) / 2;
    for (let t = 0; t <= half; t += 1)
      for (const e of edges) { cands.push(e(t)); if (t) cands.push(e(-t)); }
    let best: [number, number] = [minX + inset, cz];
    let bestTop = Infinity;
    for (const [x, z] of cands) {
      let top = 0;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) top = Math.max(top, columnTop(Math.floor(x) + dx, Math.floor(z) + dz));
      if (top < bestTop - 1e-3) { bestTop = top; best = [x, z]; }
      if (top <= 0.5) break;
    }
    const g = groundAt(best[0], best[1], 1e6);
    feet.current.set(best[0], g, best[1]);
    eyeSmooth.current = g;
    vy.current = 0;
    camera.position.set(best[0], g + EYE, best[1]);
    camera.lookAt(0, g + EYE, 0);

    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyP') { onExitRef.current(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);

    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      camera.position.copy(savedPos);
      camera.quaternion.copy(savedQuat);
      camera.fov = savedFov;
      camera.updateProjectionMatrix();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, map, bounds]);

  const fwd = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const move = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    const p = feet.current;

    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    right.set(-fwd.z, 0, fwd.x);

    move.set(0, 0, 0);
    if (k.has('KeyW') || k.has('ArrowUp')) move.add(fwd);
    if (k.has('KeyS') || k.has('ArrowDown')) move.sub(fwd);
    if (k.has('KeyD') || k.has('ArrowRight')) move.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) move.sub(right);
    const moving = move.lengthSq() > 0;
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? SPRINT : WALK;
    if (moving) move.normalize().multiplyScalar(speed * dt);

    // per-axis resolution
    const lim = { minX: bounds.minX - 10, maxX: bounds.maxX + 10, minZ: bounds.minZ - 10, maxZ: bounds.maxZ + 10 };
    if (move.x) {
      const nx = THREE.MathUtils.clamp(p.x + move.x, lim.minX, lim.maxX);
      if (!blocked(nx, p.z, p.y)) p.x = nx;
    }
    if (move.z) {
      const nz = THREE.MathUtils.clamp(p.z + move.z, lim.minZ, lim.maxZ);
      if (!blocked(p.x, nz, p.y)) p.z = nz;
    }

    // vertical
    if (grounded.current && k.has('Space')) { vy.current = JUMP_V; grounded.current = false; }
    vy.current -= GRAVITY * dt;
    p.y += vy.current * dt;
    const g = groundAt(p.x, p.z, Math.max(p.y, p.y - vy.current * dt));
    if (p.y <= g) {
      p.y = g;
      vy.current = 0;
      grounded.current = true;
    } else {
      grounded.current = p.y - g < 0.05;
    }

    // ceiling: if head inside something while rising, stop
    if (vy.current > 0) {
      for (const arr of cellsAt(p.x, p.z))
        for (const [y0, y1] of arr)
          if (y0 > p.y + STEP && y0 < p.y + HEAD_CLEAR && y1 > y0) { vy.current = 0; }
    }

    // smooth eye height for step-ups, snap when falling
    if (p.y > eyeSmooth.current) eyeSmooth.current = THREE.MathUtils.lerp(eyeSmooth.current, p.y, 1 - Math.exp(-dt * 18));
    else eyeSmooth.current = p.y;

    // head bob
    if (moving && grounded.current) bob.current += dt * (speed === SPRINT ? 14 : 10);
    const bobAmt = moving && grounded.current ? (speed === SPRINT ? 0.09 : 0.06) : 0;
    const bobY = Math.sin(bob.current) * bobAmt;

    camera.position.set(p.x, eyeSmooth.current + EYE + bobY, p.z);
  });

  return <PointerLockControls makeDefault={false} />;
}
