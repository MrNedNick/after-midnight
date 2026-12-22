# Prague, 22–23 December 2026

## Service

[Timetable extract](public/data/night.json) adapted from [PID open data, ROPID](https://pid.cz/en/opendata/) ([CC BY](https://creativecommons.org/licenses/by/4.0/)). The [GTFS download](https://data.pid.cz/PID_GTFS.zip) changes daily. This copy uses the 22 December snapshot, calendar exceptions and both service dates. It includes tram and metro trips intersecting 23:30–06:00 local time. No real-time vehicle positions, delays, walking or transfers are included.

The extract groups calls into stop patterns, rounds distances to metres and flattens arrival and departure pairs into seconds relative to midnight. Shape points use the same local east/south axes as the buildings, centred on 14.4200° E, 50.0793° N. Trips on the road at either boundary retain their full shapes. The map interpolates linearly along the shape between timed stops and waits during dwell time. A vehicle in the display represents a scheduled trip.

## City

[City database](public/data/prague.json) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), made available here under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [BBBike Prague extract](https://download.bbbike.org/osm/bbbike/Prag/), 20 December 2026. This derived database contains simplified and triangulated water and green areas, selected roads and bridges, and closed building outlines near the centre. Heights without tags are estimated from levels or assigned a seeded value. Lighting, windows and colours are illustrative.

## Rebuilding the extracts

The static site uses the committed files directly. To reproduce them from the corresponding archived inputs, run the following from the project root in a Python virtual environment.

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/city.py /path/to/Prag.osm.pbf
python3 scripts/timetable.py /path/to/PID_GTFS.zip
```

Later downloads will differ. A different night requires updating the dates, service checks, tests and story together.
