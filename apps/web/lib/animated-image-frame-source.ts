const CACHE_SIZE = 24;

export class AnimatedImageFrameSource {
  readonly width: number;
  readonly height: number;
  readonly duration: number;
  readonly frameRate: number;
  private readonly decoder: ImageDecoder;
  private readonly frameStarts: number[];
  private readonly cache = new Map<string, ImageBitmap>();
  private readonly pending = new Map<string, Promise<ImageBitmap | null>>();
  private current: ImageBitmap | null = null;
  private requestedKey = "";

  private constructor(
    decoder: ImageDecoder,
    width: number,
    height: number,
    frameStarts: number[],
    duration: number,
  ) {
    this.decoder = decoder;
    this.width = width;
    this.height = height;
    this.frameStarts = frameStarts;
    this.duration = duration;
    this.frameRate = frameStarts.length / duration;
  }

  static async create(file: File) {
    if (typeof ImageDecoder === "undefined" || !(await ImageDecoder.isTypeSupported(file.type))) {
      throw new Error("Animated image decoding is unavailable in this browser.");
    }
    const decoder = new ImageDecoder({
      data: await file.arrayBuffer(),
      type: file.type,
      preferAnimation: true,
    });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    if (!track?.animated || track.frameCount < 2) {
      decoder.close();
      throw new Error("This image is not animated.");
    }
    const frameStarts: number[] = [];
    let duration = 0;
    let width = 0;
    let height = 0;
    for (let index = 0; index < track.frameCount; index += 1) {
      const result = await decoder.decode({ frameIndex: index, completeFramesOnly: true });
      const frame = result.image;
      frameStarts.push(duration);
      width ||= frame.displayWidth;
      height ||= frame.displayHeight;
      duration += Math.max(0.02, (frame.duration ?? 100_000) / 1_000_000);
      frame.close();
    }
    return new AnimatedImageFrameSource(decoder, width, height, frameStarts, duration);
  }

  private frameIndex(time: number) {
    const loopTime = ((time % this.duration) + this.duration) % this.duration;
    let low = 0;
    let high = this.frameStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.frameStarts[middle]! <= loopTime) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  private keyFor(time: number, resolution: number) {
    return `${this.frameIndex(time)}:${resolution}`;
  }

  frameAt(time: number, resolution: number) {
    const key = this.keyFor(time, resolution);
    this.requestedKey = key;
    const exact = this.cache.get(key);
    if (exact) this.current = exact;
    return exact ?? this.current;
  }

  isFrameReady(time: number, resolution: number) {
    return this.cache.has(this.keyFor(time, resolution));
  }

  requestFrame(time: number, resolution: number) {
    const frameIndex = this.frameIndex(time);
    const key = `${frameIndex}:${resolution}`;
    this.requestedKey = key;
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const existing = this.pending.get(key);
    if (existing) return existing;
    const request = this.decode(frameIndex, resolution, key).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }

  prefetch(time: number, resolution: number, onFrame: () => void) {
    void this.requestFrame(time, resolution).then(() => onFrame()).catch(() => undefined);
    void this.requestFrame(time + 1 / Math.max(1, this.frameRate), resolution).then(() => onFrame()).catch(() => undefined);
  }

  private async decode(frameIndex: number, resolution: number, key: string) {
    const result = await this.decoder.decode({ frameIndex, completeFramesOnly: true });
    const frame = result.image;
    try {
      const bitmap = resolution === 1
        ? await createImageBitmap(frame)
        : await createImageBitmap(frame, {
            resizeWidth: Math.max(1, Math.round(this.width * resolution)),
            resizeHeight: Math.max(1, Math.round(this.height * resolution)),
            resizeQuality: "medium",
          });
      this.cache.set(key, bitmap);
      if (key === this.requestedKey) this.current = bitmap;
      while (this.cache.size > CACHE_SIZE) {
        const oldest = this.cache.keys().next().value as string | undefined;
        if (!oldest) break;
        const evicted = this.cache.get(oldest);
        this.cache.delete(oldest);
        if (evicted !== this.current) evicted?.close();
      }
      return bitmap;
    } finally {
      frame.close();
    }
  }

  dispose() {
    this.cache.forEach((frame) => frame.close());
    this.cache.clear();
    this.current = null;
    this.decoder.close();
  }
}
