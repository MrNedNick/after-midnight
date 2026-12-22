import { tram } from './tram'
import { Lens, atlas, buildCity, prepareCity, type View } from './city'
import {
  clamp,
  locate,
  distance,
  active,
  type Ride,
  type Network,
  type Point,
  type Journey,
} from './transit'

type Hit = { x: number; y: number; ride?: Ride; name?: string }
type Mark = { id: string; color: string }
export type Layer = {
  line: string
  stop: string
  follow: Ride | null
  rides: Ride[]
  marks: Mark[]
  mode: string
  passengers: Journey[]
  light: boolean
  flat: boolean
  reduced: boolean
}
const labels = [
  'Lazarská',
  'Národní divadlo',
  'Karlovo náměstí',
  'Václavské náměstí',
  'Staroměstská',
  'Újezd',
  'I. P. Pavlova',
  'Anděl',
  'Náměstí Republiky',
  'Malostranská',
  'Muzeum',
  'Hlavní nádraží',
  'Albertov',
  'Náměstí Míru',
  'Hradčanská',
  'Dejvická',
  'Vodičkova',
  'Národní třída',
  'Štěpánská',
  'Jindřišská',
]
const hub = 'Lazarská'
const orange = '#ff7839',
  amber = '#ffac58',
  mint = '#68e5d6'
const tau = 2 * Math.PI

export class NightMap {
  lens = new Lens()
  hits: Hit[] = []
  view: View
  goal: View
  vehicles: Ride[] = []
  fallback: HTMLCanvasElement | null = null
  renderCity: ReturnType<typeof buildCity> | null = null
  ratio = 1
  slowFrames = 0
  cityReady = false
  moving = false
  dirty = true
  rail: CanvasRenderingContext2D
  ink: CanvasRenderingContext2D
  net: Network
  stops = new Map<string, Point>()
  routes = new Map<string, string>()
  lastLayer?: Layer
  lastLight = -1
  constructor(net: Network, view: View) {
    this.net = net
    this.goal = view
    this.view = { ...view }
    this.rail = document.querySelector<HTMLCanvasElement>('#rail')!.getContext('2d')!
    this.ink = document.querySelector<HTMLCanvasElement>('#ink')!.getContext('2d')!
    for (const ride of net.rides) {
      if (ride.kind !== 'night') continue
      this.routes.set(ride.shape, ride.line)
      for (const [id] of net.patterns[ride.pattern]) {
        const [name, x, z] = net.stops[id]
        if (!this.stops.has(name)) this.stops.set(name, [x, z])
      }
    }
    this.stops.set(hub, [6, 2])
    this.resize()
  }
  async load(url: string, onFallback: () => void) {
    const el = document.querySelector<HTMLCanvasElement>('#city')!
    const fallback = async () => {
      this.renderCity = null
      this.fallback = atlas(await (await fetch(url)).json())
      this.view.tilt = this.goal.tilt = 0
      el.hidden = true
      this.dirty = true
      onFallback()
    }
    if (!el.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' }))
      return fallback()
    el.addEventListener('webglcontextlost', fallback, { once: true })
    try {
      this.renderCity = buildCity(el, await prepareCity(url), this.lens)
    } catch {
      await fallback()
    }
    this.dirty = true
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.ink.canvas
    this.ratio = Math.min(devicePixelRatio, w < 800 ? 2 : 1.75, Math.sqrt(4000000 / (w * h)))
    this.lens.w = w
    this.lens.h = h
    for (const ctx of [this.rail, this.ink]) {
      ctx.canvas.width = Math.round(w * this.ratio)
      ctx.canvas.height = Math.round(h * this.ratio)
      ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    }
    this.dirty = true
  }
  zoom(scale: number) {
    this.goal.d = clamp(this.goal.d * scale, 340, 23500)
  }
  pan(x: number, y: number, u: number, v: number) {
    const [a, b] = this.lens.ground(x, y),
      [c, d] = this.lens.ground(u, v)
    this.goal.x = clamp(this.goal.x + a - c, -12000, 12000)
    this.goal.z = clamp(this.goal.z + b - d, -11000, 11000)
  }
  draw(t: number, now: number, dt: number, layer: Layer) {
    const { view, goal, lens } = this
    const { w, h } = lens
    this.vehicles = layer.rides.filter((r) => active(r, t))
    if (layer.follow && active(layer.follow, t)) {
      const r = layer.follow
      const [x, z] = locate(this.net.shapes[r.shape], distance(this.net, r, t))
      if (this.slowFrames < 3 || Math.hypot(goal.x - x, goal.z - z) > goal.d * 0.14) {
        goal.x = x
        goal.z = z
      }
    }
    if (dt > 0.085 && this.moving) this.slowFrames++
    const slow = this.slowFrames >= 3
    let moving = false
    let changed = this.dirty || this.lastLayer !== layer
    this.lastLayer = layer
    for (const key of Object.keys(goal) as (keyof View)[]) {
      const diff = goal[key] - view[key]
      if (!diff) continue
      const factor =
        slow ||
        layer.reduced ||
        Math.abs(diff) < (key === 'd' || key === 'x' || key === 'z' ? 0.08 : 0.0001)
          ? 1
          : 1 - Math.exp(-dt * 6.2)
      view[key] += diff * factor
      moving = true
      changed = true
    }
    this.moving = moving
    lens.frame(view)
    const light = layer.light ? 1 : clamp((t - 14400) / 5400, 0, 1) * 0.52
    if (
      this.renderCity &&
      (moving || this.dirty || !this.cityReady || Math.abs(light - this.lastLight) > 0.025)
    ) {
      this.renderCity(now, light, this.ratio)
      this.cityReady = true
      this.lastLight = light
    }
    if (changed) {
      const ctx = this.rail
      ctx.clearRect(0, 0, w, h)
      if (this.fallback) {
        const scale = (h * 1.374) / view.d
        ctx.save()
        ctx.translate(w * view.cx, h * view.cy)
        ctx.scale(scale, scale)
        ctx.rotate(view.yaw)
        ctx.translate(-view.x, -view.z)
        if (layer.light) ctx.filter = 'invert(1) hue-rotate(180deg)'
        ctx.drawImage(this.fallback, -6400, -6400, 12800, 12800)
        ctx.restore()
      }
      this.tracks(layer)
      this.dirty = false
    }
    this.ink.clearRect(0, 0, w, h)
    this.hits = []
    this.markers(t, layer.reduced ? 0 : now, layer)
  }
  tracks(layer: Layer) {
    const ctx = this.rail,
      { w, h } = this.lens
    const main = new Path2D(),
      muted = new Path2D()
    const visible = new Set(layer.rides.filter((r) => r.kind === 'night').map((r) => r.line))
    for (const [id, line] of this.routes) {
      const path = (!layer.line || line === layer.line) && visible.has(line) ? main : muted
      let join = false,
        lastX = -999,
        lastY = -999
      for (const [x, z] of this.net.shapes[id]) {
        if (
          Math.abs(x - this.view.x) > this.view.d * 3.6 ||
          Math.abs(z - this.view.z) > this.view.d * 3.6
        ) {
          join = false
          continue
        }
        const [u, v] = this.lens.screen(x, z)
        if (u < -60 || u > w + 60 || v < -60 || v > h + 60) {
          join = false
          continue
        }
        if (!join) {
          path.moveTo(u, v)
          join = true
        } else if (Math.abs(lastX - u) + Math.abs(lastY - v) > 1) path.lineTo(u, v)
        else continue
        lastX = u
        lastY = v
      }
    }
    const size = clamp(2100 / this.view.d, 0.55, 1.65) * (w < 700 ? 0.78 : 1)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#aacfff80'
    ctx.lineWidth = 1.3
    ctx.stroke(muted)
    for (const [width, color] of [
      [37, '#ff440418'],
      [17, '#ff4e0930'],
      [8, '#ff531054'],
      [4, '#ff6917'],
      [1.65, '#ffe7a4'],
    ] as const) {
      ctx.lineWidth = width * size
      ctx.strokeStyle = layer.light && width === 1.65 ? '#b33100' : color
      ctx.stroke(main)
    }
    if (layer.passengers.length) {
      const r = layer.passengers[0],
        shape = this.net.shapes[r.ride.shape],
        calls = this.net.patterns[r.ride.pattern]
      ctx.strokeStyle = layer.light ? '#006c81' : mint
      ctx.lineWidth = 3.5
      ctx.beginPath()
      for (const [x, z, d] of shape)
        if (d >= calls[r.from][1] && d <= calls[r.to][1]) ctx.lineTo(...this.lens.screen(x, z))
      ctx.stroke()
    }
  }
  markers(t: number, now: number, layer: Layer) {
    const { w, h } = this.lens,
      ctx = this.ink,
      net = this.net
    const mobile = w <= 740
    const seen: [number, number, number][] = []
    const inView = (x: number, y: number) => x > -15 && x < w + 15 && y > 5 && y < h - 15
    const clear = (x: number, y: number, width: number, margin = 35) =>
      (!mobile || y < h * (this.view.cy + 0.115)) &&
      x > width / 2 + 8 &&
      x < w - width / 2 - 8 &&
      y > (mobile ? 75 : h * 0.175) &&
      y < h * 0.76 &&
      !(x > w - 125 && y > h * 0.25 && y < h * 0.7) &&
      (mobile || x > w * 0.335 || layer.mode === 'explore') &&
      !seen.some(([u, v, r]) => Math.abs(u - x) < r + width / 2 + 12 && Math.abs(v - y) < margin)
    const dot = (x: number, y: number, r: number, c: string, stroke = '', line = 1) => {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, tau)
      if (c) {
        ctx.fillStyle = c
        ctx.fill()
      }
      if (stroke) {
        ctx.lineWidth = line
        ctx.strokeStyle = stroke
        ctx.stroke()
      }
    }
    const glow = (x: number, y: number, r: number, c: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, c)
      g.addColorStop(1, c + '00')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    const tag = (
      x: number,
      y: number,
      text: string,
      bg: string,
      fg: string,
      width: number,
      height = 23,
    ) => {
      ctx.beginPath()
      ctx.roundRect(x - width / 2, y - height / 2, width, height, 6)
      ctx.fillStyle = bg
      ctx.fill()
      ctx.fillStyle = fg
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, x, y + 0.5)
      seen.push([x, y, width / 2])
    }
    if (!layer.line)
      for (const [name, [a, b]] of this.stops) {
        const [x, y] = this.lens.screen(a, b)
        if (!inView(x, y)) continue
        this.hits.push({ x, y, name })
        if (this.view.d < 6800) dot(x, y, this.view.d < 2600 ? 2.9 : 1.7, '#18273c', '#ffd399', 1.25)
      }
    if (layer.line) {
      const ids = new Set<string>()
      for (const r of layer.rides)
        if (r.line === layer.line) for (const [id] of net.patterns[r.pattern]) ids.add(id)
      for (const id of ids) {
        const [name, a, b] = net.stops[id]
        const [x, y] = this.lens.screen(a, b)
        if (!inView(x, y)) continue
        this.hits.push({ x, y, name })
        dot(x, y, 2.4, '#18273c', '#fff0bc', 1.5)
      }
    }
    for (const mark of layer.marks) {
      const [, a, b] = net.stops[mark.id]
      dot(...this.lens.screen(a, b), 5.5, mark.color, '#102137', 1.75)
    }
    const badges: { r: Ride; x: number; y: number; color: string }[] = []
    for (const r of this.vehicles) {
      if (layer.line && r.line !== layer.line) continue
      const shape = net.shapes[r.shape],
        d = distance(net, r, t)
      const [x, y] = this.lens.screen(...locate(shape, d))
      if (!inView(x, y)) continue
      const night = r.kind === 'night'
      const color = r.extra ? mint : night ? orange : r.kind === 'metro' ? '#be9eff' : '#94d4ff'
      if (!night) {
        const [u, v] = this.lens.screen(...locate(shape, d - 32))
        ctx.beginPath()
        ctx.moveTo(u, v)
        ctx.lineTo(x, y)
        ctx.strokeStyle = color + '99'
        ctx.lineWidth = 2
        ctx.stroke()
        dot(x, y, 3.3, color, '#233c60')
        continue
      }
      const selected = r === layer.follow
      const [u, v] = this.lens.screen(...locate(shape, d - 65))
      const trail = ctx.createLinearGradient(x, y, u, v)
      trail.addColorStop(0, '#ffffed')
      trail.addColorStop(0.35, r.extra ? mint : '#fff4a8')
      trail.addColorStop(1, color + '00')
      ctx.strokeStyle = trail
      ctx.lineWidth = 4.5
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let i = 0; i < 8; i++) ctx.lineTo(...this.lens.screen(...locate(shape, d - i * 9)))
      ctx.stroke()
      const detailed = this.view.d < 1000
      glow(x, y, detailed ? 27 : 20, color)
      if (detailed) tram(ctx, this.lens, shape, d, !!r.extra)
      else dot(x, y, selected ? 7 : 4.7, '#fffde5', color, 1.6)
      if (selected && !detailed) dot(x, y, 13, '', color, 2)
      this.hits.unshift({ x, y, ride: r })
      if (selected) badges.unshift({ r, x, y, color })
      else badges.push({ r, x, y, color })
    }
    const focus = layer.stop || hub
    const [hx, hy] = this.lens.screen(...(this.stops.get(focus) ?? [0, 0]))
    const font = '"Manrope Variable", sans-serif'
    ctx.font = '800 14px ' + font
    const width = ctx.measureText(focus).width + 26
    if (inView(hx, hy) && !['hub', 'late', 'experiment'].includes(layer.mode) && !layer.follow) {
      const wave = (now * 0.46) % 1
      glow(hx, hy, 37, orange)
      dot(hx, hy, 12 + wave * 31, '', 'rgba(255,151,72,' + (1 - wave) * 0.8 + ')', 1.5)
      dot(hx, hy, 12, '#fc681e88', '#ff934b', 1.8)
      dot(hx, hy, 6, '#fff8df', '#ff751f', 1.6)
      ctx.strokeStyle = '#ffffffd0'
      ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.moveTo(hx, hy - 12)
      ctx.lineTo(hx, hy - 38)
      ctx.stroke()
      tag(hx, hy - 45, focus, '#fff9ef', '#111722', width, 30)
      this.hits.push({ x: hx, y: hy - 45, name: focus })
    }
    if (layer.mode === 'experiment') {
      dot(hx, hy, 8, orange, 'white', 2)
    }
    if (layer.mode === 'hub') {
      ctx.font = '800 13px ' + font
      for (const [name, a, b, letter] of Object.values(net.stops)) {
        if (name !== hub) continue
        const [x, y] = this.lens.screen(a, b)
        const dy = letter === 'A' || letter === 'B' ? 28 : -28
        ctx.strokeStyle = 'white'
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + dy)
        ctx.stroke()
        tag(x, y + dy, letter, '#fffbef', '#101928', 24, 24)
      }
    }
    ctx.font = '800 12px ' + font
    const shown = new Set<string>()
    for (const { r, x, y, color } of badges) {
      if (
        (mobile && (layer.mode === 'late' || layer.mode === 'experiment')) ||
        shown.size >= (mobile ? 3 : 7) ||
        (shown.has(r.line) && !layer.line) ||
        layer.mode === 'hub'
      )
        continue
      if (!clear(x, y - 24, 29, 44) || (!mobile && layer.mode === 'home' && x < w * 0.45)) continue
      tag(x, y - 24, r.line, color, '#120f0a', 29, 20)
      this.hits.unshift({ x, y: y - 24, ride: r })
      shown.add(r.line)
    }
    ctx.font = '700 ' + (mobile ? 11 : 12) + 'px ' + font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const name of this.view.d < 1150 ? [...labels, ...this.stops.keys()] : labels) {
      if (
        name === focus ||
        !this.stops.has(name) ||
        (layer.line && !this.hits.some((hit) => hit.name === name))
      )
        continue
      const [x, y] = this.lens.screen(...this.stops.get(name)!)
      if (!inView(x, y)) continue
      const width = ctx.measureText(name).width
      if (!clear(x, y + 17, width, 54) || (!mobile && layer.mode === 'home' && x < w * 0.44)) continue
      ctx.lineWidth = 3
      ctx.strokeStyle = layer.light ? '#f4fcff' : '#09101de0'
      ctx.strokeText(name, x, y + 17)
      ctx.fillStyle = layer.light ? '#162438' : '#e0e9fa'
      ctx.fillText(name, x, y + 17)
      seen.push([x, y + 17, width / 2])
      this.hits.push({ x, y: y + 17, name })
    }
    ctx.font = '800 12px ' + font
    for (const [i, p] of layer.passengers.entries()) {
      const r = p.ride,
        time = clamp(t, p.departure, p.arrival)
      const [x, y] = this.lens.screen(...locate(net.shapes[r.shape], distance(net, r, time)))
      tag(x + (i ? 17 : -17), y, i ? 'B' : 'A', i ? amber : mint, '#101722', 23)
    }
  }
}
