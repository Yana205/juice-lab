#version 300 es
precision highp float;

// DISSOLVE REVEAL
// Classic noise-threshold dissolve, run in reverse to materialize an item.
//
//   1. Build a noise value n in 0..1 per pixel (2 octaves of value noise).
//   2. Bias it with a vertical gradient so the reveal sweeps bottom to top
//      instead of popping in evenly (reads as "rising out of the chest").
//   3. Compare against a moving cut level. Pixels above the cut are visible.
//   4. Pixels just above the cut are the "burning edge": add emissive color
//      there, hottest (nearly white) right at the cut.
//
// uProgress 0 = fully hidden, 1 = fully visible. The cut travels a bit past
// both ends (by uEdgeWidth) so the glow band is fully gone at 0 and at 1.
// Texture and output are premultiplied alpha.

in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uFrame;        // atlas sub-rectangle in UV space: x, y, w, h
uniform float uProgress;    // 0..1
uniform float uEdgeWidth;   // width of the glowing band, in noise units
uniform vec3 uEdgeColor;    // glow color
uniform float uNoiseScale;  // cells across the sprite
uniform float uSeed;        // offsets the pattern per reveal
uniform float uAlpha;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Bilinear value noise with a smooth (Hermite) interpolant.
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec4 tex = texture(uTexture, uFrame.xy + vUV * uFrame.zw);

  vec2 np = vUV * uNoiseScale + uSeed;
  float n = valueNoise(np) * 0.65 + valueNoise(np * 2.7 + 7.1) * 0.35;
  n = mix(n, vUV.y, 0.45);                 // bottom of the sprite appears first

  float cut = 1.0 - uProgress * (1.0 + uEdgeWidth);
  float d = n - cut;                        // > 0 means visible
  float visible = step(0.0, d);
  float edge = (1.0 - smoothstep(0.0, uEdgeWidth, d)) * visible;

  // Emissive edge: colored band, white hot at the cut line.
  vec3 glow = uEdgeColor * edge * 1.6 + vec3(1.0) * pow(edge, 4.0) * 0.9;
  vec3 color = tex.rgb + glow * tex.a;

  finalColor = vec4(color, tex.a) * visible * uAlpha;
}
