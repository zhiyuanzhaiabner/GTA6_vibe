import * as THREE from 'three';
import type { TextureLibrary } from '../core/textures';
import { getTerrainHeight } from './cityLayout';

/**
 * Manages Chinatown dragon gates, overhead lantern strings, and back-alley props
 * (dumpsters & steel fire escapes). Flat non-enterable storefront facade panels have been
 * removed; all shops are now fully modeled walk-in interiors built by WalkInStoreBuilder.
 */
export class StorefrontBuilder {
  private lanternMat!: THREE.MeshBasicMaterial;

  private dumpsterMatrices: THREE.Matrix4[] = [];
  private fireEscapeMatrices: THREE.Matrix4[] = [];
  private lanternMatrices: THREE.Matrix4[] = [];
  private lanternColors: THREE.Color[] = [];
  private dummy = new THREE.Object3D();

  constructor(private scene: THREE.Scene, private textures: TextureLibrary) {
    this.lanternMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 0.45, 0.25),
    });
  }

  /**
   * Retained as a no-op for API compatibility with CityBuilder / DistrictDetails.
   * Flat unmodeled PlaneGeometry storefront panels are intentionally disabled so every
   * commercial shop in the city is a real walk-in interior from WalkInStoreBuilder.
   */
  public addStorefront(
    _x: number,
    _y: number,
    _z: number,
    _width: number,
    _rotY: number,
    _presetIdx: number,
    _withBistro = true
  ): void {
    // No-op: fake non-enterable storefront boxes/panels removed.
  }

  /**
   * Convenience helper to place a back-alley dumpster and optional fire escape stack.
   */
  public addAlleyProps(x: number, y: number, z: number, rotY: number, floors = 4): void {
    this.addDumpster(x, y, z, rotY);
    if (floors >= 3) {
      this.addFireEscape(x, y, z, rotY, floors);
    }
  }

  /**
   * Queues a green steel back-alley dumpster.
   */
  public addDumpster(x: number, y: number, z: number, rotY: number): void {
    this.dummy.position.set(x, y + 0.72, z);
    this.dummy.rotation.set(0, rotY, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.dumpsterMatrices.push(this.dummy.matrix.clone());
  }

  /**
   * Queues exterior steel fire-escape balconies up the back-alley wall of a brick building.
   */
  public addFireEscape(x: number, baseY: number, z: number, rotY: number, floors: number): void {
    const count = Math.min(5, Math.max(2, floors - 1));
    for (let f = 1; f <= count; f++) {
      this.dummy.position.set(x, baseY + f * 4.2, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.fireEscapeMatrices.push(this.dummy.matrix.clone());
    }
  }

  /**
   * Strings glowing red & gold Chinatown lanterns across a street.
   */
  public addLanternString(x0: number, z0: number, x1: number, z1: number, heightAboveGround = 9.5, count = 9): void {
    const y0 = getTerrainHeight(x0, z0) + heightAboveGround;
    const y1 = getTerrainHeight(x1, z1) + heightAboveGround;
    const wirePts: THREE.Vector3[] = [];
    for (let i = 0; i <= count + 1; i++) {
      const t = i / (count + 1);
      const sag = Math.sin(t * Math.PI) * 1.45;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const py = y0 + (y1 - y0) * t - sag;
      wirePts.push(new THREE.Vector3(px, py, pz));

      if (i > 0 && i <= count) {
        this.dummy.position.set(px, py - 0.55, pz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.42, 0.56, 0.42);
        this.dummy.updateMatrix();
        this.lanternMatrices.push(this.dummy.matrix.clone());
        this.lanternColors.push(i % 3 === 0 ? new THREE.Color(1.0, 0.76, 0.18) : new THREE.Color(1.0, 0.18, 0.12));
      }
    }
    const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
    const wire = new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: 0x1e2024 }));
    this.scene.add(wire);
  }

  /**
   * Builds an iconic red-and-gold Chinatown Dragon Gate archway over a street.
   */
  public addChinatownGate(x: number, z: number, rotY = 0): void {
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.18 });
    const greenRoofMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.65 });

    // Four crimson columns
    for (const px of [-9.2, -5.6, 5.6, 9.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 9.6, 10), redMat);
      col.position.set(px, 4.8, 0);
      col.castShadow = true;
      g.add(col);
    }
    // Crossbeams
    const beam = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.35, 1.3), redMat);
    beam.position.set(0, 9.2, 0);
    beam.castShadow = true;
    g.add(beam);

    // Ornate pagoda tiered green tile roofs
    const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.1, 3.6), greenRoofMat);
    mainRoof.position.set(0, 11.4, 0);
    mainRoof.castShadow = true;
    g.add(mainRoof);

    const sideRoofL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.85, 2.8), greenRoofMat);
    sideRoofL.position.set(-8.2, 9.8, 0);
    g.add(sideRoofL);
    const sideRoofR = sideRoofL.clone();
    sideRoofR.position.x = 8.2;
    g.add(sideRoofR);

    // Gold emblem plaque
    const plaqueTex = this.textures.makeBannerTexture('CHINATOWN · SAN SOLIS', '#7f1d1d', '#fde047', '#f59e0b');
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 1.65, 0.4),
      new THREE.MeshStandardMaterial({ map: plaqueTex, emissiveMap: plaqueTex, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0.5 })
    );
    plaque.position.set(0, 10.1, 0.72);
    g.add(plaque);
    const plaqueBack = plaque.clone();
    plaqueBack.position.z = -0.72;
    plaqueBack.rotation.y = Math.PI;
    g.add(plaqueBack);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.25, 3.8), goldMat);
    trim.position.set(0, 10.85, 0);
    g.add(trim);

    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.scene.add(g);
  }

  /**
   * Flushes all queued instanced dumpsters, steel fire escapes, and hanging Chinatown lanterns
   * into minimal draw calls.
   */
  public finalize(): void {
    // 1. Back-alley dumpsters
    if (this.dumpsterMatrices.length > 0) {
      const dGeo = new THREE.BoxGeometry(2.1, 1.38, 1.45);
      const dMat = new THREE.MeshStandardMaterial({
        color: 0x26593a,
        map: this.textures.containerMap,
        bumpMap: this.textures.containerBump,
        bumpScale: 0.05,
        roughness: 0.72,
        metalness: 0.35,
      });
      const inst = new THREE.InstancedMesh(dGeo, dMat, this.dumpsterMatrices.length);
      this.dumpsterMatrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      this.scene.add(inst);
    }

    // 2. Exterior steel fire escapes
    if (this.fireEscapeMatrices.length > 0) {
      const fGeo = new THREE.BoxGeometry(3.8, 0.95, 1.25);
      const fMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.78, roughness: 0.45 });
      const inst = new THREE.InstancedMesh(fGeo, fMat, this.fireEscapeMatrices.length);
      this.fireEscapeMatrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }

    // 3. Glowing hanging Chinatown lanterns
    if (this.lanternMatrices.length > 0) {
      const lGeo = new THREE.SphereGeometry(1, 8, 8);
      const inst = new THREE.InstancedMesh(lGeo, this.lanternMat, this.lanternMatrices.length);
      this.lanternMatrices.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, this.lanternColors[i]);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.scene.add(inst);
    }
  }

  public setNightFactor(nightFactor: number): void {
    this.update(nightFactor);
  }

  public update(nightFactor: number): void {
    const lanternScale = 0.85 + nightFactor * 2.2;
    this.lanternMat.color.setRGB(lanternScale * 1.15, lanternScale * 0.52, lanternScale * 0.22);
  }
}
