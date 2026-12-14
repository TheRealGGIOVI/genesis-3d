/** Shared binary buffer layout and Web Worker protocol types for the Genesis 3D ecosystem. */

export const CREATURE_STRIDE = 13;
export const FOOD_STRIDE = 5;

export type CreatureRole = "herbivore" | "predator";
export type SimSpeed = 1 | 2 | 4;

export interface PopulationSample {
  tick: number;
  herbivores: number;
  predators: number;
  food: number;
  speciesCount: number;
  maxGeneration: number;
  avgHiddenNodes: number;
}

export interface EcosystemStats {
  tick: number;
  simTime: number;
  herbivores: number;
  predators: number;
  totalCreatures: number;
  foodCount: number;
  speciesCount: number;
  herbivoreSpecies: number;
  predatorSpecies: number;
  maxGeneration: number;
  avgHiddenNodes: number;
  births: number;
  deaths: number;
  history: PopulationSample[];
}

export type WorkerInMessage =
  | { type: "init"; seed: number; prewarmTicks?: number }
  | { type: "reset"; seed: number; prewarmTicks?: number }
  | { type: "setPaused"; paused: boolean }
  | { type: "setSpeed"; speed: SimSpeed };

export type WorkerOutMessage = {
  type: "snapshot";
  creatures: Float32Array;
  creatureCount: number;
  food: Float32Array;
  foodCount: number;
  stats: EcosystemStats;
};
