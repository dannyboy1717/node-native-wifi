// Runs before npm packs the package. npm silently leaves out missing files,
// so without this a package could be published without its addons.

const fs = require('fs');
const path = require('path');

const ADDONS = [
  'darwin-arm64/node-corewlan.node',
  'darwin-x64/node-corewlan.node'
];

const prebuilds = path.join(__dirname, '..', 'native', 'prebuilds');
const missing = ADDONS.filter(
  addon => !fs.existsSync(path.join(prebuilds, addon))
);

if (missing.length > 0) {
  console.error(
    `Missing prebuilt addons in native/prebuilds: ${missing.join(', ')}.\n` +
      'Run "npm run prebuilds" on a Mac first.'
  );
  process.exit(1);
}
