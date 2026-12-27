const { dBFromPercentage } = require('../utils/percentage-db');
const { run, WIFI_FIELDS, parseTerse, isBssid } = require('./nmcli');

const command = config => {
  const args = [
    '--terse',
    '--fields',
    WIFI_FIELDS.join(','),
    'device',
    'wifi',
    'list'
  ];
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

// Open networks have an empty value, or "(none)" in some versions.
const toSecurity = value => (value && value !== '(none)' ? value : 'none');

const toNetwork = record => ({
  ssid: record.ssid,
  bssid: record.bssid,
  mac: record.bssid, // for retrocompatibility with version 1.x
  mode: record.mode,
  channel: parseInt(record.chan),
  frequency: parseInt(record.freq),
  signal_level: dBFromPercentage(record.signal),
  quality: parseInt(record.signal),
  security: toSecurity(record.security),
  security_flags: {
    wpa: record['wpa-flags'],
    rsn: record['rsn-flags']
  }
});

const parse = stdout =>
  parseTerse(stdout, WIFI_FIELDS)
    .filter(record => isBssid(record.bssid))
    .map(toNetwork);

const scan = config => run(command(config)).then(parse);

module.exports = scan;
module.exports.command = command;
module.exports.parse = parse;
module.exports.toNetwork = toNetwork;
