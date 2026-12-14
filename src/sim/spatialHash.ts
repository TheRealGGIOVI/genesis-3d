/** Uniform O(1) spatial hash grid for fast ecosystem radius queries. */

export interface SpatialEntity {
  id: number;
  x: number;
  z: number;
}

export class SpatialHashGrid<T extends SpatialEntity> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, T[]>();

  constructor(cellSize = 8.0) {
    if (cellSize <= 0) {
      throw new Error("SpatialHashGrid cellSize must be strictly positive.");
    }
    this.cellSize = cellSize;
    this.invCellSize = 1.0 / cellSize;
  }

  private hashCoords(cx: number, cz: number): number {
    // Shift signed cell indices into non-negative 16-bit lanes to avoid string allocation.
    const ux = (cx + 32768) & 0xffff;
    const uz = (cz + 32768) & 0xffff;
    return ux * 65536 + uz;
  }

  clear(): void {
    this.cells.clear();
  }

  insert(entity: T): void {
    const cx = Math.floor(entity.x * this.invCellSize);
    const cz = Math.floor(entity.z * this.invCellSize);
    const key = this.hashCoords(cx, cz);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(entity);
  }

  queryRadius(x: number, z: number, radius: number): T[] {
    const minX = Math.floor((x - radius) * this.invCellSize);
    const maxX = Math.floor((x + radius) * this.invCellSize);
    const minZ = Math.floor((z - radius) * this.invCellSize);
    const maxZ = Math.floor((z + radius) * this.invCellSize);
    const rSq = radius * radius;
    const result: T[] = [];

    for (let cz = minZ; cz <= maxZ; cz++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const bucket = this.cells.get(this.hashCoords(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dz = item.z - z;
          if (dx * dx + dz * dz <= rSq) {
            result.push(item);
          }
        }
      }
    }
    return result;
  }
}
