import { useEffect, useRef, useState, type PointerEvent } from "react";
import { triggerIosHaptic } from "./haptics";
import { appleRubberBand, PointerVelocityTracker, SPRING_PRESETS, SpringValue, type SpringConfig } from "./spring";

export interface IosDynamicPillProps {
  readonly symbol: string;
  readonly leverage: string;
  readonly pnlUsd: number;
  readonly pnlPct: number;
  readonly shieldPrice: string;
  readonly springConfig?: SpringConfig;
  readonly onAction?: (action: string) => void;
  readonly onVelocitySample?: (vy: number) => void;
}

/**
 * Dynamic Island / Live Activity morphing top capsule.
 * Smoothly interpolates width, height, corner radius, and content opacity on a single 120Hz SpringValue [0..1]
 * with pull-down-to-expand and flick-up-to-collapse gesture support.
 */
export function IosDynamicPill({
  symbol,
  leverage,
  pnlUsd,
  pnlPct,
  shieldPrice,
  springConfig = SPRING_PRESETS.dynamicBounce,
  onAction,
  onVelocitySample,
}: IosDynamicPillProps) {
  const [expanded, setExpanded] = useState(false);
  const capsuleRef = useRef<HTMLDivElement>(null);
  const compactRef = useRef<HTMLDivElement>(null);
  const expandedRef = useRef<HTMLDivElement>(null);
  const morphSpring = useRef<SpringValue | null>(null);
  const dragYSpring = useRef<SpringValue | null>(null);
  const velocityTracker = useRef(new PointerVelocityTracker());
  const gesture = useRef<{ active: boolean; pointerId: number; startY: number; moved: boolean; baseMorph: number }>({
    active: false,
    pointerId: -1,
    startY: 0,
    moved: false,
    baseMorph: 0,
  });

  const applyFrame = () => {
    const el = capsuleRef.current;
    if (!el || !morphSpring.current || !dragYSpring.current) return;
    const rawP = morphSpring.current.getValue();
    const p = Math.max(-0.15, Math.min(1.2, rawP));
    const clamped = Math.max(0, Math.min(1, p));
    const yShift = dragYSpring.current.getValue();

    // Interpolate geometry without layout reflow using GPU scale/size CSS vars on isolated fixed capsule
    const width = 248 + (352 - 248) * p;
    const height = 40 + (188 - 40) * Math.max(0, p);
    const radius = 20 + (26 - 20) * clamped;

    el.style.width = `${Math.max(210, width).toFixed(1)}px`;
    el.style.height = `${Math.max(36, height).toFixed(1)}px`;
    el.style.borderRadius = `${radius.toFixed(1)}px`;
    el.style.transform = `translate3d(0, ${yShift.toFixed(2)}px, 0)`;

    if (compactRef.current) {
      const cOp = Math.max(0, 1 - clamped * 2.5);
      compactRef.current.style.opacity = cOp.toFixed(3);
      compactRef.current.style.pointerEvents = clamped < 0.3 ? "auto" : "none";
    }
    if (expandedRef.current) {
      const eOp = Math.max(0, (clamped - 0.32) / 0.68);
      expandedRef.current.style.opacity = eOp.toFixed(3);
      expandedRef.current.style.transform = `scale3d(${(0.92 + 0.08 * clamped).toFixed(3)}, ${(0.92 + 0.08 * clamped).toFixed(3)}, 1)`;
      expandedRef.current.style.pointerEvents = clamped > 0.65 ? "auto" : "none";
    }
  };

  useEffect(() => {
    const m = new SpringValue(0, springConfig);
    const y = new SpringValue(0, SPRING_PRESETS.ios18Fluid);
    morphSpring.current = m;
    dragYSpring.current = y;
    const u1 = m.subscribe(applyFrame);
    const u2 = y.subscribe(applyFrame);
    return () => {
      u1();
      u2();
      m.destroy();
      y.destroy();
    };
  }, []);

  useEffect(() => {
    morphSpring.current?.setConfig(springConfig);
  }, [springConfig]);

  useEffect(() => {
    if (!gesture.current.active) {
      morphSpring.current?.to(expanded ? 1 : 0);
    }
  }, [expanded]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button[data-pill-action]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    capsuleRef.current?.setPointerCapture?.(e.pointerId);
    velocityTracker.current.reset();
    velocityTracker.current.addSample(e.clientX, e.clientY);
    gesture.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      moved: false,
      baseMorph: morphSpring.current?.getValue() ?? (expanded ? 1 : 0),
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    velocityTracker.current.addSample(e.clientX, e.clientY);
    const dy = e.clientY - g.startY;
    if (!g.moved && Math.abs(dy) > 6) g.moved = true;
    if (!g.moved) return;

    const nextMorph = g.baseMorph + dy / 145;
    if (nextMorph > 1) {
      morphSpring.current?.setImmediate(1 + appleRubberBand(nextMorph - 1, 0.35, 0.45));
      dragYSpring.current?.setImmediate(appleRubberBand(dy - (1 - g.baseMorph) * 145, 28, 0.55));
    } else if (nextMorph < 0) {
      morphSpring.current?.setImmediate(0);
      dragYSpring.current?.setImmediate(appleRubberBand(dy + g.baseMorph * 145, 24, 0.55));
    } else {
      morphSpring.current?.setImmediate(nextMorph);
      dragYSpring.current?.setImmediate(0);
    }
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    g.active = false;
    capsuleRef.current?.releasePointerCapture?.(e.pointerId);
    const { vy } = velocityTracker.current.getVelocity();
    onVelocitySample?.(vy);
    dragYSpring.current?.to(0);

    if (!cancelled && !g.moved) {
      const next = !expanded;
      triggerIosHaptic(next ? "medium" : "light");
      setExpanded(next);
      morphSpring.current?.to(next ? 1 : 0);
      return;
    }

    const cur = morphSpring.current?.getValue() ?? 0;
    const shouldExpand = vy > 420 ? true : vy < -340 ? false : cur > 0.48;
    triggerIosHaptic(shouldExpand ? "medium" : "light");
    setExpanded(shouldExpand);
    morphSpring.current?.to(shouldExpand ? 1 : 0, vy / 180);
  };

  const positive = pnlUsd >= 0;
  const pnlStr = `${positive ? "+" : "-"}$${Math.abs(pnlUsd).toFixed(2)}`;
  const pctStr = `${positive ? "+" : ""}${pnlPct.toFixed(1)}%`;

  return (
    <>
      {expanded ? (
        <div
          className="jik-island-scrim"
          aria-hidden="true"
          onClick={() => {
            triggerIosHaptic("light");
            setExpanded(false);
          }}
        />
      ) : null}
      <div className="jik-island-dock">
        <div
          ref={capsuleRef}
          role="region"
          aria-label="Live trade activity capsule"
          aria-expanded={expanded}
          className={`jik-island${expanded ? " is-expanded" : ""}${positive ? " is-win" : " is-loss"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={e => onPointerEnd(e, false)}
          onPointerCancel={e => onPointerEnd(e, true)}
        >
          {/* Compact Pill View */}
          <div ref={compactRef} className="jik-island__compact">
            <span className="jik-island__live-dot" aria-hidden="true" />
            <span className="jik-island__pair">
              {symbol} <em>{leverage}</em>
            </span>
            <strong className="jik-island__pnl">{pnlStr}</strong>
          </div>

          {/* Expanded Live Activity Deck */}
          <div ref={expandedRef} className="jik-island__expanded">
            <div className="jik-island__exp-top">
              <div>
                <span className="jik-island__eyebrow">FAST AGENT · LIVE ACTIVITY</span>
                <div className="jik-island__title">
                  <strong>{symbol}-USDC</strong>
                  <span className="jik-island__lev-pill">{leverage} LONG</span>
                </div>
              </div>
              <div className="jik-island__exp-pnl">
                <strong>{pnlStr}</strong>
                <small>{pctStr}</small>
              </div>
            </div>

            <div className="jik-island__telemetry">
              <span>L2 Shield Trail: <strong>{shieldPrice}</strong></span>
              <span>Fill: <strong>0.64s · Chain 999</strong></span>
            </div>

            <div className="jik-island__actions">
              <button
                type="button"
                data-pill-action="tp50"
                className="jik-island__btn jik-island__btn--ghost"
                onClick={() => {
                  triggerIosHaptic("medium");
                  onAction?.("Locked 50% Take-Profit");
                }}
              >
                Take 50% TP
              </button>
              <button
                type="button"
                data-pill-action="shield"
                className="jik-island__btn jik-island__btn--ghost"
                onClick={() => {
                  triggerIosHaptic("light");
                  onAction?.("Tightened L2 Shield +0.4%");
                }}
              >
                +Tighten Shield
              </button>
              <button
                type="button"
                data-pill-action="close"
                className="jik-island__btn jik-island__btn--lime"
                onClick={() => {
                  triggerIosHaptic("success");
                  onAction?.(`Cashed out ${pnlStr}`);
                  setExpanded(false);
                }}
              >
                Cash Out
              </button>
            </div>
            <div className="jik-island__grabber" aria-hidden="true" />
          </div>
        </div>
      </div>
    </>
  );
}
