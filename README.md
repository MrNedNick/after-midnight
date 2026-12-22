# After Midnight

[Explore Prague at night](https://mrnednick.github.io/after-midnight/) · [Compare two arrivals](https://mrnednick.github.io/after-midnight/?chapter=late&t=870&speed=60) · [Watch Lazarská](https://mrnednick.github.io/after-midnight/?chapter=hub&t=895&speed=5) · [Follow tram 91](https://mrnednick.github.io/after-midnight/?chapter=explore&line=91&ride=223&t=920&speed=5)

At 00:14:30, a rider at platform B of Lazarská can reach 27 different stops by 00:35 without changing trams. One minute later, that number drops to 10. For someone heading to Dejvická, the difference at arrival is **29 minutes**.

[![After Midnight with Prague’s illuminated tram network along the Vltava](public/preview.jpg)](https://mrnednick.github.io/after-midnight/)

## A night in five chapters

1. **The city falls asleep.** Scrub through midnight as day trams and metro trains disappear from the streets.
2. **The heartbeat.** Nine lines leave four platforms at 00:15. Follow line 98 to see why it appears at two of them.
3. **One minute late.** Change the second rider’s delay or destination and watch both journeys. The stop count uses a fixed deadline. The arrival comparison follows each rider beyond it.
4. **What if?** Remove a line or add a copy of every trip on it 15 minutes later. Compare direct destinations with the original 30-minute window starting at 00:29:30. This is a hypothetical service change.
5. **The city wakes up.** Watch day services return, then search for a stop, pick a departure and follow its tram.

The timeline runs from 23:30 on 22 December to 05:30 on 23 December 2026 in Prague. Positions follow a timetable. Between stops they are estimates. This piece covers one night, with no live delays, walking or transfers. Dawn lighting is an artistic transition.

## Controls

| Action | Input |
| --- | --- |
| Move the camera | Drag or arrow keys |
| Turn or tilt | Shift-drag, right-drag, Q or E |
| Zoom | Wheel, pinch, + or − |
| Start or pause | Space or the playback button |
| Expand the map | F or the expand button |
| Return | Escape |
| Share a moment | Share copies a link with the clock, camera and selection |

Shared links start paused. Sound is opt-in. The interface respects reduced motion and saves the colour theme on the device. A flat canvas atlas keeps the timetable usable without WebGL.

## Design and engineering

- **One clock for two service dates.** The pipeline combines calendar exceptions and trips after 24:00. Stop distances drive interpolation along the actual track, with dwell times preserved.
- **A city built from data.** A worker prepares the geometry of 15,178 building outlines, roads, bridges and waterways. Three.js draws the city with custom shaders. The centre has the most detail. A small rendered preview covers the initial load.
- **Separate rendering costs.** The scene is reused until the camera or lighting changes. Two canvas layers handle route glows and moving vehicles. Articulated sections sample separate tangents on bends.
- **A bounded comparison.** Every eligible boarding at the chosen platform is considered. Destinations are grouped by name using the earliest valid drop-off. Other platforms and interchanges could give different results.

Timetable adapted from [PID / ROPID](https://pid.cz/en/opendata/) (CC BY 4.0). City data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0). See [data sources and reproduction](DATA.md) for the extracts, assumptions and licences.

## Local development

Use Node.js 24 and npm. The site uses Astro 6.3.8, TypeScript and Three.js. Both extracts and all fonts are served locally. No credentials or external map service are required.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the printed address at `/after-midnight/`. This project targets a static host. Keep development and preview servers on loopback. The pinned Astro 6.3 branch still has npm advisories. The published artifact contains only the static contents of `dist/`.

```sh
npm run lint
npm run check
npm test
npm run build
npx playwright install chromium --only-shell
npm run e2e
```

Playwright starts a preview of the current build. To check a deployed copy, set `SITE_URL` to its full URL including the trailing slash. With a preview running on port 4362, `node scripts/previews.mjs` captures the cover and loading frames. GitHub Actions checks changes and deploys passing builds from `main` to GitHub Pages.
