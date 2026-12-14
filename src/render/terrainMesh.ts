/** Displaced 3D island mesh with biome vertex coloring and encoded water-depth DataTexture. */

import * as THREE from "three";
import { SeededNoise2D } from "../sim/prng";
import { Biome, type TerrainData } from "../sim/terrain";

const HEIGHT_TEX_MIN = -6.0;
const HEIGHT_TEX_MAX = 21.0;

export const TERRAIN_HEIGHT_MIN = HEIGHT_TEX_MIN;
export const TERRAIN_HEIGHT_SPAN = HEIGHT_TEX_MAX - HEIGHT_TEX_MIN;

export function buildTerrainResources(terrain: TerrainData): {
  mesh: THREE.Mesh;
  heightTexture: THREE.DataTexture;
} {
  const { resolution, worldSize, heights, biomes } = terrain;
  const colorNoise = new SeededNoise2D(terrain.seed + 313);

  const geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1);
  geometry.rotateX(-Math.PI / 2);

  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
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

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;

    const normH = THREE.MathUtils.clamp((h - HEIGHT_TEX_MIN) / TERRAIN_HEIGHT_SPAN, 0, 1);
    const byteVal = Math.round(normH * 255);
    texBytes[i * 4] = byteVal;
    texBytes[i * 4 + 1] = byteVal;
    texBytes[i * 4 + 2] = byteVal;
    texBytes[i * 4 + 3] = 255;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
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

  return { mesh, heightTexture };
}
