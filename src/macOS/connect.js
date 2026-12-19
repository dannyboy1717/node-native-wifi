const execute = require('../utils/executer');
const {
  interfaceName,
  connectCommand,
  parseConnect
} = require('./networksetup');

const connect = (config, accessPoint) =>
  Promise.resolve()
    .then(() => execute(connectCommand(interfaceName(config), accessPoint)))
    .then(parseConnect);

module.exports = connect;
