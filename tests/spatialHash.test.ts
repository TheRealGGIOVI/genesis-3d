import { describe, expect, it } from "vitest";
import { Mulberry32 } from "../src/sim/prng";
import { SpatialHashGrid } from "../src/sim/spatialHash";

interface PointEntity {
  id: number;
  x: number;
  z: number;
}

describe("SpatialHashGrid", () => {
  it("matches exact brute-force Euclidean radius queries across cell boundaries", () => {
    const rng = new Mulberry32(9911);
    const grid = new SpatialHashGrid<PointEntity>(8.0);
    const entities: PointEntity[] = [];

    for (let i = 0; i < 320; i++) {
      const entity: PointEntity = {
        id: i,
        x: (rng.next() - 0.5) * 140,
        z: (rng.next() - 0.5) * 140,
      };
      entities.push(entity);
      grid.insert(entity);
    }

    for (let q = 0; q < 60; q++) {
      const qx = (rng.next() - 0.5) * 130;
      const qz = (rng.next() - 0.5) * 130;
      const radius = 2.0 + rng.next() * 18.0;
      const rSq = radius * radius;

      const bruteIds = entities
        .filter((e) => (e.x - qx) ** 2 + (e.z - qz) ** 2 <= rSq)
        .map((e) => e.id)
        .sort((a, b) => a - b);

      const hashIds = grid
        .queryRadius(qx, qz, radius)
        .map((e) => e.id)
        .sort((a, b) => a - b);

      expect(hashIds).toEqual(bruteIds);
    }

    grid.clear();
    expect(grid.queryRadius(0, 0, 50)).toEqual([]);
  });
});
