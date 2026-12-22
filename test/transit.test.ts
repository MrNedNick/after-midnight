import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  clock,
  direct,
  departures,
  active,
  locate,
  distance,
  scenario,
  type Network,
} from '../src/lib/transit'
const net: Network = JSON.parse(readFileSync('public/data/night.json', 'utf8'))
const { rides } = net

test('service dates meet without resetting the timeline', () => {
  expect([clock(-1), clock(0), clock(3601)]).toEqual(['23:59:59', '00:00:00', '01:00:01'])
  expect(rides.filter((r) => r.kind === 'night' && r.times.at(-2)! > 0 && r.times[1] < 16200)).toHaveLength(
    186,
  )
})

test('all trips have monotone, resolvable timing and shape data', () => {
  for (const ride of rides) {
    const stops = net.patterns[ride.pattern]
    expect(ride.times.length).toBe(2 * stops.length)
    expect(ride.times.every((t, i, v) => !i || t >= v[i - 1])).toBe(true)
    expect(stops.every(([id]) => net.stops[id])).toBe(true)
    expect(net.shapes[ride.shape].every((p, i, v) => !i || p[2] >= v[i - 1][2])).toBe(true)
  }
})

test('Lazarská has nine coordinated departures and a second call on 98', () => {
  const results = departures(net, 'Lazarská', 900)
  expect(new Set(results.filter((r) => r.time === 900).map((r) => r.ride.line)).size).toBe(9)
  const calls = results.filter((r) => r.ride.line === '98' && r.time <= 960)
  expect(calls.map((r) => net.stops[r.id][3])).toEqual(['C', 'B'])
  expect(calls[0].ride).toBe(calls[1].ride)
})

test('one-minute delays at B change unique direct destinations', () => {
  expect([870, 930, 990].map((t) => direct(net, rides, t, 2100).size)).toEqual([27, 10, 3])
  expect([870, 930].map((t) => direct(net, rides, t, 5400).get('Dejvická')?.arrival)).toEqual([2400, 4140])
})

test('experiments leave the timetable unchanged', () => {
  const minus = scenario(rides, '91', false),
    plus = scenario(rides, '91', true)
  expect(direct(net, minus, 870, 2400).has('Dejvická')).toBe(false)
  expect(direct(net, plus, 930, 4000).get('Dejvická')?.arrival).toBe(3300)
  expect(plus.length + minus.length).toBe(2 * rides.length)
})

test('motion respects dwell and interpolates along a bend', () => {
  const r = { ...rides[0], pattern: 'test', times: [0, 20, 60, 60] }
  const n: Network = {
    ...net,
    patterns: {
      test: [
        ['a', 0, 0, 0],
        ['b', 40, 0, 0],
      ],
    },
  }
  expect(active(r, 61)).toBe(false)
  expect(distance(n, r, 15)).toBe(0)
  expect(
    locate(
      [
        [0, 0, 0],
        [10, 0, 10],
        [10, 30, 40],
      ],
      distance(n, r, 40),
    ),
  ).toEqual([10, 10])
})

test('all vehicle shapes stay near the platforms in the published feed', () => {
  let max = 0
  for (const ride of rides) {
    for (const [id, d] of net.patterns[ride.pattern]) {
      const [, x, z] = net.stops[id]
      const [u, v] = locate(net.shapes[ride.shape], d)
      max = Math.max(max, Math.hypot(x - u, z - v))
    }
  }
  expect(max).toBeLessThan(14)
})

test('the 30-minute experiment reports gains and losses against the same window', () => {
  const counts = [rides, scenario(rides, '95', false), scenario(rides, '91', true)].map(
    (trips) => direct(net, trips, 1770, 3570).size,
  )
  expect(counts).toEqual([43, 34, 49])
})
