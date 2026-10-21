/** Shared WebGL2 shader sources for the sequence compositor. */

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
