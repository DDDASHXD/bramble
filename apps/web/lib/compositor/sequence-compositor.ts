import type { TimelineItem } from "@workspace/editor-core";
import { timeToSeconds } from "@workspace/editor-core";
import { EffectPipeline } from "./effect-pipeline";
import type {
  CompositorAsset,
  DrawCommand,
  PlayheadMode,
  SceneFrame,
} from "./draw-list";
import {
  createFramebuffer,
  createGlContext,
  destroyFramebuffer,
  linkProgram,
  parseCssColor,
  resizeFramebuffer,
  uploadTexture,
  type FramebufferTarget,
  type GlContext,
} from "./gl-context";
import { Presenter } from "./presenter";
import { activeAt, buildSceneFrame, sourceTimeFor } from "./scene-builder";
import { BLIT_FRAG, FULLSCREEN_VERT, LAYER_VERT } from "./shaders";
import { clearLayerRasterCache } from "./layer-raster";

export type SequenceCompositorConfig = {
  sequence: {
    width: number;
    height: number;
    tracks: Array<{
      order: number;
      visible: boolean;
      kind: string;
      items: TimelineItem[];
    }>;
  } | null;
  assets: Map<string, CompositorAsset>;
  background: string;
  resolution: number;
  hideDrawingAssetId?: string | null;
};

type LayerProgram = {
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  locations: {
    unit: number;
    texCoord: number;
    resolution: WebGLUniformLocation;
    center: WebGLUniformLocation;
    size: WebGLUniformLocation;
    rotation: WebGLUniformLocation;
    scale: WebGLUniformLocation;
    image: WebGLUniformLocation;
    opacity: WebGLUniformLocation;
  };
};

type BlitProgram = {
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
};

/**
 * GPU sequence compositor. Owns the paint loop independently of React.
 * Interactive scrub/play always hold prior frames; export uses renderExact.
 */
export class SequenceCompositor {
  private display: HTMLCanvasElement | null = null;
  private glCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  private glContext: GlContext | null = null;
  private effects: EffectPipeline | null = null;
  private presentation: FramebufferTarget | null = null;
  private layer: LayerProgram | null = null;
  private blit: BlitProgram | null = null;
  private sourceTexture: WebGLTexture | null = null;
  private readonly presenter = new Presenter();
  private config: SequenceCompositorConfig = {
    sequence: null,
    assets: new Map(),
    background: "#000000",
    resolution: 1,
  };
  private playhead = 0;
  private mode: PlayheadMode = "scrub";
  private disposed = false;
  private renderQueued = false;
  private rendering = false;
  private onFrameReady: (() => void) | null = null;
  private stillCache = new Map<string, HTMLImageElement>();

  attach(canvas: HTMLCanvasElement | null) {
    if (this.display === canvas) return;
    this.teardownGl();
    this.display = canvas;
    if (!canvas) return;
    // Render on an offscreen WebGL2 canvas, then blit to the display 2d canvas
    // so export toBlob and CSS sizing stay reliable.
    const glCanvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(canvas.width || 1, canvas.height || 1)
        : document.createElement("canvas");
    if (!(glCanvas instanceof OffscreenCanvas)) {
      glCanvas.width = canvas.width || 1;
      glCanvas.height = canvas.height || 1;
    }
    this.glCanvas = glCanvas;
    this.glContext = createGlContext(glCanvas);
    if (!this.glContext) {
      console.warn("WebGL2 unavailable; sequence compositor disabled.");
      return;
    }
    const gl = this.glContext.gl;
    this.effects = new EffectPipeline(gl);
    this.sourceTexture = gl.createTexture();
    this.layer = this.createLayerProgram(gl);
    this.blit = this.createBlitProgram(gl);
    this.presentation = createFramebuffer(
      gl,
      canvas.width || 1,
      canvas.height || 1,
    );
    this.scheduleRender();
  }

  setOnFrameReady(callback: (() => void) | null) {
    this.onFrameReady = callback;
  }

  setConfig(config: Partial<SequenceCompositorConfig>) {
    this.config = { ...this.config, ...config };
    if (config.assets) this.ensureStills(config.assets);
    this.scheduleRender();
  }

  setPlayhead(time: number, mode: PlayheadMode = "scrub") {
    this.playhead = Math.max(0, time);
    this.mode = mode;
    this.scheduleRender();
  }

  /**
   * Last complete composite as an off-DOM canvas.
   * Prefer this over the Timeline display canvas when mirroring (e.g. Vector tab),
   * because the Timeline panel is `hidden` and browsers often return an empty bitmap.
   */
  getSnapshotCanvas(): HTMLCanvasElement | null {
    return this.presenter.getCanvas();
  }

  /** Headless exact-frame render for export/thumbnails. Paints the display canvas. */
  async renderExact(time: number): Promise<void> {
    this.playhead = Math.max(0, time);
    this.mode = "exact";
    const previousResolution = this.config.resolution;
    this.config = { ...this.config, resolution: 1 };
    await this.awaitExactFrames(time);
    await this.renderNow({ forcePresent: true, adoptAlways: true });
    this.config = { ...this.config, resolution: previousResolution };
    this.mode = "scrub";
  }

  dispose() {
    this.disposed = true;
    this.teardownGl();
    this.presenter.dispose();
    this.stillCache.clear();
    clearLayerRasterCache();
    this.display = null;
  }

  private teardownGl() {
    const gl = this.glContext?.gl;
    if (gl) {
      this.effects?.dispose();
      destroyFramebuffer(gl, this.presentation);
      if (this.sourceTexture) gl.deleteTexture(this.sourceTexture);
      if (this.layer) {
        gl.deleteProgram(this.layer.program);
        gl.deleteBuffer(this.layer.buffer);
        gl.deleteVertexArray(this.layer.vao);
      }
      if (this.blit) {
        gl.deleteProgram(this.blit.program);
        gl.deleteBuffer(this.blit.buffer);
        gl.deleteVertexArray(this.blit.vao);
      }
    }
    this.effects = null;
    this.presentation = null;
    this.sourceTexture = null;
    this.layer = null;
    this.blit = null;
    this.glContext = null;
    this.glCanvas = null;
  }

  private idleUnusedVideoPreviews(scene: SceneFrame) {
    const used = new Set<string>();
    for (const command of scene.commands) {
      if (command.kind === "media") used.add(command.assetId);
    }
    for (const [id, asset] of this.config.assets) {
      if (asset.videoPreview && !used.has(id)) asset.videoPreview.idle();
    }
  }

  private ensureStills(assets: Map<string, CompositorAsset>) {
    for (const [id, asset] of assets) {
      if (asset.frameSource) continue;
      if (!asset.fileType.startsWith("image/")) continue;
      let image = this.stillCache.get(id) ?? asset.stillImage ?? null;
      if (!image) {
        image = new Image();
        image.src = asset.url;
        image.decode?.().then(() => this.onFrameReady?.()).catch(() => undefined);
        image.onload = () => this.onFrameReady?.();
        this.stillCache.set(id, image);
      }
      asset.stillImage = image;
    }
  }

  private sharingAssetIds(time: number): Set<string> {
    const shared = new Set<string>();
    const sequence = this.config.sequence;
    if (!sequence) return shared;
    const counts = new Map<string, number>();
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (!item.assetId || !item.enabled || !activeAt(item, time)) continue;
        counts.set(item.assetId, (counts.get(item.assetId) ?? 0) + 1);
      }
    }
    for (const [id, count] of counts) if (count > 1) shared.add(id);
    return shared;
  }

  private async awaitExactFrames(time: number) {
    const sequence = this.config.sequence;
    if (!sequence) return;
    const requests: Array<Promise<ImageBitmap | null>> = [];
    for (const track of sequence.tracks) {
      for (const item of track.items) {
        if (!item.enabled || !activeAt(item, time) || !item.assetId) continue;
        const asset = this.config.assets.get(item.assetId);
        if (!asset?.frameSource) continue;
        const sourceTime = sourceTimeFor(item, time);
        requests.push(asset.frameSource.requestFrame(sourceTime, 1));
      }
    }
    await Promise.all(requests);
  }

  private scheduleRender() {
    if (this.disposed || this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      void this.renderNow();
    });
  }

  private async renderNow(options?: {
    forcePresent?: boolean;
    adoptAlways?: boolean;
  }) {
    if (this.disposed || this.rendering) {
      if (this.rendering) this.scheduleRender();
      return;
    }
    const display = this.display;
    const glContext = this.glContext;
    const sequence = this.config.sequence;
    if (!display || !glContext || glContext.lost || !sequence) return;

    this.rendering = true;
    try {
      const resolution = this.config.resolution;
      const pixelWidth = Math.max(1, Math.round(sequence.width * resolution));
      const pixelHeight = Math.max(1, Math.round(sequence.height * resolution));
      if (display.width !== pixelWidth || display.height !== pixelHeight) {
        display.width = pixelWidth;
        display.height = pixelHeight;
      }
      if (this.glCanvas) {
        if (
          this.glCanvas.width !== pixelWidth ||
          this.glCanvas.height !== pixelHeight
        ) {
          this.glCanvas.width = pixelWidth;
          this.glCanvas.height = pixelHeight;
        }
      }

      this.ensureStills(this.config.assets);
      const scene = buildSceneFrame({
        sequence,
        time: this.playhead,
        mode: this.mode,
        resolution,
        background: this.config.background,
        assets: this.config.assets,
        hideDrawingAssetId: this.config.hideDrawingAssetId,
        sharingAssetIds: this.sharingAssetIds(this.playhead),
        onFrameDecoded: () => {
          this.onFrameReady?.();
          this.scheduleRender();
        },
      });
      this.idleUnusedVideoPreviews(scene);

      const painted = this.paintScene(scene);
      if (!painted || !this.glCanvas) {
        // Fall back to last-good so the display never flashes empty.
        this.presenter.present(display);
        return;
      }

      // Prefer any freshly painted media (including drifted video-element frames)
      // over last-good. last-good only covers truly empty paints (cold start).
      const paintedMedia = scene.commands.some(
        (command) => command.kind === "media",
      );
      const shouldAdopt =
        options?.adoptAlways ||
        scene.mediaComplete ||
        paintedMedia ||
        !this.presenter.hasFrame();
      if (shouldAdopt || options?.forcePresent) {
        this.blitGlToDisplay(display, pixelWidth, pixelHeight);
        // Snapshot from the offscreen GL canvas — not the Timeline display canvas —
        // so Vector/Preview mirrors stay valid while the Timeline tab is `hidden`.
        this.presenter.adopt(
          this.glCanvas as CanvasImageSource,
          pixelWidth,
          pixelHeight,
        );
      } else {
        // Incomplete cold frame: keep showing last-good instead of a dark partial.
        this.presenter.present(display);
      }
    } finally {
      this.rendering = false;
    }
  }

  private paintScene(scene: SceneFrame): boolean {
    const glContext = this.glContext;
    const effects = this.effects;
    const layer = this.layer;
    const blit = this.blit;
    const presentation = this.presentation;
    const sourceTexture = this.sourceTexture;
    if (!glContext || !effects || !layer || !blit || !presentation || !sourceTexture)
      return false;

    const gl = glContext.gl;
    const seqW = this.config.sequence!.width;
    const seqH = this.config.sequence!.height;
    resizeFramebuffer(gl, presentation, scene.width, scene.height);

    gl.bindFramebuffer(gl.FRAMEBUFFER, presentation.framebuffer);
    gl.viewport(0, 0, scene.width, scene.height);
    const bg = parseCssColor(scene.background);
    gl.clearColor(bg[0], bg[1], bg[2], bg[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.disable(gl.DEPTH_TEST);

    for (const command of scene.commands) {
      this.drawCommand(gl, effects, layer, sourceTexture, command, seqW, seqH);
    }

    // Blit presentation FBO → glCanvas default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.disable(gl.BLEND);
    gl.useProgram(blit.program);
    gl.bindVertexArray(blit.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, presentation.texture);
    const imageLoc = gl.getUniformLocation(blit.program, "u_image");
    const opacityLoc = gl.getUniformLocation(blit.program, "u_opacity");
    if (imageLoc) gl.uniform1i(imageLoc, 0);
    if (opacityLoc) gl.uniform1f(opacityLoc, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.flush();
    return true;
  }

  private blitGlToDisplay(
    display: HTMLCanvasElement,
    width: number,
    height: number,
  ) {
    if (!this.glCanvas) return;
    const ctx = display.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(this.glCanvas as CanvasImageSource, 0, 0, width, height);
  }

  private drawCommand(
    gl: WebGL2RenderingContext,
    effects: EffectPipeline,
    layer: LayerProgram,
    sourceTexture: WebGLTexture,
    command: DrawCommand,
    seqW: number,
    seqH: number,
  ) {
    let sx = 0;
    let sy = 0;
    let sw = 1;
    let sh = 1;
    let destW = command.kind === "media" ? command.destWidth : command.width;
    let destH = command.kind === "media" ? command.destHeight : command.height;

    if (command.kind === "media") {
      const { crop, sourceWidth, sourceHeight } = command;
      sx = (crop.left / 100) * sourceWidth;
      sy = (crop.top / 100) * sourceHeight;
      sw = sourceWidth * (1 - (crop.left + crop.right) / 100);
      sh = sourceHeight * (1 - (crop.top + crop.bottom) / 100);
    } else {
      sw = command.width;
      sh = command.height;
    }

    // Stage crop into source texture via temporary 2d canvas for correct UV crop.
    const staged = this.stageSource(command.source, sx, sy, sw, sh, destW, destH);
    if (!staged) return;
    uploadTexture(gl, sourceTexture, staged, false);

    const effected = effects.apply(
      sourceTexture,
      staged.width,
      staged.height,
      command.effects,
    );

    gl.bindFramebuffer(
      gl.FRAMEBUFFER,
      this.presentation!.framebuffer,
    );
    gl.viewport(0, 0, this.presentation!.width, this.presentation!.height);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.useProgram(layer.program);
    gl.bindVertexArray(layer.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, effected);
    gl.uniform1i(layer.locations.image, 0);
    gl.uniform2f(layer.locations.resolution, seqW, seqH);
    gl.uniform2f(layer.locations.center, command.centerX, command.centerY);
    gl.uniform2f(layer.locations.size, destW, destH);
    gl.uniform1f(layer.locations.rotation, command.rotation);
    gl.uniform2f(layer.locations.scale, command.scaleX, command.scaleY);
    gl.uniform1f(layer.locations.opacity, command.opacity);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private stageCanvas: HTMLCanvasElement | null = null;

  private stageSource(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    destW: number,
    destH: number,
  ): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const w = Math.max(1, Math.round(destW * this.config.resolution));
    const h = Math.max(1, Math.round(destH * this.config.resolution));
    if (!this.stageCanvas) this.stageCanvas = document.createElement("canvas");
    const canvas = this.stageCanvas;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = this.config.resolution < 1;
    try {
      ctx.drawImage(
        source,
        Math.max(0, sx),
        Math.max(0, sy),
        Math.max(1, sw),
        Math.max(1, sh),
        0,
        0,
        w,
        h,
      );
    } catch {
      // Closed/invalid ImageBitmap after LRU eviction — skip this layer.
      return null;
    }
    return canvas;
  }

  private createLayerProgram(gl: WebGL2RenderingContext): LayerProgram | null {
    const program = linkProgram(gl, LAYER_VERT, BLIT_FRAG);
    if (!program) return null;
    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!buffer || !vao) return null;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // unit quad centered at origin (−0.5…0.5), UV 0…1 top-left origin
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -0.5, -0.5, 0, 0, 0.5, -0.5, 1, 0, -0.5, 0.5, 0, 1, -0.5, 0.5, 0, 1, 0.5,
        -0.5, 1, 0, 0.5, 0.5, 1, 1,
      ]),
      gl.STATIC_DRAW,
    );
    const unit = gl.getAttribLocation(program, "a_unit");
    const texCoord = gl.getAttribLocation(program, "a_texCoord");
    if (unit >= 0) {
      gl.enableVertexAttribArray(unit);
      gl.vertexAttribPointer(unit, 2, gl.FLOAT, false, 16, 0);
    }
    if (texCoord >= 0) {
      gl.enableVertexAttribArray(texCoord);
      gl.vertexAttribPointer(texCoord, 2, gl.FLOAT, false, 16, 8);
    }
    const resolution = gl.getUniformLocation(program, "u_resolution");
    const center = gl.getUniformLocation(program, "u_center");
    const size = gl.getUniformLocation(program, "u_size");
    const rotation = gl.getUniformLocation(program, "u_rotation");
    const scale = gl.getUniformLocation(program, "u_scale");
    const image = gl.getUniformLocation(program, "u_image");
    const opacity = gl.getUniformLocation(program, "u_opacity");
    if (!resolution || !center || !size || !rotation || !scale || !image || !opacity)
      return null;
    return {
      program,
      vao,
      buffer,
      locations: {
        unit,
        texCoord,
        resolution,
        center,
        size,
        rotation,
        scale,
        image,
        opacity,
      },
    };
  }

  private createBlitProgram(gl: WebGL2RenderingContext): BlitProgram | null {
    const program = linkProgram(gl, FULLSCREEN_VERT, BLIT_FRAG);
    if (!program) return null;
    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!buffer || !vao) return null;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, -1, 1, 0, 1, 1, -1, 1, 0, 1, 1,
        1, 1,
      ]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "a_position");
    const texCoord = gl.getAttribLocation(program, "a_texCoord");
    if (position >= 0) {
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
    }
    if (texCoord >= 0) {
      gl.enableVertexAttribArray(texCoord);
      gl.vertexAttribPointer(texCoord, 2, gl.FLOAT, false, 16, 8);
    }
    return { program, vao, buffer };
  }
}

// Re-export helper for playhead consumers
export { timeToSeconds };
