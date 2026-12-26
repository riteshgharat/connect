import { useEffect, useState, type PointerEvent } from 'react';

export function useCardTilt(enabled = true, maxDeg = 6) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setTilt({ x: 0, y: 0 });
      return;
    }

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      // Subtle tilt relative to natural ~45deg phone holding angle
      const rawY = Math.max(-28, Math.min(28, e.gamma)) / 28;
      const rawX = Math.max(-28, Math.min(28, e.beta - 45)) / 28;
      setTilt({
        x: Number((-rawX * maxDeg).toFixed(2)),
        y: Number((rawY * maxDeg).toFixed(2)),
      });
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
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
        transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: 'transform',
      }
    : undefined;

  return { style, onPointerMove, onPointerLeave };
}
