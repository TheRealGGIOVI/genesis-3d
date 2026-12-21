/** Instanced low-poly conifers and coastal boulders rendered in just 2 draw calls with regrounding. */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FloraSpawn, TerrainData } from "../sim/terrain";

function createConiferGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.11, 0.16, 0.7, 6);
  trunk.translate(0, 0.35, 0);
  paintGeometry(trunk, new THREE.Color(0x4a3525));
  parts.push(trunk);

  const tier1 = new THREE.ConeGeometry(0.72, 1.15, 7);
  tier1.translate(0, 1.05, 0);
  paintGeometry(tier1, new THREE.Color(0x2d6147));
  parts.push(tier1);

  const tier2 = new THREE.ConeGeometry(0.56, 1.05, 7);
  tier2.translate(0, 1.65, 0);
  paintGeometry(tier2, new THREE.Color(0x367352));
  parts.push(tier2);

  const tier3 = new THREE.ConeGeometry(0.36, 0.85, 7);
  tier3.translate(0, 2.2, 0);
  paintGeometry(tier3, new THREE.Color(0x45875f));
  parts.push(tier3);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createBoulderGeometry(): THREE.BufferGeometry {
  const geom = new THREE.DodecahedronGeometry(0.55, 0);
  geom.scale(1.2, 0.72, 1.0);
  geom.translate(0, 0.24, 0);
  paintGeometry(geom, new THREE.Color(0x6d757a));
  return geom;
}

function paintGeometry(geom: THREE.BufferGeometry, baseColor: THREE.Color): void {
  const count = geom.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = baseColor.r;
    arr[i * 3 + 1] = baseColor.g;
    arr[i * 3 + 2] = baseColor.b;
  }
  geom.setAttribute("color", new THREE.BufferAttribute(arr, 3));
}

export interface FloraRenderGroup {
  group: THREE.Group;
  totalInstances: number;
  reground: (terrain: TerrainData) => void;
  dispose: () => void;
}

export function buildInstancedFlora(spawns: readonly FloraSpawn[]): FloraRenderGroup {
  const conifers = spawns.filter((s) => s.kind === "conifer");
  const boulders = spawns.filter((s) => s.kind === "boulder");

  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  let coniferInst: THREE.InstancedMesh | null = null;
  let boulderInst: THREE.InstancedMesh | null = null;

  if (conifers.length > 0) {
    const coniferGeo = createConiferGeometry();
    const coniferMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });
    coniferInst = new THREE.InstancedMesh(coniferGeo, coniferMat, conifers.length);
    coniferInst.castShadow = true;
    coniferInst.receiveShadow = true;

    for (let i = 0; i < conifers.length; i++) {
      const s = conifers[i];
      dummy.position.set(s.x, s.y - 0.06, s.z);
      dummy.rotation.set(0, s.rotationY, 0);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      coniferInst.setMatrixAt(i, dummy.matrix);

      tintColor.setRGB(1 + s.tintShift * 0.4, 1 + s.tintShift, 1 + s.tintShift * 0.3);
      coniferInst.setColorAt(i, tintColor);
    }
    coniferInst.instanceMatrix.needsUpdate = true;
    if (coniferInst.instanceColor) coniferInst.instanceColor.needsUpdate = true;
    group.add(coniferInst);
    disposables.push(coniferGeo, coniferMat);
  }

  if (boulders.length > 0) {
    const boulderGeo = createBoulderGeometry();
    const boulderMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    });
    boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, boulders.length);
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;

    for (let i = 0; i < boulders.length; i++) {
      const s = boulders[i];
      dummy.position.set(s.x, s.y - 0.12, s.z);
      dummy.rotation.set(s.tintShift, s.rotationY, -s.tintShift);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(i, dummy.matrix);

      const v = 1 + s.tintShift * 1.4;
      tintColor.setRGB(v, v, v);
      boulderInst.setColorAt(i, tintColor);
    }
    boulderInst.instanceMatrix.needsUpdate = true;
    if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
    group.add(boulderInst);
    disposables.push(boulderGeo, boulderMat);
  }

  const reground = (terrain: TerrainData): void => {
    if (coniferInst) {
      for (let i = 0; i < conifers.length; i++) {
        const s = conifers[i];
        const y = terrain.sampleHeight(s.x, s.z);
        dummy.position.set(s.x, y - 0.06, s.z);
        dummy.rotation.set(0, s.rotationY, 0);
        dummy.scale.setScalar(y > terrain.seaLevel + 0.15 ? s.scale : 0);
        dummy.updateMatrix();
        coniferInst.setMatrixAt(i, dummy.matrix);
      }
      coniferInst.instanceMatrix.needsUpdate = true;
    }
    if (boulderInst) {
      for (let i = 0; i < boulders.length; i++) {
        const s = boulders[i];
        const y = terrain.sampleHeight(s.x, s.z);
        dummy.position.set(s.x, y - 0.12, s.z);
        dummy.rotation.set(s.tintShift, s.rotationY, -s.tintShift);
        dummy.scale.setScalar(y > terrain.seaLevel - 0.2 ? s.scale : 0);
        dummy.updateMatrix();
        boulderInst.setMatrixAt(i, dummy.matrix);
      }
      boulderInst.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    group,
    totalInstances: conifers.length + boulders.length,
    reground,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
