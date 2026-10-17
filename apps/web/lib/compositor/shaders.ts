/** Shared WebGL2 shader sources for the sequence compositor. */

export const FULLSCREEN_VERT = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;

export const LAYER_VERT = `#version 300 es
in vec2 a_unit;
in vec2 a_texCoord;
uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec2 u_size;
uniform float u_rotation;
uniform vec2 u_scale;
out vec2 v_texCoord;
void main() {
  vec2 local = a_unit * u_size * u_scale;
  float c = cos(u_rotation);
  float s = sin(u_rotation);
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 pixel = u_center + rotated;
  // Canvas-style Y-down → NDC
  vec2 ndc = vec2(
    (pixel.x / u_resolution.x) * 2.0 - 1.0,
    1.0 - (pixel.y / u_resolution.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;

export const BLIT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_opacity;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  outColor = vec4(color.rgb, color.a * u_opacity);
}
`;

export const BRIGHTNESS_CONTRAST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_brightness;
uniform float u_contrast;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  vec3 rgb = color.rgb;
  rgb *= u_brightness;
  rgb = (rgb - 0.5) * u_contrast + 0.5;
  outColor = vec4(rgb, color.a);
}
`;

export const HUE_SHIFT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_degrees;
in vec2 v_texCoord;
out vec4 outColor;

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

void main() {
  vec4 color = texture(u_image, v_texCoord);
  vec3 hsv = rgb2hsv(color.rgb);
  hsv.x = fract(hsv.x + u_degrees / 360.0);
  outColor = vec4(hsv2rgb(hsv), color.a);
}
`;

export const SATURATION_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_saturation;
uniform float u_vibrance;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sat = 1.0 + u_saturation;
  vec3 saturated = mix(vec3(luma), color.rgb, sat);
  // Vibrance: softer saturation weighted by how unsaturated the pixel is.
  float maxc = max(color.r, max(color.g, color.b));
  float minc = min(color.r, min(color.g, color.b));
  float satAmount = maxc - minc;
  float vib = u_vibrance * (1.0 - satAmount);
  vec3 vibed = mix(vec3(luma), saturated, 1.0 + vib * 0.65);
  outColor = vec4(mix(saturated, vibed, step(0.0001, abs(u_vibrance))), color.a);
}
`;

export const LEVELS_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_inBlack;
uniform float u_inWhite;
uniform float u_gamma;
uniform float u_outBlack;
uniform float u_outWhite;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  float range = max(0.001, u_inWhite - u_inBlack);
  vec3 mapped = clamp((color.rgb - u_inBlack) / range, 0.0, 1.0);
  mapped = pow(mapped, vec3(1.0 / max(0.001, u_gamma)));
  mapped = mapped * (u_outWhite - u_outBlack) + u_outBlack;
  outColor = vec4(mapped, color.a);
}
`;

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

export const GAUSSIAN_BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_direction;
uniform float u_radius;
uniform vec2 u_texel;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  if (u_radius < 0.5) {
    outColor = texture(u_image, v_texCoord);
    return;
  }
  float sigma = max(0.5, u_radius * 0.5);
  float twoSigmaSq = 2.0 * sigma * sigma;
  vec4 sum = vec4(0.0);
  float weightSum = 0.0;
  // 9-tap separable Gaussian
  for (int i = -4; i <= 4; i++) {
    float offset = float(i);
    float weight = exp(-(offset * offset) / twoSigmaSq);
    vec2 uv = v_texCoord + u_direction * offset * u_texel * u_radius * 0.25;
    sum += texture(u_image, uv) * weight;
    weightSum += weight;
  }
  outColor = sum / weightSum;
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

export const SHARPEN_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_amount;
uniform vec2 u_texel;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 center = texture(u_image, v_texCoord);
  vec4 blur =
    texture(u_image, v_texCoord + vec2(-u_texel.x, 0.0)) +
    texture(u_image, v_texCoord + vec2(u_texel.x, 0.0)) +
    texture(u_image, v_texCoord + vec2(0.0, -u_texel.y)) +
    texture(u_image, v_texCoord + vec2(0.0, u_texel.y));
  blur *= 0.25;
  outColor = vec4(clamp(center.rgb + (center.rgb - blur.rgb) * u_amount, 0.0, 1.0), center.a);
}
`;

export const EXPOSURE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_stops;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  float mul = pow(2.0, u_stops);
  outColor = vec4(clamp(color.rgb * mul, 0.0, 1.0), color.a);
}
`;

export const TEMPERATURE_TINT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_temperature;
uniform float u_tint;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  vec3 rgb = color.rgb;
  // Warm/cool along blue–yellow; tint along green–magenta.
  rgb.r += u_temperature * 0.15;
  rgb.b -= u_temperature * 0.15;
  rgb.g += u_tint * 0.12;
  rgb.r -= u_tint * 0.06;
  rgb.b -= u_tint * 0.06;
  outColor = vec4(clamp(rgb, 0.0, 1.0), color.a);
}
`;

export const INVERT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  outColor = vec4(1.0 - color.rgb, color.a);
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

export const GLOW_THRESHOLD_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform float u_threshold;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 color = texture(u_image, v_texCoord);
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  float mask = smoothstep(u_threshold, min(1.0, u_threshold + 0.15), luma);
  outColor = vec4(color.rgb * mask, color.a * mask);
}
`;

export const GLOW_COMPOSITE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform sampler2D u_bloom;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 outColor;
void main() {
  vec4 base = texture(u_image, v_texCoord);
  vec4 bloom = texture(u_bloom, v_texCoord);
  outColor = vec4(clamp(base.rgb + bloom.rgb * u_intensity, 0.0, 1.0), base.a);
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
