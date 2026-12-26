/**
 * The two custom shader effects, each one quad (Pixi Mesh) with a hand written
 * GLSL fragment shader. See shaders/*.frag for the commented shader code.
 */
import { Geometry, Mesh, Shader, type Texture, type TextureSource } from 'pixi.js';
import dissolveFrag from './shaders/dissolve.frag?raw';
import meshVert from './shaders/mesh.vert?raw';
import raysFrag from './shaders/rays.frag?raw';

/** Unit quad centered on the origin, scaled by the mesh transform. */
function quad(): Geometry {
  return new Geometry({
    attributes: {
      aPosition: [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5],
      aUV: [0, 0, 1, 0, 1, 1, 0, 1],
    },
    indexBuffer: [0, 1, 2, 0, 2, 3],
  });
}

export interface RaysUniforms {
  uTime: number;
  uIntensity: number;
  uAlpha: number;
  uColorCore: Float32Array;
  uColorRay: Float32Array;
}

export function createRays(): { mesh: Mesh<Geometry, Shader>; uniforms: RaysUniforms } {
  const shader = Shader.from({
    gl: { vertex: meshVert, fragment: raysFrag, name: 'rays' },
    resources: {
      raysUniforms: {
        uTime: { value: 0, type: 'f32' },
        uIntensity: { value: 1, type: 'f32' },
        uAlpha: { value: 0, type: 'f32' },
        uColorCore: { value: new Float32Array([1.0, 0.96, 0.78]), type: 'vec3<f32>' },
        uColorRay: { value: new Float32Array([1.0, 0.79, 0.3]), type: 'vec3<f32>' },
      },
    },
  });
  const mesh = new Mesh({ geometry: quad(), shader });
  mesh.blendMode = 'add';
  return { mesh, uniforms: shader.resources.raysUniforms.uniforms as RaysUniforms };
}

export interface DissolveUniforms {
  uFrame: Float32Array;
  uProgress: number;
  uEdgeWidth: number;
  uEdgeColor: Float32Array;
  uNoiseScale: number;
  uSeed: number;
  uAlpha: number;
}

export function createDissolve(source: TextureSource): {
  mesh: Mesh<Geometry, Shader>;
  uniforms: DissolveUniforms;
  setTexture: (tex: Texture) => void;
} {
  const shader = Shader.from({
    gl: { vertex: meshVert, fragment: dissolveFrag, name: 'dissolve' },
    resources: {
      uTexture: source,
      dissolveUniforms: {
        uFrame: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
        uProgress: { value: 0, type: 'f32' },
        uEdgeWidth: { value: 0.14, type: 'f32' },
        uEdgeColor: { value: new Float32Array([1.0, 0.79, 0.3]), type: 'vec3<f32>' },
        uNoiseScale: { value: 7, type: 'f32' },
        uSeed: { value: 0, type: 'f32' },
        uAlpha: { value: 1, type: 'f32' },
      },
    },
  });
  const mesh = new Mesh({ geometry: quad(), shader });
  const uniforms = shader.resources.dissolveUniforms.uniforms as DissolveUniforms;
  const setTexture = (tex: Texture): void => {
    const f = tex.frame;
    const sw = tex.source.pixelWidth;
    const sh = tex.source.pixelHeight;
    uniforms.uFrame[0] = f.x / sw;
    uniforms.uFrame[1] = f.y / sh;
    uniforms.uFrame[2] = f.width / sw;
    uniforms.uFrame[3] = f.height / sh;
  };
  return { mesh, uniforms, setTexture };
}
