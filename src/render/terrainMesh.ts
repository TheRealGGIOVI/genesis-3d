/** Displaced 3D island mesh with biome vertex coloring, climate morphing & DataTexture. */

import * as THREE from "three";
import type { ClimateCrater } from "../sim/ecosystemTypes";
import { SeededNoise2D } from "../sim/prng";
import { Biome, type TerrainData } from "../sim/terrain";

const HEIGHT_TEX_MIN = -6.0;
const HEIGHT_TEX_MAX = 21.0;

export const TERRAIN_HEIGHT_MIN = HEIGHT_TEX_MIN;
export const TERRAIN_HEIGHT_SPAN = HEIGHT_TEX_MAX - HEIGHT_TEX_MIN;

export function buildTerrainResources(terrain: TerrainData): {
  mesh: THREE.Mesh;
  heightTexture: THREE.DataTexture;
  applyClimate: (glaciation: number, drought: number, crater: ClimateCrater | null) => void;
} {
  const { resolution, worldSize, heights, biomes, seaLevel, maxElevation } = terrain;
  const colorNoise = new SeededNoise2D(terrain.seed + 313);

  const geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1);
  geometry.rotateX(-Math.PI / 2);

  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const baseColors = new Float32Array(posAttr.count * 3);
  const activeColors = new Float32Array(posAttr.count * 3);
  const texBytes = new Uint8Array(resolution * resolution * 4);

  const cSeabed = new THREE.Color(0x1f4b52);
  const cWetSand = new THREE.Color(0xbca87d);
  const cWarmSand = new THREE.Color(0xe6d3a3);
  const cMeadowRich = new THREE.Color(0x478c56);
  const cMeadowBright = new THREE.Color(0x6da65d);
  const cHighland = new THREE.Color(0x486e4b);
  const cRock = new THREE.Color(0x525d63);
  const cSnow = new THREE.Color(0xeef5f7);
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const h = heights[i];
    const b = biomes[i] as Biome;
    posAttr.setY(i, h);

    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const grain = colorNoise.fbm(x * 0.09, z * 0.09, 2) * 0.5 + 0.5;

    if (b === Biome.Ocean) {
      const depthT = THREE.MathUtils.clamp((h + 4.5) / 4.5, 0, 1);
      tmp.copy(cSeabed).lerp(cWetSand, depthT * 0.72);
    } else if (b === Biome.Beach) {
      const beachT = THREE.MathUtils.clamp(h / 1.15, 0, 1);
      tmp.copy(cWetSand).lerp(cWarmSand, beachT * 0.85 + grain * 0.15);
    } else if (b === Biome.Meadow) {
      tmp.copy(cMeadowRich).lerp(cMeadowBright, grain * 0.8);
    } else if (b === Biome.Highland) {
      tmp.copy(cMeadowRich).lerp(cHighland, 0.55 + grain * 0.35);
    } else if (b === Biome.Rock) {
      tmp.copy(cRock).offsetHSL(0, 0, (grain - 0.5) * 0.08);
    } else {
      tmp.copy(cRock).lerp(cSnow, 0.78 + grain * 0.22);
    }

    baseColors[i * 3] = tmp.r;
    baseColors[i * 3 + 1] = tmp.g;
    baseColors[i * 3 + 2] = tmp.b;

    const normH = THREE.MathUtils.clamp((h - HEIGHT_TEX_MIN) / TERRAIN_HEIGHT_SPAN, 0, 1);
    const byteVal = Math.round(normH * 255);
    texBytes[i * 4] = byteVal;
    texBytes[i * 4 + 1] = byteVal;
    texBytes[i * 4 + 2] = byteVal;
    texBytes[i * 4 + 3] = 255;
  }

  activeColors.set(baseColors);
  const colorAttr = new THREE.BufferAttribute(activeColors, 3);
  geometry.setAttribute("color", colorAttr);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  const heightTexture = new THREE.DataTexture(
    texBytes,
    resolution,
    resolution,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  heightTexture.minFilter = THREE.LinearFilter;
  heightTexture.magFilter = THREE.LinearFilter;
  heightTexture.wrapS = THREE.ClampToEdgeWrapping;
  heightTexture.wrapT = THREE.ClampToEdgeWrapping;
  heightTexture.needsUpdate = true;

  let lastSig = "";

  const applyClimate = (
    glaciation: number,
    drought: number,
    crater: ClimateCrater | null,
  ): void => {
    const qIce = Math.round(glaciation * 40);
    const qDrought = Math.round(drought * 40);
    const qCrater = crater ? `${Math.round(crater.x)}:${Math.round(crater.z)}:${Math.round(crater.intensity * 30)}` : "none";
    const sig = `${qIce}|${qDrought}|${qCrater}`;
    if (sig === lastSig) return;
    lastSig = sig;

    if (glaciation < 0.01 && drought < 0.01 && (!crater || crater.intensity < 0.02)) {
      activeColors.set(baseColors);
      colorAttr.needsUpdate = true;
      return;
    }

    const cFrostR = 0.89;
    const cFrostG = 0.95;
    const cFrostB = 0.98;
    const cDryOchreR = 0.72;
    const cDryOchreG = 0.56;
    const cDryOchreB = 0.31;
    const cCharR = 0.13;
    const cCharG = 0.11;
    const cCharB = 0.13;
    const cEmberR = 0.72;
    const cEmberG = 0.27;
    const cEmberB = 0.13;

    const snowThreshold = seaLevel + 0.15 + (1 - glaciation) * (maxElevation * 0.58);

    for (let i = 0; i < posAttr.count; i++) {
      let r = baseColors[i * 3];
      let g = baseColors[i * 3 + 1];
      let b = baseColors[i * 3 + 2];
      const h = heights[i];

      if (drought > 0.01 && h > seaLevel + 0.15) {
        const dryBlend = drought * (biomes[i] === Biome.Meadow || biomes[i] === Biome.Highland ? 0.82 : 0.42);
        r += (cDryOchreR - r) * dryBlend;
        g += (cDryOchreG - g) * dryBlend;
        b += (cDryOchreB - b) * dryBlend;
      }

      if (glaciation > 0.01 && h > seaLevel - 0.1) {
        const heightBlend = THREE.MathUtils.clamp((h - snowThreshold + 2.4) / 3.2, 0, 1);
        const frostBlend = Math.min(0.95, glaciation * (0.28 + 0.72 * heightBlend));
        r += (cFrostR - r) * frostBlend;
        g += (cFrostG - g) * frostBlend;
        b += (cFrostB - b) * frostBlend;
      }

      if (crater && crater.intensity > 0.02) {
        const dx = posAttr.getX(i) - crater.x;
        const dz = posAttr.getZ(i) - crater.z;
        const dist = Math.hypot(dx, dz);
        if (dist < crater.radius) {
          const t = dist / crater.radius;
          const scorch = (1 - t * t) * Math.min(1, crater.intensity * 1.15);
          r += (cCharR - r) * scorch;
          g += (cCharG - g) * scorch;
          b += (cCharB - b) * scorch;

          if (t > 0.42 && t < 0.82) {
            const emberRing = Math.sin(((t - 0.42) / 0.4) * Math.PI) * crater.intensity * 0.65;
            r += (cEmberR - r) * emberRing;
            g += (cEmberG - g) * emberRing;
            b += (cEmberB - b) * emberRing;
          }
        }
      }

      activeColors[i * 3] = r;
      activeColors[i * 3 + 1] = g;
      activeColors[i * 3 + 2] = b;
    }

    colorAttr.needsUpdate = true;
  };

  return { mesh, heightTexture, applyClimate };
}
