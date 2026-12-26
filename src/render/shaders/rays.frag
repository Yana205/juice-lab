#version 300 es
precision highp float;

// GLOW + GOD RAYS
// One additive quad behind the chest. Everything is computed from polar
// coordinates of the pixel, no textures, so it costs one draw call and
// a handful of trig ops per pixel.
//
//   core  : gaussian blob at the center (the "light source")
//   halo  : wide soft falloff so the glow has no visible edge
//   rays  : two sets of angular beams rotating in opposite directions;
//           multiplying them makes beams appear and vanish (shimmer)
//           instead of one rigid pinwheel
//
// Output is premultiplied alpha, the quad is drawn with additive blending.

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;       // seconds
uniform float uIntensity;  // artist dial, 0..2.5
uniform float uAlpha;      // fade in / out, 0..1
uniform vec3 uColorCore;   // hot center color
uniform vec3 uColorRay;    // beam color

// Sharpened sine: turns a smooth wave into separated beams.
float beams(float angle, float count, float speed, float sharp) {
  float w = sin(angle * count + uTime * speed) * 0.5 + 0.5;
  return pow(w, sharp);
}

void main() {
  vec2 p = vUV * 2.0 - 1.0;          // -1..1, origin at quad center
  float r = length(p);
  float a = atan(p.y, p.x);

  float core = exp(-r * r * 14.0);
  float halo = exp(-r * r * 3.2) * 0.45;

  // Two layers with different beam counts, opposite spin.
  float rayA = beams(a, 9.0, 0.55, 3.0);
  float rayB = beams(a, 14.0, -0.35, 2.0);
  float rays = rayA * 0.75 + rayA * rayB * 0.9;

  // Beams start just outside the core and die before the quad edge,
  // so the quad border never shows.
  float rayMask = smoothstep(0.08, 0.32, r) * (1.0 - smoothstep(0.35, 1.0, r));
  // Long beams breathe a little.
  rayMask *= 0.85 + 0.15 * sin(uTime * 2.3 + a * 3.0);

  float edge = 1.0 - smoothstep(0.82, 1.0, r);  // hard guarantee: zero at the border
  vec3 color = uColorCore * (core * 0.9 + halo) + uColorRay * rays * rayMask * 0.7;
  color *= uIntensity * uAlpha * edge;

  // Additive: alpha only matters for premultiplied correctness.
  float alpha = clamp(max(color.r, max(color.g, color.b)), 0.0, 1.0);
  finalColor = vec4(color, alpha);
}
