/** Shared WebGL2 shader sources for the sequence compositor. */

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
