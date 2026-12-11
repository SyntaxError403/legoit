import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor, useTexture } from '@react-three/drei';
import { Suspense, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../store';
import { PLATE_H } from '../types';
import Bricks from './Bricks';
import MinifigView from './Minifig';
import WalkMode from './WalkMode';
import Effects from './Effects';
import { SceneEnvironment, PostFX } from './Environment';
import { surfaceHeight } from '../lib/assemble';

function BuildDriver() {
  const acc = useRef(0);
  useFrame((_, dt) => {
    const s = useStore.getState();
    if (!s.build || !s.playing) return;
    const total = s.build.bricks.length;
    if (s.visibleCount >= total) {
      if (s.status === 'building') {
        s.set({ status: 'done' });
        s.log_('ok', `Build complete — ${total.toLocaleString()} bricks placed`);
      }
      return;
    }
    // whole build takes ~15-45s at 1x
    const seconds = THREE.MathUtils.clamp(total / 110, 15, 45);
    acc.current += (total / seconds) * s.speed * Math.min(dt, 0.1);
    const add = Math.floor(acc.current);
    if (add > 0) {
      acc.current -= add;
      const next = Math.min(total, s.visibleCount + add);
      // log section transitions
      for (const sec of s.build.sections) {
        if (sec.start >= s.visibleCount && sec.start < next) s.log_('build', `▸ Building ${sec.name} (${sec.end - sec.start} pcs)`);
      }
      s.setVisible(next);
    }
  });
  return null;
}

function FollowCam({ controls }: { controls: React.RefObject<OrbitControlsImpl | null> }) {
  const tgt = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const s = useStore.getState();
    const c = controls.current;
    if (!c || !s.build) return;
    if (s.followCam && s.status === 'building' && s.visibleCount > 0) {
      const b = s.build.bricks[Math.min(s.visibleCount, s.build.bricks.length) - 1];
      tgt.set(b.x + b.w / 2, b.y * PLATE_H * 0.6, b.z + b.d / 2);
      c.target.lerp(tgt, 0.015);
    } else if (s.status === 'done') {
      c.target.lerp(tgt.set(0, 2, 0), 0.01);
    }
    c.update();
  });
  return null;
}

/** Nano Banana panorama wrapped on a huge open cylinder around the diorama. */
function Backdrop({ url }: { url: string }) {
  const tex = useTexture(url);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.repeat.set(2, 1);
    tex.needsUpdate = true;
  }, [tex]);
  const R = 560;
  const H = (2 * Math.PI * R) / 2 / (21 / 9); // two mirrored copies around the circle
  return (
    <mesh position={[0, H / 2 - H * 0.4 + 2, 0]} renderOrder={-1}>
      <cylinderGeometry args={[R, R, H, 96, 1, true]} />
      <meshBasicMaterial map={tex} side={THREE.BackSide} fog={false} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function Scene() {
  const build = useStore((s) => s.build);
  const buildKey = useStore((s) => s.buildKey);
  const visibleCount = useStore((s) => s.visibleCount);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const backdrop = useStore((s) => s.backdropImage);
  const walkMode = useStore((s) => s.walkMode);

  const figs = useMemo(() => {
    if (!build) return [];
    return build.schema.minifigs.map((f) => ({
      fig: f,
      y: (f.y ?? surfaceHeight(build.bricks, f.x, f.z)) * PLATE_H,
    }));
  }, [build]);

  const total = build?.bricks.length ?? 0;
  const progress = total ? visibleCount / total : 0;
  const sky = build?.schema.environment.sky ?? 'day';

  return (
    <>
      <SceneEnvironment sky={sky} groundColor={build?.schema.environment.groundColor ?? '#6c6e68'} />
      {backdrop && (
        <Suspense fallback={null}>
          <Backdrop key={backdrop.slice(-40)} url={backdrop} />
        </Suspense>
      )}
      {build && <Bricks key={buildKey} bricks={build.bricks} visibleCount={visibleCount} />}
      {figs.map(({ fig, y }, i) => (
        <MinifigView
          key={`${buildKey}-${i}`}
          fig={fig}
          y={y}
          visible={progress >= 0.55 + (0.45 * (i + 1)) / (figs.length + 1) || progress >= 1}
        />
      ))}
      {walkMode && build ? (
        <WalkMode bricks={build.bricks} onExit={() => useStore.getState().set({ walkMode: false })} />
      ) : (
        <>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        autoRotate
        autoRotateSpeed={0.35}
        maxPolarAngle={Math.PI / 2.1}
        minDistance={8}
        maxDistance={180}
      />
      <FollowCam controls={controls} />
        </>
      )}
      <BuildDriver />
      <Effects />
      <PostFX sky={sky} />
    </>
  );
}

export default function Viewer() {
  const [dpr, setDpr] = useState(1.5);
  return (
    <Canvas
      shadows
      dpr={dpr}
      camera={{ position: [52, 40, 52], fov: 38, near: 0.5, far: 1200 }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false, toneMapping: THREE.NoToneMapping }}
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.75)} />
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}
