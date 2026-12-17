import { useEffect, useLayoutEffect, useRef, type PointerEvent } from "react";
import { triggerIosHaptic } from "./haptics";
import { clampWithRubberBand, PointerVelocityTracker, PRESS_SPRING_CONFIG, SPRING_PRESETS, SpringValue, type SpringConfig } from "./spring";

export interface SegmentedOption<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly badge?: string;
}

export interface IosSegmentedProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly springConfig?: SpringConfig;
  readonly ariaLabel: string;
}

/**
 * UISegmentedControl equivalent supporting BOTH 1-tap switching AND continuous thumb drag-scrubbing
 * with 0.55 edge rubber-banding, per-segment Taptic detent ticks, vertical-scroll safety, and spring velocity snap.
 */
export function IosSegmented<T extends string>({
  options,
  value,
  onChange,
  springConfig = SPRING_PRESETS.jensenOptimal,
  ariaLabel,
}: IosSegmentedProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const posSpring = useRef<SpringValue | null>(null);
  const scaleSpring = useRef<SpringValue | null>(null);
  const initializedRef = useRef(false);
  const velocityTracker = useRef(new PointerVelocityTracker());
  const dragState = useRef<{
    active: boolean;
    captured: boolean;
    aborted: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    segWidth: number;
    startOffsetPx: number;
    lastHoveredIndex: number;
  }>({
    active: false,
    captured: false,
    aborted: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    moved: false,
    segWidth: 1,
    startOffsetPx: 0,
    lastHoveredIndex: 0,
  });

  const activeIndex = Math.max(0, options.findIndex(o => o.id === value));

  const applyThumbTransform = () => {
    const thumb = thumbRef.current;
    if (!thumb || !posSpring.current || !scaleSpring.current) return;
    const x = posSpring.current.getValue();
    const s = scaleSpring.current.getValue();
    thumb.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale3d(${s.toFixed(4)}, ${s.toFixed(4)}, 1)`;
  };

  useLayoutEffect(() => {
    const pSpring = new SpringValue(0, springConfig);
    const sSpring = new SpringValue(1, PRESS_SPRING_CONFIG);
    posSpring.current = pSpring;
    scaleSpring.current = sSpring;
    const u1 = pSpring.subscribe(applyThumbTransform);
    const u2 = sSpring.subscribe(applyThumbTransform);

    const track = trackRef.current;
    if (track && options.length > 0) {
      const innerWidth = Math.max(0, track.clientWidth - 8);
      const segWidth = innerWidth / options.length;
      pSpring.setImmediate(activeIndex * segWidth);
      initializedRef.current = true;
    }

    return () => {
      u1();
      u2();
      pSpring.destroy();
      sSpring.destroy();
    };
  }, []);

  useEffect(() => {
    posSpring.current?.setConfig(springConfig);
  }, [springConfig]);

  useEffect(() => {
    if (dragState.current.active) return;
    const track = trackRef.current;
    if (!track || options.length === 0) return;
    const innerWidth = Math.max(0, track.clientWidth - 8);
    const segWidth = innerWidth / options.length;
    if (!initializedRef.current) {
      posSpring.current?.setImmediate(activeIndex * segWidth);
      initializedRef.current = true;
    } else {
      posSpring.current?.to(activeIndex * segWidth);
    }
  }, [activeIndex, options.length]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(() => {
      if (dragState.current.active || options.length === 0) return;
      const innerWidth = Math.max(0, track.clientWidth - 8);
      const segWidth = innerWidth / options.length;
      posSpring.current?.setImmediate(activeIndex * segWidth);
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [activeIndex, options.length]);

  const releaseCaptureIfHeld = (pointerId: number) => {
    if (dragState.current.captured) {
      try {
        trackRef.current?.releasePointerCapture?.(pointerId);
      } catch {
        /* ignore */
      }
      dragState.current.captured = false;
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const track = trackRef.current;
    if (!track || options.length === 0) return;
    const rect = track.getBoundingClientRect();
    const innerWidth = Math.max(1, rect.width - 8);
    const segWidth = innerWidth / options.length;
    const pointerLocalX = e.clientX - rect.left - 4;
    const tappedIndex = Math.max(0, Math.min(options.length - 1, Math.floor(pointerLocalX / segWidth)));

    velocityTracker.current.reset();
    velocityTracker.current.addSample(e.clientX, e.clientY);

    dragState.current = {
      active: true,
      captured: false,
      aborted: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      segWidth,
      startOffsetPx: posSpring.current?.getValue() ?? activeIndex * segWidth,
      lastHoveredIndex: tappedIndex,
    };

    scaleSpring.current?.to(0.968, -0.7);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (!st.active || st.aborted || e.pointerId !== st.pointerId) return;
    velocityTracker.current.addSample(e.clientX, e.clientY);
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.moved) {
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) {
        st.aborted = true;
        st.active = false;
        scaleSpring.current?.to(1);
        return;
      }
      if (Math.abs(dx) > 5) {
        st.moved = true;
        const track = trackRef.current;
        if (track) {
          try {
            track.setPointerCapture?.(e.pointerId);
            st.captured = true;
          } catch {
            /* ignore */
          }
          const rect = track.getBoundingClientRect();
          const fingerCenterOffset = e.clientX - rect.left - 4 - st.segWidth / 2;
          st.startOffsetPx = fingerCenterOffset - dx;
        }
      }
    }

    if (st.moved) {
      const maxOffset = st.segWidth * (options.length - 1);
      const rawOffset = st.startOffsetPx + dx;
      const rubberOffset = clampWithRubberBand(rawOffset, 0, maxOffset, st.segWidth * 0.65, 0.52);
      posSpring.current?.setImmediate(rubberOffset);

      const nextIdx = Math.max(0, Math.min(options.length - 1, Math.round(rubberOffset / st.segWidth)));
      if (nextIdx !== st.lastHoveredIndex) {
        st.lastHoveredIndex = nextIdx;
        triggerIosHaptic("selection");
        onChange(options[nextIdx].id);
      }
    }
  };

  const finishGesture = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const st = dragState.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    st.active = false;
    scaleSpring.current?.to(1, 0.35);

    const track = trackRef.current;
    releaseCaptureIfHeld(e.pointerId);

    const { vx } = velocityTracker.current.getVelocity();
    if (!cancelled && !st.moved && track) {
      const rect = track.getBoundingClientRect();
      const pointerLocalX = e.clientX - rect.left - 4;
      const tappedIndex = Math.max(0, Math.min(options.length - 1, Math.floor(pointerLocalX / st.segWidth)));
      if (options[tappedIndex].id !== value) {
        triggerIosHaptic("selection");
        onChange(options[tappedIndex].id);
      }
      posSpring.current?.to(tappedIndex * st.segWidth);
      return;
    }

    const currentPx = posSpring.current?.getValue() ?? activeIndex * st.segWidth;
    const projectedPx = currentPx + vx * 0.06;
    const snappedIdx = Math.max(0, Math.min(options.length - 1, Math.round(projectedPx / st.segWidth)));
    if (options[snappedIdx].id !== value) {
      triggerIosHaptic("selection");
      onChange(options[snappedIdx].id);
    }
    posSpring.current?.to(snappedIdx * st.segWidth, vx);
  };

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className="jik-segmented"
      style={{ "--jik-seg-count": options.length } as React.CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={e => finishGesture(e, false)}
      onPointerCancel={e => finishGesture(e, true)}
    >
      <div ref={thumbRef} className="jik-segmented__thumb" aria-hidden="true" />
      {options.map((opt, idx) => {
        const selected = idx === activeIndex;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={`jik-segmented__tab${selected ? " is-selected" : ""}`}
            onKeyDown={e => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                const next = options[(idx + 1) % options.length];
                triggerIosHaptic("selection");
                onChange(next.id);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                const prev = options[(idx - 1 + options.length) % options.length];
                triggerIosHaptic("selection");
                onChange(prev.id);
              }
            }}
          >
            <span>{opt.label}</span>
            {opt.badge ? <em className="jik-segmented__badge">{opt.badge}</em> : null}
          </button>
        );
      })}
    </div>
  );
}
