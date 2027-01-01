import * as THREE from 'three'

// La nuit chez Monet : étoiles, étoile filante, lucioles, lanternes qui flottent sur le bassin,
// fenêtres de la maison allumées. Tout est en lumière additive, et invisible (donc gratuit) le jour.

export interface NightOptions {
  pond: { x: number; z: number; rx: number; rz: number }
  windows: { x: number; y: number; w: number; h: number }[]
  wallZ: number
  /** 0 téléphone, 1 ordinateur, 2 écran Retina */
  level: 0 | 1 | 2
}

const DOME = { r: 59, z: 2 }

export function createNight(scene: THREE.Scene, o: NightOptions) {
  const n = (a: number, b: number, c: number) => [a, b, c][o.level]
  let seed = 814
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const root = new THREE.Group()
  root.visible = false
  scene.add(root)
  const trash: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x)

  const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!)
    return keep(new THREE.CanvasTexture(c))
  }
  const glowTex = tex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.18, 'rgba(255,255,255,0.55)')
    grd.addColorStop(0.5, 'rgba(255,255,255,0.14)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 64, 64)
  })

  // ---------- étoiles et lucioles : deux nuages de points avec le même petit shader ----------
  const pointsMat = (wander: number) =>
    keep(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uPx: { value: 800 }, uWander: { value: wander } },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uPx; uniform float uWander; uniform float uNight;
          attribute vec3 aCol; attribute vec3 aK; // taille, phase, vitesse
          varying vec3 vCol; varying float vA; varying float vBig;
          void main() {
            vec3 p = position;
            float ph = aK.y;
            p += uWander * vec3(sin(uTime * 0.35 * aK.z + ph) + 0.4 * sin(uTime * 0.9 + ph * 3.0), 0.45 * sin(uTime * 0.6 * aK.z + ph * 2.0), cos(uTime * 0.3 * aK.z + ph * 1.7));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            // étoiles : taille fixe à l'écran ; lucioles : taille réelle
            float s = uWander > 0.0 ? aK.x / max(-mv.z, 0.6) : aK.x / 900.0;
            gl_PointSize = clamp(s * uPx, uWander > 0.0 ? 2.0 : 9.0, 90.0); // plus petites, le filtre « huile » les efface
            float tw = sin(uTime * (uWander > 0.0 ? 1.1 : 2.2) * aK.z + ph * 5.0);
            vA = (uWander > 0.0 ? smoothstep(-0.1, 0.8, tw) : 0.72 + 0.28 * tw) * smoothstep(0.25, 1.0, uNight);
            vBig = uWander > 0.0 ? 0.0 : smoothstep(18.0, 34.0, aK.x);
            vCol = aCol;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol; varying float vA; varying float vBig;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float d = length(q) * 2.0;
            float core = smoothstep(0.5, 0.1, d);
            float halo = pow(max(1.0 - d, 0.0), 3.0) * 0.5;
            // les plus brillantes : une petite croix, comme celles du site
            float cross4 = (smoothstep(0.06, 0.0, abs(q.x)) * smoothstep(0.5, 0.0, abs(q.y)) + smoothstep(0.06, 0.0, abs(q.y)) * smoothstep(0.5, 0.0, abs(q.x))) * vBig;
            gl_FragColor = vec4(vCol * (core * 1.4 + halo + cross4) * vA, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    )
  const cloud = (count: number, mat: THREE.ShaderMaterial, fill: (i: number) => { p: [number, number, number]; c: string; k: [number, number, number] }) => {
    const g = keep(new THREE.BufferGeometry())
    const P = new Float32Array(count * 3)
    const C = new Float32Array(count * 3)
    const K = new Float32Array(count * 3)
    const col = new THREE.Color()
    for (let i = 0; i < count; i++) {
      const f = fill(i)
      P.set(f.p, i * 3)
      col.set(f.c)
      C.set([col.r, col.g, col.b], i * 3)
      K.set(f.k, i * 3)
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3))
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3))
    g.setAttribute('aK', new THREE.BufferAttribute(K, 3))
    const pts = new THREE.Points(g, mat)
    pts.frustumCulled = false
    root.add(pts)
    return pts
  }
  const starMat = pointsMat(0)
  cloud(n(420, 1000, 1500), starMat, (i) => {
    // la moitié se serre le long d'une Voie lactée qui traverse le ciel
    const milky = i % 2 === 0
    const a = r() * Math.PI * 2
    let el = Math.asin(0.13 + r() * 0.85)
    if (milky) el = THREE.MathUtils.clamp(0.75 + 0.42 * Math.sin(a * 1 + 0.6) + (r() + r() - 1) * 0.22, 0.14, 1.5)
    const big = r()
    const size = big > 0.982 ? 36 + r() * 16 : big > 0.9 ? 18 + r() * 8 : 9 + r() * 6
    return {
      p: [Math.cos(a) * Math.cos(el) * DOME.r, Math.sin(el) * DOME.r, DOME.z + Math.sin(a) * Math.cos(el) * DOME.r],
      c: ['#ffffff', '#cfe0ff', '#9dbaff', '#ffe9c0', '#7da2ff'][Math.floor(r() * 5)],
      k: [size, r() * 50, 0.5 + r()],
    }
  })
  const flyMat = pointsMat(0.9)
  cloud(n(50, 130, 220), flyMat, () => {
    const pond = r() < 0.3
    const a = r() * 6.28
    const x = pond ? o.pond.x + Math.cos(a) * (o.pond.rx + 1.2) : (r() < 0.5 ? -1 : 1) * (1.6 + r() * 14)
    const z = pond ? o.pond.z + Math.sin(a) * (o.pond.rz + 1.2) : -4 + r() * 27
    return { p: [x, 0.5 + r() * 1.7, z], c: ['#e6ff8a', '#ffe98a', '#c8ff7a'][Math.floor(r() * 3)], k: [0.11 + r() * 0.09, r() * 60, 0.6 + r() * 0.8] }
  })

  // ---------- étoile filante ----------
  const trailTex = tex(128, 16, (g) => {
    const grd = g.createLinearGradient(0, 0, 128, 0)
    grd.addColorStop(0, 'rgba(160,190,255,0)')
    grd.addColorStop(0.8, 'rgba(200,220,255,0.7)')
    grd.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = grd
    g.beginPath()
    g.moveTo(0, 8)
    g.lineTo(122, 4)
    g.arc(122, 8, 4, -1.57, 1.57)
    g.fill()
  })
  const additive = (map: THREE.Texture, color: string) =>
    keep(new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }))
  const shootMat = additive(trailTex, '#dfe9ff')
  const shoot = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 0.4)), shootMat)
  root.add(shoot)
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const center = new THREE.Vector3(0, 0, DOME.z)
  const m4 = new THREE.Matrix4()
  const ax = new THREE.Vector3()
  const ay = new THREE.Vector3()
  const az = new THREE.Vector3()
  let nextShoot = 6
  let shootAt = -1
  const aimShoot = () => {
    // plutôt du côté du bassin : c'est là qu'on regarde le plus
    const a = -Math.PI / 2 + (r() - 0.5) * 2.4
    const e0 = 0.55 + r() * 0.35
    const da = (r() < 0.5 ? -1 : 1) * (0.3 + r() * 0.2)
    const on = (v: THREE.Vector3, aa: number, el: number) => v.set(Math.cos(aa) * Math.cos(el) * 57, Math.sin(el) * 57, DOME.z + Math.sin(aa) * Math.cos(el) * 57)
    on(from, a, e0)
    on(to, a + da, e0 - 0.28)
    ax.copy(to).sub(from).normalize()
    az.copy(center).sub(from).normalize()
    ay.crossVectors(az, ax).normalize()
    az.crossVectors(ax, ay)
    m4.makeBasis(ax, ay, az)
    shoot.quaternion.setFromRotationMatrix(m4)
  }

  // ---------- lanternes de papier qui flottent sur le bassin ----------
  const P = o.pond
  const paper = keep(new THREE.MeshBasicMaterial({ color: '#ffb45a', transparent: true, opacity: 0, fog: false }))
  const wood = keep(new THREE.MeshBasicMaterial({ color: '#2a1a10', transparent: true, opacity: 0 }))
  const body = keep(new THREE.CylinderGeometry(0.1, 0.085, 0.2, 10))
  const raft = keep(new THREE.BoxGeometry(0.3, 0.03, 0.3))
  const haloMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: '#ff9436', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  const poolMat = additive(glowTex, '#ff8a30')
  const poolGeo = keep(new THREE.PlaneGeometry(1, 1))
  poolGeo.rotateX(-Math.PI / 2)
  const SPOTS: [number, number][] = [[-0.72, 0.1], [-0.5, -0.45], [-0.42, 0.5], [-0.2, -0.1], [-0.12, 0.62], [-0.05, -0.62], [0.36, 0.42], [0.42, -0.38], [0.52, 0.12], [0.3, -0.72], [-0.62, -0.05]]
  const lanterns = SPOTS.slice(0, n(7, 11, 11)).map(([u, v], i) => {
    const g = new THREE.Group()
    const lamp = new THREE.Mesh(body, paper)
    lamp.position.y = 0.16
    const base = new THREE.Mesh(raft, wood)
    base.position.y = 0.04
    const halo = new THREE.Sprite(haloMat)
    halo.position.y = 0.18
    halo.scale.setScalar(1.3)
    const pool = new THREE.Mesh(poolGeo, poolMat)
    pool.position.y = 0.045
    pool.scale.set(1.5, 1, 2.2)
    g.add(lamp, base, halo, pool)
    root.add(g)
    return { g, x: P.x + u * P.rx, z: P.z + v * P.rz, ph: i * 1.7 }
  })

  // ---------- fenêtres allumées : un halo devant chaque vitre, et une flaque de lumière sur la terrasse ----------
  const winMat = additive(glowTex, '#ff8f34')
  const winGeo = keep(new THREE.PlaneGeometry(1, 1))
  const wins = new THREE.InstancedMesh(winGeo, winMat, o.windows.length)
  const low = o.windows.filter((w) => w.y < 2)
  const floorMat = additive(glowTex, '#ff8a30')
  const floors = new THREE.InstancedMesh(poolGeo, floorMat, low.length)
  const q0 = new THREE.Quaternion()
  o.windows.forEach((w, i) => wins.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, w.y + w.h / 2, o.wallZ - 0.32), q0, new THREE.Vector3(w.w * 2.7, w.h * 2, 1))))
  low.forEach((w, i) => floors.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, 0.06, o.wallZ - 1.3), q0, new THREE.Vector3(2.6, 1, 2.6))))
  root.add(wins, floors)
  trash.push(wins, floors)

  return {
    update(t: number, night: number, px: number) {
      root.visible = night > 0.02
      if (!root.visible) return
      for (const m of [starMat, flyMat]) {
        m.uniforms.uTime.value = t
        m.uniforms.uNight.value = night
        m.uniforms.uPx.value = px
      }
      const k = THREE.MathUtils.smoothstep(night, 0.3, 1)
      const flick = 0.9 + 0.1 * Math.sin(t * 9) * Math.sin(t * 5.3)
      paper.opacity = k
      wood.opacity = k
      haloMat.opacity = k * 0.75 * flick
      poolMat.opacity = k * 0.4 * flick
      winMat.opacity = k * 0.3
      floorMat.opacity = k * 0.2
      for (const l of lanterns) {
        l.g.position.set(l.x + Math.sin(t * 0.11 + l.ph) * 0.3, Math.sin(t * 0.9 + l.ph) * 0.012, l.z + Math.cos(t * 0.09 + l.ph) * 0.2)
        l.g.rotation.y = t * 0.05 + l.ph
      }
      // une étoile filante de temps en temps
      if (t > nextShoot) {
        aimShoot()
        shootAt = t
        nextShoot = t + 9 + r() * 9
      }
      const s = (t - shootAt) / 1.1
      if (shootAt >= 0 && s < 1) {
        shoot.position.lerpVectors(from, to, s)
        shootMat.opacity = Math.sin(s * Math.PI) * k
      } else shootMat.opacity = 0
    },
    dispose() {
      scene.remove(root)
      trash.forEach((x) => x.dispose())
    },
  }
}
