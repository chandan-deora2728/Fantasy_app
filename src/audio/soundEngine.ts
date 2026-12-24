class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore autoplay restrictions before user interaction
      });
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.tone(520, 680, 0.06, 'triangle', 0.09);
  }

  playStart() {
    this.tone(392, 392, 0.09, 'triangle', 0.12, 0);
    this.tone(523.25, 523.25, 0.09, 'triangle', 0.12, 0.07);
    this.tone(659.25, 783.99, 0.18, 'triangle', 0.14, 0.14);
  }

  playBubblePop(combo = 0, golden = false) {
    const pitchBoost = Math.min(240, combo * 18);
    if (golden) {
      this.tone(720 + pitchBoost, 1320, 0.11, 'sine', 0.16, 0);
      this.tone(1046, 1568, 0.22, 'triangle', 0.13, 0.05);
      return;
    }
    this.tone(420 + pitchBoost, 790 + pitchBoost, 0.085, 'sine', 0.13);
  }

  playMiss() {
    this.tone(190, 110, 0.12, 'sawtooth', 0.06);
  }

  playFlip() {
    this.tone(320, 510, 0.06, 'sine', 0.08);
  }

  playMatch(streak = 1) {
    const shift = Math.min(180, (streak - 1) * 28);
    this.tone(523 + shift, 523 + shift, 0.1, 'triangle', 0.13, 0);
    this.tone(659 + shift, 659 + shift, 0.12, 'triangle', 0.13, 0.06);
    this.tone(784 + shift, 987 + shift, 0.18, 'sine', 0.12, 0.12);
  }

  playMismatch() {
    this.tone(240, 185, 0.12, 'triangle', 0.09, 0);
    this.tone(195, 145, 0.14, 'triangle', 0.08, 0.07);
  }

  playReflexWait() {
    this.tone(260, 260, 0.08, 'sine', 0.07);
  }

  playReflexGo() {
    this.tone(880, 1175, 0.14, 'triangle', 0.16);
  }

  playReflexHit(ms: number) {
    if (ms < 220) {
      this.tone(660, 880, 0.1, 'triangle', 0.14, 0);
      this.tone(990, 1320, 0.18, 'sine', 0.14, 0.06);
    } else {
      this.tone(520, 680, 0.13, 'triangle', 0.12);
    }
  }

  playFalseStart() {
    this.tone(180, 110, 0.22, 'sawtooth', 0.12, 0);
    this.tone(140, 95, 0.22, 'sawtooth', 0.1, 0.08);
  }

  playCorrect(streak = 1) {
    const boost = Math.min(200, streak * 20);
    this.tone(587 + boost, 880 + boost, 0.11, 'triangle', 0.13, 0);
    this.tone(880 + boost, 1175 + boost, 0.14, 'sine', 0.11, 0.055);
  }

  playWrong() {
    this.tone(220, 130, 0.18, 'sawtooth', 0.09);
  }

  playLevelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.02, 0.19, 'triangle', 0.13, idx * 0.075);
    });
  }

  playGameOver(isRecord = false) {
    if (isRecord) {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((n, idx) => {
        this.tone(n, n, 0.22, 'triangle', 0.13, idx * 0.07);
      });
      return;
    }
    this.tone(392, 330, 0.16, 'triangle', 0.1, 0);
    this.tone(330, 261.63, 0.22, 'triangle', 0.1, 0.12);
    this.tone(261.63, 196, 0.3, 'sine', 0.1, 0.24);
  }
}

export const soundEngine = new SoundEngine();
