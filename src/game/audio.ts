export type GameSound = "ui" | "jump" | "death" | "edit" | "escape" | "countdown";

type AudioContextConstructor = new () => AudioContext;

interface ToneOptions {
  frequency: number;
  duration: number;
  volume: number;
  type?: OscillatorType;
  endFrequency?: number;
  delay?: number;
}

/** Small, dependency-free WebAudio sound bank. Safe to construct during SSR. */
export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (!context) return;
    try {
      if (context.state === "suspended") await context.resume();
    } catch {
      // Audio can be denied by browser policy; gameplay must remain available.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setValueAtTime(muted ? 0 : 1, this.context.currentTime);
    }
  }

  ui(): void {
    this.tone({ frequency: 620, endFrequency: 780, duration: 0.055, volume: 0.06, type: "square" });
  }

  jump(): void {
    this.tone({ frequency: 210, endFrequency: 510, duration: 0.12, volume: 0.1, type: "square" });
    this.tone({ frequency: 440, endFrequency: 690, duration: 0.08, volume: 0.035, type: "sine", delay: 0.025 });
  }

  death(): void {
    this.noise(0.15, 0.09, 900);
    this.tone({ frequency: 180, endFrequency: 54, duration: 0.28, volume: 0.13, type: "sawtooth" });
  }

  edit(): void {
    this.tone({ frequency: 330, duration: 0.08, volume: 0.08, type: "square" });
    this.tone({ frequency: 495, duration: 0.09, volume: 0.075, type: "square", delay: 0.065 });
    this.tone({ frequency: 740, duration: 0.12, volume: 0.06, type: "sine", delay: 0.13 });
  }

  escape(): void {
    const notes = [392, 494, 587, 784];
    notes.forEach((frequency, index) => {
      this.tone({
        frequency,
        endFrequency: frequency * 1.025,
        duration: index === notes.length - 1 ? 0.42 : 0.17,
        volume: index === notes.length - 1 ? 0.1 : 0.075,
        type: index === notes.length - 1 ? "triangle" : "square",
        delay: index * 0.09,
      });
    });
  }

  countdown(final = false): void {
    this.tone({
      frequency: final ? 880 : 440,
      endFrequency: final ? 1_180 : 430,
      duration: final ? 0.24 : 0.1,
      volume: final ? 0.12 : 0.075,
      type: final ? "triangle" : "square",
    });
  }

  play(sound: GameSound): void {
    this[sound]();
  }

  dispose(): void {
    const context = this.context;
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === "undefined") return null;
    const AudioCtor = (window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext);
    if (!AudioCtor) return null;
    try {
      this.context = new AudioCtor();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.context.destination);
      return this.context;
    } catch {
      this.context = null;
      this.master = null;
      return null;
    }
  }

  private tone(options: ToneOptions): void {
    if (this.muted) return;
    const context = this.ensureContext();
    const master = this.master;
    if (!context || !master || context.state === "closed") return;
    try {
      const start = context.currentTime + (options.delay ?? 0);
      const end = start + options.duration;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = options.type ?? "sine";
      oscillator.frequency.setValueAtTime(Math.max(20, options.frequency), start);
      if (options.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFrequency), end);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(options.volume, start + Math.min(0.012, options.duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    } catch {
      // Ignore device-level audio failures.
    }
  }

  private noise(duration: number, volume: number, lowpassFrequency: number): void {
    if (this.muted) return;
    const context = this.ensureContext();
    const master = this.master;
    if (!context || !master || context.state === "closed") return;
    try {
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = this.getNoiseBuffer(context);
      filter.type = "lowpass";
      filter.frequency.value = lowpassFrequency;
      const start = context.currentTime;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(start);
      source.stop(start + duration);
    } catch {
      // Ignore device-level audio failures.
    }
  }

  private getNoiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.max(1, Math.floor(context.sampleRate * 0.5));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) channel[index] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }
}

export const gameAudio = new GameAudio();
