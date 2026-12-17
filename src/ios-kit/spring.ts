/**
 * Zero-dependency 60–120Hz CoreAnimation-style Spring Physics, Apple 0.55 Rubber-Banding,
 * and Trailing-Window Pointer Velocity Tracker.
 *
 * Designed to mutate DOM transforms / GPU individual transform properties directly via callbacks
 * without triggering React re-renders per frame.
 */

export interface SpringConfig {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly precision?: number;
}

export type SpringPresetId = "jensenOptimal" | "ios18Fluid" | "tacticalSnap" | "dynamicBounce";

export const SPRING_PRESETS: Record<SpringPresetId, SpringConfig & { readonly label: string; readonly subtitle: string }> = {
  jensenOptimal: {
    label: "JENSEN Optimal",
    subtitle: "Live site default — razor-crisp 120Hz critically damped UIKit glide (ζ ≈ 0.93)",
    stiffness: 490,
    damping: 38,
    mass: 0.94,
    precision: 0.0008,
  },
  ios18Fluid: {
    label: "iOS 18 Fluid",
    subtitle: "Classic critically damped UIKit sheet & navigation curve (ζ ≈ 0.90)",
    stiffness: 360,
    damping: 34,
    mass: 1,
    precision: 0.0008,
  },
  tacticalSnap: {
    label: "JENSEN Tactical",
    subtitle: "High-stiffness zero-overshoot trading terminal snap (ζ ≈ 0.94)",
    stiffness: 560,
    damping: 42,
    mass: 0.9,
    precision: 0.0008,
  },
  dynamicBounce: {
    label: "Dynamic Island",
    subtitle: "Under-damped elastic morphing capsule (ζ ≈ 0.63)",
    stiffness: 400,
    damping: 25,
    mass: 1,
    precision: 0.0008,
  },
};

/** Fast 0ms pointerdown tactile button compression & release spring. */
export const PRESS_SPRING_CONFIG: SpringConfig = {
  stiffness: 780,
  damping: 44,
  mass: 0.82,
  precision: 0.0008,
};

/**
 * Apple UIScrollView inverse-hyperbolic rubber-band resistance formula:
 * f(x, d, c) = (x * d * c) / (d + c * x), where c = 0.55.
 */
export function appleRubberBand(offset: number, dimension: number, constant = 0.55): number {
  if (dimension <= 0 || offset === 0) return 0;
  const sign = offset < 0 ? -1 : 1;
  const abs = Math.abs(offset);
  return sign * ((1 - 1 / ((abs * constant) / dimension + 1)) * dimension);
}

/** Applies rubber-banding only outside [min, max], preserving 1:1 tracking inside bounds. */
export function clampWithRubberBand(value: number, min: number, max: number, dimension: number, constant = 0.55): number {
  if (value < min) return min - appleRubberBand(min - value, dimension, constant);
  if (value > max) return max + appleRubberBand(value - max, dimension, constant);
  return value;
}

interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

/**
 * UIPanGestureRecognizer-style trailing-window velocity estimator (px/s).
 * Ignores stale samples > 85ms old so finger lift pauses do not zero out flick momentum.
 */
export class PointerVelocityTracker {
  private readonly samples: VelocitySample[] = [];

  reset(): void {
    this.samples.length = 0;
  }

  addSample(x: number, y: number, timeMs = performance.now()): void {
    this.samples.push({ x, y, t: timeMs });
    const cutoff = timeMs - 100;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
  }

  getVelocity(nowMs = performance.now()): { vx: number; vy: number } {
    if (this.samples.length < 2) return { vx: 0, vy: 0 };
    const latest = this.samples[this.samples.length - 1];
    if (nowMs - latest.t > 85) return { vx: 0, vy: 0 };

    let anchor = this.samples[0];
    for (let i = 0; i < this.samples.length - 1; i++) {
      const candidate = this.samples[i];
      if (latest.t - candidate.t <= 75) {
        anchor = candidate;
        break;
      }
    }
    const dtSeconds = (latest.t - anchor.t) / 1000;
    if (dtSeconds <= 0.001) return { vx: 0, vy: 0 };
    return {
      vx: (latest.x - anchor.x) / dtSeconds,
      vy: (latest.y - anchor.y) / dtSeconds,
    };
  }
}

export class SpringValue {
  private current: number;
  private target: number;
  private velocity = 0;
  private config: SpringConfig;
  private rafId: number | null = null;
  private lastTimeMs: number | null = null;
  private readonly listeners = new Set<(value: number, velocity: number) => void>();
  private onRestCallback?: () => void;

  constructor(initialValue: number, config: SpringConfig = SPRING_PRESETS.jensenOptimal) {
    this.current = initialValue;
    this.target = initialValue;
    this.config = config;
  }

  getValue(): number {
    return this.current;
  }

  getVelocity(): number {
    return this.velocity;
  }

  getTarget(): number {
    return this.target;
  }

  isAnimating(): boolean {
    return this.rafId !== null;
  }

  setConfig(config: SpringConfig): void {
    this.config = config;
  }

  subscribe(listener: (value: number, velocity: number) => void): () => void {
    this.listeners.add(listener);
    listener(this.current, this.velocity);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Direct 1:1 gesture tracking update — cancels active spring flight immediately. */
  setImmediate(value: number, velocity = 0): void {
    this.stop();
    this.current = value;
    this.target = value;
    this.velocity = velocity;
    this.emit();
  }

  /** Animates toward target, preserving current (or injected gesture release) velocity (px/s or units/s). */
  to(target: number, releaseVelocity?: number, onRest?: () => void): void {
    this.target = target;
    if (releaseVelocity !== undefined) {
      this.velocity = releaseVelocity;
    }
    this.onRestCallback = onRest;

    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      this.stop();
      this.current = target;
      this.velocity = 0;
      this.emit();
      onRest?.();
      return;
    }

    const precision = this.config.precision ?? 0.001;
    if (Math.abs(this.target - this.current) <= precision && Math.abs(this.velocity) <= precision * 10) {
      this.stop();
      this.current = target;
      this.velocity = 0;
      this.emit();
      onRest?.();
      return;
    }

    if (this.rafId === null && typeof window !== "undefined") {
      this.lastTimeMs = null;
      this.rafId = window.requestAnimationFrame(this.step);
    }
  }

  stop(): void {
    if (this.rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimeMs = null;
  }

  destroy(): void {
    this.stop();
    this.listeners.clear();
    this.onRestCallback = undefined;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.current, this.velocity);
    }
  }

  private readonly step = (nowMs: number): void => {
    if (this.lastTimeMs === null) {
      this.lastTimeMs = nowMs;
      this.rafId = window.requestAnimationFrame(this.step);
      return;
    }

    // Cap frame delta to 64ms so backgrounded tabs never explode integration,
    // and sub-step at <= 4ms (250Hz internal physics) for rock-solid stability across 60Hz & 120Hz ProMotion.
    const rawDt = Math.min(0.064, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    const { stiffness, damping, mass, precision = 0.001 } = this.config;
    const invMass = 1 / Math.max(0.05, mass);
    const substeps = Math.max(1, Math.ceil(rawDt / 0.004));
    const dt = rawDt / substeps;

    let x = this.current;
    let v = this.velocity;
    const target = this.target;

    for (let i = 0; i < substeps; i++) {
      const displacement = x - target;
      const force = -stiffness * displacement - damping * v;
      const accel = force * invMass;
      v += accel * dt;
      x += v * dt;
    }

    this.current = x;
    this.velocity = v;

    if (Math.abs(target - x) <= precision && Math.abs(v) <= Math.max(0.05, precision * 25)) {
      this.current = target;
      this.velocity = 0;
      this.rafId = null;
      this.lastTimeMs = null;
      this.emit();
      const cb = this.onRestCallback;
      this.onRestCallback = undefined;
      cb?.();
      return;
    }

    this.emit();
    this.rafId = window.requestAnimationFrame(this.step);
  };
}
