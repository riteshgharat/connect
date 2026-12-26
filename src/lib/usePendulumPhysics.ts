import { useEffect, useRef, useState, type PointerEvent } from 'react';

export interface CoupledPendulumState {
  /** Primary unified swing of the ENTIRE strap + D-ring + clasp + card assembly (anchored at top edge y=0) */
  strapZ: number;
  /** Gentle secondary card swivel lag around the metal swivel collar (tightly clamped so joint NEVER separates) */
  cardLagZ: number;
  /** Subtle 3D pitch (X) from holding angle / pointer Y */
  tiltX: number;
  /** Subtle 3D roll (Y) from holding angle / pointer X */
  tiltY: number;
  /** Horizontal parallax shift (px) for the rear clip arc visible inside the punch slot */
  backHookShiftX: number;
}

/**
 * Coupled 2-body spring-damper pendulum physics bounded strictly inside the phone viewport.
 * - Moves the ENTIRE strap + rivet + D-ring + card together from the top anchor (y = 0)
 * - Adds gentle secondary swivel lag on the card without ever breaking joint alignment
 * - Clamps angles tightly so corners NEVER overflow horizontally or vertically on mobile screens
 */
export function usePendulumPhysics(enabled = true) {
  const [state, setState] = useState<CoupledPendulumState>({
    strapZ: 0,
    cardLagZ: 0,
    tiltX: 0,
    tiltY: 0,
    backHookShiftX: 0,
  });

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
    lastTime: 0,
    initialized: false,
  });
  const wakeRef = useRef<() => void>(() => {});

  // Safe viewport-bounded angles (generous enough to FEEL real gravity, tight enough to never clip)
  const MAX_STRAP_DEG = 5.6;
  const MAX_LAG_DEG = 2.4;
  const MAX_TILT_DEG = 5.0;

  const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setState({ strapZ: 0, cardLagZ: 0, tiltX: 0, tiltY: 0, backHookShiftX: 0 });
      wakeRef.current = () => {};
      return;
    }

    const p = phys.current;
    if (!p.initialized) {
      p.initialized = true;
      p.strapZ = 2.2;
      p.velStrapZ = -4.0;
    }

    let rafId = 0;
    let running = false;
    let disposed = false;

    // Physical pendulum constants: alpha = -(g/L)*sin(theta - theta_g) - damping*omega
    const G_OVER_L = 42;
    const C_STRAP = 3.8;
    const K_LAG = 58;
    const C_LAG = 5.4;
    const K_TILT = 46;
    const C_TILT = 7.2;
    const EPS = 0.015;

    const step = (now: number) => {
      if (disposed) return;
      const dt = p.lastTime ? Math.min(0.032, (now - p.lastTime) / 1000) : 0.016;
      p.lastTime = now;

      // True nonlinear pendulum gravity restoring torque: - (g/L) * sin(angle - target)
      const diffRad = ((p.strapZ - p.targetStrapZ) * Math.PI) / 180;
      const restoringDeg = -G_OVER_L * (Math.sin(diffRad) * (180 / Math.PI));
      const accStrap = restoringDeg - C_STRAP * p.velStrapZ;
      p.velStrapZ += accStrap * dt;
      p.strapZ = clamp(p.strapZ + p.velStrapZ * dt, MAX_STRAP_DEG);

      // Secondary swivel lag: card trails strap momentum around the chrome swivel collar
      const lagTarget = clamp(-p.velStrapZ * 0.15, MAX_LAG_DEG);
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

      // 3D side-shift parallax for the rear clip arm visible inside the punch slot
      const backHookShiftX = clamp(p.tiltY * 0.65 - p.cardLagZ * 0.9, 3.6);

      setState({
        strapZ: Number(p.strapZ.toFixed(3)),
        cardLagZ: Number(p.cardLagZ.toFixed(3)),
        tiltX: Number(p.tiltX.toFixed(3)),
        tiltY: Number(p.tiltY.toFixed(3)),
        backHookShiftX: Number(backHookShiftX.toFixed(2)),
      });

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

    // Real-world gravity direction from DeviceOrientation (fallback / smooth portrait angle)
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const radGamma = (clamp(e.gamma, 45) * Math.PI) / 180;
      const radBeta = (clamp(e.beta - 50, 35) * Math.PI) / 180;
      p.targetStrapZ = -Math.sin(radGamma) * (MAX_STRAP_DEG * 1.15);
      p.targetY = Math.sin(radGamma) * MAX_TILT_DEG;
      p.targetX = -Math.sin(radBeta) * (MAX_TILT_DEG * 0.9);
      wake();
    };

    // Real-world accelerometer gravity + lateral inertia kick when moving/tilting phone in hand!
    const handleMotion = (e: DeviceMotionEvent) => {
      let changed = false;
      const acc = e.acceleration;
      if (acc && acc.x != null && Math.abs(acc.x) > 0.15) {
        const impulse = clamp(-acc.x * 1.8, 12);
        p.velStrapZ = clamp(p.velStrapZ + impulse * 0.22, 22);
        changed = true;
      }
      const g = e.accelerationIncludingGravity;
      if (g && g.x != null && g.y != null) {
        const gMag = Math.hypot(g.x, g.y);
        if (gMag > 2.5) {
          const gravityAngleRad = Math.atan2(g.x, -g.y);
          const deg = (gravityAngleRad * 180) / Math.PI;
          p.targetStrapZ = clamp(deg * 0.16, MAX_STRAP_DEG);
          changed = true;
        }
      }
      if (changed) wake();
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('devicemotion', handleMotion, true);
    wake();

    return () => {
      disposed = true;
      running = false;
      wakeRef.current = () => {};
      cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('devicemotion', handleMotion, true);
    };
  }, [enabled]);

  const lastPointer = useRef<{ x: number; t: number } | null>(null);

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!enabled) return;
    const p = phys.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - rect.left) / rect.width - 0.5;
    const dy = (e.clientY - rect.top) / rect.height - 0.5;
    p.targetY = clamp(dx * MAX_TILT_DEG * 1.6, MAX_TILT_DEG);
    p.targetX = clamp(-dy * MAX_TILT_DEG * 1.2, MAX_TILT_DEG);
    p.targetStrapZ = clamp(-dx * MAX_STRAP_DEG * 0.9, MAX_STRAP_DEG);

    const now = performance.now();
    if (lastPointer.current) {
      const dt = Math.max(8, now - lastPointer.current.t);
      const vx = (e.clientX - lastPointer.current.x) / dt;
      p.velStrapZ = clamp(p.velStrapZ - vx * 12, 16);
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
    if (!enabled) return;
    const p = phys.current;
    p.velStrapZ = clamp(p.velStrapZ + dir * 13, 18);
    p.velLagZ = clamp(p.velLagZ - dir * 5, 10);
    wakeRef.current();
  };

  /** Unified outer wrapper: moves the STRAP + RIVET + D-RING + SWIVEL + CARD together from y=0 */
  const assemblyStyle = enabled
    ? {
        transform: `rotateZ(${state.strapZ}deg)`,
        transformOrigin: '50% 0%',
        willChange: 'transform',
      }
    : undefined;

  /** Secondary card motion around the swivel barrel (tightly clamped so hook stays seated in slot) */
  const cardStyle = enabled
    ? {
        transform: `perspective(1000px) rotateZ(${state.cardLagZ}deg) rotateX(${state.tiltX}deg) rotateY(${state.tiltY}deg)`,
        transformOrigin: '50% -32px',
        willChange: 'transform',
      }
    : undefined;

  return {
    state,
    assemblyStyle,
    cardStyle,
    onPointerMove,
    onPointerLeave,
    flick,
  };
}
