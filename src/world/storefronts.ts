import * as THREE from 'three';
import type { TextureLibrary } from '../core/textures';
import { getTerrainHeight } from './cityLayout';

interface ShopPreset {
  title: string;
  subtitle: string;
  accent: string;
  bg: string;
  awningA: string;
  awningB: string;
  neonHex: number;
}

const SHOP_PRESETS: ShopPreset[] = [
  { title: 'NEON CAFE', subtitle: 'ESPRESSO · PASTRY', accent: '#fb923c', bg: '#231915', awningA: '#b91c1c', awningB: '#f8fafc', neonHex: 0xff8c42 },
  { title: '24/7 MART', subtitle: 'SNACKS · DRINKS · ATM', accent: '#22c55e', bg: '#16201c', awningA: '#15803d', awningB: '#facc15', neonHex: 0x34d399 },
  { title: 'SOLIS TECH', subtitle: 'CYBER · AUDIO · REPAIR', accent: '#38bdf8', bg: '#121a26', awningA: '#0284c7', awningB: '#e2e8f0', neonHex: 0x38bdf8 },
  { title: 'BAY DINER', subtitle: 'ALL DAY BREAKFAST', accent: '#f43f5e', bg: '#22151b', awningA: '#be123c', awningB: '#fff1f2', neonHex: 0xfb7185 },
  { title: 'CLUB VORTEX', subtitle: 'LIVE DJ · LOUNGE', accent: '#c084fc', bg: '#191226', awningA: '#6b21a8', awningB: '#1e1b4b', neonHex: 0xc084fc },
  { title: 'DIM SUM HOUSE', subtitle: 'NOODLES · TEA BAR', accent: '#facc15', bg: '#2b1212', awningA: '#991b1b', awningB: '#f59e0b', neonHex: 0xfacc15 },
  { title: 'NORTH BEACH', subtitle: 'TRATTORIA · GELATO', accent: '#f59e0b', bg: '#241c14', awningA: '#166534', awningB: '#fefce8', neonHex: 0xfbbf24 },
  { title: 'GOLDEN DRAGON', subtitle: 'CURIOS · SILK · HERBS', accent: '#ef4444', bg: '#291010', awningA: '#b91c1c', awningB: '#fde047', neonHex: 0xf87171 },
];

/**
 * Populates San Francisco commercial corridors with buzzing ground-floor storefronts,
 * 3D neon blade signs, striped awnings, outdoor bistro tables/umbrellas, Chinatown
 * hanging lantern strings, and graffiti back-alley props (dumpsters & steel fire escapes).
 * Uses instancing and material caching for minimal draw calls.
 */
export class StorefrontBuilder {
  private shopMaterials: THREE.MeshStandardMaterial[] = [];
  private awningMaterials: THREE.MeshStandardMaterial[] = [];
  private neonMaterials: THREE.MeshBasicMaterial[] = [];
  private lanternMat!: THREE.MeshBasicMaterial;

  private tableMatrices: THREE.Matrix4[] = [];
  private umbrellaMatrices: THREE.Matrix4[] = [];
  private umbrellaColors: THREE.Color[] = [];
  private dumpsterMatrices: THREE.Matrix4[] = [];
  private fireEscapeMatrices: THREE.Matrix4[] = [];
  private lanternMatrices: THREE.Matrix4[] = [];
  private lanternColors: THREE.Color[] = [];
  private bladeMatrices: { mat: THREE.Matrix4; presetIdx: number }[] = [];
  private dummy = new THREE.Object3D();

  constructor(private scene: THREE.Scene, private textures: TextureLibrary) {
    for (const p of SHOP_PRESETS) {
      const st = this.textures.makeStorefrontTexture(p.title, p.subtitle, p.accent, p.bg);
      const shopMat = new THREE.MeshStandardMaterial({
        map: st.map,
        emissiveMap: st.emissiveMap,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.2,
      });
      this.shopMaterials.push(shopMat);

      const awnTex = this.textures.makeAwningTexture(p.awningA, p.awningB);
      this.awningMaterials.push(
        new THREE.MeshStandardMaterial({
          map: awnTex,
          roughness: 0.85,
          metalness: 0.02,
        })
      );

      this.neonMaterials.push(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(p.neonHex).multiplyScalar(1.8),
        })
      );
    }

    this.lanternMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 0.45, 0.25),
    });
  }

  /**
   * Attaches a glowing ground-floor storefront panel, striped awning, projecting 3D neon sign,
   * and optional outdoor bistro table + umbrella along a building's street-facing edge.
   */
  public addStorefront(
    x: number,
    y: number,
    z: number,
    width: number,
    rotY: number,
    presetIdx: number,
    withBistro = true
  ): void {
    const idx = ((presetIdx % SHOP_PRESETS.length) + SHOP_PRESETS.length) % SHOP_PRESETS.length;
    const h = 4.4;
    const w = Math.min(13.5, Math.max(6.5, width));

    // Glowing storefront facade plate
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.shopMaterials[idx]);
    const nx = Math.sin(rotY);
    const nz = Math.cos(rotY);
    panel.position.set(x + nx * 0.12, y + h * 0.5, z + nz * 0.12);
    panel.rotation.y = rotY;
    this.scene.add(panel);

    // Angled striped fabric awning
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.14, 1.85), this.awningMaterials[idx]);
    awning.position.set(x + nx * 0.92, y + 3.18, z + nz * 0.92);
    awning.rotation.y = rotY;
    awning.rotateX(0.28);
    awning.castShadow = true;
    this.scene.add(awning);

    // Projecting 3D neon blade sign
    const rightX = Math.cos(rotY);
    const rightZ = -Math.sin(rotY);
    this.dummy.position.set(x + nx * 1.15 + rightX * (w * 0.42), y + 4.15, z + nz * 1.15 + rightZ * (w * 0.42));
    this.dummy.rotation.set(0, rotY, 0);
    this.dummy.scale.set(0.24, 1.45, 1.55);
    this.dummy.updateMatrix();
    this.bladeMatrices.push({ mat: this.dummy.matrix.clone(), presetIdx: idx });

    // Outdoor bistro table + colorful patio umbrella on sidewalk
    if (withBistro) {
      const tx = x + nx * 2.55 - rightX * (w * 0.18);
      const tz = z + nz * 2.55 - rightZ * (w * 0.18);
      this.dummy.position.set(tx, y + 0.52, tz);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.tableMatrices.push(this.dummy.matrix.clone());

      this.dummy.position.set(tx, y + 2.25, tz);
      this.dummy.rotation.set(0, rotY + 0.4, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.umbrellaMatrices.push(this.dummy.matrix.clone());
      this.umbrellaColors.push(new THREE.Color(SHOP_PRESETS[idx].awningA));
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
   * Flushes all queued instanced bistro tables, patio umbrellas, neon blades, dumpsters,
   * steel fire escapes, and hanging Chinatown lanterns into minimal draw calls.
   */
  public finalize(): void {
    // 1. Bistro tables
    if (this.tableMatrices.length > 0) {
      const tableGeo = new THREE.CylinderGeometry(0.62, 0.14, 0.95, 10);
      const tableMat = new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.65, metalness: 0.25 });
      const inst = new THREE.InstancedMesh(tableGeo, tableMat, this.tableMatrices.length);
      this.tableMatrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      this.scene.add(inst);
    }

    // 2. Patio umbrellas
    if (this.umbrellaMatrices.length > 0) {
      const umbGeo = new THREE.ConeGeometry(1.45, 0.58, 8);
      const umbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
      const inst = new THREE.InstancedMesh(umbGeo, umbMat, this.umbrellaMatrices.length);
      this.umbrellaMatrices.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, this.umbrellaColors[i]);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = true;
      this.scene.add(inst);
    }

    // 3. Projecting 3D neon sign blades (grouped by preset material)
    const bladeGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let p = 0; p < SHOP_PRESETS.length; p++) {
      const list = this.bladeMatrices.filter((b) => b.presetIdx === p);
      if (list.length === 0) continue;
      const inst = new THREE.InstancedMesh(bladeGeo, this.neonMaterials[p], list.length);
      list.forEach((b, i) => inst.setMatrixAt(i, b.mat));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }

    // 4. Back-alley dumpsters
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

    // 5. Exterior steel fire escapes
    if (this.fireEscapeMatrices.length > 0) {
      const fGeo = new THREE.BoxGeometry(3.8, 0.95, 1.25);
      const fMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.78, roughness: 0.45 });
      const inst = new THREE.InstancedMesh(fGeo, fMat, this.fireEscapeMatrices.length);
      this.fireEscapeMatrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }

    // 6. Glowing hanging Chinatown lanterns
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

  public update(nightFactor: number): void {
    const shopEmissive = 0.42 + nightFactor * 1.45;
    for (const m of this.shopMaterials) {
      m.emissiveIntensity = shopEmissive;
    }
    const lanternScale = 0.85 + nightFactor * 2.2;
    this.lanternMat.color.setRGB(lanternScale * 1.15, lanternScale * 0.52, lanternScale * 0.22);
  }
}
