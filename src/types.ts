// ============ SHARED CONTRACT — all agents code against this. Do not change shapes without coordinating. ============
// Units: 1 stud = 1 world unit horizontally (x,z). Vertical unit = 1 PLATE = 0.4 world units.
// A standard brick is h=3 plates (1.2 world units). Studs are at integer grid cells.
// Brick (x,z) = min corner cell in studs; brick occupies [x, x+w) x [z, z+d). y = bottom in plates.

export const PLATE_H = 0.4;
export const STUD_R = 0.3;
export const STUD_H = 0.17;

export type BrickKind = 'brick' | 'plate' | 'tile' | 'slope' | 'round' | 'glass' | 'cone';

export interface Brick {
  id: number;
  x: number; y: number; z: number; // studs / plates
  w: number; d: number; h: number; // h in plates (1 = plate, 3 = brick)
  color: string;                    // hex like '#c91a09'
  kind: BrickKind;
  structure: string;                // structure name it belongs to (for UI log)
  step: number;                     // global build order (0..N-1), assigned by assembler
  rot?: 0 | 90 | 180 | 270;         // for slopes: direction the slope faces down
}

export type StructureType =
  | 'box_building' | 'dome' | 'tower' | 'rocket' | 'spaceship' | 'tree' | 'wall'
  | 'rover' | 'antenna' | 'landing_pad' | 'pyramid' | 'bridge' | 'crystal' | 'custom';

export interface Structure {
  name: string;
  type: StructureType;
  x: number; z: number;             // footprint min corner in studs (world grid, baseplates span around origin)
  w: number; d: number;             // footprint size in studs
  height: number;                   // approx height in bricks (1 brick = 3 plates)
  colors: { primary: string; secondary?: string; accent?: string; window?: string };
  rotation?: 0 | 90 | 180 | 270;
  // for type 'custom' (or extra detail): bricks relative to (x, 0, z)
  bricks?: Array<Omit<Brick, 'id' | 'step' | 'structure'>>;
}

export type HatType = 'none' | 'helmet' | 'space_helmet' | 'cap' | 'hair' | 'hard_hat' | 'crown';

export interface Minifig {
  name: string;
  x: number; z: number;             // studs (world). y is auto (stands on top of whatever is there, default baseplate top)
  y?: number;                       // optional plates override
  rotation: number;                 // degrees around Y
  torso: string; legs: string; head?: string; hat: HatType; hatColor?: string;
  accessory?: 'none' | 'tool' | 'flag' | 'blaster' | 'antenna' | 'jetpack';
  pose?: 'stand' | 'wave' | 'walk';
}

export interface Baseplate { x: number; z: number; w: number; d: number; color: string }

export type SkyType = 'space' | 'day' | 'sunset' | 'night' | 'mars' | 'underwater' | 'snow';

export interface BuildSchema {
  title: string;
  description: string;
  environment: { sky: SkyType; groundColor: string; ambient?: string; fog?: string };
  baseplates: Baseplate[];
  structures: Structure[];
  minifigs: Minifig[];
}

// Output of assembler: everything needed to render + animate
export interface AssembledBuild {
  schema: BuildSchema;
  bricks: Brick[];        // sorted by step; baseplates are bricks too (kind 'plate', h=1, structure 'Baseplate')
  // index into bricks at which each structure starts, for UI log
  sections: Array<{ name: string; start: number; end: number }>;
}

// Classic brick palette (hex) – use these for good-looking results
export const PALETTE = {
  red: '#c91a09', blue: '#0055bf', yellow: '#f2cd37', green: '#237841', white: '#f4f4f4',
  black: '#1b1b1b', lightGray: '#a0a5a9', darkGray: '#6c6e68', tan: '#e4cd9e', darkTan: '#958a73',
  orange: '#fe8a18', brown: '#583927', reddishBrown: '#582a12', darkRed: '#720e0f', lime: '#bbe90b',
  darkBlue: '#0a3463', mediumAzure: '#36aebf', trans: '#aee9ef', transOrange: '#f8b17e', pink: '#fc97ac',
  purple: '#81007b', sand: '#a0bcac', darkOrange: '#a95500', marsRed: '#a83d15', olive: '#9b9a5a',
} as const;
