// Playful, soft WebAudio notes for toddler mode.
// Three-octave pentatonic so anything sounds "right". Triangle, sine, and
// occasional sawtooth oscillators with varied envelopes. 15% chance of an
// octave-lower doubling for a richer feel. AudioContext is lazy — created
// on first user gesture (the toddler-mode button click).

const PENTATONIC_HZ = [
  // C4 .. A6 (3 octaves, 15 notes)
  261.63, 293.66, 329.63, 392.0,  440.0,   // C4 D4 E4 G4 A4
  523.25, 587.33, 659.25, 783.99, 880.0,   // C5 D5 E5 G5 A5
  1046.5, 1174.7, 1318.5, 1568.0, 1760.0,  // C6 D6 E6 G6 A6
];

const WAVEFORMS: OscillatorType[] = [
  'triangle', 'sine', 'triangle', 'sine', 'sawtooth',
];
// triangle/sine appear twice → biased (40% each), sawtooth 20%

export class ToddlerAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  async ensure(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctor: typeof AudioContext =
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
      window.AudioContext;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = muted ? 0.0 : 0.35;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Play a short note. `heightHint` in 0..1 nudges toward a higher pitch. */
  pluck(heightHint = Math.random()): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const idx = Math.min(
      PENTATONIC_HZ.length - 1,
      Math.max(0, Math.floor(heightHint * PENTATONIC_HZ.length)),
    );
    const freq = PENTATONIC_HZ[idx];
    const now = ctx.currentTime;

    const wave = WAVEFORMS[Math.floor(Math.random() * WAVEFORMS.length)];

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = freq;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.5, now + 0.02);

    // 30% staccato, 70% legato
    if (Math.random() < 0.3) {
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    } else {
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    }

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 1.4);

    const cleanup = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.onended = cleanup;

    // Octave doubling: 15% chance of a second oscillator an octave below.
    if (Math.random() < 0.15) {
      const osc2 = ctx.createOscillator();
      osc2.type = wave;
      osc2.frequency.value = freq / 2;

      const gain2 = ctx.createGain();
      gain2.gain.value = 0;
      gain2.gain.setValueAtTime(0, now);
      gain2.gain.linearRampToValueAtTime(0.3, now + 0.02);
      // Match the primary envelope.
      if (Math.random() < 0.3) {
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      } else {
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      }

      osc2.connect(gain2);
      gain2.connect(this.master);
      osc2.start(now);
      osc2.stop(now + 1.4);
      osc2.onended = () => {
        osc2.disconnect();
        gain2.disconnect();
      };
    }
  }
}
