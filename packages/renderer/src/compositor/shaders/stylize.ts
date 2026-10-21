/** Shared WebGL2 shader sources for the sequence compositor. */

export const CHROMA_KEY_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_keyCbCr;
uniform float u_inner;
uniform float u_outer;
uniform float u_spill;
in vec2 v_texCoord;
out vec4 outColor;

vec2 toCbCr(vec3 rgb) {
  float cb = 128.0 - 0.168736 * rgb.r - 0.331264 * rgb.g + 0.5 * rgb.b;
  float cr = 128.0 + 0.5 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b;
  return vec2(cb, cr);
}

void main() {
  vec4 color = texture(u_image, v_texCoord);
  if (color.a <= 0.0) {
    outColor = color;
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
  outColor = vec4(rgb / 255.0, color.a * alphaScale);
}
`;

export const CHROMATIC_ABERRATION_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amount;
uniform float u_angle;
uniform vec2 u_texel;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  float rad = u_angle * 0.01745329251;
  vec2 dir = vec2(cos(rad), sin(rad)) * u_amount * u_texel;
  float r = texture(u_image, v_texCoord + dir).r;
  float g = texture(u_image, v_texCoord).g;
  float b = texture(u_image, v_texCoord - dir).b;
  float a = texture(u_image, v_texCoord).a;
  outColor = vec4(r, g, b, a);
}
`;

export const VIGNETTE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amount;
uniform float u_softness;
uniform float u_roundness;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  vec2 centered = v_texCoord * 2.0 - 1.0;
  float aspect = mix(1.0, 1.4, u_roundness);
  centered.x *= aspect;
  float dist = length(centered);
  float inner = mix(1.2, 0.2, u_amount);
  float outer = inner + mix(0.05, 1.2, u_softness);
  float shade = smoothstep(inner, outer, dist);
  outColor = vec4(color.rgb * (1.0 - shade * u_amount), color.a);
}
`;

export const GRAIN_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amount;
uniform float u_size;
uniform float u_time;
in vec2 v_texCoord;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec4 color = texture(u_image, v_texCoord);
  vec2 grainUv = floor(v_texCoord * 512.0 / max(0.5, u_size));
  float n = hash(grainUv + floor(u_time * 24.0));
  float grain = (n - 0.5) * 2.0 * u_amount;
  outColor = vec4(clamp(color.rgb + grain, 0.0, 1.0), color.a);
}
`;

export const PIXELATE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_blockSize;
uniform vec2 u_resolution;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  float block = max(1.0, u_blockSize);
  vec2 pixel = floor(v_texCoord * u_resolution / block) * block;
  vec2 uv = (pixel + block * 0.5) / u_resolution;
  outColor = texture(u_image, uv);
}
`;

export const WAVE_WARP_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_phase;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  float phase = u_phase * 0.01745329251;
  float offset = sin(v_texCoord.y * u_frequency * 6.28318530718 + phase) * u_amplitude;
  vec2 uv = vec2(v_texCoord.x + offset, v_texCoord.y);
  outColor = texture(u_image, clamp(uv, 0.0, 1.0));
}
`;

export const TWIRL_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amount;
uniform float u_radius;
uniform vec2 u_center;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec2 delta = v_texCoord - u_center;
  // Compensate for non-square aspect so radius is circular in UV space.
  float dist = length(delta);
  float radius = max(0.001, u_radius);
  if (dist >= radius) {
    outColor = texture(u_image, v_texCoord);
    return;
  }
  float percent = (radius - dist) / radius;
  float theta = percent * percent * u_amount * 0.01745329251;
  float s = sin(theta);
  float c = cos(theta);
  vec2 rotated = vec2(
    delta.x * c - delta.y * s,
    delta.x * s + delta.y * c
  );
  outColor = texture(u_image, clamp(u_center + rotated, 0.0, 1.0));
}
`;
