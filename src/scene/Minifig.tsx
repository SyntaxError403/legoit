import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Minifig as MinifigT, HatType } from '../types';

const YELLOW = '#f2cd37';
const R = 0.3; // plastic roughness

// ---- shared geometry (module level, built once) ----
const torsoGeo = (() => {
  // trapezoid: bottom 1.56 wide, top 1.1 wide, 1.25 tall, 0.8 deep (centered)
  const g = new THREE.BoxGeometry(1.56, 1.25, 0.8);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) p.setX(i, p.getX(i) * (1.1 / 1.56));
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
})();

// Y layout (feet at 0)
const LEG_TOP = 1.2;
const HIP_Y = 1.35;
const TORSO_Y = 2.125; // center (1.5..2.75)
const SHOULDER_Y = 2.55;
const HEAD_Y = 3.28; // center (2.86..3.71)

function Plastic({ color, metal = 0 }: { color: string; metal?: number }) {
  return <meshStandardMaterial color={color} roughness={R} metalness={metal} />;
}

function Hand() {
  return (
    <mesh rotation={[Math.PI / 2, 0, Math.PI * 0.3]} castShadow>
      <torusGeometry args={[0.14, 0.07, 8, 16, Math.PI * 1.6]} />
      <Plastic color={YELLOW} />
    </mesh>
  );
}

function Hat({ type, color }: { type: HatType; color?: string }) {
  switch (type) {
    case 'space_helmet':
      return (
        <group position={[0, HEAD_Y, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.66, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.68]} />
            <meshStandardMaterial color={color ?? '#f4f4f4'} roughness={0.25} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, -0.42, 0]} castShadow>
            <cylinderGeometry args={[0.6, 0.62, 0.14, 24]} />
            <Plastic color={color ?? '#f4f4f4'} />
          </mesh>
          {/* visor */}
          <mesh scale={1.04}>
            <sphereGeometry args={[0.66, 28, 18, Math.PI / 2 - 1.0, 2.0, 0.55, 1.15]} />
            <meshStandardMaterial
              color="#5fb4ff"
              roughness={0.04}
              metalness={0.3}
              transparent
              opacity={0.5}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      );
    case 'helmet':
      return (
        <group position={[0, HEAD_Y + 0.05, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.56, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={color ?? '#6c6e68'} roughness={0.25} metalness={0.4} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.55, 0.05, 8, 28]} />
            <Plastic color={color ?? '#6c6e68'} metal={0.4} />
          </mesh>
        </group>
      );
    case 'cap':
      return (
        <group position={[0, HEAD_Y + 0.3, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.49, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Plastic color={color ?? '#c91a09'} />
          </mesh>
          <mesh position={[0, 0.02, 0.45]} scale={[1, 1, 0.75]} castShadow>
            <cylinderGeometry args={[0.38, 0.38, 0.05, 20, 1, false, -Math.PI / 2, Math.PI]} />
            <Plastic color={color ?? '#c91a09'} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <sphereGeometry args={[0.06, 8, 6]} />
            <Plastic color={color ?? '#c91a09'} />
          </mesh>
        </group>
      );
    case 'hair':
      return (
        <group position={[0, HEAD_Y + 0.12, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.52, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={color ?? '#583927'} roughness={0.45} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, -0.25, -0.22]} castShadow>
            <boxGeometry args={[0.9, 0.55, 0.3]} />
            <meshStandardMaterial color={color ?? '#583927'} roughness={0.45} />
          </mesh>
        </group>
      );
    case 'hard_hat':
      return (
        <group position={[0, HEAD_Y + 0.25, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.52, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Plastic color={color ?? YELLOW} />
          </mesh>
          <mesh castShadow>
            <cylinderGeometry args={[0.72, 0.72, 0.06, 28]} />
            <Plastic color={color ?? YELLOW} />
          </mesh>
          <mesh position={[0, 0.3, 0]} scale={[0.25, 1, 1.05]}>
            <sphereGeometry args={[0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Plastic color={color ?? YELLOW} />
          </mesh>
        </group>
      );
    case 'crown': {
      const gold = color ?? '#e8b923';
      return (
        <group position={[0, HEAD_Y + 0.5, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.47, 0.45, 0.22, 24, 1, true]} />
            <meshStandardMaterial color={gold} roughness={0.2} metalness={0.85} side={THREE.DoubleSide} />
          </mesh>
          {Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.sin(a) * 0.45, 0.2, Math.cos(a) * 0.45]} castShadow>
                <coneGeometry args={[0.09, 0.2, 6]} />
                <meshStandardMaterial color={gold} roughness={0.2} metalness={0.85} />
              </mesh>
            );
          })}
          <mesh position={[0, 0, 0.47]}>
            <sphereGeometry args={[0.07, 10, 8]} />
            <meshStandardMaterial color="#c91a09" emissive="#c91a09" emissiveIntensity={0.6} roughness={0.1} />
          </mesh>
        </group>
      );
    }
    default:
      return null;
  }
}

function HandAccessory({ type }: { type: MinifigT['accessory'] }) {
  switch (type) {
    case 'tool':
      return (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh position={[0, 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.05, 0.7, 8]} />
            <Plastic color="#1b1b1b" />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow>
            <boxGeometry args={[0.35, 0.12, 0.12]} />
            <Plastic color="#a0a5a9" metal={0.7} />
          </mesh>
        </group>
      );
    case 'flag':
      return (
        <group position={[0, 0.6, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.04, 0.04, 2.6, 8]} />
            <Plastic color="#a0a5a9" metal={0.5} />
          </mesh>
          <mesh position={[0, 1.3, 0]}>
            <sphereGeometry args={[0.07, 8, 6]} />
            <Plastic color={YELLOW} metal={0.6} />
          </mesh>
          <mesh position={[0, 0.95, 0.42]} castShadow>
            <boxGeometry args={[0.03, 0.55, 0.8]} />
            <Plastic color="#c91a09" />
          </mesh>
        </group>
      );
    case 'blaster':
      return (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh position={[0, 0.0, 0.08]} castShadow>
            <boxGeometry args={[0.12, 0.25, 0.14]} />
            <Plastic color="#1b1b1b" />
          </mesh>
          <mesh position={[0, 0.25, 0.18]} castShadow>
            <boxGeometry args={[0.14, 0.45, 0.16]} />
            <Plastic color="#6c6e68" />
          </mesh>
          <mesh position={[0, 0.5, 0.18]}>
            <cylinderGeometry args={[0.04, 0.04, 0.08, 8]} />
            <meshStandardMaterial color="#ff3b1f" emissive="#ff3b1f" emissiveIntensity={3} toneMapped={false} />
          </mesh>
        </group>
      );
    default:
      return null;
  }
}

export default function Minifig({ fig, y, visible }: { fig: MinifigT; y: number; visible: boolean }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const popStart = useRef<number | null>(null);
  const wasVisible = useRef(false);
  const seed = useMemo(() => (Math.abs(fig.x * 13.7 + fig.z * 7.1) % 10) + fig.name.length, [fig.x, fig.z, fig.name]);

  const pose = fig.pose ?? 'stand';
  const acc = fig.accessory ?? 'none';
  const headColor = fig.head ?? YELLOW;

  useFrame((state) => {
    const g = root.current;
    if (!g) return;
    const t = state.clock.elapsedTime + seed;
    if (visible && !wasVisible.current) popStart.current = state.clock.elapsedTime;
    wasVisible.current = visible;
    g.visible = visible;
    if (!visible) return;

    // pop-in: drop from above + scale bounce (~400ms)
    let dropY = 0;
    let s = 1;
    if (popStart.current !== null) {
      const k = Math.min(1, (state.clock.elapsedTime - popStart.current) / 0.42);
      const fall = 1 - k * k; // accelerate down
      dropY = fall * 5;
      // squash/stretch bounce near landing
      s = k < 1 ? 0.6 + 0.4 * k + Math.sin(k * Math.PI) * 0.25 : 1;
      if (k >= 1) popStart.current = null;
    }
    g.position.y = y + dropY;
    g.scale.setScalar(s);

    // idle bob + look around
    if (body.current) body.current.position.y = Math.sin(t * 2) * 0.025;
    if (head.current) head.current.rotation.y = Math.sin(t * 0.6) * 0.35 * Math.max(0, Math.sin(t * 0.23));

    if (armL.current && armR.current) {
      if (pose === 'wave') {
        armR.current.rotation.set(0, 0, 2.5 + Math.sin(t * 8) * 0.35);
        armL.current.rotation.set(-0.3, 0, -0.15);
      } else if (pose === 'walk') {
        armR.current.rotation.set(Math.sin(t * 5) * 0.5, 0, 0.12);
        armL.current.rotation.set(-Math.sin(t * 5) * 0.5, 0, -0.12);
      } else {
        armR.current.rotation.set(-0.35 + Math.sin(t * 1.3) * 0.05, 0, 0.12);
        armL.current.rotation.set(-0.2 - Math.sin(t * 1.1) * 0.05, 0, -0.12);
      }
    }
    if (legL.current && legR.current) {
      const sw = pose === 'walk' ? Math.sin(t * 5) * 0.45 : 0;
      legL.current.rotation.x = sw;
      legR.current.rotation.x = -sw;
    }
  });

  return (
    <group
      ref={root}
      position={[fig.x, y, fig.z]}
      rotation={[0, THREE.MathUtils.degToRad(fig.rotation), 0]}
      visible={false}
    >
      {/* legs */}
      {[-1, 1].map((side) => (
        <group key={side} ref={side < 0 ? legL : legR} position={[side * 0.39, LEG_TOP, 0]}>
          <mesh position={[0, -0.6, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.74, 1.2, 0.8]} />
            <Plastic color={fig.legs} />
          </mesh>
          <mesh position={[0, -1.12, 0.1]} castShadow>
            <boxGeometry args={[0.74, 0.16, 0.82]} />
            <Plastic color={fig.legs} />
          </mesh>
        </group>
      ))}

      <group ref={body}>
        {/* hip */}
        <mesh position={[0, HIP_Y, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.56, 0.3, 0.8]} />
          <Plastic color={fig.legs} />
        </mesh>
        {/* torso */}
        <mesh geometry={torsoGeo} position={[0, TORSO_Y, 0]} castShadow receiveShadow>
          <Plastic color={fig.torso} />
        </mesh>
        {/* torso print: simple emblem */}
        <mesh position={[0, TORSO_Y + 0.15, 0.405]}>
          <circleGeometry args={[0.2, 20]} />
          <meshStandardMaterial color="#f4f4f4" roughness={0.4} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
        <mesh position={[0, TORSO_Y + 0.15, 0.41]}>
          <circleGeometry args={[0.11, 16]} />
          <meshStandardMaterial color="#c91a09" roughness={0.4} polygonOffset polygonOffsetFactor={-2} />
        </mesh>

        {/* arms */}
        {[-1, 1].map((side) => (
          <group key={side} ref={side < 0 ? armL : armR} position={[side * 0.66, SHOULDER_Y, 0]}>
            <group rotation={[0, 0, side * 0.12]}>
              <mesh position={[side * 0.1, -0.4, 0.05]} rotation={[0.2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.18, 0.21, 0.9, 12]} />
                <Plastic color={fig.torso} />
              </mesh>
              <mesh position={[side * 0.1, -0.88, 0.16]} castShadow>
                <cylinderGeometry args={[0.08, 0.08, 0.16, 10]} />
                <Plastic color={YELLOW} />
              </mesh>
              <group position={[side * 0.1, -1.02, 0.2]}>
                <Hand />
                {side > 0 && <HandAccessory type={acc} />}
              </group>
            </group>
          </group>
        ))}

        {/* neck */}
        <mesh position={[0, 2.8, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.12, 14]} />
          <Plastic color={headColor} />
        </mesh>

        {/* head */}
        <group ref={head}>
          <mesh position={[0, HEAD_Y, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.45, 0.45, 0.85, 28]} />
            <Plastic color={headColor} />
          </mesh>
          <mesh position={[0, HEAD_Y + 0.5, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.25, 0.16, 18]} />
            <Plastic color={headColor} />
          </mesh>
          {/* face */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.15, HEAD_Y + 0.1, 0.44]} scale={[1, 1.3, 0.5]}>
              <sphereGeometry args={[0.05, 10, 8]} />
              <meshStandardMaterial color="#111" roughness={0.2} />
            </mesh>
          ))}
          <mesh position={[0, HEAD_Y - 0.08, 0.43]} rotation={[0, 0, Math.PI + 0.55]}>
            <torusGeometry args={[0.16, 0.025, 6, 16, Math.PI - 1.1]} />
            <meshStandardMaterial color="#111" roughness={0.2} />
          </mesh>
          <Hat type={fig.hat} color={fig.hatColor} />
          {acc === 'antenna' && (
            <group position={[0.3, HEAD_Y + 0.4, -0.2]}>
              <mesh position={[0, 0.5, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 1, 6]} />
                <Plastic color="#1b1b1b" />
              </mesh>
              <mesh position={[0, 1.02, 0]}>
                <sphereGeometry args={[0.08, 10, 8]} />
                <meshStandardMaterial color="#ff3b1f" emissive="#ff3b1f" emissiveIntensity={3} toneMapped={false} />
              </mesh>
            </group>
          )}
        </group>

        {/* jetpack */}
        {acc === 'jetpack' && (
          <group position={[0, TORSO_Y + 0.1, -0.6]}>
            <mesh castShadow>
              <boxGeometry args={[0.9, 0.9, 0.3]} />
              <Plastic color="#a0a5a9" metal={0.5} />
            </mesh>
            {[-1, 1].map((s) => (
              <group key={s} position={[s * 0.3, 0, -0.18]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.18, 0.18, 1.1, 14]} />
                  <Plastic color={fig.torso} />
                </mesh>
                <mesh position={[0, -0.62, 0]}>
                  <coneGeometry args={[0.15, 0.25, 12, 1, true]} />
                  <Plastic color="#1b1b1b" />
                </mesh>
                <mesh position={[0, -0.85, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[0.12, 0.35, 10]} />
                  <meshStandardMaterial color="#ff8a1f" emissive="#ff7a00" emissiveIntensity={4} toneMapped={false} transparent opacity={0.85} />
                </mesh>
              </group>
            ))}
          </group>
        )}
      </group>
    </group>
  );
}
