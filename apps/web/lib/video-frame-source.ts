import {
  ALL_FORMATS,
  BlobSource,
  Input,
  VideoSampleSink,
  type VideoSample,
} from "mediabunny";

/** Larger cache for scrubbing without black flashes. */
const CACHE_SIZE = 128;
const RECENT_PROTECT = 32;
const MAX_DECODE_STREAMS = 2;
const STREAM_AHEAD_SLACK = 0.75;
const PREFETCH_AHEAD = 4;
const PREFETCH_BEHIND = 1;
const MAX_QUEUE = 16;

type DecodeStream = {
  iterator: AsyncGenerator<VideoSample, void, unknown>;
  lastTimestamp: number;
  pending: VideoSample | null;
};

export class VideoFrameSource {
  readonly width: number;
  readonly height: number;
  readonly duration: number;
  readonly frameRate: number;
  private readonly input: Input;
  private readonly sink: VideoSampleSink;
  private readonly firstTimestamp: number;
  private readonly cache = new Map<string, ImageBitmap>();
  private requestedKey = "";
  private current: ImageBitmap | null = null;
  private currentKey = "";
  private currentFrame = -1;
  private recentKeys: string[] = [];
  private busy = false;
  private generation = 0;
  private previewWanted: { time: number; resolution: number; key: string; generation: number } | null =
    null;
  private previewWaiters: Array<(frame: ImageBitmap | null) => void> = [];
  private exactJobs: Array<{
    time: number;
    resolution: number;
    key: string;
    interactive: boolean;
    generation: number;
    resolve: (frame: ImageBitmap | null) => void;
    reject: (error: unknown) => void;
  }> = [];
  private streams: DecodeStream[] = [];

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
    const [firstTimestamp, width, height, metadataDuration, frameRateMetrics] =
      await Promise.all([
        track.getFirstTimestamp(),
        track.getDisplayWidth(),
        track.getDisplayHeight(),
        input.getDurationFromMetadata([track]),
        track.computeFrameRateMetrics({ targetPacketCount: 64 }),
      ]);
    const duration = metadataDuration ?? (await input.computeDuration([track]));
    return new VideoFrameSource(
      input,
      new VideoSampleSink(track, {
        hardwareAcceleration: "prefer-hardware",
        optimizeForLatency: true,
      }),
      firstTimestamp,
      width,
      height,
      duration,
      frameRateMetrics.bestGuessFrameRate,
    );
  }

  private get tickRate() {
    return Math.max(1, this.frameRate || 25);
  }

  private frameFor(time: number) {
    return Math.max(0, Math.round(time * this.tickRate));
  }

  private timeForFrame(frame: number) {
    return frame / this.tickRate;
  }

  private keyFor(time: number, resolution: number) {
    return `${this.frameFor(time)}:${resolution}`;
  }

  private touch(key: string) {
    this.recentKeys = this.recentKeys.filter((entry) => entry !== key);
    this.recentKeys.push(key);
    if (this.recentKeys.length > RECENT_PROTECT) this.recentKeys.shift();
  }

  private adopt(key: string, frame: number, bitmap: ImageBitmap) {
    this.current = bitmap;
    this.currentKey = key;
    this.currentFrame = frame;
  }

  /** Hold any nearest prior frame at this resolution (unlimited lookback). */
  private nearbyFrame(time: number, resolution: number) {
    const frame = this.frameFor(time);
    let best: ImageBitmap | null = null;
    let bestKey = "";
    let bestFrame = -1;
    const resSuffix = `:${resolution}`;
    for (const [key, bitmap] of this.cache) {
      if (!key.endsWith(resSuffix)) continue;
      const frameIndex = Number.parseInt(key, 10);
      if (!Number.isFinite(frameIndex) || frameIndex > frame) continue;
      if (frameIndex > bestFrame) {
        bestFrame = frameIndex;
        best = bitmap;
        bestKey = key;
      }
    }
    if (best && bestKey) {
      // Keep the on-screen hold frame from being closed by LRU eviction.
      this.touch(bestKey);
      return best;
    }
    if (this.current && this.currentFrame >= 0 && this.currentFrame <= frame)
      return this.current;
    return null;
  }

  frameAt(time: number, resolution: number, holdPrevious = false) {
    const key = this.keyFor(time, resolution);
    this.touch(key);
    this.requestedKey = key;
    const exact = this.cache.get(key);
    if (exact) {
      this.adopt(key, this.frameFor(time), exact);
      return exact;
    }
    return holdPrevious ? this.nearbyFrame(time, resolution) : null;
  }

  isFrameReady(time: number, resolution: number) {
    return this.cache.has(this.keyFor(time, resolution));
  }

  requestFrame(time: number, resolution: number) {
    const key = this.keyFor(time, resolution);
    const wanted = this.frameFor(time);
    this.touch(key);
    this.requestedKey = key;
    const cached = this.cache.get(key);
    if (cached) {
      this.adopt(key, wanted, cached);
      return Promise.resolve(cached);
    }
    if (this.previewWanted?.key === key) this.previewWanted = null;
    // Drop prefetch and interactive jobs that fell behind the playhead so a seek
    // back to the start cannot leave hundreds of stale exact decodes queued.
    const kept: typeof this.exactJobs = [];
    for (const job of this.exactJobs) {
      if (job.key === key) {
        kept.push(job);
        continue;
      }
      const frame = Number.parseInt(job.key, 10);
      const retain = Number.isFinite(frame)
        ? job.interactive
          ? frame >= wanted - 1 && frame <= wanted + PREFETCH_AHEAD
          : frame >= wanted - PREFETCH_BEHIND
        : false;
      if (retain) kept.push(job);
      else job.resolve(null);
    }
    this.exactJobs = kept;
    const generation = this.generation;
    return new Promise<ImageBitmap | null>((resolve, reject) => {
      const existing = this.exactJobs.find((job) => job.key === key);
      if (existing) {
        existing.interactive = true;
        existing.generation = generation;
        const previousResolve = existing.resolve;
        const previousReject = existing.reject;
        existing.resolve = (frame) => {
          previousResolve(frame);
          resolve(frame);
        };
        existing.reject = (error) => {
          previousReject(error);
          reject(error);
        };
        const index = this.exactJobs.indexOf(existing);
        if (index > 0) {
          this.exactJobs.splice(index, 1);
          this.exactJobs.unshift(existing);
        }
        void this.pump();
        return;
      }
      this.exactJobs.unshift({
        time,
        resolution,
        key,
        interactive: true,
        generation,
        resolve,
        reject,
      });
      void this.pump();
    });
  }

  requestPreview(time: number, resolution: number) {
    const key = this.keyFor(time, resolution);
    const previousFrame = Number.parseInt(this.requestedKey, 10);
    const nextFrame = this.frameFor(time);
    if (
      Number.isFinite(previousFrame) &&
      Math.abs(nextFrame - previousFrame) <= 2
    )
      return this.requestFrame(time, resolution);
    this.touch(key);
    const cached = this.cache.get(key);
    if (cached) {
      this.requestedKey = key;
      this.adopt(key, this.frameFor(time), cached);
      return Promise.resolve(cached);
    }
    // Coalesce to the latest scrub target only. Do not bump generation here —
    // that used to invalidate in-flight decodes before they could enter the cache,
    // which froze the canvas until the playhead hit a previously buffered region.
    this.requestedKey = key;
    this.previewWanted = {
      time,
      resolution,
      key,
      generation: this.generation,
    };
    const wait = new Promise<ImageBitmap | null>((resolve) => {
      this.previewWaiters.push(resolve);
    });
    void this.pump();
    return wait;
  }

  prefetch(time: number, resolution: number) {
    const current = this.frameFor(time);
    for (let index = -PREFETCH_BEHIND; index <= PREFETCH_AHEAD; index += 1) {
      if (index === 0) continue;
      const frame = current + index;
      if (frame < 0) continue;
      const key = `${frame}:${resolution}`;
      if (this.cache.has(key)) continue;
      if (this.exactJobs.some((job) => job.key === key)) continue;
      if (this.exactJobs.length >= MAX_QUEUE) break;
      this.exactJobs.push({
        time: this.timeForFrame(frame),
        resolution,
        key,
        interactive: false,
        generation: this.generation,
        resolve: () => undefined,
        reject: () => undefined,
      });
    }
    void this.pump();
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.exactJobs.length || this.previewWanted) {
        this.dropStalePrefetch();
        const priority = this.exactJobs.findIndex(
          (job) => job.key === this.requestedKey || job.interactive,
        );
        const exact =
          priority >= 0
            ? this.exactJobs.splice(priority, 1)[0]
            : this.exactJobs.shift();
        if (exact) {
          try {
            const cached = this.cache.get(exact.key);
            if (cached) {
              if (exact.interactive) {
                this.requestedKey = exact.key;
                this.adopt(exact.key, this.frameFor(exact.time), cached);
              }
              exact.resolve(cached);
              continue;
            }
            const frame = await this.decode(
              this.timeForFrame(this.frameFor(exact.time)),
              exact.resolution,
              exact.key,
              exact.generation,
              exact.interactive,
            );
            if (exact.interactive && frame)
              this.adopt(exact.key, this.frameFor(exact.time), frame);
            exact.resolve(frame);
          } catch (error) {
            exact.reject(error);
          }
          continue;
        }
        const preview = this.previewWanted;
        if (!preview) break;
        this.previewWanted = null;
        this.requestedKey = preview.key;
        if (!this.cache.has(preview.key)) {
          await this.decode(
            this.timeForFrame(this.frameFor(preview.time)),
            preview.resolution,
            preview.key,
            preview.generation,
            false,
          );
        } else {
          const cached = this.cache.get(preview.key);
          if (cached)
            this.adopt(preview.key, this.frameFor(preview.time), cached);
        }
      }
    } finally {
      this.busy = false;
      const waiters = this.previewWaiters;
      this.previewWaiters = [];
      const frame = this.cache.get(this.requestedKey) ?? this.current;
      waiters.forEach((resolve) => resolve(frame));
      if (this.exactJobs.length || this.previewWanted) void this.pump();
    }
  }

  private dropStalePrefetch() {
    const wanted = Number.parseInt(this.requestedKey, 10);
    if (!Number.isFinite(wanted)) return;
    this.exactJobs = this.exactJobs.filter((job) => {
      if (job.interactive) return true;
      const frame = Number.parseInt(job.key, 10);
      return (
        Number.isFinite(frame) &&
        frame >= wanted - PREFETCH_BEHIND &&
        job.generation === this.generation
      );
    });
  }

  private streamFits(stream: DecodeStream, mediaTime: number) {
    if (mediaTime + 1e-4 < stream.lastTimestamp) return false;
    return mediaTime - stream.lastTimestamp <= STREAM_AHEAD_SLACK;
  }

  private closeStream(stream: DecodeStream) {
    stream.pending?.close();
    stream.pending = null;
    void stream.iterator.return?.();
  }

  private resetStreams() {
    this.streams.forEach((stream) => this.closeStream(stream));
    this.streams = [];
  }

  private takeStream(mediaTime: number) {
    const existing = this.streams.find((stream) =>
      this.streamFits(stream, mediaTime),
    );
    if (existing) return existing;
    // Reverse or far-forward seeks: drop every open decoder so WebCodecs does not
    // accumulate hung hardware sessions after long scrub/play sessions.
    const needsReset =
      this.streams.length > 0 &&
      this.streams.every(
        (stream) => mediaTime + 1e-4 < stream.lastTimestamp,
      );
    if (needsReset || this.streams.length >= MAX_DECODE_STREAMS) {
      if (needsReset) this.resetStreams();
      else {
        const victim = this.streams.reduce((farthest, stream) =>
          Math.abs(stream.lastTimestamp - mediaTime) >
          Math.abs(farthest.lastTimestamp - mediaTime)
            ? stream
            : farthest,
        );
        this.streams = this.streams.filter((stream) => stream !== victim);
        this.closeStream(victim);
      }
    }
    const stream: DecodeStream = {
      iterator: this.sink.samples(mediaTime),
      lastTimestamp: mediaTime - 1,
      pending: null,
    };
    this.streams.push(stream);
    return stream;
  }

  private async readSample(
    stream: DecodeStream,
    mediaTime: number,
  ): Promise<VideoSample | null> {
    let chosen: VideoSample | null = null;
    const consider = (sample: VideoSample) => {
      if (sample.timestamp <= mediaTime + 1e-4) {
        chosen?.close();
        chosen = sample;
        stream.lastTimestamp = sample.timestamp;
        return "continue" as const;
      }
      if (!chosen) {
        chosen = sample;
        stream.lastTimestamp = sample.timestamp;
        return "done" as const;
      }
      stream.pending = sample;
      return "done" as const;
    };
    if (stream.pending) {
      const pending = stream.pending;
      stream.pending = null;
      if (consider(pending) === "done") return chosen as VideoSample | null;
    }
    while (true) {
      const next = await stream.iterator.next();
      if (next.done) return chosen as VideoSample | null;
      if (consider(next.value) === "done") return chosen as VideoSample | null;
    }
  }

  private readSampleWithTimeout(mediaTime: number, ms = 2500) {
    return new Promise<VideoSample | null>((resolve) => {
      let settled = false;
      const finish = (sample: VideoSample | null) => {
        if (settled) {
          sample?.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(sample);
      };
      const timer = setTimeout(() => {
        // Hung WebCodecs session — drop iterators so the pump can recover.
        this.resetStreams();
        finish(null);
      }, ms);
      void this.readSample(this.takeStream(mediaTime), mediaTime).then(
        (sample) => finish(sample),
        () => {
          this.resetStreams();
          finish(null);
        },
      );
    });
  }

  private async decode(
    time: number,
    resolution: number,
    key: string,
    _generation: number,
    _interactive: boolean,
  ) {
    const mediaTime = this.firstTimestamp + time;
    let sample = await this.readSampleWithTimeout(mediaTime);
    if (!sample) {
      // One retry on a fresh stream after timeout/failure.
      sample = await this.readSampleWithTimeout(mediaTime);
    }
    if (!sample) return null;
    // Always cache — even if the playhead moved while this decode was in flight.
    // Throwing away samples on generation mismatch left the cache empty during
    // fast scrub, so the canvas stayed on last-good until an old LRU hit.
    return this.cacheSample(sample, resolution, key);
  }

  private async orientedBitmap(sample: VideoSample, resolution: number) {
    const width = Math.max(1, Math.round(this.width * resolution));
    const height = Math.max(1, Math.round(this.height * resolution));
    // VideoFrame / createImageBitmap ignore container rotation metadata. Bake the
    // display orientation into pixels so portrait phone footage is upright and
    // displayWidth/displayHeight match the bitmap aspect.
    if (sample.rotation !== 0) {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create a canvas for oriented video frames.");
      sample.draw(context, 0, 0, width, height);
      return createImageBitmap(canvas);
    }
    const frame = sample.toVideoFrame();
    try {
      if (resolution === 1) return await createImageBitmap(frame);
      return await createImageBitmap(frame, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: resolution <= 0.25 ? "pixelated" : "low",
      });
    } finally {
      frame.close();
    }
  }

  private async cacheSample(sample: VideoSample, resolution: number, key: string) {
    try {
      const bitmap = await this.orientedBitmap(sample, resolution);
      this.cache.set(key, bitmap);
      this.touch(key);
      if (key === this.requestedKey)
        this.adopt(key, Number.parseInt(key, 10), bitmap);
      while (this.cache.size > CACHE_SIZE) {
        let evicted = false;
        for (const oldest of this.cache.keys()) {
          if (
            oldest === this.requestedKey ||
            oldest === this.currentKey ||
            this.recentKeys.includes(oldest)
          )
            continue;
          const bitmapToClose = this.cache.get(oldest);
          this.cache.delete(oldest);
          if (bitmapToClose !== this.current) bitmapToClose?.close();
          evicted = true;
          break;
        }
        if (!evicted) break;
      }
      return bitmap;
    } finally {
      sample.close();
    }
  }

  dispose() {
    this.generation += 1;
    this.resetStreams();
    this.cache.forEach((frame) => frame.close());
    this.cache.clear();
    this.current = null;
    this.currentKey = "";
    this.currentFrame = -1;
    this.input.dispose();
  }
}
