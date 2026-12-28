// Turns results from the CoreWLAN native addon (native/src/mac_wifi_addon.mm)
// into the shape every system shares.

const { wifiError } = require('../utils/errors');
const { createNetwork, createConnection } = require('../utils/network');
const { percentageFromDB } = require('../utils/percentage-db');
const { locationAuthorization } = require('./native');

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

// The names shared by every system. Empty when CoreWLAN gives none it knows.
const readSecurity = securities => {
  const exact = securities.filter(security => !MIXED_MODES[security]);
  const modes = exact.length
    ? exact
    : securities.flatMap(security => MIXED_MODES[security]);
  return modes.map(mode => (mode === 'Dynamic-WEP' ? 'WEP' : mode));
};

const MODES = {
  station: 'infrastructure',
  ibss: 'ad-hoc',
  hostap: 'access-point'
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

const read = net => ({
  ssid: net.ssid,
  bssid: net.bssid,
  channel: net.channelNumber,
  frequency: frequencyFromChannel(net.channelNumber, net.channelBand),
  channelWidth: net.channelWidth,
  signal: net.rssi,
  quality: percentageFromDB(net.rssi),
  security: readSecurity(net.security), // CoreWLAN does not say the ciphers
  mode: MODES[net.mode]
});

const toNetwork = net => createNetwork(read(net));

const toConnection = net =>
  createConnection(net.iface, read(net), net.transmitRate);

// With Location Services permission missing, macOS still reports every
// network but with no SSID and no BSSID. A hidden network still has a BSSID,
// so "nothing has a BSSID" is the redaction signal.
const isRedacted = networks =>
  networks.length > 0 && networks.every(net => !net.ssid && !net.bssid);

const LOCATION_ADVICE = {
  notDetermined:
    'The app has not been given an answer yet: declare ' +
    'NSLocationUsageDescription in its Info.plist, add the location ' +
    'entitlement if it uses the hardened runtime, then call ' +
    'wifi.requestLocationPermission(). In a terminal, the terminal is the ' +
    'app: Terminal, for one, does not declare it, so macOS never asks.',
  denied:
    'The user can allow it in System Settings > Privacy & Security > ' +
    'Location Services.',
  restricted: 'A device policy prevents it on this Mac.'
};

const locationPermissionError = (networks, authorization) => {
  const status = authorization ? authorization.status : 'unknown';
  const advice =
    authorization && !authorization.servicesEnabled
      ? 'Location Services are switched off for this Mac.'
      : LOCATION_ADVICE[status];
  const message = [
    'macOS hides Wi-Fi network names (SSID and BSSID) from apps without ' +
      `Location permission (status: ${status}).`,
    advice,
    'The results without names are on error.networks.'
  ]
    .filter(Boolean)
    .join(' ');
  return Object.assign(wifiError('WIFI_LOCATION_PERMISSION', message), {
    networks,
    locationAuthorization: authorization
  });
};

// Rejects if macOS hides the names, with everything else it did say.
const requireNames = async (networks, transform) => {
  if (!isRedacted(networks)) return;
  throw locationPermissionError(
    networks.map(transform),
    await locationAuthorization()
  );
};

module.exports = {
  readSecurity,
  frequencyFromChannel,
  toNetwork,
  toConnection,
  isRedacted,
  locationPermissionError,
  requireNames
};
