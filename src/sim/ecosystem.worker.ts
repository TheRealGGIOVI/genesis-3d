/** Dedicated module Web Worker running deterministic 30Hz NEAT ecosystem, circadian & climate logic. */

import { EcosystemWorld } from "./ecosystem";
import type { CatastropheType, SimSpeed, WorkerInMessage, WorkerOutMessage } from "./ecosystemTypes";
import { generateIsland } from "./terrain";

interface WorkerScope {
  postMessage: (msg: WorkerOutMessage, transfer?: Transferable[]) => void;
  onmessage: ((ev: MessageEvent<WorkerInMessage>) => void) | null;
}

const ctx = self as unknown as WorkerScope;

let world: EcosystemWorld | null = null;
let paused = false;
let speed: SimSpeed = 1;
let selectedCreatureId: number | null = null;
let intervalId: ReturnType<typeof setInterval> | null = null;

function emitSnapshot(): void {
  if (!world) return;
  const snap = world.exportSnapshot();
  const inspected =
    selectedCreatureId !== null ? world.inspectCreature(selectedCreatureId) : null;
  ctx.postMessage(
    {
      type: "snapshot",
      creatures: snap.creatures,
      creatureCount: snap.creatureCount,
      food: snap.food,
      foodCount: snap.foodCount,
      stats: snap.stats,
      inspected,
    },
    [snap.creatures.buffer, snap.food.buffer],
  );
}

function initializeWorld(
  seed: number,
  prewarmTicks = 60,
  daylight = 1.0,
  initialClimate?: Exclude<CatastropheType, "none">,
): void {
  selectedCreatureId = null;
  const terrain = generateIsland(seed);
  world = new EcosystemWorld(terrain, seed);
  world.setDaylight(daylight);
  if (initialClimate) {
    world.triggerCatastrophe(initialClimate);
  }
  if (prewarmTicks > 0) {
    world.stepMany(prewarmTicks, 1 / 30);
  }
  emitSnapshot();
}

function ensureLoop(): void {
  if (intervalId !== null) return;
  intervalId = setInterval(() => {
    if (paused || !world) return;
    world.stepMany(speed, 1 / 30);
    emitSnapshot();
  }, 33);
}

ctx.onmessage = (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;
  if (msg.type === "init") {
    initializeWorld(msg.seed, msg.prewarmTicks ?? 60, msg.daylight ?? 1.0, msg.initialClimate);
    ensureLoop();
  } else if (msg.type === "reset") {
    initializeWorld(msg.seed, msg.prewarmTicks ?? 60, msg.daylight ?? 1.0);
    ensureLoop();
  } else if (msg.type === "setPaused") {
    paused = msg.paused;
  } else if (msg.type === "setSpeed") {
    speed = msg.speed;
  } else if (msg.type === "setDaylight") {
    world?.setDaylight(msg.daylight);
  } else if (msg.type === "triggerCatastrophe") {
    world?.triggerCatastrophe(msg.kind, msg.x, msg.z);
    emitSnapshot();
  } else if (msg.type === "clearCatastrophe") {
    world?.clearCatastrophe();
    emitSnapshot();
  } else if (msg.type === "selectCreature") {
    selectedCreatureId = msg.creatureId;
    emitSnapshot();
  } else if (msg.type === "selectSpeciesChampion") {
    selectedCreatureId = world?.getSpeciesChampionId(msg.speciesId) ?? null;
    emitSnapshot();
  } else if (msg.type === "selectTopChampion") {
    selectedCreatureId = world?.getTopChampionId() ?? null;
    emitSnapshot();
  }
};
