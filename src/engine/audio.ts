import { AudioSettings } from '../types';

/**
 * Pure Web Audio API procedural newsroom SFX & ambient bed synthesizer.
 * Zero external audio assets required, works seamlessly during live playback
 * and feeds directly into MediaStreamAudioDestinationNode for video export!
 */
export class BroadcastAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private bedNodes: AudioNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private isBedRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;
      this.masterGain.connect(this.ctx.destination);

      this.bedGain = this.ctx.createGain();
      this.bedGain.gain.value = 0.0;
      this.bedGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
    }
    return buffer;
  }

  public getExportAudioStream(settings: AudioSettings): MediaStream | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    if (!this.streamDest) {
      this.streamDest = ctx.createMediaStreamDestination();
      this.masterGain.connect(this.streamDest);
    }
    this.updateVolumes(settings);
    return this.streamDest.stream;
  }

  public async ensureResumed(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise((r) => window.setTimeout(r, 400)),
        ]);
      } catch {
        // ignore
      }
    }
  }

  public startSilentKeepalive(): OscillatorNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.streamDest) return null;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.00001; // inaudible keepalive for MediaRecorder clocks
      osc.connect(g).connect(this.streamDest);
      osc.start(ctx.currentTime);
      return osc;
    } catch {
      return null;
    }
  }

  public startExternalBufferForExport(
    buffer: AudioBuffer,
    volume: number,
  ): AudioBufferSourceNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.streamDest) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    src.connect(gain).connect(this.streamDest);
    src.start(ctx.currentTime, 0);
    return src;
  }

  public updateVolumes(settings: AudioSettings) {
    if (!this.ctx || !this.masterGain || !this.bedGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = settings.enabled ? Math.max(0, Math.min(1, settings.masterVolume)) : 0;
    const targetBed = settings.enabled && settings.ambientBed ? Math.max(0, Math.min(0.4, settings.bedVolume * 0.35)) : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.05);

    this.bedGain.gain.cancelScheduledValues(now);
    this.bedGain.gain.setTargetAtTime(targetBed, now, 0.12);
  }

  public startAmbientBed(settings: AudioSettings) {
    if (!settings.enabled || !settings.ambientBed) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bedGain || this.isBedRunning) return;

    this.stopAmbientBed();
    const now = ctx.currentTime;

    // Subtle broadcast newsroom harmonic drone (low A2 + E3 + pulsing filter)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 55; // A1

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 110; // A2

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.value = 164.81; // E3

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 2.5;

    // Subtle rhythmic news pulse LFO (120 BPM half-note pulse)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 2.0;

    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const osc1Gain = ctx.createGain();
    osc1Gain.gain.value = 0.25;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;
    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.12;

    osc1.connect(osc1Gain).connect(filter);
    osc2.connect(osc2Gain).connect(filter);
    osc3.connect(osc3Gain).connect(filter);
    filter.connect(this.bedGain);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    lfo.start(now);

    this.bedNodes = [osc1, osc2, osc3, lfo, lfoGain, filter, osc1Gain, osc2Gain, osc3Gain];
    this.isBedRunning = true;
    this.updateVolumes(settings);
  }

  public stopAmbientBed() {
    if (!this.isBedRunning) return;
    const now = this.ctx?.currentTime ?? 0;
    if (this.bedGain && this.ctx) {
      this.bedGain.gain.cancelScheduledValues(now);
      this.bedGain.gain.setTargetAtTime(0, now, 0.06);
    }
    const nodes = this.bedNodes;
    this.bedNodes = [];
    this.isBedRunning = false;
    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
            (n as OscillatorNode).stop();
          }
          n.disconnect();
        } catch {
          // ignore already-stopped nodes
        }
      }
    }, 180);
  }

  public playWhoosh(settings: AudioSettings, duration = 0.42) {
    if (!settings.enabled || !settings.whooshSfx) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(260, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.05);
  }

  public playImpact(settings: AudioSettings) {
    if (!settings.enabled || !settings.impactSfx) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);

    // Subtle crisp newsroom chime ping on top
    const chime = ctx.createOscillator();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(523.25, now); // C5
    const chimeGain = ctx.createGain();
    chimeGain.gain.setValueAtTime(0.001, now);
    chimeGain.gain.linearRampToValueAtTime(0.09, now + 0.01);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    chime.connect(chimeGain).connect(this.masterGain);
    chime.start(now);
    chime.stop(now + 0.4);
  }

  public playTypeTick(settings: AudioSettings) {
    if (!settings.enabled || !settings.typewriterTick) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 980 + Math.random() * 240;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public dispose() {
    this.stopAmbientBed();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
