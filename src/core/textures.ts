import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface RoadTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  puddleCanvas: HTMLCanvasElement;
  puddleRoughness: THREE.CanvasTexture;
  baseRoughnessData: ImageData;
  puddleMask: Float32Array;
}

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface PbrSurfaceSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Dilates RGB from opaque neighbors into fully transparent pixels (preserving alpha = 0)
 * so mipmapped alphaTest foliage cutouts never exhibit dark edge halos at distance.
 */
function dilateAlphaRGB(ctx: CanvasRenderingContext2D, w: number, h: number, passes = 2): void {
  const img = ctx.getImageData(0, 0, w, h);
  let src = new Uint8ClampedArray(img.data);
  let dst = new Uint8ClampedArray(img.data);
  for (let p = 0; p < passes; p++) {
    dst.set(src);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] >= 16) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w || (dx === 0 && dy === 0)) continue;
            const nIdx = (ny * w + nx) * 4;
            if (src[nIdx + 3] >= 128) {
              r += src[nIdx];
              g += src[nIdx + 1];
              b += src[nIdx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          dst[idx] = Math.round(r / cnt);
          dst[idx + 1] = Math.round(g / cnt);
          dst[idx + 2] = Math.round(b / cnt);
          dst[idx + 3] = 200; // temporary tag for second pass
        }
      }
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  const orig = img.data;
  for (let i = 0; i < orig.length; i += 4) {
    if (orig[i + 3] < 16) {
      orig[i] = src[i];
      orig[i + 1] = src[i + 1];
      orig[i + 2] = src[i + 2];
    }
  }
  ctx.putImageData(img, 0, 0);
}

export type FacadeVariantStyle =
  | 'art-deco-limestone'
  | 'terracotta-bay'
  | 'teal-curtain'
  | 'bronze-anodized'
  | 'warm-sandstone'
  | 'brutalist-concrete'
  | 'industrial-loft'
  | 'stucco-ochre'
  | 'stucco-sage'
  | 'stucco-coral'
  | 'stucco-slate'
  | 'stucco-cream'
  | 'modern-diagrid'
  | 'classical-bank';

export const FACADE_VARIANT_STYLES: readonly FacadeVariantStyle[] = [
  'art-deco-limestone',
  'terracotta-bay',
  'teal-curtain',
  'bronze-anodized',
  'warm-sandstone',
  'brutalist-concrete',
  'industrial-loft',
  'stucco-ochre',
  'stucco-sage',
  'stucco-coral',
  'stucco-slate',
  'stucco-cream',
  'modern-diagrid',
  'classical-bank',
] as const;

export interface StorefrontTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export class TextureLibrary {
  public road: RoadTextureSet;
  public boulevardMap: THREE.CanvasTexture;
  public intersectionMap: THREE.CanvasTexture;
  public sidewalkMap: THREE.CanvasTexture;
  public sidewalkBump: THREE.CanvasTexture;
  public sidewalkRoughness: THREE.CanvasTexture;
  public curbYellowMap: THREE.CanvasTexture;
  public curbRedMap: THREE.CanvasTexture;
  public concreteMap: THREE.CanvasTexture;
  public concreteBump: THREE.CanvasTexture;
  public concreteRoughness: THREE.CanvasTexture;
  public brickPlaza: PbrSurfaceSet;
  public alleyWall: PbrSurfaceSet;
  public grass: PbrSurfaceSet;
  public cliff: PbrSurfaceSet;
  public bridgeSteel: PbrSurfaceSet;
  public sandMap: THREE.CanvasTexture;
  public sandBump: THREE.CanvasTexture;
  public boardwalkMap: THREE.CanvasTexture;
  public containerMap: THREE.CanvasTexture;
  public containerBump: THREE.CanvasTexture;
  public containerRoughness: THREE.CanvasTexture;

  // Architectural facades
  public facades: FacadeTextureSet[] = [];
  public brickFacades: FacadeTextureSet[] = [];
  public stuccoFacades: FacadeTextureSet[] = [];
  public victorianFacades: FacadeTextureSet[] = [];
  public muralMaps: THREE.CanvasTexture[] = [];
  public chainLinkMap: THREE.CanvasTexture;

  public helipadMap: THREE.CanvasTexture;
  public waterNormal: THREE.CanvasTexture;
  public radialGlow: THREE.CanvasTexture;
  public smokePuff: THREE.CanvasTexture;
  public bulletHole: THREE.CanvasTexture;
  public scorchMark: THREE.CanvasTexture;

  // Phase 4.5 expanded PBR surfaces, botanical foliage, interiors, facades & damage decals
  public patchedAsphalt: PbrSurfaceSet;
  public cobblestone: PbrSurfaceSet;
  public streetcarRoadMap: THREE.CanvasTexture;
  public brickCrosswalkMap: THREE.CanvasTexture;
  public goldenGrass: PbrSurfaceSet;
  public dirtTrail: PbrSurfaceSet;
  public vineyardSoil: PbrSurfaceSet;
  public bankMarble: PbrSurfaceSet;
  public bankGranite: PbrSurfaceSet;
  public woodFloorMap: THREE.CanvasTexture;
  public tileFloorMap: THREE.CanvasTexture;
  public terrazzoFloorMap: THREE.CanvasTexture;
  public dinerCheckFloorMap: THREE.CanvasTexture;
  public corrugatedMetal: PbrSurfaceSet;
  public barnWoodMaps: THREE.CanvasTexture[] = [];
  public barkMaps: THREE.CanvasTexture[] = [];
  public leafClusterMaps: THREE.CanvasTexture[] = [];
  public extraFacades: FacadeTextureSet[] = [];
  public shatteredGlassMap: THREE.CanvasTexture;
  public metalBulletHoleMap: THREE.CanvasTexture;

  private maxSupportedAniso: number;
  private anisotropy: number;
  private trackedTextures: THREE.CanvasTexture[] = [];
  private storefrontCache = new Map<string, StorefrontTextureSet>();
  private awningCache = new Map<string, THREE.CanvasTexture>();
  private bannerCache = new Map<string, THREE.CanvasTexture>();
  private highwaySignCache = new Map<string, THREE.CanvasTexture>();
  private facadeVariantCache = new Map<string, FacadeTextureSet>();
  private verticalSignCache = new Map<string, StorefrontTextureSet>();
  private menuBoardCache = new Map<string, StorefrontTextureSet>();
  private shelfGoodsCache = new Map<string, THREE.CanvasTexture>();

  constructor(maxAnisotropy: number, initialAnisotropy = 4) {
    this.maxSupportedAniso = Math.max(1, maxAnisotropy);
    this.anisotropy = Math.min(this.maxSupportedAniso, initialAnisotropy);

    this.road = this.createRoadTextures();
    this.boulevardMap = this.createBoulevardTexture();
    this.intersectionMap = this.createIntersectionTexture();
    const sw = this.createSidewalkTextures();
    this.sidewalkMap = sw.map;
    this.sidewalkBump = sw.bumpMap;
    this.sidewalkRoughness = sw.roughnessMap;
    this.curbYellowMap = this.createCurbTexture('#d9a520', '#b8860b');
    this.curbRedMap = this.createCurbTexture('#b92b27', '#8e1f1c');

    const conc = this.createConcreteTextures();
    this.concreteMap = conc.map;
    this.concreteBump = conc.bumpMap;
    this.concreteRoughness = conc.roughnessMap;

    this.brickPlaza = this.createBrickPlazaTextures();
    this.alleyWall = this.createAlleyWallTextures();
    this.grass = this.createGrassTextures();
    this.cliff = this.createCliffTextures();
    this.bridgeSteel = this.createBridgeSteelTextures();

    const sand = this.createSandTextures();
    this.sandMap = sand.map;
    this.sandBump = sand.bump;
    this.boardwalkMap = this.createBoardwalkTexture();

    const cont = this.createContainerTextures();
    this.containerMap = cont.map;
    this.containerBump = cont.bumpMap;
    this.containerRoughness = cont.roughnessMap;

    this.helipadMap = this.createHelipadTexture();
    this.waterNormal = this.createWaterNormal();
    this.radialGlow = this.createRadialGlow();
    this.smokePuff = this.createSmokePuff();
    this.bulletHole = this.createBulletHole();
    this.scorchMark = this.createScorchMark();

    // 6 distinct Financial District / modern skyscraper facades
    this.facades.push(
      this.createFacade(101, 'glass-blue'),
      this.createFacade(202, 'glass-teal'),
      this.createFacade(303, 'glass-gold'),
      this.createFacade(404, 'concrete-modern'),
      this.createFacade(505, 'limestone-hotel'),
      this.createFacade(606, 'dark-curtain')
    );

    // 2 Chinatown / North Beach weathered red-brick & terracotta facades
    this.brickFacades.push(
      this.createBrickFacade(711, '#8c3f32', '#6e2d24', '#c9a68b'),
      this.createBrickFacade(722, '#9e523b', '#7d3a28', '#d4b89c')
    );

    // 2 Mediterranean North Beach stucco facades
    this.stuccoFacades.push(
      this.createStuccoFacade(811, '#dfc8a4', '#b89b72'),
      this.createStuccoFacade(822, '#d8b49c', '#a9826a')
    );

    // 5 Pastel San Francisco Victorian "Painted Ladies" clapboard siding facades
    this.victorianFacades.push(
      this.createVictorianFacade(901, '#8ecae6', '#f8fafc', '#2b5068'),
      this.createVictorianFacade(902, '#e8a898', '#fff8f0', '#703d35'),
      this.createVictorianFacade(903, '#a7d7b8', '#f5f9f6', '#2f5e42'),
      this.createVictorianFacade(904, '#e9d28b', '#fdfbf2', '#6b5828'),
      this.createVictorianFacade(905, '#c7b2de', '#f9f6fc', '#4e3c66')
    );

    // 3 Vibrant Mission District street-mural wall textures
    this.muralMaps.push(
      this.createMissionMuralTexture(1001, ['#ef4444', '#f59e0b', '#0ea5e9', '#fde047'], 'MISSION 415'),
      this.createMissionMuralTexture(1002, ['#ec4899', '#8b5cf6', '#06b6d4', '#34d399'], 'BAY CULTURE'),
      this.createMissionMuralTexture(1003, ['#f97316', '#dc2626', '#facc15', '#10b981'], 'SOLIS ARTS')
    );
    this.chainLinkMap = this.createChainLinkTexture();

    // Phase 4.5 surfaces & decals
    this.patchedAsphalt = this.createPatchedAsphaltTextures();
    this.cobblestone = this.createCobblestoneTextures();
    this.streetcarRoadMap = this.createStreetcarRoadTexture();
    this.brickCrosswalkMap = this.createBrickCrosswalkTexture();
    this.goldenGrass = this.createGoldenGrassTextures();
    this.dirtTrail = this.createDirtTrailTextures();
    this.vineyardSoil = this.createVineyardSoilTextures();
    this.bankMarble = this.createBankMarbleTextures();
    this.bankGranite = this.createBankGraniteTextures();
    this.woodFloorMap = this.createWoodFloorTexture();
    this.tileFloorMap = this.createTileFloorTexture();
    this.terrazzoFloorMap = this.createTerrazzoFloorTexture();
    this.dinerCheckFloorMap = this.createDinerCheckFloorTexture();
    this.corrugatedMetal = this.createCorrugatedMetalTextures();

    const barnPalette = ['#8b3228', '#96623d', '#8b8d8a', '#5e735c', '#b38435', '#433226'];
    for (let i = 0; i < barnPalette.length; i++) {
      this.barnWoodMaps.push(this.createBarnWoodTexture(2100 + i * 37, barnPalette[i]));
    }

    const barkKinds = ['oak', 'redwood', 'eucalyptus', 'palm', 'cypress'] as const;
    for (let i = 0; i < barkKinds.length; i++) {
      this.barkMaps.push(this.createBarkTexture(2400 + i * 53, barkKinds[i]));
    }

    for (let i = 0; i < 6; i++) {
      this.leafClusterMaps.push(this.createLeafClusterTexture(2700 + i * 71, i));
    }

    for (let i = 0; i < FACADE_VARIANT_STYLES.length; i++) {
      this.extraFacades.push(this.makeFacadeVariant(3100 + i * 41, FACADE_VARIANT_STYLES[i]));
    }

    this.shatteredGlassMap = this.createShatteredGlassTexture();
    this.metalBulletHoleMap = this.createMetalBulletHoleTexture();
  }

  private configureTexture(
    canvas: HTMLCanvasElement,
    repeatX = 1,
    repeatY = 1,
    srgb = true,
    clamp = false
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    const wrap = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    tex.repeat.set(repeatX, repeatY);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.anisotropy;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    this.trackedTextures.push(tex);
    return tex;
  }

  public setAnisotropy(level: number): void {
    const clamped = Math.max(1, Math.min(this.maxSupportedAniso, level));
    if (clamped === this.anisotropy) return;
    this.anisotropy = clamped;
    for (const tex of this.trackedTextures) {
      tex.anisotropy = clamped;
      tex.needsUpdate = true;
    }
  }

  private drawManhole(ctx: CanvasRenderingContext2D, bctx: CanvasRenderingContext2D | null, cx: number, cy: number, r: number): void {
    ctx.save();
    ctx.fillStyle = '#3b3e44';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2d33';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#535862';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    // Waffle grip lines
    ctx.strokeStyle = 'rgba(18,20,24,0.7)';
    ctx.lineWidth = 1;
    for (let k = -r * 0.6; k <= r * 0.6; k += 4) {
      ctx.beginPath();
      ctx.moveTo(cx + k, cy - r * 0.6);
      ctx.lineTo(cx + k, cy + r * 0.6);
      ctx.moveTo(cx - r * 0.6, cy + k);
      ctx.lineTo(cx + r * 0.6, cy + k);
      ctx.stroke();
    }
    ctx.restore();

    if (bctx) {
      bctx.save();
      bctx.strokeStyle = '#353535';
      bctx.lineWidth = 2.5;
      bctx.beginPath();
      bctx.arc(cx, cy, r, 0, Math.PI * 2);
      bctx.stroke();
      bctx.restore();
    }
  }

  private createRoadTextures(): RoadTextureSet {
    const size = 512;
    const rand = seededRandom(42);
    const [albedo, actx] = makeCanvas(size, size);
    const [rough, rctx] = makeCanvas(size, size);
    const [bump, bctx] = makeCanvas(size, size);

    actx.fillStyle = '#24272c';
    actx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    const aImg = actx.getImageData(0, 0, size, size);
    const rImg = rctx.getImageData(0, 0, size, size);
    const bImg = bctx.getImageData(0, 0, size, size);

    for (let i = 0; i < size * size; i++) {
      const grain = (rand() - 0.5) * 30;
      const fine = (rand() - 0.5) * 16;
      const x = i % size;
      const u = x / size;
      const laneCenters = [0.15, 0.36, 0.64, 0.85];
      let wear = 0;
      for (const lc of laneCenters) {
        wear += Math.exp(-Math.pow((u - lc - 0.038) / 0.03, 2));
        wear += Math.exp(-Math.pow((u - lc + 0.038) / 0.03, 2));
      }
      const base = 35 + grain + fine - wear * 7.5;
      const idx = i * 4;
      aImg.data[idx] = Math.max(12, Math.min(92, base));
      aImg.data[idx + 1] = Math.max(12, Math.min(94, base + 2));
      aImg.data[idx + 2] = Math.max(14, Math.min(100, base + 5));
      aImg.data[idx + 3] = 255;

      const rv = Math.max(130, Math.min(248, 214 - wear * 30 + grain));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 128 + grain * 2.5));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
    actx.putImageData(aImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);

    // Asphalt patch repairs & tar cracks
    actx.fillStyle = 'rgba(22,24,28,0.45)';
    actx.fillRect(62, 128, 84, 52);
    actx.fillRect(352, 340, 74, 48);

    actx.strokeStyle = 'rgba(12,13,16,0.65)';
    actx.lineWidth = 1.6;
    bctx.strokeStyle = 'rgba(40,40,40,0.6)';
    bctx.lineWidth = 2;
    for (let c = 0; c < 10; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      actx.beginPath();
      bctx.beginPath();
      actx.moveTo(cx, cy);
      bctx.moveTo(cx, cy);
      for (let s = 0; s < 10; s++) {
        cx += (rand() - 0.5) * 34;
        cy += rand() * 34;
        actx.lineTo(cx, cy);
        bctx.lineTo(cx, cy);
      }
      actx.stroke();
      bctx.stroke();
    }

    // Cast-iron manhole covers
    this.drawManhole(actx, bctx, size * 0.34, size * 0.28, 12);
    this.drawManhole(actx, bctx, size * 0.68, size * 0.74, 11);

    // Crisp lane markings (double yellow center, dashed white dividers, white shoulders)
    actx.fillStyle = '#e5b83b';
    actx.fillRect(size * 0.486, 0, 5, size);
    actx.fillRect(size * 0.504, 0, 5, size);

    actx.fillStyle = 'rgba(232,236,240,0.9)';
    actx.fillRect(size * 0.03, 0, 4, size);
    actx.fillRect(size * 0.962, 0, 4, size);

    for (let y = 16; y < size; y += 96) {
      actx.fillRect(size * 0.255, y, 4, 48);
      actx.fillRect(size * 0.74, y, 4, 48);
    }

    // Smooth low-frequency puddle mask (0..1)
    const puddleMask = new Float32Array(size * size);
    const blobs: { x: number; y: number; r: number; s: number }[] = [];
    for (let b = 0; b < 24; b++) {
      blobs.push({
        x: rand() * size,
        y: rand() * size,
        r: 36 + rand() * 78,
        s: 0.65 + rand() * 0.5,
      });
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 0;
        for (const bl of blobs) {
          let dx = Math.abs(x - bl.x);
          let dy = Math.abs(y - bl.y);
          if (dx > size * 0.5) dx = size - dx;
          if (dy > size * 0.5) dy = size - dy;
          const d2 = dx * dx + dy * dy;
          const r2 = bl.r * bl.r;
          if (d2 < r2) {
            const k = 1 - d2 / r2;
            v += k * k * bl.s;
          }
        }
        puddleMask[y * size + x] = Math.max(0, Math.min(1, v));
      }
    }

    const baseRoughnessData = rctx.getImageData(0, 0, size, size);
    const [puddleCanvas, pctx] = makeCanvas(size, size);
    pctx.putImageData(baseRoughnessData, 0, 0);

    return {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      bumpMap: this.configureTexture(bump, 1, 1, false),
      puddleCanvas,
      puddleRoughness: this.configureTexture(puddleCanvas, 1, 1, false),
      baseRoughnessData,
      puddleMask,
    };
  }

  /**
   * 4-lane Market St / Embarcadero boulevard asphalt with green SF bike lanes, double yellow median & manholes.
   */
  private createBoulevardTexture(): THREE.CanvasTexture {
    const size = 512;
    const rand = seededRandom(142);
    const [c, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#22252a';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const g = (rand() - 0.5) * 26;
      const idx = i * 4;
      img.data[idx] = Math.max(12, Math.min(90, 34 + g));
      img.data[idx + 1] = Math.max(12, Math.min(92, 36 + g));
      img.data[idx + 2] = Math.max(14, Math.min(98, 41 + g));
      img.data[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // Green SF protected bike lanes near curbs
    ctx.fillStyle = 'rgba(34, 139, 92, 0.72)';
    ctx.fillRect(size * 0.03, 0, size * 0.055, size);
    ctx.fillRect(size * 0.915, 0, size * 0.055, size);

    // Solid white bike lane borders
    ctx.fillStyle = 'rgba(240,244,248,0.9)';
    ctx.fillRect(size * 0.088, 0, 3.5, size);
    ctx.fillRect(size * 0.908, 0, 3.5, size);

    // Double yellow center boulevard divider
    ctx.fillStyle = '#eab308';
    ctx.fillRect(size * 0.484, 0, 5, size);
    ctx.fillRect(size * 0.506, 0, 5, size);

    // Dashed white 4-lane dividers
    ctx.fillStyle = 'rgba(235,240,245,0.88)';
    for (let y = 16; y < size; y += 84) {
      ctx.fillRect(size * 0.285, y, 4, 42);
      ctx.fillRect(size * 0.71, y, 4, 42);
    }

    // Manholes
    this.drawManhole(ctx, null, size * 0.21, size * 0.35, 10);
    this.drawManhole(ctx, null, size * 0.79, size * 0.68, 10);

    return this.configureTexture(c, 1, 1, true);
  }

  public updateRoadWetness(wetness: number): void {
    const size = 512;
    const pctx = this.road.puddleCanvas.getContext('2d')!;
    const out = pctx.createImageData(size, size);
    const base = this.road.baseRoughnessData.data;
    const mask = this.road.puddleMask;
    const w = Math.max(0, Math.min(1, wetness));

    for (let i = 0; i < size * size; i++) {
      const idx = i * 4;
      const dryR = base[idx];
      const dampR = dryR * (1 - w * 0.62);
      const puddle = Math.max(0, Math.min(1, (mask[i] + w * 0.72 - 0.78) * 3.8)) * w;
      const finalR = Math.round(dampR * (1 - puddle) + 14 * puddle);
      out.data[idx] = out.data[idx + 1] = out.data[idx + 2] = finalR;
      out.data[idx + 3] = 255;
    }
    pctx.putImageData(out, 0, 0);
    this.road.puddleRoughness.needsUpdate = true;
  }

  private createIntersectionTexture(): THREE.CanvasTexture {
    const size = 512;
    const rand = seededRandom(77);
    const [c, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#25282d';
    ctx.fillRect(0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const g = (rand() - 0.5) * 26;
      const idx = i * 4;
      img.data[idx] = 36 + g;
      img.data[idx + 1] = 38 + g;
      img.data[idx + 2] = 43 + g;
      img.data[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // Center utility manhole
    this.drawManhole(ctx, null, size * 0.5, size * 0.5, 13);

    // Zebra crosswalks on all 4 sides
    ctx.fillStyle = 'rgba(238,242,246,0.9)';
    const stripes = 8;
    const pad = 42;
    const span = size - pad * 2;
    const step = span / stripes;
    for (let i = 0; i < stripes; i++) {
      const p = pad + i * step + step * 0.2;
      const w = step * 0.56;
      ctx.fillRect(p, 14, w, 52);
      ctx.fillRect(p, size - 66, w, 52);
      ctx.fillRect(14, p, 52, w);
      ctx.fillRect(size - 66, p, 52, w);
    }
    // Stop bars
    ctx.fillStyle = 'rgba(244,246,248,0.92)';
    ctx.fillRect(size * 0.52, 4, size * 0.44, 6);
    ctx.fillRect(size * 0.04, size - 10, size * 0.44, 6);
    ctx.fillRect(4, size * 0.04, 6, size * 0.44);
    ctx.fillRect(size - 10, size * 0.52, 6, size * 0.44);

    return this.configureTexture(c, 1, 1, true);
  }

  private createSidewalkTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(19);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#aba9a2';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#929292';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#d8d8d8';
    rctx.fillRect(0, 0, size, size);

    const tile = 64;
    for (let ty = 0; ty < size; ty += tile) {
      for (let tx = 0; tx < size; tx += tile) {
        const shade = 162 + (rand() - 0.5) * 20;
        ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 6})`;
        ctx.fillRect(tx + 2, ty + 2, tile - 4, tile - 4);
        const rShade = Math.round(205 + (rand() - 0.5) * 32);
        rctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
        rctx.fillRect(tx + 2, ty + 2, tile - 4, tile - 4);
      }
    }
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (rand() - 0.5) * 18;
      const idx = i * 4;
      img.data[idx] += n;
      img.data[idx + 1] += n;
      img.data[idx + 2] += n;
    }
    ctx.putImageData(img, 0, 0);

    // Expansion joints
    ctx.strokeStyle = 'rgba(58,56,52,0.6)';
    ctx.lineWidth = 2;
    bctx.strokeStyle = '#2a2a2a';
    bctx.lineWidth = 3;
    for (let p = 0; p <= size; p += tile) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();

      bctx.beginPath();
      bctx.moveTo(p, 0);
      bctx.lineTo(p, size);
      bctx.moveTo(0, p);
      bctx.lineTo(size, p);
      bctx.stroke();
    }

    // Subtle hairline cracks across a few sidewalk slabs
    ctx.strokeStyle = 'rgba(55,54,50,0.45)';
    ctx.lineWidth = 1.1;
    bctx.strokeStyle = '#404040';
    bctx.lineWidth = 1.4;
    for (let k = 0; k < 5; k++) {
      let cx = rand() * size;
      let cy = rand() * size;
      ctx.beginPath();
      bctx.beginPath();
      ctx.moveTo(cx, cy);
      bctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rand() - 0.5) * 26;
        cy += (rand() - 0.5) * 26;
        ctx.lineTo(cx, cy);
        bctx.lineTo(cx, cy);
      }
      ctx.stroke();
      bctx.stroke();
    }

    return {
      map: this.configureTexture(c, 10, 10, true),
      bumpMap: this.configureTexture(b, 10, 10, false),
      roughnessMap: this.configureTexture(r, 10, 10, false),
    };
  }

  private createCurbTexture(primaryHex: string, wornHex: string): THREE.CanvasTexture {
    const rand = seededRandom(primaryHex.charCodeAt(1) * 31);
    const [c, ctx] = makeCanvas(256, 64);
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = rand() < 0.5 ? wornHex : 'rgba(130,130,126,0.45)';
      ctx.fillRect(rand() * 256, rand() * 64, 6 + rand() * 18, 4 + rand() * 14);
    }
    // Expansion seams
    ctx.fillStyle = 'rgba(30,30,30,0.55)';
    for (let x = 0; x < 256; x += 64) {
      ctx.fillRect(x, 0, 2, 64);
    }
    return this.configureTexture(c, 4, 1, true);
  }

  private createConcreteTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(88);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#929594';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#888888';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, size, size);

    const img = ctx.getImageData(0, 0, size, size);
    const bImg = bctx.getImageData(0, 0, size, size);
    const rImg = rctx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (rand() - 0.5) * 28;
      const idx = i * 4;
      img.data[idx] += n;
      img.data[idx + 1] += n;
      img.data[idx + 2] += n - 3;
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = Math.max(0, Math.min(255, 132 + n * 2));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(150, Math.min(250, 212 + n));
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Precast architectural panel seams & form-tie dimples
    ctx.strokeStyle = 'rgba(48,50,52,0.42)';
    ctx.lineWidth = 2;
    bctx.strokeStyle = '#383838';
    bctx.lineWidth = 3;
    for (let y = 0; y < size; y += 128) {
      ctx.strokeRect(2, y + 2, size - 4, 124);
      bctx.strokeRect(2, y + 2, size - 4, 124);
      for (const tx of [36, 128, 220]) {
        ctx.fillStyle = 'rgba(40,42,44,0.45)';
        ctx.beginPath();
        ctx.arc(tx, y + 64, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return {
      map: this.configureTexture(c, 4, 4, true),
      bumpMap: this.configureTexture(b, 4, 4, false),
      roughnessMap: this.configureTexture(r, 4, 4, false),
    };
  }

  private createBrickPlazaTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(415);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#5a4e46';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#303030';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#d6d6d6';
    rctx.fillRect(0, 0, size, size);

    const bw = 32;
    const bh = 16;
    const tones = ['#a35642', '#944a38', '#b56750', '#8c493b', '#9e5c47'];
    for (let row = 0; row < size / bh; row++) {
      const off = (row % 2) * (bw * 0.5);
      for (let col = -1; col <= size / bw; col++) {
        const x = col * bw + off;
        const y = row * bh;
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
        ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
        const bv = Math.round(170 + (rand() - 0.5) * 40);
        bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
        const rv = Math.round(185 + (rand() - 0.5) * 45);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }

    return {
      map: this.configureTexture(c, 8, 8, true),
      bumpMap: this.configureTexture(b, 8, 8, false),
      roughnessMap: this.configureTexture(r, 8, 8, false),
    };
  }

  /**
   * Weathered brick/concrete back-alley wall with colorful San Francisco street graffiti tags & grime.
   */
  private createAlleyWallTextures(): PbrSurfaceSet {
    const size = 512;
    const rand = seededRandom(619);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#4e4641';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#404040';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#dadada';
    rctx.fillRect(0, 0, size, size);

    // Brick courses
    const bw = 32;
    const bh = 16;
    for (let row = 0; row < size / bh; row++) {
      const off = (row % 2) * 16;
      for (let col = -1; col <= size / bw; col++) {
        const shade = 86 + (rand() - 0.5) * 26;
        ctx.fillStyle = `rgb(${shade + 14},${shade},${shade - 6})`;
        ctx.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
        bctx.fillStyle = '#b4b4b4';
        bctx.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
      }
    }

    // Bottom grime gradient
    const grime = ctx.createLinearGradient(0, size * 0.65, 0, size);
    grime.addColorStop(0, 'rgba(18,18,20,0)');
    grime.addColorStop(1, 'rgba(18,18,20,0.62)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, size * 0.65, size, size * 0.35);

    // Vibrant street art / graffiti tags on the lower half
    const graffitiColors = ['#f43f5e', '#38bdf8', '#facc15', '#a855f7', '#22c55e', '#fb923c'];
    const tags = ['SF BAY', 'SOLIS', '415', 'VIBE', 'MISSION'];
    for (let i = 0; i < 6; i++) {
      const gx = 40 + rand() * (size - 160);
      const gy = size * 0.54 + rand() * (size * 0.34);
      const col = graffitiColors[i % graffitiColors.length];
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate((rand() - 0.5) * 0.25);
      // Spray halo
      const halo = ctx.createRadialGradient(30, 0, 4, 30, 0, 56);
      halo.addColorStop(0, col);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = halo;
      ctx.fillRect(-30, -40, 120, 80);
      ctx.globalAlpha = 0.9;
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(tags[i % tags.length], 0, 0);
      ctx.fillStyle = col;
      ctx.fillText(tags[i % tags.length], 0, 0);
      ctx.restore();
    }

    return {
      map: this.configureTexture(c, 2, 1, true),
      bumpMap: this.configureTexture(b, 2, 1, false),
      roughnessMap: this.configureTexture(r, 2, 1, false),
    };
  }

  private createGrassTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(555);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const img = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const patch = Math.sin(x * 0.05) * Math.cos(y * 0.05) * 0.5 + 0.5;
        const blade = (rand() - 0.5) * 32;
        const idx = (y * size + x) * 4;
        // Lush California hillside green blended with warm golden dry grass
        img.data[idx] = Math.max(20, Math.min(220, 74 + patch * 44 + blade));
        img.data[idx + 1] = Math.max(30, Math.min(230, 108 + patch * 24 + blade));
        img.data[idx + 2] = Math.max(15, Math.min(180, 48 + patch * 10 + blade * 0.6));
        img.data[idx + 3] = 255;

        const bv = Math.max(0, Math.min(255, 128 + blade * 3));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = Math.max(195, Math.min(255, 232 + blade * 0.5));
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return {
      map: this.configureTexture(c, 22, 22, true),
      bumpMap: this.configureTexture(b, 22, 22, false),
      roughnessMap: this.configureTexture(r, 22, 22, false),
    };
  }

  private createCliffTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(777);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const img = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const strata = Math.sin(y * 0.19 + Math.sin(x * 0.06) * 2.2) * 24;
        const crag = (rand() - 0.5) * 26;
        const idx = (y * size + x) * 4;
        // Marin Headlands warm reddish-brown / slate chert rock
        img.data[idx] = Math.max(30, Math.min(210, 108 + strata * 0.9 + crag));
        img.data[idx + 1] = Math.max(28, Math.min(200, 92 + strata * 0.75 + crag));
        img.data[idx + 2] = Math.max(25, Math.min(190, 78 + strata * 0.65 + crag));
        img.data[idx + 3] = 255;

        const bv = Math.max(0, Math.min(255, 128 + strata * 3.2 + crag * 2));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = Math.max(175, Math.min(250, 222 + crag));
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return {
      map: this.configureTexture(c, 12, 6, true),
      bumpMap: this.configureTexture(b, 12, 6, false),
      roughnessMap: this.configureTexture(r, 12, 6, false),
    };
  }

  /**
   * Riveted International Orange steel plates for the Golden Gate Suspension Bridge.
   */
  private createBridgeSteelTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(1937);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#c0362c';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#888888';
    rctx.fillRect(0, 0, size, size);

    // Subtle paint weathering
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(140,30,22,0.18)' : 'rgba(225,95,70,0.14)';
      ctx.fillRect(rand() * size, rand() * size, 12 + rand() * 38, 12 + rand() * 38);
    }

    // Steel plate seams & rivets
    ctx.strokeStyle = 'rgba(72,16,12,0.5)';
    ctx.lineWidth = 2;
    bctx.strokeStyle = '#303030';
    bctx.lineWidth = 2;
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 128) {
        ctx.strokeRect(x + 1, y + 1, 126, 62);
        bctx.strokeRect(x + 1, y + 1, 126, 62);
        for (let rx = x + 10; rx < x + 122; rx += 16) {
          ctx.fillStyle = 'rgba(235,115,92,0.55)';
          ctx.fillRect(rx, y + 6, 3, 3);
          ctx.fillRect(rx, y + 55, 3, 3);
          bctx.fillStyle = '#e0e0e0';
          bctx.fillRect(rx, y + 6, 3, 3);
          bctx.fillRect(rx, y + 55, 3, 3);
        }
      }
    }

    return {
      map: this.configureTexture(c, 2, 4, true),
      bumpMap: this.configureTexture(b, 2, 4, false),
      roughnessMap: this.configureTexture(r, 2, 4, false),
    };
  }

  private createSandTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const size = 256;
    const rand = seededRandom(512);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const ripple = Math.sin(x * 0.22 + Math.sin(y * 0.08) * 1.8) * 8;
        const grain = (rand() - 0.5) * 16;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.min(255, 224 + ripple * 0.6 + grain);
        img.data[idx + 1] = Math.min(255, 198 + ripple * 0.5 + grain);
        img.data[idx + 2] = Math.min(255, 152 + ripple * 0.4 + grain * 0.8);
        img.data[idx + 3] = 255;

        const bv = Math.max(0, Math.min(255, 128 + ripple * 5 + grain * 2));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    return {
      map: this.configureTexture(c, 18, 48, true),
      bump: this.configureTexture(b, 18, 48, false),
    };
  }

  private createBoardwalkTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(303);
    const [c, ctx] = makeCanvas(size, size);
    const planks = 12;
    const ph = size / planks;
    for (let i = 0; i < planks; i++) {
      const tone = 132 + (rand() - 0.5) * 28;
      ctx.fillStyle = `rgb(${tone},${tone * 0.78},${tone * 0.56})`;
      ctx.fillRect(0, i * ph, size, ph - 1.5);
      ctx.fillStyle = '#3b2b1d';
      ctx.fillRect(0, (i + 1) * ph - 1.5, size, 1.5);
    }
    return this.configureTexture(c, 3, 42, true);
  }

  private createContainerTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(999);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    for (let x = 0; x < size; x++) {
      const rib = Math.sin((x / size) * Math.PI * 32);
      const shade = Math.round(215 + rib * 30);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, 0, 1, size);

      const bv = Math.round(128 + rib * 110);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, 0, 1, size);

      const rv = Math.round(135 - rib * 25);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, 0, 1, size);
    }
    // Subtle steel rust streaks & shipping stencil band
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(95,62,38,${0.08 + rand() * 0.14})`;
      ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 10, 20 + rand() * 60);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(16, 22, 64, 14);
    ctx.fillRect(16, 42, 42, 8);

    return {
      map: this.configureTexture(c, 2, 1, true),
      bumpMap: this.configureTexture(b, 2, 1, false),
      roughnessMap: this.configureTexture(r, 2, 1, false),
    };
  }

  private createFacade(
    seed: number,
    style:
      | 'glass-blue'
      | 'glass-teal'
      | 'glass-gold'
      | 'concrete-modern'
      | 'limestone-hotel'
      | 'dark-curtain'
  ): FacadeTextureSet {
    const w = 512;
    const h = 512;
    const rand = seededRandom(seed);
    const [albedo, actx] = makeCanvas(w, h);
    const [rough, rctx] = makeCanvas(w, h);
    const [emis, ectx] = makeCanvas(w, h);
    const [bump, bctx] = makeCanvas(w, h);

    const palettes = {
      'glass-blue': { frame: '#2c3a4b', glass: ['#355c7d', '#24415c', '#456f94'], cols: 8, rows: 16, frameRough: 0.42 },
      'glass-teal': { frame: '#21353b', glass: ['#28636e', '#1c4c57', '#387e8a'], cols: 10, rows: 16, frameRough: 0.35 },
      'glass-gold': { frame: '#3d342b', glass: ['#786342', '#5b4b32', '#947a52'], cols: 8, rows: 14, frameRough: 0.38 },
      'concrete-modern': { frame: '#b9b5ac', glass: ['#2b3946', '#1e2a34', '#384a59'], cols: 6, rows: 12, frameRough: 0.85 },
      'limestone-hotel': { frame: '#d8cbb8', glass: ['#2f4352', '#223340', '#3d5668'], cols: 6, rows: 14, frameRough: 0.88 },
      'dark-curtain': { frame: '#171c24', glass: ['#1f2937', '#131a24', '#2a374a'], cols: 12, rows: 18, frameRough: 0.28 },
    }[style];

    actx.fillStyle = palettes.frame;
    actx.fillRect(0, 0, w, h);
    const fr = Math.round(palettes.frameRough * 255);
    rctx.fillStyle = `rgb(${fr},${fr},${fr})`;
    rctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#dcdcdc';
    bctx.fillRect(0, 0, w, h);

    const cw = w / palettes.cols;
    const ch = h / palettes.rows;
    const padX = style.startsWith('glass') || style === 'dark-curtain' ? 4 : 9;
    const padY = style.startsWith('glass') || style === 'dark-curtain' ? 5 : 8;

    for (let r = 0; r < palettes.rows; r++) {
      actx.fillStyle = 'rgba(0,0,0,0.22)';
      actx.fillRect(0, r * ch, w, padY * 0.75);
      const floorLitBias = rand() < 0.28 ? 0.58 : 0.24;

      for (let c = 0; c < palettes.cols; c++) {
        const x = c * cw + padX;
        const y = r * ch + padY;
        const ww = cw - padX * 2;
        const wh = ch - padY * 2;

        const gColor = palettes.glass[Math.floor(rand() * palettes.glass.length)];
        const grad = actx.createLinearGradient(x, y, x, y + wh);
        grad.addColorStop(0, gColor);
        grad.addColorStop(1, '#141e28');
        actx.fillStyle = grad;
        actx.fillRect(x, y, ww, wh);

        // Interior office ceiling / blinds suggestion
        if (rand() < 0.42) {
          actx.fillStyle = 'rgba(255,255,255,0.11)';
          actx.fillRect(x, y, ww, wh * (0.25 + rand() * 0.4));
        }

        const gr = Math.round((0.06 + rand() * 0.08) * 255);
        rctx.fillStyle = `rgb(${gr},${gr},${gr})`;
        rctx.fillRect(x, y, ww, wh);

        bctx.fillStyle = '#404040';
        bctx.fillRect(x, y, ww, wh);

        if (rand() < floorLitBias) {
          const warm = rand() < 0.72;
          const intensity = 0.55 + rand() * 0.45;
          ectx.fillStyle = warm
            ? `rgba(${Math.round(255 * intensity)}, ${Math.round(206 * intensity)}, ${Math.round(132 * intensity)}, 1)`
            : `rgba(${Math.round(168 * intensity)}, ${Math.round(218 * intensity)}, ${Math.round(255 * intensity)}, 1)`;
          ectx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
        }
      }
    }

    return {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      emissiveMap: this.configureTexture(emis, 1, 1, true),
      bumpMap: this.configureTexture(bump, 1, 1, false),
    };
  }

  /**
   * Weathered red-brick Chinatown / North Beach apartment & shop facade.
   */
  private createBrickFacade(seed: number, brickA: string, brickB: string, sillColor: string): FacadeTextureSet {
    const w = 512;
    const h = 512;
    const rand = seededRandom(seed);
    const [albedo, actx] = makeCanvas(w, h);
    const [rough, rctx] = makeCanvas(w, h);
    const [emis, ectx] = makeCanvas(w, h);
    const [bump, bctx] = makeCanvas(w, h);

    actx.fillStyle = '#5a4339';
    actx.fillRect(0, 0, w, h);
    rctx.fillStyle = '#e0e0e0';
    rctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#505050';
    bctx.fillRect(0, 0, w, h);

    // Brick courses
    const bw = 24;
    const bh = 12;
    for (let row = 0; row < h / bh; row++) {
      const off = (row % 2) * 12;
      for (let col = -1; col <= w / bw; col++) {
        actx.fillStyle = rand() < 0.55 ? brickA : brickB;
        actx.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
        bctx.fillStyle = '#c8c8c8';
        bctx.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
      }
    }

    // Arched/framed sash windows
    const cols = 5;
    const rows = 6;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      // Stone cornice band between floors
      actx.fillStyle = sillColor;
      actx.fillRect(0, r * ch, w, 6);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 18;
        const y = r * ch + 18;
        const ww = cw - 36;
        const wh = ch - 30;

        // Stone lintel & sill
        actx.fillStyle = sillColor;
        actx.fillRect(x - 4, y - 6, ww + 8, 7);
        actx.fillRect(x - 4, y + wh, ww + 8, 6);

        // Dark recessed window glass
        actx.fillStyle = '#1b2633';
        actx.fillRect(x, y, ww, wh);
        // Window muntin cross
        actx.fillStyle = '#d8d0c5';
        actx.fillRect(x + ww * 0.5 - 1.5, y, 3, wh);
        actx.fillRect(x, y + wh * 0.5 - 1.5, ww, 3);

        rctx.fillStyle = '#242424';
        rctx.fillRect(x, y, ww, wh);
        bctx.fillStyle = '#282828';
        bctx.fillRect(x, y, ww, wh);

        if (rand() < 0.42) {
          const i = 0.65 + rand() * 0.35;
          ectx.fillStyle = `rgba(${Math.round(255 * i)}, ${Math.round(192 * i)}, ${Math.round(115 * i)}, 1)`;
          ectx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
        }
      }
    }

    return {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      emissiveMap: this.configureTexture(emis, 1, 1, true),
      bumpMap: this.configureTexture(bump, 1, 1, false),
    };
  }

  /**
   * Warm North Beach stucco facade with shuttered windows.
   */
  private createStuccoFacade(seed: number, wallColor: string, trimColor: string): FacadeTextureSet {
    const w = 512;
    const h = 512;
    const rand = seededRandom(seed);
    const [albedo, actx] = makeCanvas(w, h);
    const [rough, rctx] = makeCanvas(w, h);
    const [emis, ectx] = makeCanvas(w, h);
    const [bump, bctx] = makeCanvas(w, h);

    actx.fillStyle = wallColor;
    actx.fillRect(0, 0, w, h);
    rctx.fillStyle = '#e6e6e6';
    rctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#909090';
    bctx.fillRect(0, 0, w, h);

    // Stucco plaster mottling
    for (let i = 0; i < 180; i++) {
      actx.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(60,40,25,0.07)';
      actx.fillRect(rand() * w, rand() * h, 14 + rand() * 44, 14 + rand() * 44);
    }

    const cols = 4;
    const rows = 5;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      actx.fillStyle = trimColor;
      actx.fillRect(0, r * ch, w, 5);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 24;
        const y = r * ch + 20;
        const ww = cw - 48;
        const wh = ch - 34;

        // Shutters
        actx.fillStyle = '#335c4e';
        actx.fillRect(x - 10, y, 9, wh);
        actx.fillRect(x + ww + 1, y, 9, wh);

        actx.fillStyle = '#20303e';
        actx.fillRect(x, y, ww, wh);
        actx.strokeStyle = '#f5efe6';
        actx.lineWidth = 3;
        actx.strokeRect(x, y, ww, wh);

        rctx.fillStyle = '#222222';
        rctx.fillRect(x, y, ww, wh);
        bctx.fillStyle = '#353535';
        bctx.fillRect(x, y, ww, wh);

        if (rand() < 0.45) {
          ectx.fillStyle = 'rgba(255, 210, 138, 0.92)';
          ectx.fillRect(x + 3, y + 3, ww - 6, wh - 6);
        }
      }
    }

    return {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      emissiveMap: this.configureTexture(emis, 1, 1, true),
      bumpMap: this.configureTexture(bump, 1, 1, false),
    };
  }

  /**
   * Iconic San Francisco Victorian "Painted Ladies" horizontal wood clapboard siding + trim + tall bay windows.
   */
  private createVictorianFacade(seed: number, sidingHex: string, trimHex: string, accentHex: string): FacadeTextureSet {
    const w = 512;
    const h = 512;
    const rand = seededRandom(seed);
    const [albedo, actx] = makeCanvas(w, h);
    const [rough, rctx] = makeCanvas(w, h);
    const [emis, ectx] = makeCanvas(w, h);
    const [bump, bctx] = makeCanvas(w, h);

    actx.fillStyle = sidingHex;
    actx.fillRect(0, 0, w, h);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#a0a0a0';
    bctx.fillRect(0, 0, w, h);

    // Horizontal wood clapboard siding lines
    for (let y = 0; y < h; y += 10) {
      actx.fillStyle = 'rgba(0,0,0,0.12)';
      actx.fillRect(0, y, w, 2);
      bctx.fillStyle = '#484848';
      bctx.fillRect(0, y, w, 2);
    }

    // Ornate white Victorian trim bands
    const rows = 3;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      actx.fillStyle = trimHex;
      actx.fillRect(0, r * ch, w, 12);
      actx.fillStyle = accentHex;
      actx.fillRect(0, r * ch + 12, w, 5);

      const cols = 3;
      const cw = w / cols;
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 28;
        const y = r * ch + 30;
        const ww = cw - 56;
        const wh = ch - 46;

        // Ornate pediment frame
        actx.fillStyle = trimHex;
        actx.fillRect(x - 8, y - 10, ww + 16, wh + 18);
        actx.fillStyle = accentHex;
        actx.fillRect(x - 4, y - 6, ww + 8, 6);

        // Tall Victorian window glass
        actx.fillStyle = '#1c2b3a';
        actx.fillRect(x, y, ww, wh);
        actx.fillStyle = trimHex;
        actx.fillRect(x, y + wh * 0.48, ww, 4);

        rctx.fillStyle = '#1d1d1d';
        rctx.fillRect(x, y, ww, wh);
        bctx.fillStyle = '#303030';
        bctx.fillRect(x, y, ww, wh);

        if (rand() < 0.52) {
          ectx.fillStyle = 'rgba(255, 214, 145, 0.95)';
          ectx.fillRect(x + 3, y + 3, ww - 6, wh - 6);
        }
      }
    }

    return {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      emissiveMap: this.configureTexture(emis, 1, 1, true),
      bumpMap: this.configureTexture(bump, 1, 1, false),
    };
  }

  /**
   * Procedural glowing ground-floor storefront texture (warm lit interior + neon sign + display glass).
   */
  public makeStorefrontTexture(
    title: string,
    subtitle: string,
    accentHex: string,
    bgHex = '#1e1b18'
  ): StorefrontTextureSet {
    const cacheKey = `${title}|${subtitle}|${accentHex}|${bgHex}`;
    const cached = this.storefrontCache.get(cacheKey);
    if (cached) return cached;
    const w = 512;
    const h = 256;
    const [c, ctx] = makeCanvas(w, h);
    const [e, ectx] = makeCanvas(w, h);

    // Outer architectural framing
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);

    // Illuminated sign fascia across top
    ctx.fillStyle = '#111318';
    ctx.fillRect(14, 14, w - 28, 64);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, 64);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w * 0.5, 42);
    ctx.fillStyle = accentHex;
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, w * 0.5, 66);

    // Emissive sign glow
    ectx.strokeStyle = accentHex;
    ectx.lineWidth = 5;
    ectx.strokeRect(14, 14, w - 28, 64);
    ectx.fillStyle = accentHex;
    ectx.font = '900 34px system-ui, -apple-system, sans-serif';
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';
    ectx.fillText(title, w * 0.5, 42);

    // Warm glowing shop window interiors (left & right display bays + center glass door)
    const bays = [
      [18, 92, 178, 144],
      [208, 98, 96, 148],
      [316, 92, 178, 144],
    ];
    bays.forEach(([bx, by, bw, bh], idx) => {
      const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, '#ffe3b3');
      grad.addColorStop(0.55, '#c88c4b');
      grad.addColorStop(1, '#3d2818');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle interior shelves / pendant lamps silhouette
      ctx.fillStyle = 'rgba(35,22,14,0.45)';
      if (idx !== 1) {
        ctx.fillRect(bx + 12, by + bh * 0.62, bw - 24, 8);
        ctx.fillRect(bx + 18, by + bh * 0.36, bw - 36, 5);
      } else {
        // Glass door handle
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(bx + bw - 16, by + bh * 0.48, 4, 24);
      }

      // Emissive warm window glow
      const eGrad = ectx.createLinearGradient(bx, by, bx, by + bh);
      eGrad.addColorStop(0, '#ffd48a');
      eGrad.addColorStop(0.7, '#995c24');
      eGrad.addColorStop(1, '#261508');
      ectx.fillStyle = eGrad;
      ectx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    });

    const res: StorefrontTextureSet = {
      map: this.configureTexture(c, 1, 1, true),
      emissiveMap: this.configureTexture(e, 1, 1, true),
    };
    this.storefrontCache.set(cacheKey, res);
    return res;
  }

  public makeShopWindowTexture(
    title: string,
    subtitle: string,
    accentHex: string,
    bgHex = '#1e1b18'
  ): StorefrontTextureSet {
    return this.makeStorefrontTexture(title, subtitle, accentHex, bgHex);
  }

  public makeAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
    const cacheKey = `${colorA}|${colorB}`;
    const cached = this.awningCache.get(cacheKey);
    if (cached) return cached;
    const [c, ctx] = makeCanvas(256, 128);
    const stripes = 8;
    const sw = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw, 128);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 114, 256, 14);
    const tex = this.configureTexture(c, 1, 1, true);
    this.awningCache.set(cacheKey, tex);
    return tex;
  }

  /**
   * Vibrant Mission District street-art mural painted over weathered brick.
   */
  private createMissionMuralTexture(seed: number, palette: string[], banner: string): THREE.CanvasTexture {
    const w = 512;
    const h = 256;
    const rand = seededRandom(seed);
    const [c, ctx] = makeCanvas(w, h);

    // Base mural backdrop gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, palette[0]);
    bg.addColorStop(0.5, palette[1]);
    bg.addColorStop(1, palette[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Bold sunburst rays & geometric waves
    ctx.save();
    ctx.translate(w * 0.5, h * 0.65);
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 === 0 ? palette[3] : 'rgba(15,23,42,0.28)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const a0 = (i / 14) * Math.PI * 2;
      const a1 = ((i + 0.5) / 14) * Math.PI * 2;
      ctx.lineTo(Math.cos(a0) * 340, Math.sin(a0) * 340);
      ctx.lineTo(Math.cos(a1) * 340, Math.sin(a1) * 340);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Stylized silhouette skyline & waves along bottom
    ctx.fillStyle = '#0f172a';
    for (let x = 0; x < w; x += 28) {
      const bh = 32 + rand() * 58;
      ctx.fillRect(x, h - bh, 24, bh);
    }

    // Bold street-art title
    ctx.font = '900 46px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(banner, w * 0.5, h * 0.42);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(banner, w * 0.5, h * 0.42);

    // Subtle brick mortar lines showing through paint
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    return this.configureTexture(c, 1, 1, true);
  }

  /**
   * Alpha-tested diamond chain-link fence texture for Mission / SoMa industrial yards.
   */
  private createChainLinkTexture(): THREE.CanvasTexture {
    const size = 128;
    const [c, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(186, 194, 204, 0.92)';
    ctx.lineWidth = 3;
    const step = 16;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i, size);
      ctx.lineTo(i + size, 0);
      ctx.stroke();
    }
    // Top & bottom steel rail bars
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, size, 6);
    ctx.fillRect(0, size - 6, size, 6);
    return this.configureTexture(c, 4, 1, true);
  }

  private createHelipadTexture(): THREE.CanvasTexture {
    const size = 256;
    const [c, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#333840';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.39, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(size * 0.34, size * 0.27, 22, size * 0.46);
    ctx.fillRect(size * 0.57, size * 0.27, 22, size * 0.46);
    ctx.fillRect(size * 0.34, size * 0.46, size * 0.31, 20);
    return this.configureTexture(c, 1, 1, true);
  }

  /**
   * Mathematically seamless periodic tangent-space ocean normal map built from
   * integer-harmonic multi-directional wave sums so tiling produces zero seams.
   */
  private createWaterNormal(): THREE.CanvasTexture {
    const size = 256;
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    // [kx, ky, amplitude, phase] — all kx, ky are integers for exact 2*PI periodicity
    const waves: [number, number, number, number][] = [
      [2, 1, 0.24, 0.3],
      [-1, 3, 0.21, 1.7],
      [3, -2, 0.16, 2.9],
      [4, 3, 0.12, 0.8],
      [-5, 2, 0.1, 4.1],
      [2, -6, 0.085, 5.2],
      [7, 4, 0.06, 1.1],
      [-6, -7, 0.05, 3.6],
      [9, -5, 0.036, 2.2],
      [-8, 9, 0.03, 4.9],
      [13, 6, 0.02, 0.5],
      [-11, -12, 0.016, 3.3],
    ];
    const twoPi = Math.PI * 2;
    const slopeScale = 0.24;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        let dhdu = 0;
        let dhdv = 0;
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w];
          const kx = wave[0];
          const ky = wave[1];
          const amp = wave[2];
          const phase = wave[3];
          const angle = kx * u + ky * v + phase;
          const dc = Math.cos(angle) * amp;
          dhdu += dc * kx;
          dhdv += dc * ky;
        }
        const nx = -dhdu * slopeScale;
        const ny = -dhdv * slopeScale;
        const nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        const idx = (y * size + x) * 4;
        img.data[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
        img.data[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
        img.data[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return this.configureTexture(c, 1, 1, false);
  }

  private createRadialGlow(): THREE.CanvasTexture {
    const size = 128;
    const [c, ctx] = makeCanvas(size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSmokePuff(): THREE.CanvasTexture {
    const size = 128;
    const [c, ctx] = makeCanvas(size, size);
    const rand = seededRandom(909);
    for (let i = 0; i < 8; i++) {
      const cx = size / 2 + (rand() - 0.5) * 28;
      const cy = size / 2 + (rand() - 0.5) * 28;
      const r = 28 + rand() * 24;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.45)');
      g.addColorStop(0.6, 'rgba(220,220,220,0.2)');
      g.addColorStop(1, 'rgba(180,180,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBulletHole(): THREE.CanvasTexture {
    const size = 64;
    const [c, ctx] = makeCanvas(size, size);
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 26);
    g.addColorStop(0, 'rgba(8,8,10,0.96)');
    g.addColorStop(0.32, 'rgba(26,26,30,0.85)');
    g.addColorStop(0.58, 'rgba(80,80,82,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createScorchMark(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(666);
    const [c, ctx] = makeCanvas(size, size);
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    g.addColorStop(0, 'rgba(10,10,12,0.92)');
    g.addColorStop(0.45, 'rgba(24,22,20,0.68)');
    g.addColorStop(0.75, 'rgba(40,36,32,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(12,12,12,0.42)';
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + rand() * 0.2;
      const r = 68 + rand() * 54;
      ctx.lineWidth = 2 + rand() * 5;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public makeHighwaySignTexture(topText: string, bottomText: string, arrow = '↓'): THREE.CanvasTexture {
    const cacheKey = `${topText}|${bottomText}|${arrow}`;
    const cached = this.highwaySignCache.get(cacheKey);
    if (cached) return cached;
    const [c, ctx] = makeCanvas(512, 192);
    ctx.fillStyle = '#0b5d3b';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(topText, 256, 76);
    ctx.font = '600 34px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`${bottomText}  ${arrow}`, 256, 134);
    const tex = this.configureTexture(c, 1, 1, true);
    this.highwaySignCache.set(cacheKey, tex);
    return tex;
  }

  public makeRunwayTexture(labelLeft: string, labelRight: string, military = false): THREE.CanvasTexture {
    const w = 1024;
    const h = 256;
    const rand = seededRandom(military ? 808 : 707);
    const [c, ctx] = makeCanvas(w, h);
    ctx.fillStyle = military ? '#3f4240' : '#24272c';
    ctx.fillRect(0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const base = military ? 64 : 36;
    for (let i = 0; i < w * h; i++) {
      const g = (rand() - 0.5) * 18;
      const idx = i * 4;
      img.data[idx] = Math.max(12, Math.min(115, base + g));
      img.data[idx + 1] = Math.max(12, Math.min(115, base + g + (military ? 2 : 0)));
      img.data[idx + 2] = Math.max(14, Math.min(118, base + g + (military ? 0 : 4)));
      img.data[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    if (military) {
      ctx.strokeStyle = 'rgba(20,22,20,0.35)';
      ctx.lineWidth = 2;
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    for (const tx of [w * 0.2, w * 0.8]) {
      const g = ctx.createRadialGradient(tx, h * 0.5, 10, tx, h * 0.5, 95);
      g.addColorStop(0, 'rgba(8,8,10,0.52)');
      g.addColorStop(1, 'rgba(8,8,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(tx - 110, h * 0.22, 220, h * 0.56);
    }

    ctx.fillStyle = military ? 'rgba(235,232,218,0.88)' : 'rgba(244,246,248,0.92)';
    ctx.fillRect(10, 12, w - 20, 6);
    ctx.fillRect(10, h - 18, w - 20, 6);

    for (let x = 135; x < w - 165; x += 58) {
      ctx.fillRect(x, h * 0.5 - 4, 34, 8);
    }

    for (const side of [0, 1]) {
      const bx = side === 0 ? 18 : w - 58;
      for (let i = 0; i < 6; i++) {
        const py = 28 + i * 33;
        ctx.fillRect(bx, py, 40, 16);
      }
      const ax = side === 0 ? 178 : w - 228;
      ctx.fillRect(ax, 58, 50, 26);
      ctx.fillRect(ax, h - 84, 50, 26);
      for (const off of [255, 315]) {
        const zx = side === 0 ? off : w - off - 28;
        ctx.fillRect(zx, 66, 28, 12);
        ctx.fillRect(zx, h - 78, 28, 12);
      }
    }

    ctx.font = '900 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(102, h * 0.5);
    ctx.rotate(Math.PI * 0.5);
    ctx.scale(0.85, 0.42);
    ctx.fillText(labelLeft, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(w - 102, h * 0.5);
    ctx.rotate(-Math.PI * 0.5);
    ctx.scale(0.85, 0.42);
    ctx.fillText(labelRight, 0, 0);
    ctx.restore();

    return this.configureTexture(c, 1, 1, true);
  }

  public makeBannerTexture(text: string, bg = '#0f172a', fg = '#f8fafc', accent = '#38bdf8'): THREE.CanvasTexture {
    const cacheKey = `${text}|${bg}|${fg}|${accent}`;
    const cached = this.bannerCache.get(cacheKey);
    if (cached) return cached;
    const [c, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 10);
    ctx.fillRect(0, 118, 512, 10);
    ctx.fillStyle = fg;
    ctx.font =
      text.length > 16
        ? '900 32px system-ui, -apple-system, sans-serif'
        : '900 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);
    const tex = this.configureTexture(c, 1, 1, true);
    this.bannerCache.set(cacheKey, tex);
    return tex;
  }

  // =========================================================================
  // Phase 4.5 Procedural PBR Surfaces, Wood, Bark, Foliage, Facades & Decals
  // =========================================================================

  private createPatchedAsphaltTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4501);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const mottle = Math.sin(u * 2 + v) * Math.cos(v * 3 - u) * 7;
        const grain = (rand() - 0.5) * 28;
        const speck = rand() < 0.04 ? 26 : 0;
        const base = 42 + mottle + grain + speck;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(base);
        aImg.data[idx + 1] = clampByte(base + 1);
        aImg.data[idx + 2] = clampByte(base + 3);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(128 + grain * 2.4 + speck);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(212 - mottle * 1.4 + grain * 0.7);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Lighter & darker repaved asphalt repair patches
    for (let p = 0; p < 6; p++) {
      const px = rand() * size;
      const py = rand() * size;
      const pw = 28 + rand() * 68;
      const ph = 20 + rand() * 52;
      const lighter = p % 2 === 0;
      const fill = lighter ? 'rgba(84,88,94,0.34)' : 'rgba(20,22,26,0.44)';
      const rFill = lighter ? 'rgba(232,232,232,0.5)' : 'rgba(176,176,176,0.5)';
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.fillStyle = fill;
          ctx.fillRect(px + ox, py + oy, pw, ph);
          ctx.strokeStyle = 'rgba(10,11,13,0.72)';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + ox, py + oy, pw, ph);
          rctx.fillStyle = rFill;
          rctx.fillRect(px + ox, py + oy, pw, ph);
          bctx.strokeStyle = 'rgba(42,42,42,0.65)';
          bctx.lineWidth = 2.2;
          bctx.strokeRect(px + ox, py + oy, pw, ph);
        }
      }
    }

    // Tar-sealed cracks (wrapped across edges)
    ctx.strokeStyle = 'rgba(10,11,14,0.82)';
    ctx.lineWidth = 1.6;
    bctx.strokeStyle = 'rgba(30,30,30,0.78)';
    bctx.lineWidth = 2;
    rctx.strokeStyle = 'rgba(92,92,92,0.7)'; // glossy tar sealer
    rctx.lineWidth = 2.2;
    for (let k = 0; k < 12; k++) {
      let cx = rand() * size;
      let cy = rand() * size;
      const pts: [number, number][] = [[cx, cy]];
      for (let s = 0; s < 8; s++) {
        cx += (rand() - 0.5) * 32;
        cy += (rand() - 0.35) * 32;
        pts.push([cx, cy]);
      }
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          for (const g of [ctx, bctx, rctx]) {
            g.beginPath();
            g.moveTo(pts[0][0] + ox, pts[0][1] + oy);
            for (let s = 1; s < pts.length; s++) g.lineTo(pts[s][0] + ox, pts[s][1] + oy);
            g.stroke();
          }
        }
      }
    }

    return {
      map: this.configureTexture(c, 4, 4, true),
      roughnessMap: this.configureTexture(r, 4, 4, false),
      bumpMap: this.configureTexture(b, 4, 4, false),
    };
  }

  private createCobblestoneTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4502);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    ctx.fillStyle = '#36322e';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#e8e8e8';
    rctx.fillRect(0, 0, size, size);

    const rows = 12;
    const cols = 8;
    const rh = size / rows;
    const cw = size / cols;
    const tones: [number, number, number][] = [
      [118, 114, 108],
      [104, 102, 100],
      [132, 124, 114],
      [92, 94, 98],
      [124, 112, 102],
      [86, 84, 82],
    ];

    for (let row = 0; row < rows; row++) {
      const offset = (row % 2) * (cw * 0.5);
      for (let col = 0; col < cols; col++) {
        const tone = tones[Math.floor(rand() * tones.length)];
        const jitter = (rand() - 0.5) * 18;
        const cr = clampByte(tone[0] + jitter);
        const cg = clampByte(tone[1] + jitter);
        const cb = clampByte(tone[2] + jitter);
        const w = cw - 3.6 + (rand() - 0.5) * 1.4;
        const h = rh - 3.6 + (rand() - 0.5) * 1.2;
        const bx0 = col * cw + offset + 1.8;
        const by0 = row * rh + 1.8;
        const roughVal = clampByte(150 + rand() * 58);

        for (const ox of [-size, 0, size]) {
          const x = bx0 + ox;
          if (x + w < 0 || x > size) continue;
          const grad = ctx.createLinearGradient(x, by0, x, by0 + h);
          grad.addColorStop(0, `rgb(${clampByte(cr + 18)},${clampByte(cg + 18)},${clampByte(cb + 18)})`);
          grad.addColorStop(0.65, `rgb(${cr},${cg},${cb})`);
          grad.addColorStop(1, `rgb(${clampByte(cr - 24)},${clampByte(cg - 24)},${clampByte(cb - 24)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, by0, w, h);

          // Rounded pillow bump profile
          const bg = bctx.createRadialGradient(
            x + w * 0.5,
            by0 + h * 0.5,
            2,
            x + w * 0.5,
            by0 + h * 0.5,
            Math.max(w, h) * 0.68
          );
          bg.addColorStop(0, '#f0f0f0');
          bg.addColorStop(0.72, '#a8a8a8');
          bg.addColorStop(1, '#3a3a3a');
          bctx.fillStyle = bg;
          bctx.fillRect(x, by0, w, h);

          rctx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
          rctx.fillRect(x + 1, by0 + 1, w - 2, h - 2);
        }
      }
    }

    return {
      map: this.configureTexture(c, 4, 4, true),
      roughnessMap: this.configureTexture(r, 4, 4, false),
      bumpMap: this.configureTexture(b, 4, 4, false),
    };
  }

  private createStreetcarRoadTexture(): THREE.CanvasTexture {
    const size = 512;
    const rand = seededRandom(4503);
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const g = (rand() - 0.5) * 24;
        const inCenter = u > 0.31 && u < 0.69;
        const base = inCenter ? 46 + g * 0.85 : 34 + g;
        const idx = (y * size + x) * 4;
        img.data[idx] = clampByte(base + (inCenter ? 3 : 0));
        img.data[idx + 1] = clampByte(base + 2);
        img.data[idx + 2] = clampByte(base + (inCenter ? 2 : 5));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle concrete/paver expansion blocks along the center streetcar transitway
    ctx.strokeStyle = 'rgba(20,22,26,0.45)';
    ctx.lineWidth = 2;
    for (let y = 0; y < size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(size * 0.31, y);
      ctx.lineTo(size * 0.69, y);
      ctx.stroke();
    }
    // Warm SF transit-only red/terracotta tinted center lane edge stripes
    ctx.fillStyle = 'rgba(136, 48, 42, 0.32)';
    ctx.fillRect(size * 0.31, 0, size * 0.38, size);

    // Dual recessed steel streetcar tracks (2 pairs of rails)
    const railXs = [0.365, 0.445, 0.555, 0.635];
    for (const rx of railXs) {
      const px = size * rx;
      // Dark grooved flangeway slot
      ctx.fillStyle = '#0d0f12';
      ctx.fillRect(px - 4.5, 0, 9, size);
      // Brushed recessed steel rail head
      ctx.fillStyle = '#9aa3ad';
      ctx.fillRect(px - 2, 0, 4, size);
      // Specular burnished crest
      ctx.fillStyle = '#dce3ea';
      ctx.fillRect(px - 0.8, 0, 1.6, size);
    }

    // Center cable slot / double yellow stripe
    ctx.fillStyle = '#eab308';
    ctx.fillRect(size * 0.494, 0, 3, size);
    ctx.fillRect(size * 0.502, 0, 3, size);

    // Outer transitway solid white lines & dashed auto lane dividers
    ctx.fillStyle = 'rgba(238,242,246,0.9)';
    ctx.fillRect(size * 0.305, 0, 4, size);
    ctx.fillRect(size * 0.688, 0, 4, size);
    ctx.fillRect(size * 0.03, 0, 3.5, size);
    ctx.fillRect(size * 0.963, 0, 3.5, size);
    for (let y = 16; y < size; y += 84) {
      ctx.fillRect(size * 0.165, y, 3.5, 42);
      ctx.fillRect(size * 0.828, y, 3.5, 42);
    }

    this.drawManhole(ctx, null, size * 0.24, size * 0.32, 10);
    this.drawManhole(ctx, null, size * 0.76, size * 0.72, 10);

    return this.configureTexture(c, 1, 1, true);
  }

  private createBrickCrosswalkTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4504);
    const [c, ctx] = makeCanvas(size, size);

    ctx.fillStyle = '#4e3c34';
    ctx.fillRect(0, 0, size, size);

    // Herringbone terracotta brick pattern
    const cell = 16;
    const palette = ['#a84b36', '#9a402d', '#b85b42', '#8f3b2a', '#ad523b', '#c2654c'];
    for (let gy = -2; gy <= size / cell + 2; gy++) {
      for (let gx = -2; gx <= size / cell + 2; gx++) {
        const horiz = (gx + gy) % 2 === 0;
        const x = gx * cell;
        const y = gy * cell;
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        if (horiz) {
          ctx.fillRect(x + 1.2, y + 1.2, cell * 2 - 2.4, cell - 2.4);
          ctx.fillStyle = 'rgba(255,215,190,0.08)';
          ctx.fillRect(x + 2, y + 2, cell * 2 - 4, 3);
        } else {
          ctx.fillRect(x + 1.2, y + 1.2, cell - 2.4, cell * 2 - 2.4);
          ctx.fillStyle = 'rgba(255,215,190,0.08)';
          ctx.fillRect(x + 2, y + 2, 3, cell * 2 - 4);
        }
      }
    }

    // Crisp cream concrete border stripes along crosswalk edges
    ctx.fillStyle = '#e5e0d5';
    ctx.fillRect(0, 0, size, 12);
    ctx.fillRect(0, size - 12, size, 12);
    ctx.fillStyle = 'rgba(40,32,28,0.45)';
    ctx.fillRect(0, 12, size, 3);
    ctx.fillRect(0, size - 15, size, 3);

    return this.configureTexture(c, 2, 1, true);
  }

  private createGoldenGrassTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4505);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const patch =
          Math.sin(u * 2 + v) * 0.25 +
          Math.cos(v * 3 - u * 2) * 0.2 +
          Math.sin(u * 5 + v * 4 + 1.1) * 0.1 +
          0.5;
        const dry = Math.max(0, Math.min(1, patch));
        const blade = (rand() - 0.5) * 30;
        const idx = (y * size + x) * 4;
        // Blend warm sage-olive green with sun-baked California golden oat grass
        const red = 104 + dry * 72 + blade;
        const green = 118 + dry * 40 + blade;
        const blue = 52 + dry * 18 + blade * 0.6;
        aImg.data[idx] = clampByte(red);
        aImg.data[idx + 1] = clampByte(green);
        aImg.data[idx + 2] = clampByte(blue);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(128 + blade * 2.8);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(226 + dry * 18 + blade * 0.4);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return {
      map: this.configureTexture(c, 28, 28, true),
      roughnessMap: this.configureTexture(r, 28, 28, false),
      bumpMap: this.configureTexture(b, 28, 28, false),
    };
  }

  private createDirtTrailTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4506);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const uRad = u * twoPi;
        const rut =
          Math.exp(-Math.pow((u - 0.28) / 0.08, 2)) + Math.exp(-Math.pow((u - 0.72) / 0.08, 2));
        const mottle = Math.sin(uRad * 2 + v * 3) * 10 + Math.cos(uRad * 4 - v * 2) * 6;
        const grain = (rand() - 0.5) * 26;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(154 + mottle + grain - rut * 16);
        aImg.data[idx + 1] = clampByte(120 + mottle * 0.8 + grain * 0.85 - rut * 13);
        aImg.data[idx + 2] = clampByte(80 + mottle * 0.6 + grain * 0.65 - rut * 10);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(132 + grain * 2.2 - rut * 38);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(228 + grain * 0.5 - rut * 14);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Scattered small gravel & ochre pebbles
    for (let i = 0; i < 190; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 1.0 + rand() * 2.6;
      const shade = 95 + rand() * 88;
      ctx.fillStyle = `rgb(${clampByte(shade + 12)},${clampByte(shade)},${clampByte(shade - 16)})`;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, twoPi);
      ctx.fill();
      bctx.fillStyle = '#dcdcdc';
      bctx.beginPath();
      bctx.arc(px, py, pr, 0, twoPi);
      bctx.fill();
    }

    return {
      map: this.configureTexture(c, 4, 4, true),
      roughnessMap: this.configureTexture(r, 4, 4, false),
      bumpMap: this.configureTexture(b, 4, 4, false),
    };
  }

  private createVineyardSoilTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4507);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const furrow = Math.sin(u * 12 + Math.sin(v * 2) * 0.45);
        const clod = (rand() - 0.5) * 32;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(74 + furrow * 18 + clod);
        aImg.data[idx + 1] = clampByte(56 + furrow * 14 + clod * 0.85);
        aImg.data[idx + 2] = clampByte(42 + furrow * 10 + clod * 0.7);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(128 + furrow * 78 + clod * 1.8);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(232 - furrow * 12 + clod * 0.4);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return {
      map: this.configureTexture(c, 6, 6, true),
      roughnessMap: this.configureTexture(r, 6, 6, false),
      bumpMap: this.configureTexture(b, 6, 6, false),
    };
  }

  private createBankMarbleTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4508);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const warp =
          Math.sin(u * 2 + v * 3) * 1.4 +
          Math.cos(u * 5 - v * 2 + 0.9) * 0.55 +
          Math.sin(u * 9 + v * 7) * 0.2;
        const vein1 = 1 - Math.min(1, Math.abs(Math.sin(u * 2 + v + warp)) * 4.5);
        const vein2 = 1 - Math.min(1, Math.abs(Math.sin(u * 3 - v * 2 + warp * 1.3 + 1.2)) * 6.5);
        const vein = Math.min(1, vein1 * vein1 * 0.72 + vein2 * vein2 * 0.42);
        const grain = (rand() - 0.5) * 6;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(234 - vein * 52 + grain);
        aImg.data[idx + 1] = clampByte(226 - vein * 54 + grain);
        aImg.data[idx + 2] = clampByte(210 - vein * 48 + grain);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(132 - vein * 24 + grain * 0.8);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        // Polished glossy architectural marble
        const rv = clampByte(56 + vein * 44 + grain);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Subtle ashlar stone slab seams
    ctx.strokeStyle = 'rgba(130,122,108,0.32)';
    ctx.lineWidth = 1.5;
    bctx.strokeStyle = '#606060';
    bctx.lineWidth = 2;
    for (let y = 0; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.lineTo(size, y);
      bctx.stroke();
      const off = ((y / 64) % 2) * 64;
      for (let x = off; x < size; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 64);
        ctx.stroke();
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(x, y + 64);
        bctx.stroke();
      }
    }

    return {
      map: this.configureTexture(c, 2, 2, true),
      roughnessMap: this.configureTexture(r, 2, 2, false),
      bumpMap: this.configureTexture(b, 2, 2, false),
    };
  }

  private createBankGraniteTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4509);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const flute = Math.sin(u * 16) * 0.5 + 0.5;
        const spark = rand() < 0.08 ? 30 : rand() < 0.1 ? -24 : (rand() - 0.5) * 20;
        const base = 76 + flute * 26 + spark;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(base + 2);
        aImg.data[idx + 1] = clampByte(base + 1);
        aImg.data[idx + 2] = clampByte(base);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(70 + flute * 135 + spark * 0.8);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(118 + (1 - flute) * 34 - (spark > 15 ? 36 : 0));
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return {
      map: this.configureTexture(c, 2, 2, true),
      roughnessMap: this.configureTexture(r, 2, 2, false),
      bumpMap: this.configureTexture(b, 2, 2, false),
    };
  }

  private createWoodFloorTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4510);
    const [c, ctx] = makeCanvas(size, size);
    const planks = 8;
    const ph = size / planks;
    for (let row = 0; row < planks; row++) {
      const y = row * ph;
      const joint = Math.floor(rand() * size);
      for (const seg of [
        [0, joint],
        [joint, size - joint],
      ]) {
        const tone = 132 + (rand() - 0.5) * 34;
        ctx.fillStyle = `rgb(${clampByte(tone)},${clampByte(tone * 0.72)},${clampByte(tone * 0.44)})`;
        ctx.fillRect(seg[0], y + 1, seg[1], ph - 2);
        // Fine wood grain streaks
        for (let g = 0; g < 6; g++) {
          ctx.fillStyle = rand() < 0.5 ? 'rgba(65,36,16,0.14)' : 'rgba(210,165,112,0.1)';
          ctx.fillRect(seg[0], y + 2 + rand() * (ph - 5), seg[1], 1 + rand() * 1.5);
        }
      }
      ctx.fillStyle = '#382210';
      ctx.fillRect(0, y, size, 1.5);
      ctx.fillRect(joint, y, 1.5, ph);
    }
    return this.configureTexture(c, 4, 4, true);
  }

  private createTileFloorTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4511);
    const [c, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#8b8880';
    ctx.fillRect(0, 0, size, size);
    const step = 64;
    for (let ty = 0; ty < size; ty += step) {
      for (let tx = 0; tx < size; tx += step) {
        const v = 224 + (rand() - 0.5) * 14;
        ctx.fillStyle = `rgb(${clampByte(v)},${clampByte(v - 2)},${clampByte(v - 6)})`;
        ctx.fillRect(tx + 2, ty + 2, step - 4, step - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(tx + 3, ty + 3, step - 6, 4);
      }
    }
    return this.configureTexture(c, 4, 4, true);
  }

  private createTerrazzoFloorTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4512);
    const [c, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#e5dfd2';
    ctx.fillRect(0, 0, size, size);
    const chips = ['#5b6068', '#b59c7e', '#8e6b54', '#c9c2b2', '#3d4550', '#d4b483', '#6b7d75'];
    for (let i = 0; i < 420; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 1.5 + rand() * 5.2;
      ctx.fillStyle = chips[Math.floor(rand() * chips.length)];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rand() * Math.PI);
      ctx.beginPath();
      ctx.moveTo(-r, -r * 0.4);
      ctx.lineTo(r * 0.7, -r * 0.8);
      ctx.lineTo(r, r * 0.6);
      ctx.lineTo(-r * 0.5, r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Thin brass divider strip
    ctx.strokeStyle = 'rgba(176,144,72,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    return this.configureTexture(c, 4, 4, true);
  }

  private createDinerCheckFloorTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4513);
    const [c, ctx] = makeCanvas(size, size);
    const step = 64;
    for (let ty = 0; ty < size; ty += step) {
      for (let tx = 0; tx < size; tx += step) {
        const dark = ((tx / step + ty / step) | 0) % 2 === 0;
        const j = (rand() - 0.5) * 10;
        ctx.fillStyle = dark
          ? `rgb(${clampByte(28 + j)},${clampByte(30 + j)},${clampByte(34 + j)})`
          : `rgb(${clampByte(242 + j)},${clampByte(236 + j)},${clampByte(222 + j)})`;
        ctx.fillRect(tx, ty, step, step);
        ctx.strokeStyle = 'rgba(105,100,92,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(tx + 1, ty + 1, step - 2, step - 2);
      }
    }
    return this.configureTexture(c, 4, 4, true);
  }

  private createCorrugatedMetalTextures(): PbrSurfaceSet {
    const size = 256;
    const rand = seededRandom(4514);
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);

    const aImg = ctx.createImageData(size, size);
    const bImg = bctx.createImageData(size, size);
    const rImg = rctx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const rib = Math.sin(u * 24);
        const grime = Math.sin(u * 2 + v) * 8 + (rand() - 0.5) * 10;
        const base = 152 + rib * 34 + grime;
        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(base - 2);
        aImg.data[idx + 1] = clampByte(base);
        aImg.data[idx + 2] = clampByte(base + 4);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(128 + rib * 116);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;

        const rv = clampByte(116 - rib * 24 + grime * 0.6);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(aImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Subtle horizontal sheet overlap seam & rivets
    for (const sy of [64, 192]) {
      ctx.fillStyle = 'rgba(38,42,48,0.45)';
      ctx.fillRect(0, sy, size, 2);
      bctx.fillStyle = '#303030';
      bctx.fillRect(0, sy, size, 2);
      for (let rx = 8; rx < size; rx += 16) {
        ctx.fillStyle = 'rgba(220,226,232,0.7)';
        ctx.fillRect(rx, sy - 4, 2, 2);
      }
    }

    return {
      map: this.configureTexture(c, 4, 2, true),
      roughnessMap: this.configureTexture(r, 4, 2, false),
      bumpMap: this.configureTexture(b, 4, 2, false),
    };
  }

  private createBarnWoodTexture(seed: number, baseHex: string): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(seed);
    const [br, bg, bb] = hexToRgb(baseHex);
    const [c, ctx] = makeCanvas(size, size);

    const boards = 8;
    const bw = size / boards;
    for (let i = 0; i < boards; i++) {
      const x = i * bw;
      const shift = (rand() - 0.5) * 26;
      ctx.fillStyle = `rgb(${clampByte(br + shift)},${clampByte(bg + shift)},${clampByte(bb + shift)})`;
      ctx.fillRect(x, 0, bw, size);

      // Vertical weathered timber grain & peeling paint flecks
      for (let g = 0; g < 18; g++) {
        const gx = x + 2 + rand() * (bw - 4);
        ctx.fillStyle = rand() < 0.55 ? 'rgba(24,16,10,0.18)' : 'rgba(215,204,186,0.13)';
        ctx.fillRect(gx, 0, 1 + rand() * 2, size);
      }
      for (let f = 0; f < 5; f++) {
        ctx.fillStyle = 'rgba(130,118,104,0.22)';
        ctx.fillRect(x + 2 + rand() * (bw - 8), rand() * size, 2 + rand() * 5, 10 + rand() * 34);
      }
      // Dark plank gap
      ctx.fillStyle = 'rgba(18,14,10,0.78)';
      ctx.fillRect(x, 0, 2, size);
      // Nail heads
      ctx.fillStyle = 'rgba(42,38,34,0.75)';
      ctx.fillRect(x + 6, 42, 2.5, 2.5);
      ctx.fillRect(x + bw - 8, 42, 2.5, 2.5);
      ctx.fillRect(x + 6, 178, 2.5, 2.5);
      ctx.fillRect(x + bw - 8, 178, 2.5, 2.5);
    }

    return this.configureTexture(c, 3, 2, true);
  }

  private createBarkTexture(
    seed: number,
    kind: 'oak' | 'redwood' | 'eucalyptus' | 'palm' | 'cypress'
  ): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(seed);
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    const twoPi = Math.PI * 2;

    for (let y = 0; y < size; y++) {
      const v = (y / size) * twoPi;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * twoPi;
        const n = (rand() - 0.5) * 20;
        let r = 90;
        let g = 74;
        let b = 60;
        if (kind === 'oak') {
          const ridge = Math.sin(u * 14 + Math.sin(v * 3) * 1.3) * Math.cos(v * 2 + Math.sin(u * 6));
          const plate = ridge > 0 ? ridge * 28 : ridge * 42;
          r = 92 + plate + n;
          g = 80 + plate * 0.92 + n;
          b = 68 + plate * 0.85 + n;
        } else if (kind === 'redwood') {
          const furrow = Math.sin(u * 18 + Math.sin(v * 2) * 0.6) * 34 + Math.sin(u * 36) * 10;
          r = 114 + furrow + n * 0.8;
          g = 62 + furrow * 0.62 + n * 0.6;
          b = 44 + furrow * 0.45 + n * 0.5;
        } else if (kind === 'eucalyptus') {
          const patch = Math.sin(u * 3 + Math.sin(v * 2) * 1.5) * 0.5 + 0.5;
          const strip = Math.sin(u * 8 - v) > 0.52 ? 1 : 0;
          r = strip ? 138 + n * 0.6 : 168 + patch * 44 + n * 0.5;
          g = strip ? 132 + n * 0.6 : 166 + patch * 40 + n * 0.5;
          b = strip ? 114 + n * 0.6 : 146 + patch * 34 + n * 0.5;
        } else if (kind === 'palm') {
          const ring = Math.sin(v * 18 + Math.cos(u * 6) * 0.55);
          const diamond = Math.sin(u * 10 + v * 10) * Math.sin(u * 10 - v * 10) * 12;
          r = 118 + ring * 26 + diamond + n * 0.7;
          g = 102 + ring * 22 + diamond * 0.9 + n * 0.65;
          b = 84 + ring * 18 + diamond * 0.8 + n * 0.6;
        } else {
          // dark cypress braided fibrous grain
          const braid = Math.sin(u * 22 + v * 3) * 16 + Math.sin(u * 16 - v * 2) * 14;
          r = 66 + braid + n * 0.7;
          g = 58 + braid * 0.9 + n * 0.65;
          b = 50 + braid * 0.85 + n * 0.6;
        }
        const idx = (y * size + x) * 4;
        img.data[idx] = clampByte(r);
        img.data[idx + 1] = clampByte(g);
        img.data[idx + 2] = clampByte(b);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    if (kind === 'eucalyptus') {
      // Dark horizontal lenticels
      ctx.fillStyle = 'rgba(58,52,44,0.45)';
      for (let i = 0; i < 48; i++) {
        ctx.fillRect(rand() * size, rand() * size, 8 + rand() * 20, 1.5);
      }
    }

    return this.configureTexture(c, 2, 4, true);
  }

  /**
   * 6 distinct alpha-cutout RGBA botanical foliage cluster textures on transparent canvas backgrounds:
   *  0 = broadleaf oak/maple twig
   *  1 = narrow willow/eucalyptus arching sprig
   *  2 = feathered pinnate palm frond
   *  3 = conifer pine/cypress radiating needle clusters
   *  4 = blossom/jacaranda/magnolia flowering sprig
   *  5 = layered ornamental ginkgo/ficus cluster
   */
  private createLeafClusterTexture(seed: number, variant: number): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(seed);
    const [c, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const drawPointedLeaf = (
      x: number,
      y: number,
      len: number,
      wid: number,
      angle: number,
      fill: string,
      vein: string,
      lobed = false
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      if (lobed) {
        // Serrated / lobed oak-maple silhouette
        ctx.quadraticCurveTo(len * 0.18, -wid * 0.55, len * 0.34, -wid * 0.92);
        ctx.quadraticCurveTo(len * 0.44, -wid * 0.62, len * 0.54, -wid * 0.72);
        ctx.quadraticCurveTo(len * 0.68, -wid * 1.0, len * 0.78, -wid * 0.48);
        ctx.quadraticCurveTo(len * 0.9, -wid * 0.36, len, 0);
        ctx.quadraticCurveTo(len * 0.9, wid * 0.36, len * 0.78, wid * 0.48);
        ctx.quadraticCurveTo(len * 0.68, wid * 1.0, len * 0.54, wid * 0.72);
        ctx.quadraticCurveTo(len * 0.44, wid * 0.62, len * 0.34, wid * 0.92);
        ctx.quadraticCurveTo(len * 0.18, wid * 0.55, 0, 0);
      } else {
        ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.78, len, 0);
        ctx.bezierCurveTo(len * 0.72, wid * 0.78, len * 0.28, wid, 0, 0);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = vein;
      ctx.lineWidth = Math.max(1, wid * 0.08);
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(len * 0.88, 0);
      for (const f of [0.3, 0.56, 0.76]) {
        ctx.moveTo(len * f, 0);
        ctx.lineTo(len * (f + 0.14), -wid * (1 - f * 0.55) * 0.62);
        ctx.moveTo(len * f, 0);
        ctx.lineTo(len * (f + 0.14), wid * (1 - f * 0.55) * 0.62);
      }
      ctx.stroke();
      ctx.restore();
    };

    const drawGinkgoFan = (
      x: number,
      y: number,
      len: number,
      spread: number,
      angle: number,
      fill: string,
      vein: string
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.86, -spread);
      ctx.quadraticCurveTo(len * 1.04, -spread * 0.45, len * 0.92, -spread * 0.08);
      ctx.lineTo(len * 0.78, 0);
      ctx.lineTo(len * 0.92, spread * 0.08);
      ctx.quadraticCurveTo(len * 1.04, spread * 0.45, len * 0.86, spread);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = vein;
      ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(len * 0.82, (i / 3.4) * spread);
        ctx.stroke();
      }
      ctx.restore();
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (variant === 0) {
      // 0: Broadleaf oak/maple branching woody twig with lobed leaves
      const branches: [number, number, number, number, number][] = [
        [128, 248, 128, 42, 5.5],
        [128, 198, 54, 134, 3.6],
        [128, 190, 204, 130, 3.6],
        [128, 134, 62, 72, 3.0],
        [128, 126, 196, 68, 3.0],
      ];
      ctx.strokeStyle = '#4c3826';
      for (const [x0, y0, x1, y1, lw] of branches) {
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x1) * 0.5 + (rand() - 0.5) * 14, (y0 + y1) * 0.5, x1, y1);
        ctx.stroke();
      }
      const greens = ['#2f5e2e', '#3b7335', '#4c8840', '#5b9947', '#264f27', '#67a34d'];
      for (let i = 0; i < 32; i++) {
        const br = branches[i % branches.length];
        const t = 0.25 + rand() * 0.78;
        const lx = br[0] + (br[2] - br[0]) * t + (rand() - 0.5) * 12;
        const ly = br[1] + (br[3] - br[1]) * t + (rand() - 0.5) * 12;
        const baseAng = Math.atan2(br[3] - br[1], br[2] - br[0]);
        const side = i % 2 === 0 ? 1 : -1;
        const ang = baseAng + side * (0.45 + rand() * 0.85);
        const len = 36 + rand() * 24;
        const wid = 17 + rand() * 11;
        drawPointedLeaf(lx, ly, len, wid, ang, greens[i % greens.length], '#82b862', true);
      }
    } else if (variant === 1) {
      // 1: Narrow willow/eucalyptus arching slender stems with lance-shaped sage leaves
      const stems: [number, number, number, number, number, number][] = [
        [128, 250, 118, 140, 126, 20],
        [126, 206, 82, 148, 36, 98],
        [126, 198, 174, 142, 222, 92],
        [124, 142, 82, 90, 52, 34],
        [126, 136, 172, 84, 204, 30],
      ];
      ctx.strokeStyle = '#625842';
      ctx.lineWidth = 2.6;
      const sage = ['#567a63', '#688f74', '#7aa384', '#486955', '#88ad8f', '#60846c'];
      for (const [x0, y0, cx, cy, x1, y1] of stems) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
        const count = 11;
        for (let i = 1; i <= count; i++) {
          const t = i / (count + 0.5);
          const mt = 1 - t;
          const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
          const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
          const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
          const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
          const tang = Math.atan2(ty, tx);
          for (const side of [-1, 1]) {
            const ang = tang + side * (0.58 + rand() * 0.42);
            const len = (32 + rand() * 20) * (1 - t * 0.25);
            const wid = 6.2 + rand() * 3.2;
            drawPointedLeaf(px, py, len, wid, ang, sage[Math.floor(rand() * sage.length)], '#a8c7ad', false);
          }
        }
      }
    } else if (variant === 2) {
      // 2: Feathered pinnate palm frond with curved central rachis and crisp V-angled leaflets
      const x0 = 128;
      const y0 = 252;
      const cx = 136;
      const cy = 126;
      const x1 = 124;
      const y1 = 10;
      const pairs = 28;
      const palmGreens = ['#2f662d', '#3e7d34', '#4d913c', '#5ea344', '#265425'];
      for (let i = 2; i <= pairs; i++) {
        const t = i / pairs;
        const mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
        const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
        const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
        const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
        const tang = Math.atan2(ty, tx);
        const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
        const len = 18 + env * 102;
        const wid = 3.2 + env * 4.4;
        for (const side of [-1, 1]) {
          const ang = tang + side * (0.62 + (1 - t) * 0.45) + (rand() - 0.5) * 0.08;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          ctx.fillStyle = palmGreens[(i + (side > 0 ? 1 : 0)) % palmGreens.length];
          ctx.beginPath();
          ctx.moveTo(0, -wid * 0.5);
          ctx.quadraticCurveTo(len * 0.52, -wid * 0.72 + side * 6, len, side * 12);
          ctx.quadraticCurveTo(len * 0.5, wid * 0.48 + side * 6, 0, wid * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.strokeStyle = '#6f873c';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
      ctx.strokeStyle = '#99b056';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (variant === 3) {
      // 3: Conifer pine/cypress radiating crisp needle fans along branching woody twigs
      const twigs: [number, number, number, number][] = [
        [128, 246, 128, 36],
        [128, 200, 48, 138],
        [128, 196, 208, 136],
        [128, 146, 44, 78],
        [128, 142, 212, 76],
        [128, 94, 76, 36],
        [128, 92, 180, 34],
      ];
      ctx.strokeStyle = '#4e3927';
      ctx.lineWidth = 3.8;
      for (const [x0, y0, x1, y1] of twigs) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      const pine = ['#1f4526', '#2a5a30', '#376e39', '#468041', '#18381e', '#568c48'];
      for (const [x0, y0, x1, y1] of twigs) {
        const tang = Math.atan2(y1 - y0, x1 - x0);
        for (let s = 0; s <= 12; s++) {
          const t = 0.14 + (s / 12) * 0.86;
          const bx = x0 + (x1 - x0) * t;
          const by = y0 + (y1 - y0) * t;
          for (let k = 0; k < 10; k++) {
            const ang = tang + (rand() - 0.5) * 2.55;
            const nLen = 18 + rand() * 24;
            ctx.strokeStyle = pine[Math.floor(rand() * pine.length)];
            ctx.lineWidth = 1.6 + rand() * 1.4;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(ang) * nLen, by + Math.sin(ang) * nLen);
            ctx.stroke();
          }
        }
      }
    } else if (variant === 4) {
      // 4: Blossom / jacaranda-magnolia flowering sprig (leaves + 5-petal crisp blossoms)
      const twigs: [number, number, number, number][] = [
        [128, 248, 128, 44],
        [128, 192, 56, 128],
        [128, 184, 202, 122],
        [128, 122, 70, 62],
        [128, 118, 188, 58],
      ];
      ctx.strokeStyle = '#523b2c';
      ctx.lineWidth = 3.6;
      for (const [x0, y0, x1, y1] of twigs) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      const leaves = ['#356638', '#447a43', '#2d5730', '#538a4e'];
      for (let i = 0; i < 22; i++) {
        const tw = twigs[i % twigs.length];
        const t = 0.2 + rand() * 0.78;
        const lx = tw[0] + (tw[2] - tw[0]) * t;
        const ly = tw[1] + (tw[3] - tw[1]) * t;
        const ang = Math.atan2(tw[3] - tw[1], tw[2] - tw[0]) + (i % 2 === 0 ? 1 : -1) * (0.55 + rand() * 0.7);
        drawPointedLeaf(lx, ly, 28 + rand() * 18, 11 + rand() * 6, ang, leaves[i % leaves.length], '#78ad6c', false);
      }
      const petals = ['#f9c6dc', '#f4a7ca', '#fde2ee', '#e6b8f2', '#f29bc2'];
      for (let b = 0; b < 18; b++) {
        const tw = twigs[b % twigs.length];
        const t = 0.28 + rand() * 0.72;
        const fx = tw[0] + (tw[2] - tw[0]) * t + (rand() - 0.5) * 34;
        const fy = tw[1] + (tw[3] - tw[1]) * t + (rand() - 0.5) * 34;
        const r = 11 + rand() * 9;
        const rot = rand() * Math.PI * 2;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(rot);
        const col = petals[b % petals.length];
        for (let p = 0; p < 5; p++) {
          ctx.save();
          ctx.rotate((p / 5) * Math.PI * 2);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(r * 0.35, -r * 0.62, r * 0.96, -r * 0.5, r, 0);
          ctx.bezierCurveTo(r * 0.96, r * 0.5, r * 0.35, r * 0.62, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // 5: Layered ornamental ginkgo / ficus cluster with bilobed fans & glossy pointed leaves
      const twigs: [number, number, number, number][] = [
        [128, 248, 128, 46],
        [128, 198, 52, 134],
        [128, 192, 204, 132],
        [128, 132, 68, 66],
        [128, 128, 188, 64],
      ];
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 3.2;
      for (const [x0, y0, x1, y1] of twigs) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      const tones = ['#3c7a38', '#4f9142', '#64a649', '#7bb852', '#2e632d', '#8fc45a'];
      for (let i = 0; i < 30; i++) {
        const tw = twigs[i % twigs.length];
        const t = 0.22 + rand() * 0.8;
        const lx = tw[0] + (tw[2] - tw[0]) * t + (rand() - 0.5) * 14;
        const ly = tw[1] + (tw[3] - tw[1]) * t + (rand() - 0.5) * 14;
        const ang = Math.atan2(tw[3] - tw[1], tw[2] - tw[0]) + (i % 2 === 0 ? 1 : -1) * (0.4 + rand() * 0.9);
        const col = tones[i % tones.length];
        if (i % 2 === 0) {
          drawGinkgoFan(lx, ly, 30 + rand() * 18, 20 + rand() * 11, ang, col, '#b4d97c');
        } else {
          drawPointedLeaf(lx, ly, 30 + rand() * 16, 13 + rand() * 7, ang, col, '#9ed16b', false);
        }
      }
    }

    dilateAlphaRGB(ctx, size, size, 2);
    return this.configureTexture(c, 1, 1, true, true);
  }

  /**
   * Generates (and lazy-caches) an architectural facade PBR texture set in one of 14 distinct styles,
   * proportioned so each window bay cleanly reads at tall ~3.5m (2-person-height) story scale.
   */
  public makeFacadeVariant(seed: number, style: FacadeVariantStyle | (string & {})): FacadeTextureSet {
    const resolved: FacadeVariantStyle = (FACADE_VARIANT_STYLES as readonly string[]).includes(style)
      ? (style as FacadeVariantStyle)
      : FACADE_VARIANT_STYLES[hashString(`${seed}:${style}`) % FACADE_VARIANT_STYLES.length];
    const cacheKey = `${seed}|${resolved}`;
    const cached = this.facadeVariantCache.get(cacheKey);
    if (cached) return cached;

    const size = 256;
    const rand = seededRandom(seed ^ hashString(resolved));
    const [albedo, actx] = makeCanvas(size, size);
    const [rough, rctx] = makeCanvas(size, size);
    const [emis, ectx] = makeCanvas(size, size);
    const [bump, bctx] = makeCanvas(size, size);

    interface StyleCfg {
      wall: string;
      trim: string;
      spandrel: string;
      glass: string[];
      cols: number;
      rows: number;
      padX: number;
      padY: number;
      wallRough: number;
      arched?: boolean;
      diagrid?: boolean;
      bayTriplet?: boolean;
      loftMullions?: boolean;
      fluted?: boolean;
      balcony?: boolean;
      litChance: number;
    }

    const cfgMap: Record<FacadeVariantStyle, StyleCfg> = {
      'art-deco-limestone': {
        wall: '#d9ceb8',
        trim: '#eee6d4',
        spandrel: '#4b4032',
        glass: ['#243542', '#1c2a35', '#314859'],
        cols: 4,
        rows: 4,
        padX: 11,
        padY: 9,
        wallRough: 218,
        litChance: 0.42,
      },
      'terracotta-bay': {
        wall: '#b25b40',
        trim: '#e4cfb8',
        spandrel: '#8c422c',
        glass: ['#1e2e3d', '#283d4f', '#182532'],
        cols: 3,
        rows: 4,
        padX: 10,
        padY: 10,
        wallRough: 204,
        bayTriplet: true,
        litChance: 0.48,
      },
      'teal-curtain': {
        wall: '#1b353c',
        trim: '#568c94',
        spandrel: '#13282e',
        glass: ['#2b7580', '#215f69', '#3b8d99'],
        cols: 5,
        rows: 4,
        padX: 4,
        padY: 5,
        wallRough: 82,
        litChance: 0.36,
      },
      'bronze-anodized': {
        wall: '#3a2d22',
        trim: '#69533f',
        spandrel: '#261d16',
        glass: ['#5c4734', '#463628', '#705841'],
        cols: 5,
        rows: 4,
        padX: 5,
        padY: 6,
        wallRough: 96,
        fluted: true,
        litChance: 0.34,
      },
      'warm-sandstone': {
        wall: '#cfb082',
        trim: '#e7d2ae',
        spandrel: '#a9895b',
        glass: ['#223240', '#1a2733', '#2e4354'],
        cols: 4,
        rows: 4,
        padX: 12,
        padY: 11,
        wallRough: 226,
        arched: true,
        litChance: 0.44,
      },
      'brutalist-concrete': {
        wall: '#8c8e8a',
        trim: '#a9aba6',
        spandrel: '#5b5e5a',
        glass: ['#1e2730', '#151c24', '#2a3540'],
        cols: 4,
        rows: 4,
        padX: 4,
        padY: 15,
        wallRough: 236,
        fluted: true,
        litChance: 0.32,
      },
      'industrial-loft': {
        wall: '#6e3b30',
        trim: '#2c3035',
        spandrel: '#4a261e',
        glass: ['#22303c', '#1a252e', '#2e404f'],
        cols: 3,
        rows: 3,
        padX: 11,
        padY: 10,
        wallRough: 228,
        loftMullions: true,
        litChance: 0.46,
      },
      'stucco-ochre': {
        wall: '#cfa153',
        trim: '#f1e4c6',
        spandrel: '#a87e38',
        glass: ['#1f303e', '#283d4f'],
        cols: 4,
        rows: 4,
        padX: 13,
        padY: 11,
        wallRough: 224,
        litChance: 0.45,
      },
      'stucco-sage': {
        wall: '#8ea389',
        trim: '#f2f2ea',
        spandrel: '#6d8268',
        glass: ['#1e2f3c', '#2a4050'],
        cols: 4,
        rows: 4,
        padX: 13,
        padY: 11,
        wallRough: 224,
        litChance: 0.45,
      },
      'stucco-coral': {
        wall: '#d28672',
        trim: '#3c2b26',
        spandrel: '#ab6351',
        glass: ['#1c2b38', '#273b4c'],
        cols: 4,
        rows: 4,
        padX: 13,
        padY: 11,
        wallRough: 224,
        balcony: true,
        litChance: 0.45,
      },
      'stucco-slate': {
        wall: '#6d7f91',
        trim: '#eef2f6',
        spandrel: '#526273',
        glass: ['#1b2835', '#273a4c'],
        cols: 4,
        rows: 4,
        padX: 13,
        padY: 11,
        wallRough: 220,
        litChance: 0.44,
      },
      'stucco-cream': {
        wall: '#e6dcc8',
        trim: '#6e5c45',
        spandrel: '#c7b99e',
        glass: ['#20303e', '#2a3f50'],
        cols: 4,
        rows: 4,
        padX: 13,
        padY: 11,
        wallRough: 222,
        balcony: true,
        litChance: 0.46,
      },
      'modern-diagrid': {
        wall: '#202b36',
        trim: '#cfd8e3',
        spandrel: '#18222c',
        glass: ['#386485', '#2a506d', '#497a9e'],
        cols: 4,
        rows: 4,
        padX: 2,
        padY: 3,
        wallRough: 68,
        diagrid: true,
        litChance: 0.35,
      },
      'classical-bank': {
        wall: '#cfc7b8',
        trim: '#eae3d3',
        spandrel: '#9e9585',
        glass: ['#1b2a36', '#243747', '#16222c'],
        cols: 3,
        rows: 2,
        padX: 16,
        padY: 18,
        wallRough: 205,
        arched: true,
        fluted: true,
        litChance: 0.5,
      },
    };

    const cfg = cfgMap[resolved];
    actx.fillStyle = cfg.wall;
    actx.fillRect(0, 0, size, size);
    rctx.fillStyle = `rgb(${cfg.wallRough},${cfg.wallRough},${cfg.wallRough})`;
    rctx.fillRect(0, 0, size, size);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(0, 0, size, size);

    // Subtle masonry/plaster mottling
    for (let i = 0; i < 90; i++) {
      actx.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(20,16,12,0.055)';
      actx.fillRect(rand() * size, rand() * size, 8 + rand() * 26, 6 + rand() * 22);
    }

    const cw = size / cfg.cols;
    const ch = size / cfg.rows;

    // Optional vertical fluting / engaged pilasters
    if (cfg.fluted) {
      for (let c = 0; c <= cfg.cols; c++) {
        const px = c * cw;
        actx.fillStyle = cfg.trim;
        actx.fillRect(px - 4, 0, 8, size);
        actx.fillStyle = 'rgba(0,0,0,0.22)';
        actx.fillRect(px - 1, 0, 2, size);
        bctx.fillStyle = '#f2f2f2';
        bctx.fillRect(px - 4, 0, 8, size);
        bctx.fillStyle = '#707070';
        bctx.fillRect(px - 1, 0, 2, size);
      }
    }

    for (let r = 0; r < cfg.rows; r++) {
      // Floor cornice / spandrel band
      const ry = r * ch;
      actx.fillStyle = cfg.trim;
      actx.fillRect(0, ry, size, 4);
      actx.fillStyle = cfg.spandrel;
      actx.fillRect(0, ry + 4, size, Math.max(3, cfg.padY * 0.45));
      bctx.fillStyle = '#ececec';
      bctx.fillRect(0, ry, size, 4);

      for (let c = 0; c < cfg.cols; c++) {
        const x = c * cw + cfg.padX;
        const y = ry + cfg.padY;
        const ww = cw - cfg.padX * 2;
        const wh = ch - cfg.padY * 1.85;
        const gCol = cfg.glass[Math.floor(rand() * cfg.glass.length)];
        const lit = rand() < cfg.litChance;
        const warm = rand() < 0.78;
        const litI = 0.62 + rand() * 0.36;
        const emisCol = warm
          ? `rgb(${Math.round(255 * litI)},${Math.round(205 * litI)},${Math.round(132 * litI)})`
          : `rgb(${Math.round(176 * litI)},${Math.round(220 * litI)},${Math.round(255 * litI)})`;

        if (cfg.arched) {
          const archR = ww * 0.5;
          const archCy = y + archR;
          // Recessed stone surround & keystone
          actx.fillStyle = cfg.trim;
          actx.beginPath();
          actx.arc(x + archR, archCy, archR + 4, Math.PI, 0);
          actx.lineTo(x + ww + 4, y + wh + 3);
          actx.lineTo(x - 4, y + wh + 3);
          actx.closePath();
          actx.fill();

          const fillArch = (g: CanvasRenderingContext2D, inset: number, color: string | CanvasGradient) => {
            g.fillStyle = color;
            g.beginPath();
            g.arc(x + archR, archCy, Math.max(2, archR - inset), Math.PI, 0);
            g.lineTo(x + ww - inset, y + wh - inset);
            g.lineTo(x + inset, y + wh - inset);
            g.closePath();
            g.fill();
          };
          const grad = actx.createLinearGradient(x, y, x, y + wh);
          grad.addColorStop(0, gCol);
          grad.addColorStop(1, '#101820');
          fillArch(actx, 0, grad);
          fillArch(rctx, 0, '#1e1e1e');
          fillArch(bctx, 0, '#2a2a2a');
          if (lit) fillArch(ectx, 2, emisCol);

          // Classical arch mullions & radial transom
          actx.strokeStyle = cfg.trim;
          actx.lineWidth = 2;
          actx.beginPath();
          actx.moveTo(x + archR, y);
          actx.lineTo(x + archR, y + wh);
          actx.moveTo(x, archCy);
          actx.lineTo(x + ww, archCy);
          actx.moveTo(x, y + wh * 0.68);
          actx.lineTo(x + ww, y + wh * 0.68);
          actx.stroke();
        } else {
          // Outer trim / lintel & sill
          actx.fillStyle = cfg.trim;
          actx.fillRect(x - 2.5, y - 3, ww + 5, 3);
          actx.fillRect(x - 2.5, y + wh, ww + 5, 3);

          const grad = actx.createLinearGradient(x, y, x, y + wh);
          grad.addColorStop(0, gCol);
          grad.addColorStop(1, '#121a22');
          actx.fillStyle = grad;
          actx.fillRect(x, y, ww, wh);
          rctx.fillStyle = '#202020';
          rctx.fillRect(x, y, ww, wh);
          bctx.fillStyle = '#323232';
          bctx.fillRect(x, y, ww, wh);
          if (lit) {
            ectx.fillStyle = emisCol;
            ectx.fillRect(x + 1.5, y + 1.5, ww - 3, wh - 3);
          }

          if (cfg.bayTriplet) {
            actx.fillStyle = cfg.trim;
            actx.fillRect(x + ww * 0.31, y, 2.5, wh);
            actx.fillRect(x + ww * 0.67, y, 2.5, wh);
            actx.fillRect(x, y + wh * 0.52, ww, 2);
          } else if (cfg.loftMullions) {
            actx.fillStyle = cfg.trim;
            for (const f of [0.33, 0.66]) {
              actx.fillRect(x + ww * f, y, 2, wh);
              actx.fillRect(x, y + wh * f, ww, 2);
            }
          } else {
            actx.fillStyle = 'rgba(240,240,235,0.42)';
            actx.fillRect(x + ww * 0.5 - 0.8, y, 1.6, wh);
            actx.fillRect(x, y + wh * 0.5 - 0.8, ww, 1.6);
          }
        }

        if (cfg.balcony) {
          actx.fillStyle = '#1f2328';
          const by = y + wh - 9;
          actx.fillRect(x - 3, by, ww + 6, 2);
          actx.fillRect(x - 3, y + wh, ww + 6, 2.5);
          for (let bx = x - 1; bx <= x + ww + 1; bx += 5) {
            actx.fillRect(bx, by, 1.3, 10);
          }
        }
      }
    }

    if (cfg.diagrid) {
      actx.strokeStyle = cfg.trim;
      actx.lineWidth = 4;
      bctx.strokeStyle = '#f0f0f0';
      bctx.lineWidth = 5;
      rctx.strokeStyle = '#909090';
      rctx.lineWidth = 4;
      for (const g of [actx, bctx, rctx]) {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(size, size);
        g.moveTo(size, 0);
        g.lineTo(0, size);
        g.moveTo(size * 0.5, 0);
        g.lineTo(size, size * 0.5);
        g.lineTo(size * 0.5, size);
        g.lineTo(0, size * 0.5);
        g.closePath();
        g.stroke();
      }
    }

    const res: FacadeTextureSet = {
      map: this.configureTexture(albedo, 1, 1, true),
      roughnessMap: this.configureTexture(rough, 1, 1, false),
      emissiveMap: this.configureTexture(emis, 1, 1, true),
      bumpMap: this.configureTexture(bump, 1, 1, false),
    };
    this.facadeVariantCache.set(cacheKey, res);
    return res;
  }

  /**
   * Crisp vertical overhanging Chinatown bilingual placard (stacked CJK + compact English + ornate border).
   * Supports red, yellow, green, white, gold, and dark lacquer palettes with backlit night legibility.
   */
  public makeVerticalBilingualSign(
    chinese: string,
    english: string,
    bgHex: string,
    textHex: string,
    borderHex: string
  ): StorefrontTextureSet {
    const cacheKey = `${chinese}|${english}|${bgHex}|${textHex}|${borderHex}`;
    const cached = this.verticalSignCache.get(cacheKey);
    if (cached) return cached;

    const w = 128;
    const h = 512;
    const [c, ctx] = makeCanvas(w, h);
    const [e, ectx] = makeCanvas(w, h);

    const [bgR, bgG, bgB] = hexToRgb(bgHex);
    const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
    const isLightBg = bgLum > 0.52;

    // Lacquered acrylic base with subtle vertical sheen
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, `rgb(${clampByte(bgR + 18)},${clampByte(bgG + 18)},${clampByte(bgB + 18)})`);
    bgGrad.addColorStop(0.5, bgHex);
    bgGrad.addColorStop(1, `rgb(${clampByte(bgR - 22)},${clampByte(bgG - 22)},${clampByte(bgB - 22)})`);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Emissive base: backlit translucent glow on light placards, crisp dark backing on deep lacquer
    ectx.fillStyle = isLightBg
      ? `rgba(${bgR},${bgG},${bgB},0.58)`
      : `rgba(${bgR},${bgG},${bgB},0.16)`;
    ectx.fillRect(0, 0, w, h);

    // Ornate outer & inner double border with corner fretwork squares
    const drawFrame = (g: CanvasRenderingContext2D, stroke: string, lineA: number, lineB: number) => {
      g.strokeStyle = stroke;
      g.lineWidth = lineA;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.lineWidth = lineB;
      g.strokeRect(13, 13, w - 26, h - 26);

      // Corner bracket medallions
      g.fillStyle = stroke;
      const cs = 12;
      g.fillRect(5, 5, cs, cs);
      g.fillRect(w - 5 - cs, 5, cs, cs);
      g.fillRect(5, h - 5 - cs, cs, cs);
      g.fillRect(w - 5 - cs, h - 5 - cs, cs, cs);

      // Inner dot cutouts in corner squares
      g.fillStyle = bgHex;
      g.fillRect(9, 9, 4, 4);
      g.fillRect(w - 13, 9, 4, 4);
      g.fillRect(9, h - 13, 4, 4);
      g.fillRect(w - 13, h - 13, 4, 4);
    };
    drawFrame(ctx, borderHex, 5, 2.5);
    drawFrame(ectx, borderHex, 5, 2.5);

    // Top ornamental diamond emblem
    const drawDiamond = (g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(cx, cy - r);
      g.lineTo(cx + r, cy);
      g.lineTo(cx, cy + r);
      g.lineTo(cx - r, cy);
      g.closePath();
      g.fill();
    };
    drawDiamond(ctx, w * 0.5, 36, 11, borderHex);
    drawDiamond(ctx, w * 0.5, 36, 5.5, textHex);
    drawDiamond(ectx, w * 0.5, 36, 10, borderHex);

    // Divider line above English footer
    const footerTop = 414;
    ctx.fillStyle = borderHex;
    ctx.fillRect(20, footerTop, w - 40, 3);
    ectx.fillStyle = borderHex;
    ectx.fillRect(20, footerTop, w - 40, 3);

    // Stacked vertical CJK characters
    const chars = Array.from(chinese.trim());
    const topY = 58;
    const availH = footerTop - topY - 12;
    const count = Math.max(1, chars.length);
    const stepY = availH / count;
    const fontSize = Math.max(26, Math.min(72, Math.floor(stepY * 0.84)));
    const cjkFont = `900 ${fontSize}px "PingFang TC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK TC", "Songti SC", serif`;

    ctx.font = cjkFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ectx.font = cjkFont;
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';

    for (let i = 0; i < chars.length; i++) {
      const cy = topY + stepY * (i + 0.5);
      // Subtle relief shadow for daylight legibility
      ctx.fillStyle = isLightBg ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.48)';
      ctx.fillText(chars[i], w * 0.5 + 2, cy + 2);
      ctx.fillStyle = textHex;
      ctx.fillText(chars[i], w * 0.5, cy);

      if (isLightBg) {
        // Dark ink silhouetted cleanly over the backlit panel on light boards
        ectx.fillStyle = 'rgba(20,10,10,0.72)';
      } else {
        ectx.fillStyle = textHex;
      }
      ectx.fillText(chars[i], w * 0.5, cy);
    }

    // Compact English label in lower band (wraps onto 2 lines if long)
    const engClean = english.trim().toUpperCase();
    const maxEngW = w - 28;
    const words = engClean.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    if (engClean.length > 9 && words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      lines.push(words.slice(0, mid).join(' '));
      lines.push(words.slice(mid).join(' '));
    } else if (engClean.length > 0) {
      lines.push(engClean);
    }

    const engFontSize = lines.length > 1 ? 15 : 18;
    const engFont = `800 ${engFontSize}px system-ui, -apple-system, sans-serif`;
    ctx.font = engFont;
    ectx.font = engFont;
    const lineStep = lines.length > 1 ? 21 : 0;
    const engBaseY = footerTop + 44 - (lines.length > 1 ? 9 : 0);

    for (let i = 0; i < lines.length; i++) {
      const ly = engBaseY + i * lineStep;
      ctx.fillStyle = textHex;
      ctx.fillText(lines[i], w * 0.5, ly, maxEngW);
      ectx.fillStyle = isLightBg ? 'rgba(20,10,10,0.72)' : textHex;
      ectx.fillText(lines[i], w * 0.5, ly, maxEngW);
    }

    // Bottom tassel ornament line
    drawDiamond(ctx, w * 0.5, h - 28, 6, borderHex);

    const res: StorefrontTextureSet = {
      map: this.configureTexture(c, 1, 1, true, true),
      emissiveMap: this.configureTexture(e, 1, 1, true, true),
    };
    this.verticalSignCache.set(cacheKey, res);
    return res;
  }

  /**
   * Illuminated interior neon menu board with glowing header, divider, and aligned item/price rows.
   */
  public makeMenuBoardTexture(
    title: string,
    items: string[],
    accentHex: string,
    bgHex: string
  ): StorefrontTextureSet {
    const cacheKey = `${title}|${items.join(';')}|${accentHex}|${bgHex}`;
    const cached = this.menuBoardCache.get(cacheKey);
    if (cached) return cached;

    const w = 512;
    const h = 256;
    const [c, ctx] = makeCanvas(w, h);
    const [e, ectx] = makeCanvas(w, h);

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ectx.fillStyle = '#050608';
    ectx.fillRect(0, 0, w, h);

    // Subtle interior board texture bands
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 78; y < h - 18; y += 28) {
      ctx.fillRect(18, y, w - 36, 1);
    }

    // Outer neon border frame
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ectx.strokeStyle = accentHex;
    ectx.lineWidth = 6;
    ectx.strokeRect(10, 10, w - 20, h - 20);

    // Header banner & divider
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(14, 14, w - 28, 56);
    ctx.fillStyle = accentHex;
    ctx.fillRect(24, 68, w - 48, 3);
    ectx.fillStyle = accentHex;
    ectx.fillRect(24, 68, w - 48, 3);

    const titleFont = '900 30px system-ui, -apple-system, sans-serif';
    ctx.font = titleFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(title.toUpperCase(), w * 0.5, 42, w - 56);

    ectx.font = titleFont;
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';
    ectx.fillStyle = accentHex;
    ectx.fillText(title.toUpperCase(), w * 0.5, 42, w - 56);

    // Item rows (auto-split into 2 columns when > 5 items)
    const twoCols = items.length > 5;
    const rowsPerCol = twoCols ? Math.ceil(items.length / 2) : Math.max(1, items.length);
    const startY = 86;
    const availH = h - startY - 22;
    const rowStep = Math.min(34, availH / rowsPerCol);
    const itemSize = Math.max(14, Math.min(20, Math.floor(rowStep * 0.64)));
    const itemFont = `700 ${itemSize}px system-ui, -apple-system, sans-serif`;

    ctx.font = itemFont;
    ectx.font = itemFont;
    ctx.textBaseline = 'middle';
    ectx.textBaseline = 'middle';

    if (twoCols) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(w * 0.5 - 1, startY, 2, availH);
    }

    for (let i = 0; i < items.length; i++) {
      const col = twoCols ? Math.floor(i / rowsPerCol) : 0;
      const row = twoCols ? i % rowsPerCol : i;
      const leftX = twoCols ? (col === 0 ? 28 : w * 0.5 + 18) : 34;
      const rightX = twoCols ? (col === 0 ? w * 0.5 - 18 : w - 28) : w - 34;
      const colW = rightX - leftX;
      const cy = startY + rowStep * (row + 0.5);

      const raw = items[i].trim();
      const splitMatch = raw.match(/^(.*?)\s*(?:[-·•|]\s*|\s+)(\$[\d.,]+)$/);
      if (splitMatch) {
        const label = splitMatch[1].trim();
        const price = splitMatch[2].trim();
        ctx.textAlign = 'left';
        ectx.textAlign = 'left';
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(label, leftX, cy, colW - 62);
        ectx.fillStyle = 'rgba(241,245,249,0.82)';
        ectx.fillText(label, leftX, cy, colW - 62);

        ctx.textAlign = 'right';
        ectx.textAlign = 'right';
        ctx.fillStyle = accentHex;
        ctx.fillText(price, rightX, cy, 56);
        ectx.fillStyle = accentHex;
        ectx.fillText(price, rightX, cy, 56);
      } else {
        ctx.textAlign = 'left';
        ectx.textAlign = 'left';
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(raw, leftX, cy, colW);
        ectx.fillStyle = 'rgba(241,245,249,0.82)';
        ectx.fillText(raw, leftX, cy, colW);
      }
    }

    const res: StorefrontTextureSet = {
      map: this.configureTexture(c, 1, 1, true, true),
      emissiveMap: this.configureTexture(e, 1, 1, true, true),
    };
    this.menuBoardCache.set(cacheKey, res);
    return res;
  }

  /**
   * Detailed stocked retail shelf texture with varied bottles, jars, boxes, books, and pastry trays.
   */
  public makeShelfGoodsTexture(seed: number, palette: string[]): THREE.CanvasTexture {
    const colors =
      palette.length > 0
        ? palette
        : ['#c2410c', '#0284c7', '#15803d', '#eab308', '#f5f5f4', '#b91c1c', '#7c3aed'];
    const cacheKey = `${seed}|${colors.join(',')}`;
    const cached = this.shelfGoodsCache.get(cacheKey);
    if (cached) return cached;

    const size = 256;
    const rand = seededRandom(seed ^ hashString(colors.join(',')));
    const [c, ctx] = makeCanvas(size, size);

    // Warm dark recessed back panel
    ctx.fillStyle = '#261d17';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 32) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, 0, 2, size);
    }

    const shelves = 4;
    const sh = size / shelves;
    for (let s = 0; s < shelves; s++) {
      const shelfBottom = (s + 1) * sh - 8;
      const shelfTop = s * sh;

      // Ambient shadow directly beneath the upper shelf
      const shGrad = ctx.createLinearGradient(0, shelfTop, 0, shelfTop + 18);
      shGrad.addColorStop(0, 'rgba(0,0,0,0.58)');
      shGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shGrad;
      ctx.fillRect(0, shelfTop, size, 18);

      // Stocked items left-to-right
      let x = 6;
      while (x < size - 14) {
        const gap = 2 + rand() * 4;
        const kind = rand();
        const col = colors[Math.floor(rand() * colors.length)];

        if (kind < 0.28) {
          // Bottle with neck, foil cap, and paper label
          const bw = 9 + rand() * 6;
          const bh = 28 + rand() * 14;
          if (x + bw > size - 4) break;
          ctx.fillStyle = col;
          ctx.fillRect(x, shelfBottom - bh * 0.68, bw, bh * 0.68);
          ctx.fillRect(x + bw * 0.3, shelfBottom - bh, bw * 0.4, bh * 0.36);
          // Cap
          ctx.fillStyle = rand() < 0.5 ? '#d4af37' : '#e2e8f0';
          ctx.fillRect(x + bw * 0.28, shelfBottom - bh - 3, bw * 0.44, 3.5);
          // Label
          ctx.fillStyle = 'rgba(248,244,232,0.88)';
          ctx.fillRect(x + 1.2, shelfBottom - bh * 0.48, bw - 2.4, bh * 0.26);
          // Specular glass highlight
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(x + 1.5, shelfBottom - bh * 0.66, 1.8, bh * 0.64);
          x += bw + gap;
        } else if (kind < 0.54) {
          // Retail carton / box with accent stripe
          const bw = 14 + rand() * 12;
          const bh = 24 + rand() * 20;
          if (x + bw > size - 4) break;
          ctx.fillStyle = col;
          ctx.fillRect(x, shelfBottom - bh, bw, bh);
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          ctx.fillRect(x + 2, shelfBottom - bh * 0.72, bw - 4, 5);
          ctx.fillStyle = 'rgba(0,0,0,0.2)';
          ctx.fillRect(x + bw - 3, shelfBottom - bh, 3, bh);
          x += bw + gap;
        } else if (kind < 0.76) {
          // Stacked jars / canisters
          const bw = 12 + rand() * 7;
          const bh = 16 + rand() * 10;
          if (x + bw > size - 4) break;
          ctx.fillStyle = col;
          ctx.fillRect(x, shelfBottom - bh, bw, bh);
          ctx.fillStyle = '#c8a96e';
          ctx.fillRect(x - 0.5, shelfBottom - bh - 3, bw + 1, 3.5);
          ctx.fillStyle = 'rgba(255,255,255,0.58)';
          ctx.fillRect(x + 2, shelfBottom - bh * 0.62, bw - 4, 6);
          if (rand() < 0.55) {
            ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
            ctx.fillRect(x + 1, shelfBottom - bh * 1.9 - 2, bw - 2, bh * 0.85);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(x + 1, shelfBottom - bh * 1.9 - 5, bw - 2, 3);
          }
          x += bw + gap;
        } else if (kind < 0.9) {
          // Row of upright books with spine bands
          const count = 2 + Math.floor(rand() * 3);
          for (let b = 0; b < count; b++) {
            const bw = 6 + rand() * 4;
            const bh = 28 + rand() * 16;
            if (x + bw > size - 4) break;
            ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
            ctx.fillRect(x, shelfBottom - bh, bw, bh);
            ctx.fillStyle = 'rgba(250,242,210,0.65)';
            ctx.fillRect(x + 1, shelfBottom - bh + 5, bw - 2, 2.5);
            ctx.fillRect(x + 1, shelfBottom - 8, bw - 2, 2);
            x += bw + 1.5;
          }
          x += gap;
        } else {
          // Low bakery/pastry tray
          const tw = 28 + rand() * 14;
          if (x + tw > size - 4) break;
          ctx.fillStyle = '#8b6a48';
          ctx.fillRect(x, shelfBottom - 6, tw, 6);
          ctx.fillStyle = '#d99546';
          for (let px = x + 5; px < x + tw - 5; px += 9) {
            ctx.beginPath();
            ctx.arc(px, shelfBottom - 9, 4.2, Math.PI, 0);
            ctx.fill();
            ctx.fillStyle = '#f2c179';
            ctx.beginPath();
            ctx.arc(px - 1, shelfBottom - 10, 1.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#d99546';
          }
          x += tw + gap;
        }
      }

      // Wooden shelf plank & bright front bevel
      ctx.fillStyle = '#6f4b2d';
      ctx.fillRect(0, shelfBottom, size, 8);
      ctx.fillStyle = '#a47548';
      ctx.fillRect(0, shelfBottom, size, 2.5);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, shelfBottom + 7, size, 1.5);
    }

    const tex = this.configureTexture(c, 1, 1, true);
    this.shelfGoodsCache.set(cacheKey, tex);
    return tex;
  }

  /**
   * Radial spiderweb shattered-glass frost overlay with alpha channel for broken windows & windshields.
   */
  private createShatteredGlassTexture(): THREE.CanvasTexture {
    const size = 256;
    const rand = seededRandom(4591);
    const [c, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;

    // Soft icy frosted bloom radiating around impact point
    const frost = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.44);
    frost.addColorStop(0, 'rgba(235,245,255,0.88)');
    frost.addColorStop(0.18, 'rgba(218,236,248,0.55)');
    frost.addColorStop(0.42, 'rgba(205,228,242,0.22)');
    frost.addColorStop(1, 'rgba(200,224,240,0)');
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, size, size);

    // Jagged radial spiderweb fractures with crisp double refraction edge
    const rays = 15;
    const rayPts: [number, number][][] = [];
    for (let i = 0; i < rays; i++) {
      const baseAngle = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.24;
      const maxR = size * (0.31 + rand() * 0.17);
      const segs = 6;
      const pts: [number, number][] = [[cx, cy]];
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const jitterA = baseAngle + (rand() - 0.5) * 0.16;
        const r = maxR * f;
        pts.push([cx + Math.cos(jitterA) * r, cy + Math.sin(jitterA) * r]);
      }
      rayPts.push(pts);

      // Subtle dark refraction shadow
      ctx.strokeStyle = 'rgba(40,62,82,0.55)';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + 0.8, pts[0][1] + 0.8);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0] + 0.8, pts[s][1] + 0.8);
      ctx.stroke();

      // Crisp bright white-blue fracture line
      ctx.strokeStyle = 'rgba(244,250,255,0.92)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0], pts[s][1]);
      ctx.stroke();

      // Secondary fork on outer branch
      if (rand() < 0.7) {
        const forkBase = pts[2 + Math.floor(rand() * 2)];
        const forkAng = baseAngle + (rand() < 0.5 ? 1 : -1) * (0.35 + rand() * 0.35);
        const forkLen = 18 + rand() * 28;
        ctx.strokeStyle = 'rgba(235,246,255,0.8)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(forkBase[0], forkBase[1]);
        ctx.lineTo(forkBase[0] + Math.cos(forkAng) * forkLen, forkBase[1] + Math.sin(forkAng) * forkLen);
        ctx.stroke();
      }
    }

    // Concentric spiderweb fracture rings connecting adjacent rays
    for (let ring = 1; ring <= 4; ring++) {
      ctx.strokeStyle = ring <= 2 ? 'rgba(245,250,255,0.88)' : 'rgba(225,240,252,0.68)';
      ctx.lineWidth = ring === 1 ? 1.8 : 1.1;
      for (let i = 0; i < rays; i++) {
        if (ring > 2 && rand() < 0.25) continue;
        const a = rayPts[i][ring];
        const b = rayPts[(i + 1) % rays][ring];
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }

    // Dark crushed central pinhole
    ctx.fillStyle = 'rgba(18,24,32,0.86)';
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248,252,255,0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();

    return this.configureTexture(c, 1, 1, true, true);
  }

  /**
   * Metallic pierced bullet-hole decal with dark inner cavity, bevel catchlight halo, and alpha edges.
   */
  private createMetalBulletHoleTexture(): THREE.CanvasTexture {
    const size = 128;
    const rand = seededRandom(4592);
    const [c, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;

    // Outer scorched gunpowder / chipped-paint dusting
    const outer = ctx.createRadialGradient(cx, cy, 8, cx, cy, 52);
    outer.addColorStop(0, 'rgba(14,16,20,0.82)');
    outer.addColorStop(0.42, 'rgba(32,34,38,0.45)');
    outer.addColorStop(0.75, 'rgba(54,56,60,0.16)');
    outer.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, size, size);

    // Jagged bare-metal paint-chip collar
    const lobes = 16;
    ctx.beginPath();
    for (let i = 0; i <= lobes; i++) {
      const a = (i / lobes) * Math.PI * 2;
      const r = 20 + (i % 2 === 0 ? 5 : -2) + rand() * 7;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const metalGrad = ctx.createLinearGradient(cx - 24, cy - 24, cx + 24, cy + 24);
    metalGrad.addColorStop(0, 'rgba(232,238,244,0.96)'); // bright bare steel catchlight
    metalGrad.addColorStop(0.45, 'rgba(156,164,174,0.92)');
    metalGrad.addColorStop(1, 'rgba(64,68,74,0.92)'); // shadowed opposite rim
    ctx.fillStyle = metalGrad;
    ctx.fill();

    // Fine metallic hairline cracks radiating from rim
    ctx.strokeStyle = 'rgba(218,224,232,0.72)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const r0 = 18;
      const r1 = 28 + rand() * 14;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Inner dark chamfered depression ring
    const cavity = ctx.createRadialGradient(cx + 1.5, cy + 1.5, 2, cx, cy, 16);
    cavity.addColorStop(0, 'rgba(4,5,7,1)');
    cavity.addColorStop(0.68, 'rgba(16,18,22,0.98)');
    cavity.addColorStop(1, 'rgba(48,52,58,0.9)');
    ctx.fillStyle = cavity;
    ctx.beginPath();
    ctx.arc(cx, cy, 15.5, 0, Math.PI * 2);
    ctx.fill();

    return this.configureTexture(c, 1, 1, true, true);
  }
}
