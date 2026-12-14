/** Atmospheric Rayleigh/Mie sky dome shader synced with solar elevation cycle. */

import * as THREE from "three";

export interface SkyPalette {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  skyHorizon: THREE.Color;
  skyZenith: THREE.Color;
  fogColor: THREE.Color;
  sunIntensity: number;
  ambientIntensity: number;
}

export function computeSolarState(timeOfDay: number): SkyPalette {
  // timeOfDay in [0, 1): 0.00 midnight, 0.25 dawn, 0.50 noon, 0.75 dusk
  const t = ((timeOfDay % 1) + 1) % 1;
  const sunAngle = (t - 0.25) * Math.PI * 2;
  const elev = Math.sin(sunAngle);
  const horiz = Math.cos(sunAngle);

  const sunDir = new THREE.Vector3(horiz * 0.78, elev, 0.54).normalize();

  const dayFactor = THREE.MathUtils.smoothstep(elev, -0.08, 0.38);
  const goldenFactor = Math.exp(-Math.pow((elev - 0.08) / 0.17, 2));

  const nightZenith = new THREE.Color(0x040b16);
  const dayZenith = new THREE.Color(0x1f5f9e);
  const twilightZenith = new THREE.Color(0x283659);

  const nightHorizon = new THREE.Color(0x0b1c2d);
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
  if (elev < -0.05) sunColor.setHex(0x6b9ac4);

  const fogColor = skyHorizon.clone().lerp(skyZenith, 0.14);
  const sunIntensity = Math.max(0.22, dayFactor * 2.55 + goldenFactor * 0.7);
  const ambientIntensity = 0.28 + dayFactor * 0.58;

  return {
    sunDir,
    sunColor,
    skyHorizon,
    skyZenith,
    fogColor,
    sunIntensity,
    ambientIntensity,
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

        // Subtle solar scatter halo & crisp sun disc above horizon
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunVis = smoothstep(-0.12, 0.06, uSunDir.y);
        sky += uSunColor * pow(sunDot, 10.0) * 0.34 * sunVis;
        sky += uSunColor * smoothstep(0.9983, 0.9994, sunDot) * 1.45 * sunVis;

        // Crisp procedural starfield emerging during twilight and night
        float nightMask = smoothstep(0.08, -0.22, uSunDir.y) * smoothstep(0.03, 0.35, dir.y);
        if (nightMask > 0.01) {
          vec3 grid = floor(dir * 260.0);
          float rnd = hash31(grid);
          if (rnd > 0.9945) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + rnd * 90.0);
            sky += vec3(0.82, 0.91, 1.0) * nightMask * twinkle * (rnd - 0.9945) * 190.0;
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
