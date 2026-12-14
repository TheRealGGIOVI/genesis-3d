/** Shared binary buffer layout and Web Worker protocol types for the Genesis 3D ecosystem. */

export const CREATURE_STRIDE = 18;
export const FOOD_STRIDE = 5;

export type CreatureRole = "herbivore" | "predator";
export type CreatureMorph = 0 | 1 | 2 | 3 | 4 | 5;
export type SimSpeed = 1 | 2 | 4;
export type CatastropheType = "none" | "ice_age" | "meteor" | "drought";

export const MORPH_NAMES: Record<CreatureMorph, string> = {
  0: "Sauropod",
  1: "Stegosaur",
  2: "Ceratopsian",
  3: "Velociraptor",
  4: "Allosaur",
  5: "Spinosaur",
};

export interface ClimateCrater {
  x: number;
  z: number;
  radius: number;
  intensity: number;
}

export interface ClimateState {
  active: CatastropheType;
  intensity: number;
  remainingSec: number;
  glaciation: number;
  drought: number;
  crater: ClimateCrater | null;
  daylight: number;
}

export interface PopulationSample {
  tick: number;
  herbivores: number;
  predators: number;
  food: number;
  speciesCount: number;
  maxGeneration: number;
  avgHiddenNodes: number;
}

export interface SpeciesLineageNode {
  id: number;
  role: CreatureRole;
  parentSpeciesId: number | null;
  originTick: number;
  extinctTick: number | null;
  memberCount: number;
  peakPopulation: number;
  bestFitness: number;
  representativeMorph: CreatureMorph;
  colorHex: string;
  championCreatureId: number | null;
}

export interface BrainNodeSnapshot {
  id: number;
  type: "input" | "bias" | "hidden" | "output";
  layer: number;
  activation: number;
  label?: string;
}

export interface BrainConnectionSnapshot {
  innovation: number;
  inNode: number;
  outNode: number;
  weight: number;
  enabled: boolean;
}

export interface InspectedCreatureSnapshot {
  id: number;
  role: CreatureRole;
  morph: CreatureMorph;
  morphName: string;
  speciesId: number;
  colorHex: string;
  alive: boolean;
  sleeping: boolean;
  generation: number;
  age: number;
  energy: number;
  maxEnergy: number;
  speed: number;
  fitness: number;
  offspringCount: number;
  fallbackCreatureId: number | null;
  x: number;
  y: number;
  z: number;
  nodes: BrainNodeSnapshot[];
  connections: BrainConnectionSnapshot[];
}

export interface EcosystemStats {
  tick: number;
  simTime: number;
  herbivores: number;
  predators: number;
  totalCreatures: number;
  sleepingCount: number;
  foodCount: number;
  speciesCount: number;
  herbivoreSpecies: number;
  predatorSpecies: number;
  maxGeneration: number;
  avgHiddenNodes: number;
  births: number;
  deaths: number;
  climate: ClimateState;
  history: PopulationSample[];
  lineage: SpeciesLineageNode[];
}

export type WorkerInMessage =
  | {
      type: "init";
      seed: number;
      prewarmTicks?: number;
      daylight?: number;
      initialClimate?: Exclude<CatastropheType, "none">;
    }
  | { type: "reset"; seed: number; prewarmTicks?: number; daylight?: number }
  | { type: "setPaused"; paused: boolean }
  | { type: "setSpeed"; speed: SimSpeed }
  | { type: "setDaylight"; daylight: number }
  | { type: "triggerCatastrophe"; kind: Exclude<CatastropheType, "none">; x?: number; z?: number }
  | { type: "clearCatastrophe" }
  | { type: "selectCreature"; creatureId: number | null }
  | { type: "selectSpeciesChampion"; speciesId: number }
  | { type: "selectTopChampion" };

export type WorkerOutMessage = {
  type: "snapshot";
  creatures: Float32Array;
  creatureCount: number;
  food: Float32Array;
  foodCount: number;
  stats: EcosystemStats;
  inspected: InspectedCreatureSnapshot | null;
};
