import * as THREE from "three";
import type { Construction } from "./geometry";
import { TEX } from "./textures";

/**
 * A material is the whole recipe for an object: how it is built
 * (construction), how it looks (physical surface), how it behaves
 * (physics), how soft it is (squash), and what it sounds like (voice).
 */

export type Voice =
  | "soft" | "rubber" | "inflate" | "jelly" | "metal" | "wire" | "ceramic"
  | "glass" | "resin" | "stone" | "wood" | "clay" | "liquid" | "plastic";

export type MaterialDef = {
  id: string;
  name: string;
  construction: Construction;
  surface: () => THREE.MeshPhysicalMaterial;
  physics: {
    density: number;
    restitution: number;
    friction: number;
    linearDamping: number;
    angularDamping: number;
    /** combine rules: 0 average, 1 min, 2 multiply, 3 max */
    restitutionRule?: number;
    frictionRule?: number;
  };
  /** squash and stretch amount, 0 for rigid */
  soft: number;
  /** spring damping for the squash (low = wobbly) */
  wobble: number;
  voice: Voice;
  /** how hard the grab spring pulls (heavy things lag) */
  grip: number;
};

const P = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);
const rep = (t: THREE.Texture, n: number) => {
  const c = t.clone();
  c.repeat.set(n, n);
  c.needsUpdate = true;
  return c;
};

export const MATERIALS: Record<string, MaterialDef> = {
  /* ---------------- Playroom ---------------- */
  jelly: {
    id: "jelly", name: "Raspberry jelly",
    construction: { section: "round", scale: 1.05, depth: 0.92, lump: { amp: 0.018, freq: 1.6 } },
    surface: () =>
      P({
        color: "#ffe3e8", roughness: 0.14, transmission: 1, thickness: 0.4, ior: 1.36,
        attenuationColor: new THREE.Color("#f0103f"), attenuationDistance: 0.6,
        clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 1,
      }),
    physics: { density: 1.05, restitution: 0.3, friction: 0.8, linearDamping: 0.12, angularDamping: 0.25 },
    soft: 0.26, wobble: 4, voice: "jelly", grip: 1,
  },
  plush: {
    id: "plush", name: "Peach plush",
    construction: { section: "pillow", scale: 1.16, depth: 0.82, seam: -0.07, lump: { amp: 0.014, freq: 2.4 } },
    surface: () =>
      P({
        color: "#f4ad8f", roughness: 1, sheen: 1, sheenColor: new THREE.Color("#ffe3d4"), sheenRoughness: 0.55,
        normalMap: rep(TEX.pile(), 3), normalScale: new THREE.Vector2(0.9, 0.9),
      }),
    physics: { density: 0.24, restitution: 0.02, friction: 1.1, linearDamping: 0.55, angularDamping: 1.1 },
    soft: 0.24, wobble: 11, voice: "soft", grip: 1,
  },
  fabric: {
    id: "fabric", name: "Lavender felt",
    construction: { section: "pillow", scale: 1.08, depth: 0.86, seam: -0.05, lump: { amp: 0.01, freq: 2 } },
    surface: () =>
      P({
        color: "#b6a1ee", roughness: 0.95, sheen: 1, sheenColor: new THREE.Color("#f1e9ff"), sheenRoughness: 0.35,
        normalMap: rep(TEX.weave(), 4), normalScale: new THREE.Vector2(0.55, 0.55),
      }),
    physics: { density: 0.3, restitution: 0.05, friction: 1.0, linearDamping: 0.4, angularDamping: 0.8 },
    soft: 0.18, wobble: 10, voice: "soft", grip: 1,
  },
  rubber: {
    id: "rubber", name: "Baby blue inflatable",
    construction: { section: "pillow", scale: 1.12, depth: 0.78, seam: 0.035 },
    surface: () =>
      P({
        color: "#9ccdf3", roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.22, sheen: 0.25,
        sheenColor: new THREE.Color("#e4f3ff"), normalMap: rep(TEX.rubberN(), 2), normalScale: new THREE.Vector2(0.25, 0.25),
      }),
    physics: { density: 0.45, restitution: 0.84, friction: 0.95, linearDamping: 0.05, angularDamping: 0.15 },
    soft: 0.16, wobble: 6, voice: "rubber", grip: 1,
  },
  clay: {
    id: "clay", name: "Terracotta clay",
    construction: { section: "round", scale: 1.04, depth: 0.95, lump: { amp: 0.05, freq: 3.2 } },
    surface: () =>
      P({ color: "#d27a52", roughness: 0.9, normalMap: rep(TEX.clayN(), 2), normalScale: new THREE.Vector2(0.6, 0.6) }),
    physics: { density: 1.9, restitution: 0.02, friction: 1.0, linearDamping: 0.2, angularDamping: 0.6 },
    soft: 0.08, wobble: 16, voice: "clay", grip: 0.8,
  },
  pastel: {
    id: "pastel", name: "Butter plastic",
    construction: { section: "box", scale: 0.98, depth: 0.9 },
    surface: () => P({ color: "#ffe08a", roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
    physics: { density: 0.9, restitution: 0.45, friction: 0.55, linearDamping: 0.05, angularDamping: 0.2 },
    soft: 0.04, wobble: 12, voice: "plastic", grip: 1,
  },
  inflate: {
    id: "inflate", name: "Bubblegum pool toy",
    construction: { section: "round", scale: 1.1, depth: 0.9, lump: { amp: 0.008, freq: 1.4 } },
    surface: () =>
      P({ color: "#ff94bf", roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 1, sheen: 0.3, sheenColor: new THREE.Color("#ffd6e8") }),
    physics: { density: 0.35, restitution: 0.68, friction: 0.6, linearDamping: 0.1, angularDamping: 0.2 },
    soft: 0.12, wobble: 7, voice: "inflate", grip: 1,
  },

  /* ---------------- Found objects ---------------- */
  chrome: {
    id: "chrome", name: "Brushed chrome",
    construction: { section: "box", scale: 0.92, depth: 0.88, dent: { amp: 0.012, freq: 6.5 } },
    surface: () =>
      P({
        color: "#e4e8ee", metalness: 1, roughness: 0.16, roughnessMap: rep(TEX.brushed(), 2),
        anisotropy: 0.5, anisotropyRotation: 0, envMapIntensity: 1.4,
      }),
    physics: { density: 7.6, restitution: 0.12, friction: 0.42, linearDamping: 0.02, angularDamping: 0.1 },
    soft: 0, wobble: 20, voice: "metal", grip: 0.55,
  },
  ceramic: {
    id: "ceramic", name: "Speckled stoneware",
    construction: { section: "round", scale: 1.02, depth: 0.96, lump: { amp: 0.04, freq: 2.6 } },
    surface: () =>
      P({
        map: rep(TEX.ceramicC(), 1), roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.09,
        normalMap: rep(TEX.ceramicN(), 2), normalScale: new THREE.Vector2(0.35, 0.35),
      }),
    physics: { density: 2.4, restitution: 0.22, friction: 0.5, linearDamping: 0.02, angularDamping: 0.1 },
    soft: 0, wobble: 20, voice: "ceramic", grip: 0.8,
  },
  wire: {
    id: "wire", name: "Twisted gold wire",
    construction: { section: "round", scale: 1.0, depth: 1, strands: { count: 3, turns: 2.4, tangle: 0.12 } },
    surface: () =>
      P({ color: "#e7b54a", metalness: 1, roughness: 0.2, envMapIntensity: 1.2 }),
    physics: { density: 4.2, restitution: 0.22, friction: 0.95, linearDamping: 0.03, angularDamping: 0.15 },
    soft: 0, wobble: 20, voice: "wire", grip: 0.65,
  },
  stone: {
    id: "stone", name: "River granite",
    construction: { section: "round", scale: 1.06, depth: 0.9, lump: { amp: 0.06, freq: 2.1 } },
    surface: () =>
      P({ map: rep(TEX.stoneC(), 2), roughness: 0.72, normalMap: rep(TEX.stoneN(), 2), normalScale: new THREE.Vector2(0.5, 0.5) }),
    physics: { density: 2.7, restitution: 0.14, friction: 0.75, linearDamping: 0.02, angularDamping: 0.1 },
    soft: 0, wobble: 20, voice: "stone", grip: 0.7,
  },
  wood: {
    id: "wood", name: "Turned maple",
    construction: { section: "box", scale: 0.98, depth: 0.92 },
    surface: () =>
      P({ map: rep(TEX.woodC(), 1), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, normalMap: rep(TEX.woodN(), 1), normalScale: new THREE.Vector2(0.3, 0.3) }),
    physics: { density: 0.75, restitution: 0.38, friction: 0.6, linearDamping: 0.03, angularDamping: 0.12 },
    soft: 0, wobble: 20, voice: "wood", grip: 1,
  },

  /* ---------------- Surrealist ---------------- */
  liquid: {
    id: "liquid", name: "Liquid metal",
    construction: { section: "round", scale: 1.06, depth: 0.94, lump: { amp: 0.035, freq: 1.3 } },
    surface: () => P({ color: "#cfd5dc", metalness: 1, roughness: 0.04, envMapIntensity: 1.3 }),
    physics: { density: 6.5, restitution: 0.08, friction: 0.3, linearDamping: 0.05, angularDamping: 0.2 },
    soft: 0.2, wobble: 3.5, voice: "liquid", grip: 0.55,
  },
  iridescent: {
    id: "iridescent", name: "Iridescent resin",
    construction: { section: "round", scale: 1.02, depth: 0.92 },
    surface: () =>
      P({
        color: "#ffffff", roughness: 0.06, transmission: 1, thickness: 0.6, ior: 1.5,
        iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 820],
        attenuationColor: new THREE.Color("#d8c9ff"), attenuationDistance: 1.4, clearcoat: 1, clearcoatRoughness: 0.03,
      }),
    physics: { density: 1.2, restitution: 0.3, friction: 0.12, linearDamping: 0.02, angularDamping: 0.1, frictionRule: 1 },
    soft: 0, wobble: 20, voice: "resin", grip: 1,
  },
  foam: {
    id: "foam", name: "Organic foam",
    construction: { section: "pillow", scale: 1.18, depth: 0.86, lump: { amp: 0.05, freq: 4.2 } },
    surface: () =>
      P({ map: rep(TEX.foamC(), 3), roughness: 0.96, normalMap: rep(TEX.foamN(), 3), normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.4, sheenColor: new THREE.Color("#fff3c8") }),
    physics: { density: 0.12, restitution: 0.1, friction: 1.1, linearDamping: 0.7, angularDamping: 1.2 },
    soft: 0.26, wobble: 9, voice: "soft", grip: 1,
  },
  glass: {
    id: "glass", name: "Clear glass",
    construction: { section: "round", scale: 0.98, depth: 0.94 },
    surface: () =>
      P({
        color: "#ffffff", roughness: 0.0, transmission: 1, thickness: 0.7, ior: 1.52,
        attenuationColor: new THREE.Color("#bfe0e8"), attenuationDistance: 1.2, specularIntensity: 1, clearcoat: 1,
      }),
    physics: { density: 2.5, restitution: 0.2, friction: 0.3, linearDamping: 0.02, angularDamping: 0.1 },
    soft: 0, wobble: 20, voice: "glass", grip: 0.8,
  },
  fur: {
    id: "fur", name: "Acid synthetic fur",
    construction: { section: "pillow", scale: 1.22, depth: 0.85, seam: -0.03, lump: { amp: 0.03, freq: 7 } },
    surface: () =>
      P({
        color: "#b9ec3c", roughness: 1, sheen: 1, sheenColor: new THREE.Color("#f6ffd2"), sheenRoughness: 0.8,
        normalMap: rep(TEX.fur(), 3), normalScale: new THREE.Vector2(1.2, 1.2),
      }),
    physics: { density: 0.22, restitution: 0.03, friction: 1.1, linearDamping: 0.5, angularDamping: 1.0 },
    soft: 0.22, wobble: 10, voice: "soft", grip: 1,
  },
  resin: {
    id: "resin", name: "Green resin",
    construction: { section: "round", scale: 1.0, depth: 0.92, lump: { amp: 0.008, freq: 1.5 } },
    surface: () =>
      P({
        color: "#f0fff5", roughness: 0.04, transmission: 1, thickness: 0.4, ior: 1.55,
        attenuationColor: new THREE.Color("#36c97a"), attenuationDistance: 1.1, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1,
      }),
    physics: { density: 1.25, restitution: 0.28, friction: 0.06, linearDamping: 0.02, angularDamping: 0.08, frictionRule: 1 },
    soft: 0, wobble: 20, voice: "resin", grip: 1,
  },
};

export const POOL = Object.keys(MATERIALS);

/** letter order: c h i l l a x y o */
export const COLLECTIONS: Record<string, string[]> = {
  playroom: ["jelly", "pastel", "fabric", "rubber", "clay", "plush", "inflate", "jelly", "rubber"],
  found: ["chrome", "wood", "stone", "ceramic", "wood", "stone", "wire", "ceramic", "chrome"],
  surreal: ["liquid", "glass", "fur", "iridescent", "foam", "fur", "liquid", "glass", "iridescent"],
  final: ["jelly", "chrome", "fabric", "rubber", "ceramic", "plush", "wire", "resin", "inflate"],
};

const surfaceCache = new Map<string, THREE.MeshPhysicalMaterial>();
export function surfaceFor(id: string) {
  if (!surfaceCache.has(id)) surfaceCache.set(id, MATERIALS[id].surface());
  return surfaceCache.get(id)!;
}
