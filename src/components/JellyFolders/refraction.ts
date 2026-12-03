/*
  Displacement map for the front pocket's thick jelly rim.

  Each pixel stores which way to look for the light behind it: R is x, G is y,
  128 is "straight through". Inside the bevel the surface curves away, so the
  pocket samples from further inside, which bends whatever sits behind it
  inward at the edges the way a rounded slab of glass does. The flat middle
  stays 128/128 and shows the docs undistorted, only blurred.
*/

export function makeRimMap(w: number, h: number, r: number, bevel: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(w, h);
  const hw = w / 2;
  const hh = h / 2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw;
      const py = y + 0.5 - hh;
      const qx = Math.abs(px) - (hw - r);
      const qy = Math.abs(py) - (hh - r);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outside = Math.hypot(ox, oy);
      const inside = Math.min(Math.max(qx, qy), 0);
      const depth = -(outside + inside - r);

      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const len = outside || 1;
        nx = ox / len;
        ny = oy / len;
      } else if (qx > qy) {
        nx = 1;
      } else {
        ny = 1;
      }
      nx *= Math.sign(px) || 1;
      ny *= Math.sign(py) || 1;

      const t = Math.min(Math.max(1 - depth / bevel, 0), 1);
      const mag = t * t;
      const i = (y * w + x) * 4;
      img.data[i] = Math.round(127.5 - 127.5 * nx * mag);
      img.data[i + 1] = Math.round(127.5 - 127.5 * ny * mag);
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/** Only Chromium renders SVG filters inside backdrop-filter. */
export function supportsBackdropUrl(): boolean {
  if (typeof navigator === "undefined") return false;
  return "userAgentData" in navigator;
}
