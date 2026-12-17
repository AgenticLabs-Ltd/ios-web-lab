/**
 * Site-Wide Delegated iOS 18 Tactile & Gesture Runtime (`installJensenIosRuntime`).
 *
 * Powers native iOS 18 responsiveness across both Mobile and Desktop with zero JSX wrapper bloat
 * and zero React re-renders per animation frame:
 *
 * 1. `0 ms` GPU-Composited Spring Pressables:
 *    - Compresses interactive controls immediately on frame 1 of `pointerdown` (with `-0.85` inward
 *      velocity impulse) via CSS individual `scale`, cancels cleanly after `9px` scroll movement, and
 *      rebounds crisply (`+0.38` velocity, zero puff overshoot) at `250Hz` internal physics.
 * 2. Context-Aware iOS 17.4+/18 Safari Taptic Engine + Android Haptics:
 *    - Fires `"medium"` pulses on primary CTAs, `"selection"` detents on tabs/pickers, and `"light"`
 *      ticks on standard controls.
 * 3. Universal `1:1` Thumb-Scrubbable Segmented Controls (`[role="tablist"]` & category bars):
 *    - Captures horizontal pointer drags (`setPointerCapture`) so thumbs can scrub continuously across
 *      tabs even if drifting slightly above/below the track, with per-tab Taptic ticks and subtle
 *      GPU `style.translate` arrival momentum.
 */

import { triggerIosHaptic, type HapticStyle } from "./haptics";
import { PRESS_SPRING_CONFIG, SPRING_PRESETS, SpringValue } from "./spring";

const PRESSABLE_SELECTOR = [
  "button:not(:disabled)",
  '[role="tab"]:not([aria-disabled="true"])',
  '[role="button"]:not([aria-disabled="true"])',
  "a.btn",
  ".nav-app-dock a",
  ".jensen-app-tabbar a",
  ".jensen-sheet__links a",
  ".swap-token-picker__choice",
  ".jensen-fast-cta:not(:disabled)",
  ".jensen-fast-pill:not(:disabled)",
  ".allocation-row",
  ".footer-dock a",
  ".footer-x",
  ".preview-strip__lottery-cta",
  ".jensen-stock-route__action",
  ".jensen-stock-route__convert",
  '[data-ios-press="true"]',
].join(",");

const EXCLUDED_SELECTOR = [
  '[data-ios-press="off"]',
  ".jik-pressable",
  ".jik-segmented",
  ".jensen-mascot-scene",
  "canvas",
  'input:not([type="button"]):not([type="submit"])',
  "textarea",
  "select",
].join(",");

const PRIMARY_CTA_SELECTOR = [
  ".btn.green",
  ".hero-stock-button",
  ".jensen-swap-primary",
  ".jensen-fast-cta",
  ".jensen-fast-trade-btn",
  ".jensen-stock-route__action",
  'button[type="submit"]',
].join(",");

const SELECTION_CONTROL_SELECTOR = [
  '[role="tab"]',
  '[role="switch"]',
  ".swap-token-picker__choice",
  ".swap-token-picker__categories button",
  ".jensen-fast-pill",
  ".nav-app-dock a",
  ".jensen-app-tabbar a",
].join(",");

const installedRoots = new WeakMap<HTMLElement, () => void>();
const elementSprings = new WeakMap<HTMLElement, SpringValue>();
const elementSlideSprings = new WeakMap<HTMLElement, SpringValue>();

function supportsCssProperty(prop: string, val: string): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return true;
  try {
    return CSS.supports(prop, val);
  } catch {
    return true;
  }
}

function getOrCreatePressSpring(el: HTMLElement): SpringValue {
  let spring = elementSprings.get(el);
  if (!spring) {
    spring = new SpringValue(1, PRESS_SPRING_CONFIG);
    spring.subscribe(value => {
      if (Math.abs(value - 1) <= 0.0012 && !spring!.isAnimating()) {
        el.style.scale = "";
      } else {
        el.style.scale = value.toFixed(4);
      }
    });
    elementSprings.set(el, spring);
  }
  return spring;
}

function triggerTabGlide(el: HTMLElement, fromXOffsetPx: number, canTranslate: boolean): void {
  if (!canTranslate || Math.abs(fromXOffsetPx) < 0.5) return;
  let spring = elementSlideSprings.get(el);
  if (!spring) {
    spring = new SpringValue(0, SPRING_PRESETS.jensenOptimal);
    spring.subscribe(x => {
      if (Math.abs(x) <= 0.12 && !spring!.isAnimating()) {
        el.style.translate = "";
      } else {
        el.style.translate = `${x.toFixed(2)}px 0`;
      }
    });
    elementSlideSprings.set(el, spring);
  }
  spring.setImmediate(fromXOffsetPx);
  spring.to(0);
}

function classifyPressable(el: HTMLElement): { scale: number; haptic: HapticStyle } {
  const customScaleAttr = el.getAttribute("data-ios-scale");
  const customScale = customScaleAttr ? Number(customScaleAttr) : NaN;

  let haptic: HapticStyle = "light";
  if (el.matches(PRIMARY_CTA_SELECTOR)) {
    haptic = "medium";
  } else if (el.matches(SELECTION_CONTROL_SELECTOR)) {
    haptic = "selection";
  }

  if (Number.isFinite(customScale) && customScale > 0.8 && customScale < 1) {
    return { scale: customScale, haptic };
  }

  const width = el.offsetWidth;
  if (width >= 280) {
    return { scale: 0.984, haptic };
  }
  if (haptic === "medium") {
    return { scale: 0.972, haptic };
  }
  return { scale: 0.966, haptic };
}

export function installJensenIosRuntime(root: HTMLElement): () => void {
  const existing = installedRoots.get(root);
  if (existing) return existing;

  const canScale = supportsCssProperty("scale", "1");
  const canTranslate = supportsCssProperty("translate", "1px 0");
  const reducedMotionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let activePointerId: number | null = null;
  let activeEl: HTMLElement | null = null;
  let startX = 0;
  let startY = 0;
  let pressCancelled = false;

  // Segmented `[role="tablist"]` 1:1 thumb-scrubbing state
  let activeTablist: HTMLElement | null = null;
  let capturedTablist: HTMLElement | null = null;
  let lastScrubbedTab: HTMLElement | null = null;
  let isScrubbingTabs = false;
  let scrubAborted = false;
  let suppressTrustedClickUntil = 0;

  const releaseTablistCapture = (pointerId: number | null) => {
    if (capturedTablist && pointerId !== null) {
      try {
        capturedTablist.releasePointerCapture?.(pointerId);
      } catch {
        /* ignore if capture already lost */
      }
    }
    capturedTablist = null;
  };

  const releaseActiveElement = (velocity = 0.38) => {
    if (!activeEl) return;
    const target = activeEl;
    activeEl = null;
    if (!canScale) return;
    const spring = elementSprings.get(target);
    if (spring) {
      spring.to(1, velocity, () => {
        target.style.scale = "";
      });
    } else {
      target.style.scale = "";
    }
  };

  const compressElement = (el: HTMLElement, scale: number) => {
    if (!canScale || reducedMotionQuery?.matches) return;
    const spring = getOrCreatePressSpring(el);
    spring.to(scale, -0.85);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.defaultPrevented) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest(EXCLUDED_SELECTOR)) return;

    const pressable = target.closest<HTMLElement>(PRESSABLE_SELECTOR);
    if (!pressable || !root.contains(pressable)) return;
    if ((pressable as HTMLButtonElement).disabled || pressable.getAttribute("aria-disabled") === "true") return;

    releaseTablistCapture(activePointerId);
    releaseActiveElement(0);

    activePointerId = event.pointerId;
    activeEl = pressable;
    startX = event.clientX;
    startY = event.clientY;
    pressCancelled = false;

    const { scale, haptic } = classifyPressable(pressable);
    triggerIosHaptic(haptic);
    compressElement(pressable, scale);

    // Arm segmented tablist / category pill horizontal thumb-scrubbing
    const tab = target.closest<HTMLElement>('[role="tab"], .swap-token-picker__categories button');
    const tablist = tab?.closest<HTMLElement>('[role="tablist"], .swap-token-picker__categories');
    if (tab && tablist && root.contains(tablist) && !tablist.classList.contains("jik-segmented")) {
      activeTablist = tablist;
      lastScrubbedTab = tab;
      isScrubbingTabs = false;
      scrubAborted = false;
    } else {
      activeTablist = null;
      lastScrubbedTab = null;
      isScrubbingTabs = false;
      scrubAborted = false;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (activePointerId === null || event.pointerId !== activePointerId) return;

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    // 1. Handle segmented [role="tablist"] / category bar continuous horizontal thumb-scrubbing
    if (activeTablist && !scrubAborted) {
      if (!isScrubbingTabs) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          scrubAborted = true;
        } else if (Math.abs(dx) > 7 && Math.abs(dx) >= Math.abs(dy)) {
          isScrubbingTabs = true;
          try {
            activeTablist.setPointerCapture?.(event.pointerId);
            capturedTablist = activeTablist;
          } catch {
            /* synthetic events without active pointerId throw on setPointerCapture */
          }
        }
      }

      if (isScrubbingTabs) {
        const selector = activeTablist.classList.contains("swap-token-picker__categories")
          ? "button:not(:disabled)"
          : '[role="tab"]:not(:disabled):not([aria-disabled="true"])';
        const tabs = Array.from(activeTablist.querySelectorAll<HTMLElement>(selector));
        if (tabs.length > 1) {
          let matched: HTMLElement | null = null;
          for (const candidate of tabs) {
            const rect = candidate.getBoundingClientRect();
            if (rect.width <= 0) continue;
            if (event.clientX >= rect.left && event.clientX <= rect.right) {
              matched = candidate;
              break;
            }
          }
          if (!matched) {
            const firstRect = tabs[0].getBoundingClientRect();
            const lastRect = tabs[tabs.length - 1].getBoundingClientRect();
            if (event.clientX < firstRect.left) matched = tabs[0];
            else if (event.clientX > lastRect.right) matched = tabs[tabs.length - 1];
          }

          if (matched && matched !== lastScrubbedTab) {
            const prevRect = lastScrubbedTab?.getBoundingClientRect();
            const nextRect = matched.getBoundingClientRect();
            const dir = prevRect && nextRect ? Math.sign(prevRect.left - nextRect.left) : 0;

            lastScrubbedTab = matched;
            triggerIosHaptic("selection");
            if (activeEl !== matched) {
              releaseActiveElement(0.35);
              activeEl = matched;
              compressElement(matched, 0.972);
            }
            if (!reducedMotionQuery?.matches && dir !== 0) {
              triggerTabGlide(matched, dir * 5.5, canTranslate);
            }
            matched.click();
          }
        }
        return;
      }
    }

    // 2. Standard 9px scroll-cancel threshold for pressable buttons
    if (!pressCancelled && (Math.abs(dx) > 9 || Math.abs(dy) > 9)) {
      pressCancelled = true;
      releaseActiveElement(0);
    }
  };

  const finishPointer = (event: PointerEvent) => {
    if (activePointerId === null || event.pointerId !== activePointerId) return;
    if (isScrubbingTabs) {
      suppressTrustedClickUntil = performance.now() + 160;
    }
    releaseTablistCapture(activePointerId);
    releaseActiveElement(pressCancelled ? 0 : 0.38);
    activePointerId = null;
    pressCancelled = false;
    activeTablist = null;
    lastScrubbedTab = null;
    isScrubbingTabs = false;
    scrubAborted = false;
  };

  const onClickCapture = (event: MouseEvent) => {
    // Only suppress the browser's trailing native release click right after a horizontal tab scrub
    // so the already-selected tab isn't toggled twice or reverted to the initial pointerdown tab.
    // Programmatic `matched.click()` calls during scrub have `event.isTrusted === false` and pass through.
    if (!event.isTrusted || suppressTrustedClickUntil === 0) return;
    if (performance.now() <= suppressTrustedClickUntil) {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="tablist"], .swap-token-picker__categories')) {
        suppressTrustedClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    suppressTrustedClickUntil = 0;
  };

  const onWindowBlur = () => {
    releaseTablistCapture(activePointerId);
    releaseActiveElement(0);
    activePointerId = null;
    activeTablist = null;
    isScrubbingTabs = false;
  };

  root.dataset.iosRuntime = "ready";
  root.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", finishPointer, { passive: true });
  window.addEventListener("pointercancel", finishPointer, { passive: true });
  root.addEventListener("click", onClickCapture, true);
  window.addEventListener("blur", onWindowBlur);

  const uninstall = () => {
    releaseTablistCapture(activePointerId);
    releaseActiveElement(0);
    delete root.dataset.iosRuntime;
    root.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", finishPointer);
    window.removeEventListener("pointercancel", finishPointer);
    root.removeEventListener("click", onClickCapture, true);
    window.removeEventListener("blur", onWindowBlur);
    installedRoots.delete(root);
  };

  installedRoots.set(root, uninstall);
  return uninstall;
}
