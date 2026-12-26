// Turns results from the CoreWLAN native addon (native/src/mac_wifi_addon.mm)
// into the network shape documented in the README.

const { percentageFromDB } = require('../utils/percentage-db');

const LOCATION_PERMISSION_CODE = 'WIFI_LOCATION_PERMISSION';

// CoreWLAN answers "supported" to a mixed mode for every network a client in
// that mode could join: a WPA2-only network also reports WPA/WPA2 and
// WPA3-Transition, and an open one reports OWE-Transition. Only the exact modes
// say what the network offers. A mixed mode counts when it stands alone, as it
// can for the current connection, which reports a single value.
const MIXED_MODES = {
  'WPA/WPA2': ['WPA', 'WPA2'],
  'WPA3-Transition': ['WPA2', 'WPA3'],
  'WPA/WPA2-Enterprise': ['WPA-Enterprise', 'WPA2-Enterprise'],
  'OWE-Transition': ['OWE']
};

const toSecurityString = securities => {
  const exact = securities.filter(security => !MIXED_MODES[security]);
  const modes = exact.length
    ? exact
    : securities.reduce((all, mixed) => all.concat(MIXED_MODES[mixed]), []);
  const has = security => modes.includes(security);

  if (has('WPA3-Enterprise')) return 'WPA3-Enterprise';
  if (has('WPA2-Enterprise')) return 'WPA2-Enterprise';
  if (has('WPA-Enterprise')) return 'WPA-Enterprise';

  const personal = ['WPA', 'WPA2', 'WPA3'].filter(has);
  if (personal.length) return personal.join(' ');

  if (has('OWE')) return 'OWE';
  if (has('Dynamic-WEP')) return 'Dynamic-WEP';
  if (has('WEP')) return 'WEP';
  return 'NONE';
};

// Channel numbers repeat across bands (6 GHz channel 1 is not 2.4 GHz
// channel 1), so the band CoreWLAN reports decides the formula.
// cf https://en.wikipedia.org/wiki/List_of_WLAN_channels
const frequencyFromChannel = (channel, band) => {
  if (!channel) return undefined;
  switch (band) {
    case '2GHz':
      return channel === 14 ? 2484 : 2407 + 5 * channel;
    case '5GHz':
      return 5000 + 5 * channel;
    case '6GHz':
      return channel === 2 ? 5935 : 5950 + 5 * channel;
    default:
      if (channel <= 14) return channel === 14 ? 2484 : 2407 + 5 * channel;
      return 5000 + 5 * channel;
  }
};

const qualityFromRSSI = rssi =>
  Math.max(0, Math.min(100, percentageFromDB(rssi)));

const transformNetwork = net => {
  const bssid = net.bssid || '';
  const channel = net.channelNumber || 0;
  return {
    mac: bssid, // for retrocompatibility
    bssid,
    ssid: net.ssid || '',
    channel,
    frequency: frequencyFromChannel(channel, net.channelBand),
    channel_width: net.channelWidth || undefined,
    signal_level: net.rssi,
    quality: qualityFromRSSI(net.rssi),
    security: toSecurityString(net.security || []),
    security_flags: []
  };
};

const transformConnection = conn => ({
  iface: conn.iface,
  ...transformNetwork(conn),
  mode: conn.mode,
  tx_rate: conn.transmitRate
});

// With Location Services permission missing, macOS still reports every
// network but with no SSID and no BSSID. A hidden network still has a BSSID,
// so "nothing has a BSSID" is the redaction signal.
const isRedacted = networks =>
  networks.length > 0 && networks.every(net => !net.ssid && !net.bssid);

const locationPermissionError = (networks, authorization) => {
  const status = authorization ? authorization.status : 'unknown';
  const error = new Error(
    'macOS is hiding Wi-Fi network names (SSID and BSSID) because the app ' +
      'running Node.js does not have Location Services permission ' +
      `(status: ${status}). Allow it for that app (Terminal, your IDE, your ` +
      'Electron app) in System Settings > Privacy & Security > Location ' +
      'Services. The redacted results are on error.networks.'
  );
  error.code = LOCATION_PERMISSION_CODE;
  error.networks = networks;
  error.locationAuthorization = authorization;
  return error;
};

module.exports = {
  LOCATION_PERMISSION_CODE,
  toSecurityString,
  frequencyFromChannel,
  qualityFromRSSI,
  transformNetwork,
  transformConnection,
  isRedacted,
  locationPermissionError
};
