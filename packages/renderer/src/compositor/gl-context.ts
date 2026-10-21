/** WebGL2 helpers: context, programs, textures, and ping-pong framebuffers. */

export type GlTexture = {
  texture: WebGLTexture;
  width: number;
  height: number;
};

export type FramebufferTarget = {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
};

export type GlContext = {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  gl: WebGL2RenderingContext;
  lost: boolean;
};

export const createGlContext = (
  canvas: HTMLCanvasElement | OffscreenCanvas,
): GlContext | null => {
  const tryContext = (desynchronized: boolean) =>
    canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
      desynchronized,
    }) as WebGL2RenderingContext | null;
  const gl = tryContext(true) ?? tryContext(false);
  if (!gl) return null;
  const context: GlContext = { canvas, gl, lost: false };
  if ("addEventListener" in canvas) {
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      context.lost = true;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      context.lost = false;
    });
  }
  return context;
};

export const compileShader = (
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("Shader compile failed:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

export const linkProgram = (
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram | null => {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("Program link failed:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
};

export const createTexture = (
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
): GlTexture | null => {
  const texture = gl.createTexture();
  if (!texture) return null;
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    w,
    h,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  return { texture, width: w, height: h };
};

export const resizeTexture = (
  gl: WebGL2RenderingContext,
  target: GlTexture,
  width: number,
  height: number,
) => {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (target.width === w && target.height === h) return;
  gl.bindTexture(gl.TEXTURE_2D, target.texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    w,
    h,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  target.width = w;
  target.height = h;
};

export const uploadTexture = (
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  source: TexImageSource,
  flipY = false,
) => {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY ? 1 : 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
};

export const createFramebuffer = (
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
): FramebufferTarget | null => {
  const tex = createTexture(gl, width, height);
  if (!tex) return null;
  const framebuffer = gl.createFramebuffer();
  if (!framebuffer) {
    gl.deleteTexture(tex.texture);
    return null;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex.texture,
    0,
  );
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(tex.texture);
    return null;
  }
  return {
    framebuffer,
    texture: tex.texture,
    width: tex.width,
    height: tex.height,
  };
};

export const resizeFramebuffer = (
  gl: WebGL2RenderingContext,
  target: FramebufferTarget,
  width: number,
  height: number,
) => {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (target.width === w && target.height === h) return;
  gl.bindTexture(gl.TEXTURE_2D, target.texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    w,
    h,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  target.width = w;
  target.height = h;
};

export const destroyFramebuffer = (
  gl: WebGL2RenderingContext,
  target: FramebufferTarget | null,
) => {
  if (!target) return;
  gl.deleteFramebuffer(target.framebuffer);
  gl.deleteTexture(target.texture);
};

export const parseCssColor = (
  color: string,
): [number, number, number, number] => {
  const value = color.trim();
  if (value.startsWith("#")) {
    const raw = value.slice(1);
    const hex =
      raw.length === 3
        ? [...raw].map((digit) => digit + digit).join("")
        : raw.padEnd(6, "0").slice(0, 6);
    const parsed = Number.parseInt(hex, 16);
    if (!Number.isFinite(parsed)) return [0, 0, 0, 1];
    return [
      ((parsed >> 16) & 255) / 255,
      ((parsed >> 8) & 255) / 255,
      (parsed & 255) / 255,
      1,
    ];
  }
  const rgb = value.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i,
  );
  if (rgb) {
    return [
      Number(rgb[1]) / 255,
      Number(rgb[2]) / 255,
      Number(rgb[3]) / 255,
      rgb[4] !== undefined ? Number(rgb[4]) : 1,
    ];
  }
  return [0, 0, 0, 1];
};
