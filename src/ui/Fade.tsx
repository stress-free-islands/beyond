import { useEffect, useState, type ReactNode } from 'react';

/** Mounts its children with a slow fade and keeps them mounted while they fade away. */
export function Fade({ show, ms = 900, className = '', children }: { show: boolean; ms?: number; className?: string; children: ReactNode }) {
  const [render, setRender] = useState(show);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (show) {
      setRender(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setOn(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setOn(false);
    const t = window.setTimeout(() => setRender(false), ms);
    return () => clearTimeout(t);
  }, [show, ms]);
  if (!render) return null;
  return (
    <div className={`fade ${on ? 'on' : ''} ${className}`} style={{ transitionDuration: `${ms}ms` }}>
      {children}
    </div>
  );
}

/** Remembers the last non-null value, so text can fade out instead of vanishing. */
export function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  useEffect(() => {
    if (value !== null) setLast(value);
  }, [value]);
  return value ?? last;
}
