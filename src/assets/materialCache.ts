import * as THREE from 'three';

function q(value: number, precision = 3): string {
  return value.toFixed(precision);
}

/**
 * Shared material and geometry cache for Phase 2 vehicles, aircraft, boats, and characters.
 * Minimizes shader permutations and buffer allocations across hardware tiers (Intel HD 6000 -> Ultra).
 */
export class SharedAssetCache {
  private readonly paintMaterials = new Map<string, THREE.MeshPhysicalMaterial>();
  private readonly glassMaterials = new Map<string, THREE.MeshPhysicalMaterial>();
  private readonly metalMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly emissiveMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly skinMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly fabricMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private rubberMaterial: THREE.MeshStandardMaterial | null = null;

  private readonly boxGeos = new Map<string, THREE.BoxGeometry>();
  private readonly cylinderGeos = new Map<string, THREE.CylinderGeometry>();
  private readonly sphereGeos = new Map<string, THREE.SphereGeometry>();
  private readonly capsuleGeos = new Map<string, THREE.CapsuleGeometry>();

  getPaint(hex: number, roughness = 0.24, clearcoat = 0.85): THREE.MeshPhysicalMaterial {
    const key = `${hex}_${q(roughness, 2)}_${q(clearcoat, 2)}`;
    let mat = this.paintMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        metalness: 0.42,
        roughness,
        clearcoat,
        clearcoatRoughness: 0.14,
      });
      this.paintMaterials.set(key, mat);
    }
    return mat;
  }

  getGlass(hex = 0x162432, opacity = 0.56): THREE.MeshPhysicalMaterial {
    const key = `${hex}_${q(opacity, 2)}`;
    let mat = this.glassMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        metalness: 0.12,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      this.glassMaterials.set(key, mat);
    }
    return mat;
  }

  getMetal(hex: number, roughness = 0.3, metalness = 0.85): THREE.MeshStandardMaterial {
    const key = `${hex}_${q(roughness, 2)}_${q(metalness, 2)}`;
    let mat = this.metalMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness,
        metalness,
      });
      this.metalMaterials.set(key, mat);
    }
    return mat;
  }

  getRubber(): THREE.MeshStandardMaterial {
    if (!this.rubberMaterial) {
      this.rubberMaterial = new THREE.MeshStandardMaterial({
        color: 0x1a1c1f,
        roughness: 0.9,
        metalness: 0.04,
      });
    }
    return this.rubberMaterial;
  }

  getEmissive(hex: number, intensity = 1.0): THREE.MeshBasicMaterial {
    const key = `${hex}_${q(intensity, 2)}`;
    let mat = this.emissiveMaterials.get(key);
    if (!mat) {
      const color = new THREE.Color(hex);
      if (intensity !== 1.0) {
        color.multiplyScalar(intensity);
      }
      mat = new THREE.MeshBasicMaterial({
        color,
        toneMapped: false,
      });
      this.emissiveMaterials.set(key, mat);
    }
    return mat;
  }

  getSkin(hex: number): THREE.MeshStandardMaterial {
    const key = `${hex}`;
    let mat = this.skinMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.62,
        metalness: 0.02,
      });
      this.skinMaterials.set(key, mat);
    }
    return mat;
  }

  getFabric(hex: number, roughness = 0.84): THREE.MeshStandardMaterial {
    const key = `${hex}_${q(roughness, 2)}`;
    let mat = this.fabricMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness,
        metalness: 0.02,
      });
      this.fabricMaterials.set(key, mat);
    }
    return mat;
  }

  getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${q(w)}_${q(h)}_${q(d)}`;
    let geo = this.boxGeos.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.boxGeos.set(key, geo);
    }
    return geo;
  }

  getCylinderGeo(rTop: number, rBot: number, h: number, segs = 12): THREE.CylinderGeometry {
    const key = `${q(rTop)}_${q(rBot)}_${q(h)}_${segs}`;
    let geo = this.cylinderGeos.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
      this.cylinderGeos.set(key, geo);
    }
    return geo;
  }

  getSphereGeo(r: number, wSegs = 12, hSegs = 10): THREE.SphereGeometry {
    const key = `${q(r)}_${wSegs}_${hSegs}`;
    let geo = this.sphereGeos.get(key);
    if (!geo) {
      geo = new THREE.SphereGeometry(r, wSegs, hSegs);
      this.sphereGeos.set(key, geo);
    }
    return geo;
  }

  getCapsuleGeo(r: number, len: number, capSegs = 6, radSegs = 10): THREE.CapsuleGeometry {
    const key = `${q(r)}_${q(len)}_${capSegs}_${radSegs}`;
    let geo = this.capsuleGeos.get(key);
    if (!geo) {
      geo = new THREE.CapsuleGeometry(r, len, capSegs, radSegs);
      this.capsuleGeos.set(key, geo);
    }
    return geo;
  }

  getStats(): { materials: number; geometries: number } {
    const materials =
      this.paintMaterials.size +
      this.glassMaterials.size +
      this.metalMaterials.size +
      this.emissiveMaterials.size +
      this.skinMaterials.size +
      this.fabricMaterials.size +
      (this.rubberMaterial ? 1 : 0);
    const geometries =
      this.boxGeos.size +
      this.cylinderGeos.size +
      this.sphereGeos.size +
      this.capsuleGeos.size;
    return { materials, geometries };
  }

  dispose(): void {
    for (const m of this.paintMaterials.values()) m.dispose();
    for (const m of this.glassMaterials.values()) m.dispose();
    for (const m of this.metalMaterials.values()) m.dispose();
    for (const m of this.emissiveMaterials.values()) m.dispose();
    for (const m of this.skinMaterials.values()) m.dispose();
    for (const m of this.fabricMaterials.values()) m.dispose();
    this.rubberMaterial?.dispose();
    this.rubberMaterial = null;

    this.paintMaterials.clear();
    this.glassMaterials.clear();
    this.metalMaterials.clear();
    this.emissiveMaterials.clear();
    this.skinMaterials.clear();
    this.fabricMaterials.clear();

    for (const g of this.boxGeos.values()) g.dispose();
    for (const g of this.cylinderGeos.values()) g.dispose();
    for (const g of this.sphereGeos.values()) g.dispose();
    for (const g of this.capsuleGeos.values()) g.dispose();

    this.boxGeos.clear();
    this.cylinderGeos.clear();
    this.sphereGeos.clear();
    this.capsuleGeos.clear();
  }
}

export const sharedAssetCache = new SharedAssetCache();
