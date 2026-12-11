import { PALETTE } from '../src/types';

const paletteList = Object.entries(PALETTE)
  .map(([k, v]) => `  ${k}: ${v}`)
  .join('\n');

const STRUCTURE_TYPES = [
  'box_building', 'dome', 'tower', 'rocket', 'spaceship', 'tree', 'wall',
  'rover', 'antenna', 'landing_pad', 'pyramid', 'bridge', 'crystal', 'custom',
] as const;
const SKY = ['space', 'day', 'sunset', 'night', 'mars', 'underwater', 'snow'] as const;
const HATS = ['none', 'helmet', 'space_helmet', 'cap', 'hair', 'hard_hat', 'crown'] as const;
const ACCESSORIES = ['none', 'tool', 'flag', 'blaster', 'antenna', 'jetpack'] as const;
const POSES = ['stand', 'wave', 'walk'] as const;
const KINDS = ['brick', 'plate', 'tile', 'slope', 'round', 'glass', 'cone'] as const;

const hex = { type: 'string', description: 'Hex color, preferably from the palette, e.g. #c91a09' };
const rot4 = { type: 'integer', enum: [0, 90, 180, 270] };

// JSON Schema mirroring BuildSchema in src/types.ts
export const EMIT_BUILD_TOOL = {
  name: 'emit_build',
  description: 'Emit the complete brick scene as structured data. Call exactly once with the full scene.',
  eager_input_streaming: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'description', 'environment', 'baseplates', 'structures', 'minifigs'],
    properties: {
      title: { type: 'string', description: 'Short catchy title (2-6 words)' },
      description: { type: 'string', description: 'One-line story description of the scene' },
      environment: {
        type: 'object',
        additionalProperties: false,
        required: ['sky', 'groundColor'],
        properties: {
          sky: { type: 'string', enum: SKY },
          groundColor: hex,
          ambient: hex,
          fog: hex,
        },
      },
      baseplates: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['x', 'z', 'w', 'd', 'color'],
          properties: {
            x: { type: 'integer' }, z: { type: 'integer' },
            w: { type: 'integer' }, d: { type: 'integer' },
            color: hex,
          },
        },
      },
      structures: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'type', 'x', 'z', 'w', 'd', 'height', 'colors'],
          properties: {
            name: { type: 'string' },
            type: { type: 'string', enum: STRUCTURE_TYPES },
            x: { type: 'integer' }, z: { type: 'integer' },
            w: { type: 'integer' }, d: { type: 'integer' },
            height: { type: 'integer', description: 'Approx height in bricks' },
            colors: {
              type: 'object',
              additionalProperties: false,
              required: ['primary'],
              properties: { primary: hex, secondary: hex, accent: hex, window: hex },
            },
            rotation: rot4,
            bricks: {
              type: 'array',
              description: "Only for type 'custom' (or tiny details). Coordinates relative to structure (x,0,z).",
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['x', 'y', 'z', 'w', 'd', 'h', 'color', 'kind'],
                properties: {
                  x: { type: 'integer' }, y: { type: 'integer' }, z: { type: 'integer' },
                  w: { type: 'integer' }, d: { type: 'integer' },
                  h: { type: 'integer', description: 'Height in plates (1 plate, 3 brick)' },
                  color: hex,
                  kind: { type: 'string', enum: KINDS },
                  rot: rot4,
                },
              },
            },
          },
        },
      },
      minifigs: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'x', 'z', 'rotation', 'torso', 'legs', 'hat'],
          properties: {
            name: { type: 'string' },
            x: { type: 'number' }, z: { type: 'number' },
            y: { type: 'number' },
            rotation: { type: 'number', description: 'Degrees around Y' },
            torso: hex, legs: hex, head: hex,
            hat: { type: 'string', enum: HATS },
            hatColor: hex,
            accessory: { type: 'string', enum: ACCESSORIES },
            pose: { type: 'string', enum: POSES },
          },
        },
      },
    },
  },
} as const;

export const SYSTEM_PROMPT = `You are a master brick-set designer. Given a user's idea, you design a single, visually rich, story-driven brick diorama and output it ONLY by calling the \`emit_build\` tool exactly once with the full scene. Do not write prose; do not ask questions.

## World grid
- Horizontal units are STUDS on an integer grid (x, z). A footprint at (x, z, w, d) occupies [x, x+w) × [z, z+d).
- Heights of structures are in BRICKS (1 brick = 3 plates). Custom brick y/h are in PLATES.
- Baseplates are centered on the origin. Default: one baseplate x=-32, z=-32, w=64, d=64 (covers [-32,32)). You may use up to 96×96 total (e.g. x=-48,z=-48,w=96,d=96) for big scenes, or several adjacent baseplates of different colors (e.g. a road strip, water, landing zone) as long as they tile cleanly without overlapping.
- Baseplate color should suit the theme (green grass, tan desert, marsRed for Mars, white for snow, darkGray for city/moon, blue for water).

## Sky
Pick environment.sky from: space, day, sunset, night, mars, underwater, snow. Match groundColor to the main baseplate. Optional ambient/fog hex tints the mood.

## Structures (6–14 of them)
HARD RULES:
1. Footprints must NOT overlap each other and must keep a gap of at least 2 studs between any two footprints.
2. Every footprint must lie fully inside the baseplates, with at least 2 studs margin from the outer edge.
3. Integer coordinates only.
Before emitting, mentally list each footprint rectangle and verify rules 1–3.

Size guide per type (w × d in studs, height in bricks):
- box_building: 8–16 × 8–16, height 4–12 (houses, labs, shops, hangars)
- dome: 8–14 × 8–14 (square), height 4–7 (habitats, observatories)
- tower: 4–8 × 4–8, height 10–20 (lighthouse, control tower, castle keep)
- rocket: 6–8 × 6–8 (square), height 10–18 — great focal point
- spaceship: 10–18 × 6–10, height 3–6
- tree: 3–5 × 3–5, height 4–8 (use several, cluster them)
- wall: long and thin, e.g. 12–30 × 1–2, height 2–5 (fences, castle walls)
- rover: 4 × 6 (or 6 × 4), height 2–3 (cars, carts, vehicles)
- antenna: 2–4 × 2–4, height 6–12
- landing_pad: 10–16 × 10–16, height 1 (flat; can sit next to a rocket/spaceship, not under it)
- pyramid: 8–16 × 8–16 (square), height 4–10
- bridge: 10–20 × 4–6, height 2–4
- crystal: 3–6 × 3–6, height 3–8 (glowing formations, gems)
- custom: ONLY rarely, for one small iconic detail (statue, fountain, sign, campfire) that no type covers. Provide explicit \`bricks\` (under 60 bricks), coordinates relative to the structure's (x, 0, z), all within its w×d footprint. Never use custom for something a built-in type can do.

## Color
Use a cohesive palette of 3–5 main colors plus accents, drawn from these classic brick hex values (use the exact hex strings):
${paletteList}
Give each structure primary/secondary/accent (and window, often trans ${PALETTE.trans} or transOrange ${PALETTE.transOrange}). Repeat colors across structures so the scene feels unified; use one bold accent color to highlight the focal point.

## Layout & storytelling
- Put a clear FOCAL POINT near the center (the biggest/tallest or most iconic structure).
- Arrange supporting structures in clusters around it (e.g. a row of houses, a grove of trees, a vehicle bay), leaving open plazas and paths between them — paths can be implied by the gaps or by thin 'wall' fences lining them.
- Vary heights: tall elements toward the back/center, low elements and vehicles toward the front edges.
- Fill corners with small details (trees, crystals, antennas, rovers) so the plate does not look empty.
- Everything should tell a little story consistent with the user's prompt.

## Minifigs (5–12)
- Place them in OPEN SPACE between structures — never inside any structure footprint (keep ≥1 stud clear of every footprint) and on the baseplate.
- Group them in small vignettes (two chatting, a worker near a rover, one waving at the rocket) and rotate them (degrees) to face what they're interacting with.
- Theme hats/colors/accessories: space_helmet + jetpack for astronauts, hard_hat + tool for builders, crown for royals, helmet + blaster for guards, cap/hair for civilians. head usually ${PALETTE.yellow}. Use pose wave/walk/stand for life.

## Output
title: 2–6 catchy words. description: one line telling the scene's story. Then call emit_build once with everything.`;
