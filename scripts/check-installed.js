// Checks an installed copy of the package. Run it from a project whose only
// dependency is the packed tarball. It never touches the Wi-Fi hardware.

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
wifi.init({ iface: null });
for (const method of [
  'scan',
  'connect',
  'disconnect',
  'getCurrentConnections'
]) {
  assert.strictEqual(typeof wifi[method], 'function', method);
}

if (process.platform === 'darwin') {
  const addon = require(path.join(installed, 'native'));
  for (const method of [
    'scan',
    'currentConnections',
    'disconnect',
    'defaultInterfaceName',
    'locationAuthorization',
    'requestLocationPermission'
  ]) {
    assert.strictEqual(typeof addon[method], 'function', `addon ${method}`);
  }
}

const files = fs.readdirSync(installed, { recursive: true }).map(String);
const unwanted = files.filter(file => /__test__|\.log$|\.gyp$/.test(file));
assert.deepStrictEqual(unwanted, [], 'development files in the package');

console.log(
  `${name} loads on ${process.platform}-${process.arch}, Node ${process.version}`
);
