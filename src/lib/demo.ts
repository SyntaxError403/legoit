import type { BuildSchema } from '../types';
import { PALETTE as P } from '../types';

export const DEMO_SCHEMA: BuildSchema = {
  title: 'Mars Colony Ares-7',
  description: 'A thriving research colony on the red planet: habitat domes, a command HQ, a rocket ready on its pad and a sleek shuttle just landed.',
  environment: { sky: 'mars', groundColor: P.marsRed },
  baseplates: [
    { x: -32, z: -32, w: 32, d: 32, color: P.marsRed },
    { x: 0, z: -32, w: 32, d: 32, color: P.darkOrange },
    { x: -32, z: 0, w: 32, d: 32, color: P.darkOrange },
    { x: 0, z: 0, w: 32, d: 32, color: P.marsRed },
  ],
  structures: [
    { name: 'Command HQ', type: 'box_building', x: -8, z: -29, w: 12, d: 10, height: 5, rotation: 180,
      colors: { primary: P.white, secondary: P.lightGray, accent: P.orange, window: P.trans } },
    { name: 'Habitat Dome Alpha', type: 'dome', x: -29, z: -24, w: 12, d: 12, height: 5,
      colors: { primary: P.white, secondary: P.darkGray, accent: P.orange, window: P.trans } },
    { name: 'Greenhouse Dome', type: 'dome', x: -27, z: -6, w: 10, d: 10, height: 4,
      colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.lime, window: P.sand } },
    { name: 'Lab Dome Beta', type: 'dome', x: 8, z: -27, w: 10, d: 10, height: 4,
      colors: { primary: P.white, secondary: P.darkBlue, accent: P.mediumAzure, window: P.trans } },
    { name: 'Launch Pad', type: 'landing_pad', x: 12, z: 6, w: 16, d: 16, height: 1,
      colors: { primary: P.darkGray, secondary: P.black, accent: P.yellow } },
    { name: 'Ares Rocket', type: 'rocket', x: 15, z: 9, w: 10, d: 10, height: 14,
      colors: { primary: P.white, secondary: P.red, accent: P.darkGray, window: P.trans } },
    { name: 'Shuttle Odyssey', type: 'spaceship', x: -15, z: 11, w: 14, d: 18, height: 4,
      colors: { primary: P.white, secondary: P.lightGray, accent: P.blue, window: P.trans } },
    { name: 'Mars Rover', type: 'rover', x: 3, z: -8, w: 8, d: 6, height: 2, rotation: 90,
      colors: { primary: P.yellow, secondary: P.darkGray, accent: P.black, window: P.trans } },
    { name: 'Deep Space Antenna', type: 'antenna', x: 23, z: -31, w: 8, d: 8, height: 7,
      colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.red } },
    { name: 'Comms Tower', type: 'tower', x: -31, z: 10, w: 6, d: 6, height: 9,
      colors: { primary: P.lightGray, secondary: P.white, accent: P.red, window: P.trans } },
    { name: 'Crystal Field', type: 'crystal', x: 21, z: -12, w: 8, d: 8, height: 4,
      colors: { primary: '#36aebf', secondary: '#aee9ef', accent: '#81007b' } },
    { name: 'Glowing Crystals', type: 'crystal', x: -31, z: 23, w: 7, d: 7, height: 3,
      colors: { primary: '#fc97ac', secondary: '#81007b', accent: '#aee9ef' } },
  ],
  minifigs: [
    { name: 'Commander Vega', x: -2, z: -16, rotation: 0, torso: P.white, legs: P.white, hat: 'space_helmet', hatColor: P.white, accessory: 'flag', pose: 'wave' },
    { name: 'Engineer Tak', x: 10, z: 2, rotation: 45, torso: P.orange, legs: P.darkGray, hat: 'space_helmet', hatColor: P.orange, accessory: 'tool', pose: 'stand' },
    { name: 'Pilot Rhea', x: -4, z: 8, rotation: 200, torso: P.blue, legs: P.blue, hat: 'space_helmet', hatColor: P.blue, accessory: 'jetpack', pose: 'walk' },
    { name: 'Botanist Ivo', x: -14, z: -2, rotation: 270, torso: P.green, legs: P.white, hat: 'space_helmet', hatColor: P.white, accessory: 'tool', pose: 'stand' },
    { name: 'Geologist Nia', x: 19, z: -2, rotation: 120, torso: P.red, legs: P.darkGray, hat: 'space_helmet', hatColor: P.red, accessory: 'tool', pose: 'walk' },
    { name: 'Scientist Okoro', x: 6, z: -14, rotation: 180, torso: P.white, legs: P.darkBlue, hat: 'space_helmet', hatColor: P.white, accessory: 'antenna', pose: 'stand' },
    { name: 'Rookie Pell', x: 8, z: 26, rotation: 30, torso: P.yellow, legs: P.black, hat: 'space_helmet', hatColor: P.yellow, accessory: 'flag', pose: 'wave' },
    { name: 'Security Kade', x: -20, z: 6, rotation: 90, torso: P.darkGray, legs: P.black, hat: 'space_helmet', hatColor: P.black, accessory: 'blaster', pose: 'stand' },
  ],
};

const CASTLE: BuildSchema = {
  title: 'Medieval Castle Village',
  description: 'A stone castle with towers and battlements watching over a little village, a river bridge and orchard trees.',
  environment: { sky: 'day', groundColor: P.green },
  baseplates: [
    { x: -24, z: -24, w: 48, d: 48, color: P.green },
  ],
  structures: [
    { name: 'North Wall', type: 'wall', x: -14, z: -20, w: 24, d: 2, height: 4, colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.darkGray } },
    { name: 'West Tower', type: 'tower', x: -20, z: -22, w: 6, d: 6, height: 7, colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.red, window: P.black } },
    { name: 'East Tower', type: 'tower', x: 10, z: -22, w: 6, d: 6, height: 7, colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.blue, window: P.black } },
    { name: 'Keep', type: 'box_building', x: -6, z: -16, w: 10, d: 8, height: 6, rotation: 180, colors: { primary: P.lightGray, secondary: P.darkGray, accent: P.red, window: P.black } },
    { name: 'Bakery', type: 'box_building', x: -20, z: 4, w: 8, d: 6, height: 3, colors: { primary: P.tan, secondary: P.reddishBrown, accent: P.red, window: P.trans } },
    { name: 'Blacksmith', type: 'box_building', x: 4, z: 6, w: 8, d: 6, height: 3, colors: { primary: P.white, secondary: P.brown, accent: P.darkRed, window: P.trans } },
    { name: 'Stone Bridge', type: 'bridge', x: -4, z: 16, w: 6, d: 8, height: 2, colors: { primary: P.darkGray, secondary: P.lightGray, accent: P.brown } },
    { name: 'Old Oak', type: 'tree', x: 14, z: 12, w: 6, d: 6, height: 6, colors: { primary: P.green, secondary: '#4b9f4a', accent: P.red } },
    { name: 'Apple Tree', type: 'tree', x: -20, z: 14, w: 5, d: 5, height: 5, colors: { primary: P.green, secondary: P.lime, accent: P.red } },
  ],
  minifigs: [
    { name: 'Knight', x: 0, z: 0, rotation: 0, torso: P.lightGray, legs: P.darkGray, hat: 'helmet', hatColor: P.lightGray, accessory: 'flag', pose: 'stand' },
    { name: 'Queen', x: -2, z: -4, rotation: 10, torso: P.purple, legs: P.purple, hat: 'crown', hatColor: P.yellow, pose: 'wave' },
    { name: 'Baker', x: -14, z: 12, rotation: 180, torso: P.white, legs: P.tan, hat: 'cap', hatColor: P.white, accessory: 'tool' },
    { name: 'Smith', x: 10, z: 14, rotation: 200, torso: P.reddishBrown, legs: P.black, hat: 'hair', hatColor: P.brown, accessory: 'tool', pose: 'walk' },
  ],
};

export const DEMO_SCHEMAS: Record<string, BuildSchema> = {
  'Mars colony with a spaceship': DEMO_SCHEMA,
  'Medieval castle village': CASTLE,
};
