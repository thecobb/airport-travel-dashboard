# Airport Travel Dashboard

A static, shareable airport dashboard for Jacob and friends.

This version expands the original TSA-only prototype into a broader travel board with:

- **Live TSA wait times** from CNN's airport summary feed
- **Live current weather** from Open-Meteo for the tracked airports
- **FAA NAS event snapshots** for delays, ground stops, closures, and de-icing
- **AviationWeather METAR snapshots** for flight conditions like VFR / IFR / LIFR
- **AviationWeather TAF snapshots** for raw forecast reference
- **Derived travel advice** that turns the combined data into a simple “leave earlier or not?” read
- **Metro comparisons** for NYC and Houston when you have multiple airport choices

## Architecture

This app is still **plain HTML/CSS/JS** and remains compatible with **GitHub Pages**.

### What is truly live in the browser

These sources support browser-side fetches:

- CNN TSA JSON: `https://ix.cnn.io/data/tsa/tsa_wait_times_summary.json`
- Open-Meteo forecast/current conditions API

### What is refreshed as static snapshots

These sources are useful but do **not** send the CORS headers needed for a pure browser app:

- FAA NAS airport events API
- AviationWeather METAR API
- AviationWeather TAF API

To keep the site fully static, this repo includes a small snapshot script:

- `scripts/fetch-snapshot-data.mjs`

That script fetches the non-CORS APIs server-side and writes:

- `data/airport-snapshots.json`

The browser app then loads that JSON from the same site.

## GitHub Pages deployment flow

The Pages workflow now does more than the original version:

1. Checks out the repo
2. Runs `node scripts/fetch-snapshot-data.mjs`
3. Uploads the full static site artifact
4. Deploys to GitHub Pages
5. Repeats on a schedule every 15 minutes to refresh FAA + METAR + TAF snapshots

Workflow file:

- `.github/workflows/deploy-pages.yml`

## Project files

- `index.html` — app structure
- `style.css` — layout and visual design
- `app.js` — merge logic, scoring, filters, rendering, derived tips
- `data/airport-reference.json` — tracked-airport metadata
- `data/airport-snapshots.json` — generated snapshot data for non-CORS feeds
- `scripts/fetch-snapshot-data.mjs` — snapshot generator used locally and in GitHub Actions

## Local run

Use a local web server instead of opening the HTML file directly.

### Python

```bash
cd /tmp/travel-friends-dashboard
python3 -m http.server 8000
```

Then open:

- <http://localhost:8000>

### Refresh the snapshot data locally

```bash
cd /tmp/travel-friends-dashboard
node scripts/fetch-snapshot-data.mjs
```

## Notes on the data model

### TSA

- Live and client-side
- Best for “how ugly is security right now?”
- Uses CNN’s summary feed and the airport `source_url` when available

### Open-Meteo

- Live and client-side
- Best for quick human-readable current conditions
- Used for temperature, visibility, and a simple weather description

### METAR

- Snapshot-based in this static version
- Best for flight-operating conditions, especially VFR / MVFR / IFR / LIFR
- Used for travel risk scoring and rough-weather flags

### FAA NAS events

- Snapshot-based in this static version
- Best for meaningful disruption like ground stops, delay programs, closures, and de-icing

### TAF

- Snapshot-based in this static version
- Included as raw forecast text for reference
- Not deeply parsed yet

## Useful next upgrades

If you ever want to go beyond GitHub Pages static hosting, the next logical step is a tiny proxy or worker so FAA + METAR + TAF can be truly live instead of snapshotted.

Other worthwhile upgrades:

- Parse TAF periods into plain-English forecast risk
- Add saved/favorite airports per traveler
- Add airline or specific-flight integrations if you ever decide to use paid APIs

## Static-host friendly by design

The whole point here is that you can still host it as a dead-simple static site while getting a better travel picture than the original TSA-only dashboard.
