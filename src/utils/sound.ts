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
}

export const sound = new SoundManager();
