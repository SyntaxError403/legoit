import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import { Environment, Sky, Sparkles, Stars } from '@react-three/drei';
import { EffectComposer, N8AO, Bloom, Vignette, ToneMapping, SMAA } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { SkyType } from '../types';

type EnvPreset = 'city' | 'sunset' | 'night' | 'dawn' | 'park' | 'studio' | 'warehouse' | 'forest' | 'apartment' | 'lobby';

interface SkyCfg {
  bg: string;
  gradTop?: string; // gradient dome (if set)
  gradBottom?: string;
  fog: [string, number, number];
  key: { color: string; intensity: number; pos: [number, number, number] };
  hemi: [string, string, number];
  preset: EnvPreset;
  envIntensity: number;
}

const CFG: Record<SkyType, SkyCfg> = {
  space: {
    bg: '#02030a',
    fog: ['#05081a', 90, 320],
    key: { color: '#dfe8ff', intensity: 3.2, pos: [30, 45, 20] },
    hemi: ['#6b84ff', '#120a1a', 0.35],
    preset: 'night',
    envIntensity: 0.5,
  },
  mars: {
    bg: '#d77a43',
    gradTop: '#c9653a',
    gradBottom: '#f3b07a',
    fog: ['#e0905a', 60, 260],
    key: { color: '#ffd2a0', intensity: 3.4, pos: [-35, 40, 25] },
    hemi: ['#ffb47a', '#6a2a12', 0.55],
    preset: 'sunset',
    envIntensity: 0.45,
  },
  day: {
    bg: '#8cc8ff',
    fog: ['#bfe0ff', 90, 320],
    key: { color: '#fff4e0', intensity: 3.2, pos: [30, 50, 25] },
    hemi: ['#bfe3ff', '#5a6b3a', 0.7],
    preset: 'city',
    envIntensity: 0.45,
  },
  sunset: {
    bg: '#f08a5d',
    gradTop: '#3a2f6b',
    gradBottom: '#ff9a5a',
    fog: ['#e88a6a', 70, 280],
    key: { color: '#ffab6b', intensity: 3.6, pos: [-45, 18, -20] },
    hemi: ['#ff9f7a', '#2a1f4a', 0.55],
    preset: 'sunset',
    envIntensity: 0.55,
  },
  night: {
    bg: '#050a1c',
    gradTop: '#02040e',
    gradBottom: '#16244a',
    fog: ['#0b1430', 70, 280],
    key: { color: '#a9c4ff', intensity: 1.8, pos: [-30, 45, -25] },
    hemi: ['#4d6bb3', '#0a0a18', 0.45],
    preset: 'night',
    envIntensity: 0.4,
  },
  underwater: {
    bg: '#0a4a6e',
    gradTop: '#2a9ac0',
    gradBottom: '#04253d',
    fog: ['#0d5a80', 25, 140],
    key: { color: '#bdf4ff', intensity: 2.4, pos: [10, 60, 10] },
    hemi: ['#6fe0ff', '#05304a', 0.7],
    preset: 'dawn',
    envIntensity: 0.4,
  },
  snow: {
    bg: '#cfdbe8',
    gradTop: '#9db4cf',
    gradBottom: '#eef3f8',
    fog: ['#dde6f0', 50, 240],
    key: { color: '#ffffff', intensity: 2.6, pos: [25, 45, 30] },
    hemi: ['#e8f2ff', '#8aa0b8', 0.9],
    preset: 'city',
    envIntensity: 0.5,
  },
};

function GradientDome({ top, bottom }: { top: string; bottom: string }) {
  const uniforms = useMemo(
    () => ({ top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } }),
    [top, bottom],
  );
  return (
    <mesh scale={350} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
        uniforms={uniforms}
        vertexShader={`varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`}
        fragmentShader={`uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
          void main(){ float h = clamp(vP.y * 1.6 + 0.15, 0.0, 1.0); h = smoothstep(0.0, 1.0, h);
            gl_FragColor = vec4(mix(bottom, top, h), 1.0); }`}
      />
    </mesh>
  );
}

function Mesas({ color }: { color: string }) {
  const items = useMemo(() => {
    const out: Array<{ p: [number, number, number]; r: number; h: number; seg: number; rot: number }> = [];
    let s = 7;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rnd() * 0.2;
      const d = 150 + rnd() * 50;
      const h = 8 + rnd() * 22;
      out.push({ p: [Math.cos(a) * d, h / 2 - 1, Math.sin(a) * d], r: 10 + rnd() * 18, h, seg: 5 + Math.floor(rnd() * 3), rot: rnd() * 6 });
    }
    return out;
  }, []);
  return (
    <group>
      {items.map((m, i) => (
        <mesh key={i} position={m.p} rotation={[0, m.rot, 0]}>
          <cylinderGeometry args={[m.r * 0.7, m.r, m.h, m.seg]} />
          <meshStandardMaterial color={color} roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function ToyClouds() {
  const clouds = useMemo(() => {
    let s = 3;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: 9 }, () => {
      const a = rnd() * Math.PI * 2;
      const d = 60 + rnd() * 70;
      return {
        p: [Math.cos(a) * d, 28 + rnd() * 18, Math.sin(a) * d] as [number, number, number],
        puffs: Array.from({ length: 4 }, (_, j) => ({
          o: [(j - 1.5) * 4 + rnd() * 2, rnd() * 2, rnd() * 3] as [number, number, number],
          r: 3 + rnd() * 3,
        })),
      };
    });
  }, []);
  return (
    <group>
      {clouds.map((c, i) => (
        <group key={i} position={c.p}>
          {c.puffs.map((p, j) => (
            <mesh key={j} position={p.o} scale={[1, 0.65, 1]}>
              <icosahedronGeometry args={[p.r, 1]} />
              <meshStandardMaterial color="#ffffff" roughness={1} flatShading emissive="#dfefff" emissiveIntensity={0.25} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function SceneEnvironment({ sky, groundColor }: { sky: SkyType; groundColor: string }) {
  const c = CFG[sky] ?? CFG.day;
  const ground = useMemo(() => new THREE.Color(groundColor).multiplyScalar(0.72).getStyle(), [groundColor]);

  return (
    <>
      <color attach="background" args={[c.bg]} />
      <fog attach="fog" args={c.fog} />

      {/* lighting */}
      <hemisphereLight args={c.hemi} />
      <ambientLight intensity={0.12} />
      <directionalLight
        key={sky}
        position={c.key.pos}
        color={c.key.color}
        intensity={c.key.intensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={42}
        shadow-camera-bottom={-42}
        shadow-camera-near={1}
        shadow-camera-far={200}
      />
      <Suspense fallback={null}>
        <Environment preset={c.preset} environmentIntensity={c.envIntensity} />
      </Suspense>

      {/* sky dressing */}
      {c.gradTop && c.gradBottom && <GradientDome top={c.gradTop} bottom={c.gradBottom} />}
      {sky === 'day' && (
        <>
          <Sky sunPosition={c.key.pos} turbidity={4} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.85} />
          <ToyClouds />
        </>
      )}
      {sky === 'space' && (
        <>
          <Stars radius={260} depth={60} count={5000} factor={6} saturation={0.4} fade speed={0.4} />
          <group position={[-140, 70, -220]}>
            <mesh>
              <sphereGeometry args={[34, 48, 32]} />
              <meshStandardMaterial color="#3a5bd0" roughness={0.8} emissive="#0c1a55" emissiveIntensity={0.6} fog={false} />
            </mesh>
            <mesh scale={1.08}>
              <sphereGeometry args={[34, 48, 32]} />
              <meshBasicMaterial color="#7fb2ff" transparent opacity={0.25} side={THREE.BackSide} toneMapped={false} fog={false} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh rotation={[1.2, 0.3, 0.2]}>
              <ringGeometry args={[44, 60, 64]} />
              <meshBasicMaterial color="#c8b4ff" transparent opacity={0.35} side={THREE.DoubleSide} fog={false} depthWrite={false} />
            </mesh>
          </group>
          <mesh position={[160, 50, -120]}>
            <sphereGeometry args={[6, 24, 16]} />
            <meshBasicMaterial color="#ffd9a8" toneMapped={false} fog={false} />
          </mesh>
        </>
      )}
      {sky === 'night' && (
        <>
          <Stars radius={260} depth={50} count={3500} factor={5} saturation={0} fade speed={0.3} />
          <mesh position={[-110, 90, -170]}>
            <sphereGeometry args={[11, 32, 20]} />
            <meshBasicMaterial color={new THREE.Color('#fff6dc').multiplyScalar(2.2)} toneMapped={false} fog={false} />
          </mesh>
        </>
      )}
      {sky === 'sunset' && (
        <mesh position={[-200, 30, -90]}>
          <sphereGeometry args={[16, 32, 20]} />
          <meshBasicMaterial color={new THREE.Color('#ffb46b').multiplyScalar(2.5)} toneMapped={false} fog={false} />
        </mesh>
      )}
      {sky === 'mars' && (
        <>
          <Mesas color="#9a4422" />
          <mesh position={[-160, 110, 90]}>
            <sphereGeometry args={[7, 24, 16]} />
            <meshBasicMaterial color={new THREE.Color('#fff0d0').multiplyScalar(2)} toneMapped={false} fog={false} />
          </mesh>
          <Sparkles count={120} scale={[70, 12, 70]} position={[0, 6, 0]} size={2} speed={0.6} color="#ffc08a" opacity={0.5} />
        </>
      )}
      {sky === 'snow' && (
        <Sparkles count={600} scale={[80, 40, 80]} position={[0, 18, 0]} size={4} speed={0.5} color="#ffffff" opacity={0.9} noise={1.5} />
      )}
      {sky === 'underwater' && (
        <>
          <Sparkles count={300} scale={[70, 30, 70]} position={[0, 14, 0]} size={3} speed={0.8} color="#cff6ff" opacity={0.6} />
          <pointLight position={[0, 30, 0]} color="#5fe0ff" intensity={200} distance={90} />
        </>
      )}

      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[200, 64]} />
        <meshStandardMaterial color={ground} roughness={0.9} />
      </mesh>
    </>
  );
}

export function PostFX({ sky }: { sky: SkyType }) {
  const dark = sky === 'space' || sky === 'night' || sky === 'underwater';
  return (
    <EffectComposer multisampling={0}>
      <N8AO halfRes aoRadius={2} intensity={dark ? 2 : 2.6} distanceFalloff={1} quality="performance" />
      <Bloom mipmapBlur luminanceThreshold={dark ? 0.75 : 0.9} luminanceSmoothing={0.2} intensity={dark ? 1.1 : 0.8} />
      <Vignette eskil={false} offset={0.25} darkness={dark ? 0.7 : 0.5} />
      <ToneMapping mode={ToneMappingMode.AGX} />
      <SMAA />
    </EffectComposer>
  );
}
