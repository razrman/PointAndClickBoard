'use strict';
// Synthetic window list used for the README screenshots (OSK_DEMO_WINDOWS=1), so published screenshots never
// contain anything from a real desktop. Thumbnails are generated SVG cards.
function card(bg, accent, lines) {
  const rows = lines.map((w, i) => '<rect x="16" y="' + (52 + i * 22) + '" width="' + w + '" height="10" rx="5" fill="' + accent + '" opacity="0.55"/>').join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">' +
    '<rect width="320" height="200" fill="' + bg + '"/><rect width="320" height="28" fill="#000" opacity="0.28"/>' +
    '<circle cx="14" cy="14" r="5" fill="#ff5f57"/><circle cx="30" cy="14" r="5" fill="#febc2e"/><circle cx="46" cy="14" r="5" fill="#28c840"/>' +
    rows + '</svg>';
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
function dot(color) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="' + color + '"/></svg>';
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
function demoWindows() {
  return [
    { id: 'window:1:0', app: 'Browser', title: 'Example Docs - Getting started', thumb: card('#1f3a5f', '#8fb8ff', [220, 260, 180, 240, 120]), icon: dot('#4285f4') },
    { id: 'window:2:0', app: 'Chat', title: 'Team channel', thumb: card('#3b2a50', '#d6a8ff', [150, 230, 190, 100, 210]), icon: dot('#9b59b6') },
    { id: 'window:3:0', app: 'Editor', title: 'notes.md - Project', thumb: card('#1e2b24', '#8fe0a8', [200, 140, 250, 170, 90]), icon: dot('#27ae60') },
    { id: 'window:4:0', app: 'Spreadsheet', title: 'Budget 2027', thumb: card('#2a3b2a', '#c8e68f', [260, 260, 260, 260, 260]), icon: dot('#16a085') },
    { id: 'window:5:0', app: 'Terminal', title: 'zsh - 80x24', thumb: card('#111318', '#7fd18b', [120, 200, 80, 170, 60]), icon: dot('#444a58') },
    { id: 'window:6:0', app: 'Text editor', title: 'Untitled', thumb: card('#3a3a2a', '#e6d98f', [90, 210, 160, 120, 200]), icon: dot('#e67e22') },
    { id: 'window:7:0', app: 'Settings', title: 'Display', thumb: card('#2b2d36', '#aab4d8', [180, 220, 140, 230, 110]), icon: dot('#7f8c8d') },
  ];
}
module.exports = { demoWindows };
