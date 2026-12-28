const { wifiOff } = require('../utils/errors');
const {
  connectCommand,
  interfaceName,
  parseConnect,
  run
} = require('./networksetup');
const { isPoweredOn } = require('./native');

const connect = async (config, accessPoint) => {
  const iface = interfaceName(config);
  if (!isPoweredOn(iface)) throw wifiOff();
  parseConnect(await run(connectCommand(iface, accessPoint)));
};

module.exports = connect;
