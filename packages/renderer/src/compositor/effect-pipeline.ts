import type { EffectInstance, ParameterValue } from "@workspace/editor-core";
import { getEffectDefinition } from "../effects/registry";
import {
  createFramebuffer,
  destroyFramebuffer,
  linkProgram,
  resizeFramebuffer,
  type FramebufferTarget,
} from "./gl-context";
import {
  BLIT_FRAG,
  BRIGHTNESS_CONTRAST_FRAG,
  CHROMA_KEY_FRAG,
  CHROMATIC_ABERRATION_FRAG,
  EXPOSURE_FRAG,
  FULLSCREEN_VERT,
  GAUSSIAN_BLUR_FRAG,
  GLOW_COMPOSITE_FRAG,
  GLOW_THRESHOLD_FRAG,
  GRAIN_FRAG,
  HUE_SHIFT_FRAG,
  INVERT_FRAG,
  LEVELS_FRAG,
  PIXELATE_FRAG,
  SATURATION_FRAG,
  SHARPEN_FRAG,
  TEMPERATURE_TINT_FRAG,
  TWIRL_FRAG,
  VIGNETTE_FRAG,
  WAVE_WARP_FRAG,
} from "./shaders";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const parseHex = (value: unknown): { r: number; g: number; b: number } => {
  const raw = String(value ?? "#00ff00").trim().replace(/^#/, "");
  const hex =
    raw.length === 3
      ? [...raw].map((digit) => digit + digit).join("")
      : raw.padEnd(6, "0").slice(0, 6);
  const parsed = Number.parseInt(hex, 16);
  if (!Number.isFinite(parsed)) return { r: 0, g: 255, b: 0 };
  return {
    r: (parsed >> 16) & 255,
    g: (parsed >> 8) & 255,
    b: parsed & 255,
  };
};

type PassKind =
  | "blit"
  | "gaussian-blur"
  | "brightness-contrast"
  | "hue-shift"
  | "saturation-vibrance"
  | "levels"
  | "chroma-key"
  | "chromatic-aberration"
  | "vignette"
  | "grain"
  | "sharpen"
  | "exposure"
  | "temperature-tint"
  | "invert"
  | "pixelate"
  | "glow"
  | "wave-warp"
  | "twirl";

const PASS_KINDS = new Set<PassKind>([
  "gaussian-blur",
  "brightness-contrast",
  "hue-shift",
  "saturation-vibrance",
  "levels",
  "chroma-key",
  "chromatic-aberration",
  "vignette",
  "grain",
  "sharpen",
  "exposure",
  "temperature-tint",
  "invert",
  "pixelate",
  "glow",
  "wave-warp",
  "twirl",
]);

type ProgramSet = {
  blit: WebGLProgram;
  blur: WebGLProgram;
  brightness: WebGLProgram;
  hue: WebGLProgram;
  saturation: WebGLProgram;
  levels: WebGLProgram;
  chroma: WebGLProgram;
  chromatic: WebGLProgram;
  vignette: WebGLProgram;
  grain: WebGLProgram;
  sharpen: WebGLProgram;
  exposure: WebGLProgram;
  temperature: WebGLProgram;
  invert: WebGLProgram;
  pixelate: WebGLProgram;
  glowThreshold: WebGLProgram;
  glowComposite: WebGLProgram;
  wave: WebGLProgram;
  twirl: WebGLProgram;
  quad: WebGLBuffer;
  vao: WebGLVertexArrayObject;
};

export class EffectPipeline {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs: ProgramSet | null;
  private ping: FramebufferTarget | null = null;
  private pong: FramebufferTarget | null = null;
  private spare: FramebufferTarget | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.programs = this.buildPrograms();
  }

  private buildPrograms(): ProgramSet | null {
    const gl = this.gl;
    const blit = linkProgram(gl, FULLSCREEN_VERT, BLIT_FRAG);
    const blur = linkProgram(gl, FULLSCREEN_VERT, GAUSSIAN_BLUR_FRAG);
    const brightness = linkProgram(gl, FULLSCREEN_VERT, BRIGHTNESS_CONTRAST_FRAG);
    const hue = linkProgram(gl, FULLSCREEN_VERT, HUE_SHIFT_FRAG);
    const saturation = linkProgram(gl, FULLSCREEN_VERT, SATURATION_FRAG);
    const levels = linkProgram(gl, FULLSCREEN_VERT, LEVELS_FRAG);
    const chroma = linkProgram(gl, FULLSCREEN_VERT, CHROMA_KEY_FRAG);
    const chromatic = linkProgram(gl, FULLSCREEN_VERT, CHROMATIC_ABERRATION_FRAG);
    const vignette = linkProgram(gl, FULLSCREEN_VERT, VIGNETTE_FRAG);
    const grain = linkProgram(gl, FULLSCREEN_VERT, GRAIN_FRAG);
    const sharpen = linkProgram(gl, FULLSCREEN_VERT, SHARPEN_FRAG);
    const exposure = linkProgram(gl, FULLSCREEN_VERT, EXPOSURE_FRAG);
    const temperature = linkProgram(gl, FULLSCREEN_VERT, TEMPERATURE_TINT_FRAG);
    const invert = linkProgram(gl, FULLSCREEN_VERT, INVERT_FRAG);
    const pixelate = linkProgram(gl, FULLSCREEN_VERT, PIXELATE_FRAG);
    const glowThreshold = linkProgram(gl, FULLSCREEN_VERT, GLOW_THRESHOLD_FRAG);
    const glowComposite = linkProgram(gl, FULLSCREEN_VERT, GLOW_COMPOSITE_FRAG);
    const wave = linkProgram(gl, FULLSCREEN_VERT, WAVE_WARP_FRAG);
    const twirl = linkProgram(gl, FULLSCREEN_VERT, TWIRL_FRAG);
    if (
      !blit ||
      !blur ||
      !brightness ||
      !hue ||
      !saturation ||
      !levels ||
      !chroma ||
      !chromatic ||
      !vignette ||
      !grain ||
      !sharpen ||
      !exposure ||
      !temperature ||
      !invert ||
      !pixelate ||
      !glowThreshold ||
      !glowComposite ||
      !wave ||
      !twirl
    )
      return null;

    const quad = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!quad || !vao) return null;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, -1, 1, 0, 1, 1, -1, 1, 0, 1, 1,
        1, 1,
      ]),
      gl.STATIC_DRAW,
    );
    return {
      blit,
      blur,
      brightness,
      hue,
      saturation,
      levels,
      chroma,
      chromatic,
      vignette,
      grain,
      sharpen,
      exposure,
      temperature,
      invert,
      pixelate,
      glowThreshold,
      glowComposite,
      wave,
      twirl,
      quad,
      vao,
    };
  }

  private ensureTargets(width: number, height: number) {
    const gl = this.gl;
    if (!this.ping) this.ping = createFramebuffer(gl, width, height);
    if (!this.pong) this.pong = createFramebuffer(gl, width, height);
    if (!this.spare) this.spare = createFramebuffer(gl, width, height);
    if (this.ping) resizeFramebuffer(gl, this.ping, width, height);
    if (this.pong) resizeFramebuffer(gl, this.pong, width, height);
    if (this.spare) resizeFramebuffer(gl, this.spare, width, height);
  }

  private bindQuad(program: WebGLProgram) {
    const gl = this.gl;
    const programs = this.programs;
    if (!programs) return;
    gl.bindVertexArray(programs.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.quad);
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
  }

  private drawPass(
    program: WebGLProgram,
    source: WebGLTexture,
    target: FramebufferTarget,
    setUniforms: () => void,
    secondSource?: { unit: number; texture: WebGLTexture; uniform: string },
  ) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(program);
    this.bindQuad(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    const image = gl.getUniformLocation(program, "u_image");
    if (image) gl.uniform1i(image, 0);
    if (secondSource) {
      gl.activeTexture(gl.TEXTURE0 + secondSource.unit);
      gl.bindTexture(gl.TEXTURE_2D, secondSource.texture);
      const loc = gl.getUniformLocation(program, secondSource.uniform);
      if (loc) gl.uniform1i(loc, secondSource.unit);
    }
    setUniforms();
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private passesFor(
    effects: EffectInstance[] | undefined,
  ): Array<{ kind: PassKind; parameters: Record<string, ParameterValue> }> {
    if (!effects?.length) return [];
    const passes: Array<{
      kind: PassKind;
      parameters: Record<string, ParameterValue>;
    }> = [];
    for (const effect of effects) {
      if (!effect.enabled) continue;
      const definition = getEffectDefinition(effect.definitionId);
      if (!definition) continue;
      const kind = effect.definitionId as PassKind;
      if (PASS_KINDS.has(kind))
        passes.push({ kind, parameters: effect.parameters });
    }
    return passes;
  }

  private swapTargets(
    write: FramebufferTarget,
    other: FramebufferTarget,
  ): { write: FramebufferTarget; other: FramebufferTarget } {
    return { write: other, other: write };
  }

  /**
   * Apply enabled GPU effects. Returns the texture holding the result
   * (may be the input texture when there are no effects).
   */
  apply(
    sourceTexture: WebGLTexture,
    width: number,
    height: number,
    effects: EffectInstance[] | undefined,
  ): WebGLTexture {
    const programs = this.programs;
    if (!programs) return sourceTexture;
    const passes = this.passesFor(effects);
    if (!passes.length) return sourceTexture;

    this.ensureTargets(width, height);
    if (!this.ping || !this.pong || !this.spare) return sourceTexture;

    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    let readTexture = sourceTexture;
    let write = this.ping;
    let other = this.pong;
    const texel = [1 / width, 1 / height] as const;

    const commit = () => {
      readTexture = write.texture;
      const swapped = this.swapTargets(write, other);
      write = swapped.write;
      other = swapped.other;
    };

    for (const pass of passes) {
      if (pass.kind === "gaussian-blur") {
        const radius = clamp(Number(pass.parameters.amount) || 0, 0, 100);
        if (radius <= 0) continue;
        this.drawPass(programs.blur, readTexture, write, () => {
          gl.uniform2f(gl.getUniformLocation(programs.blur, "u_direction"), 1, 0);
          gl.uniform1f(gl.getUniformLocation(programs.blur, "u_radius"), radius);
          gl.uniform2f(
            gl.getUniformLocation(programs.blur, "u_texel"),
            texel[0],
            texel[1],
          );
        });
        commit();
        this.drawPass(programs.blur, readTexture, write, () => {
          gl.uniform2f(gl.getUniformLocation(programs.blur, "u_direction"), 0, 1);
          gl.uniform1f(gl.getUniformLocation(programs.blur, "u_radius"), radius);
          gl.uniform2f(
            gl.getUniformLocation(programs.blur, "u_texel"),
            texel[0],
            texel[1],
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "brightness-contrast") {
        const brightness = 1 + (Number(pass.parameters.brightness) || 0) / 100;
        const contrast = 1 + (Number(pass.parameters.contrast) || 0) / 100;
        this.drawPass(programs.brightness, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.brightness, "u_brightness"),
            brightness,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.brightness, "u_contrast"),
            contrast,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "hue-shift") {
        const degrees = Number(pass.parameters.degrees) || 0;
        if (degrees === 0) continue;
        this.drawPass(programs.hue, readTexture, write, () => {
          gl.uniform1f(gl.getUniformLocation(programs.hue, "u_degrees"), degrees);
        });
        commit();
        continue;
      }

      if (pass.kind === "saturation-vibrance") {
        const saturation = (Number(pass.parameters.saturation) || 0) / 100;
        const vibrance = (Number(pass.parameters.vibrance) || 0) / 100;
        if (saturation === 0 && vibrance === 0) continue;
        this.drawPass(programs.saturation, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.saturation, "u_saturation"),
            saturation,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.saturation, "u_vibrance"),
            vibrance,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "levels") {
        const inputBlack = clamp(Number(pass.parameters.inputBlack) || 0, 0, 254) / 255;
        const inputWhite =
          // Number() is never nullish; ?? keeps a NaN result instead of substituting 255.
          // eslint-disable-next-line no-constant-binary-expression
          clamp(Number(pass.parameters.inputWhite) ?? 255, 1, 255) / 255;
        const gamma = clamp(Number(pass.parameters.gamma) || 1, 0.1, 3);
        const outputBlack =
          clamp(Number(pass.parameters.outputBlack) || 0, 0, 254) / 255;
        const outputWhite =
          // eslint-disable-next-line no-constant-binary-expression
          clamp(Number(pass.parameters.outputWhite) ?? 255, 1, 255) / 255;
        this.drawPass(programs.levels, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.levels, "u_inBlack"),
            inputBlack,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.levels, "u_inWhite"),
            inputWhite,
          );
          gl.uniform1f(gl.getUniformLocation(programs.levels, "u_gamma"), gamma);
          gl.uniform1f(
            gl.getUniformLocation(programs.levels, "u_outBlack"),
            outputBlack,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.levels, "u_outWhite"),
            outputWhite,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "chroma-key") {
        const key = parseHex(pass.parameters.keyColor);
        const keyCb = 128 - 0.168736 * key.r - 0.331264 * key.g + 0.5 * key.b;
        const keyCr = 128 + 0.5 * key.r - 0.418688 * key.g - 0.081312 * key.b;
        const tolerance = clamp(Number(pass.parameters.tolerance) || 0, 0, 100);
        const softness = clamp(Number(pass.parameters.softness) || 0, 0, 100);
        const spill = clamp(Number(pass.parameters.spill) || 0, 0, 100) / 100;
        const threshold = (tolerance / 100) * 90;
        const feather = (softness / 100) * 45;
        const inner = Math.max(0, threshold - feather);
        const outer = threshold + feather;
        this.drawPass(programs.chroma, readTexture, write, () => {
          gl.uniform2f(
            gl.getUniformLocation(programs.chroma, "u_keyCbCr"),
            keyCb,
            keyCr,
          );
          gl.uniform1f(gl.getUniformLocation(programs.chroma, "u_inner"), inner);
          gl.uniform1f(gl.getUniformLocation(programs.chroma, "u_outer"), outer);
          gl.uniform1f(gl.getUniformLocation(programs.chroma, "u_spill"), spill);
        });
        commit();
        continue;
      }

      if (pass.kind === "chromatic-aberration") {
        const amount = clamp(Number(pass.parameters.amount) || 0, 0, 50);
        if (amount <= 0) continue;
        const angle = Number(pass.parameters.angle) || 0;
        this.drawPass(programs.chromatic, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.chromatic, "u_amount"),
            amount,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.chromatic, "u_angle"),
            angle,
          );
          gl.uniform2f(
            gl.getUniformLocation(programs.chromatic, "u_texel"),
            texel[0],
            texel[1],
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "vignette") {
        const amount = clamp(Number(pass.parameters.amount) || 0, 0, 100) / 100;
        if (amount <= 0) continue;
        const softness = clamp(Number(pass.parameters.softness) || 0, 0, 100) / 100;
        const roundness =
          clamp(Number(pass.parameters.roundness) || 0, 0, 100) / 100;
        this.drawPass(programs.vignette, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.vignette, "u_amount"),
            amount,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.vignette, "u_softness"),
            softness,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.vignette, "u_roundness"),
            roundness,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "grain") {
        const amount = clamp(Number(pass.parameters.amount) || 0, 0, 100) / 100;
        if (amount <= 0) continue;
        const size = clamp(Number(pass.parameters.size) || 1, 0.5, 4);
        const time = performance.now() / 1000;
        this.drawPass(programs.grain, readTexture, write, () => {
          gl.uniform1f(gl.getUniformLocation(programs.grain, "u_amount"), amount);
          gl.uniform1f(gl.getUniformLocation(programs.grain, "u_size"), size);
          gl.uniform1f(gl.getUniformLocation(programs.grain, "u_time"), time);
        });
        commit();
        continue;
      }

      if (pass.kind === "sharpen") {
        const amount = clamp(Number(pass.parameters.amount) || 0, 0, 100) / 100;
        if (amount <= 0) continue;
        this.drawPass(programs.sharpen, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.sharpen, "u_amount"),
            amount * 2,
          );
          gl.uniform2f(
            gl.getUniformLocation(programs.sharpen, "u_texel"),
            texel[0],
            texel[1],
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "exposure") {
        const stops = clamp(Number(pass.parameters.stops) || 0, -4, 4);
        if (stops === 0) continue;
        this.drawPass(programs.exposure, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.exposure, "u_stops"),
            stops,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "temperature-tint") {
        const temperature =
          clamp(Number(pass.parameters.temperature) || 0, -100, 100) / 100;
        const tint = clamp(Number(pass.parameters.tint) || 0, -100, 100) / 100;
        if (temperature === 0 && tint === 0) continue;
        this.drawPass(programs.temperature, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.temperature, "u_temperature"),
            temperature,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.temperature, "u_tint"),
            tint,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "invert") {
        if (pass.parameters.enabled !== true) continue;
        this.drawPass(programs.invert, readTexture, write, () => undefined);
        commit();
        continue;
      }

      if (pass.kind === "pixelate") {
        const blockSize = clamp(Number(pass.parameters.blockSize) || 1, 1, 64);
        if (blockSize <= 1) continue;
        this.drawPass(programs.pixelate, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.pixelate, "u_blockSize"),
            blockSize,
          );
          gl.uniform2f(
            gl.getUniformLocation(programs.pixelate, "u_resolution"),
            width,
            height,
          );
        });
        commit();
        continue;
      }

      if (pass.kind === "glow") {
        const intensity =
          clamp(Number(pass.parameters.intensity) || 0, 0, 200) / 100;
        if (intensity <= 0) continue;
        const threshold =
          clamp(Number(pass.parameters.threshold) || 0, 0, 100) / 100;
        const radius = clamp(Number(pass.parameters.radius) || 0, 0, 40);
        const original = readTexture;

        // Preserve original in spare, then threshold bright regions.
        this.drawPass(programs.blit, original, this.spare, () => {
          gl.uniform1f(gl.getUniformLocation(programs.blit, "u_opacity"), 1);
        });
        this.drawPass(programs.glowThreshold, original, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.glowThreshold, "u_threshold"),
            threshold,
          );
        });
        commit();
        if (radius > 0.5) {
          this.drawPass(programs.blur, readTexture, write, () => {
            gl.uniform2f(
              gl.getUniformLocation(programs.blur, "u_direction"),
              1,
              0,
            );
            gl.uniform1f(
              gl.getUniformLocation(programs.blur, "u_radius"),
              radius,
            );
            gl.uniform2f(
              gl.getUniformLocation(programs.blur, "u_texel"),
              texel[0],
              texel[1],
            );
          });
          commit();
          this.drawPass(programs.blur, readTexture, write, () => {
            gl.uniform2f(
              gl.getUniformLocation(programs.blur, "u_direction"),
              0,
              1,
            );
            gl.uniform1f(
              gl.getUniformLocation(programs.blur, "u_radius"),
              radius,
            );
            gl.uniform2f(
              gl.getUniformLocation(programs.blur, "u_texel"),
              texel[0],
              texel[1],
            );
          });
          commit();
        }
        const bloom = readTexture;
        this.drawPass(
          programs.glowComposite,
          this.spare.texture,
          write,
          () => {
            gl.uniform1f(
              gl.getUniformLocation(programs.glowComposite, "u_intensity"),
              intensity,
            );
          },
          { unit: 1, texture: bloom, uniform: "u_bloom" },
        );
        commit();
        continue;
      }

      if (pass.kind === "wave-warp") {
        const amplitude =
          (clamp(Number(pass.parameters.amplitude) || 0, 0, 100) / 100) * 0.15;
        if (amplitude <= 0) continue;
        const frequency = clamp(Number(pass.parameters.frequency) || 0.1, 0.1, 20);
        const phase = Number(pass.parameters.phase) || 0;
        this.drawPass(programs.wave, readTexture, write, () => {
          gl.uniform1f(
            gl.getUniformLocation(programs.wave, "u_amplitude"),
            amplitude,
          );
          gl.uniform1f(
            gl.getUniformLocation(programs.wave, "u_frequency"),
            frequency,
          );
          gl.uniform1f(gl.getUniformLocation(programs.wave, "u_phase"), phase);
        });
        commit();
        continue;
      }

      if (pass.kind === "twirl") {
        const amount = Number(pass.parameters.amount) || 0;
        if (amount === 0) continue;
        const radius = clamp(Number(pass.parameters.radius) || 0, 0, 100) / 100;
        if (radius <= 0) continue;
        // eslint-disable-next-line no-constant-binary-expression
        const centerX = clamp(Number(pass.parameters.centerX) ?? 50, 0, 100) / 100;
        // eslint-disable-next-line no-constant-binary-expression
        const centerY = clamp(Number(pass.parameters.centerY) ?? 50, 0, 100) / 100;
        this.drawPass(programs.twirl, readTexture, write, () => {
          gl.uniform1f(gl.getUniformLocation(programs.twirl, "u_amount"), amount);
          gl.uniform1f(gl.getUniformLocation(programs.twirl, "u_radius"), radius);
          gl.uniform2f(
            gl.getUniformLocation(programs.twirl, "u_center"),
            centerX,
            centerY,
          );
        });
        commit();
        continue;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return readTexture;
  }

  dispose() {
    const gl = this.gl;
    destroyFramebuffer(gl, this.ping);
    destroyFramebuffer(gl, this.pong);
    destroyFramebuffer(gl, this.spare);
    this.ping = null;
    this.pong = null;
    this.spare = null;
    const programs = this.programs;
    if (!programs) return;
    gl.deleteProgram(programs.blit);
    gl.deleteProgram(programs.blur);
    gl.deleteProgram(programs.brightness);
    gl.deleteProgram(programs.hue);
    gl.deleteProgram(programs.saturation);
    gl.deleteProgram(programs.levels);
    gl.deleteProgram(programs.chroma);
    gl.deleteProgram(programs.chromatic);
    gl.deleteProgram(programs.vignette);
    gl.deleteProgram(programs.grain);
    gl.deleteProgram(programs.sharpen);
    gl.deleteProgram(programs.exposure);
    gl.deleteProgram(programs.temperature);
    gl.deleteProgram(programs.invert);
    gl.deleteProgram(programs.pixelate);
    gl.deleteProgram(programs.glowThreshold);
    gl.deleteProgram(programs.glowComposite);
    gl.deleteProgram(programs.wave);
    gl.deleteProgram(programs.twirl);
    gl.deleteBuffer(programs.quad);
    gl.deleteVertexArray(programs.vao);
  }
}
