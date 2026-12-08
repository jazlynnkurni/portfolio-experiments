import { readdir } from "node:fs/promises";
import path from "node:path";

const IMAGE = /\.(jpe?g|png|webp|avif|gif)$/i;
const ROOT = path.join(process.cwd(), "public", "experiments", "affirmations");

async function list(folder: string) {
  try {
    const names = await readdir(path.join(ROOT, folder));
    return names
      .filter((n) => IMAGE.test(n) && !n.startsWith("."))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((n) => `/experiments/affirmations/${folder}/${encodeURIComponent(n)}`);
  } catch {
    return [];
  }
}

/**
 * Whatever images sit in the two drop folders: montage/ for the home page
 * scenes, pool/ for the images the cookie's note deals from. Read fresh on
 * every request, so a dropped file shows up on the next load.
 */
export async function GET() {
  const [montage, pool] = await Promise.all([list("montage"), list("pool")]);
  return Response.json({ montage, pool });
}
