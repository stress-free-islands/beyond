// Bare viewer used while tuning visuals:  /?lab&env=earth&dist=1.1&lon=95&tilt=0.9 ...
// Any OrbitState / GroundState field can be given as a query parameter.
import { Engine } from '../engine/Engine';
import { registerLocales } from '../engine/locales';
import type { LocaleId } from '../engine/locales/Locale';
import { GROUND_DEFAULT, ORBIT_DEFAULT, groundPose, makePose, orbitPose, type GroundState, type OrbitState } from '../engine/camera/rigs';
import type { QualityPref } from '../engine/quality';

export async function startLab() {
  const q = new URLSearchParams(location.search);
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  document.body.appendChild(canvas);
  const engine = new Engine(canvas, (q.get('q') as QualityPref) ?? 'auto');
  registerLocales(engine);
  const env = (q.get('env') ?? 'earth') as LocaleId;
  await engine.init();
  const loc = await engine.ensure(env);
  engine.show(env);
  const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
  const pose = makePose();
  const orbit = { ...ORBIT_DEFAULT } as OrbitState;
  const ground = { ...GROUND_DEFAULT } as GroundState;
  for (const k of Object.keys(orbit) as (keyof OrbitState)[]) orbit[k] = num(k, orbit[k]);
  for (const k of Object.keys(ground) as (keyof GroundState)[]) ground[k] = num(k, ground[k]);
  const anchor = loc.anchors[q.get('anchor') ?? Object.keys(loc.anchors)[0]];
  engine.time = num('time', 0);
  const spin = num('orbit', 0);
  engine.onFrame = (dt) => {
    loc.param = loc.kind === 'space' ? orbit.p : ground.p;
    if (loc.kind === 'space') {
      orbit.lon += spin * dt;
      orbitPose(orbit, anchor, engine.camera.aspect, pose);
    } else groundPose(ground, loc, loc.groundHeight(ground.x, ground.z), pose);
    engine.camera.position.copy(pose.pos);
    engine.camera.quaternion.copy(pose.quat);
    engine.camera.fov = pose.fov;
  };
  engine.veil = 0;
  if (q.has('nebula')) engine.sky.bakeNebula();
  engine.start();
  let frames = 0;
  const wait = () => {
    if (++frames > 8) (window as unknown as { __ready: boolean }).__ready = true;
    else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
  (window as unknown as { __engine: Engine }).__engine = engine;
}
