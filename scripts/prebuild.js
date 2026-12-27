// Builds the addons that go in the package, for every processor type of the
// system it runs on. CI runs it on a Mac and on Windows and packs the results
// together.

const path = require('path');

const PREBUILDS = [
  { platform: 'darwin', arch: 'arm64', name: 'node-corewlan' },
  { platform: 'darwin', arch: 'x64', name: 'node-corewlan' },
  { platform: 'win32', arch: 'x64', name: 'node-wlanapi' },
  // Node.js has no Windows ARM version before 20
  { platform: 'win32', arch: 'arm64', name: 'node-wlanapi', target: '20.0.0' }
];

// The oldest supported version, so newer ones work too
const DEFAULT_TARGET = '18.20.8';

const build = ({ arch, name, target = DEFAULT_TARGET }) =>
  new Promise((resolve, reject) => {
    const prebuildify = require('prebuildify');
    prebuildify(
      {
        cwd: path.join(__dirname, '..', 'native'),
        arch,
        name,
        napi: true,
        strip: true,
        targets: [target]
      },
      error => (error ? reject(error) : resolve())
    );
  });

const main = async () => {
  const wanted = PREBUILDS.filter(
    ({ platform }) => platform === process.platform
  );
  if (wanted.length === 0) {
    throw new Error(`There is no addon for ${process.platform}`);
  }
  // One at a time: they share native/build
  for (const prebuild of wanted) await build(prebuild);
};

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { PREBUILDS };
