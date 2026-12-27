// Runs before npm packs the package. npm silently leaves out missing files,
// so without this a package could be published without its addons.

const fs = require('fs');
const path = require('path');
const { PREBUILDS } = require('./prebuild');

const missing = PREBUILDS.map(
  ({ platform, arch, name }) => `${platform}-${arch}/${name}.node`
).filter(
  file =>
    !fs.existsSync(path.join(__dirname, '..', 'native', 'prebuilds', file))
);

if (missing.length > 0) {
  console.error(
    `Missing prebuilt addons in native/prebuilds: ${missing.join(', ')}.\n` +
      'Each system builds its own with "npm run prebuilds". To get them all, ' +
      'download the package that CI builds.'
  );
  process.exit(1);
}
