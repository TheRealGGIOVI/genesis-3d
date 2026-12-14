import { useEffect, useRef, useState } from "react";
import { Compass, Eye, EyeOff, Pause, Play, RefreshCw } from "lucide-react";
import { WorldScene, type CameraPreset, type SceneTelemetry } from "./render/WorldScene";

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

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);

  const [seed, setSeed] = useState(2048);
  const [timeOfDay, setTimeOfDay] = useState(0.42);
  const [paused, setPaused] = useState(false);
  const [preset, setPreset] = useState<CameraPreset>("overview");
  const [showTelemetry, setShowTelemetry] = useState(true);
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
    });
    sceneRef.current = world;

    return () => {
      world.dispose();
      sceneRef.current = null;
    };
  }, []);

  const handleTogglePlay = () => {
    const next = !paused;
    setPaused(next);
    sceneRef.current?.setSolarPaused(next);
  };

  const handleTimeScrub = (nextTod: number) => {
    setTimeOfDay(nextTod);
    setPaused(true);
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
        <p className="text-xs font-medium text-slate-200/85">
          Island #{seed} · Drag to orbit, scroll to zoom
        </p>
      </header>

      {/* Top-right collapsible observatory telemetry readout */}
      <div className="absolute top-5 right-6 z-10 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setShowTelemetry((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#081117]/70 px-3 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:border-teal-300/45 hover:bg-[#081117]/85"
        >
          {showTelemetry ? <EyeOff size={13} className="text-teal-300" /> : <Eye size={13} className="text-teal-300" />}
          Observatory stats
        </button>

        {showTelemetry && (
          <div className="w-56 rounded-2xl border border-white/12 bg-[#081117]/72 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md tabular-nums">
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-400">Frame rate</span>
              <span className="font-semibold text-teal-300">{telemetry.fps} fps</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Draw calls</span>
              <span className="font-medium text-white">{telemetry.drawCalls}</span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Triangles</span>
              <span className="font-medium text-white">
                {telemetry.triangles.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 py-1">
              <span className="text-slate-400">Instanced flora</span>
              <span className="font-medium text-white">{telemetry.floraCount}</span>
            </div>
            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-teal-200/85">
              Milestone 1 · NEAT + spatial engine active
            </div>
          </div>
        )}
      </div>

      {/* Bottom-center oceanic observatory control dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
        <div className="pointer-events-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/14 bg-[#081117]/76 px-4 py-3 shadow-2xl backdrop-blur-md sm:flex-nowrap">
          {/* Solar cycle transport & scrubber */}
          <div className="flex min-w-[210px] flex-1 items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={paused ? "Resume solar cycle" : "Pause solar cycle"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/8 text-teal-200 transition-colors hover:border-teal-300/50 hover:bg-teal-400/15"
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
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

          <div className="hidden h-7 w-px bg-white/12 sm:block" aria-hidden />

          {/* Camera viewpoints */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1 text-xs">
            <Compass size={13} className="mx-1.5 text-slate-400" aria-hidden />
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
