type RawLocation = {
  lat?: unknown;
  lng?: unknown;
  lon?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  valid?: unknown;
  captured_at_ms?: unknown;
};

export type HelmetEventData = {
  type?: unknown;
  event?: unknown;
  event_name?: unknown;
  name?: unknown;
  source_event?: unknown;
  sensor?: unknown;
  gps_fix?: unknown;
  lat?: unknown;
  lng?: unknown;
  timestamp?: unknown;
  occurred_at_ms?: unknown;
  last_known_location?: RawLocation | null;
  gps?: RawLocation | null;
};

export type EventLocation = {
  lat: number;
  lng: number;
  isLastKnown: boolean;
  capturedAtMs?: number;
};

function normalizeEventText(event: HelmetEventData) {
  return [event.type, event.event, event.event_name, event.name, event.source_event, event.sensor]
    .filter((value) => value != null)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function getEventDisplayName(event: HelmetEventData) {
  for (const value of [event.type, event.event, event.event_name, event.name, event.source_event]) {
    if (typeof value === 'string' || typeof value === 'number') {
      const name = String(value).trim();
      if (name) return name;
    }
  }
  return null;
}

export function isSosEvent(event: HelmetEventData) {
  return /SOS(?:_|\b)/.test(normalizeEventText(event));
}

export function isMpuImpactEvent(event: HelmetEventData) {
  return /MPU\s*6050|IMU[_\s-]*IMPACT|FALL[_\s-]*CONFIRMED|IMPACT|FALL|TE\s*NGA|VA\s*DAP/.test(
    normalizeEventText(event),
  );
}

export function isAlcoholEvent(event: HelmetEventData) {
  return /MQ\s*[-_]?\s*3|ALCOHOL|NONG\s*DO\s*CON|CANH\s*BAO\s*CON/.test(
    normalizeEventText(event),
  );
}

export function eventTimestampMs(event: HelmetEventData, fallback = 0) {
  const rawTimestamp = Number(
    event.occurred_at_ms ?? event.timestamp ?? event.last_known_location?.captured_at_ms ?? fallback,
  );
  if (!Number.isFinite(rawTimestamp) || rawTimestamp <= 0) return fallback;
  return rawTimestamp < 1_000_000_000_000 ? rawTimestamp * 1000 : rawTimestamp;
}

function parseLocation(
  location: RawLocation | null | undefined,
  isLastKnown: boolean,
): EventLocation | null {
  if (!location || location.valid === false || location.valid === 0 || location.valid === 'false') {
    return null;
  }

  const lat = Number(location.lat ?? location.latitude);
  const lng = Number(location.lng ?? location.lon ?? location.longitude);
  if (
    !Number.isFinite(lat) || !Number.isFinite(lng) ||
    Math.abs(lat) > 90 || Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }

  const capturedAt = Number(location.captured_at_ms);
  return {
    lat,
    lng,
    isLastKnown,
    ...(Number.isFinite(capturedAt) && capturedAt > 0 ? { capturedAtMs: eventTimestampMs({ timestamp: capturedAt }) } : {}),
  };
}

export function getEventLocation(event: HelmetEventData): EventLocation | null {
  const lastKnownLocation = parseLocation(event.last_known_location, true);
  if (lastKnownLocation) return lastKnownLocation;

  const gpsFixIsFalse = event.gps_fix === false || event.gps_fix === 0 || event.gps_fix === 'false';
  const gpsLocation = parseLocation(event.gps, gpsFixIsFalse);
  if (gpsLocation) {
    return gpsLocation;
  }

  const topLevelLocation = parseLocation({ lat: event.lat, lng: event.lng }, gpsFixIsFalse);
  if (!topLevelLocation) return null;
  return topLevelLocation;
}
