/**
 * Synthesized sound, no audio files. Every sound is one or two oscillators or a
 * noise burst with a gain envelope. Pitches come from a pentatonic scale so
 * rising combos always sound musical, never sour.
 */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
const note = (step: number, base = 392): number => base * Math.pow(2, PENTA[Math.min(step, PENTA.length - 1)] / 12);

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private volume = 0.6;

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(v: number): void {
    if (v === this.volume) return;
    this.volume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.volume <= 0) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, delay = 0, q = 0.8): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || this.volume <= 0) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  pick(): void {
    this.tone(520, 0.07, 'sine', 0.18, 0, 700);
  }

  drop(): void {
    this.tone(300, 0.09, 'sine', 0.22, 0, 180);
  }

  spawn(): void {
    this.tone(440, 0.12, 'triangle', 0.2, 0, 880);
    this.noise(0.06, 0.08, 3000);
  }

  reject(): void {
    this.tone(170, 0.14, 'square', 0.08, 0, 110);
  }

  /** Merge: two note chirp. Tier sets the base step, combo pushes it up the scale. */
  merge(tier: number, combo: number): void {
    const step = Math.min(10, tier - 2 + (combo - 1));
    this.tone(note(step), 0.16, 'triangle', 0.28);
    this.tone(note(step + 2), 0.22, 'sine', 0.22, 0.06);
    this.noise(0.05, 0.1, 5000);
  }

  deliver(): void {
    [0, 2, 4].forEach((s, i) => this.tone(note(s + 3), 0.16, 'triangle', 0.22, i * 0.07));
  }

  /** Anticipation rattle tick, k in 0..1 rises in pitch as the chest winds up. */
  rattle(k: number): void {
    this.noise(0.04, 0.12 + k * 0.1, 900 + k * 1800, 0, 2);
    this.tone(160 + k * 220, 0.05, 'square', 0.05);
  }

  chestOpen(): void {
    this.noise(0.35, 0.4, 700, 0, 0.5);
    this.tone(110, 0.3, 'sine', 0.45, 0, 50);
    [0, 2, 4, 5, 7].forEach((s, i) => this.tone(note(s, 523), 0.5, 'triangle', 0.16, 0.03 + i * 0.045));
  }

  /** Coin arriving at the wallet. Index walks up the scale, then loops an octave. */
  coin(index: number): void {
    const step = index % 8;
    this.tone(note(step, 1047), 0.09, 'square', 0.06);
    this.tone(note(step, 2093), 0.06, 'sine', 0.08);
  }

  shimmer(): void {
    for (let i = 0; i < 6; i++) this.tone(note(i + 4, 784), 0.25, 'sine', 0.07, i * 0.09);
  }

  land(): void {
    this.tone(660, 0.2, 'triangle', 0.22, 0, 990);
    this.noise(0.08, 0.1, 2500);
  }
}
