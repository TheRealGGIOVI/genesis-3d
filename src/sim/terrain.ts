/** Procedural island terrain generator with biomes, fertility field, and grounded flora spawns. */

import { Mulberry32, SeededNoise2D } from "./prng";

export enum Biome {
  Ocean = 0,
  Beach = 1,
  Meadow = 2,
  Highland = 3,
  Rock = 4,
  Snow = 5,
}

export type FloraKind = "conifer" | "boulder";

export interface FloraSpawn {
  kind: FloraKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tintShift: number;
}

export interface TerrainConfig {
  resolution?: number;
  worldSize?: number;
  seaLevel?: number;
  maxElevation?: number;
}

export interface TerrainData {
  seed: number;
  resolution: number;
  worldSize: number;
  seaLevel: number;
  maxElevation: number;
  heights: Float32Array;
  biomes: Uint8Array;
  fertility: Float32Array;
  floraSpawns: FloraSpawn[];
  sampleHeight: (x: number, z: number) => number;
  sampleSlope: (x: number, z: number) => number;
  classifyBiome: (height: number, slope: number) => Biome;
}

export function generateIsland(seed: number, config: TerrainConfig = {}): TerrainData {
  const resolution = config.resolution ?? 160;
  const worldSize = config.worldSize ?? 140;
  const seaLevel = config.seaLevel ?? 0;
  const maxElevation = config.maxElevation ?? 20.5;

  const baseNoise = new SeededNoise2D(seed);
  const warpNoise = new SeededNoise2D(seed + 1013);
  const ridgeNoise = new SeededNoise2D(seed + 4099);
  const floraRng = new Mulberry32(seed + 7919);

  const heights = new Float32Array(resolution * resolution);
  const biomes = new Uint8Array(resolution * resolution);
  const fertility = new Float32Array(resolution * resolution);

  const half = worldSize * 0.5;
  const step = worldSize / (resolution - 1);

  // Organic multi-lobe coastal outline phase offsets derived from seed
  const phaseA = floraRng.range(0, Math.PI * 2);
  const phaseB = floraRng.range(0, Math.PI * 2);
  const lagoonAngle = floraRng.range(0, Math.PI * 2);

  for (let gz = 0; gz < resolution; gz++) {
    const wz = -half + gz * step;
    const nz = wz / half;

    for (let gx = 0; gx < resolution; gx++) {
      const wx = -half + gx * step;
      const nx = wx / half;
      const idx = gz * resolution + gx;

      // Domain-warped polar coordinates for sculpted coves and peninsulas
      const wxOff = warpNoise.fbm(nx * 2.1, nz * 2.1, 3) * 0.19;
      const wzOff = warpNoise.fbm(nx * 2.1 + 7.3, nz * 2.1 - 4.1, 3) * 0.19;
      const px = nx + wxOff;
      const pz = nz + wzOff;

      const angle = Math.atan2(pz, px);
      const lobeMod =
        0.84 +
        0.11 * Math.cos(3 * angle + phaseA) +
        0.06 * Math.sin(5 * angle + phaseB) -
        0.09 * Math.max(0, Math.cos(angle - lagoonAngle));

      const radial = Math.hypot(px, pz) / lobeMod;
      const edgeFade = Math.max(0, 1.0 - Math.pow(radial, 2.25));

      // Combine gentle rolling meadows with an asymmetric alpine spine
      const hills = baseNoise.fbm(nx * 2.6 + 11.4, nz * 2.6 + 3.7, 5) * 0.5 + 0.5;
      const spine = ridgeNoise.ridged(nx * 1.9 - 5.2, nz * 1.9 + 8.1, 4);
      const terraceBlend = 0.52 * hills + 0.48 * Math.pow(spine, 1.35);

      // Push outer rim smoothly underwater so edge perimeter is always submerged
      const rawElev = edgeFade * (4.2 + maxElevation * Math.pow(terraceBlend, 1.28)) - 4.4;
      const perimeterMargin = Math.max(Math.abs(nx), Math.abs(nz));
      const rimClamp =
        perimeterMargin > 0.86 ? ((perimeterMargin - 0.86) / 0.14) * 3.8 : 0.0;

      const h = rawElev - rimClamp;
      heights[idx] = h;
      fertility[idx] =
        h > seaLevel + 0.5 && h < maxElevation * 0.62
          ? Math.max(0, Math.min(1, 0.55 + 0.45 * baseNoise.fbm(nx * 4.5, nz * 4.5, 3)))
          : 0;
    }
  }

  const sampleHeight = (x: number, z: number): number => {
    const gx = ((x + half) / worldSize) * (resolution - 1);
    const gz = ((z + half) / worldSize) * (resolution - 1);
    const cx = Math.max(0, Math.min(resolution - 1.0001, gx));
    const cz = Math.max(0, Math.min(resolution - 1.0001, gz));
    const x0 = Math.floor(cx);
    const z0 = Math.floor(cz);
    const x1 = Math.min(resolution - 1, x0 + 1);
    const z1 = Math.min(resolution - 1, z0 + 1);
    const tx = cx - x0;
    const tz = cz - z0;

    const h00 = heights[z0 * resolution + x0];
    const h10 = heights[z0 * resolution + x1];
    const h01 = heights[z1 * resolution + x0];
    const h11 = heights[z1 * resolution + x1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  };

  const sampleSlope = (x: number, z: number): number => {
    const eps = step;
    const hx = (sampleHeight(x + eps, z) - sampleHeight(x - eps, z)) / (2 * eps);
    const hz = (sampleHeight(x, z + eps) - sampleHeight(x, z - eps)) / (2 * eps);
    return Math.hypot(hx, hz);
  };

  const classifyBiome = (h: number, slope: number): Biome => {
    if (h < seaLevel + 0.08) return Biome.Ocean;
    if (h < seaLevel + 1.15 && slope < 0.72) return Biome.Beach;
    if (h > maxElevation * 0.58 && slope < 0.78) return Biome.Snow;
    if (slope > 0.72 || h > maxElevation * 0.52) return Biome.Rock;
    if (h > maxElevation * 0.27) return Biome.Highland;
    return Biome.Meadow;
  };

  for (let gz = 0; gz < resolution; gz++) {
    const wz = -half + gz * step;
    for (let gx = 0; gx < resolution; gx++) {
      const wx = -half + gx * step;
      const idx = gz * resolution + gx;
      const hL = heights[gz * resolution + Math.max(0, gx - 1)];
      const hR = heights[gz * resolution + Math.min(resolution - 1, gx + 1)];
      const hD = heights[Math.max(0, gz - 1) * resolution + gx];
      const hU = heights[Math.min(resolution - 1, gz + 1) * resolution + gx];
      const slope = Math.hypot((hR - hL) / (2 * step), (hU - hD) / (2 * step));
      biomes[idx] = classifyBiome(heights[idx], slope);
      void wx;
      void wz;
    }
  }

  // Deterministic grounded flora & coastal boulder scattering
  const floraSpawns: FloraSpawn[] = [];
  const candidates = 1900;
  for (let i = 0; i < candidates; i++) {
    const x = floraRng.range(-half * 0.85, half * 0.85);
    const z = floraRng.range(-half * 0.85, half * 0.85);
    const y = sampleHeight(x, z);
    if (y <= seaLevel + 0.45) continue;

    const slope = sampleSlope(x, z);
    const biome = classifyBiome(y, slope);

    if ((biome === Biome.Meadow || biome === Biome.Highland) && slope < 0.55) {
      const cluster = baseNoise.noise(x * 0.08, z * 0.08);
      if (cluster > -0.18 && floraRng.next() < 0.62) {
        floraSpawns.push({
          kind: "conifer",
          x,
          y,
          z,
          scale: floraRng.range(0.75, 1.55) * (biome === Biome.Highland ? 0.86 : 1.05),
          rotationY: floraRng.range(0, Math.PI * 2),
          tintShift: floraRng.range(-0.08, 0.08),
        });
      }
    } else if ((biome === Biome.Beach || biome === Biome.Rock) && slope < 0.92 && floraRng.next() < 0.28) {
      floraSpawns.push({
        kind: "boulder",
        x,
        y,
        z,
        scale: floraRng.range(0.5, 1.3),
        rotationY: floraRng.range(0, Math.PI * 2),
        tintShift: floraRng.range(-0.06, 0.06),
      });
    }
  }

  return {
    seed,
    resolution,
    worldSize,
    seaLevel,
    maxElevation,
    heights,
    biomes,
    fertility,
    floraSpawns,
    sampleHeight,
    sampleSlope,
    classifyBiome,
  };
}

/** Sculpt terrain elevation and oasis fertility in place while preserving submerged ocean rim. */
export function sculptTerrain(
  terrain: TerrainData,
  worldX: number,
  worldZ: number,
  radius: number,
  deltaHeight: number,
  fertilityDelta = 0,
): boolean {
  const { resolution, worldSize, seaLevel, maxElevation, heights, biomes, fertility } = terrain;
  if (radius <= 0) return false;

  const half = worldSize * 0.5;
  const step = worldSize / (resolution - 1);
  const minGx = Math.max(0, Math.floor((worldX - radius + half) / step));
  const maxGx = Math.min(resolution - 1, Math.ceil((worldX + radius + half) / step));
  const minGz = Math.max(0, Math.floor((worldZ - radius + half) / step));
  const maxGz = Math.min(resolution - 1, Math.ceil((worldZ + radius + half) / step));

  let changed = false;
  const maxHeight = maxElevation + 2.5;
  const minHeight = -5.5;

  for (let gz = minGz; gz <= maxGz; gz++) {
    const wz = -half + gz * step;
    const nz = Math.abs(wz / half);
    for (let gx = minGx; gx <= maxGx; gx++) {
      const wx = -half + gx * step;
      const nx = Math.abs(wx / half);
      // Keep outer ocean perimeter strictly submerged and untouched
      if (nx > 0.88 || nz > 0.88) continue;

      const dist = Math.hypot(wx - worldX, wz - worldZ);
      if (dist >= radius) continue;

      const u = dist / radius;
      const falloff = (1 - u * u) * (1 - u * u);
      const idx = gz * resolution + gx;
      const prevH = heights[idx];
      const nextH = Math.max(minHeight, Math.min(maxHeight, prevH + deltaHeight * falloff));

      if (Math.abs(nextH - prevH) > 1e-4) {
        heights[idx] = nextH;
        changed = true;
      }

      if (nextH <= seaLevel + 0.35) {
        if (fertility[idx] !== 0) {
          fertility[idx] = 0;
          changed = true;
        }
      } else {
        const seedFert = prevH <= seaLevel + 0.35 && nextH > seaLevel + 0.35 ? 0.35 : fertility[idx];
        const nextF = Math.max(0, Math.min(1, seedFert + fertilityDelta * falloff));
        if (Math.abs(nextF - fertility[idx]) > 1e-4) {
          fertility[idx] = nextF;
          changed = true;
        }
      }
    }
  }

  if (!changed) return false;

  // Refresh affected biome classifications including 1-cell border for accurate slopes
  const bMinX = Math.max(0, minGx - 1);
  const bMaxX = Math.min(resolution - 1, maxGx + 1);
  const bMinZ = Math.max(0, minGz - 1);
  const bMaxZ = Math.min(resolution - 1, maxGz + 1);

  for (let gz = bMinZ; gz <= bMaxZ; gz++) {
    for (let gx = bMinX; gx <= bMaxX; gx++) {
      const idx = gz * resolution + gx;
      const hL = heights[gz * resolution + Math.max(0, gx - 1)];
      const hR = heights[gz * resolution + Math.min(resolution - 1, gx + 1)];
      const hD = heights[Math.max(0, gz - 1) * resolution + gx];
      const hU = heights[Math.min(resolution - 1, gz + 1) * resolution + gx];
      const slope = Math.hypot((hR - hL) / (2 * step), (hU - hD) / (2 * step));
      biomes[idx] = terrain.classifyBiome(heights[idx], slope);
    }
  }

  return true;
}
