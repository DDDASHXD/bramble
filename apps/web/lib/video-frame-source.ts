import {
  ALL_FORMATS,
  BlobSource,
  Input,
  VideoSampleSink,
  type VideoSample,
} from "mediabunny";

const CACHE_SIZE = 18;
const COMPOSITION_FRAME_RATE = 25;

export class VideoFrameSource {
  readonly width: number;
  readonly height: number;
  readonly duration: number;
  readonly frameRate: number;
  private readonly input: Input;
  private readonly sink: VideoSampleSink;
  private readonly firstTimestamp: number;
  private readonly cache = new Map<string, ImageBitmap>();
  private readonly pending = new Map<string, Promise<ImageBitmap | null>>();
  private readonly pendingWindows = new Set<string>();
  private requestedKey = "";
  private current: ImageBitmap | null = null;

  private constructor(
    input: Input,
    sink: VideoSampleSink,
    firstTimestamp: number,
    width: number,
    height: number,
    duration: number,
    frameRate: number,
  ) {
    this.input = input;
    this.sink = sink;
    this.firstTimestamp = firstTimestamp;
    this.width = width;
    this.height = height;
    this.duration = duration;
    this.frameRate = frameRate;
  }

  static async create(file: File) {
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      input.dispose();
      throw new Error(
        `The video codec in ${file.name} cannot be decoded by this browser.`,
      );
    }
    const [firstTimestamp, width, height, metadataDuration, frameRateMetrics] = await Promise.all([
      track.getFirstTimestamp(),
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      input.getDurationFromMetadata([track]),
      track.computeFrameRateMetrics({ targetPacketCount: 64 }),
    ]);
    const duration = metadataDuration ?? (await input.computeDuration([track]));
    return new VideoFrameSource(
      input,
      new VideoSampleSink(track, { hardwareAcceleration: "prefer-hardware" }),
      firstTimestamp,
      width,
      height,
      duration,
      frameRateMetrics.bestGuessFrameRate,
    );
  }

  private frameFor(time: number) {
    return Math.max(0, Math.floor(time * COMPOSITION_FRAME_RATE + 0.000_001));
  }

  private keyFor(time: number, resolution: number) {
    return `${this.frameFor(time)}:${resolution}`;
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
    const key = this.keyFor(time, resolution);
    this.requestedKey = key;
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const existing = this.pending.get(key);
    if (existing) return existing;
    const request = this.decode(
      this.frameFor(time) / COMPOSITION_FRAME_RATE,
      resolution,
      key,
    ).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }

  prefetch(time: number, resolution: number, onFrame: () => void) {
    const firstFrame = Math.floor(this.frameFor(time) / 6) * 6;
    const windowKey = `${firstFrame}:${resolution}`;
    if (this.pendingWindows.has(windowKey)) return;
    this.pendingWindows.add(windowKey);
    const frames = Array.from({ length: 12 }, (_, index) => firstFrame + index);
    const timestamps = frames.map(
      (frame) => this.firstTimestamp + frame / COMPOSITION_FRAME_RATE,
    );
    void (async () => {
      let index = 0;
      try {
        for await (const sample of this.sink.samplesAtTimestamps(timestamps)) {
          const frame = frames[index++];
          if (frame === undefined || !sample) continue;
          const key = `${frame}:${resolution}`;
          if (!this.cache.has(key)) {
            await this.cacheSample(sample, resolution, key);
            onFrame();
          } else {
            sample.close();
          }
        }
      } finally {
        this.pendingWindows.delete(windowKey);
      }
    })();
  }

  private async decode(time: number, resolution: number, key: string) {
    const sample = await this.sink.getSample(this.firstTimestamp + time);
    if (!sample) return null;
    return this.cacheSample(sample, resolution, key);
  }

  private async cacheSample(sample: VideoSample, resolution: number, key: string) {
    try {
      const frame = sample.toVideoFrame();
      try {
        const bitmap =
          resolution === 1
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
          if (oldest === undefined) break;
          const evicted = this.cache.get(oldest);
          this.cache.delete(oldest);
          if (evicted !== this.current) evicted?.close();
        }
        return bitmap;
      } finally {
        frame.close();
      }
    } finally {
      sample.close();
    }
  }

  dispose() {
    this.cache.forEach((frame) => frame.close());
    this.cache.clear();
    this.current = null;
    this.input.dispose();
  }
}
