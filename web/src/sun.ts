// Sub-solar point for the day/night terminator (low-precision solar ephemeris, good to a fraction of a degree).
const D2R = Math.PI / 180;
export function subsolar(ms: number): [number, number] {
  const n = ms / 864e5 + 2440587.5 - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360, gA = ((357.528 + 0.9856003 * n) % 360) * D2R;
  const lam = (L + 1.915 * Math.sin(gA) + 0.020 * Math.sin(2 * gA)) * D2R, eps = (23.439 - 0.0000004 * n) * D2R;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * D2R;
  const lon = ((((ra - gmst) / D2R) % 360) + 540) % 360 - 180;
  return [dec / D2R, lon];
}

/** Unit vector toward the Sun in the Earth-fixed frame used by the sim (x at 0°E, z north). */
export function sunVec(ms: number): [number, number, number] {
  const [la, lo] = subsolar(ms), a = la * D2R, b = lo * D2R;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}
const RE_KM = 6371;
/** True when point p (km, Earth-fixed) is in Earth's shadow (cylindrical umbra; atmosphere ignored). */
export function inShadow(p: ArrayLike<number>, su: ArrayLike<number>): boolean {
  const d = p[0] * su[0] + p[1] * su[1] + p[2] * su[2];
  if (d > 0) return false;
  return p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - d * d < RE_KM * RE_KM;
}
