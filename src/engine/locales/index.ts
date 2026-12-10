import type { Engine } from '../Engine';
import { EarthLocale } from './EarthLocale';
import { InfinityLocale, JupiterLocale, NeptuneLocale, SaturnLocale } from './GiantLocales';
import { EnceladusLocale, MarsLocale, MoonSurfaceLocale } from './SurfaceLocales';

export function registerLocales(engine: Engine) {
  engine.register('earth', (ctx) => new EarthLocale(ctx));
  engine.register('moon', (ctx) => new MoonSurfaceLocale(ctx));
  engine.register('mars', (ctx) => new MarsLocale(ctx));
  engine.register('jupiter', (ctx) => new JupiterLocale(ctx));
  engine.register('saturn', (ctx) => new SaturnLocale(ctx));
  engine.register('enceladus', (ctx) => new EnceladusLocale(ctx));
  engine.register('neptune', (ctx) => new NeptuneLocale(ctx));
  engine.register('infinity', (ctx) => new InfinityLocale(ctx));
}
