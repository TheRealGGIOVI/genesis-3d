import { useMemo, useState } from "react";
import { Copy, Eye, GitBranch, RotateCw, X } from "lucide-react";
import type { InspectedCreatureSnapshot } from "../sim/ecosystemTypes";
import { BipolarBar } from "./BrainInspectorPanel";
import { NeuralBrain3D } from "./NeuralBrain3D";

export function BrainModal({
  creature,
  visionEnabled,
  onToggleVision,
  onClone,
  onClose,
}: {
  creature: InspectedCreatureSnapshot;
  visionEnabled: boolean;
  onToggleVision: () => void;
  onClone: () => void;
  onClose: () => void;
}) {
  const [showDisabled, setShowDisabled] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);

  const inputs = useMemo(() => creature.nodes.filter((n) => n.type === "input"), [creature]);
  const hidden = useMemo(() => creature.nodes.filter((n) => n.type === "hidden"), [creature]);
  const outputs = useMemo(() => creature.nodes.filter((n) => n.type === "output"), [creature]);

  const sortedSynapses = useMemo(() => {
    const labelMap = new Map(creature.nodes.map((n) => [n.id, n.label ?? `#${n.id}`]));
    const actMap = new Map(creature.nodes.map((n) => [n.id, n.activation]));
    return creature.connections
      .map((c) => {
        const srcAct = actMap.get(c.inNode) ?? 0;
        const signal = srcAct * c.weight;
        return {
          innovation: c.innovation,
          from: labelMap.get(c.inNode) ?? `#${c.inNode}`,
          to: labelMap.get(c.outNode) ?? `#${c.outNode}`,
          weight: c.weight,
          signal,
          enabled: c.enabled,
        };
      })
      .sort((a, b) => Number(b.enabled) - Number(a.enabled) || Math.abs(b.signal) - Math.abs(a.signal));
  }, [creature]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#03070b]/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-[92vw] max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#081117]/92 text-xs text-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span
              className="h-3 w-3 rounded-full ring-2 ring-white/25"
              style={{ backgroundColor: creature.colorHex }}
            />
            <div>
              <h2 className="font-display-serif text-lg font-semibold text-white">
                {creature.morphName} #{creature.id} · Neural Studio
              </h2>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {creature.role === "herbivore" ? "Herbivore" : "Predator"} · Gen {creature.generation} ·{" "}
                {creature.nodes.length} nodes ({hidden.length} hidden) · {creature.connections.length} genes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close neural studio"
            className="rounded-xl border border-white/10 p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left: Expanded interactive 3D NEAT graph */}
          <div className="flex flex-col gap-3 lg:col-span-7">
            <NeuralBrain3D
              creature={creature}
              className="h-[340px] w-full"
              showDisabled={showDisabled}
              autoRotate={autoRotate}
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowDisabled((v) => !v)}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[10.5px] font-medium transition-colors ${
                  showDisabled
                    ? "border-slate-300/45 bg-slate-300/15 text-white"
                    : "border-white/12 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                <GitBranch size={11} />
                {showDisabled ? "Hide disabled" : "Disabled genes"}
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[10.5px] font-medium transition-colors ${
                  autoRotate
                    ? "border-teal-300/45 bg-teal-400/15 text-teal-100"
                    : "border-white/12 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                <RotateCw size={11} />
                Auto-rotate
              </button>

              <button
                type="button"
                onClick={onToggleVision}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[10.5px] font-medium transition-colors ${
                  visionEnabled
                    ? "border-sky-300/45 bg-sky-400/15 text-sky-100"
                    : "border-white/12 bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                <Eye size={11} />
                Vision rays
              </button>

              <button
                type="button"
                onClick={onClone}
                className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-amber-300/35 bg-amber-400/15 px-2.5 py-1.5 text-[10.5px] font-medium text-amber-100 transition-colors hover:bg-amber-400/25"
              >
                <Copy size={11} />
                Clone ×3
              </button>
            </div>
          </div>

          {/* Right: Complete live telemetry breakdown */}
          <div className="studio-scroll flex max-h-[410px] flex-col gap-3 overflow-y-auto pr-1.5 lg:col-span-5">
            <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <h3 className="mb-2 text-[11px] font-semibold text-slate-200">
                Sensory inputs ({inputs.length})
              </h3>
              <div className="flex flex-col gap-1.5">
                {inputs.map((n) => (
                  <BipolarBar key={n.id} label={n.label ?? `In ${n.id}`} value={n.activation} />
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <h3 className="mb-2 text-[11px] font-semibold text-slate-200">
                Motor outputs ({outputs.length})
              </h3>
              <div className="flex flex-col gap-1.5">
                {outputs.map((n) => (
                  <BipolarBar key={n.id} label={n.label ?? `Out ${n.id}`} value={n.activation} />
                ))}
              </div>
            </section>

            {hidden.length > 0 && (
              <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <h3 className="mb-2 text-[11px] font-semibold text-slate-200">
                  Evolved hidden neurons ({hidden.length})
                </h3>
                <div className="flex flex-col gap-1.5">
                  {hidden.map((n) => (
                    <BipolarBar
                      key={n.id}
                      label={`H #${n.id}`}
                      value={n.activation}
                    />
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <h3 className="mb-2 text-[11px] font-semibold text-slate-200">
                Synapse weight matrix ({sortedSynapses.length})
              </h3>
              <div className="studio-scroll flex max-h-48 flex-col gap-1 overflow-y-auto pr-1 text-[10.5px] tabular-nums">
                {sortedSynapses.map((s) => (
                  <div
                    key={s.innovation}
                    className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                      s.enabled ? "bg-white/5 text-slate-200" : "bg-white/[0.02] text-slate-500 line-through"
                    }`}
                  >
                    <span className="truncate">
                      {s.from} → {s.to}
                    </span>
                    <span
                      className={
                        !s.enabled
                          ? "text-slate-500"
                          : s.weight >= 0
                            ? "text-teal-300"
                            : "text-rose-300"
                      }
                    >
                      {s.weight >= 0 ? "+" : ""}
                      {s.weight.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
