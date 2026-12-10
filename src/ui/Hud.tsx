import { useRef } from 'react';
import { ENV } from '../content/environments';
import { JOURNEY } from '../content/journeys';
import { useApp } from '../state/store';
import { IconBack, IconNext, IconPause, IconPlay, IconPrev } from './icons';
import { Tools } from './Tools';
import { formatTime, useXp } from './xp';

function Transport() {
  const xp = useXp();
  const playing = useApp((s) => s.playing);
  const elapsed = useApp((s) => s.elapsed);
  const duration = useApp((s) => s.duration);
  const journeyId = useApp((s) => s.journeyId);
  const bar = useRef<HTMLDivElement>(null);
  const journey = journeyId ? JOURNEY[journeyId] : null;
  if (!journey) return null;
  const frac = duration > 0 ? Math.min(elapsed / duration, 1) : 0;
  let acc = 0;
  const marks = journey.shots.slice(0, -1).map((s) => (acc += s.duration) / duration);
  const seek = (clientX: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (r) void xp.seek((clientX - r.left) / r.width);
  };
  return (
    <div className="transport">
      <button className="round" onClick={() => xp.togglePlay()} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <IconPause /> : <IconPlay />}
      </button>
      <span className="time">{formatTime(elapsed)}</span>
      <div
        className="bar"
        ref={bar}
        role="slider"
        tabIndex={0}
        aria-label="Journey progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(elapsed)}
        onClick={(e) => seek(e.clientX)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') void xp.seek((elapsed + 30) / duration);
          if (e.key === 'ArrowLeft') void xp.seek((elapsed - 30) / duration);
        }}
      >
        <div className="bar-line" />
        <div className="bar-fill" style={{ transform: `scaleX(${frac})` }} />
        {marks.map((m) => <span key={m} className="bar-mark" style={{ left: `${m * 100}%` }} />)}
        <span className="bar-knob" style={{ left: `${frac * 100}%` }} />
      </div>
      <span className="time">{formatTime(duration)}</span>
    </div>
  );
}

function Views() {
  const xp = useXp();
  const viewName = useApp((s) => s.viewName);
  return (
    <div className="views">
      <button className="round" onClick={() => xp.nextView(-1)} aria-label="Previous viewpoint"><IconPrev /></button>
      <button className="view-name" onClick={() => useApp.setState({ panel: useApp.getState().panel === 'views' ? null : 'views' })}>
        <span className="view-label">Viewpoint</span>
        <span className="view-title">{viewName || 'Your own view'}</span>
      </button>
      <button className="round" onClick={() => xp.nextView(1)} aria-label="Next viewpoint"><IconNext /></button>
    </div>
  );
}

export function Hud({ idle }: { idle: boolean }) {
  const xp = useXp();
  const mode = useApp((s) => s.mode);
  const env = useApp((s) => s.env);
  const journeyId = useApp((s) => s.journeyId);
  const journey = journeyId ? JOURNEY[journeyId] : null;
  const def = ENV[env];
  return (
    <div className={`hud ${idle ? 'idle' : ''}`}>
      <div className="hud-shade top" />
      <div className="hud-shade bottom" />
      <div className="hud-top">
        <button className="round" onClick={() => void xp.home()} aria-label="Back to the menu"><IconBack /></button>
        <div className="where">
          <span className="where-name">{journey ? journey.name : def.name}</span>
          <span className="where-sub">{journey ? def.name : def.subtitle}</span>
        </div>
      </div>

      <div className="hud-bottom">
        <div className="hud-left">
          {journey ? (
            <button className="pill" onClick={() => xp.setMode('still')}>Stay here</button>
          ) : (
            <div className="segment" role="tablist" aria-label="Mode">
              <button role="tab" aria-selected={mode === 'wander'} className={mode === 'wander' ? 'on' : ''} onClick={() => xp.setMode('wander')}>Wander</button>
              <button role="tab" aria-selected={mode === 'still'} className={mode === 'still' ? 'on' : ''} onClick={() => xp.setMode('still')}>Stillness</button>
            </div>
          )}
        </div>
        <div className="hud-mid">{journey ? <Transport /> : <Views />}</div>
        <div className="hud-right">
          <Tools place="bottom" />
        </div>
      </div>
    </div>
  );
}
