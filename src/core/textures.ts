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

  private maxSupportedAniso: number;
  private anisotropy: number;
  private trackedTextures: THREE.CanvasTexture[] = [];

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
  }

  private configureTexture(
    canvas: HTMLCanvasElement,
    repeatX = 1,
    repeatY = 1,
    srgb = true
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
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

    return {
      map: this.configureTexture(c, 1, 1, true),
      emissiveMap: this.configureTexture(e, 1, 1, true),
    };
  }

  public makeAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 128);
    const stripes = 8;
    const sw = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw, 128);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 114, 256, 14);
    return this.configureTexture(c, 1, 1, true);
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

  private createWaterNormal(): THREE.CanvasTexture {
    const size = 256;
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const dx =
          Math.cos(u * 4 + v * 2) * 0.35 +
          Math.cos(u * 9 - v * 5) * 0.2 +
          Math.cos(u * 15 + v * 11) * 0.12;
        const dy =
          Math.sin(v * 5 - u * 3) * 0.35 +
          Math.sin(v * 11 + u * 6) * 0.2 +
          Math.sin(v * 17 - u * 13) * 0.12;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round((dx * 0.5 + 0.5) * 255);
        img.data[idx + 1] = Math.round((dy * 0.5 + 0.5) * 255);
        img.data[idx + 2] = 240;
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
    return this.configureTexture(c, 1, 1, true);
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
    return this.configureTexture(c, 1, 1, true);
  }
}
