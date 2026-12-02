/**
 * 100% Procedural Web Audio API ambient soundscape:
 * - Soft warm sunlit breeze (lowpass-filtered pink noise with slow swell)
 * - Gentle ancient ceramic basin water trickle / murmur
 * - Delicate pentatonic water-droplet resonance when ripples are triggered
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;
  private dropletTimer: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    this.enabled = next;
    if (next) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.45);
      }
      this.startAmbientDroplets();
    } else {
      this.stopAmbientDroplets();
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      }
    }
    return this.enabled;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  /**
   * Play a soft translucent water droplet sound on ripple/click interaction.
   */
  public playWaterRipple(strength: number = 0.7): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    // Soft natural upward pitch chirp like a gentle water drop in a ceramic bowl
    const baseFreq = 520 + Math.random() * 340;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.62, now + 0.085);

    filter.type = 'bandpass';
    filter.frequency.value = baseFreq * 1.25;
    filter.Q.value = 3.2;

    const peak = Math.min(0.16, 0.055 + strength * 0.075);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.26);
  }

  public dispose(): void {
    this.stopAmbientDroplets();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
    this.enabled = false;
  }

  private ensureInitialized(): void {
    if (this.ctx) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    // Create 3-second stereo pink-noise buffer for organic water & breeze layers
    const bufferLength = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(2, bufferLength, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = noiseBuffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < bufferLength; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
      }
    }

    // Layer 1: Gentle warm breeze (soft lowpass noise with slow breathing LFO)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = noiseBuffer;
    breezeSrc.loop = true;

    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.8;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.42;

    const breezeLfo = ctx.createOscillator();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.value = 0.14;
    const breezeLfoGain = ctx.createGain();
    breezeLfoGain.gain.value = 120;
    breezeLfo.connect(breezeLfoGain);
    breezeLfoGain.connect(breezeFilter.frequency);

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(masterGain);

    // Layer 2: Soft ceramic basin water flow murmur (higher gentle bandpass)
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuffer;
    waterSrc.loop = true;

    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1150;
    waterFilter.Q.value = 1.6;

    const waterGain = ctx.createGain();
    waterGain.gain.value = 0.18;

    const waterLfo = ctx.createOscillator();
    waterLfo.type = 'sine';
    waterLfo.frequency.value = 0.31;
    const waterLfoGain = ctx.createGain();
    waterLfoGain.gain.value = 320;
    waterLfo.connect(waterLfoGain);
    waterLfoGain.connect(waterFilter.frequency);

    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(masterGain);

    breezeSrc.start();
    waterSrc.start();
    breezeLfo.start();
    waterLfo.start();
  }

  private startAmbientDroplets(): void {
    this.stopAmbientDroplets();
    const scheduleNext = () => {
      if (!this.enabled) return;
      const delayMs = 2200 + Math.random() * 4400;
      this.dropletTimer = window.setTimeout(() => {
        if (this.enabled) {
          this.playWaterRipple(0.35 + Math.random() * 0.25);
          scheduleNext();
        }
      }, delayMs);
    };
    scheduleNext();
  }

  private stopAmbientDroplets(): void {
    if (this.dropletTimer !== null) {
      clearTimeout(this.dropletTimer);
      this.dropletTimer = null;
    }
  }
}
