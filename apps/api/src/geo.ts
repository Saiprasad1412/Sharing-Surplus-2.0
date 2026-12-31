import { BadRequestException } from "@nestjs/common";
export function approximateLocation(lat?: number | null, lng?: number | null) {
  if (lat == null && lng == null) return { approxLat: null, approxLng: null };
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  )
    throw new BadRequestException(
      "Provide both valid latitude and longitude or neither.",
    );
  return {
    approxLat: Math.round(lat * 100) / 100,
    approxLng: Math.round(lng * 100) / 100,
  };
}
export function haversine(
  a: { approxLat: number | null; approxLng: number | null },
  b: { approxLat: number | null; approxLng: number | null },
): number | null {
  if (
    a.approxLat == null ||
    a.approxLng == null ||
    b.approxLat == null ||
    b.approxLng == null
  )
    return null;
  const r = (v: number) => (v * Math.PI) / 180;
  const dlat = r(b.approxLat - a.approxLat),
    dlng = r(b.approxLng - a.approxLng);
  const x =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(r(a.approxLat)) *
      Math.cos(r(b.approxLat)) *
      Math.sin(dlng / 2) ** 2;
  return Math.round(
    6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x))),
  );
}
