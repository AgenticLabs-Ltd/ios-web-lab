/**
 * Unified iOS 17.4+/18 Safari Taptic Engine Bridge + Android Vibration + Optional 2.5ms Taptic Micro-Acoustic Tick.
 *
 * Production hardening:
 * 1. When a native `<dialog>` is open via `.showModal()`, sibling nodes in `document.body` become `inert` in modern
 *    browsers. We dynamically host the off-screen `<label><input type="checkbox" switch /></label>` inside the topmost
 *    open `<dialog>` (falling back to `document.body`) so iPhone Taptic pulses keep working inside bottom sheets & modals.
 * 2. All synthetic events on the hidden switch bridge (`click`, `focusin`, `focus`, `change`, `input`) call
 *    `stopPropagation()` so document-level popover outside-click / focusin listeners are never disturbed.
 * 3. `acousticTicks` defaults to `false` site-wide so background iOS/Bluetooth media sessions are never ducked, while
 *    `/ios-lab` can toggle it on interactively.
 */

export type HapticStyle = "selection" | "light" | "medium" | "heavy" | "success";

let switchLabel: HTMLLabelElement | null = null;
let audioCtx: AudioContext | null = null;
let hapticsEnabled = true;
let acousticTicksEnabled = false;

export function setIosKitFeedbackPrefs(prefs: { haptics?: boolean; acousticTicks?: boolean }): void {
  if (prefs.haptics !== undefined) hapticsEnabled = prefs.haptics;
  if (prefs.acousticTicks !== undefined) acousticTicksEnabled = prefs.acousticTicks;
}

export function getIosKitFeedbackPrefs(): { haptics: boolean; acousticTicks: boolean } {
  return { haptics: hapticsEnabled, acousticTicks: acousticTicksEnabled };
}

function isAppleTouchCapable(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  const iOS = /iPhone|iPad|iPod/i.test(ua);
  const iPadDesktopUa = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  return iOS || iPadDesktopUa;
}

function activeHapticHost(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const openDialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  if (openDialogs.length > 0) {
    return openDialogs[openDialogs.length - 1];
  }
  return document.body;
}

function swallowBridgeEvent(event: Event): void {
  event.stopPropagation();
}

function ensureIosSwitchBridge(): HTMLLabelElement | null {
  const host = activeHapticHost();
  if (!host) return null;

  if (!switchLabel) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.setAttribute("data-ios-haptic-bridge", "true");
    label.style.cssText =
      "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;contain:strict;";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    for (const evt of ["click", "focus", "focusin", "change", "input", "pointerdown", "mousedown"]) {
      label.addEventListener(evt, swallowBridgeEvent);
      input.addEventListener(evt, swallowBridgeEvent);
    }
    label.appendChild(input);
    switchLabel = label;
  }

  if (switchLabel.parentElement !== host) {
    host.appendChild(switchLabel);
  }
  return switchLabel;
}

function playMicroTapticAcoustic(style: HapticStyle): void {
  if (!acousticTicksEnabled || typeof window === "undefined") return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    audioCtx ??= new Ctor();
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    if (audioCtx.state !== "running") return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";

    const startFreq =
      style === "heavy" ? 135 : style === "medium" ? 175 : style === "success" ? 240 : style === "light" ? 210 : 260;
    const endFreq = style === "success" ? 340 : 58;
    const peakGain =
      style === "heavy" ? 0.055 : style === "medium" ? 0.038 : style === "success" ? 0.042 : style === "light" ? 0.025 : 0.018;
    const duration = style === "heavy" ? 0.018 : style === "success" ? 0.032 : 0.012;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.002);
  } catch {
    /* ignore audio policy restrictions prior to first gesture */
  }
}

export function triggerIosHaptic(style: HapticStyle = "light"): void {
  if (typeof window === "undefined") return;
  playMicroTapticAcoustic(style);
  if (!hapticsEnabled) return;

  // 1. Android / Chromium Vibration API when supported
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      const pattern =
        style === "success"
          ? [7, 36, 11]
          : style === "heavy"
            ? 18
            : style === "medium"
              ? 11
              : style === "light"
                ? 7
                : 4;
      const vibrated = navigator.vibrate(pattern);
      if (vibrated) return;
    } catch {
      /* fallback to iOS switch bridge */
    }
  }

  // 2. iOS 17.4+ / iOS 18 Safari physical Taptic Engine switch bridge
  if (!isAppleTouchCapable()) return;
  try {
    const bridge = ensureIosSwitchBridge();
    bridge?.click();
  } catch {
    /* ignore */
  }
}
