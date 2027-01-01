import * as THREE from 'three'
import type { MoodId } from './hours'

// La lumière du jardin.
// 1. Une fois au chargement : on range toute la végétation dans une grille 3D, puis on suit la lumière du soleil
//    à travers. Chaque touche de peinture sait si elle est au soleil ou à l'ombre, et le sol reçoit une carte d'ombres.
//    Rien n'est recalculé à chaque image : ça ne coûte presque rien pendant la balade.
// 2. Les heures du jour : Monet peignait la même scène à des heures différentes. Chaque « heure » est un jeu de couleurs
//    (soleil, ombre, ciel, brume), et on passe de l'une à l'autre en fondu.

/** Direction de la lumière pour les ombres : même côté que le soleil du ciel, mais plus haute (ombres moins longues) */
const SHADE_SUN = new THREE.Vector3(-0.32, 0.8, -0.9).normalize()

const MIN = { x: -34, z: -36 }
const SIZE = { x: 68, z: 76, y: 13 }
const CELL = 0.5
const CELL_Y = 0.25
const NX = SIZE.x / CELL
const NZ = SIZE.z / CELL
const NY = SIZE.y / CELL_Y

interface StrokeArrays {
  count: number
  pos: number[]
  size: number[]
  extra: number[]
  /** [soleil, ciel] par touche ; soleil = -1 pour les touches du ciel */
  light: number[]
}

export function bakeLight(S: StrokeArrays, density: number, texels: number) {
  const grid = new Float32Array(NX * NY * NZ)
  // plus de touches = plus fines : on ramène à la même opacité quel que soit l'appareil
  const k = 1.25 / Math.pow(density, 0.4) / (CELL * CELL)
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor((x - MIN.x) / CELL)
    const j = Math.floor(y / CELL_Y)
    const l = Math.floor((z - MIN.z) / CELL)
    return i < 0 || l < 0 || j < 0 || i >= NX || l >= NZ || j >= NY ? -1 : (l * NY + j) * NX + i
  }
  for (let i = 0; i < S.count; i++) {
    if (S.extra[i * 3] > 0.5 || S.light[i * 2] < 0) continue // touches à plat et ciel : pas d'ombre
    const c = at(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2])
    if (c >= 0) grid[c] += S.size[i * 2] * S.size[i * 2 + 1] * k
  }
  const STEP = 0.42
  const march = (x: number, y: number, z: number, dx: number, dy: number, dz: number, start: number, max: number) => {
    let tau = 0
    for (let d = start; d < max; d += STEP) {
      const yy = y + dy * d
      if (yy > SIZE.y) break
      const c = at(x + dx * d, yy, z + dz * d)
      if (c >= 0) tau += grid[c]
      if (tau > 4) break
    }
    return Math.exp(-tau * STEP * 1.55)
  }
  const sun = SHADE_SUN
  for (let i = 0; i < S.count; i++) {
    if (S.light[i * 2] < 0) continue
    const x = S.pos[i * 3], y = Math.max(0.05, S.pos[i * 3 + 1]), z = S.pos[i * 3 + 2]
    const flat = S.extra[i * 3] > 0.5
    S.light[i * 2] = march(x, y, z, sun.x, sun.y, sun.z, flat ? 0.1 : 0.4, 15)
    S.light[i * 2 + 1] = march(x, y, z, 0, 1, 0, flat ? 0.1 : 0.35, 4)
  }

  // carte d'ombres du sol
  const w = texels
  const h = Math.round((texels * SIZE.z) / SIZE.x)
  const data = new Uint8Array(w * h)
  let seed = 3
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = MIN.x + ((i + 0.5) / w) * SIZE.x
      const z = MIN.z + ((j + 0.5) / h) * SIZE.z
      const a = march(x + r() * 0.5, 0.05, z + r() * 0.5, sun.x, sun.y, sun.z, 0.1, 15)
      const b = march(x + r() * 0.5, 0.05, z + r() * 0.5, sun.x, sun.y, sun.z, 0.3, 15)
      data[j * w + i] = Math.round(((a + b) / 2) * 255)
    }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  return tex
}

// ---------- Les heures du jour ----------

type RGB = [number, number, number]
interface Mood {
  sun: RGB
  amb: RGB
  fog: RGB
  /** début et fin de la brume (mètres), force maximale */
  haze: RGB
  skyTop: RGB
  skyLow: RGB
  cloud: RGB
  blush: RGB
  disc: RGB
  /** touches peintes du ciel : multiplication puis ajout */
  skyMul: RGB
  skyAdd: RGB
  water: RGB
  night: number
  rays: number
  bloom: number
}

const DATA: Record<MoodId, Mood> = {
  jour: {
    sun: [0.88, 0.74, 0.46], amb: [0.5, 0.56, 0.76], fog: [0.584, 0.597, 0.745], haze: [18, 50, 0.6],
    skyTop: [0.5, 0.65, 0.95], skyLow: [0.93, 0.86, 0.82], cloud: [0.98, 0.94, 0.9], blush: [0.92, 0.72, 0.8], disc: [1, 0.97, 0.9],
    skyMul: [1, 1, 1], skyAdd: [0, 0, 0], water: [0.72, 1, 1.35], night: 0, rays: 0.9, bloom: 0.1,
  },
  soir: {
    sun: [1.25, 0.52, 0.2], amb: [0.36, 0.3, 0.55], fog: [0.78, 0.4, 0.38], haze: [14, 52, 0.62],
    skyTop: [0.24, 0.22, 0.56], skyLow: [1, 0.5, 0.2], cloud: [1, 0.62, 0.38], blush: [0.95, 0.32, 0.4], disc: [1.5, 0.62, 0.24],
    skyMul: [0.95, 0.5, 0.42], skyAdd: [0.1, 0.015, 0.03], water: [1.25, 0.72, 0.7], night: 0.06, rays: 1.15, bloom: 0.3,
  },
  nuit: {
    sun: [0.13, 0.2, 0.42], amb: [0.05, 0.085, 0.22], fog: [0.014, 0.03, 0.12], haze: [14, 48, 0.75],
    skyTop: [0.006, 0.016, 0.09], skyLow: [0.03, 0.075, 0.28], cloud: [0.035, 0.08, 0.3], blush: [0.06, 0.06, 0.3], disc: [0.94, 0.98, 1.1],
    skyMul: [0.03, 0.065, 0.24], skyAdd: [0, 0, 0.004], water: [0.13, 0.22, 0.5], night: 1, rays: 0.4, bloom: 0.34,
  },
  matin: {
    sun: [0.5, 0.42, 0.4], amb: [0.5, 0.57, 0.72], fog: [0.66, 0.7, 0.82], haze: [3, 34, 0.9],
    skyTop: [0.52, 0.62, 0.8], skyLow: [0.9, 0.74, 0.72], cloud: [0.86, 0.84, 0.9], blush: [0.95, 0.66, 0.6], disc: [1.5, 0.62, 0.3],
    skyMul: [0.86, 0.9, 1], skyAdd: [0.02, 0.02, 0.03], water: [0.84, 1, 1.18], night: 0, rays: 0.55, bloom: 0.22,
  },
}

const V = (a: RGB) => new THREE.Vector3(...a)

/** Valeurs partagées par tous les matériaux du jardin : on les change une fois, tout le jardin suit */
export function createMoods(fog: THREE.Color, shadow: THREE.Texture, first: MoodId = 'jour') {
  const start = DATA[first]
  const u = {
    uSunC: { value: V(start.sun) },
    uAmb: { value: V(start.amb) },
    uHaze: { value: V(start.haze) },
    uSkyTop: { value: V(start.skyTop) },
    uSkyLow: { value: V(start.skyLow) },
    uCloud: { value: V(start.cloud) },
    uBlush: { value: V(start.blush) },
    uDisc: { value: V(start.disc) },
    uSkyMul: { value: V(start.skyMul) },
    uSkyAdd: { value: V(start.skyAdd) },
    uWaterTint: { value: V(start.water) },
    uNight: { value: start.night },
    uFog: { value: fog },
    uShadow: { value: shadow },
    uShMin: { value: new THREE.Vector2(MIN.x, MIN.z) },
    uShSize: { value: new THREE.Vector2(SIZE.x, SIZE.z) },
    uBakeSun: { value: SHADE_SUN },
  }
  const post = { rays: start.rays, bloom: start.bloom }
  fog.setRGB(...start.fog)
  let goal = start
  let settled = true
  const tmp = new THREE.Vector3()
  return {
    u,
    post,
    set(id: MoodId, instant = false) {
      goal = DATA[id]
      settled = false
      if (instant) {
        this.update(1e3)
        settled = false // le prochain passage de la boucle applique les nouvelles couleurs
      }
    },
    /** fondu d'une heure à l'autre, environ deux secondes ; vrai tant que les couleurs bougent */
    update(dt: number) {
      if (settled) return false
      const k = 1 - Math.exp(-dt * 2)
      const go = (v: THREE.Vector3, to: RGB) => v.lerp(tmp.set(...to), k)
      go(u.uSunC.value, goal.sun)
      go(u.uAmb.value, goal.amb)
      go(u.uHaze.value, goal.haze)
      go(u.uSkyTop.value, goal.skyTop)
      go(u.uSkyLow.value, goal.skyLow)
      go(u.uCloud.value, goal.cloud)
      go(u.uBlush.value, goal.blush)
      go(u.uDisc.value, goal.disc)
      go(u.uSkyMul.value, goal.skyMul)
      go(u.uSkyAdd.value, goal.skyAdd)
      go(u.uWaterTint.value, goal.water)
      u.uNight.value += (goal.night - u.uNight.value) * k
      post.rays += (goal.rays - post.rays) * k
      post.bloom += (goal.bloom - post.bloom) * k
      fog.r += (goal.fog[0] - fog.r) * k
      fog.g += (goal.fog[1] - fog.g) * k
      fog.b += (goal.fog[2] - fog.b) * k
      if (Math.abs(goal.night - u.uNight.value) + u.uSunC.value.distanceTo(tmp.set(...goal.sun)) + u.uHaze.value.distanceTo(tmp.set(...goal.haze)) < 0.004) settled = true
      return true
    },
  }
}
export type Moods = ReturnType<typeof createMoods>

/** Ombre en un point : on descend le rayon de soleil jusqu'au sol et on lit la carte */
export const SHADOW_GLSL = /* glsl */ `
  uniform sampler2D uShadow; uniform vec2 uShMin; uniform vec2 uShSize; uniform vec3 uBakeSun;
  float shadowAt(vec3 p) {
    vec2 g = p.xz - uBakeSun.xz / uBakeSun.y * max(p.y, 0.0);
    return texture2D(uShadow, (g - uShMin) / uShSize).r;
  }
`

/**
 * Peint un volume (pont, maison, bancs, barque…) avec la même lumière que les touches :
 * face éclairée, face à l'ombre, ombres des feuillages, et des coups de pinceau dans la matière.
 */
export function paintSolid(mat: THREE.MeshBasicMaterial, moods: Moods, opts: { relief?: number; lamp?: boolean } = {}) {
  const own = { uRelief: { value: opts.relief ?? 1 }, uLamp: { value: opts.lamp ? 1 : 0 } }
  mat.fog = false // la brume est la même que celle des touches (plus bas)
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uFog: moods.u.uFog, uHaze: moods.u.uHaze, uSunC: moods.u.uSunC, uAmb: moods.u.uAmb, uNight: moods.u.uNight, uShadow: moods.u.uShadow, uShMin: moods.u.uShMin, uShSize: moods.u.uShSize, uBakeSun: moods.u.uBakeSun }, own)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWP; uniform vec3 uFog; uniform vec3 uHaze; uniform vec3 uSunC; uniform vec3 uAmb; uniform float uNight; uniform float uRelief; uniform float uLamp;
        ${SHADOW_GLSL}
        float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float pNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(pHash(i), pHash(i + vec2(1, 0)), u.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), u.x), u.y); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 wp = vec3(vWP.x, abs(vWP.y), vWP.z);
        vec3 nn = normalize(cross(dFdx(vWP), dFdy(vWP)));
        // coups de pinceau : stries le long de la matière, et des taches plus claires ou plus froides
        vec2 q = abs(nn.y) > 0.6 ? wp.xz : vec2(wp.x + wp.z, wp.y);
        float st = pNoise(q * vec2(5.0, 34.0)) * 0.6 + pNoise(q * vec2(34.0, 7.0)) * 0.4;
        float bl = pNoise(q * 2.3 + 7.0);
        outgoingLight *= 0.82 + 0.36 * st;
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.84, 0.92, 1.2), smoothstep(0.55, 0.85, bl) * 0.45);
        float ndl = max(dot(nn, uBakeSun), 0.0);
        float facing = mix(1.0, ndl * 1.35, uRelief);
        float sky = mix(1.0, 0.72 + 0.28 * nn.y, uRelief);
        vec3 lit = uAmb * 1.15 * sky + uSunC * facing * (0.15 + 0.85 * shadowAt(wp + nn * 0.15));
        outgoingLight = mix(outgoingLight * lit, vec3(1.0, 0.56, 0.18) * (0.75 + 0.5 * st), uLamp * smoothstep(0.35, 1.0, uNight));
        float away = distance(cameraPosition, vWP);
        outgoingLight = mix(outgoingLight, uFog, smoothstep(uHaze.x, uHaze.y, away) * uHaze.z * (1.0 - 0.6 * uLamp * uNight));
        #include <opaque_fragment>`,
      )
  }
  mat.needsUpdate = true
}
