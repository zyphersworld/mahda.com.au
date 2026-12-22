// Parse and filter VicEmergency GeoJSON. Pure functions so Node can test them
// without a browser. Geometry types: Point, Polygon, MultiPolygon, GeometryCollection.

import {
  VIC_BBOX, regionById, fireDistrictForLga, regionForLga, VICEMERGENCY_HOME,
} from './emergency-config.js?v=7213e407b7';

const WARNING_RANK = {
  'Emergency Warning': 0,
  'Watch and Act': 1,
  'Watch & Act': 1,
  Advice: 2,
  'Community Update': 3,
  'Community Information': 3,
};

const CLOSED_STATUS = new Set(['safe', 'complete', 'completed', 'patrolled']);

export function warningLevel(props) {
  const raw = String((props && (props.category1 || props.sourceTitle || props.name)) || '').trim();
  if (/emergency warning/i.test(raw)) return 'Emergency Warning';
  if (/watch\s*(and|&)\s*act/i.test(raw)) return 'Watch and Act';
  if (/^advice$/i.test(raw) || /\badvice\b/i.test(raw) && (props && props.feedType === 'warning')) return 'Advice';
  if (/community (update|information)/i.test(raw)) return 'Community Update';
  if (props && (props.category1 === 'Met' || /^warning$/i.test(String(props.status || '')))) return 'Advice';
  return '';
}

export function warningRank(level) {
  return Object.prototype.hasOwnProperty.call(WARNING_RANK, level) ? WARNING_RANK[level] : 9;
}

export function isWarningFeature(props) {
  if (!props) return false;
  if (props.feedType === 'warning' || warningLevel(props)) return true;
  return props.category1 === 'Met' || /^warning$/i.test(String(props.status || ''));
}

export function isTotalFireBan(props) {
  if (!props) return false;
  return props.category2 === 'Total Fire Ban' || /total fire ban/i.test(String(props.status || '')) || props.cssClass === 'tfb';
}

export function isBurnArea(props) {
  return !!(props && (props.feedType === 'burn-area' || props.category1 === 'Burn Area'));
}

export function isClosedIncident(props) {
  const status = String((props && props.status) || '').trim().toLowerCase();
  return CLOSED_STATUS.has(status);
}

export function isActiveIncident(props) {
  if (!props || isWarningFeature(props) || isTotalFireBan(props) || isBurnArea(props)) return false;
  if (props.feedType && props.feedType !== 'incident') return false;
  return !isClosedIncident(props);
}

function asNumberPair(coord) {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lng = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lng, lat];
}

export function walkGeometry(geom, visit) {
  if (!geom || !geom.type) return;
  if (geom.type === 'Point') {
    const p = asNumberPair(geom.coordinates);
    if (p) visit.point && visit.point(p[0], p[1]);
    return;
  }
  if (geom.type === 'MultiPoint') {
    for (const c of geom.coordinates || []) {
      const p = asNumberPair(c);
      if (p) visit.point && visit.point(p[0], p[1]);
    }
    return;
  }
  if (geom.type === 'LineString') {
    for (const c of geom.coordinates || []) {
      const p = asNumberPair(c);
      if (p) visit.point && visit.point(p[0], p[1]);
    }
    return;
  }
  if (geom.type === 'Polygon') {
    visit.polygon && visit.polygon(geom.coordinates || []);
    for (const ring of geom.coordinates || []) {
      for (const c of ring || []) {
        const p = asNumberPair(c);
        if (p) visit.point && visit.point(p[0], p[1]);
      }
    }
    return;
  }
  if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates || []) {
      visit.polygon && visit.polygon(poly || []);
      for (const ring of poly || []) {
        for (const c of ring || []) {
          const p = asNumberPair(c);
          if (p) visit.point && visit.point(p[0], p[1]);
        }
      }
    }
    return;
  }
  if (geom.type === 'GeometryCollection') {
    for (const child of geom.geometries || []) walkGeometry(child, visit);
  }
}

export function geometryBbox(geom) {
  let west = Infinity; let south = Infinity; let east = -Infinity; let north = -Infinity;
  let n = 0;
  walkGeometry(geom, {
    point(lng, lat) {
      n += 1;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    },
  });
  return n ? [west, south, east, north] : null;
}

export function geometryCenter(geom) {
  const box = geometryBbox(geom);
  if (!box) return null;
  return { lng: (box[0] + box[2]) / 2, lat: (box[1] + box[3]) / 2, bbox: box };
}

export function bboxIntersects(a, b) {
  if (!a || !b) return false;
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function pointInBbox(lng, lat, bbox) {
  return !!(bbox && lng >= bbox[0] && lng <= bbox[2] && lat >= bbox[1] && lat <= bbox[3]);
}

function normText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function textMentions(hay, needles) {
  const h = ` ${normText(hay)} `;
  if (!h.trim()) return false;
  for (const n of needles || []) {
    const needle = normText(n);
    if (needle && h.includes(` ${needle} `)) return true;
  }
  return false;
}

export function featureInBbox(feature, bbox) {
  if (!bbox) return false;
  const geom = feature && feature.geometry;
  let hit = false;
  walkGeometry(geom, {
    point(lng, lat) { if (pointInBbox(lng, lat, bbox)) hit = true; },
  });
  if (hit) return true;
  const gb = geometryBbox(geom);
  return bboxIntersects(gb, bbox);
}

function locationBlob(props) {
  return [props.location, props.sourceTitle, props.name, props.webHeadline, props.text]
    .filter(Boolean).join(' ');
}

export function featureInRegion(feature, region) {
  if (!feature || !region) return false;
  const props = feature.properties || {};
  if (props.statewide === 'Y' || props.statewide === true) return true;
  if (region.fireDistrict && isTotalFireBan(props) && textMentions(locationBlob(props), [region.fireDistrict])) return true;
  if (featureInBbox(feature, region.bbox)) return true;
  const names = [...(region.places || []), ...(region.lgas || []), region.fireDistrict].filter(Boolean);
  return textMentions(locationBlob(props), names);
}

export function featureInMapScope(feature, scope) {
  const props = feature.properties || {};
  if (props.statewide === 'Y' || props.statewide === true) return true;
  if (scope.bbox && featureInBbox(feature, scope.bbox)) return true;
  const names = [];
  if (scope.town) names.push(scope.town);
  if (scope.lga) names.push(scope.lga);
  if (scope.district) names.push(scope.district);
  if (scope.fireDistrict) names.push(scope.fireDistrict);
  return textMentions(locationBlob(props), names);
}

export function officialItemUrl(props) {
  // Other states' items carry their agency's own page, checked when the feed was read.
  if (props && props.state && props.state !== 'VIC' && /^https:\/\//.test(String(props.url || ''))) return props.url;
  const id = props && (props.sourceId || props.id);
  if (props && props.feedType === 'warning' && id != null && String(id).match(/^\d+$/)) {
    return `https://www.emergency.vic.gov.au/respond/#/warning/${encodeURIComponent(id)}`;
  }
  return VICEMERGENCY_HOME;
}

// Some feed rows start their place with "Unknown -"; drop that so the place reads cleanly.
export function cleanPlace(v) {
  return String(v || '').replace(/^\s*unknown\s*-?\s*,?\s*/i, '').trim();
}

function itemTitle(props, level) {
  if (level) {
    const kind = props.category2 || props.cap && props.cap.event || '';
    return [level, kind].filter(Boolean).join(' · ');
  }
  const sourceTitle = String(props.sourceTitle || '').trim();
  if (sourceTitle && !/^(undefined|unknown)\b/i.test(sourceTitle)) return sourceTitle;
  const place = cleanPlace(props.location);
  const kind = props.category2 || props.category1 || 'Incident';
  return place ? `${kind} near ${place}` : kind;
}

export function normaliseFeature(feature, index) {
  const props = (feature && feature.properties) || {};
  const level = warningLevel(props);
  const warning = isWarningFeature(props);
  const tfb = isTotalFireBan(props);
  const incident = !warning && !tfb && !isBurnArea(props);
  const center = geometryCenter(feature && feature.geometry);
  const related = Array.isArray(props.incidentFeatures) ? props.incidentFeatures : [];
  const relatedStatus = related.map((row) => row && row.properties && row.properties.status).filter(Boolean);
  return {
    id: String(props.id != null ? props.id : `row-${index}`),
    sourceId: props.sourceId != null ? String(props.sourceId) : '',
    feedType: props.feedType || (warning ? 'warning' : 'incident'),
    kind: tfb ? 'tfb' : warning ? 'warning' : 'incident',
    level: level || (warning ? String(props.category1 || 'Advice') : ''),
    rank: warning ? warningRank(level || props.category1) : 10,
    title: itemTitle(props, level),
    category1: props.category1 || '',
    category2: props.category2 || '',
    location: cleanPlace(props.location),
    status: props.status || '',
    action: props.action || '',
    created: props.created || '',
    updated: props.updated || props.created || '',
    text: typeof props.text === 'string' ? props.text : '',
    statewide: props.statewide === 'Y',
    active: warning || tfb || isActiveIncident(props),
    relatedStatus: relatedStatus[0] || '',
    url: officialItemUrl(props),
    geometry: feature && feature.geometry || null,
    center,
    raw: props,
  };
}

export function parseFeed(geojson) {
  const features = (geojson && geojson.features) || [];
  const collection = (geojson && geojson.properties) || {};
  const conditions = collection.conditions || {};
  const items = [];
  for (let i = 0; i < features.length; i++) {
    const props = (features[i] && features[i].properties) || {};
    if (isBurnArea(props)) continue;
    items.push(normaliseFeature(features[i], i));
  }
  items.sort((a, b) => a.rank - b.rank || String(b.updated).localeCompare(String(a.updated)));
  return {
    lastUpdated: collection.lastUpdated || '',
    conditions: {
      fdr: conditions.fdr || {},
      tfb: conditions.tfb || {},
    },
    items,
    features,
  };
}

function itemInScope(item, scope) {
  const feature = { geometry: item.geometry, properties: item.raw };
  if (!scope || scope.kind === 'vic') return true;
  if (scope.kind === 'map') return featureInMapScope(feature, scope);
  return featureInRegion(feature, scope.region || regionById('sw-vic'));
}

export function fdrIsSevere(rating) {
  return /^(extreme|catastrophic)$/i.test(String(rating || '').trim());
}

export function tfbInForce(value) {
  return /^yes\b/i.test(String(value || '')) || /total fire ban in force/i.test(String(value || ''));
}

export function conditionsForDistricts(conditions, districts) {
  const fdr = (conditions && conditions.fdr) || {};
  const tfb = (conditions && conditions.tfb) || {};
  // An empty list means "no Victorian fire district here" (a shire in another state),
  // not "all of them". Only a missing list falls back to every district.
  const names = Array.isArray(districts) ? districts : Object.keys(fdr);
  const rows = names.map((name) => ({
    district: name,
    fdr: fdr[name] || '',
    tfb: tfb[name] || '',
    severe: fdrIsSevere(fdr[name]),
    ban: tfbInForce(tfb[name]),
  }));
  const lead = rows.slice().sort((a, b) => Number(b.severe || b.ban) - Number(a.severe || a.ban))[0] || null;
  return {
    rows,
    lead,
    severe: rows.some((r) => r.severe),
    ban: rows.some((r) => r.ban),
  };
}

export function filterScope(parsed, scope) {
  const items = (parsed.items || []).filter((item) => itemInScope(item, scope));
  const warnings = items.filter((i) => i.kind === 'warning');
  const incidents = items.filter((i) => i.kind === 'incident' && i.active);
  const districts = scope && scope.districts
    ? scope.districts
    : scope && scope.kind === 'vic'
      ? Object.keys((parsed.conditions && parsed.conditions.fdr) || {})
      : scope && scope.kind === 'map' && scope.lga
        ? [fireDistrictForLga(scope.lga)].filter(Boolean)
        : [(scope && scope.region && scope.region.fireDistrict) || 'South West'].filter(Boolean);
  const fire = conditionsForDistricts(parsed.conditions, districts);
  const leadWarning = warnings.slice().sort((a, b) => a.rank - b.rank)[0] || null;
  const leadIncident = incidents[0] || items.find((i) => i.kind === 'incident') || null;
  const alert = !!(leadWarning || incidents.length || fire.severe || fire.ban);
  return {
    items,
    warnings,
    incidents,
    fire,
    leadWarning,
    leadIncident,
    alert,
    warningCount: warnings.length,
    incidentCount: incidents.length,
  };
}

export function melbourneStamp(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-AU', {
      timeZone: 'Australia/Melbourne',
      weekday: 'short', day: 'numeric', month: 'short',
      hour: 'numeric', minute: '2-digit', hour12: true,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatFeedTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return melbourneStamp(d);
}
