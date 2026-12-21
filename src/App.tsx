import { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Download,
  Eye,
  EyeOff,
  Flame,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Snowflake,
  Sun,
  SunMedium,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BrainInspectorPanel } from "./components/BrainInspectorPanel";
import { BrainModal } from "./components/BrainModal";
import { FieldLabDrawer } from "./components/FieldLabDrawer";
import { SpeciesCladogram } from "./components/SpeciesCladogram";
import { WorldScene, type CameraPreset, type SceneTelemetry } from "./render/WorldScene";
import { buildEvolutionJsonReport, formatEvolutionCsv } from "./sim/benchmark";
import type {
  CatastropheType,
  CreatureMorph,
  EcosystemStats,
  EvolutionParams,
  FieldTool,
  InspectedCreatureSnapshot,
  PopulationSample,
  SimSpeed,
} from "./sim/ecosystemTypes";

const INITIAL_ECOSYSTEM: EcosystemStats = {
  tick: 0,
  simTime: 0,
  herbivores: 0,
  predators: 0,
  totalCreatures: 0,
  sleepingCount: 0,
  foodCount: 0,
  speciesCount: 0,
  herbivoreSpecies: 0,
  predatorSpecies: 0,
  maxGeneration: 1,
  avgHiddenNodes: 0,
  births: 0,
  deaths: 0,
  climate: {
    active: "none",
    intensity: 0,
    remainingSec: 0,
    glaciation: 0,
    drought: 0,
    crater: null,
    daylight: 1,
  },
  beacons: [],
  evolutionParams: {
    mutationRate: 1.0,
    metabolismScale: 1.0,
    foodAbundance: 1.0,
  },
  history: [],
  lineage: [],
};

const CLIMATE_BANNERS: Record<
  Exclude<CatastropheType, "none">,
  { label: string; effect: string; accent: string }
> = {
  ice_age: {
    label: "Ice age glaciation",
    effect: "Metabolic cost +75% · Frost descending",
    accent: "border-sky-300/40 text-sky-100",
  },
  meteor: {
    label: "Meteor impact",
    effect: "Genetic bottleneck · Scorched crater",
    accent: "border-orange-300/45 text-orange-100",
  },
  drought: {
    label: "Severe drought",
    effect: "Cycad carrying capacity −65%",
    accent: "border-amber-300/45 text-amber-100",
  },
};

function formatClock(tod: number): { clock: string; phase: string } {
  const totalMinutes = Math.round((((tod % 1) + 1) % 1) * 24 * 60);
  const hh = Math.floor(totalMinutes / 60) % 24;
  const mm = totalMinutes % 60;
  const clock = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  if (hh >= 5 && hh < 8) return { clock, phase: "Dawn" };
  if (hh >= 8 && hh < 12) return { clock, phase: "Morning" };
  if (hh >= 12 && hh < 16) return { clock, phase: "Afternoon" };
  if (hh >= 16 && hh < 20) return { clock, phase: "Dusk" };
  return { clock, phase: "Night" };
}

function downloadTextFile(filename: string, mimeType: string, content: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function PopulationSparkline({ history }: { history: PopulationSample[] }) {
  const width = 224;
  const height = 54;

  const { herbPoints, herbArea, predPoints } = useMemo(() => {
    if (history.length < 2) {
      return { herbPoints: "", herbArea: "", predPoints: "" };
    }
    let maxPop = 20;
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
  const autoInspectTriggeredRef = useRef(false);

  const initialParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const timeParam = params.get("time");
    const parsedTime = timeParam !== null ? Number(timeParam) : NaN;
    const hasCustomTime = Number.isFinite(parsedTime);
    const climateParam = params.get("climate");
    const validClimate: Exclude<CatastropheType, "none"> | null =
      climateParam === "ice_age" || climateParam === "meteor" || climateParam === "drought"
        ? climateParam
        : null;
    return {
      initialTime: hasCustomTime ? ((parsedTime % 1) + 1) % 1 : 0.42,
      freezeSolar: hasCustomTime,
      wantsInspectChampion: params.get("inspect") === "champion",
      wantsExpandBrain: params.get("expand") === "1",
      wantsLabOpen: params.get("lab") === "open",
      wantsTrails: params.get("trails") === "1",
      initialClimate: validClimate,
    };
  }, []);

  const [seed, setSeed] = useState(2048);
  const [timeOfDay, setTimeOfDay] = useState(initialParams.initialTime);
  const [solarPaused, setSolarPaused] = useState(initialParams.freezeSolar);
  const [simPaused, setSimPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);
  const [preset, setPreset] = useState<CameraPreset>("overview");
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [observatoryTab, setObservatoryTab] = useState<"census" | "cladogram" | "climate">(
    initialParams.initialClimate ? "climate" : "census",
  );
  const [ecosystem, setEcosystem] = useState<EcosystemStats>(INITIAL_ECOSYSTEM);
  const [inspected, setInspected] = useState<InspectedCreatureSnapshot | null>(null);
  const [followSelected, setFollowSelected] = useState(false);
  const [brainExpanded, setBrainExpanded] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);

  // Field Lab collapsible sandbox state (collapsed by default)
  const [labOpen, setLabOpen] = useState(initialParams.wantsLabOpen);
  const [activeTool, setActiveTool] = useState<FieldTool>("inspect");
  const [brushRadius, setBrushRadius] = useState(8);
  const [spawnMorph, setSpawnMorph] = useState<CreatureMorph>(0);
  const [visionEnabled, setVisionEnabled] = useState(true);
  const [trailsEnabled, setTrailsEnabled] = useState(initialParams.wantsTrails);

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
      initialTimeOfDay: initialParams.initialTime,
      initialClimate: initialParams.initialClimate ?? undefined,
      onTelemetry: setTelemetry,
      onTimeUpdate: (tod) => setTimeOfDay(tod),
      onEcosystemStats: (stats) => {
        setEcosystem(stats);
        if (
          initialParams.wantsInspectChampion &&
          !autoInspectTriggeredRef.current &&
          stats.totalCreatures > 0
        ) {
          autoInspectTriggeredRef.current = true;
          world.selectTopChampion();
          if (initialParams.wantsExpandBrain) {
            setBrainExpanded(true);
          }
        }
      },
      onInspectedCreature: (snap) => {
        setInspected(snap);
        if (!snap) {
          setFollowSelected(false);
          setBrainExpanded(false);
        }
      },
    });
    if (initialParams.freezeSolar) {
      world.setSolarPaused(true);
    }
    if (initialParams.wantsTrails) {
      world.setTrailsEnabled(true);
    }
    sceneRef.current = world;

    return () => {
      world.dispose();
      sceneRef.current = null;
    };
  }, [initialParams]);

  // Escape exits expanded modal or resets active paint tool cleanly back to Inspect
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (brainExpanded) {
          setBrainExpanded(false);
        } else if (activeTool !== "inspect") {
          setActiveTool("inspect");
          sceneRef.current?.setFieldTool("inspect");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [brainExpanded, activeTool]);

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
    setFollowSelected(false);
    sceneRef.current?.flyToPreset(nextPreset);
  };

  const handleNewIsland = () => {
    const nextSeed = Math.floor(1000 + Math.random() * 8999);
    setSeed(nextSeed);
    setEcosystem(INITIAL_ECOSYSTEM);
    setInspected(null);
    setFollowSelected(false);
    setBrainExpanded(false);
    sceneRef.current?.regenerateIsland(nextSeed);
  };

  const handleCloseInspector = () => {
    setFollowSelected(false);
    setBrainExpanded(false);
    setInspected(null);
    sceneRef.current?.selectCreature(null);
  };

  const handleToggleFollow = () => {
    const next = !followSelected;
    setFollowSelected(next);
    sceneRef.current?.setFollowSelected(next);
  };

  const handleSelectLineageNext = () => {
    if (inspected?.fallbackCreatureId != null) {
      sceneRef.current?.selectCreature(inspected.fallbackCreatureId);
    }
  };

  const handleSelectSpecies = (speciesId: number) => {
    sceneRef.current?.selectSpeciesChampion(speciesId);
  };

  const handleTriggerCatastrophe = (kind: Exclude<CatastropheType, "none">) => {
    sceneRef.current?.triggerCatastrophe(kind);
  };

  const handleRestoreClimate = () => {
    sceneRef.current?.clearCatastrophe();
  };

  const handleSelectTool = (tool: FieldTool) => {
    setActiveTool(tool);
    sceneRef.current?.setFieldTool(tool);
  };

  const handleChangeBrushRadius = (r: number) => {
    setBrushRadius(r);
    sceneRef.current?.setBrushRadius(r);
  };

  const handleChangeSpawnMorph = (m: CreatureMorph) => {
    setSpawnMorph(m);
    sceneRef.current?.setSpawnMorph(m);
  };

  const handleToggleVision = () => {
    const next = !visionEnabled;
    setVisionEnabled(next);
    sceneRef.current?.setVisionEnabled(next);
  };

  const handleToggleTrails = () => {
    const next = !trailsEnabled;
    setTrailsEnabled(next);
    sceneRef.current?.setTrailsEnabled(next);
  };

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    sceneRef.current?.setAudioEnabled(next);
  };

  const handleChangeEvolutionParams = (partial: Partial<EvolutionParams>) => {
    sceneRef.current?.setEvolutionParams(partial);
  };

  const handleFastForward = () => {
    sceneRef.current?.fastForward(900);
  };

  const handleCloneCreature = () => {
    sceneRef.current?.cloneInspectedCreature(3);
  };

  const handleExportJson = () => {
    const json = buildEvolutionJsonReport(seed, ecosystem, {
      fps: telemetry.fps,
      drawCalls: telemetry.drawCalls,
      triangles: telemetry.triangles,
    });
    downloadTextFile(`genesis-3d-island-${seed}.json`, "application/json", json);
  };

  const handleExportCsv = () => {
    const csv = formatEvolutionCsv(ecosystem);
    downloadTextFile(`genesis-3d-island-${seed}.csv`, "text/csv;charset=utf-8", csv);
  };

  const solar = formatClock(timeOfDay);
  const activeClimate = ecosystem.climate.active;
  const climateMeta = activeClimate !== "none" ? CLIMATE_BANNERS[activeClimate] : null;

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
          Island #{seed} · Gen {ecosystem.maxGeneration} · {ecosystem.totalCreatures} neural dinosaurs
        </p>
      </header>

      {/* Top-center subtle active catastrophe alert badge */}
      {climateMeta && (
        <div className="pointer-events-none absolute inset-x-0 top-5 z-10 flex justify-center px-4">
          <div
            className={`pointer-events-auto inline-flex items-center gap-2.5 rounded-full border bg-[#081117]/80 px-3.5 py-1.5 text-xs shadow-xl backdrop-blur-md tabular-nums ${climateMeta.accent}`}
          >
            <span className="font-semibold">{climateMeta.label}</span>
            <span className="hidden text-slate-300 sm:inline">{climateMeta.effect}</span>
            <span className="text-slate-400">{Math.ceil(ecosystem.climate.remainingSec)}s</span>
            <button
              type="button"
              onClick={handleRestoreClimate}
              aria-label="Restore temperate climate"
              className="rounded-full p-0.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Left floating 3D NEAT Neural Brain Inspector (only when a creature is selected) */}
      {inspected && (
        <BrainInspectorPanel
          inspected={inspected}
          followSelected={followSelected}
          isExpanded={brainExpanded}
          onClose={handleCloseInspector}
          onToggleFollow={handleToggleFollow}
          onClone={handleCloneCreature}
          onExpand={() => setBrainExpanded(true)}
          onSelectLineageNext={handleSelectLineageNext}
        />
      )}

      {/* Expanded 3D Neural Studio Modal */}
      {inspected && brainExpanded && (
        <BrainModal
          creature={inspected}
          visionEnabled={visionEnabled}
          onToggleVision={handleToggleVision}
          onClone={handleCloneCreature}
          onClose={() => setBrainExpanded(false)}
        />
      )}

      {/* Top-right compact audio pill + collapsible observatory telemetry */}
      <div className="absolute top-5 right-6 z-10 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAudio}
            aria-label={audioEnabled ? "Mute procedural audio" : "Enable procedural audio"}
            title={audioEnabled ? "Mute ambient audio" : "Enable ambient audio"}
            className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
              audioEnabled
                ? "border-teal-300/50 bg-[#081117]/82 text-teal-200"
                : "border-white/15 bg-[#081117]/72 text-slate-300 hover:border-teal-300/45 hover:text-white"
            }`}
          >
            {audioEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>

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
        </div>

        {showTelemetry && (
          <div className="w-[276px] rounded-2xl border border-white/12 bg-[#081117]/78 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md tabular-nums">
            <div className="mb-2.5 flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-0.5 text-[11px]">
              {(["census", "cladogram", "climate"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setObservatoryTab(tab)}
                  className={`flex-1 rounded-lg py-1 font-medium capitalize transition-colors ${
                    observatoryTab === tab
                      ? "bg-teal-300/20 text-teal-200"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {observatoryTab === "census" && (
              <>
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
                {ecosystem.sleepingCount > 0 && (
                  <div className="flex items-center justify-between border-t border-white/8 py-1">
                    <span className="inline-flex items-center gap-1.5 text-sky-200/90">
                      <Moon size={11} className="text-sky-300" />
                      Resting (night)
                    </span>
                    <span className="font-medium text-sky-200">{ecosystem.sleepingCount}</span>
                  </div>
                )}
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
                  <span className="font-medium text-white">
                    {ecosystem.avgHiddenNodes.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-white/8 py-1">
                  <span className="text-slate-400">Cycad blooms</span>
                  <span className="font-medium text-white">{ecosystem.foodCount}</span>
                </div>

                <PopulationSparkline history={ecosystem.history} />
              </>
            )}

            {observatoryTab === "cladogram" && (
              <SpeciesCladogram
                lineage={ecosystem.lineage}
                currentTick={ecosystem.tick}
                selectedSpeciesId={inspected?.speciesId ?? null}
                onSelectSpecies={handleSelectSpecies}
              />
            )}

            {observatoryTab === "climate" && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Biome state</span>
                  <span className="font-medium text-slate-100">
                    {climateMeta ? climateMeta.label : "Temperate"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTriggerCatastrophe("ice_age")}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-[11px] font-medium transition-colors ${
                      activeClimate === "ice_age"
                        ? "border-sky-300/60 bg-sky-400/20 text-sky-100"
                        : "border-white/10 bg-white/5 text-slate-200 hover:border-sky-300/40 hover:bg-sky-400/10"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Snowflake size={13} className="text-sky-300" />
                      Ice age
                    </span>
                    <span className="text-[10px] text-slate-400">+75% metabolism</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerCatastrophe("meteor")}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-[11px] font-medium transition-colors ${
                      activeClimate === "meteor"
                        ? "border-orange-300/60 bg-orange-400/20 text-orange-100"
                        : "border-white/10 bg-white/5 text-slate-200 hover:border-orange-300/40 hover:bg-orange-400/10"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Flame size={13} className="text-orange-300" />
                      Meteor strike
                    </span>
                    <span className="text-[10px] text-slate-400">Bottleneck</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerCatastrophe("drought")}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-[11px] font-medium transition-colors ${
                      activeClimate === "drought"
                        ? "border-amber-300/60 bg-amber-400/20 text-amber-100"
                        : "border-white/10 bg-white/5 text-slate-200 hover:border-amber-300/40 hover:bg-amber-400/10"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <SunMedium size={13} className="text-amber-300" />
                      Severe drought
                    </span>
                    <span className="text-[10px] text-slate-400">−65% flora</span>
                  </button>
                </div>

                {activeClimate !== "none" && (
                  <button
                    type="button"
                    onClick={handleRestoreClimate}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-teal-300/40 hover:text-white"
                  >
                    <RotateCcw size={12} />
                    Restore temperate climate
                  </button>
                )}

                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Evolution telemetry</span>
                    <span>{ecosystem.history.length} pts</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-teal-300/45 hover:text-white"
                    >
                      <Download size={12} className="text-teal-300" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-teal-300/45 hover:text-white"
                    >
                      <Download size={12} className="text-teal-300" />
                      CSV
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-slate-400">
              {telemetry.fps} fps · {telemetry.drawCalls} calls ·{" "}
              {telemetry.triangles.toLocaleString()} tris
            </div>
          </div>
        )}
      </div>

      {/* Bottom-left collapsible Field Lab god tools & Evolution Lab */}
      <FieldLabDrawer
        open={labOpen}
        onToggleOpen={() => setLabOpen((v) => !v)}
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        brushRadius={brushRadius}
        onChangeBrushRadius={handleChangeBrushRadius}
        spawnMorph={spawnMorph}
        onChangeSpawnMorph={handleChangeSpawnMorph}
        beaconCount={ecosystem.beacons.length}
        onClearBeacons={() => sceneRef.current?.clearBeacons()}
        evolutionParams={ecosystem.evolutionParams}
        onChangeEvolutionParams={handleChangeEvolutionParams}
        onFastForward={handleFastForward}
        visionEnabled={visionEnabled}
        onToggleVision={handleToggleVision}
        trailsEnabled={trailsEnabled}
        onToggleTrails={handleToggleTrails}
      />

      {/* Bottom-center oceanic observatory control dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
        <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/14 bg-[#081117]/78 px-4 py-2.5 shadow-2xl backdrop-blur-md lg:flex-nowrap">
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

          <div className="flex min-w-[165px] flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleSolarPlay}
              aria-label={solarPaused ? "Resume daylight cycle" : "Pause daylight cycle"}
              title={solarPaused ? "Resume daylight cycle" : "Pause daylight cycle"}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                solarPaused
                  ? "border-white/12 bg-white/5 text-slate-400 hover:text-white"
                  : solar.phase === "Night"
                    ? "border-sky-300/35 bg-sky-400/12 text-sky-200 hover:border-sky-300/60"
                    : "border-amber-300/30 bg-amber-300/10 text-amber-200 hover:border-amber-300/55"
              }`}
            >
              {solar.phase === "Night" ? <Moon size={13} /> : <Sun size={13} />}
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
