import type { VehicleType, WeaponId } from './types';

/**
 * Procedural Web Audio API sound engine.
 * Defers AudioContext creation/resume until first user gesture to avoid browser autoplay warnings.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  public volume = 0.65;

  // Continuous channels
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private skidSource: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;

  private nitroSource: AudioBufferSourceNode | null = null;
  private nitroGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  private rainGain: GainNode | null = null;
  private oceanGain: GainNode | null = null;
  private cityGain: GainNode | null = null;

  private rotorLfo: OscillatorNode | null = null;
  private rotorLfoGain: GainNode | null = null;

  private lastCrashTime = 0;
  private lastFootstepTime = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(2.5);
      this.setupContinuousLoops();
    } catch {
      this.ctx = null;
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupContinuousLoops(): void {
    const ctx = this.ctx!;
    const master = this.masterGain!;

    // Engine synth
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc2 = ctx.createOscillator();
    this.engineFilter = ctx.createBiquadFilter();
    this.engineGain = ctx.createGain();

    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'triangle';
    this.engineOsc1.frequency.value = 65;
    this.engineOsc2.frequency.value = 130;

    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.4;

    this.engineGain.gain.value = 0;

    this.rotorLfo = ctx.createOscillator();
    this.rotorLfo.frequency.value = 12;
    this.rotorLfoGain = ctx.createGain();
    this.rotorLfoGain.gain.value = 0;
    this.rotorLfo.connect(this.rotorLfoGain);
    this.rotorLfoGain.connect(this.engineFilter.frequency);

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(master);

    this.engineOsc1.start();
    this.engineOsc2.start();
    this.rotorLfo.start();

    // Tire skid
    this.skidSource = ctx.createBufferSource();
    this.skidSource.buffer = this.noiseBuffer;
    this.skidSource.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1350;
    this.skidFilter.Q.value = 4.2;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(master);
    this.skidSource.start();

    // Nitro whoosh
    this.nitroSource = ctx.createBufferSource();
    this.nitroSource.buffer = this.noiseBuffer;
    this.nitroSource.loop = true;
    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 420;
    nitroFilter.Q.value = 0.9;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    this.nitroSource.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(master);
    this.nitroSource.start();

    // Siren
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.value = 980;
    sirenFilter.Q.value = 1.8;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(master);
    this.sirenOsc.start();

    // Rain ambience
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1800;
    rainFilter.Q.value = 0.55;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(master);
    rainSrc.start();

    // Ocean surf ambience
    const oceanSrc = ctx.createBufferSource();
    oceanSrc.buffer = this.noiseBuffer;
    oceanSrc.loop = true;
    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 280;
    this.oceanGain = ctx.createGain();
    this.oceanGain.gain.value = 0;
    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(master);
    oceanSrc.start();

    // Subtle city bed
    const citySrc = ctx.createBufferSource();
    citySrc.buffer = this.noiseBuffer;
    citySrc.loop = true;
    const cityFilter = ctx.createBiquadFilter();
    cityFilter.type = 'lowpass';
    cityFilter.frequency.value = 140;
    this.cityGain = ctx.createGain();
    this.cityGain.gain.value = 0.04;
    citySrc.connect(cityFilter);
    cityFilter.connect(this.cityGain);
    this.cityGain.connect(master);
    citySrc.start();
  }

  public updateContinuous(
    dt: number,
    opts: {
      inVehicle: boolean;
      vehicleType: VehicleType | null;
      rpm: number;
      throttle: number;
      skid: number;
      nitro: boolean;
      sirenLevel: number; // 0..1
      rainIntensity: number;
      wetness: number;
      oceanProximity: number; // 0..1
    }
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (opts.inVehicle && opts.vehicleType) {
      const rpm = Math.max(0, Math.min(1, opts.rpm));
      if (opts.vehicleType === 'helicopter') {
        const base = 36 + rpm * 24;
        this.engineOsc1!.frequency.setTargetAtTime(base, t, 0.08);
        this.engineOsc2!.frequency.setTargetAtTime(base * 2.5, t, 0.08);
        this.engineFilter!.frequency.setTargetAtTime(180 + rpm * 340, t, 0.08);
        this.rotorLfo!.frequency.setTargetAtTime(4 + rpm * 14, t, 0.08);
        this.rotorLfoGain!.gain.setTargetAtTime(140 * rpm, t, 0.08);
        this.engineGain!.gain.setTargetAtTime(0.06 + rpm * 0.14, t, 0.08);
      } else {
        const pitchMap: Record<string, [number, number]> = {
          supercar: [68, 225],
          muscle: [46, 155],
          police: [56, 175],
          suv: [42, 130],
          motorcycle: [82, 290],
        };
        const [lo, hi] = pitchMap[opts.vehicleType] ?? [55, 175];
        const freq = lo + rpm * (hi - lo);
        this.engineOsc1!.frequency.setTargetAtTime(freq, t, 0.04);
        this.engineOsc2!.frequency.setTargetAtTime(freq * (opts.vehicleType === 'muscle' ? 1.5 : 2.0), t, 0.04);
        this.engineFilter!.frequency.setTargetAtTime(220 + rpm * 950 + opts.throttle * 350, t, 0.05);
        this.rotorLfoGain!.gain.setTargetAtTime(0, t, 0.05);
        this.engineGain!.gain.setTargetAtTime(0.065 + rpm * 0.085 + opts.throttle * 0.04, t, 0.05);
      }
      const skidTarget = Math.min(1, opts.skid) * (opts.wetness > 0.35 ? 0.09 : 0.13);
      this.skidFilter!.frequency.setTargetAtTime(opts.wetness > 0.35 ? 900 : 1450, t, 0.06);
      this.skidGain!.gain.setTargetAtTime(skidTarget, t, 0.04);
      this.nitroGain!.gain.setTargetAtTime(opts.nitro ? 0.19 : 0, t, 0.06);
    } else {
      this.engineGain!.gain.setTargetAtTime(0, t, 0.08);
      this.skidGain!.gain.setTargetAtTime(0, t, 0.05);
      this.nitroGain!.gain.setTargetAtTime(0, t, 0.05);
      this.rotorLfoGain!.gain.setTargetAtTime(0, t, 0.05);
    }

    // Siren wail
    if (opts.sirenLevel > 0.01) {
      this.sirenPhase += dt * 1.45;
      const wail = 660 + Math.sin(this.sirenPhase * Math.PI * 2) * 260;
      this.sirenOsc!.frequency.setTargetAtTime(wail, t, 0.03);
      this.sirenGain!.gain.setTargetAtTime(Math.min(1, opts.sirenLevel) * 0.11, t, 0.06);
    } else {
      this.sirenGain!.gain.setTargetAtTime(0, t, 0.08);
    }

    // Ambience
    this.rainGain!.gain.setTargetAtTime(opts.rainIntensity * 0.18, t, 0.25);
    const waveMod = 0.72 + 0.28 * Math.sin(t * 0.55);
    this.oceanGain!.gain.setTargetAtTime(opts.oceanProximity * 0.2 * waveMod, t, 0.25);
    this.cityGain!.gain.setTargetAtTime(0.035 * (1 - opts.oceanProximity * 0.5), t, 0.3);
  }

  public playGunshot(weaponId: WeaponId, volumeScale = 1): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (weaponId === 'sticky') {
      // Soft throw whoosh
      this.playNoiseBurst(0.11, 700, 1.0, 0.14 * volumeScale);
      return;
    }

    if (weaponId === 'rpg') {
      // Rocket launch whoosh + ignition thump
      this.playNoiseBurst(0.65, 520, 0.65, 0.42 * volumeScale);
      this.playToneSweep(150, 38, 0.28, 'sine', 0.38 * volumeScale);
      return;
    }

    const params: Record<string, { dur: number; freq: number; q: number; gain: number; punch: number }> = {
      pistol: { dur: 0.14, freq: 1450, q: 0.9, gain: 0.28, punch: 180 },
      pdw: { dur: 0.095, freq: 1950, q: 1.1, gain: 0.2, punch: 210 },
      carbine: { dur: 0.13, freq: 1300, q: 0.85, gain: 0.27, punch: 165 },
      sniper: { dur: 0.38, freq: 720, q: 0.65, gain: 0.48, punch: 110 },
      shotgun: { dur: 0.28, freq: 860, q: 0.6, gain: 0.42, punch: 120 },
      minigun: { dur: 0.08, freq: 1600, q: 1.2, gain: 0.19, punch: 150 },
    };
    const p = params[weaponId] ?? params.carbine;

    this.playNoiseBurst(p.dur, p.freq * (0.92 + Math.random() * 0.16), p.q, p.gain * volumeScale);
    this.playToneSweep(p.punch, 36, Math.min(0.18, p.dur * 0.9), 'triangle', p.gain * 0.85 * volumeScale);
    if (weaponId === 'sniper' || weaponId === 'shotgun') {
      // Distant echo tail
      setTimeout(() => {
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.playNoiseBurst(0.32, 420, 0.7, p.gain * 0.28 * volumeScale);
        }
      }, 95);
    }
    void t;
  }

  public playExplosion(distance = 0): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const atten = 1 / (1 + distance * 0.014);
    if (atten < 0.04) return;
    this.playToneSweep(115, 22, 0.85, 'sine', 0.68 * atten);
    this.playNoiseBurst(1.15, 340, 0.5, 0.58 * atten);
    this.playNoiseBurst(0.42, 1200, 0.8, 0.28 * atten);
  }

  public playCrash(intensity: number): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (now - this.lastCrashTime < 90) return;
    this.lastCrashTime = now;
    const k = Math.max(0.08, Math.min(1, intensity));
    this.playNoiseBurst(0.24 + k * 0.22, 620 + k * 500, 0.9, 0.34 * k);
    this.playToneSweep(190 + k * 140, 48, 0.22, 'square', 0.14 * k);
  }

  public playGlassShatter(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    this.playNoiseBurst(0.22, 4200, 1.4, 0.19);
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.playToneSweep(2800 + Math.random() * 2600, 1800, 0.09, 'sine', 0.055);
        }
      }, i * 32);
    }
  }

  public playBeep(freq = 1600, dur = 0.06, gain = 0.08): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    this.playToneSweep(freq, freq, dur, 'sine', gain);
  }

  public playHorn(): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    this.playToneSweep(415, 412, 0.28, 'sawtooth', 0.09);
    this.playToneSweep(523, 520, 0.28, 'sawtooth', 0.09);
  }

  public playThunder(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    this.playNoiseBurst(2.4, 150, 0.65, 0.42);
    this.playToneSweep(72, 26, 1.8, 'sine', 0.3);
  }

  public playFootstep(sprinting: boolean): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = performance.now();
    const minInterval = sprinting ? 270 : 410;
    if (now - this.lastFootstepTime < minInterval) return;
    this.lastFootstepTime = now;
    this.playNoiseBurst(0.055, 380 + Math.random() * 140, 1.2, sprinting ? 0.055 : 0.03);
  }

  public playJump(superJump: boolean): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    this.playToneSweep(superJump ? 140 : 120, superJump ? 520 : 210, superJump ? 0.26 : 0.1, 'sine', superJump ? 0.16 : 0.06);
    if (superJump) this.playNoiseBurst(0.24, 620, 0.8, 0.14);
  }

  public playUiTick(pitch = 920): void {
    this.playBeep(pitch, 0.035, 0.05);
  }

  /**
   * Metallic dual-harmonic railroad crossing bell (attenuated by listener distance).
   */
  public playCrossingBell(volume = 0.5): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const g = Math.max(0, Math.min(1, volume)) * 0.14;
    if (g < 0.004) return;
    this.playToneSweep(1175, 1168, 0.28, 'triangle', g);
    this.playToneSweep(2350, 2338, 0.22, 'sine', g * 0.55);
    this.playToneSweep(3136, 3120, 0.14, 'sine', g * 0.28);
  }

  private playNoiseBurst(dur: number, freq: number, q: number, gainPeak: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain!);
    src.start(t, Math.random() * 0.8, dur + 0.04);
  }

  private playToneSweep(
    fStart: number,
    fEnd: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number
  ): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, fEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }
}
