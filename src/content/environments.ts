import type { EnvDef, EnvId } from './types';

/**
 * The eight places. Camera conventions (see engine/camera/rigs.ts):
 *  - orbit: lon 0 faces the sun, so lon ~90 / ~270 sit on the terminators and lon 180 is midnight.
 *    `heading` +90 looks along the horizon toward the sun-side, -90 away from it; `tilt` 1 puts the horizon mid-frame.
 *  - ground: `yaw` is the compass direction of the view in the same angular convention.
 */
export const ENVIRONMENTS: EnvDef[] = [
  {
    id: 'earth',
    name: 'Earth Orbit',
    subtitle: 'four hundred kilometres above home',
    blurb: 'Blue atmosphere, drifting cloud, sunrise over the limb, cities in the dark.',
    music: 'earth',
    glyph: 'radial-gradient(circle at 35% 30%, #cfe6ff 0%, #4f8fe0 28%, #1b4fa8 58%, #06122e 100%)',
    anchor: 'earth',
    viewpoints: [
      { name: 'Sunrise', orbit: { dist: 1.13, lon: 108, lat: 14, heading: 88, tilt: 0.96, fov: 56 } },
      { name: 'The whole Earth', orbit: { dist: 3.5, lon: 28, lat: 14, fov: 42 } },
      { name: 'Above the clouds', orbit: { dist: 1.11, lon: 58, lat: 20, heading: 30, tilt: 0.9, fov: 56 } },
      { name: 'City lights', orbit: { dist: 1.42, lon: 172, lat: 34, heading: 15, tilt: 0.5, fov: 50 } },
      { name: 'Aurora', orbit: { dist: 1.26, lon: 205, lat: -50, heading: 180, tilt: 0.8, fov: 55 } },
      { name: 'Earth and Moon', orbit: { dist: 15, lon: 300, lat: 6, fov: 24, fx: -0.35 } },
      { name: 'Lunar orbit', anchor: 'moon', orbit: { dist: 1.34, lon: 52, lat: 3, heading: 90, tilt: 0.95, fov: 50 } },
    ],
  },
  {
    id: 'moon',
    name: 'Lunar Silence',
    subtitle: 'a still plain beneath the Earth',
    blurb: 'Grey regolith, long shadows, and the Earth hanging over the hills.',
    music: 'moon',
    glyph: 'radial-gradient(circle at 35% 30%, #f4f1ea 0%, #a9a59c 40%, #4d4a45 78%, #151413 100%)',
    anchor: '',
    viewpoints: [
      { name: 'Earth over the plain', ground: { x: 0, z: 0, h: 2.2, yaw: 0, pitch: 5, fov: 55, p: 1 } },
      { name: 'Crater field', ground: { x: -18, z: 26, h: 13, yaw: -58, pitch: -6, fov: 55, p: 1 } },
      { name: 'Long shadows', ground: { x: 10, z: -14, h: 3, yaw: 66, pitch: -3, fov: 58, p: 1 } },
      { name: 'Earth, close', ground: { x: 22, z: 6, h: 5, yaw: 0, pitch: 9, fov: 30, p: 1 } },
    ],
  },
  {
    id: 'mars',
    name: 'Martian Sunset',
    subtitle: 'dusk in the dune fields',
    blurb: 'A red desert under a butterscotch sky, and a sunset that glows blue.',
    music: 'mars',
    glyph: 'radial-gradient(circle at 35% 30%, #ffd9b0 0%, #d97b45 32%, #8a3a1c 66%, #230b05 100%)',
    anchor: '',
    viewpoints: [
      { name: 'Blue sunset', ground: { x: 0, z: 0, h: 2, yaw: 0, pitch: 5, fov: 55 } },
      { name: 'Mesa country', ground: { x: 12, z: -20, h: 14, yaw: 36, pitch: 0, fov: 50 } },
      { name: 'Evening star', ground: { x: -8, z: 10, h: 2.4, yaw: 20, pitch: 12, fov: 46 } },
      { name: 'Over the dunes', ground: { x: 30, z: 30, h: 26, yaw: -24, pitch: -5, fov: 52 } },
    ],
  },
  {
    id: 'jupiter',
    name: "Jupiter's Embrace",
    subtitle: 'above an ocean of storms',
    blurb: 'Vast bands of cloud, slowly turning, wider than worlds.',
    music: 'jupiter',
    glyph: 'radial-gradient(circle at 35% 30%, #fff1dc 0%, #e0b98a 30%, #a8643a 62%, #2a140a 100%)',
    anchor: 'jupiter',
    viewpoints: [
      { name: 'The giant', orbit: { dist: 3.5, lon: 26, lat: 8, fov: 42, fx: 0.08 } },
      { name: 'Cloud tops', orbit: { dist: 1.22, lon: 44, lat: 8, heading: -62, tilt: 0.78, fov: 56 } },
      { name: 'The great storm', orbit: { dist: 1.75, lon: 31, lat: -19, fov: 44 } },
      { name: 'Crescent', orbit: { dist: 4.2, lon: 152, lat: 6, fov: 40, fx: -0.2 } },
    ],
  },
  {
    id: 'saturn',
    name: "Saturn's Serenity",
    subtitle: 'light on the rings',
    blurb: 'Sunlit rings, their shadow on the globe, and a slow orbit around both.',
    music: 'saturn',
    glyph: 'radial-gradient(circle at 35% 30%, #fff6dc 0%, #e6cf9a 34%, #a98a52 66%, #2a2110 100%)',
    anchor: 'saturn',
    viewpoints: [
      { name: 'The rings', orbit: { dist: 5.6, lon: 40, lat: 14, fov: 40 } },
      { name: 'Ring plane', orbit: { dist: 3.1, lon: 64, lat: 1.6, fov: 48, fx: 0.25 } },
      { name: 'Over the pole', orbit: { dist: 5.2, lon: 30, lat: 58, fov: 44 } },
      { name: 'Behind the light', orbit: { dist: 3.4, lon: 157, lat: -7, fov: 52 } },
      { name: 'Among the rings', orbit: { dist: 2.02, lon: 96, lat: 2.2, heading: 90, tilt: 1.1, fov: 55 } },
    ],
  },
  {
    id: 'enceladus',
    name: 'Frozen Sanctuary',
    subtitle: 'the ice plains of Enceladus',
    blurb: 'Glittering ice, geysers on the horizon, and Saturn filling the sky.',
    music: 'enceladus',
    glyph: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #cfe6fb 36%, #7fa6cf 68%, #0f2036 100%)',
    anchor: '',
    viewpoints: [
      { name: 'Saturn in the sky', ground: { x: 0, z: 0, h: 2.2, yaw: -22, pitch: 11, fov: 60 } },
      { name: 'Geysers', ground: { x: -10, z: -12, h: 6, yaw: -82, pitch: 4, fov: 55 } },
      { name: 'The ringed giant', ground: { x: 6, z: 8, h: 3, yaw: 2, pitch: 21, fov: 40 } },
      { name: 'Low on the ice', ground: { x: 14, z: -6, h: 1.5, yaw: -48, pitch: 3, fov: 62 } },
    ],
  },
  {
    id: 'neptune',
    name: 'Blue Frontier',
    subtitle: 'the last planet',
    blurb: 'A deep blue world in the long twilight at the edge of the Sun.',
    music: 'neptune',
    glyph: 'radial-gradient(circle at 35% 30%, #d5e8ff 0%, #5b8cf0 30%, #2440b0 62%, #050a2a 100%)',
    anchor: 'neptune',
    viewpoints: [
      { name: 'Blue world', orbit: { dist: 4, lon: 55, lat: 10, fov: 42, fx: -0.28 } },
      { name: 'Twilight limb', orbit: { dist: 1.9, lon: 118, lat: -12, heading: 90, tilt: 0.45, fov: 50 } },
      { name: 'From afar', orbit: { dist: 15, lon: 140, lat: 18, fov: 36, fx: 0.3, fy: -0.1 } },
    ],
  },
  {
    id: 'infinity',
    name: 'Into Infinity',
    subtitle: 'between the stars',
    blurb: 'Nothing nearby. Starfields, distant nebulae, and all the time in the world.',
    music: 'infinity',
    glyph: 'radial-gradient(circle at 60% 40%, #f0d8ff 0%, #7a4fb0 22%, #23305f 55%, #03040c 100%)',
    anchor: 'void',
    viewpoints: [
      { name: 'Nebula shore', orbit: { dist: 30, lon: 10, lat: 10, fov: 60 } },
      { name: 'The far galaxy', orbit: { dist: 30, lon: 122, lat: -31, fov: 46 } },
      { name: 'Open dark', orbit: { dist: 30, lon: 250, lat: 25, fov: 62 } },
    ],
  },
];

export const ENV = Object.fromEntries(ENVIRONMENTS.map((e) => [e.id, e])) as Record<EnvId, EnvDef>;
