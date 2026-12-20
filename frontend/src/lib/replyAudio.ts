// Deepgram linear16, mono, 24 kHz. Use the audio clock rather than network
// arrival times so adjacent buffers play in order without overlapping.
export class ReplyAudio {
  private readonly sources = new Set<AudioBufferSourceNode>();
  private next = 0;
  private drained: (() => void) | undefined;
  private readonly meter: AnalyserNode;

  constructor(private readonly context: AudioContext) {
    this.meter = context.createAnalyser();
    this.meter.fftSize = 512;
    this.meter.connect(context.destination);
  }

  get analyser() {
    return this.meter;
  }
  get started() {
    return this.next > 0;
  }

  push(encoded: string) {
    const binary = atob(encoded);
    if (!binary.length || binary.length % 2 || this.context.state !== "running")
      throw new Error("Audio unavailable");
    const clip = this.context.createBuffer(1, binary.length / 2, 24000);
    const samples = clip.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const word = binary.charCodeAt(2 * i) | (binary.charCodeAt(2 * i + 1) << 8);
      samples[i] = (word >= 32768 ? word - 65536 : word) / 32768;
    }
    const source = this.context.createBufferSource();
    source.buffer = clip;
    source.connect(this.meter);
    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);
      if (!this.sources.size) this.drained?.();
    };
    const now = this.context.currentTime;
    const when = this.next > now ? this.next : now + 0.1;
    source.start(when);
    this.sources.add(source);
    this.next = when + clip.duration;
  }

  async finish() {
    if (!this.sources.size) return;
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error("Playback stalled")),
        Math.max(0, this.next - this.context.currentTime) * 1000 + 3000,
      );
      this.drained = () => {
        window.clearTimeout(timer);
        resolve();
      };
    });
  }

  close() {
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.meter.disconnect();
    this.drained?.();
  }
}
