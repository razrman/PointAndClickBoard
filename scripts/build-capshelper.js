// Compiles native/capshelper (macOS only). Safe to skip elsewhere.
const { execFileSync } = require('child_process');
const path = require('path');
if (process.platform === 'darwin') {
  const dir = path.join(__dirname, '..', 'native');
  execFileSync('swiftc', ['-O', '-o', path.join(dir, 'capshelper'), path.join(dir, 'capshelper.swift')], { stdio: 'inherit' });
  execFileSync('codesign', ['--force', '--sign', '-', path.join(dir, 'capshelper')], { stdio: 'inherit' });
  console.log('built native/capshelper');
}
