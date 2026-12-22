import { getStoredTheme, setTheme, applyTheme } from './lib/core/theme'
import { getMediaQueryMatch, subscribeMediaQuery } from './lib/core/media-query'
import { active, clock, start, end, lines, departures, type Network, type Ride } from './lib/transit'
import type { Layer } from './lib/map'
import type { View } from './lib/city'
import { clamp } from './lib/transit'
import { Ambience } from './lib/audio'
import { delays, places, modes, moments, renderPanel, results, type Mode, type State } from './lib/story'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const reducedQuery = '(prefers-reduced-motion: reduce)'
const themeKey = 'prague-light'
const speeds = [1, 5, 15, 30, 60, 120]
const mobile = () => innerWidth <= 740
let timeout = 0
function notice(msg: string) {
  el('notice').textContent = msg
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (el('notice').textContent = ''), 2900)
}
async function data(file: string) {
  const res = await fetch(import.meta.env.BASE_URL.replace(/\/$/, '') + '/data/' + file + '.json')
  if (!res.ok) throw Error('Unavailable ' + file)
  return res.json()
}
const cityURL = new URL(import.meta.env.BASE_URL.replace(/\/$/, '') + '/data/prague.json', location.href)
  .href
const info = el<HTMLDialogElement>('info')
info.onclick = (e) => {
  if (
    e.target === info &&
    (e.offsetX < 0 || e.offsetX > info.clientWidth || e.offsetY < 0 || e.offsetY > info.clientHeight)
  )
    info.close()
}

async function startApp(net: Network, NightMap: typeof import('./lib/map').NightMap) {
  const params = new URLSearchParams(location.search)
  const mode = modes.find((m) => m === params.get('chapter')) || 'home'
  const follow = net.rides[Number(params.get('ride') ?? -1)]
  const s: State = {
    mode,
    delay: delays.find((n) => n === Number(params.get('delay'))) || 1,
    trial: lines.find((n) => n === params.get('trial')) || '95',
    extra: params.has('extra'),
    place: places.find((n) => n === params.get('place')) || places[0],
    line: mode === 'explore' ? lines.find((n) => n === params.get('line')) || '' : '',
    stop: '',
    follow: mode === 'explore' && follow?.kind === 'night' ? follow : null,
  }
  const defaultTime = () => moments[modes.indexOf(s.mode)]
  const seconds = Number(params.get('t') ?? defaultTime())
  let t = Number.isFinite(seconds) ? clamp(seconds, start, end) : defaultTime()
  let reduced = getMediaQueryMatch(reducedQuery)
  let playing = !reduced && !params.has('t'),
    speed = speeds.find((n) => n === Number(params.get('speed'))) || 15
  let light = getStoredTheme(themeKey) === 'light',
    flat = params.has('flat')
  let layer: Layer,
    folded = false
  function pose(): View {
    const small = mobile(),
      i = modes.indexOf(s.mode)
    const d = [2350, 3800, 540, 7300, 9300, 4600, 3300][i]
    const north = s.mode === 'late'
    if (north) {
      const offset =
        s.place === 'Želivského' ? [1920, 70] : s.place === 'Sparta' ? [210, -1440] : [-580, -1670]
      return {
        x: offset[0],
        z: offset[1],
        d: small ? (folded ? 11500 : 18200) : 9100,
        cx: small ? 0.47 : 0.668,
        cy: small ? (folded ? 0.46 : 0.219) : 0.465,
        tilt: flat ? 0 : 0.29,
        yaw: flat ? 0 : -0.18,
      }
    }
    return {
      x: 0,
      z: 0,
      d: d * (small ? (i === 2 ? 1.18 : i === 4 ? 2 : 1.28) : 1),
      cx: small ? 0.5 : 0.67,
      cy: small ? (i === 0 ? 0.285 : folded ? 0.46 : 0.235) : 0.495,
      tilt: flat ? 0 : [0.99, 0.76, 0.61, 0.29, 0.12, 0.87, 0.68][i],
      yaw: flat ? 0 : [-0.57, 0.26, -0.33, -0.18, 0, 0.68, -0.38][i],
    }
  }
  const map = new NightMap(net, pose())
  const stop = params.get('stop')
  if (mode === 'explore' && stop && map.stops.has(stop)) s.stop = stop
  const root = el('map'),
    panel = el('panel'),
    scrub = el<HTMLInputElement>('time')
  if (params.size || light) root.classList.add('ready')
  const audio = new Ambience()
  const labels = ['Lazarská', 'Národní divadlo', 'Karlovo náměstí', 'Václavské náměstí']
  let names: string[] = [],
    lastMinute = -1,
    previousTime = -1,
    dirty = true
  function updatePlay(value: boolean) {
    playing = value
    el('play').setAttribute('aria-label', playing ? 'Pause' : 'Play')
    document
      .getElementById('play-path')!
      .setAttribute('d', playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3.5L21 12 6 20.5Z')
    dirty = true
  }
  function updateTheme() {
    applyTheme(light ? 'light' : 'dark')
    el('theme')
      .querySelector('use')!
      .setAttribute('href', light ? '#i-moon' : '#i-sun')
    el('dimension').querySelector('span')!.textContent = flat ? '3D' : '2D'
    if (layer) {
      layer.light = light
      layer.flat = flat
    }
    map.dirty = true
  }
  function center() {
    map.goal = pose()
    if (s.mode === 'experiment') {
      const changed = layer.marks.filter((m) => m.color !== '#fff5d8').map((m) => net.stops[m.id])
      if (changed.length) {
        const xs = [0, ...changed.map((p) => p[1])],
          zs = [0, ...changed.map((p) => p[2])]
        const x = (Math.min(...xs) + Math.max(...xs)) / 2,
          z = (Math.min(...zs) + Math.max(...zs)) / 2
        const d = Math.max(
          6300,
          (((Math.max(...xs) - Math.min(...xs)) * innerHeight) / innerWidth) * (mobile() ? 2.1 : 3.1),
          (Math.max(...zs) - Math.min(...zs)) * (mobile() ? 6 : 2.9),
        )
        Object.assign(map.goal, { x, z, d: Math.min(d, 23500), cx: mobile() ? 0.47 : 0.66 })
      }
    }
    if (s.mode === 'explore') {
      if (s.stop) {
        const [x, z] = map.stops.get(s.stop)!
        Object.assign(map.goal, { x, z, d: 1350 })
      } else if (s.follow) Object.assign(map.goal, { d: 540, tilt: flat ? 0 : 0.91 })
      else if (s.line) Object.assign(map.goal, { tilt: flat ? 0 : 0.32, d: mobile() ? 14100 : 11200 })
    }
  }
  function list() {
    if (s.mode !== 'explore') return
    const search = el<HTMLInputElement>('search')
    const query = search.value.trim()
    el('selection').hidden = !!query
    el('hint').hidden = !!query
    el('results').innerHTML = results(net, s, t, names, query)
  }
  function fold(value: boolean) {
    folded = value
    document.body.classList.toggle('folded', value)
    el('unfold').hidden = !value
    el('unfold').textContent = s.mode === 'home' ? 'Show story ↑' : 'Show details ↑'
    map.goal.cy = value ? 0.46 : pose().cy
    map.goal.cx = value ? 0.5 : pose().cx
    el('expand').setAttribute('aria-pressed', String(value))
    if (value) root.classList.add('ready')
    if (s.mode === 'late') map.goal.d = pose().d
  }
  function display(reset = true) {
    if (reset) fold(false)
    layer = {
      mode: s.mode,
      rides: net.rides,
      marks: [],
      line: s.line,
      stop: s.stop,
      follow: s.follow,
      passengers: [],
      light,
      flat,
      reduced,
    }
    document.body.dataset.mode = s.mode
    el('home').hidden = s.mode !== 'home'
    panel.hidden = s.mode === 'home'
    for (const id of ['story', 'explore']) {
      if ((id === 'explore') === (s.mode === 'explore')) el(id).setAttribute('aria-current', 'page')
      else el(id).removeAttribute('aria-current')
    }
    const focus =
      document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
        ? document.activeElement
        : null
    panel.innerHTML = renderPanel(net, s, layer)
    if (reset) {
      center()
      panel.scrollTop = 0
      if (!reduced && !panel.hidden)
        panel.animate(
          [
            { opacity: 0.3, transform: 'translateY(12px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 380, easing: 'ease-out' },
        )
    }
    if (focus && !panel.hidden) {
      const key = Object.keys(focus.dataset)[0]
      const next =
        !reset &&
        (focus.id
          ? el(focus.id)
          : key
            ? panel.querySelector<HTMLElement>(
                '[data-' +
                  key +
                  ']' +
                  (key === 'delay' || key === 'trial' || key === 'extra' ? '.selected' : ''),
              )
            : null)
      if (next) next.focus({ preventScroll: true })
      else {
        panel.tabIndex = -1
        panel.focus({ preventScroll: true })
      }
    }
    if (s.mode === 'explore') {
      const subset = new Set<string>()
      for (const r of net.rides) {
        if (r.kind === 'night' && (!s.line || s.line === r.line))
          for (const [id] of net.patterns[r.pattern]) subset.add(net.stops[id][0])
      }
      names = [
        ...new Set([
          ...labels.filter((n) => subset.has(n)),
          ...[...subset].sort((a, b) => a.localeCompare(b, 'cs')),
        ]),
      ]
      el('search').oninput = list
      list()
    }
    if (s.mode === 'late')
      el<HTMLSelectElement>('place').onchange = (e) => {
        s.place = (e.target as HTMLSelectElement).value
        t = 870
        updatePlay(false)
        display(true)
      }
    lastMinute = -1
    dirty = true
  }
  function go(next: Mode) {
    root.classList.add('ready')
    const was = s.mode
    s.mode = next
    s.line = ''
    s.stop = ''
    s.follow = null
    if (next === 'home' && location.search) history.replaceState(null, '', location.pathname)
    if (next !== 'explore') {
      t = defaultTime()
      speed = next === 'dawn' || next === 'sleep' ? 30 : next === 'hub' ? 15 : next === 'late' ? 60 : 15
      updatePlay(!reduced && next !== 'late' && next !== 'experiment')
    } else if (was === 'dawn') t = 15840
    display()
  }
  function selectStop(name: string) {
    s.mode = 'explore'
    s.follow = null
    s.stop = name
    updatePlay(false)
    display()
  }
  function track(r: Ride) {
    if (r.extra) return
    s.mode = 'explore'
    s.line = r.line
    s.follow = r
    if (s.stop) {
      const call = departures(net, s.stop, t, s.line).find((c) => c.ride === r)
      if (call) t = clamp(call.time, start, end)
    }
    s.stop = ''
    if (!active(r, t)) t = clamp(r.times[1], start, end)
    speed = 5
    updatePlay(!reduced)
    display()
  }
  function detach() {
    if (!s.follow) return
    s.follow = null
    display(false)
  }
  function share() {
    const url = new URL(location.href)
    const q = new URLSearchParams({ chapter: s.mode, t: String(Math.floor(t)), speed: String(speed) })
    if (flat) q.set('flat', '1')
    if (s.mode === 'late') {
      q.set('delay', String(s.delay))
      q.set('place', s.place)
    }
    if (s.mode === 'experiment') {
      q.set('trial', s.trial)
      if (s.extra) q.set('extra', '1')
    }
    if (s.line) q.set('line', s.line)
    if (s.stop) q.set('stop', s.stop)
    if (s.follow) q.set('ride', String(net.rides.indexOf(s.follow)))
    const { x, z, d, yaw, tilt } = map.goal
    q.set('view', [Math.round(x), Math.round(z), Math.round(d), yaw.toFixed(3), tilt.toFixed(3)].join(','))
    url.search = q.toString()
    history.replaceState(null, '', url)
    if (navigator.clipboard)
      void navigator.clipboard
        .writeText(url.href)
        .then(() => notice('Link copied to this moment'))
        .catch(() => notice('Link ready in address bar'))
    else notice('Link ready in address bar')
  }
  document.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-go],button')
    if (!button) return
    const a = button.dataset
    if (a.go) {
      e.preventDefault()
      go(a.go as Mode)
      return
    }
    if (a.replay != null) {
      go(s.mode)
      updatePlay(true)
    }
    if (a.delay) {
      s.delay = Number(a.delay)
      t = 870
      updatePlay(false)
      display(false)
    }
    if (a.extra || a.trial) {
      if (a.extra) {
        s.extra = a.extra === 'yes'
        s.trial = s.extra ? '91' : '95'
      }
      if (a.trial) s.trial = a.trial
      t = 1770
      updatePlay(false)
      display(false)
      center()
    }
    if (a.line !== undefined || a.clear !== undefined) {
      s.line = a.line ?? ''
      s.stop = ''
      s.follow = null
      display()
    }
    if (a.stop) selectStop(a.stop)
    if (a.ride) track(net.rides[Number(a.ride)])
    switch (button.id) {
      case 'expand':
        fold(!folded)
        break
      case 'fold':
        fold(true)
        break
      case 'unfold':
        fold(false)
        break
      case 'story':
        go('sleep')
        break
      case 'play':
        if (t >= end) t = start
        updatePlay(!playing)
        break
      case 'speed':
        speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length]
        dirty = true
        break
      case 'theme':
        light = !light
        setTheme(light ? 'light' : 'dark', themeKey)
        updateTheme()
        break
      case 'audio': {
        try {
          const on = audio.toggle()
          button.setAttribute('aria-pressed', String(on))
          el('sound').textContent = on ? 'Sound on' : 'Sound off'
        } catch {
          notice('Audio unavailable on this device')
        }
        break
      }
      case 'share':
        share()
        break
      case 'dimension':
        flat = !flat
        map.goal.tilt = pose().tilt
        map.goal.yaw = pose().yaw
        updateTheme()
        break
      case 'reset':
        center()
        if (folded) fold(true)
        break
      case 'in':
        map.zoom(0.67)
        break
      case 'out':
        map.zoom(1.5)
        break
    }
  })
  scrub.oninput = () => {
    root.classList.add('ready')
    updatePlay(false)
    t = Number(scrub.value)
    if (s.follow && !active(s.follow, t)) detach()
    lastMinute = -1
  }
  root.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      map.zoom(Math.exp(clamp(e.deltaY, -150, 150) * 0.0028))
    },
    { passive: false },
  )
  const pointers = new Map<number, PointerEvent>()
  let moved = 0
  root.onpointerdown = (e) => {
    root.classList.add('ready')
    root.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
    moved = pointers.size === 1 ? 0 : 100
  }
  root.onpointermove = (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) {
      root.style.cursor = map.hits.some((h) => Math.hypot(e.clientX - h.x, e.clientY - h.y) < 18)
        ? 'pointer'
        : 'grab'
      return
    }
    const dx = e.clientX - p.clientX,
      dy = e.clientY - p.clientY
    moved += Math.hypot(dx, dy)
    const other = [...pointers.values()].find((o) => o !== p)
    if (other) {
      const dist = (q: PointerEvent) => Math.hypot(q.clientX - other.clientX, q.clientY - other.clientY)
      map.zoom((dist(p) + 1) / (dist(e) + 1))
    } else if (e.shiftKey || e.buttons === 2) {
      map.goal.yaw += dx * 0.007
      if (!flat) map.goal.tilt = clamp(map.goal.tilt + dy * 0.004, 0.02, 1.08)
    } else if (moved > 3) {
      detach()
      map.pan(p.clientX, p.clientY, e.clientX, e.clientY)
    }
    pointers.set(e.pointerId, e)
  }
  root.oncontextmenu = (e) => e.preventDefault()
  root.onpointercancel = (e) => pointers.delete(e.pointerId)
  root.onpointerup = (e) => {
    pointers.delete(e.pointerId)
    if (moved > 5 || s.mode === 'experiment' || s.mode === 'late') return
    const hit = map.hits.find((h) => Math.hypot(h.x - e.clientX, h.y - e.clientY) < (mobile() ? 19 : 14))
    if (hit?.ride) track(hit.ride)
    else if (hit?.name) selectStop(hit.name)
  }
  window.addEventListener('keydown', (e) => {
    if (
      info.open ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      (e.target as HTMLElement).matches('input,select,textarea')
    )
      return
    if (e.code === 'Space' && !(e.target as HTMLElement).matches('button,a')) {
      e.preventDefault()
      el('play').click()
    }
    if (e.key === 'Escape') {
      if (folded) fold(false)
      else go('home')
    }
    if (e.key === 'f' && !e.repeat) fold(!folded)
    if (e.key === '+' || e.key === '=') map.zoom(0.77)
    if (e.key === '-') map.zoom(1.3)
    if (e.key === 'q' || e.key === 'e') map.goal.yaw += (e.key === 'q' ? -1 : 1) * 0.18
    if (e.key.startsWith('Arrow') && !panel.contains(e.target as Node)) {
      e.preventDefault()
      detach()
      const x = innerWidth * 0.5,
        y = innerHeight * 0.45
      map.pan(
        x,
        y,
        x + (e.key === 'ArrowRight' ? -65 : e.key === 'ArrowLeft' ? 65 : 0),
        y + (e.key === 'ArrowUp' ? 65 : e.key === 'ArrowDown' ? -65 : 0),
      )
    }
  })
  window.addEventListener('resize', () => {
    map.resize()
    fold(folded)
  })
  subscribeMediaQuery(reducedQuery, () => {
    reduced = layer.reduced = getMediaQueryMatch(reducedQuery)
    if (reduced) updatePlay(false)
  })
  function readout() {
    const time = clock(t)
    el('clock').textContent = time
    el('clock').setAttribute('datetime', time)
    el('speed').textContent = speed + '×'
    el('speed').setAttribute('aria-label', speed + '× playback speed')
    scrub.value = String(Math.floor(t))
    scrub.setAttribute('aria-valuetext', time)
    scrub.parentElement!.style.setProperty('--progress', ((t - start) / (end - start)) * 100 + '%')
    const fleet = map.vehicles
    const night = fleet.filter((r) => r.kind === 'night').length,
      metro = fleet.filter((r) => r.kind === 'metro').length,
      day = fleet.length - night - metro
    el('night-count').textContent = night + ' night trams'
    el('other').textContent = day || metro ? day + ' day · ' + metro + ' metro' : ''
    if (el('fleet'))
      el('fleet').innerHTML = [
        ['Night trams', night],
        ['Day trams', day],
        ['Metro trains', metro],
      ]
        .map(([n, k]) => '<div class="row">' + n + ' <strong>' + k + '</strong></div>')
        .join('')
    if (el('rider-status') && (playing || t !== 870)) {
      el('rider-status').textContent = layer.passengers
        .map(
          (p, i) =>
            (i ? 'B' : 'A') +
            (t >= p.arrival
              ? ' arrived'
              : t >= p.departure
                ? ' on line ' + p.ride.line
                : ' waits until ' + clock(p.departure, true)),
        )
        .join('  ·  ')
    }
    if (el('pulse')) {
      const calls = departures(net, 'Lazarská', t)
      const next = calls[0]?.time
      const group = calls.filter((c) => c.time === next)
      el('pulse').innerHTML = group.length
        ? '<div class="row">Next departure <strong>' +
          clock(next, true) +
          '</strong></div><div>' +
          group.map((c) => c.ride.line + '·' + net.stops[c.id][3]).join(' &nbsp; ') +
          '</div>'
        : 'Night service has ended.'
    }
    if (lastMinute !== Math.ceil(t / 60)) {
      list()
      lastMinute = Math.ceil(t / 60)
    }
  }
  updateTheme()
  display()
  updatePlay(playing)
  const shared = params.get('view')?.split(',').map(Number)
  if (shared?.length === 5 && shared.every(Number.isFinite)) {
    const [x, z, d, yaw, tilt] = shared
    Object.assign(map.goal, {
      x: clamp(x, -12000, 12000),
      z: clamp(z, -11000, 11000),
      d: clamp(d, 340, 23500),
      yaw: yaw % (Math.PI * 2),
      tilt: flat ? 0 : clamp(tilt, 0, 1.08),
    })
  }
  map.view = { ...map.goal }
  if (!reduced && !params.size) {
    map.view.d *= 1.19
    map.view.yaw -= 0.1
  }
  let prev = performance.now(),
    lastPaint = 0
  function frame(ms: number) {
    const dt = clamp((ms - prev) * 0.001, 0.001, 0.12)
    prev = ms
    if (playing && !info.open) {
      t = Math.min(t + speed * dt, end)
      if (
        s.mode === 'late' &&
        previousTime < layer.passengers[1].arrival &&
        t >= layer.passengers[1].arrival
      ) {
        t = layer.passengers[1].arrival
        updatePlay(false)
      }
      if (t >= end) updatePlay(false)
      if (s.follow && !active(s.follow, t)) {
        updatePlay(false)
        notice('End of this trip')
        detach()
      }
    }
    if (
      dirty ||
      map.dirty ||
      playing ||
      (!reduced && !info.open && ms - lastPaint >= 40) ||
      Object.keys(map.goal).some((k) => map.view[k as keyof View] !== map.goal[k as keyof View])
    ) {
      lastPaint = ms
      map.draw(t, ms * 0.001, dt, layer)
      if (dirty || Math.floor(t) !== previousTime) {
        readout()
        previousTime = Math.floor(t)
        dirty = false
      }
    }
    requestAnimationFrame(frame)
  }
  document.body.dispatchEvent(new Event('timetable-ready'))
  requestAnimationFrame(frame)
  try {
    await map.load(cityURL, () => {
      flat = true
      el('dimension').hidden = true
      updateTheme()
    })
  } catch {
    notice('City unavailable. Showing routes only.')
  }
  root.classList.add('ready')
}
Promise.all([data('night'), import('./lib/map')])
  .then(([net, { NightMap }]) => startApp(net, NightMap))
  .catch(() => {
    document.body.dispatchEvent(new Event('timetable-ready'))
    el('night-count').textContent = 'Timetable unavailable'
    el('notice').innerHTML = '<button onclick="location.reload()">Reload timetable</button>'
  })
