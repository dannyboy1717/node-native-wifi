const execute = require('../utils/executer');

const command = (config, accessPoint) => ({
  cmd: 'nmcli',
  args: ['connection', 'delete', 'id', accessPoint.ssid]
});

const deleteConnection = (config, accessPoint) =>
  execute(command(config, accessPoint)).then(() => undefined);

module.exports = deleteConnection;
module.exports.command = command;
