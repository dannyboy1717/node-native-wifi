const execute = require('../utils/executer');

const command = config => {
  const args = ['device', 'disconnect'];
  if (config.iface) {
    args.push(config.iface);
  }
  return { cmd: 'nmcli', args };
};

const disconnect = config => execute(command(config)).then(() => undefined);

module.exports = disconnect;
module.exports.command = command;
