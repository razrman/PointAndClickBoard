'use strict';
// Writes src/buildInfo.json with the build (release) date, shown on the About screen.
const fs = require('fs');
const path = require('path');
const d = new Date();
const pad = (n) => String(n).padStart(2, '0');
const releaseDate = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
fs.writeFileSync(path.join(__dirname, '..', 'src', 'buildInfo.json'), JSON.stringify({ releaseDate: releaseDate }, null, 2) + '\n');
console.log('build date', releaseDate);
