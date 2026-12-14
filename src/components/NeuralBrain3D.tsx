import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { InspectedCreatureSnapshot } from "../sim/ecosystemTypes";

interface NodeVisual {
  id: number;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  pos: THREE.Vector3;
  type: "input" | "bias" | "hidden" | "output";
}

function buildBrainSignature(creature: InspectedCreatureSnapshot): string {
  const enabledCount = creature.connections.reduce((acc, c) => acc + (c.enabled ? 1 : 0), 0);
  return `${creature.id}:${creature.nodes.length}:${enabledCount}`;
}

export function NeuralBrain3D({ creature }: { creature: InspectedCreatureSnapshot }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const creatureRef = useRef<InspectedCreatureSnapshot>(creature);
  creatureRef.current = creature;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const width = container.clientWidth || 260;
    const height = container.clientHeight || 208;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 40);
    camera.position.set(0.3, 0.8, 5.9);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 10.5;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.75;

    const stopAutoRotate = () => {
      controls.autoRotate = false;
    };
    controls.addEventListener("start", stopAutoRotate);

    const ambient = new THREE.AmbientLight(0xd9f2ff, 0.9);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(3, 5, 4);
    scene.add(ambient, keyLight);

    const networkGroup = new THREE.Group();
    scene.add(networkGroup);

    const sphereGeo = new THREE.SphereGeometry(0.115, 14, 12);
    const biasGeo = new THREE.OctahedronGeometry(0.12, 0);
    const hiddenGeo = new THREE.IcosahedronGeometry(0.135, 1);

    let activeSignature = "";
    let nodeVisuals: NodeVisual[] = [];
    let nodeById = new Map<number, NodeVisual>();
    let lineMesh: THREE.LineSegments | null = null;
    let lineGeo: THREE.BufferGeometry | null = null;
    let lineMat: THREE.LineBasicMaterial | null = null;

    const colPositive = new THREE.Color(0x4ecdc4);
    const colNegative = new THREE.Color(0xfb7185);
    const colNeutral = new THREE.Color(0x475569);
    const colBias = new THREE.Color(0xfbbf24);
    const tmpCol = new THREE.Color();

    const clearGraph = () => {
      for (const nv of nodeVisuals) {
        networkGroup.remove(nv.mesh);
        nv.material.dispose();
      }
      nodeVisuals = [];
      nodeById.clear();
      if (lineMesh) {
        networkGroup.remove(lineMesh);
        lineGeo?.dispose();
        lineMat?.dispose();
        lineMesh = null;
        lineGeo = null;
        lineMat = null;
      }
    };

    const rebuildTopology = (snap: InspectedCreatureSnapshot) => {
      clearGraph();

      const inputBiasNodes = snap.nodes.filter((n) => n.type === "input" || n.type === "bias");
      const hiddenNodes = snap.nodes.filter((n) => n.type === "hidden");
      const outputNodes = snap.nodes.filter((n) => n.type === "output");

      const placeNode = (
        id: number,
        type: "input" | "bias" | "hidden" | "output",
        pos: THREE.Vector3,
      ) => {
        const geo = type === "bias" ? biasGeo : type === "hidden" ? hiddenGeo : sphereGeo;
        const mat = new THREE.MeshStandardMaterial({
          color: 0x64748b,
          emissive: 0x0f172a,
          emissiveIntensity: 0.7,
          roughness: 0.3,
          metalness: 0.15,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pos);
        networkGroup.add(mesh);
        const vis: NodeVisual = { id, mesh, material: mat, pos, type };
        nodeVisuals.push(vis);
        nodeById.set(id, vis);
      };

      const inCount = Math.max(1, inputBiasNodes.length);
      for (let i = 0; i < inputBiasNodes.length; i++) {
        const t = inCount > 1 ? i / (inCount - 1) - 0.5 : 0;
        const y = -t * 2.75;
        const z = Math.sin(t * Math.PI) * 0.42;
        placeNode(inputBiasNodes[i].id, inputBiasNodes[i].type, new THREE.Vector3(-2.15, y, z));
      }

      for (let i = 0; i < hiddenNodes.length; i++) {
        const n = hiddenNodes[i];
        const x = -2.15 + n.layer * 4.3;
        const angle = (n.id * 2.39996) % (Math.PI * 2);
        const radius = 0.55 + ((i % 3) * 0.34);
        const y = Math.cos(angle) * radius * 0.95;
        const z = Math.sin(angle) * radius * 0.85;
        placeNode(n.id, "hidden", new THREE.Vector3(x, y, z));
      }

      const outCount = Math.max(1, outputNodes.length);
      for (let i = 0; i < outputNodes.length; i++) {
        const t = outCount > 1 ? i / (outCount - 1) - 0.5 : 0;
        const y = -t * 1.45;
        placeNode(outputNodes[i].id, "output", new THREE.Vector3(2.15, y, 0));
      }

      const enabledEdges = snap.connections.filter((c) => c.enabled);
      if (enabledEdges.length > 0) {
        const positions = new Float32Array(enabledEdges.length * 6);
        const colors = new Float32Array(enabledEdges.length * 6);
        for (let i = 0; i < enabledEdges.length; i++) {
          const edge = enabledEdges[i];
          const src = nodeById.get(edge.inNode);
          const dst = nodeById.get(edge.outNode);
          if (!src || !dst) continue;
          positions[i * 6] = src.pos.x;
          positions[i * 6 + 1] = src.pos.y;
          positions[i * 6 + 2] = src.pos.z;
          positions[i * 6 + 3] = dst.pos.x;
          positions[i * 6 + 4] = dst.pos.y;
          positions[i * 6 + 5] = dst.pos.z;
        }
        lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        lineGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        lineMat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.72,
        });
        lineMesh = new THREE.LineSegments(lineGeo, lineMat);
        networkGroup.add(lineMesh);
      }
    };

    const syncActivations = (snap: InspectedCreatureSnapshot) => {
      const sig = buildBrainSignature(snap);
      if (sig !== activeSignature) {
        activeSignature = sig;
        rebuildTopology(snap);
      }

      const actMap = new Map<number, number>();
      for (let i = 0; i < snap.nodes.length; i++) {
        actMap.set(snap.nodes[i].id, snap.nodes[i].activation);
      }

      for (let i = 0; i < nodeVisuals.length; i++) {
        const nv = nodeVisuals[i];
        const act = actMap.get(nv.id) ?? 0;
        const mag = Math.min(1, Math.abs(act));

        if (nv.type === "bias") {
          nv.material.color.copy(colBias);
          nv.material.emissive.copy(colBias);
          nv.material.emissiveIntensity = 0.55;
        } else {
          const targetCol = act >= 0 ? colPositive : colNegative;
          tmpCol.copy(colNeutral).lerp(targetCol, Math.min(1, 0.25 + mag * 0.75));
          nv.material.color.copy(tmpCol);
          nv.material.emissive.copy(tmpCol);
          nv.material.emissiveIntensity = 0.25 + mag * 0.85;
        }

        const baseScale = nv.type === "output" ? 1.2 : nv.type === "hidden" ? 1.15 : 0.92;
        nv.mesh.scale.setScalar(baseScale * (0.88 + mag * 0.38));
      }

      if (lineGeo) {
        const colorAttr = lineGeo.getAttribute("color") as THREE.BufferAttribute;
        const arr = colorAttr.array as Float32Array;
        const enabledEdges = snap.connections.filter((c) => c.enabled);

        for (let i = 0; i < enabledEdges.length && i * 6 + 5 < arr.length; i++) {
          const edge = enabledEdges[i];
          const srcAct = actMap.get(edge.inNode) ?? 0;
          const signal = srcAct * edge.weight;
          const strength = Math.min(1, Math.abs(signal) * 0.55);
          const baseCol = edge.weight >= 0 ? colPositive : colNegative;

          tmpCol.copy(colNeutral).lerp(baseCol, 0.22 + strength * 0.78);
          arr[i * 6] = tmpCol.r;
          arr[i * 6 + 1] = tmpCol.g;
          arr[i * 6 + 2] = tmpCol.b;
          arr[i * 6 + 3] = tmpCol.r;
          arr[i * 6 + 4] = tmpCol.g;
          arr[i * 6 + 5] = tmpCol.b;
        }
        colorAttr.needsUpdate = true;
      }
    };

    syncActivations(creatureRef.current);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 260;
      const h = container.clientHeight || 208;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let lastTime = performance.now();
    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min((now - lastTime) * 0.001, 0.1);
      lastTime = now;

      syncActivations(creatureRef.current);
      controls.update(dt);
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      controls.removeEventListener("start", stopAutoRotate);
      controls.dispose();
      clearGraph();
      sphereGeo.dispose();
      biasGeo.dispose();
      hiddenGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className="h-48 w-full cursor-grab overflow-hidden rounded-xl border border-white/10 bg-[#040a0f]/85 active:cursor-grabbing"
    />
  );
}
