import { createContext, useContext } from 'react';
import type { Experience } from '../experience/Experience';

export const XpContext = createContext<Experience | null>(null);

/** The experience controller. Only rendered beneath the provider, once the engine exists. */
export function useXp(): Experience {
  const xp = useContext(XpContext);
  if (!xp) throw new Error('Experience is not ready');
  return xp;
}

export const formatTime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
