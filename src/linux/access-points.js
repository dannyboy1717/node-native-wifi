// Reads nmcli's list of access points, for scan and getCurrentConnections.

const { dBFromPercentage } = require('../utils/percentage-db');
const { run, parseTerse } = require('./nmcli');

const FIELDS = [
  'active',
  'ssid',
  'bssid',
  'mode',
  'chan',
  'freq',
  'signal',
  'security',
  'wpa-flags',
  'rsn-flags',
  'device'
];

const MODES = {
  Infra: 'infrastructure',
  'Ad-Hoc': 'ad-hoc',
  AP: 'access-point',
  Mesh: 'mesh'
};

const WPA_KEY_MANAGEMENT = { psk: 'WPA', '802.1X': 'WPA-Enterprise' };

const RSN_KEY_MANAGEMENT = {
  psk: 'WPA2',
  sae: 'WPA3',
  '802.1X': 'WPA2-Enterprise',
  eap_suite_b_192: 'WPA3-Enterprise',
  owe: 'OWE',
  // An open network that points to its encrypted twin.
  owe_transition_mode: 'none'
};

const CIPHERS = {
  pair_wep40: 'WEP',
  pair_wep104: 'WEP',
  pair_tkip: 'TKIP',
  pair_ccmp: 'CCMP'
};

const command = ({ iface }, { rescan }) => [
  '--terse',
  '--fields',
  FIELDS.join(','),
  'device',
  'wifi',
  'list',
  ...(iface ? ['ifname', iface] : []),
  '--rescan',
  rescan ? 'yes' : 'no'
];

const isBssid = value => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(value);

// Networks without WPA have no flags, so nmcli's own summary has to tell open
// ones (empty, or "(none)" in some versions) from WEP.
const readSecurity = record => {
  const wpa = record['wpa-flags'].split(' ');
  const rsn = record['rsn-flags'].split(' ');
  const names = [
    ...wpa.map(flag => WPA_KEY_MANAGEMENT[flag]),
    ...rsn.map(flag => RSN_KEY_MANAGEMENT[flag])
  ].filter(Boolean);
  const ciphers = [...wpa, ...rsn].map(flag => CIPHERS[flag]).filter(Boolean);
  if (names.length > 0) return { security: names, ciphers };

  if (['', '--', '(none)'].includes(record.security)) {
    return { security: ['none'] };
  }
  return record.security === 'WEP'
    ? { security: ['WEP'], ciphers: ['WEP'] }
    : { security: [], ciphers };
};

const toNetwork = record => ({
  ssid: record.ssid,
  bssid: record.bssid,
  channel: parseInt(record.chan),
  frequency: parseInt(record.freq),
  // NetworkManager only gives a percentage.
  signal: dBFromPercentage(record.signal),
  quality: parseInt(record.signal),
  mode: MODES[record.mode],
  ...readSecurity(record)
});

const parse = stdout =>
  parseTerse(stdout, FIELDS)
    .filter(({ bssid }) => isBssid(bssid))
    .map(record => ({
      isActive: record.active === 'yes',
      device: record.device,
      network: toNetwork(record)
    }));

const listAccessPoints = (config, options) =>
  run(command(config, options)).then(parse);

module.exports = { command, parse, listAccessPoints };
