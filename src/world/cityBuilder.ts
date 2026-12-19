import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { FacadeTextureSet, TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import type { SkyAtmosphere } from '../graphics/sky';
import type { VfxSystem } from '../graphics/vfx';
import type { WeatherSystem } from '../graphics/weather';
import {
  BUILDING_FOOTPRINTS,
  CITY_BLOCKS,
  CURVED_ROADS,
  DIAGONAL_ROADS,
  getMarinBluffHeight,
  getStreetWidth,
  getTerrainHeight,
  INTERSECTIONS,
  isOnAnyRoad,
  Y_JUNCTIONS,
  type CityBlock,
  type PolylineRoad,
} from './cityLayout';
import type { DestructibleManager } from './destructibles';
import { DistrictDetailsBuilder } from './districtDetails';
import { StorefrontBuilder } from './storefronts';

export interface ExcludedRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BankDeployPoint {
  bankId: string;
  role: 'teller' | 'guard' | 'manager' | 'customer';
  position: [number, number, number];
  rotY: number;
}

export interface BuildingStats {
  totalBuildings: number;
  uniqueKinds: number;
  maxSameKind: number;
  bankCount: number;
  bankWindowHeightM: number;
  bankDeployPoints: BankDeployPoint[];
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const LETTER_PATTERNS: Record<string, string[]> = {
  S: ['111', '100', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'],
  N: ['101', '111', '111', '101', '101'],
  O: ['111', '101', '101', '101', '111'],
  L: ['100', '100', '100', '100', '111'],
  I: ['111', '010', '010', '010', '111'],
  ' ': ['00', '00', '00', '00', '00'],
};

const URBAN_CURVED_ROAD_IDS = new Set([
  'twin_peaks_scenic',
  'lombard_switchback',
  'presidio_curve',
]);

const URBAN_Y_JUNCTION_IDS = new Set(['market_columbus', 'bridge_south']);

type MassingStyle =
  | 'stepped-setback'
  | 'l-wing'
  | 'u-courtyard'
  | 't-plan'
  | 'chamfered-crown'
  | 'twin-tower-bridge'
  | 'tiered-ziggurat'
  | 'cantilever-podium'
  | 'mansard-corner'
  | 'gable-turret'
  | 'sawtooth-loft'
  | 'pagoda-terraced';

// 144 curated distinct architectural building kindIds across all 6 city districts
// guaranteeing wide visual diversity with MAX_PER_KIND = 5 enforced hard city-wide.
const CURATED_BUILDING_KINDS: Record<string, readonly string[]> = {
  financial: [
    'fin_glass_spire_a', 'fin_glass_spire_b', 'fin_artdeco_limestone_step', 'fin_bronze_curtain_lwing',
    'fin_teal_setback_tower', 'fin_sandstone_plaza_u', 'fin_brutalist_cantilever', 'fin_diagrid_beacon',
    'fin_twin_atrium_bridge', 'fin_chamfered_emerald', 'fin_terracotta_exchange', 'fin_obsidian_ziggurat',
    'fin_gold_ribbon_highrise', 'fin_silver_fin_tower', 'fin_classic_cornice_office', 'fin_notch_skyline_a',
    'fin_notch_skyline_b', 'fin_podium_slender_blade', 'fin_curved_glass_prow', 'fin_monolith_step_crown',
    'fin_copper_spandrel_tplan', 'fin_granite_tribune', 'fin_media_tower_led', 'fin_hotel_balcony_stack',
    'fin_steel_frame_midrise', 'fin_amber_curtain_setback', 'fin_civic_annex_colonnade', 'fin_solar_fin_lwing',
    'fin_maritime_headquarters', 'fin_skydeck_observatory', 'fin_transamerica_pyramid', 'fin_reserve_plaza_tower',
  ],
  chinatown: [
    'chi_pagoda_brick_a', 'chi_pagoda_brick_b', 'chi_jade_balcony_house', 'chi_terracotta_corner',
    'chi_double_eave_hall', 'chi_vermilion_arcade', 'chi_lantern_tenement', 'chi_association_hall',
    'chi_tile_ridge_walkup', 'chi_arched_bay_stucco', 'chi_gold_trim_hotel', 'chi_alley_courtyard_u',
    'chi_narrow_shop_tower', 'chi_green_mansard_mix', 'chi_northbeach_trattoria', 'chi_mediterranean_arch',
    'chi_ochre_stucco_lwing', 'chi_coral_villa_apt', 'chi_parapet_brick_loft', 'chi_corner_clock_house',
    'chi_rust_terracotta_step', 'chi_cream_gallery_hall', 'chi_slate_bay_apt', 'chi_imperial_gate_house',
  ],
  victorian: [
    'vic_painted_lady_sky', 'vic_painted_lady_rose', 'vic_painted_lady_mint', 'vic_painted_lady_butter',
    'vic_painted_lady_lilac', 'vic_queen_anne_turret_a', 'vic_queen_anne_turret_b', 'vic_italianate_bay_a',
    'vic_italianate_bay_b', 'vic_stick_style_gable', 'vic_edwardian_bow_front', 'vic_mansard_second_empire',
    'vic_corner_store_flat', 'vic_twin_gable_row', 'vic_stepped_stoop_blue', 'vic_stepped_stoop_peach',
    'vic_stepped_stoop_sage', 'vic_stepped_stoop_gold', 'vic_stepped_stoop_plum', 'vic_bay_dormer_cottage',
    'vic_wrap_porch_manor', 'vic_narrow_shotgun_flat', 'vic_double_parlor_villa', 'vic_octagonal_tower_home',
    'vic_gingerbread_trim_row', 'vic_shingle_hills_house',
  ],
  wharf: [
    'whf_redbrick_cannery', 'whf_sawtooth_fishery', 'whf_timber_boat_shed', 'whf_clocktower_warehouse',
    'whf_gantry_marine_loft', 'whf_pier_market_hall', 'whf_corrugated_depot', 'whf_silo_grain_annex',
    'whf_harbor_customs_house', 'whf_nautical_inn_u', 'whf_brick_arch_arcade', 'whf_steel_truss_hangar',
    'whf_cold_storage_block', 'whf_lighthouse_office', 'whf_shipyard_office_t', 'whf_maritime_museum_wing',
    'whf_ferry_annex_gable', 'whf_bayfront_gallery',
  ],
  mission: [
    'mis_brick_loft_mural_a', 'mis_brick_loft_mural_b', 'mis_sawtooth_factory', 'mis_corrugated_auto_bay',
    'mis_concrete_artist_studio', 'mis_water_tower_tenement', 'mis_stucco_courtyard_u', 'mis_industrial_foundry',
    'mis_brewery_brick_hall', 'mis_steel_truss_depot', 'mis_terracotta_theater', 'mis_corner_taqueria_apt',
    'mis_soma_tech_loft', 'mis_timber_freight_house', 'mis_ochre_mission_bar', 'mis_sage_gallery_block',
    'mis_coral_rooftop_apt', 'mis_slate_garage_lwing', 'mis_rooftop_deck_studio', 'mis_cantilever_workhub',
    'mis_arch_window_mill', 'mis_cream_bodega_flat', 'mis_fire_escape_annex', 'mis_soma_solar_warehouse',
  ],
  beachfront: [
    'bch_ocean_condo_a', 'bch_ocean_condo_b', 'bch_artdeco_bathhouse', 'bch_terracotta_villa',
    'bch_stepped_balcony_inn', 'bch_surf_lodge_timber', 'bch_white_stucco_hotel', 'bch_pastel_bungalow_row',
    'bch_glass_pavilion_apt', 'bch_cliffside_tower_u', 'bch_coastal_motel_l', 'bch_bayview_terrace',
    'bch_lighthouse_condo', 'bch_dune_villa_gable', 'bch_teal_wave_midrise', 'bch_sandstone_resort',
    'bch_coral_cabana_court', 'bch_promenade_arcade',
  ],
};

const MASSING_POOL_BY_DISTRICT: Record<string, readonly MassingStyle[]> = {
  financial: ['stepped-setback', 'l-wing', 'u-courtyard', 't-plan', 'chamfered-crown', 'twin-tower-bridge', 'tiered-ziggurat', 'cantilever-podium'],
  chinatown: ['pagoda-terraced', 'l-wing', 'u-courtyard', 'stepped-setback', 'mansard-corner', 'cantilever-podium'],
  northbeach: ['mansard-corner', 'l-wing', 'u-courtyard', 'stepped-setback', 'gable-turret', 'pagoda-terraced'],
  victorian: ['gable-turret', 'mansard-corner', 'stepped-setback', 'l-wing', 't-plan'],
  wharf: ['sawtooth-loft', 'l-wing', 'u-courtyard', 't-plan', 'stepped-setback', 'cantilever-podium'],
  mission: ['sawtooth-loft', 'l-wing', 'u-courtyard', 'stepped-setback', 'cantilever-podium', 't-plan'],
  beachfront: ['stepped-setback', 'l-wing', 'u-courtyard', 'mansard-corner', 'cantilever-podium', 'chamfered-crown'],
};

const MAX_PER_KIND = 5;
const BANK_WINDOW_HEIGHT_M = 3.5;

export class CityBuilder {
  private facadeMaterials: THREE.MeshStandardMaterial[] = [];
  private extraFacadeMaterials: THREE.MeshStandardMaterial[] = [];
  private brickMaterials: THREE.MeshStandardMaterial[] = [];
  private stuccoMaterials: THREE.MeshStandardMaterial[] = [];
  private victorianMaterials: THREE.MeshStandardMaterial[] = [];
  private emissiveCrownMats: THREE.MeshBasicMaterial[] = [];
  private beaconMeshes: THREE.Mesh[] = [];
  private signMaterial!: THREE.MeshStandardMaterial;
  private storefronts!: StorefrontBuilder;
  private districtDetails!: DistrictDetailsBuilder;
  private ferrisWheel: THREE.Group | null = null;
  private fountainCenters: THREE.Vector3[] = [];
  private elapsed = 0;
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);

  // Strict building diversity & bank stats tracking
  private buildingKindCounts = new Map<string, number>();
  private districtKindCursor = new Map<string, number>();
  private totalBuildings = 0;
  private synthKindCounter = 0;
  private bankCount = 0;
  public readonly bankDeployPoints: BankDeployPoint[] = [];

  // Pooled bank interior PointLights gated behind high/ultra presets
  private bankLights: THREE.PointLight[] = [];
  private activePreset: GraphicsPreset = 'medium';

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private weather: WeatherSystem,
    private destructibles: DestructibleManager,
    private excludedRects: ExcludedRect[] = []
  ) {}

  public setPropDrawDistance(dist: number): void {
    this.districtDetails?.setDrawDistance(dist);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    this.districtDetails?.setGraphicsPreset(preset);
    this.applyBankLightBudget();
  }

  private applyBankLightBudget(): void {
    const budget =
      this.activePreset === 'ultra'
        ? this.bankLights.length
        : this.activePreset === 'high'
          ? Math.min(2, this.bankLights.length)
          : 0;
    for (let i = 0; i < this.bankLights.length; i++) {
      this.bankLights[i].visible = i < budget;
    }
  }

  public getBuildingStats(): BuildingStats {
    let maxSameKind = 0;
    for (const c of this.buildingKindCounts.values()) {
      if (c > maxSameKind) maxSameKind = c;
    }
    return {
      totalBuildings: this.totalBuildings,
      uniqueKinds: this.buildingKindCounts.size,
      maxSameKind,
      bankCount: this.bankCount,
      bankWindowHeightM: BANK_WINDOW_HEIGHT_M,
      bankDeployPoints: this.bankDeployPoints.slice(),
    };
  }

  private registerBuildingKind(preferredDistrict: string, forcedKind?: string): string {
    if (forcedKind) {
      const cur = this.buildingKindCounts.get(forcedKind) ?? 0;
      if (cur < MAX_PER_KIND) {
        this.buildingKindCounts.set(forcedKind, cur + 1);
        this.totalBuildings++;
        return forcedKind;
      }
    }

    const poolKey =
      preferredDistrict === 'northbeach' ? 'chinatown' : CURATED_BUILDING_KINDS[preferredDistrict] ? preferredDistrict : 'mission';
    const pool = CURATED_BUILDING_KINDS[poolKey];
    let cursor = this.districtKindCursor.get(poolKey) ?? 0;

    for (let step = 0; step < pool.length; step++) {
      const cand = pool[(cursor + step) % pool.length];
      const count = this.buildingKindCounts.get(cand) ?? 0;
      if (count < MAX_PER_KIND) {
        this.buildingKindCounts.set(cand, count + 1);
        this.districtKindCursor.set(poolKey, (cursor + step + 1) % pool.length);
        this.totalBuildings++;
        return cand;
      }
    }

    // All curated IDs in this district reached cap 5 -> synthesize guaranteed unique kindId
    let synth = `${poolKey}_var_${++this.synthKindCounter}`;
    while ((this.buildingKindCounts.get(synth) ?? 0) >= MAX_PER_KIND) {
      synth = `${poolKey}_var_${++this.synthKindCounter}`;
    }
    this.buildingKindCounts.set(synth, (this.buildingKindCounts.get(synth) ?? 0) + 1);
    this.totalBuildings++;
    return synth;
  }

  private isRectExcluded(minX: number, maxX: number, minZ: number, maxZ: number, margin = 1.2): boolean {
    for (const r of this.excludedRects) {
      if (
        maxX + margin > r.minX &&
        minX - margin < r.maxX &&
        maxZ + margin > r.minZ &&
        minZ - margin < r.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private overlapsAnyRoad(cx: number, cz: number, halfW: number, halfD: number, margin = 1.8): boolean {
    const pts: [number, number][] = [
      [cx, cz],
      [cx - halfW, cz - halfD],
      [cx + halfW, cz - halfD],
      [cx - halfW, cz + halfD],
      [cx + halfW, cz + halfD],
      [cx, cz - halfD],
      [cx, cz + halfD],
      [cx - halfW, cz],
      [cx + halfW, cz],
    ];
    for (const [px, pz] of pts) {
      if (isOnAnyRoad(px, pz, margin)) return true;
    }
    return false;
  }

  private makeFacadeMaterial(f: FacadeTextureSet, isGlass: boolean): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      map: f.map,
      roughnessMap: f.roughnessMap,
      bumpMap: f.bumpMap,
      bumpScale: isGlass ? 0.08 : 0.16,
      emissiveMap: f.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.0,
      metalness: isGlass ? 0.72 : 0.15,
      roughness: 1.0,
      envMapIntensity: isGlass ? 1.45 : 0.58,
    });
  }

  public build(): void {
    BUILDING_FOOTPRINTS.length = 0;
    this.buildingKindCounts.clear();
    this.districtKindCursor.clear();
    this.totalBuildings = 0;
    this.synthKindCounter = 0;
    this.bankCount = 0;
    this.bankDeployPoints.length = 0;
    this.bankLights.length = 0;

    this.storefronts = new StorefrontBuilder(this.scene, this.textures);
    this.districtDetails = new DistrictDetailsBuilder(this.scene, this.physics, this.textures);
    this.districtDetails.setGraphicsPreset(this.activePreset);

    // 1. Prepare architectural PBR facade materials (core 6 + all 14 extraFacades + brick + stucco + Victorian)
    this.facadeMaterials = this.textures.facades.map((f, idx) =>
      this.makeFacadeMaterial(f, idx === 0 || idx === 1 || idx === 2 || idx === 5)
    );
    this.extraFacadeMaterials = this.textures.extraFacades.map((f, idx) =>
      this.makeFacadeMaterial(f, idx === 2 || idx === 3 || idx === 12)
    );
    this.brickMaterials = this.textures.brickFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.22,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.06,
          roughness: 0.96,
        })
    );
    this.stuccoMaterials = this.textures.stuccoFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.14,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.04,
          roughness: 0.95,
        })
    );
    this.victorianMaterials = this.textures.victorianFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.15,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.05,
          roughness: 0.88,
        })
    );

    // 2. Sculpted 2x SF Peninsula + Ocean Beach terrain + grid, diagonal, curved & Y-junction roads
    this.buildPeninsulaTerrainAndRoads();
    this.buildNonGridRoads();

    // 3. Build 144 varied-width SF city blocks + 2 enterable human-scale banks + Transamerica Pyramid + articulated buildings
    this.buildCityBlocks();

    // 4. Build Western Ocean Beach, Boardwalk, Pier & Ferris Wheel
    this.buildBeachAndPier();

    // 5. Build Eastern Embarcadero Elevated Coastal Highway
    this.buildCoastalHighway();

    // 6. Build Marin Headlands Bluff Terrain (X∈[-360,720], Z∈[-2700,-1840]) & "SAN SOLIS" sign
    this.buildMarinBluffsAndSign();

    // 7. Build Destructible Street Props along 2x avenues & boulevards
    this.buildStreetProps();

    // 8. Build 6-District Signature Landmarks (Financial Skybridges, Fisherman's Wharf Piers, Marin Scenic Overlooks)
    this.districtDetails.buildFinancialSkybridges();
    this.districtDetails.buildFishermansWharfPiers();
    this.districtDetails.buildMarinScenicOverlooks();

    // 9. Finalize instanced alley dressing, lanterns, district details (ZERO cone/sphere trees here — TreeLibrary handles all foliage!)
    this.storefronts.finalize();
    this.districtDetails.finalize();
    this.applyBankLightBudget();
  }

  private createWetAsphaltMaterial(map: THREE.Texture, repeatX: number, repeatY: number): THREE.MeshPhysicalMaterial {
    const clonedMap = map.clone();
    clonedMap.needsUpdate = true;
    clonedMap.repeat.set(repeatX, repeatY);

    const mat = new THREE.MeshPhysicalMaterial({
      map: clonedMap,
      roughnessMap: this.textures.road.puddleRoughness,
      bumpMap: this.textures.road.bumpMap,
      bumpScale: 0.035,
      metalness: 0.06,
      roughness: 0.94,
      clearcoat: 0.0,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.6,
    });
    this.weather.wetMaterials.push(mat);
    return mat;
  }

  private getPeninsulaMeshHeight(wx: number, wz: number): number {
    const h = getTerrainHeight(wx, wz);
    if (wx > 804) {
      const t = THREE.MathUtils.clamp((wx - 804) / 28, 0, 1);
      return h * (1 - t) + (WORLD.OCEAN_LEVEL - 2.6) * t;
    }
    if (wz < -802) {
      const t = THREE.MathUtils.clamp((-802 - wz) / 28, 0, 1);
      return h * (1 - t) + (WORLD.OCEAN_LEVEL - 2.6) * t;
    }
    if (wz > 816) {
      const t = THREE.MathUtils.clamp((wz - 816) / 30, 0, 1);
      return h * (1 - t) + (WORLD.OCEAN_LEVEL - 2.6) * t;
    }
    if (wx < -915) {
      const t = THREE.MathUtils.clamp((-915 - wx) / 35, 0, 1);
      return Math.min(h, WORLD.OCEAN_LEVEL - 2.2) * (1 - t) + (WORLD.OCEAN_LEVEL - 3.2) * t;
    }
    return h;
  }

  /**
   * 2x SF Peninsula + Ocean Beach terrain mesh & Rapier3D trimesh collider
   * spanning X ∈ [-1040, 1040], Z ∈ [-860, 1080] plus 13x13 varied-width grid roads.
   */
  private buildPeninsulaTerrainAndRoads(): void {
    const minX = -1040;
    const maxX = 1040;
    const minZ = -860;
    const maxZ = 1080;
    const width = maxX - minX; // 2080
    const depth = maxZ - minZ; // 1940
    const cx = (minX + maxX) * 0.5; // 0
    const cz = (minZ + maxZ) * 0.5; // 110
    const segsX = 130;
    const segsZ = 122;

    const terrainGeo = new THREE.PlaneGeometry(width, depth, segsX, segsZ);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const vertices = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const h = this.getPeninsulaMeshHeight(wx, wz);
      pos.setXYZ(i, wx, h - 0.08, wz);
      vertices[i * 3] = wx;
      vertices[i * 3 + 1] = h;
      vertices[i * 3 + 2] = wz;

      // Olive-green crest tint on SF hills, warm sandy tint near Ocean Beach, crisp concrete-slate downtown
      const hillT = THREE.MathUtils.clamp(h / 28, 0, 1);
      const beachT = wx < -796 ? THREE.MathUtils.clamp((-796 - wx) / 60, 0, 1) : 0;
      const rBase = THREE.MathUtils.lerp(0.62, 0.72, hillT);
      const gBase = THREE.MathUtils.lerp(0.64, 0.84, hillT);
      const bBase = THREE.MathUtils.lerp(0.66, 0.62, hillT);
      colors[i * 3] = THREE.MathUtils.lerp(rBase, 0.84, beachT);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(gBase, 0.76, beachT);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(bBase, 0.58, beachT);
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.concreteRoughness,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);

    // Textured seawall apron framing the North, East & South bay waterfronts
    const seawallMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.1,
      color: 0x868a8e,
      roughness: 0.9,
    });
    const seawalls: [number, number, number, number, number, number][] = [
      [0, -2.1, -796, 1608, 4.4, 6],
      [802, -2.1, 6, 6, 4.4, 1612],
      [0, -2.1, 812, 1608, 4.4, 6],
    ];
    for (const [sx, sy, sz, sw, sh, sd] of seawalls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), seawallMat);
      wall.position.set(sx, sy, sz);
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    // Rapier3D trimesh collider for the entire 2x SF peninsula terrain
    const idxAttr = terrainGeo.index!;
    const indices = new Uint32Array(idxAttr.count);
    for (let i = 0; i < idxAttr.count; i++) {
      indices[i] = idxAttr.getX(i);
    }
    const triCol = this.physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(vertices, indices)
        .setFriction(1.05)
        .setCollisionGroups(this.worldMask)
    );
    this.physics.registerCollider(triCol, { kind: 'ground', id: 'sf_peninsula_terrain_2x', material: 'asphalt' });

    // Conformed sloped road ribbons (using arterial road, patched asphalt & wide boulevard textures)
    const roadMat = this.createWetAsphaltMaterial(this.textures.road.map, 1, 4);
    const patchedRoadMat = this.createWetAsphaltMaterial(this.textures.patchedAsphalt.map, 1, 4);
    patchedRoadMat.bumpMap = this.textures.patchedAsphalt.bumpMap;
    const blvdMat = this.createWetAsphaltMaterial(this.textures.boulevardMap, 1, 4);
    const interMat = this.createWetAsphaltMaterial(this.textures.intersectionMap, 1, 1);
    const brickCrosswalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickCrosswalkMap,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const coords = WORLD.ROAD_COORDS;
    const makeConformedStrip = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      widthW: number,
      mat: THREE.Material,
      yBias = 0.025
    ) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const subL = Math.max(4, Math.round(len / 8));
      const geo = new THREE.PlaneGeometry(widthW, len, 2, subL);
      geo.rotateX(-Math.PI / 2);
      const angle = Math.atan2(dx, dz);
      const midX = (x0 + x1) * 0.5;
      const midZ = (z0 + z1) * 0.5;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const lz = p.getZ(i);
        const wx = midX + lx * cosA + lz * sinA;
        const wz = midZ - lx * sinA + lz * cosA;
        p.setXYZ(i, wx, getTerrainHeight(wx, wz) + yBias, wz);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // 13x13 grid road segments with varied widths & surface wear
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const wNS = getStreetWidth(c, 'x');
      const wEW = getStreetWidth(c, 'z');
      const matNS = wNS >= 22 ? blvdMat : i % 2 === 1 ? patchedRoadMat : roadMat;
      const matEW = wEW >= 22 ? blvdMat : i % 2 === 0 ? patchedRoadMat : roadMat;

      for (let j = 0; j < coords.length - 1; j++) {
        const a = coords[j];
        const b = coords[j + 1];
        const padA_z = getStreetWidth(a, 'z') * 0.5;
        const padB_z = getStreetWidth(b, 'z') * 0.5;
        makeConformedStrip(c, a + padA_z, c, b - padB_z, wNS, matNS, 0.025);

        const padA_x = getStreetWidth(a, 'x') * 0.5;
        const padB_x = getStreetWidth(b, 'x') * 0.5;
        makeConformedStrip(a + padA_x, c, b - padB_x, c, wEW, matEW, 0.025);
      }
    }

    // Intersections with zebra or brick crosswalk accents along Market St & cultural districts
    for (const inter of INTERSECTIONS) {
      const wx = getStreetWidth(inter.x, 'x');
      const wz = getStreetWidth(inter.z, 'z');
      const geo = new THREE.PlaneGeometry(wx, wz, 2, 2);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const px = inter.x + p.getX(i);
        const pz = inter.z + p.getZ(i);
        p.setXYZ(i, px, getTerrainHeight(px, pz) + 0.04, pz);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, interMat);
      m.receiveShadow = true;
      this.scene.add(m);

      // Decorative brick crosswalk aprons on Market St & Chinatown / North Beach core intersections
      const isBrickCore =
        inter.z === 0 ||
        (inter.x >= -128 && inter.x <= 384 && inter.z >= -632 && inter.z <= -248);
      if (isBrickCore) {
        const yB = getTerrainHeight(inter.x, inter.z) + 0.055;
        for (const side of [-1, 1]) {
          const cwNS = new THREE.Mesh(new THREE.PlaneGeometry(wx * 0.92, 2.8), brickCrosswalkMat);
          cwNS.rotation.x = -Math.PI / 2;
          cwNS.position.set(inter.x, yB, inter.z + side * (wz * 0.5 + 1.2));
          cwNS.receiveShadow = true;
          this.scene.add(cwNS);

          const cwEW = new THREE.Mesh(new THREE.PlaneGeometry(2.8, wz * 0.92), brickCrosswalkMat);
          cwEW.rotation.x = -Math.PI / 2;
          cwEW.position.set(inter.x + side * (wx * 0.5 + 1.2), yB, inter.z);
          cwEW.receiveShadow = true;
          this.scene.add(cwEW);
        }
      }
    }

    // Market St (Z = 0) curb median islands (no cone/sphere palms; TreeLibrary handles all foliage)
    const curbYellowMat = new THREE.MeshStandardMaterial({
      map: this.textures.curbYellowMap,
      roughness: 0.85,
    });
    for (let j = 0; j < coords.length - 1; j++) {
      const mx = (coords[j] + coords[j + 1]) * 0.5;
      const segW = Math.min(72, Math.abs(coords[j + 1] - coords[j]) - 46);
      if (segW < 18) continue;
      const island = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.24, 2.0), curbYellowMat);
      island.position.set(mx, getTerrainHeight(mx, 0) + 0.12, 0);
      island.receiveShadow = true;
      this.scene.add(island);
    }
  }

  /**
   * Builds ALL non-90° DIAGONAL_ROADS (incl. Market & Columbus streetcar corridors with embedded steel rails,
   * overhead catenary poles & brick crosswalks), urban CURVED_ROADS (Twin Peaks, Lombard red-brick switchback,
   * Presidio curve), and paved triangular Y_JUNCTIONS with thin Rapier3D roadbed colliders.
   */
  private buildNonGridRoads(): void {
    const roadMat = this.createWetAsphaltMaterial(this.textures.patchedAsphalt.map, 1, 1);
    roadMat.bumpMap = this.textures.patchedAsphalt.bumpMap;
    const blvdMat = this.createWetAsphaltMaterial(this.textures.boulevardMap, 1, 1);
    const streetcarMat = this.createWetAsphaltMaterial(this.textures.streetcarRoadMap, 1, 1);
    const cobbleMat = new THREE.MeshStandardMaterial({
      map: this.textures.cobblestone.map,
      bumpMap: this.textures.cobblestone.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.cobblestone.roughnessMap,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const brickCrosswalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickCrosswalkMap,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb0bac5, metalness: 0.88, roughness: 0.26 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, metalness: 0.78, roughness: 0.36 });
    const plazaMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickPlaza.map,
      bumpMap: this.textures.brickPlaza.bumpMap,
      bumpScale: 0.08,
      roughness: 0.88,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      color: 0xa6a8ab,
      roughness: 0.86,
    });

    const railMatrices: THREE.Matrix4[] = [];
    const poleMatrices: THREE.Matrix4[] = [];
    const armMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const tmpMat4 = new THREE.Matrix4();
    const tmpQuat = new THREE.Quaternion();

    const buildRoadRibbon = (road: PolylineRoad, yBias: number) => {
      const pts = road.points;
      if (pts.length < 2) return;

      const mat =
        road.surface === 'streetcar'
          ? streetcarMat
          : road.surface === 'boulevard'
            ? blvdMat
            : road.surface === 'cobble'
              ? cobbleMat
              : roadMat;

      const halfW = road.width * 0.5;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      let accumLen = 0;

      // Subdivide long straight diagonal legs every ~14m so ribbons conform smoothly over SF hills
      const dense: [number, number][] = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const segLen = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.round(segLen / 14));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          dense.push([ax + (bx - ax) * t, az + (bz - az) * t]);
        }
      }

      for (let i = 0; i < dense.length; i++) {
        const [px, pz] = dense[i];
        const prev = dense[Math.max(0, i - 1)];
        const next = dense[Math.min(dense.length - 1, i + 1)];
        if (i > 0) accumLen += Math.hypot(px - prev[0], pz - prev[1]);

        let tx = next[0] - prev[0];
        let tz = next[1] - prev[1];
        const tLen = Math.hypot(tx, tz) || 1;
        tx /= tLen;
        tz /= tLen;
        const rx = -tz;
        const rz = tx;

        const lx = px - rx * halfW;
        const lz = pz - rz * halfW;
        const rwx = px + rx * halfW;
        const rwz = pz + rz * halfW;
        const ly = getTerrainHeight(lx, lz) + yBias;
        const ry = getTerrainHeight(rwx, rwz) + yBias;

        positions.push(lx, ly, lz, rwx, ry, rwz);
        const vCoord = accumLen / 18;
        uvs.push(0, vCoord, 1, vCoord);

        if (i < dense.length - 1) {
          const base = i * 2;
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const ribbon = new THREE.Mesh(geo, mat);
      ribbon.receiveShadow = true;
      this.scene.add(ribbon);

      // Thin Rapier3D roadbed colliders + embedded streetcar steel rails + catenary poles + brick crosswalks
      let distSincePole = 20;
      let distSinceCross = 48;
      for (let i = 0; i < dense.length - 1; i++) {
        const ax = dense[i][0];
        const az = dense[i][1];
        const bx = dense[i + 1][0];
        const bz = dense[i + 1][1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 0.2) continue;

        const ay = getTerrainHeight(ax, az) + yBias;
        const by = getTerrainHeight(bx, bz) + yBias;
        const mid = new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
        const pA = new THREE.Vector3(ax, ay, az);
        const pB = new THREE.Vector3(bx, by, bz);
        tmpMat4.lookAt(pB, pA, up);
        tmpQuat.setFromRotationMatrix(tmpMat4);

        // Thin static box collider flush with road surface
        this.physics.addStaticBox(
          mid.x,
          mid.y - 0.24,
          mid.z,
          halfW,
          0.25,
          segLen * 0.52,
          { kind: 'ground', id: `road_${road.id}_${i}`, material: road.surface === 'cobble' ? 'concrete' : 'asphalt' },
          1.05,
          this.worldMask,
          tmpQuat
        );

        const dirX = (bx - ax) / segLen;
        const dirZ = (bz - az) / segLen;
        const rightX = -dirZ;
        const rightZ = dirX;

        if (road.hasTracks) {
          // Dual embedded steel streetcar rail tracks (outbound + inbound tracks = 4 rails)
          for (const trackCenter of [-2.8, 2.8]) {
            for (const railOff of [-0.72, 0.72]) {
              const offset = trackCenter + railOff;
              dummy.position.set(mid.x + rightX * offset, mid.y + 0.045, mid.z + rightZ * offset);
              dummy.quaternion.copy(tmpQuat);
              dummy.scale.set(0.11, 0.07, segLen + 0.2);
              dummy.updateMatrix();
              railMatrices.push(dummy.matrix.clone());
            }
          }

          // Overhead catenary poles along streetcar sidewalks
          distSincePole += segLen;
          if (distSincePole >= 42) {
            distSincePole = 0;
            for (const side of [-1, 1]) {
              const px = mid.x + rightX * side * (halfW + 0.9);
              const pz = mid.z + rightZ * side * (halfW + 0.9);
              const py = getTerrainHeight(px, pz);
              dummy.position.set(px, py + 4.4, pz);
              dummy.rotation.set(0, Math.atan2(dirX, dirZ), 0);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              poleMatrices.push(dummy.matrix.clone());

              // Catenary support arm pointing across track
              dummy.position.set(
                px - rightX * side * 3.6,
                py + 8.35,
                pz - rightZ * side * 3.6
              );
              dummy.scale.set(7.4, 0.14, 0.14);
              dummy.updateMatrix();
              armMatrices.push(dummy.matrix.clone());
            }
          }
        }

        if (road.hasBrickCrosswalks) {
          distSinceCross += segLen;
          if (distSinceCross >= 115) {
            distSinceCross = 0;
            const cw = new THREE.Mesh(new THREE.PlaneGeometry(road.width * 0.92, 3.2), brickCrosswalkMat);
            cw.position.set(mid.x, mid.y + 0.03, mid.z);
            cw.quaternion.copy(tmpQuat);
            cw.rotateX(-Math.PI * 0.5);
            cw.receiveShadow = true;
            this.scene.add(cw);
          }
        }

        // Lombard red-brick terraced flower planters flanking the curved hill switchback
        if (road.id === 'lombard_switchback' && i % 4 === 1) {
          for (const side of [-1, 1]) {
            const px = mid.x + rightX * side * (halfW + 1.8);
            const pz = mid.z + rightZ * side * (halfW + 1.8);
            const py = getTerrainHeight(px, pz);
            const planter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 3.4), plazaMat);
            planter.position.set(px, py + 0.45, pz);
            planter.rotation.y = Math.atan2(dirX, dirZ);
            this.scene.add(planter);
          }
        }
      }
    };

    // Build ALL diagonal roads (Market, Columbus, Embarcadero NE, Bridge approaches, Mission Valencia)
    for (const road of DIAGONAL_ROADS) {
      buildRoadRibbon(road, road.id === 'market_diagonal' ? 0.068 : 0.06);
    }

    // Build urban curved roads (Twin Peaks, Lombard red-brick switchback, Presidio curve)
    for (const road of CURVED_ROADS) {
      if (!URBAN_CURVED_ROAD_IDS.has(road.id)) continue;
      buildRoadRibbon(road, road.id === 'lombard_switchback' ? 0.08 : 0.055);
    }

    // Instanced embedded steel streetcar rails & overhead catenary poles
    if (railMatrices.length > 0) {
      const rInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), railMat, railMatrices.length);
      railMatrices.forEach((m, i) => rInst.setMatrixAt(i, m));
      rInst.instanceMatrix.needsUpdate = true;
      this.scene.add(rInst);
    }
    if (poleMatrices.length > 0) {
      const pInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.11, 0.16, 8.8, 6),
        poleMat,
        poleMatrices.length
      );
      poleMatrices.forEach((m, i) => pInst.setMatrixAt(i, m));
      pInst.instanceMatrix.needsUpdate = true;
      this.scene.add(pInst);
    }
    if (armMatrices.length > 0) {
      const aInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), poleMat, armMatrices.length);
      armMatrices.forEach((m, i) => aInst.setMatrixAt(i, m));
      aInst.instanceMatrix.needsUpdate = true;
      this.scene.add(aInst);
    }

    // Paved triangular fork plazas/islands at urban Y-junctions
    for (const yj of Y_JUNCTIONS) {
      if (!URBAN_Y_JUNCTION_IDS.has(yj.id)) continue;
      const baseY = getTerrainHeight(yj.x, yj.z) + 0.05;

      // Sweeping asphalt junction apron disc
      const apron = new THREE.Mesh(
        new THREE.CylinderGeometry(yj.radius, yj.radius + 1.2, 0.14, 18),
        blvdMat
      );
      apron.position.set(yj.x, baseY, yj.z);
      apron.receiveShadow = true;
      this.scene.add(apron);

      // Raised triangular pedestrian refuge island in the acute angle fork
      const shape = new THREE.Shape();
      for (let k = 0; k < 3; k++) {
        const a0 = yj.angles[k];
        const a1 = yj.angles[(k + 1) % 3];
        const midA = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * 0.5;
        const dist = yj.radius * 0.42;
        const vx = Math.cos(midA) * dist;
        const vy = Math.sin(midA) * dist;
        if (k === 0) shape.moveTo(vx, vy);
        else shape.lineTo(vx, vy);
      }
      shape.closePath();

      const islandGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: false });
      islandGeo.rotateX(Math.PI * 0.5);
      const island = new THREE.Mesh(islandGeo, plazaMat);
      island.position.set(yj.x, baseY + 0.34, yj.z);
      island.receiveShadow = true;
      this.scene.add(island);

      const border = new THREE.Mesh(new THREE.RingGeometry(yj.radius - 0.9, yj.radius, 18), curbMat);
      border.rotation.x = -Math.PI * 0.5;
      border.position.set(yj.x, baseY + 0.085, yj.z);
      this.scene.add(border);
    }
  }

  private buildCityBlocks(): void {
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkMap,
      bumpMap: this.textures.sidewalkBump,
      bumpScale: 0.04,
      roughnessMap: this.textures.sidewalkRoughness,
      roughness: 0.88,
      metalness: 0.03,
    });
    const curbRedMat = new THREE.MeshStandardMaterial({ map: this.textures.curbRedMap, roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x4b4f54,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.88,
    });
    const cobbleAlleyMat = new THREE.MeshStandardMaterial({
      map: this.textures.cobblestone.map,
      bumpMap: this.textures.cobblestone.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.cobblestone.roughnessMap,
      roughness: 0.9,
    });
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x30363f,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.07,
      metalness: 0.28,
      roughness: 0.55,
    });
    const trimStoneMat = new THREE.MeshStandardMaterial({
      color: 0xd1cdc4,
      map: this.textures.concreteMap,
      roughness: 0.72,
      metalness: 0.08,
    });
    const alleyWallMat = new THREE.MeshStandardMaterial({
      map: this.textures.alleyWall.map,
      bumpMap: this.textures.alleyWall.bumpMap,
      bumpScale: 0.16,
      roughnessMap: this.textures.alleyWall.roughnessMap,
      roughness: 0.92,
    });
    const brickPlazaMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickPlaza.map,
      bumpMap: this.textures.brickPlaza.bumpMap,
      bumpScale: 0.08,
      roughnessMap: this.textures.brickPlaza.roughnessMap,
      roughness: 0.88,
    });
    const gableRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      map: this.textures.concreteMap,
      roughness: 0.82,
    });
    const mansardMat = new THREE.MeshStandardMaterial({
      color: 0x26323e,
      metalness: 0.32,
      roughness: 0.58,
    });
    const autoShopMat = new THREE.MeshStandardMaterial({
      color: 0x5c6876,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.corrugatedMetal.roughnessMap,
      metalness: 0.55,
      roughness: 0.58,
    });

    const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.25, 0.2) });
    const hvacBoxes: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
    const crownColors = [0x38bdf8, 0xf59e0b, 0xfb7185, 0x34d399, 0xa78bfa];
    const rand = seeded(4152026);

    const getScaledFacade = (
      pool: THREE.MeshStandardMaterial[],
      idx: number,
      rx: number,
      ry: number,
      tag: string
    ) => {
      const safeIdx = ((idx % pool.length) + pool.length) % pool.length;
      const key = `${tag}_${safeIdx}_${rx}_${ry}`;
      let mat = facadeCache.get(key);
      if (!mat) {
        const base = pool[safeIdx];
        const cloneRep = (tex: THREE.Texture | null): THREE.Texture | null => {
          if (!tex) return null;
          const c = tex.clone();
          c.repeat.set(rx, ry);
          c.needsUpdate = true;
          return c;
        };
        mat = base.clone();
        mat.map = cloneRep(base.map);
        mat.roughnessMap = cloneRep(base.roughnessMap);
        mat.emissiveMap = cloneRep(base.emissiveMap);
        mat.bumpMap = cloneRep(base.bumpMap);
        facadeCache.set(key, mat);
        this.facadeMaterials.push(mat);
      }
      return mat;
    };

    // Combined pool drawing across ALL 6 core + ALL 14 extraFacades = 20 skyscraper/midrise PBR styles
    const allModernFacades = [...this.facadeMaterials, ...this.extraFacadeMaterials];

    // Iconic Chinatown Dragon Gate archways along 2x Grant Ave & hanging lanterns across Chinatown avenues
    this.storefronts.addChinatownGate(0, -248, 0);
    this.storefronts.addChinatownGate(124, -248, 0);
    for (const lz of [-580, -490, -390, -300]) {
      this.storefronts.addLanternString(-10, lz, 10, lz, 10.2, 9);
      this.storefronts.addLanternString(114, lz, 134, lz, 10.2, 9);
    }

    for (const block of CITY_BLOCKS) {
      // Conformed raised sidewalk pad for this block
      const swGeo = new THREE.PlaneGeometry(block.sizeX, block.sizeZ, 4, 4);
      swGeo.rotateX(-Math.PI / 2);
      const swPos = swGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < swPos.count; i++) {
        const wx = block.cx + swPos.getX(i);
        const wz = block.cz + swPos.getZ(i);
        swPos.setXYZ(i, wx, getTerrainHeight(wx, wz) + WORLD.SIDEWALK_HEIGHT, wz);
      }
      swGeo.computeVertexNormals();
      const isBankBlock = (block.gx === 7 && block.gz === 5) || (block.gx === 8 && block.gz === 6);
      const swMesh = new THREE.Mesh(
        swGeo,
        block.district === 'plaza' || isBankBlock ? brickPlazaMat : sidewalkMat
      );
      swMesh.receiveShadow = true;
      this.scene.add(swMesh);

      // Painted red fire-lane curb accent strips along commercial block corners
      if (block.district === 'financial' || block.district === 'chinatown') {
        const cy = getTerrainHeight(block.cx, block.cz + block.sizeZ * 0.5) + 0.08;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 0.35), curbRedMat);
        curb.position.set(block.cx - block.sizeX * 0.32, cy, block.cz + block.sizeZ * 0.5);
        this.scene.add(curb);
      }

      // === RESERVED ENTERABLE BANK 1: Granite Reserve Bank on block (7, 5) @ (188, -64) ===
      if (block.gx === 7 && block.gz === 5) {
        this.buildBankGraniteReserve(block.cx, block.cz);
        continue;
      }

      // === RESERVED ENTERABLE BANK 2: Solis Trust Modern Tower Bank on block (8, 6) @ (318, 62) ===
      if (block.gx === 8 && block.gz === 6) {
        this.buildBankSolisTrust(block.cx, block.cz);
        continue;
      }

      if (block.district === 'plaza') {
        this.buildBrickPlaza(block, podiumMat);
        continue;
      }

      if (block.district === 'park') {
        this.districtDetails.buildGoldenGateParkBlock(block);
        continue;
      }

      if (block.district === 'lombard') {
        this.districtDetails.buildLombardSwitchback(block);
        continue;
      }

      if (block.district === 'victorian') {
        this.buildVictorianBlock(block, gableRoofMat, mansardMat, podiumMat, trimStoneMat, rand);
        continue;
      }

      // Queue district-specific streetlamps on block corners (batched via InstancedMesh)
      const cornerX = block.cx - block.sizeX * 0.48;
      const cornerZ = block.cz + block.sizeZ * 0.48;
      const cornerY = getTerrainHeight(cornerX, cornerZ) + WORLD.SIDEWALK_HEIGHT;
      if (block.district === 'financial') {
        this.districtDetails.queueDistrictLamp('led', cornerX, cornerY, cornerZ);
      } else if (block.district === 'chinatown' || block.district === 'northbeach') {
        this.districtDetails.queueDistrictLamp('amber', cornerX, cornerY, cornerZ);
        if (rand() < 0.65) {
          this.districtDetails.queueSteamVent(cornerX + 4, cornerY, cornerZ + 4);
        }
      } else if (block.district === 'mission') {
        this.districtDetails.queueDistrictLamp('sodium', cornerX, cornerY, cornerZ);
        const fz = block.cz + block.sizeZ * 0.44;
        if (!isOnAnyRoad(block.cx, fz, 2)) {
          this.districtDetails.queueChainLinkFence(
            block.cx,
            getTerrainHeight(block.cx, fz) + WORLD.SIDEWALK_HEIGHT,
            fz,
            0,
            18
          );
        }
      } else if (block.district === 'wharf') {
        this.districtDetails.queueDistrictLamp('amber', cornerX, cornerY, cornerZ);
      }

      // Narrow cobblestone / asphalt back alley slicing through Chinatown, North Beach, and SoMa blocks
      if (block.hasAlley || block.hasCobbleAlley) {
        const alleyGeo = new THREE.PlaneGeometry(7.6, block.sizeZ - 4, 2, 6);
        alleyGeo.rotateX(-Math.PI / 2);
        const ap = alleyGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ap.count; i++) {
          const wx = block.cx + ap.getX(i);
          const wz = block.cz + ap.getZ(i);
          ap.setXYZ(i, wx, getTerrainHeight(wx, wz) + WORLD.SIDEWALK_HEIGHT + 0.025, wz);
        }
        alleyGeo.computeVertexNormals();
        const alleyRoad = new THREE.Mesh(alleyGeo, block.hasCobbleAlley ? cobbleAlleyMat : roofMat);
        alleyRoad.receiveShadow = true;
        this.scene.add(alleyRoad);

        for (const dz of [-24, 14]) {
          const dx = block.cx + (dz < 0 ? -2.2 : 2.2);
          const dzz = block.cz + dz;
          if (!isOnAnyRoad(dx, dzz, 1.5)) {
            this.storefronts.addDumpster(
              dx,
              getTerrainHeight(dx, dzz) + WORLD.SIDEWALK_HEIGHT,
              dzz,
              dz < 0 ? Math.PI / 2 : -Math.PI / 2
            );
          }
        }
      }

      // Iconic Transamerica-style Pyramid hero landmark on Financial District block (9, 4) @ (448, -188)
      if (block.gx === 9 && block.gz === 4) {
        this.buildTransamericaPyramid(block.cx, block.cz, podiumMat, trimStoneMat, beaconMat);
        continue;
      }

      // Parcel slots inside the 2x varied-width block
      const slots =
        block.hasAlley || block.hasCobbleAlley
          ? [
              { dx: -24, dz: -22, w: 34, d: 34 },
              { dx: 24, dz: -22, w: 34, d: 34 },
              { dx: -24, dz: 22, w: 34, d: 34 },
              { dx: 24, dz: 22, w: 34, d: 34 },
            ]
          : block.district === 'financial' && block.gx === 10 && block.gz === 4
            ? [{ dx: 0, dz: 0, w: 54, d: 52 }]
            : [
                { dx: -24, dz: -20, w: 36, d: 34 },
                { dx: 24, dz: -20, w: 36, d: 34 },
                { dx: -24, dz: 20, w: 36, d: 34 },
                { dx: 24, dz: 20, w: 36, d: 34 },
              ];

      slots.forEach((slot, sIdx) => {
        const bx = block.cx + slot.dx;
        const bz = block.cz + slot.dz;
        const bw = Math.min(block.lotSizeX * 0.44, slot.w * (0.86 + rand() * 0.12));
        const bd = Math.min(block.lotSizeZ * 0.44, slot.d * (0.86 + rand() * 0.12));

        // Strict non-overlap against ALL grid, diagonal, curved, Y-junction roads & WalkInStore excludedRects!
        if (this.overlapsAnyRoad(bx, bz, bw * 0.5, bd * 0.5, 2.0)) return;
        if (this.isRectExcluded(bx - bw * 0.5, bx + bw * 0.5, bz - bd * 0.5, bz + bd * 0.5, 1.5)) return;

        const baseY = getTerrainHeight(bx, bz) + WORLD.SIDEWALK_HEIGHT;
        let bh = 22;
        let mat: THREE.MeshStandardMaterial;

        if (block.district === 'financial') {
          const isHero = slots.length === 1;
          bh = isHero ? 145 + rand() * 48 : 58 + rand() * 92;
          const fi = Math.floor(rand() * allModernFacades.length);
          mat = getScaledFacade(
            allModernFacades,
            fi,
            Math.max(1, Math.round(bw / 15)),
            Math.max(2, Math.round(bh / 26)),
            'fin'
          );
        } else if (block.district === 'chinatown') {
          bh = 15 + rand() * 15;
          const useExtra = rand() < 0.45;
          mat = useExtra
            ? getScaledFacade(this.extraFacadeMaterials, [1, 7, 8, 9, 11][Math.floor(rand() * 5)], 2, 2, 'chi_ex')
            : getScaledFacade(this.brickMaterials, Math.floor(rand() * this.brickMaterials.length), Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 16)), 'chi_b');
        } else if (block.district === 'northbeach') {
          bh = 14 + rand() * 18;
          const pick = rand();
          mat =
            pick < 0.35
              ? getScaledFacade(this.brickMaterials, sIdx % this.brickMaterials.length, 2, 2, 'nb_b')
              : pick < 0.7
                ? getScaledFacade(this.stuccoMaterials, sIdx % this.stuccoMaterials.length, 2, 2, 'nb_s')
                : getScaledFacade(this.extraFacadeMaterials, [7, 8, 9, 11][Math.floor(rand() * 4)], 2, 2, 'nb_ex');
        } else if (block.district === 'wharf') {
          bh = 11 + rand() * 11;
          mat =
            rand() < 0.35
              ? getScaledFacade(this.extraFacadeMaterials, [6, 4, 1][Math.floor(rand() * 3)], 2, 1, 'whf_ex')
              : getScaledFacade(this.brickMaterials, sIdx % this.brickMaterials.length, Math.max(2, Math.round(bw / 14)), 1, 'whf_b');
        } else if (block.district === 'beachfront') {
          bh = 14 + rand() * 28;
          const beachPool = [...this.stuccoMaterials, ...this.extraFacadeMaterials.slice(7, 12), this.facadeMaterials[4]];
          mat = getScaledFacade(beachPool, Math.floor(rand() * beachPool.length), Math.max(1, Math.round(bw / 15)), Math.max(1, Math.round(bh / 18)), 'bch');
        } else {
          const isAutoShop = sIdx === 0 && rand() < 0.35;
          bh = isAutoShop ? 9 + rand() * 3.5 : 14 + rand() * 24;
          mat = isAutoShop
            ? autoShopMat
            : rand() < 0.5
              ? getScaledFacade(this.extraFacadeMaterials, [5, 6, 7, 10, 11][Math.floor(rand() * 5)], 2, 2, 'mis_ex')
              : getScaledFacade(this.brickMaterials, (block.gx + sIdx) % this.brickMaterials.length, Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 16)), 'mis_b');
        }

        const kindId = this.registerBuildingKind(block.district);
        const massPool = MASSING_POOL_BY_DISTRICT[block.district] ?? MASSING_POOL_BY_DISTRICT.mission;
        const massing = massPool[(block.gx * 7 + block.gz * 3 + sIdx) % massPool.length];
        const accentMat =
          block.district === 'financial'
            ? getScaledFacade(this.extraFacadeMaterials, (block.gx + block.gz + sIdx + 3) % this.extraFacadeMaterials.length, 2, 2, 'fin_acc')
            : trimStoneMat;

        const { topY, topW, topD } = this.buildArticulatedBuilding(
          bx,
          baseY,
          bz,
          bw,
          bh,
          bd,
          mat,
          accentMat,
          podiumMat,
          roofMat,
          mansardMat,
          block.district,
          massing,
          kindId,
          beaconMat,
          crownColors[(block.gx + block.gz + sIdx) % crownColors.length],
          rand
        );

        // Graffiti panels & fire escapes facing alleys (NO fake flat storefronts!)
        if (block.hasAlley || block.hasCobbleAlley) {
          const alleySide = slot.dx < 0 ? 1 : -1;
          const graffitiPanel = new THREE.Mesh(
            new THREE.PlaneGeometry(bd * 0.88, Math.min(7.5, bh)),
            alleyWallMat
          );
          graffitiPanel.position.set(bx + alleySide * (bw * 0.5 + 0.08), baseY + Math.min(7.5, bh) * 0.5, bz);
          graffitiPanel.rotation.y = alleySide > 0 ? Math.PI / 2 : -Math.PI / 2;
          this.scene.add(graffitiPanel);

          this.storefronts.addFireEscape(
            bx + alleySide * (bw * 0.5 + 0.65),
            baseY,
            bz,
            alleySide > 0 ? Math.PI / 2 : -Math.PI / 2,
            Math.floor(bh / 4.2)
          );
        }

        // District-specific signature accents
        if (block.district === 'financial') {
          this.districtDetails.queueFinancialUplight(bx, baseY, bz + bd * 0.5 + 0.16, bw * 0.84, 0);
        } else if (block.district === 'chinatown' && sIdx % 2 === 0) {
          this.districtDetails.queuePagodaRoof(bx, topY, bz, topW, topD);
        } else if (block.district === 'mission') {
          if (rand() < 0.65) {
            const muralTex = this.textures.muralMaps[(block.gx + block.gz + sIdx) % this.textures.muralMaps.length];
            const muralMat = new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.85 });
            const muralMesh = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.84, Math.min(9.5, bh * 0.62)), muralMat);
            muralMesh.position.set(bx, baseY + Math.min(9.5, bh * 0.62) * 0.5 + 0.9, bz + bd * 0.5 + 0.14);
            this.scene.add(muralMesh);
          }
          if (bh > 12 && rand() < 0.58) {
            this.districtDetails.queueWaterTower(
              bx + (rand() - 0.5) * (topW * 0.35),
              topY,
              bz + (rand() - 0.5) * (topD * 0.35)
            );
          }
        }

        // Instanced rooftop HVAC mechanical units
        if (topY < 170 && rand() < 0.78) {
          for (let h = 0; h < 2; h++) {
            dummy.position.set(
              bx + (rand() - 0.5) * Math.max(1, topW - 6),
              topY + 0.9,
              bz + (rand() - 0.5) * Math.max(1, topD - 6)
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(2.2 + rand() * 2.4, 1.3 + rand() * 1.1, 2.0 + rand() * 2.2);
            dummy.updateMatrix();
            hvacBoxes.push(dummy.matrix.clone());
          }
        }

        // Building Rapier3D physics collider
        this.physics.addStaticBox(
          bx,
          baseY + bh * 0.5,
          bz,
          bw * 0.5,
          bh * 0.5,
          bd * 0.5,
          { kind: 'building', id: `${kindId}_${block.gx}_${block.gz}_${sIdx}`, material: 'concrete' },
          0.7,
          this.worldMask
        );

        BUILDING_FOOTPRINTS.push({ x: bx, z: bz, w: bw, d: bd, h: bh, color: '#64748b' });
      });
    }

    if (hvacBoxes.length > 0) {
      const hvacMat = new THREE.MeshStandardMaterial({
        color: 0x6b727a,
        map: this.textures.concreteMap,
        roughness: 0.72,
        metalness: 0.35,
      });
      const hvacInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hvacMat, hvacBoxes.length);
      hvacBoxes.forEach((m, i) => hvacInst.setMatrixAt(i, m));
      hvacInst.instanceMatrix.needsUpdate = true;
      this.scene.add(hvacInst);
    }
  }

  /**
   * Composes a non-monolithic multi-volume building with foundation skirt, articulated podium,
   * L/U/T/stepped/ziggurat/cantilever/mansard/pagoda massing, cornice ledges, penthouse & crown!
   */
  private buildArticulatedBuilding(
    bx: number,
    baseY: number,
    bz: number,
    bw: number,
    bh: number,
    bd: number,
    mat: THREE.MeshStandardMaterial,
    accentMat: THREE.MeshStandardMaterial,
    podiumMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
    mansardMat: THREE.MeshStandardMaterial,
    district: string,
    massing: MassingStyle,
    kindId: string,
    beaconMat: THREE.MeshBasicMaterial,
    crownHex: number,
    rand: () => number
  ): { topY: number; topW: number; topD: number } {
    const group = new THREE.Group();
    group.name = kindId;
    group.position.set(bx, baseY, bz);

    // 1. Deep retaining foundation skirt so buildings never float on sloped SF hills
    const skirtH = 16;
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.8, skirtH, bd + 0.8), podiumMat);
    foundation.position.y = -skirtH * 0.5 + 0.35;
    foundation.receiveShadow = true;
    group.add(foundation);

    // 2. Articulated ground podium base + projecting belt cornice
    const podH = Math.min(5.2, Math.max(3.6, bh * 0.16));
    const podium = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.4, podH, bd + 0.4), podiumMat);
    podium.position.y = podH * 0.5;
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const baseCornice = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.1, 0.55, bd + 1.1), accentMat);
    baseCornice.position.y = podH + 0.1;
    group.add(baseCornice);

    const upperH = Math.max(4.5, bh - podH);
    let topY = bh;
    let topW = bw;
    let topD = bd;

    // 3. Multi-volume articulated massing (ZERO bare monolithic boxes!)
    if (massing === 'l-wing') {
      const mainH = upperH;
      const wA = bw * 0.62;
      const wingA = new THREE.Mesh(new THREE.BoxGeometry(wA, mainH, bd), mat);
      wingA.position.set(-bw * 0.19, podH + mainH * 0.5, 0);
      wingA.castShadow = true;
      wingA.receiveShadow = true;
      group.add(wingA);

      const wingBH = mainH * 0.68;
      const wingB = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.42, wingBH, bd * 0.58), mat);
      wingB.position.set(bw * 0.29, podH + wingBH * 0.5, -bd * 0.21);
      wingB.castShadow = true;
      group.add(wingB);

      const terrace = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.42 + 0.6, 0.48, bd * 0.58 + 0.6), accentMat);
      terrace.position.set(bw * 0.29, podH + wingBH, -bd * 0.21);
      group.add(terrace);
      topW = wA;
    } else if (massing === 'u-courtyard') {
      const backD = bd * 0.44;
      const back = new THREE.Mesh(new THREE.BoxGeometry(bw, upperH, backD), mat);
      back.position.set(0, podH + upperH * 0.5, -bd * 0.28);
      back.castShadow = true;
      group.add(back);
      const sideH = upperH * 0.78;
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.3, sideH, bd * 0.58), mat);
        wing.position.set(sx * bw * 0.35, podH + sideH * 0.5, bd * 0.21);
        wing.castShadow = true;
        group.add(wing);
      }
      topD = backD;
    } else if (massing === 't-plan') {
      const stem = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.54, upperH, bd), mat);
      stem.position.set(0, podH + upperH * 0.5, 0);
      stem.castShadow = true;
      group.add(stem);
      const crossH = upperH * 0.82;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(bw, crossH, bd * 0.42), mat);
      cross.position.set(0, podH + crossH * 0.5, -bd * 0.28);
      cross.castShadow = true;
      group.add(cross);
      topW = bw * 0.54;
    } else if (massing === 'twin-tower-bridge' && upperH > 22) {
      const tw = bw * 0.41;
      for (const sx of [-1, 1]) {
        const th = upperH * (sx < 0 ? 1.0 : 0.88);
        const t = new THREE.Mesh(new THREE.BoxGeometry(tw, th, bd * 0.84), mat);
        t.position.set(sx * bw * 0.295, podH + th * 0.5, 0);
        t.castShadow = true;
        group.add(t);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.4, 3.8, bd * 0.42), accentMat);
      bridge.position.set(0, podH + upperH * 0.62, 0);
      group.add(bridge);
      topW = bw * 0.86;
      topD = bd * 0.84;
    } else if (massing === 'tiered-ziggurat') {
      const h1 = upperH * 0.52;
      const h2 = upperH * 0.3;
      const h3 = upperH * 0.26;
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(bw, h1, bd), mat);
      s1.position.y = podH + h1 * 0.5;
      s1.castShadow = true;
      group.add(s1);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, h2, bd * 0.78), mat);
      s2.position.y = podH + h1 + h2 * 0.5;
      s2.castShadow = true;
      group.add(s2);
      const s3 = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.56, h3, bd * 0.56), accentMat);
      s3.position.y = podH + h1 + h2 + h3 * 0.5;
      s3.castShadow = true;
      group.add(s3);
      topY = podH + h1 + h2 + h3;
      topW = bw * 0.56;
      topD = bd * 0.56;
    } else if (massing === 'chamfered-crown') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.94, upperH, bd * 0.94), mat);
      core.position.y = podH + upperH * 0.5;
      core.castShadow = true;
      group.add(core);
      for (const cx of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, upperH * 0.94, bd * 0.76), accentMat);
        fin.position.set(cx * bw * 0.48, podH + upperH * 0.47, 0);
        group.add(fin);
      }
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.3, bw * 0.48, 6.2, 8), accentMat);
      crown.position.y = podH + upperH + 3.1;
      group.add(crown);
      topY = podH + upperH + 6.2;
      topW = bw * 0.6;
      topD = bd * 0.6;
    } else if (massing === 'cantilever-podium') {
      const lower = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, upperH * 0.4, bd * 0.78), mat);
      lower.position.y = podH + upperH * 0.2;
      lower.castShadow = true;
      group.add(lower);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(bw, upperH * 0.62, bd * 0.92), mat);
      upper.position.set(0, podH + upperH * 0.7, bd * 0.04);
      upper.castShadow = true;
      group.add(upper);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.7, bd * 0.96), accentMat);
      slab.position.set(0, podH + upperH * 0.4, bd * 0.04);
      group.add(slab);
      topD = bd * 0.92;
    } else if (massing === 'mansard-corner') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.96, upperH * 0.86, bd * 0.96), mat);
      body.position.y = podH + upperH * 0.43;
      body.castShadow = true;
      group.add(body);
      const mansardH = Math.min(4.2, Math.max(2.4, upperH * 0.22));
      const mansard = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.44, bw * 0.56, mansardH, 4), mansardMat);
      mansard.rotation.y = Math.PI * 0.25;
      mansard.scale.set(1, 1, bd / bw);
      mansard.position.y = podH + upperH * 0.86 + mansardH * 0.5;
      mansard.castShadow = true;
      group.add(mansard);
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, upperH + 3.2, 8), accentMat);
      turret.position.set(bw * 0.36, podH + (upperH + 3.2) * 0.5, bd * 0.34);
      group.add(turret);
      topY = podH + upperH * 0.86 + mansardH;
      topW = bw * 0.62;
      topD = bd * 0.62;
    } else if (massing === 'sawtooth-loft') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(bw, upperH * 0.82, bd), mat);
      body.position.y = podH + upperH * 0.41;
      body.castShadow = true;
      group.add(body);
      const ridgeCount = 3;
      const toothD = bd / ridgeCount;
      for (let r = 0; r < ridgeCount; r++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.94, 2.4, toothD * 0.62), mansardMat);
        tooth.rotation.x = 0.36;
        tooth.position.set(0, podH + upperH * 0.82 + 0.7, -bd * 0.5 + (r + 0.5) * toothD);
        group.add(tooth);
      }
      topY = podH + upperH * 0.82 + 1.4;
    } else {
      // stepped-setback / pagoda-terraced / gable-turret default articulated mass
      const mainH = upperH * 0.68;
      const setbackH = upperH * 0.38;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(bw, mainH, bd), mat);
      lower.position.y = podH + mainH * 0.5;
      lower.castShadow = true;
      lower.receiveShadow = true;
      group.add(lower);

      const belt = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.9, 0.55, bd + 0.9), accentMat);
      belt.position.y = podH + mainH;
      group.add(belt);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.76, setbackH, bd * 0.76), mat);
      upper.position.y = podH + mainH + setbackH * 0.5;
      upper.castShadow = true;
      group.add(upper);

      topY = podH + mainH + setbackH;
      topW = bw * 0.76;
      topD = bd * 0.76;
    }

    // 4. Upper cornice parapet cap + mechanical penthouse + roof deck
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(topW + 0.7, 0.65, topD + 0.7), accentMat);
    parapet.position.y = topY - 0.1;
    group.add(parapet);

    const roofDeck = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1, topW - 0.2), Math.max(1, topD - 0.2)), roofMat);
    roofDeck.rotation.x = -Math.PI * 0.5;
    roofDeck.position.y = topY + 0.26;
    group.add(roofDeck);

    // Rooftop mechanical penthouse volume (adds realistic silhouette breakdown on every building!)
    if (topW > 8 && topD > 8) {
      const pentW = Math.min(8.5, topW * 0.42);
      const pentD = Math.min(8.5, topD * 0.42);
      const pentH = district === 'financial' ? 4.2 + rand() * 3.8 : 2.1 + rand() * 1.4;
      const pent = new THREE.Mesh(new THREE.BoxGeometry(pentW, pentH, pentD), podiumMat);
      pent.position.set((rand() - 0.5) * topW * 0.18, topY + pentH * 0.5, (rand() - 0.5) * topD * 0.18);
      pent.castShadow = true;
      group.add(pent);
    }

    // 5. Financial District glowing crown strip, supertall spire & helipads
    if (district === 'financial' && bh > 65) {
      const cMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(crownHex).multiplyScalar(1.85) });
      this.emissiveCrownMats.push(cMat);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(topW + 0.9, 0.75, topD + 0.9), cMat);
      strip.position.y = topY - 0.5;
      group.add(strip);

      if (bh > 118) {
        const spireH = 28 + rand() * 14;
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.75, spireH, 6), podiumMat);
        spire.position.y = topY + spireH * 0.5;
        group.add(spire);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), beaconMat);
        beacon.position.y = topY + spireH + 0.25;
        group.add(beacon);
        this.beaconMeshes.push(beacon);
      } else if (topW >= 14 && topD >= 14 && rand() < 0.42) {
        const pad = new THREE.Mesh(
          new THREE.PlaneGeometry(11, 11),
          new THREE.MeshStandardMaterial({ map: this.textures.helipadMap, roughness: 0.78 })
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = topY + 0.34;
        group.add(pad);
      }
    }

    this.scene.add(group);
    return { topY: baseY + topY, topW, topD };
  }

  /**
   * Iconic Transamerica-style Pyramid hero landmark in the Financial District (block 9, 4 @ 448, -188).
   */
  private buildTransamericaPyramid(
    cx: number,
    cz: number,
    podiumMat: THREE.MeshStandardMaterial,
    trimStoneMat: THREE.MeshStandardMaterial,
    beaconMat: THREE.MeshBasicMaterial
  ): void {
    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;
    const kindId = this.registerBuildingKind('financial', 'fin_transamerica_pyramid');
    const g = new THREE.Group();
    g.name = kindId;
    g.position.set(cx, baseY, cz);

    // Wide stepped granite plaza podium & entry colonnade
    const basePad = new THREE.Mesh(new THREE.BoxGeometry(54, 4.2, 54), podiumMat);
    basePad.position.y = 1.6;
    basePad.receiveShadow = true;
    g.add(basePad);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(55, 14, 55), podiumMat);
    skirt.position.y = -7;
    g.add(skirt);

    // White quartz/aluminum-clad tapered prism facade
    const pyramidMat = this.extraFacadeMaterials[0]
      ? this.extraFacadeMaterials[0].clone()
      : trimStoneMat;
    if (this.extraFacadeMaterials[0]) {
      pyramidMat.color.setHex(0xeef2f6);
      this.facadeMaterials.push(pyramidMat);
    }
    const shaftH = 178;
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 27.5, shaftH, 4), pyramidMat);
    prism.rotation.y = Math.PI * 0.25;
    prism.position.y = 3.7 + shaftH * 0.5;
    prism.castShadow = true;
    prism.receiveShadow = true;
    g.add(prism);

    // Colonnade fins wrapping podium base
    for (const sx of [-1, 1]) {
      for (let zOff = -20; zOff <= 20; zOff += 8) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 14, 1.4), trimStoneMat);
        fin.position.set(sx * 21.5, 10.2, zOff);
        g.add(fin);
      }
    }

    // Twin iconic vertical elevator shaft wings flanking East & West faces up ~76% of the shaft
    const wingH = 132;
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(8.5, wingH, 11.2), trimStoneMat);
      wing.position.set(side * 12.2, 3.7 + wingH * 0.5, 0);
      wing.castShadow = true;
      g.add(wing);

      const wingCap = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.4, 11.6), podiumMat);
      wingCap.position.set(side * 12.2, 3.7 + wingH + 0.5, 0);
      g.add(wingCap);
    }

    // Luminous glazed lantern spire crown & pulsing aviation beacon
    const lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.5, 3.0) });
    this.emissiveCrownMats.push(lanternMat);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.2, 22, 4), lanternMat);
    lantern.rotation.y = Math.PI * 0.25;
    lantern.position.y = 3.7 + shaftH + 11;
    g.add(lantern);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), beaconMat);
    beacon.position.y = 3.7 + shaftH + 22.8;
    g.add(beacon);
    this.beaconMeshes.push(beacon);

    this.scene.add(g);

    this.physics.addStaticBox(
      cx,
      baseY + 40,
      cz,
      20,
      40,
      20,
      { kind: 'building', id: kindId, material: 'concrete' },
      0.8,
      this.worldMask
    );
    BUILDING_FOOTPRINTS.push({ x: cx, z: cz, w: 46, d: 46, h: 195, color: '#cbd5e1' });
  }

  /**
   * Builds a hollow wall segment leaving exact openings for doors & 3.5m human-scale windows.
   */
  private addWallBox(
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    worldOriginX: number,
    worldOriginY: number,
    worldOriginZ: number,
    tagId: string,
    collide = true
  ): void {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    if (collide) {
      this.physics.addStaticBox(
        worldOriginX + cx,
        worldOriginY + cy,
        worldOriginZ + cz,
        w * 0.5,
        h * 0.5,
        d * 0.5,
        { kind: 'building', id: tagId, material: 'concrete' },
        0.75,
        this.worldMask
      );
    }
  }

  /**
   * Registers a human-scale 3.5m tall window bay with bronze/steel mullions & shatterable glass pane!
   */
  private addBankWindowBay(
    parent: THREE.Group,
    worldOriginX: number,
    worldOriginY: number,
    worldOriginZ: number,
    localX: number,
    sillY: number,
    localZ: number,
    width: number,
    rotY: number,
    mullionMat: THREE.Material,
    glassMat: THREE.Material
  ): void {
    const h = BANK_WINDOW_HEIGHT_M; // exact 3.5m (~2× player height!)
    const midY = sillY + h * 0.5;
    const g = new THREE.Group();
    g.position.set(localX, midY, localZ);
    g.rotation.y = rotY;

    // Frame sill, header, outer jambs & center vertical mullion
    const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.24, 0.52), mullionMat);
    sill.position.y = -h * 0.5;
    const head = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.26, 0.52), mullionMat);
    head.position.y = h * 0.5;
    const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.34), mullionMat);
    leftJamb.position.x = -width * 0.5;
    const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.34), mullionMat);
    rightJamb.position.x = width * 0.5;
    const centerMul = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.22), mullionMat);
    const transBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.2), mullionMat);
    transBar.position.y = h * 0.22;
    g.add(sill, head, leftJamb, rightJamb, centerMul, transBar);
    parent.add(g);

    // Shatterable plate-glass pane registered with DestructibleManager
    const pane = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, h - 0.18, 0.08), glassMat);
    const wx = worldOriginX + localX;
    const wy = worldOriginY + midY;
    const wz = worldOriginZ + localZ;
    pane.position.set(wx, wy, wz);
    pane.rotation.y = rotY;
    this.scene.add(pane);
    this.destructibles.addGlassPane(wx, wy, wz, width - 0.16, h - 0.18, rotY, pane, 10);
  }

  /**
   * Builds circular open steel Bank Vault Door + inner Vault room lined with safety deposit grids & stacked gold bars!
   */
  private buildBankVaultInterior(
    parent: THREE.Group,
    originX: number,
    originY: number,
    originZ: number,
    floorTopY: number,
    vaultCenterZ: number,
    facesPositiveZ: boolean,
    vaultSteelMat: THREE.Material,
    brassMat: THREE.Material,
    depositMat: THREE.Material,
    goldMat: THREE.Material
  ): void {
    const vw = 12.0;
    const vd = 8.4;
    const vh = 5.4;
    const dir = facesPositiveZ ? 1 : -1;
    const frontZ = vaultCenterZ + dir * (vd * 0.5);
    const backZ = vaultCenterZ - dir * (vd * 0.5);
    const doorW = 2.8;
    const doorH = 3.2;

    // Thick reinforced vault shell (leaving doorway open!)
    this.addWallBox(parent, 0, floorTopY + vh * 0.5, backZ, vw, vh, 0.65, vaultSteelMat, originX, originY, originZ, 'vault_back');
    for (const sx of [-1, 1]) {
      this.addWallBox(parent, sx * (vw * 0.5), floorTopY + vh * 0.5, vaultCenterZ, 0.65, vh, vd, vaultSteelMat, originX, originY, originZ, `vault_side_${sx}`);
      const sideW = (vw - doorW) * 0.5;
      this.addWallBox(
        parent,
        sx * (doorW * 0.5 + sideW * 0.5),
        floorTopY + vh * 0.5,
        frontZ,
        sideW,
        vh,
        0.65,
        vaultSteelMat,
        originX,
        originY,
        originZ,
        `vault_front_${sx}`
      );
    }
    this.addWallBox(
      parent,
      0,
      floorTopY + doorH + (vh - doorH) * 0.5,
      frontZ,
      doorW,
      vh - doorH,
      0.65,
      vaultSteelMat,
      originX,
      originY,
      originZ,
      'vault_header'
    );

    // Iconic giant swung-open circular steel Vault Door with locking bolts & brass wheel!
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-doorW * 0.5 + 0.1, floorTopY + 1.55, frontZ + dir * 0.42);
    doorPivot.rotation.y = facesPositiveZ ? -1.95 : 1.95; // swung wide open!

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.42, 24), vaultSteelMat);
    disc.rotation.x = Math.PI * 0.5;
    disc.position.x = 1.35;
    doorPivot.add(disc);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.09, 8, 24), brassMat);
    rim.position.set(1.35, 0, dir * 0.22);
    doorPivot.add(rim);

    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 8, 16), brassMat);
    wheel.position.set(1.35, 0, dir * 0.34);
    doorPivot.add(wheel);

    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.88, 6), brassMat);
      spoke.rotation.z = a;
      spoke.position.set(1.35, 0, dir * 0.34);
      doorPivot.add(spoke);
    }
    parent.add(doorPivot);

    // Safety deposit locker walls lining left & right inner vault walls
    for (const sx of [-1, 1]) {
      const locker = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.4, vd - 1.6), depositMat);
      locker.position.set(sx * (vw * 0.5 - 0.65), floorTopY + 1.7, vaultCenterZ);
      parent.add(locker);
    }

    // Center table & gleaming stacked gold bullions inside vault!
    const table = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 1.8), vaultSteelMat);
    table.position.set(0, floorTopY + 0.45, vaultCenterZ);
    parent.add(table);

    for (let row = 0; row < 3; row++) {
      for (let col = -3; col <= 3; col++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.24), goldMat);
        bar.position.set(col * 0.48, floorTopY + 0.98 + row * 0.17, vaultCenterZ + (row % 2 === 0 ? -0.35 : 0.35));
        parent.add(bar);
      }
    }
  }

  /**
   * ENTERABLE BANK 1: Classical Granite & Bronze Reserve Bank on block (7, 5) @ (188, -64)
   * Facing South (+Z) toward Market St! Human-scale windows = 3.5m!
   */
  private buildBankGraniteReserve(cx: number, cz: number): void {
    const bankId = 'bank_granite_reserve';
    this.registerBuildingKind('financial', bankId);
    this.bankCount++;

    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;
    const floorTopY = 0.42; // raised grand marble podium accessed by gentle steps/ramp
    const w = 34;
    const d = 28;
    const halfW = w * 0.5;
    const halfD = d * 0.5;
    const ceilH = 11.4; // grand banking hall ceiling height

    const graniteMat = new THREE.MeshStandardMaterial({
      map: this.textures.bankGranite.map,
      bumpMap: this.textures.bankGranite.bumpMap,
      bumpScale: 0.12,
      roughnessMap: this.textures.bankGranite.roughnessMap,
      roughness: 0.72,
      metalness: 0.08,
    });
    const marbleMat = new THREE.MeshStandardMaterial({
      map: this.textures.bankMarble.map,
      bumpMap: this.textures.bankMarble.bumpMap,
      bumpScale: 0.05,
      roughnessMap: this.textures.bankMarble.roughnessMap,
      roughness: 0.22,
      metalness: 0.1,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x6b5030, metalness: 0.78, roughness: 0.34 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a644, metalness: 0.88, roughness: 0.25 });
    const vaultSteelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.84, roughness: 0.32 });
    const depositMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.38 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.94, roughness: 0.18 });
    const mahoganyMat = new THREE.MeshStandardMaterial({ color: 0x4e2b1d, roughness: 0.48, metalness: 0.08 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.75 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbce6ff,
      metalness: 0.06,
      roughness: 0.06,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });

    const g = new THREE.Group();
    g.name = bankId;
    g.position.set(cx, baseY, cz);

    // 1. Hollow floor slab, ceiling slab & roof parapet
    this.addWallBox(g, 0, floorTopY * 0.5 - 0.15, 0, w + 1.2, floorTopY + 0.3, d + 1.2, marbleMat, cx, baseY, cz, `${bankId}_floor`);
    this.addWallBox(g, 0, floorTopY + ceilH + 0.6, 0, w + 1.4, 1.2, d + 1.4, graniteMat, cx, baseY, cz, `${bankId}_ceil`);

    // Classical rooftop cornice, parapet & skylight dome crown
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 2.6, 1.1, d + 2.6), graniteMat);
    cornice.position.y = floorTopY + ceilH + 1.6;
    g.add(cornice);
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 12), glassMat);
    skylight.position.y = floorTopY + ceilH + 2.6;
    g.add(skylight);

    // Grand entrance portico steps & smooth ramp collider facing South (+Z toward Market St)
    for (let st = 0; st < 3; st++) {
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(18 + st * 1.4, 0.14, 1.4), graniteMat);
      stepMesh.position.set(0, 0.07 + (2 - st) * 0.14, halfD + 0.9 + st * 1.3);
      stepMesh.receiveShadow = true;
      g.add(stepMesh);
    }
    const rampQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.10);
    this.physics.addStaticBox(
      cx,
      baseY + 0.18,
      cz + halfD + 2.1,
      10,
      0.16,
      2.3,
      { kind: 'ground', id: `${bankId}_ramp`, material: 'concrete' },
      0.95,
      this.worldMask,
      rampQ
    );

    // 6 Classical fluted granite columns & triangular Pediment over portico
    for (const colX of [-11.5, -7.2, -3.4, 3.4, 7.2, 11.5]) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.75), graniteMat);
      plinth.position.set(colX, floorTopY + 0.32, halfD + 2.8);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, ceilH - 0.8, 14), graniteMat);
      col.position.set(colX, floorTopY + 0.65 + (ceilH - 0.8) * 0.5, halfD + 2.8);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), bronzeMat);
      cap.position.set(colX, floorTopY + ceilH - 0.25, halfD + 2.8);
      g.add(plinth, col, cap);
    }
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-14.2, 0);
    pedShape.lineTo(14.2, 0);
    pedShape.lineTo(0, 4.2);
    pedShape.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 3.4, bevelEnabled: false });
    const pediment = new THREE.Mesh(pedGeo, graniteMat);
    pediment.position.set(0, floorTopY + ceilH + 1.2, halfD + 0.6);
    pediment.castShadow = true;
    g.add(pediment);

    // Bank marquee banner
    const signTex = this.textures.makeBannerTexture('RESERVE BANK', '#292218', '#fde68a', '#b45309');
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 0.28), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 }));
    signMesh.position.set(0, floorTopY + ceilH - 0.2, halfD + 3.8);
    g.add(signMesh);

    // 2. Hollow outer walls with TRUE OPEN 4.4m × 3.8m doorway + 3.5m human-scale shatterable windows!
    const doorW = 4.4;
    const doorH = 3.8;
    const sillY = floorTopY + 0.8;
    const topWinY = sillY + BANK_WINDOW_HEIGHT_M; // 0.8 + 3.5 = 4.3m
    const upperWallH = ceilH - (topWinY - floorTopY);

    // Back wall (-Z, solid behind vault)
    this.addWallBox(g, 0, floorTopY + ceilH * 0.5, -halfD, w, ceilH, 0.8, graniteMat, cx, baseY, cz, `${bankId}_back`);

    // Front wall (+Z): open center doorway + flanking 3.5m windows!
    for (const sx of [-1, 1]) {
      // Inner door pier
      this.addWallBox(g, sx * 4.0, floorTopY + ceilH * 0.5, halfD, 3.6, ceilH, 0.8, graniteMat, cx, baseY, cz, `${bankId}_f_pier_${sx}`);
      // Outer corner pier
      this.addWallBox(g, sx * 14.3, floorTopY + ceilH * 0.5, halfD, 5.4, ceilH, 0.8, graniteMat, cx, baseY, cz, `${bankId}_f_corner_${sx}`);
      // Below & above front 3.5m window bay (x ∈ ±[5.8, 11.6], width = 5.8m)
      this.addWallBox(g, sx * 8.7, floorTopY + 0.4, halfD, 5.8, 0.8, 0.8, graniteMat, cx, baseY, cz, `${bankId}_f_sill_${sx}`);
      this.addWallBox(g, sx * 8.7, topWinY + upperWallH * 0.5, halfD, 5.8, upperWallH, 0.8, graniteMat, cx, baseY, cz, `${bankId}_f_hdr_${sx}`);
      this.addBankWindowBay(g, cx, baseY, cz, sx * 8.7, sillY, halfD, 5.8, 0, bronzeMat, glassMat);
    }
    // Front doorway transom header above y = floorTopY + 3.8
    this.addWallBox(
      g,
      0,
      floorTopY + doorH + (ceilH - doorH) * 0.5,
      halfD,
      doorW,
      ceilH - doorH,
      0.8,
      graniteMat,
      cx,
      baseY,
      cz,
      `${bankId}_door_hdr`
    );

    // Side walls (-X, +X) with three 3.5m tall human-scale shatterable windows per side!
    for (const sx of [-1, 1]) {
      const wx = sx * halfW;
      for (const wzOff of [-8.0, 0.0, 8.0]) {
        this.addWallBox(g, wx, floorTopY + 0.4, wzOff, 0.8, 0.8, 5.2, graniteMat, cx, baseY, cz, `${bankId}_s_sill_${sx}_${wzOff}`);
        this.addWallBox(g, wx, topWinY + upperWallH * 0.5, wzOff, 0.8, upperWallH, 5.2, graniteMat, cx, baseY, cz, `${bankId}_s_hdr_${sx}_${wzOff}`);
        this.addBankWindowBay(g, cx, baseY, cz, wx, sillY, wzOff, 5.2, sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, bronzeMat, glassMat);
      }
      for (const pOff of [-12.3, -4.0, 4.0, 12.3]) {
        this.addWallBox(g, wx, floorTopY + ceilH * 0.5, pOff, 0.8, ceilH, 2.8, graniteMat, cx, baseY, cz, `${bankId}_s_pier_${sx}_${pOff}`);
      }
    }

    // 3. Interior classical marble teller counter, brass security grille, chairs, stanchions, sofas & vault!
    this.buildBankVaultInterior(g, cx, baseY, cz, floorTopY, -9.2, true, vaultSteelMat, brassMat, depositMat, goldMat);

    // Grand teller counter desk facing the lobby
    const counter = new THREE.Mesh(new THREE.BoxGeometry(16, 1.15, 1.35), mahoganyMat);
    counter.position.set(0, floorTopY + 0.58, 0.5);
    g.add(counter);
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(16.3, 0.14, 1.55), marbleMat);
    cTop.position.set(0, floorTopY + 1.2, 0.5);
    g.add(cTop);
    this.physics.addStaticBox(cx, baseY + floorTopY + 0.6, cz + 0.5, 8.1, 0.62, 0.72, { kind: 'building', id: `${bankId}_counter`, material: 'wood' }, 0.8, this.worldMask);

    // Brass security grille dividers + teller terminals
    for (const tx of [-5.8, -2.0, 2.0, 5.8]) {
      const grille = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 0.08), glassMat);
      grille.position.set(tx, floorTopY + 1.92, 0.5);
      g.add(grille);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.45, 6), brassMat);
      post.position.set(tx - 1.35, floorTopY + 1.95, 0.5);
      g.add(post);
      const pc = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.12), vaultSteelMat);
      pc.position.set(tx, floorTopY + 1.48, 0.1);
      g.add(pc);
    }

    // Destructible lobby furniture (sofas, stanchions, manager desk chair)
    for (const sx of [-10.2, 10.2]) {
      const sofa = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.82, 1.15), sofaMat);
      sofa.position.set(cx + sx, baseY + floorTopY + 0.41, cz + 7.2);
      this.scene.add(sofa);
      this.destructibles.addCustomProp(sofa, new THREE.Vector3(1.6, 0.41, 0.58), 55, 35, 'wood', 'Bank Waiting Sofa');
    }
    for (const stX of [-3.2, -1.2, 1.2, 3.2]) {
      const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.96, 8), brassMat);
      stanchion.position.set(cx + stX, baseY + floorTopY + 0.48, cz + 4.4);
      this.scene.add(stanchion);
      this.destructibles.addCustomProp(stanchion, new THREE.Vector3(0.22, 0.48, 0.22), 18, 15, 'metal', 'Brass Queue Stanchion');
    }

    // Emissive coffered ceiling fixtures (visible on Base Intel HD 6000 at 0 extra light cost!)
    const fixtureMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.65, 1.2) });
    for (const fx of [-8, 0, 8]) {
      for (const fz of [-3.5, 4.5]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 2.2), fixtureMat);
        panel.position.set(fx, floorTopY + ceilH - 0.1, fz);
        g.add(panel);
      }
    }

    // Pooled warm interior PointLights (gated behind high/ultra)
    for (const lz of [4.2, -8.5]) {
      const pt = new THREE.PointLight(0xffdfb0, 42, 26, 1.5);
      pt.position.set(cx, baseY + floorTopY + ceilH - 1.6, cz + lz);
      pt.visible = false;
      this.scene.add(pt);
      this.bankLights.push(pt);
    }

    this.scene.add(g);
    BUILDING_FOOTPRINTS.push({ x: cx, z: cz, w, d, h: ceilH + 3, color: '#d4b89c' });

    // 4 human interior deploy points
    const floorWorldY = baseY + floorTopY;
    this.bankDeployPoints.push(
      { bankId, role: 'teller', position: [cx - 2.0, floorWorldY, cz - 1.4], rotY: 0 },
      { bankId, role: 'guard', position: [cx + 4.4, floorWorldY, cz + 9.2], rotY: -0.3 },
      { bankId, role: 'manager', position: [cx + 10.5, floorWorldY, cz - 2.2], rotY: -0.6 },
      { bankId, role: 'customer', position: [cx + 1.8, floorWorldY, cz + 3.0], rotY: Math.PI }
    );
  }

  /**
   * ENTERABLE BANK 2: Modern Glass & Travertine Financial Tower Bank on block (8, 6) @ (318, 62)
   * Grand sunlit 2-story banking atrium beneath a setback skyscraper shaft above y = 14m!
   * Facing North (-Z) toward Market St! Human-scale windows = 3.5m!
   */
  private buildBankSolisTrust(cx: number, cz: number): void {
    const bankId = 'bank_solis_trust';
    this.registerBuildingKind('financial', bankId);
    this.bankCount++;

    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;
    const floorTopY = 0.34;
    const w = 36;
    const d = 30;
    const halfW = w * 0.5;
    const halfD = d * 0.5;
    const atriumH = 13.6;

    const travertineMat = new THREE.MeshStandardMaterial({
      map: this.textures.bankGranite.map,
      bumpMap: this.textures.bankGranite.bumpMap,
      bumpScale: 0.09,
      color: 0xe6dcc9,
      roughness: 0.62,
      metalness: 0.08,
    });
    const marbleMat = new THREE.MeshStandardMaterial({
      map: this.textures.bankMarble.map,
      bumpMap: this.textures.bankMarble.bumpMap,
      bumpScale: 0.04,
      color: 0xf1f5f9,
      roughness: 0.18,
      metalness: 0.12,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.28 });
    const cyanTrimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.5) });
    this.emissiveCrownMats.push(cyanTrimMat);
    const vaultSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.86, roughness: 0.28 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.85, roughness: 0.22 });
    const depositMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.3 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.94, roughness: 0.16 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.68 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93d8ff,
      metalness: 0.08,
      roughness: 0.05,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });

    const g = new THREE.Group();
    g.name = bankId;
    g.position.set(cx, baseY, cz);

    // 1. Hollow floor & atrium ceiling (shaft sits strictly ABOVE y = floorTopY + atriumH = 13.94m!)
    this.addWallBox(g, 0, floorTopY * 0.5 - 0.15, 0, w + 1.4, floorTopY + 0.3, d + 1.4, marbleMat, cx, baseY, cz, `${bankId}_floor`);
    this.addWallBox(g, 0, floorTopY + atriumH + 0.6, 0, w + 1.6, 1.2, d + 1.6, travertineMat, cx, baseY, cz, `${bankId}_ceil`);

    // Cantilevered glass-and-steel entrance canopy facing North (-Z toward Market St)
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.42, 4.8), steelMat);
    canopy.position.set(0, floorTopY + 4.3, -halfD - 2.2);
    g.add(canopy);
    const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.16, 0.2), cyanTrimMat);
    canopyGlow.position.set(0, floorTopY + 4.18, -halfD - 4.55);
    g.add(canopyGlow);

    const signTex = this.textures.makeBannerTexture('SOLIS TRUST', '#0c1a2e', '#7dd3fc', '#38bdf8');
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.7, 0.28), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 }));
    signMesh.position.set(0, floorTopY + 5.6, -halfD - 0.35);
    g.add(signMesh);

    // Setback glass skyscraper tower rising cleanly above the 2-story banking atrium!
    const towerMat = this.extraFacadeMaterials[2] ?? this.facadeMaterials[1];
    const shaft1 = new THREE.Mesh(new THREE.BoxGeometry(28, 72, 22), towerMat);
    shaft1.position.set(0, floorTopY + atriumH + 1.2 + 36, 2.0);
    shaft1.castShadow = true;
    shaft1.receiveShadow = true;
    g.add(shaft1);
    const shaft2 = new THREE.Mesh(new THREE.BoxGeometry(20, 32, 16), towerMat);
    shaft2.position.set(0, floorTopY + atriumH + 73.2 + 16, 2.0);
    shaft2.castShadow = true;
    g.add(shaft2);
    const crownBand = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.9, 16.6), cyanTrimMat);
    crownBand.position.set(0, floorTopY + atriumH + 104.5, 2.0);
    g.add(crownBand);
    this.physics.addStaticBox(
      cx,
      baseY + floorTopY + atriumH + 54,
      cz + 2.0,
      14,
      52,
      11,
      { kind: 'building', id: `${bankId}_upper_tower`, material: 'concrete' },
      0.7,
      this.worldMask
    );

    // Smooth entry ramp up from plaza sidewalk (-Z)
    const rampQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.09);
    this.physics.addStaticBox(
      cx,
      baseY + 0.16,
      cz - halfD - 1.8,
      10,
      0.16,
      2.2,
      { kind: 'ground', id: `${bankId}_ramp`, material: 'concrete' },
      0.95,
      this.worldMask,
      rampQ
    );

    // 2. Hollow atrium walls with TRUE OPEN 4.8m × 3.8m doorway + 3.5m human-scale shatterable windows!
    const doorW = 4.8;
    const doorH = 3.8;
    const sillY = floorTopY + 0.45;
    const topWinY = sillY + BANK_WINDOW_HEIGHT_M; // 0.45 + 3.5 = 3.95m
    const upperWallH = atriumH - (topWinY - floorTopY);

    // Back wall (+Z, solid behind modern vault)
    this.addWallBox(g, 0, floorTopY + atriumH * 0.5, halfD, w, atriumH, 0.75, travertineMat, cx, baseY, cz, `${bankId}_back`);

    // Front wall (-Z): open center double entrance + flanking 3.5m glass curtain bays!
    for (const sx of [-1, 1]) {
      this.addWallBox(g, sx * 4.2, floorTopY + atriumH * 0.5, -halfD, 3.6, atriumH, 0.75, travertineMat, cx, baseY, cz, `${bankId}_f_pier_${sx}`);
      this.addWallBox(g, sx * 15.2, floorTopY + atriumH * 0.5, -halfD, 5.6, atriumH, 0.75, travertineMat, cx, baseY, cz, `${bankId}_f_corner_${sx}`);
      this.addWallBox(g, sx * 9.2, floorTopY + 0.22, -halfD, 6.4, 0.45, 0.75, travertineMat, cx, baseY, cz, `${bankId}_f_sill_${sx}`);
      this.addWallBox(g, sx * 9.2, topWinY + upperWallH * 0.5, -halfD, 6.4, upperWallH, 0.75, travertineMat, cx, baseY, cz, `${bankId}_f_hdr_${sx}`);
      this.addBankWindowBay(g, cx, baseY, cz, sx * 9.2, sillY, -halfD, 6.4, Math.PI, steelMat, glassMat);
    }
    this.addWallBox(
      g,
      0,
      floorTopY + doorH + (atriumH - doorH) * 0.5,
      -halfD,
      doorW,
      atriumH - doorH,
      0.75,
      travertineMat,
      cx,
      baseY,
      cz,
      `${bankId}_door_hdr`
    );

    // Side walls (-X, +X) with three 3.5m human-scale glass bays per side
    for (const sx of [-1, 1]) {
      const wx = sx * halfW;
      for (const wzOff of [-8.4, 0.0, 8.4]) {
        this.addWallBox(g, wx, floorTopY + 0.22, wzOff, 0.75, 0.45, 5.8, travertineMat, cx, baseY, cz, `${bankId}_s_sill_${sx}_${wzOff}`);
        this.addWallBox(g, wx, topWinY + upperWallH * 0.5, wzOff, 0.75, upperWallH, 5.8, travertineMat, cx, baseY, cz, `${bankId}_s_hdr_${sx}_${wzOff}`);
        this.addBankWindowBay(g, cx, baseY, cz, wx, sillY, wzOff, 5.8, sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, steelMat, glassMat);
      }
      for (const pOff of [-13.2, -4.2, 4.2, 13.2]) {
        this.addWallBox(g, wx, floorTopY + atriumH * 0.5, pOff, 0.75, atriumH, 2.8, travertineMat, cx, baseY, cz, `${bankId}_s_pier_${sx}_${pOff}`);
      }
    }

    // 3. Modern open circular Vault Door + vault room at South back (+Z)
    this.buildBankVaultInterior(g, cx, baseY, cz, floorTopY, 9.8, false, vaultSteelMat, brassMat, depositMat, goldMat);

    // Sweeping modern teller island facing North (-Z)
    const island = new THREE.Mesh(new THREE.BoxGeometry(15.5, 1.12, 1.45), marbleMat);
    island.position.set(0, floorTopY + 0.56, -0.5);
    g.add(island);
    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.12, 0.12), cyanTrimMat);
    edgeGlow.position.set(0, floorTopY + 0.14, -1.25);
    g.add(edgeGlow);
    this.physics.addStaticBox(cx, baseY + floorTopY + 0.56, cz - 0.5, 7.8, 0.58, 0.75, { kind: 'building', id: `${bankId}_island`, material: 'concrete' }, 0.8, this.worldMask);

    for (const tx of [-5.2, -1.8, 1.8, 5.2]) {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.25, 0.08), glassMat);
      screen.position.set(tx, floorTopY + 1.75, -0.5);
      g.add(screen);
      const pc = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.4, 0.1), steelMat);
      pc.position.set(tx, floorTopY + 1.38, -0.1);
      g.add(pc);
    }

    // Destructible modern waiting sofas & glass tables
    for (const sx of [-10.8, 10.8]) {
      const sofa = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 1.2), sofaMat);
      sofa.position.set(cx + sx, baseY + floorTopY + 0.4, cz - 7.8);
      this.scene.add(sofa);
      this.destructibles.addCustomProp(sofa, new THREE.Vector3(1.7, 0.4, 0.6), 48, 30, 'wood', 'Lounge Sofa');
    }

    // Coffered modern LED atrium light panels
    const ledPanelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.9, 2.3) });
    for (const fx of [-9, 0, 9]) {
      for (const fz of [-5.5, 2.5]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.14, 1.8), ledPanelMat);
        panel.position.set(fx, floorTopY + atriumH - 0.12, fz);
        g.add(panel);
      }
    }

    // Pooled cool-white interior PointLights (gated behind high/ultra)
    for (const lz of [-5.2, 9.2]) {
      const pt = new THREE.PointLight(0xd8f0ff, 44, 28, 1.5);
      pt.position.set(cx, baseY + floorTopY + atriumH - 2.0, cz + lz);
      pt.visible = false;
      this.scene.add(pt);
      this.bankLights.push(pt);
    }

    this.scene.add(g);
    BUILDING_FOOTPRINTS.push({ x: cx, z: cz, w, d, h: 118, color: '#7dd3fc' });

    // 4 human interior deploy points
    const floorWorldY = baseY + floorTopY;
    this.bankDeployPoints.push(
      { bankId, role: 'teller', position: [cx + 1.8, floorWorldY, cz + 1.3], rotY: Math.PI },
      { bankId, role: 'guard', position: [cx - 4.6, floorWorldY, cz - 9.8], rotY: Math.PI + 0.25 },
      { bankId, role: 'manager', position: [cx - 10.6, floorWorldY, cz + 2.4], rotY: 2.3 },
      { bankId, role: 'customer', position: [cx - 1.6, floorWorldY, cz - 3.6], rotY: 0 }
    );
  }

  /**
   * Builds iconic San Francisco "Painted Ladies" colorful Victorian row houses stepped along sloped hills,
   * each multi-volume (stoop, bay window, trim cornice, pitched gable or mansard turret roof, unique kindId <= 5).
   */
  private buildVictorianBlock(
    block: CityBlock,
    gableRoofMat: THREE.MeshStandardMaterial,
    mansardMat: THREE.MeshStandardMaterial,
    stoneMat: THREE.MeshStandardMaterial,
    trimStoneMat: THREE.MeshStandardMaterial,
    rand: () => number
  ): void {
    const rows = [-26, 26];
    const cols = [-30, -15, 0, 15, 30];

    for (const dz of rows) {
      for (let ci = 0; ci < cols.length; ci++) {
        const hx = block.cx + cols[ci];
        const hz = block.cz + dz;
        const hw = 12.2;
        const hd = 20.5;

        // Guard against curved/diagonal roads slicing through Victorian hills
        if (this.overlapsAnyRoad(hx, hz, hw * 0.5, hd * 0.5, 2.0)) continue;
        if (this.isRectExcluded(hx - hw * 0.5, hx + hw * 0.5, hz - hd * 0.5, hz + hd * 0.5, 1.2)) continue;

        const baseY = getTerrainHeight(hx, hz) + WORLD.SIDEWALK_HEIGHT;
        const hh = 11.2 + (ci % 3) * 1.6 + rand() * 2.1;
        const vMat = this.victorianMaterials[(block.gx + block.gz + ci) % this.victorianMaterials.length];
        const kindId = this.registerBuildingKind('victorian');

        // Stone retaining foundation down into the hillside
        const base = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.4, 14, hd + 0.4), stoneMat);
        base.position.set(hx, baseY - 6.6, hz);
        this.scene.add(base);

        // Victorian clapboard body + cornice trim
        const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), vMat);
        body.position.set(hx, baseY + hh * 0.5, hz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.scene.add(body);

        const cornice = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.65, 0.5, hd + 0.65), trimStoneMat);
        cornice.position.set(hx, baseY + hh + 0.05, hz);
        this.scene.add(cornice);

        // Projecting multi-story front bay window + side wing/dormer + front stoop
        const faceSign = dz < 0 ? -1 : 1;
        const bay = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.58, hh * 0.82, 2.1), vMat);
        bay.position.set(hx, baseY + hh * 0.45, hz + faceSign * (hd * 0.5 + 0.95));
        this.scene.add(bay);
        this.districtDetails.queueVictorianStoop(
          hx,
          baseY,
          hz + faceSign * (hd * 0.5 + 1.85),
          faceSign > 0 ? 0 : Math.PI
        );
        if (ci === 0 || ci === cols.length - 1) {
          this.districtDetails.queueDistrictLamp('globe', hx, baseY, hz + faceSign * (hd * 0.5 + 3.8));
        }

        // Alternated pitched gable roof prism, Queen Anne corner turret, or Second Empire mansard!
        const styleIdx = (block.gx + block.gz + ci) % 3;
        if (styleIdx === 0) {
          const roofH = 3.6;
          const roof = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.74, roofH, 4), gableRoofMat);
          roof.rotation.y = Math.PI * 0.25;
          roof.scale.set(1.0, 1.0, hd / hw);
          roof.position.set(hx, baseY + hh + roofH * 0.5, hz);
          roof.castShadow = true;
          this.scene.add(roof);
        } else if (styleIdx === 1) {
          const mansard = new THREE.Mesh(new THREE.CylinderGeometry(hw * 0.44, hw * 0.56, 2.9, 4), mansardMat);
          mansard.rotation.y = Math.PI * 0.25;
          mansard.scale.set(1, 1, hd / hw);
          mansard.position.set(hx, baseY + hh + 1.45, hz);
          mansard.castShadow = true;
          this.scene.add(mansard);
          const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, hh + 2.8, 8), vMat);
          turret.position.set(hx + hw * 0.34, baseY + (hh + 2.8) * 0.5, hz + faceSign * hd * 0.38);
          this.scene.add(turret);
          const spire = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.2, 8), mansardMat);
          spire.position.set(hx + hw * 0.34, baseY + hh + 4.4, hz + faceSign * hd * 0.38);
          this.scene.add(spire);
        } else {
          const ridge = new THREE.Mesh(new THREE.CylinderGeometry(hw * 0.68, hw * 0.74, 3.2, 4), gableRoofMat);
          ridge.rotation.y = Math.PI * 0.25;
          ridge.scale.set(1, 1, hd / hw);
          ridge.position.set(hx, baseY + hh + 1.6, hz);
          this.scene.add(ridge);
          const dormer = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 3.0), trimStoneMat);
          dormer.position.set(hx, baseY + hh + 1.5, hz + faceSign * (hd * 0.28));
          this.scene.add(dormer);
        }

        this.physics.addStaticBox(
          hx,
          baseY + hh * 0.5,
          hz,
          hw * 0.5,
          hh * 0.5,
          hd * 0.5,
          { kind: 'building', id: `${kindId}_${block.gx}_${block.gz}_${dz}_${ci}`, material: 'wood' },
          0.7,
          this.worldMask
        );
        BUILDING_FOOTPRINTS.push({ x: hx, z: hz, w: hw, d: hd, h: hh, color: '#94a3b8' });
      }
    }
  }

  private buildBrickPlaza(block: CityBlock, stoneMat: THREE.MeshStandardMaterial): void {
    const cx = block.cx;
    const cz = block.cz;
    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;

    const basin = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 11.4, 1.2, 22), stoneMat);
    basin.position.set(cx, baseY + 0.6, cz);
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.scene.add(basin);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(9.6, 9.6, 0.26, 22),
      new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, clearcoat: 1.0, metalness: 0.1 })
    );
    water.position.set(cx, baseY + 1.06, cz);
    this.scene.add(water);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.4, 5.4, 12), stoneMat);
    spire.position.set(cx, baseY + 2.8, cz);
    spire.castShadow = true;
    this.scene.add(spire);

    this.fountainCenters.push(new THREE.Vector3(cx, baseY + 5.6, cz));

    this.physics.addStaticBox(
      cx,
      baseY + 0.6,
      cz,
      10.8,
      0.6,
      10.8,
      { kind: 'building', id: `plaza_fountain_${block.gx}_${block.gz}`, material: 'concrete' },
      0.8,
      this.worldMask
    );

    // Plaza vintage globe lamps (trees come strictly from TreeLibrary!)
    for (const [dx, dz] of [
      [-26, -26],
      [26, -26],
      [-26, 26],
      [26, 26],
    ]) {
      const px = cx + dx;
      const pz = cz + dz;
      this.districtDetails.queueDistrictLamp('globe', px, getTerrainHeight(px, pz) + WORLD.SIDEWALK_HEIGHT, pz);
    }
  }

  private buildBeachAndPier(): void {
    const sandW = 140;
    const sandL = 1580;
    const sandCenterX = -866;
    const sandGeo = new THREE.PlaneGeometry(sandW, sandL, 16, 64);
    sandGeo.rotateX(-Math.PI / 2);
    const pos = sandGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + sandCenterX;
      const wz = pos.getZ(i);
      const t = THREE.MathUtils.clamp((WORLD.BEACH_BOARDWALK_X - wx) / 114, 0, 1);
      pos.setY(i, 0.16 * (1 - t) + (WORLD.OCEAN_LEVEL - 1.8) * t + Math.sin(wz * 0.025) * 0.14);
    }
    sandGeo.computeVertexNormals();
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandMap,
      bumpMap: this.textures.sandBump,
      bumpScale: 0.12,
      roughness: 0.94,
    });
    const sandMesh = new THREE.Mesh(sandGeo, sandMat);
    sandMesh.position.set(sandCenterX, 0, 0);
    sandMesh.receiveShadow = true;
    this.scene.add(sandMesh);

    this.physics.addStaticBox(
      -852,
      -0.6,
      0,
      58,
      0.6,
      780,
      { kind: 'ground', id: 'ocean_beach_sand', material: 'sand' },
      1.1,
      this.worldMask
    );

    // Wooden boardwalk along 2x Ocean Beach
    const boardMat = new THREE.MeshStandardMaterial({ map: this.textures.boardwalkMap, roughness: 0.86 });
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 1560), boardMat);
    boardwalk.position.set(WORLD.BEACH_BOARDWALK_X, 0.22, 0);
    boardwalk.receiveShadow = true;
    this.scene.add(boardwalk);

    // Long wooden Pacific Pier at Z = -96 extending west under the west railway viaduct (y = 9.2m)
    const pierZ = -96;
    const pierLen = 248;
    const pierCenterX = -796 - pierLen * 0.5; // -920
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 0.72, 20), boardMat);
    pierDeck.position.set(pierCenterX, 3.2, pierZ);
    pierDeck.castShadow = true;
    pierDeck.receiveShadow = true;
    this.scene.add(pierDeck);

    this.physics.addStaticBox(
      pierCenterX,
      3.2,
      pierZ,
      pierLen * 0.5,
      0.36,
      10,
      { kind: 'ground', id: 'ocean_pier', material: 'wood' },
      0.95,
      this.worldMask
    );

    // Pier wooden pilings
    const pileMat = new THREE.MeshStandardMaterial({ color: 0x4c3b2a, roughness: 0.95 });
    const pileGeo = new THREE.CylinderGeometry(0.35, 0.42, 9.0, 6);
    const pileMats: THREE.Matrix4[] = [];
    const d = new THREE.Object3D();
    for (let x = -806; x >= -1034; x -= 18) {
      for (const side of [-8.4, 8.4]) {
        d.position.set(x, -1.1, pierZ + side);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        pileMats.push(d.matrix.clone());
      }
    }
    const piles = new THREE.InstancedMesh(pileGeo, pileMat, pileMats.length);
    pileMats.forEach((m, i) => piles.setMatrixAt(i, m));
    piles.instanceMatrix.needsUpdate = true;
    this.scene.add(piles);

    // Illuminated Pier Ferris Wheel at outer pier tip (-1004, -96)
    const wheelGroup = new THREE.Group();
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.35 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(17.5, 0.48, 8, 28), wheelMat);
    wheelGroup.add(rim);
    const neonRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38bdf8).multiplyScalar(1.8) });
    this.emissiveCrownMats.push(neonRimMat);
    const neonRim = new THREE.Mesh(new THREE.TorusGeometry(17.0, 0.18, 6, 28), neonRimMat);
    wheelGroup.add(neonRim);

    const gondolaColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899, 0x8b5cf6];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 35, 5), wheelMat);
      spoke.rotation.z = a;
      wheelGroup.add(spoke);
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 2.3, 2.1),
        new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.4 })
      );
      pod.position.set(Math.cos(a) * 17.5, Math.sin(a) * 17.5, 0);
      wheelGroup.add(pod);
    }
    wheelGroup.position.set(-1004, 23.5, pierZ);
    this.scene.add(wheelGroup);
    this.ferrisWheel = wheelGroup;

    for (const side of [-2.8, 2.8]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 22, 6), wheelMat);
      leg.position.set(-1004, 13.5, pierZ + side);
      this.scene.add(leg);
    }
  }

  private buildCoastalHighway(): void {
    const hwyX = WORLD.HIGHWAY_X; // 836
    const hwyY = WORLD.HIGHWAY_Y; // 11.5
    const hwyW = WORLD.HIGHWAY_WIDTH; // 24
    const hwyLen = 1540;

    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughness: 0.88,
      color: 0x8c9094,
    });
    const hwyRoadMat = this.createWetAsphaltMaterial(this.textures.road.map, 1, 48);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(hwyW, 1.15, hwyLen), [
      concreteMat,
      concreteMat,
      hwyRoadMat,
      concreteMat,
      concreteMat,
      concreteMat,
    ]);
    deck.position.set(hwyX, hwyY, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.scene.add(deck);

    this.physics.addStaticBox(
      hwyX,
      hwyY,
      0,
      hwyW * 0.5,
      0.58,
      hwyLen * 0.5,
      { kind: 'ground', id: 'embarcadero_skyway', material: 'asphalt' },
      1.05,
      this.worldMask
    );

    const pierGeo = new THREE.BoxGeometry(2.6, hwyY + 5, 2.6);
    const pierMats: THREE.Matrix4[] = [];
    const d = new THREE.Object3D();
    for (let z = -720; z <= 720; z += 60) {
      for (const ox of [-7.8, 7.8]) {
        d.position.set(hwyX + ox, (hwyY - 5) * 0.5, z);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        pierMats.push(d.matrix.clone());
      }
    }
    const piers = new THREE.InstancedMesh(pierGeo, concreteMat, pierMats.length);
    pierMats.forEach((m, i) => piers.setMatrixAt(i, m));
    piers.instanceMatrix.needsUpdate = true;
    this.scene.add(piers);

    // Overhead highway directional gantry signs
    const signTex = this.textures.makeHighwaySignTexture('BAY SKYWAY 101', 'GOLDEN GATE · SFO · PORT', '↑');
    for (const sz of [-240, 240]) {
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(15, 4.6, 0.42),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
      );
      signBoard.position.set(hwyX, hwyY + 7.5, sz);
      this.scene.add(signBoard);
    }
  }

  /**
   * 2x Marin Headlands bluff terrain spanning X ∈ [-360, 720], Z ∈ [-2700, -1840]
   * from getTerrainHeight(x, z) — leaves Golden Gate Strait Z ∈ [-1840, -860] submerged for the ocean!
   */
  private buildMarinBluffsAndSign(): void {
    const minX = -360;
    const maxX = 720;
    const minZ = -2700;
    const maxZ = -1840;
    const w = maxX - minX; // 1080
    const d = maxZ - minZ; // 860
    const cx = (minX + maxX) * 0.5; // 180
    const cz = (minZ + maxZ) * 0.5; // -2270

    const geo = new THREE.PlaneGeometry(w, d, 72, 56);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const verts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const h = getTerrainHeight(wx, wz);
      pos.setXYZ(i, wx, h, wz);
      verts[i * 3] = wx;
      verts[i * 3 + 1] = h;
      verts[i * 3 + 2] = wz;

      // Blend rocky Marin chert cliff color on steep lower slopes with coastal grass on upper hills
      const grassT = THREE.MathUtils.clamp((h - 16) / 22, 0, 1);
      colors[i * 3] = THREE.MathUtils.lerp(0.62, 0.85, grassT);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.52, 0.92, grassT);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(0.44, 0.68, grassT);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const bluffMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass.map,
      bumpMap: this.textures.cliff.bumpMap,
      bumpScale: 0.25,
      roughnessMap: this.textures.grass.roughnessMap,
      vertexColors: true,
      roughness: 0.94,
    });
    const bluffMesh = new THREE.Mesh(geo, bluffMat);
    bluffMesh.receiveShadow = true;
    this.scene.add(bluffMesh);

    const idxAttr = geo.index!;
    const indices = new Uint32Array(idxAttr.count);
    for (let i = 0; i < idxAttr.count; i++) indices[i] = idxAttr.getX(i);
    const col = this.physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, indices).setFriction(1.0).setCollisionGroups(this.worldMask)
    );
    this.physics.registerCollider(col, { kind: 'ground', id: 'marin_headlands_bluffs_2x', material: 'sand' });

    // Iconic illuminated "SAN SOLIS" hillside landmark sign facing south across the Golden Gate Strait
    this.signMaterial = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xfff1d0),
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const text = 'SAN SOLIS';
    let cursorX = 240;
    const signZ = -1880;
    for (const ch of text) {
      const pattern = LETTER_PATTERNS[ch] ?? LETTER_PATTERNS[' '];
      const rows = pattern.length;
      const cols = pattern[0].length;
      const baseH = Math.max(22, getMarinBluffHeight(cursorX + 4, signZ));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (pattern[r][c] !== '1') continue;
          const blk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 1.5), this.signMaterial);
          blk.position.set(cursorX + c * 3.6, baseH + (rows - 1 - r) * 3.6 + 2.6, signZ);
          blk.castShadow = true;
          this.scene.add(blk);
        }
      }
      cursorX += cols * 3.6 + 3.4;
    }
  }

  private buildStreetProps(): void {
    const coords = WORLD.ROAD_COORDS;
    const rand = seeded(9182);

    // Streetlamps & traffic lights across the 13x13 2x intersections
    for (const inter of INTERSECTIONS) {
      const y = getTerrainHeight(inter.x, inter.z);
      const offX = getStreetWidth(inter.x, 'x') * 0.5 + 1.8;
      const offZ = getStreetWidth(inter.z, 'z') * 0.5 + 1.8;
      if (inter.isBoulevard || (inter.ix % 2 === 0 && inter.iz % 2 === 0)) {
        this.destructibles.addTrafficLight(inter.x + offX, y, inter.z + offZ, 0, 'ns');
        this.destructibles.addTrafficLight(inter.x - offX, y, inter.z - offZ, Math.PI, 'ns');
      }
      if ((inter.ix + inter.iz) % 2 === 0) {
        this.destructibles.addStreetlamp(inter.x - offX, y, inter.z + offZ, 0);
      }
    }

    // Fire hydrants & glass bus shelters along Market St (Z = 0)
    for (let i = 1; i < coords.length - 1; i++) {
      const mx = (coords[i] + coords[i + 1]) * 0.5;
      if (isOnAnyRoad(mx, 14.5, 1.0)) continue;
      const yMarket = getTerrainHeight(mx, 14.5);
      this.destructibles.addHydrant(mx - 18, yMarket + WORLD.SIDEWALK_HEIGHT, 14.0);
      this.destructibles.addBusShelter(mx + 6, yMarket + WORLD.SIDEWALK_HEIGHT, 15.0, 0);
      if (i % 2 === 0 && !isOnAnyRoad(mx + 14, -14.0, 1.0)) {
        this.destructibles.addHydrant(mx + 14, getTerrainHeight(mx + 14, -14.0) + WORLD.SIDEWALK_HEIGHT, -14.0);
      }
    }

    // Extra destructible barrels & crates along Market St & central corridors
    for (let k = 0; k < 22; k++) {
      const bx = -420 + k * 42;
      const bz = rand() < 0.5 ? 16.5 : -16.5;
      if (isOnAnyRoad(bx, bz, 0.8)) continue;
      const by = getTerrainHeight(bx, bz) + WORLD.SIDEWALK_HEIGHT;
      if (k % 2 === 0) this.destructibles.addBarrel(bx, by, bz);
      else this.destructibles.addCrate(bx, by, bz);
    }
  }

  public update(dt: number, sky: SkyAtmosphere, vfx: VfxSystem, cameraPos: THREE.Vector3): void {
    this.elapsed += dt;

    // Nighttime building window & storefront illumination
    const windowEmissive = sky.nightFactor * 1.35;
    for (const m of this.facadeMaterials) m.emissiveIntensity = windowEmissive;
    for (const m of this.extraFacadeMaterials) m.emissiveIntensity = windowEmissive;
    for (const m of this.brickMaterials) m.emissiveIntensity = windowEmissive * 0.95;
    for (const m of this.stuccoMaterials) m.emissiveIntensity = windowEmissive * 0.95;
    for (const m of this.victorianMaterials) m.emissiveIntensity = windowEmissive * 1.05;

    this.storefronts.update(sky.nightFactor);
    this.districtDetails.update(dt, sky, vfx, cameraPos);

    if (this.signMaterial) {
      this.signMaterial.emissiveIntensity = 0.25 + sky.nightFactor * 1.65;
    }

    // Rotate ocean pier Ferris wheel
    if (this.ferrisWheel) {
      this.ferrisWheel.rotation.z += dt * 0.18;
    }

    // Blink supertall aviation beacons
    const blink = Math.sin(this.elapsed * 3.4) > 0.2;
    for (const b of this.beaconMeshes) {
      b.visible = blink || sky.nightFactor < 0.2;
    }

    // Subtle plaza fountain mist particles when camera is near
    for (const fc of this.fountainCenters) {
      if (cameraPos.distanceToSquared(fc) < 130 * 130 && Math.random() < dt * 16) {
        vfx.spawnWaterSpray(fc);
      }
    }
  }
}
