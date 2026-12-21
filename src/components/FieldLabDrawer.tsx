import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  FastForward,
  Flag,
  FlaskConical,
  Footprints,
  Mountain,
  MousePointerClick,
  PlusCircle,
  ShieldAlert,
  Sprout,
  Trees,
  Trash2,
  Waves,
  X,
} from "lucide-react";
import {
  type CreatureMorph,
  type EvolutionParams,
  type FieldTool,
  MORPH_NAMES,
} from "../sim/ecosystemTypes";

const TOOLS: Array<{ id: FieldTool; label: string; icon: typeof MousePointerClick }> = [
  { id: "inspect", label: "Inspect", icon: MousePointerClick },
  { id: "raise", label: "Raise", icon: Mountain },
  { id: "lower", label: "Lower", icon: Waves },
  { id: "food", label: "Drop food", icon: Sprout },
  { id: "oasis", label: "Oasis", icon: Trees },
  { id: "spawn", label: "Spawn dino", icon: PlusCircle },
  { id: "lure", label: "Lure", icon: Flag },
  { id: "hazard", label: "Hazard", icon: ShieldAlert },
];

export function FieldLabDrawer({
  open,
  onToggleOpen,
  activeTool,
  onSelectTool,
  brushRadius,
  onChangeBrushRadius,
  spawnMorph,
  onChangeSpawnMorph,
  beaconCount,
  onClearBeacons,
  evolutionParams,
  onChangeEvolutionParams,
  onFastForward,
  visionEnabled,
  onToggleVision,
  trailsEnabled,
  onToggleTrails,
}: {
  open: boolean;
  onToggleOpen: () => void;
  activeTool: FieldTool;
  onSelectTool: (tool: FieldTool) => void;
  brushRadius: number;
  onChangeBrushRadius: (r: number) => void;
  spawnMorph: CreatureMorph;
  onChangeSpawnMorph: (m: CreatureMorph) => void;
  beaconCount: number;
  onClearBeacons: () => void;
  evolutionParams: EvolutionParams;
  onChangeEvolutionParams: (partial: Partial<EvolutionParams>) => void;
  onFastForward: () => void;
  visionEnabled: boolean;
  onToggleVision: () => void;
  trailsEnabled: boolean;
  onToggleTrails: () => void;
}) {
  const [showEvoLab, setShowEvoLab] = useState(false);

  const needsBrush =
    activeTool === "raise" ||
    activeTool === "lower" ||
    activeTool === "food" ||
    activeTool === "oasis";

  const activeMeta = TOOLS.find((t) => t.id === activeTool);

  return (
    <div className="absolute bottom-20 left-6 z-20 flex flex-col items-start gap-2 sm:bottom-5">
      {open && (
        <div className="w-[272px] rounded-2xl border border-white/14 bg-[#081117]/82 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <FlaskConical size={13} className="text-teal-300" />
              Field lab
            </span>
            <button
              type="button"
              onClick={onToggleOpen}
              aria-label="Collapse field lab"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={13} />
            </button>
          </div>

          {/* 8-tool compact brush grid */}
          <div className="grid grid-cols-2 gap-1.5">
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onSelectTool(tool.id)}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-teal-300/60 bg-teal-400/20 text-teal-100"
                      : "border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <Icon size={12} className={active ? "text-teal-200" : "text-slate-400"} />
                  {tool.label}
                </button>
              );
            })}
          </div>

          {/* Contextual Brush Radius */}
          {needsBrush && (
            <div className="mt-2.5 border-t border-white/10 pt-2">
              <div className="mb-1 flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-slate-400">Brush radius</span>
                <span className="text-slate-200">{brushRadius}m</span>
              </div>
              <input
                type="range"
                min={4}
                max={16}
                step={1}
                value={brushRadius}
                onChange={(e) => onChangeBrushRadius(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-teal-300"
              />
            </div>
          )}

          {/* Contextual Dinosaur Archetype Picker */}
          {activeTool === "spawn" && (
            <div className="mt-2.5 border-t border-white/10 pt-2">
              <div className="mb-1.5 text-[11px] text-slate-400">Archetype</div>
              <div className="grid grid-cols-2 gap-1">
                {([0, 1, 2, 3, 4, 5] as CreatureMorph[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeSpawnMorph(m)}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors ${
                      spawnMorph === m
                        ? "border-amber-300/60 bg-amber-400/20 text-amber-100"
                        : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                    }`}
                  >
                    {MORPH_NAMES[m]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {beaconCount > 0 && (
            <button
              type="button"
              onClick={onClearBeacons}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300/30 bg-rose-400/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-100 transition-colors hover:bg-rose-400/20"
            >
              <Trash2 size={11} />
              Clear beacons ({beaconCount})
            </button>
          )}

          {/* Visual Overlays */}
          <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={onToggleVision}
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[10.5px] font-medium transition-colors ${
                visionEnabled
                  ? "border-sky-300/50 bg-sky-400/15 text-sky-100"
                  : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
              }`}
            >
              <Eye size={11} />
              Vision rays
            </button>
            <button
              type="button"
              onClick={onToggleTrails}
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[10.5px] font-medium transition-colors ${
                trailsEnabled
                  ? "border-teal-300/50 bg-teal-400/15 text-teal-100"
                  : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
              }`}
            >
              <Footprints size={11} />
              Trails
            </button>
          </div>

          {/* Collapsible Evolution Lab accordion */}
          <div className="mt-2 border-t border-white/10 pt-1.5">
            <button
              type="button"
              onClick={() => setShowEvoLab((v) => !v)}
              className="flex w-full items-center justify-between py-1 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              <span>Evolution lab</span>
              {showEvoLab ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            {showEvoLab && (
              <div className="mt-1.5 flex flex-col gap-2 tabular-nums">
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-slate-400">Mutation rate</span>
                    <span>{evolutionParams.mutationRate.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={3.0}
                    step={0.05}
                    value={evolutionParams.mutationRate}
                    onChange={(e) =>
                      onChangeEvolutionParams({ mutationRate: Number(e.target.value) })
                    }
                    className="h-1 w-full cursor-pointer accent-teal-300"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-slate-400">Metabolism</span>
                    <span>{evolutionParams.metabolismScale.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={evolutionParams.metabolismScale}
                    onChange={(e) =>
                      onChangeEvolutionParams({ metabolismScale: Number(e.target.value) })
                    }
                    className="h-1 w-full cursor-pointer accent-amber-300"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex justify-between text-[10.5px]">
                    <span className="text-slate-400">Flora abundance</span>
                    <span>{evolutionParams.foodAbundance.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.05}
                    value={evolutionParams.foodAbundance}
                    onChange={(e) =>
                      onChangeEvolutionParams({ foodAbundance: Number(e.target.value) })
                    }
                    className="h-1 w-full cursor-pointer accent-emerald-300"
                  />
                </div>
                <button
                  type="button"
                  onClick={onFastForward}
                  className="mt-0.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-300/35 bg-teal-400/15 px-2.5 py-1.5 text-[11px] font-medium text-teal-100 transition-colors hover:bg-teal-400/25"
                >
                  <FastForward size={12} />
                  +30s Fast-Forward
                </button>
              </div>
            )}
          </div>

          {activeTool !== "inspect" && (
            <p className="mt-2 border-t border-white/8 pt-1.5 text-[10px] text-slate-400">
              Left-drag paints · Right-drag orbits · Esc exits
            </p>
          )}
        </div>
      )}

      {/* Always-compact floating trigger pill (closed by default) */}
      <button
        type="button"
        onClick={onToggleOpen}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition-colors ${
          open || activeTool !== "inspect"
            ? "border-teal-300/55 bg-[#081117]/88 text-teal-100"
            : "border-white/15 bg-[#081117]/72 text-slate-100 hover:border-teal-300/45 hover:bg-[#081117]/88"
        }`}
      >
        <FlaskConical size={13} className="text-teal-300" />
        Field lab
        {activeTool !== "inspect" && activeMeta && (
          <span className="rounded-full bg-teal-400/20 px-1.5 py-0.5 text-[10px] text-teal-200">
            {activeMeta.label}
          </span>
        )}
      </button>
    </div>
  );
}
