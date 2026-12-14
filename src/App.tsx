import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Eye, EyeOff, Pause, Play, RefreshCw, Sun } from "lucide-react";
import { WorldScene, type CameraPreset, type SceneTelemetry } from "./render/WorldScene";
import type { EcosystemStats, PopulationSample, SimSpeed } from "./sim/ecosystemTypes";

const INITIAL_ECOSYSTEM: EcosystemStats = {
  tick: 0,
  simTime: 0,
  herbivores: 0,
  predators: 0,
  totalCreatures: 0,
  foodCount: 0,
  speciesCount: 0,
  herbivoreSpecies: 0,
  predatorSpecies: 0,
  maxGeneration: 1,
  avgHiddenNodes: 0,
  births: 0,
  deaths: 0,
  history: [],
};

function formatClock(tod: number): { clock: string; phase: string } {
  const totalMinutes = Math.round(((tod % 1) + 1) % 1 * 24 * 60);
  const hh = Math.floor(totalMinutes / 60) % 24;
  const mm = totalMinutes % 60;
  const clock = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  if (hh >= 5 && hh < 8) return { clock, phase: "Dawn" };
  if (hh >= 8 && hh < 12) return { clock, phase: "Morning" };
  if (hh >= 12 && hh < 16) return { clock, phase: "Afternoon" };
  if (hh >= 16 && hh < 20) return { clock, phase: "Dusk" };
  return { clock, phase: "Night" };
}

function PopulationSparkline({ history }: { history: PopulationSample[] }) {
  const width = 224;
  const height = 54;

  const { herbPoints, herbArea, predPoints } = useMemo(() => {
    if (history.length < 2) {
      return { herbPoints: "", herbArea: "", predPoints: "" };
    }
    let maxPop = 40;
    for (let i = 0; i < history.length; i++) {
      if (history[i].herbivores > maxPop) maxPop = history[i].herbivores;
      if (history[i].predators > maxPop) maxPop = history[i].predators;
    }
    const padTop = 5;
    const usableH = height - padTop - 4;
    const stepX = width / (history.length - 1);

    const hPts: string[] = [];
    const pPts: string[] = [];
    for (let i = 0; i < history.length; i++) {
      const x = +(i * stepX).toFixed(1);
      const hy = +(padTop + usableH * (1 - history[i].herbivores / maxPop)).toFixed(1);
      const py = +(padTop + usableH * (1 - history[i].predators / maxPop)).toFixed(1);
      hPts.push(`${x},${hy}`);
      pPts.push(`${x},${py}`);
    }
    const area = `0,${height} ${hPts.join(" ")} ${width},${height}`;
    return {
      herbPoints: hPts.join(" "),
      herbArea: area,
      predPoints: pPts.join(" "),
    };
  }, [history]);

  return (
    <div className="mt-2 border-t border-white/10 pt-2">
      <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
        <span>Population trajectory</span>
        <span className="text-[10px] text-slate-400/80">
          {history.length > 0 ? `${Math.round(history[history.length - 1].tick / 30)}s` : "0s"}
        </span>
      </div>
      {history.length >= 2 ? (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[54px] w-full overflow-visible">
          <defs>
            <linearGradient id="herbFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4ecdc4" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#4ecdc4" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1="0" y1={height * 0.35} x2={width} y2={height * 0.35} stroke="rgba(255,255,255,0.06)" />
          <line x1="0" y1={height * 0.7} x2={width} y2={height * 0.7} stroke="rgba(255,255,255,0.06)" />
          <polygon points={herbArea} fill="url(#herbFill)" />
          <polyline
            fill="none"
            stroke="#4ecdc4"
            strokeWidth="1.6"
            strokeLinejoin="round"
            points={herbPoints}
          />
          <polyline
            fill="none"
            stroke="#fb7185"
            strokeWidth="1.5"
            strokeLinejoin="round"
            points={predPoints}
          />
        </svg>
      ) : (
        <div className="flex h-[54px] items-center justify-center text-[11px] text-slate-500">
          Sampling population...
        </div>
      )}
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);

  const [seed, setSeed] = useState(2048);
  const [timeOfDay, setTimeOfDay] = useState(0.42);
  const [solarPaused, setSolarPaused] = useState(false);
  const [simPaused, setSimPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);
  const [preset, setPreset] = useState<CameraPreset>("overview");
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [ecosystem, setEcosystem] = useState<EcosystemStats>(INITIAL_ECOSYSTEM);
  const [telemetry, setTelemetry] = useState<SceneTelemetry>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    floraCount: 0,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const world = new WorldScene(container, 2048, {
      onTelemetry: setTelemetry,
      onTimeUpdate: (tod) => setTimeOfDay(tod),
      onEcosystemStats: setEcosystem,
    });
    sceneRef.current = world;

    return () => {
      world.dispose();
      sceneRef.current = null;
    };
  }, []);

  const handleToggleSimPlay = () => {
    const next = !simPaused;
    setSimPaused(next);
    sceneRef.current?.setSimPaused(next);
  };

  const handleSimSpeed = (nextSpeed: SimSpeed) => {
    setSimSpeed(nextSpeed);
    sceneRef.current?.setSimSpeed(nextSpeed);
    if (simPaused) {
      setSimPaused(false);
      sceneRef.current?.setSimPaused(false);
    }
  };

  const handleToggleSolarPlay = () => {
    const next = !solarPaused;
    setSolarPaused(next);
    sceneRef.current?.setSolarPaused(next);
  };

  const handleTimeScrub = (nextTod: number) => {
    setTimeOfDay(nextTod);
    setSolarPaused(true);
    sceneRef.current?.setSolarPaused(true);
    sceneRef.current?.setTimeOfDay(nextTod);
  };

  const handlePreset = (nextPreset: CameraPreset) => {
    setPreset(nextPreset);
    sceneRef.current?.flyToPreset(nextPreset);
  };

  const handleNewIsland = () => {
    const nextSeed = Math.floor(1000 + Math.random() * 8999);
    setSeed(nextSeed);
    setEcosystem(INITIAL_ECOSYSTEM);
    sceneRef.current?.regenerateIsland(nextSeed);
  };

  const solar = formatClock(timeOfDay);

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* Full-bleed WebGL living island viewport */}
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* Top-left editorial wordmark floating gently over open sky */}
      <header className="pointer-events-none absolute top-5 left-6 z-10 flex flex-col gap-0.5 drop-shadow-[0_2px_10px_rgba(4,11,22,0.55)]">
        <h1 className="font-display-serif text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Genesis 3D
        </h1>
        <p className="text-xs font-medium text-slate-200/90 tabular-nums">
          Island #{seed} · Gen {ecosystem.maxGeneration} · {ecosystem.totalCreatures} neural agents
        </p>
      </header>

      {/* Top-right collapsible observatory telemetry & ecosystem census */}
      <div className="absolute top-5 right-6 z-10 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setShowTelemetry((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#081117]/72 px-3 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:border-teal-300/45 hover:bg-[#081117]/88"
        >
          {showTelemetry ? (
            <EyeOff size={13} className="text-teal-300" />
          ) : (
            <Eye size={13} className="text-teal-300" />
          )}
          Observatory
        </button>

        {showTelemetry && (
          <div className="w-64 rounded-2xl border border-white/12 bg-[#081117]/76 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md tabular-nums">
            <div className="flex items-center justify-between py-1">
              <span className="inline-flex items-center gap-2 text-slate-300">
                <span className="h-2 w-2 rounded-full bg-[#4ecdc4]" />
                Herbivores
              </span>
              <span className="font-semibold text-white">{ecosystem.herbivores}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="inline-flex items-center gap-2 text-slate-300">
                <span className="h-2 w-2 rounded-full bg-[#fb7185]" />
                Predators
              </span>
              <span className="font-semibold text-white">{ecosystem.predators}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Active species</span>
              <span className="font-medium text-white">{ecosystem.speciesCount}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Max generation</span>
              <span className="font-medium text-teal-200">Gen {ecosystem.maxGeneration}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Avg hidden nodes</span>
              <span className="font-medium text-white">{ecosystem.avgHiddenNodes.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Nutrient blooms</span>
              <span className="font-medium text-white">{ecosystem.foodCount}</span>
            </div>

            <PopulationSparkline history={ecosystem.history} />

            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-slate-400">
              {telemetry.fps} fps · {telemetry.drawCalls} calls ·{" "}
              {telemetry.triangles.toLocaleString()} tris
            </div>
          </div>
        )}
      </div>

      {/* Bottom-center oceanic observatory control dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
        <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/14 bg-[#081117]/78 px-4 py-2.5 shadow-2xl backdrop-blur-md lg:flex-nowrap">
          {/* Evolution worker transport & speed */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSimPlay}
              aria-label={simPaused ? "Resume evolution" : "Pause evolution"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-300/30 bg-teal-400/15 text-teal-200 transition-colors hover:border-teal-300/60 hover:bg-teal-400/25"
            >
              {simPaused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-white/5 p-0.5 text-[11px] tabular-nums">
              {([1, 2, 4] as const).map((spd) => {
                const active = simSpeed === spd && !simPaused;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => handleSimSpeed(spd)}
                    className={`rounded-lg px-2 py-1 font-medium transition-colors ${
                      active
                        ? "bg-teal-300/20 text-teal-200"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {spd}×
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/12 lg:block" aria-hidden />

          {/* Solar cycle transport & scrubber */}
          <div className="flex min-w-[165px] flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleSolarPlay}
              aria-label={solarPaused ? "Resume daylight cycle" : "Pause daylight cycle"}
              title={solarPaused ? "Resume daylight cycle" : "Pause daylight cycle"}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                solarPaused
                  ? "border-white/12 bg-white/5 text-slate-400 hover:text-white"
                  : "border-amber-300/30 bg-amber-300/10 text-amber-200 hover:border-amber-300/55"
              }`}
            >
              <Sun size={13} />
            </button>

            <div className="flex flex-1 flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="font-medium text-slate-200">{solar.phase}</span>
                <span className="text-slate-400">{solar.clock}</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.999}
                step={0.002}
                value={timeOfDay}
                aria-label="Solar time of day"
                onChange={(e) => handleTimeScrub(Number(e.target.value))}
                className="solar-scrubber"
              />
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/12 lg:block" aria-hidden />

          {/* Camera viewpoints */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1 text-xs">
            <Compass size={13} className="mx-1 text-slate-400" aria-hidden />
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "shoreline", label: "Shoreline" },
                { id: "summit", label: "Summit" },
              ] as const
            ).map((item) => {
              const active = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePreset(item.id)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    active
                      ? "bg-teal-300/20 text-teal-200"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Seed generator */}
          <button
            type="button"
            onClick={handleNewIsland}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300/30 bg-teal-400/15 px-3 py-1.5 text-xs font-semibold text-teal-100 transition-colors hover:border-teal-300/60 hover:bg-teal-400/25"
          >
            <RefreshCw size={13} /> New island
          </button>
        </div>
      </div>
    </div>
  );
}
