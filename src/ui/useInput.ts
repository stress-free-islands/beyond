import { useEffect, useRef, type RefObject } from 'react';
import type { Experience } from '../experience/Experience';
import { useApp, useSettings } from '../state/store';

/**
 * Pointer, wheel, touch and keyboard. Input never moves the camera directly:
 * it only nudges targets inside the director, which eases toward them.
 */
export function useInput(xp: Experience | null, layer: RefObject<HTMLDivElement | null>, onActivity: () => void) {
  const activity = useRef(onActivity);
  activity.current = onActivity;

  useEffect(() => {
    const el = layer.current;
    if (!xp || !el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let moved = 0;

    const down = (e: PointerEvent) => {
      if (useApp.getState().asleep) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
      moved = 0;
      // clicking the view dismisses any open sheet
      if (useApp.getState().panel) useApp.setState({ panel: null });
    };
    const move = (e: PointerEvent) => {
      activity.current();
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        xp.drag(dx, dy, e.shiftKey || (e.buttons & 2) !== 0);
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) xp.zoom((pinch - dist) * 3.2);
        pinch = dist;
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      activity.current();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      xp.zoom(Math.max(-240, Math.min(240, e.deltaY * unit)));
    };
    const menu = (e: Event) => e.preventDefault();

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', menu);

    const held = new Set<string>();
    const sync = () => {
      const f = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0);
      const s = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0);
      const u = (held.has('e') ? 1 : 0) - (held.has('q') ? 1 : 0);
      xp.move(f, s, u);
    };
    const keydown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      // a control focused from the keyboard keeps its own Space / Enter behaviour
      if (t && t !== document.body && (e.key === ' ' || e.key === 'Enter') && t.matches('button, [role="slider"], a')) return;
      const app = useApp.getState();
      if (app.asleep) {
        xp.wake();
        return;
      }
      activity.current();
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if ('wasdqe'.includes(k) && k.length === 1) {
        held.add(k);
        sync();
        return;
      }
      if (e.repeat) return;
      const inside = app.screen === 'experience';
      switch (k) {
        case ' ':
          if (inside && app.journeyId) {
            e.preventDefault();
            xp.togglePlay();
          }
          break;
        case 'ArrowRight':
          if (inside && !app.journeyId) xp.nextView(1);
          break;
        case 'ArrowLeft':
          if (inside && !app.journeyId) xp.nextView(-1);
          break;
        case 'm':
          useSettings.getState().set({ muted: !useSettings.getState().muted });
          break;
        case 'b':
          useSettings.getState().set({ breathing: !useSettings.getState().breathing });
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'Escape':
          if (app.panel) useApp.setState({ panel: null });
          else if (inside) void xp.home();
          else if (app.menu) useApp.setState({ menu: null });
          break;
      }
    };
    const keyup = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (held.delete(k)) sync();
    };
    const blur = () => {
      held.clear();
      sync();
    };
    const any = () => activity.current();
    // after a mouse or touch press, hand the keyboard back to the page so Space, arrows and letters keep working
    const release = (e: PointerEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (e.pointerType && a && a !== document.body && a.matches('button, [role="slider"]')) a.blur();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    window.addEventListener('pointermove', any);
    window.addEventListener('pointerdown', any);

    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pointermove', any);
      window.removeEventListener('pointerdown', any);
      window.removeEventListener('pointerup', release);
    };
  }, [xp, layer]);
}

export function toggleFullscreen() {
  const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (document.fullscreenElement || d.webkitFullscreenElement) {
    if (document.exitFullscreen) void document.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } else if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
  else el.webkitRequestFullscreen?.();
}

export const canFullscreen = () =>
  typeof document !== 'undefined' && (document.fullscreenEnabled || 'webkitFullscreenEnabled' in document);
