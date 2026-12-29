"use client";

import { useEffect, useRef } from "react";
import {
  CLOTH_FRAG, CLOTH_VERT, COPY_FRAG, FULL_VERT, LIGHT_FRAG, MAX_BLOTS, MAX_JOINTS, MAX_POINTS, PRESENT_FRAG, SEW_FRAG, SPREAD_FRAG, THREAD_FRAG, THREAD_VERT,
} from "./shaders";
import { FLOATS, linear, Stitcher, type Figure, type Linen } from "./stitches";
import { womanInCoat } from "./figures/womanInCoat";
import styles from "./Embroidery.module.css";

type EmbroideryProps = {
  variant?: "full" | "embed";
  figure?: Figure;
  label?: string;
};

const CLOTHS = { tweed: 1, blue: 2, skin: 3, print: 4, sheer: 5, bleached: 6 } as const;

// measured from the first photo: warp leans 4 degrees, weft climbs 2
const GREY_LINEN: Linen = {
  pitch: [11.4, 12.7],
  weave: [1, 0.04, -0.08, 1],
  tint: [1, 1, 1],
  hole: 0.62,
  taper: 0.36,
  thread: [0.9, 1.2, 0.26, 0],
  valley: [215, 120, 0.3],
  pool: 1,
  seed: 1,
};

const PASSES = 24; // jittered passes averaged into the finished cloth
const PER_BURST = 3;
const HOLD = 110; // ms each pose is held, about nine frames a second
const UNPICK = 3.2; // seconds to unravel the whole piece
const REST = 0.35; // seconds of bare cloth before the first stitch
const REACH = 64; // cloth units kept around her for shadows and the swing
const MAX_PIXELS = 6_000_000;

const halton = (i: number, base: number) => {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
};

function link(gl: WebGL2RenderingContext, vert: string, frag: string) {
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(prog));
    return null;
  }
  const names = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!names.has(name)) names.set(name, gl.getUniformLocation(prog, name));
    return names.get(name)!;
  };
  return { prog, u };
}

function start(canvas: HTMLCanvasElement, button: HTMLButtonElement | null, figure: Figure) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;

  const cloth = link(gl, CLOTH_VERT, CLOTH_FRAG);
  const thread = link(gl, THREAD_VERT, THREAD_FRAG);
  const light = link(gl, FULL_VERT, LIGHT_FRAG);
  const present = link(gl, FULL_VERT, PRESENT_FRAG);
  const copy = link(gl, FULL_VERT, COPY_FRAG);
  const spread = link(gl, FULL_VERT, SPREAD_FRAG);
  const sew = link(gl, FULL_VERT, SEW_FRAG);
  if (!cloth || !thread || !light || !present || !copy || !spread || !sew) return null;

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const quadVao = (p: WebGLProgram) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const a = gl.getAttribLocation(p, "aPos");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    return vao;
  };
  const clothVao = quadVao(cloth.prog);
  const lightVao = quadVao(light.prog);
  const presentVao = quadVao(present.prog);
  const copyVao = quadVao(copy.prog);
  const spreadVao = quadVao(spread.prog);
  const sewVao = quadVao(sew.prog);

  const linen = figure.linen ?? GREY_LINEN;
  const blots = (figure.print ?? []).slice(0, MAX_BLOTS);
  const blotAt = new Float32Array(MAX_BLOTS * 4);
  const blotColor = new Float32Array(MAX_BLOTS * 4);
  blots.forEach((b, i) => {
    blotAt.set([...b.at, ...b.size], i * 4);
    blotColor.set([...linear(b.color), b.turn ?? 0], i * 4);
  });

  const stitcher = new Stitcher();
  figure.stitch(stitcher);
  const data = stitcher.data();
  const threadVao = gl.createVertexArray();
  gl.bindVertexArray(threadVao);
  const threadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, threadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  let offset = 0;
  for (const [name, size] of [["aPos", 3], ["aDir", 4], ["aShape", 4], ["aColor", 4], ["aAlpha", 3], ["aTime", 2]] as const) {
    const a = gl.getAttribLocation(thread.prog, name);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    offset += size;
  }
  gl.bindVertexArray(null);

  const makeTex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const colorTex = makeTex();
  const shapeTex = makeTex();
  const sumTex = makeTex();
  const depth = gl.createRenderbuffer();
  const geoFbo = gl.createFramebuffer();
  const sumFbo = gl.createFramebuffer();

  const poseFbo = gl.createFramebuffer();

  // Poses are finished stills, like the frames of a stop-motion film. Number 0
  // is her at rest. They are drawn right after the first picture, then playing
  // them is only swapping stills.
  const still = (figure.joints ?? []).map(() => 0);
  const poses = figure.poses?.length ? [still, ...figure.poses] : [still];
  // A piece that can be sewn keeps four stills instead: done, bare cloth, the
  // warp just strung, and all but the covering stitches, plus the second at which each pixel is reached.
  const sewing = figure.sewing ?? 0;
  const stills = sewing ? 4 : poses.length;
  const poseTex = Array.from({ length: stills }, () => null as WebGLTexture | null);
  const whenTex = sewing ? makeTex() : null;
  const parents = new Int32Array(MAX_JOINTS);
  figure.joints?.forEach((j, i) => (parents[i + 1] = j.parent ?? 0));
  let pose = 0; // the one being drawn
  let stage = [0, 0, 1, 1]; // the pixels she can reach: x y w h
  let ready = false;
  let wanted = 0; // plays asked for and not yet started
  let playing = false;
  let frame = 0;
  let film = 0;

  let timer = 0;
  let pass = 0;
  let w = 0;
  let h = 0;
  let view = [0, 0, 1, 1];

  const setJoints = (u: (name: string) => WebGLUniformLocation | null) => {
    const v = new Float32Array(MAX_JOINTS * 4);
    figure.joints?.forEach((j, i) => v.set([j.at[0], j.at[1], j.soft, ((sewing ? 0 : poses[pose][i]) * Math.PI) / 180], (i + 1) * 4));
    gl.uniform4fv(u("uJoint[0]"), v);
    gl.uniform1iv(u("uParent[0]"), parents);
  };

  const drawCloth = (box: number[], kind: number, o: { pts?: number[]; pitch: number[]; m: number[]; phase: number[]; z: number; seed: number; joint?: number; layer?: number; woven?: number[] }) => {
    gl.uniform4fv(cloth.u("uBox"), box);
    gl.uniform1i(cloth.u("uKind"), kind);
    gl.uniform1i(cloth.u("uCount"), o.pts ? o.pts.length / 2 : 0);
    if (o.pts) gl.uniform2fv(cloth.u("uPts[0]"), o.pts);
    gl.uniformMatrix2fv(cloth.u("uWeave"), false, o.m);
    gl.uniform2fv(cloth.u("uPitch"), o.pitch);
    gl.uniform2fv(cloth.u("uPhase"), o.phase);
    gl.uniform1f(cloth.u("uZ"), o.z);
    gl.uniform1f(cloth.u("uSeed"), o.seed);
    gl.uniform1i(cloth.u("uPart"), o.joint ?? 0);
    gl.uniform1f(cloth.u("uLayer"), o.layer ?? 0);
    gl.uniform4fv(cloth.u("uWoven"), o.woven ?? [0, 0, 0, 0]);
    if (o.pts && o.woven) {
      const us: number[] = [];
      const vs: number[] = [];
      for (let k = 0; k < o.pts.length; k += 2) {
        us.push((o.m[0] * o.pts[k] + o.m[2] * o.pts[k + 1]) / o.pitch[0] + o.phase[0]);
        vs.push((o.m[1] * o.pts[k] + o.m[3] * o.pts[k + 1]) / o.pitch[1] + o.phase[1]);
      }
      gl.uniform4f(cloth.u("uSpan"), Math.min(...us), Math.floor(Math.min(...vs)), Math.max(...us), Math.ceil(Math.max(...vs)));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const drawPass = (i: number, times = false) => {
    const bare = sewing > 0 && pose === 1;
    const strung = sewing > 0 && pose === 2;
    const laid = sewing > 0 && pose === 3;
    const seconds = !times ? 0 : pose === 0 ? 2 : 1;
    // at least one screen pixel, at most the softness of a close-up lens
    const soft = Math.max((view[2] * 2.2) / w, 1.0);
    const jx = times ? 0 : ((halton(i + 1, 2) - 0.5) * soft) / view[2];
    const jy = times ? 0 : ((halton(i + 1, 3) - 0.5) * soft) / view[3];

    gl.bindFramebuffer(gl.FRAMEBUFFER, geoFbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    // after the first picture only her corner of the cloth needs redrawing
    if (pose > 0) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(stage[0], stage[1], stage[2], stage[3]);
    }
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(cloth.prog);
    gl.bindVertexArray(clothVao);
    gl.uniform4fv(cloth.u("uView"), view);
    gl.uniform2f(cloth.u("uJitter"), jx, jy);
    setJoints(cloth.u);
    gl.uniform3fv(cloth.u("uTint"), linen.tint);
    gl.uniform1f(cloth.u("uHole"), linen.hole);
    gl.uniform4fv(cloth.u("uThread"), linen.thread);
    gl.uniform1f(cloth.u("uTaper"), linen.taper);
    gl.uniform1f(cloth.u("uLoose"), linen.loose ?? 1);
    gl.uniform1i(cloth.u("uBlots"), blots.length);
    gl.uniform4fv(cloth.u("uBlotAt[0]"), blotAt);
    gl.uniform4fv(cloth.u("uBlotColor[0]"), blotColor);
    gl.uniform1i(cloth.u("uTimes"), seconds);
    gl.uniform1i(cloth.u("uWarpOnly"), 0);
    drawCloth([view[0] - view[2] - 4, view[1] - view[3] - 4, view[0] + view[2] + 4, view[1] + view[3] + 4], 0, {
      pitch: linen.pitch, m: linen.weave, phase: [0.3, 0.1], z: 0, seed: linen.seed,
    });
    gl.uniform1i(cloth.u("uWarpOnly"), strung ? 1 : 0);
    for (const p of bare ? [] : figure.patches) {
      const xs = p.outline.map((q) => q[0]);
      const ys = p.outline.map((q) => q[1]);
      const a = (p.tilt * Math.PI) / 180;
      const m = p.joint ? REACH : 10;
      drawCloth(
        [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m],
        CLOTHS[p.kind],
        {
          pts: p.outline.slice(0, MAX_POINTS).flat(),
          pitch: p.pitch,
          m: [Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a)],
          phase: p.phase ?? [0, 0],
          z: p.z,
          seed: p.seed,
          joint: p.joint,
          layer: p.layer,
          woven: p.woven,
        },
      );
    }

    gl.useProgram(thread.prog);
    gl.bindVertexArray(threadVao);
    gl.uniform4fv(thread.u("uView"), view);
    gl.uniform2f(thread.u("uJitter"), jx, jy);
    setJoints(thread.u);
    gl.uniform1f(thread.u("uPass"), i);
    gl.uniform1i(thread.u("uTimes"), seconds);
    gl.uniform1i(thread.u("uUnder"), laid ? 1 : 0);
    if (!bare && !strung) gl.drawArrays(gl.TRIANGLES, 0, data.length / FLOATS);
    if (times) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.SCISSOR_TEST);
      return;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
    gl.disable(gl.DEPTH_TEST);
    if (i === 0) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(light.prog);
    gl.bindVertexArray(lightVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shapeTex);
    gl.uniform1i(light.u("uColor"), 0);
    gl.uniform1i(light.u("uShape"), 1);
    gl.uniform4fv(light.u("uView"), view);
    gl.uniform3fv(light.u("uValley"), linen.valley);
    gl.uniform1f(light.u("uPool"), linen.pool);
    gl.uniform1f(light.u("uRelief"), linen.relief ?? 1);
    gl.uniform4f(light.u("uRand"), halton(i + 1, 5), halton(i + 1, 7), halton(i + 1, 11), halton(i + 1, 13));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  };

  const develop = (x: number, y: number) => {
    gl.viewport(-x, -y, w, h);
    gl.useProgram(present.prog);
    gl.bindVertexArray(presentVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sumTex);
    gl.uniform1i(present.u("uSum"), 0);
    gl.uniform1f(present.u("uPasses"), PASSES);
    gl.uniform2f(present.u("uOrigin"), x, y);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const show = () => {
    canvas.width = w;
    canvas.height = h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    develop(0, 0);
    canvas.dataset.ready = "true";
  };

  const keep = (i: number) => {
    poseTex[i] ??= makeTex();
    gl.bindTexture(gl.TEXTURE_2D, poseTex[i]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, stage[2], stage[3], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, poseFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, poseTex[i], 0);
    develop(stage[0], stage[1]);
  };

  // the seconds of the still just drawn: strung in red, laid in green, done in blue
  const clock = () => {
    drawPass(0, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, poseFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, whenTex, 0);
    gl.colorMask(pose === 2, pose === 3, pose === 0, false);
    gl.useProgram(spread.prog);
    gl.bindVertexArray(spreadVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shapeTex);
    gl.uniform1i(spread.u("uShape"), 0);
    gl.uniform4fv(spread.u("uView"), view);
    gl.uniform1i(spread.u("uSteps"), pose === 0 ? 6 : 9);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.colorMask(true, true, true, true);
  };

  const sewn = (now: number, fade: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(sew.prog);
    gl.bindVertexArray(sewVao);
    [["uDone", poseTex[0]], ["uBare", poseTex[1]], ["uStrung", poseTex[2]], ["uLaid", poseTex[3]], ["uWhen", whenTex]].forEach(([name, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex as WebGLTexture);
      gl.uniform1i(sew.u(name as string), i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(sew.u("uNow"), now);
    gl.uniform1f(sew.u("uFade"), fade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.dataset.sewn = now.toFixed(2);
  };

  const put = (i: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(stage[0], stage[1], stage[2], stage[3]);
    gl.useProgram(copy.prog);
    gl.bindVertexArray(copyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, poseTex[i]);
    gl.uniform1i(copy.u("uPose"), 0);
    gl.uniform2f(copy.u("uOrigin"), stage[0], stage[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.dataset.pose = String(i);
  };

  // The needle moves forward at its own pace and backward much faster. A press
  // unpicks from wherever it is; a press while unpicking picks the needle up again.
  let needle = sewing;
  let way = 0;
  let since = 0;
  let last = 0;
  let reel = 0;
  const run = (at: number) => {
    const dt = Math.max(at - last, 0) / 1000;
    last = at;
    since += dt;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) needle += way * dt * sewing * 2;
    else if (way > 0) needle += dt;
    else needle -= dt * (sewing / UNPICK) * Math.min(0.25 + since * 1.5, 1.15);
    if (way < 0 && needle <= 0) {
      way = 1;
      since = 0;
      needle = calm ? 0 : -REST;
    }
    if (way > 0 && needle >= sewing) {
      needle = sewing;
      way = 0;
      put(0);
      canvas.dataset.sewn = "done";
      return;
    }
    sewn(Math.max(needle, -0.1), calm ? Math.max(needle, 0) / sewing : -1);
    reel = requestAnimationFrame(run);
  };
  const press = () => {
    if (!ready) {
      wanted = 1;
      return;
    }
    since = 0;
    if (way === 0) {
      way = -1;
      last = performance.now();
      reel = requestAnimationFrame(run);
    } else way = -way;
  };

  const roll = () => {
    if (sewing) {
      if (wanted) press();
      wanted = 0;
      return;
    }
    if (!ready || playing || !wanted) return;
    wanted = 0;
    playing = true;
    frame = 1;
    const next = () => {
      put(frame % poses.length);
      if (frame < poses.length) {
        frame++;
        film = window.setTimeout(next, HOLD);
      } else {
        playing = false;
        roll();
      }
    };
    next();
  };

  const play = () => {
    if (sewing) return press();
    // a press just after the pointer arrives is the same gesture, not a second one
    if (poses.length < 2 || (playing && frame <= poses.length / 2)) return;
    wanted = 1;
    roll();
  };

  // The cloth is worked out in short bursts, shown once, then the GPU rests.
  // A timer, not an animation frame, so it also finishes in a background tab.
  const tick = () => {
    for (let k = 0; k < PER_BURST && pass < PASSES; k++) drawPass(pass++);
    if (pass === PASSES) {
      if (pose === 0) show();
      if (stills > 1) keep(pose);
      if (sewing && pose !== 1) clock();
      pose++;
      pass = 0;
    }
    if (pose < stills) timer = window.setTimeout(tick, 0);
    else {
      ready = true;
      canvas.dataset.poses = "ready";
      roll();
    }
  };

  const resize = () => {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.min(1, Math.sqrt(MAX_PIXELS / (cw * ch * 4)));
    w = Math.max(1, Math.round(cw * dpr));
    h = Math.max(1, Math.round(ch * dpr));
    const tall = Math.max(figure.height, (figure.minWidth * ch) / cw);
    view = [figure.center[0], figure.center[1], (tall * cw) / ch / 2, tall / 2];

    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const t of [shapeTex, sumTex]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, geoFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, shapeTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sumTex, 0);

    if (figure.hit) {
      const [x0, y0, x1, y1] = figure.hit;
      const px = (x: number) => Math.min(Math.max(Math.round(((x - view[0]) / view[2] / 2 + 0.5) * w), 0), w);
      const py = (y: number) => Math.min(Math.max(Math.round((0.5 - (y - view[1]) / view[3] / 2) * h), 0), h);
      stage = [px(x0 - REACH), py(y1 + REACH), px(x1 + REACH) - px(x0 - REACH), py(y0 - REACH) - py(y1 + REACH)];
      if (button) {
        const k = ch / tall;
        button.style.left = `${cw / 2 + (x0 - view[0]) * k}px`;
        button.style.top = `${ch / 2 + (y0 - view[1]) * k}px`;
        button.style.width = `${(x1 - x0) * k}px`;
        button.style.height = `${(y1 - y0) * k}px`;
      }
    }

    if (whenTex) {
      stage = [0, 0, w, h];
      gl.bindTexture(gl.TEXTURE_2D, whenTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      cancelAnimationFrame(reel);
      needle = sewing;
      way = 0;
    }
    window.clearTimeout(film);
    playing = false;
    ready = false;
    delete canvas.dataset.poses;
    pose = 0;
    pass = 0;
    window.clearTimeout(timer);
    timer = window.setTimeout(tick, 0);
  };

  // measured once by hand, since the observer stays quiet in a background tab
  let size = "";
  const measure = () => {
    const now = `${canvas.clientWidth} ${canvas.clientHeight} ${window.devicePixelRatio}`;
    if (now === size) return;
    size = now;
    resize();
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(canvas);

  const stop = () => {
    ro.disconnect();
    window.clearTimeout(timer);
    window.clearTimeout(film);
    cancelAnimationFrame(reel);
    for (const p of [cloth, thread, light, present, copy, spread, sew]) gl.deleteProgram(p.prog);
    for (const t of [colorTex, shapeTex, sumTex, whenTex, ...poseTex]) gl.deleteTexture(t);
    for (const f of [geoFbo, sumFbo, poseFbo]) gl.deleteFramebuffer(f);
    for (const v of [clothVao, lightVao, presentVao, copyVao, spreadVao, sewVao, threadVao]) gl.deleteVertexArray(v);
    gl.deleteRenderbuffer(depth);
    gl.deleteBuffer(quad);
    gl.deleteBuffer(threadBuf);
  };

  return { stop, play };
}

export default function Embroidery({
  variant = "full",
  figure = womanInCoat,
  label = "An embroidered woman in a tweed coat and blue scarf, carrying a small blue bag, on grey linen",
}: EmbroideryProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const playRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let piece = start(canvas, buttonRef.current, figure);
    playRef.current = () => piece?.play();
    const lost = (e: Event) => {
      e.preventDefault();
      piece?.stop();
      piece = null;
    };
    const restored = () => {
      piece = start(canvas, buttonRef.current, figure);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      piece?.stop();
    };
  }, [figure]);

  return (
    <div className={`${styles.root} ${styles[variant]}`} style={{ backgroundColor: figure.linen?.ground }}>
      <canvas ref={ref} className={styles.canvas} role="img" aria-label={label} />
      {figure.sewing && (
        <button
          type="button"
          className={`${styles.touch} ${styles.whole}`}
          aria-label="Unravel it and stitch it again"
          onClick={() => playRef.current()}
        />
      )}
      {figure.poses && figure.hit && (
        <button
          ref={buttonRef}
          type="button"
          className={styles.touch}
          aria-label="Make her move"
          onClick={() => playRef.current()}
          onPointerEnter={(e) => {
            if (e.pointerType !== "touch" && !matchMedia("(prefers-reduced-motion: reduce)").matches) playRef.current();
          }}
        />
      )}
    </div>
  );
}
