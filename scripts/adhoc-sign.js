// afterPack hook: ad-hoc sign the macOS app (identity "-"). There is no Apple Developer ID, but macOS privacy
// permissions (Screen Recording, Accessibility) are tied to the app's code signature, so the bundle must be signed
// for them to stick to "On-Screen Keyboard" itself instead of whatever launched it.
'use strict';
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const appName = context.packager.appInfo.productFilename + '.app';
  const appPath = path.join(context.appOutDir, appName);
  if (!fs.existsSync(appPath)) throw new Error('app not found for signing: ' + appPath);
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--identifier', context.packager.appInfo.id, appPath], { stdio: 'inherit' });
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
  console.log('  • ad-hoc signed', appName);
};
