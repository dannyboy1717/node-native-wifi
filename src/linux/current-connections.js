const execute = require('../utils/executer');
const { WIFI_FIELDS, parseTerse, isBssid } = require('./nmcli');
const { toNetwork } = require('./scan');

const FIELDS = [...WIFI_FIELDS, 'device'];

const command = config => {
  const args = [
    '--terse',
    '--fields',
    FIELDS.join(','),
    'device',
    'wifi',
    'list'
  ];
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

const parse = stdout =>
  parseTerse(stdout, FIELDS)
    .filter(record => record.active === 'yes' && isBssid(record.bssid))
    .map(record => ({
      iface: record.device,
      ...toNetwork(record),
      // Kept as before this refactor: unlike scan, current connections report
      // quality as a float and security exactly as nmcli prints it.
      quality: parseFloat(record.signal),
      security: record.security
    }));

const getCurrentConnections = config => execute(command(config)).then(parse);

module.exports = getCurrentConnections;
module.exports.command = command;
module.exports.parse = parse;
