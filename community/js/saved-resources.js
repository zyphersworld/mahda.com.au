// A small, device-local list of resource snapshots. No account, network calls,
// coordinates from geolocation, or unrelated browser data.
import { STATES, norm, safeUrl } from './config.js?v=5d2847941c';

export const SAVED_RESOURCES_KEY = 'mahda.map.savedResources.v1';
const VERSION = 1;
const text = (v) => typeof v === 'string' ? v.trim().slice(0, 4096) : '';
const identity = (v) => text(v).toLowerCase().replace(/\s+/g, ' ');

function point(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng } : null;
}

/** A stable key independent of ranking, distance, coordinates and metadata. */
export function savedResourceId(r) {
  return JSON.stringify([r.st, identity(r.lga), identity(r.town), identity(r.n)]);
}

/** Copy only public resource details, not the visitor's location or page state. */
export function resourceSnapshot(r, sel = {}) {
  if (!r || typeof r !== 'object') return null;
  const st = text(r.st || sel.st);
  const lga = text(r.lga || sel.lga);
  const n = text(r.n);
  if (!STATES.includes(st) || !lga || !n) return null;
  const item = {
    n, st, lga, town: text(r.town), townName: text(r.townName),
    cat: text(r.cat) || 'Place', what: text(r.what), ph: text(r.ph),
    u: safeUrl(text(r.u)), src: safeUrl(text(r.src)), unmapped: r.unmapped === true,
  };
  const districts = Array.isArray(r.districts) ? r.districts.map(text).filter(Boolean) : [];
  if (st === 'ACT' && sel.district && !districts.length) districts.push(text(sel.district));
  item.districts = [...new Set(districts)];
  const exact = point(r.lat, r.lng);
  if (exact) Object.assign(item, exact);
  else {
    const town = point(r.townLat, r.townLng);
    if (town && item.townName) { item.townLat = town.lat; item.townLng = town.lng; }
  }
  return item;
}

export function isInSavedScope(item, sel) {
  if (!sel || item.st !== sel.st || identity(item.lga) !== identity(sel.lga)) return false;
  if (sel.district) return item.districts.some((d) => norm(d) === norm(sel.district)) || norm(item.town) === norm(sel.district);
  if (!sel.town) return true;
  // Do not pass off a shire-wide contact as a particular town's resource.
  return norm(item.town) === norm(sel.town) || norm(item.townName) === norm(sel.town);
}

export function createSavedResources(storage = () => globalThis.localStorage) {
  let entries = new Map();
  let persistent = true;
  function reload() {
    try {
      const value = storage().getItem(SAVED_RESOURCES_KEY);
      const raw = value == null ? { version: VERSION, items: [] } : JSON.parse(value);
      if (!raw || raw.version !== VERSION || !Array.isArray(raw.items)) throw new Error('Invalid saved list');
      const next = new Map();
      for (const r of raw.items) {
        const item = resourceSnapshot(r);
        if (item) next.set(savedResourceId(item), item);
      }
      entries = next;
      persistent = true;
    } catch {
      persistent = false;
    }
  }
  function persist() {
    try {
      storage().setItem(SAVED_RESOURCES_KEY, JSON.stringify({ version: VERSION, items: [...entries.values()] }));
      persistent = true;
    } catch {
      // Private mode, disabled storage or quota: the current page still works.
      persistent = false;
    }
    return persistent;
  }
  reload();
  return {
    get persistent() { return persistent; },
    all() { return [...entries.values()]; },
    has(id) { return entries.has(id); },
    toggle(item) {
      const safe = resourceSnapshot(item);
      if (!safe) return { saved: false, persisted: false };
      const id = savedResourceId(safe);
      const saved = !entries.has(id);
      if (saved) entries.set(id, safe);
      else entries.delete(id);
      return { saved, persisted: persist() };
    },
    remove(id) {
      entries.delete(id);
      return persist();
    },
    reload,
  };
}
