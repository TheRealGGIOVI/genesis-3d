import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  GitBranch,
  Maximize2,
  X,
} from "lucide-react";
import type { InspectedCreatureSnapshot } from "../sim/ecosystemTypes";
import { NeuralBrain3D } from "./NeuralBrain3D";

export function BipolarBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const pct = Math.abs(clamped) * 50;
  const left = clamped >= 0 ? 50 : 50 - pct;
  return (
    <div className="flex items-center gap-2 text-[11px] tabular-nums">
      <span className="w-[62px] shrink-0 truncate text-slate-400">{label}</span>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
        <div
          className={`absolute inset-y-0 rounded-full transition-all duration-75 ${
            clamped >= 0 ? "bg-[#4ecdc4]" : "bg-[#fb7185]"
          }`}
          style={{ left: `${left}%`, width: `${pct}%` }}
        />
      </div>
      <span className="w-9 text-right text-slate-300">{clamped.toFixed(2)}</span>
    </div>
  );
}

export function BrainInspectorPanel({
  inspected,
  followSelected,
  isExpanded,
  onClose,
  onToggleFollow,
  onClone,
  onExpand,
  onSelectLineageNext,
}: {
  inspected: InspectedCreatureSnapshot;
  followSelected: boolean;
  isExpanded: boolean;
  onClose: () => void;
  onToggleFollow: () => void;
  onClone: () => void;
  onExpand: () => void;
  onSelectLineageNext: () => void;
}) {
  const [showSensors, setShowSensors] = useState(false);
  const [showSynapses, setShowSynapses] = useState(false);

  const inputs = useMemo(
    () => inspected.nodes.filter((n) => n.type === "input"),
    [inspected],
  );
  const outputs = useMemo(
    () => inspected.nodes.filter((n) => n.type === "output"),
    [inspected],
  );
  const hiddenCount = useMemo(
    () => inspected.nodes.filter((n) => n.type === "hidden").length,
    [inspected],
  );

  const { enabledCount, disabledCount, topSynapses } = useMemo(() => {
    const labelMap = new Map(inspected.nodes.map((n) => [n.id, n.label ?? `#${n.id}`]));
    const actMap = new Map(inspected.nodes.map((n) => [n.id, n.activation]));
    let enabled = 0;
    let disabled = 0;
    const ranked: Array<{
      key: number;
      from: string;
      to: string;
      weight: number;
      signal: number;
    }> = [];
    for (const c of inspected.connections) {
      if (c.enabled) {
        enabled++;
        ranked.push({
          key: c.innovation,
          from: labelMap.get(c.inNode) ?? `#${c.inNode}`,
          to: labelMap.get(c.outNode) ?? `#${c.outNode}`,
          weight: c.weight,
          signal: (actMap.get(c.inNode) ?? 0) * c.weight,
        });
      } else {
        disabled++;
      }
    }
    ranked.sort((a, b) => Math.abs(b.signal) - Math.abs(a.signal));
    return {
      enabledCount: enabled,
      disabledCount: disabled,
      topSynapses: ranked.slice(0, 6),
    };
  }, [inspected]);

  return (
    <aside className="studio-scroll absolute top-20 left-6 z-10 max-h-[calc(100vh-148px)] w-72 overflow-y-auto rounded-2xl border border-white/14 bg-[#081117]/82 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/20"
            style={{ backgroundColor: inspected.colorHex }}
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-white">{inspected.morphName}</span>
              <span className="text-[11px] text-slate-400 tabular-nums">#{inspected.id}</span>
            </div>
            <span className="text-[11px] text-slate-400">
              {inspected.role === "herbivore" ? "Herbivore" : "Predator"} · Species{" "}
              {inspected.speciesId >= 10000
                ? `P-${inspected.speciesId - 10000}`
                : `H-${inspected.speciesId}`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close neural inspector"
          className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={14} />
        </button>
      </div>

      {/* Primary actions */}
      <div className="mb-2.5 flex items-center gap-1.5">
        <button
          type="button"
          disabled={!inspected.alive}
          onClick={onToggleFollow}
          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors ${
            followSelected
              ? "border-teal-300/60 bg-teal-400/20 text-teal-100"
              : "border-white/12 bg-white/5 text-slate-200 hover:border-teal-300/40 hover:text-white"
          } disabled:cursor-not-allowed disabled:opacity-45`}
        >
          <Crosshair size={12} />
          {followSelected ? "Following" : "Follow"}
        </button>

        <button
          type="button"
          onClick={onClone}
          title="Clone & mutate 3 offspring"
          className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-300/45 hover:text-amber-100"
        >
          <Copy size={11} />
          ×3
        </button>

        <button
          type="button"
          onClick={onExpand}
          title="Open expanded 3D Neural Studio"
          className="inline-flex items-center justify-center rounded-xl border border-white/12 bg-white/5 px-2 py-1.5 text-slate-200 transition-colors hover:border-teal-300/45 hover:text-teal-200"
        >
          <Maximize2 size={12} />
        </button>
      </div>

      {!inspected.alive && inspected.fallbackCreatureId !== null && (
        <button
          type="button"
          onClick={onSelectLineageNext}
          className="mb-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 transition-colors hover:bg-amber-400/25"
        >
          <GitBranch size={12} />
          Next in lineage
        </button>
      )}

      {/* Unmount inline WebGL brain while expanded studio modal is open to stay <= 2 WebGL contexts */}
      {!isExpanded ? (
        <NeuralBrain3D creature={inspected} />
      ) : (
        <div className="flex h-20 items-center justify-center rounded-xl border border-white/10 bg-[#040a0f]/75 text-[11px] text-slate-400">
          Open in Neural Studio
        </div>
      )}

      <div className="mt-1.5 mb-2 flex items-center justify-between text-[10.5px] text-slate-400">
        <span>Hover nodes to inspect</span>
        <span className="tabular-nums">
          {inspected.nodes.length} nodes · {enabledCount} syn
        </span>
      </div>

      {/* Real-time motor outputs */}
      <div className="mb-2 flex flex-col gap-1.5 border-t border-white/10 pt-2">
        {outputs.map((o) => (
          <BipolarBar key={o.id} label={o.label ?? "Out"} value={o.activation} />
        ))}
      </div>

      {/* Compact vitals */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/10 pt-2 text-[11px] tabular-nums">
        <div className="flex justify-between">
          <span className="text-slate-400">Generation</span>
          <span className="font-medium text-teal-200">Gen {inspected.generation}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Offspring</span>
          <span className="font-medium text-white">{inspected.offspringCount}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Energy</span>
          <span className="font-medium text-white">
            {Math.round(inspected.energy)}/{inspected.maxEnergy}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Fitness</span>
          <span className="font-medium text-white">{inspected.fitness.toFixed(1)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Age</span>
          <span className="font-medium text-white">{inspected.age.toFixed(1)}s</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Status</span>
          <span
            className={`font-medium ${
              !inspected.alive
                ? "text-rose-300"
                : inspected.sleeping
                  ? "text-sky-300"
                  : "text-teal-300"
            }`}
          >
            {!inspected.alive ? "Deceased" : inspected.sleeping ? "Sleeping" : "Active"}
          </span>
        </div>
      </div>

      {/* Collapsible Accordion 1: Live Sensory Inputs (closed by default) */}
      <div className="mt-2 border-t border-white/10 pt-1.5">
        <button
          type="button"
          onClick={() => setShowSensors((v) => !v)}
          className="flex w-full items-center justify-between py-1 text-[11px] font-medium text-slate-300 hover:text-white"
        >
          <span>Sensory inputs ({inputs.length})</span>
          {showSensors ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {showSensors && (
          <div className="mt-1 flex flex-col gap-1 pb-1">
            {inputs.map((n) => (
              <BipolarBar key={n.id} label={n.label ?? `In ${n.id}`} value={n.activation} />
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Accordion 2: Top Active Synapses (closed by default) */}
      <div className="border-t border-white/8 pt-1">
        <button
          type="button"
          onClick={() => setShowSynapses((v) => !v)}
          className="flex w-full items-center justify-between py-1 text-[11px] font-medium text-slate-300 hover:text-white"
        >
          <span>Active synapses & topology</span>
          {showSynapses ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {showSynapses && (
          <div className="mt-1 flex flex-col gap-1 text-[10.5px] tabular-nums">
            <div className="mb-1 flex items-center justify-between text-slate-400">
              <span>{hiddenCount} hidden nodes</span>
              <span>{disabledCount} disabled genes</span>
            </div>
            {topSynapses.map((s) => (
              <div
                key={s.key}
                className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1"
              >
                <span className="truncate text-slate-300">
                  {s.from} → {s.to}
                </span>
                <span className={s.weight >= 0 ? "text-teal-300" : "text-rose-300"}>
                  w {s.weight >= 0 ? "+" : ""}
                  {s.weight.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
