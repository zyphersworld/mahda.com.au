// All road requests are scoped to the selected public town centre, never GPS.
export const VIC_TRAFFIC = 'https://transport.vic.gov.au/road-and-active-transport/victraffic';
export const ROAD_MAX_AGE = 15 * 60 * 1000;

export function roadScope(area, radius) {
  const [lat, lon] = area.centre;
  return {
    key: JSON.stringify([area.id, lat, lon, radius]),
    name: area.name.replace(/ and district$/, ''),
    lat, lon, radius,
  };
}

// Injectable fetch for offline tests. An older response cannot overwrite a
// later scope (even if the fetch implementation ignores AbortSignal).
export function createRoadMonitor({ api, getScope, onChange, fetchImpl = fetch, now = Date.now, timeoutMs = 15000 }) {
  let serial = 0, controller;
  let snapshot = null;
  const publish = (value) => { snapshot = value; onChange(value); };
  async function refresh() {
    if (!api) return;
    const scope = getScope(), request = ++serial;
    controller?.abort();
    const ctl = new AbortController();
    controller = ctl;
    const current = () => request === serial && scope.key === getScope().key;
    publish({ scope, status: 'loading', items: [], fetched: null });
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const url = new URL(api.replace(/\/+$/, '') + '/roads');
      url.search = new URLSearchParams({ lat: scope.lat.toFixed(4), lon: scope.lon.toFixed(4), r: String(scope.radius) });
      const response = await fetchImpl(url.href, { signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
      if (!response.ok) throw new Error('road request failed');
      const body = await response.json();
      const fetched = typeof body?.fetched === 'string' ? new Date(body.fetched) : null;
      const age = fetched ? now() - fetched.getTime() : NaN;
      if (!Array.isArray(body?.items) || !body.items.every(item => item && typeof item === 'object' && !Array.isArray(item)) ||
          !Number.isFinite(age) || age > ROAD_MAX_AGE || age < -5 * 60000 || ctl.signal.aborted)
        throw new Error('invalid or stale roads feed');
      if (current()) publish({ scope, status: 'ok', items: body.items, fetched });
    } catch {
      if (current()) publish({ scope, status: 'failed', items: [], fetched: null });
    } finally {
      clearTimeout(timer);
    }
  }
  return { refresh, get snapshot() { return snapshot; } };
}

export function roadSummary(snapshot, format, now = Date.now()) {
  if (!snapshot) return 'Road updates unavailable — check VicTraffic.';
  const { scope, status, items, fetched } = snapshot;
  const label = `within ${scope.radius} km of ${scope.name} town centre`;
  if (status === 'loading') return `Checking roads ${label}…`;
  if (status !== 'ok' || !fetched || now - fetched.getTime() > ROAD_MAX_AGE)
    return `Road updates unavailable ${label} — check VicTraffic.`;
  return items.length ? `Reported disruptions ${label} at ${format(fetched)}.`
    : `No unplanned disruptions reported ${label} in the roads feed from ${format(fetched)}. Check VicTraffic before travelling.`;
}
