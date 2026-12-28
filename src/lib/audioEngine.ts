import type { AudioChannelId, AudioMixState, BinauralMode } from '../types/solstice';

export interface SoundPreset {
  id: string;
  label: string;
  subtitle: string;
  binauralMode: BinauralMode;
  channels: Record<AudioChannelId, number>;
}

export const SOUND_PRESETS: SoundPreset[] = [
  {
    id: 'night-rain',
    label: 'Mưa đêm',
    subtitle: 'Mưa kính + đĩa than ấm',
    binauralMode: 'alpha',
    channels: { rain: 72, binaural: 24, cafe: 0, vinyl: 38 },
  },
  {
    id: 'deep-lock',
    label: 'Tập trung sâu',
    subtitle: 'Sóng Beta 14Hz + mưa nhẹ',
    binauralMode: 'beta',
    channels: { rain: 34, binaural: 68, cafe: 0, vinyl: 16 },
  },
  {
    id: 'morning-cafe',
    label: 'Quán sáng',
    subtitle: 'Không gian quán + đĩa than',
    binauralMode: 'alpha',
    channels: { rain: 15, binaural: 20, cafe: 66, vinyl: 30 },
  },
  {
    id: 'analog-study',
    label: 'Phòng thu',
    subtitle: 'Theta 6Hz + analog vinyl',
    binauralMode: 'theta',
    channels: { rain: 20, binaural: 54, cafe: 28, vinyl: 56 },
  },
];

const BINAURAL_BEAT_HZ: Record<BinauralMode, number> = {
  theta: 6,
  alpha: 10,
  beta: 14,
};

type AudioContextConstructor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    // Cross-fade loop boundary (1024 samples) to prevent seam clicks
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[i] = out[i] * t + out[length - fade + i] * (1 - t);
    }
  }
  return buffer;
}

function createBrownNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.022 * white) / 1.022;
      out[i] = last * 1.45;
    }
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[i] = out[i] * t + out[length - fade + i] * (1 - t);
    }
  }
  return buffer;
}

function createVinylGrooveBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const platterCycles = Math.max(1, Math.round(42 * seconds));

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let rumble = 0;
    let crackleEnv = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const white = Math.random() * 2 - 1;
      rumble = 0.996 * rumble + 0.004 * white;
      const motorWow = Math.sin(2 * Math.PI * platterCycles * progress) * 0.011;

      if (Math.random() < 0.0014) {
        crackleEnv = 0.25 + Math.random() * 0.55;
      }
      crackleEnv *= 0.92;
      const dustPop = (Math.random() * 2 - 1) * crackleEnv;
      const tapeHiss = white * 0.017;

      out[i] = rumble * 0.42 + motorWow + tapeHiss + dustPop * 0.34;
    }
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[i] = out[i] * t + out[length - fade + i] * (1 - t);
    }
  }
  return buffer;
}

export class SolsticeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private channelGains: Partial<Record<AudioChannelId, GainNode>> = {};
  private binauralRightOsc: OscillatorNode | null = null;
  private dropletTimer: number | null = null;
  private currentMix: AudioMixState | null = null;
  private timeDomainBuf: Uint8Array<ArrayBuffer> | null = null;
  private freqDomainBuf: Uint8Array<ArrayBuffer> | null = null;

  public isInitialized(): boolean {
    return this.ctx !== null;
  }

  public isTactileEnabled(): boolean {
    return this.currentMix ? this.currentMix.tactileClicks : true;
  }

  private ensureGraph(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;

    const ctx = new Ctor();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.82;

    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.masterGain = masterGain;
    this.analyser = analyser;
    this.timeDomainBuf = new Uint8Array(analyser.frequencyBinCount);
    this.freqDomainBuf = new Uint8Array(analyser.frequencyBinCount);

    this.setupRainChannel(ctx, masterGain);
    this.setupBinauralChannel(ctx, masterGain);
    this.setupCafeChannel(ctx, masterGain);
    this.setupVinylChannel(ctx, masterGain);

    this.startMicroTextureScheduler();
    return ctx;
  }

  private setupRainChannel(ctx: AudioContext, destination: AudioNode): void {
    const gain = ctx.createGain();
    gain.gain.value = 0;

    const src = ctx.createBufferSource();
    src.buffer = createPinkNoiseBuffer(ctx, 4.3);
    src.loop = true;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 280;

    const glassLowpass = ctx.createBiquadFilter();
    glassLowpass.type = 'lowpass';
    glassLowpass.frequency.value = 1650;
    glassLowpass.Q.value = 0.7;

    src.connect(highpass);
    highpass.connect(glassLowpass);
    glassLowpass.connect(gain);
    gain.connect(destination);
    src.start();

    this.channelGains.rain = gain;
  }

  private setupBinauralChannel(ctx: AudioContext, destination: AudioNode): void {
    const gain = ctx.createGain();
    gain.gain.value = 0;

    const carrierHz = 180;
    const leftOsc = ctx.createOscillator();
    leftOsc.type = 'sine';
    leftOsc.frequency.value = carrierHz;

    const rightOsc = ctx.createOscillator();
    rightOsc.type = 'sine';
    rightOsc.frequency.value = carrierHz + BINAURAL_BEAT_HZ.beta;
    this.binauralRightOsc = rightOsc;

    const warmSub = ctx.createOscillator();
    warmSub.type = 'triangle';
    warmSub.frequency.value = 90;

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.value = 190;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.14;

    const oscGainL = ctx.createGain();
    oscGainL.gain.value = 0.22;
    const oscGainR = ctx.createGain();
    oscGainR.gain.value = 0.22;

    if (typeof ctx.createStereoPanner === 'function') {
      const panL = ctx.createStereoPanner();
      panL.pan.value = -1;
      const panR = ctx.createStereoPanner();
      panR.pan.value = 1;

      leftOsc.connect(oscGainL);
      oscGainL.connect(panL);
      panL.connect(gain);

      rightOsc.connect(oscGainR);
      oscGainR.connect(panR);
      panR.connect(gain);
    } else {
      leftOsc.connect(oscGainL);
      oscGainL.connect(gain);
      rightOsc.connect(oscGainR);
      oscGainR.connect(gain);
    }

    warmSub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(gain);

    gain.connect(destination);

    leftOsc.start();
    rightOsc.start();
    warmSub.start();

    this.channelGains.binaural = gain;
  }

  private setupCafeChannel(ctx: AudioContext, destination: AudioNode): void {
    const gain = ctx.createGain();
    gain.gain.value = 0;

    const src = ctx.createBufferSource();
    src.buffer = createBrownNoiseBuffer(ctx, 4.7);
    src.loop = true;

    const formantA = ctx.createBiquadFilter();
    formantA.type = 'bandpass';
    formantA.frequency.value = 430;
    formantA.Q.value = 1.6;

    const formantB = ctx.createBiquadFilter();
    formantB.type = 'bandpass';
    formantB.frequency.value = 980;
    formantB.Q.value = 2.1;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.23;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 140;
    lfo.connect(lfoDepth);
    lfoDepth.connect(formantB.frequency);
    lfo.start();

    const mixBus = ctx.createGain();
    mixBus.gain.value = 0.85;

    src.connect(formantA);
    src.connect(formantB);
    formantA.connect(mixBus);
    formantB.connect(mixBus);
    mixBus.connect(gain);
    gain.connect(destination);
    src.start();

    this.channelGains.cafe = gain;
  }

  private setupVinylChannel(ctx: AudioContext, destination: AudioNode): void {
    const gain = ctx.createGain();
    gain.gain.value = 0;

    const src = ctx.createBufferSource();
    src.buffer = createVinylGrooveBuffer(ctx, 5.3);
    src.loop = true;

    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'lowpass';
    warmShelf.frequency.value = 3900;

    src.connect(warmShelf);
    warmShelf.connect(gain);
    gain.connect(destination);
    src.start();

    this.channelGains.vinyl = gain;
  }

  private startMicroTextureScheduler(): void {
    if (typeof window === 'undefined' || this.dropletTimer !== null) return;
    this.dropletTimer = window.setInterval(() => {
      const ctx = this.ctx;
      const mix = this.currentMix;
      if (!ctx || !mix || !mix.isPlaying || ctx.state !== 'running') return;

      const rainLevel = mix.channels.rain / 100;
      if (rainLevel > 0.08 && this.channelGains.rain && Math.random() < rainLevel * 0.65) {
        this.triggerGlassDroplet(ctx, this.channelGains.rain, rainLevel);
      }

      const cafeLevel = mix.channels.cafe / 100;
      if (cafeLevel > 0.15 && this.channelGains.cafe && Math.random() < cafeLevel * 0.12) {
        this.triggerCeramicClink(ctx, this.channelGains.cafe, cafeLevel);
      }
    }, 220);
  }

  private triggerGlassDroplet(ctx: AudioContext, target: AudioNode, level: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const baseFreq = 1250 + Math.random() * 1950;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, now + 0.032);

    const amp = (0.015 + Math.random() * 0.03) * level;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    osc.connect(env);
    env.connect(target);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.042);
  }

  private triggerCeramicClink(ctx: AudioContext, target: AudioNode, level: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const freq = 2100 + Math.random() * 750;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const amp = 0.012 * level;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(env);
    env.connect(target);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public syncMix(mix: AudioMixState, fromUserGesture = false): void {
    this.currentMix = mix;
    if (!mix.isPlaying && !this.ctx && !fromUserGesture) {
      return;
    }

    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain) return;

    if (mix.isPlaying && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const targetMaster = mix.isPlaying ? Math.max(0, Math.min(1, mix.masterVolume / 100)) * 0.85 : 0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.06);

    const channels: AudioChannelId[] = ['rain', 'binaural', 'cafe', 'vinyl'];
    for (const id of channels) {
      const node = this.channelGains[id];
      if (node) {
        const norm = Math.max(0, Math.min(1, mix.channels[id] / 100));
        // Equal-power perceptual taper
        const shaped = norm * norm;
        node.gain.setTargetAtTime(shaped, now, 0.05);
      }
    }

    if (this.binauralRightOsc) {
      const beatHz = BINAURAL_BEAT_HZ[mix.binauralMode];
      this.binauralRightOsc.frequency.setTargetAtTime(180 + beatHz, now, 0.08);
    }
  }

  public playDetentClick(strength = 0.5, pitchScale = 1): void {
    if (this.currentMix && !this.currentMix.tactileClicks) return;
    const ctx = this.ensureGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const clampedPitch = Math.max(0.65, Math.min(1.6, pitchScale));
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450 * clampedPitch, now);
    osc.frequency.exponentialRampToValueAtTime(340 * clampedPitch, now + 0.009);

    const peak = Math.max(0.01, Math.min(0.095, 0.048 * strength));
    env.gain.setValueAtTime(peak, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.014);
  }

  public playCompletionChime(): void {
    const ctx = this.ensureGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const notes = [
      { freq: 528, gain: 0.11, delay: 0 },
      { freq: 792, gain: 0.1, delay: 0.14 },
      { freq: 1056, gain: 0.055, delay: 0.28 },
    ];
    notes.forEach(({ freq, gain, delay }) => {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(gain, start + 0.016);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.78);

      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.82);
    });
  }

  public sampleReactiveEnergy(): {
    rmsLinear: number;
    lowBand: number;
    highBand: number;
    isPlaying: boolean;
  } {
    if (!this.analyser || !this.timeDomainBuf || !this.freqDomainBuf || !this.currentMix?.isPlaying) {
      return { rmsLinear: 0, lowBand: 0, highBand: 0, isPlaying: false };
    }
    this.analyser.getByteTimeDomainData(this.timeDomainBuf);
    this.analyser.getByteFrequencyData(this.freqDomainBuf);

    let sumSq = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i++) {
      const centered = (this.timeDomainBuf[i] - 128) / 128;
      sumSq += centered * centered;
    }
    const rmsLinear = Math.min(1, Math.sqrt(sumSq / this.timeDomainBuf.length) * 3.2);

    let lowSum = 0;
    for (let i = 0; i < 12; i++) lowSum += this.freqDomainBuf[i] ?? 0;
    let highSum = 0;
    for (let i = 16; i < 48; i++) highSum += this.freqDomainBuf[i] ?? 0;

    return {
      rmsLinear,
      lowBand: Math.min(1, lowSum / (12 * 255)),
      highBand: Math.min(1, highSum / (32 * 255)),
      isPlaying: true,
    };
  }

  public sampleTelemetry(): { waveform: Uint8Array; spectrum: Uint8Array; rmsDb: number } {
    if (!this.analyser || !this.timeDomainBuf || !this.freqDomainBuf || !this.currentMix?.isPlaying) {
      const idleWave = new Uint8Array(128).fill(128);
      const idleSpec = new Uint8Array(64).fill(0);
      return { waveform: idleWave, spectrum: idleSpec, rmsDb: -60 };
    }

    this.analyser.getByteTimeDomainData(this.timeDomainBuf);
    this.analyser.getByteFrequencyData(this.freqDomainBuf);

    let sumSq = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i++) {
      const centered = (this.timeDomainBuf[i] - 128) / 128;
      sumSq += centered * centered;
    }
    const rms = Math.sqrt(sumSq / this.timeDomainBuf.length);
    const rmsDb = rms > 0.0001 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;

    return {
      waveform: this.timeDomainBuf,
      spectrum: this.freqDomainBuf.subarray(0, 64),
      rmsDb,
    };
  }

  public dispose(): void {
    if (this.dropletTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.dropletTimer);
      this.dropletTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const solsticeAudio = new SolsticeAudioEngine();
