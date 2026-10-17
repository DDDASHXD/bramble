/**
 * HTMLVideoElement-backed interactive preview.
 *
 * Play: `play()` + playbackRate; hard-seek only on large drift (keeps playback smooth).
 * Scrub: pause + coalesced `currentTime` seeks.
 * Exact/export stays on WebCodecs (`VideoFrameSource`).
 */

export class VideoElementPreview {
  readonly element: HTMLVideoElement;
  private seeking = false;
  private pending: number | null = null;
  private readonly waiters = new Set<() => void>();
  private lastRate = 1;

  private constructor(element: HTMLVideoElement) {
    this.element = element;
  }

  static create(url: string) {
    const element = document.createElement("video");
    element.muted = true;
    element.playsInline = true;
    element.preload = "auto";
    element.disablePictureInPicture = true;
    element.src = url;
    void element
      .play()
      .then(() => {
        element.pause();
        try {
          element.currentTime = 0;
        } catch {
          /* ignore */
        }
      })
      .catch(() => undefined);
    return new VideoElementPreview(element);
  }

  hasFrame() {
    return this.element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  }

  source(): CanvasImageSource {
    return this.element;
  }

  sourceWidth(fallback: number) {
    return this.element.videoWidth || fallback;
  }

  sourceHeight(fallback: number) {
    return this.element.videoHeight || fallback;
  }

  drift(time: number) {
    return Math.abs(this.element.currentTime - time);
  }

  /**
   * Keep the element playing aligned to timeline time.
   * Only seeks when drift exceeds `resyncSeconds` — seeking every frame is unwatchable.
   * When starting from pause, snaps once then plays.
   */
  syncPlay(time: number, playbackRate = 1, resyncSeconds = 0.35) {
    const rate = Math.max(0.05, Math.min(16, playbackRate));
    if (this.lastRate !== rate) {
      this.element.playbackRate = rate;
      this.lastRate = rate;
    }
    if (this.element.paused) {
      void this.seekTo(time).then((moved) => {
        void this.element.play().catch(() => undefined);
        return moved;
      });
      return;
    }
    if (this.drift(time) > resyncSeconds) void this.seekTo(time);
  }

  /**
   * Pause and scrub to `time` (coalesced).
   * Resolves `true` when a seek ran (callers should only repaint then).
   */
  syncScrub(time: number): Promise<boolean> {
    if (!this.element.paused) this.element.pause();
    return this.seekTo(time);
  }

  /** Pause without seeking — clip left the playhead. */
  idle() {
    if (!this.element.paused) this.element.pause();
  }

  private seekTo(time: number): Promise<boolean> {
    const duration = Number.isFinite(this.element.duration)
      ? this.element.duration
      : Number.POSITIVE_INFINITY;
    const target = Math.max(
      0,
      Math.min(Number.isFinite(duration) ? duration : time, time),
    );
    if (this.hasFrame() && Math.abs(this.element.currentTime - target) <= 1 / 60)
      return Promise.resolve(false);

    this.pending = target;
    return new Promise((resolve) => {
      this.waiters.add(() => resolve(true));
      void this.pump();
    });
  }

  private async pump() {
    if (this.seeking) return;
    this.seeking = true;
    try {
      while (this.pending !== null) {
        const target = this.pending;
        this.pending = null;
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            this.element.removeEventListener("seeked", finish);
            this.element.removeEventListener("error", finish);
            clearTimeout(timer);
            resolve();
          };
          const timer = setTimeout(finish, 400);
          this.element.addEventListener("seeked", finish, { once: true });
          this.element.addEventListener("error", finish, { once: true });
          try {
            this.element.currentTime = target;
          } catch {
            finish();
          }
        });
      }
    } finally {
      this.seeking = false;
      const waiters = [...this.waiters];
      this.waiters.clear();
      waiters.forEach((resolve) => resolve());
      if (this.pending !== null) void this.pump();
    }
  }

  dispose() {
    this.pending = null;
    this.waiters.clear();
    this.element.pause();
    this.element.removeAttribute("src");
    this.element.load();
  }
}
