/** Dedicated module Web Worker running deterministic 30Hz NEAT ecosystem physics & inference. */

import { EcosystemWorld } from "./ecosystem";
import type { SimSpeed, WorkerInMessage, WorkerOutMessage } from "./ecosystemTypes";
import { generateIsland } from "./terrain";

interface WorkerScope {
  postMessage: (msg: WorkerOutMessage, transfer?: Transferable[]) => void;
  onmessage: ((ev: MessageEvent<WorkerInMessage>) => void) | null;
}

const ctx = self as unknown as WorkerScope;

let world: EcosystemWorld | null = null;
let paused = false;
let speed: SimSpeed = 1;
let intervalId: ReturnType<typeof setInterval> | null = null;

function emitSnapshot(): void {
  if (!world) return;
  const snap = world.exportSnapshot();
  ctx.postMessage(
    {
      type: "snapshot",
      creatures: snap.creatures,
      creatureCount: snap.creatureCount,
      food: snap.food,
      foodCount: snap.foodCount,
      stats: snap.stats,
    },
    [snap.creatures.buffer, snap.food.buffer],
  );
}

function initializeWorld(seed: number, prewarmTicks = 60): void {
  const terrain = generateIsland(seed);
  world = new EcosystemWorld(terrain, seed);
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
  if (msg.type === "init" || msg.type === "reset") {
    initializeWorld(msg.seed, msg.prewarmTicks ?? 60);
    ensureLoop();
  } else if (msg.type === "setPaused") {
    paused = msg.paused;
  } else if (msg.type === "setSpeed") {
    speed = msg.speed;
  }
};
