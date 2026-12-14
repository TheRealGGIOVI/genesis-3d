/** Deterministic evolution telemetry CSV/JSON export & headless benchmark suite. */

import { EcosystemWorld } from "./ecosystem";
import type { EcosystemStats } from "./ecosystemTypes";
import { generateIsland } from "./terrain";

export function formatEvolutionCsv(stats: EcosystemStats): string {
  const header =
    "tick,sim_sec,herbivores,predators,cycad_blooms,species_count,max_generation,avg_hidden_nodes";
  const rows = stats.history.map((s) =>
    [
      s.tick,
      (s.tick / 30).toFixed(2),
      s.herbivores,
      s.predators,
      s.food,
      s.speciesCount,
      s.maxGeneration,
      s.avgHiddenNodes.toFixed(4),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

export function buildEvolutionJsonReport(
  seed: number,
  stats: EcosystemStats,
  renderStats: { fps: number; drawCalls: number; triangles: number },
): string {
  return JSON.stringify(
    {
      project: "Genesis 3D",
      seed,
      exportedAt: new Date().toISOString(),
      renderTelemetry: renderStats,
      summary: {
        tick: stats.tick,
        simTimeSec: Number(stats.simTime.toFixed(2)),
        herbivores: stats.herbivores,
        predators: stats.predators,
        sleepingCount: stats.sleepingCount,
        cycadBlooms: stats.foodCount,
        speciesRichness: stats.speciesCount,
        generations: stats.maxGeneration,
        avgHiddenNodes: Number(stats.avgHiddenNodes.toFixed(4)),
        births: stats.births,
        deaths: stats.deaths,
        activeClimate: stats.climate.active,
      },
      history: stats.history,
      lineage: stats.lineage,
    },
    null,
    2,
  );
}

export function runHeadlessBenchmark(
  seed: number,
  ticks: number,
): {
  seed: number;
  ticks: number;
  durationMs: number;
  finalStats: EcosystemStats;
} {
  const t0 = performance.now();
  const terrain = generateIsland(seed);
  const world = new EcosystemWorld(terrain, seed);
  world.stepMany(ticks, 1 / 30);
  const finalStats = world.getStats();
  const durationMs = performance.now() - t0;

  return {
    seed,
    ticks,
    durationMs,
    finalStats,
  };
}
