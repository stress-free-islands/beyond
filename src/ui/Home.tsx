import { ENV, ENVIRONMENTS } from '../content/environments';
import { JOURNEYS } from '../content/journeys';
import { journeyDuration } from '../content/types';
import { useApp, useSettings } from '../state/store';
import { IconBack, IconClose } from './icons';
import { Tools } from './Tools';
import { useXp } from './xp';

const MODES = [
  { id: 'journeys', name: 'Cosmic Journey', desc: 'Be carried. A slow, guided passage set to music.' },
  { id: 'wander', name: 'Free Wander', desc: 'Go where you like. Circle worlds, drift across their plains.' },
  { id: 'still', name: 'Stillness', desc: 'Choose one place and stay, for as long as you need.' },
] as const;

export function Home() {
  const xp = useXp();
  const page = useApp((s) => s.menu);
  const favorites = useSettings((s) => s.favorites);
  const set = useSettings((s) => s.set);
  const back = () => useApp.setState({ menu: null });

  return (
    <div className={`home ${page ? 'deep' : ''}`}>
      <div className="home-scrim" />
      <header className="home-head">
        <span className="brand">Beyond</span>
      </header>
      <Tools place="top" />

      <main className="home-col" key={page ?? 'root'}>
        {page === null && (
          <>
            <p className="eyebrow rise">Where would you like to be?</p>
            <nav className="modes">
              {MODES.map((m, i) => (
                <button key={m.id} className="mode rise" style={{ animationDelay: `${0.12 + i * 0.12}s` }} onClick={() => useApp.setState({ menu: m.id, panel: null })}>
                  <span className="mode-name">{m.name}</span>
                  <span className="mode-desc">{m.desc}</span>
                </button>
              ))}
            </nav>
          </>
        )}

        {page === 'journeys' && (
          <>
            <button className="crumb rise" onClick={back}><IconBack /> Cosmic Journey</button>
            <div className="scroll">
              {JOURNEYS.map((j, i) => (
                <button key={j.id} className="journey rise" style={{ animationDelay: `${0.08 + i * 0.09}s` }} onClick={() => void xp.startJourney(j.id)}>
                  <span className="journey-meta">{Math.round(journeyDuration(j) / 60)} minutes</span>
                  <span className="journey-name">{j.name}</span>
                  <span className="journey-desc">{j.description}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {(page === 'wander' || page === 'still') && (
          <>
            <button className="crumb rise" onClick={back}><IconBack /> {page === 'wander' ? 'Free Wander' : 'Stillness'}</button>
            <div className="scroll">
              {page === 'still' && favorites.length > 0 && (
                <section className="rise">
                  <h3 className="section">Your places</h3>
                  <ul className="favs">
                    {favorites.map((f) => (
                      <li key={f.id}>
                        <button className="fav" onClick={() => void xp.enterEnv(f.env, 'still', f)}>
                          <span className="orb small" style={{ background: ENV[f.env].glyph }} />
                          <span className="fav-text">
                            <span className="fav-name">{f.name}</span>
                            <span className="fav-env">{ENV[f.env].name}</span>
                          </span>
                        </button>
                        <button className="fav-x" aria-label={`Remove ${f.name}`} onClick={() => set({ favorites: favorites.filter((x) => x.id !== f.id) })}>
                          <IconClose />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h3 className="section">All places</h3>
                </section>
              )}
              <div className="places">
                {ENVIRONMENTS.map((e, i) => (
                  <button key={e.id} className="place rise" style={{ animationDelay: `${0.06 + i * 0.05}s` }} onClick={() => void xp.enterEnv(e.id, page)}>
                    <span className="orb" style={{ background: e.glyph }} />
                    <span className="place-text">
                      <span className="place-name">{e.name}</span>
                      <span className="place-desc">{e.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
