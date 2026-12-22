import type { Lens } from './city'
import { locate, type Point, type Shape } from './transit'

// Cartographic scale exaggerates a tram's width so its windows survive zooming.
// Each section samples its own tangent along the track, including on tight turns.
export function tram(ctx: CanvasRenderingContext2D, lens: Lens, shape: Shape, d: number, extra: boolean) {
  const red = extra ? '#137964' : '#e34719'
  const roof = extra ? '#91f7d8' : '#fff3d3'
  for (let i = 2; i >= 0; i--) {
    const center = d + 10 - i * 10
    const [a, b] = locate(shape, center - 5),
      [c, e] = locate(shape, center + 5)
    const len = Math.hypot(c - a, e - b)
    if (len < 0.1) continue
    const fx = (c - a) / len,
      fz = (e - b) / len
    const at = (f: number, s: number, y: number) =>
      lens.screen((a + c) / 2 + fx * f - fz * s, (b + e) / 2 + fz * f + fx * s, y)
    function quad(color: string, ...p: Point[]) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (const v of p) ctx.lineTo(...v)
      ctx.closePath()
      ctx.fill()
    }
    const l = Math.min(4.85, len * 0.49),
      w = 2.1
    quad('#131621', at(-l, w, 1), at(l, w, 1), at(l, -w, 1), at(-l, -w, 1))
    for (const s of [-w, w]) {
      quad(red, at(-l, s, 1), at(l, s, 1), at(l, s, 6), at(-l, s, 6))
      for (let j = -4; j < 4; j += 2) {
        quad('#ffdf97', at(j, s, 3), at(j + 1.6, s, 3), at(j + 1.6, s, 5), at(j, s, 5))
      }
    }
    for (const end of [-l, l]) quad('#251f25', at(end, w, 1), at(end, -w, 1), at(end, -w, 6), at(end, w, 6))
    quad(roof, at(-l, w, 6), at(l, w, 6), at(l, -w, 6), at(-l, -w, 6))
    quad(red, at(-l, w, 6), at(-l + 1.3, w, 6), at(-l + 1.3, -w, 6), at(-l, -w, 6))
    quad('#736862', at(-1, 1, 6), at(2, 1, 6), at(2, -1, 6), at(-1, -1, 6))
    if (i === 0 || i === 2)
      for (const s of [-1.4, 1.4]) {
        const [x, y] = at(i === 0 ? l : -l, s, 3)
        ctx.fillStyle = i === 0 ? '#ffffdd' : '#ff2525'
        ctx.beginPath()
        ctx.arc(x, y, 1.7, 0, Math.PI * 2)
        ctx.fill()
      }
  }
}
