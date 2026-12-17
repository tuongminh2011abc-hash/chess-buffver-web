class SoundManager {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.14, freqEnd?: number) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + duration);
    }
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  move() {
    this.playTone(185, 0.065, 'triangle', 0.18, 120);
  }

  capture() {
    this.playTone(290, 0.085, 'sawtooth', 0.14, 110);
  }

  check() {
    this.playTone(540, 0.14, 'square', 0.11, 420);
  }

  castle() {
    this.move();
    setTimeout(() => this.move(), 95);
  }

  buff() {
    this.playTone(523.25, 0.12, 'sine', 0.12, 783.99);
  }

  gameOver() {
    this.playTone(392, 0.15, 'triangle', 0.14);
    setTimeout(() => this.playTone(523.25, 0.28, 'triangle', 0.14), 140);
  }

  private playNoise(duration: number, filterStart: number, filterEnd: number, gainVal: number, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const startTime = ctx.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (duration * 0.35)));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, filterEnd), startTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startTime);
  }

  private playSciFiSweep(freqStart: number, freqEnd: number, duration: number, gainVal = 0.14, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const startTime = ctx.currentTime + delay;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freqStart, startTime);
    osc1.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
    osc2.frequency.setValueAtTime(freqStart * 1.015, startTime);
    osc2.frequency.exponentialRampToValueAtTime(freqEnd * 1.015, startTime + duration);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, startTime);
    filter.frequency.exponentialRampToValueAtTime(2200, startTime + duration * 0.6);
    filter.frequency.exponentialRampToValueAtTime(400, startTime + duration);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration);
    osc2.stop(startTime + duration);
  }

  magicCircle() {
    this.playSciFiSweep(140, 420, 0.28, 0.11);
    this.playNoise(0.22, 1800, 400, 0.06);
  }

  sacrificeMark() {
    this.playTone(95, 0.18, 'sawtooth', 0.16, 48);
    this.playNoise(0.14, 1200, 220, 0.12);
  }

  instantPromoteStart() {
    // Sci-fi time-freeze bass drop + rising warp pad
    this.playTone(90, 0.7, 'sine', 0.24, 34);
    this.playSciFiSweep(110, 330, 0.85, 0.14, 0.08);
    this.playNoise(0.55, 600, 140, 0.1, 0.05);
  }

  sacrificeShatter() {
    this.playTone(75, 0.35, 'sawtooth', 0.2, 30);
    this.playNoise(0.32, 2400, 180, 0.18);
  }

  queenTransform() {
    this.playSciFiSweep(180, 720, 0.65, 0.16);
    this.playSciFiSweep(270, 540, 0.6, 0.12, 0.08);
    this.playNoise(0.35, 3200, 600, 0.08, 0.05);
  }

  meteorIncoming() {
    this.playNoise(0.55, 2800, 420, 0.14);
    this.playSciFiSweep(520, 95, 0.52, 0.14);
  }

  meteorImpact() {
    // Heavy grenade / artillery impact: sharp crack + deep sub-bass + rumbling debris
    this.playTone(110, 0.85, 'sine', 0.34, 24);
    this.playTone(68, 0.7, 'sawtooth', 0.22, 22);
    this.playNoise(0.12, 4800, 1200, 0.42);
    this.playNoise(0.85, 1100, 85, 0.36, 0.03);
  }

  immortalTrigger() {
    this.playSciFiSweep(220, 660, 0.55, 0.14);
    this.playNoise(0.35, 2200, 500, 0.09);
  }

  frenzyTrigger() {
    this.playSciFiSweep(130, 480, 0.35, 0.16);
    this.playNoise(0.2, 2600, 400, 0.12);
  }
}

export const sound = new SoundManager();
