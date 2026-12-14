/** Atmospheric Rayleigh/Mie sky dome shader synced with solar & moonlit night cycle. */

import * as THREE from "three";

export interface SkyPalette {
  sunDir: THREE.Vector3;
  lightDir: THREE.Vector3;
  sunColor: THREE.Color;
  skyHorizon: THREE.Color;
  skyZenith: THREE.Color;
  fogColor: THREE.Color;
  sunIntensity: number;
  ambientIntensity: number;
  daylight: number;
}

export function computeSolarState(timeOfDay: number): SkyPalette {
  // timeOfDay in [0, 1): 0.00 midnight, 0.25 dawn, 0.50 noon, 0.75 dusk
  const t = ((timeOfDay % 1) + 1) % 1;
  const sunAngle = (t - 0.25) * Math.PI * 2;
  const elev = Math.sin(sunAngle);
  const horiz = Math.cos(sunAngle);

  const sunDir = new THREE.Vector3(horiz * 0.78, elev, 0.54).normalize();
  // High key moonlight angle facing the camera hemisphere so landforms & sleeping dinosaurs read clearly at night
  const moonLightDir = new THREE.Vector3(0.36, 0.78, 0.52).normalize();

  const daylight = THREE.MathUtils.smoothstep(elev, -0.1, 0.28);
  const dayFactor = THREE.MathUtils.smoothstep(elev, -0.08, 0.38);
  const nightFactor = 1 - THREE.MathUtils.smoothstep(elev, -0.12, 0.04);
  const goldenFactor = Math.exp(-Math.pow((elev - 0.08) / 0.17, 2));

  const lightDir = sunDir.clone().lerp(moonLightDir, nightFactor).normalize();

  const nightZenith = new THREE.Color(0x0c1d33);
  const dayZenith = new THREE.Color(0x1f5f9e);
  const twilightZenith = new THREE.Color(0x283659);

  const nightHorizon = new THREE.Color(0x214469);
  const dayHorizon = new THREE.Color(0x9bd2e8);
  const goldenHorizon = new THREE.Color(0xf0935b);

  const skyZenith = nightZenith
    .clone()
    .lerp(dayZenith, dayFactor)
    .lerp(twilightZenith, goldenFactor * 0.5);

  const skyHorizon = nightHorizon
    .clone()
    .lerp(dayHorizon, dayFactor)
    .lerp(goldenHorizon, goldenFactor * 0.78);

  const sunColor = new THREE.Color(0xffeedd).lerp(new THREE.Color(0xff9e5e), goldenFactor);
  const moonTint = new THREE.Color(0xc2e0ff);
  sunColor.lerp(moonTint, nightFactor);

  const fogColor = skyHorizon.clone().lerp(skyZenith, 0.14);
  const sunIntensity = THREE.MathUtils.lerp(
    dayFactor * 2.55 + goldenFactor * 0.7,
    1.32,
    nightFactor,
  );
  const ambientIntensity = 0.78 + dayFactor * 0.22;

  return {
    sunDir,
    lightDir,
    sunColor,
    skyHorizon,
    skyZenith,
    fogColor,
    sunIntensity: Math.max(1.25, sunIntensity),
    ambientIntensity,
    daylight,
  };
}

export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uSunDir: { value: THREE.Vector3 };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uTime: { value: number };
  };
} {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
    uSkyHorizon: { value: new THREE.Color(0x9bd2e8) },
    uSkyZenith: { value: new THREE.Color(0x1f5f9e) },
    uSunColor: { value: new THREE.Color(0xfff1dc) },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float horizonBlend = pow(1.0 - h, 2.35);

        vec3 sky = mix(uSkyZenith, uSkyHorizon, horizonBlend);

        // Solar scatter halo & crisp sun disc above horizon
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunVis = smoothstep(-0.12, 0.06, uSunDir.y);
        sky += uSunColor * pow(sunDot, 10.0) * 0.34 * sunVis;
        sky += uSunColor * smoothstep(0.9983, 0.9994, sunDot) * 1.45 * sunVis;

        // Luminous full Moon visible above the northern horizon + soft lunar corona at night
        float moonVis = (1.0 - smoothstep(-0.14, 0.08, uSunDir.y)) * smoothstep(-0.02, 0.14, dir.y);
        if (moonVis > 0.01) {
          vec3 moonDir = normalize(vec3(-0.34, 0.25, -0.9));
          float moonDot = max(dot(dir, moonDir), 0.0);
          sky += vec3(0.48, 0.66, 0.88) * pow(moonDot, 16.0) * 0.45 * moonVis;
          sky += vec3(0.92, 0.96, 1.0) * smoothstep(0.998, 0.999, moonDot) * 1.45 * moonVis;
        }

        // Crisp procedural starfield emerging during twilight and night
        float nightMask = (1.0 - smoothstep(-0.22, 0.08, uSunDir.y)) * smoothstep(0.03, 0.35, dir.y);
        if (nightMask > 0.01) {
          vec3 grid = floor(dir * 260.0);
          float rnd = hash31(grid);
          if (rnd > 0.9942) {
            float twinkle = 0.68 + 0.32 * sin(uTime * 2.2 + rnd * 90.0);
            sky += vec3(0.84, 0.92, 1.0) * nightMask * twinkle * (rnd - 0.9942) * 210.0;
          }
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 40, 24), material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
