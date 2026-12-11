import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Brick } from '../types';
import { brickCenter, getBrickGeometry, meshKey } from './brickGeometry';

const DROP = 3;
const DURATION = 0.3; // seconds
const MAX_ANIMATED_PER_FRAME = 600; // bigger jumps are placed instantly

const opaqueMat = new THREE.MeshPhysicalMaterial({
  roughness: 0.3,
  metalness: 0,
  clearcoat: 0.3,
  clearcoatRoughness: 0.2,
});
const glassMat = new THREE.MeshPhysicalMaterial({
  roughness: 0.08,
  metalness: 0,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  clearcoat: 0.6,
});

interface Slot {
  mesh: number;
  inst: number;
}
interface Anim {
  brick: number;
  t0: number;
}

const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpMat = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const tmpColor = new THREE.Color();

function easeOutBack(t: number, c1 = 1.4): number {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export default function Bricks({ bricks, visibleCount }: { bricks: Brick[]; visibleCount: number }) {
  const visibleRef = useRef(visibleCount);
  visibleRef.current = visibleCount;

  const built = useMemo(() => {
    const groups = new Map<string, number[]>();
    bricks.forEach((b, i) => {
      const k = meshKey(b);
      let arr = groups.get(k);
      if (!arr) groups.set(k, (arr = []));
      arr.push(i);
    });
    const slots: Slot[] = new Array(bricks.length);
    const meshes: THREE.InstancedMesh[] = [];
    for (const idxs of groups.values()) {
      const first = bricks[idxs[0]];
      const glass = first.kind === 'glass';
      const mesh = new THREE.InstancedMesh(getBrickGeometry(first), glass ? glassMat : opaqueMat, idxs.length);
      mesh.castShadow = !glass;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const mi = meshes.length;
      idxs.forEach((bi, inst) => {
        slots[bi] = { mesh: mi, inst };
        mesh.setMatrixAt(inst, ZERO);
        mesh.setColorAt(inst, tmpColor.set(bricks[bi].color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (glass) mesh.renderOrder = 1;
      meshes.push(mesh);
    }
    return { meshes, slots };
  }, [bricks]);

  useEffect(
    () => () => {
      built.meshes.forEach((m) => m.dispose());
    },
    [built],
  );

  const shownRef = useRef(0);
  const animsRef = useRef<Anim[]>([]);
  const builtRef = useRef(built);

  useFrame((state) => {
    const { meshes, slots } = built;
    if (builtRef.current !== built) {
      builtRef.current = built;
      shownRef.current = 0;
      animsRef.current = [];
    }
    const now = state.clock.elapsedTime;
    const target = Math.max(0, Math.min(visibleRef.current, bricks.length));
    let shown = shownRef.current;
    const dirty = new Set<number>();

    const place = (bi: number, yOff: number, s: number) => {
      const b = bricks[bi];
      const slot = slots[bi];
      brickCenter(b, tmpPos);
      tmpPos.y += yOff;
      tmpScale.set(s, s, s);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      meshes[slot.mesh].setMatrixAt(slot.inst, tmpMat);
      dirty.add(slot.mesh);
    };

    if (target > shown) {
      const animate = target - shown <= MAX_ANIMATED_PER_FRAME;
      for (let i = shown; i < target; i++) {
        if (animate) {
          animsRef.current.push({ brick: i, t0: now });
          place(i, DROP, 0.6);
        } else {
          place(i, 0, 1);
        }
      }
      shown = target;
    } else if (target < shown) {
      for (let i = target; i < shown; i++) {
        const slot = slots[i];
        meshes[slot.mesh].setMatrixAt(slot.inst, ZERO);
        dirty.add(slot.mesh);
      }
      animsRef.current = animsRef.current.filter((a) => a.brick < target);
      shown = target;
    }
    shownRef.current = shown;

    const anims = animsRef.current;
    if (anims.length) {
      let w = 0;
      for (let r = 0; r < anims.length; r++) {
        const a = anims[r];
        const t = Math.min(1, (now - a.t0) / DURATION);
        if (t >= 1) {
          place(a.brick, 0, 1);
        } else {
          const p = easeOutBack(t, 1.2);
          const s = 0.6 + 0.4 * easeOutBack(t, 2.2);
          place(a.brick, DROP * (1 - p), s);
          anims[w++] = a;
        }
      }
      anims.length = w;
    }

    dirty.forEach((mi) => {
      meshes[mi].instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group>
      {built.meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </group>
  );
}
