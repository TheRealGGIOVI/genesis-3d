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
    expect(snapA.creatureCount).toBeGreaterThan(100);
    expect(snapA.foodCount).toBeGreaterThan(100);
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
      expect(snap.creatures[base + 10]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 10]).toBeLessThanOrEqual(1);
      expect(snap.creatures[base + 11]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 11]).toBeLessThanOrEqual(1);
      expect(snap.creatures[base + 12]).toBeGreaterThanOrEqual(0);
      expect(snap.creatures[base + 12]).toBeLessThanOrEqual(1);
    }
  });

  it("maintains ecological homeostasis, multi-species clades, and chronological population history", () => {
    const terrain = generateIsland(7777);
    const world = new EcosystemWorld(terrain, 7777);

    world.stepMany(300, 1 / 30);
    const stats = world.getStats();

    expect(stats.herbivores).toBeGreaterThanOrEqual(28);
    expect(stats.predators).toBeGreaterThanOrEqual(10);
    expect(stats.speciesCount).toBeGreaterThanOrEqual(2);
    expect(stats.history.length).toBeGreaterThanOrEqual(10);

    for (let i = 1; i < stats.history.length; i++) {
      expect(stats.history[i].tick).toBeGreaterThan(stats.history[i - 1].tick);
    }
  });
});
