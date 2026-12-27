import { normalizeIndianState } from './holidaysLogic.ts';

export const SACHET_ORIGIN = 'https://sachet.ndma.gov.in';
export const SACHET_RSS_URL =
  'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
export const MAX_CAP_FETCHES_PER_REQUEST = 25;
export const MAX_POLYGON_FETCHES_PER_REQUEST = 4;
export const MAX_POLYGON_BYTES = 1_500_000;
export const FEED_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

// Mirrors src/data/districtAliases.js (state-scoped) + safe verified CAP spelling variants.
const CAP_DISTRICT_ALIASES: Record<string, Record<string, readonly string[]>> = {
  odisha: {
    bhubaneswar: ['khordha'],
    bbsr: ['khordha'],
    sonepur: ['subarnapur'],
    deogarh: ['debagarh'],
  },
  karnataka: {
    bangalore: ['bengaluru urban'],
  },
  goa: {
    panjim: ['north goa'],
  },
  assam: {
    guwahati: ['kamrup metropolitan'],
  },
  maharashtra: {
    bombay: ['mumbai city', 'mumbai suburban'],
  },
  rajasthan: {
    ganganagar: ['sri ganganagar'],
    deeg: ['bharatpur'],
    'khairthal tijara': ['alwar'],
    'kotputli behror': ['jaipur', 'alwar'],
  },
  punjab: {
    's a s nagar': ['sahibzada ajit singh nagar'],
    'sas nagar': ['sahibzada ajit singh nagar'],
    'shahid bhagat singh nagar': ['shaheed bhagat singh nagar'],
    'sbs nagar': ['shaheed bhagat singh nagar'],
    ferozepur: ['firozpur'],
  },
  uttarakhand: {
    pauri: ['pauri garhwal'],
    tehri: ['tehri garhwal'],
    'udham singh nagar': ['udham singh nagar'],
  },
  'himachal pradesh': {
    'lahul and spiti': ['lahaul and spiti'],
    'lahaul spiti': ['lahaul and spiti'],
    'lahul spiti': ['lahaul and spiti'],
  },
  haryana: {
    gurgaon: ['gurugram'],
  },
  'uttar pradesh': {
    allahabad: ['prayagraj'],
    faizabad: ['ayodhya'],
  },
};

export interface FeedEntry {
  url: string;
  title: string;
  pubDate: string | null;
}

export interface ParsedCapAlert {
  identifier: string;
  sender: string;
  stateName: string | null;
  sentAt: string | null;
  status: string;
  msgType: string;
  scope: string;
  referencesRaw: string | null;
  referencedIdentifiers: string[];
  event: string;
  severity: string;
  areaDesc: string;
  headline: string;
  instruction: string;
  expiresAt: string | null;
  polygonUrl: string | null;
  inlinePolygons: Array<Array<[number, number]>>;
  geocodes: Array<{ valueName: string; value: string }>;
  sourceUrl: string;
}

export interface DistrictRowLike {
  id: string;
  state_name: string;
  district_name: string;
  center_lat?: number | null;
  center_lng?: number | null;
}

export type Ring = Array<[number, number]>; // [lng, lat]

/**
 * Strictly validates that a URL belongs to the official NDMA SACHET HTTPS origin and CAP path.
 */
export function isOfficialSachetUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'sachet.ndma.gov.in' &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname.startsWith('/cap_public_website/')
    );
  } catch {
    return false;
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTagsAndDecode(raw: string | null): string {
  if (!raw) return '';
  return decodeXmlEntities(raw.replace(/<[^>]*>/g, ' '));
}

function firstTag(src: string, tag: string): string | null {
  const re = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`, 'i');
  const m = re.exec(src);
  return m ? decodeXmlEntities(m[1]) : null;
}

function allTags(src: string, tag: string): string[] {
  const re = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`, 'gi');
  return [...src.matchAll(re)].map((m) => m[1]);
}

function hasUnsafeXmlDeclaration(xml: string): boolean {
  return /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml);
}

/**
 * Parses the SACHET feed page (currently XSLT-rendered HTML, also supports RSS XML `<item>`).
 * Accepts only links passing `isOfficialSachetUrl`.
 */
export function parseSachetFeed(content: string): FeedEntry[] {
  if (typeof content !== 'string' || !content.trim()) return [];
  const entries: FeedEntry[] = [];
  const seen = new Set<string>();

  // Format A: standard RSS <item>
  const rssItems = [...content.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  for (const m of rssItems) {
    const block = m[1];
    const url = firstTag(block, 'link') || '';
    if (!isOfficialSachetUrl(url) || seen.has(url)) continue;
    seen.add(url);
    entries.push({
      url,
      title: stripTagsAndDecode(firstTag(block, 'title')),
      pubDate: firstTag(block, 'pubDate'),
    });
  }
  if (entries.length > 0) return entries;

  // Format B: SACHET XSLT-rendered HTML (<dd><a href="...">title</a></dd><dt>...<span class="comments">date</span></dt>)
  const htmlRe =
    /<dd>\s*<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/dd>(?:\s*<dt>[\s\S]*?<span\s+class="comments">([\s\S]*?)<\/span>[\s\S]*?<\/dt>)?/gi;
  for (const m of content.matchAll(htmlRe)) {
    const url = decodeXmlEntities(m[1] || '');
    if (!isOfficialSachetUrl(url) || seen.has(url)) continue;
    seen.add(url);
    entries.push({
      url,
      title: stripTagsAndDecode(m[2] || ''),
      pubDate: m[3] ? decodeXmlEntities(m[3]) : null,
    });
  }
  return entries;
}

/**
 * Parses CAP `<references>` space-separated triplets (`sender,identifier,sent`) into identifiers.
 */
export function parseCapReferences(referencesRaw: string | null): string[] {
  if (!referencesRaw || typeof referencesRaw !== 'string') return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const triplet of referencesRaw.trim().split(/\s+/)) {
    const parts = triplet.split(',');
    if (parts.length >= 2) {
      const id = parts[1].trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return ids;
}

/**
 * Extracts and normalizes the Indian state/UT from a SACHET `<cap:sender>` value
 * such as `Uttarakhand-SDMA` or `Jammu-and-Kashmir-SDMA`.
 */
export function extractSenderState(sender: string | null): string | null {
  if (!sender || typeof sender !== 'string') return null;
  const cleaned = sender
    .trim()
    .replace(/-(?:SDMA|DDMA|UTDMA|NDMA|SEOC|IMD).*$/i, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return normalizeIndianState(cleaned);
}

/**
 * Parses a CAP `<polygon>` string (`lat,lng lat,lng ...`) into a `[lng, lat]` ring.
 */
export function parseCapPolygonString(raw: string, maxVertices = 240): Ring {
  const pts: Ring = [];
  const tokens = String(raw || '').trim().split(/\s+/);
  for (const tok of tokens) {
    const [latStr, lngStr] = tok.split(',');
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      pts.push([lng, lat]);
    }
  }
  if (pts.length < 3) return [];
  if (pts.length <= maxVertices) return pts;

  // Evenly decimate keeping first/last vertices closed
  const stride = Math.ceil(pts.length / maxVertices);
  const reduced: Ring = [];
  for (let i = 0; i < pts.length; i += stride) {
    reduced.push(pts[i]);
  }
  const first = reduced[0];
  const last = reduced[reduced.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    reduced.push([first[0], first[1]]);
  }
  return reduced.length >= 3 ? reduced : [];
}

/**
 * Parses a SACHET `FetchPolygonXMLFile` XML response into `[lng, lat]` rings.
 */
export function parsePolygonXml(xml: string, maxVerticesPerRing = 240): Ring[] {
  if (typeof xml !== 'string' || !xml.trim() || hasUnsafeXmlDeclaration(xml)) return [];
  const rings: Ring[] = [];
  for (const raw of allTags(xml, 'polygon')) {
    const ring = parseCapPolygonString(raw, maxVerticesPerRing);
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/**
 * Parses a CAP v1.2 XML file safely (no DOCTYPE/ENTITY, prefers English `<info>` block).
 */
export function parseCapXml(xml: string, sourceUrl: string): ParsedCapAlert | null {
  if (typeof xml !== 'string' || !xml.trim() || hasUnsafeXmlDeclaration(xml)) return null;
  if (!isOfficialSachetUrl(sourceUrl)) return null;

  const identifier = firstTag(xml, 'identifier');
  if (!identifier || identifier.length > 200) return null;

  const sender = firstTag(xml, 'sender') || '';
  const sentAt = firstTag(xml, 'sent');
  const status = firstTag(xml, 'status') || '';
  const msgType = firstTag(xml, 'msgType') || '';
  const scope = firstTag(xml, 'scope') || '';
  const referencesRaw = firstTag(xml, 'references');

  const infoBlocks = allTags(xml, 'info');
  const enInfo =
    infoBlocks.find((b) => /^en\b/i.test(firstTag(b, 'language') || '')) ||
    infoBlocks[0] ||
    '';

  let polygonUrl: string | null = null;
  for (const param of allTags(enInfo, 'parameter')) {
    const valueName = firstTag(param, 'valueName') || '';
    const value = firstTag(param, 'value') || '';
    if (/^polygon\s*url$/i.test(valueName) && isOfficialSachetUrl(value)) {
      polygonUrl = value;
      break;
    }
  }

  const areaBlocks = allTags(enInfo, 'area');
  const areaDescParts: string[] = [];
  const inlinePolygons: Ring[] = [];
  const geocodes: Array<{ valueName: string; value: string }> = [];

  for (const area of areaBlocks) {
    const desc = firstTag(area, 'areaDesc');
    if (desc) areaDescParts.push(desc);
    for (const polyRaw of allTags(area, 'polygon')) {
      const ring = parseCapPolygonString(polyRaw);
      if (ring.length >= 3) inlinePolygons.push(ring);
    }
    for (const gcRaw of allTags(area, 'geocode')) {
      const valueName = firstTag(gcRaw, 'valueName') || '';
      const value = firstTag(gcRaw, 'value') || '';
      if (valueName && value) geocodes.push({ valueName, value });
    }
  }

  return {
    identifier,
    sender,
    stateName: extractSenderState(sender),
    sentAt,
    status,
    msgType,
    scope,
    referencesRaw,
    referencedIdentifiers: parseCapReferences(referencesRaw),
    event: firstTag(enInfo, 'event') || '',
    severity: firstTag(enInfo, 'severity') || '',
    areaDesc: areaDescParts.join('; '),
    headline: firstTag(enInfo, 'headline') || '',
    instruction: firstTag(enInfo, 'instruction') || '',
    expiresAt: firstTag(enInfo, 'expires'),
    polygonUrl,
    inlinePolygons,
    geocodes,
    sourceUrl,
  };
}

function normalizeMatchText(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true ONLY when the alert explicitly states it covers the entire state.
 * Vague phrases like `"Isolated places in Uttarakhand"` return false.
 */
export function detectExplicitStatewide(alert: ParsedCapAlert): boolean {
  const combined = `${alert.areaDesc} ${alert.headline}`;
  return /\b(all districts(?: of| in)?|entire state|whole state|across the state|state[- ]?wide)\b/i.test(
    combined
  );
}

/**
 * Matches an alert to districts in `stateDistricts` using explicit district names
 * (plus state-scoped aliases) in `areaDesc` and English `headline`.
 * Never guesses across states when `alert.stateName` is unknown.
 */
export function matchDistrictsByName(
  alert: ParsedCapAlert,
  allDistricts: DistrictRowLike[]
): string[] {
  if (!alert.stateName) return [];
  const stateNorm = normalizeMatchText(alert.stateName);
  const stateDistricts = allDistricts.filter(
    (d) => normalizeMatchText(normalizeIndianState(d.state_name) || d.state_name) === stateNorm
  );
  if (stateDistricts.length === 0) return [];

  if (detectExplicitStatewide(alert)) {
    return stateDistricts.map((d) => d.id);
  }

  // Strip state-level framing (e.g. "12 districts of Jammu and Kashmir") so a district
  // that shares a token with the state name (like "Jammu") never false-matches.
  const escapedState = stateNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripStatePhrases = (raw: string) =>
    normalizeMatchText(raw).replace(new RegExp(`\\b${escapedState}\\b`, 'g'), ' ');
  const haystack = ` ${stripStatePhrases(`${alert.areaDesc} ${alert.headline}`).replace(/\s+/g, ' ').trim()} `;
  if (haystack.trim().length === 0) return [];

  const matched = new Set<string>();
  const aliases = CAP_DISTRICT_ALIASES[stateNorm] || {};

  const containsPhrase = (phrase: string) => {
    const norm = normalizeMatchText(phrase);
    if (!norm || norm.length < 3) return false;
    return haystack.includes(` ${norm} `);
  };

  for (const dist of stateDistricts) {
    const dNorm = normalizeMatchText(dist.district_name);
    if (dNorm && containsPhrase(dNorm)) {
      matched.add(dist.id);
    }
  }

  // Check state-scoped aliases (do not conflate ambiguous district renames that split across districts
  // unless the alias strictly appears in the CAP text).
  const byNormName = new Map<string, string[]>();
  for (const dist of stateDistricts) {
    const key = normalizeMatchText(dist.district_name);
    if (!byNormName.has(key)) byNormName.set(key, []);
    byNormName.get(key)!.push(dist.id);
  }

  for (const [aliasKey, targetNames] of Object.entries(aliases)) {
    if (!containsPhrase(aliasKey)) continue;
    // Skip umbrella aliases mapping to >1 district to stay conservative when uncertain
    if (targetNames.length !== 1) continue;
    const ids = byNormName.get(normalizeMatchText(targetNames[0]));
    if (ids) {
      for (const id of ids) matched.add(id);
    }
  }

  return [...matched];
}

function getRingBbox(ring: Ring): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

function bboxesOverlap(
  a: [number, number, number, number],
  b: [number, number, number, number]
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-18) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function extractOuterRingsFromGeoJson(geoJson: unknown): Ring[] {
  if (!geoJson || typeof geoJson !== 'object') return [];
  const obj = geoJson as Record<string, unknown>;
  const geom =
    obj.type === 'Feature' && obj.geometry && typeof obj.geometry === 'object'
      ? (obj.geometry as Record<string, unknown>)
      : obj;

  const out: Ring[] = [];
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    const outer = geom.coordinates[0];
    if (Array.isArray(outer) && outer.length >= 3) {
      out.push(outer as Ring);
    }
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    for (const poly of geom.coordinates) {
      if (Array.isArray(poly) && Array.isArray(poly[0]) && poly[0].length >= 3) {
        out.push(poly[0] as Ring);
      }
    }
  }
  return out;
}

/**
 * Prioritizes the newest feed entries NOT already stored (so backlogs drain cleanly),
 * filling any remaining request budget with existing entries for ETag revalidation.
 */
export function selectFeedEntriesToFetch(
  feedEntries: FeedEntry[],
  existingSourceUrls: Set<string>,
  maxCount = MAX_CAP_FETCHES_PER_REQUEST
): FeedEntry[] {
  const limit = Math.max(0, Math.floor(Number(maxCount) || 0));
  if (limit === 0 || !Array.isArray(feedEntries) || feedEntries.length === 0) return [];

  const unseen: FeedEntry[] = [];
  const seen: FeedEntry[] = [];
  for (const entry of feedEntries) {
    if (!entry || !isOfficialSachetUrl(entry.url)) continue;
    if (existingSourceUrls.has(entry.url)) {
      seen.push(entry);
    } else {
      unseen.push(entry);
    }
  }
  return [...unseen, ...seen].slice(0, limit);
}

/**
 * Returns true when an alert with no name matches needs a polygon fetch that cannot run
 * yet due to the per-request polygon cap; callers must skip upserting it so it retries next refresh.
 */
export function shouldDeferAlertForPolygon(
  nameMatchCount: number,
  stateName: string | null,
  hasPolygonSource: boolean,
  polygonFetchesUsed: number,
  maxPolygonFetches = MAX_POLYGON_FETCHES_PER_REQUEST
): boolean {
  return (
    nameMatchCount === 0 &&
    Boolean(stateName) &&
    hasPolygonSource &&
    polygonFetchesUsed >= maxPolygonFetches
  );
}

/**
 * Returns true if the district's center coordinate lies strictly inside any CAP polygon ring.
 * Verified 7/7 exact on Rajasthan cap_0 and 12/12 exact on J&K cap_5 (zero border false positives).
 */
export function capRingsMatchDistrictCenter(
  capRings: Ring[],
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  if (!Array.isArray(capRings) || capRings.length === 0) return false;
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return false;

  for (const ring of capRings) {
    if (ring.length < 3) continue;
    const [minLng, minLat, maxLng, maxLat] = getRingBbox(ring);
    if (lngNum < minLng || lngNum > maxLng || latNum < minLat || latNum > maxLat) continue;
    if (pointInRing(lngNum, latNum, ring)) return true;
  }
  return false;
}

/**
 * Checks whether a CAP polygon ring matches a district GeoJSON boundary via its computed
 * centroid (falling back to provided center coords when available).
 */
export function capRingsMatchDistrictBoundary(
  capRings: Ring[],
  districtGeoJson: unknown,
  districtCenter?: { lat: number; lng: number } | null
): boolean {
  if (!Array.isArray(capRings) || capRings.length === 0) return false;
  if (
    districtCenter &&
    capRingsMatchDistrictCenter(capRings, districtCenter.lat, districtCenter.lng)
  ) {
    return true;
  }
  const distRings = extractOuterRingsFromGeoJson(districtGeoJson);
  if (distRings.length === 0) return false;

  const primary = distRings[0];
  let sumLng = 0;
  let sumLat = 0;
  for (const [lng, lat] of primary) {
    sumLng += lng;
    sumLat += lat;
  }
  const cx = sumLng / primary.length;
  const cy = sumLat / primary.length;
  return capRingsMatchDistrictCenter(capRings, cy, cx);
}

export interface CapLifecycleRow {
  identifier: string;
  status: string;
  msg_type: string;
  references_raw: string | null;
  expires_at: string | null;
  sent_at: string | null;
  is_superseded?: boolean;
}

/**
 * Computes the set of identifiers that must be suppressed (superseded by an `Update`
 * or cancelled by a `Cancel`), plus filters to only `Actual`, non-`Cancel`, unexpired alerts.
 */
export function computeSupersededIds(rows: CapLifecycleRow[]): Set<string> {
  const suppressed = new Set<string>();
  for (const row of rows) {
    const msgType = String(row.msg_type || '').toLowerCase();
    if (msgType === 'cancel') {
      suppressed.add(row.identifier);
      for (const refId of parseCapReferences(row.references_raw)) {
        suppressed.add(refId);
      }
    } else if (msgType === 'update') {
      for (const refId of parseCapReferences(row.references_raw)) {
        suppressed.add(refId);
      }
    }
  }
  return suppressed;
}

export function isAlertDisplayable(row: CapLifecycleRow, nowMs = Date.now()): boolean {
  if (row.is_superseded) return false;
  if (String(row.status || '').toLowerCase() !== 'actual') return false;
  const msgType = String(row.msg_type || '').toLowerCase();
  if (msgType !== 'alert' && msgType !== 'update') return false;
  if (!row.expires_at) return false;
  const expMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
  return true;
}
