import type { City, CityMesh, Surface } from './city'

class Batch {
  pos: Float32Array
  tone: Uint8Array
  size = 0
  constructor(count: number) {
    this.pos = new Float32Array(count * 3)
    this.tone = new Uint8Array(count * 4)
  }
  add(x: number, y: number, z: number, r: number, g: number, b: number, a = 0) {
    const i = this.size++
    this.pos[3 * i] = x
    this.pos[3 * i + 1] = y
    this.pos[3 * i + 2] = z
    this.tone[4 * i] = r
    this.tone[4 * i + 1] = g
    this.tone[4 * i + 2] = b
    this.tone[4 * i + 3] = a
  }
}

function model(data: City) {
  let seed = 56676
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const surfaces = new Batch(
    6 +
      data.blocks.reduce((a, [, p, i]) => a + 3 * p.length + i.length, 0) +
      data.roads.reduce((a, [, p]) => a + 3 * (p.length - 2), 0) +
      [...data.water, ...data.green].reduce((a, [, i]) => a + i.length, 0),
  )
  const sparks = new Batch(400000)
  function area([p, idx]: Surface, y: number, r: number, g: number, b: number, a = 0) {
    for (const i of idx) surfaces.add(p[2 * i], y, p[2 * i + 1], r, g, b, a)
  }
  area(
    [
      [-26000, -26000, 26000, -26000, 26000, 26000, -26000, 26000],
      [0, 1, 2, 2, 3, 0],
    ],
    -2,
    10,
    19,
    37,
  )
  for (const s of data.green) area(s, -1.3, 9, 31, 43)
  for (const s of data.water) area(s, -0.7, 7, 49, 94, 255)
  for (const [kind, p] of data.roads) {
    const bridge = kind === 3,
      main = kind === 2
    const w = bridge ? 7 : main ? 6 : 3.3,
      y = bridge ? 1.6 : 0
    const r = bridge ? 76 : main ? 49 : 29,
      g = bridge ? 102 : main ? 68 : 47,
      b = bridge ? 138 : main ? 99 : 75
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i - 2],
        z = p[i - 1],
        u = p[i],
        v = p[i + 1],
        dx = u - x,
        dz = v - z
      const len = Math.hypot(dx, dz)
      if (!len) continue
      const nx = (dz * w) / len,
        nz = (-dx * w) / len
      surfaces.add(x + nx, y, z + nz, r, g, b)
      surfaces.add(x - nx, y, z - nz, r, g, b)
      surfaces.add(u + nx, y, v + nz, r, g, b)
      surfaces.add(x - nx, y, z - nz, r, g, b)
      surfaces.add(u + nx, y, v + nz, r, g, b)
      surfaces.add(u - nx, y, v - nz, r, g, b)
      for (let d = bridge ? 9 : rand() * 34; d < len; d += bridge ? 19 : main ? 29 : 46) {
        const s = rand() > 0.5 ? 1 : -1,
          lx = x + (dx * d) / len + nx * s,
          lz = z + (dz * d) / len + nz * s
        const warm = bridge || rand() < 0.58
        sparks.add(lx, 7, lz, warm ? 247 : 92, warm ? 161 : 165, warm ? 82 : 247, bridge ? 14 : 10)
        sparks.add(lx, 7, lz, warm ? 74 : 26, warm ? 43 : 53, warm ? 20 : 95, bridge ? 47 : 32)
        if (bridge)
          for (let k = 1; k < 7; k++)
            sparks.add(lx + rand() * 5, -0.4, lz + nz * s * k * 0.55, 116 - k * 14, 71 - k * 8, 40, 9)
      }
    }
  }
  for (const [height, p, idx] of data.blocks) {
    const h = height * 1.22,
      value = rand(),
      cool = rand()
    area([p, idx], h, 23 + value * 28, 39 + value * 35, 65 + value * 51 + cool * 12)
    const close = Math.hypot(p[0], p[1]) < 2200
    const lit = 0.105 + 0.47 * rand() ** 2
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length,
        x = p[i],
        z = p[i + 1],
        u = p[j],
        v = p[j + 1]
      const dx = u - x,
        dz = v - z,
        len = Math.hypot(dx, dz)
      if (!len) {
        for (let k = 0; k < 6; k++) surfaces.add(x, 0, z, 0, 0, 0)
        continue
      }
      const shade = (0.5 + (0.5 * (0.8 * dx + 0.6 * dz)) / len) * (0.6 + rand() * 0.4)
      const r = 7 + shade * 21,
        g = 13 + shade * 27,
        b = 26 + shade * 43
      surfaces.add(x, 0, z, 5, 9, 20)
      surfaces.add(x, h, z, r, g, b)
      surfaces.add(u, h, v, r, g, b)
      surfaces.add(u, h, v, r, g, b)
      surfaces.add(x, 0, z, 5, 9, 20)
      surfaces.add(u, 0, v, 5, 9, 20)
      if (!close || len < 4 || h < 5) continue
      for (let d = 2.5; d < len; d += 5.2) {
        for (let y = 4; y < h - 2; y += 4.5) {
          if (rand() > lit) continue
          const glow = 0.38 + 0.62 * rand(),
            warm = rand() > 0.19
          sparks.add(
            x + (d * dx) / len,
            y,
            z + (d * dz) / len,
            (warm ? 250 : 94) * glow,
            (warm ? 174 : 168) * glow,
            (warm ? 90 : 249) * glow,
            7,
          )
        }
      }
    }
  }
  return { surfaces, sparks }
}

self.onmessage = async ({ data: url }: MessageEvent<string>) => {
  try {
    const response = await fetch(url)
    if (!response.ok) throw Error('Missing city data')
    const result: CityMesh = model(await response.json())
    const { surfaces, sparks } = result
    self.postMessage(result, {
      transfer: [surfaces.pos.buffer, surfaces.tone.buffer, sparks.pos.buffer, sparks.tone.buffer],
    })
  } catch {
    self.postMessage(null)
  }
}
