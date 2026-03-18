Build a polished, shareable static Airport Travel Dashboard for GitHub Pages.

Scope:
- Live TSA wait times from the CNN airport summary feed
- Live Open-Meteo current conditions for tracked airports
- Snapshot FAA NAS events for delays / ground stops / de-icing
- Snapshot AviationWeather METAR for flight conditions
- Snapshot AviationWeather TAF for raw forecast reference
- Derived traveler advice and metro comparisons

Constraints:
- Static hosting friendly
- Plain HTML/CSS/JS
- No build step required
- GitHub Pages compatible

Deployment approach:
- Browser fetches live TSA + Open-Meteo directly
- GitHub Actions fetches FAA + METAR + TAF server-side into data/airport-snapshots.json before each Pages deploy
