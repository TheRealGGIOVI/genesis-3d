/** Pure deterministic Web Worker-friendly NEAT artificial-life ecosystem engine. */

import {
  type BrainConnectionSnapshot,
  type BrainNodeSnapshot,
  type CatastropheType,
  type ClimateCrater,
  type ClimateState,
  CREATURE_STRIDE,
  type CreatureMorph,
  type CreatureRole,
  type EcosystemStats,
  type EvolutionParams,
  FOOD_STRIDE,
  type InspectedCreatureSnapshot,
  type InspectedSensorData,
  MORPH_NAMES,
  type PopulationSample,
  type SpeciesLineageNode,
  type WorldBeacon,
} from "./ecosystemTypes";
import {
  cloneGenome,
  type CompiledNetwork,
  compileGenome,
  createMinimalGenome,
  crossover,
  evaluateCompiled,
  evaluateNetwork,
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
import { sculptTerrain, type TerrainData } from "./terrain";

const NEAT_INPUTS = 10;
const NEAT_OUTPUTS = 3;
const HISTORY_LIMIT = 90;
const LINEAGE_LIMIT = 24;
const DECEASED_CACHE_LIMIT = 40;

const HERBIVORE_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [138, 0.36, 0.44], // moss olive
  [162, 0.38, 0.42], // weathered jade
  [88, 0.34, 0.45], // sage fern
  [182, 0.36, 0.43], // coastal slate-teal
  [44, 0.36, 0.48], // sandstone ochre
  [118, 0.34, 0.4], // forest pine-olive
];

const PREDATOR_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [14, 0.56, 0.4], // terracotta russet
  [28, 0.52, 0.42], // burnt sienna
  [354, 0.5, 0.38], // deep crimson-umber
  [38, 0.48, 0.4], // bronze ochre
  [6, 0.54, 0.36], // volcanic rust
];

const MORPH_BASE_SCALE: Record<CreatureMorph, number> = {
  0: 1.18, // Sauropod
  1: 1.04, // Stegosaur
  2: 1.06, // Ceratopsian
  3: 0.94, // Velociraptor
  4: 1.16, // Allosaur
  5: 1.12, // Spinosaur
};

const HERBIVORE_INPUT_LABELS = [
  "Energy",
  "Speed",
  "Altitude",
  "Water fwd",
  "Water L",
  "Water R",
  "Food prox",
  "Food sin",
  "Food cos",
  "Threat",
];

const PREDATOR_INPUT_LABELS = [
  "Energy",
  "Speed",
  "Altitude",
  "Water fwd",
  "Water L",
  "Water R",
  "Prey prox",
  "Prey sin",
  "Prey cos",
  "Rival",
];

const OUTPUT_LABELS = ["Turn", "Throttle", "Repro"];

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
  initialHerbivores: 38,
  maxHerbivores: 82,
  minHerbivores: 14,
  initialPredators: 10,
  maxPredators: 26,
  minPredators: 4,
  initialFood: 115,
  maxFood: 165,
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
  morph: CreatureMorph;
  morphScaleX: number;
  morphScaleY: number;
  morphScaleZ: number;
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
  originParentSpeciesId: number | null;
  lastOffspringId: number | null;
  genome: NeatGenome;
  brain: CompiledNetwork;
  lastInputs: number[];
  lastSensors: InspectedSensorData;
  offspringCount: number;
  gaitPhase: number;
  reproduceCooldown: number;
  attackCooldown: number;
  colorR: number;
  colorG: number;
  colorB: number;
  sleeping: boolean;
  sleepAmount: number;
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

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function createEmptySensors(): InspectedSensorData {
  return {
    heading: 0,
    waterProbes: [
      { x: 0, y: 0, z: 0, blocked: false },
      { x: 0, y: 0, z: 0, blocked: false },
      { x: 0, y: 0, z: 0, blocked: false },
    ],
    targetPos: null,
    threatPos: null,
  };
}

function isHerbivoreMorph(m: number): m is 0 | 1 | 2 {
  return m === 0 || m === 1 || m === 2;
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
  private readonly lineageMap = new Map<number, SpeciesLineageNode>();
  private readonly deceasedCache = new Map<number, InspectedCreatureSnapshot>();

  private readonly creatureGrid = new SpatialHashGrid<Creature>(10);
  private readonly foodGrid = new SpatialHashGrid<FoodNode>(10);
  private readonly landPoints: LandPoint[] = [];

  private readonly eliteHerbivores: NeatGenome[] = [];
  private readonly elitePredators: NeatGenome[] = [];

  private readonly inputsBuf = new Array<number>(NEAT_INPUTS).fill(0);
  private readonly outputsBuf = new Float32Array(NEAT_OUTPUTS);

  private nextCreatureId = 1;
  private nextFoodId = 1;
  private nextBeaconId = 1;
  private tickCount = 0;
  private simTime = 0;
  private births = 0;
  private deaths = 0;
  private maxGeneration = 1;
  private daylight = 1.0;
  private activeCatastrophe: CatastropheType = "none";
  private catastropheTimer = 0;
  private glaciation = 0;
  private drought = 0;
  private crater: ClimateCrater | null = null;
  private readonly beacons: WorldBeacon[] = [];
  private evolutionParams: EvolutionParams = {
    mutationRate: 1.0,
    metabolismScale: 1.0,
    foodAbundance: 1.0,
  };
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

  private pickInitialMorph(role: CreatureRole, index: number): CreatureMorph {
    if (role === "herbivore") {
      return (index % 3) as CreatureMorph;
    }
    return (3 + (index % 3)) as CreatureMorph;
  }

  private randomMorphForRole(role: CreatureRole): CreatureMorph {
    return role === "herbivore"
      ? (this.rng.int(0, 2) as CreatureMorph)
      : (this.rng.int(3, 5) as CreatureMorph);
  }

  private seedInitialEcosystem(): void {
    for (let i = 0; i < this.config.initialFood; i++) {
      const spot = this.getLandSpawnPoint();
      const jx = clamp(
        spot.x + this.rng.range(-1.6, 1.6),
        -this.terrain.worldSize * 0.46,
        this.terrain.worldSize * 0.46,
      );
      const jz = clamp(
        spot.z + this.rng.range(-1.6, 1.6),
        -this.terrain.worldSize * 0.46,
        this.terrain.worldSize * 0.46,
      );
      const jy = this.terrain.sampleHeight(jx, jz);
      if (jy > this.terrain.seaLevel + 0.4) {
        this.spawnFood(jx, jz, this.rng.range(0.55, 1.0));
      } else {
        this.spawnFood(spot.x, spot.z, this.rng.range(0.55, 1.0));
      }
    }

    for (let i = 0; i < this.config.initialHerbivores; i++) {
      const spot = this.getLandSpawnPoint();
      this.spawnCreature(
        "herbivore",
        spot.x,
        spot.z,
        this.rng.range(76, 110),
        undefined,
        1,
        this.pickInitialMorph("herbivore", i),
      );
    }

    for (let i = 0; i < this.config.initialPredators; i++) {
      const spot = this.getLandSpawnPoint();
      this.spawnCreature(
        "predator",
        spot.x,
        spot.z,
        this.rng.range(88, 128),
        undefined,
        1,
        this.pickInitialMorph("predator", i),
      );
    }
  }

  private getOrAssignSpeciesColor(speciesId: number, role: CreatureRole): [number, number, number] {
    const existing = this.speciesColorMap.get(speciesId);
    if (existing) return existing;

    const palette = role === "herbivore" ? HERBIVORE_PALETTE : PREDATOR_PALETTE;
    const [baseH, baseS, baseL] = palette[Math.abs(speciesId) % palette.length];
    const hueJitter = ((speciesId * 29) % 13) - 6;
    const lightJitter = (((speciesId * 17) % 9) - 4) * 0.01;
    const rgb = hslToRgb(baseH + hueJitter, baseS, clamp(baseL + lightJitter, 0.3, 0.56));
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
      energyValue: 48,
    };
    this.food.push(node);
    return node;
  }

  spawnCreature(
    role: CreatureRole,
    x: number,
    z: number,
    energy = role === "herbivore" ? 86 : 104,
    genomeOverride?: NeatGenome,
    generation = 1,
    morphOverride?: CreatureMorph,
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

    const morph = morphOverride ?? this.randomMorphForRole(role);
    const maxEnergy = role === "herbivore" ? 150 : 190;
    const spId = genome.speciesId || (role === "herbivore" ? 1 : 10001);
    const [r, g, b] = this.getOrAssignSpeciesColor(spId, role);

    const creature: Creature = {
      id,
      role,
      morph,
      morphScaleX: this.rng.range(0.88, 1.14),
      morphScaleY: this.rng.range(0.88, 1.14),
      morphScaleZ: this.rng.range(0.88, 1.14),
      x,
      y: this.terrain.sampleHeight(x, z),
      z,
      heading: this.rng.range(-Math.PI, Math.PI),
      speed: role === "herbivore" ? 2.4 : 3.0,
      energy,
      maxEnergy,
      age: generation === 1 ? this.rng.range(4, 14) : 0,
      generation,
      speciesId: spId,
      originParentSpeciesId: null,
      lastOffspringId: null,
      genome,
      brain: compileGenome(genome),
      lastInputs: new Array<number>(NEAT_INPUTS).fill(0),
      lastSensors: createEmptySensors(),
      offspringCount: 0,
      gaitPhase: this.rng.range(0, Math.PI * 2),
      reproduceCooldown: this.rng.range(0.8, 3.0),
      attackCooldown: 0,
      colorR: r,
      colorG: g,
      colorB: b,
      sleeping: false,
      sleepAmount: 0,
      dead: false,
    };
    this.creatures.push(creature);
    return creature;
  }

  private mutateChildGenome(genome: NeatGenome, role: CreatureRole): boolean {
    const tracker = role === "herbivore" ? this.herbivoreTracker : this.predatorTracker;
    const mRate = this.evolutionParams.mutationRate;
    mutateWeights(genome, this.rng, Math.min(0.98, 0.85 * mRate), 0.28 * Math.min(2.2, mRate));
    let structural = false;
    if (this.rng.next() < Math.min(0.55, 0.14 * mRate)) {
      structural = mutateAddConnection(genome, tracker, this.rng) || structural;
    }
    if (this.rng.next() < Math.min(0.32, 0.07 * mRate)) {
      structural = mutateAddNode(genome, tracker, this.rng) || structural;
    }
    return structural;
  }

  applyTerrainSculpt(
    x: number,
    z: number,
    radius: number,
    deltaHeight: number,
    fertilityDelta = 0,
  ): void {
    const changed = sculptTerrain(this.terrain, x, z, radius, deltaHeight, fertilityDelta);
    if (!changed) return;

    // Remove submerged cycads & re-ground remaining blooms and creatures
    let writeFood = 0;
    for (let i = 0; i < this.food.length; i++) {
      const f = this.food[i];
      f.y = this.terrain.sampleHeight(f.x, f.z);
      if (f.y > this.terrain.seaLevel + 0.15) {
        this.food[writeFood++] = f;
      }
    }
    this.food.length = writeFood;

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      c.y = this.terrain.sampleHeight(c.x, c.z);
    }

    for (let i = 0; i < this.beacons.length; i++) {
      this.beacons[i].y = this.terrain.sampleHeight(this.beacons[i].x, this.beacons[i].z);
    }

    // Rebuild spawn cache so newly raised land/oases naturally grow flora
    this.landPoints.length = 0;
    this.buildLandSpawnCache();
  }

  dropFoodCluster(x: number, z: number, radius = 4.5): number {
    const cap = this.config.maxFood + 45;
    let added = 0;
    for (let i = 0; i < 5 && this.food.length < cap; i++) {
      const ang = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(0, Math.max(1, radius * 0.8));
      const fx = clamp(x + Math.cos(ang) * r, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const fz = clamp(z + Math.sin(ang) * r, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const fy = this.terrain.sampleHeight(fx, fz);
      if (fy > this.terrain.seaLevel + 0.12) {
        this.spawnFood(fx, fz, 0.92);
        added++;
      }
    }
    return added;
  }

  spawnDinosaurAt(morph: CreatureMorph, x: number, z: number): Creature {
    const role: CreatureRole = isHerbivoreMorph(morph) ? "herbivore" : "predator";
    const safeX = clamp(x, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
    const safeZ = clamp(z, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
    return this.spawnCreature(
      role,
      safeX,
      safeZ,
      role === "herbivore" ? 102 : 126,
      undefined,
      Math.max(1, this.maxGeneration),
      morph,
    );
  }

  cloneAndMutateCreature(id: number, count = 3): number[] {
    let sourceGenome: NeatGenome | null = null;
    let role: CreatureRole = "herbivore";
    let morph: CreatureMorph = 0;
    let originX = 0;
    let originZ = 0;
    let baseGen = 1;

    const living = this.creatures.find((c) => c.id === id && !c.dead);
    if (living) {
      sourceGenome = living.genome;
      role = living.role;
      morph = living.morph;
      originX = living.x;
      originZ = living.z;
      baseGen = living.generation;
    } else {
      const dead = this.deceasedCache.get(id);
      if (!dead) return [];
      role = dead.role;
      morph = dead.morph;
      originX = dead.x;
      originZ = dead.z;
      baseGen = dead.generation;
      const topLive = this.creatures.find((c) => !c.dead && c.role === role);
      if (!topLive) return [];
      sourceGenome = topLive.genome;
    }

    const createdIds: number[] = [];
    for (let i = 0; i < count; i++) {
      const childGenome = cloneGenome(sourceGenome);
      this.mutateChildGenome(childGenome, role);
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + this.rng.range(-0.3, 0.3);
      const cx = clamp(originX + Math.cos(ang) * 2.2, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const cz = clamp(originZ + Math.sin(ang) * 2.2, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
      const clone = this.spawnCreature(
        role,
        cx,
        cz,
        role === "herbivore" ? 96 : 120,
        childGenome,
        baseGen + 1,
        morph,
      );
      this.births++;
      createdIds.push(clone.id);
    }
    return createdIds;
  }

  placeBeacon(kind: "lure" | "hazard", x: number, z: number): WorldBeacon {
    const safeX = clamp(x, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
    const safeZ = clamp(z, -this.terrain.worldSize * 0.46, this.terrain.worldSize * 0.46);
    const beacon: WorldBeacon = {
      id: this.nextBeaconId++,
      kind,
      x: safeX,
      y: this.terrain.sampleHeight(safeX, safeZ),
      z: safeZ,
      radius: kind === "lure" ? 30 : 24,
      remainingSec: 30,
    };
    this.beacons.push(beacon);
    if (this.beacons.length > 6) {
      this.beacons.shift();
    }
    return beacon;
  }

  clearBeacons(): void {
    this.beacons.length = 0;
  }

  setEvolutionParams(params: Partial<EvolutionParams>): void {
    if (params.mutationRate !== undefined) {
      this.evolutionParams.mutationRate = clamp(params.mutationRate, 0.25, 3.0);
    }
    if (params.metabolismScale !== undefined) {
      this.evolutionParams.metabolismScale = clamp(params.metabolismScale, 0.5, 2.0);
    }
    if (params.foodAbundance !== undefined) {
      this.evolutionParams.foodAbundance = clamp(params.foodAbundance, 0.4, 2.0);
    }
  }

  fastForward(ticks: number): void {
    this.stepMany(Math.max(1, Math.min(1500, Math.round(ticks))), 1 / 30);
  }

  setDaylight(value: number): void {
    this.daylight = clamp(value, 0, 1);
  }

  getCentralImpactPoint(): LandPoint {
    let best = this.getLandSpawnPoint(0);
    let bestDistSq = best.x * best.x + best.z * best.z;
    for (let i = 1; i < this.landPoints.length; i++) {
      const p = this.landPoints[i];
      const dSq = p.x * p.x + p.z * p.z;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = p;
      }
    }
    return best;
  }

  triggerCatastrophe(
    kind: Exclude<CatastropheType, "none">,
    impactX?: number,
    impactZ?: number,
  ): void {
    if (kind === "ice_age") {
      this.activeCatastrophe = "ice_age";
      this.catastropheTimer = 28;
    } else if (kind === "drought") {
      this.activeCatastrophe = "drought";
      this.catastropheTimer = 26;
    } else if (kind === "meteor") {
      const center =
        impactX !== undefined && impactZ !== undefined
          ? { x: impactX, z: impactZ }
          : this.getCentralImpactPoint();
      this.activeCatastrophe = "meteor";
      this.catastropheTimer = 22;
      this.crater = { x: center.x, z: center.z, radius: 22, intensity: 1.0 };

      const innerSq = 13.5 * 13.5;
      const outerSq = 25 * 25;
      for (let i = 0; i < this.creatures.length; i++) {
        const c = this.creatures[i];
        if (c.dead) continue;
        const dx = c.x - center.x;
        const dz = c.z - center.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= innerSq) {
          c.dead = true;
          this.deaths++;
          this.handleCreatureDeath(c);
        } else if (dSq <= outerSq) {
          const d = Math.max(0.1, Math.sqrt(dSq));
          c.energy = Math.max(10, c.energy - 50);
          c.sleeping = false;
          c.sleepAmount = 0;
          c.x = clamp(c.x + (dx / d) * 3.2, -this.terrain.worldSize * 0.47, this.terrain.worldSize * 0.47);
          c.z = clamp(c.z + (dz / d) * 3.2, -this.terrain.worldSize * 0.47, this.terrain.worldSize * 0.47);
          c.y = this.terrain.sampleHeight(c.x, c.z);
        }
      }

      const wipeFoodSq = 18 * 18;
      let writeFood = 0;
      for (let i = 0; i < this.food.length; i++) {
        const f = this.food[i];
        const dx = f.x - center.x;
        const dz = f.z - center.z;
        if (dx * dx + dz * dz > wipeFoodSq) {
          this.food[writeFood++] = f;
        }
      }
      this.food.length = writeFood;
    }
  }

  clearCatastrophe(): void {
    this.activeCatastrophe = "none";
    this.catastropheTimer = 0;
  }

  stepMany(ticks: number, dt = 1 / 30): void {
    for (let i = 0; i < ticks; i++) {
      this.step(dt);
    }
  }

  step(dt = 1 / 30): void {
    this.tickCount++;
    this.simTime += dt;

    // Update smooth climate catastrophe & recovery curves
    if (this.catastropheTimer > 0) {
      this.catastropheTimer = Math.max(0, this.catastropheTimer - dt);
      if (this.catastropheTimer === 0) {
        this.activeCatastrophe = "none";
      }
    }
    const targetIce = this.activeCatastrophe === "ice_age" ? 1 : 0;
    const targetDrought = this.activeCatastrophe === "drought" ? 1 : 0;
    this.glaciation += (targetIce - this.glaciation) * Math.min(1, dt * 1.45);
    this.drought += (targetDrought - this.drought) * Math.min(1, dt * 1.45);
    if (this.crater) {
      this.crater.intensity = Math.max(0, this.crater.intensity - 0.045 * dt);
      if (this.crater.intensity <= 0.02) {
        this.crater = null;
      }
    }

    // Decrement & prune active lure / hazard beacons
    if (this.beacons.length > 0) {
      let writeB = 0;
      for (let i = 0; i < this.beacons.length; i++) {
        const b = this.beacons[i];
        b.remainingSec -= dt;
        if (b.remainingSec > 0) {
          this.beacons[writeB++] = b;
        }
      }
      this.beacons.length = writeB;
    }

    const isNight = this.daylight < 0.36;
    const effectiveMaxFood =
      this.config.maxFood <= 0
        ? 0
        : Math.max(
            12,
            Math.round(this.config.maxFood * this.evolutionParams.foodAbundance * (1 - 0.65 * this.drought)),
          );

    this.creatureGrid.clear();
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (!c.dead) this.creatureGrid.insert(c);
    }

    this.foodGrid.clear();
    for (let i = 0; i < this.food.length; i++) {
      this.foodGrid.insert(this.food[i]);
    }

    for (let i = 0; i < this.food.length; i++) {
      const f = this.food[i];
      if (f.growth < 1.0) {
        f.growth = Math.min(1.0, f.growth + dt * 0.24);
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

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead) continue;

      c.age += dt;
      c.reproduceCooldown = Math.max(0, c.reproduceCooldown - dt);
      c.attackCooldown = Math.max(0, c.attackCooldown - dt);

      const isHerb = c.role === "herbivore";
      const maxSpeed = isHerb ? 6.0 : 7.3;
      const maxTurn = isHerb ? 2.5 : 2.85;
      const senseRadius = isHerb ? 24.0 : 28.0;

      const sinH = Math.sin(c.heading);
      const cosH = Math.cos(c.heading);
      const probeAheadX = c.x + sinH * 3.6;
      const probeAheadZ = c.z + cosH * 3.6;
      const hAhead = this.terrain.sampleHeight(probeAheadX, probeAheadZ);
      const waterAhead = hAhead < this.terrain.seaLevel + 0.25 ? 1 : -1;

      const leftAngle = c.heading - 0.62;
      const probeLeftX = c.x + Math.sin(leftAngle) * 3.3;
      const probeLeftZ = c.z + Math.cos(leftAngle) * 3.3;
      const hLeft = this.terrain.sampleHeight(probeLeftX, probeLeftZ);
      const waterLeft = hLeft < this.terrain.seaLevel + 0.25 ? 1 : -1;

      const rightAngle = c.heading + 0.62;
      const probeRightX = c.x + Math.sin(rightAngle) * 3.3;
      const probeRightZ = c.z + Math.cos(rightAngle) * 3.3;
      const hRight = this.terrain.sampleHeight(probeRightX, probeRightZ);
      const waterRight = hRight < this.terrain.seaLevel + 0.25 ? 1 : -1;

      let targetDist = senseRadius;
      let targetAngleSin = 0;
      let targetAngleCos = 1;
      let threatAngleSin = 0;
      let sensedTargetPos: InspectedSensorData["targetPos"] = null;
      let sensedThreatPos: InspectedSensorData["threatPos"] = null;

      let closestTargetSq = senseRadius * senseRadius;
      let nearestFood: FoodNode | null = null;
      let nearestPrey: Creature | null = null;
      let nearestThreatDist = Infinity;
      let nearestPreyDist = Infinity;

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
          sensedTargetPos = {
            x: nearestFood.x,
            y: nearestFood.y,
            z: nearestFood.z,
            kind: "food",
          };
        }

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
          nearestThreatDist = Math.sqrt(closestPredSq);
          const threatProx = 1 - clamp(nearestThreatDist / 20.0, 0, 1);
          const rel = normalizeAngle(Math.atan2(nearestPred.x - c.x, nearestPred.z - c.z) - c.heading);
          threatAngleSin = Math.sin(rel) * threatProx;
          sensedThreatPos = {
            x: nearestPred.x,
            y: nearestPred.y,
            z: nearestPred.z,
            kind: "predator",
          };
        }
      } else {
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
          nearestPreyDist = targetDist;
          const rel = normalizeAngle(Math.atan2(nearestPrey.x - c.x, nearestPrey.z - c.z) - c.heading);
          targetAngleSin = Math.sin(rel);
          targetAngleCos = Math.cos(rel);
          sensedTargetPos = {
            x: nearestPrey.x,
            y: nearestPrey.y,
            z: nearestPrey.z,
            kind: "prey",
          };
        }
        if (nearestPeerPred) {
          const sepProx = 1 - clamp(Math.sqrt(closestOtherPredSq) / 10.0, 0, 1);
          const rel = normalizeAngle(
            Math.atan2(nearestPeerPred.x - c.x, nearestPeerPred.z - c.z) - c.heading,
          );
          threatAngleSin = Math.sin(rel) * sepProx;
          sensedThreatPos = {
            x: nearestPeerPred.x,
            y: nearestPeerPred.y,
            z: nearestPeerPred.z,
            kind: "rival",
          };
        }
      }

      // Lure / Hazard beacon sensory integration & physical hazard stress
      if (this.beacons.length > 0) {
        let bestLure: WorldBeacon | null = null;
        let bestLureDist = Infinity;
        let bestHazard: WorldBeacon | null = null;
        let bestHazardDist = Infinity;

        for (let bIdx = 0; bIdx < this.beacons.length; bIdx++) {
          const b = this.beacons[bIdx];
          const d = Math.hypot(b.x - c.x, b.z - c.z);
          if (d <= b.radius) {
            if (b.kind === "lure" && d < bestLureDist) {
              bestLureDist = d;
              bestLure = b;
            } else if (b.kind === "hazard" && d < bestHazardDist) {
              bestHazardDist = d;
              bestHazard = b;
            }
          }
        }

        if (bestLure && (!sensedTargetPos || bestLureDist < targetDist)) {
          targetDist = bestLureDist;
          const rel = normalizeAngle(Math.atan2(bestLure.x - c.x, bestLure.z - c.z) - c.heading);
          targetAngleSin = Math.sin(rel);
          targetAngleCos = Math.cos(rel);
          sensedTargetPos = {
            x: bestLure.x,
            y: bestLure.y,
            z: bestLure.z,
            kind: "lure",
          };
        }
        if (bestHazard) {
          const hProx = 1 - clamp(bestHazardDist / bestHazard.radius, 0, 1);
          const rel = normalizeAngle(Math.atan2(bestHazard.x - c.x, bestHazard.z - c.z) - c.heading);
          threatAngleSin = Math.sin(rel) * Math.max(0.65, hProx);
          sensedThreatPos = {
            x: bestHazard.x,
            y: bestHazard.y,
            z: bestHazard.z,
            kind: "hazard",
          };
          nearestThreatDist = Math.min(nearestThreatDist, bestHazardDist);
          if (bestHazardDist < 5.5) {
            c.energy -= 10.0 * dt;
          }
        }
      }

      c.lastSensors = {
        heading: c.heading,
        waterProbes: [
          { x: probeAheadX, y: hAhead, z: probeAheadZ, blocked: waterAhead > 0 },
          { x: probeLeftX, y: hLeft, z: probeLeftZ, blocked: waterLeft > 0 },
          { x: probeRightX, y: hRight, z: probeRightZ, blocked: waterRight > 0 },
        ],
        targetPos: sensedTargetPos,
        threatPos: sensedThreatPos,
      };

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

      for (let k = 0; k < NEAT_INPUTS; k++) {
        c.lastInputs[k] = this.inputsBuf[k];
      }

      evaluateCompiled(c.brain, this.inputsBuf, this.outputsBuf);
      const turnOut = this.outputsBuf[0];
      const throttleOut = this.outputsBuf[1];
      const reproOut = this.outputsBuf[2];

      // Circadian sleep rhythm: peaceful herbivores & sated nocturnal predators curl up at night
      const safeToRestHerb =
        isHerb &&
        isNight &&
        nearestThreatDist > 13.0 &&
        c.energy >= 22 &&
        (throttleOut < 0.35 || this.daylight < 0.24);
      const safeToRestPred =
        !isHerb && this.daylight < 0.25 && c.energy > 75 && nearestPreyDist > 14.0;
      c.sleeping = safeToRestHerb || safeToRestPred;
      c.sleepAmount += ((c.sleeping ? 1 : 0) - c.sleepAmount) * Math.min(1, dt * (c.sleeping ? 3.5 : 5.0));

      const iceSpeedScale = 1 - 0.18 * this.glaciation;
      if (c.sleeping) {
        c.speed += (0 - c.speed) * Math.min(1, dt * 6.0);
      } else {
        c.heading = normalizeAngle(c.heading + turnOut * maxTurn * dt);
        const slope = this.terrain.sampleSlope(c.x, c.z);
        const slopeFactor = clamp(1.0 - slope * 0.35, 0.52, 1.0);
        const targetSpeed =
          maxSpeed *
          iceSpeedScale *
          (0.28 + 0.72 * ((throttleOut + 1) * 0.5)) *
          slopeFactor;
        c.speed += (targetSpeed - c.speed) * Math.min(1, dt * 8.0);
      }

      let nextX = clamp(c.x + Math.sin(c.heading) * c.speed * dt, -halfBound, halfBound);
      let nextZ = clamp(c.z + Math.cos(c.heading) * c.speed * dt, -halfBound, halfBound);
      let nextY = this.terrain.sampleHeight(nextX, nextZ);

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
        c.energy -= 6.0 * dt;
      } else if (nextY < this.terrain.seaLevel + 0.15) {
        c.speed *= 0.78;
        c.energy -= 2.0 * dt;
      }

      c.x = nextX;
      c.y = nextY;
      c.z = nextZ;
      c.gaitPhase = (c.gaitPhase + dt * (2.4 + c.speed * 1.15)) % (Math.PI * 2);

      if (isHerb && !c.sleeping && nearestFood && closestTargetSq <= 1.75 * 1.75) {
        eatenFoodIds.add(nearestFood.id);
        const gained = 30 + 22 * nearestFood.growth;
        c.energy = Math.min(c.maxEnergy, c.energy + gained);
        c.genome.fitness += 12;
      } else if (
        !isHerb &&
        !c.sleeping &&
        nearestPrey &&
        !nearestPrey.dead &&
        closestTargetSq <= 1.85 * 1.85 &&
        c.attackCooldown <= 0
      ) {
        nearestPrey.dead = true;
        this.deaths++;
        this.handleCreatureDeath(nearestPrey);
        c.energy = Math.min(c.maxEnergy, c.energy + 68);
        c.genome.fitness += 26;
        c.attackCooldown = 0.85;
      }

      const sleepEnergyFactor = c.sleeping ? 0.35 : 1.0;
      const iceMetabolicFactor = 1.0 + 0.75 * this.glaciation;
      const baseMetabolism = isHerb ? 1.85 : 2.35;
      const moveMetabolism = (isHerb ? 0.04 : 0.05) * c.speed * c.speed;
      c.energy -=
        (baseMetabolism + moveMetabolism) *
        sleepEnergyFactor *
        iceMetabolicFactor *
        this.evolutionParams.metabolismScale *
        dt;
      c.genome.fitness += dt * 0.65;

      if (c.energy <= 0) {
        c.dead = true;
        this.deaths++;
        this.handleCreatureDeath(c);
        continue;
      }

      const roleLimit = isHerb ? this.config.maxHerbivores : this.config.maxPredators;
      const currentRolePop = isHerb ? currentHerbCount : currentPredCount;
      const reproThreshold = isHerb ? 92 : 118;
      const overflowThreshold = isHerb ? 120 : 150;
      const wantsReproduce = (reproOut > 0.1 && c.energy >= reproThreshold) || c.energy >= overflowThreshold;

      if (
        wantsReproduce &&
        c.reproduceCooldown <= 0 &&
        currentRolePop +
          (isHerb
            ? newborns.filter((n) => n.role === "herbivore").length
            : newborns.filter((n) => n.role === "predator").length) <
          roleLimit
      ) {
        let mate: Creature | null = null;
        const candidates = this.creatureGrid.queryRadius(c.x, c.z, 14.0);
        for (let j = 0; j < candidates.length; j++) {
          const cand = candidates[j];
          if (cand.id !== c.id && !cand.dead && cand.role === c.role) {
            if (!mate || cand.genome.fitness > mate.genome.fitness) {
              mate = cand;
            }
          }
        }

        const childGenome = mate ? crossover(c.genome, mate.genome, this.rng, 0) : cloneGenome(c.genome, 0);
        const structural = this.mutateChildGenome(childGenome, c.role);

        let childMorph = c.morph;
        if (structural && this.rng.next() < 0.07) {
          childMorph = this.randomMorphForRole(c.role);
        }

        const spawnAngle = this.rng.range(0, Math.PI * 2);
        const childX = clamp(c.x + Math.sin(spawnAngle) * 1.2, -halfBound, halfBound);
        const childZ = clamp(c.z + Math.cos(spawnAngle) * 1.2, -halfBound, halfBound);
        const childY = this.terrain.sampleHeight(childX, childZ);
        const finalX = childY > this.terrain.seaLevel + 0.15 ? childX : c.x;
        const finalZ = childY > this.terrain.seaLevel + 0.15 ? childZ : c.z;

        const childEnergy = c.energy * 0.44;
        c.energy *= 0.52;
        c.reproduceCooldown = isHerb ? 4.0 : 5.0;
        c.offspringCount++;
        c.genome.fitness += 8;

        const child = this.spawnCreatureFromStep(
          c.role,
          finalX,
          finalZ,
          childEnergy,
          childGenome,
          c.generation + 1,
          childMorph,
          c.speciesId,
          clamp(c.morphScaleX + this.rng.range(-0.04, 0.04), 0.84, 1.18),
          clamp(c.morphScaleY + this.rng.range(-0.04, 0.04), 0.84, 1.18),
          clamp(c.morphScaleZ + this.rng.range(-0.04, 0.04), 0.84, 1.18),
        );
        c.lastOffspringId = child.id;
        newborns.push(child);
        this.births++;
      }
    }

    if (eatenFoodIds.size > 0) {
      let writeIdx = 0;
      for (let i = 0; i < this.food.length; i++) {
        if (!eatenFoodIds.has(this.food[i].id)) {
          this.food[writeIdx++] = this.food[i];
        }
      }
      this.food.length = writeIdx;
    }

    let writeCreature = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      if (!this.creatures[i].dead) {
        this.creatures[writeCreature++] = this.creatures[i];
      }
    }
    this.creatures.length = writeCreature;

    for (let i = 0; i < newborns.length; i++) {
      this.creatures.push(newborns[i]);
    }

    if (this.drought > 0.25 && this.food.length > effectiveMaxFood) {
      this.food.length = Math.max(effectiveMaxFood, this.food.length - Math.ceil(dt * 12));
    }

    const foodDeficit = effectiveMaxFood - this.food.length;
    if (foodDeficit > 0) {
      const rateScale = (1 - 0.65 * this.glaciation) * (1 - 0.7 * this.drought);
      const rawSpawns = Math.ceil(foodDeficit * 0.05 * Math.max(0.15, rateScale));
      const spawnsThisTick = Math.min(foodDeficit, Math.max(1, rawSpawns));
      const craterBlockSq =
        this.crater && this.crater.intensity > 0.25
          ? Math.pow(this.crater.radius * 0.8, 2)
          : 0;
      for (let i = 0; i < spawnsThisTick; i++) {
        const spot = this.getLandSpawnPoint();
        if (craterBlockSq > 0 && this.crater) {
          const dx = spot.x - this.crater.x;
          const dz = spot.z - this.crater.z;
          if (dx * dx + dz * dz < craterBlockSq) continue;
        }
        this.spawnFood(spot.x, spot.z, 0.25);
      }
    }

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
    morph: CreatureMorph,
    parentSpeciesId: number | null,
    morphScaleX: number,
    morphScaleY: number,
    morphScaleZ: number,
  ): Creature {
    const id = this.nextCreatureId++;
    genome.id = id;
    genome.fitness = 0;
    if (generation > this.maxGeneration) {
      this.maxGeneration = generation;
    }
    const maxEnergy = role === "herbivore" ? 150 : 190;
    const spId = genome.speciesId || (role === "herbivore" ? 1 : 10001);
    const [r, g, b] = this.getOrAssignSpeciesColor(spId, role);

    return {
      id,
      role,
      morph,
      morphScaleX,
      morphScaleY,
      morphScaleZ,
      x,
      y: this.terrain.sampleHeight(x, z),
      z,
      heading: this.rng.range(-Math.PI, Math.PI),
      speed: role === "herbivore" ? 2.4 : 3.0,
      energy,
      maxEnergy,
      age: 0,
      generation,
      speciesId: spId,
      originParentSpeciesId: parentSpeciesId,
      lastOffspringId: null,
      genome,
      brain: compileGenome(genome),
      lastInputs: new Array<number>(NEAT_INPUTS).fill(0),
      lastSensors: createEmptySensors(),
      offspringCount: 0,
      gaitPhase: this.rng.range(0, Math.PI * 2),
      reproduceCooldown: this.rng.range(1.6, 3.8),
      attackCooldown: 0,
      colorR: r,
      colorG: g,
      colorB: b,
      sleeping: false,
      sleepAmount: 0,
      dead: false,
    };
  }

  private handleCreatureDeath(c: Creature): void {
    const pool = c.role === "herbivore" ? this.eliteHerbivores : this.elitePredators;
    pool.push(cloneGenome(c.genome));
    if (pool.length > 24) {
      pool.sort((a, b) => b.fitness - a.fitness);
      pool.length = 12;
    }

    const snap = this.buildInspectedSnapshot(c, false);
    this.deceasedCache.set(c.id, snap);
    if (this.deceasedCache.size > DECEASED_CACHE_LIMIT) {
      const oldestKey = this.deceasedCache.keys().next().value;
      if (oldestKey !== undefined) this.deceasedCache.delete(oldestKey);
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
      let morph: CreatureMorph = this.randomMorphForRole(role);
      if (livingPool.length > 0) {
        const picked = livingPool[this.rng.int(0, livingPool.length - 1)];
        seedGenome = cloneGenome(picked.genome);
        morph = picked.morph;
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
        morph,
      );
      this.births++;
    }
  }

  private runSpeciation(): void {
    const herbGenomes: NeatGenome[] = [];
    const predGenomes: NeatGenome[] = [];
    const creatureByGenomeId = new Map<number, Creature>();

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead) continue;
      creatureByGenomeId.set(c.genome.id, c);
      if (c.role === "herbivore") herbGenomes.push(c.genome);
      else predGenomes.push(c.genome);
    }

    if (herbGenomes.length > 0) {
      this.herbivoreSpecies = speciate(herbGenomes, this.herbivoreSpecies, this.herbivoreTracker, 2.2);
    } else {
      this.herbivoreSpecies = [];
    }

    if (predGenomes.length > 0) {
      const shiftedPrev = this.predatorSpecies.map((sp) => ({
        ...sp,
        id: sp.id >= 10000 ? sp.id : sp.id + 10000,
      }));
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

    // Update persistent species lineage tree for cladogram visualization
    const activeIds = new Set<number>();
    const syncSpeciesGroup = (speciesList: Species[], role: CreatureRole) => {
      for (const sp of speciesList) {
        activeIds.add(sp.id);
        let champ: Creature | null = null;
        const morphCounts = new Map<CreatureMorph, number>();
        let parentCand: number | null = null;

        for (const m of sp.members) {
          const cr = creatureByGenomeId.get(m.id);
          if (!cr) continue;
          if (!champ || cr.genome.fitness > champ.genome.fitness) {
            champ = cr;
          }
          morphCounts.set(cr.morph, (morphCounts.get(cr.morph) ?? 0) + 1);
          if (
            parentCand === null &&
            cr.originParentSpeciesId !== null &&
            cr.originParentSpeciesId !== sp.id &&
            this.lineageMap.has(cr.originParentSpeciesId)
          ) {
            parentCand = cr.originParentSpeciesId;
          }
        }

        let repMorph: CreatureMorph = role === "herbivore" ? 0 : 3;
        let topCount = -1;
        for (const [morph, count] of morphCounts.entries()) {
          if (count > topCount) {
            topCount = count;
            repMorph = morph;
          }
        }

        const [r, g, b] = this.getOrAssignSpeciesColor(sp.id, role);
        const colorHex = rgbToHex(r, g, b);
        const existing = this.lineageMap.get(sp.id);
        if (existing) {
          existing.memberCount = sp.members.length;
          existing.peakPopulation = Math.max(existing.peakPopulation, sp.members.length);
          existing.bestFitness = Math.max(existing.bestFitness, sp.bestFitness);
          existing.representativeMorph = repMorph;
          existing.colorHex = colorHex;
          existing.extinctTick = null;
          existing.championCreatureId = champ?.id ?? existing.championCreatureId;
        } else {
          this.lineageMap.set(sp.id, {
            id: sp.id,
            role,
            parentSpeciesId: parentCand,
            originTick: this.tickCount,
            extinctTick: null,
            memberCount: sp.members.length,
            peakPopulation: sp.members.length,
            bestFitness: sp.bestFitness,
            representativeMorph: repMorph,
            colorHex,
            championCreatureId: champ?.id ?? null,
          });
        }
      }
    };

    syncSpeciesGroup(this.herbivoreSpecies, "herbivore");
    syncSpeciesGroup(this.predatorSpecies, "predator");

    for (const node of this.lineageMap.values()) {
      if (!activeIds.has(node.id)) {
        node.memberCount = 0;
        node.championCreatureId = null;
        if (node.extinctTick === null) {
          node.extinctTick = this.tickCount;
        }
      }
    }
  }

  private getLineageSnapshot(): SpeciesLineageNode[] {
    const all = Array.from(this.lineageMap.values());
    if (all.length <= LINEAGE_LIMIT) {
      return all.map((n) => ({ ...n })).sort((a, b) => a.originTick - b.originTick || a.id - b.id);
    }

    // Prioritize all living species + their ancestor chain before adding prominent extinct clades
    const kept = new Map<number, SpeciesLineageNode>();
    const addWithAncestors = (node: SpeciesLineageNode) => {
      let cur: SpeciesLineageNode | undefined = node;
      while (cur && !kept.has(cur.id)) {
        kept.set(cur.id, { ...cur });
        cur = cur.parentSpeciesId !== null ? this.lineageMap.get(cur.parentSpeciesId) : undefined;
      }
    };

    for (const node of all) {
      if (node.extinctTick === null) addWithAncestors(node);
    }

    const extinct = all
      .filter((n) => !kept.has(n.id))
      .sort((a, b) => b.peakPopulation - a.peakPopulation || b.bestFitness - a.bestFitness);
    for (const node of extinct) {
      if (kept.size >= LINEAGE_LIMIT) break;
      addWithAncestors(node);
    }

    return Array.from(kept.values())
      .slice(0, LINEAGE_LIMIT)
      .sort((a, b) => a.originTick - b.originTick || a.id - b.id);
  }

  private resolveFallbackCreatureId(c: Creature): number | null {
    if (c.lastOffspringId !== null) {
      const child = this.creatures.find((x) => x.id === c.lastOffspringId && !x.dead);
      if (child) return child.id;
    }
    const speciesChamp = this.getSpeciesChampionId(c.speciesId);
    if (speciesChamp !== null && speciesChamp !== c.id) return speciesChamp;
    const topChamp = this.getTopChampionId(c.id);
    return topChamp;
  }

  private buildInspectedSnapshot(c: Creature, alive: boolean): InspectedCreatureSnapshot {
    const evalRes = evaluateNetwork(c.genome, c.lastInputs);
    const inputLabels = c.role === "herbivore" ? HERBIVORE_INPUT_LABELS : PREDATOR_INPUT_LABELS;

    const sortedNodes = [...c.genome.nodes].sort((a, b) => a.layer - b.layer || a.id - b.id);
    let inIdx = 0;
    let outIdx = 0;
    const nodes: BrainNodeSnapshot[] = sortedNodes.map((n) => {
      let label: string | undefined;
      if (n.type === "input") label = inputLabels[inIdx++];
      else if (n.type === "bias") label = "Bias";
      else if (n.type === "output") label = OUTPUT_LABELS[outIdx++];
      return {
        id: n.id,
        type: n.type,
        layer: n.layer,
        activation: evalRes.activations.get(n.id) ?? 0,
        label,
      };
    });

    const connections: BrainConnectionSnapshot[] = c.genome.connections.map((conn) => ({
      innovation: conn.innovation,
      inNode: conn.inNode,
      outNode: conn.outNode,
      weight: conn.weight,
      enabled: conn.enabled,
    }));

    return {
      id: c.id,
      role: c.role,
      morph: c.morph,
      morphName: MORPH_NAMES[c.morph],
      speciesId: c.speciesId,
      colorHex: rgbToHex(c.colorR, c.colorG, c.colorB),
      alive,
      sleeping: c.sleeping,
      generation: c.generation,
      age: c.age,
      energy: Math.max(0, c.energy),
      maxEnergy: c.maxEnergy,
      speed: c.speed,
      fitness: c.genome.fitness,
      offspringCount: c.offspringCount,
      fallbackCreatureId: alive ? null : this.resolveFallbackCreatureId(c),
      x: c.x,
      y: c.y,
      z: c.z,
      nodes,
      connections,
      sensors: {
        heading: c.lastSensors.heading,
        waterProbes: c.lastSensors.waterProbes.map((p) => ({ ...p })),
        targetPos: c.lastSensors.targetPos ? { ...c.lastSensors.targetPos } : null,
        threatPos: c.lastSensors.threatPos ? { ...c.lastSensors.threatPos } : null,
      },
    };
  }

  inspectCreature(id: number): InspectedCreatureSnapshot | null {
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.id === id && !c.dead) {
        return this.buildInspectedSnapshot(c, true);
      }
    }
    const cached = this.deceasedCache.get(id);
    if (cached) {
      // Refresh fallback link dynamically if the earlier fallback also died
      const stillAlive =
        cached.fallbackCreatureId !== null &&
        this.creatures.some((c) => c.id === cached.fallbackCreatureId && !c.dead);
      if (stillAlive) return cached;
      const speciesChamp = this.getSpeciesChampionId(cached.speciesId);
      return {
        ...cached,
        fallbackCreatureId: speciesChamp ?? this.getTopChampionId(id),
      };
    }
    return null;
  }

  getSpeciesChampionId(speciesId: number): number | null {
    let best: Creature | null = null;
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (!c.dead && c.speciesId === speciesId) {
        if (!best || c.genome.fitness > best.genome.fitness) {
          best = c;
        }
      }
    }
    return best?.id ?? null;
  }

  getTopChampionId(excludeId?: number): number | null {
    let best: Creature | null = null;
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.dead || c.id === excludeId) continue;
      if (!best || c.genome.fitness > best.genome.fitness) {
        best = c;
      }
    }
    return best?.id ?? null;
  }

  private computeCensus(): {
    herbivores: number;
    predators: number;
    sleepingCount: number;
    avgHiddenNodes: number;
  } {
    let herbivores = 0;
    let predators = 0;
    let sleepingCount = 0;
    let totalHidden = 0;
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.role === "herbivore") herbivores++;
      else predators++;
      if (c.sleeping) sleepingCount++;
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
      sleepingCount,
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

  private getClimateState(): ClimateState {
    const intensity =
      this.activeCatastrophe === "ice_age"
        ? this.glaciation
        : this.activeCatastrophe === "drought"
          ? this.drought
          : this.crater?.intensity ?? 0;
    return {
      active: this.activeCatastrophe,
      intensity,
      remainingSec: this.catastropheTimer,
      glaciation: this.glaciation,
      drought: this.drought,
      crater: this.crater ? { ...this.crater } : null,
      daylight: this.daylight,
    };
  }

  getStats(): EcosystemStats {
    const { herbivores, predators, sleepingCount, avgHiddenNodes } = this.computeCensus();
    const herbSp = this.herbivoreSpecies.length;
    const predSp = this.predatorSpecies.length;
    return {
      tick: this.tickCount,
      simTime: this.simTime,
      herbivores,
      predators,
      totalCreatures: herbivores + predators,
      sleepingCount,
      foodCount: this.food.length,
      speciesCount: herbSp + predSp,
      herbivoreSpecies: herbSp,
      predatorSpecies: predSp,
      maxGeneration: this.maxGeneration,
      avgHiddenNodes,
      births: this.births,
      deaths: this.deaths,
      climate: this.getClimateState(),
      beacons: this.beacons.map((b) => ({ ...b })),
      evolutionParams: { ...this.evolutionParams },
      history: this.history.slice(),
      lineage: this.getLineageSnapshot(),
    };
  }

  exportSnapshot(): EcosystemSnapshot {
    const creatureCount = this.creatures.length;
    const creaturesBuf = new Float32Array(creatureCount * CREATURE_STRIDE);

    for (let i = 0; i < creatureCount; i++) {
      const c = this.creatures[i];
      const base = i * CREATURE_STRIDE;
      const maturity = 0.76 + 0.24 * clamp(c.age / 12.0, 0, 1);
      const plump = 0.92 + 0.2 * clamp(c.energy / c.maxEnergy, 0, 1);
      const roleBase = MORPH_BASE_SCALE[c.morph];
      const common = roleBase * maturity * plump;

      creaturesBuf[base] = c.id;
      creaturesBuf[base + 1] = isHerbivoreMorph(c.morph) ? 0 : 1;
      creaturesBuf[base + 2] = c.x;
      creaturesBuf[base + 3] = c.y;
      creaturesBuf[base + 4] = c.z;
      creaturesBuf[base + 5] = c.heading;
      creaturesBuf[base + 6] = c.speed;
      creaturesBuf[base + 7] = clamp(c.energy / c.maxEnergy, 0, 1);
      creaturesBuf[base + 8] = common * c.morphScaleX;
      creaturesBuf[base + 9] = common * c.morphScaleY;
      creaturesBuf[base + 10] = common * c.morphScaleZ;
      creaturesBuf[base + 11] = c.gaitPhase;
      creaturesBuf[base + 12] = c.colorR;
      creaturesBuf[base + 13] = c.colorG;
      creaturesBuf[base + 14] = c.colorB;
      creaturesBuf[base + 15] = c.morph;
      creaturesBuf[base + 16] = c.speciesId;
      creaturesBuf[base + 17] = c.sleepAmount;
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
