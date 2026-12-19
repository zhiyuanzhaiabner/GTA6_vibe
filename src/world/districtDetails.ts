import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { PhysicsWorld } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';
import type { VfxSystem } from '../graphics/vfx';
import type { GraphicsPreset } from '../core/types';
import { getMarinBluffHeight, getTerrainHeight, type CityBlock } from './cityLayout';

interface CullableCluster {
  obj: THREE.Object3D;
  center: THREE.Vector3;
  radius: number;
}

/**
 * Heavily batched (InstancedMesh + distance-culled) Phase 1.9 architectural details,
 * district-specific streetlights, landmarks, piers, boats, rooftop water towers,
 * skybridges, Lombard switchback, Golden Gate Park stone bridges, and Marin overlooks.
 */
export class DistrictDetailsBuilder {
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private dummy = new THREE.Object3D();

  // Instanced queues populated during city generation
  private ledLampPos: THREE.Vector3[] = [];
  private amberLampPos: THREE.Vector3[] = [];
  private globeLampPos: THREE.Vector3[] = [];
  private sodiumLampPos: THREE.Vector3[] = [];
  private waterTowerPos: THREE.Vector3[] = [];
  private pagodaRoofs: { x: number; y: number; z: number; w: number; d: number }[] = [];
  private stoopTransforms: { x: number; y: number; z: number; rotY: number }[] = [];
  private fenceTransforms: { x: number; y: number; z: number; rotY: number; len: number }[] = [];
  private uplightTransforms: { x: number; y: number; z: number; w: number; rotY: number }[] = [];
  private steamVents: THREE.Vector3[] = [];
  private cullClusters: CullableCluster[] = [];

  // Dynamic night-glow materials
  private matLedBulb!: THREE.MeshBasicMaterial;
  private matAmberBulb!: THREE.MeshBasicMaterial;
  private matGlobeBulb!: THREE.MeshBasicMaterial;
  private matSodiumBulb!: THREE.MeshBasicMaterial;
  private matUplight!: THREE.MeshBasicMaterial;

  public drawDistance = 240;
  private steamDensityScale = 1.0;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary
  ) {
    this.matLedBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.1, 2.8) });
    this.matAmberBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.45, 0.45) });
    this.matGlobeBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.15, 1.55) });
    this.matSodiumBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.25, 0.25) });
    this.matUplight = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 1.35, 2.6),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  public setDrawDistance(dist: number): void {
    this.drawDistance = Math.max(100, dist);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    switch (preset) {
      case 'low':
        this.drawDistance = 140;
        this.steamDensityScale = 0.25;
        break;
      case 'medium':
        this.drawDistance = 240;
        this.steamDensityScale = 0.65;
        break;
      case 'high':
        this.drawDistance = 360;
        this.steamDensityScale = 1.0;
        break;
      case 'ultra':
        this.drawDistance = 540;
        this.steamDensityScale = 1.25;
        break;
    }
  }

  public queueDistrictLamp(kind: 'led' | 'amber' | 'globe' | 'sodium', x: number, y: number, z: number): void {
    const p = new THREE.Vector3(x, y, z);
    if (kind === 'led') this.ledLampPos.push(p);
    else if (kind === 'amber') this.amberLampPos.push(p);
    else if (kind === 'globe') this.globeLampPos.push(p);
    else this.sodiumLampPos.push(p);
  }

  public queueWaterTower(x: number, y: number, z: number): void {
    this.waterTowerPos.push(new THREE.Vector3(x, y, z));
  }

  public queuePagodaRoof(x: number, y: number, z: number, w: number, d: number): void {
    this.pagodaRoofs.push({ x, y, z, w, d });
  }

  public queueVictorianStoop(x: number, y: number, z: number, rotY: number): void {
    this.stoopTransforms.push({ x, y, z, rotY });
  }

  public queueChainLinkFence(x: number, y: number, z: number, rotY: number, len = 14): void {
    this.fenceTransforms.push({ x, y, z, rotY, len });
  }

  public queueFinancialUplight(x: number, y: number, z: number, w: number, rotY: number): void {
    this.uplightTransforms.push({ x, y, z, w, rotY });
  }

  public queueSteamVent(x: number, y: number, z: number): void {
    this.steamVents.push(new THREE.Vector3(x, y, z));
  }

  /**
   * 1. Financial District: Multi-level elevated glass-and-steel skybridges spanning between 2x downtown towers.
   */
  public buildFinancialSkybridges(): void {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      metalness: 0.45,
      roughness: 0.12,
      transparent: true,
      opacity: 0.62,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.78,
      roughness: 0.3,
    });
    // Positioned cleanly across streets between Financial District high-rise blocks (clear of bank blocks 7,5 & 8,6)
    const bridges: { x: number; y: number; z: number; len: number; rotY: number }[] = [
      { x: 384, y: 28, z: -188, len: 42, rotY: 0 },
      { x: 384, y: 52, z: -188, len: 42, rotY: 0 },
      { x: 512, y: 34, z: -188, len: 42, rotY: 0 },
      { x: 512, y: 60, z: -188, len: 42, rotY: 0 },
      { x: 448, y: 36, z: -128, len: 40, rotY: Math.PI / 2 },
      { x: 512, y: 42, z: -64, len: 42, rotY: 0 },
      { x: 576, y: 32, z: 0, len: 46, rotY: Math.PI / 2 },
      { x: 318, y: 38, z: -248, len: 40, rotY: Math.PI / 2 },
    ];

    const group = new THREE.Group();
    for (const b of bridges) {
      const sub = new THREE.Group();
      const tube = new THREE.Mesh(new THREE.BoxGeometry(b.len, 4.4, 5.2), glassMat);
      sub.add(tube);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(b.len + 0.4, 0.7, 5.6), steelMat);
      floor.position.y = -2.1;
      sub.add(floor);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.len + 0.4, 0.55, 5.6), steelMat);
      roof.position.y = 2.2;
      sub.add(roof);
      sub.position.set(b.x, b.y, b.z);
      sub.rotation.y = b.rotY;
      group.add(sub);
    }
    this.scene.add(group);
    this.cullClusters.push({ obj: group, center: new THREE.Vector3(448, 38, -140), radius: 280 });
  }

  /**
   * 3. Painted Ladies & Pacific Heights: Winding Lombard-style brick switchback street with flowerbed hedges!
   */
  public buildLombardSwitchback(block: CityBlock): void {
    const group = new THREE.Group();
    const brickMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickPlaza.map,
      bumpMap: this.textures.brickPlaza.bumpMap,
      bumpScale: 0.1,
      roughness: 0.88,
    });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x26643a, roughness: 0.88 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

    // Create 6 S-curve brick switchback ramps climbing the block
    const turns = 6;
    const zStart = block.cz - block.sizeZ * 0.44;
    const zEnd = block.cz + block.sizeZ * 0.44;
    const hedgeMatrices: THREE.Matrix4[] = [];
    const flowerMatrices: THREE.Matrix4[] = [];
    const flowerColors: THREE.Color[] = [];
    const bloomPalette = [0xf43f5e, 0xec4899, 0xa855f7, 0xfb923c, 0x60a5fa];

    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const z = zStart + (zEnd - zStart) * t;
      const x = block.cx + Math.sin(t * Math.PI * turns) * (block.sizeX * 0.3);
      const y = getTerrainHeight(x, z) + WORLD.SIDEWALK_HEIGHT + 0.12;
      pts.push(new THREE.Vector3(x, y, z));
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const yaw = Math.atan2(dir.x, dir.z);
      const pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z));

      const seg = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, len + 1.2), brickMat);
      seg.position.copy(mid);
      seg.rotation.set(pitch, yaw, 0, 'YXZ');
      seg.receiveShadow = true;
      group.add(seg);

      // Terraced brick retaining planter tucked inside each hairpin curve (grounds Lombard on steep Nob Hill)
      if (i % 2 === 0) {
        const side = i % 4 === 0 ? 1 : -1;
        const hx = mid.x + Math.cos(yaw) * side * 5.2;
        const hz = mid.z - Math.sin(yaw) * side * 5.2;
        const hy = getTerrainHeight(hx, hz) + WORLD.SIDEWALK_HEIGHT + 0.55;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.8, 3.2), brickMat);
        wall.position.set(hx, hy - 0.75, hz);
        wall.rotation.y = yaw;
        group.add(wall);

        this.dummy.position.set(hx, hy, hz);
        this.dummy.rotation.set(0, yaw, 0);
        this.dummy.scale.set(2.4, 1.1, 2.8);
        this.dummy.updateMatrix();
        hedgeMatrices.push(this.dummy.matrix.clone());

        this.dummy.position.set(hx, hy + 0.65, hz);
        this.dummy.scale.set(1.4, 0.55, 1.8);
        this.dummy.updateMatrix();
        flowerMatrices.push(this.dummy.matrix.clone());
        flowerColors.push(new THREE.Color(bloomPalette[i % bloomPalette.length]));
      }
    }

    if (hedgeMatrices.length > 0) {
      const hInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hedgeMat, hedgeMatrices.length);
      hedgeMatrices.forEach((m, i) => hInst.setMatrixAt(i, m));
      hInst.instanceMatrix.needsUpdate = true;
      group.add(hInst);

      const fInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.65, 0), flowerMat, flowerMatrices.length);
      flowerMatrices.forEach((m, i) => {
        fInst.setMatrixAt(i, m);
        fInst.setColorAt(i, flowerColors[i]);
      });
      fInst.instanceMatrix.needsUpdate = true;
      if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
      group.add(fInst);
    }

    // Vintage globe lamps flanking the switchback
    for (let z = zStart; z <= zEnd; z += 22) {
      const xL = block.cx - block.sizeX * 0.42;
      const xR = block.cx + block.sizeX * 0.42;
      this.queueDistrictLamp('globe', xL, getTerrainHeight(xL, z) + WORLD.SIDEWALK_HEIGHT, z);
      this.queueDistrictLamp('globe', xR, getTerrainHeight(xR, z) + WORLD.SIDEWALK_HEIGHT, z);
    }

    this.scene.add(group);
    this.cullClusters.push({ obj: group, center: new THREE.Vector3(block.cx, 18, block.cz), radius: 95 });
  }

  /**
   * 4. Fisherman's Wharf & Embarcadero: Wooden seaside piers jutting east into SF Bay,
   *    seafood market stalls, and instanced docked fishing trawlers & luxury yachts!
   */
  public buildFishermansWharfPiers(): void {
    const group = new THREE.Group();
    const boardMat = new THREE.MeshStandardMaterial({ map: this.textures.boardwalkMap, roughness: 0.86 });
    const pileMat = new THREE.MeshStandardMaterial({ color: 0x453526, roughness: 0.94 });
    const awningMat = new THREE.MeshStandardMaterial({
      map: this.textures.makeAwningTexture('#b91c1c', '#f8fafc'),
      roughness: 0.82,
    });
    const stallMat = new THREE.MeshStandardMaterial({
      map: this.textures.makeBannerTexture('FRESH CRAB · CHOWDER', '#1e293b', '#fde047', '#ef4444'),
      roughness: 0.55,
    });

    const pierZs = [-480, -240, 120, 360];
    const pileMatrices: THREE.Matrix4[] = [];
    const boatHullMats: THREE.Matrix4[] = [];
    const boatCabinMats: THREE.Matrix4[] = [];
    const boatMastMats: THREE.Matrix4[] = [];
    const boatColors: THREE.Color[] = [];
    const hullPalette = [0xf8fafc, 0x0f4c81, 0xb91c1c, 0x15803d, 0xe2e8f0];

    for (let pi = 0; pi < pierZs.length; pi++) {
      const pz = pierZs[pi];
      const pierLen = 176;
      const xStart = 796;
      const px = xStart + pierLen * 0.5; // 884 (runs cleanly under Embarcadero coastal highway at X=836, Y=11.5)
      const deck = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 0.75, 20), boardMat);
      deck.position.set(px, 1.4, pz);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      this.physics.addStaticBox(
        px,
        1.4,
        pz,
        pierLen * 0.5,
        0.38,
        10,
        { kind: 'ground', id: `wharf_pier_${pi}`, material: 'wood' },
        0.95,
        this.worldMask
      );

      // Pier pilings reaching cleanly into SF Bay seabed
      for (let x = xStart + 10; x <= xStart + pierLen - 6; x += 18) {
        for (const side of [-8.8, 8.8]) {
          this.dummy.position.set(x, -1.8, pz + side);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          pileMatrices.push(this.dummy.matrix.clone());
        }
      }

      // Seafood market stalls along the outer wharf section (east of highway X=856)
      for (const sx of [872, 916, 948]) {
        const stall = new THREE.Mesh(new THREE.BoxGeometry(10, 3.4, 4.6), stallMat);
        stall.position.set(sx, 3.45, pz - 5.4);
        stall.castShadow = true;
        group.add(stall);
        const awn = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.2, 3.2), awningMat);
        awn.position.set(sx, 4.9, pz - 3.0);
        awn.rotation.x = 0.25;
        group.add(awn);
      }

      // Docked fishing trawlers & yachts moored alongside each pier
      for (let b = 0; b < 4; b++) {
        const bx = 866 + b * 28;
        const side = b % 2 === 0 ? 1 : -1;
        const bz = pz + side * 15.8;
        this.dummy.position.set(bx, WORLD.OCEAN_LEVEL + 0.55, bz);
        this.dummy.rotation.set(0, side > 0 ? 0.06 : Math.PI - 0.06, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        boatHullMats.push(this.dummy.matrix.clone());
        boatColors.push(new THREE.Color(hullPalette[(pi * 4 + b) % hullPalette.length]));

        this.dummy.position.set(bx - 1.4 * side, WORLD.OCEAN_LEVEL + 2.15, bz);
        this.dummy.updateMatrix();
        boatCabinMats.push(this.dummy.matrix.clone());

        this.dummy.position.set(bx + 1.2 * side, WORLD.OCEAN_LEVEL + 4.8, bz);
        this.dummy.updateMatrix();
        boatMastMats.push(this.dummy.matrix.clone());
      }
    }

    if (pileMatrices.length > 0) {
      const pInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.38, 7.2, 6), pileMat, pileMatrices.length);
      pileMatrices.forEach((m, i) => pInst.setMatrixAt(i, m));
      pInst.instanceMatrix.needsUpdate = true;
      group.add(pInst);
    }

    if (boatHullMats.length > 0) {
      const hullMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, clearcoat: 0.65 });
      const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
      const mastMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.35 });

      const hInst = new THREE.InstancedMesh(new THREE.BoxGeometry(11.5, 2.2, 4.2), hullMat, boatHullMats.length);
      const cInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 2.2, 3.2), cabinMat, boatCabinMats.length);
      const mInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.14, 7.4, 6), mastMat, boatMastMats.length);
      boatHullMats.forEach((m, i) => {
        hInst.setMatrixAt(i, m);
        hInst.setColorAt(i, boatColors[i]);
        cInst.setMatrixAt(i, boatCabinMats[i]);
        mInst.setMatrixAt(i, boatMastMats[i]);
      });
      hInst.instanceMatrix.needsUpdate = true;
      if (hInst.instanceColor) hInst.instanceColor.needsUpdate = true;
      cInst.instanceMatrix.needsUpdate = true;
      mInst.instanceMatrix.needsUpdate = true;
      hInst.castShadow = true;
      group.add(hInst, cInst, mInst);
    }

    this.scene.add(group);
    this.cullClusters.push({ obj: group, center: new THREE.Vector3(884, 4, -60), radius: 520 });
  }

  /**
   * 6a. Golden Gate Park: Sprawling lush urban meadows, reflective park pond, and stone arch bridges!
   * Trees are planted organically by TreeLibrary (zero cone/sphere foliage here).
   */
  public buildGoldenGateParkBlock(
    block: CityBlock,
    _treeOut?: { x: number; y: number; z: number; scale: number; kind: 'cypress' | 'pine' }[]
  ): void {
    void _treeOut;
    const group = new THREE.Group();
    const cx = block.cx;
    const cz = block.cz;
    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;

    // Lush grassy meadow turf covering the park block
    const meadowMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass.map,
      bumpMap: this.textures.grass.bumpMap,
      bumpScale: 0.08,
      roughnessMap: this.textures.grass.roughnessMap,
      roughness: 0.94,
    });
    const meadow = new THREE.Mesh(new THREE.PlaneGeometry(block.sizeX - 2, block.sizeZ - 2), meadowMat);
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.set(cx, baseY + 0.06, cz);
    meadow.receiveShadow = true;
    group.add(meadow);

    // Reflective park lake + arched stone bridge in the center of the park block
    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 0.25, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x0d9488, roughness: 0.06, clearcoat: 1.0, metalness: 0.12 })
    );
    pond.scale.set(1.4, 1, 0.78);
    pond.position.set(cx, baseY + 0.14, cz);
    group.add(pond);

    // Stone arch bridge spanning across the park pond
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.cliff.map,
      bumpMap: this.textures.cliff.bumpMap,
      bumpScale: 0.12,
      color: 0xa8a29e,
      roughness: 0.9,
    });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.75, 32), stoneMat);
    bridgeDeck.position.set(cx, baseY + 1.85, cz);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    group.add(bridgeDeck);

    // Arched abutment piers & stone parapets
    for (const side of [-2.85, 2.85]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.15, 32), stoneMat);
      parapet.position.set(cx + side, baseY + 2.55, cz);
      group.add(parapet);
    }
    for (const zEnd of [-13.5, 13.5]) {
      const abut = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 3.8), stoneMat);
      abut.position.set(cx, baseY + 0.85, cz + zEnd);
      group.add(abut);
    }

    // Classic park globe lamps along bridge approaches
    this.queueDistrictLamp('globe', cx - 4.4, baseY, cz - 19);
    this.queueDistrictLamp('globe', cx + 4.4, baseY, cz + 19);
    this.queueDistrictLamp('globe', cx - 4.4, baseY, cz + 19);
    this.queueDistrictLamp('globe', cx + 4.4, baseY, cz - 19);

    this.scene.add(group);
    this.cullClusters.push({ obj: group, center: new THREE.Vector3(cx, baseY, cz), radius: 130 });
  }

  /**
   * 6b. Marin Headlands Cliffside Scenic Overlooks overlooking the 2x Golden Gate Bridge & SF skyline!
   */
  public buildMarinScenicOverlooks(): void {
    const group = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      color: 0x9ca3af,
      roughness: 0.88,
    });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 });

    // Positioned cleanly on West & East Marin Headlands ridges clear of Hwy 101 (-395) and Fort Solis ([-320, 680])
    const overlooks: [number, number][] = [
      [-620, -1930],
      [780, -1930],
    ];
    for (const [ox, oz] of overlooks) {
      const oy = Math.max(26, getMarinBluffHeight(ox, oz));
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 4.8, 16), stoneMat);
      pad.position.set(ox, oy - 1.6, oz);
      pad.castShadow = true;
      pad.receiveShadow = true;
      group.add(pad);

      // Viewing fence posts around the southern cliff overlook edge
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI;
        const px = ox + Math.cos(a) * 17.0;
        const pz = oz + Math.sin(a) * 17.0;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.35, 0.35), railMat);
        post.position.set(px, oy + 1.2, pz);
        group.add(post);
      }
      this.physics.addStaticBox(
        ox,
        oy - 1.6,
        oz,
        17,
        2.4,
        17,
        { kind: 'ground', id: `marin_overlook_${ox}`, material: 'concrete' },
        1.0,
        this.worldMask
      );
    }

    this.scene.add(group);
    this.cullClusters.push({ obj: group, center: new THREE.Vector3(80, 32, -1930), radius: 850 });
  }

  /**
   * Flushes all queued district streetlights, rooftop water towers, pagoda roofs,
   * Victorian front stoops, chain-link fences, and Financial District uplights into batched InstancedMeshes.
   */
  public finalize(): void {
    const poleSteel = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.3 });
    const poleIron = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.75, roughness: 0.38 });

    const flushLamps = (
      positions: THREE.Vector3[],
      poleMat: THREE.Material,
      bulbGeo: THREE.BufferGeometry,
      bulbMat: THREE.Material,
      height: number,
      bulbOffsetY: number
    ) => {
      if (positions.length === 0) return;
      const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, height, 6);
      const pInst = new THREE.InstancedMesh(poleGeo, poleMat, positions.length);
      const bInst = new THREE.InstancedMesh(bulbGeo, bulbMat, positions.length);
      positions.forEach((p, i) => {
        this.dummy.position.set(p.x, p.y + height * 0.5, p.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        pInst.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(p.x, p.y + bulbOffsetY, p.z);
        this.dummy.updateMatrix();
        bInst.setMatrixAt(i, this.dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      bInst.instanceMatrix.needsUpdate = true;
      this.scene.add(pInst, bInst);
    };

    // 1. District-specific streetlamp families (8 draw calls total for the entire metropolis!)
    flushLamps(this.ledLampPos, poleSteel, new THREE.BoxGeometry(1.6, 0.22, 0.45), this.matLedBulb, 8.6, 8.65);
    flushLamps(this.amberLampPos, poleIron, new THREE.CylinderGeometry(0.32, 0.24, 0.75, 8), this.matAmberBulb, 6.8, 7.1);
    flushLamps(this.globeLampPos, poleIron, new THREE.SphereGeometry(0.42, 8, 8), this.matGlobeBulb, 5.6, 5.95);
    flushLamps(this.sodiumLampPos, poleSteel, new THREE.BoxGeometry(1.3, 0.28, 0.55), this.matSodiumBulb, 8.2, 8.25);

    // 2. Mission & SoMa Rooftop Wooden Water Towers (3 draw calls total)
    if (this.waterTowerPos.length > 0) {
      const woodMat = new THREE.MeshStandardMaterial({
        map: this.textures.boardwalkMap,
        color: 0x8a5a3c,
        roughness: 0.9,
      });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.8 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x262b33, metalness: 0.7, roughness: 0.5 });

      const tankInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.1, 2.1, 3.8, 10), woodMat, this.waterTowerPos.length);
      const coneInst = new THREE.InstancedMesh(new THREE.ConeGeometry(2.35, 1.5, 10), roofMat, this.waterTowerPos.length);
      const trestleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 3.2, 2.8), legMat, this.waterTowerPos.length);

      this.waterTowerPos.forEach((p, i) => {
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.position.set(p.x, p.y + 1.6, p.z);
        this.dummy.updateMatrix();
        trestleInst.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(p.x, p.y + 4.9, p.z);
        this.dummy.updateMatrix();
        tankInst.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(p.x, p.y + 7.55, p.z);
        this.dummy.updateMatrix();
        coneInst.setMatrixAt(i, this.dummy.matrix);
      });
      tankInst.instanceMatrix.needsUpdate = true;
      coneInst.instanceMatrix.needsUpdate = true;
      trestleInst.instanceMatrix.needsUpdate = true;
      tankInst.castShadow = true;
      this.scene.add(trestleInst, tankInst, coneInst);
    }

    // 3. Chinatown Ornate Tiered Pagoda Roofs (2 draw calls total)
    if (this.pagodaRoofs.length > 0) {
      const tileMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42, metalness: 0.25 });
      const eaveMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
      const tier1 = new THREE.InstancedMesh(new THREE.ConeGeometry(0.8, 2.6, 4), tileMat, this.pagodaRoofs.length);
      const trim = new THREE.InstancedMesh(new THREE.BoxGeometry(1.08, 0.55, 1.08), eaveMat, this.pagodaRoofs.length);
      this.pagodaRoofs.forEach((r, i) => {
        this.dummy.position.set(r.x, r.y + 1.35, r.z);
        this.dummy.rotation.set(0, Math.PI * 0.25, 0);
        this.dummy.scale.set(r.w, 1, r.d);
        this.dummy.updateMatrix();
        tier1.setMatrixAt(i, this.dummy.matrix);

        this.dummy.position.set(r.x, r.y + 0.25, r.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(r.w, 1, r.d);
        this.dummy.updateMatrix();
        trim.setMatrixAt(i, this.dummy.matrix);
      });
      tier1.instanceMatrix.needsUpdate = true;
      trim.instanceMatrix.needsUpdate = true;
      tier1.castShadow = true;
      this.scene.add(tier1, trim);
    }

    // 4. Victorian Front Stoops (1 draw call total)
    if (this.stoopTransforms.length > 0) {
      const stoopMat = new THREE.MeshStandardMaterial({
        map: this.textures.concreteMap,
        color: 0xd6d3d1,
        roughness: 0.85,
      });
      const sInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 1.2, 2.2), stoopMat, this.stoopTransforms.length);
      this.stoopTransforms.forEach((s, i) => {
        this.dummy.position.set(s.x, s.y + 0.6, s.z);
        this.dummy.rotation.set(0, s.rotY, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        sInst.setMatrixAt(i, this.dummy.matrix);
      });
      sInst.instanceMatrix.needsUpdate = true;
      this.scene.add(sInst);
    }

    // 5. Mission / SoMa Chain-Link Fences (1 draw call total)
    if (this.fenceTransforms.length > 0) {
      const fenceMat = new THREE.MeshStandardMaterial({
        map: this.textures.chainLinkMap,
        alphaTest: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
        metalness: 0.65,
        roughness: 0.45,
      });
      const fInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 2.8), fenceMat, this.fenceTransforms.length);
      this.fenceTransforms.forEach((f, i) => {
        this.dummy.position.set(f.x, f.y + 1.4, f.z);
        this.dummy.rotation.set(0, f.rotY, 0);
        this.dummy.scale.set(f.len, 1, 1);
        this.dummy.updateMatrix();
        fInst.setMatrixAt(i, this.dummy.matrix);
      });
      fInst.instanceMatrix.needsUpdate = true;
      this.scene.add(fInst);
    }

    // 6. Financial District Cool Blue-White Nighttime Architectural Uplighting (1 draw call total)
    if (this.uplightTransforms.length > 0) {
      const uInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 16), this.matUplight, this.uplightTransforms.length);
      this.uplightTransforms.forEach((u, i) => {
        this.dummy.position.set(u.x, u.y + 8, u.z);
        this.dummy.rotation.set(0, u.rotY, 0);
        this.dummy.scale.set(u.w, 1, 1);
        this.dummy.updateMatrix();
        uInst.setMatrixAt(i, this.dummy.matrix);
      });
      uInst.instanceMatrix.needsUpdate = true;
      this.scene.add(uInst);
    }
  }

  public update(dt: number, sky: SkyAtmosphere, vfx: VfxSystem, cameraPos: THREE.Vector3): void {
    const nf = sky.nightFactor;
    const dayDim = 0.22;
    this.matLedBulb.color.setRGB((dayDim + nf * 1.4) * 0.85, (dayDim + nf * 1.9) * 0.95, dayDim + nf * 2.6);
    this.matAmberBulb.color.setRGB(dayDim + nf * 2.6, (dayDim + nf * 1.45), dayDim + nf * 0.35);
    this.matGlobeBulb.color.setRGB(dayDim + nf * 2.3, dayDim + nf * 2.05, dayDim + nf * 1.45);
    this.matSodiumBulb.color.setRGB(dayDim + nf * 2.8, dayDim + nf * 1.15, dayDim + nf * 0.18);
    this.matUplight.opacity = nf * 0.24;

    // Distance-cull heavy landmark clusters based on active graphics preset (Low/Med/High/Ultra)
    const maxD = this.drawDistance + 120;
    for (const c of this.cullClusters) {
      const dist = cameraPos.distanceTo(c.center);
      c.obj.visible = dist < maxD + c.radius;
    }

    // Rising Chinatown street steam vents when camera is nearby (scaled by preset for Intel HD 6000)
    const steamChance = dt * 7 * this.steamDensityScale;
    if (steamChance > 0) {
      for (const sv of this.steamVents) {
        if (cameraPos.distanceToSquared(sv) < 120 * 120 && Math.random() < steamChance) {
          vfx.spawnSmoke(sv, 0xdbeafe, 0.7, 2.8, 1.5);
        }
      }
    }
  }
}
