// Makes a folder that tests the packed package on another computer:
//   node scripts/bundle-device-test.js <package.tgz> <folder>
//
// CI does this for every push. Installing the package from the folder is also
// how a user gets it, unlike copying its files.

const fs = require('fs');
const path = require('path');
const { name } = require('../package.json');

const README = `Device test for ${name}

Needs Node.js 18 or later and an internet connection to start.

1. Open a terminal in this folder.
   Windows: open the folder in File Explorer, type cmd in the address bar and
   press Enter.
   macOS: use the Terminal app, type cd and a space, drag the folder in and
   press Enter.

2. Run this and follow the questions:

     npm it

   If the system asks for access to your location, allow it. Wi-Fi drops several
   times and ends connected again.

3. Windows only. Turn off Settings > Privacy & security > Location > "Let
   desktop apps access your location", then run this. It does not disconnect
   Wi-Fi:

     npm run denied

   Turn the setting back on afterwards.

Each run saves a device-test-report file here. It holds no network names,
addresses or passwords.
`;

const [tarball, folder] = process.argv.slice(2);
if (!tarball || !folder) {
  console.error('Usage: bundle-device-test.js <package.tgz> <folder>');
  process.exit(1);
}

const file = path.basename(tarball);
fs.mkdirSync(folder, { recursive: true });
fs.copyFileSync(tarball, path.join(folder, file));
fs.copyFileSync(
  path.join(__dirname, 'device-test.js'),
  path.join(folder, 'device-test.js')
);
fs.writeFileSync(path.join(folder, 'README.txt'), README);
fs.writeFileSync(
  path.join(folder, 'package.json'),
  `${JSON.stringify(
    {
      name: 'device-test',
      private: true,
      build: process.env.GITHUB_SHA || 'local',
      scripts: {
        test: 'node device-test.js',
        denied: 'node device-test.js --denied'
      },
      dependencies: { [name]: `file:${file}` }
    },
    null,
    2
  )}\n`
);
console.log(`Device test saved to ${folder}`);
