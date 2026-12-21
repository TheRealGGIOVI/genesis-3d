/** Lightweight procedural Web Audio soundscape (ocean surf, glacial wind, night chorus, meteor boom). */

export class ProceduralSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private nightGain: GainNode | null = null;
  private enabled = false;

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // 1. Ocean surf (looped brown-filtered noise modulated by slow LFO)
    const bufferLen = ctx.sampleRate * 4;
    const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = noiseBuf;
    surfSrc.loop = true;

    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = "lowpass";
    surfFilter.frequency.value = 340;

    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.24;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(surfFilter.frequency);
    lfo.start();

    surfSrc.connect(surfFilter);
    surfFilter.connect(surfGain);
    surfGain.connect(master);
    surfSrc.start();

    // 2. Glacial wind (bandpass whistling layer)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 620;
    windFilter.Q.value = 3.2;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    // 3. Soft nocturnal crickets shimmer
    const nightOsc = ctx.createOscillator();
    nightOsc.type = "sine";
    nightOsc.frequency.value = 3920;

    const nightAmpMod = ctx.createOscillator();
    nightAmpMod.frequency.value = 14;
    const nightModGain = ctx.createGain();
    nightModGain.gain.value = 0.015;
    nightAmpMod.connect(nightModGain);

    const nightGain = ctx.createGain();
    nightGain.gain.value = 0.0;
    nightModGain.connect(nightGain.gain);

    nightOsc.connect(nightGain);
    nightGain.connect(master);
    nightOsc.start();
    nightAmpMod.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.windGain = windGain;
    this.nightGain = nightGain;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureContext();
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume();
      }
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0.0, this.ctx.currentTime, 0.25);
    }
  }

  update(daylight: number, glaciation: number): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(Math.min(0.28, glaciation * 0.28), now, 0.35);
    const nightTarget = daylight < 0.32 ? (0.32 - daylight) * 0.06 : 0;
    this.nightGain?.gain.setTargetAtTime(nightTarget, now, 0.45);
  }

  playMeteorBoom(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 1.35);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.85, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.6);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.65);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.windGain = null;
      this.nightGain = null;
    }
  }
}
