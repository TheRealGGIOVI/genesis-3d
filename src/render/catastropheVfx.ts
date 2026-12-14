/** Lightweight climate catastrophe VFX (Ice Age snowfall + Meteor bolide & shockwave). */

import * as THREE from "three";

const SNOW_COUNT = 520;
const ASH_COUNT = 120;

export class CatastropheVfx {
  readonly group = new THREE.Group();

  private readonly snowPoints: THREE.Points;
  private readonly snowGeo: THREE.BufferGeometry;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowPositions: Float32Array;

  private readonly bolideMesh: THREE.Mesh;
  private readonly bolideMat: THREE.MeshBasicMaterial;
  private readonly shockRing: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly ashPoints: THREE.Points;
  private readonly ashGeo: THREE.BufferGeometry;
  private readonly ashMat: THREE.PointsMaterial;
  private readonly ashPositions: Float32Array;
  private readonly ashVel: Float32Array;

  private meteorElapsed = -1;
  private meteorStart = new THREE.Vector3();
  private meteorEnd = new THREE.Vector3();
  private meteorStruck = false;

  constructor() {
    // 1. Ice Age snowfall volume over the 140x140 island
    this.snowPositions = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 145;
      this.snowPositions[i * 3 + 1] = 2 + Math.random() * 44;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 145;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute("position", new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      color: 0xe6f6ff,
      size: 0.65,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.visible = false;
    this.snowPoints.frustumCulled = false;

    // 2. Meteor fiery bolide + expanding ground shockwave + rising ember ash
    const bolideGeo = new THREE.IcosahedronGeometry(1.5, 1);
    this.bolideMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    this.bolideMesh = new THREE.Mesh(bolideGeo, this.bolideMat);
    this.bolideMesh.visible = false;

    const ringGeo = new THREE.RingGeometry(0.9, 2.1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockMat = new THREE.MeshBasicMaterial({
      color: 0xff7b47,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shockRing = new THREE.Mesh(ringGeo, this.shockMat);
    this.shockRing.visible = false;

    this.ashPositions = new Float32Array(ASH_COUNT * 3);
    this.ashVel = new Float32Array(ASH_COUNT * 3);
    this.ashGeo = new THREE.BufferGeometry();
    this.ashGeo.setAttribute("position", new THREE.BufferAttribute(this.ashPositions, 3));
    this.ashMat = new THREE.PointsMaterial({
      color: 0xff8c5a,
      size: 0.9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.ashPoints = new THREE.Points(this.ashGeo, this.ashMat);
    this.ashPoints.visible = false;
    this.ashPoints.frustumCulled = false;

    this.group.add(this.snowPoints, this.bolideMesh, this.shockRing, this.ashPoints);
  }

  triggerMeteorVisual(targetPos: THREE.Vector3): void {
    this.meteorEnd.copy(targetPos);
    this.meteorStart.set(targetPos.x + 52, targetPos.y + 72, targetPos.z - 42);
    this.meteorElapsed = 0;
    this.meteorStruck = false;

    this.bolideMesh.visible = true;
    this.bolideMesh.position.copy(this.meteorStart);
    this.shockRing.visible = false;
    this.ashPoints.visible = false;

    for (let i = 0; i < ASH_COUNT; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 14;
      this.ashPositions[i * 3] = targetPos.x;
      this.ashPositions[i * 3 + 1] = targetPos.y + 0.5;
      this.ashPositions[i * 3 + 2] = targetPos.z;
      this.ashVel[i * 3] = Math.cos(ang) * spd;
      this.ashVel[i * 3 + 1] = 4 + Math.random() * 14;
      this.ashVel[i * 3 + 2] = Math.sin(ang) * spd;
    }
    (this.ashGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number, glaciation: number): void {
    if (glaciation > 0.04) {
      this.snowPoints.visible = true;
      this.snowMat.opacity = Math.min(0.85, glaciation * 0.85);
      const posAttr = this.snowGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i++) {
        let x = this.snowPositions[i * 3] - dt * (1.8 + (i % 5) * 0.35);
        let y = this.snowPositions[i * 3 + 1] - dt * (6.2 + (i % 7) * 0.65);
        let z = this.snowPositions[i * 3 + 2] + dt * 1.1;
        if (y < 0.2) {
          y = 46;
          x = (Math.random() - 0.5) * 145;
          z = (Math.random() - 0.5) * 145;
        }
        this.snowPositions[i * 3] = x;
        this.snowPositions[i * 3 + 1] = y;
        this.snowPositions[i * 3 + 2] = z;
      }
      posAttr.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }

    if (this.meteorElapsed >= 0) {
      this.meteorElapsed += dt;
      const fallDuration = 0.85;
      if (this.meteorElapsed < fallDuration) {
        const t = this.meteorElapsed / fallDuration;
        this.bolideMesh.position.lerpVectors(this.meteorStart, this.meteorEnd, t * t);
        this.bolideMesh.rotation.x += dt * 7;
        this.bolideMesh.rotation.y += dt * 5;
      } else {
        if (!this.meteorStruck) {
          this.meteorStruck = true;
          this.bolideMesh.visible = false;
          this.shockRing.visible = true;
          this.shockRing.position.set(this.meteorEnd.x, this.meteorEnd.y + 0.35, this.meteorEnd.z);
          this.ashPoints.visible = true;
        }
        const postT = this.meteorElapsed - fallDuration;
        if (postT < 2.2) {
          const p = postT / 2.2;
          this.shockRing.scale.setScalar(1 + p * 16);
          this.shockMat.opacity = (1 - p) * 0.88;
        } else {
          this.shockRing.visible = false;
        }

        if (postT < 3.2) {
          const pAsh = postT / 3.2;
          this.ashMat.opacity = (1 - pAsh) * 0.85;
          const posAttr = this.ashGeo.getAttribute("position") as THREE.BufferAttribute;
          for (let i = 0; i < ASH_COUNT; i++) {
            this.ashPositions[i * 3] += this.ashVel[i * 3] * dt;
            this.ashPositions[i * 3 + 1] += this.ashVel[i * 3 + 1] * dt;
            this.ashPositions[i * 3 + 2] += this.ashVel[i * 3 + 2] * dt;
            this.ashVel[i * 3 + 1] -= 9.2 * dt;
          }
          posAttr.needsUpdate = true;
        } else {
          this.ashPoints.visible = false;
          this.meteorElapsed = -1;
        }
      }
    }
  }

  dispose(): void {
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.bolideMesh.geometry.dispose();
    this.bolideMat.dispose();
    this.shockRing.geometry.dispose();
    this.shockMat.dispose();
    this.ashGeo.dispose();
    this.ashMat.dispose();
  }
}
