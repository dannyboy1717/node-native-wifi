const execute = require('../utils/executer');
const { errorFromOutput } = require('./nmcli');

const command = (config, accessPoint) => {
  const args = ['-w', '10', 'device', 'wifi', 'connect', accessPoint.ssid];
  if (accessPoint.password !== undefined && accessPoint.password !== null) {
    args.push('password', accessPoint.password);
  }
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

const connect = (config, accessPoint) =>
  execute(command(config, accessPoint)).then(
    stdout => {
      const error = errorFromOutput(stdout);
      if (error) throw error;
    },
    error => {
      throw (
        errorFromOutput(error.stderr) || errorFromOutput(error.stdout) || error
      );
    }
  );

module.exports = connect;
module.exports.command = command;
