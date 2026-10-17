import type { ParameterValue } from "@workspace/editor-core";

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

// Negate clip Y so the drawing buffer matches canvas 2d top-left orientation
// when the WebGL canvas is used as a drawImage source.
const VERTEX_SHADER = `
attribute vec2 a_position;
attribute vec2 a_texCoord;
varying vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position.x, -a_position.y, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D u_image;
uniform vec2 u_keyCbCr;
uniform float u_inner;
uniform float u_outer;
uniform float u_spill;
varying vec2 v_texCoord;

vec2 toCbCr(vec3 rgb) {
  float cb = 128.0 - 0.168736 * rgb.r - 0.331264 * rgb.g + 0.5 * rgb.b;
  float cr = 128.0 + 0.5 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b;
  return vec2(cb, cr);
}

void main() {
  vec4 color = texture2D(u_image, v_texCoord);
  if (color.a <= 0.0) {
    gl_FragColor = color;
    return;
  }

  vec3 rgb = color.rgb * 255.0;
  vec2 cbcr = toCbCr(rgb);
  float dist = distance(cbcr, u_keyCbCr);

  float alphaScale = 1.0;
  if (dist <= u_inner) alphaScale = 0.0;
  else if (dist < u_outer)
    alphaScale = (dist - u_inner) / max(0.0001, u_outer - u_inner);

  if (u_spill > 0.0 && alphaScale > 0.0) {
    float average = (rgb.r + rgb.b) * 0.5;
    float spillAmount = (1.0 - alphaScale) * u_spill + u_spill * 0.35 * alphaScale;
    rgb.g = rgb.g + (average - rgb.g) * spillAmount;
  }

  gl_FragColor = vec4(rgb / 255.0, color.a * alphaScale);
}
`;

type GpuState = {
  glCanvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  texture: WebGLTexture;
  positionBuffer: WebGLBuffer;
  texCoordBuffer: WebGLBuffer;
  stageCanvas: HTMLCanvasElement;
  stageCtx: CanvasRenderingContext2D;
  outputCanvas: HTMLCanvasElement;
  outputCtx: CanvasRenderingContext2D;
  locations: {
    position: number;
    texCoord: number;
    image: WebGLUniformLocation;
    keyCbCr: WebGLUniformLocation;
    inner: WebGLUniformLocation;
    outer: WebGLUniformLocation;
    spill: WebGLUniformLocation;
  };
};

let gpu: GpuState | null = null;
let gpuFailed = false;

const compileShader = (
  gl: WebGLRenderingContext,
  type: number,
  source: string,
) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

const resizeCanvas = (canvas: HTMLCanvasElement, width: number, height: number) => {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
};

const ensureGpu = (): GpuState | null => {
  if (gpu) return gpu;
  if (gpuFailed || typeof document === "undefined") return null;

  const glCanvas = document.createElement("canvas");
  const gl = glCanvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
  });
  if (!gl) {
    gpuFailed = true;
    return null;
  }

  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vertex || !fragment) {
    gpuFailed = true;
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gpuFailed = true;
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gpuFailed = true;
    return null;
  }

  const texture = gl.createTexture();
  const positionBuffer = gl.createBuffer();
  const texCoordBuffer = gl.createBuffer();
  if (!texture || !positionBuffer || !texCoordBuffer) {
    gpuFailed = true;
    return null;
  }

  const image = gl.getUniformLocation(program, "u_image");
  const keyCbCr = gl.getUniformLocation(program, "u_keyCbCr");
  const inner = gl.getUniformLocation(program, "u_inner");
  const outer = gl.getUniformLocation(program, "u_outer");
  const spill = gl.getUniformLocation(program, "u_spill");
  if (!image || !keyCbCr || !inner || !outer || !spill) {
    gpuFailed = true;
    return null;
  }

  // Clip positions; vertex shader negates Y. UVs are canvas-style (0,0)=top-left.
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
    gl.STATIC_DRAW,
  );

  const stageCanvas = document.createElement("canvas");
  const stageCtx = stageCanvas.getContext("2d", { alpha: true });
  const outputCanvas = document.createElement("canvas");
  const outputCtx = outputCanvas.getContext("2d", { alpha: true });
  if (!stageCtx || !outputCtx) {
    gpuFailed = true;
    return null;
  }

  gpu = {
    glCanvas,
    gl,
    program,
    texture,
    positionBuffer,
    texCoordBuffer,
    stageCanvas,
    stageCtx,
    outputCanvas,
    outputCtx,
    locations: {
      position: gl.getAttribLocation(program, "a_position"),
      texCoord: gl.getAttribLocation(program, "a_texCoord"),
      image,
      keyCbCr,
      inner,
      outer,
      spill,
    },
  };
  return gpu;
};

/**
 * GPU chroma key. Stages the crop with 2d drawImage (correct orientation),
 * keys on GPU, returns a 2d canvas for the compositor.
 */
export const applyChromaKeyGpu = (
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  width: number,
  height: number,
  parameters: Record<string, ParameterValue>,
): HTMLCanvasElement | null => {
  const state = ensureGpu();
  if (!state) return null;

  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const {
    glCanvas,
    gl,
    program,
    texture,
    positionBuffer,
    texCoordBuffer,
    stageCanvas,
    stageCtx,
    outputCanvas,
    outputCtx,
    locations,
  } = state;

  resizeCanvas(stageCanvas, w, h);
  resizeCanvas(glCanvas, w, h);
  resizeCanvas(outputCanvas, w, h);

  stageCtx.setTransform(1, 0, 0, 1, 0, 0);
  stageCtx.clearRect(0, 0, w, h);
  stageCtx.drawImage(
    source,
    sx,
    sy,
    Math.max(1, sw),
    Math.max(1, sh),
    0,
    0,
    w,
    h,
  );

  const key = parseHex(parameters.keyColor);
  const keyCb = 128 - 0.168736 * key.r - 0.331264 * key.g + 0.5 * key.b;
  const keyCr = 128 + 0.5 * key.r - 0.418688 * key.g - 0.081312 * key.b;
  const tolerance = clamp(Number(parameters.tolerance) || 0, 0, 100);
  const softness = clamp(Number(parameters.softness) || 0, 0, 100);
  const spill = clamp(Number(parameters.spill) || 0, 0, 100) / 100;
  const threshold = (tolerance / 100) * 90;
  const feather = (softness / 100) * 45;
  const inner = Math.max(0, threshold - feather);
  const outer = threshold + feather;

  gl.viewport(0, 0, w, h);
  gl.useProgram(program);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);

  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.enableVertexAttribArray(locations.position);
  gl.vertexAttribPointer(locations.position, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
  gl.enableVertexAttribArray(locations.texCoord);
  gl.vertexAttribPointer(locations.texCoord, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // No unpack flip: UVs are top-left origin; vertex shader flips clip Y instead.
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stageCanvas);

  gl.uniform1i(locations.image, 0);
  gl.uniform2f(locations.keyCbCr, keyCb, keyCr);
  gl.uniform1f(locations.inner, inner);
  gl.uniform1f(locations.outer, outer);
  gl.uniform1f(locations.spill, spill);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  outputCtx.setTransform(1, 0, 0, 1, 0, 0);
  outputCtx.clearRect(0, 0, w, h);
  outputCtx.drawImage(glCanvas, 0, 0, w, h);

  return outputCanvas;
};

export const isChromaKeyGpuAvailable = () => Boolean(ensureGpu());
