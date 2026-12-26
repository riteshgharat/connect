import { useEffect, useState } from 'react';
import type { NavbarLetterEffect } from '../lib/prefs';

interface KineticTextProps {
  text: string;
  effect: NavbarLetterEffect;
  className?: string;
}

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%';

export function KineticText({ text, effect, className = '' }: KineticTextProps) {
  const [display, setDisplay] = useState(text);
  const [revealedCount, setRevealedCount] = useState(text.length);
  const [trigger, setTrigger] = useState(0);

  useEffect(() => {
    if (effect === 'minimal') {
      setDisplay(text);
      setRevealedCount(text.length);
      return;
    }

    if (effect === 'scramble') {
      let frame = 0;
      const totalFrames = text.length * 4;
      const id = window.setInterval(() => {
        frame += 1;
        const settled = Math.floor(frame / 4);
        const next = text
          .split('')
          .map((ch, idx) => {
            if (ch === ' ') return ' ';
            if (idx < settled) return ch;
            return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          })
          .join('');
        setDisplay(next);
        if (frame >= totalFrames) {
          window.clearInterval(id);
          setDisplay(text);
        }
      }, 38);
      return () => window.clearInterval(id);
    }

    // kinetic wave reveal
    setDisplay(text);
    setRevealedCount(0);
    let idx = 0;
    const id = window.setInterval(() => {
      idx += 1;
      setRevealedCount(idx);
      if (idx >= text.length) window.clearInterval(id);
    }, 65);
    return () => window.clearInterval(id);
  }, [text, effect, trigger]);

  const replay = () => setTrigger((n) => n + 1);

  if (effect === 'kinetic') {
    return (
      <span
        onClick={replay}
        onPointerEnter={replay}
        className={`inline-flex tracking-[0.22em] font-mono-tech font-semibold cursor-pointer ${className}`}
        aria-label={text}
      >
        {display.split('').map((ch, i) => (
          <span
            key={`${trigger}-${i}-${ch}`}
            className="inline-block transition-all duration-300"
            style={{
              opacity: i < revealedCount ? 1 : 0.15,
              transform: i < revealedCount ? 'translateY(0px)' : 'translateY(-5px)',
            }}
          >
            {ch === ' ' ? '\u00A0' : ch}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span
      onClick={replay}
      onPointerEnter={replay}
      className={`inline-block tracking-[0.22em] font-mono-tech font-semibold cursor-pointer ${className}`}
    >
      {display}
    </span>
  );
}
