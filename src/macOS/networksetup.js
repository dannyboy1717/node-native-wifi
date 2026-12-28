// connect and deleteConnection go through networksetup, which needs an
// interface name. Ask CoreWLAN for the default one, since Wi-Fi is not en0
// on every Mac, and fall back to en0 if the native module is unavailable.

const { notSaved, wifiError } = require('../utils/errors');
const execute = require('../utils/executer');
const { getNative } = require('./native');

const NETWORKSETUP = '/usr/sbin/networksetup';

const interfaceName = config => {
  if (config.iface) return config.iface;
  try {
    return getNative().defaultInterfaceName() || 'en0';
  } catch {
    return 'en0';
  }
};

const connectCommand = (iface, { ssid, password }) => ({
  cmd: NETWORKSETUP,
  // Open networks have no password, and execFile would send "undefined".
  args: ['-setairportnetwork', iface, ssid, ...(password ? [password] : [])]
});

const deleteCommand = (iface, ssid) => ({
  cmd: NETWORKSETUP,
  args: ['-removepreferredwirelessnetwork', iface, ssid]
});

// The numbers are CoreWLAN's (CWErr in CoreWLANTypes.h).
const CODES_BY_OUTPUT = [
  [/^Error: -3912\b/m, 'WIFI_AUTH_FAILED'], // kCWChallengeFailureErr
  [/^Error: -3905\b/m, 'WIFI_TIMEOUT'], // kCWTimeoutErr
  [/^Could not find network /m, 'WIFI_NOT_FOUND'],
  [/ is not a Wi-Fi interface/, 'WIFI_NOT_AVAILABLE']
];

// macOS can report the same failure twice in a row.
const once = output => output.replace(/^([\s\S]+?)\s*\1$/, '$1');

const failure = text => {
  const output = once(text);
  const [, code = 'WIFI_FAILED'] =
    CODES_BY_OUTPUT.find(([pattern]) => pattern.test(output)) || [];
  return wifiError(code, output);
};

const run = command =>
  execute(command).catch(error => {
    const output = `${error.stdout || ''}${error.stderr || ''}`.trim();
    throw output ? failure(output) : error;
  });

// networksetup exits 0 even when joining fails, and on success it prints
// nothing, so any output is the failure message ("Could not find network
// ...", "Failed to join network ...").
const parseConnect = stdout => {
  const message = (stdout || '').trim();
  if (message) throw failure(message);
};

const parseDelete = (stdout, ssid) => {
  if (
    stdout &&
    stdout.includes('was not found in the preferred networks list')
  ) {
    throw notSaved(ssid);
  }
};

module.exports = {
  interfaceName,
  connectCommand,
  deleteCommand,
  parseConnect,
  parseDelete,
  run
};
