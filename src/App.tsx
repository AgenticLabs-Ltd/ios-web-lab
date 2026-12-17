import { useEffect, useMemo, useRef, useState } from "react";
import {
  IosDynamicPill,
  IosPressable,
  IosPushStack,
  IosSegmented,
  IosSheet,
  IosSwipeRow,
  SPRING_PRESETS,
  getIosKitFeedbackPrefs,
  installIosWebRuntime,
  setIosKitFeedbackPrefs,
  triggerIosHaptic,
  type SpringConfig,
  type SpringPresetId,
} from "./ios-kit";

interface LabMarketItem {
  readonly symbol: string;
  readonly name: string;
  readonly price: string;
  readonly change: string;
  readonly positive: boolean;
  readonly depth: string;
}

const LAB_MARKETS: readonly LabMarketItem[] = [
  { symbol: "HYPE", name: "Hyperliquid L1 / Chain 999", price: "$66.54", change: "+8.42%", positive: true, depth: "$18.4M L2" },
  { symbol: "BTC", name: "Bitcoin Perpetuals 40×", price: "$104,280", change: "+2.91%", positive: true, depth: "$420M L2" },
  { symbol: "SOL", name: "Solana Perpetuals 20×", price: "$238.15", change: "+6.12%", positive: true, depth: "$165M L2" },
  { symbol: "NVDA", name: "On-Chain Synthetic Equity", price: "$141.80", change: "-0.64%", positive: false, depth: "$4.9M L2" },
];

const SHEET_TOKENS: readonly LabMarketItem[] = [
  ...LAB_MARKETS,
  { symbol: "ETH", name: "Ethereum Perpetuals 25×", price: "$3,940", change: "+3.44%", positive: true, depth: "$210M L2" },
  { symbol: "USDC", name: "Circle Native USD Coin", price: "$1.0000", change: "0.00%", positive: true, depth: "$94.0M L2" },
  { symbol: "PURR", name: "HyperCore Native Spot", price: "$0.3140", change: "+5.18%", positive: true, depth: "$3.1M L2" },
  { symbol: "SUI", name: "Sui Perpetuals 10×", price: "$4.68", change: "+7.80%", positive: true, depth: "$38M L2" },
];

export function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [presetId, setPresetId] = useState<SpringPresetId>("jensenOptimal");
  const [stiffness, setStiffness] = useState(SPRING_PRESETS.jensenOptimal.stiffness);
  const [damping, setDamping] = useState(SPRING_PRESETS.jensenOptimal.damping);
  const [tradeMode, setTradeMode] = useState<"live" | "demo" | "surge" | "perps">("surge");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedMarket, setSelectedMarket] = useState<LabMarketItem | null>(null);
  const [livePnl, setLivePnl] = useState(42.8);
  const [lastVelocity, setLastVelocity] = useState(0);
  const [fpsHz, setFpsHz] = useState<number>(60);
  const [lastEvent, setLastEvent] = useState("Ready · Drag tabs, Dynamic Island, rows & sheet");
  const [hapticsOn, setHapticsOn] = useState(() => getIosKitFeedbackPrefs().haptics);
  const [acousticsOn, setAcousticsOn] = useState(() => getIosKitFeedbackPrefs().acousticTicks);

  useEffect(() => {
    if (!viewportRef.current) return;
    return installIosWebRuntime(viewportRef.current);
  }, []);

  useEffect(() => {
    let frames = 0;
    let start = performance.now();
    let raf = 0;
    const measure = (now: number) => {
      frames += 1;
      const elapsed = now - start;
      if (elapsed >= 650) {
        setFpsHz(Math.round((frames * 1000) / elapsed));
        frames = 0;
        start = now;
      }
      raf = window.requestAnimationFrame(measure);
    };
    raf = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLivePnl(prev => {
        const delta = (Math.random() - 0.44) * 1.35;
        return Math.round((prev + delta) * 100) / 100;
      });
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  const activeSpring: SpringConfig = useMemo(
    () => ({
      stiffness,
      damping,
      mass: SPRING_PRESETS[presetId].mass,
      precision: 0.0008,
    }),
    [stiffness, damping, presetId],
  );

  const selectPreset = (next: SpringPresetId) => {
    setPresetId(next);
    setStiffness(SPRING_PRESETS[next].stiffness);
    setDamping(SPRING_PRESETS[next].damping);
    setLastEvent(`Preset: ${SPRING_PRESETS[next].label}`);
  };

  return (
    <div ref={viewportRef} className="jik-lab-viewport">
      <IosDynamicPill
        symbol="HYPE"
        leverage="10×"
        pnlUsd={livePnl}
        pnlPct={livePnl / 2}
        shieldPrice="$65.90"
        springConfig={presetId === "dynamicBounce" ? activeSpring : SPRING_PRESETS.dynamicBounce}
        onVelocitySample={vy => setLastVelocity(Math.round(vy))}
        onAction={msg => setLastEvent(msg)}
      />

      <main ref={stageRef} className="jik-lab-stage">
        <div className="jik-lab-wrap">
          <header className="jik-hero-head">
            <span className="jik-badge">MIT Open Source · 0 Dependencies · ~6 KB</span>
          </header>

          <section className="jik-title-block">
            <h1>
              <span>iOS-for-Web</span> Tactile Runtime Lab
            </h1>
            <p>
              Native 120Hz CoreAnimation-style spring physics, iOS 17.4+/18 Safari Taptic Engine pulses, Dynamic Island morphing, thumb-scrubbable tabs, edge-swipe push navigation, and 3D stage-recessing sheets in pure TypeScript.
            </p>
          </section>

          <section className="jik-card" aria-label="Physics engine and feedback controls">
            <div className="jik-card__head">
              <h2>1. 120Hz Spring &amp; Taptic Tuner</h2>
              <span>{SPRING_PRESETS[presetId].subtitle.split("(")[0].trim()}</span>
            </div>

            <div className="jik-telemetry-grid">
              <div className="jik-stat">
                <small>Display Sync</small>
                <strong className="is-accent">{fpsHz} Hz</strong>
              </div>
              <div className="jik-stat">
                <small>Flick Velocity</small>
                <strong>{lastVelocity} px/s</strong>
              </div>
              <div className="jik-stat">
                <small>Last Action</small>
                <strong title={lastEvent}>{lastEvent}</strong>
              </div>
            </div>

            <IosSegmented
              ariaLabel="Spring physics preset"
              value={presetId}
              onChange={selectPreset}
              springConfig={activeSpring}
              options={[
                { id: "jensenOptimal", label: "Optimal", badge: "DEFAULT" },
                { id: "ios18Fluid", label: "iOS 18" },
                { id: "tacticalSnap", label: "Tactical" },
                { id: "dynamicBounce", label: "Island" },
              ]}
            />

            <div className="jik-sliders">
              <div className="jik-slider-field">
                <label htmlFor="jik-stiffness">
                  <span>Stiffness</span>
                  <strong>{stiffness}</strong>
                </label>
                <input
                  id="jik-stiffness"
                  type="range"
                  min={160}
                  max={720}
                  step={10}
                  value={stiffness}
                  onChange={e => setStiffness(Number(e.target.value))}
                />
              </div>
              <div className="jik-slider-field">
                <label htmlFor="jik-damping">
                  <span>Damping</span>
                  <strong>{damping}</strong>
                </label>
                <input
                  id="jik-damping"
                  type="range"
                  min={14}
                  max={58}
                  step={1}
                  value={damping}
                  onChange={e => setDamping(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="jik-toggles-row">
              <button
                type="button"
                className="jik-chip-toggle"
                aria-pressed={hapticsOn}
                onClick={() => {
                  const next = !hapticsOn;
                  setHapticsOn(next);
                  setIosKitFeedbackPrefs({ haptics: next });
                  if (next) triggerIosHaptic("medium");
                  setLastEvent(next ? "iOS Switch Taptics ON" : "Taptics Muted");
                }}
              >
                <span>iOS 18 Taptic Pulse</span>
                <span className="jik-chip-dot" />
              </button>
              <button
                type="button"
                className="jik-chip-toggle"
                aria-pressed={acousticsOn}
                onClick={() => {
                  const next = !acousticsOn;
                  setAcousticsOn(next);
                  setIosKitFeedbackPrefs({ acousticTicks: next });
                  if (next) triggerIosHaptic("light");
                  setLastEvent(next ? "2ms Taptic Click ON" : "Click Sound Off");
                }}
              >
                <span>2ms Micro-Acoustic Tick</span>
                <span className="jik-chip-dot" />
              </button>
            </div>
          </section>

          <section className="jik-card" aria-label="Tactile controls and thumb-draggable tabs">
            <div className="jik-card__head">
              <h2>2. 0ms Pressables &amp; Scrub-Drag Tabs</h2>
              <span>Hold &amp; slide thumb across tabs</span>
            </div>

            <IosSegmented
              ariaLabel="Execution mode"
              value={tradeMode}
              onChange={m => {
                setTradeMode(m);
                setLastEvent(`Mode → ${m.toUpperCase()}`);
              }}
              springConfig={activeSpring}
              options={[
                { id: "live", label: "Live" },
                { id: "demo", label: "Demo", badge: "$200" },
                { id: "surge", label: "Surge", badge: "$1K" },
                { id: "perps", label: "Perps", badge: "20×" },
              ]}
            />

            <div className="jik-btn-grid">
              <IosPressable
                variant="lime-chamfer"
                haptic="medium"
                springConfig={activeSpring}
                onClick={() => {
                  setLivePnl(p => Math.round((p + 18.5) * 100) / 100);
                  setLastEvent("Simulated +$18.50 Surge Fill");
                }}
              >
                ⚡ Simulate +$18.50 Fill
              </IosPressable>
              <IosPressable
                variant="glass-squircle"
                haptic="success"
                springConfig={activeSpring}
                onClick={() => setLastEvent("Fired iOS Success Taptic")}
              >
                Test Taptic Engine
              </IosPressable>
            </div>

            <IosPressable
              variant="dark-tactical"
              haptic="medium"
              springConfig={activeSpring}
              onClick={() => {
                setSheetOpen(true);
                setLastEvent("Opened Multi-Detent Sheet");
              }}
            >
              ↑ Open Multi-Detent Sheet (3D Background Recession)
            </IosPressable>
          </section>

          <section className="jik-card" aria-label="Navigation push stack and swipeable rows">
            <div className="jik-card__head">
              <h2>3. Swipe-Left Actions &amp; Edge-Swipe Nav</h2>
              <span>Swipe row left · Tap row to push</span>
            </div>
            <p className="jik-hint">
              Swipe any row <strong>left</strong> to reveal spring-snapped actions, or <strong>tap</strong> a row to push its detail screen and <strong>drag rightward from the left edge</strong> to peek &amp; pop back 1:1.
            </p>

            <IosPushStack
              detailOpen={selectedMarket !== null}
              onPop={() => {
                setSelectedMarket(null);
                setLastEvent("Edge-swiped back to Markets");
              }}
              springConfig={activeSpring}
              onVelocitySample={vx => setLastVelocity(Math.round(vx))}
              rootView={
                <div>
                  {LAB_MARKETS.map(item => (
                    <IosSwipeRow
                      key={item.symbol}
                      springConfig={activeSpring}
                      onSelect={() => {
                        setSelectedMarket(item);
                        setLastEvent(`Pushed ${item.symbol}/USDC`);
                      }}
                      actions={[
                        {
                          id: "boost",
                          label: "⚡ 2× Buy",
                          tone: "lime",
                          onTrigger: () => setLastEvent(`2× Bought ${item.symbol}`),
                        },
                        {
                          id: "close",
                          label: "Cash Out",
                          tone: "danger",
                          onTrigger: () => setLastEvent(`Cashed Out ${item.symbol}`),
                        },
                      ]}
                    >
                      <div className="jik-token-left">
                        <span className="jik-token-orb">{item.symbol.slice(0, 2)}</span>
                        <div>
                          <strong>{item.symbol} / USDC</strong>
                          <small>{item.name} · {item.depth}</small>
                        </div>
                      </div>
                      <div className="jik-token-right">
                        <div>
                          <strong>{item.price}</strong>
                          <small className={item.positive ? "" : "is-neg"}>{item.change}</small>
                        </div>
                        <span className="jik-chevron" aria-hidden="true">›</span>
                      </div>
                    </IosSwipeRow>
                  ))}
                </div>
              }
              detailView={
                selectedMarket ? (
                  <>
                    <div className="jik-detail-head">
                      <button
                        type="button"
                        className="jik-detail-back"
                        onClick={() => {
                          triggerIosHaptic("light");
                          setSelectedMarket(null);
                          setLastEvent("Popped back to Markets");
                        }}
                      >
                        ‹ Markets
                      </button>
                      <span className="jik-badge">{selectedMarket.depth}</span>
                    </div>

                    <div>
                      <span className="jik-island__eyebrow">{selectedMarket.name}</span>
                      <div className="jik-detail-price">{selectedMarket.price}</div>
                      <p className="jik-hint" style={{ marginTop: 4 }}>
                        Grab the lime left-edge bar (or swipe right from the left edge) to interactively peek &amp; pop back to the market list.
                      </p>
                    </div>

                    <div className="jik-btn-grid">
                      <IosPressable
                        variant="lime-chamfer"
                        haptic="success"
                        springConfig={activeSpring}
                        onClick={() => setLastEvent(`Executed 1-Tap ${selectedMarket.symbol} Long`)}
                      >
                        ⚡ 1-Tap Long {selectedMarket.symbol}
                      </IosPressable>
                      <IosPressable
                        variant="glass-squircle"
                        haptic="medium"
                        springConfig={activeSpring}
                        onClick={() => {
                          setSheetOpen(true);
                          setLastEvent(`Comparing ${selectedMarket.symbol} Routes`);
                        }}
                      >
                        Compare Markets
                      </IosPressable>
                    </div>
                  </>
                ) : null
              }
            />
          </section>

          <footer className="jik-showcase-footer" aria-label="Production showcase and open-source links">
            <div>
              <strong>Battle-tested live in production on JENSEN</strong>
              <span>
                Running across Desktop &amp; Mobile Safari on{" "}
                <a href="https://jensen.meme" target="_blank" rel="noreferrer">jensen.meme</a>,{" "}
                <a href="https://jensen.meme/fast" target="_blank" rel="noreferrer">/fast</a>,{" "}
                <a href="https://jensen.meme/swap" target="_blank" rel="noreferrer">/swap</a> &amp;{" "}
                <a href="https://jensen.meme/ios-lab" target="_blank" rel="noreferrer">/ios-lab</a>.
              </span>
            </div>
            <a
              className="jik-showcase-gh"
              href="https://github.com/AgenticLabs-Ltd/ios-web-lab"
              target="_blank"
              rel="noreferrer"
            >
              AgenticLabs-Ltd / ios-web-lab ↗
            </a>
          </footer>
        </div>
      </main>

      <IosSheet
        open={sheetOpen}
        initialDetent="half"
        title="Select Market"
        subtitle="Drag up to Full · Scroll list · Pull down at top to dismiss"
        stageRef={stageRef}
        springConfig={activeSpring}
        onVelocitySample={vy => setLastVelocity(Math.round(vy))}
        onClose={() => {
          setSheetOpen(false);
          setLastEvent("Sheet dismissed");
        }}
      >
        {SHEET_TOKENS.map(tok => (
          <button
            key={tok.symbol}
            type="button"
            className="jik-sheet-item"
            onClick={() => {
              triggerIosHaptic("success");
              setSelectedMarket(tok);
              setSheetOpen(false);
              setLastEvent(`Selected ${tok.symbol} (${tok.price})`);
            }}
          >
            <div className="jik-token-left">
              <span className="jik-token-orb">{tok.symbol.slice(0, 2)}</span>
              <div>
                <strong>{tok.symbol}</strong>
                <small>{tok.name}</small>
              </div>
            </div>
            <div className="jik-token-right">
              <div>
                <strong>{tok.price}</strong>
                <small className={tok.positive ? "" : "is-neg"}>{tok.change}</small>
              </div>
            </div>
          </button>
        ))}
      </IosSheet>
    </div>
  );
}
