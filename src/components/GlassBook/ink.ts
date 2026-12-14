import * as THREE from "three";

/** canvas pixels per world unit for printed and etched type */
export const PX_PER_UNIT = 1600;

/** one line of type on a sheet. x and y are page-local world units, measured
 * from the sheet's left (fore-edge side away from the spine) and top edges */
export type InkLine = { text: string; size: number; weight: number; x: number; y: number };

/** a cropped plane holding one line, centred in page-local units */
export type InkPlane = { texture: THREE.CanvasTexture; width: number; height: number; cx: number; cy: number };

export function pageFamily(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.body).fontFamily || "sans-serif";
}

export async function loadFonts(family: string, weights: number[]) {
  await Promise.all(weights.map((w) => document.fonts.load(`${w} 64px ${family}`).catch(() => [])));
}

/** draws one line white on clear; the material colour tints it to ink or frost */
export function inkPlane(line: InkLine, family: string, anisotropy: number): InkPlane {
  const px = Math.round(line.size * PX_PER_UNIT);
  const font = `${line.weight} ${px}px ${family}`;
  const c = document.createElement("canvas");
  let ctx = c.getContext("2d")!;
  ctx.font = font;
  const pad = Math.round(px * 0.25);
  c.width = Math.ceil(ctx.measureText(line.text).width) + pad * 2;
  c.height = Math.ceil(px * 1.3) + pad * 2;
  ctx = c.getContext("2d")!;
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(line.text, pad, pad + px);

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;

  const width = c.width / PX_PER_UNIT;
  const height = c.height / PX_PER_UNIT;
  const padU = pad / PX_PER_UNIT;
  return { texture, width, height, cx: line.x - padU + width / 2, cy: line.y - padU + height / 2 };
}

/** a soft copy of a drawn line, for the shadow a frosted etch drops on the
 * sheet below. Same centre as the line; blur is in world units */
export function softPlane(p: InkPlane, blur: number): InkPlane {
  const src = p.texture.image as HTMLCanvasElement;
  const b = Math.round(blur * PX_PER_UNIT);
  const c = document.createElement("canvas");
  c.width = src.width + b * 4;
  c.height = src.height + b * 4;
  const ctx = c.getContext("2d")!;
  ctx.filter = `blur(${b}px)`;
  ctx.drawImage(src, b * 2, b * 2);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, width: c.width / PX_PER_UNIT, height: c.height / PX_PER_UNIT, cx: p.cx, cy: p.cy };
}
