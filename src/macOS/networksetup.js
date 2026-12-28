// connect and deleteConnection go through networksetup, which needs an
// interface name. Ask CoreWLAN for the default one, since Wi-Fi is not en0
// on every Mac, and fall back to en0 if the native module is unavailable.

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

const connectCommand = (iface, accessPoint) => {
  const args = ['-setairportnetwork', iface, accessPoint.ssid];
  // Open networks have none, and execFile would send the text "undefined".
  if (accessPoint.password !== undefined && accessPoint.password !== null) {
    args.push(accessPoint.password);
  }
  return { cmd: NETWORKSETUP, args };
};

const deleteCommand = (iface, accessPoint) => ({
  cmd: NETWORKSETUP,
  args: ['-removepreferredwirelessnetwork', iface, accessPoint.ssid]
});

// networksetup exits 0 even when joining fails, and on success it prints
// nothing, so any output is the failure message ("Could not find network
// ...", "Failed to join network ...").
const parseConnect = stdout => {
  const message = (stdout || '').trim();
  if (!message) return;
  const error = new Error(message);
  // CoreWLAN's kCWChallengeFailureErr, which is what a wrong password gives.
  if (/^Error: -3912\b/m.test(message)) error.code = 'WIFI_AUTH_FAILED';
  throw error;
};

const parseDelete = stdout => {
  if (
    stdout &&
    stdout.includes('was not found in the preferred networks list')
  ) {
    throw new Error(stdout.trim());
  }
};

module.exports = {
  interfaceName,
  connectCommand,
  deleteCommand,
  parseConnect,
  parseDelete
};
