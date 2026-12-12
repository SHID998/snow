// Crisp procedural Web Audio API synthesizer for Frostdrift

const PENTATONIC_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
];

export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  // Continuous engine + snow scrape nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private snowNoiseNode: AudioBufferSourceNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private snowGain: GainNode | null = null;

  private driftOsc: OscillatorNode | null = null;
  private driftGain: GainNode | null = null;

  private lastComboPingTime = 0;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Must be invoked from a user gesture (click / keydown) to unlock browser audio.
   */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.setupContinuousLoops();
      this.initialized = true;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // 1. Warm diesel engine purr (sawtooth + sub triangle through lowpass)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(160, now);
    this.engineFilter.Q.setValueAtTime(1.4, now);

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.0, now);

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.setValueAtTime(48, now);

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.setValueAtTime(96, now);

    const osc2Mix = this.ctx.createGain();
    osc2Mix.gain.value = 0.45;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(osc2Mix);
    osc2Mix.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start(now);
    this.engineOsc2.start(now);

    // 2. Crisp snow-plowing crunch/scrape (looping white/pink noise through bandpass)
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + white * 0.08;
      b1 = 0.72 * b1 + white * 0.35;
      data[i] = (white * 0.45 + b0 * 0.8 + b1 * 0.65) * 0.7;
    }

    this.snowNoiseNode = this.ctx.createBufferSource();
    this.snowNoiseNode.buffer = noiseBuffer;
    this.snowNoiseNode.loop = true;

    this.snowFilter = this.ctx.createBiquadFilter();
    this.snowFilter.type = 'bandpass';
    this.snowFilter.frequency.setValueAtTime(1250, now);
    this.snowFilter.Q.setValueAtTime(0.85, now);

    this.snowGain = this.ctx.createGain();
    this.snowGain.gain.setValueAtTime(0.0, now);

    this.snowNoiseNode.connect(this.snowFilter);
    this.snowFilter.connect(this.snowGain);
    this.snowGain.connect(this.masterGain);
    this.snowNoiseNode.start(now);

    // 3. Clean-drift harmonic shimmer drone
    this.driftOsc = this.ctx.createOscillator();
    this.driftOsc.type = 'sine';
    this.driftOsc.frequency.setValueAtTime(329.63, now);

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.setValueAtTime(0.0, now);

    this.driftOsc.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);
    this.driftOsc.start(now);
  }

  /**
   * Called each frame during gameplay to smoothly drive engine RPM, snow crunch & drift hum.
   */
  public updateContinuous(
    active: boolean,
    speedNorm: number,    // 0..1.4
    snowIntensity: number, // 0..1
    isDrifting: boolean,
    isBoosting: boolean,
    comboMultiplier: number
  ): void {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.snowGain || !this.snowFilter || !this.driftGain || !this.driftOsc) {
      return;
    }

    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.snowGain.gain.setTargetAtTime(0.0, now, 0.06);
      this.driftGain.gain.setTargetAtTime(0.0, now, 0.06);
      return;
    }

    // Engine tone
    const baseHz = 44 + speedNorm * 58 + (isBoosting ? 24 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseHz, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseHz * 2.01, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(145 + speedNorm * 320 + (isBoosting ? 240 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + speedNorm * 0.055 + (isBoosting ? 0.025 : 0), now, 0.06);

    // Snow scrape/crunch
    const scrapeVol = Math.min(1, snowIntensity) * (0.04 + speedNorm * 0.16);
    this.snowGain.gain.setTargetAtTime(scrapeVol, now, 0.035);
    this.snowFilter.frequency.setTargetAtTime(950 + speedNorm * 1450 + (isDrifting ? 450 : 0), now, 0.04);

    // Subtle harmonic drift shimmer when drifting through snow
    const driftVol = isDrifting && speedNorm > 0.2 ? 0.038 : 0;
    const noteHz = PENTATONIC_HZ[Math.min(comboMultiplier - 1, PENTATONIC_HZ.length - 1)] * 0.5;
    this.driftOsc.frequency.setTargetAtTime(noteHz, now, 0.08);
    this.driftGain.gain.setTargetAtTime(driftVol, now, 0.05);
  }

  /**
   * Crisp bell chime when clearing a snow cluster or charging combo.
   */
  public playSnowChime(comboLevel: number, isDrift: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastComboPingTime < 0.085) return;
    this.lastComboPingTime = now;

    const idx = Math.min(Math.max(0, comboLevel - 1), PENTATONIC_HZ.length - 1);
    const freq = PENTATONIC_HZ[idx] * (isDrift ? 1.0 : 0.75);

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isDrift ? 0.14 : 0.075, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(isDrift ? 0.05 : 0.02, now + 0.008);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.26);
    overtone.stop(now + 0.16);
  }

  /**
   * Celebratory harmonic arpeggio when stepping up a combo tier (2x, 3x, 4x...).
   */
  public playComboTierUp(newMultiplier: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const baseIdx = Math.min(newMultiplier - 2, 4);
    const notes = [
      PENTATONIC_HZ[baseIdx],
      PENTATONIC_HZ[baseIdx + 2],
      PENTATONIC_HZ[Math.min(baseIdx + 4, PENTATONIC_HZ.length - 1)],
    ];

    notes.forEach((hz, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /**
   * Punchy snow-drift cleave burst when plowing through a deep drift mound.
   */
  public playDeepDriftCleave(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // Crisp frost sparkle overtone
    const chime = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1174.66, now + 0.02);
    chime.frequency.exponentialRampToValueAtTime(1567.98, now + 0.16);
    cGain.gain.setValueAtTime(0.09, now + 0.02);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    chime.connect(cGain);
    cGain.connect(this.masterGain);
    chime.start(now + 0.02);
    chime.stop(now + 0.24);
  }

  /**
   * Turbo boost or clean-drift release surge whoosh.
   */
  public playBoostSurge(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.22);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.3);
  }

  /**
   * Damped tactile thud when bumping a parked car, fence, or curb obstacle.
   */
  public playBump(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);

    gain.gain.setValueAtTime(0.28 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Crisp wooden clock tick during final 10 seconds.
   */
  public playCountdownTick(urgent: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 660, now);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Upgrade purchase ratchet click + warm major chord.
   */
  public playUpgradePurchase(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];

    chord.forEach((hz, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  /**
   * Cozy victory / round-cleared synth fanfare or gentle time-up cadence.
   */
  public playRoundEnd(passed: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const seq = passed
      ? [523.25, 659.25, 783.99, 987.77, 1046.5]
      : [440.0, 392.0, 329.63, 293.66];

    seq.forEach((hz, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = passed ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.snowNoiseNode?.stop();
      this.driftOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
