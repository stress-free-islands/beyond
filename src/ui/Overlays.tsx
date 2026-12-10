import { useEffect, useState } from 'react';
import { useApp, useSettings } from '../state/store';
import { BREATH_PHASES as PHASES } from './breath';
import { Fade, useLast } from './Fade';
import { useXp } from './xp';

/** Title cards and reflections: the only words that appear over the view. */
export function Words() {
  const title = useApp((s) => s.title);
  const line = useApp((s) => s.line);
  const screen = useApp((s) => s.screen);
  const reflections = useSettings((s) => s.reflections);
  const lastTitle = useLast(title);
  const lastLine = useLast(line);
  const inside = screen === 'experience';
  return (
    <>
      <Fade show={inside && title !== null} ms={2200} className="title-card">
        {lastTitle && (
          <div key={lastTitle.id}>
            <h2>{lastTitle.main}</h2>
            <p>{lastTitle.sub}</p>
          </div>
        )}
      </Fade>
      <Fade show={inside && reflections && line !== null && title === null} ms={2400} className="reflection">
        {lastLine && <p key={lastLine.id}>{lastLine.text}</p>}
      </Fade>
    </>
  );
}

/** A slow ring to breathe with. The length of a whole breath is the listener's to set. */
export function Breath() {
  const cycle = useSettings((s) => s.breath);
  const [i, setI] = useState(-1);
  const ms = i < 0 ? 0 : PHASES[i].part * cycle * 1000;
  useEffect(() => {
    const t = window.setTimeout(() => setI((n) => (n + 1) % PHASES.length), i < 0 ? 400 : ms);
    return () => clearTimeout(t);
  }, [i, ms]);
  const ph = PHASES[Math.max(i, 0)];
  const scale = i < 0 ? 0.56 : ph.scale;
  return (
    <div className="breath" aria-live="off">
      <div className="breath-ring" style={{ transform: `scale(${scale})`, transitionDuration: `${ms}ms` }} />
      <div className="breath-core" style={{ transform: `scale(${scale * 0.9})`, transitionDuration: `${ms}ms` }} />
      <span className="breath-label" key={i}>{i < 0 ? '' : ph.label}</span>
    </div>
  );
}

export function Toast() {
  const toast = useApp((s) => s.toast);
  const last = useLast(toast);
  return (
    <Fade show={toast !== null} ms={1200} className="toast">
      {last && <span>{last.text}</span>}
    </Fade>
  );
}

export function Loading() {
  const loading = useApp((s) => s.loading);
  return (
    <Fade show={loading} ms={900} className="loading">
      <i /> <span>Travelling</span>
    </Fade>
  );
}

export function Asleep() {
  const xp = useXp();
  const asleep = useApp((s) => s.asleep);
  return (
    <Fade show={asleep} ms={2500} className="asleep">
      <button onClick={() => xp.wake()}>
        <span className="asleep-title">Rest well</span>
        <span className="asleep-sub">touch anywhere to return</span>
      </button>
    </Fade>
  );
}

export function Failure() {
  const error = useApp((s) => s.error);
  if (!error) return null;
  return (
    <div className="failure" role="alert">
      <p>{error}</p>
      <button className="pill" onClick={() => location.reload()}>Try again</button>
    </div>
  );
}
