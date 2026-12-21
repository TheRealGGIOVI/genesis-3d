import { describe, expect, it } from "vitest";
import {
  buildEvolutionJsonReport,
  formatEvolutionCsv,
  runHeadlessBenchmark,
} from "../src/sim/benchmark";
import { EcosystemWorld } from "../src/sim/ecosystem";
import { CREATURE_STRIDE, FOOD_STRIDE } from "../src/sim/ecosystemTypes";
import { generateIsland } from "../src/sim/terrain";

describe("Pure Ecosystem Neuroevolution Engine", () => {
  it("initializes deterministically on dry land for identical seeds and terrain", () => {
    const terrain = generateIsland(2048);
    const worldA = new EcosystemWorld(terrain, 2048);
    const worldB = new EcosystemWorld(terrain, 2048);

    const snapA = worldA.exportSnapshot();
    const snapB = worldB.exportSnapshot();

    expect(snapA.creatureCount).toBe(snapB.creatureCount);
    expect(snapA.foodCount).toBe(snapB.foodCount);
    expect(snapA.creatureCount).toBeGreaterThanOrEqual(40);
    expect(snapA.foodCount).toBeGreaterThanOrEqual(80);
    expect(snapA.creatures).toEqual(snapB.creatures);
    expect(snapA.food).toEqual(snapB.food);

    // Every initial creature and food node sits cleanly on dry land
    for (let i = 0; i < snapA.creatureCount; i++) {
      const base = i * CREATURE_STRIDE;
      const y = snapA.creatures[base + 3];
      expect(y).toBeGreaterThan(terrain.seaLevel + 0.35);
    }
    for (let i = 0; i < snapA.foodCount; i++) {
      const base = i * FOOD_STRIDE;
      const y = snapA.food[base + 2];
      expect(y).toBeGreaterThan(terrain.seaLevel + 0.35);
    }
  });

  it("lets herbivores consume mature nearby nutrient plants and gain energy and fitness", () => {
    const terrain = generateIsland(2048);
    const world = new EcosystemWorld(terrain, 2048, {
      initialHerbivores: 0,
      initialPredators: 0,
      initialFood: 0,
      maxFood: 0,
      minHerbivores: 0,
      minPredators: 0,
    });

    const spot = world.getLandSpawnPoint(0);
    const herb = world.spawnCreature("herbivore", spot.x, spot.z, 60);
    world.spawnFood(spot.x + 0.25, spot.z + 0.25, 1.0);

    const initialEnergy = herb.energy;
    world.stepMany(5, 1 / 30);

    expect(world.food.length).toBe(0);
    expect(herb.energy).toBeGreaterThan(initialEnergy);
    expect(herb.genome.fitness).toBeGreaterThan(0);
  });

  it("lets predators capture nearby herbivores and accumulate energy", () => {
    const terrain = generateIsland(2048);
    const world = new EcosystemWorld(terrain, 2048, {
      initialHerbivores: 0,
      initialPredators: 0,
      initialFood: 0,
      maxFood: 0,
      minHerbivores: 0,
      minPredators: 0,
    });

    const spot = world.getLandSpawnPoint(1);
    world.spawnCreature("herbivore", spot.x + 0.2, spot.z + 0.2, 80);
    const pred = world.spawnCreature("predator", spot.x, spot.z, 70);

    const beforeEnergy = pred.energy;
    world.stepMany(5, 1 / 30);

    const stats = world.getStats();
    expect(stats.herbivores).toBe(0);
    expect(stats.deaths).toBeGreaterThanOrEqual(1);
    expect(pred.energy).toBeGreaterThan(beforeEnergy);
    expect(pred.genome.fitness).toBeGreaterThan(0);
  });

  it("evolves generations via NEAT reproduction and exports valid packed snapshot buffers without NaNs", () => {
    const terrain = generateIsland(4096);
    const world = new EcosystemWorld(terrain, 4096);

    world.stepMany(240, 1 / 30);
    const snap = world.exportSnapshot();

    expect(snap.stats.births).toBeGreaterThan(0);
    expect(snap.stats.maxGeneration).toBeGreaterThanOrEqual(2);
    expect(snap.creatures.length).toBe(snap.creatureCount * CREATURE_STRIDE);
    expect(snap.food.length).toBe(snap.foodCount * FOOD_STRIDE);

    for (let i = 0; i < snap.creatureCount; i++) {
      const base = i * CREATURE_STRIDE;
      for (let k = 0; k < CREATURE_STRIDE; k++) {
        expect(Number.isFinite(snap.creatures[base + k])).toBe(true);
      }
      // Valid species RGB tint in [0, 1]
      expect(snap.creatures[base + 12]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 12]).toBeLessThanOrEqual(1);
      expect(snap.creatures[base + 13]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 13]).toBeLessThanOrEqual(1);
      expect(snap.creatures[base + 14]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 14]).toBeLessThanOrEqual(1);
    }
  });

  it("maintains ecological homeostasis, multi-species clades, and chronological population history", () => {
    const terrain = generateIsland(7777);
    const world = new EcosystemWorld(terrain, 7777);

    world.stepMany(300, 1 / 30);
    const stats = world.getStats();

    expect(stats.herbivores).toBeGreaterThanOrEqual(14);
    expect(stats.predators).toBeGreaterThanOrEqual(4);
    expect(stats.speciesCount).toBeGreaterThanOrEqual(2);
    expect(stats.history.length).toBeGreaterThanOrEqual(10);

    for (let i = 1; i < stats.history.length; i++) {
      expect(stats.history[i].tick).toBeGreaterThan(stats.history[i - 1].tick);
    }
  });

  it("spawns morphologically diverse dinosaur archetypes with role-valid morphs and genetic proportions", () => {
    const terrain = generateIsland(3030);
    const world = new EcosystemWorld(terrain, 3030);
    const snap = world.exportSnapshot();

    const herbMorphs = new Set<number>();
    const predMorphs = new Set<number>();

    for (let i = 0; i < snap.creatureCount; i++) {
      const base = i * CREATURE_STRIDE;
      const role = snap.creatures[base + 1];
      const scaleX = snap.creatures[base + 8];
      const scaleY = snap.creatures[base + 9];
      const scaleZ = snap.creatures[base + 10];
      const morph = snap.creatures[base + 15];

      expect(scaleX).toBeGreaterThan(0.5);
      expect(scaleX).toBeLessThan(2.0);
      expect(scaleY).toBeGreaterThan(0.5);
      expect(scaleY).toBeLessThan(2.0);
      expect(scaleZ).toBeGreaterThan(0.5);
      expect(scaleZ).toBeLessThan(2.0);

      if (role === 0) {
        expect([0, 1, 2]).toContain(morph);
        herbMorphs.add(morph);
      } else {
        expect([3, 4, 5]).toContain(morph);
        predMorphs.add(morph);
      }
    }

    expect(herbMorphs.size).toBe(3);
    expect(predMorphs.size).toBe(3);
  });

  it("tracks persistent phylogenetic species lineage nodes for the cladogram", () => {
    const terrain = generateIsland(5150);
    const world = new EcosystemWorld(terrain, 5150);
    world.stepMany(300, 1 / 30);

    const stats = world.getStats();
    expect(stats.lineage.length).toBeGreaterThanOrEqual(2);

    const knownIds = new Set(stats.lineage.map((l) => l.id));
    for (const node of stats.lineage) {
      expect(node.colorHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(node.peakPopulation).toBeGreaterThanOrEqual(node.memberCount);
      if (node.parentSpeciesId !== null) {
        expect(node.parentSpeciesId).not.toBe(node.id);
        expect(knownIds.has(node.parentSpeciesId)).toBe(true);
      }
      if (node.extinctTick === null) {
        expect(node.memberCount).toBeGreaterThan(0);
        expect(node.championCreatureId).not.toBeNull();
      }
    }
  });

  it("inspects live NEAT brain activations and exposes a valid deceased lineage fallback", () => {
    const terrain = generateIsland(6060);
    const world = new EcosystemWorld(terrain, 6060);
    world.stepMany(20, 1 / 30);

    const target = world.creatures[0];
    const live = world.inspectCreature(target.id);
    expect(live).not.toBeNull();
    expect(live?.alive).toBe(true);
    expect(live?.nodes.length).toBeGreaterThanOrEqual(14);
    expect(live?.connections.length).toBeGreaterThan(0);
    for (const n of live!.nodes) {
      expect(Number.isFinite(n.activation)).toBe(true);
      expect(n.activation).toBeGreaterThanOrEqual(-1.0001);
      expect(n.activation).toBeLessThanOrEqual(1.0001);
    }

    // Simulate death of the inspected creature and confirm fallback points to a living relative/champion
    target.energy = -10;
    world.step(1 / 30);

    const deadSnap = world.inspectCreature(target.id);
    expect(deadSnap).not.toBeNull();
    expect(deadSnap?.alive).toBe(false);
    expect(deadSnap?.fallbackCreatureId).not.toBeNull();
    expect(deadSnap?.fallbackCreatureId).not.toBe(target.id);
  });

  it("induces circadian rest at night and wakes creatures cleanly at dawn", () => {
    const terrain = generateIsland(2048);
    const world = new EcosystemWorld(terrain, 2048);

    world.setDaylight(0.05);
    world.stepMany(60, 1 / 30);

    const nightSnap = world.exportSnapshot();
    expect(nightSnap.stats.sleepingCount).toBeGreaterThan(0);

    let maxSleepVal = 0;
    let sleepingCreatureId: number | null = null;
    for (let i = 0; i < nightSnap.creatureCount; i++) {
      const sleepAmt = nightSnap.creatures[i * CREATURE_STRIDE + 17];
      if (sleepAmt > maxSleepVal) {
        maxSleepVal = sleepAmt;
        sleepingCreatureId = nightSnap.creatures[i * CREATURE_STRIDE];
      }
    }
    expect(maxSleepVal).toBeGreaterThan(0.4);
    expect(sleepingCreatureId).not.toBeNull();
    expect(world.inspectCreature(sleepingCreatureId!)?.sleeping).toBe(true);

    world.setDaylight(1.0);
    world.stepMany(45, 1 / 30);
    const dayStats = world.getStats();
    expect(dayStats.sleepingCount).toBe(0);
  });

  it("applies Ice Age glaciation and Drought stress and restores temperate climate cleanly", () => {
    const terrain = generateIsland(4096);
    const world = new EcosystemWorld(terrain, 4096);

    world.triggerCatastrophe("ice_age");
    world.stepMany(70, 1 / 30);
    const iceStats = world.getStats();
    expect(iceStats.climate.active).toBe("ice_age");
    expect(iceStats.climate.glaciation).toBeGreaterThan(0.5);

    world.clearCatastrophe();
    world.stepMany(90, 1 / 30);
    expect(world.getStats().climate.active).toBe("none");
    expect(world.getStats().climate.glaciation).toBeLessThan(0.15);

    world.triggerCatastrophe("drought");
    world.stepMany(75, 1 / 30);
    const droughtStats = world.getStats();
    expect(droughtStats.climate.active).toBe("drought");
    expect(droughtStats.climate.drought).toBeGreaterThan(0.5);
    expect(droughtStats.foodCount).toBeLessThan(world.config.maxFood);
  });

  it("creates a Meteor Impact bottleneck around ground zero while keeping simulation stable", () => {
    const terrain = generateIsland(8080);
    const world = new EcosystemWorld(terrain, 8080);
    world.stepMany(15, 1 / 30);

    const spot = world.getLandSpawnPoint(0);
    const deathsBefore = world.getStats().deaths;
    world.triggerCatastrophe("meteor", spot.x, spot.z);

    const afterImpact = world.getStats();
    expect(afterImpact.climate.active).toBe("meteor");
    expect(afterImpact.climate.crater).not.toBeNull();
    expect(afterImpact.climate.crater?.x).toBeCloseTo(spot.x, 4);
    expect(afterImpact.deaths).toBeGreaterThanOrEqual(deathsBefore);

    world.stepMany(60, 1 / 30);
    const recovered = world.getStats();
    expect(recovered.herbivores).toBeGreaterThanOrEqual(world.config.minHerbivores);
    expect(recovered.predators).toBeGreaterThanOrEqual(world.config.minPredators);
  });

  it("exports valid evolution CSV, JSON telemetry reports, and deterministic headless benchmarks", () => {
    const bench = runHeadlessBenchmark(2048, 90);
    expect(bench.finalStats.tick).toBe(90);
    expect(bench.durationMs).toBeGreaterThanOrEqual(0);

    const csv = formatEvolutionCsv(bench.finalStats);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe(
      "tick,sim_sec,herbivores,predators,cycad_blooms,species_count,max_generation,avg_hidden_nodes",
    );
    expect(lines.length).toBe(1 + bench.finalStats.history.length);

    const jsonStr = buildEvolutionJsonReport(2048, bench.finalStats, {
      fps: 60,
      drawCalls: 12,
      triangles: 149000,
    });
    const parsed = JSON.parse(jsonStr);
    expect(parsed.project).toBe("Genesis 3D");
    expect(parsed.summary.generations).toBeGreaterThanOrEqual(1);
    expect(parsed.summary.speciesRichness).toBeGreaterThanOrEqual(2);
  });

  it("supports sandbox food drops, exact dinosaur spawning, and clone-and-mutate", () => {
    const terrain = generateIsland(2048);
    const world = new EcosystemWorld(terrain, 2048);
    const spot = world.getLandSpawnPoint(2);

    const foodBefore = world.food.length;
    world.dropFoodCluster(spot.x, spot.z, 5);
    expect(world.food.length).toBeGreaterThan(foodBefore);

    const predBefore = world.getStats().predators;
    const spawned = world.spawnDinosaurAt(4, spot.x, spot.z);
    expect(spawned.morph).toBe(4);
    expect(spawned.role).toBe("predator");
    expect(world.getStats().predators).toBe(predBefore + 1);

    const birthsBefore = world.getStats().births;
    const clones = world.cloneAndMutateCreature(spawned.id, 3);
    expect(clones).toHaveLength(3);
    expect(world.getStats().births).toBe(birthsBefore + 3);
  });

  it("handles lure/hazard beacons and live terrain sculpting without NaNs", () => {
    const terrain = generateIsland(3030);
    const world = new EcosystemWorld(terrain, 3030);
    const spot = world.getLandSpawnPoint(0);

    world.placeBeacon("lure", spot.x, spot.z);
    world.placeBeacon("hazard", spot.x + 12, spot.z);
    expect(world.getStats().beacons).toHaveLength(2);

    world.dropFoodCluster(spot.x, spot.z, 4);
    world.applyTerrainSculpt(spot.x, spot.z, 10, -24, 0);
    world.stepMany(20, 1 / 30);

    const stats = world.getStats();
    expect(stats.beacons[0].remainingSec).toBeLessThan(30);
    expect(world.terrain.sampleHeight(spot.x, spot.z)).toBeLessThan(0);

    world.clearBeacons();
    expect(world.getStats().beacons).toHaveLength(0);
  });

  it("applies Evolution Lab parameters, fast-forward stepping, and exposes live 3D vision sensor rays", () => {
    const terrain = generateIsland(4040);
    const world = new EcosystemWorld(terrain, 4040);

    world.setEvolutionParams({
      mutationRate: 2.2,
      metabolismScale: 1.35,
      foodAbundance: 1.4,
    });
    const startTick = world.getStats().tick;
    world.fastForward(180);

    const stats = world.getStats();
    expect(stats.tick).toBe(startTick + 180);
    expect(stats.evolutionParams.mutationRate).toBeCloseTo(2.2, 4);
    expect(stats.evolutionParams.metabolismScale).toBeCloseTo(1.35, 4);
    expect(stats.evolutionParams.foodAbundance).toBeCloseTo(1.4, 4);

    const target = world.creatures[0];
    const inspected = world.inspectCreature(target.id);
    expect(inspected?.sensors.waterProbes).toHaveLength(3);
    for (const p of inspected!.sensors.waterProbes) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
    }
  });
});
