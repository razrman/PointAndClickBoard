'use strict';
// Mac window dots (traffic lights) drawn in the renderer: pure helpers, unit tested.

// The dots are shown only on the Mac layout (macOS, or OSK_LAYOUT=mac).
function showTrafficLights(layoutStyle) {
  return layoutStyle === 'mac';
}

const round2 = (n) => Math.round(n * 100) / 100;

// Zoom (green dot): stretch the window to the full width of the work area, keeping the layout's aspect ratio
// and scaling the keys with it. If that would make it taller than the work area, fit the height instead.
// Not clamped to the normal MAX_SCALE, so wide displays really get the full width. Result is placed at the
// left edge of the work area, bottom edge kept where it was (clamped into the work area).
function zoomBounds(cur, mode, baseSize, wa) {
  const b = baseSize(mode);
  let scale = wa.width / b.width;
  if (b.height * scale > wa.height) scale = wa.height / b.height;
  scale = Math.max(0.1, scale);
  const width = Math.min(wa.width, Math.round(b.width * scale));
  const height = Math.min(wa.height, Math.round(b.height * scale));
  let y = cur.y + cur.height - height;
  if (y + height > wa.y + wa.height) y = wa.y + wa.height - height;
  if (y < wa.y) y = wa.y;
  return { bounds: { x: wa.x, y: Math.round(y), width: width, height: height }, scale: round2(scale) };
}

module.exports = { showTrafficLights, zoomBounds };
