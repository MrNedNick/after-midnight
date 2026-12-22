import { clock, lines, direct, departures, scenario, type Network, type Ride } from './transit'
import type { Layer } from './map'

export const modes = ['home', 'sleep', 'hub', 'late', 'experiment', 'dawn', 'explore'] as const
export type Mode = (typeof modes)[number]
export const moments = [4656, -420, 415, 870, 1770, 15840, 4656]
export const delays = [1, 2, 5, 10, 15]
export const places = ['Dejvická', 'Hradčanská', 'Sparta', 'Želivského']
export type State = {
  mode: Mode
  delay: number
  place: string
  trial: string
  extra: boolean
  line: string
  stop: string
  follow: Ride | null
}
const icon = (id: string) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'
const close =
  '<button class="fold" id="fold" aria-controls="panel">Map ↓</button><button class="close" aria-label="Return home" data-go="home">' +
  icon('close') +
  '</button>'
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const options = (items: string[], current: string) =>
  items.map((n) => '<option ' + (current === n ? 'selected' : '') + '>' + n + '</option>').join('')
function choice(kind: string, key: string, label: string, selected: boolean) {
  return (
    '<button data-' +
    kind +
    '="' +
    key +
    '" class="' +
    (selected ? 'selected' : '') +
    '" aria-pressed="' +
    selected +
    '">' +
    label +
    '</button>'
  )
}

function late(net: Network, s: State, l: Layer) {
  const first = 870,
    second = 870 + s.delay * 60
  const compare = [first, second].map((t) => direct(net, net.rides, t, 2100))
  const trips = (l.passengers = [first, second].map((t) => direct(net, net.rides, t, 6300).get(s.place)!))
  const gap = (trips[1].arrival - trips[0].arrival) / 60
  return (
    '<h2 class="compact">One minute late</h2><p>Direct stops from Lazarská B by 00:35</p>' +
    '<div class="choices">' +
    delays.map((i) => choice('delay', String(i), '+' + i + 'm', i === s.delay)).join('') +
    '</div>' +
    '<div class="reading riders">' +
    compare
      .map(
        (c, i) =>
          '<div class="row"><b class="num ' +
          (!i ? 'mint' : '') +
          '">' +
          (i ? 'B' : 'A') +
          '</b> ' +
          clock(i ? second : first) +
          ' <strong class="' +
          (!i ? 'mint' : '') +
          '">' +
          c.size +
          ' stops</strong></div>',
      )
      .join('') +
    '</div>' +
    '<select aria-label="Compare arrival at" id="place">' +
    options(places, s.place) +
    '</select>' +
    '<div class="reading"><div class="row"><b class="mint">A · ' +
    clock(trips[0].arrival, true) +
    '</b><b>B · ' +
    clock(trips[1].arrival, true) +
    '</b><strong>' +
    (gap ? '+' + gap + ' min' : 'Same time') +
    '</strong></div>' +
    '<span class="dim" id="rider-status">Press play to follow both riders to ' +
    s.place +
    '.</span></div>'
  )
}

function experiment(net: Network, s: State, l: Layer) {
  const at = 1770,
    until = at + 1800
  l.rides = scenario(net.rides, s.trial, s.extra)
  const before = direct(net, net.rides, at, until),
    after = direct(net, l.rides, at, until)
  const changes = [...(s.extra ? after : before)].filter(([n]) => !(s.extra ? before : after).has(n))
  l.marks = [...after.values()].map(({ id }) => ({ id, color: '#fff5d8' }))
  for (const [, { id }] of changes) l.marks.push({ id, color: s.extra ? '#68e5d6' : '#ff5949' })
  const result = changes.length
    ? (s.extra ? 'Gained ' : 'Lost ') +
      changes
        .slice(0, 3)
        .map(([n]) => escape(n))
        .join(', ') +
      (changes.length > 3 ? ' and ' + (changes.length - 3) + ' more.' : '.')
    : 'No change in direct reach for this window.'
  return (
    '<h2>What if?</h2><p>30 minutes from Lazarská B · 00:29:30</p>' +
    '<div class="choices">' +
    choice('extra', 'no', 'Close line', !s.extra) +
    choice('extra', 'yes', 'Add trips', s.extra) +
    '</div>' +
    '<div class="choices grid">' +
    lines.map((i) => choice('trial', i, i, s.trial === i)).join('') +
    '</div>' +
    '<div class="reading"><div class="row">Direct stops <strong>' +
    before.size +
    ' → ' +
    after.size +
    '</strong></div>' +
    result +
    '</div>' +
    '<p class="dim">Simulation · ' +
    (s.extra
      ? 'Extra trips at +15 min. Gains in mint.'
      : 'Line ' + s.trial + ' closed. Lost stops in red.') +
    '</p>'
  )
}

export function results(net: Network, s: State, t: number, names: string[], query: string) {
  const norm = (str: string) =>
    str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  if (query) {
    const hits = names.filter((name) => norm(name).includes(norm(query))).slice(0, 12)
    return (
      hits
        .map((n) => '<button class="result" data-stop="' + escape(n) + '">' + escape(n) + '</button>')
        .join('') || '<span class="dim">No matching night stop.</span>'
    )
  }
  if (s.follow) {
    return (
      net.patterns[s.follow.pattern]
        .map(([id], i) => ({ id, time: s.follow!.times[2 * i] }))
        .filter((call) => call.time >= t)
        .slice(0, 5)
        .map(
          ({ id, time }) =>
            '<button class="result" data-stop="' +
            escape(net.stops[id][0]) +
            '">' +
            escape(net.stops[id][0]) +
            '<time>' +
            clock(time, true) +
            '</time></button>',
        )
        .join('') || '<span class="dim">This trip has ended.</span>'
    )
  }
  if (s.stop) {
    const calls = departures(net, s.stop, t, s.line).slice(0, 6)
    return (
      calls
        .map(
          ({ ride, time, id }) =>
            '<button class="result" data-ride="' +
            net.rides.indexOf(ride) +
            '"><b>' +
            ride.line +
            '</b> ' +
            escape(ride.head) +
            ' <span class="dim">' +
            (net.stops[id][3] || '') +
            '</span><time>' +
            clock(time, true) +
            '</time></button>',
        )
        .join('') || '<span class="dim">No more departures in this timetable.</span>'
    )
  }
  return names
    .slice(0, 4)
    .map(
      (n) =>
        '<button class="result" data-stop="' +
        escape(n) +
        '">' +
        escape(n) +
        '<span class="dim">Departures →</span></button>',
    )
    .join('')
}
function explore(s: State) {
  const selected = s.follow
    ? 'Line ' + s.follow.line + ' → ' + escape(s.follow.head)
    : s.stop
      ? escape(s.stop)
      : 'Choose a stop'
  return (
    '<h2 class="compact">Explore Prague</h2><input placeholder="Find a night stop" aria-label="Find a night stop" id="search" type="search" autocomplete="off"/>' +
    '<div class="choices grid">' +
    ['', ...lines].map((i) => choice('line', i, i || 'All', s.line === i)).join('') +
    '</div>' +
    '<div class="row"><h3 id="selection">' +
    selected +
    '</h3>' +
    (s.stop || s.follow ? '<button class="chip" data-clear>Clear</button>' : '') +
    '</div>' +
    '<span class="dim" id="hint">' +
    (s.follow
      ? 'Following tram · upcoming stops'
      : s.stop
        ? 'Next trips · select one to follow'
        : 'Select a tram on the map to ride along.') +
    '</span><div id="results"></div>'
  )
}

export function renderPanel(net: Network, s: State, l: Layer) {
  const i = modes.indexOf(s.mode)
  if (i === 0) return ''
  if (i === 6) return '<div class="kicker"><i></i> Network ' + close + '</div>' + explore(s)
  let copy = ''
  if (s.mode === 'sleep')
    copy =
      '<h2>The city falls asleep</h2><p>Watch the blue day trams and violet metro trains thin out. Nine orange lines will carry Prague through the night.</p><div class="reading" id="fleet"></div>'
  if (s.mode === 'hub')
    copy =
      '<h2>The heartbeat</h2><p>Nine lines leave Lazarská at 00:15. Watch four platforms fill up, then empty in a single pulse.</p><div class="reading" id="pulse"></div><p class="dim">Look twice for line 98. It calls at C at 00:15 and again at B at 00:16.</p>'
  if (s.mode === 'late') copy = late(net, s, l)
  if (s.mode === 'experiment') copy = experiment(net, s, l)
  if (s.mode === 'dawn')
    copy =
      '<h2>The city wakes up</h2><p>Day trams take the streets back. The metro returns. Pick a line and follow its last night run into the morning.</p><div class="reading" id="fleet"></div>'
  return (
    '<div class="kicker"><i></i> Chapter 0' +
    i +
    ' / 05 ' +
    close +
    '</div>' +
    copy +
    '<div class="actions"><button class="back round" data-go="' +
    modes[i - 1] +
    '" aria-label="Previous chapter">' +
    icon('arrow') +
    '</button>' +
    '<button class="primary" data-go="' +
    modes[i + 1] +
    '">' +
    (i === 5 ? 'Explore map' : 'Next chapter') +
    icon('arrow') +
    '</button><button class="dim" data-replay>Replay</button></div>'
  )
}
