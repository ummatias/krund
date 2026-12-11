// Crosshair geometry, kept free of DOM so it can be tested.
export const CROSSHAIR = { minGap: 2, maxGap: 60, barLength: 6 };

/** Pixel distance from the screen centre to the inner end of each bar: the real spread cone plus the base gap. */
export function crosshairGap(spreadRad, fovDeg, viewportHeight) {
  const pxPerTan = viewportHeight / 2 / Math.tan((fovDeg * Math.PI) / 360);
  return Math.min(CROSSHAIR.maxGap, CROSSHAIR.minGap + Math.tan(Math.max(0, spreadRad)) * pxPerTan);
}
