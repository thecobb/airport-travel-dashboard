import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const referencePath = path.join(projectRoot, 'data', 'airport-reference.json');
const outputPath = path.join(projectRoot, 'data', 'airport-snapshots.json');

const reference = JSON.parse(await readFile(referencePath, 'utf8'));
const icaos = reference.map((airport) => airport.icao).join(',');
const iatas = reference.map((airport) => airport.iata);

const URLS = {
  metar: `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(icaos)}&format=json`,
  taf: `https://aviationweather.gov/api/data/taf?ids=${encodeURIComponent(icaos)}&format=json`,
  faa: 'https://nasstatus.faa.gov/api/airport-events',
};

async function safeFetchJson(url) {
  const startedAt = new Date().toISOString();
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return {
        ok: false,
        url,
        status: response.status,
        fetched_at: startedAt,
        error: `HTTP ${response.status}`,
        data: null,
      };
    }

    const data = await response.json();
    return {
      ok: true,
      url,
      status: response.status,
      fetched_at: startedAt,
      error: null,
      data,
    };
  } catch (error) {
    return {
      ok: false,
      url,
      status: null,
      fetched_at: startedAt,
      error: error.message,
      data: null,
    };
  }
}

function reduceTaf(taf) {
  if (!taf) return null;
  return {
    icaoId: taf.icaoId,
    issueTime: taf.issueTime,
    validTimeFrom: taf.validTimeFrom,
    validTimeTo: taf.validTimeTo,
    rawTAF: taf.rawTAF,
    name: taf.name,
  };
}

const [metarResult, tafResult, faaResult] = await Promise.all([
  safeFetchJson(URLS.metar),
  safeFetchJson(URLS.taf),
  safeFetchJson(URLS.faa),
]);

const metarByIcao = Object.fromEntries(((metarResult.data || [])).map((item) => [item.icaoId, item]));
const tafByIcao = Object.fromEntries(((tafResult.data || [])).map((item) => [item.icaoId, reduceTaf(item)]));
const faaByIata = Object.fromEntries(((faaResult.data || [])).map((item) => [item.airportId, item]));

const airports = Object.fromEntries(
  reference.map((airport) => [
    airport.iata,
    {
      metar: metarByIcao[airport.icao] || null,
      taf: tafByIcao[airport.icao] || null,
      faa: faaByIata[airport.iata] || null,
    },
  ]),
);

const output = {
  generated_at: new Date().toISOString(),
  tracked_airports: iatas,
  sources: {
    metar: {
      ...metarResult,
      data: undefined,
      records: Array.isArray(metarResult.data) ? metarResult.data.length : 0,
    },
    taf: {
      ...tafResult,
      data: undefined,
      records: Array.isArray(tafResult.data) ? tafResult.data.length : 0,
    },
    faa: {
      ...faaResult,
      data: undefined,
      records: Array.isArray(faaResult.data) ? faaResult.data.length : 0,
    },
  },
  airports,
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(output, null, 2));

console.log(`Wrote snapshot data to ${outputPath}`);
console.log(`METAR ok=${metarResult.ok} TAF ok=${tafResult.ok} FAA ok=${faaResult.ok}`);
