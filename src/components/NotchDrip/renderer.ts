// The WebGL side of the drip, shared by the drip lab and the notch unlock.
// One full-canvas triangle running the distance-field shader; draw() takes a
// frame and where the canvas sits on the stage.

import type { Frame } from "./drips";
import { FRAG, VERT } from "./shader";

export type DripRenderer = {
  draw: (o: { frame: Frame; cx: number; H: number; half: number; x0: number; w: number; h: number; gloss: number }) => void;
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn("[notch-drip]", gl.getShaderInfoLog(sh));
  return sh;
}

/** never lose the context on cleanup: dev mode mounts twice on the same canvas */
export function createDripRenderer(cv: HTMLCanvasElement): DripRenderer | null {
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const U = {
    res: u("uRes"),
    dpr: u("uDpr"),
    origin: u("uOrigin"),
    pill: u("uPill"),
    drop: u("uDrop"),
    seg: u("uSeg"),
    sat: u("uSat"),
    k: u("uK"),
    gloss: u("uGloss"),
  };
  const segBuf = new Float32Array(12);
  let size = "";

  return {
    draw({ frame: f, cx, H, half, x0, w, h, gloss }) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const key = `${w}x${h}@${dpr}`;
      if (key !== size) {
        size = key;
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        gl.viewport(0, 0, cv.width, cv.height);
      }
      segBuf.fill(0);
      f.segs.slice(0, 3).forEach((sg, i) => segBuf.set(sg, i * 4));
      gl.uniform2f(U.res, cv.width, cv.height);
      gl.uniform1f(U.dpr, dpr);
      gl.uniform2f(U.origin, x0, 0);
      gl.uniform4f(U.pill, cx, H, half, 14);
      gl.uniform4f(U.drop, cx, f.cy, Math.max(0, f.rx), Math.max(0, f.ry));
      gl.uniform4fv(U.seg, segBuf);
      gl.uniform2f(U.sat, f.sat ? f.sat[0] : 0, f.sat ? f.sat[1] : 0);
      gl.uniform1f(U.k, f.k);
      gl.uniform1f(U.gloss, gloss);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
