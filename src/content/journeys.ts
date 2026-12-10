import type { Journey } from './types';

/**
 * Journeys are sequences of shots. Within a shot the camera follows a spline through the keys;
 * between shots it either dips through black (new place, title card) or cross-blends (same place).
 * A field left out of a key is simply interpolated between the keys that do give it. See environments.ts for conventions.
 */

const beyondEarth: Journey = {
  id: 'beyond-earth',
  name: 'Beyond Earth',
  tagline: 'From the edge of the sky to a pale blue dot',
  description: 'Rise from low orbit at sunrise, watch the whole Earth come into view, pass behind the Moon, and keep going until home is a single point of light.',
  // The camera always travels "forward" (heading ~90, longitude decreasing), so it never has to roll or turn back.
  shots: [
    {
      env: 'earth', duration: 235, enter: 'fade',
      keys: [
        // night side, just before dawn; the sun breaks the limb about forty seconds in
        { t: 0, dist: 1.118, lon: 131, lat: 13, heading: 88, tilt: 0.98, fov: 57 },
        { t: 40, dist: 1.122, lon: 117, lat: 14, tilt: 0.97 },
        { t: 95, dist: 1.15, lon: 99, lat: 16, tilt: 0.92 },
        // climbing: the horizon curves, then closes into a sphere
        { t: 140, dist: 1.42, lon: 78, lat: 18, tilt: 0.66, fov: 52 },
        { t: 185, dist: 2.45, lon: 40, lat: 16, tilt: 0.2, fov: 46 },
        { t: 235, dist: 4.7, lon: -10, lat: 12, tilt: 0, fov: 40 },
      ],
      lines: [
        { at: 14, text: 'Nothing to do. Nowhere to be.' },
        { at: 62, text: 'A new day, arriving on its own.' },
        { at: 146, text: 'From here, no borders. Only weather and light.' },
        { at: 204, text: 'Everyone you have ever known is in this one view.' },
      ],
    },
    {
      // Turn from the Earth to the Moon and cross to it; swing behind its night side, where it eclipses the Sun;
      // come out over the sunlit terminator, low, as the Earth rises ahead.
      // (The first key is the same point in space as the end of the shot above, seen from the Moon.)
      env: 'earth', anchor: 'moon', music: 'moon', duration: 270, enter: 'blend', blend: 46,
      keys: [
        { t: 0, dist: 105, lon: 300, lat: -2.6, heading: 90, tilt: 0, fov: 46 },
        { t: 30, dist: 92, lon: 299.5, lat: -2.6, fov: 46 },
        { t: 58, dist: 26, lon: 290, lat: -3, fov: 40 },
        { t: 87, dist: 7.5, lon: 252, lat: -5 },
        { t: 112, dist: 4.4, lon: 205, lat: -6.5 },
        { t: 130, dist: 3.7, lon: 180, lat: -6.5, tilt: 0 },
        { t: 148, dist: 3.1, lon: 158, lat: -5, tilt: 0.1, fov: 40 },
        { t: 174, dist: 2.1, lon: 124, lat: 0, tilt: 0.7, fov: 45 },
        { t: 205, dist: 1.36, lon: 92, lat: 3, tilt: 0.93, fov: 50 },
        { t: 245, dist: 1.31, lon: 64, lat: 3, tilt: 0.97 },
        { t: 270, dist: 1.4, lon: 51, lat: 3, tilt: 1.04 },
        // (continues while the next shot blends in: lifting away, still facing home)
        { t: 320, dist: 2.4, lon: 46, lat: 5, tilt: 2.6 },
      ],
      lines: [
        { at: 100, text: 'Silence has a shape.' },
        { at: 249, text: 'And there it is. Home, rising.' },
      ],
    },
    {
      // falling away from both, then turning to face the galaxy
      env: 'earth', music: 'infinity', duration: 150, enter: 'blend', blend: 44,
      keys: [
        { t: 0, dist: 30, lon: 119, lat: 8.5, heading: 90, tilt: 0, fov: 38, p: 0 },
        { t: 38, dist: 62, lon: 121, lat: 9 },
        { t: 76, dist: 420, lon: 124, lat: 10, fov: 36 },
        { t: 106, dist: 2600, lon: 126, lat: 10, fov: 36, fx: 0, fy: 0, p: 0.15 },
        { t: 128, dist: 3300, fov: 46, fx: 0.7, fy: -0.15, p: 0.7 },
        { t: 150, dist: 3800, fov: 54, fx: 1.9, fy: -0.4, p: 1 },
      ],
      lines: [
        { at: 44, text: 'It grows smaller. It does not matter less.' },
        { at: 88, text: 'One point of light. All of it.' },
        { at: 131, text: 'When you go back, take this distance with you.' },
      ],
    },
  ],
};

const lunarSilence: Journey = {
  id: 'lunar-silence',
  name: 'Lunar Silence',
  tagline: 'Five quiet minutes on the Moon',
  description: 'A slow drift across a lunar plain while the Earth climbs over the hills.',
  shots: [
    {
      env: 'moon', duration: 300, enter: 'fade',
      keys: [
        { t: 0, x: -34, z: -8, h: 2.4, yaw: 58, pitch: -4, fov: 58, p: 0 },
        { t: 70, x: -22, z: -2, h: 2.2, yaw: 30, pitch: 0, p: 0.05 },
        { t: 150, x: -8, z: 2, h: 2.6, yaw: 4, pitch: 3, fov: 55, p: 0.5 },
        { t: 235, x: 6, z: 3, h: 4.5, yaw: 0, pitch: 6, fov: 50, p: 0.95 },
        { t: 300, x: 16, z: 3, h: 7, yaw: 0, pitch: 8, fov: 44, p: 1 },
      ],
      lines: [
        { at: 20, text: 'No wind. No sound. Nothing asks anything of you.' },
        { at: 128, text: 'Watch the horizon.' },
        { at: 226, text: 'Everything that worries you is on that small blue world.' },
      ],
    },
  ],
};

const ringworld: Journey = {
  id: 'ringworld',
  name: 'Rings of Ice and Light',
  tagline: 'Saturn, and the frozen moon beneath it',
  description: 'Circle Saturn, slip through the plane of its rings into shadow, then stand on the ice of Enceladus.',
  shots: [
    {
      env: 'saturn', duration: 215, enter: 'fade',
      keys: [
        { t: 0, dist: 7.2, lon: 22, lat: 20, fov: 40, fx: 0.12 },
        { t: 60, dist: 5.2, lon: 44, lat: 14, fx: 0 },
        { t: 115, dist: 3.4, lon: 78, lat: 5, fov: 46, fx: 0.15 },
        // through the ring plane
        { t: 150, dist: 3.1, lon: 108, lat: -1.5, fov: 50, fx: 0.1 },
        { t: 215, dist: 3.5, lon: 158, lat: -8, fov: 52, fx: 0 },
      ],
      lines: [
        { at: 22, text: 'Let your breathing slow to the pace of an orbit.' },
        { at: 128, text: 'A billion pieces of ice, each keeping its own quiet path.' },
        { at: 188, text: 'Even in shadow, there is light.' },
      ],
    },
    {
      env: 'enceladus', duration: 165, enter: 'fade',
      keys: [
        { t: 0, x: -20, z: -24, h: 1.8, yaw: -84, pitch: 3, fov: 58 },
        { t: 60, x: -12, z: -14, h: 3, yaw: -62, pitch: 6 },
        { t: 120, x: -2, z: -4, h: 2.4, yaw: -30, pitch: 11, fov: 60 },
        { t: 165, x: 4, z: 2, h: 2.2, yaw: -16, pitch: 15, fov: 56 },
      ],
      lines: [
        { at: 18, text: 'Water from a hidden ocean, rising into the dark.' },
        { at: 112, text: 'Stay as long as you like.' },
      ],
    },
  ],
};

const grandTour: Journey = {
  id: 'grand-tour',
  name: 'The Long Way Out',
  tagline: 'Eight worlds, sunward to starward',
  description: 'An unhurried passage through every place in Beyond, from Earth orbit to the open dark between the stars.',
  shots: [
    {
      env: 'earth', duration: 150, enter: 'fade',
      keys: [
        { t: 0, dist: 1.2, lon: 74, lat: 22, heading: 60, tilt: 0.88, fov: 56 },
        { t: 70, dist: 1.5, lon: 54, lat: 20, heading: 35, tilt: 0.55, fov: 50 },
        { t: 150, dist: 3.3, lon: 30, lat: 14, heading: 0, tilt: 0, fov: 42 },
      ],
      lines: [{ at: 16, text: 'Begin where you are.' }, { at: 104, text: 'Let it turn without you for a while.' }],
    },
    {
      env: 'moon', duration: 140, enter: 'fade',
      keys: [
        { t: 0, x: -26, z: 10, h: 2.2, yaw: 40, pitch: -3, fov: 58, p: 0.75 },
        { t: 70, x: -12, z: 6, h: 2.6, yaw: 12, pitch: 2, p: 0.9 },
        { t: 140, x: 2, z: 4, h: 4, yaw: 0, pitch: 6, fov: 50, p: 1 },
      ],
      lines: [{ at: 30, text: 'Stillness older than memory.' }],
    },
    {
      env: 'mars', duration: 145, enter: 'fade',
      keys: [
        { t: 0, x: -30, z: 14, h: 9, yaw: 34, pitch: -2, fov: 52 },
        { t: 70, x: -14, z: 6, h: 4, yaw: 14, pitch: 2 },
        { t: 145, x: 2, z: 0, h: 2, yaw: 0, pitch: 5, fov: 55 },
      ],
      lines: [{ at: 34, text: 'Even here, the day ends gently.' }, { at: 112, text: 'That bright star is where you started.' }],
    },
    {
      env: 'jupiter', duration: 150, enter: 'fade',
      keys: [
        { t: 0, dist: 4.4, lon: 12, lat: 12, fov: 42, fx: 0.15 },
        { t: 65, dist: 2.2, lon: 26, lat: -8, fx: 0, tilt: 0 },
        { t: 110, dist: 1.4, lon: 38, lat: -4, heading: -62, tilt: 0.6, fov: 52 },
        { t: 150, dist: 1.24, lon: 47, lat: 4, heading: -62, tilt: 0.78, fov: 56 },
      ],
      lines: [{ at: 40, text: 'Storms the size of worlds, and no hurry in any of them.' }],
    },
    {
      env: 'saturn', duration: 170, enter: 'fade',
      keys: [
        { t: 0, dist: 6.4, lon: 28, lat: 18, fov: 40 },
        { t: 70, dist: 4, lon: 62, lat: 8, fov: 44, fx: 0.12 },
        { t: 120, dist: 3.1, lon: 104, lat: -1, fov: 50 },
        { t: 170, dist: 3.5, lon: 152, lat: -7, fov: 52, fx: 0 },
      ],
      lines: [{ at: 26, text: 'Nothing here is trying to be beautiful.' }],
    },
    {
      env: 'enceladus', duration: 140, enter: 'fade',
      keys: [
        { t: 0, x: -16, z: -18, h: 2.4, yaw: -78, pitch: 4, fov: 58 },
        { t: 70, x: -6, z: -8, h: 2.6, yaw: -46, pitch: 8 },
        { t: 140, x: 2, z: 0, h: 2.2, yaw: -20, pitch: 13, fov: 58 },
      ],
      lines: [{ at: 36, text: 'Cold, bright, and perfectly calm.' }],
    },
    {
      env: 'neptune', duration: 135, enter: 'fade',
      keys: [
        { t: 0, dist: 2.6, lon: 76, lat: 4, fov: 46, fx: -0.15 },
        { t: 70, dist: 4.2, lon: 104, lat: 10, fx: -0.25 },
        { t: 135, dist: 9, lon: 132, lat: 16, fov: 40, fx: -0.2 },
      ],
      lines: [{ at: 30, text: 'The Sun is only the brightest star now.' }],
    },
    {
      env: 'infinity', duration: 150, enter: 'fade',
      keys: [
        { t: 0, dist: 30, lon: 250, lat: 22, fov: 62 },
        { t: 80, dist: 34, lon: 300, lat: 16, fov: 58 },
        { t: 150, dist: 38, lon: 362, lat: 10, fov: 60 },
      ],
      lines: [{ at: 24, text: 'There is room out here for everything you carry.' }, { at: 116, text: 'Rest. You can stay.' }],
    },
  ],
};

export const JOURNEYS: Journey[] = [beyondEarth, ringworld, lunarSilence, grandTour];
export const JOURNEY = Object.fromEntries(JOURNEYS.map((j) => [j.id, j])) as Record<string, Journey>;
