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
