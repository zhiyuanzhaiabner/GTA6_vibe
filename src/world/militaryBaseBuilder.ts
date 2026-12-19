import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { PhysicsWorld } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import type { DestructibleManager } from './destructibles';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface MilitaryBaseStats {
  distinctObjectTypes: number;
  totalObjects: number;
  objectTypeNames: string[];
}

/**
 * Fort Solis Air Base — fortified naval/air force base perched on the
 * Northern Marin Headlands plateau (WORLD.MILITARY_MIN_X..MAX_X, MIN_Z..MAX_Z, Y = 32m).
 *
 * Connected cleanly to the Golden Gate Bridge north exit at (0, -1888) while leaving
 * the south rim Z ∈ [-1916, -1888] west of X=0 clear for the Highway 101 bypass.
 *
 * Builds 60+ genuinely distinct modeled object types with instanced repetition for
 * smooth Base (Intel HD 6000) frame rates and preset-scaled shadow/detail tiers.
 */
export class MilitaryBaseBuilder {
  private readonly worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private readonly baseY = WORLD.MILITARY_BASE_Y;
  private readonly minX = WORLD.MILITARY_MIN_X; // -320
  private readonly maxX = WORLD.MILITARY_MAX_X; // 680
  private readonly minZ = WORLD.MILITARY_MIN_Z; // -2680
  private readonly maxZ = WORLD.MILITARY_MAX_Z; // -1888
  private readonly cx = (WORLD.MILITARY_MIN_X + WORLD.MILITARY_MAX_X) * 0.5; // 180
  private readonly cz = (WORLD.MILITARY_MIN_Z + WORLD.MILITARY_MAX_Z) * 0.5; // -2284

  private objectTypeCounts = new Map<string, number>();
  private rotatingRadars: { obj: THREE.Object3D; speed: number }[] = [];
  private searchlightPivots: { obj: THREE.Object3D; baseYaw: number; phase: number; cone: THREE.Mesh }[] = [];
  private windsockCones: { obj: THREE.Object3D; phase: number }[] = [];
  private approachStrobes: THREE.Mesh[] = [];
  private warningBeacons: THREE.Mesh[] = [];
  private emissiveWindowMats: THREE.MeshStandardMaterial[] = [];
  private floodlightMats: THREE.MeshBasicMaterial[] = [];
  private shadowCasters: THREE.Object3D[] = [];
  private detailInstances: { mesh: THREE.InstancedMesh; fullCount: number; lowFraction: number }[] = [];
  private detailGroups: THREE.Group[] = [];

  private elapsed = 0;
  private built = false;

  // Shared materials cached across the entire base
  private matConcrete!: THREE.MeshStandardMaterial;
  private matDarkConcrete!: THREE.MeshStandardMaterial;
  private matLightConcrete!: THREE.MeshStandardMaterial;
  private matOliveSteel!: THREE.MeshStandardMaterial;
  private matCorrugated!: THREE.MeshStandardMaterial;
  private matCorrugatedOlive!: THREE.MeshStandardMaterial;
  private matCorrugatedTan!: THREE.MeshStandardMaterial;
  private matDarkSteel!: THREE.MeshStandardMaterial;
  private matYellowSafety!: THREE.MeshStandardMaterial;
  private matRedHazard!: THREE.MeshStandardMaterial;
  private matWhitePaint!: THREE.MeshStandardMaterial;
  private matRadomeWhite!: THREE.MeshStandardMaterial;
  private matSandbag!: THREE.MeshStandardMaterial;
  private matEarthBerm!: THREE.MeshStandardMaterial;
  private matGlassGreen!: THREE.MeshStandardMaterial;
  private matGlassLit!: THREE.MeshStandardMaterial;
  private matOrangeWindsock!: THREE.MeshStandardMaterial;
  private matAircraftGrey!: THREE.MeshStandardMaterial;
  private matAircraftDark!: THREE.MeshStandardMaterial;
  private matRubberBlack!: THREE.MeshStandardMaterial;
  private matWood!: THREE.MeshStandardMaterial;
  private matSolarBlue!: THREE.MeshStandardMaterial;
  private matSearchCone!: THREE.MeshBasicMaterial;
  private matFloodBulb!: THREE.MeshBasicMaterial;
  private matBeaconRed!: THREE.MeshBasicMaterial;
  private matStrobeWhite!: THREE.MeshBasicMaterial;
  private matRunwayWhite!: THREE.MeshBasicMaterial;
  private matTaxiBlue!: THREE.MeshBasicMaterial;
  private matThresholdGreen!: THREE.MeshBasicMaterial;
  private matPapiRed!: THREE.MeshBasicMaterial;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private destructibles: DestructibleManager
  ) {
    this.initMaterials();
    this.build();
  }

  private registerObject(typeName: string, count = 1): void {
    this.objectTypeCounts.set(typeName, (this.objectTypeCounts.get(typeName) ?? 0) + count);
  }

  private initMaterials(): void {
    this.matConcrete = new THREE.MeshStandardMaterial({
      color: 0x7a7e78,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.concreteRoughness,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.matDarkConcrete = new THREE.MeshStandardMaterial({
      color: 0x525654,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.09,
      roughness: 0.92,
      metalness: 0.05,
    });
    this.matLightConcrete = new THREE.MeshStandardMaterial({
      color: 0xaab0aa,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.matOliveSteel = new THREE.MeshStandardMaterial({
      color: 0x4b5544,
      roughness: 0.62,
      metalness: 0.42,
    });
    this.matCorrugated = new THREE.MeshStandardMaterial({
      color: 0x9aa2aa,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.corrugatedMetal.roughnessMap,
      metalness: 0.56,
      roughness: 0.52,
    });
    this.matCorrugatedOlive = new THREE.MeshStandardMaterial({
      color: 0x626b58,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.corrugatedMetal.roughnessMap,
      metalness: 0.48,
      roughness: 0.58,
    });
    this.matCorrugatedTan = new THREE.MeshStandardMaterial({
      color: 0x9a8c6e,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.12,
      roughness: 0.68,
      metalness: 0.35,
    });
    this.matDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x2a3038,
      metalness: 0.78,
      roughness: 0.38,
    });
    this.matYellowSafety = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.48,
      metalness: 0.25,
    });
    this.matRedHazard = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.28,
    });
    this.matWhitePaint = new THREE.MeshStandardMaterial({
      color: 0xeef2f6,
      roughness: 0.55,
      metalness: 0.14,
    });
    this.matRadomeWhite = new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 0.42,
      metalness: 0.08,
      flatShading: true,
    });
    this.matSandbag = new THREE.MeshStandardMaterial({
      color: 0xa69470,
      roughness: 0.96,
      metalness: 0.02,
    });
    this.matEarthBerm = new THREE.MeshStandardMaterial({
      color: 0x5c6848,
      map: this.textures.grass.map,
      bumpMap: this.textures.grass.bumpMap,
      bumpScale: 0.1,
      roughness: 0.96,
    });
    this.matGlassGreen = new THREE.MeshStandardMaterial({
      color: 0x3b8c7c,
      emissive: new THREE.Color(0x1f7a68),
      emissiveIntensity: 0.22,
      metalness: 0.72,
      roughness: 0.15,
      transparent: true,
      opacity: 0.82,
    });
    this.matGlassLit = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: new THREE.Color(0xffcf88),
      emissiveIntensity: 0.18,
      metalness: 0.65,
      roughness: 0.22,
    });
    this.emissiveWindowMats.push(this.matGlassGreen, this.matGlassLit);

    this.matOrangeWindsock = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    this.matAircraftGrey = new THREE.MeshStandardMaterial({
      color: 0x7e8894,
      metalness: 0.52,
      roughness: 0.36,
    });
    this.matAircraftDark = new THREE.MeshStandardMaterial({
      color: 0x3c434d,
      metalness: 0.6,
      roughness: 0.34,
    });
    this.matRubberBlack = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.92,
      metalness: 0.06,
    });
    this.matWood = new THREE.MeshStandardMaterial({
      color: 0x8f6b42,
      map: this.textures.boardwalkMap,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.matSolarBlue = new THREE.MeshStandardMaterial({
      color: 0x142f59,
      metalness: 0.78,
      roughness: 0.2,
    });
    this.matSearchCone = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.matFloodBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.35, 1.2) });
    this.floodlightMats.push(this.matFloodBulb);
    this.matBeaconRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.2, 0.15) });
    this.matStrobeWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.6, 4.0) });
    this.matRunwayWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.65) });
    this.matTaxiBlue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.0, 2.8) });
    this.matThresholdGreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 0.85) });
    this.matPapiRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.25, 0.2) });
  }

  private markShadow(obj: THREE.Object3D, cast = true, receive = true): void {
    obj.castShadow = cast;
    obj.receiveShadow = receive;
    if (cast) this.shadowCasters.push(obj);
  }

  private makeAsphaltMat(repeatX: number, repeatY: number, tint = 0xffffff): THREE.MeshStandardMaterial {
    const map = this.textures.road.map.clone();
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = true;
    return new THREE.MeshStandardMaterial({
      color: tint,
      map,
      bumpMap: this.textures.road.bumpMap,
      bumpScale: 0.03,
      roughness: 0.9,
      metalness: 0.05,
    });
  }

  private makeTaxiwayTexture(horizontal: boolean): THREE.CanvasTexture {
    const w = horizontal ? 512 : 128;
    const h = horizontal ? 128 : 512;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#313538';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#474c50';
    for (let i = 0; i < 120; i++) {
      ctx.fillRect((i * 73) % w, (i * 41) % h, 14, 14);
    }
    ctx.fillStyle = '#facc15';
    if (horizontal) {
      ctx.fillRect(0, h * 0.5 - 3, w, 6);
      ctx.fillStyle = 'rgba(250,204,21,0.55)';
      ctx.fillRect(0, 8, w, 3);
      ctx.fillRect(0, h - 11, w, 3);
    } else {
      ctx.fillRect(w * 0.5 - 3, 0, 6, h);
      ctx.fillStyle = 'rgba(250,204,21,0.55)';
      ctx.fillRect(8, 0, 3, h);
      ctx.fillRect(w - 11, 0, 3, h);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private makeSignTex(text: string, bg: string, fg: string, border = '#f8fafc'): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = border;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = fg;
    ctx.font = text.length > 8 ? '900 32px system-ui, sans-serif' : '900 58px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private build(): void {
    if (this.built) return;
    this.built = true;

    this.buildPlateauAndGround();
    this.buildAirfieldInfrastructure();
    this.buildPerimeterAndEntryGate();
    this.buildHangarsAndShelters();
    this.buildCommandAndSupportBuildings();
    this.buildFuelFarmAndMunitions();
    this.buildRadarAndComms();
    this.buildTowersAndLighting();
    this.buildParkedAssetsAndGroundEquipment();
    this.buildBaseDetailsAndDestructibles();
  }

  // ---------------------------------------------------------------------------
  // 1. Plateau foundation, aprons, service roads & grass shoulders
  // ---------------------------------------------------------------------------
  private buildPlateauAndGround(): void {
    const w = this.maxX - this.minX; // 1000
    const d = this.maxZ - this.minZ; // 792

    const plateau = new THREE.Mesh(new THREE.BoxGeometry(w, 4.0, d), this.matEarthBerm);
    plateau.position.set(this.cx, this.baseY - 2.0, this.cz);
    plateau.receiveShadow = true;
    this.scene.add(plateau);
    this.physics.addStaticBox(
      this.cx,
      this.baseY - 2.0,
      this.cz,
      w * 0.5,
      2.0,
      d * 0.5,
      { kind: 'ground', id: 'fort_solis_plateau', material: 'concrete' },
      1.05,
      this.worldMask
    );

    // Broad concrete aircraft parking apron (X ∈ [-245, 595], Z ∈ [-2444, -2215])
    const apronW = 840;
    const apronD = 229;
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x808580,
      map: this.textures.concreteMap.clone(),
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.06,
      roughness: 0.88,
    });
    apronMat.map!.repeat.set(28, 8);
    apronMat.map!.needsUpdate = true;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronD), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(175, this.baseY + 0.03, -2329.5);
    apron.receiveShadow = true;
    this.scene.add(apron);
    this.registerObject('concrete_apron');

    // Paved main entry road connecting Golden Gate North Exit (0, -1888) through gate to central ring
    const entryRoad = new THREE.Mesh(new THREE.PlaneGeometry(22, 330), this.makeAsphaltMat(1, 14));
    entryRoad.rotation.x = -Math.PI / 2;
    entryRoad.position.set(0, this.baseY + 0.04, -2053);
    entryRoad.receiveShadow = true;
    this.scene.add(entryRoad);

    // East-West base internal boulevard linking fuel farm, HQ, barracks, motor pool & fire station
    const ringEW = new THREE.Mesh(new THREE.PlaneGeometry(780, 16), this.makeAsphaltMat(1, 24));
    ringEW.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    ringEW.position.set(170, this.baseY + 0.042, -2175);
    ringEW.receiveShadow = true;
    this.scene.add(ringEW);

    // South compound loop road behind barracks & HQ
    const southLoop = new THREE.Mesh(new THREE.PlaneGeometry(540, 12), this.makeAsphaltMat(1, 18));
    southLoop.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    southLoop.position.set(270, this.baseY + 0.041, -1950);
    southLoop.receiveShadow = true;
    this.scene.add(southLoop);

    // Concrete plaza beneath HQ & motor pool
    const eastPad = new THREE.Mesh(new THREE.PlaneGeometry(490, 210), apronMat);
    eastPad.rotation.x = -Math.PI / 2;
    eastPad.position.set(365, this.baseY + 0.026, -2065);
    eastPad.receiveShadow = true;
    this.scene.add(eastPad);
  }

  // ---------------------------------------------------------------------------
  // 2. Airfield: 860m runway 09/27, taxiways, arresting gear, JBDs, PAPI, lights, windsocks
  // ---------------------------------------------------------------------------
  private buildAirfieldInfrastructure(): void {
    const rLen = 860;
    const rWid = 48;
    const rX = this.cx; // 180 -> spans -250 .. 610
    const rZ = -2545;
    const xWest = rX - rLen * 0.5; // -250
    const xEast = rX + rLen * 0.5; // 610

    // Paved blast overruns at both ends (35m each)
    const overrunMat = this.makeAsphaltMat(4, 3, 0x3b3d3e);
    for (const ox of [xWest - 17.5, xEast + 17.5]) {
      const ov = new THREE.Mesh(new THREE.PlaneGeometry(35, rWid + 8), overrunMat);
      ov.rotation.x = -Math.PI / 2;
      ov.position.set(ox, this.baseY + 0.035, rZ);
      ov.receiveShadow = true;
      this.scene.add(ov);
    }

    // Main Runway 09/27
    const rTex = this.textures.makeRunwayTexture('09', '27', true);
    const rMat = new THREE.MeshStandardMaterial({
      map: rTex,
      roughnessMap: this.textures.road.puddleRoughness,
      roughness: 0.88,
      metalness: 0.04,
    });
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(rLen, rWid), rMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(rX, this.baseY + 0.055, rZ);
    runway.receiveShadow = true;
    this.scene.add(runway);
    this.registerObject('main_runway');

    // Parallel Taxiway Alpha
    const twTexH = this.makeTaxiwayTexture(true);
    twTexH.repeat.set(14, 1);
    const twMatH = new THREE.MeshStandardMaterial({ map: twTexH, roughness: 0.9 });
    const taxiLen = 800;
    const taxiZ = -2455;
    const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(taxiLen, 22), twMatH);
    taxiway.rotation.x = -Math.PI / 2;
    taxiway.position.set(rX, this.baseY + 0.05, taxiZ);
    taxiway.receiveShadow = true;
    this.scene.add(taxiway);
    this.registerObject('parallel_taxiway');

    // 4 Cross-connector taxiways linking Runway -> Parallel Taxiway -> Apron
    const twTexV = this.makeTaxiwayTexture(false);
    twTexV.repeat.set(1, 3);
    const twMatV = new THREE.MeshStandardMaterial({ map: twTexV, roughness: 0.9 });
    for (const cx of [-200, 30, 290, 545]) {
      const conn = new THREE.Mesh(new THREE.PlaneGeometry(22, 68), twMatV);
      conn.rotation.x = -Math.PI / 2;
      conn.position.set(cx, this.baseY + 0.048, -2495);
      conn.receiveShadow = true;
      this.scene.add(conn);
      this.registerObject('taxiway_connector');
    }

    // Arresting Gear Steel Cables & Deck Tensioner Boxes (both runway ends)
    const cableGeo = new THREE.CylinderGeometry(0.06, 0.06, rWid - 2, 6);
    cableGeo.rotateX(Math.PI / 2);
    const tensionerGeo = new THREE.BoxGeometry(2.6, 0.72, 3.8);
    for (const ax of [xWest + 85, xEast - 85]) {
      const grp = new THREE.Group();
      const cable = new THREE.Mesh(cableGeo, this.matDarkSteel);
      cable.position.set(ax, this.baseY + 0.14, rZ);
      grp.add(cable);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.05, rWid - 2),
        this.matYellowSafety
      );
      stripe.position.set(ax, this.baseY + 0.075, rZ);
      grp.add(stripe);
      for (const side of [-1, 1]) {
        const box = new THREE.Mesh(tensionerGeo, this.matOliveSteel);
        box.position.set(ax, this.baseY + 0.36, rZ + side * (rWid * 0.5 + 3.2));
        this.markShadow(box);
        grp.add(box);
      }
      this.scene.add(grp);
      this.registerObject('arresting_gear_cable');
    }

    // Angled Hydraulic Jet Blast Deflectors (JBDs) behind launch/run-up pads
    const jbdPositions: [number, number, number][] = [
      [-180, -2404, 0],
      [-85, -2404, 0],
      [10, -2404, 0],
      [105, -2404, 0],
    ];
    for (const [jx, jz, ry] of jbdPositions) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(12, 0.35, 6.2), this.matDarkConcrete);
      base.position.y = 0.17;
      g.add(base);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.8, 0.36), this.matCorrugated);
      panel.position.set(0, 1.85, -0.5);
      panel.rotation.x = -0.62;
      this.markShadow(panel);
      g.add(panel);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.32, 0.4), this.matYellowSafety);
      stripe.position.set(0, 3.1, -1.4);
      stripe.rotation.x = -0.62;
      g.add(stripe);
      for (const sx of [-4.2, -1.4, 1.4, 4.2]) {
        const ram = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.8, 6), this.matDarkSteel);
        ram.position.set(sx, 1.35, -1.8);
        ram.rotation.x = 0.72;
        g.add(ram);
      }
      g.position.set(jx, this.baseY, jz);
      g.rotation.y = ry;
      this.scene.add(g);
      this.physics.addStaticBox(
        jx,
        this.baseY + 1.5,
        jz,
        6.0,
        1.5,
        3.0,
        { kind: 'building', id: `jbd_${jx}`, material: 'metal' },
        0.7,
        this.worldMask
      );
      this.registerObject('jet_blast_deflector');
    }

    // Instanced Runway Edge Lights (white along sides + green threshold bars)
    const edgeGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.65, 6);
    const perSide = 30;
    const edgeInst = new THREE.InstancedMesh(edgeGeo, this.matRunwayWhite, perSide * 2);
    const dummy = new THREE.Object3D();
    let eIdx = 0;
    for (let i = 0; i < perSide; i++) {
      const lx = xWest + 10 + (rLen - 20) * (i / (perSide - 1));
      for (const side of [-1, 1]) {
        dummy.position.set(lx, this.baseY + 0.34, rZ + side * (rWid * 0.5 + 1.6));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        edgeInst.setMatrixAt(eIdx++, dummy.matrix);
      }
    }
    edgeInst.instanceMatrix.needsUpdate = true;
    this.scene.add(edgeInst);
    this.registerObject('runway_edge_light', perSide * 2);

    // Threshold green light bars at both ends
    const thGeo = new THREE.BoxGeometry(0.6, 0.55, 0.6);
    const thInst = new THREE.InstancedMesh(thGeo, this.matThresholdGreen, 20);
    let tIdx = 0;
    for (const tx of [xWest + 1.5, xEast - 1.5]) {
      for (let i = 0; i < 10; i++) {
        dummy.position.set(tx, this.baseY + 0.3, rZ - rWid * 0.44 + (rWid * 0.88) * (i / 9));
        dummy.updateMatrix();
        thInst.setMatrixAt(tIdx++, dummy.matrix);
      }
    }
    thInst.instanceMatrix.needsUpdate = true;
    this.scene.add(thInst);

    // Instanced Blue Taxiway Edge Lights
    const taxiLightCount = 44;
    const taxiInst = new THREE.InstancedMesh(edgeGeo, this.matTaxiBlue, taxiLightCount);
    let tlIdx = 0;
    for (let i = 0; i < 22; i++) {
      const lx = -215 + (taxiLen - 10) * (i / 21);
      for (const side of [-1, 1]) {
        dummy.position.set(lx, this.baseY + 0.25, taxiZ + side * 12.2);
        dummy.scale.set(0.75, 0.72, 0.75);
        dummy.updateMatrix();
        taxiInst.setMatrixAt(tlIdx++, dummy.matrix);
      }
    }
    taxiInst.instanceMatrix.needsUpdate = true;
    this.scene.add(taxiInst);
    this.registerObject('taxiway_edge_light', taxiLightCount);

    // Sequenced Approach Strobe Bars off both runway ends
    const strobeGeo = new THREE.SphereGeometry(0.55, 8, 8);
    const barGeo = new THREE.BoxGeometry(0.5, 1.4, 5.2);
    for (const dir of [-1, 1]) {
      const startX = dir === -1 ? xWest - 38 : xEast + 38;
      for (let k = 0; k < 5; k++) {
        const sx = startX + dir * k * 8.5;
        const bar = new THREE.Mesh(barGeo, this.matDarkSteel);
        bar.position.set(sx, this.baseY + 0.7, rZ);
        this.scene.add(bar);
        const bulb = new THREE.Mesh(strobeGeo, this.matStrobeWhite);
        bulb.position.set(sx, this.baseY + 1.55, rZ);
        this.scene.add(bulb);
        this.approachStrobes.push(bulb);
        this.registerObject('approach_strobe_bar');
      }
    }

    // PAPI 4-Light Glide-Slope Indicator Banks
    const papiConfigs: [number, number][] = [
      [xWest + 110, rZ + rWid * 0.5 + 8],
      [xEast - 110, rZ - rWid * 0.5 - 8],
    ];
    for (const [px, pz] of papiConfigs) {
      const grp = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.6), this.matYellowSafety);
        housing.position.set(0, 0.65, (i - 1.5) * 3.0);
        grp.add(housing);
        const lens = new THREE.Mesh(
          new THREE.PlaneGeometry(0.85, 0.5),
          i < 2 ? this.matRunwayWhite : this.matPapiRed
        );
        lens.rotation.y = px < rX ? -Math.PI / 2 : Math.PI / 2;
        lens.position.set(px < rX ? -0.58 : 0.58, 0.65, (i - 1.5) * 3.0);
        grp.add(lens);
      }
      grp.position.set(px, this.baseY, pz);
      this.scene.add(grp);
      this.registerObject('papi_light_bank');
    }

    // Runway Distance Remaining Signs ('3', '2', '1')
    for (const [label, sx] of [
      ['3', xWest + 220],
      ['2', rX],
      ['1', xEast - 220],
    ] as [string, number][]) {
      const signTex = this.makeSignTex(label, '#111827', '#f8fafc', '#e5e7eb');
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.4), signMat);
      sign.position.set(sx, this.baseY + 1.4, rZ + rWid * 0.5 + 9.5);
      this.scene.add(sign);
      const legGeo = new THREE.BoxGeometry(0.2, 0.8, 0.2);
      for (const lx of [-1.0, 1.0]) {
        const leg = new THREE.Mesh(legGeo, this.matDarkSteel);
        leg.position.set(sx + lx, this.baseY + 0.4, rZ + rWid * 0.5 + 9.5);
        this.scene.add(leg);
      }
      this.registerObject('runway_distance_sign');
    }

    // Animated Orange/White Windsock Masts
    const windsockPositions: [number, number][] = [
      [-238, -2488],
      [592, -2492],
    ];
    for (let i = 0; i < windsockPositions.length; i++) {
      const [wx, wz] = windsockPositions[i];
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 10.5, 8), this.matWhitePaint);
      mast.position.set(wx, this.baseY + 5.25, wz);
      this.markShadow(mast);
      this.scene.add(mast);
      const pivot = new THREE.Group();
      pivot.position.set(wx, this.baseY + 10.4, wz);
      for (let s = 0; s < 5; s++) {
        const r0 = 0.62 - s * 0.08;
        const r1 = 0.62 - (s + 1) * 0.08;
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(r1, r0, 0.95, 10, 1, true),
          s % 2 === 0 ? this.matOrangeWindsock : this.matWhitePaint
        );
        seg.rotation.z = -Math.PI / 2;
        seg.position.set(0.6 + s * 0.92, -s * 0.07, 0);
        pivot.add(seg);
      }
      this.scene.add(pivot);
      this.windsockCones.push({ obj: pivot, phase: i * 1.9 });
      this.registerObject('windsock_mast');
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Fortified Perimeter Fence, Main Entry Gate, Guardhouses, Barriers, Hesco, Sandbags
  // ---------------------------------------------------------------------------
  private buildPerimeterAndEntryGate(): void {
    const fSouthZ = -1918; // Leaves Z ∈ [-1916, -1888] clear for Hwy 101 bypass west of X=0!
    const fNorthZ = -2662;
    const fWestX = -304;
    const fEastX = 664;

    // Instanced Chain-Link Perimeter Fence with Canted Razorwire Top Arms
    const segLen = 12;
    const fenceSegments: { x: number; z: number; rotY: number }[] = [];
    const pushRun = (x0: number, z0: number, x1: number, z1: number, skipGap?: [number, number]) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.ceil(len / segLen);
      const rotY = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;
        if (skipGap && px >= skipGap[0] && px <= skipGap[1]) continue;
        fenceSegments.push({ x: px, z: pz, rotY });
      }
    };
    pushRun(fWestX, fSouthZ, fEastX, fSouthZ, [-19, 19]);
    pushRun(fWestX, fNorthZ, fEastX, fNorthZ);
    pushRun(fWestX, fNorthZ, fWestX, fSouthZ);
    pushRun(fEastX, fNorthZ, fEastX, fSouthZ);

    const fenceMat = new THREE.MeshStandardMaterial({
      map: this.textures.chainLinkMap,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      metalness: 0.65,
      roughness: 0.45,
    });
    const panelGeo = new THREE.PlaneGeometry(segLen, 3.6);
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 4.1, 6);
    const razorGeo = new THREE.CylinderGeometry(0.24, 0.24, segLen, 6, 1, true);
    razorGeo.rotateZ(Math.PI / 2);

    const panelInst = new THREE.InstancedMesh(panelGeo, fenceMat, fenceSegments.length);
    const postInst = new THREE.InstancedMesh(postGeo, this.matDarkSteel, fenceSegments.length);
    const razorInst = new THREE.InstancedMesh(razorGeo, this.matCorrugated, fenceSegments.length);
    const dummy = new THREE.Object3D();
    fenceSegments.forEach((seg, i) => {
      dummy.position.set(seg.x, this.baseY + 1.8, seg.z);
      dummy.rotation.set(0, seg.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      panelInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(seg.x + Math.cos(seg.rotY) * segLen * 0.5, this.baseY + 2.05, seg.z - Math.sin(seg.rotY) * segLen * 0.5);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(seg.x, this.baseY + 3.9, seg.z);
      dummy.updateMatrix();
      razorInst.setMatrixAt(i, dummy.matrix);
    });
    panelInst.instanceMatrix.needsUpdate = true;
    postInst.instanceMatrix.needsUpdate = true;
    razorInst.instanceMatrix.needsUpdate = true;
    this.scene.add(panelInst, postInst, razorInst);
    this.registerObject('razorwire_perimeter_fence', fenceSegments.length);

    // Thin continuous Rapier3D perimeter wall colliders (leaving south main gate gap [-18..18])
    const addFenceCollider = (cx: number, cz: number, hx: number, hz: number, id: string) => {
      this.physics.addStaticBox(
        cx,
        this.baseY + 2.0,
        cz,
        hx,
        2.0,
        hz,
        { kind: 'building', id, material: 'metal' },
        0.6,
        this.worldMask
      );
    };
    addFenceCollider((-304 - 19) * 0.5, fSouthZ, (304 - 19) * 0.5, 0.35, 'fence_sw');
    addFenceCollider((19 + 664) * 0.5, fSouthZ, (664 - 19) * 0.5, 0.35, 'fence_se');
    addFenceCollider(this.cx, fNorthZ, (fEastX - fWestX) * 0.5, 0.35, 'fence_n');
    addFenceCollider(fWestX, this.cz, 0.35, (fSouthZ - fNorthZ) * 0.5, 'fence_w');
    addFenceCollider(fEastX, this.cz, 0.35, (fSouthZ - fNorthZ) * 0.5, 'fence_e');

    // Breakable Main Entry Military Gate right off the Golden Gate north exit
    this.destructibles.addBreakableGate(0, this.baseY, -1926, 0, 16, 'military');
    this.registerObject('entry_barrier_gate');

    // Striped Drop-Arm Secondary Barrier Gates
    for (const side of [-1, 1]) {
      const armGrp = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.35, 0.9), this.matYellowSafety);
      box.position.y = 0.675;
      armGrp.add(box);
      const barLen = 7.4;
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(barLen / 6, 0.16, 0.12),
          i % 2 === 0 ? this.matRedHazard : this.matWhitePaint
        );
        seg.position.set(-side * (0.45 + (i + 0.5) * (barLen / 6)), 1.05, 0);
        armGrp.add(seg);
      }
      armGrp.position.set(side * 9.5, this.baseY, -1940);
      this.scene.add(armGrp);
      this.registerObject('entry_barrier_gate');
    }

    // Twin Manned Entry Guardhouses flanking the main gate road
    for (const side of [-1, 1]) {
      const gx = side * 15.5;
      const gz = -1936;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.6, 5.2), this.matConcrete);
      base.position.y = 1.8;
      this.markShadow(base);
      g.add(base);
      const band = new THREE.Mesh(new THREE.BoxGeometry(6.55, 1.05, 5.35), this.matGlassGreen);
      band.position.y = 2.45;
      g.add(band);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 6.6), this.matDarkSteel);
      roof.position.y = 3.85;
      this.markShadow(roof);
      g.add(roof);
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.8), this.matLightConcrete);
      ac.position.set(1.6, 4.45, -1.2);
      g.add(ac);
      const signTex = this.makeSignTex(side < 0 ? 'FORT SOLIS' : 'ID CHECK', '#14261a', '#facc15', '#facc15');
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: signTex }));
      sign.position.set(0, 3.88, 3.33);
      g.add(sign);
      g.position.set(gx, this.baseY, gz);
      this.scene.add(g);
      this.physics.addStaticBox(
        gx,
        this.baseY + 1.9,
        gz,
        3.2,
        1.9,
        2.6,
        { kind: 'building', id: `guardhouse_${side}`, material: 'concrete' },
        0.8,
        this.worldMask
      );
      this.registerObject('main_entry_guardhouse');
    }

    // Vehicle Inspection Canopy spanning the main entry road
    const canZ = -1962;
    const canDeck = new THREE.Mesh(new THREE.BoxGeometry(28, 1.2, 16), this.matDarkSteel);
    canDeck.position.set(0, this.baseY + 7.2, canZ);
    this.markShadow(canDeck);
    this.scene.add(canDeck);
    const bannerTex = this.textures.makeBannerTexture('FORT SOLIS AIR BASE · RESTRICTED', '#1b261c', '#facc15', '#dc2626');
    const canBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({ map: bannerTex })
    );
    canBanner.position.set(0, this.baseY + 7.2, canZ + 8.05);
    this.scene.add(canBanner);
    for (const px of [-12.5, 12.5]) {
      for (const pz of [canZ - 6, canZ + 6]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.8, 1.1), this.matConcrete);
        col.position.set(px, this.baseY + 3.4, pz);
        this.markShadow(col);
        this.scene.add(col);
      }
    }
    this.registerObject('vehicle_inspection_canopy');

    // Low-profile Visual Spike Strip Array across inbound inspection lane
    const stripBase = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.12, 0.6), this.matYellowSafety);
    stripBase.position.set(-4.5, this.baseY + 0.08, -1931);
    this.scene.add(stripBase);
    const spikeGeo = new THREE.ConeGeometry(0.06, 0.22, 4);
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Mesh(spikeGeo, this.matDarkSteel);
      sp.position.set(-9.2 + i * 0.62, this.baseY + 0.2, -1931);
      this.scene.add(sp);
    }
    this.registerObject('spike_strip_array');

    // Instanced Concrete Jersey Barriers (chicane + perimeter hardening)
    const jShape = new THREE.Shape();
    jShape.moveTo(-0.34, 0);
    jShape.lineTo(0.34, 0);
    jShape.lineTo(0.28, 0.35);
    jShape.lineTo(0.14, 0.98);
    jShape.lineTo(-0.14, 0.98);
    jShape.lineTo(-0.28, 0.35);
    jShape.closePath();
    const jerseyGeo = new THREE.ExtrudeGeometry(jShape, { depth: 3.2, bevelEnabled: false });
    jerseyGeo.center();
    jerseyGeo.rotateY(Math.PI / 2);
    const jerseyCoords: [number, number, number][] = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) jerseyCoords.push([side * (24 + i * 4.2), -1923, 0]);
      jerseyCoords.push([side * 10.5, -1920, Math.PI / 2]);
      jerseyCoords.push([side * 11.2, -1950, 0.22 * side]);
      for (let i = 0; i < 5; i++) jerseyCoords.push([side * (16 + i * 4.0), -2030, 0.08 * side]);
    }
    const jerseyInst = new THREE.InstancedMesh(jerseyGeo, this.matLightConcrete, jerseyCoords.length);
    jerseyCoords.forEach(([x, z, ry], i) => {
      dummy.position.set(x, this.baseY + 0.49, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      jerseyInst.setMatrixAt(i, dummy.matrix);
    });
    jerseyInst.instanceMatrix.needsUpdate = true;
    this.markShadow(jerseyInst, false, true);
    this.scene.add(jerseyInst);
    this.registerObject('jersey_barrier', jerseyCoords.length);

    // Instanced Hesco Bastion Blast Walls (tan mesh-lined sand cubes)
    const hescoCoords: [number, number, number][] = [];
    for (let i = 0; i < 8; i++) hescoCoords.push([-48 + i * 2.5, -1925, 0]);
    for (let i = 0; i < 8; i++) hescoCoords.push([30 + i * 2.5, -1925, 0]);
    for (let i = 0; i < 12; i++) hescoCoords.push([-155, -2140 + i * 2.5, Math.PI / 2]);
    for (let i = 0; i < 6; i++) hescoCoords.push([180 + i * 2.5, -2160, 0]);
    const hescoGeo = new THREE.BoxGeometry(2.3, 2.2, 2.1);
    const hescoInst = new THREE.InstancedMesh(hescoGeo, this.matSandbag, hescoCoords.length);
    hescoCoords.forEach(([x, z, ry], i) => {
      dummy.position.set(x, this.baseY + 1.1, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hescoInst.setMatrixAt(i, dummy.matrix);
    });
    hescoInst.instanceMatrix.needsUpdate = true;
    this.markShadow(hescoInst, false, true);
    this.scene.add(hescoInst);
    this.registerObject('hesco_bastion_wall', hescoCoords.length);

    // Sandbag Bunkers (U-shaped firing positions flanking the gate)
    for (const [bx, bz, ry] of [
      [-32, -1944, 0],
      [32, -1944, 0],
      [-145, -1950, 0.35],
    ]) {
      const grp = new THREE.Group();
      for (let row = 0; row < 4; row++) {
        for (let k = -3; k <= 3; k++) {
          const bag = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.55), this.matSandbag);
          bag.position.set(k * 0.88 + (row % 2) * 0.22, 0.16 + row * 0.3, -1.6);
          grp.add(bag);
        }
        for (const side of [-1, 1]) {
          for (let k = 0; k < 4; k++) {
            const bag = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.9), this.matSandbag);
            bag.position.set(side * 2.8, 0.16 + row * 0.3, -1.2 + k * 0.86);
            grp.add(bag);
          }
        }
      }
      const cover = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.25, 4.4), this.matCorrugatedOlive);
      cover.position.set(0, 2.35, -0.2);
      grp.add(cover);
      for (const lx of [-2.8, 2.8]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 0.18), this.matWood);
        post.position.set(lx, 1.15, 1.8);
        grp.add(post);
      }
      grp.position.set(bx, this.baseY, bz);
      grp.rotation.y = ry;
      this.scene.add(grp);
      this.registerObject('sandbag_bunker');
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Arched Corrugated Hangars, Hardened Aircraft Shelters & Maintenance Canopy
  // ---------------------------------------------------------------------------
  private buildHangarsAndShelters(): void {
    // 4 Spacious Arched Corrugated Aircraft Hangars (open -Z side facing runway!)
    const hangarSpan = 56;
    const hangarDepth = 46;
    const wallH = 6.5;
    const archR = hangarSpan * 0.5; // 28m -> ridge at 6.5 + 15.0 = 21.5m (elliptical Quonset!)
    const archH = 14.5;

    const archShape = new THREE.Shape();
    const segs = 20;
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI - (i / segs) * Math.PI;
      const x = Math.cos(a) * archR;
      const y = wallH + Math.sin(a) * archH;
      if (i === 0) archShape.moveTo(x, y);
      else archShape.lineTo(x, y);
    }
    for (let i = segs; i >= 0; i--) {
      const a = Math.PI - (i / segs) * Math.PI;
      archShape.lineTo(Math.cos(a) * (archR - 1.3), wallH + Math.sin(a) * (archH - 1.1));
    }
    archShape.closePath();

    const archRoofGeo = new THREE.ExtrudeGeometry(archShape, { depth: hangarDepth, bevelEnabled: false });
    archRoofGeo.translate(0, 0, -hangarDepth * 0.5);

    const backArchShape = new THREE.Shape();
    backArchShape.moveTo(-archR, 0);
    backArchShape.lineTo(-archR, wallH);
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI - (i / segs) * Math.PI;
      backArchShape.lineTo(Math.cos(a) * archR, wallH + Math.sin(a) * archH);
    }
    backArchShape.lineTo(archR, 0);
    backArchShape.closePath();
    const backWallGeo = new THREE.ExtrudeGeometry(backArchShape, { depth: 1.4, bevelEnabled: false });

    const ribShape = new THREE.Shape();
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI - (i / segs) * Math.PI;
      const x = Math.cos(a) * (archR + 0.45);
      const y = wallH + Math.sin(a) * (archH + 0.45);
      if (i === 0) ribShape.moveTo(x, y);
      else ribShape.lineTo(x, y);
    }
    for (let i = segs; i >= 0; i--) {
      const a = Math.PI - (i / segs) * Math.PI;
      ribShape.lineTo(Math.cos(a) * (archR - 0.55), wallH + Math.sin(a) * (archH - 0.4));
    }
    ribShape.closePath();
    const ribGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 0.9, bevelEnabled: false });

    for (let idx = 0; idx < 4; idx++) {
      const hx = -165 + idx * 88;
      const hz = -2275;
      const grp = new THREE.Group();
      const roof = new THREE.Mesh(archRoofGeo, idx % 2 === 0 ? this.matCorrugated : this.matCorrugatedOlive);
      this.markShadow(roof);
      grp.add(roof);

      // Hollow side concrete knee-walls
      for (const side of [-1, 1]) {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, wallH, hangarDepth), this.matConcrete);
        wMesh.position.set(side * (archR - 0.7), wallH * 0.5, 0);
        this.markShadow(wMesh);
        grp.add(wMesh);
        this.physics.addStaticBox(
          hx + side * (archR - 0.7),
          this.baseY + wallH * 0.5,
          hz,
          0.7,
          wallH * 0.5,
          hangarDepth * 0.5,
          { kind: 'building', id: `hangar_${idx}_w${side}`, material: 'concrete' },
          0.8,
          this.worldMask
        );
      }

      // Back wall (+Z side closed; -Z open facing runway!)
      const bWall = new THREE.Mesh(backWallGeo, this.matConcrete);
      bWall.position.set(0, 0, hangarDepth * 0.5 - 1.4);
      this.markShadow(bWall);
      grp.add(bWall);
      this.physics.addStaticBox(
        hx,
        this.baseY + 9.0,
        hz + hangarDepth * 0.5 - 0.7,
        archR,
        9.0,
        0.7,
        { kind: 'building', id: `hangar_${idx}_back`, material: 'concrete' },
        0.8,
        this.worldMask
      );

      // Roof high collider so helicopters can land above, jets taxi clearly underneath
      this.physics.addStaticBox(
        hx,
        this.baseY + wallH + archH - 1.0,
        hz,
        archR * 0.7,
        1.2,
        hangarDepth * 0.5,
        { kind: 'building', id: `hangar_${idx}_roof`, material: 'metal' },
        0.7,
        this.worldMask
      );

      // Exterior steel structural arch ribs + interior overhead lamp strips
      for (let r = 0; r < 5; r++) {
        const rib = new THREE.Mesh(ribGeo, this.matDarkSteel);
        rib.position.set(0, 0, -hangarDepth * 0.5 + 0.5 + r * ((hangarDepth - 1.8) / 4));
        grp.add(rib);
      }
      const baySign = this.textures.makeBannerTexture(`HANGAR 0${idx + 1}`, '#1f2937', '#facc15', '#4b5544');
      const sMesh = new THREE.Mesh(new THREE.BoxGeometry(16, 2.4, 0.4), new THREE.MeshStandardMaterial({ map: baySign }));
      sMesh.position.set(0, wallH + archH - 1.2, -hangarDepth * 0.5 - 0.3);
      grp.add(sMesh);

      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(18, 0.35, 0.8), this.matFloodBulb);
      lampBar.position.set(0, wallH + archH - 2.4, -8);
      grp.add(lampBar);
      const lampBar2 = lampBar.clone();
      lampBar2.position.set(0, wallH + archH - 2.4, 8);
      grp.add(lampBar2);

      grp.position.set(hx, this.baseY, hz);
      this.scene.add(grp);
      this.registerObject('arched_corrugated_hangar');
    }

    // 3 Hardened Aircraft Shelters (HAS) — thick concrete blast vaults with open sliding doors
    const hasShape = new THREE.Shape();
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI - (i / 14) * Math.PI;
      const x = Math.cos(a) * 18;
      const y = Math.sin(a) * 11.5;
      if (i === 0) hasShape.moveTo(x, y);
      else hasShape.lineTo(x, y);
    }
    for (let i = 14; i >= 0; i--) {
      const a = Math.PI - (i / 14) * Math.PI;
      hasShape.lineTo(Math.cos(a) * 15.2, Math.sin(a) * 9.2);
    }
    hasShape.closePath();
    const hasArchGeo = new THREE.ExtrudeGeometry(hasShape, { depth: 34, bevelEnabled: false });
    hasArchGeo.translate(0, 0, -17);

    for (let i = 0; i < 3; i++) {
      const sx = 278 + i * 56;
      const sz = -2272;
      const grp = new THREE.Group();
      const shell = new THREE.Mesh(hasArchGeo, this.matDarkConcrete);
      this.markShadow(shell);
      grp.add(shell);

      // Sloped concrete rear blast wall (+Z)
      const back = new THREE.Mesh(new THREE.BoxGeometry(34, 10.2, 2.6), this.matConcrete);
      back.position.set(0, 5.1, 16.5);
      grp.add(back);

      // Retracted heavy sliding armored blast doors parked to left & right of open front
      for (const side of [-1, 1]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(8.5, 8.2, 1.3), this.matOliveSteel);
        door.position.set(side * 16.8, 4.1, -17.6);
        grp.add(door);
      }

      // Caution portal stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(16, 0.55, 0.5), this.matYellowSafety);
      stripe.position.set(0, 9.2, -17.2);
      grp.add(stripe);

      grp.position.set(sx, this.baseY, sz);
      this.scene.add(grp);
      this.physics.addStaticBox(sx - 16.5, this.baseY + 4.5, sz, 1.5, 4.5, 17, { kind: 'building', id: `has_${i}_l`, material: 'concrete' }, 0.8, this.worldMask);
      this.physics.addStaticBox(sx + 16.5, this.baseY + 4.5, sz, 1.5, 4.5, 17, { kind: 'building', id: `has_${i}_r`, material: 'concrete' }, 0.8, this.worldMask);
      this.physics.addStaticBox(sx, this.baseY + 5.1, sz + 16.5, 17, 5.1, 1.3, { kind: 'building', id: `has_${i}_b`, material: 'concrete' }, 0.8, this.worldMask);
      this.registerObject('hardened_aircraft_shelter');
    }

    // Open Maintenance Canopy (steel truss shade roof on west flightline apron)
    const mcX = -225;
    const mcZ = -2365;
    const mcRoof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.9, 64), this.matCorrugatedTan);
    mcRoof.position.set(mcX, this.baseY + 11.2, mcZ);
    this.markShadow(mcRoof);
    this.scene.add(mcRoof);
    for (const px of [-16, 16]) {
      for (const pz of [-26, 0, 26]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11.2, 0.8), this.matDarkSteel);
        col.position.set(mcX + px, this.baseY + 5.6, mcZ + pz);
        this.markShadow(col);
        this.scene.add(col);
      }
    }
    this.registerObject('open_maintenance_canopy');
  }

  // ---------------------------------------------------------------------------
  // 5. ATC Tower, Base HQ, Briefing Hall, Barracks, Mess Hall, Fire Station, Motor Pool
  // ---------------------------------------------------------------------------
  private buildCommandAndSupportBuildings(): void {
    // 1. Air Traffic Control (ATC) Tower
    const atcX = 204;
    const atcZ = -2332;
    const atcBase = new THREE.Mesh(new THREE.BoxGeometry(16, 6.5, 16), this.matLightConcrete);
    atcBase.position.set(atcX, this.baseY + 3.25, atcZ);
    this.markShadow(atcBase);
    this.scene.add(atcBase);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 6.0, 32, 8), this.matConcrete);
    shaft.position.set(atcX, this.baseY + 22, atcZ);
    this.markShadow(shaft);
    this.scene.add(shaft);
    const catwalk = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.2, 1.0, 8), this.matDarkSteel);
    catwalk.position.set(atcX, this.baseY + 38.2, atcZ);
    this.scene.add(catwalk);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 6.2, 5.8, 8), this.matGlassGreen);
    cab.position.set(atcX, this.baseY + 41.6, atcZ);
    this.markShadow(cab);
    this.scene.add(cab);
    const roofCap = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.2, 1.4, 8), this.matLightConcrete);
    roofCap.position.set(atcX, this.baseY + 45.1, atcZ);
    this.scene.add(roofCap);
    // Rotating ATC bar radar
    const atcRadar = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.1, 0.5), this.matWhitePaint);
    atcRadar.position.set(atcX, this.baseY + 47.4, atcZ);
    this.scene.add(atcRadar);
    this.rotatingRadars.push({ obj: atcRadar, speed: 1.65 });
    const atcBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), this.matBeaconRed);
    atcBeacon.position.set(atcX, this.baseY + 48.6, atcZ);
    this.scene.add(atcBeacon);
    this.warningBeacons.push(atcBeacon);
    this.physics.addStaticBox(atcX, this.baseY + 22, atcZ, 6.0, 22, 6.0, { kind: 'building', id: 'fort_solis_atc', material: 'concrete' }, 0.8, this.worldMask);
    this.registerObject('atc_control_tower');

    // 2. Base HQ Command Center (multi-volume architectural building with portico)
    const hqX = 145;
    const hqZ = -2082;
    const hqGrp = new THREE.Group();
    const hqMain = new THREE.Mesh(new THREE.BoxGeometry(58, 13.5, 28), this.matLightConcrete);
    hqMain.position.y = 6.75;
    this.markShadow(hqMain);
    hqGrp.add(hqMain);
    const hqUpper = new THREE.Mesh(new THREE.BoxGeometry(36, 4.8, 18), this.matConcrete);
    hqUpper.position.set(0, 15.9, -2);
    this.markShadow(hqUpper);
    hqGrp.add(hqUpper);
    // Ribbon window bands
    for (const fy of [3.5, 7.6, 11.4]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(58.4, 1.6, 28.4), this.matGlassLit);
      strip.position.y = fy;
      hqGrp.add(strip);
    }
    const portico = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 8), this.matDarkSteel);
    portico.position.set(0, 5.6, 17.5);
    hqGrp.add(portico);
    for (const px of [-7.5, -2.5, 2.5, 7.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 5.6, 8), this.matLightConcrete);
      col.position.set(px, 2.8, 20.5);
      hqGrp.add(col);
    }
    const hqBanner = this.textures.makeBannerTexture('FORT SOLIS HQ · 101ST WING', '#18241d', '#f8fafc', '#facc15');
    const hqSign = new THREE.Mesh(new THREE.BoxGeometry(24, 2.6, 0.4), new THREE.MeshStandardMaterial({ map: hqBanner }));
    hqSign.position.set(0, 13.9, 14.3);
    hqGrp.add(hqSign);
    hqGrp.position.set(hqX, this.baseY, hqZ);
    this.scene.add(hqGrp);
    this.physics.addStaticBox(hqX, this.baseY + 7.5, hqZ, 29, 7.5, 14, { kind: 'building', id: 'fort_solis_hq', material: 'concrete' }, 0.8, this.worldMask);
    this.registerObject('base_hq_building');

    // 3. Base Flagpole Plaza in front of HQ
    const plX = 145;
    const plZ = -2026;
    const plBase = new THREE.Mesh(new THREE.CylinderGeometry(14, 14.5, 0.35, 8), this.matDarkConcrete);
    plBase.position.set(plX, this.baseY + 0.175, plZ);
    plBase.receiveShadow = true;
    this.scene.add(plBase);
    const starRing = new THREE.Mesh(new THREE.RingGeometry(4.5, 5.6, 16), this.matYellowSafety);
    starRing.rotation.x = -Math.PI / 2;
    starRing.position.set(plX, this.baseY + 0.37, plZ);
    this.scene.add(starRing);
    const flagColors = [0x1d4ed8, 0xdc2626, 0x365314];
    for (let i = -1; i <= 1; i++) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, i === 0 ? 18 : 15, 8), this.matWhitePaint);
      pole.position.set(plX + i * 5.2, this.baseY + (i === 0 ? 9 : 7.5), plZ - (i === 0 ? 2 : 0));
      this.scene.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 2.5),
        new THREE.MeshStandardMaterial({ color: flagColors[i + 1], side: THREE.DoubleSide, roughness: 0.78 })
      );
      flag.position.set(plX + i * 5.2 + 2.1, this.baseY + (i === 0 ? 16.4 : 13.4), plZ - (i === 0 ? 2 : 0));
      this.scene.add(flag);
    }
    this.registerObject('base_flagpole_plaza');

    // 4. Briefing Auditorium
    const brX = 250;
    const brZ = -2050;
    const brGrp = new THREE.Group();
    const brBody = new THREE.Mesh(new THREE.BoxGeometry(36, 9.2, 24), this.matConcrete);
    brBody.position.y = 4.6;
    this.markShadow(brBody);
    brGrp.add(brBody);
    const brTop = new THREE.Mesh(new THREE.BoxGeometry(24, 3.0, 16), this.matDarkConcrete);
    brTop.position.set(-4, 10.6, 0);
    brGrp.add(brTop);
    const brGlass = new THREE.Mesh(new THREE.BoxGeometry(10, 6.2, 0.8), this.matGlassLit);
    brGlass.position.set(12, 3.5, 12.1);
    brGrp.add(brGlass);
    brGrp.position.set(brX, this.baseY, brZ);
    this.scene.add(brGrp);
    this.physics.addStaticBox(brX, this.baseY + 4.6, brZ, 18, 4.6, 12, { kind: 'building', id: 'briefing_auditorium', material: 'concrete' }, 0.8, this.worldMask);
    this.registerObject('briefing_auditorium');

    // 5. Multi-Story Enlisted Barracks Dormitories (2 units w/ exterior balconies & stairs)
    for (let i = 0; i < 2; i++) {
      const bx = 358;
      const bz = -2042 + i * 68;
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(52, 12.2, 18), this.matLightConcrete);
      body.position.y = 6.1;
      this.markShadow(body);
      grp.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(53.4, 0.8, 19.8), this.matDarkConcrete);
      roof.position.y = 12.6;
      grp.add(roof);
      for (const fy of [3.8, 7.8]) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(46, 0.35, 2.2), this.matConcrete);
        bal.position.set(0, fy, 10.1);
        grp.add(bal);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(46, 0.9, 0.16), this.matDarkSteel);
        rail.position.set(0, fy + 0.65, 11.1);
        grp.add(rail);
        const win = new THREE.Mesh(new THREE.BoxGeometry(44, 1.8, 0.3), this.matGlassLit);
        win.position.set(0, fy + 1.4, 9.08);
        grp.add(win);
      }
      // Exterior steel stair block on east end
      const stair = new THREE.Mesh(new THREE.BoxGeometry(4.2, 10.5, 4.2), this.matDarkSteel);
      stair.position.set(28, 5.25, 0);
      grp.add(stair);
      grp.position.set(bx, this.baseY, bz);
      this.scene.add(grp);
      this.physics.addStaticBox(bx, this.baseY + 6.1, bz, 26, 6.1, 9, { kind: 'building', id: `barracks_${i}`, material: 'concrete' }, 0.8, this.worldMask);
      this.registerObject('barracks_dormitory');
    }

    // 6. Mess Hall (dining facility w/ pitched roof & skylight strip)
    const mhX = 468;
    const mhZ = -2042;
    const mhGrp = new THREE.Group();
    const mhBody = new THREE.Mesh(new THREE.BoxGeometry(42, 6.8, 24), this.matCorrugatedTan);
    mhBody.position.y = 3.4;
    this.markShadow(mhBody);
    mhGrp.add(mhBody);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-13.5, 0);
    roofShape.lineTo(0, 3.8);
    roofShape.lineTo(13.5, 0);
    roofShape.closePath();
    const mhRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 44, bevelEnabled: false });
    mhRoofGeo.rotateY(Math.PI / 2);
    mhRoofGeo.translate(-22, 6.8, 0);
    const mhRoof = new THREE.Mesh(mhRoofGeo, this.matOliveSteel);
    this.markShadow(mhRoof);
    mhGrp.add(mhRoof);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(36, 0.35, 5.2), this.matDarkSteel);
    awning.position.set(0, 3.8, 14.5);
    mhGrp.add(awning);
    mhGrp.position.set(mhX, this.baseY, mhZ);
    this.scene.add(mhGrp);
    this.physics.addStaticBox(mhX, this.baseY + 3.4, mhZ, 21, 3.4, 12, { kind: 'building', id: 'mess_hall', material: 'concrete' }, 0.8, this.worldMask);
    this.registerObject('mess_hall');

    // 7. Crash Fire Station (ARFF — red accent stripes, hose tower, 3 tall apparatus bays)
    const fsX = 245;
    const fsZ = -2142;
    const fsGrp = new THREE.Group();
    const fsBody = new THREE.Mesh(new THREE.BoxGeometry(38, 8.2, 22), this.matLightConcrete);
    fsBody.position.y = 4.1;
    this.markShadow(fsBody);
    fsGrp.add(fsBody);
    const redStripe = new THREE.Mesh(new THREE.BoxGeometry(38.4, 1.3, 22.4), this.matRedHazard);
    redStripe.position.y = 7.2;
    fsGrp.add(redStripe);
    for (let b = -1; b <= 1; b++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(8.2, 5.8, 0.5), this.matYellowSafety);
      bay.position.set(b * 10.8, 2.9, -11.15);
      fsGrp.add(bay);
    }
    const hoseTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 16.5, 5.6), this.matLightConcrete);
    hoseTower.position.set(16, 8.25, 6);
    this.markShadow(hoseTower);
    fsGrp.add(hoseTower);
    fsGrp.position.set(fsX, this.baseY, fsZ);
    this.scene.add(fsGrp);
    this.physics.addStaticBox(fsX, this.baseY + 4.1, fsZ, 19, 4.1, 11, { kind: 'building', id: 'crash_fire_station', material: 'concrete' }, 0.8, this.worldMask);
    this.registerObject('crash_fire_station');

    // 8. Motor Pool Garage (4 open drive-in steel bays!)
    const mpX = 472;
    const mpZ = -2135;
    const mpW = 54;
    const mpD = 26;
    const mpH = 8.4;
    const mpBack = new THREE.Mesh(new THREE.BoxGeometry(mpW, mpH, 1.2), this.matCorrugatedOlive);
    mpBack.position.set(mpX, this.baseY + mpH * 0.5, mpZ + mpD * 0.5 - 0.6);
    this.markShadow(mpBack);
    this.scene.add(mpBack);
    const mpRoof = new THREE.Mesh(new THREE.BoxGeometry(mpW + 1.5, 0.9, mpD + 1.8), this.matCorrugated);
    mpRoof.position.set(mpX, this.baseY + mpH + 0.45, mpZ);
    this.markShadow(mpRoof);
    this.scene.add(mpRoof);
    for (let i = 0; i <= 4; i++) {
      const px = mpX - mpW * 0.5 + i * (mpW / 4);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.9, mpH, mpD), this.matOliveSteel);
      wall.position.set(px, this.baseY + mpH * 0.5, mpZ);
      this.scene.add(wall);
      this.physics.addStaticBox(px, this.baseY + mpH * 0.5, mpZ, 0.45, mpH * 0.5, mpD * 0.5, { kind: 'building', id: `mp_div_${i}`, material: 'metal' }, 0.8, this.worldMask);
    }
    this.physics.addStaticBox(mpX, this.baseY + mpH * 0.5, mpZ + mpD * 0.5 - 0.6, mpW * 0.5, mpH * 0.5, 0.6, { kind: 'building', id: 'mp_back', material: 'metal' }, 0.8, this.worldMask);
    this.registerObject('motor_pool_garage');
  }

  // ---------------------------------------------------------------------------
  // 6. JP-8 Fuel Tank Farm & Earth-Bermed Ammo Bunkers / Igloos
  // ---------------------------------------------------------------------------
  private buildFuelFarmAndMunitions(): void {
    // JP-8 Fuel Containment Berm (concrete dike)
    const bermX = -222;
    const bermZ = -2090;
    const bw = 96;
    const bd = 86;
    const bermFloor = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.4, bd), this.matDarkConcrete);
    bermFloor.position.set(bermX, this.baseY + 0.2, bermZ);
    bermFloor.receiveShadow = true;
    this.scene.add(bermFloor);
    for (const side of [-1, 1]) {
      const wNS = new THREE.Mesh(new THREE.BoxGeometry(bw, 2.6, 1.4), this.matConcrete);
      wNS.position.set(bermX, this.baseY + 1.3, bermZ + side * (bd * 0.5 - 0.7));
      this.scene.add(wNS);
      const wEW = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, bd), this.matConcrete);
      wEW.position.set(bermX + side * (bw * 0.5 - 0.7), this.baseY + 1.3, bermZ);
      this.scene.add(wEW);
    }
    this.registerObject('fuel_containment_berm');

    // 4 Large White Cylindrical JP-8 Fuel Storage Tanks
    const tankCoords: [number, number][] = [
      [-246, -2112],
      [-198, -2112],
      [-246, -2068],
      [-198, -2068],
    ];
    for (let i = 0; i < tankCoords.length; i++) {
      const [tx, tz] = tankCoords[i];
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 13.5, 11.2, 20), this.matWhitePaint);
      cyl.position.set(tx, this.baseY + 5.9, tz);
      this.markShadow(cyl);
      this.scene.add(cyl);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(13.5, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.3),
        this.matLightConcrete
      );
      dome.scale.y = 0.42;
      dome.position.set(tx, this.baseY + 11.5, tz);
      this.scene.add(dome);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(13.65, 13.65, 1.1, 20), this.matRedHazard);
      band.position.set(tx, this.baseY + 8.6, tz);
      this.scene.add(band);
      const jpSign = this.makeSignTex('JP-8', '#fef3c7', '#b91c1c', '#dc2626');
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.8), new THREE.MeshBasicMaterial({ map: jpSign }));
      plaque.position.set(tx, this.baseY + 5.2, tz + 13.68);
      this.scene.add(plaque);
      this.physics.addStaticBox(tx, this.baseY + 5.9, tz, 11.5, 5.9, 11.5, { kind: 'building', id: `jp8_tank_${i}`, material: 'metal' }, 0.7, this.worldMask);
      this.registerObject('jp8_fuel_storage_tank');
    }

    // Elevated Fuel Pipeline Manifold & Valves
    const pipeGrp = new THREE.Group();
    for (const pz of [-2090, -2087.5]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 102, 8), this.matYellowSafety);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-148, 1.8, pz);
      pipeGrp.add(pipe);
    }
    for (let x = -195; x <= -100; x += 16) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 4.2), this.matDarkSteel);
      leg.position.set(x, 0.9, -2088.8);
      pipeGrp.add(leg);
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.35, 8), this.matRedHazard);
      valve.position.set(x + 4, 2.35, -2090);
      pipeGrp.add(valve);
    }
    pipeGrp.position.y = this.baseY;
    this.scene.add(pipeGrp);
    this.registerObject('fuel_pipeline_manifold');

    // Fuel Pump House
    const ph = new THREE.Mesh(new THREE.BoxGeometry(12, 5.2, 8), this.matCorrugated);
    ph.position.set(-158, this.baseY + 2.6, -2062);
    this.markShadow(ph);
    this.scene.add(ph);
    this.physics.addStaticBox(-158, this.baseY + 2.6, -2062, 6, 2.6, 4, { kind: 'building', id: 'fuel_pump_house', material: 'metal' }, 0.8, this.worldMask);
    this.registerObject('fuel_pump_house');

    // Earth-Bermed Ammo Bunkers (2 thick blast portals wrapped in turf berms)
    for (const [bx, bz] of [
      [-245, -1985],
      [-172, -1985],
    ]) {
      const mound = new THREE.Mesh(new THREE.BoxGeometry(36, 7.6, 24), this.matEarthBerm);
      mound.position.set(bx, this.baseY + 3.8, bz);
      mound.scale.set(1, 1, 1);
      this.scene.add(mound);
      const face = new THREE.Mesh(new THREE.BoxGeometry(22, 6.2, 2.2), this.matConcrete);
      face.position.set(bx, this.baseY + 3.1, bz + 12.2);
      this.markShadow(face);
      this.scene.add(face);
      const blastDoor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.4, 0.7), this.matOliveSteel);
      blastDoor.position.set(bx, this.baseY + 2.2, bz + 13.4);
      this.scene.add(blastDoor);
      const hazTex = this.makeSignTex('DANGER', '#f97316', '#111827', '#111827');
      const haz = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), new THREE.MeshBasicMaterial({ map: hazTex }));
      haz.position.set(bx + 6.4, this.baseY + 4.0, bz + 13.4);
      this.scene.add(haz);
      this.physics.addStaticBox(bx, this.baseY + 3.8, bz, 18, 3.8, 12, { kind: 'building', id: `ammo_bunker_${bx}`, material: 'concrete' }, 0.8, this.worldMask);
      this.registerObject('earth_bermed_ammo_bunker');
    }

    // Igloo Munitions Vaults (arched buried earth-covered steel vaults)
    const iglooGeo = new THREE.CylinderGeometry(7.8, 7.8, 22, 14, 1, false, 0, Math.PI);
    iglooGeo.rotateZ(Math.PI / 2);
    iglooGeo.rotateY(Math.PI / 2);
    for (const [ix, iz] of [
      [-262, -2195],
      [-224, -2195],
    ]) {
      const vault = new THREE.Mesh(iglooGeo, this.matEarthBerm);
      vault.position.set(ix, this.baseY, iz);
      this.scene.add(vault);
      const headwall = new THREE.Mesh(new THREE.BoxGeometry(16, 7.4, 1.6), this.matConcrete);
      headwall.position.set(ix, this.baseY + 3.7, iz + 11.2);
      this.scene.add(headwall);
      const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.8, 0.5), this.matDarkSteel);
      door.position.set(ix, this.baseY + 1.9, iz + 12.1);
      this.scene.add(door);
      this.physics.addStaticBox(ix, this.baseY + 3.6, iz, 8, 3.6, 11, { kind: 'building', id: `igloo_${ix}`, material: 'concrete' }, 0.8, this.worldMask);
      this.registerObject('igloo_munitions_vault');
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Geodesic Radomes, Rotating Surveillance Radars, Comms Masts & Satcom Dishes
  // ---------------------------------------------------------------------------
  private buildRadarAndComms(): void {
    // 2 Geodesic White Radomes on concrete towers
    for (const [rx, rz] of [
      [-255, -2425],
      [608, -2320],
    ]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.2, 18, 12), this.matConcrete);
      base.position.set(rx, this.baseY + 9, rz);
      this.markShadow(base);
      this.scene.add(base);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 1.2, 12), this.matDarkSteel);
      collar.position.set(rx, this.baseY + 18.4, rz);
      this.scene.add(collar);
      const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(10.6, 2), this.matRadomeWhite);
      dome.position.set(rx, this.baseY + 26.2, rz);
      this.markShadow(dome);
      this.scene.add(dome);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), this.matBeaconRed);
      beacon.position.set(rx, this.baseY + 37.1, rz);
      this.scene.add(beacon);
      this.warningBeacons.push(beacon);
      this.physics.addStaticBox(rx, this.baseY + 9, rz, 7.2, 9, 7.2, { kind: 'building', id: `radome_${rx}`, material: 'concrete' }, 0.8, this.worldMask);
      this.registerObject('geodesic_radome');
    }

    // 2 Animated Rotating Surveillance Radar Dishes
    for (const [rx, rz] of [
      [590, -2195],
      [-272, -2315],
    ]) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.6, 15, 8), this.matOliveSteel);
      ped.position.set(rx, this.baseY + 7.5, rz);
      this.markShadow(ped);
      this.scene.add(ped);
      const head = new THREE.Group();
      head.position.set(rx, this.baseY + 16.2, rz);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(14.0, 3.8, 1.0), this.matWhitePaint);
      dish.position.y = 1.6;
      head.add(dish);
      const iffBar = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.7, 0.45), this.matYellowSafety);
      iffBar.position.y = 4.1;
      head.add(iffBar);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 4.5), this.matDarkSteel);
      horn.position.set(0, 1.4, 2.2);
      head.add(horn);
      this.scene.add(head);
      this.rotatingRadars.push({ obj: head, speed: 0.85 });
      this.physics.addStaticBox(rx, this.baseY + 7.5, rz, 3.8, 7.5, 3.8, { kind: 'building', id: `radar_${rx}`, material: 'metal' }, 0.8, this.worldMask);
      this.registerObject('rotating_surveillance_radar');
    }

    // 2 Red/White Comms Antenna Lattice Towers
    for (const [cx, cz] of [
      [196, -2098],
      [624, -1972],
    ]) {
      const grp = new THREE.Group();
      const tiers = 6;
      for (let t = 0; t < tiers; t++) {
        const w0 = 4.4 - t * 0.55;
        const w1 = 4.4 - (t + 1) * 0.55;
        const hSeg = 6.2;
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(w1 * 0.5, w0 * 0.5, hSeg, 4),
          t % 2 === 0 ? this.matRedHazard : this.matWhitePaint
        );
        band.position.y = t * hSeg + hSeg * 0.5;
        band.rotation.y = Math.PI / 4;
        grp.add(band);
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.25, 10, 6), this.matWhitePaint);
      mast.position.y = tiers * 6.2 + 5;
      grp.add(mast);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 6, 6), this.matBeaconRed);
      beacon.position.y = tiers * 6.2 + 10.2;
      grp.add(beacon);
      this.warningBeacons.push(beacon);
      grp.position.set(cx, this.baseY, cz);
      this.scene.add(grp);
      this.registerObject('comms_antenna_lattice');
    }

    // 3 Satellite Uplink Dishes
    for (const [sx, sz, yaw] of [
      [182, -2062, -0.6],
      [196, -2046, 0.4],
      [562, -2200, -1.2],
    ]) {
      const grp = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 3.0, 8), this.matConcrete);
      ped.position.y = 1.5;
      grp.add(ped);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), this.matWhitePaint);
      dish.position.set(0, 4.4, 0);
      dish.rotation.x = 0.72;
      grp.add(dish);
      grp.position.set(sx, this.baseY, sz);
      grp.rotation.y = yaw;
      this.scene.add(grp);
      this.registerObject('satellite_uplink_dish');
    }

    // Warning Beacon Towers
    for (const [wx, wz] of [
      [626, -2425],
      [-282, -2618],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.65, 22, 6), this.matRedHazard);
      pole.position.set(wx, this.baseY + 11, wz);
      this.scene.add(pole);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), this.matBeaconRed);
      b.position.set(wx, this.baseY + 22.5, wz);
      this.scene.add(b);
      this.warningBeacons.push(b);
      this.registerObject('warning_beacon_tower');
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Corner Watchtowers, Searchlight Towers & Apron Floodlight Masts
  // ---------------------------------------------------------------------------
  private buildTowersAndLighting(): void {
    const towerCoords: [number, number][] = [
      [-290, -1932],
      [648, -1932],
      [-290, -2648],
      [648, -2648],
      [-34, -1926],
      [34, -1926],
    ];
    for (const [tx, tz] of towerCoords) {
      const grp = new THREE.Group();
      for (const lx of [-2.1, 2.1]) {
        for (const lz of [-2.1, 2.1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 16, 0.45), this.matDarkSteel);
          leg.position.set(lx, 8, lz);
          this.markShadow(leg);
          grp.add(leg);
        }
      }
      // Cross braces every 4m
      for (const by of [4, 8, 12]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, 4.6), this.matOliveSteel);
        brace.position.y = by;
        grp.add(brace);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.6, 6.8), this.matDarkSteel);
      deck.position.y = 16.3;
      grp.add(deck);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 5.2), this.matOliveSteel);
      cab.position.y = 18.2;
      this.markShadow(cab);
      grp.add(cab);
      const win = new THREE.Mesh(new THREE.BoxGeometry(5.35, 1.3, 5.35), this.matGlassGreen);
      win.position.y = 18.5;
      grp.add(win);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 6.6), this.matDarkConcrete);
      roof.position.y = 20.0;
      grp.add(roof);
      grp.position.set(tx, this.baseY, tz);
      this.scene.add(grp);
      this.physics.addStaticBox(tx, this.baseY + 10, tz, 2.6, 10, 2.6, { kind: 'building', id: `watchtower_${tx}_${tz}`, material: 'metal' }, 0.8, this.worldMask);
      this.registerObject('corner_watchtower');
    }

    // Dedicated Searchlight Towers (sweeping beams at night)
    const slCoords: [number, number, number][] = [
      [-105, -1936, 0.2],
      [112, -1936, -0.25],
      [-235, -2440, 0.8],
      [540, -2420, -0.9],
    ];
    for (let i = 0; i < slCoords.length; i++) {
      const [sx, sz, yaw] = slCoords[i];
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 13, 8), this.matDarkSteel);
      mast.position.set(sx, this.baseY + 6.5, sz);
      this.scene.add(mast);
      const piv = new THREE.Group();
      piv.position.set(sx, this.baseY + 13.4, sz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 1.6), this.matWhitePaint);
      piv.add(head);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(8.5, 48, 12, 1, true), this.matSearchCone);
      cone.rotation.x = -Math.PI / 2 - 0.35;
      cone.position.set(0, -8.2, 22.6);
      piv.add(cone);
      this.scene.add(piv);
      this.searchlightPivots.push({ obj: piv, baseYaw: yaw, phase: i * 1.6, cone });
      this.registerObject('searchlight_tower');
    }

    // Apron & Motor Pool Floodlight Masts (10 poles)
    const flCoords: [number, number][] = [
      [-210, -2230],
      [-100, -2230],
      [10, -2230],
      [120, -2230],
      [230, -2230],
      [350, -2230],
      [460, -2230],
      [560, -2230],
      [420, -2110],
      [520, -2110],
    ];
    for (const [fx, fz] of flCoords) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 19, 6), this.matDarkSteel);
      pole.position.set(fx, this.baseY + 9.5, fz);
      this.scene.add(pole);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.7), this.matDarkSteel);
      bar.position.set(fx, this.baseY + 19.2, fz);
      this.scene.add(bar);
      const lamps = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.38, 0.78), this.matFloodBulb);
      lamps.position.set(fx, this.baseY + 19.0, fz - 0.1);
      this.scene.add(lamps);
      this.registerObject('floodlight_mast');
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Helipads, Wash Rack, Static Aircraft, Armor & Ground Support Equipment
  // ---------------------------------------------------------------------------
  private buildParkedAssetsAndGroundEquipment(): void {
    // 2 Helipad Circle Pads
    const heliMat = new THREE.MeshStandardMaterial({ map: this.textures.helipadMap, roughness: 0.85 });
    for (const [hx, hz] of [
      [490, -2260],
      [556, -2260],
    ]) {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(19, 24), heliMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(hx, this.baseY + 0.06, hz);
      pad.receiveShadow = true;
      this.scene.add(pad);
      this.registerObject('helipad_circle_pad');
    }

    // Aircraft Wash Rack
    const wrX = 468;
    const wrZ = -2342;
    const wrSlab = new THREE.Mesh(new THREE.BoxGeometry(28, 0.18, 22), this.matDarkConcrete);
    wrSlab.position.set(wrX, this.baseY + 0.09, wrZ);
    this.scene.add(wrSlab);
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 20), this.matYellowSafety);
      boom.position.set(wrX + side * 13.5, this.baseY + 2.6, wrZ);
      this.scene.add(boom);
    }
    this.registerObject('aircraft_wash_rack');

    // Static Parked Fighter Jets (3 swept delta jets)
    for (const [fx, fz, yaw] of [
      [-165, -2275, Math.PI],
      [-77, -2368, 0.25],
      [11, -2368, -0.18],
    ]) {
      this.buildStaticFighterJet(fx, fz, yaw);
    }

    // Static Parked Cargo Plane (east apron)
    this.buildStaticCargoPlane(345, -2392, 0.12);

    // Static Parked Gunship Helicopters on Helipads
    this.buildStaticGunshipHeli(490, -2260, 0.4);
    this.buildStaticGunshipHeli(556, -2260, -0.5);

    // Static Parked Tanks (M1-style silhouette)
    this.buildStaticTank(442, -2102, 0.08);
    this.buildStaticTank(-30, -1992, 0.15);

    // Static Parked Humvees (3)
    for (const [hx, hz, yaw] of [
      [118, -2038, 0.4],
      [482, -2100, -0.05],
      [26, -1992, -0.18],
    ]) {
      this.buildStaticHumvee(hx, hz, yaw);
    }

    // Ground Support Equipment
    this.buildFuelBowserTruck(-118, -2082, Math.PI / 2);
    this.buildFuelBowserTruck(-32, -2348, 0.4);
    this.buildTowTug(-55, -2340, 0.15);
    this.buildTowTug(38, -2345, -0.35);
    this.buildBoardingStairTruck(306, -2376, Math.PI * 0.52);
    this.buildGpuCart(-98, -2366, 0.3);
    this.buildGpuCart(26, -2366, -0.2);
    this.buildMaintenanceGantry(-165, -2265, 0);
    this.buildMaintenanceGantry(11, -2272, 0);
  }

  private buildStaticFighterJet(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 14.5), this.matAircraftGrey);
    fuse.position.y = 1.95;
    this.markShadow(fuse);
    g.add(fuse);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 4.4, 8), this.matAircraftDark);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.95, 9.2);
    g.add(nose);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), this.matGlassGreen);
    canopy.scale.set(0.85, 0.72, 2.6);
    canopy.position.set(0, 2.85, 3.6);
    g.add(canopy);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.25, 4.8), this.matAircraftGrey);
    wing.position.set(0, 1.95, -0.8);
    this.markShadow(wing);
    g.add(wing);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1, 2.8), this.matAircraftDark);
      fin.position.set(side * 1.4, 3.4, -5.6);
      fin.rotation.z = side * 0.28;
      g.add(fin);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 8), this.matRubberBlack);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 1.8, 0.42, -1.0);
      g.add(wheel);
    }
    const nWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8), this.matRubberBlack);
    nWheel.rotation.z = Math.PI / 2;
    nWheel.position.set(0, 0.32, 5.2);
    g.add(nWheel);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.physics.addStaticBox(x, this.baseY + 1.6, z, 5.0, 1.6, 7.5, { kind: 'building', id: `fighter_${x}`, material: 'metal' }, 0.7, this.worldMask);
    this.registerObject('static_parked_fighter_jet');
  }

  private buildStaticCargoPlane(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 34, 12), this.matAircraftGrey);
    fuse.rotation.x = Math.PI / 2;
    fuse.position.y = 4.6;
    this.markShadow(fuse);
    g.add(fuse);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8), this.matAircraftGrey);
    nose.scale.set(1, 0.9, 1.8);
    nose.position.set(0, 4.6, 17);
    g.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(38, 0.9, 6.2), this.matAircraftGrey);
    wing.position.set(0, 7.2, 2);
    this.markShadow(wing);
    g.add(wing);
    for (const ex of [-14, -7.5, 7.5, 14]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.0, 4.2, 10), this.matAircraftDark);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(ex, 5.6, 4.2);
      g.add(pod);
    }
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 10.5, 6.2), this.matAircraftGrey);
    vTail.position.set(0, 10.5, -14.8);
    g.add(vTail);
    const hTail = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.5, 3.4), this.matAircraftGrey);
    hTail.position.set(0, 15.6, -15.6);
    g.add(hTail);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.physics.addStaticBox(x, this.baseY + 4.5, z, 6.0, 4.5, 17, { kind: 'building', id: 'cargo_plane', material: 'metal' }, 0.7, this.worldMask);
    this.registerObject('static_parked_cargo_plane');
  }

  private buildStaticGunshipHeli(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 9.2), this.matOliveSteel);
    body.position.y = 2.0;
    this.markShadow(body);
    g.add(body);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 6.8), this.matOliveSteel);
    tail.position.set(0, 2.5, -7.2);
    g.add(tail);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 1.4, 8), this.matDarkSteel);
    mast.position.set(0, 3.6, 0.4);
    g.add(mast);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 12.6), this.matRubberBlack);
      blade.position.set(0, 4.3, 0.4);
      blade.rotation.y = (i * Math.PI) / 2;
      g.add(blade);
    }
    const stubWing = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 1.4), this.matOliveSteel);
    stubWing.position.set(0, 1.8, 0.6);
    g.add(stubWing);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('static_parked_gunship_heli');
  }

  private buildStaticTank(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.2, 7.6), this.matOliveSteel);
    hull.position.y = 1.25;
    this.markShadow(hull);
    g.add(hull);
    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 7.4), this.matRubberBlack);
      track.position.set(side * 1.55, 0.48, 0);
      g.add(track);
    }
    const turret = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 3.4), this.matOliveSteel);
    turret.position.set(0, 2.3, -0.3);
    this.markShadow(turret);
    g.add(turret);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 8), this.matDarkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 2.35, 3.6);
    g.add(barrel);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.physics.addStaticBox(x, this.baseY + 1.4, z, 1.9, 1.4, 3.9, { kind: 'building', id: `static_tank_${x}`, material: 'metal' }, 0.8, this.worldMask);
    this.registerObject('static_parked_tank');
  }

  private buildStaticHumvee(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 4.6), this.matSandbag);
    body.position.y = 1.1;
    this.markShadow(body);
    g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.6), this.matSandbag);
    cab.position.set(0, 2.05, -0.3);
    g.add(cab);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.35, 10), this.matDarkSteel);
    ring.position.set(0, 2.62, -0.2);
    g.add(ring);
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-1.5, 1.5]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 8), this.matRubberBlack);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.48, wz);
        g.add(w);
      }
    }
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.physics.addStaticBox(x, this.baseY + 1.2, z, 1.2, 1.2, 2.4, { kind: 'building', id: `static_humvee_${x}`, material: 'metal' }, 0.8, this.worldMask);
    this.registerObject('static_parked_humvee');
  }

  private buildFuelBowserTruck(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.4, 2.4), this.matYellowSafety);
    cab.position.set(0, 1.7, 3.6);
    g.add(cab);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 6.8, 12), this.matWhitePaint);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 2.1, -1.4);
    g.add(tank);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.5, 12), this.matRedHazard);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 2.1, -1.4);
    g.add(band);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('aviation_fuel_bowser_truck');
  }

  private buildTowTug(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.1, 4.2), this.matYellowSafety);
    base.position.y = 0.72;
    g.add(base);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.9, 1.6), this.matDarkSteel);
    cab.position.set(0, 1.6, 0.4);
    g.add(cab);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('aircraft_tow_tug');
  }

  private buildBoardingStairTruck(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 5.8), this.matWhitePaint);
    chassis.position.y = 0.85;
    g.add(chassis);
    const stairs = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 7.6), this.matLightConcrete);
    stairs.position.set(0, 3.0, 0.6);
    stairs.rotation.x = -0.58;
    g.add(stairs);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('boarding_stair_truck');
  }

  private buildGpuCart(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.35, 2.8), this.matYellowSafety);
    box.position.y = 1.05;
    g.add(box);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 6, 10), this.matRubberBlack);
    coil.position.set(0.84, 1.1, 0);
    coil.rotation.y = Math.PI / 2;
    g.add(coil);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('ground_power_unit_cart');
  }

  private buildMaintenanceGantry(x: number, z: number, yaw: number): void {
    const g = new THREE.Group();
    for (const sx of [-3.2, 3.2]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6.2, 4.4), this.matRedHazard);
      frame.position.set(sx, 3.1, 0);
      g.add(frame);
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 4.6), this.matYellowSafety);
    plat.position.y = 6.2;
    g.add(plat);
    g.position.set(x, this.baseY, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.registerObject('maintenance_gantry_scaffold');
  }

  // ---------------------------------------------------------------------------
  // 10. Missile Racks, Pallets, Conex Containers, Generators, Solar Array, Obstacle Course
  // ---------------------------------------------------------------------------
  private buildBaseDetailsAndDestructibles(): void {
    const dummy = new THREE.Object3D();
    const detailGrp = new THREE.Group();

    // Missile Ordnance Racks near HAS shelters & ammo bunkers
    for (const [mx, mz] of [
      [256, -2256],
      [312, -2256],
      [-212, -1956],
    ]) {
      const g = new THREE.Group();
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 2.2), this.matDarkSteel);
      cradle.position.y = 0.55;
      g.add(cradle);
      for (const zOff of [-0.55, 0.55]) {
        const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 4.0, 8), this.matWhitePaint);
        mBody.rotation.z = Math.PI / 2;
        mBody.position.set(0, 1.05, zOff);
        g.add(mBody);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 8), this.matRedHazard);
        cone.rotation.z = -Math.PI / 2;
        cone.position.set(2.3, 1.05, zOff);
        g.add(cone);
      }
      g.position.set(mx, this.baseY, mz);
      detailGrp.add(g);
      this.registerObject('missile_ordnance_rack');
    }

    // Instanced Wooden Ammo Pallets
    const palletCoords: [number, number][] = [];
    for (let i = 0; i < 6; i++) palletCoords.push([-255 + i * 3.4, -1958]);
    for (let i = 0; i < 6; i++) palletCoords.push([440 + i * 3.2, -2162]);
    for (let i = 0; i < 4; i++) palletCoords.push([215 + i * 3.2, -2238]);
    const palletInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 1.35, 1.6), this.matWood, palletCoords.length);
    palletCoords.forEach(([x, z], i) => {
      dummy.position.set(x, this.baseY + 0.68, z);
      dummy.rotation.set(0, (i % 3) * 0.08, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      palletInst.setMatrixAt(i, dummy.matrix);
    });
    palletInst.instanceMatrix.needsUpdate = true;
    this.scene.add(palletInst);
    this.detailInstances.push({ mesh: palletInst, fullCount: palletCoords.length, lowFraction: 0.5 });
    this.registerObject('wooden_ammo_pallet', palletCoords.length);

    // Instanced Military Conex Shipping Containers
    const conexMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.containerMap,
      bumpMap: this.textures.containerBump,
      bumpScale: 0.1,
      roughness: 0.68,
      metalness: 0.45,
    });
    const conexCoords: [number, number, number, number][] = [
      [538, -2112, 0, 0x4b5544],
      [538, -2108, 0, 0x9a8c6e],
      [538, -2110, 3.05, 0x475569],
      [-118, -2155, 0, 0x4b5544],
      [-118, -2151, 0, 0x9a8c6e],
      [-132, -2155, 0, 0x525654],
      [405, -2162, 0, 0x4b5544],
      [419, -2162, 0, 0x9a8c6e],
    ];
    const conexInst = new THREE.InstancedMesh(new THREE.BoxGeometry(12, 3.0, 2.8), conexMat, conexCoords.length);
    conexCoords.forEach(([x, z, yOff, col], i) => {
      dummy.position.set(x, this.baseY + 1.5 + yOff, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      conexInst.setMatrixAt(i, dummy.matrix);
      conexInst.setColorAt(i, new THREE.Color(col));
    });
    conexInst.instanceMatrix.needsUpdate = true;
    if (conexInst.instanceColor) conexInst.instanceColor.needsUpdate = true;
    this.markShadow(conexInst, true, true);
    this.scene.add(conexInst);
    this.registerObject('military_conex_container', conexCoords.length);

    // Mobile Generator Trailers
    for (const [gx, gz, yaw] of [
      [-142, -2062, 0],
      [525, -2042, Math.PI / 2],
      [212, -2142, 0],
    ]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.1, 5.0), this.matOliveSteel);
      body.position.y = 1.65;
      g.add(body);
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.4, 6), this.matDarkSteel);
      exhaust.position.set(0, 3.3, -1.8);
      g.add(exhaust);
      g.position.set(gx, this.baseY, gz);
      g.rotation.y = yaw;
      detailGrp.add(g);
      this.registerObject('mobile_generator_trailer');
    }

    // Tactical Solar Array (microgrid panels in SE sector)
    const rand = seeded(4500);
    const solarPanelGeo = new THREE.BoxGeometry(6.8, 0.18, 3.6);
    const solarPositions: [number, number][] = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        solarPositions.push([562 + c * 9.5, -2155 + r * 8.5]);
      }
    }
    const solarInst = new THREE.InstancedMesh(solarPanelGeo, this.matSolarBlue, solarPositions.length);
    solarPositions.forEach(([sx, sz], i) => {
      dummy.position.set(sx, this.baseY + 1.9, sz);
      dummy.rotation.set(0.45, 0, 0);
      dummy.updateMatrix();
      solarInst.setMatrixAt(i, dummy.matrix);
    });
    solarInst.instanceMatrix.needsUpdate = true;
    this.scene.add(solarInst);
    this.detailInstances.push({ mesh: solarInst, fullCount: solarPositions.length, lowFraction: 0.5 });
    this.registerObject('tactical_solar_array', solarPositions.length);

    // Physical Training Obstacle Course Rig (climbing wall, pull-up bars, timber beams)
    const ocX = 568;
    const ocZ = -2045;
    const ocGrp = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 3.6, 0.6), this.matWood);
    wall.position.set(0, 1.8, -8);
    ocGrp.add(wall);
    for (const bx of [-4, 0, 4]) {
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.8, 6), this.matDarkSteel);
      pL.position.set(bx - 1.2, 1.4, 2);
      ocGrp.add(pL);
      const pR = pL.clone();
      pR.position.x = bx + 1.2;
      ocGrp.add(pR);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 6), this.matYellowSafety);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(bx, 2.6, 2);
      ocGrp.add(bar);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(12, 0.35, 0.45), this.matWood);
    beam.position.set(0, 0.85, 9);
    ocGrp.add(beam);
    ocGrp.position.set(ocX, this.baseY, ocZ);
    detailGrp.add(ocGrp);
    this.registerObject('obstacle_course_rig');

    this.scene.add(detailGrp);
    this.detailGroups.push(detailGrp);

    // Scatter interactive explosive fuel barrels & wooden supply crates via DestructibleManager
    const barrelCoords: [number, number][] = [
      [-150, -2050],
      [-148, -2052],
      [430, -2120],
      [432, -2118],
      [-232, -1968],
      [252, -2242],
    ];
    for (const [bx, bz] of barrelCoords) {
      this.destructibles.addBarrel(bx + (rand() - 0.5) * 0.4, this.baseY, bz + (rand() - 0.5) * 0.4);
    }
    const crateCoords: [number, number][] = [
      [428, -2148],
      [430, -2148],
      [429, -2146],
      [-248, -1962],
      [-246, -1962],
      [246, -2238],
    ];
    for (const [cx, cz] of crateCoords) {
      this.destructibles.addCrate(cx, this.baseY, cz, 1.15);
    }
  }

  public update(dt: number, nightFactor: number): void {
    this.elapsed += dt;

    for (const r of this.rotatingRadars) {
      r.obj.rotation.y += dt * r.speed;
    }

    for (const sl of this.searchlightPivots) {
      sl.obj.rotation.y = sl.baseYaw + Math.sin(this.elapsed * 0.42 + sl.phase) * 0.72;
      sl.cone.visible = nightFactor > 0.04;
    }
    this.matSearchCone.opacity = nightFactor * 0.14;

    for (const ws of this.windsockCones) {
      ws.obj.rotation.y = 0.55 + Math.sin(this.elapsed * 1.1 + ws.phase) * 0.22;
      ws.obj.rotation.z = Math.sin(this.elapsed * 3.8 + ws.phase) * 0.07;
    }

    // Sequenced approach rabbit strobes (west + east groups)
    const strobeStep = Math.floor(this.elapsed * 9) % 5;
    this.approachStrobes.forEach((m, i) => {
      m.visible = i % 5 === strobeStep;
    });

    // Aviation obstruction beacons pulsing smoothly
    const beaconOn = Math.sin(this.elapsed * 3.2) > 0.15;
    for (const b of this.warningBeacons) {
      b.visible = beaconOn;
    }

    for (const m of this.emissiveWindowMats) {
      m.emissiveIntensity = 0.18 + nightFactor * 1.1;
    }
    for (const m of this.floodlightMats) {
      m.color.setRGB(1.0 + nightFactor * 1.4, 0.98 + nightFactor * 1.3, 0.92 + nightFactor * 1.1);
    }
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    const enableShadows = preset !== 'low';
    for (const obj of this.shadowCasters) {
      obj.castShadow = enableShadows;
    }
    const isLow = preset === 'low';
    for (const di of this.detailInstances) {
      di.mesh.count = isLow ? Math.max(1, Math.floor(di.fullCount * di.lowFraction)) : di.fullCount;
    }
    for (const grp of this.detailGroups) {
      grp.visible = !isLow;
    }
  }

  public getStats(): MilitaryBaseStats {
    let totalObjects = 0;
    const objectTypeNames: string[] = [];
    for (const [k, count] of this.objectTypeCounts) {
      objectTypeNames.push(k);
      totalObjects += count;
    }
    return {
      distinctObjectTypes: objectTypeNames.length,
      totalObjects,
      objectTypeNames,
    };
  }
}
