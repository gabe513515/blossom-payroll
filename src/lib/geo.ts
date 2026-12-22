const EARTH_METERS = 6_371_000;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type WorksitePoint = {
  id: number;
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type GeofenceResult = {
  inside: boolean;
  worksiteId: number | null;
  distanceMeters: number | null;
  lowAccuracy: boolean;
};

export function evaluateGeofence(
  latitude: number,
  longitude: number,
  accuracyMeters: number | null,
  worksites: WorksitePoint[],
  accuracyThreshold: number,
): GeofenceResult {
  const lowAccuracy = accuracyMeters != null && accuracyMeters > accuracyThreshold;
  if (worksites.length === 0) {
    return { inside: true, worksiteId: null, distanceMeters: null, lowAccuracy };
  }
  let best: { id: number; distance: number; radius: number } | null = null;
  for (const site of worksites) {
    const distance = haversineMeters(latitude, longitude, site.latitude, site.longitude);
    if (!best || distance < best.distance) {
      best = { id: site.id, distance, radius: site.radiusMeters };
    }
  }
  if (!best) return { inside: false, worksiteId: null, distanceMeters: null, lowAccuracy };
  return {
    inside: best.distance <= best.radius,
    worksiteId: best.id,
    distanceMeters: Math.round(best.distance),
    lowAccuracy,
  };
}

export function parseCoordinate(value: unknown, label: string, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} is invalid.`);
  }
  return parsed;
}
