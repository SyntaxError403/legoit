import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store';
import { PLATE_H, PALETTE } from '../types';
import type { Brick } from '../types';

/* ---------- shared soft-dot sprite ---------- */
let dotTex: THREE.Texture | null = null;
function getDot(): THREE.Texture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  dotTex.colorSpace = THREE.SRGBColorSpace;
  return dotTex;
}

function makePointsMat(size: number, opacity = 1) {
  return new THREE.PointsMaterial({
    size,
    map: getDot(),
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
    fog: false,
  });
}

/* ---------- 1. landing bursts ---------- */
const BURST_POOL = 200;
const PER_BURST = 10;
const BURST_LIFE = 0.5;

function LandingBursts() {
  const { geo, mat, vel, life, base } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(BURST_POOL * 3).fill(0);
    for (let i = 0; i < BURST_POOL; i++) pos[i * 3 + 1] = -9999;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BURST_POOL * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    return {
      geo,
      mat: makePointsMat(0.45),
      vel: new Float32Array(BURST_POOL * 3),
      life: new Float32Array(BURST_POOL), // remaining life, 0 = dead
      base: new Float32Array(BURST_POOL * 3), // base color
    };
  }, []);
  const cursor = useRef(0);
  const lastVisible = useRef(useStore.getState().visibleCount);
  const lastKey = useRef(useStore.getState().buildKey);
  const pts = useRef<THREE.Points>(null);

  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = useStore.getState();
    if (pts.current) pts.current.visible = !s.walkMode;
    const pos = geo.attributes.position.array as Float32Array;
    const col = geo.attributes.color.array as Float32Array;

    if (s.buildKey !== lastKey.current) { lastKey.current = s.buildKey; lastVisible.current = 0; }
    if (s.build && s.visibleCount > lastVisible.current && !s.walkMode) {
      const b = s.build.bricks[Math.min(s.visibleCount, s.build.bricks.length) - 1];
      if (b && b.w * b.d <= 64) {
        const cx = b.x + b.w / 2, cy = (b.y + b.h) * PLATE_H, cz = b.z + b.d / 2;
        const spread = Math.max(b.w, b.d) * 0.4;
        for (let k = 0; k < PER_BURST; k++) {
          const i = cursor.current; cursor.current = (cursor.current + 1) % BURST_POOL;
          const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
          pos[i * 3] = cx + Math.cos(a) * r;
          pos[i * 3 + 1] = cy;
          pos[i * 3 + 2] = cz + Math.sin(a) * r;
          const sp = 1.5 + Math.random() * 2.5;
          vel[i * 3] = Math.cos(a) * sp;
          vel[i * 3 + 1] = 1.5 + Math.random() * 3;
          vel[i * 3 + 2] = Math.sin(a) * sp;
          life[i] = BURST_LIFE * (0.7 + Math.random() * 0.3);
          const warm = Math.random();
          base[i * 3] = 2.2; base[i * 3 + 1] = 1.9 + warm * 0.3; base[i * 3 + 2] = 1.0 + (1 - warm) * 1.2;
        }
      }
    }
    lastVisible.current = s.visibleCount;

    for (let i = 0; i < BURST_POOL; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        pos[i * 3 + 1] = -9999;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
        continue;
      }
      vel[i * 3 + 1] -= 9 * dt;
      vel[i * 3] *= 0.94; vel[i * 3 + 2] *= 0.94;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const f = life[i] / BURST_LIFE;
      const k = f * f;
      col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  });

  return <points ref={pts} geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}

/* ---------- 2. twinkling lights on glass / trans bricks ---------- */
const MAX_TWINKLE = 40;
const GLOW_COLORS = new Set(['#f8b17e', '#aee9ef']);

function Twinkles() {
  const build = useStore((s) => s.build);
  const data = useMemo(() => {
    if (!build) return null;
    const cands: Brick[] = build.bricks.filter(
      (b) => b.kind === 'glass' || GLOW_COLORS.has(b.color.toLowerCase()),
    );
    // evenly sample up to MAX_TWINKLE
    const picks: Brick[] = [];
    const stride = Math.max(1, cands.length / MAX_TWINKLE);
    for (let f = 0; f < cands.length && picks.length < MAX_TWINKLE; f += stride) picks.push(cands[Math.floor(f)]);
    const n = picks.length;
    if (!n) return null;
    const pos = new Float32Array(n * 3);
    const base = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    const speed = new Float32Array(n);
    const step = new Int32Array(n);
    const tmp = new THREE.Color();
    picks.forEach((b, i) => {
      pos[i * 3] = b.x + b.w / 2 + (Math.random() - 0.5) * (b.w - 0.4);
      pos[i * 3 + 1] = (b.y + b.h) * PLATE_H + 0.15;
      pos[i * 3 + 2] = b.z + b.d / 2 + (Math.random() - 0.5) * (b.d - 0.4);
      tmp.set(b.color.toLowerCase() === '#f8b17e' ? '#ffb060' : b.kind === 'glass' && b.color.toLowerCase() !== '#aee9ef' ? b.color : '#bff4ff');
      tmp.lerp(new THREE.Color('#ffffff'), 0.35);
      base[i * 3] = tmp.r * 3; base[i * 3 + 1] = tmp.g * 3; base[i * 3 + 2] = tmp.b * 3;
      phase[i] = Math.random() * Math.PI * 2;
      speed[i] = 1.5 + Math.random() * 3;
      step[i] = build.bricks.indexOf(b);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    return { geo, base, phase, speed, step, n };
  }, [build]);
  const mat = useMemo(() => makePointsMat(1.1), []);
  useEffect(() => () => data?.geo.dispose(), [data]);
  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock }) => {
    if (!data) return;
    const t = clock.elapsedTime;
    const vis = useStore.getState().visibleCount;
    const col = data.geo.attributes.color.array as Float32Array;
    for (let i = 0; i < data.n; i++) {
      let k = 0;
      if (data.step[i] < vis) {
        const s = Math.sin(t * data.speed[i] + data.phase[i]);
        const flick = Math.sin(t * 13.7 + data.phase[i] * 3) * 0.08;
        k = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * s, 3) + flick;
      }
      col[i * 3] = data.base[i * 3] * k; col[i * 3 + 1] = data.base[i * 3 + 1] * k; col[i * 3 + 2] = data.base[i * 3 + 2] * k;
    }
    data.geo.attributes.color.needsUpdate = true;
  });

  if (!data) return null;
  return <points geometry={data.geo} material={mat} frustumCulled={false} renderOrder={6} />;
}

/* ---------- 3. completion confetti ---------- */
const CONFETTI = 300;
const CONFETTI_TIME = 4.5;
const CONFETTI_COLORS = [PALETTE.red, PALETTE.blue, PALETTE.yellow, PALETTE.green, PALETTE.white, PALETTE.orange, PALETTE.lime, PALETTE.mediumAzure, PALETTE.pink];

function Confetti() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const st = useMemo(() => ({
    p: new Float32Array(CONFETTI * 3),
    v: new Float32Array(CONFETTI * 3),
    r: new Float32Array(CONFETTI * 3),
    w: new Float32Array(CONFETTI * 3),
    t: -1,
  }), []);
  const prevStatus = useRef(useStore.getState().status);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let i = 0; i < CONFETTI; i++) m.setColorAt(i, c.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.visible = false;
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = useStore.getState();
    const m = mesh.current;
    if (!m) return;

    if (s.status === 'done' && prevStatus.current !== 'done' && s.build) {
      // bounds of the build
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
      for (const b of s.build.bricks) {
        if (b.structure === 'Baseplate') continue;
        minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x + b.w);
        minZ = Math.min(minZ, b.z); maxZ = Math.max(maxZ, b.z + b.d);
        maxY = Math.max(maxY, (b.y + b.h) * PLATE_H);
      }
      if (!isFinite(minX)) { minX = minZ = -16; maxX = maxZ = 16; }
      const pad = 4;
      for (let i = 0; i < CONFETTI; i++) {
        st.p[i * 3] = THREE.MathUtils.lerp(minX - pad, maxX + pad, Math.random());
        st.p[i * 3 + 1] = maxY + 8 + Math.random() * 14;
        st.p[i * 3 + 2] = THREE.MathUtils.lerp(minZ - pad, maxZ + pad, Math.random());
        st.v[i * 3] = (Math.random() - 0.5) * 3;
        st.v[i * 3 + 1] = 2 + Math.random() * 6;
        st.v[i * 3 + 2] = (Math.random() - 0.5) * 3;
        st.r[i * 3] = Math.random() * 6; st.r[i * 3 + 1] = Math.random() * 6; st.r[i * 3 + 2] = Math.random() * 6;
        st.w[i * 3] = (Math.random() - 0.5) * 12; st.w[i * 3 + 1] = (Math.random() - 0.5) * 8; st.w[i * 3 + 2] = (Math.random() - 0.5) * 12;
      }
      st.t = 0;
    }
    prevStatus.current = s.status;

    if (st.t < 0) { m.visible = false; return; }
    st.t += dt;
    if (st.t > CONFETTI_TIME) { st.t = -1; m.visible = false; return; }
    m.visible = !s.walkMode;

    const shrink = st.t > CONFETTI_TIME - 0.6 ? Math.max(0, (CONFETTI_TIME - st.t) / 0.6) : 1;
    for (let i = 0; i < CONFETTI; i++) {
      const j = i * 3;
      st.v[j + 1] = Math.max(st.v[j + 1] - 9.8 * dt, -5.5); // terminal velocity = flutter
      const sway = Math.sin(st.t * 3 + i) * 1.2;
      st.p[j] += (st.v[j] + sway) * dt;
      st.p[j + 1] += st.v[j + 1] * dt;
      st.p[j + 2] += (st.v[j + 2] + Math.cos(st.t * 2.6 + i) * 1.2) * dt;
      if (st.p[j + 1] < 0.1) { st.p[j + 1] = 0.1; st.v[j + 1] = 0; st.w[j] = st.w[j + 2] = 0; }
      st.r[j] += st.w[j] * dt; st.r[j + 1] += st.w[j + 1] * dt; st.r[j + 2] += st.w[j + 2] * dt;
      dummy.position.set(st.p[j], st.p[j + 1], st.p[j + 2]);
      dummy.rotation.set(st.r[j], st.r[j + 1], st.r[j + 2]);
      dummy.scale.setScalar(shrink);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CONFETTI]} frustumCulled={false} castShadow={false}>
      <boxGeometry args={[0.55, 0.12, 0.35]} />
      <meshStandardMaterial roughness={0.35} metalness={0.1} emissive="#ffffff" emissiveIntensity={0.12} />
    </instancedMesh>
  );
}

/* ---------- 4. ambient dust motes ---------- */
const DUST = 400;
function Dust() {
  const { geo, seed } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(DUST * 3);
    const col = new Float32Array(DUST * 3);
    const seed = new Float32Array(DUST * 4);
    for (let i = 0; i < DUST; i++) {
      seed[i * 4] = (Math.random() - 0.5) * 80;
      seed[i * 4 + 1] = Math.random() * 30;
      seed[i * 4 + 2] = (Math.random() - 0.5) * 80;
      seed[i * 4 + 3] = Math.random() * 100;
      const b = 0.25 + Math.random() * 0.35;
      col[i * 3] = b; col[i * 3 + 1] = b * 0.97; col[i * 3 + 2] = b * 0.9;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return { geo, seed };
  }, []);
  const mat = useMemo(() => makePointsMat(0.16, 0.55), []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pos = geo.attributes.position.array as Float32Array;
    for (let i = 0; i < DUST; i++) {
      const o = seed[i * 4 + 3];
      let y = (seed[i * 4 + 1] + t * 0.25 + o * 0.1) % 30;
      if (y < 0) y += 30;
      pos[i * 3] = seed[i * 4] + Math.sin(t * 0.13 + o) * 2.2;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = seed[i * 4 + 2] + Math.cos(t * 0.11 + o * 1.3) * 2.2;
    }
    geo.attributes.position.needsUpdate = true;
  });

  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={4} />;
}

export default function Effects() {
  return (
    <>
      <Dust />
      <Twinkles />
      <LandingBursts />
      <Confetti />
    </>
  );
}
