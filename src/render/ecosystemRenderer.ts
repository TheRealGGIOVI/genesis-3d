/** 6 anatomical dinosaur InstancedMesh archetypes, prehistoric cycads, and selection ring. */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CREATURE_STRIDE, type CreatureMorph, FOOD_STRIDE } from "../sim/ecosystemTypes";
import type { TerrainData } from "../sim/terrain";

export const MAX_PER_MORPH = 96;
export const MAX_FOOD = 240;

interface VisualCreature {
  id: number;
  role: 0 | 1;
  morph: CreatureMorph;
  prevX: number;
  prevZ: number;
  prevHeading: number;
  currX: number;
  currY: number;
  currZ: number;
  currHeading: number;
  targetX: number;
  targetZ: number;
  targetHeading: number;
  turnVel: number;
  speed: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  gaitPhase: number;
  prevSleep: number;
  currSleep: number;
  targetSleep: number;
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

function addArticulatedLeg(
  parts: THREE.BufferGeometry[],
  x: number,
  hipY: number,
  z: number,
  thighRadius: number,
  thighLen: number,
  shinRadius: number,
  shinLen: number,
  thighPitch: number,
  shinPitch: number,
  footScale: number,
  thighColor: number,
  shinColor: number,
): void {
  const thigh = new THREE.CylinderGeometry(thighRadius, thighRadius * 0.72, thighLen, 6);
  thigh.rotateX(thighPitch);
  const thighMidY = hipY - Math.cos(thighPitch) * (thighLen * 0.45);
  const thighMidZ = z + Math.sin(thighPitch) * (thighLen * 0.45);
  thigh.translate(x, thighMidY, thighMidZ);
  parts.push(normalizePart(thigh, thighColor));

  const kneeY = hipY - Math.cos(thighPitch) * thighLen * 0.85;
  const kneeZ = z + Math.sin(thighPitch) * thighLen * 0.85;

  const shin = new THREE.CylinderGeometry(shinRadius, shinRadius * 0.76, shinLen, 6);
  shin.rotateX(shinPitch);
  const ankleY = Math.max(0.06, kneeY - Math.cos(shinPitch) * shinLen * 0.9);
  const ankleZ = kneeZ + Math.sin(shinPitch) * shinLen * 0.9;
  shin.translate(x, (kneeY + ankleY) * 0.5, (kneeZ + ankleZ) * 0.5);
  parts.push(normalizePart(shin, shinColor));

  const foot = new THREE.BoxGeometry(footScale * 0.9, 0.09, footScale * 1.35);
  foot.translate(x, 0.045, ankleZ + footScale * 0.25);
  parts.push(normalizePart(foot, shinColor));
}

function createSauropodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Deep barrel torso + lighter countershaded belly
  const torso = new THREE.SphereGeometry(0.46, 9, 7);
  torso.scale(0.84, 0.92, 1.52);
  torso.translate(0, 0.76, -0.02);
  parts.push(normalizePart(torso, 0xf2f2ef));

  const belly = new THREE.SphereGeometry(0.42, 7, 5);
  belly.scale(0.76, 0.52, 1.32);
  belly.translate(0, 0.52, -0.02);
  parts.push(normalizePart(belly, 0xffffff));

  // Shoulders arched higher than hips (Brachiosaur posture)
  const shoulder = new THREE.SphereGeometry(0.35, 7, 6);
  shoulder.scale(0.88, 0.94, 0.92);
  shoulder.translate(0, 0.86, 0.46);
  parts.push(normalizePart(shoulder, 0xe8e9e4));

  // 4 sturdy pillar legs
  for (const sx of [-0.26, 0.26]) {
    addArticulatedLeg(parts, sx, 0.66, 0.44, 0.14, 0.38, 0.1, 0.34, 0.06, -0.04, 0.22, 0xe6e6e0, 0xd8d9d2);
    addArticulatedLeg(parts, sx, 0.58, -0.44, 0.15, 0.34, 0.11, 0.3, -0.08, 0.06, 0.23, 0xe2e2dc, 0xd4d5ce);
  }

  // Long sweeping 3-segment neck reaching upward & forward
  const neck1 = new THREE.CylinderGeometry(0.16, 0.24, 0.68, 7);
  neck1.rotateX(0.68);
  neck1.translate(0, 1.14, 0.78);
  parts.push(normalizePart(neck1, 0xf0f1ec));

  const neck2 = new THREE.CylinderGeometry(0.12, 0.16, 0.74, 7);
  neck2.rotateX(0.38);
  neck2.translate(0, 1.62, 1.06);
  parts.push(normalizePart(neck2, 0xf4f5f0));

  const head = new THREE.SphereGeometry(0.18, 7, 6);
  head.scale(0.82, 0.78, 1.48);
  head.translate(0, 1.96, 1.24);
  parts.push(normalizePart(head, 0xf8f9f5));

  const crest = new THREE.SphereGeometry(0.1, 5, 4);
  crest.scale(0.65, 0.85, 0.9);
  crest.translate(0, 2.08, 1.19);
  parts.push(normalizePart(crest, 0xd8dad3));

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.045, 5, 4);
    eye.translate(side * 0.12, 2.0, 1.3);
    parts.push(normalizePart(eye, 0x161b1e));
  }

  // Sweeping 2-segment tapered tail
  const tail1 = new THREE.ConeGeometry(0.24, 0.88, 6);
  tail1.rotateX(-Math.PI * 0.56);
  tail1.translate(0, 0.64, -0.94);
  parts.push(normalizePart(tail1, 0xe8e9e4));

  const tail2 = new THREE.ConeGeometry(0.11, 0.92, 5);
  tail2.rotateX(-Math.PI * 0.52);
  tail2.translate(0, 0.48, -1.62);
  parts.push(normalizePart(tail2, 0xdadbd5));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createStegosaurGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // High-arched armored body + lighter belly
  const torso = new THREE.SphereGeometry(0.45, 8, 6);
  torso.scale(0.86, 0.84, 1.44);
  torso.translate(0, 0.66, 0);
  parts.push(normalizePart(torso, 0xeeeeee));

  const belly = new THREE.SphereGeometry(0.4, 7, 5);
  belly.scale(0.76, 0.45, 1.24);
  belly.translate(0, 0.44, 0);
  parts.push(normalizePart(belly, 0xffffff));

  // Shorter front forelimbs, taller hind legs (authentic Stegosaurus stance)
  for (const sx of [-0.27, 0.27]) {
    addArticulatedLeg(parts, sx, 0.48, 0.44, 0.11, 0.26, 0.085, 0.24, 0.14, -0.1, 0.19, 0xe0e0da, 0xd4d4ce);
    addArticulatedLeg(parts, sx, 0.62, -0.38, 0.14, 0.34, 0.1, 0.32, -0.1, 0.08, 0.22, 0xe4e4de, 0xd5d5cf);
  }

  // Low-slung neck & narrow beaked head
  const neck = new THREE.CylinderGeometry(0.12, 0.2, 0.56, 6);
  neck.rotateX(1.25);
  neck.translate(0, 0.56, 0.72);
  parts.push(normalizePart(neck, 0xecece8));

  const head = new THREE.ConeGeometry(0.14, 0.38, 5);
  head.rotateX(Math.PI * 0.54);
  head.translate(0, 0.52, 1.06);
  parts.push(normalizePart(head, 0xf2f2ed));

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.04, 5, 4);
    eye.translate(side * 0.09, 0.56, 1.0);
    parts.push(normalizePart(eye, 0x161b1e));
  }

  // 8 staggered dorsal diamond armor plates in warm contrasting slate/bone tint
  const plateOffsets: Array<[number, number, number, number]> = [
    [-0.08, 0.94, 0.38, 0.72],
    [0.08, 1.04, 0.2, 0.92],
    [-0.09, 1.1, 0.0, 1.08],
    [0.09, 1.1, -0.2, 1.04],
    [-0.08, 1.02, -0.4, 0.88],
    [0.07, 0.9, -0.58, 0.74],
    [-0.06, 0.78, -0.76, 0.58],
    [0.05, 0.66, -0.94, 0.45],
  ];
  for (const [px, py, pz, s] of plateOffsets) {
    const plate = new THREE.OctahedronGeometry(0.2 * s, 0);
    plate.scale(0.24, 1.35, 0.92);
    plate.rotateX(-0.18);
    plate.translate(px, py, pz);
    parts.push(normalizePart(plate, 0xc8c0aa));
  }

  // Tapered tail + 4 thagomizer spikes
  const tail = new THREE.ConeGeometry(0.2, 1.08, 6);
  tail.rotateX(-Math.PI * 0.53);
  tail.translate(0, 0.56, -0.95);
  parts.push(normalizePart(tail, 0xe4e4de));

  for (const side of [-1, 1]) {
    for (const tz of [-1.24, -1.42]) {
      const spike = new THREE.ConeGeometry(0.042, 0.38, 4);
      spike.rotateZ(-side * 0.78);
      spike.rotateX(-0.35);
      spike.translate(side * 0.16, 0.58, tz);
      parts.push(normalizePart(spike, 0xfaf2df));
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createCeratopsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Heavy stocky quadruped torso + lighter belly
  const torso = new THREE.SphereGeometry(0.48, 8, 6);
  torso.scale(0.95, 0.84, 1.36);
  torso.translate(0, 0.58, -0.04);
  parts.push(normalizePart(torso, 0xededeb));

  const belly = new THREE.SphereGeometry(0.43, 7, 5);
  belly.scale(0.84, 0.44, 1.18);
  belly.translate(0, 0.36, -0.04);
  parts.push(normalizePart(belly, 0xffffff));

  for (const sx of [-0.31, 0.31]) {
    addArticulatedLeg(parts, sx, 0.52, 0.36, 0.13, 0.28, 0.095, 0.25, 0.12, -0.08, 0.21, 0xe0e0dc, 0xd4d4d0);
    addArticulatedLeg(parts, sx, 0.54, -0.4, 0.14, 0.3, 0.1, 0.26, -0.1, 0.08, 0.22, 0xe2e2de, 0xd5d5d1);
  }

  // Broad flared bony cranial frill + ridge rim
  const frill = new THREE.CylinderGeometry(0.46, 0.44, 0.11, 9);
  frill.scale(1.18, 1.0, 0.92);
  frill.rotateX(1.12);
  frill.translate(0, 0.82, 0.64);
  parts.push(normalizePart(frill, 0xddd7c8));

  // Heavy skull + hooked beak snout
  const skull = new THREE.BoxGeometry(0.42, 0.36, 0.52);
  skull.translate(0, 0.62, 0.78);
  parts.push(normalizePart(skull, 0xf2f0ea));

  const beak = new THREE.ConeGeometry(0.2, 0.38, 5);
  beak.rotateX(Math.PI * 0.55);
  beak.translate(0, 0.54, 1.12);
  parts.push(normalizePart(beak, 0xeae6dc));

  // Two long curved brow horns + 1 nasal horn in pale ivory
  for (const side of [-1, 1]) {
    const browHorn = new THREE.ConeGeometry(0.055, 0.56, 5);
    browHorn.rotateX(Math.PI * 0.36);
    browHorn.rotateZ(-side * 0.16);
    browHorn.translate(side * 0.16, 0.84, 1.04);
    parts.push(normalizePart(browHorn, 0xfff8ea));

    const eye = new THREE.SphereGeometry(0.045, 5, 4);
    eye.translate(side * 0.2, 0.68, 0.86);
    parts.push(normalizePart(eye, 0x15181b));
  }

  const nasalHorn = new THREE.ConeGeometry(0.048, 0.26, 5);
  nasalHorn.rotateX(0.25);
  nasalHorn.translate(0, 0.68, 1.16);
  parts.push(normalizePart(nasalHorn, 0xfff8ea));

  // Stocky tapering tail
  const tail = new THREE.ConeGeometry(0.2, 0.78, 6);
  tail.rotateX(-Math.PI * 0.56);
  tail.translate(0, 0.48, -0.94);
  parts.push(normalizePart(tail, 0xe5e5e1));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createRaptorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Agile horizontal aerodynamic torso + countershaded underbelly
  const torso = new THREE.SphereGeometry(0.32, 8, 6);
  torso.scale(0.74, 0.74, 1.48);
  torso.translate(0, 0.72, 0);
  parts.push(normalizePart(torso, 0xeeeeee));

  const belly = new THREE.SphereGeometry(0.28, 6, 5);
  belly.scale(0.65, 0.44, 1.24);
  belly.translate(0, 0.56, 0.02);
  parts.push(normalizePart(belly, 0xffffff));

  // Articulated muscular bipedal hind legs with forward clawed feet
  for (const sx of [-0.21, 0.21]) {
    addArticulatedLeg(parts, sx, 0.68, -0.05, 0.12, 0.36, 0.072, 0.42, -0.42, 0.48, 0.17, 0xe5e5df, 0xd8d7cf);
    // Grasping clawed forelimbs
    const arm = new THREE.CylinderGeometry(0.042, 0.03, 0.34, 5);
    arm.rotateX(0.62);
    arm.translate(sx * 0.92, 0.56, 0.36);
    parts.push(normalizePart(arm, 0xe0dfd8));
  }

  // Curved S-neck + narrow predatory skull + jaw
  const neck = new THREE.CylinderGeometry(0.11, 0.16, 0.48, 6);
  neck.rotateX(0.56);
  neck.translate(0, 0.94, 0.48);
  parts.push(normalizePart(neck, 0xf2f0eb));

  const snout = new THREE.ConeGeometry(0.14, 0.56, 5);
  snout.scale(0.84, 0.78, 1.0);
  snout.rotateX(Math.PI / 2);
  snout.translate(0, 1.08, 0.84);
  parts.push(normalizePart(snout, 0xf5f3ee));

  const jaw = new THREE.BoxGeometry(0.14, 0.07, 0.38);
  jaw.rotateX(0.1);
  jaw.translate(0, 0.98, 0.76);
  parts.push(normalizePart(jaw, 0xe8e4dc));

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.04, 5, 4);
    eye.translate(side * 0.1, 1.12, 0.74);
    parts.push(normalizePart(eye, 0x14171a));
  }

  // Long stiff balancing tail + distal plumage fan
  const tail = new THREE.ConeGeometry(0.13, 1.38, 6);
  tail.rotateX(-Math.PI * 0.48);
  tail.translate(0, 0.74, -1.04);
  parts.push(normalizePart(tail, 0xe4e3dd));

  const tailFan = new THREE.ConeGeometry(0.18, 0.44, 4);
  tailFan.scale(0.95, 0.32, 1.0);
  tailFan.rotateX(-Math.PI * 0.48);
  tailFan.translate(0, 0.76, -1.62);
  parts.push(normalizePart(tailFan, 0xcac6bb));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createTyrantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Deep muscular theropod chest & hips
  const torso = new THREE.SphereGeometry(0.46, 8, 6);
  torso.scale(0.84, 0.88, 1.48);
  torso.translate(0, 0.92, -0.02);
  parts.push(normalizePart(torso, 0xeeeeee));

  const belly = new THREE.SphereGeometry(0.41, 7, 5);
  belly.scale(0.72, 0.5, 1.24);
  belly.translate(0, 0.7, 0);
  parts.push(normalizePart(belly, 0xffffff));

  // Heavy muscular pillar hind legs + tiny iconic forelimbs
  for (const sx of [-0.28, 0.28]) {
    addArticulatedLeg(parts, sx, 0.88, -0.06, 0.18, 0.48, 0.11, 0.48, -0.3, 0.34, 0.24, 0xe4e2dc, 0xd4d2ca);
    const tinyArm = new THREE.CylinderGeometry(0.04, 0.028, 0.24, 5);
    tinyArm.rotateX(0.75);
    tinyArm.translate(sx * 0.82, 0.76, 0.46);
    parts.push(normalizePart(tinyArm, 0xdedbd2));
  }

  // Thick muscular neck + large blocky sculpted theropod head & mandible
  const neck = new THREE.CylinderGeometry(0.22, 0.3, 0.48, 7);
  neck.rotateX(0.54);
  neck.translate(0, 1.16, 0.52);
  parts.push(normalizePart(neck, 0xedeae3));

  const cranium = new THREE.BoxGeometry(0.38, 0.34, 0.58);
  cranium.translate(0, 1.32, 0.86);
  parts.push(normalizePart(cranium, 0xf2efe8));

  const lowerJaw = new THREE.BoxGeometry(0.3, 0.12, 0.52);
  lowerJaw.rotateX(0.12);
  lowerJaw.translate(0, 1.12, 0.84);
  parts.push(normalizePart(lowerJaw, 0xe8e2d6));

  for (const side of [-1, 1]) {
    const brow = new THREE.BoxGeometry(0.08, 0.08, 0.24);
    brow.translate(side * 0.16, 1.48, 0.82);
    parts.push(normalizePart(brow, 0xd2cbbd));

    const eye = new THREE.SphereGeometry(0.048, 5, 4);
    eye.translate(side * 0.18, 1.38, 0.8);
    parts.push(normalizePart(eye, 0x131619));
  }

  // Heavy tapering counterweight tail
  const tail = new THREE.ConeGeometry(0.25, 1.5, 6);
  tail.rotateX(-Math.PI * 0.51);
  tail.translate(0, 0.88, -1.12);
  parts.push(normalizePart(tail, 0xe2dfd7));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createSpinosaurGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Lean muscular theropod torso + belly
  const torso = new THREE.SphereGeometry(0.4, 8, 6);
  torso.scale(0.76, 0.82, 1.54);
  torso.translate(0, 0.84, 0);
  parts.push(normalizePart(torso, 0xeeeeee));

  const belly = new THREE.SphereGeometry(0.35, 6, 5);
  belly.scale(0.68, 0.45, 1.32);
  belly.translate(0, 0.64, 0.02);
  parts.push(normalizePart(belly, 0xffffff));

  // Dramatic curved multi-fin dorsal neural sail along the spine
  const sailSpecs: Array<[number, number, number]> = [
    [0.34, 1.18, 0.22],
    [0.14, 1.38, 0.3],
    [-0.08, 1.44, 0.32],
    [-0.3, 1.34, 0.28],
    [-0.5, 1.16, 0.22],
  ];
  for (const [sz, sy, w] of sailSpecs) {
    const spineFin = new THREE.ConeGeometry(w, 0.82, 4);
    spineFin.scale(0.22, 1.0, 1.25);
    spineFin.translate(0, sy, sz);
    parts.push(normalizePart(spineFin, 0xbfb4a6));
  }

  // Sturdy hind legs & longer clawed forelimbs
  for (const sx of [-0.24, 0.24]) {
    addArticulatedLeg(parts, sx, 0.8, -0.05, 0.14, 0.42, 0.09, 0.42, -0.28, 0.3, 0.21, 0xe4e2dc, 0xd4d2ca);
    const arm = new THREE.CylinderGeometry(0.055, 0.036, 0.4, 5);
    arm.rotateX(0.65);
    arm.translate(sx * 0.88, 0.66, 0.44);
    parts.push(normalizePart(arm, 0xdfdcd4));
  }

  // Elongated narrow crocodilian snout + head crest + dark eyes
  const neck = new THREE.CylinderGeometry(0.15, 0.22, 0.52, 6);
  neck.rotateX(0.55);
  neck.translate(0, 1.06, 0.56);
  parts.push(normalizePart(neck, 0xeeeae3));

  const snout = new THREE.ConeGeometry(0.15, 0.76, 5);
  snout.scale(0.76, 0.72, 1.0);
  snout.rotateX(Math.PI / 2);
  snout.translate(0, 1.18, 1.02);
  parts.push(normalizePart(snout, 0xf3efe8));

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.042, 5, 4);
    eye.translate(side * 0.1, 1.24, 0.86);
    parts.push(normalizePart(eye, 0x14171a));
  }

  const tail = new THREE.ConeGeometry(0.2, 1.48, 6);
  tail.rotateX(-Math.PI * 0.51);
  tail.translate(0, 0.8, -1.12);
  parts.push(normalizePart(tail, 0xe3e0d8));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createFoodCycadGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.08, 0.13, 0.34, 6);
  trunk.translate(0, 0.17, 0);
  parts.push(normalizePart(trunk, 0x564332));

  // 5 radiating prehistoric fern fronds
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const frond = new THREE.ConeGeometry(0.16, 0.58, 4);
    frond.scale(0.9, 1.0, 0.22);
    frond.translate(0, 0.28, 0);
    frond.rotateX(1.02);
    frond.rotateY(angle);
    frond.translate(Math.sin(angle) * 0.08, 0.28, Math.cos(angle) * 0.08);
    parts.push(normalizePart(frond, i % 2 === 0 ? 0x38855c : 0x489c6c));
  }

  // Luminous golden-amber cycad seed cone in the crown
  const cone = new THREE.OctahedronGeometry(0.16, 0);
  cone.scale(0.85, 1.25, 0.85);
  cone.translate(0, 0.42, 0);
  parts.push(normalizePart(cone, 0xffd670));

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

  private readonly morphMeshes: THREE.InstancedMesh[];
  private readonly morphGeos: THREE.BufferGeometry[];
  private readonly foodMesh: THREE.InstancedMesh;
  private readonly foodGeo: THREE.BufferGeometry;

  private readonly creatureMat: THREE.MeshStandardMaterial;
  private readonly foodMat: THREE.MeshStandardMaterial;

  private readonly selectionRing: THREE.Mesh;
  private readonly selectionRingMat: THREE.MeshBasicMaterial;

  private readonly visualCreatures = new Map<number, VisualCreature>();
  private readonly visualFood: VisualFood[] = [];

  private selectedCreatureId: number | null = null;
  private interpElapsed = 0;
  private readonly stepDuration = 1 / 30;
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpPickVec = new THREE.Vector3();

  constructor() {
    this.dummy.rotation.order = "YXZ";

    this.creatureMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
      flatShading: true,
    });

    this.foodMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.04,
      emissive: new THREE.Color(0x2a8f6f),
      emissiveIntensity: 0.24,
      flatShading: true,
    });

    this.morphGeos = [
      createSauropodGeometry(),
      createStegosaurGeometry(),
      createCeratopsGeometry(),
      createRaptorGeometry(),
      createTyrantGeometry(),
      createSpinosaurGeometry(),
    ];

    this.morphMeshes = this.morphGeos.map((geo) =>
      initInstancedMesh(geo, this.creatureMat, MAX_PER_MORPH, true),
    );

    this.foodGeo = createFoodCycadGeometry();
    this.foodMesh = initInstancedMesh(this.foodGeo, this.foodMat, MAX_FOOD, false);

    // Selection ground halo ring (merged concentric rings -> 1 draw call)
    const outerGeo = new THREE.RingGeometry(1.42, 1.84, 36);
    outerGeo.rotateX(-Math.PI / 2);
    const innerGeo = new THREE.RingGeometry(0.88, 1.04, 36);
    innerGeo.rotateX(-Math.PI / 2);
    const ringParts = [
      normalizePart(outerGeo, 0x5eead4),
      normalizePart(innerGeo, 0xffffff),
    ];
    const mergedRingGeo = mergeGeometries(ringParts, false);
    for (const p of ringParts) p.dispose();

    this.selectionRingMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(mergedRingGeo, this.selectionRingMat);
    this.selectionRing.visible = false;

    this.group.add(...this.morphMeshes, this.foodMesh, this.selectionRing);
  }

  setSelectedCreatureId(id: number | null): void {
    this.selectedCreatureId = id;
    if (id === null) {
      this.selectionRing.visible = false;
    }
  }

  setNightGlow(nightAmount: number): void {
    const clamped = Math.max(0, Math.min(1, nightAmount));
    this.foodMat.emissiveIntensity = 0.24 + 0.44 * clamped;
  }

  getCreatureWorldPosition(id: number, out: THREE.Vector3): boolean {
    const c = this.visualCreatures.get(id);
    if (!c) return false;
    out.set(c.currX, c.currY, c.currZ);
    return true;
  }

  pickCreature(raycaster: THREE.Raycaster): number | null {
    let bestId: number | null = null;
    let bestCamDistSq = Infinity;

    for (const c of this.visualCreatures.values()) {
      const hitRadius = Math.max(1.55, 1.48 * Math.max(c.scaleX, c.scaleZ));
      this.tmpPickVec.set(c.currX, c.currY + 0.65 * c.scaleY, c.currZ);
      const distToRaySq = raycaster.ray.distanceSqToPoint(this.tmpPickVec);
      if (distToRaySq <= hitRadius * hitRadius) {
        const camDistSq = raycaster.ray.origin.distanceToSquared(this.tmpPickVec);
        if (camDistSq < bestCamDistSq) {
          bestCamDistSq = camDistSq;
          bestId = c.id;
        }
      }
    }
    return bestId;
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
      const y = creaturesBuf[base + 3];
      const z = creaturesBuf[base + 4];
      const heading = creaturesBuf[base + 5];
      const speed = creaturesBuf[base + 6];
      const scaleX = creaturesBuf[base + 8];
      const scaleY = creaturesBuf[base + 9];
      const scaleZ = creaturesBuf[base + 10];
      const gaitPhase = creaturesBuf[base + 11];
      const r = creaturesBuf[base + 12];
      const g = creaturesBuf[base + 13];
      const b = creaturesBuf[base + 14];
      const morphRaw = Math.round(creaturesBuf[base + 15]);
      const morph = Math.max(0, Math.min(5, morphRaw)) as CreatureMorph;
      const sleepAmount = creaturesBuf[base + 17] ?? 0;

      aliveIds.add(id);
      const existing = this.visualCreatures.get(id);
      if (existing) {
        existing.prevX = existing.currX;
        existing.prevZ = existing.currZ;
        existing.prevHeading = existing.currHeading;
        existing.prevSleep = existing.currSleep;
        existing.targetX = x;
        existing.targetZ = z;
        existing.targetHeading = heading;
        existing.targetSleep = sleepAmount;
        existing.turnVel = shortestAngleDiff(existing.currHeading, heading) / this.stepDuration;
        existing.speed = speed;
        existing.scaleX = scaleX;
        existing.scaleY = scaleY;
        existing.scaleZ = scaleZ;
        existing.morph = morph;
        existing.r = r;
        existing.g = g;
        existing.b = b;
      } else {
        this.visualCreatures.set(id, {
          id,
          role,
          morph,
          prevX: x,
          prevZ: z,
          prevHeading: heading,
          currX: x,
          currY: y,
          currZ: z,
          currHeading: heading,
          targetX: x,
          targetZ: z,
          targetHeading: heading,
          turnVel: 0,
          speed,
          scaleX,
          scaleY,
          scaleZ,
          gaitPhase,
          prevSleep: sleepAmount,
          currSleep: sleepAmount,
          targetSleep: sleepAmount,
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

    const morphCounts = [0, 0, 0, 0, 0, 0];
    let selectedCreature: VisualCreature | null = null;

    for (const c of this.visualCreatures.values()) {
      c.currX = c.prevX + (c.targetX - c.prevX) * alpha;
      c.currZ = c.prevZ + (c.targetZ - c.prevZ) * alpha;
      c.currHeading = c.prevHeading + shortestAngleDiff(c.prevHeading, c.targetHeading) * alpha;
      c.currSleep = c.prevSleep + (c.targetSleep - c.prevSleep) * alpha;
      const awakeFactor = 1 - c.currSleep;
      c.gaitPhase += dt * (2.5 + c.speed * 1.15) * awakeFactor;

      const groundY = terrain.sampleHeight(c.currX, c.currZ);
      c.currY = groundY;

      const sinH = Math.sin(c.currHeading);
      const cosH = Math.cos(c.currHeading);
      const hFront = terrain.sampleHeight(c.currX + sinH * 0.65, c.currZ + cosH * 0.65);
      const hBack = terrain.sampleHeight(c.currX - sinH * 0.65, c.currZ - cosH * 0.65);
      const terrainPitch = -Math.atan2(hFront - hBack, 1.3) * 0.62;

      const speedFactor = Math.min(1, c.speed / 5.5) * awakeFactor;
      const isBiped = c.morph >= 3;
      const strideBob = Math.abs(Math.sin(c.gaitPhase)) * (isBiped ? 0.14 : 0.08) * speedFactor;
      const yawWiggle = Math.sin(c.gaitPhase) * (isBiped ? 0.075 : 0.05) * speedFactor;
      const sprintLean = isBiped ? 0.09 * speedFactor : 0;
      const bankRoll = Math.max(-0.28, Math.min(0.28, -c.turnVel * (isBiped ? 0.09 : 0.05))) * awakeFactor;

      // Resting curled posture & calm slow breathing pulse during circadian night rest
      const sleepSink = -0.17 * c.currSleep;
      const sleepRoll = 0.28 * c.currSleep;
      const sleepPitch = 0.1 * c.currSleep;
      const breathPulse = 1 + 0.036 * Math.sin(elapsed * 1.85 + c.id) * c.currSleep;

      this.dummy.position.set(c.currX, groundY + strideBob + sleepSink, c.currZ);
      this.dummy.rotation.set(
        terrainPitch + sprintLean + sleepPitch,
        c.currHeading + yawWiggle,
        bankRoll + sleepRoll,
      );
      this.dummy.scale.set(c.scaleX, c.scaleY * breathPulse, c.scaleZ);
      this.dummy.updateMatrix();

      this.tmpColor.setRGB(c.r, c.g, c.b);

      const mIdx = c.morph;
      const slot = morphCounts[mIdx];
      if (slot < MAX_PER_MORPH) {
        const mesh = this.morphMeshes[mIdx];
        mesh.setMatrixAt(slot, this.dummy.matrix);
        mesh.setColorAt(slot, this.tmpColor);
        morphCounts[mIdx]++;
      }

      if (c.id === this.selectedCreatureId) {
        selectedCreature = c;
      }
    }

    for (let m = 0; m < 6; m++) {
      const mesh = this.morphMeshes[m];
      mesh.count = morphCounts[m];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (selectedCreature) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(
        selectedCreature.currX,
        selectedCreature.currY + 0.16,
        selectedCreature.currZ,
      );
      const pulse = 1 + 0.09 * Math.sin(elapsed * 4.2);
      const ringScale = Math.max(selectedCreature.scaleX, selectedCreature.scaleZ) * pulse;
      this.selectionRing.scale.setScalar(ringScale);
      this.selectionRing.rotation.y = elapsed * 0.7;
    } else {
      this.selectionRing.visible = false;
    }

    const foodLen = this.visualFood.length;
    for (let i = 0; i < foodLen; i++) {
      const f = this.visualFood[i];
      const pulse = 1 + 0.04 * Math.sin(elapsed * 2.2 + f.id * 0.7);
      const s = (0.42 + 0.62 * f.growth) * pulse;
      this.dummy.position.set(f.x, f.y - 0.03, f.z);
      this.dummy.rotation.set(0, f.id * 1.1, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.foodMesh.setMatrixAt(i, this.dummy.matrix);

      // Gentle lush chlorophyll-to-gold variation
      this.tmpColor.setRGB(0.65 + 0.32 * f.growth, 0.92 + 0.06 * f.growth, 0.72 - 0.15 * f.growth);
      this.foodMesh.setColorAt(i, this.tmpColor);
    }

    this.foodMesh.count = foodLen;
    this.foodMesh.instanceMatrix.needsUpdate = true;
    if (this.foodMesh.instanceColor) this.foodMesh.instanceColor.needsUpdate = true;
  }

  reset(): void {
    this.visualCreatures.clear();
    this.visualFood.length = 0;
    for (const mesh of this.morphMeshes) {
      mesh.count = 0;
    }
    this.foodMesh.count = 0;
    this.selectionRing.visible = false;
    this.selectedCreatureId = null;
    this.interpElapsed = 0;
  }

  dispose(): void {
    for (const geo of this.morphGeos) geo.dispose();
    this.foodGeo.dispose();
    this.creatureMat.dispose();
    this.foodMat.dispose();
    this.selectionRing.geometry.dispose();
    this.selectionRingMat.dispose();
  }
}
