import type { InputEventKind, WeatherMode } from '../../sim/types';

/**
 * 100% Procedural Web Audio API ambient soundscape:
 * - Soft warm sunlit breeze (lowpass-filtered pink noise with slow swell)
 * - Gentle ancient ceramic basin water trickle / murmur
 * - Weather layers: cozy rain patter (rain), distant bird chirps (sunny), night crickets (night)
 * - Delicate pentatonic water-droplet resonance when ripples are triggered
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private weather: WeatherMode = 'night';
  private rainLevel = 0;
  private chimeStep = 0;
  private enabled = false;
  private dropletTimer: number | null = null;
  private wildlifeTimer: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setWeather(next: WeatherMode, rainIntensity?: number): void {
    this.weather = next;
    if (rainIntensity !== undefined) {
      this.rainLevel = Math.max(0, Math.min(1, rainIntensity));
    } else {
      this.rainLevel = next === 'rain' ? 1 : 0;
    }
    this.applyWeatherMix();
  }

  private applyWeatherMix(): void {
    if (!this.ctx || !this.rainGain || !this.breezeGain) return;
    const now = this.ctx.currentTime;
    const targetRain = Math.max(0.0001, this.rainLevel * 0.58);
    const targetBreeze = this.weather === 'night' ? 0.28 : this.rainLevel > 0.3 ? 0.34 : 0.42;
    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.45);
    this.breezeGain.gain.cancelScheduledValues(now);
    this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.45);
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
      this.applyWeatherMix();
      this.startAmbientDroplets();
      this.startWildlifeEvents();
    } else {
      this.stopAmbientDroplets();
      this.stopWildlifeEvents();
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
   * 若音频已开启但因浏览器/WebView 自动播放策略处于 suspended 状态，在任意用户交互时无缝唤醒
   */
  public resumeIfNeeded(): void {
    if (!this.enabled) return;
    if (!this.ctx) {
      this.setEnabled(true);
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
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

  /**
   * 荧光字落入水面时的轻盈东方五声音阶水琴/风铃音（连打自动奏出柔和治愈旋律）
   */
  public playGlyphChime(kind: InputEventKind = 'key'): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    // 东方五声音阶频率（C5, D5, E5, G5, A5, C6, D6, E6）
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const now = this.ctx.currentTime;

    const triggerTone = (freq: number, delay: number, peakGain: number, decay: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + delay;
      const osc = this.ctx.createOscillator();
      const harmonic = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const hGain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      // 二次泛音赋予玻璃风铃/空灵水琴般的清脆晶莹感
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2.0, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      hGain.gain.setValueAtTime(0.0001, t0);
      hGain.gain.linearRampToValueAtTime(peakGain * 0.22, t0 + 0.008);
      hGain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * 0.55);

      osc.connect(gain);
      harmonic.connect(hGain);
      hGain.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t0);
      harmonic.start(t0);
      osc.stop(t0 + decay + 0.02);
      harmonic.stop(t0 + decay * 0.6 + 0.02);
    };

    if (kind === 'enter') {
      // 回车：温暖的三音五声琶音和弦
      triggerTone(523.25, 0.0, 0.085, 0.65);
      triggerTone(659.25, 0.065, 0.08, 0.72);
      triggerTone(783.99, 0.13, 0.09, 0.85);
    } else if (kind === 'space') {
      // 空格：空灵低八度共鸣
      triggerTone(392.0, 0.0, 0.075, 0.6);
      triggerTone(587.33, 0.03, 0.055, 0.52);
    } else if (kind === 'click') {
      // 鼠标点击：高音晶莹水铃
      const idx = 4 + (this.chimeStep++ % 4);
      triggerTone(pentatonic[idx], 0.0, 0.085, 0.55);
    } else {
      // 普通按键：在五声音阶中柔和游走，像拨动水琴
      const idx = (this.chimeStep++ * 3 + Math.floor(Math.random() * 2)) % pentatonic.length;
      triggerTone(pentatonic[idx], 0.0, 0.068, 0.48);
    }
  }

  /**
   * 晴天远处清脆的柔和鸟鸣（双音节柔和频率滑音）
   */
  public playBirdChirp(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const base = 2400 + Math.random() * 700;
    for (let note = 0; note < 2; note++) {
      const start = now + note * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * (note === 0 ? 1.0 : 1.18), start);
      osc.frequency.exponentialRampToValueAtTime(base * (note === 0 ? 1.32 : 0.96), start + 0.09);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  /**
   * 深夜窗外柔和夏虫/蟋蟀鸣唱（轻颤音正弦脉冲）
   */
  public playNightCricket(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const freq = 4100 + Math.random() * 350;
    for (let pulse = 0; pulse < 3; pulse++) {
      const t0 = now + pulse * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.022, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    }
  }

  public dispose(): void {
    this.stopAmbientDroplets();
    this.stopWildlifeEvents();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.rainGain = null;
      this.breezeGain = null;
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
    this.breezeGain = breezeGain;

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

    // Layer 3: Cozy window rain white/pink noise bed (fades in smoothly in 'rain' mode)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;

    const rainHighpass = ctx.createBiquadFilter();
    rainHighpass.type = 'highpass';
    rainHighpass.frequency.value = 420;

    const rainLowpass = ctx.createBiquadFilter();
    rainLowpass.type = 'lowpass';
    rainLowpass.frequency.value = 2600;

    const rainGain = ctx.createGain();
    rainGain.gain.value = this.weather === 'rain' ? 0.56 : 0.0001;
    this.rainGain = rainGain;

    rainSrc.connect(rainHighpass);
    rainHighpass.connect(rainLowpass);
    rainLowpass.connect(rainGain);
    rainGain.connect(masterGain);

    breezeSrc.start();
    waterSrc.start();
    rainSrc.start();
    breezeLfo.start();
    waterLfo.start();
  }

  private startAmbientDroplets(): void {
    this.stopAmbientDroplets();
    const scheduleNext = () => {
      if (!this.enabled) return;
      const delayMs =
        this.weather === 'rain'
          ? 420 + Math.random() * 900
          : 2400 + Math.random() * 4400;
      this.dropletTimer = window.setTimeout(() => {
        if (this.enabled) {
          this.playWaterRipple(
            this.weather === 'rain' ? 0.25 + Math.random() * 0.22 : 0.35 + Math.random() * 0.25,
          );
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

  private startWildlifeEvents(): void {
    this.stopWildlifeEvents();
    const scheduleNext = () => {
      if (!this.enabled) return;
      const delayMs =
        this.weather === 'night'
          ? 3800 + Math.random() * 5200
          : 7500 + Math.random() * 9000;
      this.wildlifeTimer = window.setTimeout(() => {
        if (this.enabled) {
          if (this.weather === 'night') {
            this.playNightCricket();
          } else if (this.weather === 'sunny') {
            this.playBirdChirp();
          }
          scheduleNext();
        }
      }, delayMs);
    };
    scheduleNext();
  }

  private stopWildlifeEvents(): void {
    if (this.wildlifeTimer !== null) {
      clearTimeout(this.wildlifeTimer);
      this.wildlifeTimer = null;
    }
  }
}
