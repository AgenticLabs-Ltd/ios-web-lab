import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent, type ReactNode } from "react";
import { triggerIosHaptic } from "./haptics";
import { appleRubberBand, clampWithRubberBand, PointerVelocityTracker, SPRING_PRESETS, SpringValue, type SpringConfig } from "./spring";

export interface SwipeActionItem {
  readonly id: string;
  readonly label: string;
  readonly tone: "lime" | "danger";
  readonly onTrigger: () => void;
}

const SWIPE_ROW_EXCLUSIVE_EVENT = "jik:swipe-row-open";

/**
 * UISwipeActionsConfiguration row:
 * Horizontal left-swipe reveals tactile quick-action buttons with 0.55 rubber-band resistance,
 * automatic sibling-row closing, pointercancel scroll-safety, and haptic snap at the action drawer width.
 */
export function IosSwipeRow({
  children,
  actions,
  springConfig = SPRING_PRESETS.jensenOptimal,
  onSelect,
}: {
  readonly children: ReactNode;
  readonly actions: readonly SwipeActionItem[];
  readonly springConfig?: SpringConfig;
  readonly onSelect?: () => void;
}) {
  const rowId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const xSpring = useRef<SpringValue | null>(null);
  const velocityTracker = useRef(new PointerVelocityTracker());
  const [open, setOpen] = useState(false);
  const drawerWidth = actions.length * 76;

  const gesture = useRef<{
    active: boolean;
    captured: boolean;
    lockedAxis: "x" | "y" | null;
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    crossedHaptic: boolean;
  }>({
    active: false,
    captured: false,
    lockedAxis: null,
    pointerId: -1,
    startX: 0,
    startY: 0,
    baseX: 0,
    crossedHaptic: false,
  });

  useEffect(() => {
    const s = new SpringValue(0, springConfig);
    xSpring.current = s;
    const unsub = s.subscribe(x => {
      if (contentRef.current) {
        contentRef.current.style.transform = Math.abs(x) <= 0.15 && !s.isAnimating() ? "" : `translate3d(${x.toFixed(2)}px, 0, 0)`;
      }
    });
    const onOtherRowOpen = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && detail !== rowId) {
        setOpen(false);
        s.to(0);
      }
    };
    window.addEventListener(SWIPE_ROW_EXCLUSIVE_EVENT, onOtherRowOpen);
    return () => {
      unsub();
      s.destroy();
      window.removeEventListener(SWIPE_ROW_EXCLUSIVE_EVENT, onOtherRowOpen);
    };
  }, [rowId]);

  useEffect(() => {
    xSpring.current?.setConfig(springConfig);
  }, [springConfig]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    velocityTracker.current.reset();
    velocityTracker.current.addSample(e.clientX, e.clientY);
    gesture.current = {
      active: true,
      captured: false,
      lockedAxis: null,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: xSpring.current?.getValue() ?? 0,
      crossedHaptic: open,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (!g.lockedAxis) {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      g.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
      if (g.lockedAxis === "x") {
        window.dispatchEvent(new CustomEvent(SWIPE_ROW_EXCLUSIVE_EVENT, { detail: rowId }));
        try {
          contentRef.current?.setPointerCapture?.(e.pointerId);
          g.captured = true;
        } catch {
          /* ignore */
        }
      } else {
        g.active = false;
        return;
      }
    }

    velocityTracker.current.addSample(e.clientX, e.clientY);
    const rawX = g.baseX + dx;
    const nextX = clampWithRubberBand(rawX, -drawerWidth, 0, 68, 0.52);
    xSpring.current?.setImmediate(nextX);

    if (!g.crossedHaptic && nextX <= -drawerWidth * 0.65) {
      g.crossedHaptic = true;
      triggerIosHaptic("selection");
    } else if (g.crossedHaptic && nextX > -drawerWidth * 0.45) {
      g.crossedHaptic = false;
    }
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    g.active = false;
    if (g.captured) {
      try {
        contentRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      g.captured = false;
    }

    // Never fire row selection if iOS Safari cancelled touch due to vertical page scroll
    if (cancelled) {
      xSpring.current?.to(open ? -drawerWidth : 0);
      return;
    }

    if (g.lockedAxis !== "x") {
      const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
      if (movedDist > 10) return;
      if (open) {
        setOpen(false);
        triggerIosHaptic("selection");
        xSpring.current?.to(0);
      } else {
        window.dispatchEvent(new CustomEvent(SWIPE_ROW_EXCLUSIVE_EVENT, { detail: rowId }));
        triggerIosHaptic("light");
        onSelect?.();
      }
      return;
    }

    const { vx } = velocityTracker.current.getVelocity();
    const curX = xSpring.current?.getValue() ?? 0;
    const shouldOpen = vx < -340 ? true : vx > 280 ? false : curX < -drawerWidth * 0.45;
    setOpen(shouldOpen);
    if (shouldOpen) {
      window.dispatchEvent(new CustomEvent(SWIPE_ROW_EXCLUSIVE_EVENT, { detail: rowId }));
    }
    triggerIosHaptic(shouldOpen ? "medium" : "selection");
    xSpring.current?.to(shouldOpen ? -drawerWidth : 0, vx);
  };

  return (
    <div className="jik-swipe-row">
      <div className="jik-swipe-row__actions" style={{ width: `${drawerWidth}px` }}>
        {actions.map(act => (
          <button
            key={act.id}
            type="button"
            className={`jik-swipe-row__action jik-swipe-row__action--${act.tone}`}
            onClick={() => {
              triggerIosHaptic(act.tone === "lime" ? "success" : "heavy");
              setOpen(false);
              xSpring.current?.to(0);
              act.onTrigger();
            }}
          >
            {act.label}
          </button>
        ))}
      </div>
      <div
        ref={contentRef}
        className="jik-swipe-row__surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={e => onPointerEnd(e, false)}
        onPointerCancel={e => onPointerEnd(e, true)}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * UINavigationController interactive push/pop stack with 1:1 left-edge swipe-back,
 * zero 1-frame mount flash, and -28% underlying screen parallax + dim scrim.
 */
export function IosPushStack({
  detailOpen,
  onPop,
  rootView,
  detailView,
  springConfig = SPRING_PRESETS.jensenOptimal,
  onVelocitySample,
}: {
  readonly detailOpen: boolean;
  readonly onPop: () => void;
  readonly rootView: ReactNode;
  readonly detailView: ReactNode;
  readonly springConfig?: SpringConfig;
  readonly onVelocitySample?: (vx: number) => void;
}) {
  const [mountedDetail, setMountedDetail] = useState(detailOpen);
  const hostRef = useRef<HTMLDivElement>(null);
  const rootLayerRef = useRef<HTMLDivElement>(null);
  const detailLayerRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const progressSpring = useRef<SpringValue | null>(null);
  const velocityTracker = useRef(new PointerVelocityTracker());
  const suppressClickUntilRef = useRef(0);
  const swipe = useRef<{ active: boolean; dragging: boolean; captured: boolean; pointerId: number; startX: number; startY: number }>({
    active: false,
    dragging: false,
    captured: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
  });

  const applyLayers = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    if (rootLayerRef.current) {
      const rootShiftPct = -28 * clamped;
      rootLayerRef.current.style.transform = clamped <= 0.001 ? "" : `translate3d(${rootShiftPct.toFixed(2)}%, 0, 0)`;
    }
    if (scrimRef.current) {
      scrimRef.current.style.opacity = (clamped * 0.42).toFixed(3);
      scrimRef.current.style.pointerEvents = "none";
    }
    if (detailLayerRef.current) {
      const detailShiftPct = (1 - clamped) * 100;
      detailLayerRef.current.style.transform = `translate3d(${detailShiftPct.toFixed(2)}%, 0, 0)`;
    }
  };

  useEffect(() => {
    const s = new SpringValue(detailOpen ? 1 : 0, springConfig);
    progressSpring.current = s;
    const unsub = s.subscribe(applyLayers);
    return () => {
      unsub();
      s.destroy();
    };
  }, []);

  useEffect(() => {
    progressSpring.current?.setConfig(springConfig);
  }, [springConfig]);

  useEffect(() => {
    if (detailOpen) {
      setMountedDetail(true);
    } else if (mountedDetail) {
      progressSpring.current?.to(0, undefined, () => {
        setMountedDetail(false);
      });
    }
  }, [detailOpen]);

  useLayoutEffect(() => {
    if (!mountedDetail || !detailOpen) return;
    progressSpring.current?.setImmediate(0);
    const raf = window.requestAnimationFrame(() => {
      progressSpring.current?.to(1);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mountedDetail, detailOpen]);

  const onDetailPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!detailOpen || (e.pointerType === "mouse" && e.button !== 0)) return;
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localX = e.clientX - rect.left;
    const isEdgeHandle = Boolean((e.target as HTMLElement).closest("[data-edge-swipe-handle]"));
    if (localX > 52 && !isEdgeHandle) return;

    velocityTracker.current.reset();
    velocityTracker.current.addSample(e.clientX, e.clientY);
    swipe.current = {
      active: true,
      dragging: false,
      captured: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const onDetailPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    if (!sw.active || e.pointerId !== sw.pointerId) return;
    const dx = e.clientX - sw.startX;
    const dy = e.clientY - sw.startY;

    if (!sw.dragging) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (dx > Math.abs(dy)) {
        sw.dragging = true;
        try {
          detailLayerRef.current?.setPointerCapture?.(e.pointerId);
          sw.captured = true;
        } catch {
          /* ignore */
        }
      } else {
        sw.active = false;
        return;
      }
    }

    velocityTracker.current.addSample(e.clientX, e.clientY);
    const width = hostRef.current?.clientWidth || 360;
    const rawProgress = 1 - Math.max(-24, dx) / width;
    const p = rawProgress > 1 ? 1 + appleRubberBand(rawProgress - 1, 0.08, 0.4) : Math.max(0, rawProgress);
    progressSpring.current?.setImmediate(p);
  };

  const onDetailPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    if (!sw.active || e.pointerId !== sw.pointerId) return;
    const wasDragging = sw.dragging;
    sw.active = false;
    sw.dragging = false;
    if (sw.captured) {
      try {
        detailLayerRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      sw.captured = false;
    }
    if (!wasDragging) return;

    suppressClickUntilRef.current = performance.now() + 200;

    const { vx } = velocityTracker.current.getVelocity();
    onVelocitySample?.(vx);
    const width = hostRef.current?.clientWidth || 360;
    const curP = progressSpring.current?.getValue() ?? 1;
    const shouldPop = vx > 420 || (vx > -180 && curP < 0.56);

    if (shouldPop) {
      triggerIosHaptic("medium");
      progressSpring.current?.to(0, -vx / width, () => {
        setMountedDetail(false);
      });
      onPop();
    } else {
      triggerIosHaptic("selection");
      progressSpring.current?.to(1, -vx / width);
    }
  };

  const handleDetailClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClickUntilRef.current > 0 && performance.now() <= suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div ref={hostRef} className="jik-nav-stack">
      <div ref={rootLayerRef} className="jik-nav-stack__root" inert={detailOpen || undefined}>
        {rootView}
      </div>
      {mountedDetail ? (
        <>
          <div ref={scrimRef} className="jik-nav-stack__scrim" aria-hidden="true" />
          <div
            ref={detailLayerRef}
            className="jik-nav-stack__detail"
            style={{ transform: "translate3d(100%, 0, 0)" }}
            onClickCapture={handleDetailClickCapture}
            onPointerDown={onDetailPointerDown}
            onPointerMove={onDetailPointerMove}
            onPointerUp={onDetailPointerEnd}
            onPointerCancel={onDetailPointerEnd}
          >
            <div className="jik-nav-stack__edge-pill" data-edge-swipe-handle="true" aria-hidden="true" />
            {detailView}
          </div>
        </>
      ) : null}
    </div>
  );
}
