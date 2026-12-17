import { useEffect, useRef, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from "react";
import { triggerIosHaptic, type HapticStyle } from "./haptics";
import { PRESS_SPRING_CONFIG, SpringValue, type SpringConfig } from "./spring";

export interface IosPressableProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children: ReactNode;
  readonly pressScale?: number;
  readonly haptic?: HapticStyle | false;
  readonly springConfig?: SpringConfig;
  readonly variant?: "lime-chamfer" | "glass-squircle" | "dark-tactical";
}

/**
 * 0ms UIButton-equivalent tactile pressable.
 * Compresses immediately on frame 1 of pointerdown via direct GPU scale3d (bypassing Safari's ~100ms :active delay),
 * fires a single crisp Taptic pulse on touch-down, and cancels cleanly if the finger scrolls > 9px.
 */
export function IosPressable({
  children,
  pressScale = 0.966,
  haptic = "light",
  springConfig = PRESS_SPRING_CONFIG,
  variant = "glass-squircle",
  className = "",
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onClick,
  disabled,
  ...rest
}: IosPressableProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const springRef = useRef<SpringValue | null>(null);
  const startPt = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });

  useEffect(() => {
    const spring = new SpringValue(1, springConfig);
    springRef.current = spring;
    const unsub = spring.subscribe(scale => {
      const el = btnRef.current;
      if (!el) return;
      el.style.transform =
        Math.abs(scale - 1) <= 0.0012 && !spring.isAnimating()
          ? ""
          : `scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
    });
    return () => {
      unsub();
      spring.destroy();
    };
  }, []);

  useEffect(() => {
    springRef.current?.setConfig(springConfig);
  }, [springConfig]);

  const release = (velocityBoost = 0) => {
    if (!startPt.current.active) return;
    startPt.current.active = false;
    btnRef.current?.removeAttribute("data-pressed");
    springRef.current?.to(1, velocityBoost);
  };

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    startPt.current = { x: e.clientX, y: e.clientY, active: true };
    btnRef.current?.setAttribute("data-pressed", "true");
    springRef.current?.to(pressScale, -0.85);
    if (haptic) triggerIosHaptic(haptic);
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(e);
    if (!startPt.current.active) return;
    const dx = e.clientX - startPt.current.x;
    const dy = e.clientY - startPt.current.y;
    if (dx * dx + dy * dy > 81) {
      release(0);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    onPointerUp?.(e);
    release(0.38);
  };

  return (
    <button
      ref={btnRef}
      type="button"
      disabled={disabled}
      className={`jik-pressable jik-pressable--${variant}${className ? ` ${className}` : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={e => {
        onPointerCancel?.(e);
        release(0);
      }}
      onPointerLeave={e => {
        onPointerLeave?.(e);
        if (e.pointerType === "mouse") release(0);
      }}
      onClick={onClick}
      {...rest}
    >
      {children}
    </button>
  );
}
