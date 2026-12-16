export interface SolarPosition {
  elevationDeg: number;
  azimuthDeg: number;
}

/**
 * Solar time is used as game time; longitude and civil time zones are not modelled.
 * Declination follows NOAA's fractional-year approximation:
 * https://gml.noaa.gov/grad/solcalc/solareqns.PDF
 * Azimuth is measured clockwise from north.
 */
export function solarPosition(latDeg: number, dayOfYear: number, minuteOfDay: number): SolarPosition {
  const radians = Math.PI / 180;
  const latitude = latDeg * radians;
  const gamma = 2 * Math.PI / 365 * (dayOfYear - 1 + (minuteOfDay / 60 - 12) / 24);
  const declination = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const hourAngle = (minuteOfDay / 4 - 180) * radians;
  const sinElevation = Math.sin(latitude) * Math.sin(declination)
    + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle);
  const elevationDeg = Math.asin(Math.max(-1, Math.min(1, sinElevation))) / radians;
  const azimuthDeg = (Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude),
  ) / radians + 180 + 360) % 360;
  return { elevationDeg, azimuthDeg };
}
