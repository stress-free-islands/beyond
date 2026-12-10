import type { ReactNode } from 'react';

const Svg = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const IconBack = () => <Svg><path d="M14.5 5.5 8 12l6.5 6.5" /></Svg>;
export const IconPrev = () => <Svg><path d="M14 6.5 8.5 12l5.5 5.5" /></Svg>;
export const IconNext = () => <Svg><path d="m10 6.5 5.5 5.5-5.5 5.5" /></Svg>;
export const IconPlay = () => <Svg><path d="M8.5 6v12l9.5-6z" fill="currentColor" stroke="none" /></Svg>;
export const IconPause = () => <Svg><path d="M9 6.5v11M15 6.5v11" strokeWidth="1.6" /></Svg>;
export const IconHeart = () => <Svg><path d="M12 19.2S5 15 5 10.1A3.6 3.6 0 0 1 12 8.6a3.6 3.6 0 0 1 7 1.5c0 4.9-7 9.1-7 9.1Z" /></Svg>;
export const IconBreath = () => <Svg><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="7.5" opacity=".55" /></Svg>;
export const IconMoon = () => <Svg><path d="M18.5 14.6A7.5 7.5 0 0 1 9.4 5.5a7.5 7.5 0 1 0 9.1 9.1Z" /></Svg>;
export const IconSound = () => <Svg><path d="M5 10v4h3l4 3.5v-11L8 10Z" /><path d="M15.5 9.5a3.6 3.6 0 0 1 0 5M17.8 7.2a6.8 6.8 0 0 1 0 9.6" /></Svg>;
export const IconMuted = () => <Svg><path d="M5 10v4h3l4 3.5v-11L8 10Z" /><path d="m16 10 4 4M20 10l-4 4" /></Svg>;
export const IconSettings = () => <Svg><path d="M5 8h9M18 8h1M5 16h1M10 16h9" /><circle cx="16" cy="8" r="2" /><circle cx="8" cy="16" r="2" /></Svg>;
export const IconExpand = () => <Svg><path d="M5 9.5V5h4.5M19 9.5V5h-4.5M5 14.5V19h4.5M19 14.5V19h-4.5" /></Svg>;
export const IconShrink = () => <Svg><path d="M9.5 5v4.5H5M14.5 5v4.5H19M9.5 19v-4.5H5M14.5 19v-4.5H19" /></Svg>;
export const IconClose = () => <Svg size={16}><path d="m6 6 12 12M18 6 6 18" /></Svg>;
export const IconViews = () => <Svg><circle cx="12" cy="12" r="2.2" /><path d="M3.5 12S6.8 6.5 12 6.5 20.5 12 20.5 12 17.2 17.5 12 17.5 3.5 12 3.5 12Z" /></Svg>;
