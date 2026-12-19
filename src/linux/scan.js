const execute = require('../utils/executer');
const { dBFromPercentage } = require('../utils/percentage-db');
const { WIFI_FIELDS, parseTerse, isBssid } = require('./nmcli');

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

const toNetwork = record => ({
  ssid: record.ssid,
  bssid: record.bssid,
  mac: record.bssid, // for retrocompatibility with version 1.x
  mode: record.mode,
  channel: parseInt(record.chan),
  frequency: parseInt(record.freq),
  signal_level: dBFromPercentage(record.signal),
  quality: parseInt(record.signal),
  security: record.security !== '(none)' ? record.security : 'none',
  security_flags: {
    wpa: record['wpa-flags'],
    rsn: record['rsn-flags']
  }
});

const parse = stdout =>
  parseTerse(stdout, WIFI_FIELDS)
    .filter(record => isBssid(record.bssid))
    .map(toNetwork);

const scan = config => execute(command(config)).then(parse);

module.exports = scan;
module.exports.command = command;
module.exports.parse = parse;
module.exports.toNetwork = toNetwork;
