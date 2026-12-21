/** Orchestrates Three.js WebGLRenderer, OrbitControls, solar cycle, island lifecycle, and stats. */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Timer } from "three/addons/misc/Timer.js";
import { ProceduralSoundscape } from "../audio/soundscape";
import { generateIsland, sculptTerrain, type TerrainData } from "../sim/terrain";
import type {
  CatastropheType,
  ClimateCrater,
  ClimateState,
  CreatureMorph,
  EcosystemStats,
  EvolutionParams,
  FieldTool,
  InspectedCreatureSnapshot,
  SimSpeed,
  WorkerInMessage,
  WorkerOutMessage,
  WorldBeacon,
} from "../sim/ecosystemTypes";
import { CatastropheVfx } from "./catastropheVfx";
import { EcosystemRenderer } from "./ecosystemRenderer";
import { FieldLabRenderer } from "./fieldLabRenderer";
import { buildInstancedFlora, type FloraRenderGroup } from "./floraRenderer";
import { computeSolarState, createSkyDome } from "./skyShader";
import { buildTerrainResources } from "./terrainMesh";
import { createOceanWater, type WaterUniforms } from "./waterShader";

export type CameraPreset = "overview" | "shoreline" | "summit";

export interface SceneTelemetry {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  floraCount: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [78, 52, 82], target: [0, 3.5, 0] },
  shoreline: { pos: [48, 12, 54], target: [6, 1.2, 6] },
  summit: { pos: [30, 32, 30], target: [0, 7.5, 0] },
};

export class WorldScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly timer = new Timer();

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sky: ReturnType<typeof createSkyDome>;
  private water: { mesh: THREE.Mesh; uniforms: WaterUniforms } | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainHeightTex: THREE.DataTexture | null = null;
  private terrainApplyClimate:
    | ((glaciation: number, drought: number, crater: ClimateCrater | null) => void)
    | null = null;
  private terrainSyncFromData: (() => void) | null = null;
  private floraGroup: FloraRenderGroup | null = null;
  private terrainData: TerrainData;
  private readonly ecosystemRenderer: EcosystemRenderer;
  private readonly catastropheVfx: CatastropheVfx;
  private readonly fieldLab: FieldLabRenderer;
  private readonly soundscape: ProceduralSoundscape;
  private readonly worker: Worker;

  private activeTool: FieldTool = "inspect";
  private brushRadius = 8;
  private spawnMorph: CreatureMorph = 0;
  private isPainting = false;
  private lastPaintTimeMs = 0;
  private latestBeacons: WorldBeacon[] = [];
  private latestInspected: InspectedCreatureSnapshot | null = null;
  private latestDaylight = 1;
  private readonly seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tmpBrushHit = new THREE.Vector3();
  private readonly tmpLivePos = new THREE.Vector3();

  private solarPaused = false;
  private simPaused = false;
  private snapshotCounter = 0;
  private timeOfDay = 0.42; // Crisp late-morning sunlit angle by default
  private solarSpeed = 0.012; // Full day/night cycle ~83s when unpaused
  private lastSentDaylight = -1;
  private latestClimate: ClimateState = {
    active: "none",
    intensity: 0,
    remainingSec: 0,
    glaciation: 0,
    drought: 0,
    crater: null,
    daylight: 1,
  };

  private selectedCreatureId: number | null = null;
  private followSelected = false;
  private hasPrevFollowPos = false;
  private readonly prevFollowPos = new THREE.Vector3();
  private readonly tmpFollowPos = new THREE.Vector3();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownButton = -1;
  private lastHoverCheckMs = 0;

  private camTransition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  private fpsFrames = 0;
  private fpsElapsed = 0;
  private emittedInitialStats = false;
  private telemetryCallback?: (stats: SceneTelemetry) => void;
  private timeCallback?: (tod: number) => void;
  private ecosystemCallback?: (stats: EcosystemStats) => void;
  private inspectedCallback?: (snapshot: InspectedCreatureSnapshot | null) => void;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialSeed = 2048,
    callbacks?: {
      initialTimeOfDay?: number;
      initialClimate?: Exclude<CatastropheType, "none">;
      onTelemetry?: (stats: SceneTelemetry) => void;
      onTimeUpdate?: (tod: number) => void;
      onEcosystemStats?: (stats: EcosystemStats) => void;
      onInspectedCreature?: (snapshot: InspectedCreatureSnapshot | null) => void;
    },
  ) {
    this.container = container;
    if (callbacks?.initialTimeOfDay !== undefined) {
      this.timeOfDay = ((callbacks.initialTimeOfDay % 1) + 1) % 1;
    }
    this.telemetryCallback = callbacks?.onTelemetry;
    this.timeCallback = callbacks?.onTimeUpdate;
    this.ecosystemCallback = callbacks?.onEcosystemStats;
    this.inspectedCallback = callbacks?.onInspectedCreature;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x9bd2e8, 0.0036);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 900);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.minDistance = 20;
    this.controls.maxDistance = 165;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.465;

    this.hemiLight = new THREE.HemisphereLight(0xd9f2ff, 0x26413b, 0.75);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1dc, 2.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -78;
    this.sunLight.shadow.camera.right = 78;
    this.sunLight.shadow.camera.top = 78;
    this.sunLight.shadow.camera.bottom = -78;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.sky = createSkyDome();
    this.scene.add(this.sky.mesh);

    this.terrainData = generateIsland(initialSeed);
    this.mountIslandResources(this.terrainData);

    this.ecosystemRenderer = new EcosystemRenderer();
    this.scene.add(this.ecosystemRenderer.group);

    this.catastropheVfx = new CatastropheVfx();
    this.scene.add(this.catastropheVfx.group);

    this.fieldLab = new FieldLabRenderer();
    this.scene.add(this.fieldLab.group);

    this.soundscape = new ProceduralSoundscape();

    const initialSolar = computeSolarState(this.timeOfDay);
    this.lastSentDaylight = initialSolar.daylight;
    this.latestDaylight = initialSolar.daylight;

    this.worker = new Worker(new URL("../sim/ecosystem.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
      const msg = ev.data;
      if (msg.type === "snapshot") {
        this.ecosystemRenderer.applySnapshot(
          msg.creatures,
          msg.creatureCount,
          msg.food,
          msg.foodCount,
        );
        this.latestClimate = msg.stats.climate;
        this.latestBeacons = msg.stats.beacons;
        this.fieldLab.recordTrailSnapshot(msg.creatures, msg.creatureCount, this.simPaused ? 0 : 1 / 30);
        this.terrainApplyClimate?.(
          this.latestClimate.glaciation,
          this.latestClimate.drought,
          this.latestClimate.crater,
        );
        if (this.water) {
          this.water.uniforms.uFrost.value = this.latestClimate.glaciation;
        }
        this.snapshotCounter++;
        if (this.snapshotCounter === 1 || this.snapshotCounter % 4 === 0) {
          if (this.snapshotCounter === 1) this.emittedInitialStats = false;
          this.ecosystemCallback?.(msg.stats);
        }
        if (msg.inspected) {
          this.latestInspected = msg.inspected;
          this.selectedCreatureId = msg.inspected.id;
          this.ecosystemRenderer.setSelectedCreatureId(
            msg.inspected.alive ? msg.inspected.id : null,
          );
          if (this.snapshotCounter === 1 || this.snapshotCounter % 2 === 0 || !msg.inspected.alive) {
            this.inspectedCallback?.(msg.inspected);
          }
        }
      }
    };
    this.postWorker({
      type: "init",
      seed: initialSeed,
      prewarmTicks: 60,
      daylight: initialSolar.daylight,
      initialClimate: callbacks?.initialClimate,
    });

    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);

    this.applySolarState(this.timeOfDay);
    this.timer.connect(document);
    this.renderer.setAnimationLoop(this.animate);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private mountIslandResources(terrain: TerrainData): void {
    const { mesh, heightTexture, applyClimate, syncFromTerrain } = buildTerrainResources(terrain);
    this.terrainMesh = mesh;
    this.terrainHeightTex = heightTexture;
    this.terrainApplyClimate = applyClimate;
    this.terrainSyncFromData = syncFromTerrain;
    this.scene.add(mesh);

    const water = createOceanWater(heightTexture, terrain.worldSize);
    this.water = water;
    this.scene.add(water.mesh);

    const flora = buildInstancedFlora(terrain.floraSpawns);
    this.floraGroup = flora;
    this.scene.add(flora.group);
  }

  private unmountIslandResources(): void {
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.terrainMesh = null;
    }
    if (this.water) {
      this.scene.remove(this.water.mesh);
      this.water.mesh.geometry.dispose();
      (this.water.mesh.material as THREE.Material).dispose();
      this.water = null;
    }
    if (this.terrainHeightTex) {
      this.terrainHeightTex.dispose();
      this.terrainHeightTex = null;
    }
    if (this.floraGroup) {
      this.scene.remove(this.floraGroup.group);
      this.floraGroup.dispose();
      this.floraGroup = null;
    }
  }

  private raycastTerrainPoint(event: PointerEvent, out: THREE.Vector3): boolean {
    this.setPointerNdc(event);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.terrainMesh) {
      const hits = this.raycaster.intersectObject(this.terrainMesh, false);
      if (hits.length > 0) {
        out.copy(hits[0].point);
        return true;
      }
    }
    return this.raycaster.ray.intersectPlane(this.seaPlane, out) !== null;
  }

  private applyToolStamp(pt: THREE.Vector3): void {
    const t = this.activeTool;
    if (t === "raise" || t === "lower" || t === "oasis") {
      const deltaH = t === "raise" ? 0.65 : t === "lower" ? -0.65 : 0;
      const fertDelta = t === "oasis" ? 0.5 : 0;
      sculptTerrain(this.terrainData, pt.x, pt.z, this.brushRadius, deltaH, fertDelta);
      this.terrainSyncFromData?.();
      this.floraGroup?.reground(this.terrainData);
      this.postWorker({
        type: "sculptTerrain",
        x: pt.x,
        z: pt.z,
        radius: this.brushRadius,
        deltaHeight: deltaH,
        fertilityDelta: fertDelta,
      });
    } else if (t === "food") {
      this.postWorker({ type: "dropFood", x: pt.x, z: pt.z, radius: this.brushRadius * 0.6 });
    } else if (t === "spawn") {
      this.postWorker({ type: "spawnDinosaur", morph: this.spawnMorph, x: pt.x, z: pt.z });
    } else if (t === "lure" || t === "hazard") {
      this.postWorker({ type: "placeBeacon", kind: t, x: pt.x, z: pt.z });
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.pointerDownButton = event.button;

    if (event.button === 0 && this.activeTool !== "inspect") {
      if (this.raycastTerrainPoint(event, this.tmpBrushHit)) {
        this.applyToolStamp(this.tmpBrushHit);
        this.lastPaintTimeMs = performance.now();
        this.fieldLab.setBrushState(this.activeTool, this.brushRadius, this.tmpBrushHit);
      }
      if (
        this.activeTool === "raise" ||
        this.activeTool === "lower" ||
        this.activeTool === "oasis" ||
        this.activeTool === "food"
      ) {
        this.isPainting = true;
      }
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    this.isPainting = false;
    if (this.activeTool !== "inspect") return;
    if (this.pointerDownButton !== 0 || event.button !== 0) return;
    if (Math.hypot(event.clientX - this.pointerDownX, event.clientY - this.pointerDownY) >= 6) {
      return;
    }
    this.setPointerNdc(event);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hitId = this.ecosystemRenderer.pickCreature(this.raycaster);
    if (hitId !== null) {
      this.selectCreature(hitId);
    } else if (this.selectedCreatureId !== null) {
      this.selectCreature(null);
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.activeTool !== "inspect") {
      const hit = this.raycastTerrainPoint(event, this.tmpBrushHit);
      this.fieldLab.setBrushState(this.activeTool, this.brushRadius, hit ? this.tmpBrushHit : null);
      this.renderer.domElement.style.cursor = hit ? "crosshair" : "";
      if (this.isPainting && hit && (event.buttons & 1) === 1) {
        const now = performance.now();
        if (now - this.lastPaintTimeMs >= 65) {
          this.lastPaintTimeMs = now;
          this.applyToolStamp(this.tmpBrushHit);
        }
      }
      return;
    }

    if (event.buttons !== 0) return;
    const now = performance.now();
    if (now - this.lastHoverCheckMs < 75) return;
    this.lastHoverCheckMs = now;

    this.setPointerNdc(event);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hitId = this.ecosystemRenderer.pickCreature(this.raycaster);
    this.renderer.domElement.style.cursor = hitId !== null ? "pointer" : "";
  };

  private setPointerNdc(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  private postWorker(msg: WorkerInMessage): void {
    this.worker.postMessage(msg);
  }

  selectCreature(id: number | null): void {
    this.selectedCreatureId = id;
    this.hasPrevFollowPos = false;
    this.ecosystemRenderer.setSelectedCreatureId(id);
    if (id === null) {
      this.followSelected = false;
      this.latestInspected = null;
      this.inspectedCallback?.(null);
    }
    this.postWorker({ type: "selectCreature", creatureId: id });
  }

  setFieldTool(tool: FieldTool): void {
    this.activeTool = tool;
    this.isPainting = false;
    if (tool === "inspect") {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.fieldLab.setBrushState("inspect", this.brushRadius, null);
      this.renderer.domElement.style.cursor = "";
    } else {
      // Left-drag sculpts/paints while right-drag smoothly orbits camera
      this.controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
  }

  setBrushRadius(radius: number): void {
    this.brushRadius = Math.max(4, Math.min(18, radius));
  }

  setSpawnMorph(morph: CreatureMorph): void {
    this.spawnMorph = morph;
  }

  cloneInspectedCreature(count = 3): void {
    if (this.selectedCreatureId === null) return;
    this.postWorker({ type: "cloneCreature", creatureId: this.selectedCreatureId, count });
  }

  clearBeacons(): void {
    this.postWorker({ type: "clearBeacons" });
  }

  setEvolutionParams(params: Partial<EvolutionParams>): void {
    this.postWorker({ type: "setEvolutionParams", params });
  }

  fastForward(ticks = 900): void {
    this.postWorker({ type: "fastForward", ticks });
  }

  setVisionEnabled(enabled: boolean): void {
    this.fieldLab.setVisionEnabled(enabled);
  }

  setTrailsEnabled(enabled: boolean): void {
    this.fieldLab.setTrailsEnabled(enabled);
  }

  setAudioEnabled(enabled: boolean): void {
    this.soundscape.setEnabled(enabled);
  }

  selectSpeciesChampion(speciesId: number): void {
    this.hasPrevFollowPos = false;
    this.postWorker({ type: "selectSpeciesChampion", speciesId });
  }

  selectTopChampion(): void {
    this.hasPrevFollowPos = false;
    this.postWorker({ type: "selectTopChampion" });
  }

  setFollowSelected(follow: boolean): void {
    this.followSelected = follow;
    this.hasPrevFollowPos = false;
    if (
      follow &&
      this.selectedCreatureId !== null &&
      this.ecosystemRenderer.getCreatureWorldPosition(this.selectedCreatureId, this.tmpFollowPos)
    ) {
      const dist = this.camera.position.distanceTo(this.tmpFollowPos);
      if (dist > 28) {
        const dir = this.camera.position.clone().sub(this.tmpFollowPos).normalize();
        const targetCam = this.tmpFollowPos
          .clone()
          .addScaledVector(dir, 18)
          .add(new THREE.Vector3(0, 5.5, 0));
        targetCam.y = Math.max(targetCam.y, this.tmpFollowPos.y + 4.5);
        this.camTransition = {
          startPos: this.camera.position.clone(),
          endPos: targetCam,
          startTarget: this.controls.target.clone(),
          endTarget: new THREE.Vector3(
            this.tmpFollowPos.x,
            this.tmpFollowPos.y + 0.9,
            this.tmpFollowPos.z,
          ),
          elapsed: 0,
          duration: 0.65,
        };
      }
    }
  }

  regenerateIsland(seed: number): TerrainData {
    this.unmountIslandResources();
    this.ecosystemRenderer.reset();
    this.fieldLab.reset();
    this.latestBeacons = [];
    this.latestInspected = null;
    this.selectedCreatureId = null;
    this.followSelected = false;
    this.hasPrevFollowPos = false;
    this.inspectedCallback?.(null);
    this.snapshotCounter = 0;
    this.terrainData = generateIsland(seed);
    this.mountIslandResources(this.terrainData);
    this.applySolarState(this.timeOfDay);
    this.postWorker({
      type: "reset",
      seed,
      prewarmTicks: 60,
      daylight: computeSolarState(this.timeOfDay).daylight,
    });
    return this.terrainData;
  }

  triggerCatastrophe(kind: Exclude<CatastropheType, "none">): void {
    if (kind === "meteor") {
      // Find central dry land target so meteor crater is dramatic and visible
      let bestX = 0;
      let bestZ = 0;
      let bestY = this.terrainData.sampleHeight(0, 0);
      if (bestY <= this.terrainData.seaLevel + 0.6) {
        outer: for (let r = 4; r <= 32; r += 4) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const cx = Math.cos(ang) * r;
            const cz = Math.sin(ang) * r;
            const cy = this.terrainData.sampleHeight(cx, cz);
            if (cy > this.terrainData.seaLevel + 0.6) {
              bestX = cx;
              bestZ = cz;
              bestY = cy;
              break outer;
            }
          }
        }
      }
      this.catastropheVfx.triggerMeteorVisual(new THREE.Vector3(bestX, bestY, bestZ));
      this.soundscape.playMeteorBoom();
      this.postWorker({ type: "triggerCatastrophe", kind: "meteor", x: bestX, z: bestZ });
      return;
    }
    this.postWorker({ type: "triggerCatastrophe", kind });
  }

  clearCatastrophe(): void {
    this.postWorker({ type: "clearCatastrophe" });
  }

  setSimPaused(paused: boolean): void {
    this.simPaused = paused;
    this.postWorker({ type: "setPaused", paused });
  }

  setSimSpeed(speed: SimSpeed): void {
    this.postWorker({ type: "setSpeed", speed });
  }

  setSolarPaused(paused: boolean): void {
    this.solarPaused = paused;
  }

  setTimeOfDay(value: number): void {
    this.timeOfDay = ((value % 1) + 1) % 1;
    this.applySolarState(this.timeOfDay);
  }

  flyToPreset(preset: CameraPreset): void {
    this.followSelected = false;
    this.hasPrevFollowPos = false;
    const targetCfg = CAMERA_PRESETS[preset];
    this.camTransition = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...targetCfg.pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...targetCfg.target),
      elapsed: 0,
      duration: 0.9,
    };
  }

  private applySolarState(tod: number): void {
    const state = computeSolarState(tod);
    this.sunLight.position.copy(state.lightDir).multiplyScalar(115);
    this.sunLight.color.copy(state.sunColor);
    this.sunLight.intensity = state.sunIntensity;

    this.hemiLight.intensity = state.ambientIntensity;
    this.hemiLight.color.copy(state.skyHorizon).lerp(new THREE.Color(0xffffff), 0.35);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(state.fogColor);
    }

    this.sky.uniforms.uSunDir.value.copy(state.sunDir);
    this.sky.uniforms.uSkyHorizon.value.copy(state.skyHorizon);
    this.sky.uniforms.uSkyZenith.value.copy(state.skyZenith);
    this.sky.uniforms.uSunColor.value.copy(state.sunColor);

    if (this.water) {
      this.water.uniforms.uSunDir.value.copy(state.sunDir);
      this.water.uniforms.uLightDir.value.copy(state.lightDir);
      this.water.uniforms.uSunColor.value.copy(state.sunColor);
      this.water.uniforms.uSkyHorizon.value.copy(state.skyHorizon);
      this.water.uniforms.uSkyZenith.value.copy(state.skyZenith);
    }

    this.latestDaylight = state.daylight;
    this.ecosystemRenderer.setNightGlow(1 - state.daylight);

    if (Math.abs(state.daylight - this.lastSentDaylight) >= 0.03) {
      this.lastSentDaylight = state.daylight;
      this.postWorker({ type: "setDaylight", daylight: state.daylight });
    }
  }

  private readonly animate = (): void => {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const elapsed = this.timer.getElapsed();

    if (!this.solarPaused) {
      this.timeOfDay = (this.timeOfDay + dt * this.solarSpeed) % 1;
      this.applySolarState(this.timeOfDay);
    }

    this.sky.uniforms.uTime.value = elapsed;
    if (this.water) {
      this.water.uniforms.uTime.value = elapsed;
    }

    if (this.camTransition) {
      this.camTransition.elapsed += dt;
      const rawT = Math.min(1, this.camTransition.elapsed / this.camTransition.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.camTransition.startPos, this.camTransition.endPos, ease);
      this.controls.target.lerpVectors(
        this.camTransition.startTarget,
        this.camTransition.endTarget,
        ease,
      );
      if (rawT >= 1) this.camTransition = null;
    }

    this.ecosystemRenderer.update(this.simPaused ? 0 : dt, elapsed, this.terrainData);
    this.catastropheVfx.update(this.simPaused ? 0 : dt, this.latestClimate.glaciation);
    this.soundscape.update(this.latestDaylight, this.latestClimate.glaciation);

    let livePos: THREE.Vector3 | null = null;
    if (
      this.latestInspected &&
      this.latestInspected.alive &&
      this.ecosystemRenderer.getCreatureWorldPosition(this.latestInspected.id, this.tmpLivePos)
    ) {
      livePos = this.tmpLivePos;
    }
    this.fieldLab.update(elapsed, this.latestBeacons, this.latestInspected, livePos);

    if (
      this.followSelected &&
      this.selectedCreatureId !== null &&
      !this.camTransition &&
      this.ecosystemRenderer.getCreatureWorldPosition(this.selectedCreatureId, this.tmpFollowPos)
    ) {
      if (this.hasPrevFollowPos) {
        const dx = this.tmpFollowPos.x - this.prevFollowPos.x;
        const dy = this.tmpFollowPos.y - this.prevFollowPos.y;
        const dz = this.tmpFollowPos.z - this.prevFollowPos.z;
        this.camera.position.x += dx;
        this.camera.position.y += dy;
        this.camera.position.z += dz;
        this.controls.target.x += dx;
        this.controls.target.y += dy;
        this.controls.target.z += dz;
      }
      this.controls.target.lerp(
        this.tmpFollowPos.set(this.tmpFollowPos.x, this.tmpFollowPos.y + 0.9, this.tmpFollowPos.z),
        Math.min(1, dt * 8),
      );
      this.ecosystemRenderer.getCreatureWorldPosition(this.selectedCreatureId, this.prevFollowPos);
      this.hasPrevFollowPos = true;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (!this.emittedInitialStats) {
      this.emittedInitialStats = true;
      this.telemetryCallback?.({
        fps: 60,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        floraCount: this.floraGroup?.totalInstances ?? 0,
      });
    }

    this.fpsFrames++;
    this.fpsElapsed += dt;
    if (this.fpsElapsed >= 0.25) {
      this.telemetryCallback?.({
        fps: Math.round(this.fpsFrames / this.fpsElapsed),
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        floraCount: this.floraGroup?.totalInstances ?? 0,
      });
      this.timeCallback?.(this.timeOfDay);
      this.fpsFrames = 0;
      this.fpsElapsed = 0;
    }
  };

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.worker.terminate();
    this.ecosystemRenderer.dispose();
    this.catastropheVfx.dispose();
    this.fieldLab.dispose();
    this.soundscape.dispose();
    this.resizeObserver.disconnect();
    this.timer.disconnect();
    this.timer.dispose();
    this.controls.dispose();
    this.unmountIslandResources();
    this.scene.remove(this.sky.mesh);
    this.sky.mesh.geometry.dispose();
    (this.sky.mesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
