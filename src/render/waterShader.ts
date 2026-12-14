/** Custom GLSL ocean surface with Beer-Lambert depth tint, shoreline foam & Fresnel reflection. */

import * as THREE from "three";
import { TERRAIN_HEIGHT_MIN, TERRAIN_HEIGHT_SPAN } from "./terrainMesh";

export interface WaterUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSkyHorizon: THREE.IUniform<THREE.Color>;
  uSkyZenith: THREE.IUniform<THREE.Color>;
  uTerrainHeightTex: THREE.IUniform<THREE.Texture>;
  uWorldSize: THREE.IUniform<number>;
  uHeightMin: THREE.IUniform<number>;
  uHeightSpan: THREE.IUniform<number>;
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
    uSunColor: { value: new THREE.Color(0xfff1dc) },
    uSkyHorizon: { value: new THREE.Color(0x9bd2e8) },
    uSkyZenith: { value: new THREE.Color(0x1f5f9e) },
    uTerrainHeightTex: { value: heightTexture },
    uWorldSize: { value: worldSize },
    uHeightMin: { value: TERRAIN_HEIGHT_MIN },
    uHeightSpan: { value: TERRAIN_HEIGHT_SPAN },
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
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform sampler2D uTerrainHeightTex;
      uniform float uWorldSize;
      uniform float uHeightMin;
      uniform float uHeightSpan;

      varying vec3 vWorldPos;

      float waveHeight(vec2 p, float t) {
        // Non-orthogonal directional swells + subtle noise breakup to avoid regular Moire ripples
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
        // Compute local heightfield coordinates matching terrainMesh orientation
        vec2 tUv = (vWorldPos.xz + uWorldSize * 0.5) / uWorldSize;
        float inside =
          smoothstep(0.0, 0.05, tUv.x) *
          smoothstep(1.0, 0.95, tUv.x) *
          smoothstep(0.0, 0.05, tUv.y) *
          smoothstep(1.0, 0.95, tUv.y);

        float sampledY = uHeightMin + texture2D(uTerrainHeightTex, clamp(tUv, 0.0, 1.0)).r * uHeightSpan;
        float terrainY = mix(uHeightMin, sampledY, inside);

        float depth = max(0.0, vWorldPos.y - terrainY);

        // Attenuate micro-normal strength with distance to eliminate far-field aliasing
        float camDistToFrag = length(cameraPosition - vWorldPos);
        float normalDetail = 1.0 - smoothstep(45.0, 175.0, camDistToFrag);
        float eps = 0.28;
        float hC = waveHeight(vWorldPos.xz, uTime);
        float hX = waveHeight(vWorldPos.xz + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(vWorldPos.xz + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3(((hC - hX) / eps) * normalDetail, 1.0, ((hC - hZ) / eps) * normalDetail));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Beer-Lambert sunlit water absorption: turquoise shallows -> deep oceanic slate
        vec3 shallowColor = vec3(0.18, 0.67, 0.69);
        vec3 deepColor = vec3(0.025, 0.14, 0.22);
        float beer = 1.0 - exp(-depth * 0.62);
        vec3 waterBody = mix(shallowColor, deepColor, beer);

        // Ambient sky tint synced with day/night cycle
        float dayLight = smoothstep(-0.08, 0.35, L.y);
        waterBody *= mix(0.28, 1.0, dayLight);

        // Schlick Fresnel sky reflection
        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - cosTheta, 4.2);
        vec3 reflColor = mix(uSkyHorizon, uSkyZenith, 0.32);
        vec3 color = mix(waterBody, reflColor, fresnel * 0.72);

        // Specular sun glint
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0) * smoothstep(-0.05, 0.2, L.y);
        color += uSunColor * spec * 1.15;

        // Animated organic shoreline foam band
        float foamWave = sin(depth * 14.0 - uTime * 2.4 + hC * 9.0) * 0.5 + 0.5;
        float edgeFoam = (1.0 - smoothstep(0.02, 0.58, depth)) * inside;
        float foamMask = smoothstep(0.32, 0.72, edgeFoam * 0.85 + foamWave * edgeFoam * 0.45);
        vec3 foamTint = mix(vec3(0.75, 0.86, 0.90), vec3(0.95, 0.98, 0.99), dayLight);
        color = mix(color, foamTint, foamMask * 0.85);

        // Horizon atmospheric fade so ocean blends seamlessly into sky horizon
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
