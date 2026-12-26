import { useEffect, useState } from 'react';
import { KineticText } from './KineticText';
import type { NavbarLetterEffect } from '../lib/prefs';

interface PreloaderProps {
  effect: NavbarLetterEffect;
  isDark: boolean;
  onDone: () => void;
}

export function Preloader({ effect, isDark, onDone }: PreloaderProps) {
  void isDark;
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 1250);
    const doneTimer = window.setTimeout(() => onDone(), 1600);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      aria-label="Loading Connect"
      style={{
        backgroundColor: 'var(--ft-bg)',
        color: 'var(--ft-fg)',
      }}
      className={`fixed inset-0 z-[100] flex items-center justify-center transition-opacity duration-350 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <KineticText text="CONNECT" effect={effect} className="text-xl sm:text-2xl tracking-[0.3em]" />
    </div>
  );
}
