/** Pure TypeScript NEAT (NeuroEvolution of Augmenting Topologies) implementation. */

import { Mulberry32 } from "./prng";

export type NodeType = "input" | "bias" | "hidden" | "output";

export interface NodeGene {
  id: number;
  type: NodeType;
  layer: number; // Strictly in [0, 1] so layer ordering preserves acyclic DAG evaluation
}

export interface ConnectionGene {
  innovation: number;
  inNode: number;
  outNode: number;
  weight: number;
  enabled: boolean;
}

export interface NeatGenome {
  id: number;
  nodes: NodeGene[];
  connections: ConnectionGene[];
  fitness: number;
  speciesId: number;
}

export interface Species {
  id: number;
  representative: NeatGenome;
  members: NeatGenome[];
  bestFitness: number;
  stagnantGenerations: number;
}

export interface EvaluationResult {
  outputs: number[];
  activations: Map<number, number>;
}

export class InnovationTracker {
  private nextInnovation = 1;
  private nextNodeId = 1000;
  private readonly edgeCache = new Map<string, number>();
  private readonly splitCache = new Map<number, number>();

  /** Reserve sequential node IDs cleanly outside input/output ranges. */
  reserveBaseNodeIds(count: number): void {
    if (this.nextNodeId <= count) {
      this.nextNodeId = count + 1;
    }
  }

  getConnectionInnovation(inNode: number, outNode: number): number {
    const key = `${inNode}->${outNode}`;
    const existing = this.edgeCache.get(key);
    if (existing !== undefined) return existing;
    const inv = this.nextInnovation++;
    this.edgeCache.set(key, inv);
    return inv;
  }

  getSplitNodeId(splitInnovation: number): number {
    const existing = this.splitCache.get(splitInnovation);
    if (existing !== undefined) return existing;
    const nodeId = this.nextNodeId++;
    this.splitCache.set(splitInnovation, nodeId);
    return nodeId;
  }
}

export function createMinimalGenome(
  inputCount: number,
  outputCount: number,
  tracker: InnovationTracker,
  rng: Mulberry32,
  genomeId = 0,
): NeatGenome {
  tracker.reserveBaseNodeIds(inputCount + 1 + outputCount);
  const nodes: NodeGene[] = [];

  for (let i = 0; i < inputCount; i++) {
    nodes.push({ id: i, type: "input", layer: 0.0 });
  }
  const biasId = inputCount;
  nodes.push({ id: biasId, type: "bias", layer: 0.0 });

  const firstOutputId = inputCount + 1;
  for (let o = 0; o < outputCount; o++) {
    nodes.push({ id: firstOutputId + o, type: "output", layer: 1.0 });
  }

  const connections: ConnectionGene[] = [];
  for (let i = 0; i <= inputCount; i++) {
    for (let o = 0; o < outputCount; o++) {
      const outId = firstOutputId + o;
      connections.push({
        innovation: tracker.getConnectionInnovation(i, outId),
        inNode: i,
        outNode: outId,
        weight: rng.range(-1.1, 1.1),
        enabled: true,
      });
    }
  }

  return {
    id: genomeId,
    nodes,
    connections,
    fitness: 0,
    speciesId: 0,
  };
}

export function cloneGenome(genome: NeatGenome, newId?: number): NeatGenome {
  return {
    id: newId ?? genome.id,
    nodes: genome.nodes.map((n) => ({ ...n })),
    connections: genome.connections.map((c) => ({ ...c })),
    fitness: genome.fitness,
    speciesId: genome.speciesId,
  };
}

export function mutateWeights(
  genome: NeatGenome,
  rng: Mulberry32,
  perturbRate = 0.85,
  perturbSigma = 0.25,
): void {
  for (const conn of genome.connections) {
    if (rng.next() < perturbRate) {
      if (rng.next() < 0.9) {
        conn.weight = Math.max(-4.5, Math.min(4.5, conn.weight + rng.gaussian() * perturbSigma));
      } else {
        conn.weight = rng.range(-2.2, 2.2);
      }
    }
  }
}

export function mutateAddConnection(
  genome: NeatGenome,
  tracker: InnovationTracker,
  rng: Mulberry32,
): boolean {
  const existing = new Set(genome.connections.map((c) => `${c.inNode}->${c.outNode}`));
  const candidates: Array<[NodeGene, NodeGene]> = [];

  for (const src of genome.nodes) {
    if (src.type === "output") continue;
    for (const dst of genome.nodes) {
      if (dst.type === "input" || dst.type === "bias") continue;
      if (src.layer >= dst.layer) continue;
      if (existing.has(`${src.id}->${dst.id}`)) continue;
      candidates.push([src, dst]);
    }
  }

  if (candidates.length === 0) return false;
  const [src, dst] = candidates[rng.int(0, candidates.length - 1)];
  genome.connections.push({
    innovation: tracker.getConnectionInnovation(src.id, dst.id),
    inNode: src.id,
    outNode: dst.id,
    weight: rng.range(-1.4, 1.4),
    enabled: true,
  });
  return true;
}

export function mutateAddNode(
  genome: NeatGenome,
  tracker: InnovationTracker,
  rng: Mulberry32,
): boolean {
  const enabled = genome.connections.filter((c) => c.enabled);
  if (enabled.length === 0) return false;

  const target = enabled[rng.int(0, enabled.length - 1)];
  const layerMap = new Map(genome.nodes.map((n) => [n.id, n.layer]));
  const inLayer = layerMap.get(target.inNode);
  const outLayer = layerMap.get(target.outNode);
  if (inLayer === undefined || outLayer === undefined || outLayer - inLayer < 1e-4) {
    return false;
  }

  target.enabled = false;
  const splitId = tracker.getSplitNodeId(target.innovation);
  if (!genome.nodes.some((n) => n.id === splitId)) {
    genome.nodes.push({
      id: splitId,
      type: "hidden",
      layer: 0.5 * (inLayer + outLayer),
    });
  }

  genome.connections.push(
    {
      innovation: tracker.getConnectionInnovation(target.inNode, splitId),
      inNode: target.inNode,
      outNode: splitId,
      weight: 1.0,
      enabled: true,
    },
    {
      innovation: tracker.getConnectionInnovation(splitId, target.outNode),
      inNode: splitId,
      outNode: target.outNode,
      weight: target.weight,
      enabled: true,
    },
  );
  return true;
}

export function mutateGenome(
  genome: NeatGenome,
  tracker: InnovationTracker,
  rng: Mulberry32,
): void {
  mutateWeights(genome, rng);
  if (rng.next() < 0.08) mutateAddConnection(genome, tracker, rng);
  if (rng.next() < 0.04) mutateAddNode(genome, tracker, rng);
}

export function compatibilityDistance(
  a: NeatGenome,
  b: NeatGenome,
  c1 = 1.0,
  c2 = 1.0,
  c3 = 0.4,
): number {
  const mapA = new Map(a.connections.map((c) => [c.innovation, c]));
  const mapB = new Map(b.connections.map((c) => [c.innovation, c]));

  let maxInvA = 0;
  for (const c of a.connections) if (c.innovation > maxInvA) maxInvA = c.innovation;
  let maxInvB = 0;
  for (const c of b.connections) if (c.innovation > maxInvB) maxInvB = c.innovation;

  const allInnovations = new Set<number>([...mapA.keys(), ...mapB.keys()]);
  let matching = 0;
  let weightDiff = 0;
  let disjoint = 0;
  let excess = 0;

  for (const inv of allInnovations) {
    const ga = mapA.get(inv);
    const gb = mapB.get(inv);
    if (ga && gb) {
      matching++;
      weightDiff += Math.abs(ga.weight - gb.weight);
    } else if ((ga && inv > maxInvB) || (gb && inv > maxInvA)) {
      excess++;
    } else {
      disjoint++;
    }
  }

  const n = Math.max(a.connections.length, b.connections.length, 1);
  const norm = n < 20 ? 1 : n;
  const avgWeightDiff = matching > 0 ? weightDiff / matching : 0;
  return (c1 * excess) / norm + (c2 * disjoint) / norm + c3 * avgWeightDiff;
}

export function crossover(parentA: NeatGenome, parentB: NeatGenome, rng: Mulberry32, childId = 0): NeatGenome {
  const fitter = parentA.fitness >= parentB.fitness ? parentA : parentB;
  const other = fitter === parentA ? parentB : parentA;

  const otherMap = new Map(other.connections.map((c) => [c.innovation, c]));
  const childConnections: ConnectionGene[] = [];

  for (const conn of fitter.connections) {
    const match = otherMap.get(conn.innovation);
    if (match) {
      const picked = rng.next() < 0.5 ? conn : match;
      const reenable = !conn.enabled || !match.enabled ? rng.next() >= 0.75 : true;
      childConnections.push({ ...picked, enabled: picked.enabled || reenable });
    } else {
      childConnections.push({ ...conn });
    }
  }

  const nodeMap = new Map<number, NodeGene>();
  for (const n of fitter.nodes) {
    nodeMap.set(n.id, { ...n });
  }
  for (const conn of childConnections) {
    if (!nodeMap.has(conn.inNode)) {
      const n = other.nodes.find((x) => x.id === conn.inNode);
      if (n) nodeMap.set(n.id, { ...n });
    }
    if (!nodeMap.has(conn.outNode)) {
      const n = other.nodes.find((x) => x.id === conn.outNode);
      if (n) nodeMap.set(n.id, { ...n });
    }
  }

  return {
    id: childId,
    nodes: [...nodeMap.values()],
    connections: childConnections,
    fitness: 0,
    speciesId: fitter.speciesId,
  };
}

export function speciate(
  population: NeatGenome[],
  previousSpecies: Species[],
  _tracker: InnovationTracker,
  threshold = 2.4,
): Species[] {
  const nextSpecies: Species[] = previousSpecies.map((sp) => ({
    ...sp,
    members: [],
  }));
  let nextSpeciesId =
    previousSpecies.reduce((maxId, sp) => Math.max(maxId, sp.id), 0) + 1;

  for (const genome of population) {
    let matched: Species | undefined;
    for (const sp of nextSpecies) {
      if (compatibilityDistance(genome, sp.representative) <= threshold) {
        matched = sp;
        break;
      }
    }
    if (matched) {
      genome.speciesId = matched.id;
      matched.members.push(genome);
    } else {
      const spId = nextSpeciesId++;
      genome.speciesId = spId;
      nextSpecies.push({
        id: spId,
        representative: cloneGenome(genome),
        members: [genome],
        bestFitness: genome.fitness,
        stagnantGenerations: 0,
      });
    }
  }

  return nextSpecies
    .filter((sp) => sp.members.length > 0)
    .map((sp) => {
      const top = sp.members.reduce((best, cur) => (cur.fitness > best.fitness ? cur : best));
      const improved = top.fitness > sp.bestFitness;
      return {
        ...sp,
        representative: cloneGenome(sp.members[0]),
        bestFitness: Math.max(sp.bestFitness, top.fitness),
        stagnantGenerations: improved ? 0 : sp.stagnantGenerations + 1,
      };
    });
}

export function evaluateNetwork(genome: NeatGenome, inputs: readonly number[]): EvaluationResult {
  const activations = new Map<number, number>();
  const sortedNodes = [...genome.nodes].sort((a, b) => a.layer - b.layer || a.id - b.id);

  let inputIdx = 0;
  for (const node of sortedNodes) {
    if (node.type === "input") {
      activations.set(node.id, inputs[inputIdx++] ?? 0);
    } else if (node.type === "bias") {
      activations.set(node.id, 1.0);
    }
  }

  const incomingByNode = new Map<number, ConnectionGene[]>();
  for (const conn of genome.connections) {
    if (!conn.enabled) continue;
    let list = incomingByNode.get(conn.outNode);
    if (!list) {
      list = [];
      incomingByNode.set(conn.outNode, list);
    }
    list.push(conn);
  }

  const outputs: number[] = [];
  for (const node of sortedNodes) {
    if (node.type === "input" || node.type === "bias") continue;
    const edges = incomingByNode.get(node.id);
    let sum = 0;
    if (edges) {
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        sum += (activations.get(edge.inNode) ?? 0) * edge.weight;
      }
    }
    const act = Math.tanh(sum);
    activations.set(node.id, act);
    if (node.type === "output") {
      outputs.push(act);
    }
  }

  return { outputs, activations };
}

export interface CompiledNetwork {
  nodeCount: number;
  inputIndices: Int32Array;
  biasIndex: number;
  evalOrder: Int32Array;
  outputIndices: Int32Array;
  incomingOffsets: Int32Array;
  incomingSources: Int32Array;
  incomingWeights: Float32Array;
  activations: Float32Array;
}

/** Pre-compile a genome into flat typed arrays for zero-allocation hot-loop inference. */
export function compileGenome(genome: NeatGenome): CompiledNetwork {
  const sortedNodes = [...genome.nodes].sort((a, b) => a.layer - b.layer || a.id - b.id);
  const nodeCount = sortedNodes.length;
  const denseIndexById = new Map<number, number>();
  for (let i = 0; i < nodeCount; i++) {
    denseIndexById.set(sortedNodes[i].id, i);
  }

  const inputList: number[] = [];
  const evalList: number[] = [];
  const outputList: number[] = [];
  let biasIndex = -1;

  for (let i = 0; i < nodeCount; i++) {
    const t = sortedNodes[i].type;
    if (t === "input") {
      inputList.push(i);
    } else if (t === "bias") {
      biasIndex = i;
    } else {
      evalList.push(i);
      if (t === "output") {
        outputList.push(i);
      }
    }
  }

  const incomingByDense: Array<Array<{ src: number; w: number }>> = Array.from(
    { length: nodeCount },
    () => [],
  );
  let totalEnabled = 0;
  for (let i = 0; i < genome.connections.length; i++) {
    const conn = genome.connections[i];
    if (!conn.enabled) continue;
    const src = denseIndexById.get(conn.inNode);
    const dst = denseIndexById.get(conn.outNode);
    if (src === undefined || dst === undefined) continue;
    incomingByDense[dst].push({ src, w: conn.weight });
    totalEnabled++;
  }

  const incomingOffsets = new Int32Array(evalList.length + 1);
  const incomingSources = new Int32Array(totalEnabled);
  const incomingWeights = new Float32Array(totalEnabled);

  let cursor = 0;
  for (let eIdx = 0; eIdx < evalList.length; eIdx++) {
    incomingOffsets[eIdx] = cursor;
    const edges = incomingByDense[evalList[eIdx]];
    for (let j = 0; j < edges.length; j++) {
      incomingSources[cursor] = edges[j].src;
      incomingWeights[cursor] = edges[j].w;
      cursor++;
    }
  }
  incomingOffsets[evalList.length] = cursor;

  return {
    nodeCount,
    inputIndices: Int32Array.from(inputList),
    biasIndex,
    evalOrder: Int32Array.from(evalList),
    outputIndices: Int32Array.from(outputList),
    incomingOffsets,
    incomingSources,
    incomingWeights,
    activations: new Float32Array(nodeCount),
  };
}

/** Evaluate a compiled NEAT network with zero heap allocations. */
export function evaluateCompiled(
  net: CompiledNetwork,
  inputs: readonly number[],
  outOutputs: Float32Array,
): void {
  const acts = net.activations;
  acts.fill(0);

  for (let i = 0; i < net.inputIndices.length; i++) {
    acts[net.inputIndices[i]] = inputs[i] ?? 0;
  }
  if (net.biasIndex >= 0) {
    acts[net.biasIndex] = 1.0;
  }

  const { evalOrder, incomingOffsets, incomingSources, incomingWeights, outputIndices } = net;
  for (let eIdx = 0; eIdx < evalOrder.length; eIdx++) {
    const start = incomingOffsets[eIdx];
    const end = incomingOffsets[eIdx + 1];
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += acts[incomingSources[j]] * incomingWeights[j];
    }
    acts[evalOrder[eIdx]] = Math.tanh(sum);
  }

  for (let o = 0; o < outputIndices.length; o++) {
    outOutputs[o] = acts[outputIndices[o]];
  }
}
