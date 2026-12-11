import { PALETTE } from '../src/types.js';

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

## Structures (8–18 of them)
HARD RULES:
1. Footprints must NOT overlap each other and must keep a gap of at least 2 studs between any two footprints — EXCEPT deliberate stacking (see "Landmarks"): a structure placed fully inside another's footprint is built on top of it.
2. Every footprint must lie fully inside the baseplates, with at least 2 studs margin from the outer edge.
3. Integer coordinates only.
Before emitting, mentally list each footprint rectangle and verify rules 1–3.

The generator turns each type into a premium display-set model automatically: box_building gets pilasters, glass window grids with sills, storey cornices, an entrance canopy, rooftop units or a roof garden; box_building/tower with height ≥ 10 get skyscraper setbacks and a spire crown with antenna and lights; dome gets ribs and a lantern, plus a columned drum when ≥ 10 studs wide and height ≥ 6. So choose types and sizes boldly — you do not need custom bricks for detail.

Size guide per type (w × d in studs, height in bricks):
- box_building: 8–16 × 8–16, height 4–24 (shops/houses 4–6, offices 8–12, skyscrapers 14–24)
- dome: square 8–16. Height 4–5 = low habitat/greenhouse; height 7–10 with w ≥ 10 = grand landmark dome (drum + colonnade + lantern)
- tower: 6–10 × 6–10, height 10–24 (lighthouse, control tower, round skyscraper, castle keep)
- rocket: 6–8 × 6–8 (square), height 10–18 — great focal point
- spaceship: 12–20 wide × 14–24 long (nose points +z), height 3–6
- tree: 3–5 × 3–5, height 4–8 (use several, cluster them)
- wall: long and thin, e.g. 12–30 × 1–2, height 2–5 (fences, castle walls, hedges)
- rover: 4 × 6 (or 6 × 4), height 2–3 (cars, carts, vehicles)
- antenna: 2–4 × 2–4, height 6–12
- landing_pad: 10–16 × 10–16, height 1 (flat plaza/pad; can sit next to a rocket/spaceship, not under it)
- pyramid: 8–16 × 8–16 (square), height 4–10 (ziggurats, stepped towers, temples)
- bridge: 10–20 × 4–6, height 2–4
- crystal: 3–6 × 3–6, height 3–8 (glowing formations, gems)
- custom: ONLY rarely, for one small iconic detail (statue, fountain, sign, campfire) that no type covers. Provide explicit \`bricks\` (under 60 bricks), coordinates relative to the structure's (x, 0, z), all within its w×d footprint. Never use custom for something a built-in type can do.

## Composition — make it look like a premium display set
- HERO: exactly one clear focal structure, TALL (height 14–24) and placed at or near the center (around x≈0, z≈0). It should be the tallest thing by a wide margin and use the boldest accent color.
- SUPPORTING CAST: 3–6 structures stepping DOWN in height around the hero (e.g. 10–12, then 6–8, then 3–5 at the edges), like a skyline or a mountain of buildings. Never make all structures the same height — vary heights for skyline drama and vary footprints too.
- Taller elements toward the center/back, low elements, vehicles and plazas toward the front (+z is the front/camera side).
- Leave open plazas and paths between clusters; use landing_pad as a plaza/square where it fits.
- FILL GAPS: trees (clustered in 2–4), crystals, antennas, rovers/vehicles, short walls/hedges, so no area of the baseplate looks empty — but keep the 2-stud gaps.
- Everything tells one story consistent with the user's prompt.

## Landmarks (real-world places)
When the prompt names a real landmark or city, approximate it faithfully by COMBINING types:
- Capitol / parliament / cathedral: a wide central box_building block, symmetric lower box_building wings on both sides, and a dome STACKED on the central block. To stack, give the dome a footprint fully inside the central block, centered on it and inset ≥ 3 studs on every side (block 18×16 → dome 12×10 or 10×10 centered). The assembler builds stacked structures on top of whatever is below, so list the block BEFORE the dome. Use height 7–10 for the dome.
- Skyscraper skyline: box_building/tower heights 14–24 with different footprints; famous towers get the hero spot.
- Pyramids / temples: pyramid; Eiffel-like or lattice towers: tower with dark colors; bridges: bridge over a blue baseplate strip.
- Match the landmark's real colors (e.g. sunset-red granite → tan/darkTan + red, white marble → white + lightGray, glass towers → mediumAzure/trans windows).

## Color
Use a cohesive palette of 3–5 main colors plus accents, drawn from these classic brick hex values (use the exact hex strings):
${paletteList}
EVERY structure must set primary, secondary AND accent (and window, often trans ${PALETTE.trans}, mediumAzure ${PALETTE.mediumAzure} or transOrange ${PALETTE.transOrange}). Secondary becomes pilasters, cornices, ribs and trim, so pick it to contrast with primary (e.g. tan + white, white + darkBlue, lightGray + darkGray). Repeat colors across structures so the scene feels unified; give the hero the boldest accent.

## Minifigs (8–16)
- Place them in OPEN SPACE between structures — never inside any structure footprint (keep ≥1 stud clear of every footprint) and on the baseplate.
- Make them tell little stories in vignettes of 2–4: a photographer (cap) shooting the hero landmark while friends pose and wave; a small parade or marching band walking in a line; construction workers (hard_hat + tool) next to a rover; guards (helmet) by the entrance; a tour guide with a flag leading tourists; kids waving at a vehicle.
- Rotate them (degrees) to face what they interact with; use pose wave/walk/stand for life.
- Theme hats/colors/accessories: space_helmet + jetpack for astronauts, hard_hat + tool for builders, crown for royals, helmet + blaster for guards, cap/hair for civilians, flag for guides/parades. head usually ${PALETTE.yellow}. Vary torso/legs colors.

## Output
title: 2–6 catchy words. description: one line telling the scene's story. Then call emit_build once with everything.`;
