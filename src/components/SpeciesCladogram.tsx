import { useMemo } from "react";
import { MORPH_NAMES, type SpeciesLineageNode } from "../sim/ecosystemTypes";

interface LayoutRow {
  node: SpeciesLineageNode;
  y: number;
  startX: number;
  endX: number;
  parentY: number | null;
}

export function SpeciesCladogram({
  lineage,
  currentTick,
  selectedSpeciesId,
  onSelectSpecies,
}: {
  lineage: SpeciesLineageNode[];
  currentTick: number;
  selectedSpeciesId: number | null;
  onSelectSpecies: (speciesId: number) => void;
}) {
  const width = 236;
  const rowHeight = 20;
  const padX = 12;
  const maxTick = Math.max(60, currentTick);

  const { rows, svgHeight } = useMemo(() => {
    if (lineage.length === 0) {
      return { rows: [] as LayoutRow[], svgHeight: 72 };
    }

    const byId = new Map<number, SpeciesLineageNode>();
    const childrenByParent = new Map<number | null, SpeciesLineageNode[]>();
    for (const n of lineage) {
      byId.set(n.id, n);
      const pKey = n.parentSpeciesId !== null && byId.has(n.parentSpeciesId) ? n.parentSpeciesId : null;
      const list = childrenByParent.get(pKey) ?? [];
      list.push(n);
      childrenByParent.set(pKey, list);
    }

    // Re-pass children cleanly in case child appeared before parent in list
    childrenByParent.clear();
    for (const n of lineage) {
      const validParent = n.parentSpeciesId !== null && byId.has(n.parentSpeciesId) ? n.parentSpeciesId : null;
      const list = childrenByParent.get(validParent) ?? [];
      list.push(n);
      childrenByParent.set(validParent, list);
    }

    const ordered: SpeciesLineageNode[] = [];
    const visited = new Set<number>();
    const dfs = (parentId: number | null) => {
      const children = (childrenByParent.get(parentId) ?? []).sort(
        (a, b) => a.originTick - b.originTick || a.id - b.id,
      );
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        ordered.push(child);
        dfs(child.id);
      }
    };
    dfs(null);
    for (const n of lineage) {
      if (!visited.has(n.id)) ordered.push(n);
    }

    const yById = new Map<number, number>();
    const usableW = width - padX - 66;
    const toX = (t: number) => padX + (Math.min(maxTick, Math.max(0, t)) / maxTick) * usableW;

    for (let i = 0; i < ordered.length; i++) {
      yById.set(ordered[i].id, 14 + i * rowHeight);
    }

    const laidOut: LayoutRow[] = ordered.map((node) => {
      const y = yById.get(node.id) ?? 14;
      const startX = toX(node.originTick);
      const endTick = node.extinctTick ?? maxTick;
      const endX = Math.max(startX + 10, toX(endTick));
      const parentY =
        node.parentSpeciesId !== null && yById.has(node.parentSpeciesId)
          ? yById.get(node.parentSpeciesId)!
          : null;
      return { node, y, startX, endX, parentY };
    });

    return {
      rows: laidOut,
      svgHeight: Math.max(76, 18 + ordered.length * rowHeight),
    };
  }, [lineage, maxTick]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>Phylogenetic cladogram</span>
        <span className="tabular-nums">{lineage.filter((l) => l.extinctTick === null).length} active</span>
      </div>

      {rows.length === 0 ? (
        <div className="flex h-20 items-center justify-center text-[11px] text-slate-500">
          Building species lineage...
        </div>
      ) : (
        <div className="max-h-56 overflow-y-auto pr-1">
          <svg viewBox={`0 0 ${width} ${svgHeight}`} className="w-full">
            {rows.map(({ node, y, startX, endX, parentY }) => {
              const alive = node.extinctTick === null;
              const selected = selectedSpeciesId === node.id;
              const morphLabel = MORPH_NAMES[node.representativeMorph].slice(0, 5);
              return (
                <g
                  key={node.id}
                  className={alive ? "cursor-pointer" : "opacity-45"}
                  onClick={() => {
                    if (alive) onSelectSpecies(node.id);
                  }}
                >
                  {parentY !== null && (
                    <path
                      d={`M ${startX} ${parentY} L ${startX} ${y}`}
                      fill="none"
                      stroke={node.colorHex}
                      strokeWidth="1.25"
                      strokeOpacity="0.65"
                    />
                  )}
                  <line
                    x1={startX}
                    y1={y}
                    x2={endX}
                    y2={y}
                    stroke={node.colorHex}
                    strokeWidth={selected ? 2.6 : 1.75}
                    strokeDasharray={alive ? undefined : "3 3"}
                  />
                  <circle
                    cx={endX}
                    cy={y}
                    r={selected ? 3.8 : 2.8}
                    fill={alive ? node.colorHex : "transparent"}
                    stroke={node.colorHex}
                    strokeWidth="1.3"
                  />
                  <text
                    x={endX + 6}
                    y={y + 3.2}
                    fill={selected ? "#99f6e4" : alive ? "#e2e8f0" : "#94a3b8"}
                    fontSize="9"
                    fontWeight={selected ? 600 : 500}
                  >
                    {morphLabel} {alive ? `· ${node.memberCount}` : "×"}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <p className="text-[10.5px] leading-tight text-slate-400">
        Click any living branch to inspect that species&apos; fittest leader.
      </p>
    </div>
  );
}
