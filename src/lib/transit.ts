export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b))
export type Point = [number, number]
export type Shape = [number, number, number][]
export type Ride = {
  kind: 'night' | 'metro' | 'day'
  head: string
  line: string
  shape: string
  pattern: string
  times: number[]
  extra?: boolean
}
export type Network = {
  stops: Record<string, [string, number, number, string]>
  shapes: Record<string, Shape>
  patterns: Record<string, [string, number, number, number][]>
  rides: Ride[]
}
export const start = -1800,
  end = 19800
export const lines = Array.from({ length: 9 }, (_, i) => String(i + 91))
export const platform = 'U997Z2P'
export const pad = (n: number) => String(n).padStart(2, '0')
export function clock(seconds: number, short = false) {
  const t = Math.floor(seconds + 86400) % 86400
  return pad(Math.floor(t / 3600)) + ':' + pad(Math.floor(t / 60) % 60) + (short ? '' : ':' + pad(t % 60))
}
export function active(r: Ride, t: number) {
  return r.times[1] <= t && t <= r.times[r.times.length - 2]
}

export function distance(net: Network, r: Ride, t: number) {
  const stops = net.patterns[r.pattern]
  const times = r.times
  let i = 0
  while (i < stops.length - 1 && t > times[2 * i + 1]) i++
  if (!i || t >= times[2 * i]) return stops[i][1]
  const last = stops[i - 1][1]
  return last + ((stops[i][1] - last) * (t - times[2 * i - 1])) / (times[2 * i] - times[2 * i - 1])
}

export function locate(path: Shape, metres: number): Point {
  let a = 0,
    b = path.length - 1
  while (b - a > 1) {
    const mid = (a + b) >> 1
    if (path[mid][2] <= metres) a = mid
    else b = mid
  }
  const [x, z, d] = path[a],
    [u, v, e] = path[b]
  const f = Math.max(0, Math.min(1, (metres - d) / (e - d || 1)))
  return [x + (u - x) * f, z + (v - z) * f]
}

export type Journey = {
  ride: Ride
  from: number
  to: number
  departure: number
  arrival: number
  id: string
}
export function direct(net: Network, rides: Ride[], at: number, by: number, origin = platform) {
  const trips = new Map<string, Journey>()
  for (const ride of rides) {
    if (ride.kind !== 'night') continue
    const calls = net.patterns[ride.pattern]
    for (let from = 0; from < calls.length; from++) {
      if (calls[from][0] !== origin || calls[from][2] !== 0) continue
      const departure = ride.times[2 * from + 1]
      if (departure < at || departure > by) continue
      for (let to = from + 1; to < calls.length; to++) {
        const arrival = ride.times[2 * to]
        if (arrival > by) break
        const [id, , , drop] = calls[to]
        const name = net.stops[id][0]
        if (drop || name === net.stops[origin][0] || (trips.get(name)?.arrival ?? Infinity) <= arrival)
          continue
        trips.set(name, { ride, from, to, departure, arrival, id })
      }
    }
  }
  return trips
}

export function scenario(rides: Ride[], line: string, extra: boolean) {
  const source = rides.filter((r) => r.kind === 'night' && r.line === line)
  if (!extra) return rides.filter((r) => !source.includes(r))
  return rides.concat(source.map((r) => ({ ...r, extra: true, times: r.times.map((t) => t + 900) })))
}

export function departures(net: Network, name: string, at: number, line = '') {
  const results: { ride: Ride; time: number; id: string }[] = []
  for (const ride of net.rides) {
    if (ride.kind !== 'night' || (line && line !== ride.line)) continue
    net.patterns[ride.pattern].forEach(([id, , pick], i) => {
      const time = ride.times[2 * i + 1]
      if (!pick && time >= at && net.stops[id][0] === name) results.push({ ride, time, id })
    })
  }
  return results.sort((a, b) => a.time - b.time)
}
