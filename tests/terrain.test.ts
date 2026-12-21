import { describe, expect, it } from "vitest";
import { Biome, generateIsland, sculptTerrain } from "../src/sim/terrain";

describe("Procedural 3D Island Terrain", () => {
  it("generates deterministic heightfields for identical seeds and distinct islands for different seeds", () => {
    const a = generateIsland(2048);
    const b = generateIsland(2048);
    const c = generateIsland(777);

    expect(a.heights).toEqual(b.heights);
    expect(a.biomes).toEqual(b.biomes);
    expect(a.floraSpawns).toEqual(b.floraSpawns);
    expect(a.heights).not.toEqual(c.heights);
  });

  it("keeps outer perimeter submerged below seaLevel = 0 for a bounded island silhouette", () => {
    const island = generateIsland(2048);
    const { resolution, heights, seaLevel } = island;

    for (let x = 0; x < resolution; x++) {
      expect(heights[x]).toBeLessThan(seaLevel - 0.5);
      expect(heights[(resolution - 1) * resolution + x]).toBeLessThan(seaLevel - 0.5);
    }
    for (let z = 0; z < resolution; z++) {
      expect(heights[z * resolution]).toBeLessThan(seaLevel - 0.5);
      expect(heights[z * resolution + (resolution - 1)]).toBeLessThan(seaLevel - 0.5);
    }
  });

  it("samples heights bilinearly matching grid vertices and produces multiple distinct biomes", () => {
    const island = generateIsland(2048);
    const half = island.worldSize / 2;
    const step = island.worldSize / (island.resolution - 1);

    // Check several interior grid vertices match sampleHeight exactly
    for (const [gx, gz] of [
      [40, 40],
      [80, 80],
      [95, 62],
      [112, 105],
    ]) {
      const wx = -half + gx * step;
      const wz = -half + gz * step;
      const expected = island.heights[gz * island.resolution + gx];
      expect(island.sampleHeight(wx, wz)).toBeCloseTo(expected, 4);
    }

    const present = new Set<number>(island.biomes);
    expect(present.has(Biome.Ocean)).toBe(true);
    expect(present.has(Biome.Beach)).toBe(true);
    expect(present.has(Biome.Meadow)).toBe(true);
    expect(present.has(Biome.Highland) || present.has(Biome.Rock)).toBe(true);
  });

  it("places grounded flora spawns strictly above shoreline with finite transforms", () => {
    const island = generateIsland(2048);
    expect(island.floraSpawns.length).toBeGreaterThan(250);

    for (const spawn of island.floraSpawns) {
      expect(Number.isFinite(spawn.x)).toBe(true);
      expect(Number.isFinite(spawn.y)).toBe(true);
      expect(Number.isFinite(spawn.z)).toBe(true);
      expect(spawn.y).toBeGreaterThan(island.seaLevel + 0.35);
      expect(spawn.scale).toBeGreaterThan(0.4);
      expect(spawn.y).toBeCloseTo(island.sampleHeight(spawn.x, spawn.z), 3);
    }
  });

  it("sculpts mountains, digs channels, paints oasis fertility, and preserves outer ocean rim", () => {
    const island = generateIsland(2048);
    const { resolution, heights, fertility, biomes, seaLevel } = island;

    // Raise central point
    const beforeCenter = island.sampleHeight(0, 0);
    const changedRaise = sculptTerrain(island, 0, 0, 10, 4.5, 0);
    expect(changedRaise).toBe(true);
    expect(island.sampleHeight(0, 0)).toBeGreaterThan(beforeCenter + 3.5);

    // Lower a deep channel below seaLevel at (0, 0)
    sculptTerrain(island, 0, 0, 10, -25, 0);
    expect(island.sampleHeight(0, 0)).toBeLessThan(seaLevel - 0.5);
    const midIdx = Math.floor(resolution / 2) * resolution + Math.floor(resolution / 2);
    expect(biomes[midIdx]).toBe(Biome.Ocean);
    expect(fertility[midIdx]).toBe(0);

    // Raise back up and paint fertility oasis
    sculptTerrain(island, 0, 0, 10, 10, 0.8);
    expect(island.sampleHeight(0, 0)).toBeGreaterThan(seaLevel + 1.0);
    expect(fertility[midIdx]).toBeGreaterThan(0.5);

    // Outer perimeter must remain submerged & unmodified even if brush touches the edge
    const edgeBefore = heights[0];
    sculptTerrain(island, -70, -70, 20, 15, 1.0);
    expect(heights[0]).toBe(edgeBefore);
  });
});
