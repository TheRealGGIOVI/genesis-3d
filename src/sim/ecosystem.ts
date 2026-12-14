/** Pure deterministic Web Worker-friendly NEAT artificial-life ecosystem engine. */

import {
  CREATURE_STRIDE,
  type CreatureRole,
  type EcosystemStats,
  FOOD_STRIDE,
  type PopulationSample,
} from "./ecosystemTypes";
import {
  cloneGenome,
  type CompiledNetwork,
  compileGenome,
  createMinimalGenome,
  crossover,
  evaluateCompiled,
  InnovationTracker,
  mutateAddConnection,
  mutateAddNode,
  mutateWeights,
  type NeatGenome,
  speciate,
  type Species,
} from "./neat";
import { Mulberry32 } from "./prng";
import { SpatialHashGrid } from "./spatialHash";
import type { TerrainData } from "./terrain";

const NEAT_INPUTS = 10;
const NEAT_OUTPUTS = 3;
const HISTORY_LIMIT = 90;

const HERBIVORE_HUES = [152, 174, 192, 134, 208, 162, 118, 184];
const PREDATOR_HUES = [12, 34, 352, 24, 44, 4];

export interface EcosystemConfig {
  initialHerbivores: number;
  maxHerbivores: number;
  minHerbivores: number;
  initialPredators: number;
  maxPredators: number;
  minPredators: number;
  initialFood: number;
  maxFood: number;
}

const DEFAULT_CONFIG: EcosystemConfig = {
  initialHerbivores: 140,
  maxHerbivores: 320,
  minHerbivores: 28,
  initialPredators: 32,
  maxPredators: 110,
  minPredators: 10,
  initialFood: 260,
  maxFood: 380,
};

export interface FoodNode {
  id: number;
  x: number;
  y: number;
  z: number;
  growth: number;
  energyValue: number;
}

export interface Creature {
  id: number;
  role: CreatureRole;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  energy: number;
  maxEnergy: number;
  age: number;
  generation: number;
  speciesId: number;
  genome: NeatGenome;
  brain: CompiledNetwork;
  offspringCount: number;
  gaitPhase: number;
  reproduceCooldown: number;
  attackCooldown: number;
  colorR: number;
  colorG: number;
  colorB: number;
  dead: boolean;
}

export interface LandPoint {
  x: number;
  y: number;
  z: number;
  fertility: number;
}

export interface EcosystemSnapshot {
  creatures: Float32Array;
  creatureCount: number;
  food: Float32Array;
  foodCount: number;
  stats: EcosystemStats;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (tRaw: number): number => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
}

export class EcosystemWorld {
  readonly terrain: TerrainData;
  readonly config: EcosystemConfig;
  readonly rng: Mulberry32;

  readonly creatures: Creature[] = [];
  readonly food: FoodNode[] = [];

  private readonly herbivoreTracker = new InnovationTracker();
  private readonly predatorTracker = new InnovationTracker();
  private herbivoreSpecies: Species[] = [];
  private predatorSpecies: Species[] = [];
  private readonly speciesColorMap = new Map<number, [number, number, number]>();

  private readonly creatureGrid = new SpatialHashGrid<Creature>(10);
  private readonly foodGrid = new SpatialHashGrid<FoodNode>(10);
  private readonly landPoints: LandPoint[] = [];

  private readonly eliteHerbivores: NeatGenome[] = [];
  private readonly elitePredators: NeatGenome[] = [];

  private readonly inputsBuf = new Array<number>(NEAT_INPUTS).fill(0);
  private readonly outputsBuf = new Float32Array(NEAT_OUTPUTS);

  private nextCreatureId = 1;
  private nextFoodId = 1;
  private tickCount = 0;
  private simTime = 0;
  private births = 0;
  private deaths = 0;
  private maxGeneration = 1;
  private readonly history: PopulationSample[] = [];

  constructor(terrain: TerrainData, seed = 2048, config: Partial<EcosystemConfig> = {}) {
    this.terrain = terrain;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.rng = new Mulberry32(seed + 9187);

    this.buildLandSpawnCache();
    this.seedInitialEcosystem();
    this.runSpeciation();
    this.recordHistorySample();
  }

  private buildLandSpawnCache(): void {
    const half = this.terrain.worldSize * 0.45;
    for (let i = 0; i < 2400; i++) {
      const x = this.rng.range(-half, half);
      const z = this.rng.range(-half, half);
      const y = this.terrain.sampleHeight(x, z);
      if (y <= this.terrain.seaLevel + 0.5 || y >= this.terrain.maxElevation * 0.56) continue;
      const slope = this.terrain.sampleSlope(x, z);
      if (slope >= 0.62) continue;
      const fert = this.sampleFertility(x, z);
      if (this.rng.next() < 0.28 + fert * 0.72) {
        this.landPoints.push({ x, y, z, fertility: fert });
      }
    }

    // Fallback sweep if strict slope filter yielded too few spots
    if (this.landPoints.length < 32) {
      for (let i = 0; i < 1600 && this.landPoints.length < 120; i++) {
        const x = this.rng.range(-half, half);
        const z = this.rng.range(-half, half);
        const y = this.terrain.sampleHeight(x, z);
        if (y > this.terrain.seaLevel + 0.45) {
          this.landPoints.push({ x, y, z, fertility: this.sampleFertility(x, z) });
        }
      }
    }
  }

  private sampleFertility(x: number, z: number): number {
    const { resolution, worldSize, fertility } = this.terrain;
    const half = worldSize * 0.5;
    const gx = Math.round(((x + half) / worldSize) * (resolution - 1));
    const gz = Math.round(((z + half) / worldSize) * (resolution - 1));
    const cx = clamp(gx, 0, resolution - 1);
    const cz = clamp(gz, 0, resolution - 1);
    return fertility[cz * resolution + cx];
  }

  getLandSpawnPoint(index?: number): LandPoint {
    if (this.landPoints.length === 0) {
      return { x: 0, y: this.terrain.sampleHeight(0, 0), z: 0, fertility: 0.5 };
    }
    const idx =
      index !== undefined
        ? ((index % this.landPoints.length) + this.landPoints.length) % this.landPoints.length
        : this.rng.int(0, this.landPoints.length - 1);
    return this.landPoints[idx];
  }

  private seedInitialEcosystem(): void {
    for (let i = 0; i < this.config.initialFood; i++) {
      const spot = this.getLandSpawnPoint();
      const jx = clamp(spot.x + this.rng.range(-1.6, 1.6), -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const jz = clamp(spot.z + this.rng.range(-1.6, 1.6), -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const jy = this.terrain.sampleHeight(jx, jz);
      if (jy > this.terrain.seaLevel + 0.4) {
        this.spawnFood(jx, jz, this.rng.range(0.55, 1.0));
      } else {
        this.spawnFood(spot.x, spot.z, this.rng.range(0.55, 1.0));
      }
    }

    for (let i = 0; i < this.config.initialHerbivores; i++) {
      const spot = this.getLandSpawnPoint();
      this.spawnCreature("herbivore", spot.x, spot.z, this.rng.range(72, 108));
    }

    for (let i = 0; i < this.config.initialPredators; i++) {
      const spot = this.getLandSpawnPoint();
      this.spawnCreature("predator", spot.x, spot.z, this.rng.range(85, 125));
    }
  }

  private getOrAssignSpeciesColor(speciesId: number, role: CreatureRole): [number, number, number] {
    const existing = this.speciesColorMap.get(speciesId);
    if (existing) return existing;

    const palette = role === "herbivore" ? HERBIVORE_HUES : PREDATOR_HUES;
    const baseHue = palette[Math.abs(speciesId) % palette.length];
    const hueJitter = ((speciesId * 37) % 15) - 7;
    const sat = role === "herbivore" ? 0.78 : 0.84;
    const light = role === "herbivore" ? 0.48 : 0.5;
    const rgb = hslToRgb(baseHue + hueJitter, sat, light);
    this.speciesColorMap.set(speciesId, rgb);
    return rgb;
  }

  spawnFood(x: number, z: number, growth = 0.2): FoodNode {
    const node: FoodNode = {
      id: this.nextFoodId++,
      x,
      y: this.terrain.sampleHeight(x, z),
      z,
      growth: clamp(growth, 0.1, 1.0),
      energyValue: 44,
    };
    this.food.push(node);
    return node;
  }

  spawnCreature(
    role: CreatureRole,
    x: number,
    z: number,
    energy = role === "herbivore" ? 84 : 100,
    genomeOverride?: NeatGenome,
    generation = 1,
  ): Creature {
    const id = this.nextCreatureId++;
    const tracker = role === "herbivore" ? this.herbivoreTracker : this.predatorTracker;
    const genome = genomeOverride
      ? cloneGenome(genomeOverride, id)
      : createMinimalGenome(NEAT_INPUTS, NEAT_OUTPUTS, tracker, this.rng, id);
    genome.fitness = 0;

    if (generation > this.maxGeneration) {
      this.maxGeneration = generation;
    }

    const maxEnergy = role === "herbivore" ? 150 : 190;
    const [r, g, b] = this.getOrAssignSpeciesColor(genome.speciesId || (role === "herbivore" ? 1 : 2), role);

    const creature: Creature = {
      id,
      role,
      x,
      y: this.terrain.sampleHeight(x, z),
      z,
      heading: this.rng.range(-Math.PI, Math.PI),
      speed: role === "herbivore" ? 2.4 : 3.0,
      energy,
      maxEnergy,
      age: 0,
      generation,
      speciesId: genome.speciesId || (role === "herbivore" ? 1 : 2),
      genome,
      brain: compileGenome(genome),
      offspringCount: 0,
      gaitPhase: this.rng.range(0, Math.PI * 2),
      reproduceCooldown: this.rng.range(0.8, 3.0),
      attackCooldown: 0,
      colorR: r,
      colorG: g,
      colorB: b,
      dead: false,
    };
    this.creatures.push(creature);
    return creature;
  }

  private mutateChildGenome(genome: NeatGenome, role: CreatureRole): void {
    const tracker = role === "herbivore" ? this.herbivoreTracker : this.predatorTracker;
    mutateWeights(genome, this.rng, 0.85, 0.28);
    if (this.rng.next() < 0.14) mutateAddConnection(genome, tracker, this.rng);
    if (this.rng.next() < 0.07) mutateAddNode(genome, tracker, this.rng);
  }

  stepMany(ticks: number, dt = 1 / 30): void {
    for (let i = 0; i < ticks; i++) {
      this.step(dt);
    }
  }

  step(dt = 1 / 30): void {
    this.tickCount++;
    this.simTime += dt;

    // 1. Rebuild spatial hashes for O(1) sensory queries
    this.creatureGrid.clear();
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (!c.dead) this.creatureGrid.insert(c);
    }

    this.foodGrid.clear();
    for (let i = 0; i < this.food.length; i++) {
      this.foodGrid.insert(this.food[i]);
    }

    // 2. Grow plants slowly up to full maturity
    for (let i = 0; i < this.food.length; i++) {
      const f = this.food[i];
      if (f.growth < 1.0) {
        f.growth = Math.min(1.0, f.growth + dt * 0.22);
      }
    }

    const newborns: Creature[] = [];
    const eatenFoodIds = new Set<number>();
    const halfBound = this.terrain.worldSize * 0.48;

    let currentHerbCount = 0;
    let currentPredCount = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      if (this.creatures[i].role === "herbivore") currentHerbCount++;
      else currentPredCount++;
    }

    // 3. Sensory evaluation, locomotion, foraging, hunting & reproduction
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead) continue;

      c.age += dt;
      c.reproduceCooldown = Math.max(0, c.reproduceCooldown - dt);
      c.attackCooldown = Math.max(0, c.attackCooldown - dt);

      const isHerb = c.role === "herbivore";
      const maxSpeed = isHerb ? 6.2 : 7.4;
      const maxTurn = isHerb ? 2.6 : 2.9;
      const senseRadius = isHerb ? 22.0 : 26.0;

      // Water / steep cliff avoidance probes (ahead, front-left, front-right)
      const sinH = Math.sin(c.heading);
      const cosH = Math.cos(c.heading);
      const hAhead = this.terrain.sampleHeight(c.x + sinH * 3.6, c.z + cosH * 3.6);
      const waterAhead = hAhead < this.terrain.seaLevel + 0.25 ? 1 : -1;

      const leftAngle = c.heading - 0.62;
      const hLeft = this.terrain.sampleHeight(c.x + Math.sin(leftAngle) * 3.3, c.z + Math.cos(leftAngle) * 3.3);
      const waterLeft = hLeft < this.terrain.seaLevel + 0.25 ? 1 : -1;

      const rightAngle = c.heading + 0.62;
      const hRight = this.terrain.sampleHeight(c.x + Math.sin(rightAngle) * 3.3, c.z + Math.cos(rightAngle) * 3.3);
      const waterRight = hRight < this.terrain.seaLevel + 0.25 ? 1 : -1;

      let targetDist = senseRadius;
      let targetAngleSin = 0;
      let targetAngleCos = 1;
      let threatAngleSin = 0;

      let closestTargetSq = senseRadius * senseRadius;
      let nearestFood: FoodNode | null = null;
      let nearestPrey: Creature | null = null;

      if (isHerb) {
        const nearbyFood = this.foodGrid.queryRadius(c.x, c.z, senseRadius);
        for (let j = 0; j < nearbyFood.length; j++) {
          const f = nearbyFood[j];
          if (eatenFoodIds.has(f.id) || f.growth < 0.35) continue;
          const dx = f.x - c.x;
          const dz = f.z - c.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < closestTargetSq) {
            closestTargetSq = dSq;
            nearestFood = f;
          }
        }
        if (nearestFood) {
          targetDist = Math.sqrt(closestTargetSq);
          const rel = normalizeAngle(Math.atan2(nearestFood.x - c.x, nearestFood.z - c.z) - c.heading);
          targetAngleSin = Math.sin(rel);
          targetAngleCos = Math.cos(rel);
        }

        // Sense nearest predator threat
        const nearbyCreatures = this.creatureGrid.queryRadius(c.x, c.z, 20.0);
        let closestPredSq = 20.0 * 20.0;
        let nearestPred: Creature | null = null;
        for (let j = 0; j < nearbyCreatures.length; j++) {
          const other = nearbyCreatures[j];
          if (other.role !== "predator" || other.dead) continue;
          const dx = other.x - c.x;
          const dz = other.z - c.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < closestPredSq) {
            closestPredSq = dSq;
            nearestPred = other;
          }
        }
        if (nearestPred) {
          const threatProx = 1 - clamp(Math.sqrt(closestPredSq) / 20.0, 0, 1);
          const rel = normalizeAngle(Math.atan2(nearestPred.x - c.x, nearestPred.z - c.z) - c.heading);
          threatAngleSin = Math.sin(rel) * threatProx;
        }
      } else {
        // Predator scans for nearest herbivore prey and nearby predator separation
        const nearbyCreatures = this.creatureGrid.queryRadius(c.x, c.z, senseRadius);
        let closestOtherPredSq = 10.0 * 10.0;
        let nearestPeerPred: Creature | null = null;

        for (let j = 0; j < nearbyCreatures.length; j++) {
          const other = nearbyCreatures[j];
          if (other.dead || other.id === c.id) continue;
          const dx = other.x - c.x;
          const dz = other.z - c.z;
          const dSq = dx * dx + dz * dz;
          if (other.role === "herbivore") {
            if (dSq < closestTargetSq) {
              closestTargetSq = dSq;
              nearestPrey = other;
            }
          } else if (dSq < closestOtherPredSq) {
            closestOtherPredSq = dSq;
            nearestPeerPred = other;
          }
        }
        if (nearestPrey) {
          targetDist = Math.sqrt(closestTargetSq);
          const rel = normalizeAngle(Math.atan2(nearestPrey.x - c.x, nearestPrey.z - c.z) - c.heading);
          targetAngleSin = Math.sin(rel);
          targetAngleCos = Math.cos(rel);
        }
        if (nearestPeerPred) {
          const sepProx = 1 - clamp(Math.sqrt(closestOtherPredSq) / 10.0, 0, 1);
          const rel = normalizeAngle(Math.atan2(nearestPeerPred.x - c.x, nearestPeerPred.z - c.z) - c.heading);
          threatAngleSin = Math.sin(rel) * sepProx;
        }
      }

      this.inputsBuf[0] = clamp(c.energy / c.maxEnergy, 0, 1);
      this.inputsBuf[1] = clamp(c.speed / maxSpeed, 0, 1);
      this.inputsBuf[2] = clamp(c.y / 14.0, 0, 1);
      this.inputsBuf[3] = waterAhead;
      this.inputsBuf[4] = waterLeft;
      this.inputsBuf[5] = waterRight;
      this.inputsBuf[6] = 1 - clamp(targetDist / senseRadius, 0, 1);
      this.inputsBuf[7] = targetAngleSin;
      this.inputsBuf[8] = targetAngleCos;
      this.inputsBuf[9] = threatAngleSin;

      evaluateCompiled(c.brain, this.inputsBuf, this.outputsBuf);
      const turnOut = this.outputsBuf[0];
      const throttleOut = this.outputsBuf[1];
      const reproOut = this.outputsBuf[2];

      c.heading = normalizeAngle(c.heading + turnOut * maxTurn * dt);

      const slope = this.terrain.sampleSlope(c.x, c.z);
      const slopeFactor = clamp(1.0 - slope * 0.35, 0.52, 1.0);
      const targetSpeed = maxSpeed * (0.28 + 0.72 * ((throttleOut + 1) * 0.5)) * slopeFactor;
      c.speed += (targetSpeed - c.speed) * Math.min(1, dt * 8.0);

      let nextX = clamp(c.x + Math.sin(c.heading) * c.speed * dt, -halfBound, halfBound);
      let nextZ = clamp(c.z + Math.cos(c.heading) * c.speed * dt, -halfBound, halfBound);
      let nextY = this.terrain.sampleHeight(nextX, nextZ);

      // Gentle shoreline guardrail so creatures stay visible on land/shallows and learn coastal steering
      if (nextY < this.terrain.seaLevel - 0.35) {
        const eps = 1.2;
        const gx = this.terrain.sampleHeight(nextX + eps, nextZ) - this.terrain.sampleHeight(nextX - eps, nextZ);
        const gz = this.terrain.sampleHeight(nextX, nextZ + eps) - this.terrain.sampleHeight(nextX, nextZ - eps);
        const gradLen = Math.hypot(gx, gz);
        if (gradLen > 1e-4) {
          nextX = c.x + (gx / gradLen) * 0.45;
          nextZ = c.z + (gz / gradLen) * 0.45;
          c.heading = Math.atan2(gx, gz);
        } else {
          nextX = c.x;
          nextZ = c.z;
          c.heading = normalizeAngle(c.heading + Math.PI * 0.75);
        }
        nextY = this.terrain.sampleHeight(nextX, nextZ);
        c.energy -= 6.5 * dt;
      } else if (nextY < this.terrain.seaLevel + 0.15) {
        c.speed *= 0.78;
        c.energy -= 2.2 * dt;
      }

      c.x = nextX;
      c.y = nextY;
      c.z = nextZ;
      c.gaitPhase = (c.gaitPhase + dt * (2.4 + c.speed * 1.15)) % (Math.PI * 2);

      // Foraging or Hunting resolution
      if (isHerb && nearestFood && closestTargetSq <= 1.65 * 1.65) {
        eatenFoodIds.add(nearestFood.id);
        const gained = 26 + 22 * nearestFood.growth;
        c.energy = Math.min(c.maxEnergy, c.energy + gained);
        c.genome.fitness += 12;
      } else if (!isHerb && nearestPrey && !nearestPrey.dead && closestTargetSq <= 1.75 * 1.75 && c.attackCooldown <= 0) {
        nearestPrey.dead = true;
        this.deaths++;
        this.recordElite(nearestPrey);
        c.energy = Math.min(c.maxEnergy, c.energy + 60);
        c.genome.fitness += 26;
        c.attackCooldown = 0.8;
      }

      // Metabolic expenditure + survival fitness
      const baseMetabolism = isHerb ? 2.25 : 2.95;
      const moveMetabolism = (isHerb ? 0.045 : 0.055) * c.speed * c.speed;
      c.energy -= (baseMetabolism + moveMetabolism) * dt;
      c.genome.fitness += dt * 0.65;

      if (c.energy <= 0) {
        c.dead = true;
        this.deaths++;
        this.recordElite(c);
        continue;
      }

      // NEAT Sexual / Asexual Reproduction
      const roleLimit = isHerb ? this.config.maxHerbivores : this.config.maxPredators;
      const currentRolePop = isHerb ? currentHerbCount : currentPredCount;
      const reproThreshold = isHerb ? 94 : 122;
      const overflowThreshold = isHerb ? 124 : 155;
      const wantsReproduce = (reproOut > 0.1 && c.energy >= reproThreshold) || c.energy >= overflowThreshold;

      if (
        wantsReproduce &&
        c.reproduceCooldown <= 0 &&
        currentRolePop + (isHerb ? newborns.filter((n) => n.role === "herbivore").length : newborns.filter((n) => n.role === "predator").length) <
          roleLimit
      ) {
        let mate: Creature | null = null;
        const candidates = this.creatureGrid.queryRadius(c.x, c.z, 10.5);
        for (let j = 0; j < candidates.length; j++) {
          const cand = candidates[j];
          if (cand.id !== c.id && !cand.dead && cand.role === c.role) {
            if (!mate || cand.genome.fitness > mate.genome.fitness) {
              mate = cand;
            }
          }
        }

        const childGenome = mate
          ? crossover(c.genome, mate.genome, this.rng, 0)
          : cloneGenome(c.genome, 0);
        this.mutateChildGenome(childGenome, c.role);

        const spawnAngle = this.rng.range(0, Math.PI * 2);
        const childX = clamp(c.x + Math.sin(spawnAngle) * 1.1, -halfBound, halfBound);
        const childZ = clamp(c.z + Math.cos(spawnAngle) * 1.1, -halfBound, halfBound);
        const childY = this.terrain.sampleHeight(childX, childZ);
        const finalX = childY > this.terrain.seaLevel + 0.15 ? childX : c.x;
        const finalZ = childY > this.terrain.seaLevel + 0.15 ? childZ : c.z;

        const childEnergy = c.energy * 0.44;
        c.energy *= 0.52;
        c.reproduceCooldown = isHerb ? 4.2 : 5.2;
        c.offspringCount++;
        c.genome.fitness += 8;

        const child = this.spawnCreatureFromStep(
          c.role,
          finalX,
          finalZ,
          childEnergy,
          childGenome,
          c.generation + 1,
        );
        newborns.push(child);
        this.births++;
      }
    }

    // Remove eaten food
    if (eatenFoodIds.size > 0) {
      let writeIdx = 0;
      for (let i = 0; i < this.food.length; i++) {
        if (!eatenFoodIds.has(this.food[i].id)) {
          this.food[writeIdx++] = this.food[i];
        }
      }
      this.food.length = writeIdx;
    }

    // Remove dead creatures
    let writeCreature = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      if (!this.creatures[i].dead) {
        this.creatures[writeCreature++] = this.creatures[i];
      }
    }
    this.creatures.length = writeCreature;

    // Append newborns
    for (let i = 0; i < newborns.length; i++) {
      this.creatures.push(newborns[i]);
    }

    // Regrow nutrient blooms proportional to habitat carrying capacity
    const foodDeficit = this.config.maxFood - this.food.length;
    if (foodDeficit > 0) {
      const spawnsThisTick = Math.min(foodDeficit, Math.max(1, Math.ceil(foodDeficit * 0.045)));
      for (let i = 0; i < spawnsThisTick; i++) {
        const spot = this.getLandSpawnPoint();
        this.spawnFood(spot.x, spot.z, 0.25);
      }
    }

    // Ecological homeostasis safeguard (preserves best evolved topologies instead of wiping brains)
    this.enforcePopulationFloor("herbivore", this.config.minHerbivores);
    this.enforcePopulationFloor("predator", this.config.minPredators);

    if (this.tickCount % 30 === 0) {
      this.runSpeciation();
    }
    if (this.tickCount % 15 === 0) {
      this.recordHistorySample();
    }
  }

  private spawnCreatureFromStep(
    role: CreatureRole,
    x: number,
    z: number,
    energy: number,
    genome: NeatGenome,
    generation: number,
  ): Creature {
    const id = this.nextCreatureId++;
    genome.id = id;
    genome.fitness = 0;
    if (generation > this.maxGeneration) {
      this.maxGeneration = generation;
    }
    const maxEnergy = role === "herbivore" ? 150 : 190;
    const [r, g, b] = this.getOrAssignSpeciesColor(genome.speciesId || (role === "herbivore" ? 1 : 2), role);

    return {
      id,
      role,
      x,
      y: this.terrain.sampleHeight(x, z),
      z,
      heading: this.rng.range(-Math.PI, Math.PI),
      speed: role === "herbivore" ? 2.4 : 3.0,
      energy,
      maxEnergy,
      age: 0,
      generation,
      speciesId: genome.speciesId || (role === "herbivore" ? 1 : 2),
      genome,
      brain: compileGenome(genome),
      offspringCount: 0,
      gaitPhase: this.rng.range(0, Math.PI * 2),
      reproduceCooldown: this.rng.range(1.6, 3.8),
      attackCooldown: 0,
      colorR: r,
      colorG: g,
      colorB: b,
      dead: false,
    };
  }

  private recordElite(c: Creature): void {
    const pool = c.role === "herbivore" ? this.eliteHerbivores : this.elitePredators;
    pool.push(cloneGenome(c.genome));
    if (pool.length > 24) {
      pool.sort((a, b) => b.fitness - a.fitness);
      pool.length = 12;
    }
  }

  private enforcePopulationFloor(role: CreatureRole, minCount: number): void {
    if (minCount <= 0) return;
    let count = 0;
    const livingPool: Creature[] = [];
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (!c.dead && c.role === role) {
        count++;
        livingPool.push(c);
      }
    }
    if (count >= minCount) return;

    const elitePool = role === "herbivore" ? this.eliteHerbivores : this.elitePredators;
    const needed = minCount - count;
    for (let i = 0; i < needed; i++) {
      const spot = this.getLandSpawnPoint();
      let seedGenome: NeatGenome | undefined;
      if (livingPool.length > 0) {
        seedGenome = cloneGenome(livingPool[this.rng.int(0, livingPool.length - 1)].genome);
      } else if (elitePool.length > 0) {
        seedGenome = cloneGenome(elitePool[this.rng.int(0, elitePool.length - 1)]);
      }
      if (seedGenome) {
        this.mutateChildGenome(seedGenome, role);
      }
      this.spawnCreature(
        role,
        spot.x,
        spot.z,
        role === "herbivore" ? 88 : 112,
        seedGenome,
        Math.max(1, this.maxGeneration),
      );
      this.births++;
    }
  }

  private runSpeciation(): void {
    const herbGenomes: NeatGenome[] = [];
    const predGenomes: NeatGenome[] = [];
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead) continue;
      if (c.role === "herbivore") herbGenomes.push(c.genome);
      else predGenomes.push(c.genome);
    }

    if (herbGenomes.length > 0) {
      this.herbivoreSpecies = speciate(herbGenomes, this.herbivoreSpecies, this.herbivoreTracker, 2.2);
    } else {
      this.herbivoreSpecies = [];
    }

    if (predGenomes.length > 0) {
      // Offset predator species IDs by +10000 so color palettes remain completely disjoint
      const shiftedPrev = this.predatorSpecies.map((sp) => ({ ...sp, id: sp.id >= 10000 ? sp.id : sp.id + 10000 }));
      this.predatorSpecies = speciate(predGenomes, shiftedPrev, this.predatorTracker, 2.2);
      for (const sp of this.predatorSpecies) {
        if (sp.id < 10000) {
          sp.id += 10000;
          for (const m of sp.members) m.speciesId = sp.id;
        }
      }
    } else {
      this.predatorSpecies = [];
    }

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead) continue;
      c.speciesId = c.genome.speciesId;
      const [r, g, b] = this.getOrAssignSpeciesColor(c.speciesId, c.role);
      c.colorR = r;
      c.colorG = g;
      c.colorB = b;
    }
  }

  private computeCensus(): {
    herbivores: number;
    predators: number;
    avgHiddenNodes: number;
  } {
    let herbivores = 0;
    let predators = 0;
    let totalHidden = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.role === "herbivore") herbivores++;
      else predators++;
      let h = 0;
      for (let j = 0; j < c.genome.nodes.length; j++) {
        if (c.genome.nodes[j].type === "hidden") h++;
      }
      totalHidden += h;
    }
    const total = herbivores + predators;
    return {
      herbivores,
      predators,
      avgHiddenNodes: total > 0 ? totalHidden / total : 0,
    };
  }

  private recordHistorySample(): void {
    const { herbivores, predators, avgHiddenNodes } = this.computeCensus();
    const speciesCount = this.herbivoreSpecies.length + this.predatorSpecies.length;
    this.history.push({
      tick: this.tickCount,
      herbivores,
      predators,
      food: this.food.length,
      speciesCount,
      maxGeneration: this.maxGeneration,
      avgHiddenNodes,
    });
    if (this.history.length > HISTORY_LIMIT) {
      this.history.shift();
    }
  }

  getStats(): EcosystemStats {
    const { herbivores, predators, avgHiddenNodes } = this.computeCensus();
    const herbSp = this.herbivoreSpecies.length;
    const predSp = this.predatorSpecies.length;
    return {
      tick: this.tickCount,
      simTime: this.simTime,
      herbivores,
      predators,
      totalCreatures: herbivores + predators,
      foodCount: this.food.length,
      speciesCount: herbSp + predSp,
      herbivoreSpecies: herbSp,
      predatorSpecies: predSp,
      maxGeneration: this.maxGeneration,
      avgHiddenNodes,
      births: this.births,
      deaths: this.deaths,
      history: this.history.slice(),
    };
  }

  exportSnapshot(): EcosystemSnapshot {
    const creatureCount = this.creatures.length;
    const creaturesBuf = new Float32Array(creatureCount * CREATURE_STRIDE);

    for (let i = 0; i < creatureCount; i++) {
      const c = this.creatures[i];
      const base = i * CREATURE_STRIDE;
      creaturesBuf[base] = c.id;
      creaturesBuf[base + 1] = c.role === "herbivore" ? 0 : 1;
      creaturesBuf[base + 2] = c.x;
      creaturesBuf[base + 3] = c.y;
      creaturesBuf[base + 4] = c.z;
      creaturesBuf[base + 5] = c.heading;
      creaturesBuf[base + 6] = c.speed;
      creaturesBuf[base + 7] = clamp(c.energy / c.maxEnergy, 0, 1);
      creaturesBuf[base + 8] = clamp(0.95 + 0.4 * (c.energy / c.maxEnergy), 0.92, 1.38);
      creaturesBuf[base + 9] = c.gaitPhase;
      creaturesBuf[base + 10] = c.colorR;
      creaturesBuf[base + 11] = c.colorG;
      creaturesBuf[base + 12] = c.colorB;
    }

    const foodCount = this.food.length;
    const foodBuf = new Float32Array(foodCount * FOOD_STRIDE);
    for (let i = 0; i < foodCount; i++) {
      const f = this.food[i];
      const base = i * FOOD_STRIDE;
      foodBuf[base] = f.id;
      foodBuf[base + 1] = f.x;
      foodBuf[base + 2] = f.y;
      foodBuf[base + 3] = f.z;
      foodBuf[base + 4] = f.growth;
    }

    return {
      creatures: creaturesBuf,
      creatureCount,
      food: foodBuf,
      foodCount,
      stats: this.getStats(),
    };
  }
}
