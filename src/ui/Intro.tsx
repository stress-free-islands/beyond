import { useApp } from '../state/store';
import { useXp } from './xp';

export function Intro() {
  const xp = useXp();
  const ready = useApp((s) => s.ready);
  return (
    <div className="intro">
      <div className="intro-inner">
        <p className="eyebrow rise" style={{ animationDelay: '0.3s' }}>A space meditation</p>
        <h1 className="wordmark rise" style={{ animationDelay: '0.7s' }}>Beyond</h1>
        <p className="intro-lede rise" style={{ animationDelay: '1.3s' }}>
          Step away from the noise. Wander through the universe.
          <br />
          Return with a different perspective.
        </p>
        <button className="begin rise" style={{ animationDelay: '2s' }} onClick={() => xp.begin()} autoFocus>
          <span>Begin</span>
        </button>
        <p className="intro-note rise" style={{ animationDelay: '2.6s' }}>
          {ready ? 'Best with headphones, in a quiet room' : 'Preparing the view…'}
        </p>
      </div>
    </div>
  );
}
