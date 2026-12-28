// The one shape every system's results are turned into. Every key is always
// there: null means that the system does not say.

// The order security names are listed in when a network offers several.
const SECURITY_ORDER = [
  'none',
  'WEP',
  'WPA',
  'WPA2',
  'WPA3',
  'WPA-Enterprise',
  'WPA2-Enterprise',
  'WPA3-Enterprise',
  'OWE'
];

const MODES = ['infrastructure', 'ad-hoc', 'access-point', 'mesh'];

const describeSecurity = names =>
  SECURITY_ORDER.filter(name => names.includes(name)).join(' ') || 'unknown';

const createNetwork = ({
  ssid,
  bssid,
  channel,
  frequency,
  channelWidth,
  signal,
  quality,
  security,
  ciphers = [],
  mode
}) => {
  const address = (bssid || '').toLowerCase();
  return {
    ssid: ssid || '',
    bssid: address,
    mac: address, // for code written for node-wifi 1.x
    channel: channel || null,
    frequency: frequency || null,
    channel_width: channelWidth || null,
    signal_level: Math.round(signal),
    quality: Math.round(Math.max(0, Math.min(100, quality))),
    security: describeSecurity(security),
    security_flags: [...new Set(ciphers)],
    mode: MODES.includes(mode) ? mode : 'unknown'
  };
};

const createConnection = (iface, network, txRate) => ({
  iface,
  ...createNetwork(network),
  tx_rate: txRate || null
});

module.exports = { createNetwork, createConnection, describeSecurity };
