const {
  deleteCommand,
  interfaceName,
  parseDelete,
  run
} = require('./networksetup');

const deleteConnection = async (config, { ssid }) =>
  parseDelete(await run(deleteCommand(interfaceName(config), ssid)), ssid);

module.exports = deleteConnection;
