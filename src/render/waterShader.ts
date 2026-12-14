/** Custom GLSL ocean surface with Beer-Lambert depth tint, moonlight glint & Arctic frost. */

import * as THREE from "three";
import { TERRAIN_HEIGHT_MIN, TERRAIN_HEIGHT_SPAN } from "./terrainMesh";

export interface WaterUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSkyHorizon: THREE.IUniform<THREE.Color>;
  uSkyZenith: THREE.IUniform<THREE.Color>;
  uTerrainHeightTex: THREE.IUniform<THREE.Texture>;
  uWorldSize: THREE.IUniform<number>;
  uHeightMin: THREE.IUniform<number>;
  uHeightSpan: THREE.IUniform<number>;
  uFrost: THREE.IUniform<number>;
}

export function createOceanWater(
  heightTexture: THREE.Texture,
  worldSize: number,
): {
  mesh: THREE.Mesh;
  uniforms: WaterUniforms;
} {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
    uLightDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1dc) },
    uSkyHorizon: { value: new THREE.Color(0x9bd2e8) },
    uSkyZenith: { value: new THREE.Color(0x1f5f9e) },
    uTerrainHeightTex: { value: heightTexture },
    uWorldSize: { value: worldSize },
    uHeightMin: { value: TERRAIN_HEIGHT_MIN },
    uHeightSpan: { value: TERRAIN_HEIGHT_SPAN },
    uFrost: { value: 0 },
  };

  const geometry = new THREE.PlaneGeometry(460, 460, 128, 128);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float w1 = sin(worldPos.x * 0.14 + uTime * 1.15) * cos(worldPos.z * 0.11 + uTime * 0.9);
        float w2 = sin((worldPos.x + worldPos.z) * 0.24 - uTime * 1.55);
        worldPos.y += w1 * 0.08 + w2 * 0.035;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uLightDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform sampler2D uTerrainHeightTex;
      uniform float uWorldSize;
      uniform float uHeightMin;
      uniform float uHeightSpan;
      uniform float uFrost;

      varying vec3 vWorldPos;

      float waveHeight(vec2 p, float t) {
        float d1 = dot(p, vec2(0.956, 0.292));
        float d2 = dot(p, vec2(-0.454, 0.891));
        float d3 = dot(p, vec2(0.309, -0.951));
        float d4 = dot(p, vec2(-0.838, -0.545));

        float a = sin(d1 * 0.27 + t * 1.15) * 0.14;
        float b = sin(d2 * 0.43 - t * 1.48 + sin(d1 * 0.13) * 0.8) * 0.085;
        float c = cos(d3 * 0.71 + t * 1.95) * 0.045;
        float d = sin(d4 * 1.18 - t * 2.35) * 0.022;
        return a + b + c + d;
      }

      void main() {
        vec2 tUv = (vWorldPos.xz + uWorldSize * 0.5) / uWorldSize;
        float inside =
          smoothstep(0.0, 0.05, tUv.x) *
          (1.0 - smoothstep(0.95, 1.0, tUv.x)) *
          smoothstep(0.0, 0.05, tUv.y) *
          (1.0 - smoothstep(0.95, 1.0, tUv.y));

        float sampledY = uHeightMin + texture2D(uTerrainHeightTex, clamp(tUv, 0.0, 1.0)).r * uHeightSpan;
        float terrainY = mix(uHeightMin, sampledY, inside);

        float depth = max(0.0, vWorldPos.y - terrainY);

        float camDistToFrag = length(cameraPosition - vWorldPos);
        float normalDetail = 1.0 - smoothstep(45.0, 175.0, camDistToFrag);
        float eps = 0.28;
        float hC = waveHeight(vWorldPos.xz, uTime);
        float hX = waveHeight(vWorldPos.xz + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(vWorldPos.xz + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3(((hC - hX) / eps) * normalDetail, 1.0, ((hC - hZ) / eps) * normalDetail));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 Sun = normalize(uSunDir);

        vec3 shallowWarm = vec3(0.18, 0.67, 0.69);
        vec3 shallowFrost = vec3(0.45, 0.72, 0.84);
        vec3 shallowColor = mix(shallowWarm, shallowFrost, uFrost);

        vec3 deepWarm = vec3(0.025, 0.14, 0.22);
        vec3 deepFrost = vec3(0.07, 0.20, 0.32);
        vec3 deepColor = mix(deepWarm, deepFrost, uFrost);

        float beer = 1.0 - exp(-depth * 0.62);
        vec3 waterBody = mix(shallowColor, deepColor, beer);

        // Brighter readable moonlight floor at night so coastline & reefs stay vivid
        float dayLight = smoothstep(-0.08, 0.35, Sun.y);
        waterBody *= mix(0.62, 1.0, dayLight);

        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - cosTheta, 4.2);
        vec3 reflColor = mix(uSkyHorizon, uSkyZenith, 0.32);
        vec3 color = mix(waterBody, reflColor, fresnel * 0.72);

        // Specular sun or silver moon glint along active overhead light direction
        vec3 H = normalize(L + V);
        float glintPower = mix(0.65, 1.15, dayLight);
        float spec = pow(max(dot(N, H), 0.0), 110.0) * smoothstep(0.02, 0.28, L.y);
        color += uSunColor * spec * glintPower;

        // Animated shoreline foam + icy coastal shelf accent under glaciation
        float foamWave = sin(depth * 14.0 - uTime * 2.4 + hC * 9.0) * 0.5 + 0.5;
        float edgeFoam = (1.0 - smoothstep(0.02, 0.58 + uFrost * 0.55, depth)) * inside;
        float foamMask = smoothstep(0.30 - uFrost * 0.12, 0.72, edgeFoam * 0.85 + foamWave * edgeFoam * 0.45);
        vec3 foamTint = mix(vec3(0.72, 0.84, 0.92), vec3(0.95, 0.98, 0.99), max(dayLight * 0.9, uFrost));
        color = mix(color, foamTint, foamMask * 0.88);

        float camDist = length(vWorldPos.xz);
        float horizonFade = smoothstep(105.0, 225.0, camDist);
        color = mix(color, uSkyHorizon, horizonFade);

        float alpha = mix(0.66, 0.98, clamp(beer + fresnel * 0.55 + foamMask, 0.0, 1.0));
        alpha = mix(1.0, alpha, smoothstep(0.0, 0.25, inside));
        alpha = mix(alpha, 1.0, horizonFade);

        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0;
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}
