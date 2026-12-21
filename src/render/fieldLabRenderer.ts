/** Lightweight 3D overlays for Field Lab brush reticle, beacons, vision rays & migration trails. */

import * as THREE from "three";
import {
  CREATURE_STRIDE,
  type FieldTool,
  type InspectedCreatureSnapshot,
  type WorldBeacon,
} from "../sim/ecosystemTypes";

const MAX_BEACONS = 6;
const MAX_VISION_RAYS = 5;
const TRAIL_POINTS_PER_CREATURE = 14;
const MAX_TRAIL_SEGMENTS = 1600;

const TOOL_COLORS: Record<FieldTool, number> = {
  inspect: 0x5eead4,
  raise: 0x38bdf8,
  lower: 0x0ea5e9,
  food: 0x4ade80,
  oasis: 0x10b981,
  spawn: 0xfbbf24,
  lure: 0x4ecdc4,
  hazard: 0xfb7185,
};

interface TrailHistory {
  points: Float32Array;
  count: number;
  head: number;
  r: number;
  g: number;
  b: number;
}

export class FieldLabRenderer {
  readonly group = new THREE.Group();

  private readonly brushRing: THREE.Mesh;
  private readonly brushMat: THREE.MeshBasicMaterial;

  private readonly beaconGroups: THREE.Group[] = [];
  private readonly beaconMats: THREE.MeshBasicMaterial[] = [];

  private readonly visionLines: THREE.LineSegments;
  private readonly visionGeo: THREE.BufferGeometry;
  private readonly visionMat: THREE.LineBasicMaterial;
  private visionEnabled = true;

  private readonly trailLines: THREE.LineSegments;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.LineBasicMaterial;
  private trailsEnabled = false;
  private trailSampleAccum = 0;
  private readonly trails = new Map<number, TrailHistory>();

  constructor() {
    // 1. 3D brush reticle ring
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.brushMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.brushRing = new THREE.Mesh(ringGeo, this.brushMat);
    this.brushRing.visible = false;
    this.brushRing.renderOrder = 4;

    // 2. Active beacons pool (ring + light spire)
    const bRingGeo = new THREE.RingGeometry(0.75, 1.0, 32);
    bRingGeo.rotateX(-Math.PI / 2);
    const spireGeo = new THREE.CylinderGeometry(0.08, 0.24, 5.2, 8, 1, true);
    spireGeo.translate(0, 2.6, 0);

    for (let i = 0; i < MAX_BEACONS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4ecdc4,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(bRingGeo, mat);
      rMesh.scale.setScalar(2.4);
      const sMesh = new THREE.Mesh(spireGeo, mat);
      g.add(rMesh, sMesh);
      this.beaconGroups.push(g);
      this.beaconMats.push(mat);
      this.group.add(g);
    }

    // 3. Sensory vision rays for selected dinosaur (1 draw call only when selected)
    const vPos = new Float32Array(MAX_VISION_RAYS * 6);
    const vCol = new Float32Array(MAX_VISION_RAYS * 6);
    this.visionGeo = new THREE.BufferGeometry();
    this.visionGeo.setAttribute("position", new THREE.BufferAttribute(vPos, 3));
    this.visionGeo.setAttribute("color", new THREE.BufferAttribute(vCol, 3));
    this.visionGeo.setDrawRange(0, 0);
    this.visionMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.visionLines = new THREE.LineSegments(this.visionGeo, this.visionMat);
    this.visionLines.frustumCulled = false;
    this.visionLines.renderOrder = 6;
    this.visionLines.visible = false;

    // 4. Migration trails (1 draw call only when enabled)
    const tPos = new Float32Array(MAX_TRAIL_SEGMENTS * 6);
    const tCol = new Float32Array(MAX_TRAIL_SEGMENTS * 6);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3));
    this.trailGeo.setAttribute("color", new THREE.BufferAttribute(tCol, 3));
    this.trailGeo.setDrawRange(0, 0);
    this.trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.trailLines = new THREE.LineSegments(this.trailGeo, this.trailMat);
    this.trailLines.frustumCulled = false;
    this.trailLines.visible = false;

    this.group.add(this.brushRing, this.visionLines, this.trailLines);
  }

  setBrushState(
    tool: FieldTool,
    radius: number,
    hitPos: THREE.Vector3 | null,
  ): void {
    if (tool === "inspect" || !hitPos) {
      this.brushRing.visible = false;
      return;
    }
    this.brushRing.visible = true;
    this.brushRing.position.set(hitPos.x, hitPos.y + 0.25, hitPos.z);
    const scale = tool === "spawn" ? 2.2 : tool === "lure" || tool === "hazard" ? 3.0 : radius;
    this.brushRing.scale.setScalar(scale);
    this.brushMat.color.setHex(TOOL_COLORS[tool]);
  }

  setVisionEnabled(enabled: boolean): void {
    this.visionEnabled = enabled;
    if (!enabled) this.visionLines.visible = false;
  }

  setTrailsEnabled(enabled: boolean): void {
    this.trailsEnabled = enabled;
    this.trailLines.visible = enabled;
    if (!enabled) {
      this.trailGeo.setDrawRange(0, 0);
    }
  }

  recordTrailSnapshot(creaturesBuf: Float32Array, creatureCount: number, dtSec: number): void {
    this.trailSampleAccum += dtSec;
    if (this.trailSampleAccum < 0.35) return;
    this.trailSampleAccum = 0;

    const alive = new Set<number>();
    for (let i = 0; i < creatureCount; i++) {
      const base = i * CREATURE_STRIDE;
      const id = creaturesBuf[base];
      const x = creaturesBuf[base + 2];
      const y = creaturesBuf[base + 3] + 0.35;
      const z = creaturesBuf[base + 4];
      const r = creaturesBuf[base + 12];
      const g = creaturesBuf[base + 13];
      const b = creaturesBuf[base + 14];
      alive.add(id);

      let entry = this.trails.get(id);
      if (!entry) {
        entry = {
          points: new Float32Array(TRAIL_POINTS_PER_CREATURE * 3),
          count: 0,
          head: 0,
          r,
          g,
          b,
        };
        this.trails.set(id, entry);
      } else {
        entry.r = r;
        entry.g = g;
        entry.b = b;
      }

      const writeIdx = entry.head * 3;
      entry.points[writeIdx] = x;
      entry.points[writeIdx + 1] = y;
      entry.points[writeIdx + 2] = z;
      entry.head = (entry.head + 1) % TRAIL_POINTS_PER_CREATURE;
      if (entry.count < TRAIL_POINTS_PER_CREATURE) entry.count++;
    }

    for (const id of this.trails.keys()) {
      if (!alive.has(id)) this.trails.delete(id);
    }

    if (this.trailsEnabled) {
      this.rebuildTrailGeometry();
    }
  }

  private rebuildTrailGeometry(): void {
    const posAttr = this.trailGeo.getAttribute("position") as THREE.BufferAttribute;
    const colAttr = this.trailGeo.getAttribute("color") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    let seg = 0;
    for (const tr of this.trails.values()) {
      if (tr.count < 2) continue;
      for (let i = 0; i < tr.count - 1 && seg < MAX_TRAIL_SEGMENTS; i++) {
        const idxA = ((tr.head - tr.count + i + TRAIL_POINTS_PER_CREATURE * 2) % TRAIL_POINTS_PER_CREATURE) * 3;
        const idxB = ((tr.head - tr.count + i + 1 + TRAIL_POINTS_PER_CREATURE * 2) % TRAIL_POINTS_PER_CREATURE) * 3;
        const out = seg * 6;
        posArr[out] = tr.points[idxA];
        posArr[out + 1] = tr.points[idxA + 1];
        posArr[out + 2] = tr.points[idxA + 2];
        posArr[out + 3] = tr.points[idxB];
        posArr[out + 4] = tr.points[idxB + 1];
        posArr[out + 5] = tr.points[idxB + 2];

        const fadeA = (i + 1) / tr.count;
        const fadeB = (i + 2) / tr.count;
        colArr[out] = tr.r * fadeA;
        colArr[out + 1] = tr.g * fadeA;
        colArr[out + 2] = tr.b * fadeA;
        colArr[out + 3] = tr.r * fadeB;
        colArr[out + 4] = tr.g * fadeB;
        colArr[out + 5] = tr.b * fadeB;
        seg++;
      }
    }

    this.trailGeo.setDrawRange(0, seg * 2);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  update(
    elapsed: number,
    beacons: readonly WorldBeacon[],
    inspected: InspectedCreatureSnapshot | null,
    liveCreaturePos: THREE.Vector3 | null,
  ): void {
    // Pulse brush ring subtly
    if (this.brushRing.visible) {
      this.brushMat.opacity = 0.65 + 0.22 * Math.sin(elapsed * 5.0);
    }

    // Update active beacons
    for (let i = 0; i < MAX_BEACONS; i++) {
      const b = beacons[i];
      const g = this.beaconGroups[i];
      if (!b) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(b.x, b.y + 0.15, b.z);
      const pulse = 1 + 0.16 * Math.sin(elapsed * 4.2 + b.id);
      g.children[0].scale.setScalar(2.1 * pulse);
      this.beaconMats[i].color.setHex(b.kind === "lure" ? 0x4ecdc4 : 0xfb7185);
      this.beaconMats[i].opacity = Math.min(0.75, 0.35 + (b.remainingSec / 30) * 0.4);
    }

    // Update sensory vision rays for inspected creature
    if (this.visionEnabled && inspected && inspected.alive && liveCreaturePos) {
      const posAttr = this.visionGeo.getAttribute("position") as THREE.BufferAttribute;
      const colAttr = this.visionGeo.getAttribute("color") as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Float32Array;
      const ox = liveCreaturePos.x;
      const oy = liveCreaturePos.y + 0.9;
      const oz = liveCreaturePos.z;

      let rayIdx = 0;
      const pushRay = (tx: number, ty: number, tz: number, r: number, g: number, b: number) => {
        if (rayIdx >= MAX_VISION_RAYS) return;
        const off = rayIdx * 6;
        posArr[off] = ox;
        posArr[off + 1] = oy;
        posArr[off + 2] = oz;
        posArr[off + 3] = tx;
        posArr[off + 4] = ty;
        posArr[off + 5] = tz;
        colArr[off] = r;
        colArr[off + 1] = g;
        colArr[off + 2] = b;
        colArr[off + 3] = r;
        colArr[off + 4] = g;
        colArr[off + 5] = b;
        rayIdx++;
      };

      for (const p of inspected.sensors.waterProbes) {
        if (p.blocked) {
          pushRay(p.x, Math.max(0.25, p.y + 0.4), p.z, 0.96, 0.62, 0.04); // amber coastal warning
        } else {
          pushRay(p.x, p.y + 0.4, p.z, 0.37, 0.92, 0.83); // soft mint safe whisker
        }
      }

      if (inspected.sensors.targetPos) {
        const tp = inspected.sensors.targetPos;
        pushRay(tp.x, tp.y + 0.7, tp.z, 0.22, 0.74, 0.97); // crisp cyan target sightline
      }
      if (inspected.sensors.threatPos) {
        const th = inspected.sensors.threatPos;
        pushRay(th.x, th.y + 0.85, th.z, 0.98, 0.44, 0.52); // crisp coral threat sightline
      }

      this.visionGeo.setDrawRange(0, rayIdx * 2);
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      this.visionLines.visible = rayIdx > 0;
    } else {
      this.visionLines.visible = false;
    }
  }

  reset(): void {
    this.trails.clear();
    this.trailGeo.setDrawRange(0, 0);
    this.visionLines.visible = false;
    for (const g of this.beaconGroups) g.visible = false;
  }

  dispose(): void {
    this.brushRing.geometry.dispose();
    this.brushMat.dispose();
    for (const g of this.beaconGroups) {
      g.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
    }
    for (const m of this.beaconMats) m.dispose();
    this.visionGeo.dispose();
    this.visionMat.dispose();
    this.trailGeo.dispose();
    this.trailMat.dispose();
  }
}
