/**
 * The rings' framing, shared by the WebGL scene, its SVG fallback and the DOM
 * overlay. No three.js here, so the overlay can import it without pulling the
 * 3D bundle into the page's first load.
 */
export const TAU = Math.PI * 2;
export const TOP = Math.PI / 2;
export const CAMERA_Z = 13;
export const FOV = 32;
/** Resting tilt of the rings about the x axis in the gauge, radians. */
export const GAUGE_TILT = 0.14;

/** Half the visible height at the rings' plane, in world units. */
export const HALF = Math.tan(((FOV / 2) * Math.PI) / 180) * CAMERA_Z;

/** Where the cap label sits, as fractions of the canvas square (0..1). */
export function capLabelPosition(cap: number, radius = 3.62): { left: number; top: number } {
  const a = TOP - cap * TAU;
  return {
    left: 0.5 + (Math.cos(a) * radius) / (2 * HALF),
    top: 0.5 - (Math.sin(a) * radius * Math.cos(GAUGE_TILT)) / (2 * HALF),
  };
}
