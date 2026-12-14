/** 3-draw-call InstancedMesh renderer for NEAT Herbivores, Predators, and Nutrient Blooms. */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CREATURE_STRIDE, FOOD_STRIDE } from "../sim/ecosystemTypes";
import type { TerrainData } from "../sim/terrain";

export const MAX_HERBIVORES = 360;
export const MAX_PREDATORS = 140;
export const MAX_FOOD = 420;

interface VisualCreature {
  id: number;
  role: 0 | 1;
  prevX: number;
  prevZ: number;
  prevHeading: number;
  currX: number;
  currZ: number;
  currHeading: number;
  targetX: number;
  targetZ: number;
  targetHeading: number;
  turnVel: number;
  speed: number;
  scale: number;
  gaitPhase: number;
  r: number;
  g: number;
  b: number;
}

interface VisualFood {
  id: number;
  x: number;
  y: number;
  z: number;
  growth: number;
}

function normalizePart(geom: THREE.BufferGeometry, colorHex: number): THREE.BufferGeometry {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  if (nonIdx !== geom) geom.dispose();
  if (nonIdx.getAttribute("uv")) {
    nonIdx.deleteAttribute("uv");
  }
  nonIdx.computeVertexNormals();
  const count = nonIdx.attributes.position.count;
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

function createHerbivoreGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.SphereGeometry(0.42, 8, 6);
  body.scale(0.76, 0.7, 1.38);
  body.translate(0, 0.44, 0);
  parts.push(normalizePart(body, 0xf2f5f4));

  const head = new THREE.SphereGeometry(0.26, 7, 6);
  head.scale(0.85, 0.82, 1.15);
  head.translate(0, 0.62, 0.56);
  parts.push(normalizePart(head, 0xffffff));

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.065, 5, 4);
    eye.translate(side * 0.16, 0.69, 0.72);
    parts.push(normalizePart(eye, 0x1a242b));
  }

  const crest = new THREE.ConeGeometry(0.14, 0.34, 5);
  crest.rotateX(-0.32);
  crest.translate(0, 0.78, -0.05);
  parts.push(normalizePart(crest, 0xd7ebe6));

  const tail = new THREE.ConeGeometry(0.16, 0.46, 5);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0.42, -0.68);
  parts.push(normalizePart(tail, 0xd0e4df));

  for (const sx of [-0.2, 0.2]) {
    for (const sz of [-0.26, 0.26]) {
      const leg = new THREE.CylinderGeometry(0.055, 0.04, 0.28, 5);
      leg.translate(sx, 0.14, sz);
      parts.push(normalizePart(leg, 0xcad8d4));
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createPredatorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const torso = new THREE.OctahedronGeometry(0.46, 0);
  torso.scale(0.78, 0.64, 1.65);
  torso.translate(0, 0.5, 0);
  parts.push(normalizePart(torso, 0xf5eceb));

  const snout = new THREE.ConeGeometry(0.22, 0.62, 4);
  snout.rotateX(Math.PI / 2);
  snout.translate(0, 0.56, 0.88);
  parts.push(normalizePart(snout, 0xffffff));

  for (const side of [-1, 1]) {
    const spine = new THREE.ConeGeometry(0.09, 0.42, 4);
    spine.rotateX(-0.42);
    spine.translate(side * 0.09, 0.84, 0.05);
    parts.push(normalizePart(spine, 0xe0c9c6));

    const fin = new THREE.ConeGeometry(0.12, 0.48, 4);
    fin.rotateX(-Math.PI / 2);
    fin.rotateY(side * 0.48);
    fin.translate(side * 0.34, 0.46, 0.08);
    parts.push(normalizePart(fin, 0xe8d7d5));

    const eye = new THREE.BoxGeometry(0.07, 0.06, 0.12);
    eye.translate(side * 0.16, 0.64, 0.68);
    parts.push(normalizePart(eye, 0x14181c));
  }

  const rearSpine = new THREE.ConeGeometry(0.08, 0.36, 4);
  rearSpine.rotateX(-0.52);
  rearSpine.translate(0, 0.78, -0.25);
  parts.push(normalizePart(rearSpine, 0xe0c9c6));

  const tail = new THREE.ConeGeometry(0.13, 0.78, 4);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0.48, -0.98);
  parts.push(normalizePart(tail, 0xd4b8b5));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createFoodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const stem = new THREE.CylinderGeometry(0.04, 0.06, 0.34, 5);
  stem.translate(0, 0.17, 0);
  parts.push(normalizePart(stem, 0x2a6f59));

  const bud = new THREE.OctahedronGeometry(0.26, 0);
  bud.translate(0, 0.46, 0);
  parts.push(normalizePart(bud, 0xe2fff4));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function initInstancedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  castShadow: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;

  // Prime instanceColor buffer before first draw so USE_INSTANCING_COLOR compiles immediately
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < capacity; i++) {
    mesh.setColorAt(i, white);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.count = 0;
  return mesh;
}

function shortestAngleDiff(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class EcosystemRenderer {
  readonly group = new THREE.Group();

  readonly herbivoreIds = new Int32Array(MAX_HERBIVORES);
  readonly predatorIds = new Int32Array(MAX_PREDATORS);

  private readonly herbivoreMesh: THREE.InstancedMesh;
  private readonly predatorMesh: THREE.InstancedMesh;
  private readonly foodMesh: THREE.InstancedMesh;

  private readonly herbivoreGeo: THREE.BufferGeometry;
  private readonly predatorGeo: THREE.BufferGeometry;
  private readonly foodGeo: THREE.BufferGeometry;

  private readonly creatureMat: THREE.MeshStandardMaterial;
  private readonly foodMat: THREE.MeshStandardMaterial;

  private readonly visualCreatures = new Map<number, VisualCreature>();
  private readonly visualFood: VisualFood[] = [];

  private interpElapsed = 0;
  private readonly stepDuration = 1 / 30;
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.dummy.rotation.order = "YXZ";

    this.creatureMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.06,
      flatShading: true,
    });

    this.foodMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.05,
      emissive: new THREE.Color(0x3ad6b0),
      emissiveIntensity: 0.36,
      flatShading: true,
    });

    this.herbivoreGeo = createHerbivoreGeometry();
    this.predatorGeo = createPredatorGeometry();
    this.foodGeo = createFoodGeometry();

    this.herbivoreMesh = initInstancedMesh(this.herbivoreGeo, this.creatureMat, MAX_HERBIVORES, true);
    this.predatorMesh = initInstancedMesh(this.predatorGeo, this.creatureMat, MAX_PREDATORS, true);
    this.foodMesh = initInstancedMesh(this.foodGeo, this.foodMat, MAX_FOOD, false);

    this.group.add(this.herbivoreMesh, this.predatorMesh, this.foodMesh);
  }

  applySnapshot(
    creaturesBuf: Float32Array,
    creatureCount: number,
    foodBuf: Float32Array,
    foodCount: number,
  ): void {
    const aliveIds = new Set<number>();

    for (let i = 0; i < creatureCount; i++) {
      const base = i * CREATURE_STRIDE;
      const id = creaturesBuf[base];
      const role = creaturesBuf[base + 1] > 0.5 ? 1 : 0;
      const x = creaturesBuf[base + 2];
      const z = creaturesBuf[base + 4];
      const heading = creaturesBuf[base + 5];
      const speed = creaturesBuf[base + 6];
      const scale = creaturesBuf[base + 8];
      const gaitPhase = creaturesBuf[base + 9];
      const r = creaturesBuf[base + 10];
      const g = creaturesBuf[base + 11];
      const b = creaturesBuf[base + 12];

      aliveIds.add(id);
      const existing = this.visualCreatures.get(id);
      if (existing) {
        existing.prevX = existing.currX;
        existing.prevZ = existing.currZ;
        existing.prevHeading = existing.currHeading;
        existing.targetX = x;
        existing.targetZ = z;
        existing.targetHeading = heading;
        existing.turnVel = shortestAngleDiff(existing.currHeading, heading) / this.stepDuration;
        existing.speed = speed;
        existing.scale = scale;
        existing.r = r;
        existing.g = g;
        existing.b = b;
      } else {
        this.visualCreatures.set(id, {
          id,
          role,
          prevX: x,
          prevZ: z,
          prevHeading: heading,
          currX: x,
          currZ: z,
          currHeading: heading,
          targetX: x,
          targetZ: z,
          targetHeading: heading,
          turnVel: 0,
          speed,
          scale,
          gaitPhase,
          r,
          g,
          b,
        });
      }
    }

    for (const id of this.visualCreatures.keys()) {
      if (!aliveIds.has(id)) {
        this.visualCreatures.delete(id);
      }
    }

    this.visualFood.length = 0;
    const foodCap = Math.min(foodCount, MAX_FOOD);
    for (let i = 0; i < foodCap; i++) {
      const base = i * FOOD_STRIDE;
      this.visualFood.push({
        id: foodBuf[base],
        x: foodBuf[base + 1],
        y: foodBuf[base + 2],
        z: foodBuf[base + 3],
        growth: foodBuf[base + 4],
      });
    }

    this.interpElapsed = 0;
  }

  update(dt: number, elapsed: number, terrain: TerrainData): void {
    this.interpElapsed += dt;
    const alpha = Math.min(1, this.interpElapsed / this.stepDuration);

    let herbCount = 0;
    let predCount = 0;

    for (const c of this.visualCreatures.values()) {
      c.currX = c.prevX + (c.targetX - c.prevX) * alpha;
      c.currZ = c.prevZ + (c.targetZ - c.prevZ) * alpha;
      c.currHeading = c.prevHeading + shortestAngleDiff(c.prevHeading, c.targetHeading) * alpha;
      c.gaitPhase += dt * (2.5 + c.speed * 1.15);

      const groundY = terrain.sampleHeight(c.currX, c.currZ);
      const sinH = Math.sin(c.currHeading);
      const cosH = Math.cos(c.currHeading);
      const hFront = terrain.sampleHeight(c.currX + sinH * 0.6, c.currZ + cosH * 0.6);
      const hBack = terrain.sampleHeight(c.currX - sinH * 0.6, c.currZ - cosH * 0.6);
      const pitch = -Math.atan2(hFront - hBack, 1.2) * 0.65;

      const speedFactor = Math.min(1, c.speed / 5.5);
      const strideBob = Math.abs(Math.sin(c.gaitPhase)) * 0.13 * speedFactor;
      const yawWiggle = Math.sin(c.gaitPhase) * 0.08 * speedFactor;
      const bankRoll = Math.max(-0.32, Math.min(0.32, -c.turnVel * 0.08));

      this.dummy.position.set(c.currX, groundY + strideBob, c.currZ);
      this.dummy.rotation.set(pitch, c.currHeading + yawWiggle, bankRoll);
      this.dummy.scale.setScalar(c.scale);
      this.dummy.updateMatrix();

      this.tmpColor.setRGB(c.r, c.g, c.b);

      if (c.role === 0 && herbCount < MAX_HERBIVORES) {
        this.herbivoreMesh.setMatrixAt(herbCount, this.dummy.matrix);
        this.herbivoreMesh.setColorAt(herbCount, this.tmpColor);
        this.herbivoreIds[herbCount] = c.id;
        herbCount++;
      } else if (c.role === 1 && predCount < MAX_PREDATORS) {
        this.predatorMesh.setMatrixAt(predCount, this.dummy.matrix);
        this.predatorMesh.setColorAt(predCount, this.tmpColor);
        this.predatorIds[predCount] = c.id;
        predCount++;
      }
    }

    this.herbivoreMesh.count = herbCount;
    this.herbivoreMesh.instanceMatrix.needsUpdate = true;
    if (this.herbivoreMesh.instanceColor) this.herbivoreMesh.instanceColor.needsUpdate = true;

    this.predatorMesh.count = predCount;
    this.predatorMesh.instanceMatrix.needsUpdate = true;
    if (this.predatorMesh.instanceColor) this.predatorMesh.instanceColor.needsUpdate = true;

    const foodLen = this.visualFood.length;
    for (let i = 0; i < foodLen; i++) {
      const f = this.visualFood[i];
      const pulse = 1 + 0.05 * Math.sin(elapsed * 2.4 + f.id * 0.7);
      const s = (0.35 + 0.65 * f.growth) * pulse;
      this.dummy.position.set(f.x, f.y - 0.03, f.z);
      this.dummy.rotation.set(0, f.id * 1.1, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.foodMesh.setMatrixAt(i, this.dummy.matrix);

      // Seafoam sprout shifting gently toward warm sunlit amber at full bloom
      this.tmpColor.setRGB(0.32 + 0.56 * f.growth, 0.88 + 0.08 * f.growth, 0.68 - 0.25 * f.growth);
      this.foodMesh.setColorAt(i, this.tmpColor);
    }

    this.foodMesh.count = foodLen;
    this.foodMesh.instanceMatrix.needsUpdate = true;
    if (this.foodMesh.instanceColor) this.foodMesh.instanceColor.needsUpdate = true;
  }

  reset(): void {
    this.visualCreatures.clear();
    this.visualFood.length = 0;
    this.herbivoreMesh.count = 0;
    this.predatorMesh.count = 0;
    this.foodMesh.count = 0;
    this.interpElapsed = 0;
  }

  dispose(): void {
    this.herbivoreGeo.dispose();
    this.predatorGeo.dispose();
    this.foodGeo.dispose();
    this.creatureMat.dispose();
    this.foodMat.dispose();
  }
}
