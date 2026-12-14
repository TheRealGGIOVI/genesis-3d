import { describe, expect, it } from "vitest";
import {
  cloneGenome,
  compatibilityDistance,
  compileGenome,
  createMinimalGenome,
  crossover,
  evaluateCompiled,
  evaluateNetwork,
  InnovationTracker,
  mutateAddConnection,
  mutateAddNode,
  speciate,
} from "../src/sim/neat";
import { Mulberry32 } from "../src/sim/prng";

describe("Pure NEAT Neuroevolution Engine", () => {
  it("assigns deterministic, deduplicated innovation numbers for identical topological edits", () => {
    const tracker = new InnovationTracker();
    const inv1 = tracker.getConnectionInnovation(1, 5);
    const inv2 = tracker.getConnectionInnovation(1, 5);
    const inv3 = tracker.getConnectionInnovation(2, 5);

    expect(inv1).toBe(inv2);
    expect(inv3).toBe(inv1 + 1);
  });

  it("evaluates minimal feed-forward genomes deterministically with live node activations", () => {
    const rng = new Mulberry32(42);
    const tracker = new InnovationTracker();
    const genome = createMinimalGenome(6, 3, tracker, rng);

    const out1 = evaluateNetwork(genome, [0.5, -0.3, 0.9, 0.1, -0.8, 0.2]);
    const out2 = evaluateNetwork(genome, [0.5, -0.3, 0.9, 0.1, -0.8, 0.2]);

    expect(out1.outputs).toHaveLength(3);
    expect(out1.outputs).toEqual(out2.outputs);
    for (const v of out1.outputs) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(out1.activations.size).toBe(genome.nodes.length);
  });

  it("splits an enabled connection cleanly on mutateAddNode and keeps topology acyclic on mutateAddConnection", () => {
    const rng = new Mulberry32(1337);
    const tracker = new InnovationTracker();
    const genome = createMinimalGenome(4, 2, tracker, rng);

    const beforeNodes = genome.nodes.length;
    const added = mutateAddNode(genome, tracker, rng);
    expect(added).toBe(true);
    expect(genome.nodes.length).toBe(beforeNodes + 1);

    const disabledEdges = genome.connections.filter((c) => !c.enabled);
    expect(disabledEdges.length).toBe(1);

    const hiddenNode = genome.nodes[genome.nodes.length - 1];
    expect(hiddenNode.type).toBe("hidden");
    expect(hiddenNode.layer).toBeGreaterThan(0);
    expect(hiddenNode.layer).toBeLessThan(1);

    const incomingToHidden = genome.connections.find(
      (c) => c.enabled && c.inNode === disabledEdges[0].inNode && c.outNode === hiddenNode.id,
    );
    const outgoingFromHidden = genome.connections.find(
      (c) => c.enabled && c.inNode === hiddenNode.id && c.outNode === disabledEdges[0].outNode,
    );
    expect(incomingToHidden?.weight).toBe(1.0);
    expect(outgoingFromHidden?.weight).toBe(disabledEdges[0].weight);

    // Repeated structural connection mutations must never introduce backward layer edges
    for (let i = 0; i < 15; i++) {
      mutateAddConnection(genome, tracker, rng);
    }
    const layerMap = new Map(genome.nodes.map((n) => [n.id, n.layer]));
    for (const c of genome.connections) {
      expect(layerMap.get(c.inNode)!).toBeLessThan(layerMap.get(c.outNode)!);
    }

    const res = evaluateNetwork(genome, [0.2, 0.7, -0.4, 0.9]);
    expect(res.outputs).toHaveLength(2);
    expect(res.outputs.every(Number.isFinite)).toBe(true);
  });

  it("computes compatibility distance, performs fitter-biased crossover, and speciates distinct topologies", () => {
    const rng = new Mulberry32(555);
    const tracker = new InnovationTracker();

    const parentA = createMinimalGenome(5, 2, tracker, rng);
    const parentB = cloneGenome(parentA);
    parentA.fitness = 18;
    parentB.fitness = 9;

    // Diverge parentA structurally and by weight
    mutateAddNode(parentA, tracker, rng);
    mutateAddNode(parentA, tracker, rng);
    mutateAddConnection(parentA, tracker, rng);
    for (const conn of parentA.connections) {
      conn.weight += 1.25;
    }

    expect(compatibilityDistance(parentA, cloneGenome(parentA))).toBe(0);
    const dist = compatibilityDistance(parentA, parentB);
    expect(dist).toBeGreaterThan(0.5);

    const child = crossover(parentA, parentB, rng);
    expect(child.connections.length).toBeGreaterThanOrEqual(parentB.connections.length);

    const species = speciate([parentA, cloneGenome(parentA), parentB], [], tracker, 0.8);
    expect(species.length).toBeGreaterThanOrEqual(2);
    const totalMembers = species.reduce((acc, sp) => acc + sp.members.length, 0);
    expect(totalMembers).toBe(3);
  });

  it("evaluates compiled zero-allocation networks identically to evaluateNetwork across mutated topologies", () => {
    const rng = new Mulberry32(9001);
    const tracker = new InnovationTracker();

    const minimal = createMinimalGenome(10, 3, tracker, rng);
    const mutated = cloneGenome(minimal, 2);
    for (let i = 0; i < 6; i++) {
      mutateAddNode(mutated, tracker, rng);
      mutateAddConnection(mutated, tracker, rng);
    }

    const inputs = [0.65, -0.4, 0.22, -1, 1, -0.5, 0.88, -0.32, 0.91, -0.15];
    const out = new Float32Array(3);

    for (const genome of [minimal, mutated]) {
      const ref = evaluateNetwork(genome, inputs);
      const compiled = compileGenome(genome);
      evaluateCompiled(compiled, inputs, out);

      expect(out.length).toBe(ref.outputs.length);
      for (let i = 0; i < ref.outputs.length; i++) {
        expect(out[i]).toBeCloseTo(ref.outputs[i], 6);
      }
    }
  });
});
