# Beyond — a space meditation

<p align="center">
  <img src="docs/media/earthrise.jpg" width="100%" alt="The Earth rising over the far side of the Moon, from the Beyond Earth journey">
</p>
<p align="center"><em>Earthrise from behind the Moon, the turning point of the <strong>Beyond Earth</strong> journey.</em></p>

An immersive, browser-based space experience: slow cinematic journeys, free exploration and stillness, with
generative music. Everything runs client-side; there is no backend and no account.

**Live: <https://stress-free-islands.github.io/beyond/>**

## A look

The clips below are time-lapses, 2 to 16 times faster than the app plays. Beyond itself moves slowly on purpose.
Everything shown is rendered live in the browser; none of it is video.

| | |
| :---: | :---: |
| <img src="docs/media/leaving-earth.webp" width="100%" alt="The camera pulls back from low orbit until the whole Earth is in view"> | <img src="docs/media/eclipse.webp" width="100%" alt="The Moon eclipses the Sun, then the Sun breaks over its edge"> |
| **Leaving Earth** · from low orbit to the whole planet in one unbroken move (16×) | **Behind the Moon** · the Moon covers the Sun, then sunrise on its far side (8×) |
| <img src="docs/media/earthrise.webp" width="100%" alt="The Earth rises over the far side of the Moon"> | <img src="docs/media/wander.webp" width="100%" alt="Free Wander at Saturn: dragging to circle the planet, drifting closer, then gliding to the next viewpoint"> |
| **Earthrise** · home comes up over the lunar horizon (8×) | **Free Wander** · drag to circle, scroll to drift closer, arrow keys to glide between viewpoints (2×) |

### Eight places

| | | |
| :---: | :---: | :---: |
| <img src="docs/media/sunrise.jpg" width="100%" alt="Sunrise over the night side of the Earth, with city lights"> | <img src="docs/media/aurora.jpg" width="100%" alt="Aurora over the night side of the Earth"> | <img src="docs/media/city-lights.jpg" width="100%" alt="City lights on the night side of the Earth"> |
| **Earth Orbit** · sunrise | **Earth Orbit** · aurora | **Earth Orbit** · city lights |
| <img src="docs/media/moon.jpg" width="100%" alt="The Earth above a cratered lunar plain"> | <img src="docs/media/mars.jpg" width="100%" alt="A blue sunset over a red Martian desert"> | <img src="docs/media/jupiter.jpg" width="100%" alt="Jupiter"> |
| **Lunar Silence** | **Martian Sunset** | **Jupiter's Embrace** |
| <img src="docs/media/saturn.jpg" width="100%" alt="Saturn and its rings"> | <img src="docs/media/among-the-rings.jpg" width="100%" alt="Saturn seen from just above the ring plane"> | <img src="docs/media/enceladus.jpg" width="100%" alt="Saturn in the sky above the ice of Enceladus"> |
| **Saturn's Serenity** | **Saturn's Serenity** · among the rings | **Frozen Sanctuary** |
| <img src="docs/media/neptune.jpg" width="100%" alt="Neptune"> | <img src="docs/media/infinity.jpg" width="100%" alt="A nebula and a distant galaxy"> | <img src="docs/media/eclipse.jpg" width="100%" alt="The Sun about to slip behind the Moon"> |
| **Blue Frontier** | **Into Infinity** | The Sun slips behind the Moon, in *Beyond Earth* |

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5273
npm run build      # type-checks, then writes a static site to dist/
npm run preview    # serve the production build
```

`dist/` can be hosted on any static host (the build uses relative paths, so it also works from a sub-folder).
WebGL 2 is required.

To open it from a phone or TV on the same Wi-Fi, run `npm run serve`: it builds the app and serves the build on
port 4273 for the whole network; open the `Network:` address it prints.

**Install it as an app.** Beyond is a progressive web app. On an iPhone or iPad open it in Safari, tap Share, then
*Add to Home Screen*; on Android, an Android-based TV or desktop Chrome use the browser's *Install* (or *Add to
Home screen*) option. The installed app opens full screen with its own icon. A service worker keeps the app itself
(about 1 MB) and every place you have already visited available offline; the planet textures are cached the first
time each is loaded, not all up front. Offline caching and the Install prompt need a secure address (`https`, as on
GitHub Pages, or `localhost`); from a plain `http://` LAN address *Add to Home Screen* still gives you the icon.

## What is in it

| Mode | What it does |
| --- | --- |
| **Cosmic Journey** | Four choreographed journeys (5–20 min). *Beyond Earth* is the signature one: low orbit at sunrise → the whole Earth → behind the Moon, where it eclipses the Sun → Earthrise → a pale blue dot → the open galaxy. |
| **Free Wander** | Circle any world, drift across the surface of the Moon, Mars and Enceladus, glide between curated viewpoints. |
| **Stillness** | Stay in one place indefinitely. Saved places ("Your places") live here. |

Eight environments, each with its own soundscape: Earth Orbit, Lunar Silence, Martian Sunset, Jupiter's Embrace,
Saturn's Serenity, Frozen Sanctuary (Enceladus), Blue Frontier (Neptune), Into Infinity. Or, in place of the
music of the place, one of four pieces for handpan: Slow Orbit, Weightless, Deep Field, and Still Point (a sound bath, with singing
bowls).

Also: breathing guide with an adjustable breath length, sleep timer (sound and picture fade out together),
favourites, optional reflections, motion settings (full / gentle / stationary — the default follows the system's
reduced-motion preference), camera pace, detail level, full screen. Settings and favourites are kept in
`localStorage`.

| | |
| :---: | :---: |
| <img src="docs/media/home.jpg" width="100%" alt="The home screen: Cosmic Journey, Free Wander, Stillness"> | <img src="docs/media/journeys.jpg" width="100%" alt="The list of journeys"> |
| Home | Journeys |
| <img src="docs/media/ui-sound.jpg" width="100%" alt="The sound sheet: volume and a choice of soundscape"> | <img src="docs/media/ui-comfort.jpg" width="100%" alt="The comfort sheet, with the breathing guide on"> |
| Sound: follow the place, or choose a soundscape | Comfort: motion, pace, breathing guide, detail |

<p align="center">
  <img src="docs/media/phone.jpg" width="260" alt="The same place on a phone">
</p>
<p align="center"><em>The same controls on a phone.</em></p>

### Controls

| | |
| --- | --- |
| Drag | circle a world / look around on a surface (in a journey: glance, then the view eases back) |
| Scroll or pinch | drift closer or away / move forward and back on a surface |
| `W` `A` `S` `D`, `Q` `E` | drift across a surface, lower and rise |
| `←` `→` | previous / next viewpoint |
| `Space` | pause or resume a journey |
| `M` · `B` · `F` · `Esc` | mute · breathing guide · full screen · close / back |

The interface fades away after a few seconds without input and returns when you move.

## How it is built

- **React + TypeScript + Vite** for the interface, **Zustand** for state.
- **Three.js (WebGL 2)** driven imperatively by a small engine (`src/engine`) rather than through a scene-graph
  wrapper, so the render loop, HDR pipeline and memory use stay under direct control.
- **Custom GLSL** throughout: single-scattering atmosphere with a precomputed transmittance table, cloud shadows,
  city lights, aurora and airglow on Earth; flow-animated gas giants; Saturn's rings with planet shadow and
  forward scattering; procedural terrain with baked soft shadows; a Mars sky; Enceladus plumes; a procedural
  Milky Way and nebula baked once into cube maps.
- **HDR → bloom → ACES tone mapping**, MSAA, film grain. Resolution adapts automatically to hold the frame rate.
- **Camera**: every input only moves a target; the camera follows through critically damped springs. Journeys are
  keyframes turned into monotone cubic splines (they cannot overshoot a key), with shots cross-blended in pose space.
- **Audio**: generative Web Audio (`src/audio`). Pads, felt-piano, bells, drones and filtered-noise textures are
  synthesised and scheduled from a few rules per soundscape, through a generated convolution reverb, so nothing
  loops. The only audio file is the handpan: 27 recorded strikes of a real Hang (public domain, from
  [FreePats](https://freepats.zenvoid.org/ChromaticPercussion/hang.html)), which the handpan pieces play note by
  note in four-bar phrases they make up as they go. `scripts/build-handpan.mjs` builds that file.
- Worlds load lazily, in the dark between scenes, and only the three most recent stay in GPU memory.

```
src/
  engine/       renderer, post-processing, sky, bodies, terrain, locales (one per place), camera rigs
  experience/   the conductor: modes, transitions, journey playback
  content/      environments + viewpoints, journeys + reflections   ← edit these to add places and journeys
  audio/        generative soundscapes
  state/        Zustand stores (settings are persisted)
  ui/           React screens, HUD, panels
scripts/        asset pipeline, app icons, and headless-Chrome dev helpers (screenshots, smoke test, README media)
docs/media/     the images and clips on this page; regenerate with `node scripts/readme-media.mjs` (needs ffmpeg)
```

Adding a journey is a matter of adding an entry to `src/content/journeys.ts`; a viewpoint, to
`src/content/environments.ts`. To use recorded music instead of the generative engine, replace `AudioEngine.setScene`.

Development shortcuts: `/?go=journey:beyond-earth@300`, `/?go=wander:saturn:1`, `/?go=still:moon`, and a bare
scene viewer at `/?lab&env=earth&dist=1.2&lon=100&tilt=0.9`.

## Assets and credits

Textures in `public/textures` were prepared with `scripts/build-assets.mjs` from:

- **Solar System Scope** planet textures (Earth day/night/clouds/specular/normal, Moon, Jupiter, Saturn and its
  rings, Neptune) — published under CC BY 4.0, <https://www.solarsystemscope.com/textures/>
- **NASA SVS CGI Moon Kit** lunar elevation data (used to derive the Moon's normal map) —
  <https://svs.gsfc.nasa.gov/4720>
- Typefaces: **Cormorant Garamond** and **Jost**, SIL Open Font License 1.1 (via Fontsource)

Mars, Enceladus, the lunar surface, the skies and all sound are procedural.
The same attribution is shown in the app, at the foot of the Comfort sheet.

## Licence

The code is licensed under the [Apache License 2.0](LICENSE). The bundled textures and fonts keep their own
licences, listed above and in [NOTICE](NOTICE).

Beyond is a place to rest and look. It is not a scientific simulator, and it is not a medical or mental-health treatment.
