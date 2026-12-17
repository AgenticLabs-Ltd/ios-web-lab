import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { triggerIosHaptic } from "./haptics";
import { appleRubberBand, PointerVelocityTracker, SPRING_PRESETS, SpringValue, type SpringConfig } from "./spring";

export type SheetDetent = "half" | "full";

export interface IosSheetProps {
  readonly open: boolean;
  readonly initialDetent?: SheetDetent;
  readonly title: string;
  readonly subtitle?: string;
  readonly onClose: () => void;
  readonly stageRef?: RefObject<HTMLElement | null>;
  readonly springConfig?: SpringConfig;
  readonly onVelocitySample?: (vy: number) => void;
  readonly children: ReactNode;
}

/**
 * UISheetPresentationController for Web:
 * - Multi-detent (half 46% <-> full 89% <-> closed)
 * - 1:1 finger tracking with Apple 0.55 rubber-band stretch above top detent
 * - Velocity-seeded spring flick snapping & flick-to-dismiss
 * - Seamless inner scroll-view -> sheet-drag handoff when scrollTop === 0
 * - Synchronized 3D recession scaling of the background stage (scale 0.948 + 22px top radius)
 * - Post-drag synthetic click guard so dragging over list rows never fires a row click
 */
export function IosSheet({
  open,
  initialDetent = "half",
  title,
  subtitle,
  onClose,
  stageRef,
  springConfig = SPRING_PRESETS.jensenOptimal,
  onVelocitySample,
  children,
}: IosSheetProps) {
  const [mounted, setMounted] = useState(open);
  const [detent, setDetent] = useState<SheetDetent>(initialDetent);
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const ySpring = useRef<SpringValue | null>(null);
  const velocityTracker = useRef(new PointerVelocityTracker());
  const suppressClickUntilRef = useRef(0);
  const metricsRef = useRef({ vh: 844, fullY: 96, halfY: 390, closedY: 860 });
  const dragRef = useRef<{
    active: boolean;
    draggingSheet: boolean;
    pointerId: number;
    startY: number;
    sheetStartY: number;
    fromScrollArea: boolean;
  }>({
    active: false,
    draggingSheet: false,
    pointerId: -1,
    startY: 0,
    sheetStartY: 0,
    fromScrollArea: false,
  });

  const computeMetrics = () => {
    const vh = typeof window !== "undefined" ? window.innerHeight : 844;
    const fullY = Math.round(vh * 0.11);
    const halfY = Math.round(vh * 0.46);
    const closedY = vh + 24;
    metricsRef.current = { vh, fullY, halfY, closedY };
    return metricsRef.current;
  };

  const syncVisuals = (y: number) => {
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    const { fullY, closedY } = metricsRef.current;
    if (sheet) {
      sheet.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    }
    const progress = Math.max(0, Math.min(1, (closedY - y) / Math.max(1, closedY - fullY)));
    if (backdrop) {
      backdrop.style.opacity = (progress * 0.68).toFixed(3);
    }
    const stage = stageRef?.current;
    if (stage) {
      if (progress <= 0.002) {
        stage.style.transform = "";
        stage.style.borderRadius = "";
        stage.style.filter = "";
      } else {
        const scale = 1 - progress * 0.052;
        const shiftY = progress * 6;
        const radius = progress * 22;
        stage.style.transform = `translate3d(0, ${shiftY.toFixed(2)}px, 0) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
        stage.style.borderRadius = `${radius.toFixed(1)}px`;
      }
    }
  };

  useEffect(() => {
    const m = computeMetrics();
    const spring = new SpringValue(m.closedY, springConfig);
    ySpring.current = spring;
    const unsub = spring.subscribe(y => syncVisuals(y));
    const onResize = () => computeMetrics();
    window.addEventListener("resize", onResize);
    return () => {
      unsub();
      spring.destroy();
      window.removeEventListener("resize", onResize);
      const stage = stageRef?.current;
      if (stage) {
        stage.style.transform = "";
        stage.style.borderRadius = "";
      }
    };
  }, []);

  useEffect(() => {
    ySpring.current?.setConfig(springConfig);
  }, [springConfig]);

  useEffect(() => {
    const m = computeMetrics();
    if (open) {
      setMounted(true);
      setDetent(initialDetent);
    } else if (mounted) {
      ySpring.current?.to(m.closedY, undefined, () => {
        setMounted(false);
      });
    }
  }, [open, initialDetent]);

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    const m = computeMetrics();
    ySpring.current?.setImmediate(m.closedY);
    const raf = window.requestAnimationFrame(() => {
      const targetY = initialDetent === "full" ? m.fullY : m.halfY;
      ySpring.current?.to(targetY);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mounted, open, initialDetent]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        triggerIosHaptic("light");
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const snapToDetent = (next: SheetDetent | "close", velocity = 0) => {
    const m = computeMetrics();
    if (next === "close") {
      triggerIosHaptic("light");
      ySpring.current?.to(m.closedY, Math.max(0, velocity), () => {
        setMounted(false);
      });
      onClose();
      return;
    }
    if (next !== detent) {
      triggerIosHaptic("medium");
      setDetent(next);
    } else {
      triggerIosHaptic("selection");
    }
    ySpring.current?.to(next === "full" ? m.fullY : m.halfY, velocity);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button[data-sheet-no-drag]")) return;

    const inScroll = Boolean(scrollRef.current && scrollRef.current.contains(target));
    velocityTracker.current.reset();
    velocityTracker.current.addSample(e.clientX, e.clientY);

    dragRef.current = {
      active: true,
      draggingSheet: !inScroll,
      pointerId: e.pointerId,
      startY: e.clientY,
      sheetStartY: ySpring.current?.getValue() ?? metricsRef.current.halfY,
      fromScrollArea: inScroll,
    };

    if (!inScroll) {
      try {
        sheetRef.current?.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    velocityTracker.current.addSample(e.clientX, e.clientY);
    const dy = e.clientY - d.startY;

    if (!d.draggingSheet && d.fromScrollArea) {
      const scroller = scrollRef.current;
      const atTop = !scroller || scroller.scrollTop <= 0;
      const inHalfDetent = detent === "half";
      if ((atTop && dy > 7) || (inHalfDetent && dy < -7 && atTop)) {
        d.draggingSheet = true;
        d.startY = e.clientY;
        d.sheetStartY = ySpring.current?.getValue() ?? metricsRef.current.halfY;
        try {
          sheetRef.current?.setPointerCapture?.(e.pointerId);
        } catch {
          /* ignore */
        }
      } else {
        return;
      }
    }

    if (d.draggingSheet) {
      if (e.cancelable) e.preventDefault();
      const { fullY } = metricsRef.current;
      const rawY = d.sheetStartY + (e.clientY - d.startY);
      const nextY = rawY < fullY ? fullY - appleRubberBand(fullY - rawY, 150, 0.55) : rawY;
      ySpring.current?.setImmediate(nextY);
    }
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    const wasDragging = d.draggingSheet && Math.abs(e.clientY - d.startY) > 4;
    const engagedDrag = d.draggingSheet;
    d.active = false;
    d.draggingSheet = false;
    try {
      sheetRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }

    if (!engagedDrag) return;
    if (wasDragging) {
      suppressClickUntilRef.current = performance.now() + 200;
    }

    const { vy } = velocityTracker.current.getVelocity();
    onVelocitySample?.(vy);
    const curY = ySpring.current?.getValue() ?? metricsRef.current.halfY;
    const { fullY, halfY, closedY } = metricsRef.current;

    if (vy > 920) {
      if (detent === "full" && curY < halfY + 70 && vy < 1850) {
        snapToDetent("half", vy);
      } else {
        snapToDetent("close", vy);
      }
      return;
    }
    if (vy < -680) {
      snapToDetent("full", vy);
      return;
    }

    const midFullHalf = (fullY + halfY) / 2;
    const dismissCutoff = halfY + (closedY - halfY) * 0.36;
    if (curY > dismissCutoff) {
      snapToDetent("close", vy);
    } else if (curY < midFullHalf) {
      snapToDetent("full", vy);
    } else {
      snapToDetent("half", vy);
    }
  };

  const handleClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClickUntilRef.current > 0 && performance.now() <= suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div className="jik-sheet-portal" role="dialog" aria-modal="true" aria-label={title}>
      <div
        ref={backdropRef}
        className="jik-sheet-backdrop"
        onClick={() => snapToDetent("close")}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        className="jik-sheet"
        style={{ transform: "translate3d(0, 100%, 0)" }}
        onClickCapture={handleClickCapture}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div className="jik-sheet__handle-zone">
          <div className="jik-sheet__grabber" aria-hidden="true" />
          <div className="jik-sheet__header">
            <div>
              <h2>{title}</h2>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
            <div className="jik-sheet__header-actions">
              <button
                type="button"
                data-sheet-no-drag="true"
                className="jik-sheet__detent-pill"
                onClick={() => snapToDetent(detent === "half" ? "full" : "half")}
              >
                {detent === "half" ? "Expand ↑" : "Half ↓"}
              </button>
              <button
                type="button"
                data-sheet-no-drag="true"
                className="jik-sheet__close"
                aria-label="Close sheet"
                onClick={() => snapToDetent("close")}
              >
                ×
              </button>
            </div>
          </div>
        </div>
        <div
          ref={scrollRef}
          className="jik-sheet__scroll"
          style={{ overflowY: detent === "full" ? "auto" : "hidden" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
