/**
 * Runs one of the game's fragment shaders on its own small WebGL2 canvas, for the
 * Breakdown page. It compiles the exact same .frag source the game uses, with a
 * minimal fullscreen-quad vertex shader, so the page can never show a stale copy.
 */
const VERT = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
void main() {
  vUV = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

export type UniformValues = Record<string, number | number[]>;

export class ShaderPreview {
  private gl: WebGL2RenderingContext | null;
  private program: WebGLProgram | null = null;
  private locations = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private canvas: HTMLCanvasElement,
    fragment: string,
    private opts: { additive: boolean; fit: 'cover' | 'contain'; texture?: HTMLCanvasElement; clear: [number, number, number] },
  ) {
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false }));
    if (!gl) return;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    this.program = program;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (opts.texture) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, opts.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, opts.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  }

  draw(uniforms: UniformValues): void {
    const gl = this.gl;
    if (!gl || !this.program) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const [r, g, b] = this.opts.clear;
    gl.viewport(0, 0, w, h);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Keep the effect square: cover crops it, contain letterboxes it.
    const side = this.opts.fit === 'cover' ? Math.max(w, h) : Math.min(w, h) * 0.86;
    gl.viewport((w - side) / 2, (h - side) / 2, side, side);
    gl.useProgram(this.program);
    for (const [name, value] of Object.entries(uniforms)) {
      let loc = this.locations.get(name);
      if (loc === undefined) {
        loc = gl.getUniformLocation(this.program, name);
        this.locations.set(name, loc);
      }
      if (!loc) continue;
      if (typeof value === 'number') gl.uniform1f(loc, value);
      else if (value.length === 3) gl.uniform3fv(loc, value);
      else if (value.length === 4) gl.uniform4fv(loc, value);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
