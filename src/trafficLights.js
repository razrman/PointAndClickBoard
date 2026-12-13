'use strict';
// Mac window dots (traffic lights) drawn in the renderer: pure helpers, unit tested.

// The dots are shown only on the Mac layout (macOS, or OSK_LAYOUT=mac).
function showTrafficLights(layoutStyle) {
  return layoutStyle === 'mac';
}

const round2 = (n) => Math.round(n * 100) / 100;

// Zoom (green dot, and the Zoom menu item): the keyboard spans the FULL width of the current display's
// work area, docked at the bottom, with a height of 1/3 of the work area's height. Proportions are not
// kept: the keys stretch horizontally to fill the width.
// Returns the bounds plus the vertical scale (CSS zoom) that makes the layout fill the height. The
// renderer lays the content out at width / vscale CSS px, so it fills the full width after zooming.
function zoomBounds(cur, mode, baseSize, wa) {
  const b = baseSize(mode);
  const width = Math.round(wa.width);
  const height = Math.max(1, Math.round(wa.height / 3));
  const vscale = Math.max(0.1, height / b.height);
  return {
    bounds: { x: Math.round(wa.x), y: Math.round(wa.y + wa.height - height), width: width, height: height },
    scale: round2(vscale),
    vscale: vscale,
    layoutWidth: width / vscale,
  };
}

module.exports = { showTrafficLights, zoomBounds };
