import type { Paint, TimelineItem } from "@workspace/editor-core";
import {
  isSolidPaint,
  normalizePaint,
  timeToSeconds,
} from "@workspace/editor-core";
import { isTransparentBackgroundCss, rasterizePaint } from "../paint";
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
import {
  loadSvgImage,
  svgMarkupAtPixelSize,
  svgRasterEdge,
} from "./svg-raster";

export type SequenceCompositorConfig = {
  sequence: {
    id?: string;
    width: number;
    height: number;
    tracks: Array<{
      order: number;
      visible: boolean;
      kind: string;
      items: TimelineItem[];
    }>;
  } | null;
  /** All project sequences for nested composition lookup. */
  sequences?: Map<
    string,
    {
      id?: string;
      width: number;
      height: number;
      tracks: Array<{
        order: number;
        visible: boolean;
        kind: string;
        items: TimelineItem[];
      }>;
    }
  >;
  sequenceBackgrounds?: Map<string, Paint | string>;
  assets: Map<string, CompositorAsset>;
  background: Paint | string;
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

type SvgRasterState = {
  sourceUrl: string | null;
  text: string | null;
  textFailed: boolean;
  width: number;
  height: number;
  image: HTMLImageElement | null;
  busy: boolean;
  failedSize: string | null;
  wanted: { width: number; height: number } | null;
  waiters: Array<{
    width: number;
    height: number;
    resolve: (image: HTMLImageElement | null) => void;
  }>;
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
    sequences: new Map(),
    sequenceBackgrounds: new Map(),
    assets: new Map(),
    background: "#000000",
    resolution: 1,
  };
  private compositionTargets: FramebufferTarget[] = [];
  private compositionDepth = 0;
  private playhead = 0;
  private mode: PlayheadMode = "scrub";
  private disposed = false;
  private renderQueued = false;
  private rendering = false;
  private onFrameReady: (() => void) | null = null;
  private stillCache = new Map<string, { url: string; image: HTMLImageElement }>();
  private svgRasters = new Map<string, SvgRasterState>();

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
    if (config.assets) {
      this.ensureStills(config.assets);
      for (const id of this.svgRasters.keys()) {
        if (!config.assets.has(id)) this.svgRasters.delete(id);
      }
    }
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
    this.svgRasters.clear();
    clearLayerRasterCache();
    this.display = null;
  }

  private teardownGl() {
    const gl = this.glContext?.gl;
    if (gl) {
      this.effects?.dispose();
      destroyFramebuffer(gl, this.presentation);
      for (const target of this.compositionTargets) {
        destroyFramebuffer(gl, target);
      }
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
    this.compositionTargets = [];
    this.compositionDepth = 0;
    this.sourceTexture = null;
    this.layer = null;
    this.blit = null;
    this.glContext = null;
    this.glCanvas = null;
  }

  private collectMediaAssetIds(
    commands: DrawCommand[],
    used: Set<string>,
  ) {
    for (const command of commands) {
      if (command.kind === "media") used.add(command.assetId);
      if (command.kind === "composition") {
        this.collectMediaAssetIds(command.nested.commands, used);
      }
    }
  }

  private idleUnusedVideoPreviews(scene: SceneFrame) {
    // Incomplete scrub frames omit media commands that are still decoding. Idling
    // those previews clears held frames and causes nested layers to flicker in.
    if (!scene.mediaComplete) return;
    const used = new Set<string>();
    this.collectMediaAssetIds(scene.commands, used);
    for (const [id, asset] of this.config.assets) {
      if (asset.videoPreview && !used.has(id)) asset.videoPreview.idle();
    }
  }

  private hasIncompleteComposition(scene: SceneFrame): boolean {
    for (const command of scene.commands) {
      if (command.kind !== "composition") continue;
      if (!command.nested.mediaComplete) return true;
      if (this.hasIncompleteComposition(command.nested)) return true;
    }
    return false;
  }

  private ensureStills(assets: Map<string, CompositorAsset>) {
    for (const [id, asset] of assets) {
      if (asset.frameSource) continue;
      if (!asset.fileType.startsWith("image/")) continue;
      const cached = this.stillCache.get(id);
      let image = cached?.url === asset.url ? cached.image : null;
      if (!image) {
        image = new Image();
        image.src = asset.url;
        image.decode?.().then(() => this.onFrameReady?.()).catch(() => undefined);
        image.onload = () => this.onFrameReady?.();
        this.stillCache.set(id, { url: asset.url, image });
      }
      asset.stillImage = image;
    }
  }

  private sharingAssetIds(time: number): Set<string> {
    const shared = new Set<string>();
    const sequence = this.config.sequence;
    if (!sequence) return shared;
    const counts = new Map<string, number>();
    const visit = (
      seq: NonNullable<SequenceCompositorConfig["sequence"]>,
      at: number,
      depth: number,
    ) => {
      for (const track of seq.tracks) {
        for (const item of track.items) {
          if (!item.enabled || !activeAt(item, at)) continue;
          if (
            item.kind === "composition" &&
            item.sequenceId &&
            depth > 0
          ) {
            const nested = this.config.sequences?.get(item.sequenceId);
            if (nested) {
              visit(nested, sourceTimeFor(item, at), depth - 1);
            }
            continue;
          }
          if (!item.assetId) continue;
          counts.set(item.assetId, (counts.get(item.assetId) ?? 0) + 1);
        }
      }
    };
    visit(sequence, time, 32);
    for (const [id, count] of counts) if (count > 1) shared.add(id);
    return shared;
  }

  private async awaitExactFrames(time: number) {
    const sequence = this.config.sequence;
    if (!sequence) return;
    const requests: Array<Promise<ImageBitmap | null>> = [];
    const visit = (
      host: NonNullable<SequenceCompositorConfig["sequence"]>,
      hostTime: number,
      depth: number,
    ) => {
      if (depth <= 0) return;
      for (const track of host.tracks) {
        for (const item of track.items) {
          if (!item.enabled || !activeAt(item, hostTime)) continue;
          if (item.kind === "composition" && item.sequenceId) {
            const nested = this.config.sequences?.get(item.sequenceId);
            if (!nested) continue;
            visit(nested, sourceTimeFor(item, hostTime), depth - 1);
            continue;
          }
          if (!item.assetId) continue;
          const asset = this.config.assets.get(item.assetId);
          if (!asset) continue;
          if (asset.frameSource) {
            requests.push(
              asset.frameSource.requestFrame(
                sourceTimeFor(item, hostTime),
                this.config.resolution || 1,
              ),
            );
            continue;
          }
          if (asset.fileType !== "image/svg+xml") continue;
          const srcW = asset.stillImage?.naturalWidth || asset.width;
          const srcH = asset.stillImage?.naturalHeight || asset.height;
          if (srcW <= 0 || srcH <= 0) continue;
          svgRequests.push(
            this.ensureSvgRaster(
              asset,
              svgRasterEdge(
                srcW,
                item.transform.scale.x,
                this.config.resolution,
              ),
              svgRasterEdge(
                srcH,
                item.transform.scale.y,
                this.config.resolution,
              ),
            ),
          );
        }
      }
    };
    const svgRequests: Array<Promise<HTMLImageElement | null>> = [];
    visit(sequence, time, 32);
    await Promise.all([...requests, ...svgRequests]);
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
        sequences: this.config.sequences,
        sequenceBackgrounds: this.config.sequenceBackgrounds,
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

      // Prefer freshly painted media (including drifted video-element frames)
      // over last-good. Incomplete nested compositions must not adopt — partial
      // nested layers popping in as each decode finishes is what flickers scrub.
      const paintedMedia = scene.commands.some(
        (command) => command.kind === "media",
      );
      const incompleteComposition = this.hasIncompleteComposition(scene);
      const shouldAdopt =
        options?.adoptAlways ||
        scene.mediaComplete ||
        (paintedMedia && !incompleteComposition) ||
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
    this.compositionDepth = 0;
    resizeFramebuffer(gl, presentation, scene.width, scene.height);

    gl.bindFramebuffer(gl.FRAMEBUFFER, presentation.framebuffer);
    gl.viewport(0, 0, scene.width, scene.height);
    this.clearWithBackground(
      gl,
      layer,
      sourceTexture,
      scene.background,
      scene.width,
      scene.height,
      seqW,
      seqH,
      presentation,
    );
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.disable(gl.DEPTH_TEST);

    for (const command of scene.commands) {
      this.drawCommand(
        gl,
        effects,
        layer,
        sourceTexture,
        command,
        seqW,
        seqH,
        presentation,
      );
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

  /**
   * Solid paints clear via `gl.clearColor`. Gradients clear transparent then
   * upload a fullscreen 2D raster of the paint before layers draw.
   */
  private clearWithBackground(
    gl: WebGL2RenderingContext,
    layer: LayerProgram,
    sourceTexture: WebGLTexture,
    background: Paint | string,
    pixelWidth: number,
    pixelHeight: number,
    seqW: number,
    seqH: number,
    target: FramebufferTarget,
  ) {
    if (
      typeof background === "string" &&
      isTransparentBackgroundCss(background)
    ) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const paint = normalizePaint(background, "#000000");
    if (isSolidPaint(paint)) {
      const bg = parseCssColor(paint.color);
      gl.clearColor(bg[0], bg[1], bg[2], bg[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const raster = rasterizePaint(paint, pixelWidth, pixelHeight);
    if (!raster) return;
    uploadTexture(gl, sourceTexture, raster, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.disable(gl.BLEND);
    gl.useProgram(layer.program);
    gl.bindVertexArray(layer.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(layer.locations.image, 0);
    gl.uniform2f(layer.locations.resolution, seqW, seqH);
    gl.uniform2f(layer.locations.center, seqW / 2, seqH / 2);
    gl.uniform2f(layer.locations.size, seqW, seqH);
    gl.uniform1f(layer.locations.rotation, 0);
    gl.uniform2f(layer.locations.scale, 1, 1);
    gl.uniform1f(layer.locations.opacity, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private drawCommand(
    gl: WebGL2RenderingContext,
    effects: EffectPipeline,
    layer: LayerProgram,
    sourceTexture: WebGLTexture,
    command: DrawCommand,
    seqW: number,
    seqH: number,
    target: FramebufferTarget,
  ) {
    if (command.kind === "composition") {
      this.drawCompositionCommand(
        gl,
        effects,
        layer,
        sourceTexture,
        command,
        seqW,
        seqH,
        target,
      );
      return;
    }

    let sx = 0;
    let sy = 0;
    let sw = 1;
    let sh = 1;
    const destW = command.kind === "media" ? command.destWidth : command.width;
    const destH = command.kind === "media" ? command.destHeight : command.height;
    let source = command.source;
    let stageDestW = destW;
    let stageDestH = destH;

    if (command.kind === "media") {
      let sourceWidth = command.sourceWidth;
      let sourceHeight = command.sourceHeight;
      const asset = this.config.assets.get(command.assetId);
      if (
        asset?.fileType === "image/svg+xml" &&
        sourceWidth > 0 &&
        sourceHeight > 0
      ) {
        const resolution = this.config.resolution || 1;
        const rasterW = svgRasterEdge(sourceWidth, command.scaleX, resolution);
        const rasterH = svgRasterEdge(sourceHeight, command.scaleY, resolution);
        const raster = this.svgRasterNow(asset, rasterW, rasterH);
        if (raster?.naturalWidth && raster.naturalHeight) {
          // Draw the vector at the on-screen pixel size, then place that
          // bitmap 1:1. The layer shader still applies scale.
          source = raster;
          sourceWidth = raster.naturalWidth;
          sourceHeight = raster.naturalHeight;
          stageDestW = sourceWidth / resolution;
          stageDestH = sourceHeight / resolution;
        }
      }
      const { crop } = command;
      sx = (crop.left / 100) * sourceWidth;
      sy = (crop.top / 100) * sourceHeight;
      sw = sourceWidth * (1 - (crop.left + crop.right) / 100);
      sh = sourceHeight * (1 - (crop.top + crop.bottom) / 100);
      if (source !== command.source) {
        const cropX = 1 - (crop.left + crop.right) / 100;
        const cropY = 1 - (crop.top + crop.bottom) / 100;
        stageDestW *= cropX;
        stageDestH *= cropY;
      }
    } else {
      sw = command.width;
      sh = command.height;
    }

    // Stage crop into source texture via temporary 2d canvas for correct UV crop.
    const staged = this.stageSource(source, sx, sy, sw, sh, stageDestW, stageDestH);
    if (!staged) return;
    uploadTexture(gl, sourceTexture, staged, false);

    const effected = effects.apply(
      sourceTexture,
      staged.width,
      staged.height,
      command.effects,
    );

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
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

  private acquireCompositionTarget(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
  ): FramebufferTarget | null {
    const index = this.compositionDepth;
    this.compositionDepth += 1;
    let target = this.compositionTargets[index];
    if (!target) {
      const created = createFramebuffer(gl, width, height);
      if (!created) {
        this.compositionDepth -= 1;
        return null;
      }
      this.compositionTargets[index] = created;
      target = created;
    } else {
      resizeFramebuffer(gl, target, width, height);
    }
    return target;
  }

  private releaseCompositionTarget() {
    this.compositionDepth = Math.max(0, this.compositionDepth - 1);
  }

  private drawCompositionCommand(
    gl: WebGL2RenderingContext,
    effects: EffectPipeline,
    layer: LayerProgram,
    sourceTexture: WebGLTexture,
    command: Extract<DrawCommand, { kind: "composition" }>,
    seqW: number,
    seqH: number,
    target: FramebufferTarget,
  ) {
    const nested = command.nested;
    const nestTarget = this.acquireCompositionTarget(
      gl,
      nested.width,
      nested.height,
    );
    if (!nestTarget) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, nestTarget.framebuffer);
    gl.viewport(0, 0, nestTarget.width, nestTarget.height);
    this.clearWithBackground(
      gl,
      layer,
      sourceTexture,
      nested.background,
      nestTarget.width,
      nestTarget.height,
      command.nestedWidth,
      command.nestedHeight,
      nestTarget,
    );
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );

    for (const nestedCommand of nested.commands) {
      this.drawCommand(
        gl,
        effects,
        layer,
        sourceTexture,
        nestedCommand,
        command.nestedWidth,
        command.nestedHeight,
        nestTarget,
      );
    }

    // Read nested FBO back through a 2d canvas so effects/staging stay shared.
    const staged = this.stageNestedTexture(
      gl,
      nestTarget,
      command.nestedWidth,
      command.nestedHeight,
    );
    this.releaseCompositionTarget();
    if (!staged) return;
    uploadTexture(gl, sourceTexture, staged, false);
    const effected = effects.apply(
      sourceTexture,
      staged.width,
      staged.height,
      command.effects,
    );

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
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
    gl.uniform2f(
      layer.locations.size,
      command.nestedWidth,
      command.nestedHeight,
    );
    gl.uniform1f(layer.locations.rotation, command.rotation);
    gl.uniform2f(layer.locations.scale, command.scaleX, command.scaleY);
    gl.uniform1f(layer.locations.opacity, command.opacity);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private nestedReadCanvas: HTMLCanvasElement | null = null;

  private stageNestedTexture(
    gl: WebGL2RenderingContext,
    target: FramebufferTarget,
    destW: number,
    destH: number,
  ): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const w = Math.max(1, Math.round(destW * this.config.resolution));
    const h = Math.max(1, Math.round(destH * this.config.resolution));
    if (!this.nestedReadCanvas) this.nestedReadCanvas = document.createElement("canvas");
    const canvas = this.nestedReadCanvas;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const pixels = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    // WebGL is bottom-up; flip into ImageData.
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      const src = (h - 1 - y) * w * 4;
      const dst = y * w * 4;
      image.data.set(pixels.subarray(src, src + w * 4), dst);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  private svgStateFor(id: string): SvgRasterState {
    let state = this.svgRasters.get(id);
    if (!state) {
      state = {
        sourceUrl: null,
        text: null,
        textFailed: false,
        width: 0,
        height: 0,
        image: null,
        busy: false,
        failedSize: null,
        wanted: null,
        waiters: [],
      };
      this.svgRasters.set(id, state);
    }
    return state;
  }

  /** Current vector raster at this pixel size, or null while it is decoding. */
  private svgRasterNow(
    asset: CompositorAsset,
    width: number,
    height: number,
  ): HTMLImageElement | null {
    const state = this.svgStateFor(asset.id);
    if (state.sourceUrl !== asset.url) {
      state.sourceUrl = asset.url;
      state.text = null;
      state.textFailed = false;
      state.image = null;
      state.width = 0;
      state.height = 0;
      state.failedSize = null;
    }
    state.wanted = { width, height };
    if (state.image && state.width === width && state.height === height) {
      return state.image;
    }
    this.kickSvgRaster(asset, state);
    return null;
  }

  private ensureSvgRaster(
    asset: CompositorAsset,
    width: number,
    height: number,
  ): Promise<HTMLImageElement | null> {
    const state = this.svgStateFor(asset.id);
    if (state.image && state.width === width && state.height === height) {
      return Promise.resolve(state.image);
    }
    return new Promise((resolve) => {
      state.waiters.push({ width, height, resolve });
      state.wanted = { width, height };
      this.kickSvgRaster(asset, state);
    });
  }

  private settleSvgWaiters(state: SvgRasterState) {
    const pending: SvgRasterState["waiters"] = [];
    for (const waiter of state.waiters) {
      if (
        state.image &&
        state.width === waiter.width &&
        state.height === waiter.height
      ) {
        waiter.resolve(state.image);
        continue;
      }
      const size = `${waiter.width}x${waiter.height}`;
      if (state.failedSize === size || state.textFailed) {
        waiter.resolve(null);
        continue;
      }
      pending.push(waiter);
    }
    state.waiters = pending;
  }

  private kickSvgRaster(asset: CompositorAsset, state: SvgRasterState) {
    const wanted = state.wanted;
    if (!wanted) return;
    if (state.textFailed) {
      this.settleSvgWaiters(state);
      return;
    }
    if (state.busy) return;
    if (state.image && state.width === wanted.width && state.height === wanted.height) {
      return;
    }
    const size = `${wanted.width}x${wanted.height}`;
    if (state.failedSize === size) return;
    const width = wanted.width;
    const height = wanted.height;
    state.busy = true;
    void this.renderSvgRaster(asset, state, width, height)
      .catch(() => {
        state.failedSize = `${width}x${height}`;
      })
      .finally(() => {
        state.busy = false;
        this.settleSvgWaiters(state);
        if (this.disposed) return;
        const next = state.wanted;
        if (
          next &&
          (next.width !== state.width || next.height !== state.height) &&
          state.failedSize !== `${next.width}x${next.height}`
        ) {
          this.kickSvgRaster(asset, state);
          return;
        }
        this.scheduleRender();
      });
  }

  private async renderSvgRaster(
    asset: CompositorAsset,
    state: SvgRasterState,
    width: number,
    height: number,
  ) {
    if (!state.text && !state.textFailed) {
      try {
        const response = await fetch(asset.url);
        if (!response.ok) throw new Error("Could not read SVG");
        state.text = await response.text();
      } catch {
        state.textFailed = true;
        throw new Error("Could not read SVG");
      }
    }
    if (!state.text) throw new Error("Could not read SVG");
    const markup = svgMarkupAtPixelSize(state.text, width, height, {
      width: asset.width || width,
      height: asset.height || height,
    });
    if (!markup) throw new Error("Could not rasterize SVG");
    const image = await loadSvgImage(markup);
    if (this.disposed) return;
    state.image = image;
    state.width = width;
    state.height = height;
    state.failedSize = null;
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
