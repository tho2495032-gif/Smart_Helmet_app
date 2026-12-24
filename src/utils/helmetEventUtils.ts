type RawLocation = {
  lat?: unknown;
  lng?: unknown;
  lon?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  valid?: unknown;
  gps_fix?: unknown;
  fix?: unknown;
  captured_at_ms?: unknown;
};

export type HelmetEventData = {
  type?: unknown;
  event?: unknown;
  event_name?: unknown;
  event_type?: unknown;
  name?: unknown;
  source_event?: unknown;
  action?: unknown;
  kind?: unknown;
  title?: unknown;
  code?: unknown;
  sensor?: unknown;
  gps_fix?: unknown;
  lat?: unknown;
  lng?: unknown;
  lon?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  timestamp?: unknown;
  occurred_at_ms?: unknown;
  received_at_ms?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  time_ms?: unknown;
  ts?: unknown;
  last_known_location?: RawLocation | null;
  gps?: RawLocation | null;
  location?: RawLocation | null;
  coords?: RawLocation | null;
  position?: RawLocation | null;
};

export type EventLocation = {
  lat: number;
  lng: number;
  isLastKnown: boolean;
  capturedAtMs?: number;
};

function normalizeEventText(event: HelmetEventData) {
  return [
    event.type,
    event.event,
    event.event_name,
    event.event_type,
    event.name,
    event.source_event,
    event.action,
    event.kind,
    event.title,
    event.code,
    event.sensor,
  ]
    .filter((value) => value != null)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function getEventDisplayName(event: HelmetEventData) {
  for (const value of [
    event.type,
    event.event,
    event.event_name,
    event.event_type,
    event.name,
    event.source_event,
    event.action,
    event.title,
  ]) {
    if (typeof value === 'string' || typeof value === 'number') {
      const name = String(value).trim();
      if (name) return name;
    }
  }
  return null;
}

export function isSosEvent(event: HelmetEventData) {
  return /(?:^|[_\W])SOS(?:[_\W]|$)/.test(normalizeEventText(event));
}

export function isMpuImpactEvent(event: HelmetEventData) {
  return /MPU\s*[-_]?\s*6050|IMU[_\s-]*IMPACT|FALL[_\s-]*CONFIRMED|ACCIDENT|IMPACT|FALL|TE\s*NGA|VA\s*DAP/.test(
    normalizeEventText(event),
  );
}

export function isCancelledEvent(event: HelmetEventData) {
  return /CANCEL(?:LED|ED)?|HUY/.test(normalizeEventText(event));
}

export function isAlcoholEvent(event: HelmetEventData) {
  return /MQ\s*[-_]?\s*3|ALCOHOL|NONG\s*DO\s*CON|CANH\s*BAO\s*CON/.test(
    normalizeEventText(event),
  );
}

function parseRawTimestampMs(rawValue: unknown): { ms: number; isEpoch: boolean } | null {
  if (rawValue == null || rawValue === '' || typeof rawValue === 'boolean') {
    return null;
  }

  let numericValue = Number(rawValue);
  if (!Number.isFinite(numericValue) && typeof rawValue === 'string') {
    const parsedDate = Date.parse(rawValue);
    if (Number.isFinite(parsedDate)) {
      numericValue = parsedDate;
    }
  }

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return null;
  }

  if (numericValue >= 1_000_000_000_000) {
    return { ms: numericValue, isEpoch: true };
  }
  if (numericValue >= 1_000_000_000) {
    return { ms: numericValue * 1000, isEpoch: true };
  }

  return { ms: numericValue * 1000, isEpoch: false };
}

export function eventTimestampMs(event: HelmetEventData, fallback = 0) {
  const candidates = [
    event.occurred_at_ms,
    event.timestamp,
    event.received_at_ms,
    event.created_at,
    event.updated_at,
    event.time_ms,
    event.ts,
    event.last_known_location?.captured_at_ms,
    event.gps?.captured_at_ms,
    event.location?.captured_at_ms,
  ];

  let relativeFallback: number | null = null;
  for (const candidate of candidates) {
    const parsed = parseRawTimestampMs(candidate);
    if (!parsed) continue;
    // Prefer real Unix epoch timestamps over zero or ESP32 uptime placeholders.
    if (parsed.isEpoch) return parsed.ms;
    if (relativeFallback === null) relativeFallback = parsed.ms;
  }

  return relativeFallback ?? fallback;
}

function isExplicitlyFalse(value: unknown) {
  return value === false || value === 0 || value === 'false' || value === '0';
}

function parseCoordinate(value: unknown): number | null {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseLocation(
  location: RawLocation | null | undefined,
  isLastKnown: boolean,
): EventLocation | null {
  if (!location || typeof location !== 'object' || isExplicitlyFalse(location.valid)) {
    return null;
  }

  const lat = parseCoordinate(location.lat ?? location.latitude);
  const lng = parseCoordinate(location.lng ?? location.lon ?? location.longitude);
  if (
    lat === null || lng === null ||
    Math.abs(lat) > 90 || Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }

  const locationIsLastKnown =
    isLastKnown || isExplicitlyFalse(location.gps_fix) || isExplicitlyFalse(location.fix);
  const capturedAt = parseRawTimestampMs(location.captured_at_ms);
  return {
    lat,
    lng,
    isLastKnown: locationIsLastKnown,
    ...(capturedAt ? { capturedAtMs: capturedAt.ms } : {}),
  };
}

export function getEventLocation(event: HelmetEventData): EventLocation | null {
  const gpsFixIsFalse = isExplicitlyFalse(event.gps_fix);
  const topLevelLocationInput: RawLocation = {
    lat: event.lat,
    lng: event.lng,
    lon: event.lon,
    latitude: event.latitude,
    longitude: event.longitude,
  };

  if (gpsFixIsFalse) {
    return (
      parseLocation(event.last_known_location, true) ??
      parseLocation(event.gps, true) ??
      parseLocation(event.location ?? event.coords ?? event.position, true) ??
      parseLocation(topLevelLocationInput, true)
    );
  }

  return (
    parseLocation(event.gps, false) ??
    parseLocation(event.location ?? event.coords ?? event.position, false) ??
    parseLocation(topLevelLocationInput, false) ??
    parseLocation(event.last_known_location, true)
  );
}
