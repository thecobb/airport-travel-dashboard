const CONFIG = {
  REFERENCE_URL: 'data/airport-reference.json',
  SNAPSHOT_URL: 'data/airport-snapshots.json',
  TSA_FEED_URL: 'https://ix.cnn.io/data/tsa/tsa_wait_times_summary.json',
  TSA_REFRESH_MS: 2 * 60 * 1000,
  WEATHER_REFRESH_MS: 15 * 60 * 1000,
  SNAPSHOT_REFRESH_MS: 10 * 60 * 1000,
};

const state = {
  reference: [],
  tsa: {
    meta: null,
    byCode: {},
    status: 'loading',
    error: null,
  },
  weather: {
    byCode: {},
    fetchedAt: null,
    status: 'loading',
    error: null,
  },
  snapshots: {
    meta: null,
    byCode: {},
    status: 'loading',
    error: null,
  },
  failedAirports: [],
  search: '',
  category: 'all',
  statusFilter: 'all',
  sort: 'score-desc',
};

const elements = {
  summaryGrid: document.getElementById('summary-grid'),
  summaryCardTemplate: document.getElementById('summary-card-template'),
  lastUpdated: document.getElementById('last-updated'),
  statusBanner: document.getElementById('status-banner'),
  searchInput: document.getElementById('search-input'),
  categoryFilter: document.getElementById('category-filter'),
  statusFilter: document.getElementById('status-filter'),
  sortSelect: document.getElementById('sort-select'),
  tableBody: document.getElementById('airport-table-body'),
  metroGrid: document.getElementById('metro-grid'),
  advisoryList: document.getElementById('advisory-list'),
  feedNotes: document.getElementById('feed-notes'),
  failedAirports: document.getElementById('failed-airports'),
  failedCount: document.getElementById('failed-count'),
  tsaFeedStatus: document.getElementById('tsa-feed-status'),
  tsaFeedDetail: document.getElementById('tsa-feed-detail'),
  weatherFeedStatus: document.getElementById('weather-feed-status'),
  weatherFeedDetail: document.getElementById('weather-feed-detail'),
  snapshotFeedStatus: document.getElementById('snapshot-feed-status'),
  snapshotFeedDetail: document.getElementById('snapshot-feed-detail'),
};

const WEATHER_CODE_MAP = {
  0: { label: 'Clear sky', level: 'steady' },
  1: { label: 'Mainly clear', level: 'steady' },
  2: { label: 'Partly cloudy', level: 'steady' },
  3: { label: 'Overcast', level: 'steady' },
  45: { label: 'Fog', level: 'watch' },
  48: { label: 'Rime fog', level: 'watch' },
  51: { label: 'Light drizzle', level: 'watch' },
  53: { label: 'Drizzle', level: 'watch' },
  55: { label: 'Dense drizzle', level: 'watch' },
  56: { label: 'Freezing drizzle', level: 'rough' },
  57: { label: 'Heavy freezing drizzle', level: 'rough' },
  61: { label: 'Light rain', level: 'watch' },
  63: { label: 'Rain', level: 'watch' },
  65: { label: 'Heavy rain', level: 'rough' },
  66: { label: 'Freezing rain', level: 'rough' },
  67: { label: 'Heavy freezing rain', level: 'rough' },
  71: { label: 'Light snow', level: 'watch' },
  73: { label: 'Snow', level: 'watch' },
  75: { label: 'Heavy snow', level: 'rough' },
  77: { label: 'Snow grains', level: 'watch' },
  80: { label: 'Rain showers', level: 'watch' },
  81: { label: 'Heavy showers', level: 'rough' },
  82: { label: 'Violent showers', level: 'rough' },
  85: { label: 'Snow showers', level: 'watch' },
  86: { label: 'Heavy snow showers', level: 'rough' },
  95: { label: 'Thunderstorms', level: 'rough' },
  96: { label: 'Thunderstorms w/ hail', level: 'rough' },
  99: { label: 'Severe thunderstorms', level: 'rough' },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatRelative(value) {
  if (!value) return '—';
  const diffMs = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diffMs)) return '—';
  const minutes = Math.round(Math.abs(diffMs) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function formatNumber(value, digits = 0) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return Number(value).toFixed(digits);
}

function formatMilesFromMeters(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${(Number(value) / 1609.34).toFixed(1)} mi`;
}

function formatTemperatureF(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${Math.round(Number(value))}°F`;
}

function formatTemperatureC(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${Math.round((Number(value) * 9) / 5 + 32)}°F`;
}

function windDirectionLabel(degrees) {
  if (degrees == null || Number.isNaN(Number(degrees))) return 'Variable';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(Number(degrees) / 22.5) % 16];
}

function parseVisibilityMiles(value) {
  if (!value && value !== 0) return null;
  if (typeof value === 'number') return value;
  const raw = String(value).trim();
  if (raw.endsWith('+')) return Number(raw.slice(0, -1));
  if (raw.includes(' ')) {
    const [whole, fraction] = raw.split(' ');
    const wholeNum = Number(whole);
    const fractionNum = parseVisibilityMiles(fraction);
    return Number.isNaN(wholeNum) || fractionNum == null ? null : wholeNum + fractionNum;
  }
  if (raw.includes('/')) {
    const [num, den] = raw.split('/').map(Number);
    if (!Number.isNaN(num) && !Number.isNaN(den) && den !== 0) {
      return num / den;
    }
  }
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

function getWaitCategory(minutes) {
  if (minutes == null || Number.isNaN(Number(minutes))) return 'missing';
  if (Number(minutes) <= 10) return 'low';
  if (Number(minutes) <= 25) return 'medium';
  return 'high';
}

function waitMeta(minutes) {
  const category = getWaitCategory(minutes);
  if (category === 'missing') {
    return { category, label: 'Missing', detail: 'CNN did not return a live TSA value', score: 1, level: 'watch' };
  }
  if (category === 'low') {
    return { category, label: `${minutes} min`, detail: 'Security looks normal', score: 0, level: 'steady' };
  }
  if (category === 'medium') {
    return { category, label: `${minutes} min`, detail: 'Security is elevated', score: 1.5, level: 'watch' };
  }
  return { category, label: `${minutes} min`, detail: 'Security is running hot', score: minutes >= 40 ? 3.5 : 2.5, level: 'rough' };
}

function weatherCodeMeta(code) {
  return WEATHER_CODE_MAP[code] || { label: 'Unknown', level: 'watch' };
}

function summarizeFaa(faa) {
  if (!faa) {
    return {
      level: 'steady',
      score: 0,
      label: 'No active FAA events',
      shortLabel: 'No delays',
      detail: 'No NAS event appears in the latest FAA snapshot.',
    };
  }

  const events = [];
  if (faa.groundStop) events.push({ level: 'rough', score: 6, label: 'Ground stop', detail: faa.groundStop.reason || 'Inbound flights held at origin.' });
  if (faa.airportClosure) events.push({ level: 'rough', score: 6, label: 'Airport closure', detail: faa.airportClosure.reason || 'Airport closure event in FAA snapshot.' });
  if (faa.groundDelay) events.push({ level: 'rough', score: 5, label: 'Ground delay', detail: faa.groundDelay.avgDelay || faa.groundDelay.reason || 'Departure delays in effect.' });
  if (faa.arrivalDelay) events.push({ level: 'watch', score: 3, label: 'Arrival delay', detail: faa.arrivalDelay.avgDelay || faa.arrivalDelay.reason || 'Arrival delays reported.' });
  if (faa.departureDelay) events.push({ level: 'watch', score: 3, label: 'Departure delay', detail: faa.departureDelay.avgDelay || faa.departureDelay.reason || 'Departure delays reported.' });
  if (faa.deicing) events.push({ level: 'watch', score: 2, label: 'De-icing', detail: 'Cold-weather operations may slow departures.' });

  if (!events.length) {
    return {
      level: 'steady',
      score: 0,
      label: 'No active FAA events',
      shortLabel: 'No delays',
      detail: 'No FAA disruption is attached to this airport in the latest snapshot.',
    };
  }

  const primary = events.sort((left, right) => right.score - left.score)[0];
  return {
    level: primary.level,
    score: primary.score,
    label: primary.label,
    shortLabel: primary.label,
    detail: primary.detail,
    events,
  };
}

function summarizeMetar(metar) {
  if (!metar) {
    return {
      level: 'watch',
      score: 1,
      category: 'missing',
      label: 'No METAR snapshot',
      detail: 'Flight-weather snapshot unavailable right now.',
    };
  }

  const baseScores = { VFR: 0, MVFR: 2, IFR: 4, LIFR: 5 };
  const fltCat = metar.fltCat || 'Unknown';
  let score = baseScores[fltCat] ?? 1;

  const visibilityMiles = parseVisibilityMiles(metar.visib);
  if (visibilityMiles != null && visibilityMiles < 3) score += 1.5;
  if (Number(metar.wgst) >= 35) score += 1.5;

  const level = score >= 4 ? 'rough' : score > 0 ? 'watch' : 'steady';
  return {
    level,
    score,
    category: String(fltCat).toLowerCase(),
    label: fltCat,
    detail: `${formatTemperatureC(metar.temp)} • ${metar.visib || '—'} sm • ${windDirectionLabel(metar.wdir)} ${metar.wspd ?? '—'} kt`,
    visibilityMiles,
  };
}

function summarizeSurfaceWeather(current) {
  if (!current) {
    return {
      level: 'watch',
      score: 0.5,
      label: 'No live surface weather',
      detail: 'Open-Meteo is unavailable right now.',
    };
  }

  const meta = weatherCodeMeta(current.weather_code);
  const score = meta.level === 'rough' ? 2 : meta.level === 'watch' ? 1 : 0;
  return {
    level: meta.level,
    score,
    label: meta.label,
    detail: `${formatTemperatureF(current.temperature_2m)} • ${formatNumber(current.wind_speed_10m)} mph wind • ${formatMilesFromMeters(current.visibility)}`,
  };
}

function isColdWeatherRisk(airport) {
  const tempC = airport.metar?.temp;
  return tempC != null && Number(tempC) <= 0 && Number(airport.lat) >= 38;
}

function computeTravelScore(airport) {
  const wait = waitMeta(airport.waitMinutes).score;
  const faa = airport.faaSummary.score;
  const metar = airport.metarSummary.score;
  const surface = airport.surfaceWeather.score * 0.5;
  const coldRisk = isColdWeatherRisk(airport) ? 1 : 0;
  return Number((wait + faa + metar + surface + coldRisk).toFixed(1));
}

function deriveTravelLevel(airport) {
  if (airport.faaSummary.level === 'rough') return 'rough';
  if (airport.metarSummary.level === 'rough') return 'rough';
  if (airport.waitMinutes != null && airport.waitMinutes >= 35) return 'rough';
  if (airport.travelScore >= 6) return 'rough';
  if (airport.faaSummary.level === 'watch' || airport.metarSummary.level === 'watch') return 'watch';
  if (airport.waitMinutes != null && airport.waitMinutes > 10) return 'watch';
  if (airport.travelScore >= 2) return 'watch';
  return 'steady';
}

function deriveTags(airport) {
  const tags = [];
  if (airport.waitMinutes == null) tags.push('TSA missing');
  else if (airport.waitMinutes >= 30) tags.push('High TSA');
  else if (airport.waitMinutes >= 11) tags.push('Elevated TSA');

  if (airport.faaSummary.level !== 'steady') tags.push(airport.faaSummary.shortLabel);
  if (airport.metarSummary.label && airport.metarSummary.label !== 'No METAR snapshot') tags.push(airport.metarSummary.label);
  if (airport.surfaceWeather.label && airport.surfaceWeather.label !== 'No live surface weather') tags.push(airport.surfaceWeather.label);
  if (isColdWeatherRisk(airport) && !tags.includes('Cold-weather ops')) tags.push('Cold-weather ops');

  return tags.slice(0, 4);
}

function buildAdvice(airport) {
  if (airport.faa?.groundStop || airport.faa?.airportClosure) {
    return 'Check the airline before heading out — flight movement may be frozen or heavily restricted.';
  }

  if (airport.faa?.groundDelay) {
    return 'Expect assigned delays. Still plan to arrive on time, but keep airline alerts open.';
  }

  if (airport.waitMinutes == null) {
    return 'Live TSA data is missing, so verify the airport’s own wait-time page before you leave.';
  }

  if (airport.metarSummary.level === 'rough' && airport.waitMinutes >= 20) {
    return 'Give yourself 60–90 extra minutes — both weather and security are working against you.';
  }

  if (airport.travelLevel === 'rough') {
    return 'Leave 45–60 minutes earlier than your normal airport buffer.';
  }

  if (airport.faa?.deicing || isColdWeatherRisk(airport)) {
    return 'Add 20–30 minutes for possible de-icing and slower departures.';
  }

  if (airport.travelLevel === 'watch') {
    return 'A 30–45 minute cushion is smart today.';
  }

  return 'A normal airport arrival buffer still looks fine right now.';
}

function mergeAirport(referenceAirport) {
  const tsa = state.tsa.byCode[referenceAirport.iata] || null;
  const snapshot = state.snapshots.byCode[referenceAirport.iata] || {};
  const metar = snapshot.metar || null;
  const taf = snapshot.taf || null;
  const faa = snapshot.faa || null;
  const weather = state.weather.byCode[referenceAirport.iata] || null;
  const waitMinutes = tsa ? Number(tsa.longest_wait) : null;

  const merged = {
    ...referenceAirport,
    tsa,
    metar,
    taf,
    faa,
    weather,
    waitMinutes,
    wait: waitMeta(waitMinutes),
  };

  merged.faaSummary = summarizeFaa(faa);
  merged.metarSummary = summarizeMetar(metar);
  merged.surfaceWeather = summarizeSurfaceWeather(weather?.current);
  merged.travelScore = computeTravelScore(merged);
  merged.travelLevel = deriveTravelLevel(merged);
  merged.tags = deriveTags(merged);
  merged.advice = buildAdvice(merged);
  merged.sourceUrl = tsa?.source_url || referenceAirport.officialUrl;

  return merged;
}

function getMergedAirports() {
  return state.reference.map(mergeAirport);
}

function setBanner(message, tone = 'info') {
  elements.statusBanner.textContent = message;
  elements.statusBanner.className = `status-banner ${tone}`;
}

function renderSummary(airports) {
  const reporting = airports.filter((airport) => airport.waitMinutes != null).length;
  const roughWeatherCount = airports.filter((airport) => airport.metarSummary.level === 'rough' || airport.surfaceWeather.level === 'rough').length;
  const faaEventCount = airports.filter((airport) => airport.faaSummary.level !== 'steady').length;
  const leaveEarlierCount = airports.filter((airport) => airport.travelLevel !== 'steady').length;
  const longestWaitAirport = airports
    .filter((airport) => airport.waitMinutes != null)
    .sort((left, right) => right.waitMinutes - left.waitMinutes)[0];

  const cards = [
    {
      label: 'Airports reporting TSA',
      value: `${reporting}/${airports.length}`,
      subtext: `${state.failedAirports.length} airport${state.failedAirports.length === 1 ? '' : 's'} missing from the latest CNN pull`,
    },
    {
      label: 'Longest current wait',
      value: longestWaitAirport ? `${longestWaitAirport.waitMinutes} min` : '—',
      subtext: longestWaitAirport ? `${longestWaitAirport.iata} is the slowest security line right now` : 'Waiting on the live feed',
    },
    {
      label: 'FAA events active',
      value: String(faaEventCount),
      subtext: faaEventCount ? 'Delays, de-icing, or worse show up in the latest snapshot' : 'No tracked airports show FAA issues right now',
    },
    {
      label: 'Rough flight weather',
      value: String(roughWeatherCount),
      subtext: 'Airports with IFR/LIFR, storms, fog, or other rough conditions',
    },
    {
      label: 'Extra buffer recommended',
      value: String(leaveEarlierCount),
      subtext: `${airports.length - leaveEarlierCount} airports still look fairly normal`,
    },
  ];

  elements.summaryGrid.innerHTML = '';
  cards.forEach((card) => {
    const node = elements.summaryCardTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector('.summary-label').textContent = card.label;
    node.querySelector('.summary-value').textContent = card.value;
    node.querySelector('.summary-subtext').textContent = card.subtext;
    elements.summaryGrid.appendChild(node);
  });
}

function renderFailedAirports() {
  elements.failedCount.textContent = String(state.failedAirports.length);
  elements.failedAirports.innerHTML = '';

  if (!state.failedAirports.length) {
    elements.failedAirports.className = 'failed-list empty-list';
    elements.failedAirports.textContent = 'No failed airports right now.';
    return;
  }

  elements.failedAirports.className = 'failed-list';
  state.failedAirports.forEach((code) => {
    const span = document.createElement('span');
    span.className = 'failed-airport';
    span.textContent = code;
    elements.failedAirports.appendChild(span);
  });
}

function renderMetroComparisons(airports) {
  const metroGroups = [
    { label: 'NYC airports', codes: ['JFK', 'LGA', 'EWR'], note: 'Good for choosing between JFK, LaGuardia, and Newark.' },
    { label: 'Houston airports', codes: ['IAH', 'HOU'], note: 'Useful when Bush and Hobby are both on the table.' },
  ];

  elements.metroGrid.innerHTML = '';

  metroGroups.forEach((group) => {
    const picks = group.codes
      .map((code) => airports.find((airport) => airport.iata === code))
      .filter(Boolean)
      .sort((left, right) => left.travelScore - right.travelScore);

    const best = picks[0];
    const article = document.createElement('article');
    article.className = 'metro-card';

    article.innerHTML = `
      <div class="metro-header">
        <div>
          <h3>${group.label}</h3>
          <p class="mini-note">${group.note}</p>
        </div>
        <span class="badge ${best?.travelLevel || 'missing'}">${best ? `Best pick: ${best.iata}` : 'No data'}</span>
      </div>
      <div class="metro-comparison-list">
        ${picks
          .map((airport, index) => `
            <div class="metro-airport ${index === 0 ? 'best-pick' : ''}">
              <div class="metro-airport-main">
                <div class="chip-row">
                  <span class="airport-code">${airport.iata}</span>
                  <span class="badge ${airport.travelLevel}">${airport.travelLevel === 'steady' ? 'Steady' : airport.travelLevel === 'watch' ? 'Watch' : 'Rough'}</span>
                </div>
                <div class="mini-note">${airport.name}</div>
                <div class="mini-note">TSA ${airport.waitMinutes != null ? `${airport.waitMinutes} min` : 'missing'} • ${airport.faaSummary.shortLabel} • ${airport.metarSummary.label}</div>
              </div>
              <div class="inline-stack">
                <span class="metro-rank">Score ${airport.travelScore}</span>
                <span class="mini-note">${airport.advice}</span>
              </div>
            </div>
          `)
          .join('')}
      </div>
    `;

    elements.metroGrid.appendChild(article);
  });
}

function renderAdvisories(airports) {
  const picks = [...airports]
    .sort((left, right) => right.travelScore - left.travelScore)
    .filter((airport, index) => airport.travelLevel !== 'steady' || airport.waitMinutes == null || index < 3)
    .slice(0, 4);

  elements.advisoryList.innerHTML = '';

  if (!picks.length) {
    const empty = document.createElement('article');
    empty.className = 'advisory-card';
    empty.innerHTML = '<p class="empty-state">Nothing notable right now — the tracked airports look mostly steady.</p>';
    elements.advisoryList.appendChild(empty);
    return;
  }

  picks.forEach((airport) => {
    const article = document.createElement('article');
    article.className = 'advisory-card';
    article.innerHTML = `
      <div class="advisory-header">
        <div>
          <div class="chip-row">
            <span class="airport-code">${airport.iata}</span>
            <span class="badge ${airport.travelLevel}">${airport.travelLevel === 'steady' ? 'Steady' : airport.travelLevel === 'watch' ? 'Watch' : 'Rough'}</span>
          </div>
          <h3>${airport.name}</h3>
        </div>
        <span class="metro-rank">Score ${airport.travelScore}</span>
      </div>
      <div class="advisory-body">
        <p>${airport.advice}</p>
        <div class="chip-row">
          ${airport.tags.map((tag) => `<span class="inline-chip">${escapeHtml(tag)}</span>`).join('')}
        </div>
        <p class="mini-note">${airport.faaSummary.detail} ${airport.metarSummary.detail}</p>
      </div>
    `;
    elements.advisoryList.appendChild(article);
  });
}

function filterAndSortAirports(airports) {
  const search = state.search.trim().toLowerCase();
  const filtered = airports.filter((airport) => {
    const haystack = [airport.iata, airport.icao, airport.name, airport.city, airport.metro, airport.tags.join(' ')]
      .join(' ')
      .toLowerCase();

    const matchesSearch = !search || haystack.includes(search);
    const matchesWait = state.category === 'all' || getWaitCategory(airport.waitMinutes) === state.category;
    const matchesStatus = state.statusFilter === 'all' || airport.travelLevel === state.statusFilter;

    return matchesSearch && matchesWait && matchesStatus;
  });

  filtered.sort((left, right) => {
    switch (state.sort) {
      case 'wait-desc':
        return (right.waitMinutes ?? -1) - (left.waitMinutes ?? -1);
      case 'wait-asc':
        return (left.waitMinutes ?? Number.POSITIVE_INFINITY) - (right.waitMinutes ?? Number.POSITIVE_INFINITY);
      case 'airport-asc':
        return left.name.localeCompare(right.name);
      case 'weather-desc':
        return right.metarSummary.score - left.metarSummary.score;
      case 'faa-desc':
        return right.faaSummary.score - left.faaSummary.score;
      case 'score-desc':
      default:
        return right.travelScore - left.travelScore;
    }
  });

  return filtered;
}

function renderTable(airports) {
  const filtered = filterAndSortAirports(airports);
  elements.tableBody.innerHTML = '';

  if (!filtered.length) {
    elements.tableBody.innerHTML = '<tr><td colspan="8" class="empty-state">No airports match the current filters.</td></tr>';
    return;
  }

  filtered.forEach((airport) => {
    const row = document.createElement('tr');
    const tafDetails = airport.taf?.rawTAF
      ? `
        <details class="inline-details">
          <summary>TAF snapshot</summary>
          <div class="code-block">${escapeHtml(airport.taf.rawTAF)}</div>
        </details>
      `
      : '<span class="mini-note">No TAF snapshot</span>';

    row.innerHTML = `
      <td>
        <div class="airport-cell">
          <div class="chip-row">
            <span class="airport-code">${airport.iata}</span>
            <span class="inline-chip">${airport.icao}</span>
          </div>
          <div class="airport-name">${airport.name}</div>
          <div class="mini-note">${airport.city}</div>
        </div>
      </td>
      <td>
        <div class="stack">
          <span class="badge ${airport.travelLevel}">${airport.travelLevel === 'steady' ? 'Steady' : airport.travelLevel === 'watch' ? 'Watch' : 'Rough'}</span>
          <div class="chip-row">
            ${airport.tags.map((tag) => `<span class="inline-chip">${escapeHtml(tag)}</span>`).join('')}
          </div>
          <div class="mini-note">Score ${airport.travelScore}</div>
        </div>
      </td>
      <td>
        <div class="stack">
          <span class="badge ${airport.wait.category}">${airport.wait.label}</span>
          <div class="mini-note">${airport.tsa?.checkpoint_location || 'No checkpoint detail'}</div>
          <div class="mini-note">${airport.tsa?.last_updated ? `${formatDateTime(airport.tsa.last_updated)} • ${formatRelative(airport.tsa.last_updated)}` : 'Waiting on live TSA data'}</div>
        </div>
      </td>
      <td>
        <div class="stack">
          <span class="badge ${airport.metarSummary.category}">${airport.metarSummary.label}</span>
          <div class="table-note">${airport.metarSummary.detail}</div>
        </div>
      </td>
      <td>
        <div class="stack">
          <span class="badge ${airport.surfaceWeather.level}">${airport.surfaceWeather.label}</span>
          <div class="table-note">${airport.surfaceWeather.detail}</div>
        </div>
      </td>
      <td>
        <div class="stack">
          <span class="badge ${airport.faaSummary.level}">${airport.faaSummary.shortLabel}</span>
          <div class="table-note">${airport.faaSummary.detail}</div>
          ${tafDetails}
        </div>
      </td>
      <td>
        <div class="stack">
          <div>${airport.advice}</div>
          <div class="mini-note">${isColdWeatherRisk(airport) ? 'Cold weather is another small risk factor here.' : 'Based on waits + weather + FAA status.'}</div>
        </div>
      </td>
      <td>
        <div class="source-links">
          <a class="source-link" href="${airport.sourceUrl}" target="_blank" rel="noreferrer">Airport wait page ↗</a>
          <a class="source-link" href="https://aviationweather.gov/api/data/metar?ids=${airport.icao}&format=json" target="_blank" rel="noreferrer">METAR JSON ↗</a>
          <a class="source-link" href="https://aviationweather.gov/api/data/taf?ids=${airport.icao}&format=json" target="_blank" rel="noreferrer">TAF JSON ↗</a>
        </div>
      </td>
    `;
    elements.tableBody.appendChild(row);
  });
}

function renderFeedNotes() {
  const cards = [
    {
      title: 'CNN TSA feed',
      pill: state.tsa.status === 'live' ? 'live' : 'offline',
      label: state.tsa.status === 'live' ? 'Live' : 'Offline',
      detail: state.tsa.meta?.last_updated_str || state.tsa.error || 'Waiting on the feed.',
      note: 'CORS-enabled, fetched directly in the browser every 2 minutes.',
    },
    {
      title: 'Open-Meteo weather',
      pill: state.weather.status === 'live' ? 'live' : 'offline',
      label: state.weather.status === 'live' ? 'Live' : 'Offline',
      detail: state.weather.fetchedAt ? `Last browser pull ${formatRelative(state.weather.fetchedAt)}` : state.weather.error || 'Waiting on live weather.',
      note: 'Batch current-conditions request for all tracked airports.',
    },
    {
      title: 'FAA + METAR + TAF snapshots',
      pill: state.snapshots.status === 'ready' ? 'snapshot' : 'offline',
      label: state.snapshots.status === 'ready' ? 'Snapshot' : 'Offline',
      detail: state.snapshots.meta?.generated_at ? `Generated ${formatDateTime(state.snapshots.meta.generated_at)}` : state.snapshots.error || 'No snapshot loaded.',
      note: 'Generated server-side for static hosting, then served from this site as JSON.',
    },
  ];

  elements.feedNotes.innerHTML = cards
    .map(
      (card) => `
        <article class="feed-card">
          <div class="chip-row">
            <h3>${card.title}</h3>
            <span class="feed-pill ${card.pill}">${card.label}</span>
          </div>
          <div>${card.detail}</div>
          <div class="mini-note">${card.note}</div>
        </article>
      `,
    )
    .join('');
}

function renderMeta(airports) {
  elements.lastUpdated.textContent = state.tsa.meta?.last_updated_str || formatDateTime(state.tsa.meta?.last_updated);

  const tsaCount = airports.filter((airport) => airport.waitMinutes != null).length;
  elements.tsaFeedStatus.textContent = state.tsa.status === 'live' ? `${tsaCount} airports live` : 'Unavailable';
  elements.tsaFeedDetail.textContent = state.tsa.meta?.last_updated_str || state.tsa.error || 'CNN summary feed';

  const weatherCount = Object.keys(state.weather.byCode).length;
  elements.weatherFeedStatus.textContent = state.weather.status === 'live' ? `${weatherCount} airports live` : 'Unavailable';
  elements.weatherFeedDetail.textContent = state.weather.fetchedAt ? `Fetched ${formatRelative(state.weather.fetchedAt)}` : state.weather.error || 'Open-Meteo current conditions';

  const snapshotCount = Object.keys(state.snapshots.byCode).length;
  elements.snapshotFeedStatus.textContent = state.snapshots.status === 'ready' ? `${snapshotCount} airports snapshotted` : 'Unavailable';
  elements.snapshotFeedDetail.textContent = state.snapshots.meta?.generated_at
    ? `Generated ${formatRelative(state.snapshots.meta.generated_at)}`
    : state.snapshots.error || 'FAA + METAR + TAF snapshots';
}

function renderAll() {
  const airports = getMergedAirports();
  renderSummary(airports);
  renderMetroComparisons(airports);
  renderAdvisories(airports);
  renderTable(airports);
  renderFailedAirports();
  renderFeedNotes();
  renderMeta(airports);

  const roughCount = airports.filter((airport) => airport.travelLevel === 'rough').length;
  const watchCount = airports.filter((airport) => airport.travelLevel === 'watch').length;

  if (!airports.length) {
    setBanner('No airport reference data loaded yet.', 'error');
  } else if (state.tsa.status === 'live' && state.weather.status === 'live') {
    const snapshotText = state.snapshots.status === 'ready' ? ` FAA + flight-weather snapshots loaded for ${Object.keys(state.snapshots.byCode).length} airports.` : ' Snapshot data is currently unavailable.';
    setBanner(`Board updated. ${roughCount} airport${roughCount === 1 ? '' : 's'} look rough and ${watchCount} more deserve a watch.${snapshotText}`, roughCount ? 'warning' : 'success');
  } else {
    setBanner('Some live sources are unavailable, so parts of the board may be stale or missing.', 'warning');
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

async function loadReference() {
  const data = await fetchJson(`${CONFIG.REFERENCE_URL}?t=${Date.now()}`);
  state.reference = Array.isArray(data) ? data : [];
}

async function fetchTsa() {
  try {
    const payload = await fetchJson(`${CONFIG.TSA_FEED_URL}?t=${Date.now()}`);
    state.tsa.meta = payload;
    state.tsa.byCode = Object.fromEntries((payload.airports || []).map((airport) => [airport.airport_code, airport]));
    state.failedAirports = Array.isArray(payload.failed_airports) ? payload.failed_airports : [];
    state.tsa.status = 'live';
    state.tsa.error = null;
  } catch (error) {
    console.error(error);
    state.tsa.status = 'offline';
    state.tsa.error = error.message;
  }
  renderAll();
}

function buildOpenMeteoUrl() {
  const latitudes = state.reference.map((airport) => airport.lat).join(',');
  const longitudes = state.reference.map((airport) => airport.lon).join(',');
  return `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitudes)}&longitude=${encodeURIComponent(longitudes)}&current=temperature_2m,weather_code,wind_speed_10m,visibility&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
}

async function fetchWeather() {
  if (!state.reference.length) return;
  try {
    const payload = await fetchJson(`${buildOpenMeteoUrl()}&t=${Date.now()}`);
    const results = Array.isArray(payload) ? payload : [payload];
    state.weather.byCode = Object.fromEntries(
      state.reference.map((airport, index) => [airport.iata, results[index] || null]),
    );
    state.weather.fetchedAt = new Date().toISOString();
    state.weather.status = 'live';
    state.weather.error = null;
  } catch (error) {
    console.error(error);
    state.weather.status = 'offline';
    state.weather.error = error.message;
  }
  renderAll();
}

async function fetchSnapshots() {
  try {
    const payload = await fetchJson(`${CONFIG.SNAPSHOT_URL}?t=${Date.now()}`);
    state.snapshots.meta = payload;
    state.snapshots.byCode = payload.airports || {};
    state.snapshots.status = 'ready';
    state.snapshots.error = null;
  } catch (error) {
    console.error(error);
    state.snapshots.status = 'offline';
    state.snapshots.error = error.message;
  }
  renderAll();
}

function attachEventHandlers() {
  elements.searchInput.addEventListener('input', (event) => {
    state.search = event.target.value;
    renderAll();
  });

  elements.categoryFilter.addEventListener('change', (event) => {
    state.category = event.target.value;
    renderAll();
  });

  elements.statusFilter.addEventListener('change', (event) => {
    state.statusFilter = event.target.value;
    renderAll();
  });

  elements.sortSelect.addEventListener('change', (event) => {
    state.sort = event.target.value;
    renderAll();
  });
}

async function init() {
  attachEventHandlers();
  try {
    await loadReference();
  } catch (error) {
    console.error(error);
    setBanner(`Could not load airport reference data. ${error.message}`, 'error');
    return;
  }

  await Promise.allSettled([fetchSnapshots(), fetchTsa(), fetchWeather()]);

  setInterval(fetchTsa, CONFIG.TSA_REFRESH_MS);
  setInterval(fetchWeather, CONFIG.WEATHER_REFRESH_MS);
  setInterval(fetchSnapshots, CONFIG.SNAPSHOT_REFRESH_MS);
}

init();
