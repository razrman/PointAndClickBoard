// afterPack hook: sign the macOS app. There is no Apple Developer ID.
//
// macOS privacy permissions (Accessibility, Screen Recording, Input Monitoring) are tied to the app's code
// signature. With an ad-hoc signature ("-") the designated requirement is the cdhash, which changes on every
// build, so permissions stop matching after each update. If the self-signed "OSK Local Signing" code-signing
// identity exists in the login keychain, the app and every nested binary are signed with it instead: the
// designated requirement then depends on the bundle id and the certificate, so it stays the same across builds
// and granted permissions carry over. Without that identity the hook falls back to ad-hoc signing.
// See README "Stable local signing on macOS".
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const IDENTITY_NAME = process.env.OSK_SIGN_IDENTITY_NAME || 'OSK Local Signing';

// Returns the SHA-1 of the identity, or null. Untrusted self-signed identities are listed too (no -v), and
// codesign can sign with them by SHA-1 even though they are not trusted.
function findIdentity() {
  if (process.env.OSK_SIGN_IDENTITY === 'adhoc' || process.env.OSK_SIGN_IDENTITY === '-') return null;
  if (process.env.OSK_SIGN_IDENTITY) return process.env.OSK_SIGN_IDENTITY;
  let out = '';
  try {
    out = execFileSync('/usr/bin/security', ['find-identity', '-p', 'codesigning'], { encoding: 'utf8' });
  } catch (e) {
    return null;
  }
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*\d+\)\s+([0-9A-F]{40})\s+"([^"]+)"/);
    if (m && m[2] === IDENTITY_NAME) return m[1];
  }
  return null;
}

function isMachO(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    const magic = buf.readUInt32BE(0);
    return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca].includes(magic);
  } catch (e) {
    return false;
  }
}

// Collects every Mach-O file and every nested bundle (.app / .framework) inside the app.
function collect(appPath) {
  const machO = [];
  const bundles = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (/\.(app|framework)$/.test(name)) bundles.push(p);
        walk(p);
      } else if (st.isFile() && isMachO(p)) {
        machO.push(p);
      }
    }
  };
  walk(appPath);
  return { machO, bundles };
}

const depth = (p) => p.split(path.sep).length;

function sign(identity, target, extra = []) {
  execFileSync('/usr/bin/codesign', ['--force', '--sign', identity, ...extra, target], { stdio: 'inherit' });
}

exports.findIdentity = findIdentity;

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const appName = context.packager.appInfo.productFilename + '.app';
  const appPath = path.join(context.appOutDir, appName);
  if (!fs.existsSync(appPath)) throw new Error('app not found for signing: ' + appPath);
  const id = context.packager.appInfo.id;
  const identity = findIdentity();

  if (!identity) {
    sign('-', appPath, ['--deep', '--identifier', id]);
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
    console.log('  • ad-hoc signed', appName, '(no "' + IDENTITY_NAME + '" identity found)');
    return;
  }

  // Inside-out: loose Mach-O files first, then nested bundles deepest first, then the app itself.
  const { machO, bundles } = collect(appPath);
  for (const f of machO) sign(identity, f);
  bundles.sort((a, b) => depth(b) - depth(a));
  for (const b of bundles) sign(identity, b);
  sign(identity, appPath, ['--identifier', id]);

  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
  const dr = spawnSync('/usr/bin/codesign', ['-d', '-r-', appPath], { encoding: 'utf8' });
  console.log('  • signed', appName, 'with "' + IDENTITY_NAME + '" (' + identity + '):',
    machO.length, 'Mach-O files,', bundles.length, 'nested bundles');
  console.log('  •', String(dr.stdout + dr.stderr).trim().split('\n').pop());
};
