const { wifiError, wifiOff } = require('../utils/errors');
const { run, parseTerse } = require('./nmcli');

const DEVICE_FIELDS = ['device', 'type', 'state'];
const RADIO_FIELDS = ['WIFI-HW', 'WIFI'];

// Resolves with the Wi-Fi devices to use: the one named in init(), or all.
const requireDevices = async ({ iface }) => {
  const devices = parseTerse(
    await run([
      '--terse',
      '--fields',
      DEVICE_FIELDS.join(','),
      'device',
      'status'
    ]),
    DEVICE_FIELDS
  ).filter(({ type }) => type === 'wifi');

  if (!iface) {
    if (devices.length > 0) return devices;
    throw wifiError('WIFI_NOT_AVAILABLE', 'No Wi-Fi adapter was found');
  }
  const named = devices.filter(({ device }) => device === iface);
  if (named.length > 0) return named;
  throw wifiError(
    'WIFI_NOT_AVAILABLE',
    `No Wi-Fi interface is called "${iface}"`
  );
};

// Rejects if there is no Wi-Fi to use. nmcli itself only says that it found no
// network, so this is for explaining that.
const requireWifi = async config => {
  await requireDevices(config);
  const radios = parseTerse(
    await run(['--terse', '--fields', RADIO_FIELDS.join(','), 'radio', 'all']),
    RADIO_FIELDS
  );
  const isOff = radios.some(radio =>
    RADIO_FIELDS.some(field => radio[field] === 'disabled')
  );
  if (isOff) throw wifiOff();
};

module.exports = { requireDevices, requireWifi };
