import { haversineKm } from './geoHelpers.js';
import defaultMegaEvents from '../data/mega-events.json' with { type: 'json' };

export const MEGA_EVENTS = Array.isArray(defaultMegaEvents) ? defaultMegaEvents : [];

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EVENT_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function parseIsoDateUtcMs(dateStr) {
  const match = ISO_DATE_RE.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function validateZoneEntry(entry, label, errors) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (typeof entry.name !== 'string' || !entry.name.trim()) {
    errors.push(`${label}.name must be a non-empty string`);
  }
  const lat = entry.lat;
  const lng = entry.lng;
  const radius = entry.radius_km;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.push(`${label}.lat must be a finite number between -90 and 90`);
  }
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.push(`${label}.lng must be a finite number between -180 and 180`);
  }
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0 || radius > 50) {
    errors.push(`${label}.radius_km must be a positive finite number <= 50`);
  }
}

/**
 * Validates the mega-events schema. Returns `{ valid, errors }`.
 */
export function validateMegaEvents(events) {
  const errors = [];
  if (!Array.isArray(events)) {
    return { valid: false, errors: ['mega-events must be an array'] };
  }

  const seenIds = new Set();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const prefix = `events[${i}]`;
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }

    const id = typeof ev.id === 'string' ? ev.id.trim() : '';
    if (!id || id.length > 100 || !EVENT_ID_RE.test(id)) {
      errors.push(`${prefix}.id must be a lowercase hyphenated slug (<= 100 chars)`);
    } else if (seenIds.has(id)) {
      errors.push(`${prefix}.id "${id}" is duplicated`);
    } else {
      seenIds.add(id);
    }

    if (typeof ev.name !== 'string' || !ev.name.trim()) {
      errors.push(`${prefix}.name must be a non-empty string`);
    }

    const startMs = parseIsoDateUtcMs(ev.start_date);
    const endMs = parseIsoDateUtcMs(ev.end_date);
    if (startMs === null) {
      errors.push(`${prefix}.start_date must be a valid YYYY-MM-DD date`);
    }
    if (endMs === null) {
      errors.push(`${prefix}.end_date must be a valid YYYY-MM-DD date`);
    }
    if (startMs !== null && endMs !== null && endMs < startMs) {
      errors.push(`${prefix}.end_date must be on or after start_date`);
    }

    if (
      typeof ev.return_days !== 'number' ||
      !Number.isInteger(ev.return_days) ||
      ev.return_days < 0 ||
      ev.return_days > 30
    ) {
      errors.push(`${prefix}.return_days must be an integer between 0 and 30`);
    }

    try {
      const parsed = new URL(String(ev.source_url || ''));
      if (parsed.protocol !== 'https:') {
        errors.push(`${prefix}.source_url must use https://`);
      }
    } catch {
      errors.push(`${prefix}.source_url must be a valid https:// URL`);
    }

    if (!Array.isArray(ev.venues)) {
      errors.push(`${prefix}.venues must be an array`);
    } else {
      ev.venues.forEach((zone, zIdx) => validateZoneEntry(zone, `${prefix}.venues[${zIdx}]`, errors));
    }

    if (!Array.isArray(ev.route_hubs)) {
      errors.push(`${prefix}.route_hubs must be an array`);
    } else {
      ev.route_hubs.forEach((zone, zIdx) =>
        validateZoneEntry(zone, `${prefix}.route_hubs[${zIdx}]`, errors)
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

function isWithinAnyZone(lat, lng, zones) {
  if (!Array.isArray(zones)) return false;
  for (const zone of zones) {
    if (!zone) continue;
    const zLat = Number(zone.lat);
    const zLng = Number(zone.lng);
    const radiusKm = Number(zone.radius_km);
    if (!Number.isFinite(zLat) || !Number.isFinite(zLng) || !Number.isFinite(radiusKm) || radiusKm <= 0) {
      continue;
    }
    const distKm = haversineKm(lat, lng, zLat, zLng);
    if (Number.isFinite(distKm) && distKm <= radiusKm) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the strongest mega-event effect for a spot on `selectedDate` (YYYY-MM-DD).
 * Venue match on event dates (rank 3: Super Packed, max score) beats route hub on event
 * dates (rank 2: x1.4), which beats route hub on return_days (rank 1: x1.3).
 */
export function resolveMegaEventEffect(spot, selectedDate, events = MEGA_EVENTS) {
  if (!spot || !Array.isArray(events) || events.length === 0) return null;
  if (spot.lat === null || spot.lat === undefined || spot.lat === '') return null;
  if (spot.lng === null || spot.lng === undefined || spot.lng === '') return null;
  const lat = Number(spot.lat);
  const lng = Number(spot.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const selectedMs = parseIsoDateUtcMs(selectedDate);
  if (selectedMs === null) return null;

  let best = null;

  for (const ev of events) {
    if (!ev || !ev.id) continue;
    const startMs = parseIsoDateUtcMs(ev.start_date);
    const endMs = parseIsoDateUtcMs(ev.end_date);
    if (startMs === null || endMs === null || endMs < startMs) continue;

    const returnDays = Number.isInteger(ev.return_days) && ev.return_days > 0 ? ev.return_days : 0;
    const inEventDates = selectedMs >= startMs && selectedMs <= endMs;
    const inReturnDays =
      returnDays > 0 && selectedMs > endMs && selectedMs <= endMs + returnDays * DAY_MS;

    if (!inEventDates && !inReturnDays) continue;

    let candidate = null;
    if (inEventDates && isWithinAnyZone(lat, lng, ev.venues)) {
      candidate = {
        id: String(ev.id),
        name: String(ev.name || ev.id),
        kind: 'venue',
        rank: 3,
        isSuperPacked: true,
        multiplier: null,
      };
    } else if (inEventDates && isWithinAnyZone(lat, lng, ev.route_hubs)) {
      candidate = {
        id: String(ev.id),
        name: String(ev.name || ev.id),
        kind: 'hub_event',
        rank: 2,
        isSuperPacked: false,
        multiplier: 1.4,
      };
    } else if (inReturnDays && isWithinAnyZone(lat, lng, ev.route_hubs)) {
      candidate = {
        id: String(ev.id),
        name: String(ev.name || ev.id),
        kind: 'hub_return',
        rank: 1,
        isSuperPacked: false,
        multiplier: 1.3,
      };
    }

    if (!candidate) continue;
    if (
      !best ||
      candidate.rank > best.rank ||
      (candidate.rank === best.rank && candidate.id.localeCompare(best.id) < 0)
    ) {
      best = candidate;
    }
  }

  return best;
}
