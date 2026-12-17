/**
 * Native UIKit Sheet & Drawer Physics Controller (`attachIosDialogGesture` & `attachIosTopDrawerGesture`).
 *
 * Brings `UISheetPresentationController` physics to native `<dialog>` sheets (`JensenSheet`,
 * `StockConversionRoute`, `useJensenModalMotion`) and top-down navigation drawers (`JensenHeader`
 * `.jensen-fullnav__panel`) across Mobile and Desktop:
 *
 * - Mobile Bottom Sheets (`<= mobileMaxWidth`, default `720px`):
 *   1. `1:1` vertical touch/pointer drag-to-dismiss from grabber/header OR seamless inner-scroll handoff
 *      when pulling down at `scrollTop <= 0`.
 *   2. Apple `0.55` inverse-hyperbolic rubber-banding when pulling upward past the sheet's rest height.
 *   3. Real-time `1:1` backdrop scrim dimming via `--ios-scrim` (`0..1`) inherited by `dialog::backdrop`.
 *   4. Velocity-seeded `250Hz` `SpringValue` flick dismiss (preserving fast `px/s` thumb momentum) or
 *      spring snap-back when released early.
 *   5. Synchronized 3D Background Stage Recession on `#jensen-main` (`scale3d(0.968, 0.968, 1)` + rounded top
 *      frame) interpolating `1:1` with thumb drag, with zero residual transform when closed.
 *   6. Post-drag synthetic `click` suppression so dragging a sheet when starting over an inner button/link
 *      never triggers an accidental button tap on finger lift.
 *
 * - Desktop Side Drawers (`> mobileMaxWidth` when `desktopSideDrawer: true`):
 *   1. Horizontal drag/swipe-right to dismiss (`translate3d(dx, 0, 0)`) with leftward `0.55` Apple rubber-banding,
 *      live `--ios-scrim` fade, velocity-matched flick-close, and spring snap-back.
 */

import { triggerIosHaptic } from "./haptics";
import { appleRubberBand, PointerVelocityTracker, SPRING_PRESETS, SpringValue } from "./spring";

const NON_DRAG_INPUT_SELECTOR =
  'input, textarea, select, button.jensen-sheet__close, button.swap-token-picker__close, button.jensen-stock-route__close, [contenteditable="true"], [data-ios-sheet-drag="off"]';

/** Reference-counted map of open mobile sheets -> progress [0..1] so stacked/handoff sheets never fight over `#jensen-main`. */
const activeStageProgress = new Map<HTMLElement, number>();
const stageSprings = new WeakMap<HTMLElement, SpringValue>();
const sheetResetCallbacks = new WeakMap<HTMLElement, () => void>();

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function applyMainStageRecession(): void {
  if (typeof document === "undefined") return;
  const mainEl = document.getElementById("jensen-main");
  if (!mainEl) return;

  let maxProgress = 0;
  for (const p of activeStageProgress.values()) {
    if (p > maxProgress) maxProgress = p;
  }

  if (maxProgress <= 0.002 || prefersReducedMotion()) {
    mainEl.style.transform = "";
    mainEl.style.transformOrigin = "";
    mainEl.style.borderRadius = "";
    delete mainEl.dataset.iosStageReceded;
    return;
  }

  const scale = 1 - 0.032 * maxProgress;
  const radius = 16 * maxProgress;
  mainEl.dataset.iosStageReceded = "true";
  mainEl.style.transformOrigin = "50% 10vh";
  mainEl.style.transform = `scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
  mainEl.style.borderRadius = `${radius.toFixed(1)}px ${radius.toFixed(1)}px 0 0`;
}

export function setSheetStageOpenState(sheet: HTMLElement, isOpen: boolean, mobileMaxWidth = 720): void {
  if (typeof window === "undefined") return;
  const isMobileSheet = window.innerWidth <= mobileMaxWidth && sheet.dataset.fallback !== "true";

  if (isOpen) {
    sheetResetCallbacks.get(sheet)?.();
  } else {
    sheet.style.removeProperty("--ios-scrim");
  }

  let spring = stageSprings.get(sheet);
  if (!spring) {
    spring = new SpringValue(0, SPRING_PRESETS.jensenOptimal);
    spring.subscribe(val => {
      if (val <= 0.002 && !spring!.isAnimating()) {
        activeStageProgress.delete(sheet);
      } else {
        activeStageProgress.set(sheet, Math.max(0, Math.min(1, val)));
      }
      applyMainStageRecession();
    });
    stageSprings.set(sheet, spring);
  }

  if (isOpen && isMobileSheet && !prefersReducedMotion()) {
    spring.to(1);
  } else {
    spring.to(0, undefined, () => {
      activeStageProgress.delete(sheet);
      applyMainStageRecession();
    });
  }
}

export const setDialogStageOpenState = setSheetStageOpenState;

export function releaseSheetStageState(sheet: HTMLElement): void {
  const spring = stageSprings.get(sheet);
  spring?.destroy();
  stageSprings.delete(sheet);
  activeStageProgress.delete(sheet);
  sheet.style.removeProperty("--ios-scrim");
  applyMainStageRecession();
}

export const releaseDialogStageState = releaseSheetStageState;

function canHandOffVerticalPullDown(target: Element | null, boundary: HTMLElement): boolean {
  let node: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (node && boundary.contains(node)) {
    if (node.scrollHeight > node.clientHeight + 1) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if ((overflowY === "auto" || overflowY === "scroll" || node === boundary) && node.scrollTop > 0.5) {
        return false;
      }
    }
    if (node === boundary) break;
    node = node.parentElement;
  }
  return boundary.scrollTop <= 0.5;
}

export interface IosSheetGestureOptions {
  readonly sheet?: HTMLElement;
  readonly dialog?: HTMLDialogElement;
  readonly scrimHost?: HTMLElement | null;
  readonly isOpen?: () => boolean;
  readonly mobileMaxWidth?: number;
  readonly desktopSideDrawer?: boolean;
  readonly headerSelector?: string;
  readonly onRequestClose: () => void;
}

export type IosDialogGestureOptions = IosSheetGestureOptions;

export function attachIosSheetGesture(options: IosSheetGestureOptions): () => void {
  const sheet = options.sheet ?? options.dialog;
  if (!sheet) return () => {};
  const {
    scrimHost,
    isOpen,
    mobileMaxWidth = 720,
    desktopSideDrawer = true,
    headerSelector = ".jensen-sheet__grabber-zone, .jensen-sheet__heading, .jensen-stock-route__grabber, .swap-token-picker__grabber-zone, .swap-token-picker__head, .modal .eyebrow",
    onRequestClose,
  } = options;

  const isSheetOpen = (): boolean => {
    if (isOpen) return isOpen();
    if (sheet instanceof HTMLDialogElement) return sheet.open;
    return sheet.dataset.motion !== "closing";
  };

  const setScrimProgress = (value: string | null) => {
    const host = scrimHost ?? sheet;
    if (value === null) host.style.removeProperty("--ios-scrim");
    else host.style.setProperty("--ios-scrim", value);
  };

  const velocityTracker = new PointerVelocityTracker();
  const snapSpring = new SpringValue(0, SPRING_PRESETS.jensenOptimal);

  let pointerId: number | null = null;
  let hasCapture = false;
  let startX = 0;
  let startY = 0;
  let startedInHeader = false;
  let startTarget: Element | null = null;
  let dragMode: "none" | "vertical" | "horizontal" | "aborted" = "none";
  let flightState: "idle" | "snapping" | "dismissing" = "idle";
  let activeAxis: "y" | "x" = "y";
  let sheetSpanPx = 420;
  let suppressClickUntil = 0;

  const resetDialogInlineDragStyles = () => {
    flightState = "idle";
    delete sheet.dataset.iosDragging;
    sheet.style.transition = "";
    sheet.style.transform = "";
    setScrimProgress(null);
  };

  const releaseCapture = (id: number | null) => {
    if (hasCapture && id !== null) {
      try {
        sheet.releasePointerCapture?.(id);
      } catch {
        /* ignore */
      }
    }
    hasCapture = false;
  };

  const applyDragOffset = (offsetPx: number) => {
    const progress = Math.max(0, Math.min(1, 1 - Math.max(0, offsetPx) / Math.max(180, sheetSpanPx)));
    setScrimProgress(progress.toFixed(3));

    if (activeAxis === "y") {
      sheet.style.transform = Math.abs(offsetPx) <= 0.15 ? "" : `translate3d(0, ${offsetPx.toFixed(2)}px, 0)`;
      if (window.innerWidth <= mobileMaxWidth && sheet.dataset.fallback !== "true") {
        const stageSpring = stageSprings.get(sheet);
        if (stageSpring) {
          stageSpring.setImmediate(progress);
        } else {
          activeStageProgress.set(sheet, progress);
          applyMainStageRecession();
        }
      }
    } else {
      sheet.style.transform = Math.abs(offsetPx) <= 0.15 ? "" : `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
    }
  };

  const unsubscribeSnap = snapSpring.subscribe(val => {
    if (dragMode === "none" && flightState !== "idle" && snapSpring.isAnimating()) {
      applyDragOffset(val);
    }
  });

  const onDialogCloseCleanup = () => {
    snapSpring.stop();
    resetDialogInlineDragStyles();
  };
  sheetResetCallbacks.set(sheet, onDialogCloseCleanup);

  const onClickCapture = (event: MouseEvent) => {
    if (suppressClickUntil > 0 && performance.now() <= suppressClickUntil) {
      suppressClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    suppressClickUntil = 0;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!isSheetOpen() || prefersReducedMotion() || flightState === "dismissing") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const target = event.target instanceof Element ? event.target : null;
    if (!target || (sheet instanceof HTMLDialogElement && target === sheet)) return;
    if (target.closest(NON_DRAG_INPUT_SELECTOR)) return;

    const isMobile = window.innerWidth <= mobileMaxWidth;
    if (!isMobile && !desktopSideDrawer) return;

    const inHeader = Boolean(headerSelector && target.closest(headerSelector));
    if (event.pointerType === "mouse" && !inHeader) return;

    snapSpring.stop();
    flightState = "idle";
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startedInHeader = inHeader;
    startTarget = target;
    dragMode = "none";
    activeAxis = isMobile ? "y" : "x";
    const rect = sheet.getBoundingClientRect();
    sheetSpanPx = isMobile ? Math.max(220, rect.height || 420) : Math.max(240, rect.width || 400);
    velocityTracker.reset();
    velocityTracker.addSample(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    if (dragMode === "aborted") return;

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    velocityTracker.addSample(event.clientX, event.clientY);

    if (dragMode === "none") {
      if (activeAxis === "y") {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          dragMode = "aborted";
          return;
        }
        if (Math.abs(dy) < 8) return;
        if (dy < 0 && !startedInHeader) {
          dragMode = "aborted";
          return;
        }
        if (dy > 0 && !startedInHeader && !canHandOffVerticalPullDown(startTarget, sheet)) {
          dragMode = "aborted";
          return;
        }
        dragMode = "vertical";
      } else {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          dragMode = "aborted";
          return;
        }
        if (Math.abs(dx) < 9) return;
        if (dx < 0 && !startedInHeader) {
          dragMode = "aborted";
          return;
        }
        dragMode = "horizontal";
      }

      sheet.dataset.iosDragging = "true";
      sheet.style.transition = "none";
      try {
        sheet.setPointerCapture?.(event.pointerId);
        hasCapture = true;
      } catch {
        /* ignore synthetic pointer events */
      }
      startX = event.clientX;
      startY = event.clientY;
    }

    if (event.cancelable) event.preventDefault();

    const rawDelta = activeAxis === "y" ? event.clientY - startY : event.clientX - startX;
    const offset = rawDelta >= 0 ? rawDelta : -appleRubberBand(-rawDelta, 48);
    applyDragOffset(offset);
  };

  const finishGesture = (event: PointerEvent) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const mode = dragMode;
    releaseCapture(pointerId);
    pointerId = null;
    dragMode = "none";

    if (mode !== "vertical" && mode !== "horizontal") return;

    // Prevent accidental click on underlying button inside sheet that moved 1:1 with the sheet
    suppressClickUntil = performance.now() + 200;

    const { vx, vy } = velocityTracker.getVelocity();
    const rawDelta = activeAxis === "y" ? event.clientY - startY : event.clientX - startX;
    const currentOffset = rawDelta >= 0 ? rawDelta : -appleRubberBand(-rawDelta, 48);
    const axisVel = activeAxis === "y" ? vy : vx;

    const shouldDismiss =
      currentOffset > Math.min(128, sheetSpanPx * 0.25) ||
      (currentOffset > 20 && axisVel > 480) ||
      axisVel > 780;

    delete sheet.dataset.iosDragging;

    if (shouldDismiss) {
      triggerIosHaptic("light");
      flightState = "dismissing";
      setSheetStageOpenState(sheet, false, mobileMaxWidth);
      snapSpring.setImmediate(Math.max(0, currentOffset));
      // Preserve real finger flick velocity all the way off-screen while React closes/unmounts the sheet
      snapSpring.to(sheetSpanPx + 40, Math.max(axisVel, 460));
      onRequestClose();
      return;
    }

    flightState = "snapping";
    snapSpring.setImmediate(currentOffset);
    snapSpring.to(0, axisVel, () => {
      resetDialogInlineDragStyles();
      if (isSheetOpen()) {
        setSheetStageOpenState(sheet, true, mobileMaxWidth);
      }
    });
  };

  sheet.addEventListener("pointerdown", onPointerDown);
  sheet.addEventListener("click", onClickCapture, true);
  sheet.addEventListener("close", onDialogCloseCleanup);
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", finishGesture);
  window.addEventListener("pointercancel", finishGesture);

  return () => {
    sheetResetCallbacks.delete(sheet);
    releaseCapture(pointerId);
    unsubscribeSnap();
    snapSpring.destroy();
    releaseSheetStageState(sheet);
    resetDialogInlineDragStyles();
    sheet.removeEventListener("pointerdown", onPointerDown);
    sheet.removeEventListener("click", onClickCapture, true);
    sheet.removeEventListener("close", onDialogCloseCleanup);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", finishGesture);
    window.removeEventListener("pointercancel", finishGesture);
  };
}

export const attachIosDialogGesture = attachIosSheetGesture;

/**
 * Interactive upward drag / flick-up dismiss for the top-down header navigation panel (`.jensen-fullnav__panel`).
 */
export function attachIosTopDrawerGesture(panel: HTMLElement, isOpen: () => boolean, onRequestClose: () => void): () => void {
  const velocityTracker = new PointerVelocityTracker();
  const snapSpring = new SpringValue(0, SPRING_PRESETS.jensenOptimal);

  let pointerId: number | null = null;
  let hasCapture = false;
  let startX = 0;
  let startY = 0;
  let dragging = false;
  let aborted = false;
  let suppressClickUntil = 0;

  const releaseCapture = (id: number | null) => {
    if (hasCapture && id !== null) {
      try {
        panel.releasePointerCapture?.(id);
      } catch {
        /* ignore */
      }
    }
    hasCapture = false;
  };

  const unsubscribe = snapSpring.subscribe(val => {
    if (!dragging && snapSpring.isAnimating()) {
      panel.style.transform = Math.abs(val) <= 0.15 ? "" : `translate3d(0, ${val.toFixed(2)}px, 0)`;
    }
  });

  const onClickCapture = (event: MouseEvent) => {
    if (suppressClickUntil > 0 && performance.now() <= suppressClickUntil) {
      suppressClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    suppressClickUntil = 0;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!isOpen() || prefersReducedMotion()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    snapSpring.stop();
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    dragging = false;
    aborted = false;
    velocityTracker.reset();
    velocityTracker.addSample(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (pointerId === null || event.pointerId !== pointerId || aborted) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    velocityTracker.addSample(event.clientX, event.clientY);

    if (!dragging) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        aborted = true;
        return;
      }
      if (Math.abs(dy) < 9) return;
      const maxScroll = Math.max(0, panel.scrollHeight - panel.clientHeight);
      if (dy < 0 && maxScroll > 2 && panel.scrollTop < maxScroll - 1) {
        aborted = true;
        return;
      }
      if (dy > 0 && panel.scrollTop > 1) {
        aborted = true;
        return;
      }
      dragging = true;
      panel.style.transition = "none";
      try {
        panel.setPointerCapture?.(event.pointerId);
        hasCapture = true;
      } catch {
        /* ignore */
      }
      startY = event.clientY;
    }

    if (event.cancelable) event.preventDefault();
    const rawDy = event.clientY - startY;
    const offset = rawDy <= 0 ? rawDy : appleRubberBand(rawDy, 38);
    panel.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
  };

  const finish = (event: PointerEvent) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const wasDragging = dragging;
    releaseCapture(pointerId);
    pointerId = null;
    dragging = false;
    aborted = false;
    if (!wasDragging) return;

    suppressClickUntil = performance.now() + 200;

    const { vy } = velocityTracker.getVelocity();
    const rawDy = event.clientY - startY;
    const offset = rawDy <= 0 ? rawDy : appleRubberBand(rawDy, 38);

    if (offset < -78 || (offset < -18 && vy < -440) || vy < -760) {
      triggerIosHaptic("light");
      onRequestClose();
      window.requestAnimationFrame(() => {
        panel.style.transition = "";
        panel.style.transform = "";
      });
      return;
    }

    snapSpring.setImmediate(offset);
    snapSpring.to(0, vy, () => {
      panel.style.transition = "";
      panel.style.transform = "";
    });
  };

  panel.addEventListener("pointerdown", onPointerDown, { passive: true });
  panel.addEventListener("click", onClickCapture, true);
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);

  return () => {
    releaseCapture(pointerId);
    unsubscribe();
    snapSpring.destroy();
    panel.style.transition = "";
    panel.style.transform = "";
    panel.removeEventListener("pointerdown", onPointerDown);
    panel.removeEventListener("click", onClickCapture, true);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
  };
}
