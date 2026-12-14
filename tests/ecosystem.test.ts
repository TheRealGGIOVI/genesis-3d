import { describe, expect, it } from "vitest";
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
});
