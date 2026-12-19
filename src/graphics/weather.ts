import * as THREE from 'three';
import type { SoundEngine } from '../core/audio';
import type { TextureLibrary } from '../core/textures';
import type { EnvironmentState, WeatherType } from '../core/types';
import type { SkyAtmosphere } from './sky';

interface WeatherTargets {
  rain: number;
  cloud: number;
  wetTarget: number;
}

const WEATHER_PRESETS: Record<WeatherType, WeatherTargets> = {
  clear: { rain: 0.0, cloud: 0.22, wetTarget: 0.0 },
  overcast: { rain: 0.0, cloud: 0.82, wetTarget: 0.18 },
  wet: { rain: 0.0, cloud: 0.42, wetTarget: 0.92 },
  rain: { rain: 0.72, cloud: 0.88, wetTarget: 0.96 },
  storm: { rain: 1.0, cloud: 0.98, wetTarget: 1.0 },
};

const WEATHER_CYCLE: WeatherType[] = ['clear', 'overcast', 'rain', 'wet', 'clear', 'storm', 'wet'];

export class WeatherSystem {
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainSpeeds: Float32Array;
  private rainMat: THREE.LineBasicMaterial;
  private readonly dropCount = 1600;
  private readonly boxSize = 72;
  private readonly boxHeight = 36;

  private lastBakedWetness = -1;
  private lastNightFactor = 0;
  private lightningTimer = 7;
  private autoWeatherTimer = 95;
  private cycleIdx = 0;

  // Dynamic road/ground materials that respond to wetness with clearcoat reflections
  public wetMaterials: THREE.MeshPhysicalMaterial[] = [];

  constructor(private scene: THREE.Scene, private textures: TextureLibrary) {
    this.rainPositions = new Float32Array(this.dropCount * 2 * 3);
    this.rainSpeeds = new Float32Array(this.dropCount);
    for (let i = 0; i < this.dropCount; i++) {
      const x = (Math.random() - 0.5) * this.boxSize;
      const y = Math.random() * this.boxHeight;
      const z = (Math.random() - 0.5) * this.boxSize;
      this.rainSpeeds[i] = 36 + Math.random() * 18;
      this.setDrop(i, x, y, z, 0.95);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe3ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.rainLines = new THREE.LineSegments(geo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  private setDrop(i: number, x: number, y: number, z: number, len: number): void {
    const idx = i * 6;
    this.rainPositions[idx] = x;
    this.rainPositions[idx + 1] = y;
    this.rainPositions[idx + 2] = z;
    this.rainPositions[idx + 3] = x + 0.16;
    this.rainPositions[idx + 4] = y - len;
    this.rainPositions[idx + 5] = z + 0.08;
  }

  public applyPresetInstant(env: EnvironmentState, weather: WeatherType): void {
    env.weather = weather;
    const t = WEATHER_PRESETS[weather];
    env.rainIntensity = t.rain;
    env.cloudCover = t.cloud;
    env.wetness = t.wetTarget;
    this.syncWetMaterials(env.wetness, true, this.lastNightFactor);
  }

  public update(
    dt: number,
    env: EnvironmentState,
    focusPos: THREE.Vector3,
    sky: SkyAtmosphere,
    audio: SoundEngine
  ): void {
    // Dynamic weather progression
    if (env.autoWeather) {
      this.autoWeatherTimer -= dt;
      if (this.autoWeatherTimer <= 0) {
        this.cycleIdx = (this.cycleIdx + 1) % WEATHER_CYCLE.length;
        env.weather = WEATHER_CYCLE[this.cycleIdx];
        this.autoWeatherTimer = env.weather === 'clear' ? 110 : 55;
      }
    }

    const target = WEATHER_PRESETS[env.weather];
    const rate = dt * 0.22;
    env.rainIntensity = THREE.MathUtils.lerp(env.rainIntensity, target.rain, Math.min(1, rate * 1.6));
    env.cloudCover = THREE.MathUtils.lerp(env.cloudCover, target.cloud, Math.min(1, rate));

    // Roads get wet quickly during rain and dry slowly afterward for post-rain reflections!
    const wetRate = env.rainIntensity > 0.05 ? dt * 0.09 : dt * 0.014;
    if (env.weather === 'wet') {
      env.wetness = THREE.MathUtils.lerp(env.wetness, target.wetTarget, Math.min(1, dt * 0.35));
    } else {
      env.wetness = THREE.MathUtils.lerp(env.wetness, target.wetTarget, Math.min(1, wetRate));
    }

    this.lastNightFactor = sky.nightFactor;
    this.syncWetMaterials(env.wetness, false, sky.nightFactor);

    // Animate rain streaks around camera/player
    if (env.rainIntensity > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity = Math.min(0.46, env.rainIntensity * 0.44);
      const half = this.boxSize * 0.5;
      const windX = env.weather === 'storm' ? 6.5 : 2.2;
      const len = 0.85 + env.rainIntensity * 0.75;

      for (let i = 0; i < this.dropCount; i++) {
        const idx = i * 6;
        let x = this.rainPositions[idx] + windX * dt;
        let y = this.rainPositions[idx + 1] - this.rainSpeeds[i] * dt;
        let z = this.rainPositions[idx + 2] + 1.2 * dt;

        if (y < focusPos.y - 2) {
          y = focusPos.y + this.boxHeight * (0.65 + Math.random() * 0.4);
          x = focusPos.x + (Math.random() - 0.5) * this.boxSize;
          z = focusPos.z + (Math.random() - 0.5) * this.boxSize;
        } else {
          if (x < focusPos.x - half) x += this.boxSize;
          if (x > focusPos.x + half) x -= this.boxSize;
          if (z < focusPos.z - half) z += this.boxSize;
          if (z > focusPos.z + half) z -= this.boxSize;
        }
        this.setDrop(i, x, y, z, len);
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // Lightning during storm
    if (env.weather === 'storm' && env.rainIntensity > 0.65) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 7 + Math.random() * 14;
        sky.triggerLightning(0.95);
        setTimeout(() => {
          audio.playThunder();
        }, 450 + Math.random() * 900);
      }
    }
  }

  private syncWetMaterials(wetness: number, force: boolean, nightFactor = 0): void {
    const w = Math.max(0, Math.min(1, wetness));
    const nf = Math.max(0, Math.min(1, nightFactor));
    const clearcoatScale = THREE.MathUtils.lerp(0.92, 0.62, nf);
    const wetClearcoatRough = THREE.MathUtils.lerp(0.05, 0.12, nf);
    const wetEnvIntensity = THREE.MathUtils.lerp(1.65, 0.85, nf);
    for (const mat of this.wetMaterials) {
      mat.clearcoat = w * clearcoatScale;
      mat.clearcoatRoughness = THREE.MathUtils.lerp(0.45, wetClearcoatRough, w);
      mat.envMapIntensity = THREE.MathUtils.lerp(0.55, wetEnvIntensity, w);
      // Wet asphalt darkens slightly for high-contrast reflections
      const tint = THREE.MathUtils.lerp(1.0, 0.56, w);
      mat.color.setRGB(tint, tint, tint * (1 + w * 0.04));
      mat.roughness = THREE.MathUtils.lerp(0.96, 0.42, w);
    }
    if (force || Math.abs(w - this.lastBakedWetness) >= 0.08) {
      this.textures.updateRoadWetness(w);
      this.lastBakedWetness = w;
    }
  }
}
