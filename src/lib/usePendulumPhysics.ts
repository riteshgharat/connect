import { useEffect, useRef, type PointerEvent } from 'react';

/**
 * Coupled 2-body spring-damper pendulum physics tuned for silky 60–120fps Android motion.
 * - Writes transforms directly to DOM refs inside rAF (ZERO React re-renders per frame!)
 * - Low-pass filters Android accelerometer/gyroscope noise with a deadzone to kill jitter
 * - Respects prefers-reduced-motion: reduce
 * - Moves the ENTIRE strap + rivet + D-ring + card together from the top anchor (y = 0)
 * - Adds gentle secondary swivel lag around the chrome collar without separating the joint
 */
export function usePendulumPhysics(enabled = true) {
  const assemblyRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const backHookRef = useRef<HTMLDivElement | null>(null);

  const phys = useRef({
    strapZ: 0,
    velStrapZ: 0,
    targetStrapZ: 0,
    cardLagZ: 0,
    velLagZ: 0,
    tiltX: 0,
    velX: 0,
    targetX: 0,
    tiltY: 0,
    velY: 0,
    targetY: 0,
    // Low-pass filtered sensor targets
    smoothGamma: 0,
    smoothBeta: 50,
    lastTime: 0,
    initialized: false,
  });
  const wakeRef = useRef<() => void>(() => {});
  const reducedMotionRef = useRef(false);

  // Safe viewport-bounded angles (generous enough to feel real gravity, tight enough to never clip)
  const MAX_STRAP_DEG = 5.6;
  const MAX_LAG_DEG = 2.4;
  const MAX_TILT_DEG = 5.0;

  const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;

    const applyTransforms = (
      strapZ: number,
      cardLagZ: number,
      tiltX: number,
      tiltY: number,
      backHookShiftX: number
    ) => {
      if (assemblyRef.current) {
        assemblyRef.current.style.transform = `translate3d(0,0,0) rotateZ(${strapZ.toFixed(3)}deg)`;
      }
      if (cardRef.current) {
        cardRef.current.style.transform = `perspective(1000px) translate3d(0,0,0) rotateZ(${cardLagZ.toFixed(3)}deg) rotateX(${tiltX.toFixed(3)}deg) rotateY(${tiltY.toFixed(3)}deg)`;
      }
      if (backHookRef.current) {
        backHookRef.current.style.transform = `translate3d(${backHookShiftX.toFixed(2)}px,0,0)`;
      }
    };

    const resetVisuals = () => {
      applyTransforms(0, 0, 0, 0, 0);
    };

    if (!enabled || reducedMotionRef.current) {
      resetVisuals();
      wakeRef.current = () => {};
      return;
    }

    const p = phys.current;
    if (!p.initialized) {
      p.initialized = true;
      p.strapZ = 2.4;
      p.velStrapZ = -4.2;
    }

    let rafId = 0;
    let running = false;
    let disposed = false;

    // Slow-motion weighted pendulum constants for smooth, lingering settle on 60/90/120Hz displays
    const G_OVER_L = 14;
    const C_STRAP = 2.6;
    const K_LAG = 18;
    const C_LAG = 3.8;
    const K_TILT = 15;
    const C_TILT = 5.2;
    const EPS = 0.012;

    const step = (now: number) => {
      if (disposed) return;
      // Clamp dt for tab switches / dropped frames while keeping 120Hz crisp
      const dt = p.lastTime ? Math.min(0.032, Math.max(0.004, (now - p.lastTime) / 1000)) : 0.016;
      p.lastTime = now;

      // Nonlinear pendulum restoring torque: -(g/L) * sin(angle - target)
      const diffRad = ((p.strapZ - p.targetStrapZ) * Math.PI) / 180;
      const restoringDeg = -G_OVER_L * (Math.sin(diffRad) * (180 / Math.PI));
      const accStrap = restoringDeg - C_STRAP * p.velStrapZ;
      p.velStrapZ += accStrap * dt;
      p.strapZ = clamp(p.strapZ + p.velStrapZ * dt, MAX_STRAP_DEG);

      // Secondary swivel lag around the chrome collar
      const lagTarget = clamp(-p.velStrapZ * 0.16, MAX_LAG_DEG);
      const accLag = -K_LAG * (p.cardLagZ - lagTarget) - C_LAG * p.velLagZ;
      p.velLagZ += accLag * dt;
      p.cardLagZ = clamp(p.cardLagZ + p.velLagZ * dt, MAX_LAG_DEG);

      // Smooth 3D perspective pitch/roll
      const accX = -K_TILT * (p.tiltX - p.targetX) - C_TILT * p.velX;
      p.velX += accX * dt;
      p.tiltX = clamp(p.tiltX + p.velX * dt, MAX_TILT_DEG);

      const accY = -K_TILT * (p.tiltY - p.targetY) - C_TILT * p.velY;
      p.velY += accY * dt;
      p.tiltY = clamp(p.tiltY + p.velY * dt, MAX_TILT_DEG);

      const settled =
        Math.abs(p.strapZ - p.targetStrapZ) < EPS &&
        Math.abs(p.velStrapZ) < EPS &&
        Math.abs(p.cardLagZ) < EPS &&
        Math.abs(p.velLagZ) < EPS &&
        Math.abs(p.tiltX - p.targetX) < EPS &&
        Math.abs(p.velX) < EPS &&
        Math.abs(p.tiltY - p.targetY) < EPS &&
        Math.abs(p.velY) < EPS;

      if (settled) {
        p.strapZ = p.targetStrapZ;
        p.velStrapZ = 0;
        p.cardLagZ = 0;
        p.velLagZ = 0;
        p.tiltX = p.targetX;
        p.velX = 0;
        p.tiltY = p.targetY;
        p.velY = 0;
      }

      const backHookShiftX = clamp(p.tiltY * 0.62 - p.cardLagZ * 0.85, 3.6);
      applyTransforms(p.strapZ, p.cardLagZ, p.tiltX, p.tiltY, backHookShiftX);

      if (settled) {
        running = false;
        p.lastTime = 0;
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    const wake = () => {
      if (disposed || running) return;
      running = true;
      p.lastTime = 0;
      rafId = requestAnimationFrame(step);
    };
    wakeRef.current = wake;

    // Low-pass smoothed Android/mobile orientation listener
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const g = clamp(e.gamma, 45);
      const b = Math.max(15, Math.min(85, e.beta));

      // Ignore tiny sensor micro-jitter
      if (Math.abs(g - p.smoothGamma) < 0.6 && Math.abs(b - p.smoothBeta) < 0.6) {
        return;
      }

      const alpha = 0.22;
      p.smoothGamma += (g - p.smoothGamma) * alpha;
      p.smoothBeta += (b - p.smoothBeta) * alpha;

      const radGamma = (p.smoothGamma * Math.PI) / 180;
      const radBeta = (clamp(p.smoothBeta - 50, 35) * Math.PI) / 180;

      p.targetStrapZ = clamp(-Math.sin(radGamma) * (MAX_STRAP_DEG * 1.15), MAX_STRAP_DEG);
      p.targetY = clamp(Math.sin(radGamma) * MAX_TILT_DEG, MAX_TILT_DEG);
      p.targetX = clamp(-Math.sin(radBeta) * (MAX_TILT_DEG * 0.9), MAX_TILT_DEG);
      wake();
    };

    // Low-pass filtered lateral inertia kick when moving phone in hand
    let smoothAccX = 0;
    const handleMotion = (e: DeviceMotionEvent) => {
      let changed = false;
      const acc = e.acceleration;
      if (acc && acc.x != null) {
        smoothAccX += (acc.x - smoothAccX) * 0.25;
        if (Math.abs(smoothAccX) > 0.35) {
          const impulse = clamp(-smoothAccX * 1.5, 10);
          p.velStrapZ = clamp(p.velStrapZ + impulse * 0.18, 20);
          changed = true;
        }
      }
      const g = e.accelerationIncludingGravity;
      if (g && g.x != null && g.y != null) {
        const gMag = Math.hypot(g.x, g.y);
        if (gMag > 3.0) {
          const gravityAngleRad = Math.atan2(g.x, -g.y);
          const deg = (gravityAngleRad * 180) / Math.PI;
          const nextTarget = clamp(deg * 0.16, MAX_STRAP_DEG);
          if (Math.abs(nextTarget - p.targetStrapZ) > 0.2) {
            p.targetStrapZ += (nextTarget - p.targetStrapZ) * 0.2;
            changed = true;
          }
        }
      }
      if (changed) wake();
    };

    const handleMotionPref = (ev: MediaQueryListEvent) => {
      reducedMotionRef.current = ev.matches;
      if (ev.matches) {
        cancelAnimationFrame(rafId);
        running = false;
        resetVisuals();
      }
    };

    mq.addEventListener('change', handleMotionPref);
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    window.addEventListener('devicemotion', handleMotion, { passive: true });
    wake();

    return () => {
      disposed = true;
      running = false;
      wakeRef.current = () => {};
      cancelAnimationFrame(rafId);
      mq.removeEventListener('change', handleMotionPref);
      window.removeEventListener('deviceorientation', handleOrientation);
      window.removeEventListener('devicemotion', handleMotion);
    };
  }, [enabled]);

  const lastPointer = useRef<{ x: number; t: number } | null>(null);

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!enabled || reducedMotionRef.current) return;
    const p = phys.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - rect.left) / rect.width - 0.5;
    const dy = (e.clientY - rect.top) / rect.height - 0.5;
    p.targetY = clamp(dx * MAX_TILT_DEG * 1.5, MAX_TILT_DEG);
    p.targetX = clamp(-dy * MAX_TILT_DEG * 1.15, MAX_TILT_DEG);
    p.targetStrapZ = clamp(-dx * MAX_STRAP_DEG * 0.85, MAX_STRAP_DEG);

    const now = performance.now();
    if (lastPointer.current) {
      const dt = Math.max(8, now - lastPointer.current.t);
      const vx = (e.clientX - lastPointer.current.x) / dt;
      p.velStrapZ = clamp(p.velStrapZ - vx * 6, 10);
    }
    lastPointer.current = { x: e.clientX, t: now };
    wakeRef.current();
  };

  const onPointerLeave = () => {
    const p = phys.current;
    p.targetX = 0;
    p.targetY = 0;
    p.targetStrapZ = 0;
    lastPointer.current = null;
    wakeRef.current();
  };

  const flick = (dir = 1) => {
    if (!enabled || reducedMotionRef.current) return;
    const p = phys.current;
    p.velStrapZ = clamp(p.velStrapZ + dir * 7, 11);
    p.velLagZ = clamp(p.velLagZ - dir * 2.8, 7);
    wakeRef.current();
  };

  return {
    assemblyRef,
    cardRef,
    backHookRef,
    onPointerMove,
    onPointerLeave,
    flick,
  };
}
