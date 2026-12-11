import { useEffect, useState } from 'react';
import { SCAPE_LIST } from '../audio/soundscapes';
import { ENV } from '../content/environments';
import { useApp, useSettings, type Motion, type Panel } from '../state/store';
import type { QualityPref } from '../engine/quality';
import { IconBreath, IconExpand, IconHeart, IconMoon, IconMuted, IconSettings, IconShrink, IconSound, IconViews } from './icons';
import { breathTimes } from './breath';
import { canFullscreen, toggleFullscreen } from './useInput';
import { useXp } from './xp';

const toggle = (p: Panel) => useApp.setState({ panel: useApp.getState().panel === p ? null : p });

function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  return on;
}

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="sheet" role="dialog" aria-label={title}>
      <h2 className="sheet-title">{title}</h2>
      {children}
    </div>
  );
}

function Switch({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="row switch-row" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span className="row-text">
        <span>{label}</span>
        {hint && <span className="row-hint">{hint}</span>}
      </span>
      <span className={`switch ${value ? 'on' : ''}`}><i /></span>
    </button>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="row col">
      <span>{label}</span>
      <div className="choice">
        {options.map((o) => (
          <button key={o.id} className={o.id === value ? 'on' : ''} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>
        ))}
      </div>
    </div>
  );
}

function MusicSheet() {
  const s = useSettings();
  const scene = useApp((a) => a.scene);
  return (
    <Sheet title="Sound">
      <div className="row">
        <button className="mini" onClick={() => s.set({ muted: !s.muted })} aria-label={s.muted ? 'Unmute' : 'Mute'}>
          {s.muted ? <IconMuted /> : <IconSound />}
        </button>
        <input
          className="slider"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={s.muted ? 0 : s.volume}
          aria-label="Volume"
          style={{ ['--v' as string]: `${(s.muted ? 0 : s.volume) * 100}%` }}
          onChange={(e) => s.set({ volume: Number(e.target.value), muted: false })}
        />
      </div>
      <ul className="tracks">
        <li>
          <button className={`track ${s.music === 'auto' ? 'on' : ''}`} onClick={() => s.set({ music: 'auto' })}>
            <span className="track-name">Follow the place</span>
            <span className="track-hint">the music changes as you travel</span>
          </button>
        </li>
        {SCAPE_LIST.map((t, i) => (
          <li key={t.id}>
            {t.pan && !SCAPE_LIST[i - 1]?.pan && <span className="track-group">Handpan</span>}
            <button className={`track ${s.music === t.id ? 'on' : ''}`} onClick={() => s.set({ music: t.id })}>
              <span className="track-name">
                {t.name}
                {scene === t.id && !s.muted && <span className="eq" aria-label="playing"><i /><i /><i /></span>}
              </span>
              <span className="track-hint">{t.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function SleepSheet() {
  const xp = useXp();
  const endsAt = useApp((a) => a.sleepEndsAt);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  const left = endsAt ? Math.max(0, endsAt - Date.now()) / 60000 : 0;
  return (
    <Sheet title="Sleep timer">
      <p className="sheet-note">
        {endsAt
          ? left < 1 ? 'Fading out now. Rest well.' : `Sound and light will fade in ${Math.ceil(left)} minute${Math.ceil(left) === 1 ? '' : 's'}.`
          : 'Let the sound and the view fade away on their own.'}
      </p>
      <div className="choice wrap">
        {[5, 10, 15, 30, 45, 60].map((m) => (
          <button key={m} onClick={() => { xp.setSleep(m); useApp.setState({ panel: null }); }}>{m} min</button>
        ))}
        {endsAt && <button className="on" onClick={() => xp.setSleep(null)}>Cancel</button>}
      </div>
    </Sheet>
  );
}

const fmt = (seconds: number) => seconds.toFixed(1).replace(/\.0$/, '');

function SettingsSheet() {
  const s = useSettings();
  const xp = useXp();
  const applied = xp.engine.quality.tier;
  const pending = s.quality !== 'auto' && s.quality !== applied;
  return (
    <Sheet title="Comfort">
      <Choice<Motion>
        label="Motion"
        value={s.motion}
        options={[{ id: 'full', name: 'Full' }, { id: 'gentle', name: 'Gentle' }, { id: 'still', name: 'Stationary' }]}
        onChange={(motion) => s.set({ motion })}
      />
      <p className="sheet-note">
        {s.motion === 'full' ? 'The camera drifts and breathes.' : s.motion === 'gentle' ? 'Less sway, slower drift.' : 'No camera movement. Journeys become a series of still views.'}
      </p>
      <div className="row col">
        <span>Camera pace</span>
        <input
          className="slider"
          type="range"
          min={0.4}
          max={1.8}
          step={0.05}
          value={s.speed}
          aria-label="Camera pace"
          style={{ ['--v' as string]: `${((s.speed - 0.4) / 1.4) * 100}%` }}
          onChange={(e) => s.set({ speed: Number(e.target.value) })}
        />
      </div>
      <Switch label="Reflections" hint="a few quiet words along the way" value={s.reflections} onChange={(reflections) => s.set({ reflections })} />
      <Switch label="Breathing guide" hint="a slow ring to breathe with" value={s.breathing} onChange={(breathing) => s.set({ breathing })} />
      {s.breathing && (
        <div className="row col">
          <span className="row-head">
            <span>Breath length</span>
            <span className="row-value">in {fmt(breathTimes(s.breath).inS)} · out {fmt(breathTimes(s.breath).outS)} s</span>
          </span>
          <input
            className="slider"
            type="range"
            min={6}
            max={22}
            step={0.5}
            value={s.breath}
            aria-label="Breath length"
            aria-valuetext={`${s.breath} seconds for one breath`}
            style={{ ['--v' as string]: `${((s.breath - 6) / 16) * 100}%` }}
            onChange={(e) => s.set({ breath: Number(e.target.value) })}
          />
        </div>
      )}
      <Choice<QualityPref>
        label="Detail"
        value={s.quality}
        options={[{ id: 'auto', name: 'Auto' }, { id: 'low', name: 'Light' }, { id: 'medium', name: 'Balanced' }, { id: 'high', name: 'Full' }]}
        onChange={(quality) => s.set({ quality })}
      />
      {pending && <button className="pill wide" onClick={() => location.reload()}>Reload to apply</button>}
      <Choice<'60' | '30'>
        label="Frame rate"
        value={s.fps === 30 ? '30' : '60'}
        options={[{ id: '60', name: '60 · smooth' }, { id: '30', name: '30 · lighter' }]}
        onChange={(v) => s.set({ fps: v === '30' ? 30 : 60 })}
      />
      <p className="sheet-note">{s.fps === 30 ? 'Half the work for the device: steadier and sharper on a TV or an older phone.' : 'Try 30 if the picture stutters or looks soft.'}</p>
      <p className="sheet-foot">Space pause · ← → viewpoints · W A S D drift · M mute · B breathe · F full screen</p>
      <p className="sheet-foot">Planet textures: Solar System Scope (CC BY 4.0). Lunar elevation: NASA SVS. Music is generated live in your browser; the handpan is a real Hang recorded by FreePats (public domain).</p>
    </Sheet>
  );
}

function ViewsSheet() {
  const xp = useXp();
  const env = useApp((a) => a.env);
  const viewpoint = useApp((a) => a.viewpoint);
  const viewName = useApp((a) => a.viewName);
  const favorites = useSettings((s) => s.favorites).filter((f) => f.env === env);
  const mode = useApp((a) => a.mode);
  return (
    <Sheet title="Viewpoints">
      <ul className="tracks">
        {ENV[env].viewpoints.map((v, i) => (
          <li key={v.name}>
            <button className={`track ${viewpoint === i && viewName ? 'on' : ''}`} onClick={() => { xp.gotoView(i); useApp.setState({ panel: null }); }}>
              <span className="track-name">{v.name}</span>
            </button>
          </li>
        ))}
        {favorites.map((f) => (
          <li key={f.id}>
            <button className="track" onClick={() => void xp.enterEnv(env, mode === 'wander' ? 'wander' : 'still', f)}>
              <span className="track-name">{f.name}</span>
              <span className="track-hint">saved by you</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** The small cluster of controls shared by the menu and the in-flight display. */
export function Tools({ place }: { place: 'top' | 'bottom' }) {
  const xp = useXp();
  const panel = useApp((a) => a.panel);
  const screen = useApp((a) => a.screen);
  const journeyId = useApp((a) => a.journeyId);
  const sleeping = useApp((a) => a.sleepEndsAt !== null);
  const muted = useSettings((s) => s.muted);
  const breathing = useSettings((s) => s.breathing);
  const set = useSettings((s) => s.set);
  const full = useFullscreen();
  const inside = screen === 'experience';
  return (
    <div className={`tools ${place}`}>
      {panel === 'music' && <MusicSheet />}
      {panel === 'sleep' && <SleepSheet />}
      {panel === 'settings' && <SettingsSheet />}
      {panel === 'views' && inside && <ViewsSheet />}
      <div className="tool-row">
        {inside && !journeyId && (
          <>
            <button className="round views-btn" onClick={() => toggle('views')} aria-label="Viewpoints" title="Viewpoints"><IconViews /></button>
            <button className="round" onClick={() => xp.saveFavorite()} aria-label="Save this place" title="Save this place"><IconHeart /></button>
          </>
        )}
        {inside && (
          <button className={`round ${breathing ? 'on' : ''}`} onClick={() => set({ breathing: !breathing })} aria-pressed={breathing} aria-label="Breathing guide" title="Breathing guide">
            <IconBreath />
          </button>
        )}
        <button className={`round ${sleeping || panel === 'sleep' ? 'on' : ''}`} onClick={() => toggle('sleep')} aria-label="Sleep timer" title="Sleep timer"><IconMoon /></button>
        <button className={`round ${panel === 'music' ? 'on' : ''}`} onClick={() => toggle('music')} aria-label="Sound" title="Sound">{muted ? <IconMuted /> : <IconSound />}</button>
        <button className={`round ${panel === 'settings' ? 'on' : ''}`} onClick={() => toggle('settings')} aria-label="Comfort settings" title="Comfort"><IconSettings /></button>
        {canFullscreen() && (
          <button className="round" onClick={toggleFullscreen} aria-label={full ? 'Leave full screen' : 'Full screen'} title="Full screen">{full ? <IconShrink /> : <IconExpand />}</button>
        )}
      </div>
    </div>
  );
}
