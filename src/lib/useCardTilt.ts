import { useEffect, useRef, useState, type PointerEvent } from 'react';

export function useCardTilt(enabled = true, maxDeg = 6) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const rafRef = useRef<number>(0);
  const smoothRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setTilt({ x: 0, y: 0 });
      return;
    }

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setTilt({ x: 0, y: 0 });
      return;
    }

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const rawY = Math.max(-28, Math.min(28, e.gamma)) / 28;
      const rawX = Math.max(-28, Math.min(28, e.beta - 45)) / 28;
      const nextX = -rawX * maxDeg;
      const nextY = rawY * maxDeg;

      // Low-pass smooth and ignore tiny jitter on Android sensors
      const alpha = 0.25;
      smoothRef.current.x += (nextX - smoothRef.current.x) * alpha;
      smoothRef.current.y += (nextY - smoothRef.current.y) * alpha;

      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        setTilt({
          x: Number(smoothRef.current.x.toFixed(2)),
          y: Number(smoothRef.current.y.toFixed(2)),
        });
      });
    };

    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [enabled, maxDeg]);

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!enabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - rect.left) / rect.width - 0.5;
    const dy = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((-dy * (maxDeg * 1.4)).toFixed(2)),
      y: Number((dx * (maxDeg * 1.4)).toFixed(2)),
    });
  };

  const onPointerLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  const style = enabled
    ? {
        transform: `perspective(900px) translate3d(0,0,0) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: 'transform',
        backfaceVisibility: 'hidden' as const,
      }
    : undefined;

  return { style, onPointerMove, onPointerLeave };
}
