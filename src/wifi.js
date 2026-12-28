const { toAccessPoint, toSavedNetwork } = require('./utils/access-point');
const { toWifiError, wifiError } = require('./utils/errors');
const withCallback = require('./utils/with-callback');

// Required on demand, so a platform's modules only load on that platform.
const PLATFORMS = {
  darwin: () => require('./macOS'),
  linux: () => require('./linux'),
  win32: () => require('./windows')
};

const loadPlatform = () => {
  const load = PLATFORMS[process.platform];
  if (!load) {
    throw wifiError(
      'WIFI_NOT_SUPPORTED',
      `Wi-Fi is not supported on ${process.platform}`
    );
  }
  return load();
};

let config = { debug: false, iface: null };

// Optional: only needed to use one particular Wi-Fi interface.
const init = options => {
  const { debug, iface } = options || {};
  config = { debug: Boolean(debug), iface: iface || null };
};

// Each function takes an optional callback and returns a promise without one.
// Whatever goes wrong, it rejects: it never throws.
const define = (name, checkArgument) =>
  withCallback(async argument => {
    try {
      const args = checkArgument ? [checkArgument(argument)] : [];
      return await loadPlatform()[name](config, ...args);
    } catch (error) {
      throw toWifiError(error);
    }
  });

const scan = define('scan');
const getCurrentConnections = define('getCurrentConnections');
const connect = define('connect', toAccessPoint);
const disconnect = define('disconnect');
const deleteConnection = define('deleteConnection', toSavedNetwork);
const requestLocationPermission = define('requestLocationPermission');

// Written out like this so that `import { scan } from` works too.
module.exports = {
  init,
  scan,
  getCurrentConnections,
  connect,
  disconnect,
  deleteConnection,
  requestLocationPermission
};
