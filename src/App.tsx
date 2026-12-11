import { useCallback, useEffect, useRef, useState } from 'react';
import { Experience } from './experience/Experience';
import { useApp, useSettings } from './state/store';
import type { EnvId } from './content/types';
import { Fade } from './ui/Fade';
import { Home } from './ui/Home';
import { Hud } from './ui/Hud';
import { Intro } from './ui/Intro';
import { Asleep, Breath, Failure, Loading, Toast, Words } from './ui/Overlays';
import { useInput } from './ui/useInput';
import { XpContext } from './ui/xp';

/** Development shortcut: /?go=journey:beyond-earth@120  ·  /?go=wander:saturn:1  ·  /?go=still:moon  ·  /?go=home */
async function devJump(xp: Experience, go: string) {
  const [kind, a, b] = go.split(':');
  // no Begin button on this road in, so the first touch or key starts the sound
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => xp.audio.start(), { once: true });
  await xp.boot();
  useApp.setState({ screen: 'home' });
  if (kind === 'journey') {
    const [id, at] = a.split('@');
    await xp.startJourney(id, Number(at ?? 0));
    if (b === 'pause') useApp.setState({ playing: false });
  } else if (kind === 'wander' || kind === 'still') await xp.enterEnv(a as EnvId, kind, Number(b ?? 0));
  else if (kind === 'menu') useApp.setState({ menu: a as 'journeys' });
  const panel = new URLSearchParams(location.search).get('panel');
  if (panel) useApp.setState({ panel: panel as 'music' });
  window.setTimeout(() => ((window as unknown as { __ready: boolean }).__ready = true), 400);
}

const PIN_HUD = new URLSearchParams(location.search).has('hud');

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [xp, setXp] = useState<Experience | null>(null);
  const [idle, setIdle] = useState(false);
  const screen = useApp((s) => s.screen);
  const panel = useApp((s) => s.panel);
  const asleep = useApp((s) => s.asleep);
  const breathing = useSettings((s) => s.breathing);
  const idleTimer = useRef(0);

  useEffect(() => {
    let x: Experience;
    try {
      x = new Experience(canvas.current!);
    } catch (err) {
      console.error(err);
      useApp.setState({ error: 'Beyond needs WebGL 2, which this browser or device does not provide.' });
      return;
    }
    setXp(x);
    const w = window as unknown as { __xp: Experience; __engine: unknown; __stores: unknown };
    w.__xp = x;
    w.__engine = x.engine;
    w.__stores = { useApp, useSettings };
    const go = new URLSearchParams(location.search).get('go');
    if (go) void devJump(x, go);
    else void x.boot().then(() => ((window as unknown as { __ready: boolean }).__ready = true));
    return () => x.dispose();
  }, []);

  // the interface steps back when you stop moving, and returns at the slightest touch
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 4200);
  }, []);
  useEffect(() => {
    wake();
    return () => clearTimeout(idleTimer.current);
  }, [wake, screen]);
  useInput(xp, layer, wake);

  // keep the display awake while travelling
  useEffect(() => {
    if (screen !== 'experience' || asleep || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (gone) void l.release();
          else lock = l;
        },
        () => undefined,
      );
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [screen, asleep]);

  const hidden = idle && panel === null && screen === 'experience' && !PIN_HUD;
  return (
    <div className={`app ${hidden ? 'quiet' : ''}`}>
      <canvas ref={canvas} className="stage" />
      <div ref={layer} className="touch" />
      {xp && (
        <XpContext.Provider value={xp}>
          <Words />
          <Fade show={screen === 'experience' && breathing && !asleep} ms={1600} className="breath-wrap">
            <Breath />
          </Fade>
          <Fade show={screen === 'intro'} ms={1400} className="screen">
            <Intro />
          </Fade>
          <Fade show={screen === 'home'} ms={1100} className="screen">
            <Home />
          </Fade>
          <Fade show={screen === 'experience'} ms={1100} className="screen pass">
            <Hud idle={hidden} />
          </Fade>
          <Toast />
          <Loading />
          <Asleep />
        </XpContext.Provider>
      )}
      <Failure />
    </div>
  );
}
