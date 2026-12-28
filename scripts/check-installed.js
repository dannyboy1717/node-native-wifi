// Checks an installed copy of the package. Run it from a project whose only
// dependency is the packed tarball. It changes nothing on the machine.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const project = process.cwd();
const { dependencies } = JSON.parse(
  fs.readFileSync(path.join(project, 'package.json'), 'utf8')
);
const [name] = Object.keys(dependencies);
const installed = path.join(project, 'node_modules', name);

const wifi = require(installed);
for (const method of [
  'scan',
  'connect',
  'disconnect',
  'getCurrentConnections'
]) {
  assert.strictEqual(typeof wifi[method], 'function', method);
}

const ADDON_FUNCTIONS = {
  darwin: [
    'scan',
    'currentConnections',
    'disconnect',
    'defaultInterfaceName',
    'isPoweredOn',
    'locationAuthorization',
    'requestLocationPermission'
  ],
  win32: [
    'interfaces',
    'scan',
    'bssList',
    'networks',
    'currentConnection',
    'connect',
    'disconnect',
    'profiles',
    'saveProfile',
    'deleteProfile',
    'wifiAccess',
    'requestWifiAccess'
  ]
};

const addonFunctions = ADDON_FUNCTIONS[process.platform] || [];
if (addonFunctions.length > 0) {
  const addon = require(path.join(installed, 'native'));
  for (const method of addonFunctions) {
    assert.strictEqual(typeof addon[method], 'function', `addon ${method}`);
  }
}

assert.ok(fs.existsSync(path.join(installed, 'index.d.ts')), 'types');

const files = fs.readdirSync(installed, { recursive: true }).map(String);
const unwanted = files.filter(file => /__test__|\.log$|\.gyp$/.test(file));
assert.deepStrictEqual(unwanted, [], 'development files in the package');

// CI machines have no Wi-Fi, and some have no Wi-Fi support in Windows at all.
// The addon must answer that with an ordinary error, not crash.
const checkWindowsCalls = async () => {
  const addon = require(path.join(installed, 'native'));
  // More than once, because each call used to shut down what the next one needs.
  for (let i = 0; i < 3; i++) {
    console.log('Location access:', await addon.wifiAccess());
  }
  const calls = [
    ['interfaces', () => addon.interfaces()],
    ['getCurrentConnections', () => wifi.getCurrentConnections()],
    ['scan', () => wifi.scan()]
  ];
  for (const [label, call] of calls) {
    const outcome = await call().then(
      result => `${result.length} found`,
      error => `${error.code || 'error'}: ${error.message}`
    );
    console.log(`${label}: ${outcome}`);
  }
};

if (process.platform === 'win32') {
  checkWindowsCalls().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

console.log(
  `${name} loads on ${process.platform}-${process.arch}, Node ${process.version}`
);
