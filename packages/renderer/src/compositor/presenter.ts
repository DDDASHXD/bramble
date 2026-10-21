/**
 * Last-good presentation buffer (canvas-backed).
 * Never clears the display canvas to the sequence background while waiting on decode;
 * instead keeps showing the previous complete composite.
 */

export class Presenter {
  private lastGood: HTMLCanvasElement | null = null;
  private hasContent = false;

  /** Store a completed frame as the last-good picture (cheap drawImage copy). */
  adopt(source: CanvasImageSource, width: number, height: number) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (typeof document === "undefined") return;
    if (!this.lastGood) this.lastGood = document.createElement("canvas");
    const canvas = this.lastGood;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(source, 0, 0, w, h);
    this.hasContent = true;
  }

  /** Blit last-good (or clear once if never had a frame) onto the display canvas. */
  present(display: HTMLCanvasElement) {
    const ctx = display.getContext("2d");
    if (!ctx) return;
    if (this.lastGood && this.hasContent) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.lastGood, 0, 0, display.width, display.height);
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, display.width, display.height);
  }

  hasFrame() {
    return this.hasContent;
  }

  /** Off-DOM canvas with the last complete frame (safe to drawImage while Timeline is hidden). */
  getCanvas(): HTMLCanvasElement | null {
    return this.hasContent ? this.lastGood : null;
  }

  dispose() {
    this.lastGood = null;
    this.hasContent = false;
  }
}
