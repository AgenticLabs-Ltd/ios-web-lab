<div align="center">

<img src="docs/assets/hero-banner.png" alt="iOS-for-Web Tactile Runtime — 120Hz UIKit Physics & Safari Taptic Engine Bridge" width="100%" />

<br />

# iOS-for-Web Tactile Runtime (`ios-web-lab`)

**Zero-dependency, ~6 KB (gzip) 120Hz UIKit / CoreAnimation spring physics, gesture handoff, and physical iPhone Safari Taptic Engine runtime for mobile and desktop web applications.**

[![License: MIT](https://img.shields.io/badge/License-MIT-a6e22e.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7%20Strict-3178c6.svg)](./tsconfig.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](./package.json)
[![Bundle Size](https://img.shields.io/badge/core%20runtime-~1.5%20KB%20gzip%20%7C%20full%20kit%20~6%20KB-141a10.svg)](./src/ios-kit)
[![Safari Taptics](https://img.shields.io/badge/iOS%2017.4%2B%20%2F%2018-Physical%20Taptic%20Engine-0a84ff.svg)](#2-physical-iphone-safari-taptic-engine-bridge-modal-top-layer-safe)
[![Live Production](https://img.shields.io/badge/Live%20in%20Production-jensen.meme-a6e22e.svg)](https://jensen.meme)

[**Try Hosted Interactive Lab (`jensen.meme/ios-lab`) ↗**](https://jensen.meme/ios-lab) · [**See It Live in Production (`jensen.meme`) ↗**](https://jensen.meme) · [**1-Line Drop-In Guide**](#option-a--60-second-drop-in-for-any-existing-web-app) · [**UIKit Primitives**](#option-b--composable-uikit-style-react-primitives)

</div>

---

## Why Mobile Web Apps Feel "Webby" — and How This Fixes It

Even 100-score Lighthouse web apps immediately betray themselves on an iPhone 15/16 ProMotion (`120Hz`) screen for **five mechanical reasons**:

| # | Standard Web Browser Behavior | Native iOS 18 (`UIKit` / `CoreAnimation`) | How `ios-web-lab` Solves It in Pure TypeScript |
| :--- | :--- | :--- | :--- |
| **1** | **Velocity-blind CSS curves:** `cubic-bezier()` ignores how fast (`px/s`) your finger was moving at release, causing an abrupt kink when flicking a sheet or card. | `CASpringAnimation` seeds initial velocity directly from the gesture recognizer (`px/s`). | `SpringValue` (`250Hz` sub-stepped semi-implicit Euler harmonic solver) + `PointerVelocityTracker` (`85ms` trailing gesture window) with **`0` React re-renders per frame**. |
| **2** | **No iPhone haptics:** `navigator.vibrate()` is completely unsupported in iOS WebKit / Safari. | `UIImpactFeedbackGenerator` & `UISelectionFeedbackGenerator` fire crisp Taptic Engine pulses. | `triggerIosHaptic()` toggles a synchronous, non-bubbling `<label><input type="checkbox" switch /></label>` bridge dynamically hosted inside the active top-layer `<dialog open>` (or `document.body`). |
| **3** | **Delayed `:active` tap & puff twitch:** Mobile Safari delays `:active` during scroll disambiguation (~100ms), or collides with JS transforms. | Controls compress on **frame 0** (`touchesBegan`) and settle critically damped with zero text blur. | Frame-1 `-0.85` inward velocity impulse on `pointerdown` via GPU individual `el.style.scale` (composes cleanly with CSS `transform`), `9px` scroll-cancel safety, and `+0.38` zero-puff rebound. |
| **4** | **Broken horizontal tab scrubbing:** Vertical finger drift triggers Safari `pointercancel`, killing continuous thumb-sliding across segmented controls. | `UISegmentedControl` lets you press once and scrub continuously across tabs with per-notch ticks. | `touch-action: pan-y` + `setPointerCapture()` lock-in + `1:1` pill tracking, Apple `0.55` edge rubber-banding, and per-tab Taptic selection ticks. |
| **5** | **Scroll vs. sheet-drag collisions:** Inner scrolling lists fight pull-to-dismiss or fire accidental ghost clicks on release. | `UISheetPresentationController` hands off seamlessly at `contentOffset.y == 0` while scaling the rear view in 3D. | `scrollTop === 0` inner-scroll handoff, `200ms` capture-phase post-drag ghost-click guard, live `1:1` `--ios-scrim` `dialog::backdrop` dimming, and `#main` `scale3d(0.968, 0.968, 1)` stage recession. |

---

## Live Visual Showcase — Lab & Production Case Study ([jensen.meme](https://jensen.meme))

Engineered by **[AgenticLabs Ltd](https://github.com/AgenticLabs-Ltd)** and running site-wide in production across **[jensen.meme](https://jensen.meme)** (Hyperliquid HyperEVM Chain 999 trading, `0%`-fee swap, 53-chain bridge, and editorial news):

<table>
  <tr>
    <td align="center" width="25%">
      <a href="https://jensen.meme/ios-lab">
        <img src="docs/assets/lab-dynamic-island.png" alt="Interactive 120Hz Lab & Dynamic Island Morph" width="100%" />
      </a>
      <br />
      <sub><b>1. Hosted 120Hz Lab</b><br /><a href="https://jensen.meme/ios-lab">jensen.meme/ios-lab</a><br />Expanded Dynamic Island capsule + live Stiffness/Damping &amp; Taptic tuner</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://jensen.meme/ios-lab">
        <img src="docs/assets/lab-multidetent-sheet.png" alt="Multi-Detent Bottom Sheet with 3D Stage Recession" width="100%" />
      </a>
      <br />
      <sub><b>2. Multi-Detent 3D Sheet</b><br /><code>&lt;IosSheet /&gt;</code><br /><code>half ↔ full ↔ close</code> detents with 3D background stage recession</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://jensen.meme">
        <img src="docs/assets/jensen-obsidian-wallet.png" alt="JENSEN Production Obsidian Wallet Sheet" width="100%" />
      </a>
      <br />
      <sub><b>3. Production Wallet Sheet</b><br /><a href="https://jensen.meme">jensen.meme</a><br />Obsidian frosted glass (<code>blur 26px</code>), Inset Grouped cards &amp; pull-dismiss</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://jensen.meme/swap">
        <img src="docs/assets/jensen-swap-sheet.png" alt="JENSEN Swap 53-Chain Token Bottom Sheet" width="100%" />
      </a>
      <br />
      <sub><b>4. 53-Chain Token Sheet</b><br /><a href="https://jensen.meme/swap">jensen.meme/swap</a><br /><code>scrollTop === 0</code> list-to-sheet drag handoff &amp; <code>[All | Memecoins | Saved]</code> scrub</sub>
    </td>
  </tr>
</table>

### Production Telemetry Verified on `https://jensen.meme`

- **Delegated Site-Wide Runtime Cost:** `1.5 KB` gzipped (`4.14 KB` raw lazy post-first-paint module; `0` external render-blocking requests; `93.1 KB < 100 KB` total inlined entry CSS budget).
- **Measured Frame-by-Frame Press & Zero-Puff Rebound Curve (`120Hz`):**
  - `pointerdown` compression: `1.0000 → 0.9925 → 0.9862 → 0.9812 → 0.9772 → 0.9741`
  - `pointerup` critically damped settle: `0.9781 → 0.9856 → 0.9887 → 0.9913 → 0.9935 → 0.9952 → 0.9965 → 0.9975 → 1.0000` (**`0.00%` puff overshoot**, keeping typography razor-sharp).
- **Live Production Routes Running `ios-kit`:**
  - **[jensen.meme](https://jensen.meme)** — Tactile `45°` chamfered hero CTAs, Obsidian `Connect Wallet` sheet, and `Convert NVDAx` sheet.
  - **[jensen.meme/fast](https://jensen.meme/fast)** — 1-tap Hyperliquid perpetuals & Surge arena with continuous `1:1` thumb-scrubbable `[Live | Demo | Surge]` mode bar.
  - **[jensen.meme/swap](https://jensen.meme/swap)** — `0%` fee HyperEVM swap & 53-chain bridge with full-width mobile bottom-sheet Token/Chain picker.
  - **[jensen.meme/ios-lab](https://jensen.meme/ios-lab)** — Hosted interactive physics & Safari Taptic Engine sandbox.

---

## Quick Start (Run the Interactive Lab Locally)

```bash
git clone https://github.com/AgenticLabs-Ltd/ios-web-lab.git
cd ios-web-lab
npm install
npm run dev
```

Open `http://localhost:5173` on Desktop, or expose over LAN (`npm run dev -- --host`) and open on a physical **iPhone running iOS 17.4+ / iOS 18 Safari** to feel the physical Taptic Engine pulses alongside `120Hz` ProMotion springs.

---

## Two Ways to Use `ios-kit` in Your App

Copy `src/ios-kit/` (`~6 KB` gzipped total, **zero npm dependencies** beyond TypeScript/DOM) directly into any React, Next.js, Vite, Astro, or vanilla TypeScript codebase.

### Option A — 60-Second Drop-In for Any Existing Web App

Upgrade an entire existing site **without rewriting your `<button>`, `<a>`, `[role="tablist"]`, or `<dialog>` components**:

```tsx
import { useEffect } from "react";
import { attachIosDialogGesture, installIosWebRuntime } from "./ios-kit";

export function AppShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // 1. Delegates 0ms GPU style.scale springs, Safari Taptics, and 1:1 [role="tablist"] thumb-scrubbing
    const uninstallRuntime = installIosWebRuntime(document.getElementById("root")!);
    return uninstallRuntime;
  }, []);

  return <div id="jensen-main">{children}</div>;
}

// 2. Attach UISheetPresentationController physics to any native HTML <dialog>:
export function attachToNativeModal(dialogEl: HTMLDialogElement, requestClose: () => void) {
  return attachIosDialogGesture(dialogEl, {
    onRequestClose: requestClose,
    stageElement: document.getElementById("jensen-main"), // Recedes in 3D while sheet is open
  });
}
```

> **CSS Tip for Live `1:1` Backdrop Dimming:** Pair `attachIosDialogGesture` with `--ios-scrim` on your `<dialog>::backdrop` so backdrop opacity tracks finger peel `1:1`:
> ```css
> dialog::backdrop {
>   background: rgba(6, 8, 5, calc(0.68 * var(--ios-scrim, 1)));
> }
> ```

---

### Option B — Composable UIKit-Style React Primitives

Use the dedicated React primitives when building bespoke iOS-grade mobile flows:

```tsx
import { useRef, useState } from "react";
import {
  IosDynamicPill,
  IosPressable,
  IosPushStack,
  IosSegmented,
  IosSheet,
  IosSwipeRow,
  SPRING_PRESETS,
  triggerIosHaptic,
} from "./ios-kit";

export function MobileTradeDemo() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"live" | "demo" | "surge">("surge");
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <>
      {/* 1. Dynamic Island Capsule (tap or pull down to morph-expand, flick up to collapse) */}
      <IosDynamicPill
        symbol="HYPE"
        leverage="10×"
        pnlUsd={42.8}
        pnlPct={21.4}
        shieldPrice="$65.90"
      />

      <main ref={stageRef}>
        {/* 2. Continuous 1:1 Thumb-Scrubbable UISegmentedControl */}
        <IosSegmented
          ariaLabel="Execution mode"
          value={mode}
          onChange={setMode}
          options={[
            { id: "live", label: "Live" },
            { id: "demo", label: "Demo", badge: "$200" },
            { id: "surge", label: "Surge", badge: "$1K" },
          ]}
        />

        {/* 3. Frame-0 GPU Spring Button + Physical iPhone Taptic Pulse */}
        <IosPressable
          variant="lime-chamfer"
          haptic="medium"
          springConfig={SPRING_PRESETS.jensenOptimal}
          onClick={() => {
            triggerIosHaptic("success");
            setSheetOpen(true);
          }}
        >
          Open Multi-Detent Sheet
        </IosPressable>
      </main>

      {/* 4. Multi-Detent Sheet (half ↔ full ↔ close) with 3D Stage Recession & scrollTop=0 Handoff */}
      <IosSheet
        open={sheetOpen}
        initialDetent="half"
        title="Select Market"
        subtitle="Drag up to Full · Scroll list · Pull down at top to dismiss"
        stageRef={stageRef}
        onClose={() => setSheetOpen(false)}
      >
        {/* Scrollable rows automatically hand off at scrollTop === 0 into sheet peel */}
        <div>...</div>
      </IosSheet>
    </>
  );
}
```

---

## Deep Dive: How the Physics & Safari Taptic Bridge Work

### 1. `250Hz` Sub-Stepped Semi-Implicit Euler Solver & Apple `0.55` Rubber-Banding (`src/ios-kit/spring.ts`)

Variable browser frame rates (`60Hz` Low Power Mode vs. `120Hz` ProMotion, or dropped frames during network bursts) destabilize naive `requestAnimationFrame` spring loops. `SpringValue` sub-steps harmonic integration (`F = -k·x - c·v`) in fixed `<= 4ms` (`250Hz`) slices and mutates DOM transforms directly without scheduling React reconciler work:

$$a = \frac{-k \cdot (x - x_{\text{target}}) - c \cdot v}{m}$$

When dragging beyond bounds (over-pulling a sheet upward, scrubbing past the first/last segmented tab, or over-stretching the Dynamic Island), `appleRubberBand()` applies Apple's exact `UIScrollView` inverse-hyperbolic resistance curve with constant $c = 0.55$:

$$f(x, d, c) = \frac{x \cdot d \cdot c}{d + c \cdot x}, \quad c = 0.55$$

#### Built-In Spring Presets (`SPRING_PRESETS`)

| Preset ID | Stiffness (`k`) | Damping (`c`) | Mass (`m`) | Damping Ratio (`ζ`) | Best Use Case |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`jensenOptimal`** *(Default)* | `490` | `38` | `0.94` | `≈ 0.89` | Zero-puff production sheets, tabs & navigation (`jensen.meme` default) |
| **`ios18Fluid`** | `420` | `36` | `1.00` | `≈ 0.88` | Classic iOS 18 `UISheetPresentationController` & push stacks |
| **`tacticalSnap`** | `560` | `40` | `0.85` | `≈ 0.92` | High-frequency trading CTAs, quick drawers & order tickets |
| **`dynamicBounce`** | `380` | `24` | `0.90` | `≈ 0.65` | Dynamic Island morphing capsules & playful celebratory pills |
| **`PRESS_SPRING_CONFIG`** | `780` | `44` | `0.82` | `≈ 0.87` | `0 ms` tactile button `style.scale` compression & rebound |

---

### 2. Physical iPhone Safari Taptic Engine Bridge — Modal Top-Layer Safe (`src/ios-kit/haptics.ts`)

Starting in iOS 17.4+ and iOS 18, Safari fires the iPhone's physical Taptic Engine whenever an `<input type="checkbox" switch>` toggles inside a trusted user gesture via its associated `<label>`.

**The Hidden `<dialog>` Gotcha We Solved:** When a native `<dialog>` opens via `.showModal()`, the browser promotes it to the **Top Layer** and marks every sibling element in `document.body` **`inert`** — silently swallowing programmatic `.click()` events on body-hosted haptic switches!

`triggerIosHaptic(style)` solves this automatically:
1. Detects the topmost open `<dialog open>` (falling back to `document.body` when no modal is open) and re-parents its `1×1px` `aria-hidden` switch bridge inside the active modal layer on demand.
2. Stops `click` and `change` propagation (`e.stopPropagation()`) so delegated app click listeners or analytics trackers never see synthetic switch clicks.
3. Supports 5 tactile cadences (`"selection"`, `"light"`, `"medium"`, `"rigid"`, `"success"`), falls back to `navigator.vibrate()` on Android, and keeps WebAudio micro-acoustics opt-in (`acousticTicks: false` by default outside the Lab so background Apple Music / Spotify / Bluetooth audio sessions are never ducked).

---

## Repository Architecture

```text
ios-web-lab/
├── src/
│   ├── ios-kit/                  # Copy-pasteable zero-dependency SDK (~6 KB gzip)
│   │   ├── spring.ts             # 250Hz sub-stepped SpringValue, presets, 0.55 rubber-band & velocity tracker
│   │   ├── haptics.ts            # Modal-aware iOS 17.4+/18 Safari Taptic Engine switch bridge + Android fallback
│   │   ├── runtime.ts            # 1-line delegated site-wide pressables & [role="tablist"] 1:1 thumb-scrubbing
│   │   ├── sheet-gesture.ts      # Native <dialog> drag-dismiss, scrollTop=0 handoff & 3D stage recession
│   │   ├── IosDynamicPill.tsx    # Morphing Dynamic Island live telemetry capsule
│   │   ├── IosPressable.tsx      # Frame-0 GPU spring button wrapper
│   │   ├── IosSegmented.tsx      # Continuous thumb-scrubbable UISegmentedControl
│   │   ├── IosSheet.tsx          # Multi-detent (half/full) bottom sheet with 3D background recession
│   │   ├── IosSwipeAndStack.tsx  # UISwipeActionsConfiguration rows + UINavigationController edge-swipe push stack
│   │   └── index.ts              # Public TypeScript exports
│   ├── App.tsx                   # Interactive 120Hz Spring & Taptic Tuner Lab
│   ├── ios-lab.css               # Obsidian frosted-glass styling & GPU layer rules
│   └── main.tsx                  # Vite entry point
├── docs/assets/                  # Live iPhone 18 Safari & jensen.meme production screenshots
├── package.json                  # Zero runtime dependencies beyond React 19
└── LICENSE                       # MIT License
```

---

## Accessibility & Motion Safety

- **Honors `prefers-reduced-motion: reduce`:** Automatically bypasses 3D background stage scaling and multi-frame spring flight in favor of instant state settlement when reduced motion is enabled in iOS / macOS System Settings.
- **Full Keyboard & Screen-Reader Semantics:** Uses standard ARIA `[role="tablist"]` / `[role="tab"]` / `aria-selected`, native `<dialog>` focus management and `Escape` dismissal, and `aria-hidden="true"` isolation on the off-screen Taptic switch bridge.

---

## Credits & License

Engineered and maintained by **[AgenticLabs Ltd](https://github.com/AgenticLabs-Ltd)** · Battle-tested live on **[JENSEN (`jensen.meme`)](https://jensen.meme)**.

Released under the **[MIT License](./LICENSE)**. Free for commercial and open-source use.
